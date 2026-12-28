import { isElsewhere, nodes, ownNodes, type AssignStmt, type CallStmt, type Decl, type EmbedExpr, type Item, type LValue, type Node, type Proc, type Program, type Stmt } from "./ast.ts";
import { canReach, type Resolution, type Sym } from "./sema.ts";

/*  Which variables a piece of the program reads and writes, including
    through the procedures it calls.  Codegen asks this before it keeps a
    variable in a register for the length of a loop.                     */

export type LoopUsage = {
    noRegister: boolean;    // could be entered or left by a jump that knows nothing of registers
    exits: boolean;         // can be left half-way, or changes the stack pointer
    touched: Set<Decl>;     // by the loop itself
    written: Set<Decl>;     // by the loop itself
    outside: Set<Decl>;     // by the procedures it may call
};

export class Usage {
    private readonly addressed = new Set<Decl>();
    private readonly usedIn = new Map<Decl, Proc | null>();
    private readonly outlives = new Set<Decl>();    // see isCounterOnly
    private readonly byProc = new Map<Proc, Set<Decl>>();
    // Assigned by := in the arguments of a call that saves BC before them.
    private readonly pinned = new Set<Decl>();
    // Used both by interrupts and by the code they interrupt.
    readonly shared = new Set<Decl>();

    constructor(program: Program, private readonly res: Resolution) {
        for (const node of nodes(program)) {
            if (node.kind !== "addrOf") continue;
            const decl = this.declOf(res.symOf.get(node as LValue & Node));
            if (decl) this.addressed.add(decl);
        }
        this.findPinned(program);
        this.findCounters(program.items, null);
        for (const proc of res.procs) {
            this.findCounters(proc.body, proc);
            this.byProc.set(proc, this.direct(proc.body).touched);
        }
        this.findShared(program);
        // Parameters are read once more when they are passed on.
        for (const proc of res.leaves) {
            for (const it of proc.body) if (it.kind === "decl" && proc.params.includes(it.name)) this.outlives.add(it);
        }
        // A variable outside a procedure that calls itself is seen by every
        // activation, so the end of a loop in one does not end its use.
        for (const [proc, decls] of this.byProc) {
            if (proc.reentrant) for (const d of decls) if (!res.declsOf.get(proc)!.includes(d)) this.outlives.add(d);
        }
    }

    private findPinned(program: Program): void {
        for (const node of nodes(program)) {
            if (node.kind !== "call") continue;
            const call = node as CallStmt, callee = this.res.symOf.get(call);
            if (callee?.kind === "proc" && !callee.proc.regs && !callee.proc.reentrant) continue;
            for (const e of nodes(call.args)) {
                if (e.kind !== "embed") continue;
                const decl = this.declOf(this.res.symOf.get((e as EmbedExpr).target));
                if (decl) this.pinned.add(decl);
            }
        }
    }

    private findShared(program: Program): void {
        if (this.res.inInterrupt.size === 0) return;
        const used = (procs: Iterable<Proc>): Decl[] => [...procs].flatMap((p) => [...this.byProc.get(p)!]);
        const inside = new Set(this.res.inInterrupt);
        // An external routine may call back any procedure whose address is taken.
        for (const p of this.byProc.keys()) if ([...inside].some((q) => this.callsBack(q, p))) inside.add(p);
        const main = this.direct(program.items).touched;
        const outside = new Set([...main, ...used(this.res.outsideInterrupt)]);
        for (const d of used(inside)) if (outside.has(d)) this.shared.add(d);
    }

    // Only named accesses can reach it, and nothing can change it behind the
    // back of the code using it: not at a fixed address, not pointed at, not
    // shared with an interrupt or another file.
    isPrivate(d: Decl): boolean {
        return d.at === undefined && d.based === undefined && !d.linkage && !this.addressed.has(d) && !this.shared.has(d) &&
            !this.pinned.has(d);
    }

    // Is it used only inside DO loops that count with it?  Then its value does
    // not matter once the outermost such loop is over.  All uses must be in one
    // procedure, so that no call from one of the loops reaches another.
    isCounterOnly(d: Decl): boolean {
        return this.isPrivate(d) && !this.outlives.has(d);
    }

    private findCounters(items: Item[], owner: Proc | null): void {
        const elsewhere = (d: Decl): boolean => this.usedIn.has(d) && this.usedIn.get(d) !== owner;
        const visit = (x: unknown, counters: Set<Decl>): void => {
            if (typeof x !== "object" || x === null) return;
            const s = x as Item;
            if (s.kind === "proc") return;
            if (s.kind !== "iter") for (const d of this.declsOf(this.res.symOf.get(x as LValue))) {
                if (!counters.has(d) || elsewhere(d)) this.outlives.add(d);
                this.usedIn.set(d, owner);
            }
            const counter = s.kind === "iter" ? this.declOf(this.res.symOf.get(s)) : undefined;
            if (s.kind === "iter" && counter) {
                if (elsewhere(counter)) this.outlives.add(counter);
                this.usedIn.set(counter, owner);
                visit(s.from, counters);
                const inside = new Set(counters).add(counter);
                for (const part of [s.to, s.step, s.body]) visit(part, inside);
                return;
            }
            for (const [key, value] of Object.entries(x)) if (key !== "pos") visit(value, counters);
        };
        visit(items, new Set());
    }

    // `parts` are the pieces of the loop that run on every iteration.
    loop(parts: unknown[]): LoopUsage {
        const { touched, written, called } = this.direct(parts);
        const outside = new Set<Decl>();
        for (const [proc, decls] of this.byProc) {
            if ([...called].some((c) => canReach(this.res, c, proc) || this.callsBack(c, proc))) {
                for (const d of decls) outside.add(d);
            }
        }
        const kinds = new Set([...ownNodes(parts)].map((n) => n.kind));
        // A procedure that jumps into the main program ends the loop at the call,
        // so every variable has to be in memory by then.  Labels let jumps in.
        const { callsAddress, labelTaken, publicLabels } = this.res;
        const unknown = [...ownNodes(parts)].some((n) => callsAddress.has(n as CallStmt));
        const lost = [...called].some((c) => this.unwinds(c)) || (unknown && (labelTaken || publicLabels));
        const setsStack = [...ownNodes(parts)].some((n) => n.kind === "assign" &&
            (n as AssignStmt).targets.some((t) => this.res.predeclared.get(t) === "STACKPTR"));
        const exits = kinds.has("goto") || kinds.has("return") || setsStack;
        return { noRegister: lost || kinds.has("label"), exits, touched, written, outside };
    }

    // May a call of `from` end in a GO TO into the main program?
    private unwinds(from: Proc): boolean {
        const { unwinds, publicLabels, labelTaken } = this.res;
        return [...unwinds.values()].some(({ from: p }) => canReach(this.res, from, p) || this.callsBack(from, p)) ||
            (publicLabels && [...this.byProc.keys()].some((p) => (p.linkage === "external" || this.res.addressCalls.has(p)) && canReach(this.res, from, p))) ||
            (labelTaken && [...this.byProc.keys()].some((p) => this.goesOutside(p) && canReach(this.res, from, p)));
    }

    // Does it run code that is not known here?
    private goesOutside(p: Proc): boolean {
        return isElsewhere(p) || this.res.leaves.has(p) || this.res.addressCalls.has(p);
    }

    // Can `from` get to `to` through an external routine?  Such a routine may
    // call any procedure whose address is taken or that is PUBLIC.
    private callsBack(from: Proc, to: Proc): boolean {
        const external = [...this.byProc.keys()].some((p) => this.goesOutside(p) && canReach(this.res, from, p));
        return external && [...this.res.addressTaken, ...this.res.procs.filter((p) => p.linkage === "public")].some((p) => canReach(this.res, p, to));
    }

    private direct(items: unknown): { touched: Set<Decl>; written: Set<Decl>; called: Set<Proc> } {
        const touched = new Set<Decl>(), written = new Set<Decl>(), called = new Set<Proc>();
        const touch = (sym: Sym | undefined): void => {
            if (sym?.kind === "proc") called.add(sym.proc);
            for (const d of this.declsOf(sym)) touched.add(d);
        };
        for (const node of ownNodes(items)) {
            touch(this.res.symOf.get(node as LValue & Node));
            if (this.res.callsAddress.has(node as CallStmt)) for (const p of this.res.byAddress) called.add(p);
            const s = node as Item;
            if (s.kind === "iter") {
                const counter = this.declOf(this.res.symOf.get(s));
                if (counter) written.add(counter);
            } else if (s.kind === "assign" || node.kind === "embed") {
                const { targets, target } = node as { targets?: AssignStmt["targets"]; target?: EmbedExpr["target"] };
                for (const t of targets ?? [target!]) {
                    const decl = this.declOf(this.res.symOf.get(t));
                    if (decl) written.add(decl);
                }
            }
        }
        return { touched, written, called };
    }

    // The variable itself and, if it is BASED, its pointer.
    private declsOf(sym: Sym | undefined): Decl[] {
        const decl = this.declOf(sym);
        const pointer = decl && this.declOf(this.res.baseOf.get(decl));
        return [decl, pointer].filter((d) => d !== undefined);
    }
    private declOf(sym: Sym | undefined): Decl | undefined {
        return sym?.kind === "var" || sym?.kind === "param" ? sym.decl : undefined;
    }
}

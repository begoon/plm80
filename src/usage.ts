import { nodes, type AssignStmt, type CallStmt, type Decl, type EmbedExpr, type Item, type LValue, type Node, type Proc, type Program, type Stmt } from "./ast.ts";
import { canReach, type Resolution, type Scope, type Sym } from "./sema.ts";

/*  Which variables a piece of the program reads and writes, including
    through the procedures it calls.  Codegen asks this before it keeps a
    variable in a register for the length of a loop.                     */

export type LoopUsage = {
    labels: boolean;        // has labels, so it could be entered by a jump
    exits: boolean;         // has a RETURN or GO TO, so it can be left half-way
    touched: Set<Decl>;     // by the loop itself
    written: Set<Decl>;     // by the loop itself
    outside: Set<Decl>;     // by the procedures it may call
};

export class Usage {
    private readonly addressed = new Set<Decl>();
    private readonly usedIn = new Map<Decl, Scope>();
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
        this.findPinned(program.items, res.global);
        for (const [proc, scope] of res.scopeOf) this.findPinned(proc.body, scope);
        this.findCounters(program.items.filter((it) => it.kind !== "proc"), res.global);
        for (const [proc, scope] of res.scopeOf) this.findCounters(proc.body, scope);
        for (const [proc, scope] of res.scopeOf) this.byProc.set(proc, this.direct(proc.body, scope).touched);
        this.findShared(program);
        // Parameters are read once more when they are passed on.
        for (const proc of res.leaves) {
            for (const it of proc.body) if (it.kind === "decl" && proc.params.includes(it.name)) this.outlives.add(it);
        }
        // A variable outside a procedure that calls itself is seen by every
        // activation, so the end of a loop in one does not end its use.
        for (const [proc, decls] of this.byProc) {
            if (proc.reentrant) for (const d of decls) if (!proc.body.includes(d)) this.outlives.add(d);
        }
    }

    private findPinned(items: Item[], scope: Scope): void {
        for (const node of nodes(items)) {
            if (node.kind !== "call") continue;
            const call = node as CallStmt, callee = scope.lookup(call.name);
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
        const main = this.direct(program.items.filter((it) => it.kind !== "proc"), this.res.global).touched;
        const outside = new Set([...main, ...used(this.res.outsideInterrupt)]);
        for (const d of used(inside)) if (outside.has(d)) this.shared.add(d);
    }

    // Only named accesses can reach it, and nothing can change it behind the
    // back of the code using it: not at a fixed address, not pointed at, not
    // shared with an interrupt.
    isPrivate(d: Decl): boolean {
        return d.at === undefined && d.based === undefined && !this.addressed.has(d) && !this.shared.has(d) &&
            !this.pinned.has(d);
    }

    // Is it used only inside DO loops that count with it?  Then its value does
    // not matter once the outermost such loop is over.  All uses must be in one
    // procedure, so that no call from one of the loops reaches another.
    isCounterOnly(d: Decl): boolean {
        return this.isPrivate(d) && !this.outlives.has(d);
    }

    private findCounters(items: Item[], scope: Scope): void {
        const visit = (x: unknown, counters: Set<Decl>): void => {
            if (typeof x !== "object" || x === null) return;
            for (const d of this.declsOf(this.res.symOf.get(x as LValue))) {
                if (!counters.has(d) || (this.usedIn.get(d) ?? scope) !== scope) this.outlives.add(d);
                this.usedIn.set(d, scope);
            }
            const s = x as Stmt;
            const counter = s.kind === "iter" ? this.declOf(scope.lookup(s.var)) : undefined;
            if (s.kind === "iter" && counter) {
                if ((this.usedIn.get(counter) ?? scope) !== scope) this.outlives.add(counter);
                this.usedIn.set(counter, scope);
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
    loop(parts: unknown[], scope: Scope): LoopUsage {
        const { touched, written, called } = this.direct(parts, scope);
        const outside = new Set<Decl>();
        for (const [proc, decls] of this.byProc) {
            if ([...called].some((c) => canReach(this.res, c, proc) || this.callsBack(c, proc))) {
                for (const d of decls) outside.add(d);
            }
        }
        const kinds = new Set([...nodes(parts)].map((n) => n.kind));
        return { labels: kinds.has("label"), exits: kinds.has("goto") || kinds.has("return"), touched, written, outside };
    }

    // Can `from` get to `to` through an external routine?  Such a routine may
    // call any procedure whose address is taken.
    private callsBack(from: Proc, to: Proc): boolean {
        const external = [...this.byProc.keys()].some((p) => (p.at !== undefined || this.res.leaves.has(p)) && canReach(this.res, from, p));
        return external && [...this.res.addressTaken].some((p) => canReach(this.res, p, to));
    }

    private direct(items: unknown, scope: Scope): { touched: Set<Decl>; written: Set<Decl>; called: Set<Proc> } {
        const touched = new Set<Decl>(), written = new Set<Decl>(), called = new Set<Proc>();
        const touch = (sym: Sym | undefined): void => {
            if (sym?.kind === "proc") called.add(sym.proc);
            for (const d of this.declsOf(sym)) touched.add(d);
        };
        for (const node of nodes(items)) {
            touch(this.res.symOf.get(node as LValue & Node));
            const s = node as Item;
            if (s.kind === "call") touch(scope.lookup(s.name));
            else if (s.kind === "iter") {
                touch(scope.lookup(s.var));
                const counter = this.declOf(scope.lookup(s.var));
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

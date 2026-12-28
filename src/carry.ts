import { isElsewhere, nodes, type Expr, type Item, type LValue, type Proc, type Program } from "./ast.ts";
import type { Resolution, Sym } from "./sema.ts";

/*  Finds out which operations have to save the carry flag.

    CARRY, PLUS, MINUS, SCL and SCR mean the carry of the last addition,
    subtraction, shift, rotation or DEC before them.  Machine flags do not
    live that long, so such an operation stores its carry in memory if it may
    be the last one before a use.  This follows the program in the order it
    runs, through loops, jumps and calls, with the set of operations that can
    be the last one.  What is computed inside an index does not count, nor
    does what the compiler adds itself, such as the step of a DO loop.     */

const USES = new Set(["CARRY", "SCL", "SCR"]);
type Last = Set<Expr>;

export class CarryFlow {
    // Operations that save their carry.
    readonly saves = new Set<Expr>();
    // Uses with nothing before them.
    readonly blind = new Set<Expr>();
    private last: Last = new Set();
    private owner: Proc | null = null;
    private changed = false;
    private readonly atLabel = new Map<Sym, Last>();
    private readonly atEntry = new Map<Proc, Last>();
    private readonly atExit = new Map<Proc, Last>();

    // `isConst` tells what is computed by the compiler or the assembler.
    constructor(program: Program, private readonly res: Resolution, private readonly isConst: (e: Expr) => boolean,
        private readonly isZero: (e: Expr) => boolean) {
        if (![...nodes(program)].some((n) => this.uses(n as Expr))) return;
        do {
            this.changed = false;
            this.blind.clear();
            this.owner = null;
            this.last = new Set();
            this.items(program.items);
            for (const proc of res.procs) {
                this.owner = proc;
                this.last = new Set(this.atEntry.get(proc));
                this.items(proc.body);
                this.join(this.atExit, proc);
            }
        } while (this.changed);
    }

    // Does this operation itself ask for the carry of an earlier one?
    uses(e: Expr): boolean {
        return USES.has(this.res.predeclared.get(e) ?? "") || (e.kind === "bin" && (e.op === "PLUS" || e.op === "MINUS"));
    }

    private join<K>(map: Map<K, Last>, key: K): void {
        let known = map.get(key);
        if (!known) map.set(key, known = new Set());
        const before = known.size;
        for (const e of this.last) known.add(e);
        if (known.size !== before) this.changed = true;
    }

    private either(one: Last, other: Last): void { this.last = new Set([...one, ...other]); }

    private use(e: Expr): void {
        if (this.last.size === 0) this.blind.add(e);
        else this.blind.delete(e);
        for (const op of this.last) this.saves.add(op);
    }

    private items(items: Item[]): void { for (const it of items) this.item(it); }

    // `head` runs before each round and once more at the end.
    private loop(head: () => void, body: () => void): void {
        for (let start = this.last; ; ) {
            this.last = new Set(start);
            head();
            const end = this.last;
            body();
            const again = new Set([...start, ...this.last]);
            if (again.size === start.size) { this.last = end; return; }
            start = again;
        }
    }

    private item(s: Item): void {
        switch (s.kind) {
            case "assign":
                this.expr(s.value);
                for (const t of s.targets) this.target(t);
                return;
            case "if": {
                this.expr(s.cond);
                const after = this.last;
                this.last = new Set(after);
                this.item(s.then);
                const then = this.last;
                this.last = new Set(after);
                if (s.else) this.item(s.else);
                this.either(then, this.last);
                return;
            }
            case "do": this.items(s.body); return;
            case "while": this.loop(() => this.expr(s.cond), () => this.items(s.body)); return;
            case "iter":
                this.expr(s.from);
                this.loop(() => this.expr(s.to), () => {
                    this.items(s.body);
                    if (s.step) this.expr(s.step);
                });
                return;
            case "case": {
                this.expr(s.selector);
                const start = this.last, ends = new Set(start);
                for (const c of s.cases) {
                    this.last = new Set(start);
                    this.item(c);
                    for (const e of this.last) ends.add(e);
                }
                this.last = ends;
                return;
            }
            case "call": {
                for (const a of s.args) this.expr(a);
                const sym = this.res.symOf.get(s);
                if (sym?.kind === "proc") this.call([sym.proc]);
                else if (this.res.callsAddress.has(s)) this.call([...this.res.byAddress]);
                return;
            }
            case "return":
                if (s.value) this.expr(s.value);
                if (this.owner) this.join(this.atExit, this.owner);
                this.last = new Set();
                return;
            case "label": {
                const scope = this.owner ? this.res.scopeOf.get(this.owner)! : this.res.global;
                const sym = scope.lookupLocal(s.name);
                if (sym && !s.linkage) this.either(this.last, this.atLabel.get(sym) ?? new Set());
                return;
            }
            case "goto": {
                const sym = this.res.symOf.get(s);
                if (sym?.kind === "label") this.join(this.atLabel, sym);
                this.last = new Set();
                return;
            }
        }
    }

    private call(procs: Proc[]): void {
        const before = this.last, after: Last = new Set();
        for (const p of procs) {
            if (isElsewhere(p)) continue;       // leaves an unknown flag behind
            this.last = before;
            this.join(this.atEntry, p);
            for (const e of this.atExit.get(p) ?? []) after.add(e);
        }
        this.last = after;
    }

    private target(t: LValue): void {
        if (t.kind === "index") this.expr(t.index, false);
        if (t.kind === "member") for (const i of [t.index, t.memberIndex]) if (i) this.expr(i, false);
    }

    // `counts` is false inside an index.
    private expr(e: Expr, counts = true): void {
        if (this.res.constOf.has(e) || this.isConst(e)) return;
        const done = (): void => { if (counts) this.last = new Set([e]); };
        switch (e.kind) {
            case "num": case "str": case "list": return;
            case "addrOf": if (e.target) this.target(e.target); return;
            case "index": case "member": this.target(e); return;
            case "un": this.expr(e.arg, counts); return;
            case "embed": this.expr(e.value, counts); this.target(e.target); return;
            case "ref": case "call": {
                const sym = this.res.symOf.get(e), args = e.kind === "call" ? e.args : [];
                if (sym && sym.kind !== "proc") { for (const a of args) this.expr(a, false); return; }
                const known = this.res.predeclared.get(e);
                const sum = known === "DEC" ? args[0]! : null;
                if (sum?.kind === "bin" && (sum.op === "+" || sum.op === "PLUS")) {
                    // One operation with the sum in it.
                    this.expr(sum.lhs, counts);
                    this.expr(sum.rhs, counts);
                    if (sum.op === "PLUS") this.use(sum);
                } else for (const a of args) this.expr(a, counts);
                if (this.uses(e)) this.use(e);
                if (known === "DEC") done();
                if ((known === "SCL" || known === "SCR") && !this.isZero(args[1]!)) {
                    const before = this.last;
                    done();
                    if (!this.isConst(args[1]!)) this.either(before, this.last);
                }
                if (sym) this.call([sym.proc]);
                return;
            }
            case "bin": {
                // A condition does not skip a right side that saves its carry.
                this.expr(e.lhs, counts);
                this.expr(e.rhs, counts);
                if (this.uses(e)) this.use(e);
                if (["+", "-", "PLUS", "MINUS"].includes(e.op)) done();
                return;
            }
            case "builtin": {
                for (const a of e.args) this.expr(a, counts);
                if (e.name === "LOW" || e.name === "HIGH") return;
                // Shifting by nothing leaves the carry as it was.
                if (this.isZero(e.args[1]!)) return;
                const before = this.last;
                done();
                if (!this.isConst(e.args[1]!)) this.either(before, this.last);
                return;
            }
        }
    }
}

import type { Decl, Item, LValue, Proc, Program, Stmt } from "./ast.ts";
import { canReach, type Resolution, type Scope, type Sym } from "./sema.ts";

/*  Which variables a piece of the program reads and writes, including
    through the procedures it calls.  Codegen asks this before it keeps a
    variable in a register for the length of a loop.                     */

type Node = { kind: string };

export type LoopUsage = {
    // No loops inside, and no labels that could be jumped to.
    simple: boolean;
    touched: Set<Decl>;     // by the loop itself
    written: Set<Decl>;     // by the loop itself
    outside: Set<Decl>;     // by the procedures it may call
};

export class Usage {
    private readonly addressed = new Set<Decl>();
    private readonly byProc = new Map<Proc, Set<Decl>>();

    constructor(program: Program, private readonly res: Resolution) {
        for (const node of nodes(program)) {
            if (node.kind !== "addrOf") continue;
            const decl = this.declOf(res.symOf.get(node as LValue & Node));
            if (decl) this.addressed.add(decl);
        }
        for (const [proc, scope] of res.scopeOf) this.byProc.set(proc, this.direct(proc.body, scope).touched);
    }

    // Only named accesses can reach it: not at a fixed address, not pointed at.
    isPrivate(d: Decl): boolean {
        return d.at === undefined && d.based === undefined && !this.addressed.has(d);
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
        const simple = ![...nodes(parts)].some((n) => ["while", "iter", "label"].includes(n.kind));
        return { simple, touched, written, outside };
    }

    // Can `from` get to `to` through an external routine?  Such a routine may
    // call any procedure whose address is taken.
    private callsBack(from: Proc, to: Proc): boolean {
        const external = [...this.byProc.keys()].some((p) => p.at !== undefined && canReach(this.res, from, p));
        return external && [...this.res.addressTaken].some((p) => canReach(this.res, p, to));
    }

    private direct(items: unknown, scope: Scope): { touched: Set<Decl>; written: Set<Decl>; called: Set<Proc> } {
        const touched = new Set<Decl>(), written = new Set<Decl>(), called = new Set<Proc>();
        const touch = (sym: Sym | undefined): void => {
            if (sym?.kind === "proc") called.add(sym.proc);
            const decl = this.declOf(sym);
            if (!decl) return;
            touched.add(decl);
            const pointer = this.declOf(this.res.baseOf.get(decl));
            if (pointer) touched.add(pointer);
        };
        for (const node of nodes(items)) {
            touch(this.res.symOf.get(node as LValue & Node));
            const s = node as Item;
            if (s.kind === "call") touch(scope.lookup(s.name));
            else if (s.kind === "iter") {
                touch(scope.lookup(s.var));
                const counter = this.declOf(scope.lookup(s.var));
                if (counter) written.add(counter);
            } else if (s.kind === "assign") {
                for (const t of s.targets) {
                    const decl = this.declOf(this.res.symOf.get(t));
                    if (decl) written.add(decl);
                }
            }
        }
        return { touched, written, called };
    }

    private declOf(sym: Sym | undefined): Decl | undefined {
        return sym?.kind === "var" || sym?.kind === "param" ? sym.decl : undefined;
    }
}

// Every tree node under `x`, itself included.
function* nodes(x: unknown): Generator<Node> {
    if (typeof x !== "object" || x === null) return;
    if (!Array.isArray(x) && typeof (x as Stmt).kind === "string") yield x as Node;
    for (const [key, value] of Object.entries(x)) if (key !== "pos") yield* nodes(value);
}

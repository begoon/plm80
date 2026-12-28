import type { Decl, Proc } from "./ast.ts";
import type { Resolution, Sym } from "./sema.ts";

/*  Assigns every symbol its own asm label.

    Names follow the documented scheme: `foo` for globals and procedures,
    `proc_name` for parameters, locals and labels inside a procedure.  Two
    symbols can still want the same text (global A_B, local B of A), so a
    taken or reserved name gets a numeric suffix.  Slots of AT procedures
    are named first because hand-written shims refer to them.            */

// Words asm8 does not accept as labels, plus the program entry point.
const RESERVED = new Set(["equ", "high", "low", "start"]);
// Labels made up by codegen (L12_while) and the runtime (rt_div8).
const GENERATED = /^(l\d+_|rt_)/;

export class Labels {
    private readonly byNode = new Map<Decl | Proc | Sym, string>();
    private readonly taken = new Set<string>();

    constructor(res: Resolution) {
        const { procs } = res;
        const addLocals = (proc: Proc): void => {
            for (const d of res.declsOf.get(proc)!) this.add(d, `${proc.name}_${d.name}`);
        };
        for (const proc of procs) this.add(proc, proc.name);
        for (const proc of procs) if (proc.at !== undefined) addLocals(proc);
        for (const d of res.declsOf.get(null)!) this.add(d, d.name);
        for (const proc of procs) if (proc.at === undefined) addLocals(proc);
        this.add(res.memory, res.memory.name);

        for (const sym of res.global.symbols()) {
            if (sym.kind === "label") this.add(sym, sym.name);
        }
        for (const proc of procs) {
            for (const sym of res.scopeOf.get(proc)!.symbols()) {
                if (sym.kind === "label") this.add(sym, `${proc.name}_${sym.name}`);
            }
        }
    }

    // `decl` is part of something that has a label: `place` is that label, and
    // maybe a distance from it.
    alias(decl: Decl, place: string): void { this.byNode.set(decl, place); }

    ofDecl(decl: Decl): string { return this.get(decl); }
    ofProc(proc: Proc): string { return this.get(proc); }
    ofSym(sym: Sym): string {
        if (sym.kind === "proc") return this.get(sym.proc);
        return this.get(sym.kind === "label" ? sym : sym.decl);
    }

    private get(node: Decl | Proc | Sym): string {
        const label = this.byNode.get(node);
        if (!label) throw new Error("internal: symbol has no asm label");
        return label;
    }

    private add(node: Decl | Proc | Sym, name: string): void {
        const base = name.toLowerCase();
        let label = base;
        for (let n = 2; this.taken.has(label) || RESERVED.has(label) || GENERATED.test(label); n++) {
            label = GENERATED.test(base) ? `u_${base}_${n}` : `${base}_${n}`;
        }
        this.taken.add(label);
        this.byNode.set(node, label);
    }
}

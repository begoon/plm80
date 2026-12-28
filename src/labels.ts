import { isElsewhere, type Decl, type Proc } from "./ast.ts";
import type { Resolution, Sym } from "./sema.ts";

/*  Assigns every symbol its own asm label.

    Names follow the documented scheme: `foo` for globals and procedures,
    `proc_name` for parameters, locals and labels inside a procedure.  Two
    symbols can still want the same text (global A_B, local B of A), so a
    taken or reserved name gets a numeric suffix.  Slots of AT procedures
    are named first because hand-written shims refer to them, and so is
    what is PUBLIC.  What is
    EXTERNAL has the plain name even inside a procedure, and the same one
    each time it is declared.                                            */

// Words asm8 does not accept as labels, plus the program entry point.
const RESERVED = new Set(["equ", "high", "low", "start"]);
// Labels made up by codegen (L12_while) and the runtime (rt_div8).
const GENERATED = /^(l\d+_|rt_)/;

export class Labels {
    private readonly byNode = new Map<Decl | Proc | Sym, string>();
    private readonly taken = new Set<string>();
    // Labels of what other files define, by name.
    readonly externals = new Map<string, string>();

    constructor(res: Resolution) {
        const { procs } = res;
        const addLocals = (proc: Proc): void => {
            for (const d of res.declsOf.get(proc)!) this.add(d, `${proc.name}_${d.name}`);
        };
        this.addExternals(res);
        for (const proc of procs) if (proc.linkage === "public") this.add(proc, proc.name);
        for (const d of res.declsOf.get(null)!) if (d.linkage === "public") this.add(d, d.name);
        for (const proc of procs) if (proc.linkage !== "external") this.add(proc, proc.name);
        for (const proc of procs) if (isElsewhere(proc)) addLocals(proc);
        for (const d of res.declsOf.get(null)!) this.add(d, d.name);
        for (const proc of procs) if (!isElsewhere(proc)) addLocals(proc);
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

    private addExternals(res: Resolution): void {
        const first = new Map<string, Proc | null>();
        const share = (node: Decl | Proc | Sym, name: string, proc: Proc | null): void => {
            if (!first.has(name)) { this.add(node, name); first.set(name, proc); this.externals.set(name, this.get(node)); return; }
            this.byNode.set(node, this.externals.get(name)!);
        };
        const slots = (p: Proc): Decl[] => p.params.map((n) => res.declsOf.get(p)!.find((d) => d.name === n)!);
        for (const p of res.procs) {
            if (p.linkage !== "external") continue;
            const known = first.get(p.name);
            share(p, p.name, p);
            // The parameters too are one set of slots, whatever they are called.
            if (known) slots(p).forEach((d, i) => { const other = slots(known)[i]; if (other) this.byNode.set(d, this.get(other)); });
            else for (const d of slots(p)) this.add(d, `${p.name}_${d.name}`);
        }
        for (const d of [...res.declsOf.values()].flat()) if (d.linkage === "external") share(d, d.name, null);
        for (const scope of [res.global, ...res.modules.values(), ...res.scopeOf.values()]) {
            for (const sym of scope.symbols()) if (sym.kind === "label" && sym.linkage) share(sym, sym.name, null);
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
        if (this.byNode.has(node)) return;
        const base = name.toLowerCase();
        let label = base;
        for (let n = 2; this.taken.has(label) || RESERVED.has(label) || GENERATED.test(label); n++) {
            label = GENERATED.test(base) ? `u_${base}_${n}` : `${base}_${n}`;
        }
        this.taken.add(label);
        this.byNode.set(node, label);
    }
}

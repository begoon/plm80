import { op, type Line } from "./asm.ts";

/*  Local clean-up of the instruction stream.

    Two kinds of rewrite run until nothing changes:
      - jumps: threading, inversion, tail calls, unreachable code
      - loads: drop a load of A or HL that already holds the value

    `isVolatile` names memory the program does not own alone (AT variables:
    device registers, or windows onto other variables).  Reads of it are
    never dropped, and a write to it may change any variable.            */

type Op = Extract<Line, { kind: "op" }>;

const INVERSE: Record<string, string> = {
    jz: "jnz", jnz: "jz", jc: "jnc", jnc: "jc",
};
const GENERATED = /^L\d+_/;
const SETS_ZERO_FROM_A = new Set([
    "add", "adi", "adc", "aci", "sub", "sui", "sbb", "sbi", "ana", "ani", "ora", "ori", "xra", "xri",
]);
const CHANGES_ONLY_A = new Set([...SETS_ZERO_FROM_A, "rlc", "rrc", "ral", "rar", "cma"]);

export function peephole(lines: Line[], isVolatile: (label: string) => boolean): Line[] {
    let code = lines;
    for (;;) {
        const before = code.length;
        const jumps = simplifyJumps(code);
        code = dropLoads(jumps.code, isVolatile);
        if (!jumps.changed && code.length === before) return code;
    }
}

function isOp(l: Line | undefined, ...names: string[]): l is Op {
    return l?.kind === "op" && names.includes(l.op);
}
function isJump(l: Line | undefined): l is Op {
    return isOp(l, "jmp") || isCondJump(l);
}
function isCondJump(l: Line | undefined): l is Op {
    return l?.kind === "op" && l.op in INVERSE;
}

function simplifyJumps(input: Line[]): { code: Line[]; changed: boolean } {
    let changed = false;
    const referenced = new Set<string>();
    for (const l of input) if (l.kind === "op") for (const a of l.args) referenced.add(a);
    const code = input.filter((l) => l.kind !== "label" || !GENERATED.test(l.name) || referenced.has(l.name));

    // First instruction executed after each label.
    const landing = new Map<string, Op>();
    let next: Op | undefined;
    for (let i = code.length - 1; i >= 0; i--) {
        const l = code[i]!;
        if (l.kind === "op") next = l;
        else if (l.kind === "label" && next) landing.set(l.name, next);
    }
    const finalTarget = (label: string): string => {
        const seen = new Set<string>();
        for (let t = label; ; ) {
            const at = landing.get(t);
            if (seen.has(t) || !isOp(at, "jmp")) return t;
            seen.add(t);
            t = at.args[0]!;
        }
    };
    const reaches = (from: number, label: string): boolean => {
        for (let i = from; ; i++) {
            const l = code[i];
            if (l?.kind === "label" && l.name === label) return true;
            if (l?.kind !== "label") return false;
        }
    };

    const out: Line[] = [];
    for (let i = 0; i < code.length; i++) {
        const l = code[i]!;
        const prev = out.at(-1);
        const following = code[i + 1];
        if (l.kind !== "op") { out.push(l); continue; }

        // Nothing falls through an unconditional transfer.
        if (isOp(prev, "jmp", "ret", "pchl") && !isOp(l, "dw", "ds", "org")) { changed = true; continue; }

        if (isJump(l)) {
            const target = finalTarget(l.args[0]!);
            if (reaches(i + 1, l.args[0]!)) { changed = true; continue; }
            if (isOp(landing.get(target), "ret")) {
                out.push(op(l.op === "jmp" ? "ret" : `r${l.op.slice(1)}`));
                changed = true;
                continue;
            }
            // jz A / jmp B / A:  ->  jnz B / A:
            if (isCondJump(l) && isOp(following, "jmp") && reaches(i + 2, l.args[0]!)) {
                out.push(op(INVERSE[l.op]!, following.args[0]!));
                changed = true;
                i++;
                continue;
            }
            if (target !== l.args[0]) { out.push(op(l.op, target)); changed = true; continue; }
        }
        if (isOp(l, "call") && nextOpIs(code, i + 1, "ret")) {
            out.push(op("jmp", l.args[0]!));
            changed = true;
            continue;
        }
        if (isOp(l, "xchg") && isOp(prev, "xchg")) { out.pop(); changed = true; continue; }
        if (isOp(l, "mov") && isOp(prev, "mov") && l.args[0] === prev.args[1] && l.args[1] === prev.args[0]) {
            changed = true;
            continue;
        }
        if (isOp(l, "ora") && l.args[0] === "a" && isOp(following, "jz", "jnz") && zeroFlagShowsA(prev)) {
            changed = true;
            continue;
        }
        out.push(l);
    }
    return { code: out, changed: changed || out.length !== input.length };
}

function nextOpIs(code: Line[], from: number, name: string): boolean {
    let i = from;
    while (code[i]?.kind === "label") i++;
    return isOp(code[i], name);
}

function zeroFlagShowsA(l: Line | undefined): boolean {
    if (l?.kind !== "op") return false;
    return SETS_ZERO_FROM_A.has(l.op) || (isOp(l, "inr", "dcr") && l.args[0] === "a");
}

// What A and HL are known to hold: "=v" for a constant, "@x" for variable x.
class Known {
    a = new Set<string>();
    hl = new Set<string>();

    forget(): void { this.a.clear(); this.hl.clear(); }

    // Memory changed: at `label` (with its whole variable), or anywhere.
    memoryChanged(label?: string): void {
        for (const facts of [this.a, this.hl]) {
            for (const f of facts) {
                if (f[0] === "@" && (label === undefined || baseLabel(f.slice(1)) === baseLabel(label))) facts.delete(f);
            }
        }
    }
}

function baseLabel(label: string): string { return label.split(/[+-]/)[0]!; }

function constant(text: string): string {
    return /^\d[0-9a-f]*h$/i.test(text) ? `=${parseInt(text, 16)}` : `=${text}`;
}

function dropLoads(code: Line[], isVolatile: (label: string) => boolean): Line[] {
    const known = new Known();
    return code.filter((l) => {
        if (l.kind === "text") return true;
        if (l.kind === "label") { known.forget(); return true; }
        const [x = "", y = ""] = l.args;
        const load = (facts: Set<string>, fact: string, keep: boolean): boolean => {
            if (facts.has(fact)) return false;
            facts.clear();
            if (keep) facts.add(fact);
            return true;
        };
        const store = (facts: Set<string>): boolean => {
            const shared = isVolatile(baseLabel(x));
            known.memoryChanged(shared ? undefined : x);
            if (!shared) facts.add(`@${x}`);
            return true;
        };
        const written = (reg: string): true => {
            if (reg === "a") known.a.clear();
            if (reg === "h" || reg === "l") known.hl.clear();
            if (reg === "m") known.memoryChanged();
            return true;
        };
        switch (l.op) {
            case "lda": return load(known.a, `@${x}`, !isVolatile(baseLabel(x)));
            case "lhld": return load(known.hl, `@${x}`, !isVolatile(baseLabel(x)));
            case "sta": return store(known.a);
            case "shld": return store(known.hl);
            case "mvi": return x === "a" ? load(known.a, constant(y), true) : written(x);
            case "lxi": return x === "h" ? load(known.hl, constant(y), true) : true;
            case "mov": case "inr": case "dcr": case "inx": case "dcx": return written(x);
            case "dad": case "xchg": return written("h");
            case "pop": return written(x === "psw" ? "a" : x);
            case "in": return written("a");
            case "out": case "push": case "cmp": case "cpi": case "jz": case "jnz": case "jc": case "jnc":
            case "rz": case "rnz": case "rc": case "rnc": return true;
        }
        if ((l.op === "ora" || l.op === "ana") && x === "a") return true;
        if (CHANGES_ONLY_A.has(l.op)) return written("a");
        known.forget();
        return true;
    });
}

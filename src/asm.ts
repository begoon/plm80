/*  Instruction stream produced by codegen.  Keeping instructions as data
    rather than text lets passes inspect and rewrite them; `format` turns
    the stream into asm8 source.                                         */

export type Line =
    | { kind: "op"; op: string; args: string[] }
    | { kind: "label"; name: string }
    | { kind: "text"; text: string };

export function op(name: string, ...args: string[]): Line {
    return { kind: "op", op: name, args };
}

export function format(lines: Line[]): string {
    return lines.map(formatLine).join("\n") + "\n";
}

function formatLine(l: Line): string {
    switch (l.kind) {
        case "text": return l.text;
        case "label": return `${l.name}:`;
        case "op":
            return l.args.length === 0 ? `    ${l.op}` : `    ${l.op.padEnd(4)} ${l.args.join(", ")}`;
    }
}

// Runtime helpers are written as asm text; read them into the same form.
export function parseAsm(source: string): Line[] {
    return source.split("\n").map((raw): Line => {
        const text = raw.trim();
        if (text.endsWith(":")) return { kind: "label", name: text.slice(0, -1) };
        const [name, ...rest] = text.split(/\s+/);
        const args = rest.join(" ");
        return op(name!, ...(args === "" ? [] : args.split(/,\s*/)));
    });
}

const CYCLES: Record<string, number> = {
    lxi: 10, lda: 13, sta: 13, lhld: 16, shld: 16, inx: 5, dcx: 5, dad: 10, xchg: 4, push: 11, pop: 10,
    jmp: 10, jz: 10, jnz: 10, jc: 10, jnc: 10, call: 17, ret: 10, rz: 8, rnz: 8, rc: 8, rnc: 8, pchl: 5, sphl: 5, in: 10, out: 10,
};
const LONG = new Set(["lxi", "lda", "sta", "lhld", "shld", "jmp", "jz", "jnz", "jc", "jnc", "call"]);
const IMMEDIATE = new Set(["mvi", "adi", "aci", "sui", "sbi", "ani", "ori", "xri", "cpi", "in", "out"]);

// Time and space of straight-line code; conditional returns count as half taken.
export function cost(lines: Line[]): { cycles: number; bytes: number } {
    let cycles = 0, bytes = 0;
    for (const l of lines) {
        if (l.kind !== "op") continue;
        const m = l.args.includes("m"), immediate = IMMEDIATE.has(l.op);
        bytes += LONG.has(l.op) ? 3 : immediate ? 2 : 1;
        if (l.op === "mov") cycles += m ? 7 : 5;
        else if (l.op === "mvi") cycles += m ? 10 : 7;
        else if (l.op === "inr" || l.op === "dcr") cycles += m ? 10 : 5;
        else cycles += CYCLES[l.op] ?? (m || immediate ? 7 : 4);
    }
    return { cycles, bytes };
}

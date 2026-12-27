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

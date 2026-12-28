import { where, type Pos } from "./token.ts";

/*  Control lines: a `$` in the first column makes the line an instruction to
    the compiler, as in Intel's PL/M-80.

        $INCLUDE (:F1:FCB.LIT)          the drive is ignored
        $SET (DEBUG, SIZE = 3)          $RESET (DEBUG)
        $IF DEBUG AND SIZE > 2  ...  $ELSEIF ...  $ELSE  ...  $ENDIF

    A line may hold several.  All others, such as $TITLE or $Q=1, control the
    listing or Intel's own compiler and are skipped.                      */

export type Included = { name: string; text: string };

export type ControlOptions = {
    // Finds a file for $INCLUDE; `from` is the name of the file asking, if
    // that is known (`file`) or was itself included.
    include?: (name: string, from: string | undefined) => Included | null;
    // What positions call the source itself; needed if there are several.
    file?: string;
    // Switches set before the program starts.
    set?: Record<string, number>;
};

export class ControlError extends Error {
    constructor(message: string, readonly pos: Pos) {
        super(`${where(pos)}: ${message}`);
    }
}

export type Control = { name: string; args: string };

const TRUE = 0xff;

// The controls of one line, without its `$`.
export function readControls(line: string): Control[] {
    const found: Control[] = [];
    const next = /\s*([A-Za-z][\w$]*)\s*/y;
    for (let at = 0; ; ) {
        next.lastIndex = at;
        const m = next.exec(line);
        if (!m) return found;
        const name = m[1]!.toUpperCase();
        at = next.lastIndex;
        if (name === "IF" || name === "ELSEIF") { found.push({ name, args: line.slice(at) }); return found; }
        let args = "";
        if (line[at] === "(") {
            const start = at;
            // A string may contain parentheses.
            for (let depth = 0, quoted = false; at < line.length; at++) {
                if (line[at] === "'") quoted = !quoted;
                if (quoted) continue;
                if (line[at] === "(") depth++;
                if (line[at] === ")" && --depth === 0) break;
            }
            args = line.slice(start + 1, at);
            at++;
        } else if (line[at] === "=") {
            const value = /=\s*\S*/y;
            value.lastIndex = at;
            args = value.exec(line)![0];
            at = value.lastIndex;
        }
        found.push({ name, args });
    }
}

export class Switches {
    private readonly values = new Map<string, number>();
    constructor(initial: Record<string, number> = {}) {
        for (const [name, value] of Object.entries(initial)) this.values.set(plain(name), value);
    }

    // $SET (A, B = 3)
    set(args: string, pos: Pos): void {
        for (const part of args.split(",")) {
            const m = /^\s*([A-Za-z][\w$]*)\s*(?:=\s*(\w+)\s*)?$/.exec(part);
            const value = m?.[2] === undefined ? TRUE : toNumber(m[2]);
            if (!m || value === null) throw new ControlError(`expected $SET (NAME) or $SET (NAME = number)`, pos);
            this.values.set(plain(m[1]!), value);
        }
    }
    reset(args: string): void {
        for (const name of args.split(",")) this.values.set(plain(name.trim()), 0);
    }

    // The condition of an $IF.  Like that of an IF, it is true if the lowest
    // bit is set.  A switch never set is 0.
    test(text: string, pos: Pos): boolean {
        const toks = text.replace(/\/\*.*?\*\//g, " ").match(/[\w$]+|<>|<=|>=|\S/g) ?? [];
        let i = 0;
        const fail = (): never => { throw new ControlError(`cannot understand the condition '${text.trim()}'`, pos); };
        const word = (w: string): boolean => {
            if (toks[i]?.toUpperCase() !== w) return false;
            i++;
            return true;
        };
        const term = (): number => {
            if (word("(")) { const v = or(); if (!word(")")) fail(); return v; }
            const t = toks[i++];
            if (t === undefined) return fail();
            if (/^\d/.test(t)) return toNumber(t) ?? fail();
            return /^[A-Za-z]/.test(t) ? this.values.get(plain(t)) ?? 0 : fail();
        };
        const relation = (): number => {
            const a = term();
            for (const [op, holds] of RELATIONS) if (word(op)) return holds(a, term()) ? TRUE : 0;
            return a;
        };
        const not = (): number => word("NOT") ? ~not() & 0xffff : relation();
        const and = (): number => { let v = not(); while (word("AND")) v &= not(); return v; };
        const or = (): number => {
            let v = and();
            for (;;) {
                if (word("OR")) v |= and();
                else if (word("XOR")) v ^= and();
                else return v;
            }
        };
        const value = or();
        if (i < toks.length) fail();
        return (value & 1) === 1;
    }
}

const RELATIONS: [string, (a: number, b: number) => boolean][] = [
    ["=", (a, b) => a === b], ["<>", (a, b) => a !== b], ["<=", (a, b) => a <= b],
    [">=", (a, b) => a >= b], ["<", (a, b) => a < b], [">", (a, b) => a > b],
];

function plain(name: string): string { return name.replaceAll("$", "").toUpperCase(); }

function toNumber(text: string): number | null {
    const hex = /^(\d[\da-f]*)h$/i.exec(text);
    if (hex) return parseInt(hex[1]!, 16);
    return /^\d+$/.test(text) ? parseInt(text, 10) : null;
}

// ":F1:FCB.LIT" -> "FCB.LIT"
export function withoutDrive(name: string): string { return name.trim().replace(/^:\w+:/, ""); }

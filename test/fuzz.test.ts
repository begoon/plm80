import { expect, test } from "bun:test";
import { runPlm } from "./sim.ts";

/*  Differential test: random expressions are compiled and executed, then
    compared with a direct evaluation of the language rules.

    Width rule under test: arithmetic runs in 16 bits if either operand is
    a word or the result is wanted as a word, otherwise in 8 bits.
    Comparisons look only at their own operands.                        */

type Width = 8 | 16;
type Node = { text: string; width: Width; eval(want: Width): number };

let divByZero = false;

const mask = (v: number, w: Width): number => v & (w === 8 ? 0xff : 0xffff);

function rng(seed: number): (n: number) => number {
    let s = seed;
    return (n) => {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        return Math.floor((s / 2 ** 32) * n);
    };
}

const BYTES = { X: 0, Y: 0, Z: 0 };
const WORDS = { U: 0, V: 0, W: 0 };
const BA = [3, 200, 77, 255, 0, 128, 19, 64];
const WA = [1000, 65535, 0, 256, 255, 40000, 7, 32768];

function gen(rand: (n: number) => number, depth: number): Node {
    const pick = <T>(xs: readonly T[]): T => xs[rand(xs.length)]!;
    const leaf = (): Node => {
        switch (rand(6)) {
            case 0: case 1: {
                const name = pick(["X", "Y", "Z"] as const), v = BYTES[name];
                return { text: name, width: 8, eval: () => v };
            }
            case 2: case 3: {
                const name = pick(["U", "V", "W"] as const), v = WORDS[name];
                return { text: name, width: 16, eval: (w) => mask(v, w) };
            }
            case 4: {
                const v = pick([0, 1, 2, 3, 5, 7, 8, 10, 16, 100, 128, 255]);
                return { text: String(v), width: 8, eval: () => v };
            }
            default: {
                const v = pick([256, 257, 300, 1000, 4096, 32768, 65535]);
                return { text: String(v), width: 16, eval: (w) => mask(v, w) };
            }
        }
    };
    if (depth === 0) return leaf();
    const kind = rand(12);
    if (kind === 0) return leaf();
    if (kind === 1) {
        const wide = rand(2) === 1, table = wide ? WA : BA;
        const off = rand(4), name = pick(["I", "J"] as const), i = { I: 1, J: 4 }[name];
        const v = table[i + off]!;
        const text = `${wide ? "WA" : "BA"}(${rand(3) === 0 ? String(i + off) : off ? `${name} + ${off}` : name})`;
        return { text, width: wide ? 16 : 8, eval: (w) => mask(v, w) };
    }
    const a = gen(rand, depth - 1);
    if (kind === 2) {
        const op = pick(["-", "NOT "]);
        return {
            text: `(${op}(${a.text}))`, width: a.width,
            eval: (w) => {
                const at: Width = w === 16 || a.width === 16 ? 16 : 8;
                const v = a.eval(at);
                return mask(op === "-" ? -v : ~v, w);
            },
        };
    }
    if (kind === 3) {
        const op = pick(["LOW", "HIGH"]);
        return {
            text: `${op}(${a.text})`, width: 8,
            eval: () => op === "LOW" ? a.eval(a.width) & 0xff : a.eval(a.width) >> 8,
        };
    }
    if (kind === 4) {
        const n = rand(8), op = pick(["SHL", "SHR"]);
        const count = rand(2) === 1 ? `N${n}` : String(n);
        return {
            text: `${op}(${a.text}, ${count})`, width: a.width,
            eval: (w) => {
                const v = a.eval(a.width);
                return mask(mask(op === "SHL" ? v << n : v >> n, a.width), w);
            },
        };
    }
    const b = gen(rand, depth - 1);
    if (kind === 5) return { text: `ID(${a.text}, ${b.text})`, width: 16, eval: (w) => mask(a.eval(16) - b.eval(16), w) };
    if (kind === 6 || kind === 7) {
        const op = pick(["=", "<>", "<", ">", "<=", ">="]);
        const at: Width = a.width === 16 || b.width === 16 ? 16 : 8;
        return {
            text: `(${a.text} ${op} ${b.text})`, width: 8,
            eval: () => {
                const x = a.eval(at), y = b.eval(at);
                const t = { "=": x === y, "<>": x !== y, "<": x < y, ">": x > y, "<=": x <= y, ">=": x >= y }[op];
                return t ? 255 : 0;
            },
        };
    }
    const op = pick(["+", "-", "*", "/", "MOD", "AND", "OR", "XOR"]);
    const node: Node = {
        text: `(${a.text} ${op} ${b.text})`, width: a.width === 16 || b.width === 16 ? 16 : 8,
        eval: (w) => {
            const at: Width = w === 16 || node.width === 16 ? 16 : 8;
            const x = a.eval(at), y = b.eval(at);
            switch (op) {
                case "+": return mask(x + y, w);
                case "-": return mask(x - y, w);
                case "*": return mask(Math.imul(x, y), w);
                case "AND": return mask(x & y, w);
                case "OR": return mask(x | y, w);
                case "XOR": return mask(x ^ y, w);
            }
            if (y === 0) { divByZero = true; return 0; }   // undefined in PL/M
            return mask(op === "/" ? Math.floor(x / y) : x % y, w);
        },
    };
    return node;
}

function program(e: string): string {
    const init = Object.entries({ ...BYTES, ...WORDS }).map(([k, v]) => `${k} = ${v};`).join(" ");
    const counts = [0, 1, 2, 3, 4, 5, 6, 7];
    return `
        DECLARE R ADDRESS AT (0E000H); DECLARE Q BYTE AT (0E002H); DECLARE C BYTE AT (0E003H); DECLARE L BYTE AT (0E004H);
        DECLARE OUT ADDRESS(4) AT (0E010H); DECLARE BOUT BYTE(8) AT (0E020H);
        DECLARE (X, Y, Z, I, J) BYTE; DECLARE (U, V, W) ADDRESS;
        DECLARE (${counts.map((n) => `N${n}`).join(", ")}) BYTE;
        DECLARE BA BYTE(8) INITIAL(${BA.join(", ")}); DECLARE WA ADDRESS(8) INITIAL(${WA.join(", ")});
        ID: PROCEDURE(A, B) ADDRESS; DECLARE (A, B) ADDRESS; RETURN A - B; END ID;
        ${init} I = 1; J = 4; ${counts.map((n) => `N${n} = ${n};`).join(" ")}
        R = ${e};
        Q = 0 + (${e});
        OUT(I + 1) = ${e};
        BOUT(J) = 0 + (${e});
        C = 2; IF ${e} THEN C = 1;
        L = 0; DO WHILE (${e}) AND (L = 0); L = L + 1; END;
    `;
}

const CASES = Number(process.env.FUZZ_CASES ?? 1500);
const SEED = Number(process.env.FUZZ_SEED ?? 1);

test(`${CASES} random expressions match the reference evaluator`, () => {
    const rand = rng(SEED);
    let checked = 0;
    for (let n = 0; n < CASES; n++) {
        for (const k of ["X", "Y", "Z"] as const) BYTES[k] = [0, 1, 127, 128, 255, rand(256)][rand(6)]!;
        for (const k of ["U", "V", "W"] as const) WORDS[k] = [0, 1, 255, 256, 65535, rand(65536)][rand(6)]!;
        const e = gen(rand, 1 + rand(4));
        const want16 = e.eval(16), want8 = e.eval(8);
        const run = (): Record<string, number> | string => {
            try {
                const r = runPlm(program(e.text), 3_000_000);
                return {
                    word: r.word(0xe000), byte: r.byte(0xe002),
                    wordElement: r.word(0xe014), byteElement: r.byte(0xe024),
                    branch: r.byte(0xe003), loop: r.byte(0xe004),
                };
            } catch (err) { return String(err); }
        };
        if (!isSafe(e)) continue;
        checked++;
        const got = run();
        const want = { word: want16, byte: want8, wordElement: want16, byteElement: want8, branch: want8 ? 1 : 2, loop: want8 ? 1 : 0 };
        const where = `case ${n}: ${e.text} with ${JSON.stringify({ ...BYTES, ...WORDS })}`;
        expect([where, got]).toEqual([where, want]);
    }
    expect(checked).toBeGreaterThan(CASES / 2);
}, 120_000);

// Division by zero is only discovered while evaluating, at any depth.
function isSafe(e: Node): boolean {
    divByZero = false;
    e.eval(16); e.eval(8);
    return !divByZero;
}

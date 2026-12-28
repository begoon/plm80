import { expect, test } from "bun:test";
import { runPlm, type Interrupts } from "./sim.ts";

/*  Differential test: random expressions are compiled and executed, then
    compared with a direct evaluation of the language rules.

    Width rule under test: arithmetic runs in 16 bits if either operand is
    a word or the result is wanted as a word, otherwise in 8 bits.
    Comparisons look only at their own operands.                        */

type Width = 8 | 16;
type Node = { text: string; width: Width; eval(want: Width): number };

let divByZero = false;
let embeds = false;     // generate assignments inside expressions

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
// ST(4) STRUCTURE (B BYTE, W ADDRESS, N(3) BYTE); PST is the same, BASED.
const ST = [0, 1, 2, 3].map((i) => ({ B: 60 * i + 5, W: [9, 700, 65000, 256][i]!, N: [i, 128 + i, 255 - i] }));
const ST_INIT = (): string => ST.map((s) => [s.B, s.W, ...s.N].join(", ")).join(", ");
const ST_DECL = `
        DECLARE PTR ADDRESS; DECLARE PST BASED PTR (4) STRUCTURE (B BYTE, W ADDRESS, N(3) BYTE);`;

const portValue = (n: number): number => (n * 167 + 13) & 0xff;

// What ADD and DAA make of two bytes.
function decimalSum(x: number, y: number): number {
    let sum = x + y;
    if ((sum & 15) > 9 || (x & 15) + (y & 15) > 15) sum += 6;
    return (sum > 0x9f || x + y > 0xff ? sum + 0x60 : sum) & 0xff;
}

function gen(rand: (n: number) => number, depth: number): Node {
    const pick = <T>(xs: readonly T[]): T => xs[rand(xs.length)]!;
    const leaf = (): Node => {
        switch (rand(6)) {
            case 0: case 1: {
                const name = pick(["X", "Y", "Z"] as const);
                return { text: name, width: 8, eval: () => BYTES[name] };
            }
            case 2: case 3: {
                const name = pick(["U", "V", "W"] as const);
                return { text: name, width: 16, eval: (w) => mask(WORDS[name], w) };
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
    if (embeds && rand(12) === 0) {
        const wide = rand(2) === 1, v = gen(rand, depth - 1);
        const b = pick(["X", "Y", "Z"] as const), w = pick(["U", "V", "W"] as const);
        if (rand(3) === 0) {
            const text = /^\d+$/.test(v.text) ? `(0 + ${v.text})` : v.text, i = pick(["X", "Y", "Z"] as const), width: Width = v.width;
            return {
                text: `(BA(${i} AND 7) := ${text})`, width,
                eval: (want) => {
                    const to = BYTES[i] & 7, value = v.eval(width);
                    BA[to] = mask(value, 8);
                    return mask(value, want);
                },
            };
        }
        const text = /^\d+$/.test(v.text) ? `(0 + ${v.text})` : v.text, width: Width = wide || v.width === 16 ? 16 : 8;
        return {
            text: `(${wide ? w : b} := ${text})`, width,
            eval: (want) => {
                const value = v.eval(width);
                if (wide) WORDS[w] = value; else BYTES[b] = mask(value, 8);
                return mask(value, want);
            },
        };
    }
    const kind = rand(14);
    if (kind === 0) return leaf();
    if (kind === 13) {
        if (rand(4) === 0) {
            const n = rand(256);
            return { text: `INPUT(${n})`, width: 8, eval: () => portValue(n) };
        }
        if (rand(3) === 0) {
            const [text, value] = pick([
                ["LENGTH(BA)", 8], ["LAST(WA)", 7], ["SIZE(WA)", 16], ["SIZE(ST)", 24], ["LENGTH(PST.N)", 3], ["SIZE(U)", 2],
            ] as const);
            return { text, width: 8, eval: () => value };
        }
        const x = gen(rand, depth - 1), y = gen(rand, depth - 1);
        return { text: `DEC(${x.text} + ${y.text})`, width: 8, eval: () => decimalSum(x.eval(8), y.eval(8)) };
    }
    if (kind === 1) {
        const wide = rand(2) === 1, table = wide ? WA : BA;
        if (rand(8) === 0) return { text: wide ? "WA" : "BA", width: wide ? 16 : 8, eval: (w) => mask(table[0]!, w) };
        const off = rand(4), name = pick(["I", "J"] as const), i = { I: 1, J: 4 }[name];
        const text = `${wide ? "WA" : "BA"}(${rand(3) === 0 ? String(i + off) : off ? `${name} + ${off}` : name})`;
        return { text, width: wide ? 16 : 8, eval: (w) => mask(table[i + off]!, w) };
    }
    if (kind === 8) {
        const ptr = rand(2) === 1 ? "PST" : "ST", i = rand(4), j = rand(3), m = pick(["B", "W", "N"] as const);
        const outer = i > 0 && rand(2) === 1 ? (i === 1 ? "I" : `I + ${i - 1}`) : String(i);
        const inner = j > 0 && rand(2) === 1 ? (j === 1 ? "I" : `${j - 1} + I`) : String(j);
        return {
            text: `${ptr}(${outer}).${m}${m === "N" ? `(${inner})` : ""}`, width: m === "W" ? 16 : 8,
            eval: (w) => mask(m === "N" ? ST[i]!.N[j]! : ST[i]![m], w),
        };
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
        DECLARE ST(4) STRUCTURE (B BYTE, W ADDRESS, N(3) BYTE) INITIAL(${ST_INIT()}); ${ST_DECL}
        ID: PROCEDURE(A, B) ADDRESS; DECLARE (A, B) ADDRESS; RETURN A - B; END ID;
        PTR = .ST; ${init} I = 1; J = 4; ${counts.map((n) => `N${n} = ${n};`).join(" ")}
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
                const r = runPlm(program(e.text), 3_000_000, undefined, portValue);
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
        const want = { word: want16, byte: want8, wordElement: want16, byteElement: want8, branch: want8 & 1 ? 1 : 2, loop: want8 & 1 };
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

/*  Whole programs: statements run on the simulator and on this
    interpreter, then every variable is compared.                       */

// Uses every register, a helper routine, a loop and a procedure of its own.
const HANDLER = `
    DECLARE TAKEN ADDRESS AT (0E100H); DECLARE (HB, HC) BYTE; DECLARE (HW, HX) ADDRESS; DECLARE HA(4) ADDRESS;
    MIX: PROCEDURE (P, Q) ADDRESS; DECLARE (P, Q) ADDRESS; RETURN P * 3 + Q; END MIX;
    HANDLER: PROCEDURE INTERRUPT 7;
        TAKEN = TAKEN + 1;
        IF TAKEN AND 1 THEN RETURN;
        DO HB = 0 TO 2; HA(HB) = MIX(HW, HA(HB + 1)); HC = HC + HB; END;
        HW = HW / 7 + HC; HX = HX XOR HW;
    END HANDLER;
    TAKEN = 0; ENABLE;`;

// GO TO from a procedure to a label of the main program: `target` is set where
// one may be generated, and the jump is an exception here.
class Escape extends Error { constructor(readonly to: string) { super(); } }
const landing = (s: Step, label: string) => (): void => {
    try { s.run(); } catch (e) { if (!(e instanceof Escape) || e.to !== label) throw e; }
};
let target: string | null = null, inProc = 0;

let labels = 0;     // for unique GOTO targets
let readAfter = true;       // whether this program looks at counters after their loops
const running: { name: string; now(): number }[] = [];      // counters of the enclosing loops
type Step = { text: string; run(): void };

const B_NAMES = ["X", "Y", "Z"] as const, W_NAMES = ["U", "V", "W"] as const;

function genStmt(rand: (n: number) => number, depth: number, loops: number): Step {
    const pick = <T>(xs: readonly T[]): T => xs[rand(xs.length)]!;
    const value = (): Node => {
        const e = gen(rand, rand(3));
        return /^\d+$/.test(e.text) ? { ...e, text: `(0 + ${e.text})` } : e;
    };
    const block = (n: number): Step => {
        const steps = Array.from({ length: 1 + rand(n) }, () => genStmt(rand, depth - 1, loops));
        return { text: `DO; ${steps.map((s) => s.text).join(" ")} END;`, run: () => steps.forEach((s) => s.run()) };
    };
    if (target && inProc > 0 && rand(4) === 0) {
        const c = value(), to = target;
        return { text: `IF ${c.text} THEN GO TO ${to};`, run: () => { if (c.eval(8) & 1) throw new Escape(to); } };
    }
    if (target && loops > 0 && rand(6) === 0) {
        // A call that may end the loops around it, whatever they keep in registers.
        const c = value(), name = `IN${labels++}`, to = target;
        return {
            text: `DO; ${name}: PROCEDURE; IF ${c.text} THEN GO TO ${to}; END ${name}; CALL ${name}; END;`,
            run: () => { if (c.eval(8) & 1) throw new Escape(to); },
        };
    }
    if (depth > 0 && rand(12) === 0) {
        // A procedure with a label that those inside it jump to.
        const outer = target, name = `AR${labels++}`, label = `IS${labels++}`, was = inProc;
        target = label; inProc = 0;
        const s = block(3);
        target = outer; inProc = was + 1;
        const after = genStmt(rand, 0, loops);
        inProc = was;
        const run = landing(s, label);
        return {
            text: `DO; ${name}: PROCEDURE; ${s.text} ${label}: ${after.text} END ${name}; CALL ${name}; X = X + 1; END;`,
            run: () => { run(); after.run(); BYTES.X = mask(BYTES.X + 1, 8); },
        };
    }
    if (rand(16) === 0) {
        // Through an address the arguments are words, whatever the parameters are.
        const a = value(), b = value();
        return {
            text: `CALL PP(${a.text}, ${b.text});`,
            run: () => { const v = a.eval(16), w = b.eval(16); BYTES.X = mask(v, 8); WORDS.U = w; },
        };
    }
    if (depth > 0 && rand(10) === 0) {
        // A variable of the block hides the outer one, which must come back.
        const b = pick(["Y", "Z"] as const), v = rand(256), w = rand(65536), inner = block(3);
        return {
            text: `DO; DECLARE ${b} BYTE, V ADDRESS; ${b} = ${v}; V = ${w}; ${inner.text} X = X + ${b}; U = U + V; END;`,
            run: () => {
                const was = [BYTES[b], WORDS.V] as const;
                BYTES[b] = v; WORDS.V = w;
                try {
                    inner.run();
                    BYTES.X = mask(BYTES.X + BYTES[b], 8); WORDS.U = mask(WORDS.U + WORDS.V, 16);
                } finally { [BYTES[b], WORDS.V] = was; }
            },
        };
    }
    if (depth > 0 && rand(12) === 0) {
        // A procedure of the block, which sees everything around it.
        inProc++;
        const inner = block(3);
        inProc--;
        const between = genStmt(rand, 0, loops), name = `IN${labels++}`;
        return {
            text: `DO; ${name}: PROCEDURE; ${inner.text} END ${name}; CALL ${name}; ${between.text} CALL ${name}; END;`,
            run: () => { inner.run(); between.run(); inner.run(); },
        };
    }
    if (rand(8) === 0) {
        const e = value(), i = pick(B_NAMES), m = pick(["B", "W", "N"] as const), ptr = pick(["ST", "PST"]);
        const j = pick([0, 1, 2]);
        return {
            text: `${ptr}(${i} AND 3).${m}${m === "N" ? `(${j === 1 ? "I" : j})` : ""} = ${e.text};`,
            run: () => {
                const s = ST[BYTES[i] & 3]!, v = e.eval(m === "W" ? 16 : 8);
                if (m === "N") s.N[j] = v; else s[m] = v;
            },
        };
    }
    if (rand(12) === 0) {
        const n = pick([0, 1, 3, 4]), from = rand(4), to = rand(4), count = pick([String(n), `N${n}`, `(N${n} + N0)`]);
        return {
            text: `CALL MOVE(${count}, .BA(${from}), .BA(${to === 1 ? "I" : to}));`,
            run: () => { for (let i = 0; i < n; i++) BA[to + i] = BA[from + i]!; },
        };
    }
    switch (depth > 0 ? rand(10) : rand(6)) {
        case 0: case 1: {
            const t = pick(B_NAMES), e = value();
            return { text: `${t} = ${e.text};`, run: () => { BYTES[t] = e.eval(8); } };
        }
        case 2: {
            const t = pick(W_NAMES), e = value();
            return { text: `${t} = ${e.text};`, run: () => { WORDS[t] = e.eval(16); } };
        }
        case 3: {
            const e = value(), i = pick([...B_NAMES, 3]), wide = rand(2) === 1;
            const first = rand(6) === 0;        // no index
            const at = (): number => first ? 0 : (i === 3 ? 3 : BYTES[i as "X"]) & 7;
            return {
                text: `${wide ? "WA" : "BA"}${first ? "" : `(${i} AND 7)`} = ${e.text};`,
                run: () => { const to = at(), v = e.eval(wide ? 16 : 8); if (wide) WA[to] = v; else BA[to] = v; },
            };
        }
        case 4: {
            const t = pick(B_NAMES), n = pick([1, 2, 5]), op = pick(["+", "-"]);
            return { text: `${t} = ${t} ${op} ${n};`, run: () => { BYTES[t] = mask(BYTES[t] + (op === "+" ? n : -n), 8); } };
        }
        case 5: {
            const b = pick(B_NAMES), w = pick(W_NAMES), e = value();
            if (rand(2) === 0) {
                return { text: `${w}, ${b} = ${e.text};`, run: () => { const v = e.eval(16); WORDS[w] = v; BYTES[b] = mask(v, 8); } };
            }
            if (rand(3) === 0) return { text: `CALL PS(${e.text});`, run: () => { const v = mask(e.eval(16), 8); BYTES.X = v; if (v > 100) WORDS.U = v; } };
            return { text: `CALL SETX(${e.text});`, run: () => { const v = e.eval(8); BYTES.X = v; if (v > 100) WORDS.U = v; } };
        }
        case 6: case 7: {
            const c = value(), yes = block(3), no = rand(2) === 1 ? block(3) : null;
            const tag = (): string => rand(6) === 0 ? `TAG${labels++}: ` : "";
            return {
                text: `IF ${c.text} THEN ${tag()}${yes.text}${no ? ` ELSE ${tag()}${no.text}` : ""}`,
                run: () => { if (c.eval(8) & 1) yes.run(); else no?.run(); },
            };
        }
        case 8: {
            // The counters K0.. (bytes) and M0.. (words) are read, and now and then
            // advanced, by the statements of their own loop only.
            if (loops === 3) return block(2);
            const wide = rand(2) === 1, k = `${wide ? "M" : "K"}${loops}`, bits: Width = wide ? 16 : 8;
            const from = rand(4), to = pick([0, 3, 5, wide ? 65535 : 255]), by = to > 5 ? (wide ? 20000 : 60) : 1 + rand(3);
            const limit = rand(3) === 0 ? `(N0 + ${to})` : String(to), step = rand(3) === 0 ? `(N0 + ${by})` : String(by);
            let now = 0, left = false;
            running.push({ name: k, now: () => now });
            const steps = Array.from({ length: 1 + rand(3) }, () => genStmt(rand, depth - 1, loops + 1));
            const around = pick(running);
            running.pop();
            const uses: Step[] = [
                { text: `U = U + ${k};`, run: () => { WORDS.U = mask(WORDS.U + now, 16); } },
                { text: `X = X XOR ${k};`, run: () => { BYTES.X = mask(BYTES.X ^ now, 8); } },
                { text: `BA(${k} AND 7) = ${k} + Y;`, run: () => { BA[now & 7] = mask(now + BYTES.Y, 8); } },
                { text: `V = WA(${k} AND 7) - ${k};`, run: () => { WORDS.V = mask(WA[now & 7]! - now, 16); } },
                { text: `WA(${k} AND 7) = ${k};`, run: () => { WA[now & 7] = now; } },
                { text: `Z = Z * ${k} + BA(${k} AND 3);`, run: () => { BYTES.Z = mask(BYTES.Z * now + BA[now & 3]!, 8); } },
                { text: `IF ${k} >= Y THEN Z = ${k} / 3;`, run: () => { if (now >= BYTES.Y) BYTES.Z = mask(Math.floor(now / 3), 8); } },
                { text: `W = ID(${k}, W) + SHR(${k}, N1);`, run: () => { WORDS.W = mask(now - WORDS.W + (now >> 1), 16); } },
                { text: `CALL SETX(${k});`, run: () => { const v = mask(now, 8); BYTES.X = v; if (v > 100) WORDS.U = v; } },
                { text: `W = W + ${around.name};`, run: () => { WORDS.W = mask(WORDS.W + around.now(), 16); } },
                { text: `BA(${around.name} AND 7) = ${k};`, run: () => { BA[around.now() & 7] = mask(now, 8); } },
                { text: `${k} = ${k} + 1;`, run: () => { now = mask(now + 1, bits); } },
            ];
            for (let n = rand(3); n > 0; n--) steps.splice(rand(steps.length + 1), 0, pick(uses));
            // Leave early through a GOTO; the counter must be in memory by then.
            const after = readAfter, out = `OUT${labels++}`, at = pick([2, 3, 5]), jumps = rand(4) === 0;
            if (jumps) {
                steps.splice(rand(steps.length + 1), 0, {
                    text: `IF ${k} = ${at} THEN GOTO ${out};`, run: () => { left = now === at; },
                });
            }
            return {
                text: `DO ${k} = ${from} TO ${limit}${by === 1 ? "" : ` BY ${step}`}; ${steps.map((s) => s.text).join(" ")} END;` +
                    `${jumps ? ` ${out}:` : ""}${after ? ` Y = Y + ${k};` : ""}`,
                run: () => {
                    left = false;
                    for (now = from; now <= to; ) {
                        for (const s of steps) { s.run(); if (left) break; }
                        if (left) break;
                        now += by;
                        if (now !== mask(now, bits)) { now = mask(now, bits); break; }
                    }
                    if (after) BYTES.Y = mask(BYTES.Y + now, 8);
                },
            };
        }
        default: {
            if (loops === 3) return block(2);
            const k = `K${loops}`, c = value(), n = 1 + rand(4);
            const steps = Array.from({ length: 1 + rand(3) }, () => genStmt(rand, depth - 1, loops + 1));
            return {
                text: `${k} = 0; DO WHILE (${k} < ${n}) AND (${c.text} <> 0); ${k} = ${k} + 1; ${steps.map((s) => s.text).join(" ")} END;`,
                run: () => {
                    // AND always evaluates both sides.
                    for (let i = 0; c.eval(c.width) !== 0 && i < n; i++) steps.forEach((s) => s.run());
                },
            };
        }
    }
}

test(`${CASES} random programs match the reference interpreter`, () => {
    const rand = rng(SEED + 1000);
    const ba = [...BA], wa = [...WA], st = structuredClone(ST);
    let checked = 0;
    for (let n = 0; n < CASES; n++) {
        for (const k of B_NAMES) BYTES[k] = rand(256);
        for (const k of W_NAMES) WORDS[k] = rand(65536);
        BA.splice(0, 8, ...ba);
        WA.splice(0, 8, ...wa);
        ST.splice(0, 4, ...structuredClone(st));
        readAfter = rand(2) === 0;
        embeds = rand(2) === 0;
        const body = Array.from({ length: 2 + rand(6) }, (): Step => {
            const label = rand(2) === 0 ? `ESC${labels++}` : null;
            target = label;
            const s = genStmt(rand, 3, 0);
            target = null;
            if (!label) return s;
            return {
                text: `${s.text} ${label}: ;`,
                run: landing(s, label),
            };
        });
        embeds = false;
        // Some variables get a second name, used at random in place of the first.
        const aliased = rand(3) === 0, module = rand(4) === 0;
        const text = body.map((s) => s.text).join("\n")
            .replace(/(?<!\.)\b[XUW]\b/g, (name) => aliased && rand(2) === 0 ? `${name}2` : name);
        const src = `${module ? "MAIN: DO;" : ""}
            DECLARE OUT ADDRESS(6) AT (0E000H); DECLARE BOUT BYTE(8) AT (0E010H); DECLARE WOUT ADDRESS(8) AT (0E020H);
            DECLARE (X, Y, Z, I, J, K0, K1, K2, N0, N1, N2, N3, N4, N5, N6, N7) BYTE; DECLARE (U, V, W, M0, M1, M2) ADDRESS;
            ${aliased ? "DECLARE X2 BYTE AT (.X), U2 ADDRESS AT (.U), W2 ADDRESS AT (.W + 1 - 1);" : ""}
            DECLARE BA BYTE(8) INITIAL(${BA.join(", ")}); DECLARE WA ADDRESS(8) INITIAL(${WA.join(", ")});
            DECLARE ST(4) STRUCTURE (B BYTE, W ADDRESS, N(3) BYTE) INITIAL(${ST_INIT()}); ${ST_DECL}
            DECLARE SOUT(4) STRUCTURE (B BYTE, W ADDRESS, N(3) BYTE) AT (0E040H);
            ID: PROCEDURE(A, B) ADDRESS; DECLARE (A, B) ADDRESS; RETURN A - B; END ID;
            SETX: PROCEDURE(B); DECLARE B BYTE; X = B; IF B <= 100 THEN RETURN; U = B; END SETX;
            SETXU: PROCEDURE(A, B); DECLARE A BYTE, B ADDRESS; X = A; U = B; END SETXU;
            DECLARE PS ADDRESS INITIAL(.SETX), PP ADDRESS INITIAL(.SETXU);
            ${Object.entries({ ...BYTES, ...WORDS }).map(([k, v]) => `${k} = ${v};`).join(" ")}
            PTR = .ST; I = 1; J = 4; ${ba.map((_, i) => `N${i} = ${i};`).join(" ")}
            ${text}
            OUT(0) = X; OUT(1) = Y; OUT(2) = Z; OUT(3) = U; OUT(4) = V; OUT(5) = W;
            DO I = 0 TO 7; BOUT(I) = BA(I); WOUT(I) = WA(I); END;
            DO I = 0 TO 3;
                SOUT(I).B = ST(I).B; SOUT(I).W = ST(I).W;
                DO J = 0 TO 2; SOUT(I).N(J) = ST(I).N(J); END;
            END;${module ? " END MAIN;" : ""}`;
        divByZero = false;
        body.forEach((s) => s.run());
        if (divByZero) continue;
        checked++;
        const want = [BYTES.X, BYTES.Y, BYTES.Z, WORDS.U, WORDS.V, WORDS.W, ...BA, ...WA,
            ...ST.flatMap((s) => [s.B, s.W & 255, s.W >> 8, ...s.N])];
        // Some programs also run while interrupts keep arriving, which must not
        // change what they compute.
        const gap = 1 + rand(120), interrupted = rand(4) === 0;
        const outcome = (source: string, interrupts?: Interrupts): unknown => {
            const r = runPlm(source, interrupts ? 1_000_000_000 : 50_000_000, interrupts, portValue);     // the handler can take 99% of the time
            const words = (at: number, k: number): number[] => Array.from({ length: k }, (_, i) => r.word(at + 2 * i));
            if (interrupts) expect([where, r.word(0xe100)]).toEqual([where, r.interrupts]);
            return [...words(0xe000, 6), ...r.mem.subarray(0xe010, 0xe018), ...words(0xe020, 8), ...r.mem.subarray(0xe040, 0xe058)];
        };
        const where = `program ${n}:\n${text}`;
        const attempt = (source: string, interrupts?: Interrupts): unknown => {
            try { return outcome(source, interrupts); } catch (err) { return String(err); }
        };
        expect([where, attempt(src)]).toEqual([where, want]);
        if (interrupted) {
            const under = attempt(module ? src.replace("MAIN: DO;", `MAIN: DO; ${HANDLER}`) : HANDLER + src, { n: 7, gap: () => gap + rand(20) });
            expect([`${where}\nwith interrupts`, under]).toEqual([`${where}\nwith interrupts`, want]);
        }
    }
    expect(checked).toBeGreaterThan(CASES / 3);
}, 120_000);

/*  Random procedures that call themselves and each other.  A frame here is
    a JS object, so the interpreter gets recursion right by construction.   */

type Frame = { D: number; A: number; B: number; L: number; M: number; K: number; T: number[] };
type Calc = { text: string; width: Width; eval(f: Frame, want: Width): number };
type Act = { text: string; run(f: Frame): number | undefined };      // a number is a RETURN

const RETURNS: readonly Width[] = [16, 8, 16];

test(`${CASES} random recursive programs match the reference interpreter`, () => {
    const rand = rng(SEED + 2000);
    const pick = <T>(xs: readonly T[]): T => xs[rand(xs.length)]!;
    let calls = 0;
    const procs: ((d: number, a: number, b: number) => number)[] = [];

    const calc = (depth: number, canCall: boolean): Calc => {
        const kind = depth === 0 ? rand(4) : rand(9);
        if (kind === 0) { const v = pick([0, 1, 3, 200, 300]); return { text: String(v), width: v > 255 ? 16 : 8, eval: (_, w) => mask(v, w) }; }
        if (kind === 1) { const n = pick(["D", "B", "M"] as const); return { text: n, width: 8, eval: (f) => f[n] }; }
        if (kind === 2) { const n = pick(["A", "L"] as const); return { text: n, width: 16, eval: (f, w) => mask(f[n], w) }; }
        if (kind === 3) return { text: "T(M AND 1)", width: 8, eval: (f) => f.T[f.M & 1]! };
        if (kind === 4 && canCall) return call(depth - 1);
        const x = calc(depth - 1, canCall), y = calc(depth - 1, canCall), op = pick(["+", "-", "XOR", "*"]);
        const width: Width = x.width === 16 || y.width === 16 ? 16 : 8;
        return {
            text: `(${x.text} ${op} ${y.text})`, width,
            eval: (f, w) => {
                const at: Width = w === 16 || width === 16 ? 16 : 8, p = x.eval(f, at), q = y.eval(f, at);
                return mask(op === "+" ? p + q : op === "-" ? p - q : op === "XOR" ? p ^ q : Math.imul(p, q), w);
            },
        };
    };
    const call = (depth: number): Calc => {
        const n = rand(RETURNS.length), a = calc(depth > 0 ? 1 : 0, depth > 0), b = calc(depth > 0 ? 1 : 0, false);
        return {
            text: `P${n}(D - 1, ${/^\d+$/.test(a.text) ? `0 + ${a.text}` : a.text}, 0 + ${b.text})`, width: RETURNS[n]!,
            eval: (f, w) => mask(procs[n]!(f.D - 1, a.eval(f, 16), b.eval(f, 8)), w),
        };
    };
    const act = (width: Width, nested: boolean): Act => {
        const e = calc(1 + rand(2), true);
        if (!nested && rand(5) === 0) {
            // Variables of a block are part of the frame.
            const inner = act(width, true), again = act(width, true);
            return {
                text: `DO; DECLARE L ADDRESS, M BYTE; L = D; M = 7; ${inner.text} ${again.text} A = A + L + M; END;`,
                run: (f) => {
                    const { L, M } = f;
                    f.L = f.D; f.M = 7;
                    for (const s of [inner, again]) { const v = s.run(f); if (v !== undefined) return v; }
                    f.A = mask(f.A + f.L + f.M, 16);
                    f.L = L; f.M = M;
                    return undefined;
                },
            };
        }
        if (!nested && rand(5) === 0) {
            // So are those of the procedure around, while a nested one calls it again.
            const n = `IN${labels++}`, g = calc(1, true);
            return {
                text: `DO; ${n}: PROCEDURE (V) REENTRANT; DECLARE V ADDRESS; L = L + ${g.text}; A = A + V; END ${n}; CALL ${n}(0 + ${e.text}); END;`,
                run: (f) => {
                    const v = e.eval(f, 16), l = f.L;
                    f.L = mask(l + g.eval(f, 16), 16);
                    f.A = mask(f.A + v, 16);
                    return undefined;
                },
            };
        }
        switch (rand(nested ? 5 : 7)) {
            case 0: return { text: `L = ${e.text};`, run: (f) => { f.L = e.eval(f, 16); return undefined; } };
            case 1: return { text: `M = 0 + ${e.text};`, run: (f) => { f.M = e.eval(f, 8); return undefined; } };
            case 2: return { text: `T(D AND 1) = 0 + ${e.text};`, run: (f) => { const v = e.eval(f, 8); f.T[f.D & 1] = v; return undefined; } };
            case 3: return { text: `A = A + ${e.text};`, run: (f) => { const a = f.A; f.A = mask(a + e.eval(f, 16), 16); return undefined; } };
            case 4: {
                const c = calc(1, false);
                return { text: `IF ${c.text} > 100 THEN RETURN 0 + ${e.text};`, run: (f) => c.eval(f, c.width) > 100 ? e.eval(f, width) : undefined };
            }
            default: {
                const n = rand(3), steps = [act(width, true), act(width, true)];
                return {
                    text: `DO K = 0 TO ${n}; ${steps.map((s) => s.text).join(" ")} L = L + K; END;`,
                    run: (f) => {
                        for (f.K = 0; f.K <= n; f.K++) {
                            for (const s of steps) { const v = s.run(f); if (v !== undefined) return v; }
                            f.L = mask(f.L + f.K, 16);
                        }
                        return undefined;
                    },
                };
            }
        }
    };

    let checked = 0;
    for (let n = 0; n < CASES / 3; n++) {
        const source = RETURNS.map((width, i) => {
            const size = pick([2, 3, 9, 20, 300]);
            const steps = Array.from({ length: 1 + rand(3) }, () => act(width, false)), last = rand(3) === 0 ? call(1) : calc(2, true);
            procs[i] = (d, a, b) => {
                if (++calls > 3000) throw new Error("too many calls");
                if (d === 0) return mask(a + b, width);
                const f: Frame = { D: d, A: a, B: b, L: 1, M: 2, K: 0, T: [3, 4] };
                for (const s of steps) { const v = s.run(f); if (v !== undefined) return v; }
                return last.eval(f, width);
            };
            const type = width === 16 ? "ADDRESS" : "BYTE";
            return `P${i}: PROCEDURE (D, A, B) ${type} REENTRANT; DECLARE (D, B) BYTE; DECLARE A ADDRESS;
                DECLARE L ADDRESS; DECLARE (M, K) BYTE; DECLARE T BYTE(${size});
                IF D = 0 THEN RETURN 0 + A + B; L = 1; M = 2; T(0) = 3; T(1) = 4;
                ${steps.map((s) => s.text).join("\n")} RETURN ${/^\d+$/.test(last.text) ? "0 + " : ""}${last.text}; END P${i};`;
        }).join("\n");
        const depth = 1 + rand(3), a = rand(65536), b = rand(256);
        calls = 0;
        let want: number[];
        try { want = RETURNS.map((_, i) => procs[i]!(depth, a, b)); } catch { continue; }
        checked++;
        const main = `DECLARE R ADDRESS(3) AT (0E000H); ${RETURNS.map((_, i) => `R(${i}) = P${i}(${depth}, ${a}, ${b});`).join(" ")}`;
        const handler = `DECLARE H ADDRESS; TICK: PROCEDURE INTERRUPT 7; H = P0(1, H, 3) + P1(1, H, 5); END TICK;`;
        let cycles = 0;
        const attempt = (src: string, interrupts?: Interrupts): unknown => {
            try {
                const r = runPlm(src, 200_000_000, interrupts);
                cycles = r.cycles;
                return RETURNS.map((_, i) => r.word(0xe000 + 2 * i));
            } catch (err) { return String(err); }
        };
        const where = `recursive ${n}:\n${source}\n${main}`;
        expect([where, attempt(source + main)]).toEqual([where, want]);
        if (rand(3) === 0) {
            // Sharing the procedures makes them slower, and the handler may run
            // far longer than the gap, so aim for some 100 interrupts.
            expect([where, attempt(source + handler + main)]).toEqual([where, want]);
            const gap = 1 + Math.floor(cycles / 100);
            const under = attempt(`${source}${handler} ENABLE; ${main}`, { n: 7, gap: () => gap + rand(gap) });
            expect([`${where}\nwith interrupts`, under]).toEqual([`${where}\nwith interrupts`, want]);
        }
    }
    expect(checked).toBeGreaterThan(CASES / 6);
}, 120_000);

/*  Random programs about the carry flag.  The interpreter keeps one flag that
    every addition, subtraction, shift, rotation and DEC sets as it runs.   */

test(`${CASES} random programs agree with the interpreter about the carry`, () => {
    const rand = rng(SEED + 3000);
    const pick = <T>(xs: readonly T[]): T => xs[rand(xs.length)]!;
    let cy = 0;
    const B: Record<string, number> = {}, W: Record<string, number> = {}, T = [0, 0, 0, 0];
    const bit = (v: number, n: number): number => (v >>> n) & 1;
    const procs: { name: string; run(): void }[] = [];
    let id = 0;

    const node = (depth: number): Node => {
        const kind = depth === 0 ? rand(4) : rand(14);
        if (kind === 0) { const n = pick(["X", "Y", "Z"]); return { text: n, width: 8, eval: () => B[n]! }; }
        if (kind === 1) { const n = pick(["U", "V"]); return { text: n, width: 16, eval: (w) => mask(W[n]!, w) }; }
        if (kind === 2) return { text: "CARRY", width: 8, eval: () => cy ? 255 : 0 };
        if (kind === 3) return { text: "T(X + Y AND 3)", width: 8, eval: () => T[(B.X! + B.Y!) & 3]! };
        const a = node(depth - 1), n = pick([0, 1, 1, 2, 7]);
        if (kind === 4) {
            const v = pick([1, 255, 0, 100]), op = pick(["+", "-", "PLUS", "MINUS"]);
            return sum(a, { text: String(v), width: 8, eval: () => v }, op);
        }
        if (kind === 5 || kind === 6) {
            const op = pick(["SHL", "SHR", "ROL", "ROR", "SCL", "SCR"]), byName = rand(3) === 0;
            return {
                text: `${op}(${a.text}, ${byName ? `N${n}` : n})`, width: a.width,
                eval: (w) => {
                    let v = a.eval(a.width);
                    const top = a.width - 1;
                    for (let i = 0; i < n; i++) {
                        const left = op.endsWith("L"), out = bit(v, left ? top : 0), into = op[0] === "R" ? out : op[1] === "C" ? cy : 0;
                        v = left ? mask(v << 1, a.width) | into : (v >>> 1) | (into << top);
                        cy = out;
                    }
                    return mask(v, w);
                },
            };
        }
        const b = node(depth - 1);
        if (kind === 7) {
            const op = pick(["+", "PLUS"]);
            return {
                text: `DEC(${a.text} ${op} ${b.text})`, width: 8,
                eval: () => {
                    const p = a.eval(8), q = b.eval(8), c = op === "PLUS" ? cy : 0, s = p + q + c;
                    let v = s & 255, add = 0;
                    const half = (p & 15) + (q & 15) + c > 15;
                    if ((v & 15) > 9 || half) add = 6;
                    const high = v > 0x99 || s > 255;
                    if (high) add |= 0x60;
                    v = (v + add) & 255;
                    cy = high ? 1 : 0;
                    return v;
                },
            };
        }
        if (kind === 8) {
            const op = pick(["XOR", "AND", "OR", "*", "<", "="]), rel = op === "<" || op === "=", own: Width = a.width === 16 || b.width === 16 ? 16 : 8;
            return {
                text: `(${a.text} ${op} ${b.text})`, width: rel ? 8 : own,
                eval: (w) => {
                    const at: Width = own === 16 || (!rel && w === 16) ? 16 : 8, p = a.eval(at), q = b.eval(at);
                    return mask(op === "<" ? (p < q ? 255 : 0) : op === "=" ? (p === q ? 255 : 0) : op === "*" ? Math.imul(p, q) : op === "AND" ? p & q : op === "OR" ? p | q : p ^ q, w);
                },
            };
        }
        if (kind === 9) return { text: `F(${a.text})`, width: 8, eval: () => { const v = a.eval(8) + B.Z!; cy = v > 255 ? 1 : 0; return v & 255; } };
        if (kind === 10) return { text: `(Z := ${a.text})`, width: a.width, eval: (w) => { const v = a.eval(a.width); B.Z = v & 255; return mask(v, w); } };
        return sum(a, b, pick(["+", "-", "PLUS", "MINUS"]));
    };
    const sum = (a: Node, b: Node, op: string): Node => {
        const own: Width = a.width === 16 || b.width === 16 ? 16 : 8;
        return {
            text: `(${a.text} ${op} ${b.text})`, width: own,
            eval: (w) => {
                const at: Width = own === 16 || w === 16 ? 16 : 8, p = a.eval(at), q = b.eval(at), c = op.length > 1 ? cy : 0;
                const down = op === "-" || op === "MINUS";
                const lp = mask(p, own), lq = mask(q, own);
                cy = down ? (lp < lq + c ? 1 : 0) : lp + lq + c > (own === 8 ? 255 : 65535) ? 1 : 0;
                return mask(down ? p - q - c : p + q + c, w);
            },
        };
    };
    const statement = (depth: number): Step => {
        const e = node(1 + rand(2)), kind = depth === 0 ? rand(4) : rand(11);
        if (kind === 0) { const n = pick(["X", "Y", "Z"]); return { text: `${n} = ${e.text};`, run: () => { B[n] = e.eval(8); } }; }
        if (kind === 1) { const n = pick(["U", "V"]); return { text: `${n} = ${e.text};`, run: () => { W[n] = e.eval(16); } }; }
        if (kind === 2) return { text: `T(Y + 1 AND 3) = ${e.text};`, run: () => { const v = e.eval(8); T[(B.Y! + 1) & 3] = v; } };
        if (kind === 3) { const n = pick(["X", "Y"]); return { text: `${n} = ${n} + 1; Z = CARRY;`, run: () => { const v = B[n]! + 1; cy = v > 255 ? 1 : 0; B[n] = v & 255; B.Z = cy ? 255 : 0; } }; }
        const some = (): Step => { const s = Array.from({ length: 1 + rand(3) }, () => statement(depth - 1)); return { text: s.map((x) => x.text).join(" "), run: () => s.forEach((x) => x.run()) }; };
        if (kind === 4 || kind === 5) {
            const yes = some(), no = some();
            return { text: `IF ${e.text} THEN DO; ${yes.text} END; ELSE DO; ${no.text} END;`, run: () => { if (e.eval(8) & 1) yes.run(); else no.run(); } };
        }
        if (kind === 6) {
            const k = `K${id++}`, n = rand(4), body = some();
            return { text: `DO; DECLARE ${k} BYTE; DO ${k} = 1 TO ${n}; ${body.text} END; END;`, run: () => { for (let i = 0; i < n; i++) body.run(); } };
        }
        if (kind === 9) {
            const cases = [some(), some(), some()];
            return {
                text: `DO CASE X AND 1 + (Y AND 1); ${cases.map((c) => `DO; ${c.text} END;`).join(" ")} END;`,
                run: () => { const s = 1 + (B.Y! & 1); cy = 0; cases[B.X! & s]!.run(); },
            };
        }
        if (kind === 10) {
            const k = `K${id++}`, n = rand(4), body = some();
            return { text: `DO; DECLARE ${k} BYTE; DO ${k} = 1 TO ${n} BY N0 + 1; ${body.text} END; END;`, run: () => { for (let i = 0; i < n; i++) { body.run(); cy = 0; } } };
        }
        if (kind === 7 && procs.length > 0) { const p = pick(procs); return { text: `CALL ${p.name};`, run: p.run }; }
        const name = `P${id++}`, body = some();
        const run = body.run;
        return { text: `DO; ${name}: PROCEDURE; ${body.text} END ${name}; CALL ${name}; Y = Y XOR CARRY; CALL ${name}; END;`, run: () => { run(); B.Y = B.Y! ^ (cy ? 255 : 0); run(); } };
    };
    for (let n = 0; n < CASES; n++) {
        for (const k of ["X", "Y", "Z"]) B[k] = rand(256);
        for (const k of ["U", "V"]) W[k] = rand(65536);
        for (let i = 0; i < 4; i++) T[i] = rand(256);
        const start = [...Object.entries(B), ...Object.entries(W)].map(([k, v]) => `${k} = ${v};`).join(" ") + T.map((v, i) => `T(${i}) = ${v};`).join(" ");
        procs.length = 0;
        const outer = statement(1);
        const steps = Array.from({ length: 2 + rand(4) }, () => { if (procs.length === 0) procs.push({ name: "Q", run: outer.run }); return statement(2); });
        const text = steps.map((s) => s.text).join("\n");
        const src = `DECLARE OUT ADDRESS(10) AT (0E000H); DECLARE (X, Y, Z, C, N0, N1, N2, N7) BYTE; DECLARE T(4) BYTE; DECLARE (U, V) ADDRESS;
            F: PROCEDURE (A) BYTE; DECLARE A BYTE; RETURN A + Z; END F;
            Q: PROCEDURE; ${outer.text} END Q;
            ${start} N0 = 0; N1 = 1; N2 = 2; N7 = 7; C = X + Y; ${text}
            C = CARRY; OUT(0) = X; OUT(1) = Y; OUT(2) = Z; OUT(3) = U; OUT(4) = V; OUT(5) = C; DO X = 0 TO 3; OUT(6 + X) = T(X); END;`;
        cy = B.X! + B.Y! > 255 ? 1 : 0;
        steps.forEach((s) => s.run());
        const want = [B.X, B.Y, B.Z, W.U, W.V, cy ? 255 : 0, ...T].map(Number);
        let got: unknown;
        try { const r = runPlm(src, 50_000_000); got = want.map((_, i) => r.word(0xe000 + 2 * i)); } catch (err) { got = String(err); }
        expect([`program ${n}:\n${src}`, got]).toEqual([`program ${n}:\n${src}`, want]);
    }
}, 120_000);

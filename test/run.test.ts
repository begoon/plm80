import { describe, expect, test } from "bun:test";
import { runPlm } from "./sim.ts";

/*  Behavioural tests: compile, assemble, execute, look at the result.
    Programs store into R (word) or Q (byte), which live at fixed
    addresses so the tests need no symbol table.                        */

const R = 0xe000, Q = 0xe002, NEXT = 0xe003;
const VARS = `
    DECLARE R ADDRESS AT (0E000H);
    DECLARE Q BYTE    AT (0E002H);
    DECLARE NEXT BYTE AT (0E003H);
    DECLARE (V, W) ADDRESS;
    DECLARE (X, Y) BYTE;
`;
const word = (src: string): number => runPlm(VARS + src).word(R);
const byte = (src: string): number => runPlm(VARS + src).byte(Q);

describe("comparisons", () => {
    const pairs = [[5, 5], [5, 6], [6, 5], [0x100, 0], [0x1ff, 0x200], [0xffff, 0], [0, 0xffff]] as const;
    const ops: [string, (a: number, b: number) => boolean][] = [
        ["=", (a, b) => a === b], ["<>", (a, b) => a !== b],
        ["<", (a, b) => a < b], [">", (a, b) => a > b],
        ["<=", (a, b) => a <= b], [">=", (a, b) => a >= b],
    ];
    for (const [op, f] of ops) {
        test(`word ${op}`, () => {
            for (const [a, b] of pairs) {
                const src = `V = ${a}; W = ${b}; Q = V ${op} W; IF V ${op} W THEN NEXT = 1; ELSE NEXT = 2;`;
                const r = runPlm(VARS + src);
                expect([a, op, b, r.byte(Q)]).toEqual([a, op, b, f(a, b) ? 255 : 0]);
                expect([a, op, b, r.byte(NEXT)]).toEqual([a, op, b, f(a, b) ? 1 : 2]);
            }
        });
        test(`byte ${op}`, () => {
            for (const [a, b] of [[5, 5], [5, 6], [6, 5], [255, 0], [0, 255]] as const) {
                const src = `X = ${a}; Y = ${b}; Q = X ${op} Y; IF X ${op} Y THEN NEXT = 1; ELSE NEXT = 2;`;
                const r = runPlm(VARS + src);
                expect([a, op, b, r.byte(Q)]).toEqual([a, op, b, f(a, b) ? 255 : 0]);
                expect([a, op, b, r.byte(NEXT)]).toEqual([a, op, b, f(a, b) ? 1 : 2]);
            }
        });
    }
});

describe("word arithmetic assigned to a byte", () => {
    test("MOD", () => expect(byte("W = 1234; Q = W MOD 10;")).toBe(4));
    test("/", () => expect(byte("W = 1234; Q = W / 10;")).toBe(123));
    test("/ by a wide literal", () => expect(byte("W = 1234; Q = W / 256;")).toBe(4));
    test("inside a larger expression", () => expect(byte("W = 1234; Q = W MOD 10 + 30H;")).toBe(0x34));
    test("wide literal operand", () => expect(byte("X = 5; Q = X + 300;")).toBe((5 + 300) & 255));
    test("AND with a wide mask", () => expect(byte("W = 1234H; Q = W AND 0FF0H;")).toBe(0x30));
});

describe("division helpers", () => {
    test("byte / and MOD", () => {
        for (const [a, b] of [[200, 7], [255, 1], [0, 5], [5, 200], [255, 255], [254, 129], [255, 128]] as const) {
            const r = runPlm(VARS + `X = ${a}; Y = ${b}; Q = X / Y; NEXT = X MOD Y;`);
            expect([a, b, r.byte(Q), r.byte(NEXT)]).toEqual([a, b, Math.floor(a / b), a % b]);
        }
    });
    test("word / and MOD", () => {
        const cases = [[50000, 7], [65535, 1], [0, 5], [5, 50000], [65535, 32769], [65535, 65535], [40000, 256]] as const;
        for (const [a, b] of cases) {
            const div = word(`V = ${a}; W = ${b}; R = V / W;`);
            const mod = word(`V = ${a}; W = ${b}; R = V MOD W;`);
            expect([a, b, div, mod]).toEqual([a, b, Math.floor(a / b), a % b]);
        }
    });
});

describe("shifts and rotates", () => {
    const rot = (v: number, n: number, bits: number) => ((v << n) | (v >>> (bits - n))) & (2 ** bits - 1);
    const model: Record<string, (v: number, n: number, bits: number) => number> = {
        SHL: (v, n, bits) => (v << n) & (2 ** bits - 1),
        SHR: (v, n) => v >>> n,
        ROL: rot,
        ROR: (v, n, bits) => rot(v, bits - n, bits),
    };
    for (const [name, f] of Object.entries(model)) {
        test(`${name} by constant and variable counts`, () => {
            for (let n = 0; n < 16; n++) {
                const w = runPlm(VARS + `W = 0A5C3H; X = ${n}; R = ${name}(W, ${n}); V = ${name}(W, X); Q = V = R;`);
                expect([name, n, w.word(R), w.byte(Q)]).toEqual([name, n, f(0xa5c3, n, 16), 255]);
                if (n > 7) continue;
                const b = runPlm(VARS + `Y = 0B1H; X = ${n}; Q = ${name}(Y, ${n}); NEXT = ${name}(Y, X);`);
                expect([name, n, b.byte(Q), b.byte(NEXT)]).toEqual([name, n, f(0xb1, n, 8), f(0xb1, n, 8)]);
            }
        });
    }
});

describe("calls", () => {
    const AD = "AD: PROCEDURE(A, B) BYTE; DECLARE (A, B) BYTE; RETURN A * 10 + B; END AD;";
    test("nested call to the same procedure in the second argument", () => {
        expect(byte(`${AD} Q = AD(1, AD(2, 3));`)).toBe(33);
    });
    test("nested call in the first argument", () => {
        expect(byte(`${AD} Q = AD(AD(0, 2), 3);`)).toBe(23);
    });
    test("nested call through another procedure", () => {
        expect(byte(`${AD}
            VIA: PROCEDURE(X) BYTE; DECLARE X BYTE; RETURN AD(X, X); END VIA;
            Q = AD(1, VIA(2));`)).toBe(32);
    });
    test("word arguments survive nesting", () => {
        expect(word(`SB: PROCEDURE(A, B) ADDRESS; DECLARE (A, B) ADDRESS; RETURN A - B; END SB;
            R = SB(1000, SB(500, 100));`)).toBe(600);
    });
});

describe("REGS arguments", () => {
    // The callee is machine code poked into memory: it stores its registers.
    const call = (code: number[], decl: string, args: string) => {
        const poke = code.map((b, i) => `MEM(${0xd000 + i}) = ${b};`).join(" ");
        return runPlm(`${VARS} DECLARE MEM BYTE(65535) AT (0);
            ID: PROCEDURE(N) BYTE; DECLARE N BYTE; RETURN N; END ID;
            ${decl} ${poke} CALL P(${args});`);
    };
    const DE_HL = [0x22, 0x00, 0xe0, 0xeb, 0x22, 0x02, 0xe0, 0xc9];           // shld e000; xchg; shld e002
    const A_B_HL = [0x32, 0x00, 0xe0, 0x78, 0x32, 0x01, 0xe0, 0x22, 0x02, 0xe0, 0xc9];
    test("HL, DE", () => {
        const decl = "P: PROCEDURE(A, B) REGS(HL, DE) AT (0D000H); DECLARE (A, B) ADDRESS; END P;";
        for (const args of ["1111H, 2222H", "V + 1111H, W + 2222H"]) {
            const r = call(DE_HL, decl, args);
            expect([r.word(0xe000), r.word(0xe002)]).toEqual([0x1111, 0x2222]);
        }
    });
    test("DE, HL", () => {
        const decl = "P: PROCEDURE(A, B) REGS(DE, HL) AT (0D000H); DECLARE (A, B) ADDRESS; END P;";
        const r = call(DE_HL, decl, "V + 1111H, W + 2222H");
        expect([r.word(0xe000), r.word(0xe002)]).toEqual([0x2222, 0x1111]);
    });
    test("A, B, HL mixed widths", () => {
        const decl = "P: PROCEDURE(A, B, C) REGS(A, B, HL) AT (0D000H); DECLARE (A, B) BYTE; DECLARE C ADDRESS; END P;";
        for (const args of ["11H, 22H, 3344H", "ID(11H), ID(22H), V + 3344H", "ID(11H), 22H, V + 3344H"]) {
            const r = call(A_B_HL, decl, args);
            expect([r.byte(0xe000), r.byte(0xe001), r.word(0xe002)]).toEqual([0x11, 0x22, 0x3344]);
        }
    });
});

describe("multiple assignment", () => {
    test("byte target does not overwrite its neighbour", () => {
        const r = runPlm(VARS + "NEXT = 99; W, Q = 1234H; R = W;");
        expect([r.word(R), r.byte(Q), r.byte(NEXT)]).toEqual([0x1234, 0x34, 99]);
    });
    test("byte target first", () => {
        const r = runPlm(VARS + "NEXT = 99; W = 0FFFFH; Q, W = 1234H; R = W;");
        expect([r.word(R), r.byte(Q), r.byte(NEXT)]).toEqual([0x1234, 0x34, 99]);
    });
    test("indexed targets", () => {
        const r = runPlm(VARS + "DECLARE T ADDRESS(4) AT (0E010H); X = 2; T(X), W, T(1) = 777; R = W;");
        expect([r.word(R), r.word(0xe012), r.word(0xe014)]).toEqual([777, 777, 777]);
    });
});

describe("iterative DO", () => {
    test("BYTE 0 TO 255 runs 256 times", () => expect(word("DO X = 0 TO 255; R = R + 1; END;")).toBe(256));
    test("word loop up to 65535", () => expect(word("DO W = 65530 TO 65535; R = R + 1; END;")).toBe(6));
    test("step overshooting the byte range", () => expect(word("DO X = 0 TO 250 BY 100; R = R + 1; END;")).toBe(3));
    test("empty range runs zero times", () => expect(word("DO X = 5 TO 4; R = R + 1; END;")).toBe(0));
    test("variable bounds and step", () => {
        expect(word("X = 3; Y = 20; V = 4; DO W = X TO Y BY V; R = R + W; END;")).toBe(3 + 7 + 11 + 15 + 19);
    });
    test("body may change the counter", () => {
        expect(word("DO X = 0 TO 9; R = R + 1; IF X = 3 THEN X = 8; END;")).toBe(5);
    });
    test("counter holds the first failing value afterwards", () => {
        expect(word("DO X = 1 TO 5; END; R = X;")).toBe(6);
    });
});

describe("symbol names", () => {
    test("same label in two procedures", () => {
        expect(byte(`P1: PROCEDURE; GO TO L; Q = 50; L: Q = Q + 10; END P1;
            P2: PROCEDURE; GO TO L; L: Q = Q + 1; END P2; CALL P1;`)).toBe(10);
    });
    test("global A_B and local B of procedure A", () => {
        expect(byte("DECLARE A_B BYTE; A: PROCEDURE; DECLARE B BYTE; B = 9; END A; A_B = 1; CALL A; Q = A_B;")).toBe(1);
    });
    test("names that mean something to the assembler or runtime", () => {
        expect(byte(`START: PROCEDURE; Q = Q + 1; END START;
            DECLARE (EQU, RT_DIV8, END1, M, SP) BYTE; EQU = 40; RT_DIV8 = 4; M = 1; SP = 2;
            CALL START; Q = Q + EQU / RT_DIV8 + M + SP;`)).toBe(14);
    });
    test("label inside a DO block", () => {
        expect(byte("DO; GO TO SKIP; Q = 9; SKIP: Q = Q + 1; END;")).toBe(1);
    });
    test("$ is ignored in identifiers and numbers", () => {
        expect(byte("DECLARE FOO$BAR BYTE; FOOBAR = 1010$0101B; Q = FOO$BAR;")).toBe(0xa5);
    });
});

test("AT variable declared inside a procedure", () => {
    expect(byte("P: PROCEDURE; DECLARE Z BYTE AT (0E002H); Z = 7; END P; CALL P;")).toBe(7);
});

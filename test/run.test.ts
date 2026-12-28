import { describe, expect, test } from "bun:test";
import { compile } from "../src/compile.ts";
import { runAsm, runPlm } from "./sim.ts";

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

describe("BASED variables", () => {
    const D = `DECLARE BUF BYTE(8) INITIAL(10, 20, 30, 40, 50, 60, 70, 80);
        DECLARE WBUF ADDRESS(4) INITIAL(1000, 2000, 3000, 4000);
        DECLARE (P, PW) ADDRESS; DECLARE B BASED P BYTE; DECLARE BA BASED P BYTE(8);
        DECLARE WD BASED PW ADDRESS; DECLARE WDA BASED PW ADDRESS(4);`;
    test("reads follow the pointer", () => {
        expect(byte(`${D} P = .BUF; Q = B; P = P + 2; Q = Q + B;`)).toBe(40);
        expect(word(`${D} PW = .WBUF; R = WD; PW = PW + 4; R = R + WD;`)).toBe(4000);
    });
    test("arrays, constant and computed indexes", () => {
        expect(byte(`${D} P = .BUF; X = 3; Q = BA(X) + BA(X + 1) + BA(7);`)).toBe(170);
        expect(word(`${D} PW = .WBUF; X = 1; R = WDA(X) + WDA(X + 2) + WDA(0);`)).toBe(7000);
    });
    test("writes, steps and multiple targets", () => {
        const r = runPlm(`${VARS} DECLARE (P, PW) ADDRESS; DECLARE B BASED P BYTE; DECLARE BA BASED P BYTE(8);
            DECLARE WD BASED PW ADDRESS; X = 2;
            P = 0E010H; B = 5; B = B + 1; BA(X) = 9; BA(X) = BA(X) - 1; BA(X + 1) = X; BA(4) = 77;
            PW = 0E020H; WD = 1234; WD = WD + 1; PW = PW + 2; WD, Q = 300;`);
        expect([0, 2, 3, 4].map((i) => r.byte(0xe010 + i))).toEqual([6, 8, 2, 77]);
        expect([r.word(0xe020), r.word(0xe022), r.byte(Q)]).toEqual([1235, 300, 300 & 255]);
    });
    test("address of a BASED variable is the pointer value", () => {
        expect(word(`${D} P = 1234H; R = .B; Q = LOW(.B);`)).toBe(0x1234);
        expect(byte(`${D} P = 1234H; Q = LOW(.B);`)).toBe(0x34);
    });
    test("a store through a pointer is seen by the variable it hits", () => {
        expect(byte(`${D} P = .X; X = 1; B = 2; Q = X;`)).toBe(2);
    });
    test("pointer parameter: strlen", () => {
        expect(word(`LEN: PROCEDURE (S) ADDRESS; DECLARE (S, N) ADDRESS; DECLARE C BASED S BYTE;
                N = 0; DO WHILE C <> 0; S = S + 1; N = N + 1; END; RETURN N; END LEN;
            DECLARE T BYTE(8) INITIAL('HELLO', 0); R = LEN(.T);`)).toBe(5);
    });
    test("bad declarations are rejected", () => {
        for (const src of [
            "DECLARE B BASED NOPE BYTE;",
            "DECLARE P BYTE; DECLARE B BASED P BYTE;",
            "DECLARE P ADDRESS; DECLARE A BASED P ADDRESS; DECLARE B BASED A BYTE;",
            "DECLARE P ADDRESS; DECLARE B BASED P BYTE INITIAL(1);",
            "DECLARE P ADDRESS; DECLARE B BASED P BYTE; DO B = 1 TO 2; END;",
        ]) expect(() => runPlm(src)).toThrow(/BASED|base/);
    });
});

describe("STRUCTURE", () => {
    const PTS = "DECLARE PTS(4) STRUCTURE (X BYTE, Y ADDRESS, N(3) BYTE, V(2) ADDRESS) AT (0E100H);"; // stride 10
    test("members of a single structure", () => {
        const r = runPlm(`${VARS} DECLARE S STRUCTURE (A BYTE, B ADDRESS, C BYTE) AT (0E100H);
            S.A = 1; S.B = 1234H; S.C = 3; S.A = S.A + 1; R = S.B + S.C; Q = LOW(S.B);`);
        expect([...r.mem.subarray(0xe100, 0xe104)]).toEqual([2, 0x34, 0x12, 3]);
        expect([r.word(R), r.byte(Q)]).toEqual([0x1237, 0x34]);
    });
    test("arrays of structures with array members", () => {
        const r = runPlm(`${VARS} ${PTS}
            DO X = 0 TO 3;
                PTS(X).X = X; PTS(X).Y = X * 100; PTS(X).V(1) = 500 + X;
                DO Y = 0 TO 2; PTS(X).N(Y) = X * 16 + Y; END;
            END;
            X = 2; Y = 1;
            R = PTS(X + 1).Y + PTS(X).V(Y);
            Q = PTS(X - 1).N(Y + 1) + PTS(3).N(0);
            PTS(X).N(Y) = PTS(X).N(Y) + 1; NEXT = PTS(2).N(1);`);
        for (let i = 0; i < 4; i++) {
            const at = 0xe100 + i * 10;
            expect([r.byte(at), r.word(at + 1), r.word(at + 8)]).toEqual([i, i * 100, 500 + i]);
        }
        expect([r.word(R), r.byte(Q), r.byte(NEXT)]).toEqual([802, 0x12 + 0x30, 0x22]);
    });
    test("a stride too awkward for shifts, with nested calls in the indexes", () => {
        const r = runPlm(`${VARS} DECLARE T(3) STRUCTURE (PAD(218) BYTE, W ADDRESS(2), Z(33) BYTE) AT (0E100H);
            ID: PROCEDURE(N) BYTE; DECLARE N BYTE; RETURN N; END ID;
            X = 2; Y = 1;
            T(X).W(Y) = 4660; T(ID(2)).Z(ID(X)) = 9; R = T(ID(X)).W(ID(ID(1))); Q = T(X).Z(X);`);
        expect([r.word(R), r.byte(Q), r.word(0xe100 + 510 + 220)]).toEqual([4660, 9, 4660]);
    });
    test("BASED structures and address-of", () => {
        const r = runPlm(`${VARS} ${PTS} DECLARE P ADDRESS;
            DECLARE PT BASED P STRUCTURE (X BYTE, Y ADDRESS, N(3) BYTE, V(2) ADDRESS);
            X = 2; Y = 1;
            P = .PTS(X); PT.X = 7; PT.Y = 1000; PT.N(Y) = 8; PT.V(Y) = PT.Y + 1;
            R = .PT.N(Y) - .PTS; Q = .PTS(1).Y - .PTS; NEXT = .PTS(X).N - .PTS(X);`);
        expect([r.byte(0xe114), r.word(0xe115), r.byte(0xe118), r.word(0xe11c)]).toEqual([7, 1000, 8, 1001]);
        expect([r.word(R), r.byte(Q), r.byte(NEXT)]).toEqual([24, 11, 3]);
    });
    test("linked list", () => {
        expect(word(`DECLARE NODE(3) STRUCTURE (LINK ADDRESS, VAL BYTE);
            DECLARE P ADDRESS; DECLARE C BASED P STRUCTURE (LINK ADDRESS, VAL BYTE);
            NODE(0).LINK = .NODE(2); NODE(2).LINK = .NODE(1); NODE(1).LINK = 0;
            NODE(0).VAL = 1; NODE(1).VAL = 2; NODE(2).VAL = 3;
            P = .NODE; R = 0;
            DO WHILE P <> 0; R = R * 10 + C.VAL; P = C.LINK; END;`)).toBe(132);
    });
    test("INITIAL fills members in order", () => {
        expect(word(`DECLARE T(2) STRUCTURE (NAME(3) BYTE, W ADDRESS) INITIAL('AB', 0, 1000, 'CD', 0, 2000);
            Q = T(1).NAME(1); R = T(0).W + T(1).W + T(0).NAME(0);`)).toBe(3065);
        expect(() => runPlm("DECLARE S STRUCTURE (A BYTE) INITIAL(1, 2);")).toThrow(/too many INITIAL/);
    });
    test("without an index it is the first element", () => {
        const s = "DECLARE T(2) STRUCTURE (A BYTE, W(2) ADDRESS) INITIAL(1, 2, 300, 4, 5, 6); ";
        expect(word(`${s} R = T.W + T(1).W + T.W(1) + T.A;`)).toBe(308);
        expect(word(`${s} T.W = 9; T(1).W = 8; R = T(0).W(0) + T(1).W(0) + (.T.W - .T);`)).toBe(18);
    });
    test("mistakes are reported", () => {
        const s = "DECLARE S STRUCTURE (A BYTE, B(2) BYTE); DECLARE T(2) STRUCTURE (A BYTE); DECLARE X BYTE;";
        for (const [src, msg] of [
            ["X = S;", /has no value/], ["S = 1;", /assign to a member/], ["X = S.Z;", /no member 'Z'/],
            ["X = S(1).A;", /not an array of structures/],
            ["X = S.A(1);", /not an array/], ["X = X.A;", /not a STRUCTURE/], ["DO T = 1 TO 2; END;", /must be scalar/],
            ["DECLARE U STRUCTURE (A BYTE, A BYTE);", /duplicate member/],
            ["DECLARE U STRUCTURE (A STRUCTURE (B BYTE));", /cannot contain/],
            ["P: PROCEDURE(Q); DECLARE Q STRUCTURE (A BYTE); END P;", /pass its address/],
            ["DECLARE U(2) BYTE(3);", /size given twice/],
        ] as const) expect(() => runPlm(s + src)).toThrow(msg);
    });
});

test("array size before the type, as in Intel PL/M", () => {
    expect(byte("DECLARE A(3) BYTE INITIAL(1, 2, 3); DECLARE (B, C)(2) ADDRESS; B(1) = 4; C(1) = 5; Q = A(2) + B(1) + C(1);")).toBe(12);
});

test("address of an array element", () => {
    expect(word("DECLARE A(9) ADDRESS AT (0E100H); X = 3; R = .A(X + 1) + (.A(2) - .A);")).toBe(0xe10c);
});

// Each loop here is one where the variable is, or must not be, in a register.
describe("loop variables in registers", () => {
    const loads = (src: string): string => compile(VARS + src);

    test("RETURN from a loop leaves the counter in memory", () => {
        expect(word(`
            DECLARE G ADDRESS;
            FIND: PROCEDURE ADDRESS;
                DO G = 1 TO 1000; IF G * G > 500 THEN RETURN G + 1; END;
                RETURN 0;
            END FIND;
            V = FIND; R = V * 100 + G;`)).toBe(2423);
    });
    test("the counter holds its final value after the loop", () => {
        expect(byte(`DO X = 0 TO 9; Y = X; END; Q = X;`)).toBe(10);
        expect(byte(`DO X = 0 TO 255; Y = X; END; Q = X + Y;`)).toBe(255);
        expect(word(`DO V = 65530 TO 65535; W = V; END; R = W - V;`)).toBe(65535);
    });
    test("a counter changed by the body still ends the loop when it wraps", () => {
        expect(byte(`Y = 0; DO X = 0 TO 5; Y = Y + 1; IF Y < 3 THEN X = 255; END; Q = Y;`)).toBe(1);
    });
    test("a procedure that reads or writes the variable sees memory", () => {
        const step = `STEP: PROCEDURE; W = W + X; X = X + 1; END STEP; `;
        expect(word(`${step} W = 0; DO X = 0 TO 9; CALL STEP; END; R = W;`)).toBe(20);
        const deep = `${step} OUTER: PROCEDURE; CALL STEP; END OUTER; `;
        expect(word(`${deep} W = 0; X = 0; DO WHILE X < 10; X = X + 1; CALL OUTER; END; R = W;`)).toBe(25);
    });
    test("a variable whose address is taken stays in memory", () => {
        expect(word(`
            DECLARE P ADDRESS; DECLARE B BASED P BYTE; P = .X; W = 0;
            DO X = 0 TO 9; W = W + X; B = B + 1; END; R = W;`)).toBe(20);
    });
    test("an external routine may call back a procedure whose address is taken", () => {
        const loop = (hook: string): string => loads(`
            HOOK: PROCEDURE; ${hook} = 1; END HOOK;
            ROM: PROCEDURE (F) AT (0F800H) REGS (HL); DECLARE F ADDRESS; END ROM;
            R = .HOOK; DO X = 0 TO 9; CALL ROM(R); V = V + X; W = W + X; V = V + X; W = W + X; END;`);
        expect(loop("Y")).toMatch(/inr\s+c/);
        expect(loop("X")).not.toMatch(/inr\s+c/);
    });
    test("the register survives calls, including ones that pass BC", () => {
        const asm = loads(`
            ROM: PROCEDURE (A, B) AT (0F800H) REGS (BC, A); DECLARE A ADDRESS; DECLARE B BYTE; END ROM;
            DO V = 0 TO 9; CALL ROM(V, V); W = W + V + V; Y = Y + V + V; END;`);
        expect(asm).toMatch(/push\s+b[^]*call\s+rom\n\s+pop\s+b/);
        expect(word(`
            SQ: PROCEDURE (N) ADDRESS; DECLARE (N, S) ADDRESS; DECLARE K BYTE; S = 0;
                IF N > 0 THEN DO K = 1 TO N; S = S + N; END;
                RETURN S; END SQ;
            W = 0; DO V = 1 TO 10; W = W + SQ(V) + V + V - V - V; END; R = W;`)).toBe(385);
    });
    test("a pointer walks through memory", () => {
        expect(word(`
            DECLARE T BYTE(6) INITIAL (1, 20, 30, 40, 50, 0); DECLARE P ADDRESS; DECLARE B BASED P BYTE;
            P = .T; W = 0; DO WHILE B <> 0; W = W + B; P = P + 1; END; R = W * 10 + (P - .T);`)).toBe(1415);
    });
    test("a procedure that reads through the pointer sees it move", () => {
        expect(word(`
            DECLARE T BYTE(4) INITIAL (1, 20, 30, 0); DECLARE P ADDRESS; DECLARE B BASED P BYTE;
            ADD: PROCEDURE; W = W + B; END ADD;
            W = 0; DO P = .T TO .T + 2; CALL ADD; END; R = W;`)).toBe(51);
    });
    test("nested loops: the outer counter survives, starts and limits the inner one", () => {
        expect(word(`W = 0; DO X = 1 TO 9; DO Y = X TO 9; W = W + 1; END; W = W + X; END; R = W;`)).toBe(90);
        expect(word(`W = 0; DO X = 1 TO 9; DO Y = 1 TO X; W = W + Y; END; W = W + X; END; R = W;`)).toBe(210);
        expect(word(`W = 0; DO X = 1 TO 9; DO Y = 1 TO 5; W = W + Y; END; W = W + X; END; R = W;`)).toBe(180);
    });
    test("leaving nested loops half-way keeps both counters and the stack", () => {
        expect(word(`
            DECLARE (G, H) BYTE;
            FIND: PROCEDURE (N) BYTE; DECLARE N BYTE;
                DO G = 1 TO 9; V = V + G; DO H = 1 TO 9; IF H = N THEN RETURN 1; V = V + H + H; END; END;
                RETURN 0;
            END FIND;
            V = 0; X = FIND(4); R = G * 1000 + H * 100 + X;`)).toBe(1401);
    });
    test("an inner loop may count with the outer counter", () => {
        expect(word(`W = 0; DO X = 0 TO 9; W = W + 1; Y = X + 2; DO X = X TO Y; W = W + 10; END; W = W + X; END; R = W;`)).toBe(114);
    });
    test("a loop may start from what the last one left in the same counter", () => {
        expect(word(`W = 0; DO X = 0 TO 4; W = W + X; END; DO X = X TO 7; W = W + 100; END; R = W;`)).toBe(310);
    });
    test("an inner loop that moves the outer counter stores it", () => {
        expect(word(`
            V, W = 0;
            DO X = 0 TO 50;
                W = W + W + 1; W = W + W + 1; W = W + W + 1; W = W + W + 1; W = W + W + 1; W = W + W + 1;
                V = V + 1; Y = 0;
                DO WHILE Y < 3; X = X + 1; X = X + 2; X = X + 1; Y = Y + 1; END;
            END; R = V;`)).toBe(4);
    });
    test("a counter shared with a called procedure's loop is stored", () => {
        expect(word(`
            RUN: PROCEDURE; DO X = 1 TO 8; W = W + X; END; END RUN;
            W = 0; DO X = 0 TO 9; W = W + X; CALL RUN; W = W + X; END; R = W;`)).toBe(45);
    });
    test("a counter read through a label inside the loop is stored", () => {
        expect(byte(`
            Y = 0; DO X = 0 TO 3; AGAIN: Y = Y + 1; END;
            DO V = 0 TO 100; W = W + V; END;
            IF Y < 6 THEN GOTO AGAIN; Q = Y * 10 + X;`)).toBe(66);
    });
    test("multiple assignment to a register and memory", () => {
        expect(word(`
            DECLARE A ADDRESS(4); W = 0;
            DO WHILE W < 3; A(W), V, W = W + 1; END; R = A(0) + A(1) * 10 + A(2) * 100 + V * 1000;`)).toBe(3321);
    });
    test("an AT variable is stored on every pass", () => {
        const asm = loads(`DO Q = 0 TO 9; Y = Y + Q; END;`);
        expect(asm).toMatch(/inr\s+m/);
    });
});

describe("interrupts", () => {
    const every = (cycles: number, n = 7) => ({ n, gap: () => cycles });
    const TICK = `DECLARE TICKS ADDRESS; TICK: PROCEDURE INTERRUPT 7; TICKS = TICKS + 1; END TICK; `;

    test("a program waits for ticks with HALT or by polling", () => {
        for (const wait of ["HALT;", ""]) {
            const r = runPlm(`${VARS} ${TICK} TICKS = 0; ENABLE; DO WHILE TICKS < 300; ${wait} END; DISABLE; R = TICKS;`,
                5_000_000, every(500));
            expect(r.word(R)).toBe(300);
            expect(r.interrupts).toBe(300);
        }
    });
    test("nothing arrives before ENABLE or after DISABLE", () => {
        const r = runPlm(`${VARS} ${TICK} TICKS = 0; ENABLE; DISABLE; DO X = 0 TO 200; END; R = TICKS;`, 5_000_000, every(1));
        expect(r.interrupts).toBeLessThanOrEqual(1);
        expect(runPlm(`${VARS} ${TICK} DO X = 0 TO 200; END;`, 5_000_000, every(1)).interrupts).toBe(0);
    });
    test("a loop sees variables the interrupt changes, directly or through procedures", () => {
        const r = runPlm(`${VARS}
            BUMP: PROCEDURE; Y = Y + 1; END BUMP;
            TICK: PROCEDURE INTERRUPT 2; CALL BUMP; END TICK;
            Y = 0; W = 0; ENABLE;
            DO WHILE Y < 50; W = W + Y + Y + Y; END; DISABLE; Q = Y;`, 5_000_000, every(400, 2));
        expect(r.byte(Q)).toBe(50);
    });
    test("a loop counter shared with an interrupt can be moved by it", () => {
        const r = runPlm(`${VARS} SKIP: PROCEDURE INTERRUPT 7; X = 200; END SKIP;
            W = 0; ENABLE; DO X = 0 TO 100; W = W + 1; END; DISABLE; R = W;`, 5_000_000, every(1000));
        expect(r.word(R)).toBeLessThan(40);
    });
    test("whatever a handler does, registers and flags survive", () => {
        const handlers = [
            "HB = HA(0);", "HB = HB + 1;", "HW = HW + 1;", "HW = 1234;", "HB = HB * 5;", "HB = HB * HA(1);", "HW = HW / 10;",
            "HW = HT(HB AND 3);", "HT(1) = HW;", "HB = SHR(HB, HA(2));", "HW = HW + HT(2);", "HB = (HA(0) + 1) XOR (HA(1) - HB);",
            "DO HB = 0 TO 3; HA(HB) = 7; END;", "DO HW = 1 TO 3; HT(HW) = HW; END;", "DO CASE HB AND 1; HB = 3; HB = 4; END;",
            "CALL OWN;", "DO HB = 0 TO 3; K = K + HB; END;", "IF HB > 3 THEN HB = 0; ELSE HB = HB + 1;", "HA(0), HB = HA(1);",
        ];
        for (const body of handlers) {
            const r = runPlm(`${VARS} DECLARE (HB, K) BYTE; DECLARE HW ADDRESS; DECLARE HA BYTE(4); DECLARE HT ADDRESS(4);
                OWN: PROCEDURE; DO K = 0 TO 2; HW = HW + K; END; END OWN;
                H: PROCEDURE INTERRUPT 7; ${body} END H;
                W = 0; ENABLE; DO X = 1 TO 200; W = W + X * 3; IF W > 60000 THEN W = W / 7; END; DISABLE; R = W;`,
                5_000_000, every(37));
            expect([body, r.word(R), r.interrupts > 50]).toEqual([body, 60300 / 7 | 0, true]);
        }
    });
    test("a procedure's loop sees variables the interrupt changes", () => {
        const r = runPlm(`${VARS} ${TICK}
            WAIT: PROCEDURE; W, TICKS = 0; ENABLE; DO WHILE TICKS < 20; W = W + TICKS + TICKS + TICKS; END; DISABLE; R = TICKS; END WAIT;
            CALL WAIT;`, 5_000_000, every(500));
        expect(r.word(R)).toBe(20);
    });
    test("an interrupt may reach a variable through an external routine", () => {
        const loop = (hook: string): string => compile(`${VARS}
            HOOK: PROCEDURE; ${hook} = 1; END HOOK;
            ROM: PROCEDURE (F) AT (0F800H) REGS (HL); DECLARE F ADDRESS; END ROM;
            H: PROCEDURE INTERRUPT 7; CALL ROM(R); END H;
            R = .HOOK; ENABLE; DO X = 0 TO 9; V = V + X; W = W + X; END;`);
        expect(loop("Y")).toMatch(/inr\s+c/);
        expect(loop("X")).not.toMatch(/inr\s+c/);
    });
    test("RETURN in the middle restores the registers", () => {
        const r = runPlm(`${VARS} DECLARE N BYTE;
            KEY: PROCEDURE INTERRUPT 1; N = N + 1; IF N < 100 THEN RETURN; N = N / 3; END KEY;
            N = 0; W = 0; ENABLE; DO V = 1 TO 1000; W = W + V; END; DISABLE; R = W;`, 5_000_000, every(60, 1));
        expect(r.word(R)).toBe(500500 & 0xffff);
    });
});

describe("predeclared procedures", () => {
    test("LENGTH, LAST and SIZE", () => {
        const vars = `DECLARE BUF BYTE(300); DECLARE D ADDRESS(4); DECLARE P ADDRESS; DECLARE T BASED P (6) BYTE;
            DECLARE S(5) STRUCTURE (A BYTE, W ADDRESS(3)); DECLARE ONE STRUCTURE (A BYTE, W ADDRESS(3));`;
        const want: [string, number][] = [
            ["LENGTH(BUF)", 300], ["LAST(BUF)", 299], ["SIZE(BUF)", 300], ["LENGTH(D)", 4], ["LAST(D)", 3], ["SIZE(D)", 8],
            ["SIZE(D(1))", 2], ["SIZE(X)", 1], ["SIZE(P)", 2], ["LENGTH(T)", 6], ["LENGTH(S)", 5], ["SIZE(S)", 35], ["SIZE(S(2))", 7],
            ["SIZE(ONE)", 7], ["LENGTH(S.W)", 3], ["LENGTH(S(1).W)", 3], ["SIZE(S.W)", 6], ["SIZE(S(1).W(2))", 2], ["SIZE(ONE.A)", 1],
        ];
        for (const [e, n] of want) expect([e, word(`${vars} R = ${e};`)]).toEqual([e, n]);
        expect(word(`${vars} DO X = 0 TO LAST(D); D(X) = X * 3; END; R = D(3) * 100 + D(1);`)).toBe(903);
        const asm = compile(`${vars} P = SIZE(S) * 2 + LAST(D);`);
        expect(asm).toMatch(/lxi\s+h, 0049h/);
    });
    test("DEC adds every pair of two-digit numbers", () => {
        const r = runPlm(`DECLARE T BYTE(10000) AT (4000H); DECLARE (I, J, A, B) BYTE; DECLARE K ADDRESS;
            K = 0; A = 0;
            DO I = 0 TO 99; B = 0; DO J = 0 TO 99; T(K) = DEC(A + B); K = K + 1; B = DEC(B + 1); END; A = DEC(1 + A); END;`,
            20_000_000);
        const bcd = (n: number): number => Math.floor(n / 10) * 16 + n % 10;
        const want = Array.from({ length: 10000 }, (_, k) => bcd((Math.floor(k / 100) + k % 100) % 100));
        expect([...r.mem.subarray(0x4000, 0x4000 + 10000)]).toEqual(want);
    });
    test("DEC of anything else adjusts the value", () => {
        expect(byte(`X = 1AH; Q = DEC(X);`)).toBe(0x20);
        expect(byte(`X = 0FFH; Y = X + X; X = 12H; Q = DEC(X);`)).toBe(0x12);
    });
    test("MOVE copies exactly the bytes asked for", () => {
        for (const n of [0, 1, 2, 255, 256, 257, 512, 700]) {
            const r = runPlm(`DECLARE A BYTE(800) AT (4000H); DECLARE B BYTE(800) AT (5000H); DECLARE (I, N) ADDRESS;
                DO I = 0 TO LAST(A); A(I) = LOW(I * 7) OR 1; END; N = ${n};
                CALL MOVE(N, .A, .B(1));`);
            const src = [...r.mem.subarray(0x4000, 0x4000 + n)];
            expect([n, ...r.mem.subarray(0x5000, 0x5000 + 801)]).toEqual([n, 0, ...src, ...Array(800 - n).fill(0)]);
        }
    });
    test("MOVE inside a loop keeps the loop's variable", () => {
        expect(word(`DECLARE A BYTE(8); DO X = 0 TO 7; A(X) = X; END; W = 0;
            DO X = 0 TO 3; CALL MOVE(X, .A(X), .A); W = W + X + X + X + A(0); END; R = W;`)).toBe(18 + 0 + 1 + 2 + 3);
    });
    test("TIME waits 200 cycles a unit, give or take 1%", () => {
        const cycles = (n: number): number => runPlm(`DECLARE N BYTE; N = ${n}; CALL TIME(N);`).cycles;
        expect(cycles(0)).toBeLessThan(150);
        for (const n of [1, 10, 255]) expect(Math.abs(cycles(n) - cycles(0) - 200 * n)).toBeLessThanOrEqual(2 * n + 10);
    });
    test("a program's own declarations win", () => {
        expect(word(`MOVE: PROCEDURE (N); DECLARE N BYTE; R = N; END MOVE; CALL MOVE(5);`)).toBe(5);
        expect(word(`DECLARE SIZE ADDRESS; DECLARE LAST BYTE(3); SIZE = 7; LAST(1) = 4; R = SIZE * 10 + LAST(1);`)).toBe(74);
    });
});

describe("ports", () => {
    const ports = (src: string, input: (n: number) => number = (n) => n * 10) =>
        runPlm(VARS + src, 5_000_000, undefined, input);

    test("INPUT reads and OUTPUT writes", () => {
        const r = ports(`X = 7; OUTPUT(2) = X; OUTPUT(0FFH) = X + 1; W = INPUT(3) + 500; OUTPUT(1) = INPUT(4); R = W;`);
        expect(r.io).toEqual(["out 2 = 7", "out 255 = 8", "in 3", "in 4", "out 1 = 40"]);
        expect(r.word(R)).toBe(530);
    });
    test("in expressions, on either side", () => {
        const want: [string, number][] = [
            ["INPUT(5) - X", 43], ["X + INPUT(5)", 57], ["INPUT(5) - INPUT(2)", 30], ["INPUT(5) / INPUT(1)", 5],
            ["(X * 3) XOR INPUT(1)", 31], ["SHR(INPUT(8), 4)", 5], ["100 - INPUT(1)", 90], ["INPUT(5) > INPUT(2)", 255], ["A(INPUT(1) / 5)", 9],
        ];
        for (const [e, n] of want) {
            expect([e, ports(`DECLARE A BYTE(3); A(2) = 9; X = 7; Q = ${e};`).byte(Q)]).toEqual([e, n]);
        }
    });
    test("several targets at once", () => {
        const r = ports(`DECLARE A BYTE(3); X = 1; A(X), OUTPUT(1), W, OUTPUT(2) = 300 + X; R = W; Q = A(1);`);
        expect(r.io).toEqual(["out 1 = 45", "out 2 = 45"]);
        expect([r.word(R), r.byte(Q)]).toEqual([301, 45]);
    });
    test("a loop polls until the device is ready", () => {
        let polls = 0;
        const r = ports(`X = 0; DO WHILE (INPUT(1) AND 80H) = 0; X = X + 1; END; Q = X;`, () => ++polls > 5 ? 0x80 : 0x7f);
        expect(r.byte(Q)).toBe(5);
        const out = ports(`DO X = 1 TO 4; OUTPUT(9) = X; END;`);
        expect(out.io).toEqual([1, 2, 3, 4].map((n) => `out 9 = ${n}`));
    });
    test("every INPUT in a condition is read", () => {
        expect(ports(`IF INPUT(1) = 0 AND INPUT(2) = 20 THEN X = 1;`).io).toEqual(["in 1", "in 2"]);
        expect(ports(`IF INPUT(1) = 10 OR INPUT(2) = 20 THEN X = 1;`).io).toEqual(["in 1", "in 2"]);
        expect(ports(`X = INPUT(1); X = INPUT(1); OUTPUT(3) = 0; OUTPUT(3) = 0;`).io).toEqual(["in 1", "in 1", "out 3 = 0", "out 3 = 0"]);
    });
    test("port numbers are constants from 0 to 255", () => {
        expect(ports(`DECLARE BASE LITERALLY '10H'; OUTPUT(BASE + 1) = 5;`).io).toEqual(["out 17 = 5"]);
        expect(() => ports(`OUTPUT(X) = 1;`)).toThrow(/port number of OUTPUT must be a constant/);
        expect(() => ports(`X = INPUT(X);`)).toThrow(/port number of INPUT must be a constant/);
        expect(() => ports(`OUTPUT(256) = 1;`)).toThrow(/out of range: 256/);
        expect(() => ports(`OUTPUT(1) = 256;`)).toThrow(/byte literal out of range/);
    });
    test("a program's own INPUT and OUTPUT win", () => {
        const r = ports(`DECLARE OUTPUT BYTE(4); INPUT: PROCEDURE (N) BYTE; DECLARE N BYTE; RETURN N + 1; END INPUT;
            OUTPUT(2) = INPUT(5); Q = OUTPUT(2);`);
        expect([r.byte(Q), r.io]).toEqual([6, []]);
    });
});

describe("recursion", () => {
    test("one procedure", () => {
        expect(word(`FACT: PROCEDURE (N) ADDRESS REENTRANT; DECLARE N BYTE;
            IF N = 0 THEN RETURN 1; RETURN N * FACT(N - 1); END FACT; R = FACT(8);`)).toBe(40320);
        expect(word(`FIB: PROCEDURE (N) ADDRESS REENTRANT; DECLARE N ADDRESS;
            IF N < 2 THEN RETURN N; RETURN FIB(N - 1) + FIB(N - 2); END FIB; R = FIB(15);`)).toBe(610);
        expect(word(`ACK: PROCEDURE (M, N) ADDRESS REENTRANT; DECLARE M BYTE; DECLARE N ADDRESS;
            IF M = 0 THEN RETURN N + 1; IF N = 0 THEN RETURN ACK(M - 1, 1);
            RETURN ACK(M - 1, ACK(M, N - 1)); END ACK; R = ACK(2, 5);`)).toBe(13);
    });
    test("two procedures that call each other", () => {
        expect(byte(`EVEN: PROCEDURE (N) BYTE REENTRANT; DECLARE N BYTE; IF N = 0 THEN RETURN 1; RETURN ODD(N - 1); END EVEN;
            ODD: PROCEDURE (N) BYTE REENTRANT; DECLARE N BYTE; IF N = 0 THEN RETURN 0; RETURN EVEN(N - 1); END ODD;
            Q = EVEN(30) * 10 + ODD(30);`)).toBe(10);
    });
    test("arguments that use the parameters they replace", () => {
        expect(word(`P: PROCEDURE (N, A, B) ADDRESS REENTRANT; DECLARE N BYTE; DECLARE (A, B) ADDRESS;
            IF N = 0 THEN RETURN A * 100 + B; RETURN P(N - 1, B, A + N); END P; R = P(3, 1, 2);`)).toBe(405);
        expect(word(`P: PROCEDURE (N, A, B) REENTRANT; DECLARE N BYTE; DECLARE (A, B) ADDRESS;
            IF N = 0 THEN DO; R = A * 100 + B; RETURN; END; CALL P(N - 1, B, A + N); R = R + A; END P;
            CALL P(3, 1, 2);`)).toBe(405 + 4 + 2 + 1);
    });
    test("local variables of every size are saved, and nothing else", () => {
        const sizes = [1, 2, 3, 8, 12, 13, 14, 15, 40, 252, 253, 254, 255, 300];
        const shapes = [
            ...sizes.map((n) => [`T(${n}) BYTE`, `DECLARE I ADDRESS;`, "T(I)", n] as const),
            ["T(5) STRUCTURE (A BYTE, B BYTE)", "DECLARE I ADDRESS;", "T(I).B", 5] as const,
        ];
        for (const [decl, index, at, n] of shapes) {
            // BUMP's counter comes right after P's variables, and changes while P runs.
            const r = runPlm(`${VARS}
                P: PROCEDURE (N) BYTE REENTRANT;
                    ${index} DECLARE N BYTE; DECLARE ${decl};
                    DO I = 0 TO ${n - 1}; ${at} = LOW(I) + N; END;
                    CALL BUMP;
                    IF N > 0 THEN DO; X = P(N - 1); W = W + X; END;
                    DO I = 0 TO ${n - 1}; IF ${at} <> LOW(I + N) THEN Q = Q + 1; END;
                    RETURN N;
                END P;
                BUMP: PROCEDURE; DECLARE C BYTE; C = C + 1; Y = C; END BUMP;
                Q, W = 0; X = P(3); W = W + X; CALL BUMP; R = W * 10 + Y;`);
            expect([decl, r.byte(Q), r.word(R)]).toEqual([decl, 0, 65]);
        }
    });
    test("RETURN of a call to itself needs no stack", () => {
        // 20000 activations would not fit in memory.
        expect(word(`SUM: PROCEDURE (N, S) ADDRESS REENTRANT; DECLARE (N, S) ADDRESS;
            IF N = 0 THEN RETURN S; RETURN SUM(N - 1, S + N); END SUM; R = SUM(20000, 0);`)).toBe((20000 * 20001 / 2) & 0xffff);
    });
    test("quicksort, with the loops' variables in memory across calls", () => {
        const r = runPlm(`DECLARE A BYTE(60) AT (4000H); DECLARE I BYTE;
            SORT: PROCEDURE (LO, HI) REENTRANT; DECLARE (LO, HI, I, J, P, T) BYTE;
                IF LO >= HI THEN RETURN;
                P = A(HI); I = LO;
                DO J = LO TO HI - 1; IF A(J) < P THEN DO; T = A(I); A(I) = A(J); A(J) = T; I = I + 1; END; END;
                T = A(I); A(I) = A(HI); A(HI) = T;
                IF I > 0 THEN CALL SORT(LO, I - 1);
                CALL SORT(I + 1, HI);
            END SORT;
            DO I = 0 TO LAST(A); A(I) = I * 91 + 17; END; CALL SORT(0, LAST(A));`);
        expect([...r.mem.subarray(0x4000, 0x403c)]).toEqual(Array.from({ length: 60 }, (_, i) => (i * 91 + 17) & 255).sort((a, b) => a - b));
    });
    test("a loop that calls the procedure around it", () => {
        // Leaves of a tree with 3 branches at each of 4 levels.
        expect(word(`WALK: PROCEDURE (N) REENTRANT; DECLARE (N, K) BYTE;
            IF N = 0 THEN DO; W = W + 1; RETURN; END; DO K = 1 TO 3; CALL WALK(N - 1); END; END WALK;
            W = 0; CALL WALK(4); R = W;`)).toBe(81);
        // With a shared counter the inner activations end the outer loops.
        expect(word(`WALK: PROCEDURE (N) REENTRANT; DECLARE N BYTE;
            DO X = 1 TO 3; W = W + X; END;
            IF N > 0 THEN DO X = 1 TO 4; W = W + 1; CALL WALK(N - 1); END; END WALK;
            W = 0; CALL WALK(1); R = W;`)).toBe(6 + 1 + 6);
    });
    test("an interrupt may call what it interrupts", () => {
        const r = runPlm(`${VARS} DECLARE T ADDRESS;
            MIX: PROCEDURE (A, B) ADDRESS REENTRANT; DECLARE (A, B, C) ADDRESS; C = A + B; RETURN C * 3 - A; END MIX;
            H: PROCEDURE INTERRUPT 7; T = MIX(T, 7); END H;
            W = 0; ENABLE; DO V = 1 TO 200; W = MIX(W, V); END; DISABLE; R = W;`, 5_000_000, { n: 7, gap: () => 23 });
        let w = 0;
        for (let v = 1; v <= 200; v++) w = ((w + v) * 3 - w) & 0xffff;
        expect([r.word(R), r.interrupts > 200]).toEqual([w, true]);
    });
});

describe("Intel syntax", () => {
    // Enough of CP/M to print: a routine at 5 that reads C and DE, spoils every
    // register, and stops the program for function 0.
    const cpm = (src: string): string => {
        const text = compile(src, { origin: 0x100, stack: 0xf000 }).replace(/\n\s+end\s*$/, "\n");
        const r = runAsm(`    org 0\n    jmp start\n    org 5\n    jmp cpmbdos\n${text}
            org 0F800h
            cpmbdos: mov a, c\n ora a\n jz cpmhalt\n cpi 9\n jz cpmstr
            mov a, e\n out 1
            cpmret: lxi b, 0A55Ah\n lxi d, 5AA5h\n lxi h, 1234h\n mvi a, 34h\n ret
            cpmhalt: hlt
            cpmstr: ldax d\n cpi 24h\n jz cpmret\n out 1\n inx d\n jmp cpmstr\n end`);
        return r.io.map((x) => String.fromCharCode(Number(x.split("= ")[1]))).join("");
    };
    const BDOS = "BDOS: PROCEDURE (F, A) BYTE; DECLARE F BYTE, A ADDRESS; GO TO 5; END BDOS;";

    test("GO TO an address passes the parameters on in C and DE, and the result back", () => {
        expect(cpm(`100H: ${BDOS} DECLARE X BYTE;
            X = BDOS(2, 'A'); X = BDOS(9, .('B', 'CD', 45H, '$')); X = BDOS(9, .'F$');
            IF X = 34H THEN X = BDOS(2, 'G'); X = BDOS(0, 0); X = BDOS(2, 'H'); EOF`)).toBe("ABCDEFG");
    });

    test("one parameter goes in BC, two words in BC and DE", () => {
        const text = (params: string, type: string): string =>
            compile(`P: PROCEDURE (${params}); DECLARE (${params}) ${type}; GO TO 0F809H; END P; ${params === "A" ? "CALL P(1)" : "CALL P(1, 2)"};`);
        expect(text("A", "BYTE")).toMatch(/lda\s+p_a\s+mov\s+c, a\s+jmp\s+0F809h/);
        expect(text("A, B", "ADDRESS")).toMatch(/lhld\s+p_b\s+xchg\s+lhld\s+p_a\s+mov\s+b, h\s+mov\s+c, l\s+jmp\s+0F809h/);
    });

    test("a parameter changed in a loop is passed on as it is", () => {
        expect(cpm(`${BDOS} DECLARE X BYTE;
            PUT: PROCEDURE (F, C) BYTE; DECLARE (F, C) BYTE; DO C = 'A' TO 'W'; X = C; X = X + C; X = X XOR C; END; GO TO 5; END PUT;
            X = PUT(2, 'A');`)).toBe("X");
    });

    test("conditions look at the lowest bit only", () => {
        const holds = (e: string): number => runPlm(`${VARS} X = 1; Y = 2; W = 101H; R = 0;
            IF ${e} THEN R = 1; Q = 0; DO WHILE (${e}) AND (Q = 0); Q = 1; R = R + 2; END; IF NOT (${e}) THEN R = R + 4;`).word(R);
        for (const e of ["X", "3", "W", "NOT Y", "X AND 3", "Y OR 1", "X XOR Y", "SHR(Y, 1)", "NOT X OR X", "(Y := 5)", "X = 1"]) expect([e, holds(e)]).toEqual([e, 3]);
        for (const e of ["Y", "2", "NOT X", "X AND Y", "Y OR 4", "W AND 100H", "NOT X AND 0FFH", "(Y := 4)", "X = 2"]) expect([e, holds(e)]).toEqual([e, 4]);
    });

    test("AND and OR evaluate both sides", () => {
        const r = runPlm(`${VARS} X, Y = 0; IF X AND (Y := 1) THEN Q = 1; IF NOT X OR (X := 4) THEN R = X * 10 + Y;`);
        expect(r.word(R)).toBe(41);
    });

    test("an assignment inside an expression", () => {
        const r = runPlm(`${VARS} DECLARE A(4) BYTE;
            X = 3; W = (Y := X + 1) * 10 + Y;
            V = (A(Y - 2) := 300H + 7);
            R = W + V + A(2); Q = (X := 200) + (Y := 100);`);
        expect(r.word(R)).toBe(44 + 0x307 + 7);
        expect(r.byte(Q)).toBe(44);
    });

    test("the left side's index comes before the value", () => {
        const r = runPlm(`${VARS} DECLARE A(4) BYTE INITIAL (1, 2, 3, 4), T(3) ADDRESS;
            X = 3; DO WHILE X > 0; A(X) = A(X := X - 1); END;
            Y = 0; T(Y) = (Y := Y + 1) + 500; T(Y := Y + 1) = Y;
            R = A(1) * 100 + A(2) * 10 + A(3); Q = LOW(T(0) - 500) * 10 + T(2);`);
        expect(r.word(R)).toBe(123);
        expect(r.byte(Q)).toBe(12);
    });

    test("comparisons evaluate their sides from left to right", () => {
        for (const type of ["BYTE", "ADDRESS"]) {
            const r = runPlm(`${VARS} DECLARE (A, B) ${type}; R = 0;
                A = 5; IF (A := 3) > A THEN R = R + 1; A = 5; IF A > (A := 3) THEN R = R + 2;
                A = 5; IF (A := 3) <= A THEN R = R + 4; A = 5; IF A <= (A := 3) THEN R = R + 8;`);
            expect([type, r.word(R)]).toEqual([type, 6]);
        }
    });

    test("an argument may assign a variable the loop keeps in a register", () => {
        const use = "ADD3: PROCEDURE (A, B) ADDRESS @; DECLARE (A, B) ADDRESS; DECLARE T(20) BYTE; IF A = 0 THEN RETURN B; RETURN A + B; END ADD3;";
        for (const kind of ["", "REENTRANT"]) {
            const r = runPlm(`${VARS} ${use.replace("@", kind)}
                RUN: PROCEDURE; DECLARE (I, S) ADDRESS; I, S = 0;
                    DO WHILE I < 10; S = ADD3((I := I + 1), S) + I; END; R = S; END RUN;
                CALL RUN;`);
            expect([kind, r.word(R)]).toEqual([kind, 110]);
        }
    });

    test("MOVE arguments may assign it too, and so may either side of a sum", () => {
        const r = runPlm(`${VARS} DECLARE A(5) BYTE INITIAL (1, 2, 3, 4, 5), B(5) BYTE, (I, S) ADDRESS;
            I, S = 0; DO WHILE I < 4; CALL MOVE(1, .A(I), .B(I := I + 1)); S = S + I + I + I; END;
            Q = B(1) + B(4); R = S;
            W = 0; R = R * 1000; DO WHILE W < 10; R = R + (W + (W := W + 1)); END;`);
        expect(r.byte(Q)).toBe(5);
        expect(r.word(R)).toBe(30100);
    });

    test("DO WHILE with an even constant never runs", () => {
        expect(runPlm(`${VARS} R = 7; DO WHILE 2; R = 8; END;`, 10_000).word(R)).toBe(7);
    });

    test("saving a large frame leaves the interrupted loop's register alone", () => {
        for (const n of [20, 255, 256, 257, 300]) {
            const r = runPlm(`${VARS} DECLARE DONE BYTE, Z ADDRESS;
                P: PROCEDURE (N) ADDRESS REENTRANT; DECLARE N BYTE; DECLARE T(${n}) BYTE; T(3) = N; RETURN T(3) + 100; END P;
                TICK: PROCEDURE INTERRUPT 7; DECLARE I BYTE; DECLARE S ADDRESS; S = 0;
                    DO I = 1 TO 5; S = S + P(I) + I; END; R = S; DONE = DONE + 1; END TICK;
                DONE = 0; ENABLE; DO WHILE DONE < 3; Z = P(1); END;`, 5_000_000, { n: 7, gap: () => 500 });
            expect([n, r.word(R)]).toEqual([n, 530]);
        }
    });

    test("characters are numbers", () => {
        const r = runPlm(`${VARS} DECLARE (A, B, C) BYTE INITIAL ('X', 2), D ADDRESS INITIAL ('AB');
            C = '0' + B; W = 'AB'; R = W - D + A; Q = C;`);
        expect(r.word(R)).toBe(0x58);
        expect(r.byte(Q)).toBe(0x32);
    });

    test("constant lists hold bytes, words, text and addresses", () => {
        const r = runPlm(`${VARS} DECLARE P ADDRESS, B BASED P BYTE, T BASED P ADDRESS;
            P = .(1, 'It''s "x"', 1000, .X, '');
            X = 77; Q = B(0) + B(3) + B(6); P = P + 9; R = T(0); P = T(1); NEXT = B(0);`);
        expect(r.byte(Q)).toBe(1 + 0x27 + 0x22);
        expect(r.word(R)).toBe(1000);
        expect(r.byte(NEXT)).toBe(77);
    });

    test("several BASED variables in a list, used with an index", () => {
        const r = runPlm(`${VARS} DECLARE (P, S) ADDRESS, A(4) BYTE INITIAL (1, 2, 3, 4), (B BASED P, C BASED S) BYTE;
            P = .A; S = .A(2); B(1) = 9; R = A(1) * 100 + C(1) * 10 + C;`);
        expect(r.word(R)).toBe(943);
    });
});

describe("blocks", () => {
    const pair = (src: string, vars = VARS): number[] => { const r = runPlm(vars + src); return [r.word(R), r.word(R + 2) & 0xff]; };

    test("each has its own variables", () => {
        expect(pair(`DO; DECLARE A BYTE INITIAL (3); R = A; END; DO; DECLARE A BYTE INITIAL (5); Q = A; END;`)).toEqual([3, 5]);
        expect(pair(`X = 1; DO; DECLARE X ADDRESS; X = 700; R = X; END; Q = X;`)).toEqual([700, 1]);
    });
    test("nested procedures see what is around them and hide the rest", () => {
        expect(pair(`
            P: PROCEDURE ADDRESS; RETURN 1; END P;
            O: PROCEDURE (N) ADDRESS;
                DECLARE (N, T) ADDRESS;
                P: PROCEDURE (K); DECLARE K BYTE; T = T + N + K; END P;
                T = 0; CALL P(1); CALL P(2); RETURN T;
            END O;
            R = O(100); Q = P;`)).toEqual([203, 1]);
    });
    test("a loop shares its counter with a nested procedure", () => {
        expect(word(`R = 0; DO X = 1 TO 4; DO; ADD: PROCEDURE; R = R + X; END ADD; CALL ADD; CALL ADD; END; END;`)).toBe(20);
    });
    test("block variables belong to the frame of a REENTRANT procedure", () => {
        expect(word(`F: PROCEDURE (N) ADDRESS REENTRANT; DECLARE N ADDRESS;
            IF N = 0 THEN RETURN 0;
            DO; DECLARE K ADDRESS; K = N; V = F(N - 1); RETURN V + K; END;
            END F; R = F(5);`)).toBe(15);
    });
    test("DATA stays out of the frame of a REENTRANT procedure", () => {
        expect(word(`F: PROCEDURE (N) ADDRESS REENTRANT; DECLARE D (300) BYTE DATA (1, 2, 3, 4), N BYTE, K ADDRESS;
            IF N = 0 THEN RETURN 0;
            K = D(N); V = F(N - 1); RETURN V + K; END F; R = F(3);`)).toBe(9);
    });
    test("a handler inside a procedure nothing calls keeps its variables", () => {
        expect(word(`P: PROCEDURE; DECLARE T BYTE; H: PROCEDURE INTERRUPT 7; T = T + 1; END H; T = 1; END P; R = 7;`)).toBe(7);
    });
    test("a module is a block, unless something jumps to its name", () => {
        expect(pair(`DECLARE A BYTE; P: PROCEDURE; A = 3; END P; CALL P; R = A; Q = 1; END M; EOF`, "M: DO;" + VARS)).toEqual([3, 1]);
        expect(pair(`Q = 0; END M;`.replace("Q = 0;", "V = V + 1; R = V; Q = 2; IF V < 3 THEN GO TO M;"), "M: DO;" + VARS)).toEqual([3, 2]);
        expect(() => word(`L: DO; R = 1; END N;`)).toThrow(/END N does not match L: DO/);
    });
});

describe("placing variables and constants", () => {
    test("AT part of another variable", () => {
        expect(word(`DECLARE (A, B) BYTE AT (.V); A = 1; B = 2; R = V;`)).toBe(0x201);
        expect(word(`DECLARE A BYTE AT (.T(1) + 1); DECLARE T(4) BYTE; A = 5; R = T(2);`)).toBe(5);
        expect(word(`DECLARE S STRUCTURE (A BYTE, B(3) BYTE), A BYTE AT (.S.B(1)); A = 4; R = S.B(1);`)).toBe(4);
        expect(byte(`DECLARE A BYTE AT (.R + 2); A = 9;`)).toBe(9);
    });
    test("a value written under one name is read under the other", () => {
        expect(word(`DECLARE A BYTE AT (.X); X = 1; A = X + 1; R = X; DO X = 1 TO 3; R = R + A; END;`)).toBe(8);
    });
    test("AT needs a constant address", () => {
        expect(() => word(`DECLARE A BYTE AT (.B), B BYTE AT (.A); A = 1;`)).toThrow(/address of 'A' depends on itself/);
        expect(() => word(`DECLARE A BYTE AT (V); A = 1;`)).toThrow(/address of 'A' must be a constant/);
    });
    test("DATA and (*) count their values", () => {
        expect(word(`DECLARE T DATA ('ABC', 1, 2), A (*) ADDRESS INITIAL (.T, .T + 1, 'AB'), C BASED V BYTE;
            V = A(1); R = C * 256 + LENGTH(T) * 16 + LENGTH(A);`)).toBe(0x4253);
        expect(word(`DECLARE A (2) BYTE DATA (LOW(.V), HIGH(.V)); R = A(0) + SHL(DOUBLE(A(1)), 8) - .V;`)).toBe(0);
        expect(() => word(`DECLARE A (*) BYTE; R = 1;`)).toThrow(/\(\*\) needs INITIAL or DATA/);
    });
    test("MEMORY starts after the last variable", () => {
        expect(word(`DECLARE A (9) BYTE; MEMORY(3) = 9; R = MEMORY(3) + (.MEMORY > .A(8)) - 255;`)).toBe(9);
        expect(word(`DECLARE MEMORY BYTE; MEMORY = 4; R = MEMORY;`)).toBe(4);
    });
});

describe("sizes", () => {
    test("DOUBLE widens a finished byte result", () => {
        expect(word(`X, Y = 128; R = DOUBLE(X + Y);`)).toBe(0);
        expect(word(`X, Y = 128; R = DOUBLE(X) + Y;`)).toBe(256);
    });
    test("a byte assigned inside an expression wraps", () => {
        expect(word(`X = 255; R = 5 + (X := X + 1);`)).toBe(5);
    });
    test("WORD is a type and may be a name", () => {
        expect(word(`DECLARE A WORD; A = 600; R = A;`)).toBe(600);
        expect(word(`DECLARE WORD BYTE; WORD = 5; R = WORD + 1;`)).toBe(6);
    });
});

test("DECLARE ... LABEL is accepted", () => {
    expect(word(`DECLARE (L, M) LABEL; GO TO M; L: R = 7; HALT; M: GO TO L;`)).toBe(7);
});

test("GO TO an address in a variable, also one held in a register", () => {
    // Machine code that stores DE, the second parameter.
    const go = `DECLARE CODE (7) BYTE INITIAL (0EBH, 22H, 0, 0E0H, 0C9H);
        P: PROCEDURE (A, B); DECLARE (A, B, F) ADDRESS; F = .CODE; `;
    expect(word(`${go} GO TO F; END P; CALL P(1, 77);`)).toBe(77);
    expect(word(`${go} DO V = .CODE TO .CODE; X = X + 1; GO TO V; END; END P; CALL P(1, 78);`)).toBe(78);
    expect(word(`${go} DO F = .CODE TO .CODE; GO TO F; END; END P; CALL P(1, 79);`)).toBe(79);
});

describe("GO TO from a procedure into the main program", () => {
    const loop = `X = 0; L: X = X + 1; IF X < 200 THEN CALL P;`;
    // The lowest address from 8000h to DFFFh that was written to.
    const lowest = (src: string, stack?: number): number => {
        const { mem } = runAsm(compile(src, { origin: 0, ...(stack ? { stack } : {}) }));
        return 0x8000 + mem.subarray(0x8000, 0xe000).findIndex((b) => b !== 0);
    };
    test("does not use up the stack", () => {
        const src = `DECLARE STK (40) BYTE AT (8000H), X BYTE; P: PROCEDURE; GO TO L; END P;
            STACKPTR = .STK(LENGTH(STK)); ${loop}`;
        expect(lowest(src)).toBeGreaterThanOrEqual(0x8020);
        expect(lowest(`DECLARE X BYTE; P: PROCEDURE; Q: PROCEDURE; GO TO L; END Q; CALL Q; END P; ${loop}`, 0x8028)).toBeGreaterThanOrEqual(0x8020);
    });
    test("goes back to the stack the main program chose last", () => {
        const src = (go: string): string => `DECLARE S (20) ADDRESS, S2 (20) ADDRESS; P: PROCEDURE;
            W = STACKPTR; STACKPTR = .S2(20); STACKPTR = W; ${go} END P; STACKPTR = .S(20); V = 0;
            L: R = STACKPTR; R = R - .S(20); V = V + 1; IF V < 4 THEN CALL P;`;
        expect(word(src("GO TO L;"))).toBe(0);
        expect(word(src("IF V < 9 THEN GO TO L;"))).toBe(0);
        expect(word(src("STACKPTR = .S2(20); GO TO L;"))).toBe(0);
    });
    test("finds the variables a loop kept in registers", () => {
        expect(word(`P: PROCEDURE; IF W = 7 THEN GO TO L; END P;
            V, W = 0; DO WHILE 1; V = V + 3; W = W + 1; CALL P; END; L: R = V;`)).toBe(21);
        expect(word(`P: PROCEDURE; IF W = 7 THEN GO TO L; END P; Z: PROCEDURE; CALL P; END Z;
            V, W = 0; DO V = 1 TO 50; W = W + 1; CALL Z; END; L: R = V;`)).toBe(7);
        // The inner loop needs the register, and V must not wait on the stack.
        expect(word(`DECLARE T (9) BYTE; P: PROCEDURE; IF X = 5 THEN GO TO L; END P;
            DO V = 3 TO 9; V = V + 0; DO X = 0 TO 8; T(X) = X; T(X) = T(X) + X; CALL P; END; END; L: R = V;`)).toBe(3);
    });
});

describe("STACKPTR", () => {
    test("can be read, set and put back", () => {
        expect(word(`DECLARE S (20) ADDRESS, OLD ADDRESS; P: PROCEDURE; W = STACKPTR; END P;
            OLD = STACKPTR; STACKPTR = .S(LENGTH(S)); CALL P; V = STACKPTR;
            STACKPTR = OLD; R = STACKPTR; R = (V - W) + (V = .S(20)) + (R = OLD);`)).toBe(2 + 255 + 255);
        expect(word(`DECLARE S (20) ADDRESS; V = .S(10); STACKPTR, W = V; R = STACKPTR - W;`)).toBe(0);
    });
    test("keeps loops from leaving things on the stack", () => {
        expect(word(`DECLARE S (40) ADDRESS, T (9) BYTE; V = 0; DO X = 1 TO 3;
            DO Y = 1 TO 8; T(Y) = Y; T(Y) = T(Y) + Y; STACKPTR = .S(40); END; V = V + X; END; R = V;`)).toBe(6);
    });
    test("is only a name if declared", () => {
        expect(word(`DECLARE STACKPTR BYTE; STACKPTR = 5; R = STACKPTR;`)).toBe(5);
        expect(() => word(`R = (STACKPTR := 5);`)).toThrow(/cannot use := with STACKPTR/);
    });
});

test("an array without an index is its first element", () => {
    const s = "DECLARE A(3) BYTE INITIAL(5, 6, 7), WW(2) ADDRESS INITIAL(1000, 2000); ";
    expect(word(`${s} R = A + WW;`)).toBe(1005);
    expect(word(`${s} A, WW = 0; R = A(0) + A(1) + WW(0) + WW(1);`)).toBe(2006);
    expect(word(`${s} V = (A := 9) + A; IF A THEN WW = WW + V; R = WW;`)).toBe(1018);
    expect(word(`${s} DECLARE P ADDRESS, B BASED P (9) BYTE; P = .A(1); B = B + 1; R = B + A(1) * 10;`)).toBe(77);
    expect(word(`${s} F: PROCEDURE (X) ADDRESS; DECLARE X ADDRESS; RETURN X + 1; END F; DO WHILE A < 9; A = A + 1; END; R = F(WW) + A;`)).toBe(1010);
});

describe("the address of a label", () => {
    test("can be jumped to and stored", () => {
        expect(word(`DECLARE P ADDRESS; V = 1; P = .L; GO TO P; V = 2; L: R = V;`)).toBe(1);
        expect(word(`DECLARE T (2) ADDRESS DATA (.L1, .L2 - 3), P ADDRESS; P = T(1) + 3; GO TO P; L1: R = 1; HALT; L2: R = 2;`)).toBe(2);
    });
    test("lets a procedure end the loop that calls it", () => {
        // Nothing but the jump keeps the variables of these loops out of a register.
        const p = "DECLARE A ADDRESS, N BYTE, T (20) BYTE; P: PROCEDURE; N = N + 1; IF N = 7 THEN GO TO A; END P; A = .L; N, V = 0;";
        expect(word(`${p} DO X = 0 TO 8; T(X) = X; T(X) = T(X) + X; CALL P; END; L: R = X;`)).toBe(6);
        expect(word(`${p} DO WHILE V < 20; T(V) = V; V = V + 1; T(V) = V; V = V + 1; CALL P; END; L: R = V;`)).toBe(14);
        expect(word(`DECLARE A ADDRESS; P: PROCEDURE; IF X = 7 THEN GO TO A; END P;
            A = .L; DO X = 0 TO 9; CALL P; END; L: R = X;`)).toBe(7);
    });
});

test("names of built-in functions can be declared", () => {
    expect(word(`P: PROCEDURE (HIGH, LOW) ADDRESS; DECLARE (HIGH, LOW) BYTE; RETURN HIGH * 10 + LOW; END P;
        R = P(3, 4) + LOW(513);`)).toBe(35);
    expect(() => runPlm("DECLARE LOW (3) BYTE, X BYTE; X = LOW(1);")).toThrow(/'LOW' is declared here/);
});

test("the address of a number is that of a constant", () => {
    expect(word("DECLARE P ADDRESS, B BASED P BYTE; P = .0E5H; R = B;")).toBe(0xe5);
});

test("a label belongs to the statement after it", () => {
    expect(word("V = 1; IF V = 1 THEN R = 5; ELSE L: R = 6;")).toBe(5);
    expect(word("V = 1; IF V = 0 THEN L: R = 6; ELSE R = 5;")).toBe(5);
    expect(word("R = 5; IF R = 0 THEN L: M: DO; R = 6; END M;")).toBe(5);
    expect(word("V = 1; DO CASE V; L0: R = 7; L1: M1: R = 8; R = 9; END;")).toBe(8);
    expect(word("V, R = 0; IF V THEN; ELSE L: DO; R = R + 1; IF R < 4 THEN GO TO L; END;")).toBe(4);
});

describe("CALL through an address", () => {
    const procs = `DECLARE P ADDRESS, B BYTE; ONE: PROCEDURE (C); DECLARE C BYTE; R = R * 10 + C; END ONE;
        TWO: PROCEDURE (A, C); DECLARE A ADDRESS, C BYTE; R = A - C; END TWO; NONE: PROCEDURE; R = R + 1; END NONE; R = 0; `;
    test("passes up to two arguments", () => {
        expect(word(`${procs} P = .ONE; CALL P(3); B = 4; CALL P(B); P = .NONE; CALL P;`)).toBe(35);
        expect(word(`${procs} P = .TWO; V = 1000; CALL P(V + 1, 2);`)).toBe(999);
        expect(() => word(`${procs} CALL P(1, 2, 3);`)).toThrow(/at most two arguments/);
        expect(() => word(`${procs} CALL B;`)).toThrow(/not a procedure or an ADDRESS variable/);
    });
    test("still allows direct calls of the same procedure", () => {
        expect(word(`${procs} P = .ONE; CALL ONE(1); CALL P(2); CALL ONE(3);`)).toBe(123);
    });
    test("takes the address before the arguments change it", () => {
        expect(word(`${procs} P = .ONE; CALL P(LOW((P := .NONE) - P) + 7);`)).toBe(7);
        expect(word(`${procs} F: PROCEDURE BYTE; P = .NONE; RETURN 8; END F; P = .ONE; CALL P(F);`)).toBe(8);
    });
    test("the address can be a parameter, BASED, or in a register", () => {
        expect(word(`${procs} DO2: PROCEDURE (Q, X); DECLARE Q ADDRESS, X BYTE; CALL Q(X); CALL Q(X + 1); END DO2; CALL DO2(.ONE, 4);`)).toBe(45);
        expect(word(`${procs} DECLARE T (2) ADDRESS INITIAL (.NONE, .ONE), TP ADDRESS, F BASED TP ADDRESS; TP = .T(1); CALL F(6);`)).toBe(6);
        expect(word(`${procs} DO P = .NONE TO .NONE; CALL P; CALL P; END;`)).toBe(2);
    });
    test("keeps the register variable of a loop, unless the procedure uses it", () => {
        expect(word(`${procs} DECLARE T (9) BYTE; P = .ONE; DO X = 1 TO 4; T(X) = X; T(X) = T(X) + 1; CALL P(T(X)); END;`)).toBe(2345);
        expect(word(`${procs} DECLARE T (9) BYTE; SKIP: PROCEDURE; X = X + 1; END SKIP; P = .SKIP;
            DO X = 0 TO 7; T(X) = X; T(X) = T(X) + 1; R = R + T(X); CALL P; END;`)).toBe(16);
    });
    test("a jump out of the procedure ends the loop around the call", () => {
        expect(word(`${procs} DECLARE T (20) BYTE; OUT: PROCEDURE; B = B + 1; IF B = 5 THEN GO TO L; END OUT; P = .OUT; B = 0;
            DO X = 0 TO 9; T(X) = X; T(X) = T(X) + X; CALL P; END; L: R = X;`)).toBe(4);
        expect(word(`${procs} DECLARE T (20) BYTE, A ADDRESS; OUT: PROCEDURE; B = B + 1; IF B = 5 THEN GO TO A; END OUT; P = .OUT; A = .L; B = 0;
            DO X = 0 TO 9; T(X) = X; T(X) = T(X) + X; CALL P; END; L: R = X;`)).toBe(4);
    });
    test("saves the variables of a REENTRANT procedure that is running", () => {
        expect(word(`DECLARE P ADDRESS; F: PROCEDURE (N) REENTRANT; DECLARE N BYTE; IF N > 1 THEN CALL P(N - 1); R = R * 10 + N; END F;
            R = 0; P = .F; CALL P(4);`)).toBe(1234);
        expect(word(`DECLARE P ADDRESS; F: PROCEDURE (N) REENTRANT; DECLARE N ADDRESS; G: PROCEDURE; IF N > 1 THEN CALL P(N - 1); END G;
            CALL G; R = R * 10 + N; END F; R = 0; P = .F; CALL P(4);`)).toBe(1234);
    });
    test("also when only the way back to it goes through the address", () => {
        expect(word(`DECLARE P ADDRESS, M BYTE; F: PROCEDURE (N) REENTRANT; DECLARE N BYTE; IF N > 1 THEN DO; M = N - 1; CALL P; END; R = R * 10 + N; END F;
            H: PROCEDURE; CALL F(M); END H; R = 0; P = .H; CALL F(4);`)).toBe(1234);
    });
    test("GO TO an address passes parameters to a procedure of the program", () => {
        expect(word(`${procs} VIA: PROCEDURE (A, C); DECLARE A ADDRESS, C BYTE; GO TO P; END VIA; P = .TWO; CALL VIA(500, 7);`)).toBe(493);
    });
    test("a routine outside gets them in BC and DE", () => {
        const asm = compile(`DECLARE P ADDRESS; P = 5; CALL P(9, 1234H);`, { origin: 0x100, stack: 0xf000 });
        expect(asm).toMatch(/lxi  b, 0009h\n +lxi  d, 1234h\n +call rt_call/);
    });
});

describe("GO TO from a nested procedure to one around it", () => {
    test("continues there, with the stack as it was", () => {
        expect(word(`O: PROCEDURE; N: PROCEDURE; R = 1; GO TO L; END N; R = 0; CALL N; R = 50; L: R = R + 10; END O; CALL O; R = R + 100;`)).toBe(111);
        expect(word(`O: PROCEDURE ADDRESS; M: PROCEDURE; N: PROCEDURE; IF V = 3 THEN GO TO L; END N; CALL N; END M;
            DO WHILE 1; V = V + 1; CALL M; END; L: RETURN V; END O; V = 0; R = O + O * 0;`.replace("O + O * 0", "O + 5"))).toBe(8);
    });
    test("does not lose what loops keep in registers", () => {
        expect(word(`O: PROCEDURE; DECLARE (I, B) BYTE, T (20) BYTE; N: PROCEDURE; B = B + 1; IF B = 5 THEN GO TO L; END N; B = 0;
            DO I = 0 TO 9; T(I) = I; T(I) = T(I) + I; CALL N; END; L: R = I; END O; CALL O;`)).toBe(4);
    });
    test("works in the middle of an expression", () => {
        expect(word(`O: PROCEDURE ADDRESS; N: PROCEDURE ADDRESS; GO TO L; END N; R = V * 3 + (V - N); RETURN 1; L: RETURN 2; END O; V = 9; R = 40 + O;`)).toBe(42);
    });
    test("each activation has its own stack", () => {
        expect(word(`O: PROCEDURE (N) REENTRANT; DECLARE N BYTE; Q: PROCEDURE; GO TO L; END Q;
            IF N > 0 THEN CALL O(N - 1); CALL Q; R = 9999; L: R = R * 10 + N; END O; R = 0; CALL O(3);`)).toBe(123);
    });
    test("respects a stack the procedure sets itself", () => {
        expect(word(`DECLARE S (20) ADDRESS, OLD ADDRESS; O: PROCEDURE; N: PROCEDURE; GO TO L; END N;
            OLD = STACKPTR; STACKPTR = .S(20); CALL N; L: R = STACKPTR; R = R - .S(20); STACKPTR = OLD; END O; CALL O; R = R + 5;`)).toBe(5);
    });
    test("an INTERRUPT procedure can be left by those in it, but not for one around it", () => {
        const src = (label: string): string => `O: PROCEDURE; H: PROCEDURE INTERRUPT 1; N: PROCEDURE; GO TO ${label}; END N;
            CALL N; V = 7; IN: V = V + 1; END H; X = 1; L: X = 2; END O; CALL O;`;
        expect(() => compile(VARS + src("IN"))).not.toThrow();
        expect(() => compile(VARS + src("L"))).toThrow(/would leave INTERRUPT procedure 'H'/);
    });
});

describe("the carry flag", () => {
    const add = "A: PROCEDURE; X = X + Y; END A; ";
    test("CARRY is that of the last addition, subtraction or shift", () => {
        expect(word("X = 200; Y = 100; X = X + Y; R = CARRY;")).toBe(255);
        expect(word("X = 100; Y = 100; X = X + Y; R = CARRY;")).toBe(0);
        expect(word("X = 1; Y = 2; X = X - Y; IF CARRY THEN R = 1; ELSE R = 2;")).toBe(1);
        expect(word("V = 0FFFFH; V = V + 1; R = CARRY;")).toBe(255);
        expect(word("X = 6; R = 0; X = SHR(X, 1); IF CARRY = 0FFH THEN R = 1; X = SHR(X, 1); IF CARRY = 0FFH THEN R = R + 2;")).toBe(2);
        expect(word("X = 255; X = X + 1; R = CARRY;")).toBe(255);
    });
    test("bytes carry at 8 bits, also where a word is wanted", () => {
        expect(word("X = 200; Y = 100; V = X + Y; R = CARRY; IF V <> 300 THEN R = 1;")).toBe(255);
    });
    test("PLUS and MINUS continue a longer number", () => {
        expect(word("X = 99H; Y = 12H; X = DEC(X + 1); Y = DEC(Y PLUS 0); R = SHL(DOUBLE(Y), 8) + X;")).toBe(0x1300);
        expect(word("X = 0; Y = 5; X = X - 1; Y = Y MINUS 0; R = SHL(DOUBLE(Y), 8) + X;")).toBe(0x4ff);
    });
    test("SCL and SCR shift it in", () => {
        expect(word("X = 81H; Y = 1; X = SHL(X, 1); Y = SCL(Y, 1); R = SHL(DOUBLE(Y), 8) + X;")).toBe(0x302);
        expect(word("V = 1; X = 0; V = SHR(V, 1); X = SCR(X, 1); R = X;")).toBe(0x80);
    });
    test("is known in and after procedures, and across jumps and loops", () => {
        expect(word(`${add} X = 200; Y = 100; CALL A; R = CARRY;`)).toBe(255);
        expect(word(`C: PROCEDURE; IF CARRY THEN R = R + 1; END C; R = 0; X = 200; DO Y = 20 TO 60 BY 20; X = X + Y; CALL C; END;`)).toBe(1);
        expect(word(`X = 200; Y = 100; X = X + Y; GO TO L; X = 1; X = X + 1; L: R = CARRY;`)).toBe(255);
        expect(word(`X = 128; R = 0; DO WHILE X <> 0; X = SHL(X, 1); R = CARRY; END;`)).toBe(255);
    });
    test("follows a call through an address", () => {
        const c = "C: PROCEDURE; IF CARRY THEN R = R + 1; X = X + X; END C; DECLARE P ADDRESS; P = .C; R = 0;";
        expect(word(`${c} X = 200; Y = 100; X = X + Y; CALL P; IF CARRY THEN R = R + 10;`)).toBe(1);
        expect(word(`${c} X = 200; X = X - 20; CALL P; IF CARRY THEN R = R + 10;`)).toBe(10);
    });
    test("an index does not change it, nor does a shift by nothing", () => {
        expect(word("DECLARE T (4) BYTE; X = 1; Y = 0; T(X + 1) = Y - X; R = CARRY;")).toBe(255);
        expect(word("X = 255; Y = 1; X = X + Y; X = SHR(X, 0); R = CARRY;")).toBe(255);
        expect(word("DECLARE N BYTE; N = 0; X = 255; Y = 1; X = X + Y; X = SHR(X, N); R = CARRY;")).toBe(255);
    });
    test("the operand on the left is taken before the one on the right changes it", () => {
        expect(word("X = 200; Y = 100; X = X + Y; R = CARRY + (Y + 1);")).toBe(255 + 101);
    });
    test("survives an interrupt that adds", () => {
        const src = `DECLARE (G, N) BYTE; H: PROCEDURE INTERRUPT 7; G = G + 0; G = G + 1; N = CARRY; END H; G, R = 0; ENABLE;
            DO V = 1 TO 200; X = 200; Y = 100; X = X + Y; IF CARRY THEN R = R + 1; END; DISABLE;`;
        const r = runPlm(VARS + src, 5_000_000, { n: 7, gap: () => 97 });
        expect(r.interrupts).toBeGreaterThan(50);
        expect(r.word(R)).toBe(200);
    });
    test("costs nothing where nobody asks", () => {
        const out = compile("DECLARE (X, Y) BYTE; X = X + Y; Y = Y + 1; IF CARRY THEN X = 0; X = X + 1;");
        expect(out.match(/sta +rt_carry/g)).toHaveLength(1);
        expect(compile("DECLARE X BYTE; X = X + 1;")).not.toContain("rt_carry");
    });
    test("is an error where nothing sets it, and the other flags are not known", () => {
        expect(() => compile("DECLARE X BYTE; X = CARRY;")).toThrow(/1:21: the carry flag is not known here/);
        expect(() => compile("DECLARE X BYTE; P: PROCEDURE EXTERNAL; END P; X = X + 1; CALL P; X = X PLUS 1;")).toThrow(/the carry flag is not known here/);
        expect(() => compile("DECLARE X BYTE; X = X + 1; IF ZERO THEN X = 1;")).toThrow(/flag ZERO is not supported/);
        expect(word("DECLARE (ZERO, CARRY) BYTE; ZERO = 3; CARRY = 4; R = ZERO + CARRY;")).toBe(7);
    });
});

describe("BASED on a member of a structure", () => {
    const s = "DECLARE S STRUCTURE (A BYTE, P ADDRESS, Q(2) ADDRESS), T (4) BYTE INITIAL (1, 2, 3, 4), B BASED S.P (4) BYTE, F BASED S.P BYTE; ";
    test("follows the pointer in it", () => {
        expect(word(`${s} S.P = .T; B(1) = 20; S.P = S.P + 1; R = F + B(2) * 100;`)).toBe(420);
        expect(word(`${s} DECLARE C BASED S.P STRUCTURE (X BYTE, W ADDRESS); S.P = .T; X = 0; R = C.W;`)).toBe(0x302);
        expect(word(`${s} S.P = .T; R = 0; DO X = 0 TO 3; R = R + B(X); S.A = X; END;`)).toBe(10);
    });
    test("the member has to be a plain ADDRESS", () => {
        for (const base of ["S.A", "S.Q", "S.Z", "T.P"]) {
            expect(() => runPlm(`${s} DECLARE G BASED ${base} BYTE; G = 1;`)).toThrow(/must be an ADDRESS member/);
        }
    });
});

test("a quotient in a word condition is computed as a word", () => {
    const vars = "DECLARE N BYTE, BIG ADDRESS; X = 255; N = 1; BIG = 256;";
    expect(word(`${vars} R = 2; IF X / (-N) OR BIG THEN R = 1;`)).toBe(2);
    expect(word(`${vars} R = 0; DO WHILE BIG OR X / (-N); R = 1; BIG = 0; X = 0; END;`)).toBe(0);
    expect(word(`${vars} R = 2; IF X / (-N) OR N = 0 THEN R = 1;`)).toBe(1);
});

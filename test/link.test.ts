import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compile, compileFiles, type CompileOptions } from "../src/compile.ts";
import { runAsm } from "./sim.ts";

const MAIN = "DECLARE R ADDRESS PUBLIC AT (0E000H);";
const files = (...texts: string[]): { name: string; text: string }[] => texts.map((text, i) => ({ name: `${"abcdef"[i]}.plm`, text }));
const build = (texts: string[], opts: CompileOptions = {}): string => compileFiles(files(...texts), { origin: 0, stack: 0xf000, ...opts });
const run = (...texts: string[]): number => runAsm(build(texts), 1_000_000).word(0xe000);

describe("a program of several files", () => {
    const lib = `LIB: DO; DECLARE N BYTE, TOTAL ADDRESS PUBLIC;
        HELP: PROCEDURE (X) ADDRESS; DECLARE X BYTE; N = N + 1; RETURN X * 2; END HELP;
        ADD: PROCEDURE (X) PUBLIC; DECLARE X BYTE; TOTAL = TOTAL + HELP(X); END ADD;
        COUNT: PROCEDURE BYTE PUBLIC; RETURN N; END COUNT; CLEAR: PROCEDURE PUBLIC; N, TOTAL = 0; END CLEAR; END LIB;`;
    const main = `M: DO; ${MAIN} DECLARE TOTAL ADDRESS EXTERNAL, N BYTE;
        ADD: PROCEDURE (V) EXTERNAL; DECLARE V BYTE; END ADD; COUNT: PROCEDURE BYTE EXTERNAL; END COUNT; CLEAR: PROCEDURE EXTERNAL; END CLEAR;
        HELP: PROCEDURE; N = N + 100; END HELP;
        CALL CLEAR; N = 7; DO N = 1 TO 5; CALL ADD(N); END; CALL HELP; R = TOTAL * 256 + COUNT * 16 + (N = 106 AND 1); END M;`;

    test("uses what the others declare PUBLIC, and keeps the rest apart", () => {
        expect(run(main, lib)).toBe(30 * 256 + 5 * 16 + 1);
        expect(run(lib, main)).toBe(30 * 256 + 5 * 16 + 1);
    });
    test("an EXTERNAL inside a procedure or block", () => {
        expect(run(`${MAIN} P: PROCEDURE; DECLARE V ADDRESS EXTERNAL; G: PROCEDURE ADDRESS EXTERNAL; END G; V = G + 1; END P;
            CALL P; DO; DECLARE V ADDRESS EXTERNAL; R = V; END;`,
            "DECLARE V ADDRESS PUBLIC; G: PROCEDURE ADDRESS PUBLIC; RETURN 41; END G;")).toBe(42);
    });
    test("files can use each other, also three", () => {
        expect(run(`${MAIN} F: PROCEDURE (X) ADDRESS EXTERNAL; DECLARE X ADDRESS; END F; R = F(3);`,
            `F: PROCEDURE (X) ADDRESS PUBLIC; DECLARE X ADDRESS; G: PROCEDURE (X) ADDRESS EXTERNAL; DECLARE X ADDRESS; END G; RETURN G(X) + BIAS; END F;
             DECLARE BIAS ADDRESS EXTERNAL;`,
            "G: PROCEDURE (X) ADDRESS PUBLIC; DECLARE X ADDRESS; RETURN X * 10; END G; DECLARE BIAS ADDRESS PUBLIC DATA (5);")).toBe(35);
    });
    test("recursion through two files is found", () => {
        const a = `${MAIN} G: PROCEDURE EXTERNAL; END G; F: PROCEDURE PUBLIC; CALL G; END F; CALL F;`;
        expect(() => build([a, "F: PROCEDURE EXTERNAL; END F; G: PROCEDURE PUBLIC; CALL F; END G;"])).toThrow(/calls itself/);
    });
    test("GO TO a label of the main program puts the stack back", () => {
        expect(run(`${MAIN} DECLARE OUT LABEL PUBLIC; DECLARE (N, S) ADDRESS; Q: PROCEDURE EXTERNAL; END Q; N = 0; S = STACKPTR;
            OUT: N = N + 1; IF N < 50 THEN CALL Q; R = S - STACKPTR + N;`,
            "DECLARE OUT LABEL EXTERNAL; Q: PROCEDURE PUBLIC; GO TO OUT; END Q;")).toBe(50);
    });
    test("a variable may be declared with another type, if it fits", () => {
        expect(run(`${MAIN} DECLARE W ADDRESS EXTERNAL; F: PROCEDURE EXTERNAL; END F; W = 1234H; CALL F; R = W;`,
            "DECLARE W ADDRESS PUBLIC;", "DECLARE W BYTE EXTERNAL; F: PROCEDURE PUBLIC; DO W = 1 TO 5; END; END F;")).toBe(0x1206);
        expect(run(`${MAIN} DECLARE S STRUCTURE (A BYTE, B ADDRESS) EXTERNAL; R = S.B;`, "DECLARE S (4) BYTE PUBLIC INITIAL (1, 2, 3, 4);")).toBe(0x302);
        expect(() => build([`DECLARE W ADDRESS EXTERNAL; W = 1;`, "DECLARE W BYTE PUBLIC;"]))
            .toThrow("a.plm:1:9: 'W' is ADDRESS here, but BYTE at b.plm:1:9");
    });
    test("is optimized as one: unused procedures go, loop variables get registers", () => {
        const out = build([`${MAIN} DECLARE I BYTE PUBLIC; F: PROCEDURE EXTERNAL; END F; DO I = 1 TO 9; R = R + I; END; CALL F;`,
            "F: PROCEDURE PUBLIC; END F; UNUSED: PROCEDURE PUBLIC; END UNUSED;"]);
        expect(out).not.toContain("unused");
        expect(out).toBe(build([`${MAIN} DECLARE I BYTE; F: PROCEDURE; END F; DO I = 1 TO 9; R = R + I; END; CALL F;`]));
    });
    test("what is still missing stays EXTERNAL, and PUBLIC names keep their labels", () => {
        const out = build([`${MAIN} X: PROCEDURE; END X; ASM: PROCEDURE EXTERNAL; END ASM; CALL X; CALL ASM;`,
            "ASM: PROCEDURE EXTERNAL; END ASM; X: PROCEDURE PUBLIC; CALL ASM; END X;"]);
        expect(out).toContain("; defined elsewhere: asm");
        expect(out).toMatch(/^x:\n +jmp +asm/m);
        expect(out).toMatch(/^x_2:/m);
    });
    test("the plain name goes to what is PUBLIC, wherever it is", () => {
        const out = build([`${MAIN} Y: PROCEDURE EXTERNAL; END Y; X: PROCEDURE PUBLIC; R = 5; END X; ASM: PROCEDURE EXTERNAL; END ASM; CALL ASM; CALL Y;`,
            "X: PROCEDURE; END X; Y: PROCEDURE PUBLIC; CALL X; CALL X; END Y;"]);
        expect(out).toMatch(/^x:\n +lxi +h, 0005h/m);
    });
    test("a label no file defines, used by a module outside procedures of the main program", () => {
        expect(build(["CALLIT: PROCEDURE EXTERNAL; END CALLIT; CALL CALLIT;",
            "DECLARE AWAY LABEL EXTERNAL; CALLIT: PROCEDURE PUBLIC; GO TO AWAY; END CALLIT;"])).toMatch(/jmp +away/);
    });
    test("a PUBLIC label no other file can reach does not slow loops down", () => {
        const body = (pub: string): string => `${MAIN} ${pub} DECLARE (I, P) ADDRESS; F: PROCEDURE EXTERNAL; END F; P = .F;
            DO I = 1 TO 9; R = R + I; CALL P; END; L: R = 1;`;
        const lib = "F: PROCEDURE PUBLIC; END F;";
        expect(build([body("DECLARE L LABEL PUBLIC;"), lib])).toBe(build([body(""), lib]));
    });
    test("without a main program everything is kept", () => {
        expect(build(["DECLARE X BYTE PUBLIC; P: PROCEDURE PUBLIC; DO X = 1 TO 9; CALL Q; END; END P; Q: PROCEDURE EXTERNAL; END Q;", "Q: PROCEDURE PUBLIC; END Q;"]))
            .toMatch(/sta +x/);
        expect(build(["A: PROCEDURE PUBLIC; CALL B; END A; B: PROCEDURE EXTERNAL; END B;", "B: PROCEDURE PUBLIC; END B; C: PROCEDURE; END C;"])).toMatch(/^c:/m);
    });
    test("the origin is that of the main program", () => {
        expect(compileFiles(files("0A00H: P: PROCEDURE PUBLIC; END P;", "0B00H: P: PROCEDURE EXTERNAL; END P; CALL P;"))).toMatch(/org +0B00h/);
    });
    test("mistakes are reported with the file", () => {
        const bad = (a: string, b: string): (() => string) => () => build([a, b]);
        expect(bad("DECLARE X BYTE; X = 1;", "DECLARE Y BYTE; Y = 1;")).toThrow("b.plm:1:19: only one file can have statements outside procedures; the main program is at a.plm:1:19");
        expect(bad("DECLARE X BYTE PUBLIC; X = 1;", "DECLARE X BYTE PUBLIC;")).toThrow("b.plm:1:9: 'X' is already PUBLIC at a.plm:1:9");
        expect(bad("F: PROCEDURE (A) EXTERNAL; DECLARE A BYTE; END F; CALL F(1);", "F: PROCEDURE (A) PUBLIC; DECLARE A ADDRESS; END F;"))
            .toThrow("a.plm:1:1: 'F' is a PROCEDURE (BYTE) here, but a PROCEDURE (ADDRESS) at b.plm:1:1");
        expect(bad("CALL F;", "F: PROCEDURE PUBLIC; END F;")).toThrow(/^a\.plm:1:1: .*'F'/);
        expect(bad("L: X = 1; DECLARE X BYTE;", "P: PROCEDURE; GO TO L; END P;")).toThrow("b.plm:1:15: undefined label 'L'");
        expect(bad("DECLARE L LABEL EXTERNAL; GO TO L;", "DECLARE L LABEL PUBLIC;")).toThrow("b.plm:1:9: 'L' is PUBLIC but not a label of the main program");
        expect(bad("DECLARE X BYTE EXTERNAL, X BYTE; X = 1;", "DECLARE X BYTE PUBLIC;")).toThrow("duplicate declaration of 'X'");
        expect(bad("HALT;", "DECLARE X BYTE")).toThrow(/^b\.plm:1:1\d: /);
    });
});

describe("--cpm", () => {
    test("the stack is below the BDOS, and the end goes back to CP/M", () => {
        const out = compile("DECLARE X BYTE; X = 1;", { cpm: true });
        expect(out).toMatch(/org +0100h\nstart:\n +lhld +0006h\n +sphl/);
        expect(out).toMatch(/jmp +0000h/);
        expect(out).not.toContain("hlt");
        expect(compile("DECLARE X BYTE; X = 1;", { cpm: true, stack: 0x8000 })).toMatch(/start:\n +lxi +sp, ?8000h/);
    });
    test("a program that uses MEMORY has the stack inside", () => {
        const out = compile("DECLARE X BYTE; MEMORY(0) = 1;", { cpm: true });
        expect(out).toMatch(/start:\n +lxi +sp, ?rt_stack/);
        expect(out).toMatch(/ds +256\nrt_stack:\nmemory:/);
    });
    test("cpm.plm provides the usual externals", () => {
        const cpm = readFileSync(new URL("../docs/examples/cpm.plm", import.meta.url), "utf8");
        const out = compileFiles([{ name: "a.plm", text: `MON1: PROCEDURE (F, A) EXTERNAL; DECLARE F BYTE, A ADDRESS; END MON1;
            DECLARE BUFF (128) BYTE EXTERNAL; BOOT: PROCEDURE EXTERNAL; END BOOT; IF BUFF(0) = 0 THEN CALL MON1(9, .'HI$'); CALL BOOT;` },
            { name: "cpm.plm", text: cpm }], { cpm: true });
        expect(out).not.toContain("defined elsewhere");
        // The jump at 5 leads to the BDOS, so address 6 is where memory ends.
        const page0 = ["org 0", "jmp go", "org 5", "jmp bdos", "org 40h", "go: mvi a,76h", "sta 0", "jmp start", "org 80h", "db 0",
            "org 0d000h", "bdos: mov a,c", "sta 0e000h", "ldax d", "sta 0e001h", "ret"].map((l) => (/^\w+:/.test(l) ? l : ` ${l}`)).join("\n");
        const r = runAsm(`${page0}\n${out}`, 100_000);
        expect([r.byte(0xe000), String.fromCharCode(r.byte(0xe001))]).toEqual([9, "H"]);
    });
});

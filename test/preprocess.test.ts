import { expect, test } from "bun:test";
import { tokenize } from "../src/lexer.ts";
import { preprocess } from "../src/preprocess.ts";
import { parse } from "../src/parser.ts";
import { analyze } from "../src/sema.ts";
import { generate } from "../src/codegen.ts";

function pp(src: string) { return preprocess(tokenize(src)); }
function compile(src: string) {
    const ast = parse(preprocess(tokenize(src)));
    return generate(ast, analyze(ast));
}

test("LITERALLY decl is stripped from the token stream", () => {
    const out = pp("DECLARE TRUE LITERALLY 'OFFH'; X");
    expect(out.map((t) => t.text)).toEqual(["X", ""]);
});

test("single-token macro expands", () => {
    const out = pp("DECLARE TRUE LITERALLY '0FFH'; X = TRUE;");
    const texts = out.map((t) => t.text);
    expect(texts).toContain("0FFH");
    expect(texts).not.toContain("TRUE");
});

test("multi-token macro expands", () => {
    const out = pp("DECLARE LIMIT LITERALLY '1024 * 64'; X = LIMIT;");
    const texts = out.map((t) => t.text);
    expect(texts.join(" ")).toContain("1024 * 64");
});

test("nested macros expand recursively", () => {
    const out = pp(`
        DECLARE N LITERALLY '42';
        DECLARE M LITERALLY 'N + 1';
        X = M;
    `);
    const texts = out.map((t) => t.text);
    expect(texts.join(" ")).toMatch(/42 \+ 1/);
});

test("self-reference is guarded (no infinite loop)", () => {
    const out = pp(`DECLARE X LITERALLY 'X'; Y = X;`);
    const texts = out.map((t) => t.text).filter((s) => s.length > 0);
    expect(texts).toEqual(["Y", "=", "X", ";"]);
});

test("LITERALLY integrates into full compile", () => {
    const out = compile(`
        DECLARE MAX LITERALLY '10';
        DECLARE I BYTE;
        I = MAX;
    `);
    expect(out).toMatch(/mvi\s+a,\s+0Ah/);
});

test("LITERALLY among other elements of a DECLARE", () => {
    const texts = (src: string) => pp(src).map((t) => t.text).join(" ").trim();
    expect(texts("DECLARE A LITERALLY '1', B LITERALLY '2'; X = A + B;")).toBe("X = 1 + 2 ;");
    expect(texts("DECLARE A LITERALLY '5', V(A) BYTE, B LITERALLY '2', W BYTE; X = B;")).toBe("DECLARE V ( 5 ) BYTE , W BYTE ; X = 2 ;");
    expect(texts("DECLARE V BYTE, A LITERALLY '5'; X = A;")).toBe("DECLARE V BYTE ; X = 5 ;");
});

test("macros for DECLARE and LITERALLY", () => {
    const out = pp("DECLARE LIT LITERALLY 'LITERALLY', DCL LIT 'DECLARE'; DCL N LIT '3', X BYTE; X = N;");
    expect(out.map((t) => t.text).join(" ").trim()).toBe("DECLARE X BYTE ; X = 3 ;");
});

test("expanded tokens stand where the macro was used", () => {
    const out = pp("DECLARE N LITERALLY '1 + 2';\n  X = N;");
    expect(out.filter((t) => t.kind === "number").map((t) => [t.pos.line, t.pos.col])).toEqual([[2, 7], [2, 7]]);
});

test("a macro can start a comment that the source ends", () => {
    const src = (on: string): string => `DECLARE LIT LITERALLY 'LITERALLY'; DECLARE ON LIT '${on}', OFF LITERALLY ' /* ';
        ON A = 1; OFF *** */ B = '/*'; C = 2; ON OFF *** */ D`;
    const texts = (on: string): string => pp(src(on)).map((t) => t.text).join(" ").trim();
    expect(texts("/*")).toBe("B = /* ; C = 2 ; D");
    expect(texts("X /*")).toBe("X B = /* ; C = 2 ; X D");
    expect(texts("")).toBe("A = 1 ; B = /* ; C = 2 ; D");
    expect(pp("DECLARE S LITERALLY '''/*'''; B = S; C = 2;").map((t) => t.text).join(" ").trim()).toBe("B = /* ; C = 2 ;");
    expect(texts("/* */")).toBe("A = 1 ; B = /* ; C = 2 ; D");
});

test("WORD can be defined, in the DECLARE that defines LITERALLY", () => {
    const out = pp("DECLARE LIT LITERALLY 'LITERALLY', WORD LIT 'ADDRESS', X WORD;");
    expect(out.map((t) => t.text).join(" ").trim()).toBe("DECLARE X ADDRESS ;");
});

test("a macro is known only in the block that declares it", () => {
    const texts = (src: string): string => pp(src).map((t) => t.text).join(" ").trim();
    expect(texts("P: PROCEDURE; DECLARE M LITERALLY '20'; A = M; DO; B = M; END; C = M; END P; DECLARE M BYTE; M = 1;"))
        .toBe("P : PROCEDURE ; A = 20 ; DO ; B = 20 ; END ; C = 20 ; END P ; DECLARE M BYTE ; M = 1 ;");
    expect(texts("DECLARE M LITERALLY '1', EVER LITERALLY 'WHILE 1'; DO EVER; DECLARE M LITERALLY '2'; A = M; END; A = M;"))
        .toBe("DO WHILE 1 ; A = 2 ; END ; A = 1 ;");
});

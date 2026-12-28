import { asm } from "asm8080";
import { describe, expect, test } from "bun:test";
import { CodegenError, generate, type CodegenOptions } from "../src/codegen.ts";
import { tokenize } from "../src/lexer.ts";
import { parse } from "../src/parser.ts";
import { preprocess } from "../src/preprocess.ts";
import { analyze } from "../src/sema.ts";

function compile(src: string, opts: CodegenOptions = {}): string {
    const ast = parse(preprocess(tokenize(src)));
    const res = analyze(ast);
    return generate(ast, res, opts);
}

test("empty program yields valid asm with entry + halt", () => {
    const out = compile("");
    expect(out).toContain("start:");
    expect(out).toContain("hlt");
    expect(out).toContain("end");
});

test("byte literals use 0-prefixed hex when first digit is A-F", () => {
    const out = compile("DECLARE X BYTE; X = 0FFH;");
    expect(out).toContain("mvi  a, 0FFh");
});

test("byte literals stay 2-digit uppercase hex", () => {
    const out = compile("DECLARE X BYTE; X = 10;");
    expect(out).toContain("mvi  a, 0Ah");
});

test("assignment emits sta", () => {
    const out = compile("DECLARE X BYTE; X = 1;");
    expect(out).toMatch(/sta\s+x/);
});

test("DO WHILE produces loop with conditional jump", () => {
    const out = compile("DECLARE I BYTE; I = 0; DO WHILE I < 10; I = I + 1; END;");
    expect(out).toMatch(/^L\d+_while:/m);
    expect(out).toMatch(/cpi\s+0Ah\n\s+jc\s+L\d+_loop/);
    expect(out).toMatch(/jmp\s+L\d+_while/);
});

test("IF/ELSE creates both branches", () => {
    const out = compile(`
        DECLARE X BYTE;
        IF X = 0 THEN X = 1; ELSE X = 2;
    `);
    expect(out).toMatch(/jnz\s+L\d+_else/);
    expect(out).toMatch(/^L\d+_else:/m);
    expect(out).toMatch(/^L\d+_endif:/m);
});

test("procedure emits labeled entry and trailing ret", () => {
    const out = compile(`
        FOO: PROCEDURE;
            DECLARE X BYTE;
            X = 7;
        END FOO;
    `);
    expect(out).toMatch(/^foo:/m);
    const retCount = (out.match(/^\s+ret$/gm) ?? []).length;
    expect(retCount).toBe(1);
});

test("explicit RETURN does not produce a double ret", () => {
    const out = compile(`
        FOO: PROCEDURE BYTE;
            RETURN 1;
        END FOO;
    `);
    const retCount = (out.match(/^\s+ret$/gm) ?? []).length;
    expect(retCount).toBe(1);
});

test("array index read computes base + index", () => {
    const out = compile(`
        DECLARE BUF BYTE(16);
        DECLARE X BYTE;
        DECLARE I BYTE;
        X = BUF(I);
    `);
    expect(out).toMatch(/lxi\s+d,\s+buf/);
    expect(out).toMatch(/dad\s+d/);
    expect(out).toMatch(/mov\s+a,\s+m/);
});

test("CALL stores args into static param slots", () => {
    const out = compile(`
        ADD1: PROCEDURE(A) BYTE;
            DECLARE A BYTE;
            RETURN A + 1;
        END ADD1;
        DECLARE R BYTE;
        R = ADD1(5);
    `);
    expect(out).toMatch(/sta\s+add1_a/);
    expect(out).toMatch(/call\s+add1/);
});

test("INITIAL packs values into db", () => {
    const out = compile("DECLARE A BYTE(4) INITIAL(1, 2, 3, 4);");
    expect(out).toMatch(/a:\s+db\s+01h,\s+02h,\s+03h,\s+04h/);
});

test("byte '*' emits call rt_mul8 and includes the helper", () => {
    const out = compile("DECLARE X BYTE; DECLARE Y BYTE; X = X * Y;");
    expect(out).toMatch(/call\s+rt_mul8/);
    expect(out).toMatch(/^rt_mul8:/m);
});

test("byte '/' emits call rt_div8", () => {
    const out = compile("DECLARE X BYTE; X = X / 3;");
    expect(out).toMatch(/call\s+rt_div8/);
    expect(out).toMatch(/^rt_div8:/m);
});

test("byte 'MOD' emits call rt_mod8", () => {
    const out = compile("DECLARE X BYTE; X = X MOD 7;");
    expect(out).toMatch(/call\s+rt_mod8/);
    expect(out).toMatch(/^rt_mod8:/m);
});

test("word '*' emits call rt_mul16", () => {
    const out = compile("DECLARE W WORD; W = W * 1000;");
    expect(out).toMatch(/call\s+rt_mul16/);
    expect(out).toMatch(/^rt_mul16:/m);
});

test("word '/' emits call rt_div16", () => {
    const out = compile("DECLARE W WORD; W = W / 1000;");
    expect(out).toMatch(/call\s+rt_div16/);
    expect(out).toMatch(/^rt_div16:/m);
});

test("word 'MOD' emits call rt_mod16", () => {
    const out = compile("DECLARE W WORD; W = W MOD 1000;");
    expect(out).toMatch(/call\s+rt_mod16/);
    expect(out).toMatch(/^rt_mod16:/m);
});

test("runtime helpers only emitted when referenced", () => {
    const out = compile("DECLARE X BYTE; X = X + 1;");
    expect(out).not.toMatch(/rt_mul8|rt_div8|rt_mod8|rt_mul16|rt_div16|rt_mod16/);
});

test("multiple uses of same operator share one helper", () => {
    const out = compile(`
        DECLARE A BYTE; DECLARE B BYTE; DECLARE C BYTE;
        C = A * B;
        C = A * C;
    `);
    const labels = out.match(/^rt_mul8:/gm) ?? [];
    expect(labels).toHaveLength(1);
});

test("DO I = a TO b emits init, head, body, step, loop", () => {
    const out = compile(`
        DECLARE I BYTE; DECLARE S BYTE;
        S = 0;
        DO I = 1 TO 5;
            S = S + I;
        END;
    `);
    expect(out).toMatch(/^L\d+_iter:/m);
    expect(out).toMatch(/inr\s+c/);
    expect(out).not.toMatch(/sta\s+i/);      // nothing reads I after the loop
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("DO I = a TO b BY step honors the user's step", () => {
    const out = compile(`
        DECLARE I BYTE;
        DO I = 0 TO 20 BY 5;
            I = I;
        END;
    `);
    expect(out).toMatch(/adi\s+05h/);
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("LOW(word) reads the low byte in memory", () => {
    const out = compile("DECLARE W WORD; DECLARE B BYTE; B = LOW(W);");
    expect(out).toMatch(/lda\s+w$/m);
});

test("HIGH(word) reads the high byte in memory", () => {
    const out = compile("DECLARE W WORD; DECLARE B BYTE; B = HIGH(W);");
    expect(out).toMatch(/lda\s+w\+1$/m);
});

test("SHR byte constant-count rotates and masks", () => {
    const out = compile("DECLARE X BYTE; X = SHR(X, 3);");
    expect(out).toMatch(/rrc\n\s+rrc\n\s+rrc\n\s+ani\s+1Fh/);
});

test("SHL byte constant-count emits add a per bit", () => {
    const out = compile("DECLARE X BYTE; X = SHL(X, 2);");
    const adds = (out.match(/^\s+add\s+a$/gm) ?? []).length;
    expect(adds).toBeGreaterThanOrEqual(2);
});

test("ROR byte constant-count emits rrc per bit", () => {
    const out = compile("DECLARE X BYTE; X = ROR(X, 1);");
    expect(out).toMatch(/^\s+rrc$/m);
});

test("SHL word emits dad h per bit", () => {
    const out = compile("DECLARE W WORD; W = SHL(W, 4);");
    const dads = (out.match(/^\s+dad\s+h$/gm) ?? []).length;
    expect(dads).toBe(4);
});

test("shift with variable count emits a runtime loop", () => {
    const out = compile("DECLARE X BYTE; DECLARE N BYTE; X = SHR(X, N);");
    expect(out).toMatch(/^L\d+_shr_loop:/m);
    expect(out).toMatch(/dcr\s+e/);
});

test("DO CASE builds jump table and per-case bodies", () => {
    const out = compile(`
        DECLARE N BYTE; DECLARE X BYTE;
        DO CASE N;
            X = 10;
            X = 20;
            X = 30;
        END;
    `);
    expect(out).toMatch(/pchl/);
    expect(out).toMatch(/^L\d+_casetab:/m);
    expect(out).toMatch(/dw\s+L\d+_casetab_0,\s+L\d+_casetab_1,\s+L\d+_casetab_2/);
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("arithmetic program with * / MOD assembles via asm8", () => {
    const src = `
        DECLARE A BYTE; DECLARE B BYTE; DECLARE Q BYTE; DECLARE R BYTE; DECLARE P BYTE;
        A = 23;
        B = 5;
        Q = A / B;
        R = A MOD B;
        P = Q * B + R;
    `;
    const sections = asm(compile(src));
    expect(sections.length).toBe(1);
    expect(sections[0]!.data.length).toBeGreaterThan(0);
});

test("'>' is lowered via operand swap to '<'", () => {
    const out = compile("DECLARE A BYTE; DECLARE B BYTE; DECLARE F BYTE; F = A > B;");
    expect(out).toMatch(/lda\s+b\n\s+lxi\s+h,\s+a\n\s+cmp\s+m\n\s+sbb\s+a/);
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("'<=' is lowered via operand swap to '>='", () => {
    const out = compile("DECLARE A BYTE; DECLARE B BYTE; DECLARE F BYTE; F = A <= B;");
    expect(out).toMatch(/lda\s+b\n\s+lxi\s+h,\s+a\n\s+cmp\s+m\n\s+sbb\s+a\n\s+cma/);
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("AT variable emits equ, no storage reserved", () => {
    const out = compile("DECLARE VRAM BYTE AT (8000H);");
    expect(out).toMatch(/^vram equ 8000h$/m);
    expect(out).not.toMatch(/^vram:\s+ds/m);
});

test("AT variable read and write use the absolute label", () => {
    const out = compile("DECLARE PORT BYTE AT (0F3H); DECLARE X BYTE; X = PORT; PORT = 7;");
    expect(out).toMatch(/^port equ 00F3h$/m);
    expect(out).toMatch(/lda\s+port/);
    expect(out).toMatch(/sta\s+port/);
});

test("AT procedure emits equ and no body", () => {
    const out = compile(`
        BIOSOUT: PROCEDURE (CH) BYTE AT (0F803H);
            DECLARE CH BYTE;
        END BIOSOUT;
        CALL BIOSOUT(65);
    `);
    expect(out).toMatch(/^biosout equ 0F803h$/m);
    expect(out).not.toMatch(/^biosout:\s*$/m);
    expect(out).toMatch(/sta\s+biosout_ch/);
    expect(out).toMatch(/call\s+biosout/);
    const sections = asm(out);
    expect(sections.length).toBe(1);
});

test("AT procedure with body statements is rejected at parse time", () => {
    expect(() =>
        compile(`
        FOO: PROCEDURE AT (0F000H);
            RETURN;
        END FOO;
    `),
    ).toThrow();
});

test("AT variable cannot also have INITIAL", () => {
    expect(() => compile("DECLARE X BYTE AT (1000H) INITIAL(5);")).toThrow();
});

test("REGS(C) loads byte arg into C before call", () => {
    const out = compile(`
        PUTC: PROCEDURE (CH) REGS(C) AT (0F809H);
            DECLARE CH BYTE;
        END PUTC;
        CALL PUTC(65);
    `);
    expect(out).toMatch(/mvi\s+c,\s+41h/);
    expect(out).toMatch(/call\s+putc/);
    expect(out).not.toMatch(/sta\s+putc_ch/);
    expect(out).not.toMatch(/^putc_ch:/m);
});

test("REGS(HL) loads address arg into HL", () => {
    const out = compile(`
        PUTS: PROCEDURE (P) REGS(HL) AT (0F818H);
            DECLARE P ADDRESS;
        END PUTS;
        DECLARE MSG BYTE(3) INITIAL(1, 2, 3);
        CALL PUTS(.MSG);
    `);
    expect(out).toMatch(/lxi\s+h,\s+msg/);
    expect(out).toMatch(/call\s+puts/);
});

test("REGS(DE) loads an address constant straight into DE", () => {
    const out = compile(`
        FOO: PROCEDURE (P) REGS(DE) AT (0F000H);
            DECLARE P ADDRESS;
        END FOO;
        DECLARE BUF BYTE(4);
        CALL FOO(.BUF);
    `);
    expect(out).toMatch(/lxi\s+d,\s+buf/);
});

test("REGS with wrong register width is rejected", () => {
    expect(() =>
        compile(`
        FOO: PROCEDURE (P) REGS(C) AT (0F000H);
            DECLARE P ADDRESS;
        END FOO;
    `),
    ).toThrow();
});

test("REGS without AT is rejected", () => {
    expect(() =>
        compile(`
        FOO: PROCEDURE (X) REGS(A);
            DECLARE X BYTE;
        END FOO;
    `),
    ).toThrow();
});

test("address-of a global returns its label in HL", () => {
    const out = compile("DECLARE BUF BYTE(8); DECLARE P ADDRESS; P = .BUF;");
    expect(out).toMatch(/lxi\s+h,\s+buf/);
    expect(out).toMatch(/shld\s+p/);
});

test("hello.plm assembles via asm8", () => {
    const src = `
        PUTS: PROCEDURE (P) REGS(HL) AT (0F818H);
            DECLARE P ADDRESS;
        END PUTS;
        PUTC: PROCEDURE (CH) REGS(C) AT (0F809H);
            DECLARE CH BYTE;
        END PUTC;
        DECLARE MSG BYTE(6) INITIAL(48H, 49H, 21H, 0DH, 0AH, 0);
        CALL PUTS(.MSG);
        CALL PUTC(3FH);
    `;
    const sections = asm(compile(src));
    expect(sections.length).toBe(1);
    expect(sections[0]!.data.length).toBeGreaterThan(0);
});

test("byte literal out of range is rejected", () => {
    expect(() => compile("DECLARE X BYTE; X = 300;")).toThrow(CodegenError);
});

test("counter.plm assembles via asm8 without errors", () => {
    const src = `
        DECLARE I BYTE;
        DECLARE SUM BYTE;
        I = 0;
        SUM = 0;
        DO WHILE I < 10;
            SUM = SUM + I;
            I = I + 1;
        END;
    `;
    const asmSrc = compile(src);
    const sections = asm(asmSrc);
    expect(sections.length).toBe(1);
    expect(sections[0]!.data.length).toBeGreaterThan(0);
});

test("sum.plm with procedure + array assembles via asm8", () => {
    const src = `
        DECLARE BUF BYTE(8) INITIAL(1, 2, 3, 4, 5, 6, 7, 8);
        DECLARE N BYTE INITIAL(8);
        DECLARE R BYTE;

        SUMBUF: PROCEDURE(COUNT) BYTE;
            DECLARE COUNT BYTE;
            DECLARE I BYTE;
            DECLARE ACC BYTE;
            ACC = 0;
            I = 0;
            DO WHILE I < COUNT;
                ACC = ACC + BUF(I);
                I = I + 1;
            END;
            RETURN ACC;
        END SUMBUF;

        R = SUMBUF(N);
    `;
    const asmSrc = compile(src);
    const sections = asm(asmSrc);
    expect(sections.length).toBe(1);
    expect(sections[0]!.data.length).toBeGreaterThan(0);
});

test("unused procedures are dropped, transitively", () => {
    const out = compile(`
        LEAF: PROCEDURE; END LEAF;
        USED: PROCEDURE; END USED;
        DEAD: PROCEDURE; DECLARE X BYTE; X = 1; CALL LEAF; END DEAD;
        HOOK: PROCEDURE; END HOOK;
        DECLARE P ADDRESS;
        P = .HOOK;
        CALL USED;
    `);
    expect(out).toMatch(/^used:/m);
    expect(out).toMatch(/^hook:/m);
    expect(out).not.toMatch(/dead|leaf/);
});

test("interrupt vectors go below, around or into the program", () => {
    const src = `N: PROCEDURE INTERRUPT 1; END N; T: PROCEDURE INTERRUPT 7; END T; ;`;
    const sections = (opts: CodegenOptions) => asm(compile(src, opts)).map((s) => s.start);
    expect(sections({ origin: 0x100 })).toEqual([8, 0x38, 0x100]);
    expect(sections({ origin: 0 })).toEqual([0, 8, 0x38, 0x3b]);
    expect(sections({ origin: 0x10 })).toEqual([0x10, 8, 0x38, 0x3b]);
    expect(sections({ origin: 0, vectors: false })).toEqual([0]);
    expect(() => compile(src, { origin: 0x36 })).toThrow(CodegenError);
});

test("an interrupt procedure saves only the registers it uses", () => {
    const out = compile(`DECLARE T ADDRESS; TICK: PROCEDURE INTERRUPT 7; T = T + 1; END TICK; ;`, {});
    expect(out).toMatch(/tick:\n\s+push h\n[^]*\s+pop\s+h\n\s+ei\n\s+ret/);
    expect(out).not.toMatch(/push (psw|b|d)/);
});

test("a module of procedures is a library and keeps them all", () => {
    expect(compile(`M: DO; P: PROCEDURE; END P; END M;`)).toMatch(/^p:/m);
});

test("a variable a handler changes by another name is read again", () => {
    const src = (at: string): string => compile(`DECLARE (V, A, B) ADDRESS, V2 ADDRESS ${at};
        H: PROCEDURE INTERRUPT 7; V2 = 1; END H; A = V; B = V;`);
    expect(src("AT (.V)").match(/lhld v$/gm)).toHaveLength(2);
    expect(src("").match(/lhld v$/gm)).toHaveLength(1);
});

test("a nested procedure's loop keeps its own counter in a register", () => {
    const out = compile(`DECLARE T (9) BYTE; P: PROCEDURE; DECLARE J BYTE;
        Q: PROCEDURE; DO J = 1 TO 3; T(J) = 2; END; END Q; CALL Q; CALL Q; END P; CALL P;`);
    expect(out).not.toMatch(/sta +p_j/);
});

test("a procedure declared in a loop is not part of its code", () => {
    const out = compile(`DECLARE (I, N) BYTE, T (9) BYTE; H: PROCEDURE; N = I; I = 5; END H;
        DO I = 0 TO 8; DO; Q: PROCEDURE; CALL H; END Q; T(I) = 1; END; END; CALL H;`);
    expect(out).toMatch(/inr +c/);
});

test("EXTERNAL names are left for another file to define", () => {
    const src = `MON1: PROCEDURE (F, A) EXTERNAL; DECLARE F BYTE, A ADDRESS; END MON1;
        PUTC: PROCEDURE (C) EXTERNAL REGS(C); DECLARE C BYTE; END PUTC;
        DECLARE BUFF (128) BYTE EXTERNAL, BOOT LABEL EXTERNAL;
        CALL MON1(9, .BUFF(3)); CALL PUTC(65); BUFF(1) = 2; GO TO BOOT;`;
    const out = compile(src);
    expect(out).toMatch(/^; defined elsewhere: mon1, putc, buff, boot$/m);
    expect(out).toMatch(/^mon1_f: ds 1$/m);
    expect(out).not.toMatch(/^(mon1|putc|buff|boot):/m);
    expect(out).toMatch(/jmp +boot/);
    expect(() => asm(out)).toThrow(/unknown symbol/);
    expect(asm(`mon1 equ 5\nputc equ 6\nbuff equ 80h\nboot equ 0\n${out}`).length).toBeGreaterThan(0);
});

test("an EXTERNAL declared twice is one thing", () => {
    const out = compile(`
        P: PROCEDURE; E: PROCEDURE (A) EXTERNAL; DECLARE A BYTE; END E; DECLARE V BYTE EXTERNAL; V = 1; CALL E(1); END P;
        Q: PROCEDURE; E: PROCEDURE (B) EXTERNAL; DECLARE B BYTE; END E; DECLARE V BYTE EXTERNAL; V = 2; CALL E(2); END Q;
        CALL P; CALL Q;`);
    expect(out.match(/^e_\w+: ds/gm)).toEqual(["e_a: ds"]);
    expect(out.match(/sta +e_a$/gm)).toHaveLength(2);
    expect(out.match(/sta +v$/gm)).toHaveLength(2);
});

test("what is PUBLIC is kept and stays in memory", () => {
    const out = compile(`DECLARE (I, S) BYTE PUBLIC, T (9) BYTE; E: PROCEDURE EXTERNAL; END E;
        P: PROCEDURE PUBLIC; S = I; END P; Q: PROCEDURE; END Q;
        DO I = 0 TO 8; T(I) = 1; CALL E; END;`);
    expect(out).toMatch(/^p:/m);
    expect(out).not.toMatch(/^q:/m);
    expect(out).not.toMatch(/inr +c/);
});

test("an external routine may call what is PUBLIC", () => {
    const out = (linkage: string): string => compile(`DECLARE (I, N) BYTE, T (9) BYTE; E: PROCEDURE EXTERNAL; END E;
        P: PROCEDURE ${linkage}; N = I; END P; CALL P; DO I = 0 TO 8; T(I) = 1; T(I) = T(I) + I; CALL E; END;`);
    expect(out("")).toMatch(/inr +c/);
    expect(out("PUBLIC")).not.toMatch(/inr +c/);
});

test("another file may use PUBLIC variables and labels while its procedure runs", () => {
    const out = (linkage: string, label: string): string => compile(`DECLARE I BYTE ${linkage}, L LABEL ${label}, T (9) BYTE;
        E: PROCEDURE EXTERNAL; END E; DO I = 0 TO 8; T(I) = 1; T(I) = T(I) + I; CALL E; END; L: ;`);
    expect(out("", "")).toMatch(/inr +c/);
    expect(out("PUBLIC", "")).not.toMatch(/inr +c/);
    expect(out("", "PUBLIC")).not.toMatch(/inr +c/);
});

test("EXTERNAL variables are read each time and are not part of a frame", () => {
    const out = compile("DECLARE V ADDRESS EXTERNAL, (A, B) ADDRESS; A = V; B = V;");
    expect(out.match(/lhld v$/gm)).toHaveLength(2);
    const pushes = (decl: string): number => compile(`F: PROCEDURE (N) ADDRESS REENTRANT; ${decl} DECLARE N ADDRESS;
        IF N = 0 THEN RETURN 0; RETURN F(N - 1) + N; END F; DECLARE R ADDRESS; R = F(3);`).match(/push/g)!.length;
    expect(pushes("DECLARE V ADDRESS EXTERNAL;")).toBe(pushes(""));
});

describe("CALL through an address that may lead anywhere", () => {
    const loop = (before: string, call = "CALL P"): string =>
        compile(`DECLARE P ADDRESS, A ADDRESS, I BYTE, T (9) BYTE; ${before} P = 5; DO I = 0 TO 8; T(I) = 1; T(I) = T(I) + I; ${call}; END; L: ;`);
    const inRegister = /inr +c/;
    test("leaves loop variables in registers if nothing here can be reached", () => {
        expect(loop("")).toMatch(inRegister);
        expect(loop("G: PROCEDURE; CALL P; END G;", "CALL G")).toMatch(inRegister);
    });
    test("but not if a jump could come back to a label", () => {
        for (const label of ["A = .L;", "DECLARE L LABEL PUBLIC;"]) {
            expect(loop(label)).not.toMatch(inRegister);
            expect(loop(`G: PROCEDURE; CALL P; END G; ${label}`, "CALL G")).not.toMatch(inRegister);
        }
    });
    test("nor if it could run a PUBLIC procedure that uses the variable", () => {
        expect(loop("Q: PROCEDURE PUBLIC; I = I + 1; END Q;")).not.toMatch(inRegister);
    });
    test("the entry of a procedure that is elsewhere jumps to it", () => {
        const out = compile("E: PROCEDURE (X) EXTERNAL; DECLARE X BYTE; END E; DECLARE P ADDRESS; P = .E; CALL P(1);");
        expect(out).toMatch(/lxi +h, rt_in_e\n/);
        expect(out).toMatch(/rt_in_e:\n +mov +a, c\n +sta +e_x\n +jmp +e\n/);
    });
});

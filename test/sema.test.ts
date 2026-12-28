import { expect, test } from "bun:test";
import { tokenize } from "../src/lexer.ts";
import { parse } from "../src/parser.ts";
import { analyze, SemaError } from "../src/sema.ts";
import type { AssignStmt, Expr, Proc } from "../src/ast.ts";

function run(src: string) {
    const ast = parse(tokenize(src));
    return { ast, res: analyze(ast) };
}

test("reports undefined variable", () => {
    expect(() => run("X = 1;")).toThrow(SemaError);
});

test("reports duplicate declaration", () => {
    expect(() => run("DECLARE X BYTE; DECLARE X BYTE;")).toThrow(SemaError);
});

test("global decls are resolvable from top-level statements", () => {
    const { ast, res } = run("DECLARE X BYTE; X = 42;");
    const assign = ast.items[1] as AssignStmt;
    const sym = res.symOf.get(assign.targets[0]!);
    expect(sym?.kind).toBe("var");
});

test("procedure signature captured from inner DECLARE", () => {
    const { ast, res } = run(`
        ADD: PROCEDURE(A, B) BYTE;
            DECLARE (A, B) BYTE;
            RETURN A + B;
        END ADD;
    `);
    const proc = ast.items[0] as Proc;
    const sig = res.sigOf.get(proc);
    expect(sig?.params).toEqual(["byte", "byte"]);
    expect(sig?.return).toBe("byte");
});

test("parameter without DECLARE is rejected", () => {
    expect(() => run(`
        FOO: PROCEDURE(A) BYTE;
            RETURN A;
        END FOO;
    `)).toThrow(SemaError);
});

test("wrong arity in CALL is rejected", () => {
    expect(() => run(`
        ADD: PROCEDURE(A, B) BYTE; DECLARE (A, B) BYTE; RETURN A + B; END ADD;
        CALL ADD(1);
    `)).toThrow(SemaError);
});

test("RETURN with value in typeless procedure is rejected", () => {
    expect(() => run(`
        FOO: PROCEDURE;
            RETURN 1;
        END FOO;
    `)).toThrow(SemaError);
});

test("RETURN without value in typed procedure is rejected", () => {
    expect(() => run(`
        FOO: PROCEDURE BYTE;
            RETURN;
        END FOO;
    `)).toThrow(SemaError);
});

test("call-vs-index resolved via symbol kind", () => {
    const { ast, res } = run(`
        DECLARE BUF BYTE(8);
        DECLARE X BYTE;
        X = BUF(3);
    `);
    const assign = ast.items[2] as AssignStmt;
    const rhs = assign.value;
    expect(rhs.kind).toBe("call");
    const sym = res.symOf.get(rhs);
    expect(sym?.kind).toBe("var");
    expect(res.typeOf.get(rhs)).toEqual({ kind: "byte" });
});

test("array index of non-array is rejected", () => {
    expect(() => run("DECLARE X BYTE; DECLARE Y BYTE; Y = X(1);")).toThrow(SemaError);
});

test("number literal typing: byte vs word", () => {
    const { ast, res } = run("DECLARE X WORD; X = 300;");
    const assign = ast.items[1] as AssignStmt;
    expect(res.typeOf.get(assign.value)).toEqual({ kind: "word" });

    const { ast: ast2, res: res2 } = run("DECLARE X BYTE; X = 5;");
    const a2 = ast2.items[1] as AssignStmt;
    expect(res2.typeOf.get(a2.value)).toEqual({ kind: "byte" });
});

test("binary op promotes byte+word to word", () => {
    const { ast, res } = run(`
        DECLARE B BYTE;
        DECLARE W WORD;
        DECLARE R WORD;
        R = B + W;
    `);
    const assign = ast.items[3] as AssignStmt;
    expect(res.typeOf.get(assign.value)).toEqual({ kind: "word" });
});

test("relational expression is byte", () => {
    const { ast, res } = run(`
        DECLARE A BYTE; DECLARE B BYTE; DECLARE C BYTE;
        C = A < B;
    `);
    const assign = ast.items[3] as AssignStmt;
    expect(res.typeOf.get(assign.value)).toEqual({ kind: "byte" });
});

test("direct recursion needs REENTRANT", () => {
    expect(() => run(`
        FACT: PROCEDURE(N) BYTE;
            DECLARE N BYTE;
            IF N = 0 THEN RETURN 1;
            RETURN N * FACT(N - 1);
        END FACT;
    `)).toThrow(/'FACT' calls itself; declare it REENTRANT/);
});

test("mutual recursion needs REENTRANT", () => {
    expect(() => run(`
        PING: PROCEDURE; CALL PONG; END PING;
        PONG: PROCEDURE; CALL PING; END PONG;
    `)).toThrow(/'PONG' calls itself through 'PING'/);
});

test("duplicate labels in one procedure are rejected", () => {
    expect(() => run("L: ; DO; L: ; END;")).toThrow(/duplicate label 'L'/);
});

test("overlapping REGS are rejected", () => {
    expect(() => run(`
        P: PROCEDURE(A, B) REGS(HL, L) AT (0F000H); DECLARE A ADDRESS; DECLARE B BYTE; END P;
    `)).toThrow(/duplicate register 'L'/);
});

test("inner procedure decl shadows outer", () => {
    const { ast, res } = run(`
        DECLARE X BYTE;
        FOO: PROCEDURE;
            DECLARE X BYTE;
            X = 1;
        END FOO;
    `);
    const proc = ast.items[1] as Proc;
    const assign = proc.body.find((i) => i.kind === "assign") as AssignStmt;
    const sym = res.symOf.get(assign.targets[0]!);
    expect(sym?.kind).toBe("var");
    if (sym?.kind !== "var") throw new Error();
    expect(sym.storage).toBe("local");
});

test("GOTO to undefined label is rejected", () => {
    expect(() => run("GO TO NOWHERE;")).toThrow(SemaError);
});

test("GOTO to defined label is accepted", () => {
    expect(() => run("LOOP: X = 0; GO TO LOOP;")).toThrow(SemaError);
    expect(() => run("DECLARE X BYTE; LOOP: X = 0; GO TO LOOP;")).not.toThrow();
});

test("sum.plm example analyzes cleanly", () => {
    const src = `
        DECLARE BUF BYTE(16);
        DECLARE N BYTE INITIAL(10);

        SUM: PROCEDURE(P, COUNT) BYTE;
            DECLARE (P, COUNT) BYTE;
            DECLARE I BYTE;
            DECLARE ACC BYTE;
            ACC = 0;
            I = 0;
            DO WHILE I < COUNT;
                ACC = ACC + BUF(I);
                I = I + 1;
            END;
            RETURN ACC;
        END SUM;

        DECLARE RESULT BYTE;
        RESULT = SUM(BUF, N);
    `;
    const { res } = run(src);
    expect(res.global.lookup("SUM")?.kind).toBe("proc");
    expect(res.global.lookup("BUF")?.kind).toBe("var");
    expect(res.global.lookup("RESULT")?.kind).toBe("var");
});

test("procedures and interrupts must not disturb each other", () => {
    const tick = (body: string) => `TICK: PROCEDURE INTERRUPT 7; ${body} END TICK;`;
    const add = `DECLARE G BYTE; ADD: PROCEDURE (N); DECLARE N BYTE; G = G + N; END ADD;`;
    expect(() => run(`${add} ${tick("CALL ADD(1);")} CALL ADD(2);`)).toThrow(/both inside and outside an interrupt/);
    expect(() => run(`${add} ${tick("CALL ADD(1);")} G = 2;`)).not.toThrow();
    expect(() => run(`${add.replace("(N)", "(N) REENTRANT")} ${tick("CALL ADD(1);")} CALL ADD(2);`)).not.toThrow();
    // Without parameters or variables of its own it can be shared.
    expect(() => run(`DECLARE G BYTE; INC: PROCEDURE; G = G + 1; END INC; ${tick("CALL INC;")} CALL INC;`)).not.toThrow();
    // So can an external routine that takes its arguments in registers.
    const rom = (regs: string) => `ROM: PROCEDURE (C) AT (0F809H) ${regs}; DECLARE C BYTE; END ROM; ${tick("CALL ROM(1);")} CALL ROM(2);`;
    expect(() => run(rom("REGS (C)"))).not.toThrow();
    expect(() => run(rom(""))).toThrow(/both inside and outside/);
    // No main program: OTHER may be called from code we cannot see.
    expect(() => run(`${add} OTHER: PROCEDURE; CALL ADD(2); END OTHER; ${tick("CALL ADD(1);")}`)).toThrow(/both inside and outside/);
    expect(() => run(`${tick("")} CALL TICK;`)).toThrow(/cannot be called/);
    expect(() => run(`${tick("")} T2: PROCEDURE INTERRUPT 7; END T2;`)).toThrow(/already has procedure 'TICK'/);
    expect(() => run(tick("ENABLE;"))).toThrow(/ENABLE in 'TICK'/);
    expect(() => run(`WAIT: PROCEDURE; HALT; END WAIT; ${tick("CALL WAIT;")}`)).toThrow(/HALT in 'WAIT'/);
});

test("predeclared procedures check their arguments", () => {
    const d = "DECLARE X BYTE; DECLARE A BYTE(3); DECLARE S STRUCTURE (B BYTE);";
    expect(() => run(`${d} X = LENGTH(X);`)).toThrow(/needs an array/);
    expect(() => run(`${d} X = LAST(A(1));`)).toThrow(/needs an array/);
    expect(() => run(`${d} X = SIZE(1);`)).toThrow(/name of a variable/);
    expect(() => run(`${d} X = SIZE(Y);`)).toThrow(/undefined identifier 'Y'/);
    expect(() => run(`${d} X = SIZE(S.C);`)).toThrow(/no member 'C'/);
    expect(() => run(`${d} X = SIZE(X, X);`)).toThrow(/takes 1 argument, got 2/);
    expect(() => run(`${d} CALL MOVE(1, .A);`)).toThrow(/takes 3 arguments, got 2/);
    expect(() => run(`${d} CALL DEC(1);`)).toThrow(/undefined procedure/);
    expect(() => run(`${d} X = TIME(1);`)).toThrow(/undefined identifier/);
});

test("REENTRANT procedures", () => {
    const p = (body: string, attrs = "REENTRANT") => `DECLARE G BYTE; P: PROCEDURE (N) ${attrs}; DECLARE N BYTE; ${body} END P;`;
    expect(() => run(p("CALL P(N - 1);"))).not.toThrow();
    // Every procedure of the cycle has to be REENTRANT.
    const q = (attrs: string) => `Q: PROCEDURE ${attrs}; CALL P(1); END Q;`;
    expect(() => run(p("CALL Q;") + q("REENTRANT"))).not.toThrow();
    expect(() => run(p("CALL Q;") + q(""))).toThrow(/'Q' calls itself through 'P'/);
    expect(() => run(p("CALL Q;", "") + q("REENTRANT"))).toThrow(/'P' calls itself through 'Q'/);
    expect(() => run(p("DECLARE X BYTE INITIAL(1);"))).toThrow(/cannot have INITIAL/);

    // The address of a variable means another variable in the next activation.
    const w = "PUT: PROCEDURE (A) ADDRESS; DECLARE A ADDRESS; RETURN A; END PUT;";
    const r = (arg: string) => `${w} DECLARE G BYTE; R: PROCEDURE (A) REENTRANT; DECLARE A ADDRESS; DECLARE X BYTE; ${arg} END R;`;
    expect(() => run(r("CALL R(.X);"))).toThrow(/cannot pass the address of 'X'/);
    expect(() => run(r("CALL R(PUT(.A) + 1);"))).toThrow(/cannot pass the address of 'A'/);
    expect(() => run(r("CALL R(.G); A = PUT(.X);"))).not.toThrow();
});

test("names of a block are known only in it", () => {
    expect(() => run(`DO; DECLARE A BYTE; A = 1; END; A = 2;`)).toThrow(/undefined/);
    expect(() => run(`DO; P: PROCEDURE; END P; CALL P; END; CALL P;`)).toThrow(/undefined/);
    expect(() => run(`DO; DECLARE A BYTE; DECLARE A BYTE; END;`)).toThrow(/duplicate declaration of 'A'/);
    expect(() => run(`P: PROCEDURE REENTRANT; DO; DECLARE A BYTE INITIAL (1); A = 1; END; END P;`)).toThrow(/cannot have INITIAL in REENTRANT/);
    expect(() => run(`P: PROCEDURE (A); DECLARE A BYTE DATA (1); END P;`)).toThrow(/parameter 'A' cannot have AT, INITIAL, DATA, PUBLIC or EXTERNAL/);
});

test("GO TO may leave a nested procedure", () => {
    expect(() => run(`P: PROCEDURE; Q: PROCEDURE; GO TO L; END Q; CALL Q; L: ; END P; CALL P;`)).not.toThrow();
    expect(() => run(`P: PROCEDURE; L: ; END P; Q: PROCEDURE; GO TO L; END Q; CALL Q;`)).toThrow(/undefined label 'L'/);
    expect(() => run(`P: PROCEDURE; Q: PROCEDURE; GO TO L; END Q; CALL Q; END P; CALL P; L: ;`)).not.toThrow();
});

test("GO TO an address: where it cannot work", () => {
    expect(() => run(`P: PROCEDURE INTERRUPT 1; GO TO 5; END P;`)).toThrow(/INTERRUPT procedure cannot jump to an address/);
    expect(() => run(`P: PROCEDURE (A, B, C); DECLARE (A, B, C) BYTE; GO TO 5; END P;`)).toThrow(/there can be only two/);
    run(`P: PROCEDURE (A, B, C); DECLARE (A, B, C) BYTE; GO TO 0; END P;`);
});

test("only arrays and BASED variables take an index", () => {
    run(`DECLARE P ADDRESS, B BASED P BYTE; B(1) = B(2);`);
    expect(() => run(`DECLARE B BYTE; B(1) = 2;`)).toThrow(/'B' is not an array/);
});

test("a PUBLIC procedure may be running when an interrupt calls it", () => {
    const src = (linkage: string): string => `DECLARE V BYTE; P: PROCEDURE (X) ${linkage}; DECLARE X BYTE; V = X; END P;
        H: PROCEDURE INTERRUPT 1; CALL P(1); END H; V = 0;`;
    expect(() => run(src(""))).not.toThrow();
    expect(() => run(src("PUBLIC"))).toThrow(/both inside and outside an interrupt/);
});

test("a CALL through an address may run a REENTRANT procedure again", () => {
    const src = (arg: string): string => `DECLARE P ADDRESS, G BYTE; F: PROCEDURE (A) REENTRANT; DECLARE A ADDRESS, V BYTE; CALL P(${arg}); END F; P = .F; CALL P(.G);`;
    expect(() => run(src(".G"))).not.toThrow();
    expect(() => run(src(".V"))).toThrow(/cannot pass the address of 'V'/);
});

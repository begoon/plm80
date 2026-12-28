import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/compile.ts";
import type { ControlOptions } from "../src/controls.ts";
import { tokenize } from "../src/lexer.ts";

const text = (src: string, opts?: ControlOptions): string => tokenize(src, opts).map((t) => t.text).join(" ").trim();
const files = (all: Record<string, string>): ControlOptions => ({
    include: (name) => all[name] === undefined ? null : { name, text: all[name] },
});

test("listing controls are skipped", () => {
    expect(text("$TITLE ('IT''S (A) $INCLUDE(X)')\r\n$ EJECT\n$Q=1\n$RIGHTMARGIN=80 NOLIST\nA = 1;")).toBe("A = 1 ;");
});

test("a dollar elsewhere is not a control", () => {
    expect(text("A$B = 1; /*\n$INCLUDE (X)\n*/ C;")).toBe("AB = 1 ; C ;");
    expect(text(" $TITLE")).toBe("$ TITLE");
    expect(compile("DECLARE D LITERALLY '$'; DECLARE A BYTE;")).toContain("a: ds 1");
});

test("$INCLUDE reads a file in place", () => {
    const opts = files({ "A.LIT": "X\n$INCLUDE (B.LIT)\nY\n\x1a rubbish", "B.LIT": "Z" });
    expect(text("DECLARE\n$INCLUDE (:F1:A.LIT)\nBYTE;", opts)).toBe("DECLARE X Z Y BYTE ;");
    expect(text("$NOLIST INCLUDE (B.LIT)\nQ", opts)).toBe("Z Q");
    expect(() => text("\n$INCLUDE (C.LIT)", opts)).toThrow("2:1: cannot find the $INCLUDE file 'C.LIT'");
    expect(() => text("$INCLUDE (B.LIT)")).toThrow(/cannot find/);
    expect(() => text("$INCLUDE (S)", files({ S: "$INCLUDE (S)" }))).toThrow(/S:1:1: too many files/);
});

test("errors in an included file name it", () => {
    expect(() => compile("DECLARE B BYTE;\n$INCLUDE (A)", files({ A: "\nB = C;" }))).toThrow(/^A:2:5: undefined identifier 'C'/);
    expect(() => compile("DECLARE B BYTE;\n$INCLUDE (A)\nB = C;", files({ A: "" }))).toThrow(/^3:5: undefined/);
});

test("$IF chooses what is read", () => {
    const pick = (cond: string, set = ""): string => text(`${set}\n$IF ${cond}\n1\n$ELSEIF B\n2\n$ELSE\n3\n$ENDIF\n4`);
    expect(pick("A")).toBe("3 4");
    expect(pick("A", "$SET (A)")).toBe("1 4");
    expect(pick("A", "$SET (B)")).toBe("2 4");
    expect(pick("A", "$SET (A, B)")).toBe("1 4");
    expect(pick("A", "$SET (A)\n$RESET (A)")).toBe("3 4");
    expect(pick("N = 3 AND NOT A", "$SET (N = 3)")).toBe("1 4");
    expect(pick("(N > 3 OR N <= 0AH) XOR A", "$SET (N=2)")).toBe("1 4");
    expect(text("$IF X$Y\n1\n$ENDIF", { set: { XY: 255 } })).toBe("1");
});

test("nothing inside a branch not taken counts", () => {
    expect(text("$IF A\n$IF ?\n$ELSEIF ?\n$ENDIF\n$ENDIF\n5")).toBe("5");
    expect(text("$IF A\n$IF B\n1\n$ELSE\n2\n$ENDIF\n$INCLUDE (X)\n$SET (C)\n' /*\n$ELSE\n3\n$ENDIF\n$IF C\n4\n$ENDIF")).toBe("3");
});

test("unbalanced and unreadable conditions are errors", () => {
    expect(() => text("\n$IF A\n1")).toThrow("2:1: $IF without $ENDIF");
    expect(() => text("$ENDIF")).toThrow("1:1: $ENDIF without $IF");
    expect(() => text("$ELSE")).toThrow("$ELSE without $IF");
    expect(() => text("$IF A +\n$ENDIF")).toThrow(/cannot understand the condition 'A \+'/);
    expect(() => text("$SET (3)")).toThrow(/expected \$SET/);
});

test("the command line finds include files and takes --set", () => {
    const dir = mkdtempSync(join(tmpdir(), "plm80-"));
    try {
        writeFileSync(join(dir, "main.plm"), "$INCLUDE (:F1:PART.LIT)\n$IF BIG\nDECLARE A (99) BYTE;\n$ENDIF\nB = 1;");
        writeFileSync(join(dir, "part.lit"), "DECLARE B BYTE;\n\x1a");
        const run = (...args: string[]) => Bun.spawnSync([process.execPath, "src/cli.ts", join(dir, "main.plm"), "-o", join(dir, "o.asm"), ...args]);
        expect(run().exitCode).toBe(0);
        expect(readFileSync(join(dir, "o.asm"), "utf8")).not.toContain("a: ds 99");
        expect(run("--set", "BIG").exitCode).toBe(0);
        expect(readFileSync(join(dir, "o.asm"), "utf8")).toContain("a: ds 99");
        writeFileSync(join(dir, "part.lit"), "DECLARE B BITE;");
        expect(run().stderr.toString()).toContain("part.lit:1:11: expected BYTE");
    } finally { rmSync(dir, { recursive: true }); }
});

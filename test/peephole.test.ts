import { expect, test } from "bun:test";
import { format, parseAsm } from "../src/asm.ts";
import { peephole } from "../src/peephole.ts";

const run = (src: string): string[] =>
    format(peephole(parseAsm(src.trim()), (l) => l.startsWith("io")))
        .trim().split("\n").map((l) => l.trim().replace(/\s+/g, " "));

test("reload after a store is dropped", () => {
    expect(run("sta x\n lda x\n shld w\n lhld w")).toEqual(["sta x", "shld w"]);
});

test("volatile variables are always read again", () => {
    expect(run("sta io\n lda io\n lda io")).toEqual(["sta io", "lda io", "lda io"]);
});

test("a volatile or indirect write forgets every variable", () => {
    for (const write of ["sta io", "mov m, b", "mvi m, 01h", "inr m"]) {
        expect(run(`lhld w\n lda x\n ${write}\n lda x`)).toHaveLength(4);
    }
});

test("a word store forgets the bytes of that word", () => {
    expect(run("lda w+1\n shld w\n lda w+1")).toHaveLength(3);
});

test("repeated constants are loaded once", () => {
    expect(run("mvi a, 0\n sta x\n mvi a, 00h\n sta y")).toEqual(["mvi a, 0", "sta x", "sta y"]);
    expect(run("lxi h, x\n add m\n sta y\n lxi h, x\n inr m")).toEqual(["lxi h, x", "add m", "sta y", "inr m"]);
});

test("labels and calls forget everything", () => {
    expect(run("lda x\n foo:\n lda x\n call f\n lda x")).toHaveLength(5);
});

test("jumps to jumps go straight to the end", () => {
    expect(run("jz L1_a\n nop\n L1_a:\n jmp foo\n nop\n foo:\n hlt")).toEqual(["jz foo", "nop", "foo:", "hlt"]);
});

test("a jump over a jump is inverted", () => {
    expect(run("jz L1_a\n jmp foo\n L1_a:\n nop\n foo:\n hlt")).toEqual(["jnz foo", "nop", "foo:", "hlt"]);
});

test("a self-loop survives", () => {
    expect(run("foo:\n jmp foo")).toEqual(["foo:", "jmp foo"]);
});

test("tail calls and conditional returns", () => {
    expect(run("jz L1_a\n nop\n call f\n L1_a:\n ret")).toEqual(["rz", "nop", "jmp f"]);
});

test("ora a is kept when the carry matters", () => {
    expect(run("ani 01h\n ora a\n jz x")).toEqual(["ani 01h", "jz x"]);
    expect(run("ani 01h\n ora a\n rar")).toHaveLength(3);
});

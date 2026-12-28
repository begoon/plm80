#!/usr/bin/env node
import { readdirSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tokenize } from "./lexer.ts";
import { link, LinkError } from "./link.ts";
import { ControlError, type ControlOptions, type Included } from "./controls.ts";
import { preprocess } from "./preprocess.ts";
import { parse, ParseError } from "./parser.ts";
import { analyze, SemaError } from "./sema.ts";
import { where } from "./token.ts";
import { generate, CodegenError, type CodegenOptions } from "./codegen.ts";

function usage(): never {
    console.error("usage: plm80 <input.plm> ... [-o <out.asm>] [--tokens] [--ast] [--check] [--cpm] [--org <hex>] [--stack <hex>] [--no-vectors] [--set <name>[=<n>]]");
    process.exit(2);
}

function parseAddr(v: string): number {
    const raw = v.replace(/h$/i, "").replace(/^0x/i, "");
    return parseInt(raw, 16);
}

const argv = process.argv.slice(2);
if (argv.length === 0) usage();

const inputs: string[] = [];
let output: string | undefined;
let dumpTokens = false;
let dumpAst = false;
let checkOnly = false;
let origin: number | undefined;
let stack: number | undefined;
let vectors = true;
let cpm = false;
const set: Record<string, number> = {};

for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-o") { output = argv[++i]; }
    else if (a === "--tokens") { dumpTokens = true; }
    else if (a === "--ast") { dumpAst = true; }
    else if (a === "--check") { checkOnly = true; }
    else if (a === "--org") { const v = argv[++i]; if (!v) usage(); origin = parseAddr(v); }
    else if (a === "--stack") { const v = argv[++i]; if (!v) usage(); stack = parseAddr(v); }
    else if (a === "--cpm") { cpm = true; }
    else if (a === "--no-vectors") { vectors = false; }
    else if (a === "--set") {
        const m = /^([A-Za-z][\w$]*)(?:=(\d+))?$/.exec(argv[++i] ?? "");
        if (!m) usage();
        set[m[1]!] = m[2] === undefined ? 0xff : Number(m[2]);
    }
    else if (a.startsWith("-")) { console.error(`unknown flag: ${a}`); usage(); }
    else { inputs.push(a); }
}

const [first] = inputs;
if (first === undefined) usage();
const sources = await Promise.all(inputs.map((path) => readFile(path, "utf8")));

// A file next to the one that includes it.  CP/M had only capitals, so old
// sources do not care how a name is written.
function include(name: string, from: string | undefined): Included | null {
    const folder = dirname(from ?? first!);
    const names = readdirSync(folder);
    const found = names.find((n) => n === name) ?? names.find((n) => n.toLowerCase() === name.toLowerCase());
    if (found === undefined) return null;
    const path = join(folder, found);
    return { name: path, text: readFileSync(path, "utf8") };
}

try {
    const files = sources.map((source, i) => {
        const opts: ControlOptions = { include, set };
        if (inputs.length > 1) opts.file = inputs[i]!;
        return preprocess(tokenize(source, opts));
    });
    if (dumpTokens) {
        for (const t of files.flat()) console.log(`${where(t.pos)}\t${t.kind}\t${t.text}`);
        process.exit(0);
    }
    const ast = link(files.map(parse));
    if (dumpAst) {
        console.log(JSON.stringify(ast, null, 2));
        process.exit(0);
    }
    const res = analyze(ast);
    if (checkOnly) { process.exit(0); }
    const cgOpts: CodegenOptions = { vectors, cpm };
    if (origin !== undefined) cgOpts.origin = origin;
    if (stack !== undefined) cgOpts.stack = stack;
    const asm = generate(ast, res, cgOpts);
    if (!output) output = first.replace(/\.plm$/i, "") + ".asm";
    await writeFile(output, asm);
    process.exit(0);
} catch (e) {
    if (e instanceof ControlError || e instanceof ParseError || e instanceof SemaError || e instanceof LinkError || e instanceof CodegenError) {
        console.error(e.pos.file === undefined ? `${first}:${e.message}` : e.message);
        process.exit(1);
    }
    throw e;
}

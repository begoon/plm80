import { tokenize } from "./lexer.ts";
import { ControlError, type ControlOptions } from "./controls.ts";
import { preprocess } from "./preprocess.ts";
import { parse, ParseError } from "./parser.ts";
import { link, LinkError } from "./link.ts";
import type { Program } from "./ast.ts";
import { analyze, SemaError } from "./sema.ts";
import { generate, CodegenError, type CodegenOptions } from "./codegen.ts";

export interface CompileOptions extends CodegenOptions, ControlOptions {}

export type CompileError = ControlError | ParseError | SemaError | LinkError | CodegenError;

// Pure, node-free entry point used by the browser playground. The CLI still
// has its own flag-parsing + fs flow in cli.ts; they share this function's
// stages via the imports above.
export function compile(source: string, opts: CompileOptions = {}): string {
    return compileFiles([{ text: source }], opts);
}

// `name` is what messages call the file.
export type Source = { name?: string; text: string };

// One program of several files, one of them with the main program.
export function compileFiles(files: Source[], opts: CompileOptions = {}): string {
    const ast = link(files.map((f) => parseFile(f, opts)));
    return generate(ast, analyze(ast), opts);
}

export function parseFile(f: Source, opts: ControlOptions = {}): Program {
    return parse(preprocess(tokenize(f.text, { ...opts, ...(f.name !== undefined ? { file: f.name } : {}) })));
}

export { ControlError, ParseError, SemaError, LinkError, CodegenError };

// `file` is set for text that came from a $INCLUDE.
export type Pos = { line: number; col: number; offset: number; file?: string };

// How messages say where: "12:3", or "fcb.lit:12:3" for an included file.
export function where(pos: Pos): string {
    return `${pos.file === undefined ? "" : `${pos.file}:`}${pos.line}:${pos.col}`;
}

export const KEYWORDS = [
    "DECLARE", "PROCEDURE", "END", "IF", "THEN", "ELSE",
    "DO", "WHILE", "CASE", "CALL", "RETURN", "GO", "TO", "GOTO",
    "BYTE", "WORD", "ADDRESS", "LABEL",
    "BASED", "AT", "DATA", "INITIAL", "LITERALLY",
    "PUBLIC", "EXTERNAL", "REENTRANT", "INTERRUPT",
    "AND", "OR", "XOR", "NOT", "MOD",
    "PLUS", "MINUS",
    "HIGH", "LOW",
    "STRUCTURE", "HALT", "ENABLE", "DISABLE",
    "REGS",
    "BY",
    "SHR", "SHL", "ROR", "ROL",
] as const;

export type Keyword = (typeof KEYWORDS)[number];

export type TokenKind =
    | "kw"
    | "ident"
    | "number"
    | "string"
    | "punct"
    | "eof";

export type Token = {
    kind: TokenKind;
    text: string;
    keyword?: Keyword;
    value?: number;
    pos: Pos;
};

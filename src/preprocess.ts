import { tokenizeText } from "./lexer.ts";
import type { Keyword, Token } from "./token.ts";

/*  Expand PL/M-80 LITERALLY macros at the token level.
    A declaration of the form

        DECLARE NAME LITERALLY 'replacement text';

    registers NAME -> tokens(replacement text) and is stripped from the
    output stream, also when it is one of several in a DECLARE.  Subsequent
    occurrences of NAME as an identifier are replaced by the macro's tokens,
    placed where the name stood.  Nested macros are expanded recursively;
    self-references are guarded to prevent infinite loops.  A macro may stand
    for DECLARE or LITERALLY itself, and is known until the END of the DO or
    PROCEDURE it is declared in.                                          */

type Macros = Map<string, Token[]>;

export function preprocess(tokens: Token[]): Token[] {
    let macros: Macros = new Map();
    const around: Macros[] = [];        // the macros known outside each open block
    const out: Token[] = [];
    const block = (t: Token): void => {
        if (isKw(t, "DO") || isKw(t, "PROCEDURE")) { around.push(macros); macros = new Map(macros); }
        if (isKw(t, "END")) macros = around.pop() ?? macros;
    };
    // The DECLARE being read.  `lead` is what to write before its next element,
    // DECLARE or a comma, and is null in the middle of an element.
    let inDeclare = false, lead: Token | null = null, written = 0, depth = 0;

    for (let i = 0; i < tokens.length; i++) {
        const expanded = expand(tokens[i]!, macros, new Set());
        if (!inDeclare) {
            const last = expanded.at(-1);
            expanded.forEach(block);
            if (!isKw(last, "DECLARE")) { out.push(...expanded); continue; }
            out.push(...expanded.slice(0, -1));
            inDeclare = true; lead = last!; written = depth = 0;
            continue;
        }
        if (lead && isName(tokens[i]!) && tokens[i + 2]?.kind === "string" && isEnd(tokens[i + 3])) {
            const word = expand(tokens[i + 1]!, macros, new Set());
            if (word.length === 1 && isKw(word[0], "LITERALLY")) {
                const body = tokenizeText(tokens[i + 2]!.text);
                body.pop();
                macros.set(tokens[i]!.text, body);
                i += 3;
                if (tokens[i]!.text === ";") {
                    if (written > 0) out.push(tokens[i]!);
                    inDeclare = false;
                }
                continue;
            }
        }
        if (lead) { out.push(lead); lead = null; written++; }
        for (const t of expanded) {
            if (t.kind === "punct" && t.text === "(") depth++;
            if (t.kind === "punct" && t.text === ")") depth--;
            if (inDeclare && depth === 0 && isEnd(t)) {
                if (t.text === ",") { lead = t; continue; }
                inDeclare = false;
            }
            if (lead) { out.push(lead); lead = null; written++; }
            out.push(t);
        }
    }
    return out;
}

function isKw(t: Token | undefined, keyword: Keyword): boolean {
    return t?.kind === "kw" && t.keyword === keyword;
}
// Intel's PL/M-80 has no WORD type, so programs define it.
function isName(t: Token): boolean { return t.kind === "ident" || isKw(t, "WORD"); }
function isEnd(t: Token | undefined): boolean {
    return t?.kind === "punct" && (t.text === "," || t.text === ";");
}

function expand(tok: Token, macros: Macros, seen: Set<string>): Token[] {
    if (!isName(tok) || !macros.has(tok.text) || seen.has(tok.text)) {
        return [tok];
    }
    const next = new Set(seen).add(tok.text);
    return macros.get(tok.text)!.flatMap((t) => expand({ ...t, pos: tok.pos }, macros, next));
}

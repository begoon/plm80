import { ControlError, readControls, Switches, withoutDrive, type Control, type ControlOptions } from "./controls.ts";
import { KEYWORDS, type Keyword, type Pos, type Token } from "./token.ts";

const KEYWORD_SET = new Set<string>(KEYWORDS);

const MAX_INCLUDES = 20;

export function tokenize(source: string, opts: ControlOptions = {}): Token[] {
    return scan(source, { opts, switches: new Switches(opts.set), openers: new Set() }, opts.file === undefined ? [] : [opts.file]);
}

// The replacement text of a LITERALLY, where `$` has no special meaning.
export function tokenizeText(source: string): Token[] { return scan(source, null, []); }

// `openers` are the LITERALLY names whose text starts a comment without ending
// it: the comment goes on in the source, after the name.
type Controls = { opts: ControlOptions; switches: Switches; openers: Set<string> };

function opensComment(text: string): boolean {
    return text.replace(/'[^']*'|\/\*[^]*?\*\//g, " ").includes("/*");
}

// `files` are the files being read, each included by the one before it.
function scan(source: string, controls: Controls | null, files: string[]): Token[] {
    const file = files.at(-1);
    const tokens: Token[] = [];
    let i = 0;
    let line = 1;
    let col = 1;

    const here = (): Pos => ({ line, col, offset: i, ...(file !== undefined ? { file } : {}) });

    const advance = (n = 1): void => {
        for (let k = 0; k < n; k++) {
            if (source[i] === "\n") { line++; col = 1; }
            else col++;
            i++;
        }
    };

    const skipComment = (): void => {
        while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) advance();
        if (i < source.length) advance(2);
    };

    // One for each open $IF: is its present branch read, and was any so far?
    const branches: { read: boolean; taken: boolean; pos: Pos }[] = [];
    const skipLine = (): string => {
        const end = source.indexOf("\n", i), text = source.slice(i, end < 0 ? source.length : end);
        advance(text.length);
        return text;
    };

    const control = ({ name, args }: Control, pos: Pos): void => {
        const { opts, switches } = controls!, now = branches.at(-1);
        const reading = branches.every((b) => b.read), around = branches.slice(0, -1).every((b) => b.read);
        const needIf = (): NonNullable<typeof now> => {
            if (!now) throw new ControlError(`$${name} without $IF`, pos);
            return now;
        };
        switch (name) {
            case "IF": {
                const read = reading && switches.test(args, pos);
                branches.push({ read, taken: read, pos });
                return;
            }
            case "ELSEIF": case "ELSE": {
                const b = needIf();
                b.read = around && !b.taken && (name === "ELSE" || switches.test(args, pos));
                b.taken ||= b.read;
                return;
            }
            case "ENDIF": needIf(); branches.pop(); return;
        }
        if (!reading) return;
        if (name === "SET") switches.set(args, pos);
        if (name === "RESET") switches.reset(args);
        if (name === "INCLUDE") {
            const wanted = withoutDrive(args), found = opts.include?.(wanted, file);
            if (!found) throw new ControlError(`cannot find the $INCLUDE file '${wanted}'`, pos);
            if (files.length >= MAX_INCLUDES) throw new ControlError(`too many files including each other`, pos);
            const inner = scan(found.text, controls, [...files, found.name]);
            inner.pop();
            for (const t of inner) tokens.push(t);
        }
    };

    while (i < source.length) {
        const c = source[i]!;

        if (controls && c === "$" && col === 1) {
            const pos = here();
            for (const each of readControls(skipLine().split("\x1a")[0]!.slice(1))) control(each, pos);
            continue;
        }
        if (branches.some((b) => !b.read)) {
            if (skipLine().includes("\x1a")) break;
            advance();
            continue;
        }

        if (c === "\x1a") break;     // the end of a CP/M text file

        if (c === " " || c === "\t" || c === "\r" || c === "\n") {
            advance();
            continue;
        }

        if (c === "/" && source[i + 1] === "*") {
            advance(2);
            skipComment();
            continue;
        }

        const start = here();

        if (isAlpha(c)) {
            let j = i;
            while (j < source.length && isIdent(source[j]!)) j++;
            const text = source.slice(i, j).replaceAll("$", "").toUpperCase();
            advance(j - i);
            if (KEYWORD_SET.has(text)) {
                tokens.push({ kind: "kw", text, keyword: text as Keyword, pos: start });
            } else {
                tokens.push({ kind: "ident", text, pos: start });
                if (controls?.openers.has(text)) skipComment();
            }
            continue;
        }

        if (isDigit(c)) {
            let j = i;
            while (j < source.length && (isHexDigit(source[j]!) || source[j] === "$")) j++;
            let base = 10;
            let digEnd = j;
            let end = j;
            const next = source[j]?.toUpperCase();
            if (next === "H") { base = 16; end = j + 1; }
            else if (next === "O" || next === "Q") { base = 8; end = j + 1; }
            else {
                const last = source[j - 1]!.toUpperCase();
                if (last === "B") { base = 2; digEnd = j - 1; }
                else if (last === "D") { base = 10; digEnd = j - 1; }
            }
            const digits = source.slice(i, digEnd).replaceAll("$", "").toUpperCase();
            // NaN marks a malformed literal; the parser reports it with a position.
            const valid = digits !== "" && [...digits].every((c) => parseInt(c, 16) < base);
            const value = valid ? parseInt(digits, base) : NaN;
            const text = source.slice(i, end);
            advance(end - i);
            tokens.push({ kind: "number", text, value, pos: start });
            continue;
        }

        if (c === "'") {
            advance();
            let text = "";
            while (i < source.length) {
                if (source[i] === "'") {
                    if (source[i + 1] === "'") { text += "'"; advance(2); continue; }
                    advance();
                    break;
                }
                text += source[i];
                advance();
            }
            // NAME LITERALLY '/*', where LITERALLY may be a macro too.
            const [name, word] = tokens.slice(-2);
            if (controls && name?.kind === "ident" && (word?.kind === "ident" || word?.keyword === "LITERALLY") && opensComment(text)) {
                controls.openers.add(name.text);
            }
            tokens.push({ kind: "string", text, pos: start });
            continue;
        }

        const two = source.slice(i, i + 2);
        if (two === ":=" || two === "<>" || two === "<=" || two === ">=") {
            advance(2);
            tokens.push({ kind: "punct", text: two, pos: start });
            continue;
        }

        advance();
        tokens.push({ kind: "punct", text: c, pos: start });
    }

    const open = branches.at(-1);
    if (open) throw new ControlError(`$IF without $ENDIF`, open.pos);
    tokens.push({ kind: "eof", text: "", pos: here() });
    return tokens;
}

function isAlpha(c: string): boolean {
    return (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || c === "_";
}
function isDigit(c: string): boolean { return c >= "0" && c <= "9"; }
function isHexDigit(c: string): boolean {
    return isDigit(c) || (c >= "A" && c <= "F") || (c >= "a" && c <= "f");
}
function isIdent(c: string): boolean { return isAlpha(c) || isDigit(c) || c === "$"; }

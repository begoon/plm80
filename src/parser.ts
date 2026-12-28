import { where, type Keyword, type Pos, type Token } from "./token.ts";
import { nodes } from "./ast.ts";
import type {
    BinOp, Decl, Expr, GotoStmt, IterStmt, Item, Linkage, LValue, Member, MemberRef, PlmType, Proc, Program, Stmt,
} from "./ast.ts";

export class ParseError extends Error {
    constructor(message: string, readonly pos: Pos) {
        super(`${where(pos)}: ${message}`);
    }
}

export function parse(tokens: Token[]): Program {
    const p = new Parser(tokens);
    return p.program();
}

class Parser {
    private i = 0;
    private label: string | undefined;      // the one just read, if any
    constructor(private readonly toks: Token[]) {}

    private peek(offset = 0): Token {
        return this.toks[this.i + offset] ?? this.toks[this.toks.length - 1]!;
    }
    private at(): Token { return this.peek(); }
    private eof(): boolean { return this.at().kind === "eof"; }

    private isKw(kw: Keyword, offset = 0): boolean {
        const t = this.peek(offset);
        return t.kind === "kw" && t.keyword === kw;
    }
    private isPunct(s: string, offset = 0): boolean {
        const t = this.peek(offset);
        return t.kind === "punct" && t.text === s;
    }

    private eatKw(kw: Keyword): Token {
        const t = this.at();
        if (!this.isKw(kw)) throw new ParseError(`expected ${kw}, got '${t.text}'`, t.pos);
        this.i++;
        return t;
    }
    private eatPunct(s: string): Token {
        const t = this.at();
        if (!this.isPunct(s)) throw new ParseError(`expected '${s}', got '${t.text}'`, t.pos);
        this.i++;
        return t;
    }
    // Intel's PL/M-80 has no WORD type, and its built-in functions are not
    // reserved, so programs use them as names.
    private isName(t: Token): boolean {
        return t.kind === "ident" || (t.kind === "kw" && (t.text === "WORD" || this.isBuiltin(t.text)));
    }
    private eatIdent(): Token {
        const t = this.at();
        if (!this.isName(t)) throw new ParseError(`expected identifier, got '${t.text}'`, t.pos);
        this.i++;
        return t;
    }

    private numValue(t: Token): number {
        const v = t.value;
        if (v === undefined || Number.isNaN(v)) throw new ParseError(`malformed number '${t.text}'`, t.pos);
        if (v > 0xffff) throw new ParseError(`number '${t.text}' does not fit in 16 bits`, t.pos);
        return v;
    }

    program(): Program {
        const pos = this.at().pos;
        const items: Item[] = [];
        let origin: number | undefined;
        while (!this.eof() && !this.atEndMark()) {
            const t = this.at();
            if (t.kind === "number" && this.isPunct(":", 1)) {
                if (origin !== undefined || items.some((it) => it.kind !== "decl")) {
                    throw new ParseError(`the origin '${t.text}:' must come before the first procedure and statement`, t.pos);
                }
                origin = this.numValue(t);
                this.i += 2;
            } else this.collectItem(items);
        }
        return { kind: "program", items: moduleBody(items), pos, ...(origin !== undefined ? { origin } : {}) };
    }

    // EOF closes a program, unless it is the name of something.
    private atEndMark(): boolean {
        const next = this.peek(1);
        return this.at().kind === "ident" && this.at().text === "EOF" &&
            !(next.kind === "punct" && [":", "=", ",", "(", "."].includes(next.text));
    }

    private collectItem(out: Item[]): void {
        if (this.isKw("DECLARE")) { this.declarations(out); return; }
        if (this.peek().kind === "ident" && this.isPunct(":", 1) && this.isKw("PROCEDURE", 2)) {
            out.push(this.procedure());
            return;
        }
        out.push(this.statement());
    }

    private procedure(): Proc {
        const nameTok = this.eatIdent();
        this.eatPunct(":");
        const procKw = this.eatKw("PROCEDURE");
        const params: string[] = [];
        if (this.isPunct("(")) {
            this.eatPunct("(");
            if (!this.isPunct(")")) {
                params.push(this.eatIdent().text);
                while (this.isPunct(",")) {
                    this.eatPunct(",");
                    params.push(this.eatIdent().text);
                }
            }
            this.eatPunct(")");
        }
        let returnType: Proc["returnType"];
        if (this.isKw("BYTE")) { this.eatKw("BYTE"); returnType = "byte"; }
        else if (this.isKw("WORD")) { this.eatKw("WORD"); returnType = "word"; }
        else if (this.isKw("ADDRESS")) { this.eatKw("ADDRESS"); returnType = "address"; }
        let at: number | undefined;
        let regs: import("./ast.ts").ParamReg[] | undefined;
        let interrupt: number | undefined;
        let reentrant = false;
        let linkage: Linkage | undefined;
        while (this.isKw("AT") || this.isKw("REGS") || this.isKw("INTERRUPT") || this.isKw("REENTRANT") || this.atLinkage()) {
            if (this.atLinkage()) linkage = this.linkage(linkage);
            else if (this.isKw("REENTRANT")) {
                this.eatKw("REENTRANT");
                reentrant = true;
            } else if (this.isKw("INTERRUPT")) {
                const kw = this.eatKw("INTERRUPT");
                if (interrupt !== undefined) throw new ParseError(`duplicate INTERRUPT`, kw.pos);
                const t = this.at();
                if (t.kind !== "number") throw new ParseError(`expected an interrupt number, 0 to 7`, t.pos);
                this.i++;
                interrupt = this.numValue(t);
                if (interrupt > 7) throw new ParseError(`interrupt number must be 0 to 7, got ${interrupt}`, t.pos);
            } else if (this.isKw("AT")) {
                if (at !== undefined) throw new ParseError(`duplicate AT`, this.at().pos);
                this.eatKw("AT");
                at = this.parseAtAddress();
            } else {
                if (regs !== undefined) throw new ParseError(`duplicate REGS`, this.at().pos);
                this.eatKw("REGS");
                regs = this.parseRegList(procKw.pos);
            }
        }
        this.eatPunct(";");

        const body: Item[] = [];
        while (!this.isKw("END")) {
            if (this.eof()) throw new ParseError(`unterminated PROCEDURE ${nameTok.text}`, procKw.pos);
            this.collectItem(body);
        }
        this.eatKw("END");
        if (this.peek().kind === "ident") {
            const endName = this.eatIdent();
            if (endName.text !== nameTok.text) {
                throw new ParseError(`END ${endName.text} does not match PROCEDURE ${nameTok.text}`, endName.pos);
            }
        }
        this.eatPunct(";");
        const external = linkage === "external";
        if (at !== undefined || external) {
            for (const item of body) {
                if (item.kind !== "decl") {
                    throw new ParseError(
                        `PROCEDURE ${nameTok.text} ${external ? "EXTERNAL" : "AT(...)"} must have no statements; body may only DECLARE its parameters`,
                        item.pos,
                    );
                }
            }
        }
        if (regs !== undefined && at === undefined && !external) {
            throw new ParseError(`REGS requires AT(...) or EXTERNAL on procedure ${nameTok.text}`, nameTok.pos);
        }
        if (regs !== undefined && regs.length !== params.length) {
            throw new ParseError(
                `REGS has ${regs.length} registers but procedure ${nameTok.text} has ${params.length} parameters`,
                nameTok.pos,
            );
        }
        if (interrupt !== undefined && (params.length > 0 || returnType || at !== undefined)) {
            throw new ParseError(`INTERRUPT procedure ${nameTok.text} cannot have parameters, a type, AT or REGS`, nameTok.pos);
        }
        if (reentrant && (interrupt !== undefined || at !== undefined)) {
            throw new ParseError(`REENTRANT cannot be combined with INTERRUPT or AT on procedure ${nameTok.text}`, nameTok.pos);
        }
        if (external && (interrupt !== undefined || reentrant || at !== undefined)) {
            throw new ParseError(`EXTERNAL cannot be combined with INTERRUPT, REENTRANT or AT on procedure ${nameTok.text}`, nameTok.pos);
        }
        const proc: Proc = {
            kind: "proc",
            name: nameTok.text,
            params,
            body,
            pos: nameTok.pos,
        };
        if (returnType) proc.returnType = returnType;
        if (at !== undefined) proc.at = at;
        if (regs !== undefined) proc.regs = regs;
        if (interrupt !== undefined) proc.interrupt = interrupt;
        if (reentrant) proc.reentrant = true;
        if (linkage) proc.linkage = linkage;
        return proc;
    }

    private atLinkage(): boolean { return this.isKw("PUBLIC") || this.isKw("EXTERNAL"); }

    // PUBLIC or EXTERNAL, if one is here; `before` is what was read earlier.
    private linkage(before?: Linkage): Linkage | undefined {
        if (!this.atLinkage()) return before;
        const t = this.at();
        if (before) throw new ParseError(`PUBLIC or EXTERNAL given twice`, t.pos);
        this.i++;
        return t.text === "PUBLIC" ? "public" : "external";
    }

    private declarations(out: Item[]): void {
        const kw = this.eatKw("DECLARE");
        this.declaration(out, kw);
        while (this.isPunct(",")) { this.eatPunct(","); this.declaration(out, kw); }
        this.eatPunct(";");
    }

    // NAME or NAME BASED POINTER or NAME BASED STRUCTURE.MEMBER
    private declaredName(): { name: string; based?: string; basedMember?: string; pos: Pos } {
        const { text, pos } = this.eatIdent();
        if (!this.isKw("BASED")) return { name: text, pos };
        this.eatKw("BASED");
        const based = this.eatIdent().text;
        if (!this.isPunct(".")) return { name: text, based, pos };
        this.eatPunct(".");
        return { name: text, based, basedMember: this.eatIdent().text, pos };
    }

    // One element of a DECLARE: a name, or a list of them, and its attributes.
    private declaration(out: Item[], kw: Token): void {
        const names: ReturnType<Parser["declaredName"]>[] = [];
        if (this.isPunct("(")) {
            this.eatPunct("(");
            names.push(this.declaredName());
            while (this.isPunct(",")) { this.eatPunct(","); names.push(this.declaredName()); }
            this.eatPunct(")");
        } else names.push(this.declaredName());
        // Labels need no declaration, unless other files have to do with them.
        if (this.isKw("LABEL")) {
            this.eatKw("LABEL");
            const linkage = this.linkage();
            if (linkage) for (const n of names) out.push({ kind: "label", name: n.name, linkage, pos: n.pos });
            return;
        }
        // (*) takes the size from the values; so does DATA without a type.
        const open = this.isPunct("(") && this.isPunct("*", 1) && this.isPunct(")", 2);
        if (open) this.i += 3;
        const size = open ? OPEN_SIZE : this.dimension();
        let type: PlmType = this.isKw("DATA") ? { kind: "array", element: "byte", size: size ?? OPEN_SIZE } : this.typeSpec(size);
        if (names.some((n) => n.based !== undefined) && (this.isKw("AT") || this.isKw("INITIAL") || this.isKw("DATA"))) {
            throw new ParseError(`BASED cannot combine with ${this.at().text}`, this.at().pos);
        }
        let initial: Expr[] | undefined;
        let at: Expr | undefined;
        let linkage = this.linkage();
        if (this.isKw("AT")) {
            const { pos } = this.eatKw("AT");
            at = this.isPunct("(") ? this.parenExpr() : { kind: "num", value: this.parseAtAddress(), pos };
            linkage = this.linkage(linkage);
        }
        const data = this.isKw("DATA");
        if (data || this.isKw("INITIAL")) {
            const word = this.at().text;
            if (at !== undefined) throw new ParseError(`${word} cannot combine with AT`, kw.pos);
            this.i++;
            initial = this.constantList();
            if (type.kind === "array" && type.size === OPEN_SIZE) {
                const bytes = type.element === "byte";
                type = { ...type, size: initial.reduce((n, e) => n + (bytes && e.kind === "str" ? e.value.length : 1), 0) };
            }
            // Several names take one value each, in order.
            if (names.length > 1 && (type.kind === "array" || type.kind === "struct" || initial.some((e) => e.kind === "str" && e.value.length > 1))) {
                throw new ParseError(`${word} with several names is only for scalars; declare names separately`, kw.pos);
            }
            const room = type.kind === "array" || type.kind === "struct" ? Infinity : names.length;
            if (initial.length > room) throw new ParseError(`too many ${word} values: ${initial.length} for ${room}`, kw.pos);
            linkage = this.linkage(linkage);
        }
        if (linkage === "external" && (at !== undefined || initial || names.some((n) => n.based !== undefined))) {
            throw new ParseError(`EXTERNAL cannot be combined with AT, INITIAL, DATA or BASED`, kw.pos);
        }
        if ((type.kind === "array" && type.size === OPEN_SIZE) || (type.kind === "struct" && type.count === OPEN_SIZE)) {
            throw new ParseError(`(*) needs INITIAL or DATA values to count, and a type that is not a STRUCTURE`, kw.pos);
        }

        for (const [i, n] of names.entries()) {
            const base: Decl = { kind: "decl", name: n.name, type, pos: n.pos };
            const values = names.length > 1 ? initial?.slice(i, i + 1) : initial;
            if (values && values.length > 0) base.initial = values;
            if (data) base.data = true;
            if (linkage) base.linkage = linkage;
            // Several names at one address follow each other.
            if (at !== undefined) {
                base.at = i === 0 ? at : { kind: "bin", op: "+", lhs: at, rhs: { kind: "num", value: i * bytesOf(type), pos: n.pos }, pos: n.pos };
            }
            if (n.based !== undefined) base.based = n.based;
            if (n.basedMember !== undefined) base.basedMember = n.basedMember;
            out.push(base);
        }
    }

    // (value, 'text', ...): a string on its own stands for all its characters.
    private constantList(): Expr[] {
        const values: Expr[] = [];
        do {
            this.eatPunct(values.length === 0 ? "(" : ",");
            if (values.length > 0 && this.isPunct(")")) break;      // .(1, 2,) is accepted
            const t = this.at();
            if (t.kind === "string" && (this.isPunct(",", 1) || this.isPunct(")", 1))) {
                this.i++;
                values.push({ kind: "str", value: t.text, pos: t.pos });
            } else values.push(this.expression());
        } while (this.isPunct(","));
        this.eatPunct(")");
        return values;
    }

    private isBuiltin(name: string): boolean {
        return name === "LOW" || name === "HIGH" ||
            name === "SHR" || name === "SHL" ||
            name === "ROR" || name === "ROL";
    }

    private parseRegList(errPos: Pos): import("./ast.ts").ParamReg[] {
        this.eatPunct("(");
        const regs: import("./ast.ts").ParamReg[] = [];
        regs.push(this.parseReg(errPos));
        while (this.isPunct(",")) { this.eatPunct(","); regs.push(this.parseReg(errPos)); }
        this.eatPunct(")");
        return regs;
    }

    private parseReg(errPos: Pos): import("./ast.ts").ParamReg {
        const t = this.at();
        if (t.kind !== "ident") throw new ParseError(`expected register name`, t.pos);
        const name = t.text;
        const valid = ["A", "B", "C", "D", "E", "H", "L", "BC", "DE", "HL"];
        if (!valid.includes(name)) throw new ParseError(`'${name}' is not a valid register`, t.pos);
        this.i++;
        return name as import("./ast.ts").ParamReg;
    }

    private parseAtAddress(): number {
        let hadParen = false;
        if (this.isPunct("(")) { this.eatPunct("("); hadParen = true; }
        const t = this.at();
        if (t.kind !== "number") throw new ParseError(`AT address must be a numeric literal`, t.pos);
        this.i++;
        if (hadParen) this.eatPunct(")");
        return this.numValue(t);
    }

    // "(n)" after a name or a type, if present.
    private dimension(): number | undefined {
        if (!this.isPunct("(")) return undefined;
        this.eatPunct("(");
        const size = this.at();
        if (size.kind !== "number") throw new ParseError(`array size must be a numeric literal`, size.pos);
        this.i++;
        this.eatPunct(")");
        return this.numValue(size);
    }

    // The size may come before the type, as in Intel PL/M (`BUF(16) BYTE`),
    // or after it (`BUF BYTE(16)`).
    private typeSpec(before: number | undefined): PlmType {
        const t = this.at();
        const size = (): number | undefined => {
            const at = this.at().pos, after = this.dimension();
            if (after !== undefined && before !== undefined) throw new ParseError(`array size given twice`, at);
            return after ?? before;
        };
        if (this.isKw("STRUCTURE")) {
            this.eatKw("STRUCTURE");
            const { members, stride } = this.structMembers();
            const count = size();
            return { kind: "struct", members, stride, ...(count !== undefined ? { count } : {}) };
        }
        let element: "byte" | "word" | "address";
        if (this.isKw("BYTE")) element = "byte";
        else if (this.isKw("WORD")) element = "word";
        else if (this.isKw("ADDRESS")) element = "address";
        else throw new ParseError(`expected BYTE/WORD/ADDRESS/STRUCTURE, got '${t.text}'`, t.pos);
        this.i++;
        const n = size();
        return n === undefined ? { kind: element } : { kind: "array", element, size: n };
    }

    private structMembers(): { members: Member[]; stride: number } {
        const members: Member[] = [];
        let stride = 0;
        this.eatPunct("(");
        do {
            if (members.length > 0) this.eatPunct(",");
            const names: Token[] = [];
            if (this.isPunct("(")) {
                this.eatPunct("(");
                names.push(this.eatIdent());
                while (this.isPunct(",")) { this.eatPunct(","); names.push(this.eatIdent()); }
                this.eatPunct(")");
            } else names.push(this.eatIdent());
            const at = this.at().pos;
            const type = this.typeSpec(this.dimension());
            if (type.kind === "struct") throw new ParseError(`a STRUCTURE cannot contain another STRUCTURE`, at);
            for (const n of names) {
                if (members.some((m) => m.name === n.text)) throw new ParseError(`duplicate member '${n.text}'`, n.pos);
                members.push({ name: n.text, type, offset: stride });
                const element = type.kind === "array" ? type.element : type.kind;
                stride += (element === "byte" ? 1 : 2) * (type.kind === "array" ? type.size : 1);
            }
        } while (this.isPunct(","));
        this.eatPunct(")");
        return { members, stride };
    }

    private statement(): Stmt {
        const t = this.at();
        const label = this.label;
        this.label = undefined;

        if (t.kind === "ident" && this.isPunct(":", 1) && !this.isKw("PROCEDURE", 2)) {
            this.i++;
            this.eatPunct(":");
            this.label = t.text;
            return { kind: "label", name: t.text, pos: t.pos };
        }

        if (this.isKw("IF")) return this.ifStmt();
        if (this.isKw("DO")) return this.doStmt(label);
        if (this.isKw("CALL")) return this.callStmt();
        if (this.isKw("RETURN")) return this.returnStmt();
        if (this.isKw("GO") || this.isKw("GOTO")) return this.gotoStmt();
        for (const [kw, op] of [["ENABLE", "enable"], ["DISABLE", "disable"], ["HALT", "halt"]] as const) {
            if (!this.isKw(kw)) continue;
            this.eatKw(kw);
            this.eatPunct(";");
            return { kind: "cpu", op, pos: t.pos };
        }
        if (this.isPunct(";")) { this.i++; return { kind: "null", pos: t.pos }; }

        return this.assignStmt();
    }

    // One statement after THEN, ELSE or in a DO CASE.  Labels in front belong to
    // it, so they are kept together in a DO.
    private branch(): Stmt {
        const { pos } = this.at(), body: Stmt[] = [];
        do body.push(this.statement()); while (body.at(-1)!.kind === "label");
        return body.length === 1 ? body[0]! : { kind: "do", body, pos };
    }

    private ifStmt(): Stmt {
        const kw = this.eatKw("IF");
        const cond = this.expression();
        this.eatKw("THEN");
        const then = this.branch();
        let elseS: Stmt | undefined;
        if (this.isKw("ELSE")) { this.eatKw("ELSE"); elseS = this.branch(); }
        return { kind: "if", cond, then, ...(elseS ? { else: elseS } : {}), pos: kw.pos };
    }

    // `label` is the name in front, which END may repeat.
    private doStmt(label: string | undefined): Stmt {
        const kw = this.eatKw("DO");
        if (this.isKw("WHILE")) {
            this.eatKw("WHILE");
            const cond = this.expression();
            this.eatPunct(";");
            const body = this.doBody(kw.pos, label);
            return { kind: "while", cond, body, pos: kw.pos };
        }
        if (this.isKw("CASE")) {
            this.eatKw("CASE");
            const selector = this.expression();
            this.eatPunct(";");
            const cases: Stmt[] = [];
            while (!this.isKw("END")) {
                if (this.eof()) throw new ParseError(`unterminated DO CASE`, kw.pos);
                cases.push(this.branch());
            }
            this.endDo(label);
            return { kind: "case", selector, cases, pos: kw.pos };
        }
        if (this.peek().kind === "ident" && this.isPunct("=", 1)) {
            const varTok = this.eatIdent();
            this.eatPunct("=");
            const from = this.expression();
            this.eatKw("TO");
            const to = this.expression();
            let step: Expr | undefined;
            if (this.isKw("BY")) { this.eatKw("BY"); step = this.expression(); }
            this.eatPunct(";");
            const body = this.doBody(kw.pos, label);
            const s: IterStmt = { kind: "iter", var: varTok.text, from, to, body, pos: kw.pos };
            if (step) s.step = step;
            return s;
        }
        this.eatPunct(";");
        const body = this.doBody(kw.pos, label);
        return { kind: "do", body, pos: kw.pos };
    }

    private endDo(label: string | undefined): void {
        this.eatKw("END");
        const t = this.at();
        if (t.kind === "ident") {
            this.i++;
            if (t.text !== label) throw new ParseError(`END ${t.text} does not match ${label ? `${label}: DO` : "a DO without a label"}`, t.pos);
        }
        this.eatPunct(";");
    }

    private doBody(startPos: Pos, label: string | undefined): Item[] {
        const body: Item[] = [];
        while (!this.isKw("END")) {
            if (this.eof()) throw new ParseError(`unterminated DO`, startPos);
            this.collectItem(body);
        }
        this.endDo(label);
        return body;
    }

    private callStmt(): Stmt {
        const kw = this.eatKw("CALL");
        const name = this.eatIdent();
        const args: Expr[] = [];
        if (this.isPunct("(")) {
            this.eatPunct("(");
            if (!this.isPunct(")")) {
                args.push(this.expression());
                while (this.isPunct(",")) { this.eatPunct(","); args.push(this.expression()); }
            }
            this.eatPunct(")");
        }
        this.eatPunct(";");
        return { kind: "call", name: name.text, args, pos: kw.pos };
    }

    private returnStmt(): Stmt {
        const kw = this.eatKw("RETURN");
        let value: Expr | undefined;
        if (!this.isPunct(";")) value = this.expression();
        this.eatPunct(";");
        return { kind: "return", ...(value ? { value } : {}), pos: kw.pos };
    }

    private gotoStmt(): Stmt {
        const kw = this.at();
        if (this.isKw("GO")) { this.eatKw("GO"); this.eatKw("TO"); }
        else this.eatKw("GOTO");
        const to = this.at();
        const address = to.kind === "number" ? this.numValue(to) : undefined;
        if (address === undefined) this.eatIdent();
        else this.i++;
        this.eatPunct(";");
        return { kind: "goto", label: to.text, pos: kw.pos, ...(address !== undefined ? { address } : {}) };
    }

    private assignStmt(): Stmt {
        const first = this.lvalue();
        const targets: LValue[] = [first];
        while (this.isPunct(",")) {
            this.eatPunct(",");
            targets.push(this.lvalue());
        }
        const eq = this.eatPunct("=");
        const value = this.expression();
        this.eatPunct(";");
        return { kind: "assign", targets, value, pos: eq.pos };
    }

    private lvalue(): LValue {
        const name = this.eatIdent();
        const index = this.isPunct("(") ? this.parenExpr() : undefined;
        if (this.isPunct(".")) return this.memberRef(name, index);
        if (index) return { kind: "index", name: name.text, index, pos: name.pos };
        return { kind: "ref", name: name.text, pos: name.pos };
    }

    private parenExpr(): Expr {
        this.eatPunct("(");
        const e = this.expression();
        this.eatPunct(")");
        return e;
    }

    // The part after NAME or NAME(index), starting at the dot.
    private memberRef(name: Token, index: Expr | undefined): MemberRef {
        this.eatPunct(".");
        const member = this.eatIdent().text;
        const memberIndex = this.isPunct("(") ? this.parenExpr() : undefined;
        return {
            kind: "member", name: name.text, member, pos: name.pos,
            ...(index ? { index } : {}), ...(memberIndex ? { memberIndex } : {}),
        };
    }

    expression(): Expr {
        const e = this.orExpr();
        if (!this.isPunct(":=")) return e;
        const { pos } = this.eatPunct(":=");
        return { kind: "embed", target: this.asTarget(e, pos), value: this.expression(), pos };
    }

    // An expression that turned out to be the left side of an assignment.
    private asTarget(e: Expr, pos: Pos): LValue {
        if (e.kind === "ref" || e.kind === "index" || e.kind === "member") return e;
        if (e.kind === "call" && e.args.length === 1) return { kind: "index", name: e.name, index: e.args[0]!, pos: e.pos };
        throw new ParseError(`expected a variable before ':='`, pos);
    }

    // A string of one or two characters is a number, the first in the high byte.
    private charValue(t: Token): Expr {
        if (t.text.length === 0 || t.text.length > 2) return { kind: "str", value: t.text, pos: t.pos };
        const codes = [...t.text].map((c) => c.charCodeAt(0));
        if (codes.some((c) => c > 0xff)) throw new ParseError(`'${t.text}' has no 8-bit character code`, t.pos);
        return { kind: "num", value: codes.reduce((n, c) => n << 8 | c), pos: t.pos };
    }

    private orExpr(): Expr {
        let lhs = this.andExpr();
        while (this.isKw("OR") || this.isKw("XOR")) {
            const op = (this.at().keyword as "OR" | "XOR");
            const pos = this.at().pos;
            this.i++;
            const rhs = this.andExpr();
            lhs = { kind: "bin", op, lhs, rhs, pos };
        }
        return lhs;
    }

    private andExpr(): Expr {
        let lhs = this.notExpr();
        while (this.isKw("AND")) {
            const pos = this.at().pos;
            this.i++;
            const rhs = this.notExpr();
            lhs = { kind: "bin", op: "AND", lhs, rhs, pos };
        }
        return lhs;
    }

    private notExpr(): Expr {
        if (this.isKw("NOT")) {
            const pos = this.at().pos;
            this.i++;
            const arg = this.notExpr();
            return { kind: "un", op: "NOT", arg, pos };
        }
        return this.relExpr();
    }

    private relExpr(): Expr {
        const lhs = this.addExpr();
        const relOps: Record<string, BinOp> = { "=": "=", "<>": "<>", "<": "<", ">": ">", "<=": "<=", ">=": ">=" };
        const t = this.at();
        if (t.kind === "punct" && t.text in relOps) {
            const op = relOps[t.text]!;
            const pos = t.pos;
            this.i++;
            const rhs = this.addExpr();
            return { kind: "bin", op, lhs, rhs, pos };
        }
        return lhs;
    }

    private addExpr(): Expr {
        let lhs = this.mulExpr();
        while (this.isPunct("+") || this.isPunct("-") || this.isKw("PLUS") || this.isKw("MINUS")) {
            const op = (this.at().text as "+" | "-" | "PLUS" | "MINUS");
            const pos = this.at().pos;
            this.i++;
            const rhs = this.mulExpr();
            lhs = { kind: "bin", op, lhs, rhs, pos };
        }
        return lhs;
    }

    private mulExpr(): Expr {
        let lhs = this.unaryExpr();
        while (this.isPunct("*") || this.isPunct("/") || this.isKw("MOD")) {
            const op: BinOp = this.isKw("MOD") ? "MOD" : (this.at().text as "*" | "/");
            const pos = this.at().pos;
            this.i++;
            const rhs = this.unaryExpr();
            lhs = { kind: "bin", op, lhs, rhs, pos };
        }
        return lhs;
    }

    private unaryExpr(): Expr {
        if (this.isPunct("-")) {
            const pos = this.at().pos;
            this.i++;
            const arg = this.unaryExpr();
            return { kind: "un", op: "-", arg, pos };
        }
        if (this.isPunct("+")) {
            const pos = this.at().pos;
            this.i++;
            const arg = this.unaryExpr();
            return { kind: "un", op: "+", arg, pos };
        }
        return this.primary();
    }

    private primary(): Expr {
        const t = this.at();
        if (t.kind === "number") { this.i++; return { kind: "num", value: this.numValue(t), pos: t.pos }; }
        if (t.kind === "string") { this.i++; return this.charValue(t); }
        if (this.isPunct(".")) {
            const dot = this.at();
            this.eatPunct(".");
            if (this.isPunct("(")) return { kind: "list", values: this.constantList(), pos: dot.pos };
            const text = this.at();
            if (text.kind === "string") {
                this.i++;
                return { kind: "list", values: [{ kind: "str", value: text.text, pos: text.pos }], pos: dot.pos };
            }
            if (text.kind === "number") {
                this.i++;
                return { kind: "list", values: [{ kind: "num", value: this.numValue(text), pos: text.pos }], pos: dot.pos };
            }
            const target = this.lvalue();
            return {
                kind: "addrOf", name: target.name, pos: dot.pos,
                ...(target.kind === "ref" ? {} : { target }),
            };
        }
        if (t.kind === "kw" && this.isBuiltin(t.text) && this.isPunct("(", 1)) {
            const name = t.text as import("./ast.ts").BuiltinName;
            const pos = t.pos;
            this.i++;
            this.eatPunct("(");
            const args: Expr[] = [this.expression()];
            while (this.isPunct(",")) { this.eatPunct(","); args.push(this.expression()); }
            this.eatPunct(")");
            return { kind: "builtin", name, args, pos };
        }
        if (this.isPunct("(")) {
            this.eatPunct("(");
            const e = this.expression();
            this.eatPunct(")");
            return e;
        }
        if (this.isName(t)) {
            this.i++;
            if (this.isPunct("(")) {
                this.eatPunct("(");
                const args: Expr[] = [];
                if (!this.isPunct(")")) {
                    args.push(this.expression());
                    while (this.isPunct(",")) { this.eatPunct(","); args.push(this.expression()); }
                }
                this.eatPunct(")");
                if (this.isPunct(".")) {
                    if (args.length !== 1) throw new ParseError(`'${t.text}' requires a single index`, t.pos);
                    return this.memberRef(t, args[0]);
                }
                return { kind: "call", name: t.text, args, pos: t.pos };
            }
            if (this.isPunct(".")) return this.memberRef(t, undefined);
            return { kind: "ref", name: t.text, pos: t.pos };
        }
        throw new ParseError(`unexpected '${t.text}'`, t.pos);
    }
}

// Stands for the size (*) until the values are counted.
const OPEN_SIZE = -1;

function bytesOf(t: PlmType): number {
    if (t.kind === "struct") return t.stride * (t.count ?? 1);
    if (t.kind === "array") return t.size * (t.element === "byte" ? 1 : 2);
    return t.kind === "byte" ? 1 : 2;
}

// An Intel module is one big block, NAME: DO; ... END NAME; - unless something
// jumps to NAME, which makes it a loop.
function moduleBody(items: Item[]): Item[] {
    const [name, block] = items;
    if (items.length !== 2 || name?.kind !== "label" || block?.kind !== "do") return items;
    for (const n of nodes(block)) if (n.kind === "goto" && (n as GotoStmt).label === name.name) return items;
    return block.body;
}

import type { Pos } from "./token.ts";

export type PlmType =
    | { kind: "byte" }
    | { kind: "word" }
    | { kind: "address" }
    | { kind: "array"; element: "byte" | "word" | "address"; size: number }
    // `count` is present for an array of structures.
    | { kind: "struct"; members: Member[]; stride: number; count?: number };

export type Member = {
    name: string;
    type: Exclude<PlmType, { kind: "struct" }>;
    offset: number;
};

export type Program = {
    kind: "program";
    items: Item[];
    origin?: number;
    links?: Links;      // set for a program of several files
    pos: Pos;
};
// EXTERNAL declarations and the PUBLIC ones they stand for.  `closed`: nothing
// is left to be defined outside.  `overlays`: the AT (.NAME) given to variables
// declared differently, and the PUBLIC variable each means.
export type Links = { publicOf: Map<Item, Item>; overlays: Map<Expr, Decl>; closed: boolean };
export type Item = Decl | Proc | Stmt;

// Meant for other files, or defined in one.
export type Linkage = "public" | "external";

export type Decl = {
    kind: "decl";
    name: string;
    type: PlmType;
    initial?: Expr[];
    data?: boolean;     // DATA: the initial values are constants
    at?: Expr;
    based?: string;     // name of the pointer variable
    basedMember?: string;   // the pointer is this member of it
    linkage?: Linkage;
    pos: Pos;
};

export type Proc = {
    kind: "proc";
    name: string;
    params: string[];
    returnType?: "byte" | "word" | "address";
    body: Item[];
    at?: number;
    regs?: ParamReg[];
    reentrant?: boolean;    // may be called while it is already running
    interrupt?: number;     // 0..7: runs when this interrupt arrives
    linkage?: Linkage;
    pos: Pos;
};

export type ParamReg =
    | "A" | "B" | "C" | "D" | "E" | "H" | "L"
    | "BC" | "DE" | "HL";

export type Stmt =
    | AssignStmt
    | IfStmt
    | DoStmt
    | WhileStmt
    | IterStmt
    | CaseStmt
    | CallStmt
    | ReturnStmt
    | GotoStmt
    | LabelStmt
    | CpuStmt
    | NullStmt;

export type AssignStmt = { kind: "assign"; targets: LValue[]; value: Expr; pos: Pos };
export type IfStmt = { kind: "if"; cond: Expr; then: Stmt; else?: Stmt; pos: Pos };
// `module`: one file of several, see link.ts.
export type DoStmt = { kind: "do"; body: Item[]; module?: boolean; pos: Pos };
export type WhileStmt = { kind: "while"; cond: Expr; body: Item[]; pos: Pos };
export type IterStmt = {
    kind: "iter";
    var: string;
    from: Expr;
    to: Expr;
    step?: Expr;
    body: Item[];
    pos: Pos;
};
export type CaseStmt = { kind: "case"; selector: Expr; cases: Stmt[]; pos: Pos };
export type CallStmt = { kind: "call"; name: string; args: Expr[]; pos: Pos };
export type ReturnStmt = { kind: "return"; value?: Expr; pos: Pos };
// GO TO a label, or an absolute address, which leaves the program.  The name
// may also be that of a variable holding such an address.
export type GotoStmt = { kind: "goto"; label: string; address?: number; pos: Pos };
// With `linkage` it is not a place in the program but DECLARE ... LABEL PUBLIC or EXTERNAL.
export type LabelStmt = { kind: "label"; name: string; linkage?: Linkage; pos: Pos };
export type CpuStmt = { kind: "cpu"; op: "enable" | "disable" | "halt"; pos: Pos };
export type NullStmt = { kind: "null"; pos: Pos };

export type LValue =
    | { kind: "ref"; name: string; pos: Pos }
    | { kind: "index"; name: string; index: Expr; pos: Pos }
    | MemberRef;

// NAME.MEMBER, NAME(index).MEMBER, NAME.MEMBER(memberIndex), ...
export type MemberRef = {
    kind: "member";
    name: string;
    index?: Expr;
    member: string;
    memberIndex?: Expr;
    pos: Pos;
};

export type Expr =
    | { kind: "num"; value: number; pos: Pos }
    | { kind: "str"; value: string; pos: Pos }
    | { kind: "ref"; name: string; pos: Pos }
    | { kind: "index"; name: string; index: Expr; pos: Pos }
    | { kind: "call"; name: string; args: Expr[]; pos: Pos }
    | { kind: "bin"; op: BinOp; lhs: Expr; rhs: Expr; pos: Pos }
    | { kind: "un"; op: UnOp; arg: Expr; pos: Pos }
    | MemberRef
    // `target` is present when more than a plain name follows the dot.
    | { kind: "addrOf"; name: string; target?: LValue; pos: Pos }
    // .(1, 'text', ...) or .'text': the address of constants kept in memory.
    | { kind: "list"; values: Expr[]; pos: Pos }
    // TARGET := value, which also is a value.
    | EmbedExpr
    | { kind: "builtin"; name: BuiltinName; args: Expr[]; pos: Pos };

export type EmbedExpr = { kind: "embed"; target: LValue; value: Expr; pos: Pos };

export type BuiltinName = "LOW" | "HIGH" | "SHR" | "SHL" | "ROR" | "ROL";

export type BinOp =
    | "+" | "-" | "PLUS" | "MINUS" | "*" | "/" | "MOD"
    | "AND" | "OR" | "XOR"
    | "=" | "<>" | "<" | ">" | "<=" | ">=";

export type UnOp = "NOT" | "-" | "+";

export type Node = { kind: string };

// Every tree node under `x`, itself included.
export function* nodes(x: unknown, enterProcs = true): Generator<Node> {
    if (typeof x !== "object" || x === null) return;
    if (!enterProcs && (x as Item).kind === "proc") return;
    if (!Array.isArray(x) && typeof (x as Stmt).kind === "string") yield x as Node;
    for (const [key, value] of Object.entries(x)) if (key !== "pos") yield* nodes(value, enterProcs);
}

// The same without the procedures declared inside, whose code runs only when called.
export function ownNodes(x: unknown): Generator<Node> { return nodes(x, false); }

// Does a call of its procedure give this variable a new life?  Not if it is
// constant, or somewhere else in memory.
export function isFrameVar(d: Decl): boolean {
    return d.at === undefined && d.based === undefined && !d.data && d.linkage !== "external";
}

// Is the code of the procedure not in this program?
export function isElsewhere(p: Proc): boolean {
    return p.at !== undefined || p.linkage === "external";
}

// A file of nothing but declarations is a library: anything in it may be used
// from elsewhere.
export function isLibrary(p: Program): boolean {
    return p.items.every((it) => it.kind === "decl" || it.kind === "proc" || (it.kind === "label" && it.linkage !== undefined) ||
        (it.kind === "do" && it.module === true));
}

import { where, type Pos } from "./token.ts";
import {
    isFrameVar, isLibrary, ownNodes, type AssignStmt, type CallStmt, type CpuStmt, type Decl, type DoStmt, type Expr, type GotoStmt, type Item, type LabelStmt, type Linkage, type Links, type LValue, type Member,
    type MemberRef, type PlmType, type Proc, type Program, type Stmt,
} from "./ast.ts";

export type ScalarKind = "byte" | "word" | "address";

export type ResolvedType =
    | { kind: "byte" }
    | { kind: "word" }
    | { kind: "address" }
    | { kind: "array"; element: ScalarKind; size: number }
    | { kind: "structure" }
    | { kind: "string"; length: number }
    | { kind: "proc"; params: ScalarKind[]; return?: ScalarKind };

export type Sym =
    | { kind: "var"; decl: Decl; storage: Storage; proc?: Proc }
    | { kind: "param"; decl: Decl; index: number; proc: Proc }
    | { kind: "proc"; proc: Proc; sig: ProcSig }
    | { kind: "label"; name: string; pos: Pos; linkage?: Linkage };

export type Storage = "global" | "local" | "absolute";

export type ProcSig = { params: ScalarKind[]; return?: ScalarKind };

export class Scope {
    private readonly table = new Map<string, Sym>();
    constructor(readonly parent: Scope | null, readonly kind: "global" | "proc" | "block") {}

    define(name: string, sym: Sym): Sym | null {
        const existing = this.table.get(name);
        if (existing) return existing;
        this.table.set(name, sym);
        return null;
    }
    symbols(): Iterable<Sym> { return this.table.values(); }
    lookupLocal(name: string): Sym | undefined { return this.table.get(name); }
    lookup(name: string): Sym | undefined {
        return this.table.get(name) ?? this.parent?.lookup(name);
    }
}

export type Resolution = {
    global: Scope;
    // Files of declarations next to the main program, each with its own names.
    modules: Map<DoStmt, Scope>;
    scopeOf: Map<Proc, Scope>;
    // What names mean, also for the procedure of a CALL, the variable of an
    // iterative DO and the target of a GO TO.
    symOf: Map<Expr | LValue | Stmt, Sym>;
    // All procedures, each before those nested in it.
    procs: Proc[];
    // Variables by the procedure they belong to, however deep in its blocks;
    // null is the main program.
    declsOf: Map<Proc | null, Decl[]>;
    // MEMORY: whatever follows the program.
    memory: Decl;
    typeOf: Map<Expr, ResolvedType>;
    sigOf: Map<Proc, ProcSig>;
    // Direct calls made by each procedure; the key null is the main program.
    calls: Map<Proc | null, Map<Proc, Pos>>;
    memberOf: Map<MemberRef, Member>;
    // The pointer behind each BASED variable.
    baseOf: Map<Decl, Sym>;
    // Where in it the pointer is, if it is a member of a structure.
    baseOffset: Map<Decl, number>;
    // Procedures that jump to an absolute address, passing their parameters on.
    leaves: Set<Proc>;
    // GO TO statements in procedures that jump into the main program, and the
    // procedures they are in.
    unwinds: Map<GotoStmt, { from: Proc; to: Proc | null }>;
    // Where a procedure keeps its stack pointer for jumps out of those nested in it.
    stackOf: Map<Proc, Decl>;
    // Procedures (null: the main program) with a CALL through an address.
    addressCalls: Set<Proc | null>;
    callsAddress: Set<CallStmt>;
    // What such a call may run: everything whose address is taken or known elsewhere.
    byAddress: Set<Proc>;
    // Are parameters passed to an unknown address, in BC and DE?
    passesByRegister: boolean;
    // Can code of another file jump into this one?
    publicLabels: boolean;
    // Is the address of a label used?  Then a jump to an address may lead there.
    labelTaken: boolean;
    // Procedures whose address is taken; they may be called from anywhere.
    addressTaken: Set<Proc>;
    // Procedures that may run inside an interrupt, and those that may run
    // outside; some are in both.
    inInterrupt: Set<Proc>;
    outsideInterrupt: Set<Proc>;
    // Uses of the predeclared CARRY, SCL, SCR, DEC, DOUBLE, INPUT, MOVE, OUTPUT, STACKPTR and TIME.
    predeclared: Map<Expr | LValue | CallStmt, Predeclared>;
    // Values of LENGTH, LAST and SIZE.
    constOf: Map<Expr, number>;
};

// These names are not reserved: a program may declare its own instead.
export type Predeclared = "CARRY" | "SCL" | "SCR" | "DEC" | "DOUBLE" | "INPUT" | "MOVE" | "OUTPUT" | "STACKPTR" | "TIME";
const PREDECLARED_CALLS = new Map<string, { name: Predeclared; args: number }>([
    ["MOVE", { name: "MOVE", args: 3 }], ["TIME", { name: "TIME", args: 1 }],
]);

export class SemaError extends Error {
    constructor(message: string, readonly pos: Pos) {
        super(`${where(pos)}: ${message}`);
    }
}

export function analyze(program: Program): Resolution {
    const memory: Decl = {
        kind: "decl", name: "MEMORY", type: { kind: "array", element: "byte", size: 0 }, pos: { line: 1, col: 1, offset: 0 },
    };
    const outermost = new Scope(null, "global");
    outermost.define("MEMORY", { kind: "var", decl: memory, storage: "global" });
    const res: Resolution = {
        global: new Scope(outermost, "global"),
        modules: new Map(),
        procs: [],
        declsOf: new Map([[null, []]]),
        memory,
        scopeOf: new Map(),
        symOf: new Map(),
        typeOf: new Map(),
        sigOf: new Map(),
        calls: new Map(),
        addressTaken: new Set(),
        inInterrupt: new Set(),
        outsideInterrupt: new Set(),
        predeclared: new Map(),
        constOf: new Map(),
        baseOf: new Map(),
        baseOffset: new Map(),
        leaves: new Set(),
        unwinds: new Map(),
        stackOf: new Map(),
        addressCalls: new Set(),
        callsAddress: new Set(),
        byAddress: new Set(),
        passesByRegister: false,
        publicLabels: false,
        labelTaken: false,
        memberOf: new Map(),
    };
    const a = new Analyzer(res, outermost, program.links);
    a.program(program);
    return res;
}

class Analyzer {
    private caller: Proc | null = null;
    // ENABLE and HALT statements, by the procedure they are in.
    private readonly enabling = new Map<Proc | null, CpuStmt>();

    // What PUBLIC declarations mean, and EXTERNAL ones waiting for that.
    private readonly publics = new Map<Item, Sym>();
    private waiting: { item: Decl | Proc | LabelStmt; scope: Scope }[] = [];

    constructor(private readonly res: Resolution, private readonly outermost: Scope, private readonly links?: Links) {}

    program(p: Program): void {
        for (const item of p.items) {
            if (item.kind !== "do" || !item.module) continue;
            const scope = new Scope(this.outermost, "global");
            this.res.modules.set(item, scope);
            for (const it of item.body) this.hoistLabels(it, scope);
            this.hoist(item.body, scope, null);
        }
        for (const item of p.items) this.hoistLabels(item, this.res.global);
        this.hoist(p.items, this.res.global, null);
        this.linkWaiting();
        this.walkItems(p.items, this.res.global, null);
        this.checkRecursion();
        // From here on canReach() follows calls through an address as well.
        if (this.res.addressCalls.size > 0) {
            for (const q of [...this.res.addressTaken, ...this.res.procs.filter((q) => q.linkage === "public")]) {
                if (q.interrupt === undefined) this.res.byAddress.add(q);
            }
        }
        this.checkReentrant();
        this.checkInterrupts(p);
    }

    // An interrupt can arrive in the middle of any procedure, and variables
    // are static, so what runs inside one must not disturb what it interrupts.
    private checkInterrupts(p: Program): void {
        const { procs } = this.res;
        const reach = (into: Set<Proc>, roots: Iterable<Proc>): void => {
            for (const root of roots) for (const q of procs) if (canReach(this.res, root, q)) into.add(q);
        };
        const { inInterrupt, outsideInterrupt } = this.res;
        const byNumber = new Map<number, Proc>();
        for (const proc of procs) {
            if (proc.interrupt === undefined) continue;
            const other = byNumber.get(proc.interrupt);
            if (other) throw new SemaError(`interrupt ${proc.interrupt} already has procedure '${other.name}'`, proc.pos);
            byNumber.set(proc.interrupt, proc);
        }
        reach(inInterrupt, byNumber.values());
        reach(outsideInterrupt, calledBy(this.res, null));
        reach(outsideInterrupt, [...this.res.addressTaken].filter((q) => q.interrupt === undefined));
        reach(outsideInterrupt, procs.filter((q) => q.linkage === "public" && q.interrupt === undefined));
        // In a file without a main program anything may be called from elsewhere.
        if (isLibrary(p)) {
            reach(outsideInterrupt, procs.filter((q) => !inInterrupt.has(q)));
        }

        for (const proc of inInterrupt) {
            const enabling = this.enabling.get(proc);
            if (enabling) {
                throw new SemaError(
                    `${enabling.op.toUpperCase()} in '${proc.name}' would let an interrupt interrupt itself; ` +
                    `interrupts are enabled again when the INTERRUPT procedure returns`,
                    enabling.pos,
                );
            }
            const own = !proc.regs && this.res.declsOf.get(proc)!.some(isFrameVar);
            if (own && !proc.reentrant && outsideInterrupt.has(proc)) {
                throw new SemaError(
                    `procedure '${proc.name}' runs both inside and outside an interrupt, which could overwrite ` +
                    `its parameters and variables in mid-call; declare it REENTRANT`,
                    proc.pos,
                );
            }
        }
    }

    private recordCall(callee: Proc, pos: Pos): void {
        if (callee.interrupt !== undefined) {
            throw new SemaError(`'${callee.name}' is an INTERRUPT procedure and cannot be called`, pos);
        }
        let edges = this.res.calls.get(this.caller);
        if (!edges) this.res.calls.set(this.caller, edges = new Map());
        if (!edges.has(callee)) edges.set(callee, pos);
    }

    // Parameters and locals are static, so a recursive call would overwrite
    // the caller's own variables unless codegen saves them (see `reenters`).
    private checkRecursion(): void {
        for (const [caller, edges] of this.res.calls) {
            if (!caller) continue;
            for (const [callee, pos] of edges) {
                if (callee.reentrant || !canReach(this.res, callee, caller)) continue;
                const how = callee === caller ? "" : ` through '${caller.name}'`;
                throw new SemaError(`procedure '${callee.name}' calls itself${how}; declare it REENTRANT`, pos);
            }
        }
    }

    // All activations of a procedure keep their variables at the same address,
    // each while it is the innermost one.  So a pointer to a variable must not
    // be handed to a further activation, where it would mean another variable.
    private checkReentrant(): void {
        const ownerOf = new Map<Decl, Proc>();
        for (const proc of this.res.procs) {
            if (!proc.reentrant) continue;
            for (const d of this.res.declsOf.get(proc)!) {
                if (d.initial && !d.data) throw new SemaError(`'${d.name}' cannot have INITIAL in REENTRANT procedure '${proc.name}'`, d.pos);
                if (isFrameVar(d)) ownerOf.set(d, proc);
            }
        }
        for (const node of this.res.procs.flatMap((p) => [...ownNodes(p.body)])) {
            if (node.kind !== "call") continue;
            const callee = this.res.symOf.get(node as CallStmt);
            const callees = callee?.kind === "proc" ? [callee.proc] : this.res.callsAddress.has(node as CallStmt) ? [...this.res.byAddress] : [];
            for (const arg of ownNodes((node as CallStmt).args)) {
                if (arg.kind !== "addrOf") continue;
                const sym = this.res.symOf.get(arg as Expr);
                const owner = sym?.kind === "var" || sym?.kind === "param" ? ownerOf.get(sym.decl) : undefined;
                if (owner && callees.some((c) => canReach(this.res, c, owner))) {
                    throw new SemaError(
                        `cannot pass the address of '${(arg as LValue).name}' to a call that runs '${owner.name}' again; use a global variable`,
                        (arg as Expr).pos,
                    );
                }
            }
        }
    }

    // An EXTERNAL declaration of what another file defines is no symbol of its
    // own; its name gets the meaning of the PUBLIC one once all are known.
    private isLinked(item: Decl | Proc | LabelStmt, scope: Scope): boolean {
        if (!this.links?.publicOf.has(item)) return false;
        this.waiting.push({ item, scope });
        return true;
    }

    private linkWaiting(): void {
        for (const { item, scope } of this.waiting) {
            const target = this.links!.publicOf.get(item)!;
            const sym = target.kind === "label" ? this.res.global.lookupLocal(target.name) : this.publics.get(target);
            if (!sym) throw new SemaError(`'${item.name}' is PUBLIC but not a label of the main program`, target.pos);
            if (scope.define(item.name, sym)) throw new SemaError(`duplicate declaration of '${item.name}'`, item.pos);
        }
        this.waiting = [];
    }

    // Declares the variables and procedures of one block.
    private hoist(items: Item[], scope: Scope, owner: Proc | null): void {
        for (const item of items) {
            if (item.kind === "proc") this.defineProc(item, scope);
            if (item.kind !== "decl" || this.isLinked(item, scope)) continue;
            this.defineVar(item, scope, item.at !== undefined ? "absolute" : owner ? "local" : "global", owner ?? undefined);
            this.res.declsOf.get(owner)!.push(item);
        }
    }

    private defineVar(d: Decl, scope: Scope, storage: Storage, proc?: Proc): void {
        const sym: Sym = proc
            ? { kind: "var", decl: d, storage, proc }
            : { kind: "var", decl: d, storage };
        const prev = scope.define(d.name, sym);
        if (prev) throw new SemaError(`duplicate declaration of '${d.name}'`, d.pos);
        this.publics.set(d, sym);
    }

    private defineLabel(s: LabelStmt, scope: Scope): void {
        const { name, pos, linkage } = s;
        if (linkage === "public") { this.res.publicLabels ||= !this.links?.closed; return; }
        if (this.isLinked(s, scope)) return;
        const existing = scope.define(name, { kind: "label", name, pos, ...(linkage ? { linkage } : {}) });
        if (existing?.kind === "label") throw new SemaError(`duplicate label '${name}'`, pos);
        if (existing) throw new SemaError(`label '${name}' conflicts with existing declaration`, pos);
    }

    // Labels belong to the enclosing procedure (or the main program), however
    // deeply they are nested in DO blocks.
    private hoistLabels(s: Item, scope: Scope): void {
        switch (s.kind) {
            case "label": this.defineLabel(s, scope); return;
            case "if":
                this.hoistLabels(s.then, scope);
                if (s.else) this.hoistLabels(s.else, scope);
                return;
            case "do": case "while": case "iter":
                if (s.kind === "do" && s.module) return;
                for (const it of s.body) this.hoistLabels(it, scope);
                return;
            case "case":
                for (const c of s.cases) this.hoistLabels(c, scope);
                return;
        }
    }

    private defineProc(proc: Proc, parent: Scope): void {
        if (this.isLinked(proc, parent)) return;
        const procScope = new Scope(parent, "proc");
        this.res.scopeOf.set(proc, procScope);
        this.res.procs.push(proc);
        const own: Decl[] = [];
        this.res.declsOf.set(proc, own);

        const paramKinds: (ScalarKind | undefined)[] = new Array(proc.params.length).fill(undefined);
        for (const item of proc.body) {
            if (item.kind !== "decl") continue;
            const idx = proc.params.indexOf(item.name);
            if (idx >= 0) {
                if (item.based !== undefined) throw new SemaError(`parameter '${item.name}' cannot be BASED`, item.pos);
                const k = scalarOf(item.type, item.pos, true);
                paramKinds[idx] = k;
            }
        }
        for (let i = 0; i < proc.params.length; i++) {
            const k = paramKinds[i];
            if (!k) throw new SemaError(`parameter '${proc.params[i]}' has no DECLARE in body of '${proc.name}'`, proc.pos);
        }

        for (const item of proc.body) {
            if (item.kind !== "decl" || this.isLinked(item, procScope)) continue;
            own.push(item);
            const idx = proc.params.indexOf(item.name);
            if (idx >= 0) {
                if (item.at !== undefined || item.initial || item.linkage) throw new SemaError(`parameter '${item.name}' cannot have AT, INITIAL, DATA, PUBLIC or EXTERNAL`, item.pos);
                const prev = procScope.define(item.name, {
                    kind: "param", decl: item, index: idx, proc,
                });
                if (prev) throw new SemaError(`duplicate parameter '${item.name}'`, item.pos);
            } else {
                this.defineVar(item, procScope, item.at !== undefined ? "absolute" : "local", proc);
            }
        }
        for (const item of proc.body) {
            this.hoistLabels(item, procScope);
            if (item.kind === "proc") this.defineProc(item, procScope);
        }

        const sig: ProcSig = proc.returnType
            ? { params: paramKinds as ScalarKind[], return: proc.returnType }
            : { params: paramKinds as ScalarKind[] };
        this.res.sigOf.set(proc, sig);

        if (proc.regs) {
            const wordRegs = new Set(["BC", "DE", "HL"]);
            const byteRegs = new Set(["A", "B", "C", "D", "E", "H", "L"]);
            const seen = new Set<string>();
            for (let i = 0; i < proc.regs.length; i++) {
                const r = proc.regs[i]!;
                for (const half of r) {
                    if (seen.has(half)) throw new SemaError(`duplicate register '${half}' in REGS for '${proc.name}'`, proc.pos);
                    seen.add(half);
                }
                const pk = paramKinds[i]!;
                if (pk === "byte") {
                    if (!byteRegs.has(r)) throw new SemaError(`register '${r}' is not valid for BYTE parameter '${proc.params[i]}'`, proc.pos);
                } else {
                    if (!wordRegs.has(r)) throw new SemaError(`register '${r}' is not valid for WORD/ADDRESS parameter '${proc.params[i]}'`, proc.pos);
                }
            }
        }

        const sym: Sym = { kind: "proc", proc, sig };
        this.publics.set(proc, sym);
        const prev = parent.define(proc.name, sym);
        if (prev) throw new SemaError(`duplicate declaration of '${proc.name}'`, proc.pos);
    }

    private resolveBase(d: Decl, scope: Scope): void {
        if (d.based === undefined) return;
        const base = scope.lookup(d.based);
        if (!base) throw new SemaError(`undefined base '${d.based}' of '${d.name}'`, d.pos);
        if (d.basedMember !== undefined) {
            const type = base.kind === "var" && base.decl.based === undefined ? base.decl.type : undefined;
            const member = type?.kind === "struct" && type.count === undefined ? type.members.find((m) => m.name === d.basedMember) : undefined;
            if (member?.type.kind !== "address" && member?.type.kind !== "word") {
                throw new SemaError(`base '${d.based}.${d.basedMember}' of '${d.name}' must be an ADDRESS member of a STRUCTURE that is not BASED or an array`, d.pos);
            }
            this.res.baseOf.set(d, base);
            this.res.baseOffset.set(d, member!.offset);
            return;
        }
        const isPointer = (base.kind === "var" || base.kind === "param") &&
            (base.decl.type.kind === "address" || base.decl.type.kind === "word") && base.decl.based === undefined;
        if (!isPointer) {
            throw new SemaError(`base '${d.based}' of '${d.name}' must be an ADDRESS variable that is not BASED itself`, d.pos);
        }
        this.res.baseOf.set(d, base);
    }

    private walkItems(items: Item[], scope: Scope, owner: Proc | null): void {
        for (const item of items) {
            if (item.kind === "decl") {
                this.resolveBase(item, scope);
                const whole = item.at && this.links?.overlays.get(item.at);
                if (whole) this.res.symOf.set(item.at!, this.publics.get(whole)!);
                else if (item.at) this.typeExpr(item.at, scope);
                for (const e of item.initial ?? []) this.typeExpr(e, scope);
            } else if (item.kind === "proc") {
                if (this.links?.publicOf.has(item)) continue;
                const { caller } = this;
                this.caller = item;
                this.walkItems(item.body, this.res.scopeOf.get(item)!, item);
                this.caller = caller;
            } else this.walkStmt(item, scope, owner);
        }
    }

    // The body of a DO.  What it declares is known only there.
    private walkBlock(items: Item[], scope: Scope, owner: Proc | null): void {
        if (items.some((it) => it.kind === "decl" || it.kind === "proc")) {
            scope = new Scope(scope, "block");
            this.hoist(items, scope, owner);
            this.linkWaiting();
        }
        this.walkItems(items, scope, owner);
    }

    private walkStmt(s: Stmt, scope: Scope, enclosingProc: Proc | null): void {
        switch (s.kind) {
            case "null": case "label": return;
            case "cpu":
                if (s.op !== "disable" && !this.enabling.has(enclosingProc)) this.enabling.set(enclosingProc, s);
                return;
            case "assign":
                this.checkAssign(s, scope);
                return;
            case "if":
                this.typeExpr(s.cond, scope);
                this.walkStmt(s.then, scope, enclosingProc);
                if (s.else) this.walkStmt(s.else, scope, enclosingProc);
                return;
            case "do":
            case "while":
                if (s.kind === "while") this.typeExpr(s.cond, scope);
                else if (s.module) { this.walkItems(s.body, this.res.modules.get(s)!, null); return; }
                this.walkBlock(s.body, scope, enclosingProc);
                return;
            case "iter": {
                const sym = scope.lookup(s.var);
                if (!sym) throw new SemaError(`undefined loop variable '${s.var}'`, s.pos);
                if (sym.kind !== "var" && sym.kind !== "param") {
                    throw new SemaError(`'${s.var}' is not assignable`, s.pos);
                }
                if (sym.decl.type.kind === "array" || sym.decl.type.kind === "struct") {
                    throw new SemaError(`loop variable '${s.var}' must be scalar`, s.pos);
                }
                if (sym.decl.based !== undefined) throw new SemaError(`loop variable '${s.var}' cannot be BASED`, s.pos);
                this.typeExpr(s.from, scope);
                this.typeExpr(s.to, scope);
                if (s.step) this.typeExpr(s.step, scope);
                this.res.symOf.set(s, sym);
                this.walkBlock(s.body, scope, enclosingProc);
                return;
            }
            case "case":
                this.typeExpr(s.selector, scope);
                for (const c of s.cases) this.walkStmt(c, scope, enclosingProc);
                return;
            case "call": {
                const sym = scope.lookup(s.name);
                const known = sym ? undefined : PREDECLARED_CALLS.get(s.name);
                if (known) {
                    this.checkArgCount(s, known.args);
                    this.res.predeclared.set(s, known.name);
                    for (const a of s.args) this.typeExpr(a, scope);
                    return;
                }
                if (!sym) throw new SemaError(`undefined procedure '${s.name}'`, s.pos);
                if (isPointer(sym)) {
                    if (s.args.length > 2) throw new SemaError(`a CALL through an address passes at most two arguments, in BC and DE`, s.pos);
                    this.res.symOf.set(s, sym);
                    this.res.callsAddress.add(s);
                    this.res.addressCalls.add(this.caller);
                    if (s.args.length > 0) this.res.passesByRegister = true;
                    for (const a of s.args) this.typeExpr(a, scope);
                    return;
                }
                if (sym.kind !== "proc") throw new SemaError(`'${s.name}' is not a procedure or an ADDRESS variable`, s.pos);
                if (sym.sig.params.length !== s.args.length) {
                    throw new SemaError(
                        `procedure '${s.name}' expects ${sym.sig.params.length} args, got ${s.args.length}`,
                        s.pos,
                    );
                }
                this.res.symOf.set(s, sym);
                this.recordCall(sym.proc, s.pos);
                for (const a of s.args) this.typeExpr(a, scope);
                return;
            }
            case "return":
                if (!enclosingProc) {
                    if (s.value) throw new SemaError(`RETURN with value outside procedure`, s.pos);
                    return;
                }
                if (s.value) {
                    this.typeExpr(s.value, scope);
                    if (!enclosingProc.returnType) {
                        throw new SemaError(`procedure '${enclosingProc.name}' is typeless; RETURN must not have a value`, s.pos);
                    }
                } else if (enclosingProc.returnType) {
                    throw new SemaError(`procedure '${enclosingProc.name}' returns ${enclosingProc.returnType}; RETURN needs a value`, s.pos);
                }
                return;
            case "goto": {
                const sym = s.address === undefined ? scope.lookup(s.label) : undefined;
                const pointer = sym !== undefined && isPointer(sym);
                if (s.address !== undefined || pointer) {
                    if (sym) this.res.symOf.set(s, sym);
                    if (enclosingProc?.interrupt !== undefined) {
                        throw new SemaError(`an INTERRUPT procedure cannot jump to an address; it would never return`, s.pos);
                    }
                    if (enclosingProc && s.address !== 0 && enclosingProc.params.length > 2) {
                        throw new SemaError(
                            `GO TO ${s.label} passes on the parameters of '${enclosingProc.name}' in BC and DE; there can be only two`, s.pos,
                        );
                    }
                    if (enclosingProc) this.res.leaves.add(enclosingProc);
                    if (pointer && enclosingProc && enclosingProc.params.length > 0) this.res.passesByRegister = true;
                    return;
                }
                if (!sym || sym.kind !== "label") {
                    throw new SemaError(`undefined label '${s.label}'`, s.pos);
                }
                // What is left on the stack goes away at the label: the main
                // program and each procedure know where their part begins.
                const own = this.ownScopes(scope).some((x) => x.lookupLocal(s.label) === sym);
                const inMain = sym.linkage === "external" || this.res.global.lookupLocal(s.label) === sym;
                if (enclosingProc && inMain) this.res.unwinds.set(s, { from: enclosingProc, to: null });
                else if (enclosingProc && !own) {
                    const to = this.ownerOfLabel(s, sym, scope);
                    this.res.unwinds.set(s, { from: enclosingProc, to });
                    if (!this.res.stackOf.has(to)) {
                        const slot: Decl = { kind: "decl", name: "RT_SP", type: { kind: "address" }, pos: s.pos };
                        this.res.stackOf.set(to, slot);
                        this.res.declsOf.get(to)!.push(slot);
                    }
                }
                this.res.symOf.set(s, sym);
                return;
            }
        }
    }

    // The procedure around `s` that has the label.  It is running whenever
    // those inside it are, except for an interrupt, which can arrive at any time.
    private ownerOfLabel(s: GotoStmt, label: Sym, scope: Scope): Proc {
        for (let x: Scope | null = scope; x; x = x.parent) {
            const owner = this.res.procs.find((p) => this.res.scopeOf.get(p) === x);
            if (!owner) continue;
            if (x.lookupLocal(s.label) === label) return owner;
            if (owner.interrupt !== undefined) {
                throw new SemaError(`GO TO '${s.label}' would leave INTERRUPT procedure '${owner.name}' for the procedure around it, which may not be running`, s.pos);
            }
        }
        throw new Error("internal: label without a procedure");
    }

    // The scopes from here out to the one of the procedure or main program.
    private ownScopes(scope: Scope): Scope[] {
        return scope.kind === "block" && scope.parent ? [scope, ...this.ownScopes(scope.parent)] : [scope];
    }

    private checkAssign(s: AssignStmt, scope: Scope): void {
        for (const t of s.targets) this.checkTarget(t, scope);
        this.typeExpr(s.value, scope);
    }

    // Resolves the left side of an assignment; null for a port.
    private checkTarget(t: LValue, scope: Scope): ScalarKind | null {
        const sym = scope.lookup(t.name);
        if (!sym && t.name === "OUTPUT" && t.kind === "index") {
            this.typeExpr(t.index, scope);
            this.res.predeclared.set(t, "OUTPUT");
            return null;
        }
        if (!sym && t.name === "STACKPTR" && t.kind === "ref") {
            this.res.predeclared.set(t, "STACKPTR");
            return "address";
        }
        if (!sym) throw new SemaError(`undefined variable '${t.name}'`, t.pos);
        if (sym.kind === "proc") throw new SemaError(`cannot assign to procedure '${t.name}'`, t.pos);
        if (sym.kind === "label") throw new SemaError(`cannot assign to label '${t.name}'`, t.pos);
        this.res.symOf.set(t, sym);
        if (t.kind === "member") {
            return this.typeMember(t, scope);
        } else if (sym.decl.type.kind === "struct") {
            throw new SemaError(`assign to a member of structure '${t.name}', not to all of it`, t.pos);
        } else if (t.kind === "index") {
            if (!hasElements(sym.decl)) {
                throw new SemaError(`'${t.name}' is not an array`, t.pos);
            }
            this.typeExpr(t.index, scope);
        }
        const { type } = sym.decl;
        return type.kind === "array" ? type.element : type.kind;
    }

    // Resolves NAME(i).MEMBER(j).  Without an index it is the first element.
    private typeMember(e: MemberRef, scope: Scope): ScalarKind {
        const sym = scope.lookup(e.name);
        if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        if (sym.kind !== "var" || sym.decl.type.kind !== "struct") {
            throw new SemaError(`'${e.name}' is not a STRUCTURE`, e.pos);
        }
        this.res.symOf.set(e, sym);
        const { members, count } = sym.decl.type;
        const member = members.find((m) => m.name === e.member);
        if (!member) throw new SemaError(`structure '${e.name}' has no member '${e.member}'`, e.pos);
        this.res.memberOf.set(e, member);
        if (count === undefined && e.index) throw new SemaError(`'${e.name}' is not an array of structures`, e.pos);
        const isArray = member.type.kind === "array";
        if (!isArray && e.memberIndex) throw new SemaError(`member '${e.member}' is not an array`, e.pos);
        if (e.index) this.typeExpr(e.index, scope);
        if (e.memberIndex) this.typeExpr(e.memberIndex, scope);
        return member.type.kind === "array" ? member.type.element : member.type.kind;
    }

    private checkArgCount(call: { name: string; args: Expr[]; pos: Pos }, n: number): void {
        if (call.args.length !== n) {
            throw new SemaError(`${call.name} takes ${n} argument${n === 1 ? "" : "s"}, got ${call.args.length}`, call.pos);
        }
    }

    // DEC(sum), INPUT(port), LENGTH(array), LAST(array) and SIZE(variable).
    private predeclaredFunction(e: Extract<Expr, { kind: "call" }>, scope: Scope): ResolvedType | null {
        if (e.name === "SCL" || e.name === "SCR") {
            this.checkArgCount(e, 2);
            for (const a of e.args) this.typeExpr(a, scope);
            this.res.predeclared.set(e, e.name);
            return { kind: this.res.typeOf.get(e.args[0]!)?.kind === "byte" ? "byte" : "word" };
        }
        if (!["DEC", "DOUBLE", "INPUT", "LENGTH", "LAST", "SIZE"].includes(e.name)) return null;
        this.checkArgCount(e, 1);
        const arg = e.args[0]!;
        if (e.name === "DOUBLE") {
            this.typeExpr(arg, scope);
            this.res.predeclared.set(e, "DOUBLE");
            return { kind: "address" };
        }
        if (e.name === "DEC" || e.name === "INPUT") {
            this.typeExpr(arg, scope);
            this.res.predeclared.set(e, e.name);
            return { kind: "byte" };
        }
        const { count, unit } = this.extent(arg, scope);
        if (e.name !== "SIZE" && count === null) throw new SemaError(`${e.name} needs an array`, arg.pos);
        const value = e.name === "SIZE" ? (count ?? 1) * unit : e.name === "LENGTH" ? count! : count! - 1;
        this.res.constOf.set(e, value);
        return { kind: value > 0xff ? "word" : "byte" };
    }

    // Number of elements (null if not an array) and bytes in each.  The
    // argument is only described, never evaluated, so it is not resolved.
    private extent(e: Expr, scope: Scope): { count: number | null; unit: number } {
        if (e.kind !== "ref" && e.kind !== "call" && e.kind !== "index" && e.kind !== "member") {
            throw new SemaError(`expected the name of a variable`, e.pos);
        }
        const sym = scope.lookup(e.name);
        if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        if (sym.kind !== "var" && sym.kind !== "param") throw new SemaError(`'${e.name}' is not a variable`, e.pos);
        if (sym.decl === this.res.memory) throw new SemaError(`the size of MEMORY is not known`, e.pos);
        const whole = extentOf(sym.decl.type);
        if (e.kind === "ref") return whole;
        if (e.kind === "member") {
            const { type } = sym.decl;
            if (type.kind !== "struct") throw new SemaError(`'${e.name}' is not a STRUCTURE`, e.pos);
            const member = type.members.find((m) => m.name === e.member);
            if (!member) throw new SemaError(`structure '${e.name}' has no member '${e.member}'`, e.pos);
            const all = extentOf(member.type);
            if (!e.memberIndex) return all;
            if (all.count === null) throw new SemaError(`member '${e.member}' is not an array`, e.pos);
            return { count: null, unit: all.unit };
        }
        if (whole.count === null) throw new SemaError(`'${e.name}' is not an array`, e.pos);
        return { count: null, unit: whole.unit };
    }

    private typeExpr(e: Expr, scope: Scope): ResolvedType {
        const cached = this.res.typeOf.get(e);
        if (cached) return cached;
        const t = this.computeType(e, scope);
        this.res.typeOf.set(e, t);
        return t;
    }

    private computeType(e: Expr, scope: Scope): ResolvedType {
        switch (e.kind) {
            case "num":
                return e.value > 0xff ? { kind: "word" } : { kind: "byte" };
            case "str":
                return { kind: "string", length: e.value.length };
            case "ref": {
                const sym = scope.lookup(e.name);
                if (!sym && e.name === "STACKPTR") {
                    this.res.predeclared.set(e, "STACKPTR");
                    return { kind: "address" };
                }
                if (!sym && e.name === "CARRY") {
                    this.res.predeclared.set(e, "CARRY");
                    return { kind: "byte" };
                }
                if (!sym && ["ZERO", "SIGN", "PARITY"].includes(e.name)) {
                    throw new SemaError(`the flag ${e.name} is not supported; test the value itself`, e.pos);
                }
                if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
                this.res.symOf.set(e, sym);
                if (sym.kind === "label") throw new SemaError(`label '${e.name}' used as value`, e.pos);
                if (sym.kind === "proc") {
                    if (sym.sig.params.length !== 0) {
                        throw new SemaError(`procedure '${e.name}' expects arguments`, e.pos);
                    }
                    if (!sym.sig.return) throw new SemaError(`typeless procedure '${e.name}' has no value`, e.pos);
                    this.recordCall(sym.proc, e.pos);
                    return { kind: sym.sig.return };
                }
                if (sym.decl.type.kind === "struct") {
                    throw new SemaError(`structure '${e.name}' has no value; name one of its members`, e.pos);
                }
                return { kind: elementOf(sym.decl.type) };     // of an array, the first element
            }
            case "member": return { kind: this.typeMember(e, scope) };
            case "index": {
                const sym = scope.lookup(e.name);
                if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
                if (sym.kind !== "var" && sym.kind !== "param") {
                    throw new SemaError(`'${e.name}' is not indexable`, e.pos);
                }
                this.res.symOf.set(e, sym);
                if (!hasElements(sym.decl)) throw new SemaError(`'${e.name}' is not an array`, e.pos);
                this.typeExpr(e.index, scope);
                return { kind: elementOf(sym.decl.type) };
            }
            case "call": {
                const sym = scope.lookup(e.name);
                const predeclared = sym ? null : this.predeclaredFunction(e, scope);
                if (predeclared) return predeclared;
                if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
                this.res.symOf.set(e, sym);
                if (sym.kind === "var" || sym.kind === "param") {
                    if (!hasElements(sym.decl)) {
                        throw new SemaError(`'${e.name}' is not indexable`, e.pos);
                    }
                    if (e.args.length !== 1) {
                        throw new SemaError(`array '${e.name}' requires a single index`, e.pos);
                    }
                    this.typeExpr(e.args[0]!, scope);
                    return { kind: elementOf(sym.decl.type) };
                }
                if (sym.kind !== "proc") {
                    throw new SemaError(`'${e.name}' is not callable`, e.pos);
                }
                if (sym.sig.params.length !== e.args.length) {
                    throw new SemaError(
                        `procedure '${e.name}' expects ${sym.sig.params.length} args, got ${e.args.length}`,
                        e.pos,
                    );
                }
                this.recordCall(sym.proc, e.pos);
                for (const a of e.args) this.typeExpr(a, scope);
                if (!sym.sig.return) throw new SemaError(`typeless procedure '${e.name}' has no value`, e.pos);
                return { kind: sym.sig.return };
            }
            case "builtin": {
                if (scope.lookup(e.name)) throw new SemaError(`'${e.name}' is declared here, so the built-in ${e.name} cannot be used`, e.pos);
                for (const a of e.args) this.typeExpr(a, scope);
                switch (e.name) {
                    case "LOW":
                    case "HIGH":
                        if (e.args.length !== 1) throw new SemaError(`${e.name} takes 1 argument`, e.pos);
                        return { kind: "byte" };
                    case "SHR": case "SHL": case "ROR": case "ROL": {
                        if (e.args.length !== 2) throw new SemaError(`${e.name} takes 2 arguments`, e.pos);
                        const valT = this.res.typeOf.get(e.args[0]!);
                        return valT?.kind === "word" || valT?.kind === "address"
                            ? { kind: "word" } : { kind: "byte" };
                    }
                }
            }
            case "addrOf": {
                const sym = scope.lookup(e.name);
                if (!sym) throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
                this.res.symOf.set(e, sym);
                if (sym.kind === "label") {
                    if (e.target) throw new SemaError(`label '${e.name}' has no elements or members`, e.pos);
                    this.res.labelTaken = true;
                    return { kind: "address" };
                }
                if (sym.kind === "proc") this.res.addressTaken.add(sym.proc);
                const t = e.target;
                if (t?.kind === "member") this.typeMember(t, scope);
                else if (t?.kind === "index") {
                    const type = sym.kind === "proc" ? undefined : sym.decl.type;
                    if (sym.kind === "proc" || !(hasElements(sym.decl) || (type?.kind === "struct" && type.count !== undefined))) {
                        throw new SemaError(`'${e.name}' is not an array`, e.pos);
                    }
                    this.res.symOf.set(t, sym);
                    this.typeExpr(t.index, scope);
                }
                return { kind: "address" };
            }
            case "list":
                for (const v of e.values) this.typeExpr(v, scope);
                return { kind: "address" };
            case "embed": {
                // The value on the right, in at least the size of the target.
                const target = this.checkTarget(e.target, scope);
                if (this.res.predeclared.has(e.target) || target === null) {
                    throw new SemaError(`cannot use := with ${e.target.name}`, e.pos);
                }
                return promote({ kind: target }, this.typeExpr(e.value, scope), e.pos);
            }
            case "un":
                return this.typeExpr(e.arg, scope);
            case "bin": {
                const lt = this.typeExpr(e.lhs, scope);
                const rt = this.typeExpr(e.rhs, scope);
                switch (e.op) {
                    case "=": case "<>": case "<": case ">": case "<=": case ">=":
                        return { kind: "byte" };
                    default:
                        return promote(lt, rt, e.pos);
                }
            }
        }
    }
}

// When `caller` calls `callee`, could the callee already be running?  Then its
// variables have to be saved around the call.
export function reenters(res: Resolution, caller: Proc | null, callee: Proc): boolean {
    if (!callee.reentrant || !caller) return false;
    return canReach(res, callee, caller) || (res.inInterrupt.has(caller) && res.outsideInterrupt.has(callee));
}

function isPointer(sym: Sym): boolean {
    return (sym.kind === "var" || sym.kind === "param") && ["word", "address"].includes(sym.decl.type.kind);
}

// The procedures `caller` may call, itself or through an address.
export function calledBy(res: Resolution, caller: Proc | null): Iterable<Proc> {
    const direct = res.calls.get(caller)?.keys() ?? [];
    return res.addressCalls.has(caller) ? [...direct, ...res.byAddress] : direct;
}

// True if calling `from` can end up running `to` (a procedure reaches itself).
export function canReach(res: Resolution, from: Proc, to: Proc, seen = new Set<Proc>()): boolean {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    for (const next of calledBy(res, from)) {
        if (canReach(res, next, to, seen)) return true;
    }
    return false;
}

// Can it be indexed without naming a member?  A BASED scalar can too: it is
// the first of however many follow it in memory.
function hasElements(d: Decl): boolean {
    return d.type.kind === "array" || (d.type.kind !== "struct" && d.based !== undefined);
}
function elementOf(t: PlmType): ScalarKind {
    if (t.kind === "struct") throw new Error("internal: a structure has no element type");
    return t.kind === "array" ? t.element : t.kind;
}

function extentOf(t: PlmType): { count: number | null; unit: number } {
    switch (t.kind) {
        case "byte": return { count: null, unit: 1 };
        case "word": case "address": return { count: null, unit: 2 };
        case "array": return { count: t.size, unit: t.element === "byte" ? 1 : 2 };
        case "struct": return { count: t.count ?? null, unit: t.stride };
    }
}

function scalarOf(t: PlmType, pos: Pos, allowScalarOnly: boolean): ScalarKind {
    if (t.kind === "struct") throw new SemaError(`a parameter cannot be a STRUCTURE; pass its address`, pos);
    if (t.kind === "array") {
        if (allowScalarOnly) throw new SemaError(`array not allowed here`, pos);
        return t.element;
    }
    return t.kind;
}

function promote(l: ResolvedType, r: ResolvedType, pos: Pos): ResolvedType {
    const lk = scalarKindOf(l, pos);
    const rk = scalarKindOf(r, pos);
    if (lk === "word" || rk === "word") return { kind: "word" };
    if (lk === "address" || rk === "address") return { kind: "address" };
    return { kind: "byte" };
}

function scalarKindOf(t: ResolvedType, pos: Pos): ScalarKind {
    if (t.kind === "byte" || t.kind === "word" || t.kind === "address") return t.kind;
    throw new SemaError(`expected scalar, got ${t.kind}`, pos);
}

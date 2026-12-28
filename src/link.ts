import { isLibrary, nodes, type Decl, type Expr, type Item, type LabelStmt, type Linkage, type PlmType, type Proc, type Program } from "./ast.ts";
import { where, type Pos } from "./token.ts";

/*  Makes one program of several files.

    The file with statements is the main program; each of the others becomes a
    `do` block marked as a module, with a scope of its own.  An EXTERNAL
    declaration is paired with the PUBLIC one of that name (`publicOf`), which
    sema puts in its place.  A variable declared with another type is another
    view of the same memory, as if it had AT.  If nothing remains to be defined elsewhere, no
    code outside can use what is PUBLIC, so it becomes ordinary.           */

export class LinkError extends Error {
    constructor(message: string, readonly pos: Pos) {
        super(`${where(pos)}: ${message}`);
    }
}

type Linked = (Decl | Proc | LabelStmt) & { linkage: Linkage };

export function link(files: Program[]): Program {
    if (files.length === 1) return files[0]!;
    const mains = files.filter((f) => !isLibrary(f));
    const [main, second] = mains;
    if (second) {
        const begin = (p: Program): Pos => p.items.find((it) => !isLibrary({ ...p, items: [it] }))!.pos;
        throw new LinkError(`only one file can have statements outside procedures; the main program is at ${where(begin(main!))}`, begin(second));
    }

    const linked = files.flatMap((f) => [...nodes(f.items)].filter((n) => (n as Linked).linkage !== undefined) as Linked[]);
    const publics = new Map<string, Linked>();
    for (const it of linked) {
        if (it.linkage !== "public") continue;
        const other = publics.get(it.name);
        if (other) throw new LinkError(`'${it.name}' is already PUBLIC at ${where(other.pos)}`, it.pos);
        publics.set(it.name, it);
    }
    const publicOf = new Map<Item, Item>();
    const overlays = new Map<Expr, Decl>();
    let missing = false;
    for (const it of linked) {
        if (it.linkage !== "external") continue;
        const found = publics.get(it.name);
        if (!found) { missing = true; continue; }
        const [here, there] = [describe(it), describe(found)];
        if (it.kind === "decl" && found.kind === "decl" && here !== there && fits(it.type, found.type)) {
            it.at = { kind: "addrOf", name: it.name, pos: it.pos };
            delete (it as Decl).linkage;
            overlays.set(it.at, found);
            continue;
        }
        if (here !== there) throw new LinkError(`'${it.name}' is ${here} here, but ${there} at ${where(found.pos)}`, it.pos);
        publicOf.set(it, found);
    }
    const closed = main !== undefined && !missing;
    // On a label, `linkage` also says that it is not a place in the program.
    if (closed) for (const it of publics.values()) if (it.kind !== "label") delete (it as Partial<Linked>).linkage;

    const { origin, pos } = main ?? files.find((f) => f.origin !== undefined) ?? files[0]!;
    const modules = files.filter((f) => f !== main)
        .map((f): Item => ({ kind: "do", module: true, body: f.items, pos: f.pos }));
    return { kind: "program", items: [...modules, ...main?.items ?? []], links: { publicOf, overlays, closed }, pos, ...(origin !== undefined ? { origin } : {}) };
}

// What both sides have to agree on.  The length of an array is that of the
// PUBLIC one, and names of parameters do not matter.
function describe(it: Linked): string {
    if (it.kind === "label") return "a LABEL";
    if (it.kind === "decl") return typeName(it.type);
    const params = it.params.map((name) => {
        const d = it.body.find((b): b is Decl => b.kind === "decl" && b.name === name);
        return d ? typeName(d.type) : "?";
    });
    return `a PROCEDURE${params.length > 0 ? ` (${params.join(", ")})` : ""}${it.returnType ? ` ${scalar(it.returnType)}` : ""}`;
}

// A declared length says little: (1) is often written for any.
function fits(view: PlmType, whole: PlmType): boolean {
    if (view.kind === "array" || (view.kind === "struct" && view.count !== undefined)) return true;
    return bytes(view) <= bytes(whole);
}

function bytes(t: PlmType): number {
    if (t.kind === "array") return t.size * (t.element === "byte" ? 1 : 2);
    if (t.kind === "struct") return t.stride * (t.count ?? 1);
    return t.kind === "byte" ? 1 : 2;
}

const scalar = (kind: string): string => kind === "byte" ? "BYTE" : "ADDRESS";

function typeName(t: PlmType): string {
    if (t.kind === "array") return `an array of ${scalar(t.element)}`;
    if (t.kind !== "struct") return scalar(t.kind);
    const members = t.members.map((m) => `${m.name} ${m.type.kind === "array" ? `(${m.type.size}) ${scalar(m.type.element)}` : scalar(m.type.kind)}`);
    return `${t.count === undefined ? "a" : "an array of"} STRUCTURE (${members.join(", ")})`;
}

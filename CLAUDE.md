# Notes for Claude sessions

Operational context for future Claude sessions working on this repo. For the public-facing project overview, see `README.md`.

## Shape of the project

- TypeScript + Bun during development. Entry: `src/cli.ts`. Published to npm as `plm80` — `bun run build` bundles to a single Node-compatible `dist/cli.js` (shebanged, exposed as `bin.plm80`).
- Single-pass tree-walking compiler: source → tokens → AST → resolution side-table → 8080 asm (asm8 dialect).
- Strict TS: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. Expect to add `!` assertions or conditional spreads rather than loosening tsconfig.
- `src/cli.ts` uses `node:fs/promises` (not `Bun.file`/`Bun.write`) so the bundle runs under plain Node for npm consumers.

## Commands

```bash
just ci              # bun install --frozen-lockfile, typecheck, full tests
just demo            # compile + assemble + run docs/examples/greeting.plm under rk86
just run <NAME>      # same, for any docs/examples/<NAME>.plm
just bump            # ci + npm version patch; then `just tag` publishes via CI (see RELEASING.md)
just build-playground  # bundle the browser playground in docs/
just serve-playground  # build + serve the playground on :8733
bun test             # just the test suite
bun run typecheck
bun run build        # produce dist/cli.js (Node bundle with shebang, ~41 KB)
bun run src/cli.ts docs/examples/foo.plm --org 0 --stack 76CFh -o out.asm
```

`rk86` and `asm8080` are both devDeps. CI runs on Ubuntu via `.github/workflows/ci.yml`.

## Pipeline

| File | Role |
| --- | --- |
| `src/token.ts` | Token kinds, keyword list, source positions. |
| `src/controls.ts` | Control lines: `readControls`, `Switches` (`$SET`, `$IF`), `ControlError`. The lexer runs them; `$INCLUDE` goes through the `include` callback so that `compile()` stays free of file access. |
| `src/lexer.ts` | `tokenize(source, { include, set }) -> Token[]`; `tokenizeText` for `LITERALLY` bodies. Positions in an included file carry `file`; print them with `where(pos)`. Keywords (case-insensitive), identifiers, numeric literals with radix suffixes (`H` `B` `O` `Q` `D`), single-quoted strings with `''` escape, block comments `/* ... */`, compound punctuation (`:=` `<>` `<=` `>=`). |
| `src/ast.ts` | Discriminated-union AST types. Top level is a `Program` of `Item = Decl \| Proc \| Stmt`. |
| `src/parser.ts` | Recursive-descent parser. `parse(tokens) -> Program`. Throws `ParseError` with source position. |
| `src/sema.ts` | Two-pass analyzer: hoist decls/procs/labels, then walk statements and type expressions. Produces `Resolution { global, scopeOf, symOf, typeOf, sigOf, procs, declsOf }` via maps — **does not rewrite the AST**. Throws `SemaError`. |
| `src/codegen.ts` | Tree-walking emitter → asm8 text. Consults `Resolution` for symbol kinds and label names. Throws `CodegenError` for unsupported constructs (always with a position and a hint). |
| `src/asm.ts` | Instruction objects (`Line`) and their asm8 text form. |
| `src/peephole.ts` | Jump simplification and redundant-load removal on the instruction stream. `AT` variables are volatile. |
| `src/link.ts` | `link(programs)`: several files as one `Program`. Library files become `do` blocks with `module: true`; `links.publicOf` pairs EXTERNAL with PUBLIC declarations, `links.overlays` holds the made-up `AT` of variables declared with another type. Removes `linkage` from PUBLIC items if nothing is missing. |
| `src/carry.ts` | `CarryFlow`: which operations may be the last to set the carry before a `CARRY`, `PLUS`, `MINUS`, `SCL` or `SCR` (`saves`), and uses with nothing before them (`blind`). |
| `src/usage.ts` | Which variables a loop and the procedures it calls touch; decides what may live in a register. |
| `src/labels.ts` | Gives every symbol a unique asm label (`foo`, `proc_x`, numeric suffix on collision). Always go through it. |
| `src/cli.ts` | Argument parsing; chooses which stage to run (`--tokens`, `--ast`, `--check`, otherwise full compile). |

## ABI (static-slot + REGS)

Two conventions live side by side. Details are in `info/calling-convention.md`.

- **Default (internal + plain `AT`)**: arguments written to static slots named `<proc>_<param>` (lowercased), result in `A` (byte) or `HL` (word/address), all registers clobbered by callee. Safe because live intermediates are pushed before anything that might `call` (`hasCall`), and `B`/`C` hold one only across code that `keepsBC`.
- **Register variable**: a loop may keep one private scalar in `C` or `BC` (`emitLoop` tries every candidate and keeps the cheapest by `cost`). An inner loop either leaves an outer variable in place or evicts it to the stack or to memory (`emitLoopWith`). While `this.reg` is set, scratch use of `B`/`C` must go through `bFree()`, calls and runtime helpers are wrapped in `push b`/`pop b`, and `spill()` runs before control leaves the loop (it skips counters nothing reads afterwards, `isCounterOnly`).
- **`REGS(...)`** attribute on `AT` procedures: each param is moved into a named register (`A B C D E H L` for byte, `HL DE BC` for word/address) instead of a static slot. Return convention unchanged.

Sema enforces register width matches param type; `REGS` without `AT` is a parse error; param count must equal regs count.

## v0 subset

**Supported:** `DECLARE` (scalar + `(n)` arrays for BYTE/WORD/ADDRESS, `INITIAL` with numbers or strings for byte arrays, multi-name `DECLARE (A, B, ...) TYPE;`, `AT (addr)`, `LITERALLY` via token-stream preprocess, `BASED ptr`, `STRUCTURE` and arrays of them, array size before or after the type), `PROCEDURE`/`END` (with params, return type, `AT`, `REGS`, and body `DECLARE`s for param types), assignment (single + multi-target, scalar + indexed LHS), `IF/THEN/ELSE`, `DO...END`, `DO WHILE`, `DO I = a TO b [BY s]`, `DO CASE expr`, `CALL` with args, `RETURN` with value, labels + `GO TO` / `GOTO`, `.` address-of, `PROCEDURE INTERRUPT n`, `REENTRANT`, `ENABLE`, `DISABLE`, `HALT`.

Conditions test bit 0 only (`condJump`), as Intel does; comparisons give 0FFh or 0.

Scopes: every `DO` with declarations is a `block` scope; procedures nest. Later stages must not look names up again: use `res.symOf` (also set for `call`, `iter` and `goto` statements), `res.procs` (all procedures) and `res.declsOf` (variables by owning procedure, `null` = main, blocks included). Walk code with `ownNodes` to leave out nested procedures. Labels are one namespace per procedure (`hoistLabels`). A module `NAME: DO; ... END NAME;` is unwrapped by `moduleBody` in the parser.

`AT` holds an expression: a number gets an `equ` (`absolute`), part of another variable an alias like `x+1` (`Labels.alias`, `overlaid`), so the peephole pass sees one base label. `DATA` goes first in the data section, outside the frames (`isFrameVar`); `MEMORY` is a label at its end.

Several files: the main program stays in `res.global`; each module has a scope in `res.modules` whose parent is the outermost scope, so names do not leak. A linked EXTERNAL gets no symbol of its own (`isLinked`): it is not in `res.procs` or `res.declsOf`, and `linkWaiting` binds its name to the symbol of the PUBLIC one. Positions carry `file` when there is more than one source.

`--cpm` (`opts.cpm`): stack from address 6, or `rt_stack` before `MEMORY` if that is used (`ownStack`); `jmp 0` at the end.

`PUBLIC` / `EXTERNAL` are `linkage` on declarations, procedures and `DECLARE ... LABEL` (a `LabelStmt` that is not a place). `isElsewhere(proc)` = `AT` or `EXTERNAL`. External code may call anything `PUBLIC` (`Usage.callsBack`) and jump to `PUBLIC` labels. A file of declarations only is a library (`isLibrary`).

A `GO TO` out of a procedure, into the main program or an enclosing procedure, is in `res.unwinds`: it restores the stack pointer (`planStack`, slot `rt_sp`; for a procedure `res.stackOf`, a made-up variable `RT_SP` that is part of its frame), and loops that may call such a procedure get no register variable (`LoopUsage.noRegister`). `STACKPTR` is predeclared (`isStackPtr`), without a symbol.

An array or structure array without an index is its first element. Labels after `THEN`, `ELSE` or in `DO CASE` belong to the statement behind them: `branch()` in the parser puts them in a `DO`. `res.labelTaken`: with `.LABEL` in the program, jumps through an address and external routines count as unwinding. A `LITERALLY` text that opens a comment is handled in the lexer (`openers`).

`CALL` through an address variable: `res.callsAddress` (statements), `res.addressCalls` (who does it), `res.byAddress` (what it may run, followed by `canReach`; filled after the recursion check, which only looks at direct calls). Arguments go in BC and DE; `entryOf` / `emitEntry` give a procedure whose address is taken an entry `rt_in_x` that stores them (`hasEntry`).

Intel program frame: `100H:` before any code (`Program.origin`, `--org` wins), `EOF`, `GO TO <number>` or an address variable (`res.leaves`; `passParams` loads BC/DE from the slots first).

Expressions with side effects: `:=` is an `embed` node. `hasCall(e)` without a target is true for it, `assigns(e)` finds it. Order is left to right, indexes on the left of an assignment first (`addressesFirst`). A `push b` / `pop b` pair must not enclose the evaluation of an `embed` whose target is in BC: `emitCall` pushes after the arguments, and `Usage.pinned` covers the calls that cannot.

The carry is defined by the language, not by the instructions: an operation in `carry.saves` stores it in `rt_carry` (`saveCarry`, keeps registers and flags), uses load it from there. Such operations and all uses go through `emitCarrySum` / `emitCarryShift` / `emitDecimal`, take no shortcuts, never touch BC, and count as `hasCall` so that order is kept and a condition does not skip them. An interrupt procedure saves the slot. A new shortcut for `+`, `-` or a shift must check `carry.saves`.

A condition may be split at `AND` / `OR` only if `splits(e)`: a byte side of a word condition is computed as a word, which `/` and `MOD` depend on.

`BASED S.PTR`: `res.baseOf` is the structure, `res.baseOffset` the member's offset. A `LITERALLY` is known until the `END` of its block (`preprocess`).

Strings of one or two characters are numbers in the parser (`charValue`), except alone in `INITIAL (...)` or `.(...)`, which use `constantList`.

An `embed` is computed at its own width, whatever is wanted around it. Width rule: arithmetic is 16-bit if either operand is a word or a word result is wanted, else 8-bit; comparisons look only at their own operands. `/` and `MOD` are never narrowed.

Expressions: `+ - * / MOD AND OR XOR NOT`, comparisons `= <> < > <= >=`, unary `-` and `+`, built-ins `LOW(x)` / `HIGH(x)` / `SHR(x,n)` / `SHL(x,n)` / `ROR(x,n)` / `ROL(x,n)`. Predeclared but not reserved (a declaration wins): `LENGTH` / `LAST` / `SIZE` (folded, `res.constOf`), `DEC(a + b)`, `DOUBLE(x)`, `MEMORY`, `CALL MOVE`, `CALL TIME`, `INPUT(n)`, `OUTPUT(n) = x` (`res.predeclared`).

**Codegen gaps raising `CodegenError`:** strings longer than two characters used as numbers.

`*` `/` `MOD` are supported for both BYTE and WORD via runtime helpers in `src/runtime.ts` (`rt_mul8`, `rt_div8`, `rt_mod8`, `rt_mul16`, `rt_div16`, `rt_mod16`). The codegen tracks which helpers are referenced and appends only those to the output, after the user procs and before the data section. Helpers follow the same ABI as user procs: byte ops take A=lhs, B=rhs and return result in A; word ops take HL=lhs, DE=rhs and return result in HL.

**Rejected outright (for v0):** nested `STRUCTURE`, multi-register structured returns like monitor's `inpblock`.

Adding a feature typically touches: lexer (if a new keyword), `ast.ts` (if a new node shape), parser, sema (resolution/typing), codegen (emission), and a test per stage.

## asm8 output conventions

See `info/asm8-notes.md` for the full syntax reference. Conventions to maintain:

- Lowercase mnemonics and symbols (matches `target/monitor.asm` style in asm8's repo).
- 4-space indent for instructions; labels at column 0 with trailing colon.
- One statement per line (avoid asm8's ` / ` multi-stmt syntax — keeps diffs readable).
- Hex literals must start with a digit: use the `hex8` / `hex16` helpers in `codegen.ts` (they leading-zero-pad when the first nibble is `A-F`).
- `LOW(x)` / `HIGH(x)` map 1:1 to PL/M `LOW` / `HIGH` and can be emitted as expressions rather than pre-folded.

## rk86 workflow specifics

Captured in memory (`reference_rk86_emulator`). Key points:

- `bunx rk86` loads `mon32.bin` into `F800-FFFF` and **runs the monitor from F800 for 500 ms** (initializing CRTC, DMA, monitor work area at 7600+, stack). Then it jumps the CPU to the loaded program's entry. Our prog therefore does **not** need to init video or cursor — only to set `SP` (`--stack 76CFh`).
- `bunx rk86 --exit-halt prog.bin` exits cleanly on `HLT`.
- rk86 bundles an older asm8080 fork that does NOT know `ds`. Always go through our newer `asm8080` devDep to produce `.bin`, then hand the `.bin` to rk86 — don't pass `.asm` directly. The `just demo` recipe does this.
- rk86's stdout is ANSI + cp1251 frame drawing. To extract text programmatically, strip `\x1b\[[0-9;?]*[A-Za-z]` and `[\x80-\xff]` and then `grep` for known strings. **Never `tail -N` the raw output** — the frame always wins and hides the text rows. `test/e2e.test.ts` has a working extractor.

## Tests

Test files:

- `test/lexer.test.ts` — tokens, radix numbers, strings, comments, compound punct.
- `test/preprocess.test.ts` — `LITERALLY` token-stream substitution.
- `test/parser.test.ts` — grammar coverage including error positions.
- `test/sema.test.ts` — resolution, typing, arity, scope, call-vs-index.
- `test/codegen.test.ts` — string-match on emitted asm + assembly round-trip via `asm8080`.
- `test/run.test.ts` — compile, assemble and execute on the bundled 8080 simulator (`test/sim.ts`), then check memory. Milliseconds per case; prefer this for new codegen behaviour.
- `test/fuzz.test.ts` — random expressions and programs against a reference evaluator. `FUZZ_SEED=n FUZZ_CASES=n` for longer runs; do that after any codegen or peephole change.
- `test/bench.test.ts` — cycle and size limits; `BENCH=1` prints the figures. Lower the limits when they improve.
- `test/controls.test.ts` — control lines, includes, positions in included files.
- `test/link.test.ts` — several files, `--cpm`.
- `test/peephole.test.ts` — rewrite rules.
- `test/e2e.test.ts` — compile → assemble → run under rk86 → grep stdout for expected output. ~1.5s per case.

When changing codegen, expect to update codegen.test.ts golden patterns. When changing parser, most sema and codegen tests should still pass unchanged — if they don't, something unintended changed.

## Risky operations to watch

- Recursion: slots stay static. `reenters` (sema) says which call sites must save the callee's frame, and `saveFrame` / `restoreFrame` do it, relying on `emitData` placing a procedure's variables in one piece. Arguments must all be evaluated before any is stored (`running` in `emitSlotArgs`).
- Interrupts: `checkInterrupts` (sema) rejects procedures that could be re-entered; `Usage.shared` keeps variables used on both sides out of registers. The simulator can fire interrupts (`runPlm(src, max, { n, gap })`), and the fuzz test runs a quarter of its programs that way.
- Monitor work cells (7600+) are shared with the ROM BIOS. Declaring overlapping `AT` variables is allowed but the user can clobber the monitor mid-call.
- Top-of-stack at `76CFh` is just below video memory (`76D0h`). Deeper stacks eat into the monitor's own variables around `7640..76CE`. If you hit weird display issues, check stack depth.

## Memory pointers

Saved project memories to consult:

- `project_plm80_stack` — tech stack
- `project_regs_and_bios` — REGS convention + Radio-86RK BIOS bindings
- `reference_rk86_emulator` — emulator boot behavior and output-extraction gotchas

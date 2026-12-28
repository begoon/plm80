# PL/M-80

A compiler for a useful subset of **PL/M-80** targeting the bare **Intel 8080**. Written in TypeScript on the Bun runtime, emits assembly in the dialect accepted by [asm8](https://github.com/begoon/asm8), and is verified end-to-end against the [Radio-86RK](https://github.com/begoon/rk86-monitor) monitor ROM.

---

## What is PL/M-80

PL/M-80 is the systems language Intel published in 1973 for the 8080. It was used for CP/M, ISIS-II, and most early Intel firmware. It is block-structured, statically typed (`BYTE`, `WORD`, `ADDRESS`), and maps closely onto the 8080 architecture. This project implements a working compiler for the useful core of that language — enough to write practical bare-metal programs for the 8080, including code that calls into a ROM monitor via its jump table.

See [`info/plm80-refs.md`](info/plm80-refs.md) for the Intel manuals we follow (bitsavers order numbers 9800268 and 9800300).

---

## Status

- Lexer, recursive-descent parser, semantic analyzer, codegen: **working for the v0 subset**.
- Tested at every stage, plus an 8080 simulator, differential fuzzing against a reference evaluator, and live runs under the rk86 emulator.
- CI on every push/PR via GitHub Actions.
- Two example programs assemble to valid 8080 binaries and run under the real monitor ROM.

### Language features supported

| Area | Supported |
| --- | --- |
| Types | `BYTE`, `WORD`, `ADDRESS`, fixed-size arrays of any scalar (`BUF(16) BYTE` or `BUF BYTE(16)`), `STRUCTURE (member type, ...)` and arrays of structures |
| Declarations | `DECLARE name TYPE`, multi-name `DECLARE (a, b, c) TYPE`, `INITIAL(...)` with numeric or string values (strings only in byte arrays), `DATA(...)` for constants, `(*)` for a size counted from the values, `AT (addr)` or `AT (.NAME(3))` for placement, `DECLARE name BASED ptr TYPE` for access through a pointer, which may be a member (`BASED S.PTR`), `LABEL` (accepted, not needed) |
| Blocks | `DECLARE` and procedures inside any `DO ... END` or procedure, known only there; a whole program as `NAME: DO; ... END NAME;` |
| Procedures | `NAME: PROCEDURE (params) [type] [REGS(regs)] [AT (addr)]; ... END NAME;`, params typed via body `DECLARE`s; `NAME: PROCEDURE INTERRUPT n;`, `REENTRANT` for recursion |
| Statements | assignment (single + multi-target), indexed assignment, `IF/THEN/ELSE`, `DO ... END`, `DO WHILE cond`, `DO I = a TO b [BY s]`, `DO CASE expr`, `CALL name(args)`, `CALL pointer(args)`, `RETURN [value]`, labels + `GO TO` / `GOTO`, also out of nested procedures, `GO TO 5` (an address), `ENABLE`, `DISABLE`, `HALT`, `CALL MOVE(count, .from, .to)`, `CALL TIME(n)`, `OUTPUT(port) = value` |
| Expressions | `+ - * / MOD AND OR XOR NOT`, `PLUS` / `MINUS` with carry, comparisons `= <> < > <= >=`, unary `+` `-`, `(` `)` grouping, address-of (`.NAME`, `.NAME(i)`, `.NAME(i).MEMBER`), array indexing, members `NAME(i).MEMBER(j)`, procedure calls, `LOW` / `HIGH`, `SHR` / `SHL` / `ROR` / `ROL`, `LENGTH` / `LAST` / `SIZE` (constants), `DEC(a + b)` for packed decimal, `CARRY`, `SCL` / `SCR`, `DOUBLE(b)`, `MEMORY` (the bytes after the program), `INPUT(port)` |
| Macros | `DECLARE NAME LITERALLY 'replacement';` — textual token-level substitution, also among other names in one `DECLARE`, known in the block that declares it. The text may open a comment (`'/*'`) that the source closes, to switch code off |
| Values in expressions | `'A'` and `'AB'` as numbers, `(A := B + 1)`, `.('TEXT', 13, 10)` and `.'TEXT'` for the address of constants |

### Not yet implemented

These either raise a `CodegenError` with a clear message, or are rejected at parse/sema:

- Object files: several source files are compiled together into one asm file, not one by one.
- Whole-array arguments (must pass an address via `.NAME`).
- Multi-register structured returns (e.g. monitor's `inpblock` which returns `HL` + `DE` + `BC`).
- The flags `ZERO`, `SIGN` and `PARITY`: compare the value instead.

---

## Quick start

### Install from npm

```bash
npm install -g plm80                   # or: bun add -g plm80
plm80 foo.plm --org 0 --stack 76CFh -o foo.asm
```

Or run ad-hoc without installing:

```bash
npx plm80 foo.plm --org 0 --stack 76CFh -o foo.asm   # or bunx plm80 ...
```

### Hack on the compiler

Requirements: [Bun](https://bun.sh), [just](https://github.com/casey/just).

```bash
git clone <this-repo>
cd plm80
just ci          # installs deps, typechecks, runs full test suite (including rk86 e2e)
just demo        # compiles docs/examples/greeting.plm and runs it under the Radio-86RK emulator
```

### Compile a single source file

```bash
plm80 path/to/foo.plm --org 0 --stack 76CFh -o foo.asm
bunx asm8080 foo.asm -o .              # -> foo.bin, foo.lst, foo.sym, foo.map
bunx rk86 --exit-halt foo.bin          # run on a Radio-86RK emulator
```

### Compiler flags

| Flag | Purpose |
| --- | --- |
| `-o <path>` | Output `.asm` path (default: input name with `.plm` replaced by `.asm`). |
| `--org <hex>` | `org` address for the code section. Default: the program's own `100H:` line, or `0100h`. Pass `0` for Radio-86RK. |
| `--cpm` | For a CP/M program: the stack goes below the BDOS (or inside the program if that uses `MEMORY`), and the end of the program returns to CP/M instead of halting. See [CP/M programs](#cpm-programs). |
| `--stack <hex>` | Emit `lxi sp, <hex>` as the first instruction. For rk86 pass `76CFh` (just below video memory). |
| `--set <name>[=<n>]` | Set a switch for `$IF`. Can be given several times. |
| `--no-vectors` | Do not place jumps to `INTERRUPT` procedures at `8 * n`. |
| `--tokens` | Dump the token stream and exit. |
| `--ast` | Dump the AST as JSON and exit. |
| `--check` | Parse + analyze only; exit 0 if clean, non-zero on error. Useful for editor linting. |

Errors look like `docs/examples/foo.plm:12:3: undefined identifier 'BAR'` — file path, line, column, message.

---

## Examples

Each program in `docs/examples/` is a complete source you can build and run, and every one of them is also available in the [browser playground](#playground).

| File | Demonstrates |
| --- | --- |
| [`docs/examples/counter.plm`](docs/examples/counter.plm) | `DO WHILE` loop, byte arithmetic, scalar `DECLARE`s. Assembles to 63 bytes. |
| [`docs/examples/sum.plm`](docs/examples/sum.plm) | `PROCEDURE` with args + return value, array indexing, recursion-free self-contained proc. |
| [`docs/examples/hello.plm`](docs/examples/hello.plm) | Radio-86RK monitor ROM calls via `REGS(...)` + `.` address-of. |
| [`docs/examples/literally.plm`](docs/examples/literally.plm) | `LITERALLY` macros for named constants: monitor vectors, loop bound, byte literals. |
| [`docs/examples/cpm.plm`](docs/examples/cpm.plm) | Not a program but a second file for CP/M programs: BDOS calls and the variables in page 0 as `PUBLIC` names. |
| [`docs/examples/strlen.plm`](docs/examples/strlen.plm) | C-like strlen accepting any string address — walks it with a `BASED` variable. |
| [`docs/examples/list.plm`](docs/examples/list.plm) | Linked list: array of `STRUCTURE` walked through a `BASED` structure. |
| [`docs/examples/hanoi.plm`](docs/examples/hanoi.plm) | Towers of Hanoi with a recursive `REENTRANT` procedure. |
| [`docs/examples/videomem.plm`](docs/examples/videomem.plm) | Direct writes to Radio-86RK video RAM at `76D0h` — fills all 78×30 cells with a rolling byte counter, no monitor calls. |
| [`docs/examples/greeting.plm`](docs/examples/greeting.plm) | End-to-end demo: banner, number sequence, sum, halt — all via monitor routines. |

Example output from the demo, running under rk86:

```text
PL/M-80 COMPILER HERE
00 01 02 03 04 05 06 07 08 09 0A
SUM (0..10) = 37
```

---

## Playground

An in-browser playground lives in [`docs/`](docs/). Source on the left, generated asm and assembled bytes stacked on the right — all recompiled on every keystroke. Both the PL/M compiler and the [asm8080](https://github.com/begoon/asm8) assembler are bundled into a single `playground.js`, so there is no server and no round-trip. Tabs, the example dropdown, and state are modelled on [asm8's playground](https://github.com/begoon/asm8/tree/main/docs); the source/asm/bytes split is modelled on [c8080-js](https://github.com/alexey-f-morozov/c8080).

```bash
just serve-playground    # bundles docs/playground.js, serves docs/ on :8733
```

`docs/examples.js` is the manifest shown in the `Example` dropdown — each entry's source text is fetched from `docs/examples/` on demand. `docs/conf.js` holds per-deployment overrides (for example, pointing `Run` at a same-origin emulator).

---

## Predeclared procedures

| Name | Meaning |
| --- | --- |
| `LENGTH(A)`, `LAST(A)` | Number of elements in an array, and the index of its last one. Compile-time constants. |
| `SIZE(V)` | Bytes taken by a variable, array, element or structure. Compile-time constant. |
| `DEC(A + B)` | Adds two bytes that each hold two decimal digits. See [the carry](#the-carry) for longer numbers. |
| `CARRY`, `SCL(V, n)`, `SCR(V, n)` | See [the carry](#the-carry). |
| `CALL MOVE(count, .from, .to)` | Copies `count` bytes, lowest address first. If the areas overlap, move only to lower addresses. |
| `CALL TIME(n)` | Waits `n` × 202 clock cycles: 100 µs a unit at 2 MHz, longer on slower machines. |
| `INPUT(n)` | Reads I/O port `n`, a constant from 0 to 255. Never skipped, even where `AND` / `OR` could stop early. |
| `OUTPUT(n) = value;` | Writes a byte to I/O port `n`, also a constant. |

The names are not reserved: if a program declares its own `MOVE` or `SIZE`, that one is used. `LOW`, `HIGH` and the shifts can be declared too.

---

## Conditions

`IF` and `DO WHILE` look only at the lowest bit of their condition, as Intel's compiler does. Comparisons give `0FFH` or `0`, so they work as expected. A number is true when it is odd:

```plm
IF COUNT THEN ...          /* true for 1, 3, 5, ... */
IF COUNT <> 0 THEN ...     /* true unless zero */
IF FLAGS AND 80H THEN ...  /* never true: write (FLAGS AND 80H) <> 0 */
```

Up to version 0.8.0 any value other than zero was true.

---

## The carry

```plm
LO = LO + N;  HI = HI PLUS 0;             /* PLUS and MINUS add the carry */
D1 = DEC(D1 + 1);  D2 = DEC(D2 PLUS 0);   /* four decimal digits */
V = SHR(V, 1);  IF CARRY THEN ...         /* the bit shifted out */
LO = SHL(LO, 1);  HI = SCL(HI, 1);        /* SCL and SCR shift it in */
```

`CARRY` is `0FFH` or `0`. It is the carry of the last `+`, `-`, `PLUS`, `MINUS`, `DEC`, shift or rotation that ran, in the order the program is written, also across loops and calls. If both operands are bytes it is that of 8 bits. These do not change it:

- comparisons, `AND` / `OR` / `XOR` / `NOT`, `*`, `/`, `MOD`, and the counting of a `DO` loop;
- anything inside an index, and sums of constants;
- a shift by 0.

Intel's compiler shows the flag of the machine instead, so there it depends on the instructions the compiler happens to choose. Used right after a single operation, the carry should be the same in both. Only an operation whose carry is used later saves it, so other code stays as fast as it was. A use with no such operation before it, or only one in an external routine, is an error.

---

## CP/M programs

Programs written for Intel's compilers under CP/M often look like this, and compile as they are:

```plm
100H:                                  /* where the program starts; --org overrides it */
BDOS: PROCEDURE (FN, ARG); DECLARE FN BYTE, ARG ADDRESS; GO TO 5; END BDOS;
CALL BDOS(9, .('HELLO, WORLD', 13, 10, '$'));
CALL BDOS(0, 0);
EOF
```

`--cpm` sets the stack pointer and returns to CP/M at the end. Without it the program runs on the small stack it gets from CP/M and halts the machine. The stack goes to the top of memory, below the BDOS. A program that uses `MEMORY` usually takes all of that for itself, so it gets 256 bytes of its own instead; `--stack`, or an assignment to `STACKPTR`, chooses another place.

Programs from CP/M itself declare `MON1`, `BOOT`, `FCB` and the like `EXTERNAL`. [`docs/examples/cpm.plm`](docs/examples/cpm.plm) provides them:

```bash
plm80 pip.plm cpm.plm --cpm -o pip.asm
```

`GO TO` a number leaves for that address with the procedure's parameters in `C` and `E` (`BYTE`) or `BC` and `DE` (`ADDRESS`), as Intel's compiler passes them. The routine there returns to the caller of the procedure, with a result in `A` or `HL`. `GO TO` a variable does the same for the address it holds.

`STACKPTR` is the stack pointer, to read and to assign:

```plm
DECLARE OLDSP ADDRESS, STACK (32) ADDRESS;
OLDSP = STACKPTR; STACKPTR = .STACK(LENGTH(STACK));
```

Read it in a statement of its own: in the middle of an expression the compiler may have something on the stack. A `GO TO` from a procedure to a label of the main program, or of a procedure around it, puts the stack pointer back to where it was there.

An array without an index is its first element: `A = 0` sets `A(0)`, and `CALL P(A)` passes `A(0)`. To pass the array itself, pass its address, `.A`.

`.NAME` also works for a procedure or a label, and the address can be the target of a `GO TO`:

```plm
DECLARE NEXT ADDRESS;
NEXT = .FINISH;
GO TO NEXT;
```

Such a jump does not touch the stack, so one from a procedure into the main program leaves the return address there. A `GO TO` that names the label does not.

A procedure can also be called through its address, with up to two arguments:

```plm
DECLARE PUT ADDRESS;
SCREEN: PROCEDURE (C); DECLARE C BYTE; ... END SCREEN;
PRINTER: PROCEDURE (C); DECLARE C BYTE; ... END PRINTER;
PUT = .PRINTER;
CALL PUT('A');
```

The compiler cannot check the number of arguments, nor see that a procedure calls itself this way: declare it `REENTRANT` if it does. There is no way to get a result back. Routines in assembly find the arguments in `BC` and `DE`; see [`info/calling-convention.md`](info/calling-convention.md).

### Control lines

A `$` in the first column starts a control line:

| Line | Meaning |
| --- | --- |
| `$INCLUDE (:F1:FCB.LIT)` | Read that file here. It is looked for next to the file with the `$INCLUDE`, without the drive; capitals do not matter. |
| `$SET (DEBUG, SIZE = 3)`, `$RESET (DEBUG)` | Set switches, to 0FFH unless a number is given, or clear them. |
| `$IF DEBUG AND SIZE > 2`, `$ELSEIF`, `$ELSE`, `$ENDIF` | Choose what is compiled. A switch that was never set is 0, and only the lowest bit counts. |

All others, such as `$TITLE` or `$EJECT`, are skipped, and so are misspelled ones.

### PUBLIC and EXTERNAL

Give all files of a program at once, in any order:

```bash
plm80 main.plm sort.plm display.plm -o prog.asm
```

One of them has the main program; the others contain only declarations. What a file declares is its own, unless it is `PUBLIC`: then the others can use it by declaring it `EXTERNAL`. Procedures have to agree in their result and in the types of their parameters. A variable may be declared with another type, for another view of the same memory, if that is not larger; an array has the length given in the `PUBLIC` declaration if its elements are the same. If nothing is missing, the whole is optimized like a single file. Without `-o`, the output is named after the first file.

What no file defines can be added in assembly language. In that case, and in a single file, `PUBLIC` procedures are kept even if nothing calls them, and `PUBLIC` variables always stay in memory. `EXTERNAL` procedures, variables and labels are used under their plain lowercase names, which the output lists in its second line and does not define. Put the definitions in place of the last line, `end`, before assembling it:

```bash
plm80 prog.plm -o prog.asm
(sed '$d' prog.asm; echo 'bdisk equ 4'; cat mon1.asm) > all.asm
bunx asm8080 all.asm -o .
```

Code added there comes after `MEMORY`, so a program that uses `MEMORY` needs it somewhere else, with an `org` of its own.

An `EXTERNAL` procedure finds its parameters in memory (`mon1_f`, `mon1_a`), or in registers if declared with `REGS(...)`; see [`info/calling-convention.md`](info/calling-convention.md). This is not how Intel's compiler passes them, so assembly files written for it need a few lines in between.

### Differences from Intel's compiler

`DATA` is stored with the variables after the code, not between the procedures, so a program cannot use it to find the address of the procedure that follows. A label must be unique in its procedure, also across `DO` blocks.

---

## Interrupts

```plm
DECLARE TICKS ADDRESS;
TICK: PROCEDURE INTERRUPT 7;        /* runs when RST 7 arrives */
    TICKS = TICKS + 1;
END TICK;

TICKS = 0;
ENABLE;
DO WHILE TICKS < 50; HALT; END;     /* sleep until the next interrupt */
```

The compiler places a jump to the procedure at address `8 * n`, saves the registers it uses, and enables interrupts again when it returns. `--no-vectors` leaves the jumps out, for systems where you install them yourself through `.TICK`. Start the program at its `--org` address, not at 0, unless `--org 0` is used.

Interrupts are off again once the main program ends. The rules for what an interrupt procedure may call are in [`info/calling-convention.md`](info/calling-convention.md#interrupt-procedures).

---

## Calling conventions

Two ABIs live side by side. Full details in [`info/calling-convention.md`](info/calling-convention.md).

### 1. Static-slot (internal procedures and plain `AT` externals)

- Arguments are written to static memory slots named `<proc>_<param>` (both lowercased) before `call`.
- Result in `A` for `BYTE`, `HL` for `WORD` or `ADDRESS`.
- The callee may clobber any register; the caller never assumes register state survives a `call`. Expression codegen spills every live intermediate onto the CPU stack before emitting another call, so this is safe.

### 2. `REGS(reg, reg, ...)` on `AT` procedures

Declares a register-based ABI for external routines that don't use our static-slot convention — such as Radio-86RK monitor entries and classic CP/M BDOS.

```plm
PUTC: PROCEDURE (CH) REGS(C)  AT (0F809H); DECLARE CH BYTE;    END PUTC;
PUTS: PROCEDURE (P)  REGS(HL) AT (0F818H); DECLARE P  ADDRESS; END PUTS;
HEXB: PROCEDURE (B)  REGS(A)  AT (0F815H); DECLARE B  BYTE;    END HEXB;

CALL PUTC(41H);       /* mvi a,41h; mov c,a; call putc */
CALL PUTS(.MSG);      /* lxi h,msg;           call puts */
```

Byte params can be assigned to `A B C D E H L`; word/address params to `HL DE BC`. The compiler validates that register widths match parameter types. Return convention (result in `A` or `HL`) is unchanged.

For the full list of Radio-86RK monitor entries with their register bindings, see [`info/radio86rk-bios.md`](info/radio86rk-bios.md).

---

## Architecture

The compiler is a four-stage pipeline. Each stage produces a value you can inspect via a CLI flag:

```text
source.plm
   │
   ├─ lexer (src/lexer.ts)         -- plm80 --tokens
   ▼
   tokens
   │
   ├─ parser (src/parser.ts)       -- plm80 --ast
   ▼
   AST  (src/ast.ts)
   │
   ├─ semantic analyzer (src/sema.ts)  -- plm80 --check
   ▼
   AST + Resolution side-table
   │
   ├─ codegen (src/codegen.ts)
   ▼
   asm8 source (.asm)
   │
   ├─ bunx asm8080
   ▼
   8080 binary (.bin)
```

Design choices worth calling out:

- **No AST rewriting.** The semantic analyzer produces a side table (`symOf`, `typeOf`, `sigOf`, `scopeOf`, `global`) via `Map`s keyed by AST node identity. Codegen consults it. The AST itself stays a plain data tree, which keeps each stage focused and makes it cheap to add new analyses later.
- **Static allocation model.** All variables — globals, locals, parameters — get a labeled `ds` / `db` / `dw` slot. No stack frames, no frame pointer. This produces very small binaries. A `REENTRANT` procedure works the same way; only a call that may find it already running saves its variables on the stack and restores them afterwards.
- **Typed expression codegen.** Expressions evaluate into `A` when the target type is byte, `HL` when word/address. Constants and variables are used in place; other intermediates wait in `B`/`C` or on the 8080 stack. Conditions jump directly on CPU flags.
- **Loop variables in registers.** A loop keeps the variable that saves most in `C` or `BC`, and an inner loop may borrow the register from an outer one. The variable's memory is updated when the loop ends, unless it is a counter that nothing uses outside its own loops. Variables declared `AT`, or whose address is taken, always stay in memory.
- **Peephole pass.** Codegen emits instruction objects, not text, so a final pass can thread jumps, turn `call` + `ret` into `jmp`, and drop redundant loads.
- **Strict TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. This catches a lot of would-be codegen bugs at compile time.

---

## Target platforms

- **Assembler: [asm8](https://github.com/begoon/asm8)** (npm: `asm8080`). Two-pass 8080 assembler in TypeScript. Full instruction set, sensible expression language with `LOW(x)` / `HIGH(x)` functions. See [`info/asm8-notes.md`](info/asm8-notes.md) for the syntax details we target.
- **Emulator: [rk86](https://github.com/begoon/rk86)** (npm: `rk86`). Terminal-mode Radio-86RK (Intel 8080) emulator. Boots the monitor ROM from F800 for 500 ms on startup — which initializes CRTC, DMA, and the monitor work area — then jumps to the user program at its entry. Our programs therefore only need to set `SP` themselves; all hardware and monitor state is already live by the time user code runs. Exit cleanly on `HLT` with `--exit-halt`.

Both are pinned as devDependencies via `bun.lock` so CI is reproducible.

---

## Project layout

```text
plm-80/
├─ src/
│  ├─ token.ts      # token kinds + keyword list
│  ├─ lexer.ts      # source -> tokens
│  ├─ ast.ts        # AST node types
│  ├─ parser.ts     # recursive-descent parser
│  ├─ sema.ts       # scopes, resolution, typing
│  ├─ codegen.ts    # AST + Resolution -> asm8 text
│  ├─ peephole.ts   # clean-up of the instruction stream
│  ├─ link.ts       # several files as one program
│  ├─ carry.ts      # which operations have to save the carry
│  ├─ usage.ts      # which variables a loop and its callees touch
│  └─ cli.ts        # argument parsing + stage selection
├─ test/
│  ├─ lexer.test.ts
│  ├─ parser.test.ts
│  ├─ sema.test.ts
│  ├─ codegen.test.ts
│  └─ e2e.test.ts   # compile + assemble + run under rk86
├─ docs/                      # browser playground + sources it ships
│  ├─ index.html
│  ├─ playground.ts           # compile → asm → assemble in-browser
│  ├─ conf.js                 # optional local overrides (emulator URL etc.)
│  ├─ examples.js             # manifest of example programs
│  └─ examples/
│     ├─ counter.plm
│     ├─ sum.plm
│     ├─ hello.plm
│     ├─ literally.plm
│     ├─ strlen.plm
│     ├─ list.plm
│     ├─ hanoi.plm
│     ├─ videomem.plm
│     └─ greeting.plm
├─ info/                      # long-form reference (rendered on GitHub)
│  ├─ plm80-refs.md           # Intel manuals + language notes
│  ├─ asm8-notes.md           # asm8 syntax + codegen conventions
│  ├─ calling-convention.md   # ABI: static slots + REGS
│  └─ radio86rk-bios.md       # full F800-F835 monitor jump table
├─ Justfile                   # `just ci`, `just demo`
├─ .github/workflows/ci.yml   # runs `just ci` on push/PR
├─ package.json               # bun + typescript + asm8080 + rk86 as devDeps
├─ tsconfig.json              # strict TS
└─ CLAUDE.md                  # notes for Claude sessions
```

---

## Roadmap

Rough ordering, highest leverage first within each group.

### Language features

1. **Structured returns.** Specifically the `HL + DE + BC` tuple returned by monitor routines like `inpblock`. Needs an AST-level multi-value notion and destructuring assignment.
2. **Whole-array arguments.** PL/M-80 allows passing an array by name (not just `.NAME`) and having the callee index into it. Covers a large fraction of idiomatic monitor-ROM usage.
3. **The gaps** listed in [`PLAN.md`](PLAN.md) that keep original Intel sources from compiling.

### Tooling and quality

1. **Listing output.** Interleaved PL/M source + emitted assembly with addresses, matching Intel's original PLM-80 listing format. Makes it easy to audit codegen quality by eye.
2. **Editor integration.** `--check` already emits positioned errors. Wrapping it in a minimal LSP (diagnostics only) gives inline squigglies in VS Code and Zed for free.
3. **Richer diagnostics.** "Did you mean…" for mistyped identifiers, caret-under-token source rendering, typed `expected X, got Y` mismatches.

### Examples and reach

1. **CP/M BDOS demo.** Smallest useful `.com` program using BDOS call 9 — same `REGS(C)` shape as the existing RK monitor bindings, on a different target.
2. **Larger end-to-end example.** A small REPL or tape-loader utility that exercises the whole v0 subset and forces the next round of missing features to surface.

---

## Contributing

The repo is easy to hack on:

- Every compiler stage is one file; tests sit next to their stage's concerns.
- Adding a feature almost always touches 3–5 files in a predictable pattern: lexer (if new keyword), parser, sema, codegen, and the corresponding `.test.ts`.
- Run `bun test --watch` while working. The e2e tests take ~1.5s each and run the emulator for real — they catch subtle codegen bugs that would otherwise slip past the assembly-layer checks.

---

## Credits

- PL/M-80 language: Intel Corporation (1973-present).
- [asm8](https://github.com/begoon/asm8) and [rk86](https://github.com/begoon/rk86) emulator, both by Alexander Demin.
- Radio-86RK monitor ROM source reproduced for reference in `asm8/target/monitor.asm`.

---

## License

MIT. See [LICENSE](LICENSE).

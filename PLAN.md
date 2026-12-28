# Plan

Correctness first, then speed and size. Ticked items are done.

## 1. Correctness

- [x] 8080 simulator with cycle counts in `test/`, so tests check computed results
- [x] Differential fuzzing of expressions against a reference evaluator
- [x] Word `=` / `<>` compare both bytes
- [x] `/`, `MOD` and wide literals keep word precision when the target is a byte
- [x] Nested calls (`AD(1, AD(2,3))`) no longer overwrite argument slots
- [x] Several `REGS` arguments no longer overwrite each other
- [x] Mixed-width multiple assignment stores each target at its own width
- [x] Byte shifts by a variable count keep the value
- [x] `DO I = 0 TO 255` ends when the counter wraps
- [x] `AT` variables declared inside a procedure get their address
- [x] Every symbol gets a unique asm label (labels, locals, runtime helpers)
- [x] `$` inside identifiers and numbers is ignored; malformed numbers are errors
- [x] Recursion is a compile error without `REENTRANT`

## 2. Faster, smaller code

- [x] `IF` / `DO WHILE` branch on CPU flags; `AND` / `OR` / `NOT` short-circuit
- [x] Constants and plain variables used directly instead of via `push` / `pop`
- [x] `X = X + 1`, constant indexes and arrays at address 0 get short forms
- [x] Shift-and-subtract division
- [x] Tight `DO I = a TO b` loops
- [x] Constant folding; powers of two and small constants become shifts and adds
- [x] Unused procedures dropped
- [x] Cycle and size limits checked by the test suite

## 3. Structured output and peephole pass

- [x] Codegen emits instruction objects instead of strings
- [x] Peephole: reloads after stores, jumps to jumps, `call` + `ret`, dead code

## 4. Trusted npm releases

- [x] `publish.yml`: a `vX.Y.Z` tag on `main` publishes through OIDC, no npm token
- [x] `repository.url` matches the GitHub repository
- [x] Trusted publisher configured on npmjs.com; 0.2.0 released with it

## 5. Language

- [x] `BASED` variables
- [x] `LENGTH`, `LAST`, `SIZE`, `DEC`, `MOVE`, `TIME`, `INPUT`, `OUTPUT`
- [x] `REENTRANT` procedures and recursion
- [x] `INTERRUPT n` procedures, `ENABLE`, `DISABLE`, `HALT`
- [x] `STRUCTURE`, address of elements and members, sizes before the type

## 6. Original Intel and CP/M sources

Measured on 184 Rosetta Code programs; 174 compile (`super-d-numbers` since the last full comparison). Of the 151 with a published
output to compare, 126 print it, 14 print it as far as they got within the cycle
limit, and 11 differ:

- `discordian-date`, `number-names`, `roman-numerals-decode`: want a command
  line; right for the one argument tried with each
- `check-that-file-exists`, `fasta-format`: want files on a disk
- `sieve-of-eratosthenes`: the published output is shortened
- `address-of-a-variable`, `sum-of-divisors`, `special-pythagorean-triplet`:
  depend on where variables are (the last writes past `A`, `B` and `C`, and is
  right when it uses `LA`, `LB` and `LC`)
- `cycle-detection`: takes the address of a `DATA` byte for that of the procedure
  after it; we keep `DATA` elsewhere
- `inventory-sequence`: still printing its progress at the cycle limit

- [x] `DECLARE A ..., B ...;`, characters as numbers, `100H:`, `EOF`, `GO TO 5`
- [x] `:=` inside expressions, `.('text', 0)` and `.'text'`
- [x] `IF` and `DO WHILE` test the lowest bit
- [x] `DATA`, `(*)` sizes, `AT (.X)`, addresses in `INITIAL`, `MEMORY`, `DOUBLE`, `LABEL`
- [x] `DECLARE` inside `DO`, modules (`NAME: DO; ... END;`), nested procedures

## 7. Speed

- [x] Loop variables in registers, for inner and outer loops

# Further work

Sections A to C are in the order suggested; the rest
can be picked in any order.

The CP/M figures come from 74 original sources (Intel tools, CP/M 2.2 and 3), of
which 62 compile and assemble as they are, once their external names are given
some address. Five tools of CP/M 2.2 were also run, on the simulator with a
small file system, and do their job: `LOAD` (also an older version, which jumps
out of nested procedures), `STAT`, `SUBMIT`, `ED` and `PIP`. The others
stopped first at the causes counted here. A file can have more behind the first
one. About ten can not be compiled by anyone: they are damaged copies, with
missing quotes or stray characters, or lack a file they include.

Running a program finds what compiling does not: `STAT` showed that a label
after `ELSE` made the branch run always.

## A. Finish the original sources

- [x] Control lines: skip `$TITLE`, `$PAGE` and the like; `$INCLUDE (:F1:NAME)`
      with the drive ignored and the case of the file name not significant
      (Ctrl-Z ends the included file, not the program); `$IF` / `$SET`
- [x] `PUBLIC` and `EXTERNAL`, accepted in a single file at first
- [x] `STACKPTR`, to read and to assign (10 files)
- [x] A comment opened inside `LITERALLY '/*'`, used to switch code off
- [x] `.NAME` of a procedure or label, also in `DATA`
- [x] An array name without an index means element 0
- [x] A label after `THEN`, `ELSE` or in `DO CASE` belongs to the statement
- [x] Run `ED` on the simulator
- [x] `CARRY`, `PLUS`, `MINUS`, `SCL`, `SCR` (9 files, `PIP` among them), defined
      by the order of the program instead of Intel's instructions. No source
      uses `ZERO`, `SIGN` or `PARITY`
- [x] A `LITERALLY` is known only in the block that declares it (`PIP`)
- [x] `CALL` through an address variable
- [x] `GO TO` from a nested procedure to a label of the procedure around it
- [x] `BASED` on a member of a structure, `BASED S.PTR` (2 files)
- [ ] Labels that belong to their `DO` block instead of the whole procedure
- [ ] `DATA` stored between the procedures, for programs that look for a
      procedure behind it (`cycle-detection`)

The CP/M 2.2 tools (`ED`, `PIP`, `STAT`, `SUBMIT`, `LOAD`) compile and do their
job on the simulator with a small CP/M around it.

## B. Programs of several files

- [x] `plm80 A.plm B.plm`: check `EXTERNAL` against `PUBLIC` and write one asm
      file. This needs no linker and still allows optimizing across files
- [x] A `--cpm` option: origin `100H`, stack from address 6, return to CP/M at
      the end instead of `HLT`
- [x] `DIR` of CP/M 3, eight files, compiles and works on the simulator. The CP/M
      2.2 tools need only `docs/examples/cpm.plm` next to them

## C. Trust

- [ ] Keep a runner for the Rosetta programs in the repository: it downloads
      them, runs them on the simulator with a small CP/M, and compares the
      output. Today it is a set of throw-away scripts
- [ ] Give that CP/M a command line and files, to check the five programs that
      need them
- [x] A jump from a procedure to a label of the main program left the return
      address on the stack (two bytes each time, measured), so doing it in a loop
      used the stack up

## D. Smaller, faster code

- [ ] Measure first: add two or three of the larger CP/M programs to the
      benchmarks, as the present ones are all small loops
- [ ] First argument in a register for procedures that use it at once, instead
      of storing and loading a slot
- [ ] Remember register contents across labels with a single way in
- [ ] Merge equal tails of procedures and equal constant lists
- Not worth it now: sharing slots between procedures that are never active
  together. Estimated on 173 programs it saves 5 bytes for a typical one and 16%
  of the procedure variables in all, and it breaks programs that expect a local
  variable to keep its value between calls

## E. Comfort

- [ ] Listing with PL/M lines, addresses and code side by side
- [ ] Errors that show the source line and suggest a similar name; more than one
      error per run
- [ ] Warnings: `IF X AND 80H` (never true), a variable never set, code after
      `RETURN`, an index past the end of an array
- [ ] Editor support: diagnostics first, then go to definition

## F. Open questions

- `W = B1 + B2` keeps the carry; Intel wraps at 8 bits. No program tried so far
  depends on it. Changing it would match Intel but break programs written for
  this compiler; an `--intel` option is a middle way.
- Whole arrays as arguments and results in several registers are in the README
  roadmap. None of the 258 sources tried stopped for lack of either, so they
  can wait.

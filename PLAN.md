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

Measured on 184 Rosetta Code programs; 173 compile. Of the 151 with a published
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
- [ ] `$` control lines, `$INCLUDE`, `PUBLIC` / `EXTERNAL`
- [ ] `STACKPTR`, `PLUS` / `MINUS`, CPU flags

## 7. Later

- [x] Loop variables in registers, for inner and outer loops
- [ ] Share static slots between procedures that are never active together

## Open question

- Byte `+` / `-` widen when assigned to a word (`W = B1 + B2`); Intel PL/M-80
  wraps at 8 bits. No program tried so far depends on it. (One depended on
  `X := X + 1` wrapping inside a larger expression, which it now does.)

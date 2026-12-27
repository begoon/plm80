# Plan

Correctness first, then speed and size. Ticked items are done.

## 1. Correctness

- [ ] 8080 simulator with cycle counts in `test/`, so tests check computed results
- [ ] Word `=` / `<>` compare both bytes
- [ ] `/`, `MOD` and wide literals keep word precision when the target is a byte
- [ ] Nested calls (`AD(1, AD(2,3))`) no longer overwrite argument slots
- [ ] Several `REGS` arguments no longer overwrite each other
- [ ] Mixed-width multiple assignment stores each target at its own width
- [ ] `DO I = 0 TO 255` ends when the counter wraps
- [ ] Every symbol gets a unique asm label (labels, locals, runtime helpers)
- [ ] `$` inside identifiers and numbers is ignored; malformed numbers are errors
- [ ] Recursion is a compile error until `REENTRANT` exists

## 2. Faster, smaller code

- [ ] `IF` / `DO WHILE` branch on CPU flags; `AND` / `OR` / `NOT` short-circuit
- [ ] Constants and plain variables used directly instead of via `push` / `pop`
- [ ] `X = X + 1`, constant indexes and arrays at address 0 get short forms
- [ ] Shift-and-subtract division
- [ ] Tight `DO I = a TO b` loops
- [ ] Constant folding; powers of two and small constants become shifts and adds
- [ ] Unused procedures dropped
- [ ] Cycle and size limits checked by the test suite

## 3. Structured output and peephole pass

- [ ] Codegen emits instruction objects instead of strings
- [ ] Peephole: reloads after stores, jumps to jumps, `call` + `ret`, dead code

## 4. Trusted npm releases

- [x] `publish.yml`: a `vX.Y.Z` tag on `main` publishes through OIDC, no npm token
- [x] `repository.url` matches the GitHub repository
- [ ] Trusted publisher configured on npmjs.com (manual, see `RELEASING.md`)

## 5. Language

- [ ] `BASED` variables
- [ ] `STRUCTURE`

## 6. Later

- [ ] Loop variables in registers
- [ ] Share static slots between procedures that are never active together

## Open questions

- Byte `+` / `-` widen when assigned to a word (`W = B1 + B2`); Intel PL/M-80
  wraps at 8 bits.
- `IF` tests for non-zero; Intel PL/M-80 tests the lowest bit.

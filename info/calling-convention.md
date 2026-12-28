# Calling convention

Internal (plm-80-generated) procedures and external `AT`-bound procedures share the same ABI. This document pins down what the compiler emits and what a hand-written external target must honor.

## Arguments

For a procedure `FOO: PROCEDURE (A, B, ...) ...;` the compiler allocates one static slot per parameter named `foo_a`, `foo_b`, etc. (name of the procedure in lowercase, underscore, parameter name in lowercase). Each slot is a `ds 1` for `BYTE` or a `ds 2` for `WORD`/`ADDRESS`.

At a call site `CALL FOO(E1, E2, ...)` (or `R = FOO(E1, E2, ...)`), the compiler:

1. Evaluates each argument into `A` (byte) or `HL` (word), in left-to-right order.
2. Writes each value to its slot via `sta foo_a` or `shld foo_a` right after evaluating it. If a later argument calls `FOO` again, directly or through another procedure, the value waits on the stack until that argument is done.
3. Emits `call foo` once all slots are populated.

Arguments are therefore passed **through memory**, not registers.

If two symbols would get the same label (a global `FOO_A` next to parameter `A` of `FOO`), the later one gets a numeric suffix such as `foo_a_2`. Slots of `AT` procedures are named first, so shims can rely on them.

## Return value

- A procedure declared `... BYTE;` returns its value in register `A`.
- A procedure declared `... WORD;` or `... ADDRESS;` returns its value in register `HL`.
- A typeless procedure returns nothing; `A`/`HL` are undefined on return.

## Register preservation

**The caller does not assume that any register survives a `call`.** Our expression codegen spills every live intermediate to memory (via `push psw` for a byte or `push h` for a word on the CPU stack, or to a named slot for arguments) before evaluating anything that might emit another `call`. This is why procedures do not need to save callee-state to be usable from generated code.

A loop may keep one variable in `C` or `BC`. It saves `BC` around calls itself, and writes the variable back to memory when the loop ends or is left by `RETURN` or `GO TO`. A counter used only inside its own `DO` loops may never be written to memory at all. Variables that a called procedure uses, whose address is taken, or that are declared `AT` always stay in memory. If hand-written code needs to watch a variable while a loop runs, declare it `AT` or take its address.

Concretely, internal procedures clobber `A`, flags, `B`, `C`, `D`, `E`, `H`, `L` freely. The only invariant they honor is:
- On entry, the runtime stack (`SP`) is balanced.
- On exit (`ret`), the runtime stack is the same as on entry, and the return value (if any) is in `A` or `HL`.

## External `AT` procedures

`DECLARE BIOSOUT: PROCEDURE (CH) AT (0F803H); ...` (or the `PROCEDURE (CH) BYTE AT (0F803H)` form) tells the compiler that a routine already exists at address `0F803H` and obeys the convention above. That means the external target, when called, must:

- Read its arguments from the static slots (`biosout_ch`, etc.), **not** from CPU registers.
- Return its result in `A` (byte) or `HL` (word), if typed.
- `ret` cleanly (no stack fixup required).
- Not require any caller-preserved register.

For routines that use a different convention (classic BDOS: function code in `C`, argument in `DE`, result in `A`), write a small hand-written shim in assembly that reads from plm-80's static slots, loads the expected registers, calls the native entry point, and returns.

### Example shim: CP/M BDOS

PL/M source:

```pl/m
BDOS: PROCEDURE (FN, ARG) BYTE AT (0F200H);   /* address of our shim */
    DECLARE FN BYTE;
    DECLARE ARG ADDRESS;
END BDOS;

CALL BDOS(9, .MSG);     /* print string (when we support .address-of) */
```

Hand-written shim, linked at `0F200H`:

```asm
    org  0F200h
bdos_shim:
    lda  bdos_fn          ; read static slot
    mov  c, a
    lhld bdos_arg
    xchg                  ; DE <- arg
    call 0005h            ; real CP/M BDOS entry
    ret                   ; A already holds result
```

The user supplies this shim; the compiler wires the call for them.

## `INTERRUPT` procedures

`NAME: PROCEDURE INTERRUPT n;` (`n` = 0 to 7) has no parameters and no result, and cannot be called. It saves the register pairs it uses, or all of them if it calls anything, and ends with `ei / ret`. A `jmp` to it goes at `8 * n` unless `--no-vectors` is given. If the vectors lie at or above `--org`, the program begins with a jump over them.

- Variables used both inside and outside an interrupt are never kept in registers.
- A procedure with parameters or variables of its own cannot run both inside and outside an interrupt; the compiler rejects it, because an interrupt could overwrite them in mid-call. One without any can be shared, and so can a `REENTRANT` one.
- `ENABLE` and `HALT` are rejected in anything an interrupt runs, so interrupts do not nest.
- Reading or writing a `BYTE` or `ADDRESS` variable is a single instruction. Anything longer, such as `X = X + 1` on an `ADDRESS` or updating several variables together, can be interrupted half-way: put it between `DISABLE` and `ENABLE`.
- External `AT` routines may not expect to be interrupted and called again; the compiler cannot check that.

## `EXTERNAL` procedures

`MON1: PROCEDURE (F, A) EXTERNAL;` works like an `AT` procedure whose address is not known yet. The arguments are in `mon1_f` and `mon1_a`, which the output of this compiler reserves, and the result is expected in `A` or `HL`. The routine itself, labelled `mon1`, comes from elsewhere. For CP/M:

```asm
mon1: lda  mon1_f
      mov  c, a
      lhld mon1_a
      xchg
      jmp  5
```

`REGS(...)` may be added, as for `AT`, and then no memory is involved.

## `CALL` through an address

`CALL P(X, Y);`, where `P` is an `ADDRESS` variable, passes the arguments as Intel's compiler does, for the procedure behind the address is not known: the first in `BC` and the second in `DE`, both as 16-bit values, so that a `BYTE` is in `C` or `E`. There can be at most two.

A procedure of the program keeps its parameters in slots. If its address is taken, and the program passes arguments to some address, it gets a second entry in front, `rt_in_<name>`, which stores the registers in the slots. `.NAME` is then the address of that entry. Assembly code that is given such an address must pass the arguments in registers too. Procedures with `REGS(...)` have no such entry: they have to use `C` or `BC`, then `E` or `DE`.

## `GO TO` a label of another procedure

`GO TO L;` may lead from a nested procedure to a label of one around it, or of the main program. What the calls in between left on the stack is dropped: the procedure with the label saves its stack pointer on entry, in `<name>_rt_sp`, and the jump restores it. The main program does the same in `rt_sp`, unless `--stack` gives the value.

## `GO TO` an address

`GO TO 5;` inside a procedure jumps to address 5. Before that it loads the procedure's parameters, with their current values, from their slots into the registers where Intel's compiler passes them: the first in `C` or `BC`, the second in `E` or `DE`. This makes the usual CP/M wrapper work. A procedure with more than two parameters can only `GO TO 0`, and an `INTERRUPT` procedure cannot jump to an address at all, because it would not return. `GO TO F;`, where `F` is an `ADDRESS` variable, does the same for the address in it.

## `REENTRANT` procedures

A `REENTRANT` procedure keeps its parameters and variables in the same static slots as any other. When a call might find the procedure already running, the caller pushes all of the procedure's slots, stores the arguments, makes the call, and pops the slots again, keeping the result in `A` or `HL`. That happens for calls inside a recursive cycle, and for calls made by anything an interrupt runs to a procedure that is also used outside it. Every other call, such as the first one from the main program, costs nothing extra.

- Every procedure in a recursive cycle has to be `REENTRANT`.
- Each saved word costs 53 clock cycles and 8 bytes of code; variables of more than 16 bytes in all are saved by a loop, at about 170 cycles a word. Keep large arrays out of recursive procedures.
- `RETURN P(...)` inside `P` itself is compiled as a jump. It saves nothing and uses no stack.
- Local variables, including those of its `DO` blocks, have no defined value on entry, and cannot have `INITIAL`. `DATA` is allowed: it is not saved.
- All activations keep a variable at the same address. A pointer to a local variable is therefore only good until the procedure runs again. The compiler rejects passing `.X` directly in such a call, but cannot follow a pointer that was stored first.
- The stack is not checked. Each level takes two bytes for the return address plus the saved variables.

## Caveats / things to watch

- **External callee clobbers our static slots.** The convention reserves `<proc>_<param>` slots for that procedure's params. A wild external routine that writes to arbitrary memory can still corrupt other variables — this is the user's problem, not ours.

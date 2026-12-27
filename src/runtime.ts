/*  Assembly-level runtime helpers for the PL/M-80 compiler.
    Each helper is a named snippet.  Codegen tracks which helpers an
    output references and emits only those at the end of the code
    section.

    ABI:
      byte op:  input  A = lhs, B = rhs
                output A = result
                clobbers A/B/C/D/E/flags
      word op:  input  HL = lhs, DE = rhs
                output HL = result
                clobbers A/BC/DE/HL/flags                              */

export const RUNTIME: Record<string, string> = {
    // A = (A * B) & 0xFF   -- shift-and-add, MSB-first on the multiplier (C).
    rt_mul8: `rt_mul8:
    mov  c, a
    mvi  a, 0
    mvi  d, 8
rt_mul8_loop:
    add  a
    mov  e, a
    mov  a, c
    add  a
    mov  c, a
    mov  a, e
    jnc  rt_mul8_skip
    add  b
rt_mul8_skip:
    dcr  d
    jnz  rt_mul8_loop
    ret`,

    // A = A / B, E = A MOD B   -- shift-and-subtract, 8 iterations.
    // Dividing by zero is undefined in PL/M; here it terminates.
    rt_div8: `rt_div8:
    mov  c, a
    lxi  d, 0800h
rt_div8_loop:
    mov  a, c
    add  a
    mov  c, a
    mov  a, e
    ral
    jc   rt_div8_sub
    cmp  b
    jc   rt_div8_next
rt_div8_sub:
    sub  b
    inr  c
rt_div8_next:
    mov  e, a
    dcr  d
    jnz  rt_div8_loop
    mov  a, c
    ret`,

    rt_mod8: `rt_mod8:
    call rt_div8
    mov  a, e
    ret`,

    // HL = (HL * DE) & 0xFFFF   -- shift-and-add, 16 iterations, MSB-first on the multiplier in BC.
    rt_mul16: `rt_mul16:
    mov  b, h
    mov  c, l
    lxi  h, 0
    mvi  a, 16
rt_mul16_loop:
    push psw
    dad  h
    ora  a
    mov  a, c
    ral
    mov  c, a
    mov  a, b
    ral
    mov  b, a
    jnc  rt_mul16_skip
    dad  d
rt_mul16_skip:
    pop  psw
    dcr  a
    jnz  rt_mul16_loop
    ret`,

    // HL = HL / DE, DE = HL MOD DE   -- shift-and-subtract, 16 iterations.
    // BC = divisor, DE = dividend turning into the quotient, HL = remainder.
    rt_div16: `rt_div16:
    mov  b, d
    mov  c, e
    xchg
    lxi  h, 0
    mvi  a, 16
rt_div16_loop:
    push psw
    xchg
    dad  h
    xchg
    mov  a, l
    ral
    mov  l, a
    mov  a, h
    ral
    mov  h, a
    jc   rt_div16_sub
    mov  a, l
    sub  c
    mov  a, h
    sbb  b
    jc   rt_div16_next
rt_div16_sub:
    mov  a, l
    sub  c
    mov  l, a
    mov  a, h
    sbb  b
    mov  h, a
    inr  e
rt_div16_next:
    pop  psw
    dcr  a
    jnz  rt_div16_loop
    xchg
    ret`,

    rt_mod16: `rt_mod16:
    call rt_div16
    xchg
    ret`,
};

// Helpers that call other helpers.
export const RUNTIME_NEEDS: Record<string, string[]> = {
    rt_mod8: ["rt_div8"],
    rt_mod16: ["rt_div16"],
};

import { asm } from "asm8080";
import { compile } from "../src/compile.ts";

/*  Minimal Intel 8080 simulator for tests: runs a program to HLT and
    counts cycles.  Port reads come from
    `input`, and port writes are recorded.  Interrupts can be made to arrive at a chosen rate, and must
    leave every register and flag as it was.                                        */

export type Run = {
    mem: Uint8Array;
    cycles: number;
    size: number;
    interrupts: number;     // how many were taken
    io: string[];           // port accesses in order: "in 1", "out 2 = 3"
    byte(addr: number): number;
    word(addr: number): number;
};

export type Input = (port: number) => number;

// Interrupt `n` arrives `gap()` cycles after interrupts were last enabled.
export type Interrupts = { n: number; gap(): number };

const LOW_CYCLES = [
    4, 10, 7, 5, 5, 5, 7, 4, 4, 10, 7, 5, 5, 5, 7, 4,
    4, 10, 7, 5, 5, 5, 7, 4, 4, 10, 7, 5, 5, 5, 7, 4,
    4, 10, 16, 5, 5, 5, 7, 4, 4, 10, 16, 5, 5, 5, 7, 4,
    4, 10, 13, 5, 10, 10, 10, 4, 4, 10, 13, 5, 5, 5, 7, 4,
];

const STACK = 0xf000;
const H = 4, L = 5, M = 6, A = 7;

export function runPlm(source: string, maxCycles = 5_000_000, interrupts?: Interrupts, input?: Input): Run {
    return runAsm(compile(source, { origin: 0, stack: STACK }), maxCycles, interrupts, input);
}

export function runAsm(text: string, maxCycles = 5_000_000, interrupts?: Interrupts, input: Input = () => 0xff): Run {
    const io: string[] = [];
    const mem = new Uint8Array(0x10000);
    let size = 0;
    for (const s of asm(text)) {
        mem.set(s.data, s.start);
        size += s.data.length;
    }

    const r = new Uint8Array(8); // B C D E H L - A
    let pc = 0, sp = 0, cycles = 0;
    let enabled = false, due = Infinity, taken = 0;
    let ac = 0, cy = 0, zf = 0, sf = 0, pf = 0;

    const rb = (a: number): number => mem[a & 0xffff]!;
    const wb = (a: number, v: number): void => { mem[a & 0xffff] = v; };
    const rw = (a: number): number => rb(a) | (rb(a + 1) << 8);
    const ww = (a: number, v: number): void => { wb(a, v); wb(a + 1, v >> 8); };
    const imm8 = (): number => { const v = rb(pc); pc = (pc + 1) & 0xffff; return v; };
    const imm16 = (): number => { const v = rw(pc); pc = (pc + 2) & 0xffff; return v; };
    const hl = (): number => (r[H]! << 8) | r[L]!;
    const get = (i: number): number => i === M ? rb(hl()) : r[i]!;
    const set = (i: number, v: number): void => { if (i === M) wb(hl(), v); else r[i] = v; };
    const pair = (i: number): number => i === 3 ? sp : (r[i * 2]! << 8) | r[i * 2 + 1]!;
    const setPair = (i: number, v: number): void => {
        if (i === 3) sp = v & 0xffff;
        else { r[i * 2] = v >> 8; r[i * 2 + 1] = v; }
    };
    const push = (v: number): void => { sp = (sp - 2) & 0xffff; ww(sp, v); };
    const pop = (): number => { const v = rw(sp); sp = (sp + 2) & 0xffff; return v; };
    const flags = (v: number): void => {
        const b = v & 0xff;
        zf = b === 0 ? 1 : 0;
        sf = b >> 7;
        let p = b ^ (b >> 4);
        p ^= p >> 2;
        p ^= p >> 1;
        pf = (p & 1) ^ 1;
    };
    const alu = (op: number, v: number): void => {
        const a = r[A]!;
        const t = [a + v, a + v + cy, a - v, a - v - cy, a & v, a ^ v, a | v, a - v][op]!;
        // Subtraction adds the complement; ANA takes the OR of both bits 3.
        if (op < 2) ac = ((a & 15) + (v & 15) + (op === 1 ? cy : 0)) >> 4;
        else if (op < 4 || op === 7) ac = (a & 15) - (v & 15) - (op === 3 ? cy : 0) >= 0 ? 1 : 0;
        else ac = op === 4 ? ((a | v) >> 3) & 1 : 0;
        cy = t < 0 || t > 0xff ? 1 : 0;
        flags(t);
        if (op !== 7) r[A] = t;
    };
    const state = (): string => `b..a=${[...r].join(",")} sp=${sp} cy=${cy} ac=${ac} z=${zf} s=${sf} p=${pf}`;
    let interrupted: { sp: number; state: string } | null = null;
    const cond = (c: number): boolean => {
        const f = [zf, cy, pf, sf][c >> 1]!;
        return (c & 1) === f;
    };

    while (cycles < maxCycles) {
        // EI takes effect after the instruction that follows it.
        const canInterrupt = enabled;
        const at = pc;
        const op = imm8();
        const d = (op >> 3) & 7, s = op & 7, rp = (op >> 4) & 3;
        const bad = (): never => {
            throw new Error(`sim: opcode ${op.toString(16)} at ${at.toString(16)} not supported`);
        };
        if (op === 0x76) {
            cycles += 7;
            if (!enabled || !interrupts) return { mem, cycles, size, interrupts: taken, io, byte: rb, word: rw };
            cycles = Math.max(cycles, due);
        } else if (op === 0xf3 || op === 0xfb) {
            cycles += 4;
            enabled = op === 0xfb;
            due = enabled && interrupts ? cycles + interrupts.gap() : Infinity;
        } else if (op < 0x40) {
            cycles += LOW_CYCLES[op]!;
            const lo = op & 15;
            if (lo === 1) setPair(rp, imm16());
            else if (lo === 9) { const t = hl() + pair(rp); cy = t >> 16; setPair(2, t & 0xffff); }
            else if (lo === 3) setPair(rp, (pair(rp) + 1) & 0xffff);
            else if (lo === 11) setPair(rp, (pair(rp) - 1) & 0xffff);
            else if (s === 4) { const v = (get(d) + 1) & 0xff; set(d, v); flags(v); ac = (v & 15) === 0 ? 1 : 0; }
            else if (s === 5) { const v = (get(d) - 1) & 0xff; set(d, v); flags(v); ac = (v & 15) === 15 ? 0 : 1; }
            else if (s === 6) set(d, imm8());
            else {
                const a = r[A]!, c = cy;
                switch (op) {
                    case 0x00: break;
                    case 0x02: case 0x12: wb(pair(rp), a); break;
                    case 0x0a: case 0x1a: r[A] = rb(pair(rp)); break;
                    case 0x22: ww(imm16(), hl()); break;
                    case 0x2a: setPair(2, rw(imm16())); break;
                    case 0x32: wb(imm16(), a); break;
                    case 0x3a: r[A] = rb(imm16()); break;
                    case 0x07: cy = a >> 7; r[A] = (a << 1) | cy; break;
                    case 0x0f: cy = a & 1; r[A] = (a >> 1) | (cy << 7); break;
                    case 0x17: cy = a >> 7; r[A] = (a << 1) | c; break;
                    case 0x1f: cy = a & 1; r[A] = (a >> 1) | (c << 7); break;
                    case 0x27: {
                        const low = (a & 15) > 9 || ac === 1, high = (a >> 4) + ((a & 15) > 9 ? 1 : 0) > 9 || cy === 1;
                        alu(0, (low ? 6 : 0) + (high ? 0x60 : 0));
                        cy = high ? 1 : 0;
                        break;
                    }
                    case 0x2f: r[A] = ~a; break;
                    case 0x37: cy = 1; break;
                    case 0x3f: cy ^= 1; break;
                    default: bad();
                }
            }
        } else if (op < 0x80) {
            cycles += d === M || s === M ? 7 : 5;
            set(d, get(s));
        } else if (op < 0xc0) {
            cycles += s === M ? 7 : 4;
            alu(d, get(s));
        } else if (s === 6) {
            cycles += 7;
            alu(d, imm8());
        } else if (s === 2) {
            cycles += 10;
            const t = imm16();
            if (cond(d)) pc = t;
        } else if (s === 0) {
            cycles += 5;
            if (cond(d)) { cycles += 6; pc = pop(); }
        } else if (s === 4) {
            cycles += 11;
            const t = imm16();
            if (cond(d)) { cycles += 6; push(pc); pc = t; }
        } else if ((op & 15) === 5) {
            cycles += 11;
            push(rp === 3 ? (r[A]! << 8) | (sf << 7) | (zf << 6) | (ac << 4) | (pf << 2) | 2 | cy : pair(rp));
        } else if ((op & 15) === 1) {
            cycles += 10;
            const v = pop();
            if (rp === 3) {
                r[A] = v >> 8;
                sf = (v >> 7) & 1; zf = (v >> 6) & 1; ac = (v >> 4) & 1; pf = (v >> 2) & 1; cy = v & 1;
            } else setPair(rp, v);
        } else {
            switch (op) {
                case 0xd3: { cycles += 10; io.push(`out ${imm8()} = ${r[A]}`); break; }
                case 0xdb: { cycles += 10; const n = imm8(); io.push(`in ${n}`); r[A] = input(n); break; }
                case 0xc3: cycles += 10; pc = imm16(); break;
                case 0xcd: { cycles += 17; const t = imm16(); push(pc); pc = t; break; }
                case 0xc9: cycles += 10; pc = pop(); break;
                case 0xe9: cycles += 5; pc = hl(); break;
                case 0xf9: sp = hl(); cycles += 5; break;
                case 0xeb: { cycles += 4; const t = pair(1); setPair(1, hl()); setPair(2, t); break; }
                case 0xe3: { cycles += 18; const t = rw(sp); ww(sp, hl()); setPair(2, t); break; }
                default: bad();
            }
        }
        if (interrupted && sp === interrupted.sp) {
            if (state() !== interrupted.state) throw new Error(`sim: interrupt changed ${interrupted.state} to ${state()}`);
            interrupted = null;
        }
        if (canInterrupt && enabled && interrupts && cycles >= due) {
            enabled = false;
            taken++;
            cycles += 11;
            interrupted = { sp, state: state() };
            push(pc);
            pc = 8 * interrupts.n;
        }
    }
    throw new Error(`sim: no HLT within ${maxCycles} cycles`);
}

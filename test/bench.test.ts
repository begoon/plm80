import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runPlm, type Run } from "./sim.ts";

/*  Speed and size guard.  Limits are the current figures: a change that
    crosses one should explain why, and an improvement should lower it.  Run with BENCH=1 to print the figures.                   */

const example = (name: string): string => readFileSync(`docs/examples/${name}.plm`, "utf8");
const bytes = (r: Run, at: number, n: number): number[] => [...r.mem.subarray(at, at + n)];

type Bench = { name: string; source: string; cycles: number; size: number; check(r: Run): void };

const BENCHES: Bench[] = [
    {
        name: "sum", source: example("sum").replace("DECLARE RESULT BYTE;", "DECLARE RESULT BYTE AT (0E000H);"),
        cycles: 1_322, size: 85,
        check: (r) => expect(r.byte(0xe000)).toBe(36),
    },
    {
        name: "videomem", source: example("videomem"), cycles: 381_543, size: 55,
        check: (r) => expect(bytes(r, 0x76d0, 2340)).toEqual(Array.from({ length: 2340 }, (_, i) => i & 0xff)),
    },
    {
        name: "sieve", cycles: 653_523, size: 1149,
        source: `
            DECLARE F BYTE(1000); DECLARE (I, J) ADDRESS; DECLARE N ADDRESS AT (0E000H);
            N = 0;
            DO I = 0 TO 999; F(I) = 1; END;
            DO I = 2 TO 999;
                IF F(I) = 1 THEN DO;
                    N = N + 1;
                    J = I + I;
                    DO WHILE J < 1000; F(J) = 0; J = J + I; END;
                END;
            END;`,
        check: (r) => expect(r.word(0xe000)).toBe(168),
    },
    {
        name: "bubble", cycles: 232_123, size: 170,
        source: `
            DECLARE A BYTE(32) AT (0E000H); DECLARE (I, J, T) BYTE;
            DO I = 0 TO 31; A(I) = (I * 37 + 11) AND 0FFH; END;
            DO I = 0 TO 30;
                DO J = 0 TO 30;
                    IF A(J) > A(J + 1) THEN DO; T = A(J); A(J) = A(J + 1); A(J + 1) = T; END;
                END;
            END;`,
        check: (r) => {
            const want = Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 0xff).sort((a, b) => a - b);
            expect(bytes(r, 0xe000, 32)).toEqual(want);
        },
    },
    {
        name: "strlen", cycles: 3_325, size: 93,
        source: `
            DECLARE MEM BYTE(65535) AT (0); DECLARE S BYTE(40) INITIAL('THE QUICK BROWN FOX JUMPS OVER', 0);
            DECLARE L ADDRESS AT (0E000H);
            LEN: PROCEDURE (P) ADDRESS;
                DECLARE (P, N) ADDRESS;
                N = 0; DO WHILE MEM(P + N) <> 0; N = N + 1; END; RETURN N;
            END LEN;
            L = LEN(.S);`,
        check: (r) => expect(r.word(0xe000)).toBe(30),
    },
    {
        name: "decimal", cycles: 22_266, size: 118,
        source: `
            DECLARE O BYTE(5) AT (0E000H); DECLARE V ADDRESS; DECLARE I BYTE;
            V = 54321; I = 5;
            DO WHILE I > 0; I = I - 1; O(I) = V MOD 10 + 30H; V = V / 10; END;`,
        check: (r) => expect(String.fromCharCode(...bytes(r, 0xe000, 5))).toBe("54321"),
    },
];

for (const b of BENCHES) {
    test(`${b.name} is correct and within ${b.cycles} cycles, ${b.size} bytes`, () => {
        const r = runPlm(b.source, 2_000_000);
        if (process.env.BENCH) console.log(b.name.padEnd(10), "cycles", r.cycles, "bytes", r.size);
        b.check(r);
        expect(r.cycles).toBeLessThanOrEqual(b.cycles);
        expect(r.size).toBeLessThanOrEqual(b.size);
    });
}

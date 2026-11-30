// Provably fair randomness: xoshiro128** seeded through splitmix32.
// Every random draw in a run comes from a stream named by (seed, purpose, indices),
// so the deal for a blind never depends on what you bought or rerolled.

const u32 = (x: number) => x >>> 0;

/** FNV-1a over UTF-16 code units, folded through splitmix32. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return u32(h);
}

function splitmix32(state: { s: number }): number {
  state.s = u32(state.s + 0x9e3779b9);
  let z = state.s;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return u32(z ^ (z >>> 16));
}

const rotl = (x: number, k: number) => u32((x << k) | (x >>> (32 - k)));

export class Rng {
  private s: Uint32Array;
  constructor(seed: number) {
    const st = { s: u32(seed) };
    this.s = new Uint32Array([splitmix32(st), splitmix32(st), splitmix32(st), splitmix32(st)]);
    if (this.s.every((v) => v === 0)) this.s[0] = 1;
  }
  /** Next uint32 (xoshiro128**). */
  next(): number {
    const s = this.s;
    const result = u32(Math.imul(rotl(u32(Math.imul(s[1], 5)), 7), 9));
    const t = u32(s[1] << 9);
    s[2] ^= s[0];
    s[3] ^= s[1];
    s[1] ^= s[2];
    s[0] ^= s[3];
    s[2] ^= t;
    s[3] = rotl(s[3], 11);
    return result;
  }
  /** Unbiased integer in [0, n). */
  int(n: number): number {
    if (n <= 0) throw new Error("int(n) needs n > 0");
    const limit = u32(0x100000000 - (0x100000000 % n));
    let x: number;
    do x = this.next();
    while (limit !== 0 && x >= limit);
    return x % n;
  }
  /** Fisher–Yates, returns a new array. */
  shuffle<T>(xs: readonly T[]): T[] {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

/** Independent stream for one purpose within one run. */
export function stream(seed: string, ...path: (string | number)[]): Rng {
  return new Rng(hashString([seed, ...path].join("/")));
}

/** Daily seed: everyone playing on the same UTC day gets the same run. */
export function dailySeed(date: Date = new Date()): string {
  return "daily-" + date.toISOString().slice(0, 10);
}

// Seeded random numbers. Every simulation in Morph Hunter is a pure function of (inputs, seed).

/** FNV-1a over the parts, as an unsigned 32-bit integer. Used to derive independent streams from labels. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export type Rng = {
  /** Uniform in the open interval (0, 1). */
  next(): number;
  /** Integer in [0, n). */
  int(n: number): number;
};

/** xoshiro128** seeded through splitmix32. */
export function makeRng(seed: number | string): Rng {
  let s = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
  const split = (): number => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = split(), b = split(), c = split(), d = split();
  if ((a | b | c | d) === 0) a = 1;
  const rotl = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0;
  const nextU32 = (): number => {
    const result = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0;
    const t = (b << 9) >>> 0;
    c ^= a; d ^= b; b ^= c; a ^= d; c ^= t;
    d = rotl(d, 11);
    return result;
  };
  return {
    next: () => (nextU32() + 0.5) / 4294967296,
    int: (n: number) => Math.floor(((nextU32() + 0.5) / 4294967296) * n),
  };
}

/**
 * n stratified uniforms in (0,1): one per stratum, in shuffled order (a one-dimensional Latin hypercube).
 * The same (seed, label) always gives the same column, which is how two models that share an input share its draws.
 */
export function stratifiedUniforms(n: number, seed: number, label: string): Float64Array {
  const rng = makeRng(hashSeed(seed, label));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = (i + rng.next()) / n;
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

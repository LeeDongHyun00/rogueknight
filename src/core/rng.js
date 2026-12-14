// Deterministic RNG (mulberry32). Use ctx.rand for anything that affects visuals,
// so captures are reproducible across runs.
export function makeRng(seed = 1337) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rand.range = (lo, hi) => lo + (hi - lo) * rand();
  rand.fork = (s) => makeRng((seed * 9301 + s * 49297) >>> 0);
  return rand;
}

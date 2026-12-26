// Finds tempo and first beat of a song. Made for dance music with one steady tempo; anything else can be corrected by hand.
const RATE = 500, REACH = 12; // steps per second of the loudness curve, and how many of them it looks to each side

/** How much louder the song gets at every moment, mostly in the bass, where the kick drum is. */
function attacks(samples, rate) {
  const hop = rate / RATE, n = Math.floor(samples.length / hop), power = new Float32Array(n), out = new Float32Array(n), a = 1 - Math.exp(-2 * Math.PI * 160 / rate);
  let low = 0, at = 0, mean = 0;
  for (let i = 0; i < n; i++) {
    let bass = 0, all = 0;
    const end = Math.floor((i + 1) * hop), count = end - at || 1;
    for (; at < end; at++) { low += a * (samples[at] - low); bass += low * low; all += samples[at] * samples[at]; }
    power[i] = (bass * 4 + all * 0.3) / count;
    mean += power[i] / n;
  }
  // A bass note goes up and down itself, and notes that sound together beat against each other. So the loudness is taken over 50 ms, most of
  // it from the middle. What is well below the average does not count: only a real hit stands out, not a ripple in a quiet part.
  let before = null;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -REACH; j <= REACH; j++) s += power[Math.min(n - 1, Math.max(0, i + j))] * (REACH + 1 - Math.abs(j));
    const loud = Math.log10(mean * 0.5 + s / (REACH + 1) ** 2 + 1e-9);
    out[i] = Math.max(0, loud - (before ?? loud));
    before = loud;
  }
  return out;
}

/** How strongly the curve repeats `bpm` times a minute. */
function strength(env, bpm) {
  let sum = 0;
  for (const [k, weight] of [[1, 1], [2, 0.7], [4, 0.5]]) {
    const step = 2 * Math.PI * k * bpm / 60 / RATE, c = Math.cos(step), s = Math.sin(step);
    let x = 1, y = 0, re = 0, im = 0;
    for (let i = 0; i < env.length; i++) { re += env[i] * x; im += env[i] * y; const nx = x * c - y * s; y = x * s + y * c; x = nx; }
    sum += weight * Math.hypot(re, im);
  }
  return sum;
}

export function findBeat(samples, rate) {
  const env = attacks(samples, rate);
  if (env.length < RATE * 8) return null;
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  if (mean < 1e-6) return null;
  const flat = env.map((v) => v - mean), corr = (lag) => { let s = 0; for (let i = lag; i < flat.length; i += 2) s += flat[i] * flat[i - lag]; return s / (flat.length - lag); };
  const likely = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 125) / 0.7) ** 2), lags = [];
  for (let lag = Math.floor(RATE * 60 / 185); lag <= RATE * 60 / 70; lag++) { const bpm = 60 * RATE / lag; lags.push({ bpm, score: (corr(lag) + 0.5 * corr(lag * 2) + 0.5 * corr(lag * 4)) * likely(bpm) }); }
  // The best few that are not next to each other. Which of them the whole song really follows decides.
  const few = [];
  for (const l of lags.sort((a, b) => b.score - a.score)) { if (few.length === 5) break; if (few.every((f) => Math.abs(f.bpm - l.bpm) > 3)) few.push(l); }
  let bpm = few[0].bpm, top = -Infinity;
  for (const f of few) for (let x = f.bpm - 1.2; x <= f.bpm + 1.2; x += 0.04) { const s = strength(env, x) * likely(x); if (s > top) { top = s; bpm = x; } }
  for (const [reach, step] of [[1.2, 0.04], [0.06, 0.004]]) {
    const mid = bpm; top = -Infinity;
    for (let x = mid - reach; x <= mid + reach; x += step) { const s = strength(env, x); if (s > top) { top = s; bpm = x; } }
  }
  const whole = Math.round(bpm);
  if (Math.abs(bpm - whole) < 0.06 && strength(env, whole) > top * 0.97) bpm = whole;

  // Lay all beats on top of each other: the moment where it gets louder is the beat.
  const period = 60 * RATE / bpm, bins = Math.round(period), fold = new Float32Array(bins);
  for (let i = 0; i < env.length; i++) fold[Math.floor((i % period) / period * bins) % bins] += env[i];
  let peak = 0;
  for (let i = 1; i < bins; i++) if (fold[i] > fold[peak]) peak = i;
  let from = peak; // the start of the rise, not its middle. Then a bit on, because the loudness looks ahead
  while (peak - from < 20 && fold[(from - 1 + bins) % bins] > fold[peak] * 0.5) from--;
  const middle = (from + peak) / 2 + 7, first = ((middle + bins) % bins) / bins * period / RATE * 1000;
  return { bpm: Math.round(bpm * 1000) / 1000, first: Math.max(1, Math.round(first)) };
}

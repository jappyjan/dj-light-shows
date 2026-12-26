// Finds the parts of a song from how it is built, not from how loud it is. The same song always gives the same parts.
//
// 1. Every beat is described by its sound: how much there is in several bands, the shape of the spectrum, and the harmony.
// 2. The song is cut where that changes for good: of all ways to cut it into stretches of bars, the one in which every stretch is most like
//    itself is taken (dynamic programming). Cuts that fit phrases of 8 and 4 bars cost less.
// 3. Stretches that sound alike are recognised as the same section, by comparing every one with every other.
// 4. Names come from rules about bass, energy and how they rise. Where the rules do not fit, the parts are only numbered, and `sure` is false.
const RATE = 11025, SIZE = 1024, BANDS = [[30, 60], [60, 120], [120, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 3500], [3500, 5400]], CHROMA = 12;

/** Real FFT of a power of two, in place. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = -2 * Math.PI / size;
    for (let k = 0; k < half; k++) { const c = Math.cos(step * k), s = Math.sin(step * k); for (let i = k; i < n; i += size) { const j = i + half, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } }
  }
}

/** One sound description per beat: 8 bands in dB, 12 for harmony, then loudness. */
function describe(samples, rate, bpm, first) {
  const step = rate / RATE, beat = 60 / bpm, start = first / 1000, count = Math.floor((samples.length / rate - start) / beat), hann = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE)), out = [];
  const band = new Int8Array(SIZE / 2).fill(-1), note = new Int8Array(SIZE / 2).fill(-1);
  for (let k = 1; k < SIZE / 2; k++) { const f = k * RATE / SIZE; band[k] = BANDS.findIndex(([a, b]) => f >= a && f < b); if (f > 180 && f < 1800) note[k] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  const wide = Math.max(1, Math.round(step));
  for (let b = 0; b < count; b++) {
    const bands = new Float64Array(BANDS.length), chroma = new Float64Array(CHROMA), from = (start + b * beat) * rate, frames = 4;
    for (let f = 0; f < frames; f++) {
      const re = new Float64Array(SIZE), im = new Float64Array(SIZE), at = from + f / frames * beat * rate;
      for (let i = 0; i < SIZE; i++) { let v = 0; const x = Math.floor(at + i * step); for (let j = 0; j < wide; j++) v += samples[x + j] ?? 0; re[i] = v / wide * hann[i]; }
      fft(re, im);
      for (let k = 1; k < SIZE / 2; k++) { const p = re[k] * re[k] + im[k] * im[k]; if (band[k] >= 0) bands[band[k]] += p; if (note[k] >= 0) chroma[note[k]] += Math.sqrt(p); }
    }
    const all = bands.reduce((a, c) => a + c, 0), sum = chroma.reduce((a, c) => a + c, 0) || 1;
    out.push({ bands: Array.from(bands, (v) => v / frames), chroma: Array.from(chroma, (v) => v / sum), power: all / frames });
  }
  return out;
}

const mean = (list) => list.reduce((a, c) => a + c, 0) / (list.length || 1), db = (v, top) => 10 * Math.log10(v / top + 1e-4);

/** Vectors that can be compared: bands in dB, and harmony, each about as important as the other. */
function vectors(beats) {
  const top = Math.max(1e-12, ...beats.map((b) => b.power));
  return beats.map((b) => {
    const bands = b.bands.map((v) => db(v, top)), middle = mean(bands);
    // The first eight say how much there is, the next eight only what it is made of.
    return [...bands.map((v) => v / 40 * 0.6), ...bands.map((v) => (v - middle) / 40), ...b.chroma.map((v) => v * 1.2)];
  });
}
const distance = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };
const average = (list) => list[0].map((_, i) => mean(list.map((v) => v[i])));

/** How many beats later the bars really start (0 to 3): where most of the changes are. Null when nothing says so clearly. */
function barStart(v) {
  const change = v.map((_, i) => (i < 4 || i > v.length - 4 ? 0 : distance(average(v.slice(Math.max(0, i - 8), i)), average(v.slice(i, i + 8))))), sums = [0, 0, 0, 0];
  const peaks = change.map((c, i) => [c, i]).filter(([c, i]) => c > 0 && c >= Math.max(...change.slice(Math.max(0, i - 3), i + 4))).sort((a, b) => b[0] - a[0]).slice(0, 10), base = mean(change);
  for (const [c, i] of peaks) if (c > base * 2) sums[i % 4] += c;
  const best = sums.indexOf(Math.max(...sums)), all = sums.reduce((a, c) => a + c, 0);
  return all > 0 && sums[best] > all * 0.6 ? best : null;
}

/** The best way to cut `bars` into stretches, as a list of where they start. */
function cut(bars) {
  const n = bars.length, dims = bars[0].length, sum = [new Float64Array(dims)], square = [0];
  for (let i = 0; i < n; i++) { const s = Float64Array.from(sum[i]); let q = square[i]; for (let d = 0; d < dims; d++) { s[d] += bars[i][d]; q += bars[i][d] ** 2; } sum.push(s); square.push(q); }
  const inside = (a, z) => { let s = 0; for (let d = 0; d < dims; d++) s += (sum[z][d] - sum[a][d]) ** 2; return Math.max(0, square[z] - square[a] - s / (z - a)); };
  // What two bars next to each other usually differ by says how much a real change has to be.
  const steps = bars.slice(1).map((b, i) => distance(b, bars[i])).sort((a, b) => a - b), usual = steps[Math.floor(steps.length * 0.5)] ?? 0, whole = inside(0, n), price = Math.max(usual * 4, whole * 0.03, 0.02);
  const best = [0], from = [0];
  for (let z = 1; z <= n; z++) {
    best[z] = Infinity;
    for (let a = 0; a < z; a++) {
      if (z - a < 4 && !(a === 0 && z === n) && !(z === n) && a !== 0) continue;
      if (z - a < 2 && n > 2) continue;
      const cost = best[a] + inside(a, z) + (a ? price * (a % 8 === 0 ? 1 : a % 4 === 0 ? 1.25 : 2.5) : 0);
      if (cost < best[z] - 1e-9) { best[z] = cost; from[z] = a; }
    }
  }
  const out = [];
  for (let z = n; z > 0; z = from[z]) out.unshift(from[z]);
  return { starts: out, explained: whole > 1e-9 ? 1 - out.reduce((s, a, i) => s + inside(a, out[i + 1] ?? n), 0) / whole : 0, whole: whole / n };
}

/** How a value goes from the start of a stretch to its end, from -1 to 1. */
const rise = (list) => { if (list.length < 3) return 0; const n = Math.max(1, Math.floor(list.length / 3)), a = mean(list.slice(0, n)), b = mean(list.slice(-n)); return (b - a) / (Math.max(a, b) || 1); };

/**
 * Parts of a song, in beats from its first beat: { parts: [{ name, from, to, same }], sure, shift }. Parts with the same `same` are the same section
 * again. `shift` is how many beats later the first bar starts than `first` says; the parts are counted from there.
 */
export function findParts(samples, rate, { bpm, first, ms = samples.length / rate * 1000 }) {
  const last = Math.floor((ms - first) * bpm / 60000 * 2) / 2, whole = [{ from: 0, to: last }];
  let beats = describe(samples, rate, bpm, first).slice(0, Math.max(0, Math.floor(last)));
  const numbered = (list) => list.map((p, i) => ({ name: `Part ${i + 1}`, ...p }));
  if (beats.length < 16 || Math.max(...beats.map((b) => b.power)) < 1e-9) return { parts: numbered(whole), sure: false, shift: 0 };
  let v = vectors(beats);
  const shift = barStart(v) ?? 0;
  if (shift) { beats = beats.slice(shift); v = v.slice(shift); }
  const end = last - shift, bars = [];
  for (let i = 0; i + 4 <= v.length; i += 4) bars.push(average(v.slice(i, i + 4)));
  const { starts, explained, whole: spread } = cut(bars), list = starts.map((a, i) => ({ a, z: starts[i + 1] ?? bars.length }));
  if (list.length < 2) {
    // Nothing changes for good. Even pieces are at least something to work with.
    const size = end > 256 ? 64 : 32, out = [];
    for (let at = 0; at < end; at += size) out.push({ from: at, to: Math.min(at + size, end), same: 0 });
    if (out.length > 1 && out.at(-1).to - out.at(-1).from < 16) out.splice(-2, 2, { ...out.at(-2), to: end });
    return { parts: numbered(out), sure: false, shift };
  }

  // The same section again?
  const centre = list.map(({ a, z }) => average(bars.slice(a, z))), near = Math.max(0.01, spread * 0.35), same = [];
  centre.forEach((c, i) => { let best = -1, far = near; for (let j = 0; j < i; j++) { const d = distance(c, centre[j]); if (d < far) { far = d; best = j; } } same[i] = best >= 0 ? same[best] : Math.max(-1, ...same) + 1; });

  const facts = list.map(({ a, z }) => {
    const mine = beats.slice(a * 4, z * 4), low = mine.map((b) => b.bands[0] + b.bands[1]), all = mine.map((b) => b.power), high = mine.map((b) => b.bands.slice(4).reduce((s, x) => s + x, 0));
    return { low: mean(low), all: mean(all), up: Math.max(rise(all), rise(high)), bars: z - a };
  }), topLow = Math.max(...facts.map((f) => f.low)), topAll = Math.max(...facts.map((f) => f.all));
  // A drop has real bass, not just more of very little.
  const drop = facts.map((f) => f.low > topLow * 0.5 && f.all > topAll * 0.5 && f.low > f.all * 0.15), quiet = Math.min(...facts.map((f) => f.all)) < topAll * 0.45 || Math.min(...facts.map((f) => f.low)) < topLow * 0.35, n = list.length;
  const names = facts.map((f, i) => {
    if (drop[i]) return 'Drop';
    if (drop[i + 1] && f.bars <= 16 && f.up > 0.3) return 'Build';
    if (i === 0) return 'Intro';
    if (i === n - 1) return 'Outro';
    if (drop[i + 1] && f.bars <= 8 && i > 1 && !drop[i - 1]) return 'Build';
    return 'Break';
  });
  const sure = quiet && drop.some(Boolean) && !drop.every(Boolean) && explained > 0.35, parts = list.map(({ a, z }, i) => ({ from: a * 4, to: i === n - 1 ? end : z * 4, same: same[i] }));
  return { parts: sure ? parts.map((p, i) => ({ name: names[i], ...p })) : numbered(parts), sure, shift };
}

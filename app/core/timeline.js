// The blocks of the timeline and what they do to a light. A block is { track, from, to, move, colours, every, level }: `from` and `to`
// are beats counted from the first beat of the song, `track` is the row of a light or "row/channel" for a relay.
// How points and colours are written is taken from poc/src/design.js, which a Denon played. The window uses this file for its preview.
import { beatClock, COLOURS } from '../../poc/src/design.js';
import { FULL } from '../../poc/src/script.js';
import { isBox } from './wired.js';

export { beatClock, COLOURS, FULL };
export const MOVES = ['on', 'blink', 'pulse', 'swell', 'fadein', 'fadeout', 'off'];
/** How fast a strobe goes on lights that have no channel for it, in beats. */
export const FLICKER = 0.125;
export const INTENSITY = 4;
/** Colours beside red, green and blue: amber, white and UV, one byte each. */
export const EXTRA = { uv: 0xff00, 'white lamp': 0xff0000, 'amber lamp': 0xff000000 };

/** The movements, in the order of SoundSwitch's numbers (from ss-designer, MIT). */
export const SHAPES = ['Circle', 'Left and right', 'Up and down', 'Wide oval', 'Tall oval', 'Lying eight', 'Standing eight', 'Square', 'Wide triple eight', 'Tall triple eight'];

/** Things that only do something where they have a block of their own. The name counts too: some hazers have an ordinary brightness channel. */
export const RISKY = /laser|haze|hazer|smoke|fog|nebel|dunst/i;
/** Channels that are set to a value for as long as a block lasts. */
export const VALUES = ['relay', 'hazer', 'smoke', 'laser', 'gobo', 'wheel', 'other'];

/** What can be done with a part of a light. `control` is "colour", "uv" (only a UV lamp), "brightness" or null when it has no light to dim. */
export function abilities(light, part) {
  const has = (d) => part.channels.some((c) => c.does === d), risky = RISKY.test(light.name) || RISKY.test(part.name) || part.channels.some((c) => ['hazer', 'smoke', 'laser'].includes(c.does));
  const control = has('red') && has('green') && has('blue') ? 'colour' : has('wheel') && has('brightness') ? 'colour' : has('uv') ? 'uv' : has('brightness') ? 'brightness' : null;
  return {
    control, risky, dims: control !== null && !(control === 'uv' && !has('brightness')), strobes: has('strobe'), lamps: [['uv', 'uv'], ['white', 'white lamp'], ['amber', 'amber lamp']].filter(([d]) => has(d)).map(([, n]) => n), moves: has('pan') || has('tilt'),
    values: part.channels.filter((c) => VALUES.includes(c.does) && !(c.does === 'wheel' && control === 'colour')),
  };
}

/** Everything that gets a row in the timeline, in order. `extra` rows belong to the light with the same `row`. */
export const tracksOf = (lights) => { const short = (l, p) => p.name.replace(` - ${l.name}`, ''), same = (n) => lights.filter((l) => l.parts.length > 1 && l.parts.some((p) => short(l, p) === n)).length > 1; return lights.flatMap((l) => l.parts.flatMap((p) => {
  // A part goes by its own name, unless another light has one that is called the same.
  const a = abilities(l, p), name = l.parts.length > 1 ? (same(short(l, p)) ? p.name : short(l, p)) : l.name, twice = l.parts.length > 1 && name === p.name && name !== short(l, p), common = { light: l.id, row: p.row, of: name, risky: a.risky, dims: false, moves: a.moves };
  return [
    ...(a.control ? [{ ...common, id: String(p.row), name, ...(twice ? { part: short(l, p), whose: l.name } : {}), kind: a.control, dims: a.dims, strobes: a.strobes, lamps: a.lamps, ...(isBox(p) ? { box: `${p.row}/${p.channels.find((c) => c.does === 'uv').at}` } : {}) }] : []),
    ...(a.moves ? [{ ...common, id: `${p.row}/pos`, name: 'Position', kind: 'position', extra: true }, { ...common, id: `${p.row}/shape`, name: 'Movement', kind: 'shape', extra: true }] : []),
    ...a.values.map((c) => ({ ...common, id: `${p.row}/${c.at}`, name: c.name || c.does, kind: c.does === 'relay' ? 'relay' : 'value', ...(c.does === 'relay' ? { of: l.name } : {}), does: c.does, extra: true })),
  ];
})); };
/** The rows above the lights. `main`: a show from SoundSwitch, where lights follow one row. `cues`: the project has saved switches. */
export const commonTracks = (tracks, { main = false, cues = false } = {}) => [
  ...(main ? [{ id: 'main', name: 'All lights', kind: 'colour', dims: true, lamps: Object.keys(EXTRA) }] : []),
  ...(tracks.some((t) => t.kind === 'position') ? [{ id: 'main/pos', name: 'Position', of: 'All moving lights', kind: 'position' }, { id: 'main/shape', name: 'Movement', of: 'All moving lights', kind: 'shape' }] : []),
  ...(cues ? [{ id: 'cues', name: 'Saved switches', of: 'Gobos and more', kind: 'cue' }] : []),
];
export const isLook = (t) => ['colour', 'uv', 'brightness'].includes(t.kind);
/** Positions of all lights and saved switches have no end: they count until the next one. */
export const isEvent = (t) => t.kind === 'cue' || t.id === 'main/pos';
export const valueOf = (b) => (b.value ?? 255) * 0x01010101;

export const argb = (name) => (name in COLOURS ? COLOURS[name] : /^#[0-9a-f]{6}$/i.test(name) ? parseInt(name.slice(1), 16) : 0xffffff);

export function checkBlocks(blocks, tracks) {
  const byTrack = new Map(tracks.map((t) => [t.id, t]));
  for (const b of blocks) {
    const t = byTrack.get(b.track);
    if (!t) throw new Error('The show uses a light that is not there any more');
    if (!(b.from >= 0 && b.to > b.from)) throw new Error(`${t.name}: a block needs a start and an end`);
    if (isLook(t) && !MOVES.includes(b.move)) throw new Error(`${t.name}: unknown move "${b.move}"`);
    if (t.kind === 'shape' && !SHAPES[b.shape]) throw new Error(`${t.name}: unknown movement`);
    if (['value', 'relay'].includes(t.kind) && !(b.value === undefined || (Number.isInteger(b.value) && b.value >= 0 && b.value <= 255))) throw new Error(`${t.name}: the value must be from 0 to 255`);
  }
  for (const [id, t] of byTrack) {
    const mine = blocks.filter((b) => b.track === id).sort((a, b) => a.from - b.from);
    if (mine.some((b, i) => i && b.from < mine[i - 1].to - 1e-6)) throw new Error(`${t.name}: two blocks are on top of each other`);
  }
}

// Points, colours and stretches between two moments. The time `z` itself is not part of it any more.
export function levelAt(keys, t) {
  let lo = -1, hi = keys.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m].t <= t) lo = m; else hi = m; }
  const a = keys[Math.max(0, lo)], b = keys[lo + 1];
  if (!a) return 0;
  return lo < 0 || !b || b.t === a.t ? a.level : Math.round(a.level + (b.level - a.level) * (t - a.t) / (b.t - a.t));
}
export function cutKeys(keys, a, z) {
  if (!keys.length || z <= a) return [];
  const out = keys.filter((k) => k.t >= a && k.t < z);
  if (out[0]?.t !== a) out.unshift({ t: a, level: levelAt(keys, a) });
  if (z !== Infinity && out.at(-1).t < z - 1) out.push({ t: z - 1, level: levelAt(keys, z - 1) });
  return out;
}
export const mix = (a, b, x) => (x <= 0 ? a : x >= 1 ? b : [24, 16, 8, 0].reduce((n, s) => (n + Math.round(((a >>> s) & 255) * (1 - x) + ((b >>> s) & 255) * x) * 2 ** s), 0));
const place = (s, t) => (t - s.start) / (s.end - s.start || 1);
export const cutColours = (list, a, z) => (list ?? []).filter((c) => c.end > a && c.start < z).map((c) => {
  const start = Math.max(c.start, a), end = Math.min(c.end, z), x = place(c, start), y = place(c, end);
  return { start, end, from: mix(c.from, c.to, x), fromExtra: mix(c.fromExtra, c.toExtra, x), to: mix(c.from, c.to, y), toExtra: mix(c.fromExtra, c.toExtra, y) };
});
export const cutStrobes = (list, a, z) => (list ?? []).filter((c) => c.end > a && c.start < z).map((c) => { const start = Math.max(c.start, a), end = Math.min(c.end, z), at = (t) => c.from + (c.to - c.from) * place(c, t); return { ...c, start, end, from: at(start), to: at(end) }; });

/**
 * Brightness points (straight lines in between) and colour blocks of one light. A block with `whole` is a piece of a longer one: its pattern
 * goes on as if nothing had been cut out. `low` is how dark a pulse or swell gets, in percent.
 */
export function lightKeys(blocks, clock, end, track) {
  const keys = [{ t: 0, level: 0 }], colours = [], strobes = [];
  const point = (t, level) => { if (t > keys.at(-1).t && t <= end) keys.push({ t, level }); };
  const jump = (t, level) => { if (t === keys.at(-1).t) keys.at(-1).level = level; else { point(t - 1, keys.at(-1).level); point(t, level); } };
  for (const b of [...blocks].sort((x, y) => x.from - y.from)) {
    // A lamp that cannot dim only gets "on" and "blink", always at full.
    const move = track.dims || b.move === 'off' ? b.move : b.move === 'on' ? 'on' : 'blink', full = track.dims ? Math.round(FULL * ((b.level ?? 100) / 100)) : FULL;
    if (move === 'off') continue;
    const stop = Math.min(clock(b.to), end);
    if (b.whole) {
      const a = clock(b.from), all = lightKeys([{ ...b, ...b.whole, whole: undefined }], clock, end, track), mine = a < stop ? cutKeys(all.keys, a, stop) : [];
      mine.forEach((k, i) => (i ? point(k.t, k.level) : jump(k.t, k.level)));
      colours.push(...cutColours(all.colours, a, stop)); strobes.push(...cutStrobes(all.strobes, a, stop));
      if (keys.at(-1).level) jump(stop, 0);
      continue;
    }
    const low = Math.round(full * (b.low ?? 0) / 100);
    if (b.strobe && track.dims) strobes.push({ start: clock(b.from), end: stop, from: b.strobe, to: b.strobe });
    if (move === 'fadein') { jump(clock(b.from), low); point(stop - 1, full); }
    if (move === 'fadeout') { jump(clock(b.from), full); point(stop - 1, low); }
    const every = b.every || (move === 'swell' ? 4 : 1), names = track.kind === 'uv' ? ['uv'] : track.kind === 'brightness' ? [] : b.colours?.length ? b.colours : ['white'];
    for (let i = 0; b.from + i * every < b.to; i++) {
      const from = b.from + i * every, to = Math.min(from + every, b.to), t = clock(from), next = clock(to);
      if (next > end) break;
      if (names.length) {
        // A colour is held, or goes over into the next one. A blink is dark every second time, which takes no colour.
        const paint = (name) => (EXTRA[name] ? [0, EXTRA[name]] : [(0xff000000 | argb(name)) >>> 0, 0]), n = move === 'blink' ? i >> 1 : i, [colour, extra] = paint(names[n % names.length]), [to, toExtra] = b.blend ? paint(names[(n + 1) % names.length]) : [colour, extra], before = colours.at(-1);
        if (!b.blend && before?.end === t && before.from === colour && before.fromExtra === extra && before.to === colour && before.toExtra === extra) before.end = next;
        else colours.push({ start: t, end: next, from: colour, fromExtra: extra, to, toExtra });
      }
      if (move === 'fadein' || move === 'fadeout') continue;
      if (move === 'on') { if (keys.at(-1).level !== full) jump(t, full); }
      else if (move === 'blink') { const level = i % 2 ? 0 : full; if (keys.at(-1).level !== level) jump(t, level); }
      else if (move === 'pulse') { jump(t, full); point(next - 2, low); }
      else { jump(t, low); point(clock((from + to) / 2), full); point(next - 2, low); }
    }
    if (keys.at(-1).level) jump(Math.min(clock(b.to), end), 0);
  }
  if (keys.at(-1).t < end) keys.push({ t: end, level: 0 });
  return { keys, colours, strobes };
}

/** A movement block as SoundSwitch stores it: speed and size from 0 to 1, at the start and at the end. */
export const shapeOf = (b, start, end) => ({ params: [b.speed ?? 40, b.speedTo ?? b.speed ?? 40, b.size ?? 40, b.sizeTo ?? b.size ?? 40].map((x) => x / 100), flag: b.reverse ? 1 : 0, start, end, kind: b.shape });

/**
 * The channels that are set to a value, as moments: { t, values: [{ track, value }] }. A value stays until it is set again. In a new show the
 * first moment sets everything the show uses to 0. `before(track, t)` says what an opened show does itself, which comes back after a block.
 */
export function valueStates(blocks, tracks, clock, end, before = null, others = []) {
  const used = tracks.filter((t) => ['relay', 'value'].includes(t.kind) && blocks.some((b) => b.track === t.id));
  if (!used.length) return [];
  const spans = blocks.flatMap((b) => { const t = used.find((x) => x.id === b.track); return t ? [{ track: t, from: Math.min(clock(b.from), end), to: Math.min(clock(b.to), end), value: valueOf(b) }] : []; });
  // Where the opened show sets something itself inside a block, the block says it again right after.
  const again = others.filter((t) => spans.some((s) => s.from <= t && t < s.to)).map((t) => t + 1);
  const times = [...new Set([...(before ? [] : [0, end]), ...spans.flatMap((s) => [s.from, s.to]), ...again])].sort((a, b) => a - b), out = [];
  for (const t of times) {
    const values = used.flatMap((track) => {
      const mine = spans.find((s) => s.track === track && s.from <= t && t < s.to);
      if (before && !mine && !spans.some((s) => s.track === track && s.to === t)) return [];
      return [{ track, value: t >= end && !before ? 0 : mine ? mine.value : before ? before(track, t) : 0 }];
    });
    const key = JSON.stringify(values.map((v) => [v.track.id, v.value]));
    if (values.length && (again.includes(t) || out.at(-1)?.key !== key)) out.push({ t, key, values });
  }
  return out;
}

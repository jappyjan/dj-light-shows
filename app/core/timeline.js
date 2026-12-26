// The blocks of the timeline and what they do to a light. A block is { track, from, to, move, colours, every, level }: `from` and `to`
// are beats counted from the first beat of the song, `track` is the row of a light or "row/channel" for a relay.
// How points and colours are written is taken from poc/src/design.js, which a Denon played. The window uses this file for its preview.
import { beatClock, COLOURS } from '../../poc/src/design.js';
import { FULL } from '../../poc/src/script.js';

export { beatClock, COLOURS, FULL };
export const MOVES = ['on', 'blink', 'pulse', 'swell'];
export const INTENSITY = 4, ON = 0xffffffff;
/** Colours beside red, green and blue: amber, white and UV, one byte each. */
const EXTRA = { uv: 0xff00 };

/** Things that must never start by accident. The name counts too: some hazers have an ordinary brightness channel. */
const RISKY = /laser|haze|hazer|smoke|fog|nebel|dunst/i;

/**
 * What the app may do with a part of a light. `control` is "colour", "uv" (only a UV lamp), "brightness" or null: hazers, lasers and
 * everything that is not understood stay dark, and nothing in a show can change that.
 */
export function abilities(light, part) {
  const has = (d) => part.channels.some((c) => c.does === d), risky = RISKY.test(light.name) || RISKY.test(part.name) || part.channels.some((c) => ['hazer', 'smoke', 'laser'].includes(c.does));
  const control = risky ? null : has('red') && has('green') && has('blue') ? 'colour' : has('wheel') && has('brightness') ? 'colour' : has('uv') ? 'uv' : has('brightness') ? 'brightness' : null;
  return { control, risky, dims: control !== null && !(control === 'uv' && !has('brightness')), uv: has('uv'), relays: risky ? [] : part.channels.filter((c) => c.does === 'relay').map((c) => ({ at: c.at, name: c.name })) };
}

/** Everything that gets a row in the timeline, in order. */
export const tracksOf = (lights) => lights.flatMap((l) => l.parts.flatMap((p) => {
  const a = abilities(l, p), name = l.parts.length > 1 ? p.name.replace(` - ${l.name}`, '') : l.name, common = { light: l.id, row: p.row };
  return [{ ...common, id: String(p.row), name, kind: a.control ?? (a.risky ? 'locked' : a.relays.length ? null : 'unknown'), dims: a.dims, uv: a.uv, risky: a.risky },
    ...a.relays.map((r) => ({ ...common, id: `${p.row}/${r.at}`, name: r.name, kind: 'relay', dims: false }))].filter((t) => t.kind);
}));

const argb = (name) => (name in COLOURS ? COLOURS[name] : /^#[0-9a-f]{6}$/i.test(name) ? parseInt(name.slice(1), 16) : 0xffffff);

export function checkBlocks(blocks, tracks) {
  const byTrack = new Map(tracks.map((t) => [t.id, t]));
  for (const b of blocks) {
    const t = byTrack.get(b.track);
    if (!t) throw new Error('The show uses a light that is not there any more');
    if (t.kind === 'locked' || t.kind === 'unknown') throw new Error(`${t.name} cannot be used in a show`);
    if (!(b.from >= 0 && b.to > b.from)) throw new Error(`${t.name}: a block needs a start and an end`);
    if (t.kind !== 'relay' && !MOVES.includes(b.move)) throw new Error(`${t.name}: unknown move "${b.move}"`);
  }
  for (const [id, t] of byTrack) {
    const mine = blocks.filter((b) => b.track === id).sort((a, b) => a.from - b.from);
    if (mine.some((b, i) => i && b.from < mine[i - 1].to)) throw new Error(`${t.name}: two blocks are on top of each other`);
  }
}

/** Brightness points (straight lines in between) and colour blocks of one light. */
export function lightKeys(blocks, clock, end, track) {
  const keys = [{ t: 0, level: 0 }], colours = [];
  const point = (t, level) => { if (t > keys.at(-1).t && t <= end) keys.push({ t, level }); };
  const jump = (t, level) => { if (t === keys.at(-1).t) keys.at(-1).level = level; else { point(t - 1, keys.at(-1).level); point(t, level); } };
  for (const b of [...blocks].sort((x, y) => x.from - y.from)) {
    // A lamp that cannot dim only gets "on" and "blink", always at full.
    const move = track.dims ? b.move : b.move === 'on' ? 'on' : 'blink', full = track.dims ? Math.round(FULL * ((b.level ?? 100) / 100)) : FULL;
    const every = b.every || (move === 'swell' ? 4 : 1), names = track.kind === 'uv' ? ['uv'] : track.kind === 'brightness' ? [] : b.colours?.length ? b.colours : ['white'];
    for (let i = 0; b.from + i * every < b.to; i++) {
      const from = b.from + i * every, to = Math.min(from + every, b.to), t = clock(from), next = clock(to);
      if (next > end) break;
      if (names.length) {
        const name = names[i % names.length], extra = EXTRA[name] ?? 0, colour = extra ? 0 : (0xff000000 | argb(name)) >>> 0, before = colours.at(-1);
        if (before?.end === t && before.from === colour && before.fromExtra === extra) before.end = next;
        else colours.push({ start: t, end: next, from: colour, fromExtra: extra, to: colour, toExtra: extra });
      }
      if (move === 'on') { if (keys.at(-1).level !== full) jump(t, full); }
      else if (move === 'blink') { const level = i % 2 ? 0 : full; if (keys.at(-1).level !== level) jump(t, level); }
      else if (move === 'pulse') { jump(t, full); point(next - 2, 0); }
      else { jump(t, 0); point(clock((from + to) / 2), full); point(next - 2, 0); }
    }
    if (keys.at(-1).level) jump(Math.min(clock(b.to), end), 0);
  }
  if (keys.at(-1).t < end) keys.push({ t: end, level: 0 });
  return { keys, colours };
}

/** Which relays are on when. Every change names all relays of the show, so that no state is left over from before. */
export function relayStates(blocks, tracks, clock, end) {
  const relays = tracks.filter((t) => t.kind === 'relay' && blocks.some((b) => b.track === t.id));
  if (!relays.length) return [];
  const spans = blocks.filter((b) => relays.some((r) => r.id === b.track)).map((b) => ({ track: b.track, from: Math.min(clock(b.from), end), to: Math.min(clock(b.to), end) }));
  const times = [...new Set([0, end, ...spans.flatMap((s) => [s.from, s.to])])].sort((a, b) => a - b), out = [];
  for (const t of times) {
    const on = relays.map((r) => t < end && spans.some((s) => s.track === r.id && s.from <= t && t < s.to)), key = on.join();
    if (out.at(-1)?.key !== key) out.push({ t, key, on, relays });
  }
  return out;
}

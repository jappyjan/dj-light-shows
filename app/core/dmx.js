// What the values of 512 channels mean for the lights, and which values a show gives them at a moment. The live picture while editing and the
// live view of a player both go through `meaning`, so they show the same thing. The window uses this file.
//
// `ranges`, for the values that are sent, is only what the light setup itself says: { "row/at": [{ from, to, argb, kind }] }. What the library
// knows about a device is in `means`, and only counts for what the values look like.
import { levelAt, lookAt } from './original.js';
import { FULL } from './timeline.js';
import { thingsOf, wireLevel, wireState } from './wired.js';

/** Kinds of ranges, as SoundSwitch numbers them. */
const OPEN = 43, STROBE = 46;
const WARM = [255, 227, 176], WHITE = [255, 255, 255];
/** How the lamps beside red, green and blue look on a screen. */
const LAMPS = { white: [255, 244, 229], amber: [255, 140, 26], uv: [123, 45, 255] };
/** The same for the names the lamps have in a block. */
export const LAMP_COLOURS = { 'white lamp': LAMPS.white, 'amber lamp': LAMPS.amber, uv: LAMPS.uv };
/** Red, green and blue from 0 to 255 together with the other lamps, `share(does)` from 0 to 1. Can go over 255. */
const mixed = (rgb, share) => rgb.map((v, i) => Object.entries(LAMPS).reduce((n, [d, lamp]) => n + share(d) * lamp[i], v));
/** A colour as SoundSwitch keeps it, with its amber, white and UV lamps, as one colour for the screen. */
export const screenColour = (colour, extra) => mixed([16, 8, 0].map((s) => (colour >>> s) & 255), (d) => ((extra >>> { amber: 24, white: 16, uv: 8 }[d]) & 255) / 255).map((v) => Math.min(255, Math.round(v)));
const clamp = (x) => Math.max(0, Math.min(1, x));

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), LIT = ['red', 'green', 'blue', 'white', 'amber', 'uv'];
/** How far a value is in its range, or how fast that is, from 0 to 1. */
const within = (r, v) => { const x = (v - r.from) / Math.max(1, r.to - r.from); return r.speed === -1 ? 1 - x : r.speed ? x : 0.5; }, fast = (r, v) => Math.max(0.05, within(r, v));

/**
 * What every part of every light does, as a Map from row to
 *   { level, colour, strobe, pan, tilt, relays, haze, smoke, laser, gobo }   and, where the values are known,
 *   flash    how `strobe` goes: "strobe", "pulse" or "random"
 *   colours  several at once, for a laser or a split colour
 *   cycle    { way, speed, jump } when it goes through colours by itself, `jump` in steps
 *   wash     a programme on a laser channel that leaves the laser off, so other lamps are on
 *   pattern  { name, shape, image, shake, scroll }: what is in the beam. `image` is a picture that somebody chose
 *   turn     how fast it turns, from -1 to 1. Below 0 is counterclockwise
 *   text     what cannot be drawn, such as "Preset 3"
 * `means` is from explain() in devices.js. How it moves is in motion.js. What is connected to relays is in there too, by its own key, when
 * `wired` says what that is (see wired.js).
 */
export function meaning(values, lights, means = {}, wired = null) {
  const out = new Map();
  for (const l of lights) {
    for (const p of l.parts) out.set(p.row, partOf(values, l, p, means));
    // One part can dim all the others, and move them.
    const lead = l.parts.find((p) => means[`${p.row}/master`]), m = lead && out.get(lead.row);
    if (!m) continue;
    for (const p of l.parts) if (p !== lead) {
      const s = out.get(p.row);
      if (m.macro) Object.assign(s, { colour: m.colour, colours: m.colours, cycle: m.cycle, level: 1 });
      const by = lead.channels.some((c) => c.does === 'brightness') ? m.level : m.closed ? 0 : 1;
      s.level *= by; s.laser *= by;
      if (!s.pattern && m.pattern) { s.pattern = m.pattern; s.text ??= m.pattern.name; }
      if (!s.strobe) { s.strobe = m.strobe; s.flash = m.flash; }
      s.pan ??= m.pan; s.tilt ??= m.tilt;
    }
    m.level = 0;
  }
  for (const t of thingsOf(lights, wired)) { const s = wireState(t.wire, wireLevel(t.wire, values[t.n] ?? 0, means[t.id])); for (const p of t.parts) out.set(p.row, s); }
  return out;
}

function partOf(values, l, p, means) {
  const raw = (c) => values[l.address + c.at] ?? 0, of = (does) => p.channels.find((c) => c.does === does), share = (does) => { const c = of(does); return c ? raw(c) / 255 : 0; };
  const fine = (does) => { const c = of(does); if (!c) return null; return c.fine !== undefined && c.fine !== c.at ? (raw(c) * 256 + (values[l.address + c.fine] ?? 0)) / 65535 : raw(c) / 255; };
  const s = { level: 0, colour: WHITE, strobe: 0, pan: fine('pan'), tilt: fine('tilt'), relays: p.channels.filter((c) => c.does === 'relay').map((c) => ({ name: c.name, on: raw(c) > 127 })), haze: share('hazer'), smoke: share('smoke'), laser: Math.max(0, ...p.channels.filter((c) => c.does === 'laser').map((c) => raw(c) / 255)), gobo: of('gobo') ? raw(of('gobo')) : 0 };
  const known = !!means[`${p.row}/known`], rangesOf = (c) => means[`${p.row}/${c.at}`], at = (c) => rangesOf(c)?.find((r) => r.from <= raw(c) && raw(c) <= r.to), mixes = LIT.filter((d) => of(d)), dimmer = of('brightness') ? share('brightness') : null, wheel = of('wheel');
  const says = known ? p.channels.flatMap((c) => { const r = at(c); return r ? [{ c, r, v: raw(c) }] : []; }) : [], lamps = says.filter((x) => x.r.what === 'lamp');
  if (mixes.length || p.channels.some((c) => known && rangesOf(c)?.some((r) => r.what === 'lamp'))) {
    const sum = mixed(['red', 'green', 'blue'].map((d) => share(d) * 255), share);
    // Several lamps of one colour, each with a channel of its own: together they look like the brightest of them.
    for (const [colour, most] of lamps.reduce((all, { r, v }) => all.set(r.colours[0], Math.max(all.get(r.colours[0]) ?? 0, v / 255)), new Map())) rgb(colour).forEach((v, i) => { sum[i] += v * most; });
    const top = Math.max(...sum);
    // The colour channels say how bright it is, together with the brightness channel where there is one.
    s.colour = top > 0 ? sum.map((v) => Math.round(v / top * 255)) : WHITE;
    s.level = clamp(top / 255) * (dimmer ?? 1);
  } else if (dimmer !== null) {
    s.level = dimmer; s.colour = wheel || s.pan !== null ? WHITE : WARM;
  }
  const paint = (r, v) => { if (r.what === 'colour') { s.colour = rgb(r.colours[0]); if (r.colours.length > 1) s.colours = r.colours.map(rgb); } else s.cycle = { way: r.way ?? 1, speed: fast(r, v), ...(/jump|snap/i.test(r.name) ? { jump: true } : {}) }; };
  const turned = wheel && at(wheel), mixesAll = of('red') && of('green') && of('blue');
  if (turned && (known || !mixes.length) && ['colour', 'colours'].includes(turned.what)) paint(turned, raw(wheel));
  if (known) devicePart();
  const flash = of('strobe');
  if (flash) {
    const v = raw(flash), r = at(flash);
    if (!rangesOf(flash)?.length) s.strobe = v / 255;
    else if (r?.what === 'closed') { s.level = 0; s.closed = true; }
    else if (r?.what === 'level') s.level *= within(r, v);
    else if (r) blink(r, v);
  }
  return s;

  function blink(r, v) { if (['strobe', 'pulse', 'random'].includes(r.what)) { s.strobe = fast(r, v); s.flash = r.what; } }
  function devicePart() {
    // Without a brightness or colour channel the lamp is on, and only a wheel or shutter is in front of it.
    if (!mixes.length && !lamps.length && dimmer === null && (wheel || of('gobo')) && turned?.what !== 'closed') s.level = 1;
    if (turned?.what === 'closed') s.level = 0;
    for (const { c, r, v } of says) {
      if (r.what === 'gobo') s.pattern = { name: r.name, shape: r.shape ?? 'any', ...(r.image ? { image: r.image } : {}), shake: r.shake ? fast(r, v) : 0, scroll: 0 };
      if (r.what === 'gobos') s.pattern = { name: r.name, shape: 'any', shake: 0, scroll: (r.way ?? 1) * fast(r, v) };
      if (r.what === 'turn') s.turn = (r.way ?? 1) * fast(r, v);
      if (['hazer', 'smoke'].includes(c.does) && ['none', 'closed', 'stop'].includes(r.what)) s[c.does === 'hazer' ? 'haze' : 'smoke'] = 0;
      if (c.does === 'gobo' && r.what === 'closed') s.level = 0;
      if (rangesOf(c).some((x) => x.what === 'preset')) { s.colour = WHITE; if (r.what !== 'none') s.text = r.what === 'preset' && r.name === 'Preset' ? `Preset ${v}` : r.name; }
      if (['strobe', 'wheel', 'laser'].includes(c.does)) continue;
      blink(r, v);
      if (c.does === 'gobo') { if (['colour', 'colours'].includes(r.what)) paint(r, v); continue; }
      // A colour of its own instead of red, green and blue, or a programme that goes through some.
      if (['colour', 'colours'].includes(r.what)) { paint(r, v); s.macro = true; s.level = dimmer ?? 1; } else if (r.what === 'closed' && !mixesAll) s.level = 0;
    }
    if (s.pattern) s.text ??= s.pattern.name;
    const beams = p.channels.filter((c) => c.does === 'laser');
    if (!beams.length) return;
    // Which channels turn it on. One for its strobe or for how it turns does nothing by itself.
    const gates = beams.filter((c) => rangesOf(c)?.some((r) => ['closed', 'colour', 'colours', 'level', 'gobo'].includes(r.what))), rest = beams.filter((c) => !rangesOf(c)?.some((r) => ['strobe', 'turn', 'open', 'stop'].includes(r.what))), lit = (c) => { const r = at(c), v = raw(c); return !r ? (v ? 1 : 0) : ['closed', 'none'].includes(r.what) ? 0 : r.what === 'level' ? within(r, v) : 1; };
    s.laser = gates.length ? Math.min(...gates.map(lit)) * (mixes.length ? s.level : dimmer ?? 1) : Math.max(0, ...rest.map((c) => raw(c) / 255)) * (dimmer ?? 1);
    s.level = s.laser;
    if (gates.some((c) => at(c)?.laser === false)) { s.laser = 0; s.wash = true; }
    for (const c of beams) { const r = at(c); if (!r) continue; blink(r, raw(c)); if (['colour', 'colours'].includes(r.what)) paint(r, raw(c)); }
  }
}

const BYTES = 0x01010101;
/** The way of a movement from -1 to 1, in SoundSwitch's order (see SHAPES). `t` counts rounds. */
export const WAYS = [
  (t) => [Math.cos(t), Math.sin(t)], (t) => [Math.cos(t), 0], (t) => [0, Math.cos(t)], (t) => [Math.cos(t), Math.sin(t) / 2], (t) => [Math.cos(t) / 2, Math.sin(t)], (t) => [Math.sin(t), Math.sin(2 * t) / 2], (t) => [Math.sin(2 * t) / 2, Math.sin(t)],
  (t) => { const c = Math.cos(t), s = Math.sin(t), m = Math.max(Math.abs(c), Math.abs(s)); return [c / m * 0.8, s / m * 0.8]; }, (t) => [Math.sin(t), Math.sin(3 * t) / 2], (t) => [Math.sin(3 * t) / 2, Math.sin(t)],
];
/** How far a movement is from its middle. How fast SoundSwitch's speeds really are is not known, so this is only about right. */
function sway(shape, t) {
  const x = clamp((t - shape.start) / (shape.end - shape.start || 1)), [a, b, c, d] = shape.params, speed = a + (b - a) * x, size = c + (d - c) * x, turns = (t - shape.start) / 1000 * (0.05 + 0.75 * (a + speed) / 2);
  const [px, py] = WAYS[shape.kind]?.((shape.flag ? -1 : 1) * turns * 2 * Math.PI) ?? [0, 0];
  return [px * size * 0.35, py * size * 0.35];
}

/**
 * The 512 values a show sends at `t`. `picture` is { show, venue, aims: { position ID: { row: [pan, tilt] } }, cues: [{ t, sets: [[channel, value]] }] },
 * made from the very data that would be saved.
 */
export function dmxAt(picture, lights, ranges, t, into = new Uint8Array(512)) {
  const { show, venue, aims, cues } = picture, rows = show.venues.find((v) => v.guid === venue)?.rows ?? [], byId = new Map(rows.map((r) => [r.id, r]));
  into.fill(0);
  // Saved switches stay until another one sets the same channel.
  for (const c of cues) { if (c.t > t) break; for (const [channel, value] of c.sets) into[channel] = value; }
  for (const l of lights) for (const p of l.parts) {
    const row = byId.get(p.row);
    if (!row) continue;
    const put = (does, share) => { const c = p.channels.find((x) => x.does === does); if (!c) return; if (c.fine !== undefined && c.fine !== c.at) { const v = Math.round(clamp(share) * 65535); into[l.address + c.at] = v >> 8; into[l.address + c.fine] = v & 255; } else into[l.address + c.at] = Math.round(clamp(share) * 255); };
    const has = (does) => p.channels.some((c) => c.does === does), look = lookAt(show, venue, String(p.row), t), dims = has('brightness'), level = Math.min(1, look.level / FULL), by = dims ? 1 : level;
    if (dims) put('brightness', level);
    for (const [does, v] of [['red', look.colour >>> 16], ['green', look.colour >>> 8], ['blue', look.colour], ['amber', look.extra >>> 24], ['white', look.extra >>> 16], ['uv', look.extra >>> 8]]) if (has(does)) put(does, (v & 255) / 255 * by);
    if (has('wheel')) { const c = p.channels.find((x) => x.does === 'wheel'), all = ranges[`${p.row}/${c.at}`]?.filter((x) => x.argb != null) ?? [], far = (x) => [16, 8, 0].reduce((n, s) => n + (((x.argb >>> s) & 255) - ((look.colour >>> s) & 255)) ** 2, 0); if (all.length && (look.colour & 0xffffff)) { const r = all.reduce((a, b) => (far(b) < far(a) ? b : a)); into[l.address + c.at] = r.from + r.to >> 1; } }
    const chain = [];
    for (let r = row; r && !chain.includes(r); r = byId.get(r.owner)) chain.push(r);
    const inside = (list) => list?.find((s) => s.start <= t && t < s.end), all = [...chain, show.main];
    if (has('strobe')) {
      const c = p.channels.find((x) => x.does === 'strobe'), s = all.map((r) => inside(r.strobes)).find(Boolean), known = ranges[`${p.row}/${c.at}`], open = known?.find((x) => x.kind === OPEN), fast = known?.find((x) => x.kind === STROBE);
      const share = s ? clamp((s.from + (s.to - s.from) * (t - s.start) / (s.end - s.start || 1)) / 100) : 0;
      into[l.address + c.at] = share ? (fast ? Math.round(fast.from + share * (fast.to - fast.from)) : Math.round(share * 255)) : open ? open.to : 0;
    }
    if (has('pan') || has('tilt')) {
      const at = (list) => { let hit = null; for (const x of list ?? []) if (x.t <= t) hit = x; return hit; }, own = chain.find((r) => inside(r.positionSpans)), from = own ?? show.main, point = at(from.positions?.at), guid = point && from.positions.presets.find((x) => x.index === point.index)?.guid;
      const [pan, tilt] = (aims[guid]?.[p.row] ?? [0x7fffffff, 0x7fffffff]).map((v) => v / 0xffffffff), shape = all.map((r) => inside(r.shapes)).find(Boolean), [dx, dy] = shape ? sway(shape, t) : [0, 0];
      put('pan', pan + dx); put('tilt', tilt + dy);
    }
  }
  return into;
}
export const byteOf = (value) => Math.round(value / BYTES);
export { levelAt };

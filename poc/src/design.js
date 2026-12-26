// Turns a plan, a short list of "from bar A to bar B do this", into the show of one song.
// The plan is plain JSON so that a person, a fixed recipe or an AI can write it.
import { FULL } from './script.js';

export const COLOURS = { red: 0xff0000, green: 0x00ff00, blue: 0x0000ff, amber: 0xff7a00, yellow: 0xffd000, pink: 0xff00a0, purple: 0x8000ff, cyan: 0x00ffff, white: 0xffffff, black: 0, uv: 0 };
/** Lamps besides red, green and blue: amber, white and UV, one byte each. */
const EXTRA = { uv: 0xff00 };
export const MOVES = ['on', 'blink', 'pulse', 'chase', 'swell'];
const INTENSITY = 4;

/** Song time in ms of a beat; beat 0 is the first beat of bar 1. Follows songs whose tempo changes. */
export function beatClock(tempo) {
  if (!tempo.length || tempo.some((a) => !(a.bpm > 0))) throw new Error('This song has no beat grid');
  const anchors = [];
  let beat = 0;
  tempo.forEach((a, i) => {
    if (i) beat += Math.round((a.t - tempo[i - 1].t) / (60000 / tempo[i - 1].bpm));
    anchors.push({ beat, ...a });
  });
  return (b) => { const a = anchors.findLast((x) => x.beat <= b) ?? anchors[0]; return Math.max(0, Math.round(a.t + (b - a.beat) * (60000 / a.bpm))); };
}

export function checkPlan(plan) {
  if (!Array.isArray(plan?.parts) || !plan.parts.length) throw new Error('The plan needs a list called "parts"');
  let last = 0;
  plan.parts.forEach((p, i) => {
    const where = `Part ${i + 1} of the plan: `;
    const [from, to] = p.bars ?? [];
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) throw new Error(`${where}"bars" must be like [1, 8]`);
    if (from <= last) throw new Error(`${where}bar ${from} is already used by the part before`);
    if (!MOVES.includes(p.move)) throw new Error(`${where}"move" must be one of ${MOVES.join(', ')}`);
    if (!p.colours?.length || p.colours.some((c) => !(c in COLOURS))) throw new Error(`${where}"colours" must be from ${Object.keys(COLOURS).join(', ')}`);
    if (plan.repeat !== undefined && !(Number.isInteger(plan.repeat) && plan.repeat >= to)) throw new Error('"repeat" must be a number of bars that covers all parts');
    if (p.level !== undefined && !(p.level > 0 && p.level <= 100)) throw new Error(`${where}"level" must be from 1 to 100`);
    last = to;
  });
  return plan;
}

/** What one light does: `keys` are brightness points (straight lines in between), `colours` are blocks. */
function lightPart(plan, clock, end, index, count) {
  const keys = [{ t: 0, level: 0 }], colours = [];
  const point = (t, level) => { if (t > keys.at(-1).t && t <= end) keys.push({ t, level }); };
  const jump = (t, level) => { if (t === keys.at(-1).t) keys.at(-1).level = level; else { point(t - 1, keys.at(-1).level); point(t, level); } };
  for (const p of plan.parts) {
    const full = Math.round(FULL * ((p.level ?? 100) / 100));
    for (let b = (p.bars[0] - 1) * 4; b < p.bars[1] * 4; b++) {
      const t = clock(b), next = clock(b + 1);
      if (next > end) break;
      const name = p.colours[(p.move === 'swell' ? Math.floor(b / 4) : b) % p.colours.length], extra = EXTRA[name] ?? 0;
      const colour = extra ? COLOURS[name] : (0xff000000 | COLOURS[name]) >>> 0; // SoundSwitch writes plain UV without the ff in front
      const before = colours.at(-1);
      if (before?.end === t && before.from === colour && before.fromExtra === extra) before.end = next;
      else colours.push({ start: t, end: next, from: colour, fromExtra: extra, to: colour, toExtra: extra });
      if (p.move === 'on') { if (keys.at(-1).level !== full) jump(t, full); }
      else if (p.move === 'blink') { const level = b % 2 ? 0 : full; if (keys.at(-1).level !== level) jump(t, level); } // a beat on, a beat off, for lights that cannot dim
      else if (p.move === 'pulse' || (p.move === 'chase' && b % count === index % count)) { jump(t, full); point(next - 2, 0); }
      else if (p.move === 'swell' && b % 4 === 0) { jump(t, 0); point(clock(b + 2), full); point(clock(b + 4) - 2, 0); }
    }
    const stop = Math.min(clock(p.bars[1] * 4), end);
    if (keys.at(-1).level) jump(stop, 0);
  }
  if (keys.at(-1).t < end) keys.push({ t: end, level: 0 });
  return { keys, colours };
}

/** With `repeat: 8` the parts start again every 8 bars until the song ends. */
function untilEnd(plan, clock, end) {
  if (!plan.repeat) return plan;
  const parts = [];
  for (let bar = 0; clock(bar * 4) < end; bar += plan.repeat) parts.push(...plan.parts.map((p) => ({ ...p, bars: p.bars.map((b) => b + bar) })));
  return { ...plan, parts };
}

const lastMoment = (show) => Math.max(0, ...[show.main, ...show.venues.flatMap((v) => v.rows)].flatMap((r) => [...r.lanes.flatMap((l) => l.keys.map((k) => k.t)), ...[r.active, r.colours, r.strobes, r.positionSpans, r.shapes].flatMap((s) => s?.map((x) => x.end) ?? [])]));

/**
 * A new show. `base` is an existing show of the same project: it says which rows a show needs. Nothing it does is kept.
 * Only lights known to mix colours are used. Everything else (smoke, lasers, moving parts) is held dark for the whole song.
 */
export function designShow(base, plan, lights, { tempo = base.tempo, ms = 0 } = {}) {
  checkPlan(plan);
  const clock = beatClock(tempo), end = ms || lastMoment(base);
  if (end < clock(4)) throw new Error('The length of this song is not known');
  plan = untilEnd(plan, clock, end);
  const black = [{ start: 0, end, from: 0xff000000, fromExtra: 0, to: 0xff000000, toExtra: 0 }];
  const dark = [{ t: 0, level: 0 }, { t: end, level: 0 }], whole = [{ start: 0, end }];
  // SoundSwitch keeps sections that are empty, so an emptied one stays and is not left out.
  const none = (section) => section && [];
  const still = (r) => ({ ...r, strobes: none(r.strobes), positions: r.positions && { ...r.positions, at: [] }, positionSpans: none(r.positionSpans), shapes: none(r.shapes) });
  const brightness = (r, keys) => r.lanes.map((l) => ({ ...l, keys: l.attr === INTENSITY ? keys : [] }));
  const used = [], unused = [];
  const venues = base.venues.map((v) => {
    const usable = v.rows.filter((r) => lights.get(r.id)?.colour === true).map((r) => r.id);
    return { ...v, rows: v.rows.map((r) => {
      const i = usable.indexOf(r.id), light = lights.get(r.id) ?? { id: r.id, name: `Light ${r.id}`, isGroup: false };
      if (i >= 0) used.push(light); else if (!light.isGroup) unused.push(light);
      const part = i >= 0 ? lightPart(plan, clock, end, i, usable.length) : { keys: dark, colours: none(r.colours) };
      return { ...still(r), lanes: brightness(r, part.keys), active: whole, colours: part.colours };
    }) };
  });
  if (!used.length) throw new Error('None of the lights in this project is known to mix colours. Name the ones to use with --also');
  const main = { ...still(base.main), lanes: brightness(base.main, dark), colours: black };
  return { show: { ...base, tempo, venues, main, cues: [], ending: null }, used, unused, end };
}

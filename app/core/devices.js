// The library of devices: what the channels of a device do and what their values mean. It comes with the app (library/) and is only read when
// it is needed. Everything here explains values. What is written into a project, and what a show sends, never depends on a device that was
// only recognised.
//
// A device is { id, maker, name, codes, source, modes: [{ name, size, parts: [{ name, channels: [{ at, fine, does, name, ranges }] }] }] }.
// `does` is one of DOES in lights.js. A range is { from, to, name, what } and, where it makes sense, `colours` (['#rrggbb'], two for a split
// colour), `shape` and `shake` for a gobo, `way` (1 clockwise, -1 the other way) and `speed` (1: faster with higher values, -1: slower).
import fs from 'node:fs';
import path from 'node:path';
import { OWN } from '../library/own.js';
import { DOES, problems } from './lights.js';
import { mainVenue } from './setup.js';

/** What a range can be. "colours" and "gobos" go through several by themselves. */
export const WHAT = ['other', 'none', 'level', 'open', 'closed', 'strobe', 'pulse', 'random', 'colour', 'colours', 'gobo', 'gobos', 'turn', 'stop', 'lamp', 'preset'];
export const SOURCES = { own: 'the maker’s manual', ofl: 'Open Fixture Library', qlc: 'QLC+' };

// --- Reading ------------------------------------------------------------------------------------------------------------------

/** The short form in devices.json: channels and their ranges are only there once per device. See tools/make-library.js. */
export function packed(d) {
  const channels = [], index = new Map(), keep = ({ does, name, ranges }) => { const x = [does, name, ranges.map(({ from, to, name: n, what, ...more }) => [from, to, n, WHAT.indexOf(what), ...(Object.keys(more).length ? [more] : [])])], key = JSON.stringify(x); if (!index.has(key)) { index.set(key, channels.length); channels.push(x); } return index.get(key); };
  const modes = d.modes.map((m) => [m.name, m.size, m.parts.map((p) => [p.name, p.channels.map((c) => [c.at, keep(c), ...(c.fine === undefined ? [] : [c.fine])])])]);
  return [d.id, d.maker, d.name, d.codes, channels, modes];
}
function unpacked([id, maker, name, codes, channels, modes]) {
  const list = channels.map(([does, n, ranges]) => ({ does, name: n, ranges: ranges.map(([from, to, x, what, more]) => ({ from, to, name: x, what: WHAT[what], ...more })) }));
  return { id, maker, name, codes, source: id.split('/')[0], modes: modes.map(([n, size, parts]) => ({ name: n, size, parts: parts.map(([x, own]) => ({ name: x, channels: own.map(([at, i, fine]) => ({ at, ...(fine === undefined ? {} : { fine }), ...list[i] })) })) })) };
}

let all = null;
/** Beside this file while testing, beside the program in the app. */
const FILE = () => [path.join(import.meta.dirname, 'devices.json'), path.join(import.meta.dirname, '../library/devices.json')].find((f) => fs.existsSync(f));
function library() {
  if (all) return all;
  const raw = new Map(), list = [], add = (id, maker, name, codes, get) => { raw.set(id, get); list.push({ id, maker, name, codes, by: makerOf(maker), called: plain(name), words: words(name), keys: codes.map(plain).filter((c) => c.length > 4 && /\d/.test(c)), text: `${maker} ${name} ${codes.join(' ')}`.toLowerCase() }); };
  for (const d of OWN) add(d.id, d.maker, d.name, d.codes, () => d);
  for (const x of JSON.parse(fs.readFileSync(FILE(), 'utf8')).devices) add(x[0], x[1], x[2], x[3], () => unpacked(x));
  return (all = { raw, list });
}
const opened = new Map();
/** One device with everything about it, or null. */
export function deviceOf(id) { if (!opened.has(id)) opened.set(id, library().raw.get(id)?.() ?? null); return opened.get(id); }
export const allDevices = () => library().list.map((d) => deviceOf(d.id));

// --- Finding ------------------------------------------------------------------------------------------------------------------

const flat = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(), plain = (t) => flat(t).replace(/[^a-z0-9]/g, '');
const words = (t) => flat(t).split(/[^a-z0-9]+/).filter(Boolean);
/** "Chauvet", "Chauvet DJ" and "Chauvet Professional" are one maker. */
export const makerOf = (t) => { const w = words(t), rest = w.filter((x) => !['dj', 'professional', 'pro', 'lighting', 'light', 'lights', 'gmbh', 'inc', 'ltd'].includes(x)), key = (rest.length ? rest : w).join(''); return { adj: 'american', americandj: 'american' }[key] ?? key; };

/**
 * The devices whose maker, name or model code has all the words in `text`. The best ones first. With `light` only those that it can be. Without
 * a text, those of one `maker`.
 */
export function searchDevices(text, most = 50, { light = null, maker = null } = {}) {
  const parts = flat(text).split(/\s+/).filter(Boolean), whole = plain(text), by = maker && makerOf(maker);
  if (!whole && !by) return { found: [], more: 0 };
  const hits = library().list.flatMap((d) => {
    if (!whole && d.by !== by) return [];
    const t = flat(d.text), joined = plain(d.text);
    if (!parts.every((p) => t.includes(p) || (plain(p) && joined.includes(plain(p))))) return [];
    if (light && !deviceOf(d.id).modes.some((m) => fits(light, m))) return [];
    return [{ d, rank: d.called === whole || d.codes.some((c) => plain(c) === whole) ? 0 : d.called.startsWith(whole) || joined.startsWith(whole) ? 1 : parts.every((p) => d.words.some((w) => w.startsWith(plain(p)))) ? 2 : 3 }];
  }).sort((a, b) => a.rank - b.rank || a.d.maker.localeCompare(b.d.maker) || a.d.name.localeCompare(b.d.name, 'en', { numeric: true }));
  return { found: hits.slice(0, most).map(({ d }) => ({ id: d.id, maker: d.maker, name: d.name, codes: d.codes })), more: Math.max(0, hits.length - most) };
}

const GENERAL = (does) => !DOES[does];
/** What a project calls these channels can be one or the other. */
const ALIKE = [['smoke', 'hazer'], ['wheel', 'other'], ['brightness', 'other'], ['strobe', 'other'], ['gobo', 'other'], ['smoke', 'other'], ['white', 'other'], ['uv', 'other'], ['amber', 'other'], ['white', 'amber']];
const alike = (a, b) => a === b || GENERAL(a) || ALIKE.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
/** Whether a light can be this device in this mode: as many channels, and none that does something else. */
export function fits(light, mode) {
  if (light.size !== mode.size) return false;
  const at = new Map(), fine = new Map();
  for (const p of mode.parts) for (const c of p.channels) { at.set(c.at, c.does); if (c.fine !== undefined) fine.set(c.fine, c.does); }
  return light.parts.every((p) => p.channels.every((c) => {
    if (c.fine !== undefined && c.fine !== c.at && (at.has(c.fine) || (fine.has(c.fine) && fine.get(c.fine) !== c.does))) return false;
    if (fine.has(c.at)) return GENERAL(c.does) && c.does === 'other';
    return !at.has(c.at) || alike(c.does, at.get(c.at));
  }));
}

/**
 * Which device a light in a project is, going by what the project says about it: { maker, name }. Gives { id, mode } only when exactly one mode
 * of the best fitting name is possible. Other words in the name, such as "(EU) 52 ch", do not matter.
 */
export function recognise(light, { maker, name }) {
  const own = words(name), known = new Set(own);
  for (let i = 0; i < own.length; i++) for (let n = 2; n < 5 && i + n <= own.length; n++) known.add(own.slice(i, i + n).join(''));
  const by = makerOf(maker), here = library().list.filter((d) => d.by === by || (d.by.length > 2 && known.has(d.by)));
  const coded = here.filter((d) => d.keys.some((k) => known.has(k))), called = here.filter((d) => d.called.length > 3 && (known.has(d.called) || d.words.every((w) => known.has(w))));
  // A device whose name has all the words of another one and more of them is meant, not the other one.
  const best = (coded.length ? coded : called).filter((d, _, list) => !list.some((x) => x !== d && x.words.length > d.words.length && d.words.every((w) => x.words.includes(w))));
  const possible = best.flatMap((d) => deviceOf(d.id).modes.filter((m) => fits(light, m)).map((m) => ({ id: d.id, mode: m.name })));
  return possible.length === 1 ? possible[0] : null;
}

// --- What a project says, together with the library -------------------------------------------------------------------------------

/** SoundSwitch's numbers for what a range is. Others have not been seen in a project. */
export const KIND = { open: 43, closed: 44, strobe: 46, colour: 89 }, KINDS = new Map(Object.entries(KIND).map(([k, n]) => [n, k]));
const SAYS = { SetShutterOpen: 'Open', SetShutterClosed: 'Closed', SetShutterStrobe: 'Strobe' };
const WORD = { open: 'Open', closed: 'Closed', strobe: 'Strobe', colour: 'Colour' };
const hex = (argb) => `#${(argb & 0xffffff).toString(16).padStart(6, '0')}`;
/** A range of a project in the words of the library. */
const told = (r) => { const what = KINDS.get(r.kind) ?? (r.argb != null ? 'colour' : 'other'); return { from: r.from, to: r.to, name: SAYS[r.name] ?? r.name, what, ...(r.argb != null && what === 'colour' ? { colours: [hex(r.argb)] } : {}), ...(what === 'strobe' ? { speed: 1 } : {}) }; };

/** What a project alone says about values, for the picture. `ranges` are those of rangesOf() in picture.js. */
export const toldBy = (ranges) => Object.fromEntries(Object.entries(ranges).map(([k, r]) => [k, joined(r)]));

/** The ranges of the project, and between them what the library knows. A range without a name gets the one of the library. */
export function joined(project, device = []) {
  const mine = project.map(told).map((r) => { const same = device.find((d) => (d.what === r.what || r.what === 'other') && d.from <= (r.from + r.to) / 2 && (r.from + r.to) / 2 <= d.to); return { ...(r.what === 'other' ? same : {}), ...r, what: r.what === 'other' ? same?.what ?? 'other' : r.what, name: r.name || same?.name || WORD[r.what] || 'Something' }; });
  // SoundSwitch lets a strobe begin at 0. When the device says that 0 is no strobe, it is not one.
  const still = device.find((d) => d.from === 0 && d.to === 0 && d.what === 'open'), first = mine.find((r) => r.from === 0 && r.to > 0 && r.what === 'strobe');
  if (still && first) first.from = 1;
  const out = [...mine];
  for (const d of device) {
    let from = d.from;
    for (const r of [...mine].sort((a, b) => a.from - b.from)) { if (r.to < from || r.from > d.to) continue; if (r.from > from) out.push({ ...d, from, to: r.from - 1 }); from = r.to + 1; }
    if (from <= d.to) out.push({ ...d, from });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Every part of the lights in a setup with what the project itself has about it: { light, part, attributes, profile }. */
export function partsIn(setup, lights) {
  const v = mainVenue(setup), profiles = setup.venues.flatMap((x) => x.profiles), rows = new Map(), flatten = (tracks) => tracks.flatMap((t) => (t.tracks ? flatten(t.tracks) : [t]));
  const row = new Map(flatten(v.tracks).map((t) => [t.device, t.row]));
  let n = 0;
  for (const l of v.lights) { const profile = profiles.find((p) => p.guid === l.profile); l.cells.forEach((_, i) => rows.set(row.get(v.devices[n++]?.device), { profile, attributes: profile?.modes[l.mode]?.cells[i]?.attributes ?? [] })); }
  return lights.flatMap((light) => light.parts.flatMap((part) => (rows.has(part.row) ? [{ light, part, ...rows.get(part.row) }] : [])));
}
export const rangesIn = (profile, a) => (a.wheel ? profile.wheels.find((w) => w.name === a.wheel)?.ranges : a.ranges) ?? [];

/**
 * What the values of all channels mean: { devices, means, names, makers }. `chosen` is what the person said (see the document in location.js):
 * { light: { id, mode } }, where an `id` of null is "not this device". `from` is the same for a light that was added from the library.
 * `devices` says per light what it is: { id, mode, maker, name, source, own }, `own` when the person chose it. `means` is for the picture:
 * { "row/channel": ranges }, with { "row/known": [] } for the parts of a known device and { "row/master": [] } where one dims all the others.
 * Lights without a device only have in it what they always had. `names` has everything that is known, for choosing a value,
 * `makers` who made the others, as the project says.
 */
export function explain(setup, lights, chosen = {}) {
  const devices = {}, means = {}, names = {}, makers = {}, parts = partsIn(setup, lights);
  for (const l of lights) {
    const mine = chosen[l.id], first = parts.find((p) => p.light === l);
    let is = null;
    if (mine?.from && !('id' in mine)) { const m = deviceOf(mine.from.id)?.modes.find((x) => x.name === mine.from.mode); if (m && fits(l, m)) is = { ...mine.from }; } else if (mine && 'id' in mine) { const d = mine.id && deviceOf(mine.id), m = d?.modes.find((x) => x.name === mine.mode); if (m && fits(l, m)) is = { id: d.id, mode: m.name, own: true }; } else if (first?.profile) is = recognise(l, first.profile);
    const d = is && deviceOf(is.id), mode = d?.modes.find((m) => m.name === is.mode), at = new Map(mode?.parts.flatMap((p) => p.channels.map((c) => [c.at, c])));
    if (first?.profile?.maker && first.profile.maker !== 'Own light') makers[l.id] = first.profile.maker;
    if (is) devices[l.id] = { ...is, maker: d.maker, name: d.name, source: SOURCES[d.source] };
    for (const p of l.parts) {
      const { profile, attributes = [] } = parts.find((x) => x.part === p) ?? {};
      for (const c of p.channels) {
        const a = attributes.find((x) => x.channel === c.at), own = a ? rangesIn(profile, a) : [], ranges = joined(own, at.get(c.at)?.ranges), key = `${p.row}/${c.at}`;
        if (!ranges.length) continue;
        names[key] = ranges;
        if (mode || (own.length && ['wheel', 'strobe'].includes(c.does))) means[key] = ranges;
      }
      if (mode) means[`${p.row}/known`] = [];
      if (mode && masters(mode, p)) means[`${p.row}/master`] = [];
    }
  }
  return { devices, means, names, makers };
}
const LIT = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'wheel'];
/** Whether the brightness of this part counts for the others: they have the colours and no brightness of their own. */
function masters(mode, p) {
  const c = p.channels.find((x) => x.does === 'brightness'), mine = c && mode.parts.find((x) => x.channels.some((y) => y.at === c.at)), has = (x, ...list) => x.channels.some((y) => list.includes(y.does));
  return mode.parts.length > 1 && mine?.name === 'Main' && !has(mine, ...LIT) && mode.parts.every((x) => x === mine || (has(x, ...LIT) && !has(x, 'brightness')));
}

// --- New lights ---------------------------------------------------------------------------------------------------------------

/** A light of this device. `next` is the first free row. With several parts, the group of them takes that row and the parts come after it. */
export function lightFrom(mode, next, name, address) {
  const many = mode.parts.length > 1, id = many ? next + 1 : next;
  return { id, name, address, size: mode.size, parts: mode.parts.map((p, i) => ({ row: id + i, name: many ? `${p.name} - ${name}` : name, channels: p.channels.map(({ at, fine, does, name: n }) => ({ at, ...(fine === undefined ? {} : { fine }), does, name: n })) })) };
}
/** Why a mode cannot be added as a new light, in words, or null. */
export function whyNot(mode) {
  const [first] = problems([lightFrom(mode, 3, 'x', 0)]);
  if (!first) return null;
  const text = first.text.replace(/^x: /, '');
  return /there twice/.test(text) ? `${text.split('. ')[0]} in one part, which cannot be written` : /more than/.test(text) ? `More than ${text.match(/\d+/)[0]} channels beside light and movement in one part, which cannot be written` : text;
}
/** What the window shows of a device: its modes, whether `light` can be in one, and why one cannot be used for a new light. */
export const shownDevice = (id, light = null) => { const d = deviceOf(id); return d && { id: d.id, maker: d.maker, name: d.name, codes: d.codes, source: SOURCES[d.source], modes: d.modes.map((m) => ({ ...m, parts: m.parts.map((p) => ({ name: p.name, channels: p.channels.map(({ ranges, ...c }) => c) })), wrong: whyNot(m), fits: !!light && fits(light, m) })) }; };

// --- Checking -----------------------------------------------------------------------------------------------------------------

/** What is wrong with an entry, for the tests and for the script that makes the library. */
export function faults(d) {
  const out = [], names = new Set();
  if (!d.id || !d.maker || !d.name || !d.modes.length) out.push('something is missing');
  for (const m of d.modes) {
    const used = new Set();
    if (names.has(m.name)) out.push(`two modes are called ${m.name}`);
    names.add(m.name);
    if (!(m.size >= 1 && m.size <= 512) || !m.parts.length) out.push(`${m.name}: ${m.size} channels`);
    for (const p of m.parts) for (const c of p.channels) {
      if (!(c.does in DOES)) out.push(`${m.name}: unknown function ${c.does}`);
      for (const x of [c.at, ...(c.fine === undefined ? [] : [c.fine])]) { if (!(Number.isInteger(x) && x >= 0 && x < m.size)) out.push(`${m.name}: channel ${x} is not in it`); if (used.has(x)) out.push(`${m.name}: channel ${x} is there twice`); used.add(x); }
      let last = -1;
      for (const r of c.ranges) { if (!(Number.isInteger(r.from) && Number.isInteger(r.to) && r.from > last && r.to >= r.from && r.to <= 255)) out.push(`${m.name}, ${c.name}: range ${r.from} to ${r.to}`); last = r.to; if (!WHAT.includes(r.what)) out.push(`${m.name}, ${c.name}: ${r.what}`); if (r.colours && !r.colours.every((x) => /^#[0-9a-f]{6}$/.test(x))) out.push(`${m.name}, ${c.name}: colour ${r.colours}`); }
    }
  }
  return out;
}

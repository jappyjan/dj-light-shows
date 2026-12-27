// The library of devices: what the channels of a device do and what their values mean. It comes with the app (library/) and is only read when
// it is needed. Everything here explains values. What is written into a project, and what a show sends, never depends on a device that was
// only recognised.
// What a device is and what follows from it is in device.js.
import fs from 'node:fs';
import path from 'node:path';
import { OWN } from '../library/own.js';
import { faults, fits, meansOf, SOURCES, WHAT, whyNot } from './device.js';
import { mainVenue } from './setup.js';

export { faults, fits, joined, KIND, lightFrom, SOURCES, toldBy, WHAT, whyNot } from './device.js';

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

/** The libraries write a maker in different ways, such as "Chauvet" and "Chauvet DJ". The one that most devices have is for all of them. */
function oneName(makers) {
  const key = (t) => (words(t).includes('professional') ? `${makerOf(t)} professional` : makerOf(t)), times = new Map();
  for (const m of makers) { const k = key(m), t = times.get(k) ?? times.set(k, new Map()).get(k); t.set(m, (t.get(m) ?? 0) + 1); }
  return (m) => [...times.get(key(m))].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
let all = null;
/** Beside this file while testing, beside the program in the app. */
const FILE = () => [path.join(import.meta.dirname, 'devices.json'), path.join(import.meta.dirname, '../library/devices.json')].find((f) => fs.existsSync(f));
const entry = (id, maker, name, codes) => ({ id, maker, name, codes, by: makerOf(maker), called: plain(name), words: words(name), keys: codes.map(plain).filter((c) => c.length > 4 && /\d/.test(c)), text: `${maker} ${name} ${codes.join(' ')}`.toLowerCase() });
function library() {
  if (all) return all;
  const raw = new Map(), list = [], files = JSON.parse(fs.readFileSync(FILE(), 'utf8')).devices, named = oneName([...OWN.map((d) => d.maker), ...files.map((x) => x[1])]);
  // One spelling is shown, and every spelling is found.
  const add = (id, by, name, codes, get) => { const maker = named(by), e = entry(id, maker, name, codes); raw.set(id, () => { const d = get(); return d.maker === maker ? d : { ...d, maker }; }); list.push(maker === by ? e : { ...e, text: `${by.toLowerCase()} ${e.text}` }); };
  for (const d of OWN) add(d.id, d.maker, d.name, d.codes, () => d);
  for (const x of files) add(x[0], x[1], x[2], x[3], () => unpacked(x));
  return (all = { raw, list });
}
/** The devices that the person made (see mine.js), and the same as they are looked for. They come before all others. */
let mine = new Map(), mineList = [];
export function useMine(devices) { mine = new Map(devices.map((d) => [d.id, d])); mineList = devices.map((d) => entry(d.id, d.maker, d.name, d.codes)); }

const opened = new Map();
/** One device with everything about it, or null. */
export function deviceOf(id) { if (mine.has(id)) return mine.get(id); if (!opened.has(id)) opened.set(id, library().raw.get(id)?.() ?? null); return opened.get(id); }
export const allDevices = () => library().list.map((d) => deviceOf(d.id));
/** A mode of a device by its name. A person can give a mode of their own another name: then it is the only one that fits. */
export function modeOf(id, name, light) {
  const d = deviceOf(id), named = d?.modes.find((m) => m.name === name), could = named || !mine.has(id) ? [] : d.modes.filter((m) => fits(light, m));
  return named ?? (could.length === 1 ? could[0] : null);
}
/** The devices a person made that the lights in `chosen` (see explain) are. They go along with the project. */
export const madeFor = (chosen = {}) => [...new Set(Object.values(chosen).flatMap((x) => [x.id, x.from?.id]))].flatMap((id) => (mine.has(id) ? [mine.get(id)] : []));

// --- Finding ------------------------------------------------------------------------------------------------------------------

const flat = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(), plain = (t) => flat(t).replace(/[^a-z0-9]/g, '');
const words = (t) => flat(t).split(/[^a-z0-9]+/).filter(Boolean);
/** "Chauvet", "Chauvet DJ" and "Chauvet Professional" are one maker. */
export const makerOf = (t) => { const w = words(t), rest = w.filter((x) => !['dj', 'professional', 'pro', 'lighting', 'light', 'lights', 'gmbh', 'inc', 'ltd'].includes(x)), key = (rest.length ? rest : w).join(''); return { adj: 'american', americandj: 'american' }[key] ?? key; };

/**
 * The devices whose maker, name or model code has all the words in `text`. The best ones first. With `light` only those that it can be. Without
 * a text, those the person made and those of one `maker`.
 */
export function searchDevices(text, most = 50, { light = null, maker = null } = {}) {
  const parts = flat(text).split(/\s+/).filter(Boolean), whole = plain(text), by = maker && makerOf(maker);
  const hits = [...mineList, ...(whole || by ? library().list : [])].flatMap((d) => {
    const own = mine.has(d.id);
    if (!whole && !own && d.by !== by) return [];
    const t = flat(d.text), joined = plain(d.text);
    if (!parts.every((p) => t.includes(p) || (plain(p) && joined.includes(plain(p))))) return [];
    if (light && !deviceOf(d.id).modes.some((m) => fits(light, m))) return [];
    return [{ d, rank: own ? -1 : d.called === whole || d.codes.some((c) => plain(c) === whole) ? 0 : d.called.startsWith(whole) || joined.startsWith(whole) ? 1 : parts.every((p) => d.words.some((w) => w.startsWith(plain(p)))) ? 2 : 3 }];
  }).sort((a, b) => a.rank - b.rank || a.d.maker.localeCompare(b.d.maker) || a.d.name.localeCompare(b.d.name, 'en', { numeric: true }));
  return { found: hits.slice(0, most).map(({ d }) => ({ id: d.id, maker: d.maker, name: d.name, codes: d.codes, ...(mine.has(d.id) ? { mine: true } : {}) })), more: Math.max(0, hits.length - most) };
}

/**
 * Which device a light in a project is, going by what the project says about it: { maker, name }. Gives { id, mode } only when exactly one mode
 * of the best fitting name is possible. Other words in the name, such as "(EU) 52 ch", do not matter.
 */
export function recognise(light, { maker, name }) {
  const own = words(name), known = new Set(own);
  for (let i = 0; i < own.length; i++) for (let n = 2; n < 5 && i + n <= own.length; n++) known.add(own.slice(i, i + n).join(''));
  const by = makerOf(maker), of = (all) => {
    const here = all.filter((d) => d.by === by || (!d.by && mine.has(d.id)) || (d.by.length > 2 && known.has(d.by)));
    const coded = here.filter((d) => d.keys.some((k) => known.has(k))), called = here.filter((d) => d.called.length > 3 && (known.has(d.called) || d.words.every((w) => known.has(w))));
    // A device whose name has all the words of another one and more of them is meant, not the other one.
    const best = (coded.length ? coded : called).filter((d, _, list) => !list.some((x) => x !== d && x.words.length > d.words.length && d.words.every((w) => x.words.includes(w))));
    const possible = best.flatMap((d) => deviceOf(d.id).modes.filter((m) => fits(light, m)).map((m) => ({ id: d.id, mode: m.name })));
    return possible.length === 1 ? possible[0] : null;
  };
  // What the person made counts first.
  return of(mineList) ?? of(library().list);
}

// --- What a project says, together with the library -------------------------------------------------------------------------------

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
    const said = chosen[l.id], first = parts.find((p) => p.light === l), own = said && 'id' in said, want = own ? said : said?.from;
    let is = null;
    if (want?.id && deviceOf(want.id)) { const m = modeOf(want.id, want.mode, l); if (m && fits(l, m)) is = { id: want.id, mode: m.name, ...(own ? { own } : {}) }; } else if (!own && first?.profile) is = recognise(l, first.profile);
    const d = is && deviceOf(is.id), mode = d?.modes.find((m) => m.name === is.mode);
    if (first?.profile?.maker && first.profile.maker !== 'Own light') makers[l.id] = first.profile.maker;
    if (is) devices[l.id] = { ...is, maker: d.maker, name: d.name, source: SOURCES[d.source], ...(d.source === 'mine' ? { mine: true } : {}) };
    const got = meansOf(mode, l, (row, at) => { const { profile, attributes = [] } = parts.find((x) => x.part.row === row) ?? {}, a = attributes.find((x) => x.channel === at); return a ? rangesIn(profile, a) : []; });
    Object.assign(means, got.means); Object.assign(names, got.names);
  }
  return { devices, means, names, makers };
}
/** What the window shows of a device: its modes, whether `light` can be in one, and why one cannot be used for a new light. */
export const shownDevice = (id, light = null) => { const d = deviceOf(id); return d && { id: d.id, maker: d.maker, name: d.name, codes: d.codes, source: SOURCES[d.source], ...(d.source === 'mine' ? { mine: true } : {}), modes: d.modes.map((m) => ({ ...m, parts: m.parts.map((p) => ({ name: p.name, channels: p.channels.map(({ ranges, ...c }) => c) })), wrong: whyNot(m), fits: !!light && fits(light, m) })) }; };

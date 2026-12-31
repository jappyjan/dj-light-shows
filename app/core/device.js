// What a device is, and what follows from that: whether a light can be one, what its values mean, how a new light of it looks. The devices
// themselves are in devices.js. The window uses this file.
//
// A device is { id, maker, name, codes, source, modes: [{ name, size, parts: [{ name, whole, channels: [{ at, fine, does, name, ranges }] }] }] }.
// `does` is one of DOES in lights.js. `whole` is a part with what counts for all the others, only in devices a person made. A range is
// { from, to, name, what } and, where it makes sense, `colours` (['#rrggbb'], two for a split colour), `shape` and `shake` for a gobo, `image`
// for a gobo with a picture of its own, `way` (1 clockwise, -1 the other way) `speed` (1: faster with higher values, -1: slower), and `laser`
// false for a programme on a laser channel that leaves the laser off.
import { DOES, problems } from './lights.js';
import { wireSays } from './wired.js';

/** What a range can be. "colours" and "gobos" go through several by themselves. devices.json has these words by their place: new ones only go to the end. */
export const WHAT = ['other', 'none', 'level', 'open', 'closed', 'strobe', 'pulse', 'random', 'colour', 'colours', 'gobo', 'gobos', 'turn', 'stop', 'lamp', 'preset'];
const SOURCES = { own: 'the maker’s manual', ofl: 'Open Fixture Library', qlc: 'QLC+', mine: 'you' };
/** Where what is known about a device comes from, for a person. */
export const sourceOf = (d) => d.told ?? SOURCES[d.source];

// --- Fitting ----------------------------------------------------------------------------------------------------------------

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

// --- What values mean -------------------------------------------------------------------------------------------------------

/** SoundSwitch's numbers for what a range is. Others have not been seen in a project. */
export const KIND = { open: 43, closed: 44, strobe: 46, colour: 89 }, KINDS = new Map(Object.entries(KIND).map(([k, n]) => [n, k]));
const SAYS = { SetShutterOpen: 'Open', SetShutterClosed: 'Closed', SetShutterStrobe: 'Strobe' };
const WORD = { open: 'Open', closed: 'Closed', strobe: 'Strobe', colour: 'Colour' };
const hex = (argb) => `#${(argb & 0xffffff).toString(16).padStart(6, '0')}`;
/** A range of a project in the words of the library. */
const told = (r) => { const what = KINDS.get(r.kind) ?? (r.argb != null ? 'colour' : 'other'); return { from: r.from, to: r.to, name: SAYS[r.name] ?? r.name, plain: r.name in SAYS, what, ...(r.argb != null && what === 'colour' ? { colours: [hex(r.argb)] } : {}), ...(what === 'strobe' ? { speed: 1 } : {}) }; };

/** The ranges of the project, and between them what the library knows. A range without a name gets the one of the library. */
export function joined(project, device = []) {
  const mine = project.map(told).map(({ plain, ...r }) => { const same = device.find((d) => (d.what === r.what || r.what === 'other') && d.from <= (r.from + r.to) / 2 && (r.from + r.to) / 2 <= d.to); return { ...(r.what === 'other' ? same : {}), ...r, ...(same && r.what === 'strobe' ? { speed: same.speed } : {}), ...(r.what === 'colour' && same?.colours?.length > 1 && same.colours[0] === r.colours?.[0] ? { colours: same.colours } : {}), what: r.what === 'other' ? same?.what ?? 'other' : r.what, name: (plain && same?.name) || r.name || same?.name || WORD[r.what] || 'Something' }; });
  // SoundSwitch lets a strobe begin at 0. When the device says that 0 is no strobe, it is not one.
  const still = device.find((d) => d.from === 0 && d.to === 0 && d.what === 'open'), first = mine.find((r) => r.from === 0 && r.to > 0 && r.what === 'strobe');
  if (still && first) first.from = 1;
  const out = [...mine];
  for (const d of device) {
    let from = d.from;
    for (const r of [...mine].sort((a, b) => a.from - b.from)) { if (r.to < from || r.from > d.to) continue; if (r.from > from) out.push({ ...d, from, to: r.from - 1 }); from = r.to + 1; }
    if (from <= d.to) out.push({ ...d, from });
  }
  return named(out.sort((a, b) => a.from - b.from));
}
const PLAIN = { open: 'Open', closed: 'Closed', strobe: 'Strobe', pulse: 'Pulse', random: 'Random strobe', colour: 'Colour', colours: 'Goes through colours', gobo: 'Pattern', gobos: 'Goes through patterns', turn: 'Turns', stop: 'Stands still', level: 'Strength', lamp: 'Brightness', preset: 'Preset', none: 'Does nothing' };
/** What a range is called when nobody gave it a name: "Pattern 2". */
export function plainName(ranges, i) {
  const { what, from, to } = ranges[i], same = ranges.filter((r) => r.what === what);
  return !PLAIN[what] ? `${from} to ${to}` : same.length > 1 ? `${PLAIN[what]} ${same.indexOf(ranges[i]) + 1}` : PLAIN[what];
}
/** Every range with a name, and those that only differ in their direction say it. */
function named(ranges) {
  const all = ranges.map((r, i) => (r.name ? r : { ...r, name: plainName(ranges, i) }));
  return all.map((r) => (r.way && all.some((x) => x.name === r.name && x.way === -r.way) ? { ...r, name: `${r.name}, ${r.way > 0 ? 'clockwise' : 'counterclockwise'}` } : r));
}

const LAMP = ['red', 'green', 'blue', 'white', 'amber', 'uv'];
const LIT = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'wheel'];
/** Whether the brightness of this part counts for the others: they have the colours and no brightness of their own. */
export function masters(mode, p) {
  if (mode.parts.some((x) => x.whole)) return !!mode.parts.find((x) => p.channels.length && x.channels.some((y) => y.at === p.channels[0].at))?.whole;
  const c = p.channels.find((x) => x.does === 'brightness'), mine = c && mode.parts.find((x) => x.channels.some((y) => y.at === c.at)), has = (x, ...list) => x.channels.some((y) => list.includes(y.does));
  return mode.parts.length > 1 && mine?.name === 'Main' && !has(mine, ...LIT) && mode.parts.every((x) => x === mine || (has(x, ...LIT) && !has(x, 'brightness')));
}

/**
 * What the values of one light mean when it is this device: { means, names }, see explain() in picture.js. `own(row, channel)` gives the ranges
 * that the project itself has. Without a mode only those count.
 */
export function meansOf(mode, light, own = () => []) {
  const means = {}, names = {}, at = new Map(mode?.parts.flatMap((p) => p.channels.map((c) => [c.at, c])));
  // Where the project says that a channel is one lamp and the device knows something else there, the project is right.
  const lamp = (c) => LAMP.includes(c.does), ofDevice = (c) => { const d = at.get(c.at); return d && lamp(c) && !lamp(d) && d.ranges.some((r) => r.what !== 'lamp') ? null : d?.ranges; };
  for (const p of light.parts) {
    for (const c of p.channels) {
      const mine = own(p.row, c.at), ranges = joined(mine, ofDevice(c) ?? []), key = `${p.row}/${c.at}`;
      if (!ranges.length) continue;
      names[key] = ranges;
      if (mode || (mine.length && ['wheel', 'strobe', 'relay'].includes(c.does))) means[key] = ranges;
    }
    if (mode) means[`${p.row}/known`] = [];
    if (mode && masters(mode, p)) means[`${p.row}/master`] = [];
  }
  return { means, names };
}

/** The value a block gets when somebody chooses a range by its name: the middle, or the slow end where values are a speed. */
export const valueFor = (r) => (r.speed === -1 ? r.to : r.speed ? r.from : (r.from + r.to) >> 1);
/** Whether there is something to choose from by name. A range over everything, or only how strong something is, needs no list. */
export const choices = (ranges) => (ranges?.length > 1 ? ranges : null);
/** What a value is called where it can be chosen by name. */
export const calledBy = (ranges, value) => { const r = choices(ranges)?.find((x) => x.from <= value && value <= x.to); return r ? nameAt(r, value) : null; };
/** The name of a range at one of its values. */
export const nameAt = (r, value) => (r.what === 'preset' && r.name === 'Preset' ? `Preset ${value}` : r.name);
/** How far a value is in its range from 0 to 1, or how fast that is. */
export const shareOf = (r, value) => { const x = (value - r.from) / Math.max(1, r.to - r.from); return r.speed === -1 ? 1 - x : x; };
/** What a new block has: the first value that does something. */
export const firstValue = (ranges) => { const all = choices(ranges), r = all?.find((x) => !['none', 'open', 'closed', 'stop'].includes(x.what)); return r ? valueFor(r) : 255; };
/** What a value of a channel says, in words. `ranges` are its names, if it has any. */
export function saysOf(does, value, ranges) {
  const r = ranges?.find((x) => x.from <= value && value <= x.to), share = `${Math.round(value / 2.55)}%`;
  if (does === 'relay') return wireSays({}, value, ranges);
  if (!r) return does === 'other' ? '' : share;
  if (['level', 'lamp'].includes(r.what)) return share;
  return r.speed && r.to > r.from && r.what !== 'preset' ? `${r.name}, ${Math.round(shareOf(r, value) * 100)}%` : nameAt(r, value);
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
  return /there twice/.test(text) ? `${text.split('. ')[0]} in one part, and SoundSwitch can store it only once` : /more than/.test(text) ? `it has more than ${text.match(/\d+/)[0]} extra channels in one part, and SoundSwitch cannot store more` : text;
}
// --- Checking -----------------------------------------------------------------------------------------------------------------

/** What is wrong with an entry, for the tests and for the script that makes the library. */
export function faults(d) {
  const out = [], names = new Set();
  if (!d.id || (!d.maker && !d.id.startsWith('mine/')) || !d.name || !d.modes.length) out.push('something is missing');
  for (const m of d.modes) {
    const used = new Set();
    if (names.has(m.name)) out.push(`two modes are called ${m.name}`);
    names.add(m.name);
    if (!(m.size >= 1 && m.size <= 512) || !m.parts.length) out.push(`${m.name}: ${m.size} channels`);
    for (const p of m.parts) for (const c of p.channels) {
      if (!Object.hasOwn(DOES, c.does)) out.push(`${m.name}: unknown function ${c.does}`);
      for (const x of [c.at, ...(c.fine === undefined ? [] : [c.fine])]) { if (!(Number.isInteger(x) && x >= 0 && x < m.size)) out.push(`${m.name}: channel ${x} is not in it`); if (used.has(x)) out.push(`${m.name}: channel ${x} is there twice`); used.add(x); }
      let last = -1;
      for (const r of c.ranges) { if (!(Number.isInteger(r.from) && Number.isInteger(r.to) && r.from > last && r.to >= r.from && r.to <= 255)) out.push(`${m.name}, ${c.name}: range ${r.from} to ${r.to}`); last = r.to; if (!WHAT.includes(r.what)) out.push(`${m.name}, ${c.name}: ${r.what}`); if (r.colours && !r.colours.every((x) => /^#[0-9a-f]{6}$/.test(x))) out.push(`${m.name}, ${c.name}: colour ${r.colours}`); }
    }
  }
  return out;
}

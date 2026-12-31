// Putting a device together by hand: what the channels do, in which part of the device they are, and what their values look like. Every change
// gives a new mode. The window uses this file. What a device looks like is in device.js.
import { lightFrom, masters, meansOf } from './device.js';
import { WORDS } from './lights.js';

export const newMode = (size, name = '') => ({ name: name || `${size} channel${size === 1 ? '' : 's'}`, size, parts: [{ name: 'Light', channels: [] }] });
export const newDevice = (id, { name = '', maker = '', size = 4 } = {}) => ({ id: `mine/${id}`, maker, name, codes: [], source: 'mine', modes: [newMode(size)] });
/** Another device as the start of an own one. Which part counts for all the others is only known from its name in a database, so it is said here. */
export const copyOf = (d, id) => { const { told, ...rest } = structuredClone(d); return { ...rest, id: `mine/${id}`, source: 'mine', name: `${d.name} copy`, modes: rest.modes.map((m) => ({ ...m, parts: m.parts.map((p) => (masters(m, p) ? { ...p, whole: true } : p)) })) }; };
/** A light of a project as the start. A light with several parts has the name of the light behind that of each part. */
export const deviceFromLight = (l, id) => ({ ...newDevice(id, { name: l.name, size: l.size }), modes: [{ ...newMode(l.size), parts: l.parts.map((p) => ({ name: l.parts.length > 1 ? p.name.replace(` - ${l.name}`, '') : 'Light', channels: p.channels.map(({ at, fine, does, name }) => ({ at, ...(fine === undefined || fine === at ? {} : { fine }), does, name, ranges: [] })) })) }] });

/** Every channel in order: { at, part, channel }, { at, part, fineOf } for the fine half of another one, or only { at } when it does nothing. */
export function rowsOf(mode) {
  const rows = Array.from({ length: mode.size }, (_, at) => ({ at }));
  mode.parts.forEach((p, part) => { for (const c of p.channels) { if (rows[c.at]) rows[c.at] = { at: c.at, part, channel: c }; if (c.fine !== undefined && rows[c.fine]) rows[c.fine] = { at: c.fine, part, fineOf: c }; } });
  return rows;
}
const eachPart = (mode, go) => ({ ...mode, parts: mode.parts.map((p, i) => go(p, i) ?? p) }), sorted = (l) => [...l].sort((a, b) => a.at - b.at);
const without = (mode, at) => eachPart(mode, (p) => ({ ...p, channels: p.channels.filter((c) => c.at !== at).map(({ fine, ...c }) => (fine === undefined || fine === at ? c : { ...c, fine })) }));
const standard = (name) => Object.values(WORDS).includes(name.replace(/ \d+$/, ''));
/** The name a channel gets by itself: "Red", or "Something else 2" when its part has one already. */
const nameFor = (part, does) => { const n = part.channels.filter((c) => c.does === does).length; return n ? `${WORDS[does]} ${n + 1}` : WORDS[does]; };

/** Says what a channel does. `null` is nothing, "fine" is the fine half of the channel before it. Its values and an own name stay. */
export function setDoes(mode, at, does, part = 0) {
  const was = rowsOf(mode)[at], next = without(mode, at), into = was.part ?? part;
  if (!does) return next;
  if (does === 'fine') return setFine(mode, at, at - 1);
  return eachPart(next, (p, i) => (i === into ? { ...p, channels: sorted([...p.channels, { at, ...(was.channel?.fine === undefined ? {} : { fine: was.channel.fine }), does, name: was.channel && !standard(was.channel.name) ? was.channel.name : nameFor(p, does), ranges: was.channel?.ranges ?? [] }]) } : p));
}
/** Makes a channel the fine half of channel `of`. */
export function setFine(mode, at, of) {
  const to = rowsOf(mode)[of]?.channel;
  if (!to || of === at) return mode;
  return eachPart(without(mode, at), (p) => ({ ...p, channels: p.channels.map((c) => (c.at === of ? { ...c, fine: at } : c)) }));
}
export const patch = (mode, at, more) => eachPart(mode, (p) => ({ ...p, channels: p.channels.map((c) => (c.at === at ? { ...c, ...more } : c)) }));
export function toPart(mode, at, part) {
  const c = rowsOf(mode)[at]?.channel;
  return c ? eachPart(mode, (p, i) => ({ ...p, channels: i === part ? sorted([...p.channels.filter((x) => x.at !== at), c]) : p.channels.filter((x) => x.at !== at) })) : mode;
}
/** Fewer channels lose what they did. */
export function resize(mode, size) {
  let next = mode;
  for (let at = size; at < mode.size; at++) next = without(next, at);
  return { ...next, size, name: mode.name === newMode(mode.size).name ? newMode(size).name : mode.name };
}

const clear = (rows, at, n) => rows.slice(at, at + n).every((r) => r.part === undefined);
/** The first place for `n` channels where none does anything yet. After the last one when there is no such place. */
function roomFor(mode, n) { const rows = rowsOf(mode); for (let at = 0; at + n <= mode.size; at++) if (clear(rows, at, n)) return at; let end = mode.size; while (end > 0 && rows[end - 1].part === undefined) end--; return end; }
const numbered = (name, names) => { const m = /^(.*?) ?(\d+)$/.exec(name), stem = m ? m[1] : name; let n = m ? Number(m[2]) + 1 : 2; while (names.includes(`${stem} ${n}`)) n++; return `${stem} ${n}`; };
export const addPart = (mode, name = null) => ({ ...mode, parts: [...mode.parts, { name: name ?? numbered('Part', ['Part', ...mode.parts.map((p) => p.name)]), channels: [] }] });
/** The channels of a removed part do nothing any more. */
export const removePart = (mode, i) => ({ ...mode, parts: mode.parts.filter((_, j) => i !== j) });
export const movePart = (mode, i, by) => { const parts = [...mode.parts], [p] = parts.splice(i, 1); parts.splice(i + by, 0, p); return { ...mode, parts }; };
const moved = (c, by) => ({ ...structuredClone(c), at: c.at + by, ...(c.fine === undefined ? {} : { fine: c.fine + by }) });
/** The same part once more, with its channels in the first place that is free. The device gets longer when there is none. Stops at 512 channels. */
export function copyPart(mode, i) {
  const p = mode.parts[i], all = p.channels.flatMap((c) => [c.at, c.fine ?? c.at]);
  if (!all.length) return { ...mode, parts: mode.parts.toSpliced(i + 1, 0, { ...structuredClone(p), name: numbered(p.name, mode.parts.map((x) => x.name)) }) };
  const from = Math.min(...all), n = Math.max(...all) - from + 1, at = roomFor(mode, n);
  if (at + n > 512) return mode;
  const wide = resize(mode, Math.max(mode.size, at + n)), { whole, ...rest } = p;
  return { ...wide, parts: wide.parts.toSpliced(i + 1, 0, { ...rest, name: numbered(p.name, mode.parts.map((x) => x.name)), channels: p.channels.map((c) => moved(c, at - from)) }) };
}
/** Copies the channels `from` to `to` so that they begin at `onto`. They take the place of what was there, and stay in their parts or go into `part`. */
export function copyRun(mode, from, to, onto, part = null) {
  const rows = rowsOf(mode).slice(from, to + 1).filter((r) => r.channel), by = onto - from, end = onto + to - from;
  if (!by || end >= 512) return mode;
  let next = resize(mode, Math.max(mode.size, end + 1));
  for (let at = onto; at <= end; at++) next = without(next, at);
  const inside = (c) => c.fine === undefined || (c.fine >= from && c.fine <= to);
  return eachPart(next, (p, i) => { const add = rows.filter((r) => (part ?? r.part) === i).map(({ channel: { fine, ...c } }) => moved(inside({ fine }) && fine !== undefined ? { ...c, fine } : c, by)); return add.length ? { ...p, channels: sorted([...p.channels, ...add]) } : p; });
}
export const copyMode = (mode, names) => ({ ...structuredClone(mode), name: names.includes(`${mode.name} copy`) ? numbered(`${mode.name} copy`, names) : `${mode.name} copy` });

// --- Values --------------------------------------------------------------------------------------------------------------------

/** What a range can be, in the words of a person, and which settings it has. */
export const LOOKS_LIKE = {
  open: ['Open, light is on'], closed: ['Closed, dark'], strobe: ['Strobe', 'speed'], pulse: ['Pulse', 'speed'], random: ['Random strobe', 'speed'],
  colour: ['A colour', 'colours'], colours: ['Goes through colours', 'way', 'speed'], gobo: ['A pattern', 'shape', 'speed'], gobos: ['Goes through patterns', 'way', 'speed'],
  turn: ['Turns', 'way', 'speed'], stop: ['Stands still'], level: ['How strong', 'speed'], lamp: ['Brightness of a lamp', 'colours', 'speed'], preset: ['Number of a preset'], none: ['Does nothing'], other: ['Something else', 'speed'],
};
/** What is chosen first for a channel. */
const FIRST = { wheel: 'colour', gobo: 'gobo', strobe: 'strobe', laser: 'colour', hazer: 'level', smoke: 'level', brightness: 'level' };
const WHEEL = [['White', '#ffffff'], ['Red', '#ff0000'], ['Orange', '#ff8000'], ['Yellow', '#ffff00'], ['Green', '#00ff00'], ['Blue', '#0000ff'], ['Cyan', '#00ffff'], ['Magenta', '#ff00ff']];
/** A range that became something else keeps only the settings that it still has. */
export function setWhat(r, what) {
  const has = LOOKS_LIKE[what].slice(1), { colours, shape, image, shake, way, speed, ...rest } = r;
  return { ...rest, what, ...(has.includes('colours') ? { colours: colours ?? ['#ffffff'] } : {}), ...(has.includes('shape') ? { shape: shape ?? 'any', ...(image ? { image } : {}), ...(shake ? { shake, speed: speed ?? 1 } : {}) } : {}), ...(has.includes('way') ? { way: way ?? 1 } : {}), ...(has.includes('speed') && what !== 'gobo' && (speed || ['strobe', 'pulse', 'random', 'colours', 'gobos', 'turn', 'level', 'lamp'].includes(what)) ? { speed: speed ?? 1 } : {}) };
}
/** The next range of a channel: as wide as the last one, of the same kind, one number further. `shapes` are the patterns there are. */
export function nextRange(channel, shapes = ['any']) {
  const all = channel.ranges, last = all.at(-1), from = last ? last.to + 1 : 0;
  if (from > 255) return null;
  if (!last) return setWhat({ from: 0, to: 255, name: '' }, FIRST[channel.does] ?? 'other');
  const to = Math.min(255, from + last.to - last.from), before = all.filter((r) => r.what === last.what).length, next = { ...structuredClone(last), from, to: last.to - last.from > 100 ? 255 : to, name: /\d$/.test(last.name) ? numbered(last.name, all.map((r) => r.name)) : '' };
  if (last.what === 'colour') { const [name, colour] = WHEEL[before % WHEEL.length]; return { ...next, name, colours: [colour] }; }
  if (last.what === 'gobo') { const { image, ...rest } = next; return { ...rest, shape: shapes[(shapes.indexOf(last.shape) + 1) % shapes.length] }; }
  return next;
}
/** What is wrong with the values of a channel: { index: text }. */
export function wrongRanges(ranges) {
  const out = {};
  ranges.forEach((r, i) => { if (r.to < r.from) out[i] = 'The last value is lower than the first one'; else { const o = ranges.find((x, j) => j < i && x.from <= r.to && r.from <= x.to); if (o) out[i] = `${o.from} to ${o.to} is there already`; } });
  return out;
}

/** Values that make a mode shine, for its picture while it is made: bright, open, white, and nothing turns. `at` and `value` are those that are tried: then only the part they are in is on. */
export function tryValues(mode, at = null, value = 0) {
  const out = new Uint8Array(512), trying = at === null ? null : mode.parts.find((p) => p.channels.some((c) => c.at === at)), first = (c, ...what) => c.ranges.find((r) => what.includes(r.what)), middle = (r) => (r ? (r.from + r.to) >> 1 : 0);
  for (const p of mode.parts) if (!trying || trying.whole || p.whole || p === trying) for (const c of p.channels) out[c.at] = { brightness: first(c, 'level')?.speed === -1 ? 0 : 255, red: 255, green: 255, blue: 255, pan: 128, tilt: 128, strobe: middle(first(c, 'open')), wheel: middle(first(c, 'colour')), gobo: middle(first(c, 'open')), hazer: 255, smoke: 255 }[c.does] ?? (c.does === 'laser' ? (c.ranges.length ? middle(first(c, 'colour', 'colours', 'level') ?? first(c, 'open', 'stop')) : 255) : first(c, 'lamp') ? 255 : middle(first(c, 'none', 'open', 'stop')));
  if (at !== null) out[at] = value;
  return out;
}
/** The mode as a light, with what its values mean, for the same picture as everywhere. */
export const asLight = (mode, name = 'New') => { const parts = mode.parts.filter((p) => p.channels.length), m = { ...mode, parts }; if (!parts.length) return null; const light = lightFrom(m, 1, name, 0); return { light, means: meansOf(m, light).means }; };

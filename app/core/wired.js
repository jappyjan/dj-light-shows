// What is connected to a relay box. Nobody looks at the box: what it switches is on the stage. A person says for each relay channel what hangs on
// it, and that is drawn instead of the box, in a place of its own.
//
// `wired` in a project is { "row/at": { kind, name, colour, count, size, dims, low } }: `count` of the same on one channel, `size` 1 is normal,
// `dims` a channel that dims instead of only going on and off, `low` one that is on when the value is low. It belongs to this box in this
// project, not to the kind of device, and is only in the app's own file. A thing on a channel is never a light for looks or for “all lights”,
// and nothing here changes what a show sends. The window uses this file.
import { newNames } from './copies.js';

/** What can be connected. `picture` is how it is drawn, `most` how many of it can be on one channel. */
export const WIRES = {
  lamp: { name: 'Lamp', picture: 'lamp', colour: '#ffe3b0', most: 12, dims: true },
  spot: { name: 'Spot', picture: 'par', colour: '#ffffff', most: 12, dims: true },
  bar: { name: 'Light bar', picture: 'bar', colour: '#ffffff', most: 4, dims: true },
  uv: { name: 'UV lamp', picture: 'uv', most: 6, dims: true },
  strobe: { name: 'Strobe', picture: 'strobe', colour: '#ffffff', most: 6, dims: true },
  laser: { name: 'Laser', picture: 'laser', colour: '#33e06f', most: 1 },
  ball: { name: 'Mirror ball', picture: 'ball', colour: '#ffffff', most: 1 },
  fan: { name: 'Fan', picture: 'fan', most: 6, dims: true },
  smoke: { name: 'Smoke machine', picture: 'hazer', most: 1 },
  other: { name: 'Something else', picture: 'thing', colour: '#7ee0a6', most: 1, dims: true },
};
/** What can be on a channel that looks turn on as a UV lamp. */
export const LIT = ['lamp', 'spot', 'bar', 'uv', 'strobe'];
export const SIZES = [[0.7, 'Small'], [1, 'Normal'], [1.5, 'Large']];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hit = (ranges, v) => ranges?.find((r) => r.from <= v && v <= r.to);

/** Whether a part is only for switching. A box can have a UV lamp on a channel that SoundSwitch knows as one: looks turn that on, and it is drawn like the others. */
export const isBox = (part) => part.channels.some((c) => c.does === 'relay') && part.channels.every((c) => c.does === 'relay' || c.does === 'uv');
/** Every channel that something can be connected to: [{ key, light, part, channel, uv }]. `uv` is one with a UV lamp for looks. */
export const relaysOf = (lights) => lights.flatMap((light) => light.parts.flatMap((part) => { const box = isBox(part); return part.channels.filter((c) => c.does === 'relay' || (box && c.does === 'uv')).map((channel) => ({ key: `${part.row}/${channel.at}`, light, part, channel, ...(channel.does === 'uv' ? { uv: true } : {}) })); }));
/** What is connected to one of them. A channel for a UV lamp has one until somebody says something else. */
export const wireAt = (wired, r) => wired?.[r.key] ?? (r.uv ? { kind: 'uv' } : undefined);
/** Whether something is connected, so that it is drawn and has a name. Without an entry nobody said anything yet, and "none" is an empty channel. */
export const isWired = (w) => !!w && Object.hasOwn(WIRES, w.kind);
export const wireName = (w, channel) => w.name?.trim() || channel || WIRES[w.kind].name;
/** The connected things as something that can have a place on a stage like a light. They have no channels of their own. */
export const thingsOf = (lights, wired = {}) => relaysOf(lights).filter((r) => isWired(wireAt(wired, r))).map((r) => {
  const { key, light, channel } = r, wire = wireAt(wired, r), name = wireName(wire, channel.name), n = Math.max(1, Math.min(WIRES[wire.kind].most, wire.count ?? 1));
  return { id: key, name, wire, n: light.address + channel.at, parts: Array.from({ length: n }, (_, i) => ({ row: i ? `${key}.${i}` : key, name, channels: [] })) };
});

/** Whether a channel dims. Until somebody says so, that is what the device itself says about its values. */
export const dimmable = (w, ranges) => isWired(w) && !!WIRES[w.kind].dims && (w.dims ?? !!ranges?.some((r) => r.what === 'level'));
/** How much a value turns the thing on, from 0 to 1. Above 127 is on, unless the device says otherwise about its values. */
export function wireLevel(w, value, ranges) {
  const r = hit(ranges, value), off = r && (['closed', 'none', 'stop'].includes(r.what) || /^(off|aus)$/i.test(r.name)), on = r && (/^(on|an|ein)$/i.test(r.name) || !['level', 'other'].includes(r.what));
  const share = (x) => (r.speed === -1 ? 1 - x : x), x = off ? 0 : dimmable(w, ranges) ? (r?.what === 'level' ? share((value - r.from) / Math.max(1, r.to - r.from)) : value / 255) : on || value > 127 ? 1 : 0;
  return w.low ? 1 - x : x;
}
/** From which value a channel that is only switched is on, or null when that is not one simple border. */
export function wireFrom(w, ranges) { const on = Array.from({ length: 256 }, (_, v) => wireLevel({ ...w, low: false, dims: false }, v, ranges)), from = on.indexOf(1); return from > 0 && !on.includes(0, from) ? from : null; }
/** The value for a brightness from 0 to 1, for a channel that dims. */
export function wireValue(w, level, ranges) {
  const r = ranges?.find((x) => x.what === 'level'), x = w.low ? 1 - level : level;
  return r ? Math.round(r.from + (r.speed === -1 ? 1 - x : x) * (r.to - r.from)) : Math.round(x * 255);
}
/** What a value says: "On", "Off" or "60%". */
export const wireSays = (w, value, ranges) => { const x = wireLevel(w, value, ranges); return dimmable(w, ranges) ? `${Math.round(x * 100)}%` : x ? 'On' : 'Off'; };
/** What the thing does at that level, in the same words as a part of a light (see meaning() in dmx.js). */
export function wireState(w, level) {
  const is = (...kinds) => kinds.includes(w.kind), colour = is('uv') ? [123, 45, 255] : rgb(w.colour ?? WIRES[w.kind].colour ?? '#ffffff');
  return { level: is('smoke', 'laser') ? 0 : level, colour, strobe: is('strobe') && level ? 0.6 : 0, pan: null, tilt: null, haze: 0, smoke: is('smoke') ? level : 0, laser: is('laser') ? level : 0, gobo: 0, ...(is('ball') && level ? { turn: 0.06 } : is('fan') && level ? { turn: level * 2 } : {}) };
}

/** The rows of the timeline by the names of what is connected. Only for the window: what is written keeps the names of the channels. */
export const namedTracks = (tracks, wired = {}, means = {}) => tracks.map((t) => { const w = t.kind === 'relay' ? wireAt(wired, { key: t.id }) : t.box ? wireAt(wired, { key: t.box, uv: true }) : null; if (!isWired(w)) return t; const name = wireName(w, t.name); return { ...t, name, wire: w, ranges: means?.[t.box ?? t.id] ?? null }; });
/** The name of a row for a sentence about it: what is connected, or the light it belongs to. */
export const trackName = (t) => (t.wire ? t.name : t.of ?? t.name);

// --- Changing it --------------------------------------------------------------------------------------------------------------

/** What is on a channel after somebody chose what it is. It gets a name, unless it has one that somebody typed. */
export function setKind(wired, key, kind) {
  const was = wired?.[key];
  if (!Object.hasOwn(WIRES, kind)) return { ...was, kind: 'none' };
  const own = was?.name?.trim() && !Object.values(WIRES).some((k) => was.name === k.name || (was.name.startsWith(`${k.name} `) && /^\d+$/.test(was.name.slice(k.name.length + 1)))), others = Object.entries(wired ?? {}).filter(([k, w]) => k !== key && isWired(w)).map(([, w]) => ({ name: w.name ?? '' }));
  const { colour, ...rest } = was ?? {};
  return { ...rest, ...(colour && WIRES[kind].colour ? { colour } : {}), kind, name: own ? was.name : newNames(others, WIRES[kind].name, 1)[0], ...(was?.count ? { count: Math.min(was.count, WIRES[kind].most) } : {}) };
}
/** Copies of boxes get the same things: `pairs` are [light, its copy]. Gives { wired, keys: [[key, key of the copy]] }. */
export function copyWired(wired, pairs) {
  const out = { ...wired }, keys = [];
  for (const [l, c] of pairs) for (const r of relaysOf([l])) { const from = r.key, to = `${c.parts[l.parts.indexOf(r.part)].row}/${r.channel.at}`, w = wired?.[from]; if (!w) { if (r.uv) keys.push([from, to]); continue; } const names = Object.values(out).filter(isWired).map((x) => ({ name: x.name ?? '' })); out[to] = { ...w, ...(isWired(w) && w.name?.trim() ? { name: newNames(names, w.name.trim().replace(/ \d+$/, ''), 1)[0] } : {}) }; keys.push([from, to]); }
  return { wired: out, keys };
}
/** Only what belongs to a channel that is there, and nothing that a look must not start on a channel that looks turn on. The same object when that is everything. */
export function fitWired(wired, lights) {
  if (!wired) return wired;
  const there = new Map(lights.flatMap((l) => l.parts.flatMap((p) => p.channels.map((c) => [`${p.row}/${c.at}`, c.does])))), list = Object.entries(wired), left = list.filter(([k, w]) => there.has(k) && (there.get(k) !== 'uv' || (!w.low && (w.kind === 'none' || LIT.includes(w.kind)))));
  return left.length === list.length ? wired : Object.fromEntries(left);
}
/** The names of what fitWired() took away although its channel is still there: it may still be plugged in. */
export const cutOff = (before, after, lights) => { const there = new Map(lights.flatMap((l) => l.parts.flatMap((p) => p.channels.map((c) => [`${p.row}/${c.at}`, c.name])))); return Object.entries(before ?? {}).filter(([k, w]) => isWired(w) && !after?.[k] && there.has(k)).map(([k, w]) => wireName(w, there.get(k))); };
/** What came from a file, with only what this app knows in it. */
export const checkedWired = (wired) => Object.fromEntries(Object.entries(wired && typeof wired === 'object' ? wired : {}).filter(([k, w]) => /^\d+\/\d+$/.test(k) && w && typeof w === 'object').map(([k, w]) => [k, {
  kind: w.kind === 'none' || Object.hasOwn(WIRES, w.kind) ? w.kind : 'other', ...(typeof w.name === 'string' ? { name: w.name.slice(0, 80) } : {}), ...(typeof w.colour === 'string' && /^#[0-9a-f]{6}$/i.test(w.colour) ? { colour: w.colour } : {}),
  ...(Number.isInteger(w.count) && w.count > 0 ? { count: Math.min(w.count, 12) } : {}), ...(SIZES.some(([s]) => s === w.size) ? { size: w.size } : {}), ...(typeof w.dims === 'boolean' ? { dims: w.dims } : {}), ...(w.low === true ? { low: true } : {}),
}]));

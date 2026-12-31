// Several lights of the same kind at once: their names and their channels. The window uses this file.
import { LIMITS } from './lights.js';

const used = (lights) => { const t = new Uint8Array(LIMITS.channels); for (const l of lights) t.fill(1, Math.max(0, l.address), Math.max(0, l.address + l.size)); return t; };
/** The first `count` free places for lights with `size` channels: next to each other if possible, otherwise wherever there is room. */
export function freeChannels(lights, size, count) {
  const taken = used(lights), fits = (at, n) => { if (at + n > LIMITS.channels) return false; for (let i = at; i < at + n; i++) if (taken[i]) return false; return true; };
  for (let at = 0; at + size * count <= LIMITS.channels; at++) if (fits(at, size * count)) return Array.from({ length: count }, (_, i) => at + i * size);
  const out = [];
  for (let at = 0; at + size <= LIMITS.channels && out.length < count;) if (fits(at, size)) { out.push(at); at += size; } else at++;
  return out;
}
/** How many lights with `size` channels still fit. */
export const howMany = (lights, size) => freeChannels(lights, size, Math.floor(LIMITS.channels / size)).length;

/** Names for `count` new lights: "LED spot 1", "LED spot 2"… They go on after those that are there. A single first one needs no number. */
export function newNames(lights, name, count) {
  const have = new Set(lights.map((l) => l.name.toLowerCase())), numbers = lights.flatMap((l) => { const m = l.name.toLowerCase().startsWith(name.toLowerCase()) && /^ (\d+)$/.exec(l.name.slice(name.length)); return m ? [Number(m[1])] : l.name.toLowerCase() === name.toLowerCase() ? [1] : []; });
  if (count === 1 && !numbers.length && !have.has(name.toLowerCase())) return [name];
  const start = Math.max(0, ...numbers) + 1;
  return Array.from({ length: count }, (_, i) => `${name} ${start + i}`);
}
/** A light under another name. Its parts are called "Spot 1 - Light", so they go along. */
export const renamed = (l, name) => ({ ...l, name, parts: l.parts.map((p) => ({ ...p, name: l.parts.length === 1 ? name : p.name.endsWith(` - ${l.name}`) ? `${p.name.slice(0, -l.name.length)}${name}` : p.name })) });
/** A copy that begins at row `next`. With several parts, the group of them takes that row and the parts come after it. */
export function copyLight(l, next, name, address) { const first = l.parts.length > 1 ? next + 1 : next, c = renamed(structuredClone(l), name); return { ...c, id: first, address, parts: c.parts.map((p, i) => ({ ...p, row: first + i })) }; }
/** The first row that is free after these lights. */
export const nextRow = (lights, at = 3) => Math.max(at, ...lights.flatMap((l) => l.parts.map((p) => p.row + 1)));
/** New lights with numbers that are free in `lights`: { lights, places }. While they were placed, a redo can have brought back a light with theirs. */
export function withFreeRows(made, places, lights, at) {
  const taken = new Set(lights.flatMap((l) => l.parts.map((p) => p.row)));
  if (!made.some((l) => l.parts.some((p) => taken.has(p.row)))) return { lights: made, places };
  let next = nextRow(lights, at);
  const pairs = made.map((l) => { const parts = l.parts.map((p) => ({ ...p, row: next++ })); return [l, { ...l, id: parts[0].row, parts }]; });
  return { lights: pairs.map(([, l]) => l), places: Object.fromEntries(pairs.flatMap(([l, n]) => (places[l.id] ? [[n.id, places[l.id]]] : []))) };
}
/** What is wrong with the numbers of new lights: { index: text }. */
export function clashes(lights, made, size) {
  const out = {};
  made.forEach((m, i) => {
    if (!Number.isInteger(m.address) || m.address < 0 || m.address + size > LIMITS.channels) { out[i] = `Use a number from 1 to ${LIMITS.channels - size + 1}`; return; }
    const other = [...lights, ...made.filter((_, j) => j < i).map((x) => ({ ...x, size }))].find((l) => m.address < l.address + l.size && l.address < m.address + size);
    if (other) out[i] = `${other.name} uses this number`;
    else if (!m.name.trim()) out[i] = 'It needs a name';
  });
  return out;
}

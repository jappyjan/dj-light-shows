// All 512 channels with the lights they belong to, for looking at the plain values. The window uses this file.
import { saysOf } from './device.js';
import { LIMITS, WORDS } from './lights.js';
import { isBox, isWired, wireAt, wireName, wireSays } from './wired.js';

/**
 * Channels next to each other that belong together: [{ light, part, channels: [{ n, does, name, fineOf, ranges }] }]. `n` counts from 0. Those
 * without a light have `light: null`. `names` is from explain() in picture.js. A relay goes by the name of
 * what is connected to it, which is in `wire`.
 */
export function channelGroups(lights, names = {}, wired = null) {
  const all = Array(LIMITS.channels).fill(null), out = [];
  for (const l of lights) {
    const put = (n, x) => { if (n >= 0 && n < all.length && !all[n]) all[n] = { light: l, part: null, n, ...x }; };
    for (const p of l.parts) for (const c of p.channels) { const key = `${p.row}/${c.at}`, w = c.does === 'relay' || (c.does === 'uv' && isBox(p)) ? wireAt(wired, { key, uv: c.does === 'uv' }) : null; put(l.address + c.at, { part: p, does: c.does, name: isWired(w) ? wireName(w, c.name) : c.name || WORDS[c.does], ranges: names[key] ?? null, ...(isWired(w) ? { wire: w } : {}) }); if (c.fine !== undefined && c.fine !== c.at) put(l.address + c.fine, { part: p, does: null, name: `${c.name || WORDS[c.does]}, fine`, fineOf: l.address + c.at }); }
    // Nobody said what the others do, but they are taken.
    for (let i = 0; i < l.size; i++) put(l.address + i, { does: null, name: 'Not known' });
  }
  all.forEach((c, n) => {
    const x = c ?? { light: null, part: null, n, does: null, name: '' }, last = out.at(-1), { light, part, ...rest } = x;
    if (last && last.light === light && last.part === part) last.channels.push(rest); else out.push({ light, part, channels: [rest] });
  });
  return out;
}
/** The name over a group. */
export const groupName = ({ light, part }) => (!light ? 'Not used' : part && light.parts.length > 1 ? `${part.name.replace(` - ${light.name}`, '')} · ${light.name}` : light.name);
/** What a value of one of these channels says. */
export const says = (c, value) => (c.wire ? wireSays(c.wire, value, c.ranges) : c.does ? saysOf(c.does, value, c.ranges) : '');

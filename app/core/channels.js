// All 512 channels with the lights they belong to, for looking at the plain values. The window uses this file.
import { saysOf } from './device.js';
import { LIMITS, WORDS } from './lights.js';

/**
 * Channels next to each other that belong together: [{ light, part, channels: [{ n, does, name, fineOf, ranges }] }]. `n` counts from 0. Those
 * without a light have `light: null`. `names` is from explain() in devices.js.
 */
export function channelGroups(lights, names = {}) {
  const all = Array(LIMITS.channels).fill(null), out = [];
  for (const l of lights) {
    const put = (n, x) => { if (n >= 0 && n < all.length && !all[n]) all[n] = { light: l, part: null, n, ...x }; };
    for (const p of l.parts) for (const c of p.channels) { put(l.address + c.at, { part: p, does: c.does, name: c.name || WORDS[c.does], ranges: names[`${p.row}/${c.at}`] ?? null }); if (c.fine !== undefined && c.fine !== c.at) put(l.address + c.fine, { part: p, does: null, name: `${c.name || WORDS[c.does]}, fine`, fineOf: l.address + c.at }); }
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
export const says = (c, value) => (c.does ? saysOf(c.does, value, c.ranges) : '');

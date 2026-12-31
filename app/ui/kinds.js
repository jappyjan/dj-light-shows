// The lights a person can add, and what their channels usually are.
import { WORDS } from '../core/lights.js';

export { WORDS };
export const GROUPS = [['Light', ['brightness', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'strobe']], ['Movement', ['pan', 'tilt', 'wheel', 'gobo']], ['Things', ['relay', 'hazer', 'smoke', 'laser', 'other']]];
export const named = (does, i, all) => { const word = WORDS[does], same = all.filter((d) => d === does).length; return same > 1 ? `${word} ${all.slice(0, i + 1).filter((d) => d === does).length}` : word; };

const RGB = ['red', 'green', 'blue'], times = (n, d) => Array(n).fill(d);
/** `picture` is the drawing, `modes` are [what it says, channels]. */
export const KINDS = {
  par: { name: 'LED spot', picture: 'par', modes: [['Brightness and colour', ['brightness', ...RGB]], ['Only colour', RGB], ['With strobe', ['brightness', ...RGB, 'strobe']], ['With white and strobe', ['brightness', ...RGB, 'white', 'strobe']]] },
  bar: { name: 'LED bar', picture: 'bar', modes: [['With strobe', ['brightness', ...RGB, 'strobe']], ['Brightness and colour', ['brightness', ...RGB]], ['Only colour', RGB]] },
  mover: { name: 'Moving head', picture: 'mover', modes: [['Basic', ['pan', 'tilt', 'brightness', ...RGB, 'strobe']], ['With pattern', ['pan', 'tilt', 'brightness', ...RGB, 'gobo', 'strobe']], ['Colour wheel', ['pan', 'tilt', 'wheel', 'gobo', 'strobe', 'brightness']]] },
  uv: { name: 'UV lamp', picture: 'uv', modes: [['On and off', ['uv']], ['With brightness', ['brightness', 'uv']]] },
  lamp: { name: 'Lamp', picture: 'lamp', modes: [['Brightness', ['brightness']], ['With strobe', ['brightness', 'strobe']]] },
  hazer: { name: 'Hazer', picture: 'hazer', modes: [['Haze and fan', ['hazer', 'hazer']], ['Haze only', ['hazer']]] },
  smoke: { name: 'Smoke machine', picture: 'hazer', modes: [['Smoke', ['smoke']], ['Smoke and fan', ['smoke', 'other']]] },
  laser: { name: 'Laser', picture: 'laser', modes: [['On and off', ['laser']], ['With pattern', ['laser', 'other', 'other']]] },
  switch: { name: 'Relay box', picture: 'switch', modes: [['4 relays', times(4, 'relay')], ['2 relays', times(2, 'relay')], ['1 relay', times(1, 'relay')]] },
  other: { name: 'Something else', picture: 'other', modes: [] },
};
/** A name that nobody typed. Earlier versions called a relay a switch. */
export const isPlain = (name) => ['Switch', ...Object.values(WORDS)].includes(name.replace(/ \d+$/, ''));
export const channelsOf = (does) => does.map((d, at) => ({ at, does: d, name: named(d, at, does) }));
export const makeLight = (id, name, address, does) => ({ id, name, address, size: does.length, parts: [{ row: id, name, channels: channelsOf(does) }] });

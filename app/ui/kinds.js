// The lights a person can add, what their channels usually are, and words for what a channel does.
export const WORDS = {
  brightness: 'Brightness', red: 'Red', green: 'Green', blue: 'Blue', white: 'White', amber: 'Amber', uv: 'UV', strobe: 'Strobe', pan: 'Left and right', tilt: 'Up and down', wheel: 'Colour wheel', gobo: 'Pattern',
  relay: 'Switch', hazer: 'Haze', smoke: 'Smoke', laser: 'Laser', other: 'Something else',
};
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
  switch: { name: 'Switch box', picture: 'switch', modes: [['4 switches', times(4, 'relay')], ['2 switches', times(2, 'relay')], ['1 switch', times(1, 'relay')]] },
  other: { name: 'Something else', picture: 'other', modes: [] },
};
export const channelsOf = (does) => does.map((d, at) => ({ at, does: d, name: named(d, at, does) }));
export const makeLight = (id, name, address, does) => ({ id, name, address, size: does.length, parts: [{ row: id, name, channels: channelsOf(does) }] });
export const renamed = (l, name) => ({ ...l, name, parts: l.parts.length === 1 ? [{ ...l.parts[0], name }] : l.parts });

// What lights are in the app: { id, name, address, size, parts: [{ row, name, channels: [{ at, fine, does, name }] }] }.
// `address` and `at` count from 0. The window uses this file too.
/** What a channel can do. `type` is SoundSwitch's number for it. Those without one get a free general number (82 to 85). */
export const DOES = {
  brightness: 1, red: 14, green: 15, blue: 16, white: 87, amber: 105, uv: 106, strobe: 41, pan: 3, tilt: 4, wheel: 2, gobo: 8, smoke: 60,
  relay: null, hazer: null, laser: null, other: null,
};
/** The same for a person. */
export const WORDS = {
  brightness: 'Brightness', red: 'Red', green: 'Green', blue: 'Blue', white: 'White', amber: 'Amber', uv: 'UV', strobe: 'Strobe', pan: 'Left and right', tilt: 'Up and down', wheel: 'Colour wheel', gobo: 'Pattern',
  relay: 'Relay', hazer: 'Haze', smoke: 'Smoke', laser: 'Laser', other: 'Something else',
};

export const LIMITS = { channels: 512, general: 4 };

/** What is wrong with a list of lights, in words for the person using the app. Empty when it can be written. */
export function problems(lights) {
  const out = [], taken = new Map();
  for (const l of lights) {
    const say = (text, other) => out.push({ light: l.id, ...(other ? { with: other.id } : {}), text: `${l.name || 'A light without a name'}: ${text}` });
    if (!l.name?.trim()) say('it needs a name');
    if (!Number.isInteger(l.address) || l.address < 0 || l.address + l.size > LIMITS.channels) say(`the channels must be between 1 and ${LIMITS.channels}`);
    if (!l.size || l.parts.every((p) => !p.channels.length)) say('it needs at least one channel');
    for (const p of l.parts) {
      const seen = new Set();
      for (const c of p.channels) {
        if (!Object.hasOwn(DOES, c.does)) say(`channel ${l.address + c.at + 1} does something this app does not know`);
        if (DOES[c.does] && seen.has(c.does)) say(`“${WORDS[c.does]}” is there twice. A light can have it only once`);
        seen.add(c.does);
      }
      if (p.channels.filter((c) => !DOES[c.does]).length > LIMITS.general) say(`more than ${LIMITS.general} channels for relays, hazers, lasers or other things do not fit in one light. Say what the others do, or split it into two`);
    }
    for (let i = l.address; i < l.address + l.size; i++) if (taken.has(i)) { say(`channel ${i + 1} is already used by ${taken.get(i).name}`, taken.get(i)); break; } else taken.set(i, l);
  }
  return out;
}

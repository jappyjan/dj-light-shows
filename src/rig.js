// Loads rig.json (which lights exist, and at which DMX address) and turns colours into DMX values.
import fs from 'node:fs';

const ROLES = ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'strobe', 'pan', 'tilt', 'unused'];

/** Validates a rig and returns its fixtures. Throws an Error a non-programmer can act on. */
export function parseRig(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`rig.json is not valid JSON: ${error.message}`);
  }
  if (!Array.isArray(data.fixtures) || data.fixtures.length === 0) throw new Error('rig.json needs a "fixtures" list with at least one light');
  const used = new Map();
  return data.fixtures.map((f, i) => {
    const name = f.name ?? `Light ${i + 1}`;
    const universe = f.universe ?? 1;
    if (universe !== 1 && universe !== 2) throw new Error(`${name}: "universe" must be 1 or 2 (the DMX socket on the Control One)`);
    if (!Array.isArray(f.channels) || f.channels.length === 0) throw new Error(`${name}: "channels" must list what each DMX channel does`);
    if (!Number.isInteger(f.address) || f.address < 1 || f.address + f.channels.length - 1 > 512) throw new Error(`${name}: "address" must be 1-512 with room for ${f.channels.length} channels`);
    const channels = f.channels.map((channel, c) => {
      const slot = `${universe}:${f.address + c}`;
      if (used.has(slot)) throw new Error(`${name} and ${used.get(slot)} both use universe ${universe}, channel ${f.address + c}`);
      used.set(slot, name);
      // "red", or a fixed value like 255, or { "role": "strobe", "on": 200, "off": 255 }
      const spec = typeof channel === 'number' ? { role: 'fixed', on: channel } : typeof channel === 'string' ? { role: channel } : { ...channel };
      if (spec.role !== 'fixed' && !ROLES.includes(spec.role)) throw new Error(`${name}: unknown channel "${spec.role}". Use one of: ${ROLES.join(', ')}, or a number`);
      const on = spec.on ?? 255;
      const off = spec.off ?? 0;
      if (![on, off].every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) throw new Error(`${name}: channel values must be whole numbers from 0 to 255`);
      return { role: spec.role, on, off };
    });
    const has = (role) => channels.some((c) => c.role === role);
    return { name, universe, address: f.address, channels, hasDimmer: has('dimmer'), hasUv: has('uv'), hasWhite: has('white'), hasStrobe: has('strobe') };
  });
}

/** Writes rendered lights into two 512-channel universes. Channels nobody listed stay at 0. */
export function toDmx(fixtures, lights) {
  const universes = [new Uint8Array(512), new Uint8Array(512)];
  fixtures.forEach((fixture, i) => {
    const light = lights[i];
    const scale = fixture.hasDimmer ? 1 : light.dim;
    fixture.channels.forEach(({ role, on, off }, c) => {
      let value = 0;
      if (role === 'fixed') value = on;
      else if (role === 'strobe') value = light.strobe ? on : off;
      else if (role === 'dimmer') value = light.dim * 255;
      else if (role === 'pan' || role === 'tilt') value = light[role] * 255;
      else if (role !== 'unused') value = (light[role] ?? 0) * scale * 255;
      universes[fixture.universe - 1][fixture.address - 1 + c] = Math.round(value);
    });
  });
  return universes;
}

export class Rig {
  fixtures = [];
  error = null;

  constructor(file, onChange = () => {}) {
    this.file = file;
    this.onChange = onChange;
    this.load();
    fs.watchFile(file, { interval: 1000 }, () => this.load());
  }

  /** A typo keeps the previous rig running and shows the message in the app. */
  load() {
    try {
      this.fixtures = parseRig(fs.readFileSync(this.file, 'utf8'));
      this.error = null;
    } catch (error) {
      this.error = error.message;
    }
    this.onChange(this);
  }

  stop() {
    fs.unwatchFile(this.file);
  }
}

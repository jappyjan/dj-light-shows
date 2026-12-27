// The devices that a person made. They are in the app's own folder, so they are there for every project and stay when the app is updated:
//   my-devices.json   { format, devices }    each as in device.js, with an `id` of "mine/…" and pictures for gobos inside
// A project has a copy of those its lights are (see location.js), so that it looks the same on another Mac.
import fs from 'node:fs';
import { faults, WHAT } from './device.js';
import { useMine } from './devices.js';

const FORMAT = 1, ID = /^mine\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, PICTURE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
export const LIMIT = { picture: 200_000, modes: 200, name: 80 };

/** A device with only what belongs into one. It comes from the window or from a project that somebody else made. Stops when something is wrong with it. */
export function cleaned(d) {
  const text = (t) => String(t ?? '').trim().slice(0, LIMIT.name), list = (x) => (Array.isArray(x) ? x : []), whole = (x) => (Number.isInteger(x) ? x : -1);
  if (!ID.test(d?.id)) throw new Error('This device cannot be kept');
  const range = (r) => ({
    from: whole(r?.from), to: whole(r?.to), name: text(r?.name), what: WHAT.includes(r?.what) ? r.what : 'other',
    ...(list(r?.colours).length ? { colours: r.colours.slice(0, 8).map(String) } : {}), ...(r?.shape ? { shape: text(r.shape) } : {}), ...(r?.image ? { image: String(r.image) } : {}), ...(r?.shake ? { shake: true } : {}), ...(r?.laser === false ? { laser: false } : {}), ...([1, -1].includes(r?.way) ? { way: r.way } : {}), ...([1, -1].includes(r?.speed) ? { speed: r.speed } : {}),
  });
  const channel = (c) => ({ at: whole(c?.at), ...(c?.fine === undefined ? {} : { fine: whole(c.fine) }), does: String(c?.does), name: text(c?.name), ranges: list(c?.ranges).map(range).sort((a, b) => a.from - b.from) });
  const out = { id: d.id, maker: text(d.maker), name: text(d.name), codes: list(d.codes).map(text).filter(Boolean).slice(0, 10), source: 'mine', modes: list(d.modes).slice(0, LIMIT.modes).map((m) => ({ name: text(m?.name), size: whole(m?.size), parts: list(m?.parts).map((p) => ({ name: text(p?.name), ...(p?.whole ? { whole: true } : {}), channels: list(p?.channels).map(channel).sort((a, b) => a.at - b.at) })).filter((p) => p.channels.length) })) };
  if (!out.name) throw new Error('The device needs a name');
  const all = out.modes.flatMap((m) => m.parts.flatMap((p) => p.channels.flatMap((c) => c.ranges)));
  if (all.some((r) => r.image && (!PICTURE.test(r.image) || r.image.length > LIMIT.picture))) throw new Error('A picture of a pattern cannot be used. Choose another one');
  if (all.some((r) => ['colour', 'lamp'].includes(r.what) && !r.colours)) throw new Error('A colour is missing');
  const [wrong] = faults(out);
  if (wrong) throw new Error(`${out.name}: ${wrong}`);
  return out;
}

export class Mine {
  #file; #devices = [];
  /** Whether the file could not be read. The app says so once. */
  damaged = false;
  constructor(file) {
    this.#file = file;
    if (fs.existsSync(file)) {
      let all = null;
      try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* Below */ }
      // What cannot be read is put aside, so that nothing is written over it.
      if (!Array.isArray(all?.devices) || all.format > FORMAT) { fs.renameSync(file, `${file}.${Date.now()}.old`); this.damaged = true; } else this.#devices = all.devices.flatMap((d) => { try { return [cleaned(d)]; } catch { return []; } });
    }
    useMine(this.#devices);
  }
  #set(devices) { fs.writeFileSync(`${this.#file}.new`, JSON.stringify({ format: FORMAT, devices })); fs.renameSync(`${this.#file}.new`, this.#file); this.#devices = devices; useMine(devices); }
  /** Adds a device, or puts it in the place of the one with the same ID. */
  keep(device) { const d = cleaned(device), at = this.#devices.findIndex((x) => x.id === d.id); this.#set(at < 0 ? [...this.#devices, d] : this.#devices.with(at, d)); return d; }
  drop(id) { this.#set(this.#devices.filter((d) => d.id !== id)); }
  /** Takes in what came with a project. What is here already stays as it is. Gives how many were new. */
  take(devices) { const add = (Array.isArray(devices) ? devices : []).flatMap((d) => { try { return this.#devices.some((x) => x.id === d?.id) ? [] : [cleaned(d)]; } catch { return []; } }); if (add.length) this.#set([...this.#devices, ...add]); return add.length; }
}

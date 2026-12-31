// The devices that a person made. They are in the app's own folder, so they are there for every project and stay when the app is updated:
//   my-devices.json   { format, devices }    each as in device.js, with an `id` of "mine/…", when it was `changed`, and pictures for gobos inside
// A project has a copy of those its lights are (see location.js), so that it looks the same on another Mac. The newer one counts.
import fs from 'node:fs';
import { faults, WHAT } from './device.js';
import { useMine } from './devices.js';

const FORMAT = 1, ID = /^mine\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, PICTURE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
const LIMIT = { picture: 200_000, across: 1024, modes: 200, name: 80 };
/** A small file can still say that it is huge, and would take all the memory when it is drawn. */
const isPicture = (t) => { if (!PICTURE.test(t) || t.length > LIMIT.picture) return false; const b = Buffer.from(t.slice(22, 54), 'base64'); return b.length >= 24 && b.toString('latin1', 12, 16) === 'IHDR' && [16, 20].every((i) => b.readUInt32BE(i) > 0 && b.readUInt32BE(i) <= LIMIT.across); };

/** A device with only what belongs into one. It comes from the window or from a project that somebody else made. Stops when something is wrong with it. */
export function cleaned(d) {
  const text = (t) => String(t ?? '').trim().slice(0, LIMIT.name), list = (x) => (Array.isArray(x) ? x : []), whole = (x) => (Number.isInteger(x) ? x : -1);
  if (typeof d?.id !== 'string' || !ID.test(d.id)) throw new Error('This device cannot be kept');
  const range = (r) => ({
    from: whole(r?.from), to: whole(r?.to), name: text(r?.name), what: WHAT.includes(r?.what) ? r.what : 'other',
    ...(list(r?.colours).length ? { colours: r.colours.slice(0, 8).map(String) } : {}), ...(r?.shape ? { shape: text(r.shape) } : {}), ...(r?.image ? { image: String(r.image) } : {}), ...(r?.shake ? { shake: true } : {}), ...(r?.laser === false ? { laser: false } : {}), ...([1, -1].includes(r?.way) ? { way: r.way } : {}), ...([1, -1].includes(r?.speed) ? { speed: r.speed } : {}),
  });
  const channel = (c) => ({ at: whole(c?.at), ...(c?.fine === undefined ? {} : { fine: whole(c.fine) }), does: String(c?.does), name: text(c?.name), ranges: list(c?.ranges).map(range).sort((a, b) => a.from - b.from) });
  const out = { id: d.id, maker: text(d.maker), name: text(d.name), codes: list(d.codes).map(text).filter(Boolean).slice(0, 10), source: 'mine', ...(Number.isFinite(d.changed) ? { changed: d.changed } : {}), modes: list(d.modes).slice(0, LIMIT.modes).map((m) => ({ name: text(m?.name), size: whole(m?.size), parts: list(m?.parts).map((p) => ({ name: text(p?.name), ...(p?.whole ? { whole: true } : {}), channels: list(p?.channels).map(channel).sort((a, b) => a.at - b.at) })).filter((p) => p.channels.length) })) };
  if (!out.name) throw new Error('The device needs a name');
  const all = out.modes.flatMap((m) => m.parts.flatMap((p) => p.channels.flatMap((c) => c.ranges)));
  if (all.some((r) => r.image && !isPicture(r.image))) throw new Error('A picture of a pattern cannot be used. Choose another one');
  if (all.some((r) => ['colour', 'lamp'].includes(r.what) && !r.colours)) throw new Error('A colour is missing');
  const [wrong] = faults(out);
  if (wrong) throw new Error(`${out.name}: ${wrong}`);
  return out;
}

export class Mine {
  #file; #devices = [];
  /** Whether the file could not be read. The app says so once. */
  damaged = false;
  constructor(file) { this.#file = file; this.#read(); }
  /** Another window of the app can have changed the file, so it is read before every change. */
  #read() {
    if (!fs.existsSync(this.#file)) return this.#use(this.#devices);
    const text = fs.readFileSync(this.#file, 'utf8');
    let all = null;
    try { all = JSON.parse(text); } catch { /* Below */ }
    const fine = Array.isArray(all?.devices) && !(all.format > FORMAT), good = fine ? all.devices.flatMap((d) => { try { return [cleaned(d)]; } catch { return []; } }) : this.#devices;
    // What cannot be read is put aside, so that nothing is written over it.
    if (!fine || good.length < all.devices.length) { fs.renameSync(this.#file, `${this.#file}.${Date.now()}.old`); this.damaged = true; if (good.length) return this.#set(good); }
    this.#use(good);
  }
  #use(devices) { this.#devices = devices; useMine(devices); }
  #set(devices) { fs.writeFileSync(`${this.#file}.new`, JSON.stringify({ format: FORMAT, devices })); fs.renameSync(`${this.#file}.new`, this.#file); this.#use(devices); }
  #put(list) { this.#set(list.reduce((all, d) => { const at = all.findIndex((x) => x.id === d.id); return at < 0 ? [...all, d] : all.with(at, d); }, this.#devices)); }
  /** Adds a device, or puts it in the place of the one with the same ID. */
  keep(device) {
    const d = cleaned(device); this.#read();
    // Later than the one before it, also when that came from a Mac whose clock is ahead.
    d.changed = Math.max(Date.now(), (this.#devices.find((x) => x.id === d.id)?.changed ?? 0) + 1); this.#put([d]); return d;
  }
  drop(id) { this.#read(); this.#set(this.#devices.filter((d) => d.id !== id)); }
  /** Takes in what came with a project: what is not here yet, and what was changed later than the one here. Gives how many. */
  take(devices) {
    this.#read();
    const add = (Array.isArray(devices) ? devices : []).flatMap((d) => { try { const x = cleaned(d), here = this.#devices.find((o) => o.id === x.id); return !here || (x.changed ?? 0) > (here.changed ?? 0) ? [x] : []; } catch { return []; } });
    if (add.length) this.#put(add);
    return add.length;
  }
}

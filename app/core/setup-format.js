// Reads and writes SoundSwitchVenues.bin, the complete light setup. One grammar serves both directions, so what is read is written
// back byte for byte. Offsets, counts and object numbers are worked out while writing and checked while reading.
// The parts for positions, looks and cues follow https://github.com/novoapro/ss-designer (MIT). The rest was worked out here from real files.
// Fields called `left…` hold bytes that SoundSwitch never cleared (old memory) or whose meaning is not known. They are kept as they are.
import { FormatError, IO } from '../../poc/vendor/ss-designer/io.ts';

const OBJECT = 0x80000000;
const FOOTER_GUID = 'FE79A4F2-7DBB-11D3-9201-566D99000000';
export const LOOKS = 32, MORE_LOOKS = 96;

const hex = (io, n, v) => {
  const given = v ?? '00'.repeat(n);
  let out = '';
  for (let i = 0; i < n; i++) out += io.u8(parseInt(given.slice(i * 2, i * 2 + 2), 16)).toString(16).padStart(2, '0');
  return out;
};
const text = (io, v) => { io.k('text', 1); return io.wstr(v); };
const byte = (io, what, v) => { if (io.u8(v) !== v) throw new FormatError(`${what}: expected ${v} at 0x${(io.pos - 1).toString(16)}`); };
/** Every object ends with its own place in the file. */
const self = (io, start) => io.k('own place', start + 4);

// --- What a light can do -------------------------------------------------------------------------------------------------------

/** A part of a channel's 256 values that has a meaning of its own, such as one colour of a wheel. */
function range(io, r) {
  io.k('range', 4);
  const from = io.u16(r.from), to = io.u16(r.to), name = text(io, r.name ?? '');
  const argb = io.u32(r.argb == null ? 0 : 1) ? io.u32(r.argb) : null;
  const kind = io.u32(r.kind);
  byte(io, 'range end', 0);
  return { from, to, name, argb, kind };
}

function attribute(io, a) {
  io.k('attribute', 2);
  const type = io.u32(a.type), name = text(io, a.name), label = text(io, a.label ?? '');
  const size = io.u32(a.fine == null || a.fine === a.channel ? 1 : 2), channel = io.u32(a.channel), fine = io.u32(a.fine ?? a.channel);
  if (size !== (fine === channel ? 1 : 2)) throw new FormatError('a channel size that is not known');
  const wheel = text(io, a.wheel ?? ''), shared = io.u8(a.shared); // a wheel's ranges stand in front of the profile's modes
  let note = '', ranges = [];
  if (!shared) {
    byte(io, 'attribute', 1);
    io.k('attribute', 1);
    note = text(io, a.note ?? '');
    ranges = io.list(a.ranges, (r) => range(io, r));
  } else if (shared !== 1) throw new FormatError('unknown kind of wheel');
  const low = io.u32(a.low), high = io.u32(a.high ?? (size === 2 ? 65535 : 255));
  return { low, high, type, name, label, channel, fine, wheel, shared, note, ranges };
}

function mode(io, m) {
  io.k('mode', 4);
  const cells = io.list(m.cells, (c) => {
    io.k('part', 3, 5);
    const attributes = io.list(c.attributes, (a) => attribute(io, a)), name = text(io, c.name);
    return { attributes, name, flag: io.u8(c.flag) };
  });
  const extra = io.u32(m.extra == null ? 0 : 1) ? (io.k('mode extra', 2, 0), text(io, m.extra)) : null;
  const channels = io.u32(m.channels), name = text(io, m.name);
  return { cells, extra, channels, name };
}

function profile(io, p) {
  const start = io.pos;
  io.k('profile', OBJECT + 1, 0, 14);
  const name = text(io, p.name), maker = text(io, p.maker), number = io.u32(p.number), guid = io.guid(p.guid);
  const leftA = hex(io, 7, p.leftA);
  io.k('profile', 1, 1);
  const leftB = hex(io, 10, p.leftB);
  io.k('profile', 4);
  const wheels = io.list(p.wheels, (w) => { const kind = io.u32(w.kind), n = text(io, w.name); return { kind, name: n, ranges: io.list(w.ranges, (r) => range(io, r)) }; });
  const modes = io.list(p.modes, (m) => mode(io, m)), leftC = hex(io, 94, p.leftC ?? NO_LIBRARY);
  io.k('profile end', 2);
  const id = io.u32(p.id);
  self(io, start);
  return { name, maker, number, guid, leftA, leftB, wheels, modes, leftC, id };
}
/** Two ones, 68 empty bytes and two ones. Profiles from SoundSwitch's own library have checksums in there. */
const NO_LIBRARY = `${'00'.repeat(8)}0100000001000000${'00'.repeat(68)}0100000001000000${'00'.repeat(2)}`;

// --- Which lights there are ---------------------------------------------------------------------------------------------------

function cell(io, c, refs, index) {
  const start = io.pos, number = refs.push([start, 0]);
  io.k('light part', OBJECT + number, 2, 5);
  const name = text(io, c.name);
  io.k('light part', -1);
  const texts = [text(io, c.texts?.[0] ?? ''), text(io, c.texts?.[1] ?? '')];
  io.k('light part number', index);
  for (let i = 2; i < 9; i++) texts.push(text(io, c.texts?.[i] ?? ''));
  const left = hex(io, 12, c.left ?? `${'00'.repeat(8)}${Buffer.from(Uint32Array.of(number - 1).buffer).toString('hex')}`);
  const rest = hex(io, 60, c.rest ?? PLAIN_PART);
  refs[number - 1][1] = io.pos - start;
  self(io, start);
  return { name, texts, left, rest };
}
const PLAIN_PART = [0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0].map((n) => `0${n}000000`).join('');

/** `mode` counts from 0 in the profile, `address` from 0. */
function light(io, f, refs) {
  const start = io.pos, number = refs.push([start, 0]), n = f.cells?.length;
  io.k('light', OBJECT + number, 1, 7);
  const count = io.u32(n);
  io.k('light', -count);
  const cells = Array.from({ length: count }, (_, i) => cell(io, f.cells?.[i] ?? {}, refs, i));
  const left = hex(io, 12, f.left), guid = io.guid(f.profile), flag = io.u8(f.flag);
  const v = { mode: io.u32(f.mode), address: io.u32(f.address), profileId: io.u32(f.profileId), kind: io.u32(f.kind), controlGroup: io.u32(f.controlGroup) };
  refs[number - 1][1] = io.pos - start;
  self(io, start);
  return { cells, left, profile: guid, flag, ...v };
}

function track(io, t, depth = 0) {
  if (depth > 16) throw new FormatError('groups are nested too deeply');
  const isLight = io.u32(t.tracks ? 0 : 1);
  if (isLight > 1) throw new FormatError('unknown kind of track');
  io.k('track', 3, 2);
  const row = io.u32(t.row), name = text(io, t.name);
  if (isLight) { const device = io.u32(t.device); return { row, name, device, colour: io.u32(t.colour) }; }
  const label = text(io, t.label), tracks = io.list(t.tracks, (x) => track(io, x, depth + 1));
  return { row, name, label, tracks, colour: io.u32(t.colour) };
}

function venue(io, v, refs) {
  io.k('venue', 4);
  const guid = io.guid(v.guid), name = text(io, v.name);
  io.k('venue', 15, 2, 1);
  const profiles = io.list(v.profiles, (p) => profile(io, p));
  io.k('lights', 1);
  const count = io.u32(v.lights?.length);
  io.k('lights', -count);
  const first = refs.length, lights = Array.from({ length: count }, (_, i) => light(io, v.lights?.[i] ?? {}, refs));
  const numbers = lights.map((_, i) => { byte(io, 'light number', 1); return io.u32(v.numbers?.[i]); });
  // The parts again, as numbers of the objects above.
  const parts = [];
  let n = first;
  for (const l of lights) { n++; for (let i = 0; i < l.cells.length; i++) parts.push(++n); }
  io.k('parts', 1, parts.length, -parts.length, ...parts);
  // Every value a part has: first its place in a row of bytes, then its type. The numbers run through all lights.
  io.k('values', 3, 1, 1);
  let at = 0;
  const slots = io.list(v.slots, (x, i) => { io.k('value', 1); const place = io.u32(x.place ?? at), size = io.u32(x.size), id = io.u32(x.id ?? i); at = place + size; return { id, place, size }; });
  const values = slots.map((_, i) => { io.k('value', 1); const id = io.u32(v.values?.[i].id ?? i); io.k('value', 1); const from = io.u32(v.values?.[i].from ?? id), type = io.u32(v.values?.[i].type); io.k('value', 1); const to = io.u32(v.values?.[i].to ?? from); return { id, from, type, to }; });
  io.k('values', 0);
  const devices = io.list(v.devices, (d, i) => {
    io.k('device', 7, 0, 0, i, 1, parts[i]);
    const label = text(io, d.label ?? 'Un-named'), unit = io.u32(d.unit), own = io.list(d.values, (x) => io.u32(x));
    return { label, unit, values: own, device: io.u32(d.device) };
  });
  const nextDevice = io.u32(v.nextDevice);
  if (io.u16(0xffff) !== 0xffff) throw new FormatError('the devices do not end where they should');
  io.k('devices end', 1, 0);
  const nextRow = io.u32(v.nextRow), tracks = io.list(v.tracks, (t) => track(io, t));
  return { guid, name, profiles, lights, numbers, slots, values, devices, nextDevice, nextRow, tracks };
}

// --- Positions, looks and cues ------------------------------------------------------------------------------------------------

/** A list of named things with values per venue. The name follows the values, and folders come last. */
function named(io, l, head, perVenue, value) {
  const version = io.u32(l?.version ?? 2), items = [];
  if (version !== 1 && version !== 2) throw new FormatError('unknown list version');
  for (let i = 0; ; i++) {
    const e = l?.items?.[i], index = io.i32(e ? i : -1);
    if (index === -1) break;
    if (index !== i) throw new FormatError('a list is not in order');
    io.k('list', head);
    const venues = io.list(e?.venues, (s) => { const guid = io.guid(s.guid); io.k('list', ...perVenue); return { guid, values: io.list(s.values, (x) => value(io, x)) }; });
    const name = text(io, e?.name), colour = io.u32(e?.colour);
    items.push({ venues, name, colour, guid: io.guid(e?.guid) });
  }
  io.k('list length', items.length);
  const order = items.map((_, i) => io.u32(l?.order?.[i] ?? i));
  const folders = version < 2 ? [] : Array.from({ length: io.u16(l?.folders?.length) }, (_, i) => {
    const f = l?.folders?.[i], name = text(io, f?.name), row = io.u16(f?.row), n = io.u16(f?.items.length);
    return { name, row, items: Array.from({ length: n }, (_, j) => io.u32(f?.items[j])) };
  });
  return { version, items, order, folders };
}
const aim = (io, a) => { const row = io.u32(a.row); io.k('position', 1); return { row, pan: io.u32(a.pan), tilt: io.u32(a.tilt) }; };
const setting = (io, a) => { io.k('cue', 1); return { row: io.u32(a.row), type: io.u32(a.type), value: io.u32(a.value) }; };

function look(io, l) {
  io.k('look', 5);
  const name = text(io, l.name), level = (e) => ({ key: io.u32(e.key), value: io.f64(e.value) });
  return {
    name, intensity: io.list(l.intensity, level), strobe: io.list(l.strobe, level),
    colour: io.list(l.colour, (e) => ({ key: io.u32(e.key), argb: io.u32(e.argb), extra: io.u32(e.extra) })),
    position: io.list(l.position, (e) => ({ key: io.u32(e.key), guid: io.guid(e.guid) })),
    attributes: io.list(l.attributes, (a) => setting(io, a)),
  };
}
const looks = (io, l, from, n) => Array.from({ length: n }, (_, i) => look(io, l?.[i] ?? { name: String(from + i) }));

/** What SoundSwitch 2.11 added for each of the 128 looks: whether it is empty, its movements and its fades. */
function lookExtra(io, e) {
  io.k('look extra', 6);
  const empty = io.u8(e?.empty ?? 1), n = io.u32(e?.movements?.length);
  if (n > 4096) throw new FormatError('too many movements');
  return { empty, movements: Array.from({ length: n }, (_, i) => hex(io, 31, e?.movements[i])), fades: hex(io, 16, e?.fades) };
}

function setup(io, f) {
  const head = io.header(), version = io.u32(f.version ?? 11), refs = [];
  if (version !== 10 && version !== 11) throw new FormatError(`light setup version ${version} is not known`);
  const venues = io.list(f.venues, (v) => venue(io, v, refs));
  const positions = named(io, f.positions, 2, [2], aim);
  io.k('looks', 3, 0);
  const looksVersion = io.u32(f.looksVersion ?? 3);
  const banks = io.list(f.banks, (b) => { const guid = io.guid(b.guid); io.k('looks', 1, LOOKS); return { guid, looks: looks(io, b.looks, 1, LOOKS) }; });
  const cues = named(io, f.cues, 1, [1, 1], setting);
  let pages = null, more = null;
  if (version === 11) {
    io.k('more looks', 3);
    pages = Array.from({ length: io.u8(f.pages?.length) }, (_, i) => text(io, f.pages?.[i]));
    more = io.list(f.more, (b) => { const guid = io.guid(b.guid); io.k('more looks', 2); return { guid, looks: looks(io, b.looks, LOOKS + 1, MORE_LOOKS), extra: Array.from({ length: LOOKS + MORE_LOOKS }, (_, i) => lookExtra(io, b.extra?.[i])) }; });
  }
  const end = io.pos;
  byte(io, 'footer', 1); byte(io, 'footer', 0);
  io.k('footer', 1, -1);
  if (io.guid(FOOTER_GUID) !== FOOTER_GUID) throw new FormatError('unknown footer');
  io.k('footer', 0);
  const table = io.pos;
  io.k('footer', 1, refs.length, -refs.length);
  for (const [at, size] of refs) io.k('footer entry', 1, at, size, 0);
  io.k('footer', 1, -1, 7);
  for (const c of 'Default') byte(io, 'footer', c.charCodeAt(0));
  if (io.reading) {
    if (head.footerA !== end || head.footerB !== table) throw new FormatError('the footer is not where the header says');
    if (io.pos !== io.bytes.length) throw new FormatError(`${io.bytes.length - io.pos} bytes at the end are not understood`);
  } else { io.patchU32(8, end); io.patchU32(12, table); }
  return { version, looksVersion, venues, positions, banks, cues, pages, more };
}

export const readSetup = (data) => setup(new IO(data), {});
export function writeSetup(f) { const io = new IO(); setup(io, f); return Buffer.from(io.done()); }

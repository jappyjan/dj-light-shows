// Reads and writes `{GUID}.ssfile`, the light show of one song. One grammar serves both directions (see IO).
// The layout was worked out by https://github.com/nansravn/nextrack (docs/soundswitch/file-format.md, MIT).
// Every value that is the same in all known files is checked, so an unknown variant is refused, never damaged.
import { FormatError, IO } from '../vendor/ss-designer/io.ts';

const MARK = 0x80808080, END = 0xffffffff, OBJECT = 0x80000000;
const SHAPES_GUID = '2979B4E8-7CCE-4151-8BBE-716A8DD523FD';
export const FULL = 0xffffffa0; // what SoundSwitch itself writes for 100 %

const bytes = (io, n, v) => Array.from({ length: n }, (_, i) => io.u8(v?.[i]));
const span = (what) => (io, s) => { io.k(what, 1, 1); return { start: io.u32(s.start), end: io.u32(s.end) }; };

/** An optional section: `mark` in front when it is there, 0 when it is not. */
function section(io, v, mark, read) {
  const at = io.pos, got = io.u32(v ? mark : 0);
  if (got === 0) return null;
  if (got !== mark) throw new FormatError(`unknown section marker at 0x${at.toString(16)}`);
  return read(v ?? {});
}

function lanes(io, v) {
  const out = [];
  for (let i = 0; ; i++) {
    const attr = io.u32(v?.[i]?.attr ?? END);
    if (attr === END) return out;
    io.k('lane', 1);
    const fallback = io.u32(v?.[i]?.fallback == null ? 0 : 1) ? io.u32(v?.[i]?.fallback) : null;
    out.push({ attr, fallback, keys: io.list(v?.[i]?.keys, (p) => {
      io.k('key', 2);
      const t = io.u32(p.t);
      io.k('key time', t);
      const level = io.u32(p.level);
      if (io.u8(0) !== 0) throw new FormatError('key flag');
      return { t, level };
    }) });
  }
}

function row(io, r, objects) {
  const id = io.u32(r.id);
  const lane = lanes(io, r.lanes);
  const active = section(io, r.active, 1, (s) => { io.k('active', 1); return io.list(s, (x) => span('active')(io, x)); });
  const owner = io.u32(r.owner);
  const colours = section(io, r.colours, MARK, (s) => { io.k('colours', 1); return io.list(s, (c) => {
    io.k('colour', 1, 2, 1);
    return { start: io.u32(c.start), end: io.u32(c.end), from: io.u32(c.from), fromExtra: io.u32(c.fromExtra), to: io.u32(c.to), toExtra: io.u32(c.toExtra) };
  }); });
  const positions = section(io, r.positions, MARK, (s) => {
    io.k('positions', 2, 1);
    return {
      presets: io.list(s.presets, (p) => ({ guid: io.guid(p.guid), index: io.u32(p.index) })),
      at: io.list(s.at, (p) => { io.k('position', 1, 1); const t = io.u32(p.t); io.k('position', 1); return { t, index: io.u32(p.index) }; }),
    };
  });
  const strobes = section(io, r.strobes, MARK, (s) => { io.k('strobes', 1); return io.list(s, (b) => {
    io.k('strobe', 1);
    return { ...span('strobe')(io, b), from: io.f64(b.from), to: io.f64(b.to) };
  }); });
  const positionSpans = section(io, r.positionSpans, MARK, (s) => { io.k('position spans', 1); return io.list(s, (x) => span('position span')(io, x)); });
  const shapes = section(io, r.shapes, MARK, (s) => { io.k('shapes', 1, 1); return io.list(s, (m) => {
    io.k('shape', 0, 2);
    const params = [0, 1, 2, 3].map((i) => io.f64(m.params?.[i]));
    const flag = io.u8(m.flag);
    io.k('shape', 1);
    const start = io.u32(m.start), end = io.u32(m.end), at = io.pos;
    objects.push(at);
    io.k('shape object', OBJECT + objects.length);
    const kind = io.u32(m.kind);
    io.k('shape object', 1, at + 4);
    return { params, flag, start, end, kind };
  }); });
  return { id, lanes: lane, active, owner, colours, positions, strobes, positionSpans, shapes };
}

function script(io, f) {
  const { footerA, footerB } = io.header();
  const objects = [];
  const version = io.u32(f.version);
  if (version !== 12 && version !== 13) throw new FormatError(`show version ${version} is not known yet`);
  const venues = io.list(f.venues, (v) => {
    io.k('venue', 4);
    const guid = io.guid(v.guid);
    io.k('venue', 3);
    const rows = io.list(v.rows, (r) => row(io, r, objects));
    io.k('venue end', 1, 0);
    return { guid, rows };
  });
  io.k('tempo', 1);
  const tempo = io.list(f.tempo, (a) => { io.k('tempo', 1); return { t: io.u32(a.t), bpm: io.f64(a.bpm) }; });
  const afterTempo = bytes(io, 15, f.afterTempo);
  const main = row(io, f.main ?? {}, objects);
  io.k('cues', 1, 0, 0, 1, 1, 0, 1, 1);
  const cuePresets = io.list(f.cuePresets, (p) => ({ guid: io.guid(p.guid), index: io.u32(p.index) }));
  const cues = io.list(f.cues, (c) => { io.k('cue', 1, 1); return { t: io.u32(c.t), index: io.u32(c.index) }; });
  const afterCues = bytes(io, 10, f.afterCues);
  if (version >= 13) {
    io.k('row lists', 1);
    for (const v of venues) for (const _ of v.rows) io.k('row list', MARK, 1, 0);
  }
  // The table of movement shapes. Files without a shape have none.
  let ending = null;
  if (io.reading ? footerA : objects.length) {
    if (io.reading && io.pos !== footerA) throw new FormatError('the show does not end where its header says');
    if (!io.reading) io.patchU32(8, io.pos);
    bytes(io, 2, [1, 0]);
    io.k('footer', 1, END);
    if (io.guid(SHAPES_GUID) !== SHAPES_GUID) throw new FormatError('unknown footer');
    io.k('footer', 0);
    if (io.reading && io.pos !== footerB) throw new FormatError('unexpected footer position');
    if (!io.reading) io.patchU32(12, io.pos);
    io.k('footer', 1, objects.length, -objects.length, 1);
    for (const at of objects) io.k('footer entry', at, 12, 0, 1);
    ending = bytes(io, io.reading ? io.bytes.length - io.pos : f.ending.length, f.ending);
  }
  if (io.reading && io.pos !== io.bytes.length) throw new FormatError(`${io.bytes.length - io.pos} bytes at the end are not understood`);
  return { version, venues, tempo, afterTempo, main, cuePresets, cues, afterCues, ending };
}

export const readScript = (data) => script(new IO(data), {});
export function writeScript(show) {
  const io = new IO();
  script(io, show);
  return io.done();
}

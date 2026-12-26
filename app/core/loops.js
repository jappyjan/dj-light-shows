// The list of patterns ("autoloops") that SoundSwitch plays for songs without a show. A project has 128 of them in two files.
// The layout is from https://github.com/novoapro/ss-designer (index-file.ts, MIT).
import { FormatError, IO } from '../../poc/vendor/ss-designer/io.ts';

function index(io, f) {
  io.header();
  const version = io.u32(f.version), banks = io.list(f.banks, (b) => { io.k('bank', 1); return io.wstr(typeof b === 'string' ? b : ''); });
  if (version !== 2 && version !== 3) throw new FormatError(`pattern list version ${version} is not known`);
  const entries = io.list(f.entries, (e) => { io.k('pattern', 2); const slot = io.u32(e.slot), bars = io.u32(e.bars); io.k('pattern', 1); return { slot, bars, name: io.wstr(e.name), bank: io.u32(e.bank) }; });
  const order = banks.map((_, b) => { const slots = io.list(f.order?.[b], (s) => io.u32(typeof s === 'number' ? s : 0)); if (io.u8(1) !== 1) throw new FormatError('bad bank order'); return slots; });
  if (io.reading && io.pos !== io.bytes.length) throw new FormatError('bytes at the end of the pattern list are not understood');
  return { version, banks, entries, order };
}
export const readLoops = (data) => index(new IO(data), {});
export function writeLoops(f) { const io = new IO(); index(io, f); return Buffer.from(io.done()); }

export const LOOP_COUNT = 128;
/** Both lists for a new project: four banks of 32, the first 8 of each in the first file. */
export function newLoops(bars = 16) {
  const slot = (bank, i) => (i < 8 ? bank * 8 + i : 32 + bank * 24 + i - 8), banks = [0, 1, 2, 3], names = banks.map((b) => `Bank ${b + 1}`);
  const order = banks.map((b) => Array.from({ length: 32 }, (_, i) => slot(b, i)));
  const entries = order.flatMap((slots, bank) => slots.map((s, i) => ({ slot: s, bars, name: `Dark ${bank * 32 + i + 1}`, bank }))).sort((a, b) => a.slot - b.slot);
  return {
    'SoundSwitchAutoLoops.bin': writeLoops({ version: 2, banks: names, entries: entries.filter((e) => e.slot < 32), order: order.map((o) => o.filter((s) => s < 32)) }),
    'SoundSwitchAutoLoopsEx.bin': writeLoops({ version: 3, banks: names, entries: entries.filter((e) => e.slot >= 32), order }),
  };
}

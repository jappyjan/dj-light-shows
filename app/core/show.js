// Turns the blocks of the timeline (timeline.js) into the show file of one song. Everything that has no block stays dark or at zero.
import { isDeepStrictEqual } from 'node:util';
import { blankShow } from '../../poc/src/blank.js';
import { readScript, writeScript } from '../../poc/src/script.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { mainVenue, valueCues } from './setup.js';
import { writeSetup } from './setup-format.js';
import { beatClock, checkBlocks, commonTracks, INTENSITY, lightKeys, shapeOf, tracksOf, valueStates } from './timeline.js';

/** How a file with movements ends: with the name of the light setup. */
export const endingFor = (name) => { const text = Buffer.from(name), head = Buffer.alloc(8, 0xff); head.writeUInt32LE(text.length, 4); return [...head, ...text]; };

/** An empty show for a light setup. Reading the setup for it is slow, and mostly it is the same one again. */
let last = null;
function blankFor(setup) {
  const file = writeSetup(setup);
  if (!last?.file.equals(file)) last = { file, show: blankShow(readVenues(file)) };
  return last.show;
}

/** `song` is { first, bpm, ms } or { tempo, ms }. Gives the file and the setup it belongs to, which has more in it when channels are switched. */
export function buildShow({ setup, lights, blocks, song, projectId }) {
  const own = tracksOf(lights), tracks = [...commonTracks(own, { cues: true }), ...own], tempo = song.tempo ?? [{ t: Math.round(song.first), bpm: song.bpm }], clock = beatClock(tempo), end = Math.round(song.ms);
  if (!(end > clock(4))) throw new Error('The length of this song is not known');
  checkBlocks(blocks, tracks);
  const values = valueCues(setup, valueStates(blocks, tracks, clock, end), projectId);
  setup = values.setup;

  const base = blankFor(setup), main = mainVenue(setup).guid, whole = () => [{ start: 0, end }], dark = () => [{ t: 0, level: 0 }, { t: end, level: 0 }];
  const level = (r, keys) => r.lanes.map((l) => ({ ...l, keys: l.attr === INTENSITY ? keys : [] })), of = (id) => blocks.filter((b) => b.track === id && clock(b.from) < end).sort((a, b) => a.from - b.from);
  const place = (list, id) => { const x = list.find((p) => p.guid === id); if (!x) throw new Error('The show uses a position or switch that is not there any more'); return x.index; };
  const aimed = (id) => { const list = of(`${id}/pos`); return list.length ? { at: list.map((b) => ({ t: clock(b.from), index: place(base.main.positions.presets, b.position) })), spans: list.map((b) => ({ start: clock(b.from), end: Math.min(clock(b.to), end) })) } : { at: [], spans: [] }; };
  const shaped = (id) => of(`${id}/shape`).map((b) => shapeOf(b, clock(b.from), Math.min(clock(b.to), end)));
  const show = {
    ...base, tempo,
    venues: base.venues.map((v) => ({ ...v, rows: v.rows.map((r) => {
      const track = v.guid === main && tracks.find((t) => t.id === String(r.id)), mine = track ? of(track.id) : [];
      const part = mine.length ? lightKeys(mine, clock, end, track) : { keys: dark(), colours: [], strobes: [] }, aim = v.guid === main ? aimed(r.id) : { at: [], spans: [] };
      return { ...r, lanes: level(r, part.keys), active: whole(), colours: part.colours, strobes: part.strobes, positions: { ...r.positions, at: aim.at }, positionSpans: aim.spans, shapes: v.guid === main ? shaped(r.id) : [] };
    }) })),
    main: { ...base.main, lanes: level(base.main, dark()), colours: [{ start: 0, end, from: 0xff000000, fromExtra: 0, to: 0xff000000, toExtra: 0 }], positions: { ...base.main.positions, at: aimed('main').at }, shapes: shaped('main') },
    cues: [...of('cues').flatMap((b) => b.cue.map((id) => ({ t: clock(b.from), id }))), ...values.cues].map((c, i) => [c, i]).sort(([a, i], [b, j]) => a.t - b.t || i - j).map(([c]) => ({ t: c.t, index: place(base.cuePresets, c.id) })),
  };
  if ([show.main, ...show.venues.flatMap((v) => v.rows)].some((r) => r.shapes?.length)) show.ending = endingFor(mainVenue(setup).name);
  const file = Buffer.from(writeScript(show));
  if (!isDeepStrictEqual(readScript(file), show)) throw new Error('The show did not come out right, so nothing was saved. Your work is kept');
  return { file, setup, show };
}

/** A pattern for songs that have no show. Ours keep every light dark. */
export function darkLoop(setup, bars = 16) {
  const base = blankFor(setup), end = Math.round(bars * 4 * 600), dark = () => [{ t: 0, level: 0 }, { t: end, level: 0 }];
  const level = (r) => r.lanes.map((l) => ({ ...l, keys: l.attr === INTENSITY ? dark() : [] }));
  return Buffer.from(writeScript({
    ...base, tempo: [{ t: 0, bpm: 100 }], afterCues: [bars, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    venues: base.venues.map((v) => ({ ...v, rows: v.rows.map((r) => ({ ...r, lanes: level(r), active: [{ start: 0, end }] })) })),
    main: { ...base.main, lanes: level(base.main) },
  }));
}

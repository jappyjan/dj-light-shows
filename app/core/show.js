// Turns the blocks of the timeline (timeline.js) into the show file of one song. Everything that has no block stays dark.
import { isDeepStrictEqual } from 'node:util';
import { blankShow } from '../../poc/src/blank.js';
import { readScript, writeScript } from '../../poc/src/script.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { DOES } from './lights.js';
import { addCues, mainVenue } from './setup.js';
import { writeSetup } from './setup-format.js';
import { beatClock, checkBlocks, INTENSITY, lightKeys, ON, relayStates, tracksOf } from './timeline.js';

/** `song` is { first, bpm, ms } or { tempo, ms }. Gives the file and the setup it belongs to, which has more in it when relays are used. */
export function buildShow({ setup, lights, blocks, song, projectId }) {
  const tracks = tracksOf(lights), tempo = song.tempo ?? [{ t: Math.round(song.first), bpm: song.bpm }], clock = beatClock(tempo), end = Math.round(song.ms);
  if (!(end > clock(4))) throw new Error('The length of this song is not known');
  checkBlocks(blocks, tracks);

  const states = relayStates(blocks, tracks, clock, end).map((s) => ({ ...s, name: `Relays: ${s.relays.map((r, i) => `${r.name} ${s.on[i] ? 'on' : 'off'}`).join(', ')}`, values: s.relays.map((r, i) => ({ row: r.row, type: generalType(setup, r), value: s.on[i] ? ON : 0 })).sort((a, b) => a.row - b.row || a.type - b.type) }));
  const unique = states.filter((s, i) => states.findIndex((x) => x.key === s.key) === i), added = addCues(setup, unique, projectId);
  setup = added.setup;

  const base = blankShow(readVenues(writeSetup(setup))), main = mainVenue(setup).guid, whole = () => [{ start: 0, end }], dark = () => [{ t: 0, level: 0 }, { t: end, level: 0 }];
  const level = (r, keys) => r.lanes.map((l) => ({ ...l, keys: l.attr === INTENSITY ? keys : [] }));
  const show = {
    ...base, tempo,
    venues: base.venues.map((v) => ({ ...v, rows: v.rows.map((r) => {
      const track = v.guid === main && tracks.find((t) => t.id === String(r.id)), mine = track ? blocks.filter((b) => b.track === track.id) : [];
      const part = mine.length ? lightKeys(mine, clock, end, track) : { keys: dark(), colours: [] };
      return { ...r, lanes: level(r, part.keys), active: whole(), colours: part.colours };
    }) })),
    main: { ...base.main, lanes: level(base.main, dark()), colours: [{ start: 0, end, from: 0xff000000, fromExtra: 0, to: 0xff000000, toExtra: 0 }] },
    cues: states.map((s) => ({ t: s.t, index: added.places[unique.findIndex((x) => x.key === s.key)] })),
  };
  const file = Buffer.from(writeScript(show));
  if (!isDeepStrictEqual(readScript(file), show)) throw new Error('The show does not read back the same, so it was not written');
  return { file, setup, show };
}

/** SoundSwitch's number for a relay channel: relays have none of their own, so it depends on the light. */
function generalType(setup, r) {
  const v = mainVenue(setup), at = deviceIndex(setup, r.row), channel = Number(r.id.split('/')[1]);
  let n = 0;
  for (const l of v.lights) for (let i = 0; i < l.cells.length; i++) if (n++ === at) {
    const p = setup.venues.flatMap((x) => x.profiles).find((x) => x.guid === l.profile), a = p.modes[l.mode].cells[i].attributes.find((x) => x.channel === channel);
    if (Object.values(DOES).includes(a.type)) throw new Error(`${r.name} is not a relay`);
    return a.type;
  }
  throw new Error(`${r.name} was not found in the light setup`);
}
function deviceIndex(setup, row) {
  const v = mainVenue(setup), all = (t) => t.flatMap((x) => (x.tracks ? all(x.tracks) : [x])), device = all(v.tracks).find((t) => t.row === row)?.device;
  return v.devices.findIndex((d) => d.device === device);
}

/** A pattern for songs that have no show. Ours keep every light dark. */
export function darkLoop(setup, bars = 16) {
  const base = blankShow(readVenues(writeSetup(setup))), end = Math.round(bars * 4 * 600), dark = () => [{ t: 0, level: 0 }, { t: end, level: 0 }];
  const level = (r) => r.lanes.map((l) => ({ ...l, keys: l.attr === INTENSITY ? dark() : [] }));
  return Buffer.from(writeScript({
    ...base, tempo: [{ t: 0, bpm: 100 }], afterCues: [bars, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    venues: base.venues.map((v) => ({ ...v, rows: v.rows.map((r) => ({ ...r, lanes: level(r), active: [{ start: 0, end }] })) })),
    main: { ...base.main, lanes: level(base.main) },
  }));
}

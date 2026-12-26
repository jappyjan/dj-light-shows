// An empty show for a light setup, for songs that have none to start from. Rows, order and constants are as in SoundSwitch 2.10 files.
import { compareGuids } from '../vendor/ss-designer/io.ts';

const rowsOf = (tracks, owner = 1) => tracks.flatMap((t) => [{ id: t.row, owner }, ...rowsOf(t.tracks ?? [], t.row)]);
const lane = (attr, fallback = null) => ({ attr, fallback, keys: [] });

export function blankShow(venues) {
  const list = (items) => items.map(({ guid, index }) => ({ guid, index })).sort((a, b) => compareGuids(a.guid, b.guid));
  const presets = list(venues[0].positions);
  const empty = () => ({ colours: [], positions: { presets, at: [] }, strobes: [], shapes: [] });
  return {
    version: 12,
    venues: venues.map((v) => ({ guid: v.guid, rows: rowsOf(v.trackList.tracks).map((r) => ({ ...r, lanes: [lane(4, 0)], active: [], ...empty(), positionSpans: [] })) })),
    tempo: [], afterTempo: [1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    main: { id: 2, owner: 0, lanes: [lane(4, 0), ...[2, 3, 4, 5, 6, 7].map((a) => lane(a))], active: null, ...empty(), positionSpans: null },
    cuePresets: list(venues[0].attributeCues), cues: [], afterCues: [...Array(9).fill(0), 1], ending: null,
  };
}

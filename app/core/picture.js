// What the window needs to draw a show: the data that would be saved, with positions and saved switches looked up in the light setup.
import { mainVenue, typeOf } from './setup.js';
import { byteOf } from './dmx.js';

/** What the values of colour wheels and strobe channels stand for, where the setup knows it. */
export function rangesOf(setup, lights) {
  const v = mainVenue(setup), out = {};
  let n = 0;
  const cells = v.lights.flatMap((l) => { const p = setup.venues.flatMap((x) => x.profiles).find((x) => x.guid === l.profile); return l.cells.map((_, i) => ({ profile: p, attributes: p?.modes[l.mode]?.cells[i]?.attributes ?? [] })); });
  for (const l of lights) for (const p of l.parts) {
    const c = cells[n++];
    if (!c) break;
    for (const a of c.attributes) {
      const ranges = a.wheel ? c.profile.wheels.find((w) => w.name === a.wheel)?.ranges : a.ranges;
      if (ranges?.length && [2, 41].includes(a.type)) out[`${p.row}/${a.channel}`] = ranges.map(({ from, to, argb, kind }) => ({ from, to, argb, kind }));
    }
  }
  return out;
}

/** `made` is { show, setup } from previewShow. */
export function pictureOf({ show, setup }, lights) {
  const venue = mainVenue(setup).guid, items = new Map(setup.cues.items.map((c) => [c.guid, c])), index = new Map(show.cuePresets.map((p) => [p.index, items.get(p.guid)])), places = new Map();
  for (const l of lights) for (const p of l.parts) for (const c of p.channels) { try { places.set(`${p.row}/${typeOf(setup, p.row, c.at)}`, l.address + c.at); } catch { /* not in the setup */ } }
  const sets = (c) => (c?.venues.find((v) => v.guid === venue)?.values ?? []).flatMap((v) => { const at = places.get(`${v.row}/${v.type}`); return at === undefined ? [] : [[at, byteOf(v.value)]]; });
  return {
    show, venue, cues: [...show.cues].sort((a, b) => a.t - b.t).map((c) => ({ t: c.t, sets: sets(index.get(c.index)) })),
    aims: Object.fromEntries(setup.positions.items.map((p) => [p.guid, Object.fromEntries((p.venues.find((v) => v.guid === venue)?.values ?? []).map((a) => [a.row, [a.pan, a.tilt]]))])),
  };
}

// What the window needs to draw a show: which devices the lights are and what their values mean, and the data that would be saved, with
// positions and saved switches looked up in the light setup.
import { fits, meansOf, sourceOf } from './device.js';
import { deviceOf, modeOf, recognise } from './devices.js';
import { byteOf } from './dmx.js';
import { mainVenue, typeOf } from './setup.js';

/** Every part of the lights in a setup with what the project itself has about it: { light, part, attributes, profile }. */
function partsIn(setup, lights) {
  const v = mainVenue(setup), profiles = setup.venues.flatMap((x) => x.profiles), rows = new Map(), flatten = (tracks) => tracks.flatMap((t) => (t.tracks ? flatten(t.tracks) : [t]));
  const row = new Map(flatten(v.tracks).map((t) => [t.device, t.row]));
  let n = 0;
  for (const l of v.lights) { const profile = profiles.find((p) => p.guid === l.profile); l.cells.forEach((_, i) => rows.set(row.get(v.devices[n++]?.device), { profile, attributes: profile?.modes[l.mode]?.cells[i]?.attributes ?? [] })); }
  return lights.flatMap((light) => light.parts.flatMap((part) => (rows.has(part.row) ? [{ light, part, ...rows.get(part.row) }] : [])));
}
const rangesIn = (profile, a) => (a.wheel ? profile.wheels.find((w) => w.name === a.wheel)?.ranges : a.ranges) ?? [];

/**
 * What the values of all channels mean: { devices, means, names, makers }. `chosen` is what the person said (see the document in location.js):
 * { light: { id, mode } }, where an `id` of null is "not this device". `from` is the same for a light that was added from the library.
 * `devices` says per light what it is: { id, mode, maker, name, source }. `means` is for the picture:
 * { "row/channel": ranges }, with { "row/known": [] } for the parts of a known device and { "row/master": [] } where one dims all the others.
 * Lights without a device only have in it what they always had. `names` has everything that is known, for choosing a value,
 * `makers` who made the others, as the project says. `types` are SoundSwitch's numbers of all channels, for dropChannel() in changes.js.
 */
export function explain(setup, lights, chosen = {}) {
  const devices = {}, means = {}, names = {}, makers = {}, parts = partsIn(setup, lights);
  for (const l of lights) {
    const said = chosen[l.id], first = parts.find((p) => p.light === l), own = said && 'id' in said, want = own ? said : said?.from;
    let is = null;
    if (want?.id && deviceOf(want.id)) { const m = modeOf(want.id, want.mode, l); if (m && fits(l, m)) is = { id: want.id, mode: m.name }; } else if (!own && first?.profile) is = recognise(l, first.profile);
    const d = is && deviceOf(is.id), mode = d?.modes.find((m) => m.name === is.mode);
    if (first?.profile?.maker && first.profile.maker !== 'Own light') makers[l.id] = first.profile.maker;
    if (is) devices[l.id] = { ...is, maker: d.maker, name: d.name, source: sourceOf(d), ...(d.source === 'mine' ? { mine: true } : {}) };
    const got = meansOf(mode, l, (row, at) => { const { profile, attributes = [] } = parts.find((x) => x.part.row === row) ?? {}, a = attributes.find((x) => x.channel === at); return a ? rangesIn(profile, a) : []; });
    Object.assign(means, got.means); Object.assign(names, got.names);
  }
  return { devices, means, names, makers, types: Object.fromEntries(parts.flatMap(({ part, attributes }) => attributes.map((a) => [`${part.row}/${a.channel}`, a.type]))) };
}

/** What the values of colour wheels and strobe channels stand for, where the setup knows it. What a show sends depends on this and on no library. */
export function rangesOf(setup, lights) {
  const out = {};
  for (const { part, attributes, profile } of partsIn(setup, lights)) for (const a of attributes) { const ranges = [2, 41].includes(a.type) ? rangesIn(profile, a) : []; if (ranges.length) out[`${part.row}/${a.channel}`] = ranges.map(({ from, to, argb, kind }) => ({ from, to, argb, kind })); }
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

// The lights of a project in plain terms, for the app: what they are called, where they start and what each channel does.
// `describe` makes that from a light setup, `applyLights` puts a changed list back. A new project starts from `emptySetup`, an opened
// one from its own file. Both go through the same functions, and whatever is not touched here stays as it was.
import { createHash } from 'node:crypto';
import { fits, KIND } from './device.js';
import { deviceOf, modeOf } from './devices.js';
import { DOES, problems } from './lights.js';
import { VALUES } from './timeline.js';

/** The general numbers seen in real projects. */
const GENERAL = [82, 83, 84, 85], BRIGHTNESS = 1, STROBE = 41;
const BY_TYPE = new Map(Object.entries(DOES).filter(([, t]) => t).map(([k, t]) => [t, k]));
const TRACK_COLOURS = [0xff3b82f6, 0xffa855f7, 0xffec4899, 0xfff97316, 0xffeab308, 0xff22c55e, 0xff06b6d4, 0xffef4444];

export function guidFrom(...parts) {
  const h = createHash('sha256').update(parts.join('\n')).digest('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Channels that only have a general number are told apart by their name, and by the name of the light. */
function guess(name, light) {
  for (const t of [name, light]) {
    if (/laser/i.test(t)) return 'laser';
    if (/haz|fog|smoke|nebel|dunst|\bfan\b/i.test(t)) return 'hazer';
    if (/rela[iy]s?|switch|schalt/i.test(t)) return 'relay';
  }
  return 'other';
}
const doesOf = (a, light) => BY_TYPE.get(a.type) ?? guess(a.name, light);

/** The venue the app works with: the first that has lights. */
export const mainVenue = (f) => f.venues.find((v) => v.lights.length) ?? f.venues[0];
const flat = (tracks) => tracks.flatMap((t) => [t, ...flat(t.tracks ?? [])]);
/** The row numbers that are used. A group can be without one. */
const rowsIn = (v) => flat(v.tracks).map((t) => t.row).filter((r) => r !== 0xffffffff);
const findGroup = (tracks, inside) => flat(tracks).find((t) => t.tracks?.length && t.tracks.every((x) => inside.has(x.row)) && t.tracks.length === inside.size);

/** `parts`: most lights have one. `address` and `at` count from 0. The id of a light is the row of its first part. */
export function describe(f) {
  const v = mainVenue(f), tracks = new Map(flat(v.tracks).filter((t) => !t.tracks).map((t) => [t.device, t]));
  let n = 0;
  return v.lights.map((l) => {
    const p = v.profiles.find((x) => x.guid === l.profile) ?? f.venues.flatMap((x) => x.profiles).find((x) => x.guid === l.profile), mode = p?.modes[l.mode];
    const rows = l.cells.map(() => tracks.get(v.devices[n++].device)), group = l.cells.length > 1 ? findGroup(v.tracks, new Set(rows.map((r) => r?.row))) : null;
    if (!mode || mode.cells.length !== l.cells.length || rows.some((r) => !r)) throw new Error('One of the lights in this project could not be read');
    const name = (group ?? rows[0]).name;
    return {
      id: rows[0].row, name, address: l.address, size: Math.max(mode.channels, ...mode.cells.flatMap((c) => c.attributes.flatMap((a) => [a.channel + 1, a.fine + 1]))),
      parts: mode.cells.map((c, i) => ({ row: rows[i].row, name: rows[i].name, channels: c.attributes.map((a) => ({ at: a.channel, ...(a.fine !== a.channel ? { fine: a.fine } : {}), does: doesOf(a, name), name: a.name })) })),
    };
  });
}

/** Everything a setup needs before the first light is in it. Nothing in here comes from somebody's project. */
export function emptySetup(projectId, name) {
  const guid = guidFrom(projectId, 'venue');
  const looks = { guid, looks: undefined };
  return {
    version: 11, looksVersion: 3,
    venues: [{ guid, name, profiles: [], lights: [], numbers: [], slots: [], values: [], devices: [], nextDevice: 1, nextRow: 3, tracks: [] }],
    positions: { version: 2, items: [{ venues: [{ guid, values: [] }], name: 'Centre', colour: 0xff3b82f6, guid: guidFrom(projectId, 'position') }], order: [0], folders: [] },
    banks: [looks], cues: { version: 2, items: [{ venues: [{ guid, values: [] }], name: 'Nothing', colour: 0xff3b82f6, guid: guidFrom(projectId, 'cue') }], order: [0], folders: [] },
    pages: ['', '', '', ''], more: [{ guid, looks: undefined }],
  };
}

/** What a channel with only a general number does is no more than a guess from its name (see guess), so it is nothing that could be written. */
const said = (x) => JSON.stringify(x, (k, v) => (k === 'type' ? undefined : k === 'does' && !DOES[v] ? 'general' : v)), sameLight = (a, b) => said(a) === said(b);
/** Whether its relays are other ones than in the setup, although they look the same (see dropChannel in changes.js). Only for a light with the same channels as there. */
const retyped = (f, l) => l.parts.some((p) => p.channels.some((c) => !DOES[c.does] && GENERAL.includes(c.type) && typeOf(f, p.row, c.at) !== c.type));
const shape = (l) => said(l.parts.map((p) => p.channels.map(({ at, fine, does }) => ({ at, fine, does }))));

/**
 * A copy of the setup `f` in which the lights are those in `want`. Lights that did not change keep every byte. `devices` is that of the project
 * (see location.js). It only counts for lights that are new: which device a light is that was there before changes nothing here.
 */
export function applyLights(f, want, projectId, devices = {}) {
  const wrong = problems(want), before = new Map(describe(f).map((l) => [l.id, l]));
  const changed = want.filter((l) => !sameLight(l, before.get(l.id)) || retyped(f, l));
  if (!changed.length && want.length === before.size) return f;
  const mine = wrong.filter((w) => changed.some((l) => l.id === w.light));
  if (mine.length) throw new Error(mine.map((w) => w.text).join('\n'));
  const first = f;
  f = structuredClone(f);
  const v = mainVenue(f), rows = new Set([...rowsIn(v), ...want.flatMap((l) => l.parts.map((p) => p.row))]);

  const gone = [...before.keys()].filter((id) => !want.some((l) => l.id === id));
  for (const id of gone) removeLight(v, before.get(id));
  for (const l of changed) if (before.has(l.id)) changeLight(f, v, before.get(l.id), l, projectId); else addLight(v, l, projectId, { ...devices?.[l.id], like: origin(first, devices, l.id) }, first, rows);
  // What SoundSwitch works out again whenever it saves: the place of every value in its own list.
  if (gone.length || changed.length) v.values.forEach((x, i) => { x.to = i; });
  const twice = (list) => new Set(list).size !== list.length;
  if (twice(rowsIn(v)) || twice(v.devices.map((d) => d.device))) throw new Error('Two lights have the same number inside the project, so nothing was changed. Undo the last step');
  v.profiles = v.profiles.filter((p) => f.venues.some((x) => x.lights.some((l) => l.profile === p.guid)) || !gone.length);
  return f;
}

const firstPart = (v, light) => v.lights.slice(0, v.lights.indexOf(light)).reduce((n, l) => n + l.cells.length, 0);
function find(v, l) {
  const device = flat(v.tracks).find((t) => t.row === l.id).device, at = v.devices.findIndex((d) => d.device === device);
  const light = v.lights.find((x) => { const n = firstPart(v, x); return at >= n && at < n + x.cells.length; });
  return { light, at };
}

function removeLight(v, l) {
  const { light, at } = find(v, l), devices = v.devices.splice(at, light.cells.length), ids = new Set(devices.flatMap((d) => d.values)), rows = new Set(l.parts.map((p) => p.row));
  v.slots = v.slots.filter((s) => !ids.has(s.id));
  v.values = v.values.filter((s) => !ids.has(s.id));
  const i = v.lights.indexOf(light);
  v.lights.splice(i, 1); v.numbers.splice(i, 1);
  const prune = (tracks) => tracks.filter((t) => !rows.has(t.row)).map((t) => (t.tracks ? { ...t, tracks: prune(t.tracks) } : t)).filter((t) => !t.tracks || t.tracks.length);
  v.tracks = prune(v.tracks);
}

/** The channels of one part in SoundSwitch's terms. `old` are the channels it had: what is known about their values is kept. `used` are the types that saved switches set. */
function attributes(channels, old = [], used = new Set()) {
  // One with a number of its own is there only once, so it is also found when it moved.
  // SoundSwitch's own switches go by the type of a channel, not by its place. When channels were taken out, those that stay say which type they
  // have (see dropChannel in changes.js). When another number of them is there without that, a channel is known by its name.
  const typed = channels.some((c) => c.type);
  const general = (l) => l.filter((a) => GENERAL.includes(a.type)), single = (l, name) => l.filter((x) => x.name === name).length === 1, moved = typed ? new Map(channels.flatMap((c) => { const a = !DOES[c.does] && c.type && channels.find((x) => !DOES[x.does] && x.type === c.type) === c && general(old).find((x) => x.type === c.type); return a ? [[c, a]] : []; })) : old.length === channels.length ? new Map() : new Map(channels.flatMap((c) => { const a = !DOES[c.does] && single(channels, c.name) && single(old, c.name) && general(old).find((x) => x.name === c.name); return a ? [[c, a]] : []; })), taken = new Set(moved.values());
  // A type that is not in the setup yet, such as that of a light that was never saved, stays too.
  const marked = new Map(); for (const c of channels) if (!DOES[c.does] && !moved.has(c) && GENERAL.includes(c.type) && ![...taken].some((a) => a.type === c.type) && ![...marked.values()].includes(c.type)) marked.set(c, c.type);
  const kept = channels.map((c) => moved.get(c) ?? (typed && !DOES[c.does] ? undefined : old.find((a) => a.channel === c.at && !taken.has(a) && doesOf(a, '') === c.does)) ?? (DOES[c.does] ? old.find((a) => a.type === DOES[c.does]) : typed ? undefined : old.find((a) => a.channel === c.at && !taken.has(a) && GENERAL.includes(a.type))));
  // The types that switches still set, and those of channels that are gone, come last, so that a switch for something that was removed does nothing.
  const free = GENERAL.filter((t) => !kept.some((a) => a?.type === t) && ![...marked.values()].includes(t)).sort((a, b) => used.has(a) - used.has(b) || old.some((x) => x.type === a) - old.some((x) => x.type === b));
  return channels.map((c, i) => (kept[i] ? { ...kept[i], name: c.name, channel: c.at, fine: c.fine ?? c.at } : { type: DOES[c.does] ?? marked.get(c) ?? free.shift(), name: c.name, channel: c.at, fine: c.fine ?? c.at, ranges: [] }));
}
/** Every part has a brightness and a strobe value, also when the light has no channel for it. */
function valuesOf(list) {
  const own = new Map(list.map((a) => [a.type, a.fine != null && a.fine !== a.channel ? 2 : 1]));
  for (const t of [BRIGHTNESS, STROBE]) if (!own.has(t)) own.set(t, 2);
  return [...own].sort((a, b) => a[0] - b[0]).map(([type, size]) => ({ type, size }));
}
function addValues(v, list) {
  let id = Math.max(-1, ...v.slots.map((s) => s.id)), place = Math.max(0, ...v.slots.map((s) => s.place + s.size));
  return valuesOf(list).map(({ type, size }) => {
    v.slots.push({ id: ++id, place, size }); v.values.push({ id, from: id, type, to: id });
    place += size;
    return id;
  });
}
const profileOf = (l, projectId, id, cells) => ({
  name: l.name, maker: 'Own light', number: 0, guid: guidFrom(projectId, 'profile', l.id), wheels: [], id,
  modes: [{ cells, extra: null, channels: l.size, name: 'Mode 1' }],
});
const kindOf = (list) => ([14, 15, 16].every((t) => list.some((a) => a.type === t)) ? 2 : 1);
/** The same for a light of the library: 4 more when it moves, 16 for smoke and haze. Seen in a real project. */
const kindOfAll = (cells) => { const all = cells.flatMap((c) => c.attributes), has = (...types) => all.some((a) => types.includes(a.type)); return has(DOES.smoke) || (!has(1, 14, 15, 16, 87) && all.some((a) => guess(a.name, '') === 'hazer')) ? 16 : kindOf(cells[0].attributes) | (has(3, 4) ? 4 : 0); };

/**
 * What a device of the library is in SoundSwitch's terms. Only ranges that were seen in real projects are written: open, closed, strobe and wheel
 * colours. `copy` is one that a person made as it was when the light was added, for when it is another one or gone by now.
 */
function profileFrom({ id: device, mode: called, made: copy }, l, projectId, id) {
  const now = modeOf(device, called, l), same = now && (!copy || fits(l, now)), d = same ? deviceOf(device) : copy, mode = same ? now : copy?.modes[0];
  if (!mode || mode.parts.length !== l.parts.length) return null;
  const wheels = [], range = (r, name, kind, argb = null) => ({ from: r.from, to: r.to, name, argb, kind }), cells = mode.parts.map((p, i) => ({
    name: p.name, flag: 0, attributes: attributes(p.channels).map((a, k) => {
      const { does, ranges } = p.channels[k], of = (what) => ranges.filter((r) => r.what === what);
      if (does === 'wheel' && of('colour').length) {
        const list = of('colour').map((r) => range(r, r.name, KIND.colour, (0xff000000 | parseInt(r.colours[0].slice(1), 16)) >>> 0)), same = wheels.find((w) => JSON.stringify(w.ranges) === JSON.stringify(list)) ?? { kind: 1, name: `Wheel ${wheels.length + 1}`, ranges: list };
        if (!wheels.includes(same)) wheels.push(same);
        return { ...a, wheel: same.name, shared: 1 };
      }
      if (does !== 'strobe' || !ranges.length) return a;
      // Something has to be open, or the light would stay dark. On a channel that also dims, that is its brightest value.
      const open = of('open').map((r) => [r.from, r.to]), [dims] = of('level'), top = dims && (dims.speed === -1 ? dims.from : dims.to);
      if (!open.length && dims) open.push([top, top]);
      return { ...a, note: 'StrobeValues', ranges: [...open.map(([from, to]) => range({ from, to }, 'SetShutterOpen', KIND.open)), ...of('closed').map((r) => range(r, 'SetShutterClosed', KIND.closed)), ...of('strobe').map((r) => range(r, 'SetShutterStrobe', KIND.strobe))].sort((x, y) => x.from - y.from) };
    }),
  }));
  // One that a person made can be another one the next time.
  const made = d.source === 'mine' ? [JSON.stringify([d.name, d.maker, cells, wheels])] : [];
  return { name: d.name, maker: d.maker || 'Own light', number: 0, guid: guidFrom(projectId, 'device', device, called, ...made), wheels, id, modes: [{ cells, extra: null, channels: mode.size, name: mode.name }] };
}

/** `is` can say what it comes from: `from` is a device of the library, `like` a light of `first` that it is a copy of. `rows` are all that are taken. */
function addLight(v, l, projectId, is, first, rows) {
  const next = Math.max(1000, ...v.profiles.map((p) => p.id)) + 1, was = is.like !== undefined ? sourceOf(first, is.like) : null, like = was?.light.cells.length === l.parts.length ? was : null;
  const made = !like && is.from ? profileFrom(is.from, l, projectId, next) : null, old = like?.profile ?? (made && known(v, made, projectId, l.id)), mode = like?.light.mode ?? 0;
  const cells = l.parts.map((p, i) => ({ ...(old?.modes[mode].cells[i] ?? { name: `Cell ${i + 1}`, flag: 0 }), attributes: attributes(p.channels, old?.modes[mode].cells[i].attributes) }));
  let profile = old;
  // Lights of one kind have one description. When something about this one was changed, it gets its own.
  if (!old || JSON.stringify(cells) !== JSON.stringify(old.modes[mode].cells)) {
    profile = old ? { ...structuredClone(old), guid: guidFrom(projectId, 'profile', l.id), id: next, number: 0, leftA: undefined, leftC: undefined } : profileOf(l, projectId, next, cells);
    if (old) profile.modes[mode] = { ...profile.modes[mode], cells, channels: l.size };
  }
  if (!v.profiles.some((p) => p.guid === profile.guid) && !(like && profile === old && first.venues.some((x) => x.profiles.some((p) => p.guid === old.guid) && x !== mainVenue(first)))) v.profiles.push(structuredClone(profile));

  let unit = Math.max(-1, ...v.devices.map((d) => d.unit)), device = v.nextDevice;
  const { flag = 0, kind = made || l.parts.length > 1 ? kindOfAll(cells) : kindOf(cells[0].attributes), controlGroup = 0 } = like?.light ?? {}, colour = TRACK_COLOURS[l.id % TRACK_COLOURS.length];
  v.lights.push({ cells: cells.map((_, i) => ({ name: `Fixture ${unit + 2 + i}` })), profile: profile.guid, flag, mode, address: l.address, profileId: profile.id, kind, controlGroup });
  v.numbers.push(Math.max(-1, ...v.numbers) + 1);
  const tracks = l.parts.map((p, i) => { v.devices.push({ unit: ++unit, values: addValues(v, cells[i].attributes), device }); return { row: p.row, name: l.parts.length > 1 ? p.name : l.name, device: device++, colour }; });
  v.nextDevice = device;
  if (tracks.length === 1) v.tracks.push(tracks[0]);
  else {
    // The group has a row number of its own, right before its first part.
    const row = l.id > 1 && !rows.has(l.id - 1) ? l.id - 1 : Math.max(...rows) + 1;
    rows.add(row);
    v.tracks.push({ row, name: l.name, label: l.name, tracks, colour });
  }
  v.nextRow = Math.max(v.nextRow, ...rowsIn(v).map((row) => row + 1));
}
/** The description of a device that is there already. Where somebody changed that for another light, this one gets its own. */
function known(v, made, projectId, id) {
  const there = v.profiles.find((p) => p.guid === made.guid), plain = (p) => JSON.stringify([p.modes[0].cells.map((c) => c.attributes.map((x) => [x.type, x.channel, x.fine, x.wheel ?? '', x.ranges])), p.wheels.map((w) => [w.name, w.ranges])]);
  return !there ? made : plain(there) === plain(made) ? there : { ...made, guid: guidFrom(projectId, 'profile', id) };
}
/** Which light of `f` a new one is a copy of. A copy of a copy that is not saved yet goes back to the first. */
function origin(f, devices, id) {
  for (let like = devices?.[id]?.like, seen = new Set(); like !== undefined && !seen.has(like); like = devices[like]?.like) { if (sourceOf(f, like)) return like; seen.add(like); }
}
/** A light as it is in the setup, with its description. */
function sourceOf(f, id) {
  const v = mainVenue(f), all = flat(v.tracks);
  if (!all.some((t) => t.row === id && !t.tracks)) return null;
  const { light } = find(v, { id }), profile = light && f.venues.flatMap((x) => x.profiles).find((p) => p.guid === light.profile);
  return profile ? { light, profile } : null;
}

function changeLight(f, v, was, l, projectId) {
  const { light, at } = find(v, was), tracks = flat(v.tracks);
  if (l.parts.length !== was.parts.length || l.parts.some((p, i) => p.row !== was.parts[i].row)) throw new Error(`${l.name}: the parts of this light cannot be changed`);
  light.address = l.address;
  l.parts.forEach((p, i) => { tracks.find((t) => t.row === p.row).name = l.parts.length > 1 ? p.name : l.name; });
  if (l.parts.length > 1 && l.name !== was.name) { const g = findGroup(v.tracks, new Set(l.parts.map((p) => p.row))); if (g.label === g.name) g.label = l.name; g.name = l.name; }
  if (said(l.parts.map((p) => p.channels)) === said(was.parts.map((p) => p.channels)) && !retyped(f, l)) return;

  // Its channels changed. Other lights of the same make must not change with it, so then it gets a description of its own.
  const old = v.profiles.find((p) => p.guid === light.profile) ?? f.venues.flatMap((x) => x.profiles).find((p) => p.guid === light.profile);
  const mode = old.modes[light.mode], cells = l.parts.map((p, i) => ({ ...mode.cells[i], attributes: attributes(p.channels, mode.cells[i].attributes, new Set(switched(f).filter((x) => x.row === p.row).map((x) => x.type))) }));
  const shared = f.venues.flatMap((x) => x.lights).filter((x) => x.profile === old.guid).length > 1;
  const next = { ...mode, cells, channels: Math.max(l.size, ...cells.flatMap((c) => c.attributes.map((a) => a.fine + 1))) };
  if (shared || !v.profiles.includes(old)) {
    const id = Math.max(1000, ...v.profiles.map((p) => p.id)) + 1, copy = { ...structuredClone(old), guid: guidFrom(projectId, 'profile', l.id), id, number: 0, leftA: undefined, leftC: undefined };
    copy.modes[light.mode] = next;
    v.profiles.push(copy);
    light.profile = copy.guid; light.profileId = id;
  } else old.modes[light.mode] = next;
  const typesIn = (list) => JSON.stringify(list.map((c) => c.attributes.map((a) => a.type)));
  if (shape(l) === shape(was) && typesIn(cells) === typesIn(mode.cells)) return;
  cells.forEach((c, i) => {
    const d = v.devices[at + i], types = d.values.map((id) => [v.values.find((x) => x.id === id).type, v.slots.find((x) => x.id === id).size]);
    if (JSON.stringify(types) === JSON.stringify(valuesOf(c.attributes).map((x) => [x.type, x.size]))) return;
    const ids = new Set(d.values);
    v.slots = v.slots.filter((s) => !ids.has(s.id)); v.values = v.values.filter((s) => !ids.has(s.id));
    d.values = addValues(v, c.attributes);
  });
}

/** Adds things to switch, such as "relay 1 on", as attribute cues. `states` have a name, `was`, the name that earlier versions gave them, and a list of { row, type, value }. Returns their places in the list. */
export function addCues(f, states, projectId) {
  const have = f.cues.items.map((c) => c.guid), idOf = ({ name, was = name, values }) => { const [id, old] = [name, was].map((n) => guidFrom(projectId, 'cue', n, JSON.stringify(values))); return !have.includes(id) && have.includes(old) ? old : id; };
  if (states.every((s) => have.includes(idOf(s)))) return { setup: f, places: states.map((s) => have.indexOf(idOf(s))) };
  f = structuredClone(f);
  const { guid } = mainVenue(f), list = f.cues, places = states.map((s) => {
    const { name, values } = s, id = idOf(s), there = list.items.findIndex((c) => c.guid === id);
    if (there >= 0) return there;
    list.items.push({ venues: [{ guid, values }], name, colour: 0xff3b82f6, guid: id });
    list.order.push(list.items.length - 1);
    return list.items.length - 1;
  });
  return { setup: f, places };
}

const CENTRE = 0x7fffffff;
/** The saved positions of moving lights: { id, name, aims: { row: [pan, tilt] } }, each from 0 to 0xffffffff. */
export function describePositions(f) {
  const { guid } = mainVenue(f);
  return f.positions.items.map((p) => ({ id: p.guid, name: p.name, aims: Object.fromEntries((p.venues.find((v) => v.guid === guid)?.values ?? []).map((a) => [a.row, [a.pan, a.tilt]])) }));
}
/**
 * A copy of the setup with the positions in `want`. Those that did not change keep every byte. Shows count positions by their place, so the
 * ones in the setup stay where they are, also those that are not wanted any more. New ones go to the end.
 */
export function applyPositions(f, want, lights) {
  const plain = (p) => p && JSON.stringify([p.id, p.name, p.aims]), before = new Map(describePositions(f).map((p) => [p.id, plain(p)])), changed = want.filter((p) => before.get(p.id) !== plain(p));
  if (!changed.length) return f;
  const moving = lights.flatMap((l) => l.parts.filter((p) => p.channels.some((c) => c.does === 'pan' || c.does === 'tilt')).map((p) => p.row));
  f = structuredClone(f);
  const { guid } = mainVenue(f), rows = flat(mainVenue(f).tracks).filter((t) => !t.tracks).map((t) => t.row), { items, order } = f.positions;
  for (const p of changed) {
    if (!p.name.trim()) throw new Error('A position needs a name');
    let item = items.find((x) => x.guid === p.id);
    if (!item) { item = { venues: [], name: p.name, colour: TRACK_COLOURS[items.length % TRACK_COLOURS.length], guid: p.id }; order.push(items.length); items.push(item); }
    item.name = p.name;
    let mine = item.venues.find((v) => v.guid === guid);
    if (!mine) item.venues.unshift(mine = { guid, values: rows.map((row) => ({ row, pan: CENTRE, tilt: CENTRE })) });
    for (const row of moving) {
      const [pan, tilt] = p.aims[row] ?? [CENTRE, CENTRE], old = mine.values.find((v) => v.row === row);
      if (old) { old.pan = pan; old.tilt = tilt; } else if (p.aims[row]) mine.values.push({ row, pan, tilt });
    }
  }
  return f;
}
/** Everything that the saved switches set in the main venue: { id, name, row, type, value }. */
const switched = (f) => { const { guid } = mainVenue(f); return f.cues.items.flatMap((c) => (c.venues.find((v) => v.guid === guid)?.values ?? []).map((x) => ({ id: c.guid, name: c.name || 'No name', ...x }))); };
/**
 * The saved switches that turn on something new after a save, because all four general types of its part are in use: { name, on }. `lights` are as they were saved, with the marks of
 * dropChannel() in changes.js.
 */
export function takenOver(before, f, lights, projectId) {
  const own = new Set(describeCues(f, projectId).filter((c) => c.own).map((c) => c.id)), had = new Set(before.cues.items.map((c) => c.guid)), parts = lights.flatMap((l) => l.parts), rows = new Set(rowsIn(mainVenue(before))), was = new Map(describe(before).flatMap((l) => l.parts.map((p) => [p.row, p.channels])));
  const typesIn = (g, row, channels) => new Map(channels.map((c) => [typeOf(g, row, c.at), c]));
  return switched(f).filter((x) => x.value && GENERAL.includes(x.type) && had.has(x.id) && !own.has(x.id) && rows.has(x.row)).flatMap((x) => {
    const p = parts.find((q) => q.row === x.row), c = p && typesIn(f, x.row, p.channels).get(x.type), old = typesIn(before, x.row, was.get(x.row) ?? []).get(x.type);
    return !c || c.type === x.type || (old && (old.name === c.name || !p.channels.some((q) => q.type))) ? [] : [{ name: x.name, on: c.name }];
  });
}
/** The saved switches: { id, name, sets, own }. `sets` are the rows it turns on. `own`: made by this app, for a relay or value of a show. */
export function describeCues(f, projectId = null) {
  const { guid } = mainVenue(f), rows = new Map(describe(f).flatMap((l) => l.parts.flatMap((p) => p.channels.map((c) => [`${p.row}/${typeOf(f, p.row, c.at)}`, VALUES.includes(c.does) ? `${p.row}/${c.at}` : ['pan', 'tilt', 'strobe'].includes(c.does) ? null : String(p.row)]))));
  return f.cues.items.map((c) => {
    const values = c.venues.find((v) => v.guid === guid)?.values ?? [];
    return { id: c.guid, name: c.name || 'No name', sets: [...new Set(values.filter((v) => v.value).map((v) => rows.get(`${v.row}/${v.type}`)).filter(Boolean))], own: c.guid === guidFrom(projectId, 'cue', c.name, JSON.stringify(values)) };
  });
}

/** SoundSwitch's number for what a channel does. Relays, hazers and such have none of their own, so it depends on the light. */
export function typeOf(setup, row, channel) {
  const v = mainVenue(setup), device = flat(v.tracks).find((t) => t.row === row)?.device, at = v.devices.findIndex((d) => d.device === device);
  let n = 0;
  for (const l of v.lights) for (let i = 0; i < l.cells.length; i++) if (n++ === at) {
    const p = setup.venues.flatMap((x) => x.profiles).find((x) => x.guid === l.profile), a = p.modes[l.mode].cells[i].attributes.find((x) => x.channel === channel);
    if (a) return a.type;
  }
  throw new Error('A channel of the show was not found in the light setup');
}
/** A relay that dims gets values between off and on. */
const relaySays = (value) => (!value ? 'off' : value === 0xffffffff ? 'on' : `${Math.round(value / 0x01010101 / 2.55)}%`);
/** Writes the moments of valueStates() as cues. Gives the setup with those cues in it and { t, id } for the show. */
export function valueCues(setup, moments, projectId) {
  const called = (m, relay) => m.values.map(({ track, value }) => `${track.name} ${track.kind === 'relay' ? relay(value) : Math.round(value / 0x01010101)}`).join(', ').slice(0, 60);
  const cues = moments.map((m) => ({ t: m.t, key: m.key, name: called(m, relaySays), was: called(m, (v) => (v ? 'on' : 'off')), values: m.values.map(({ track, value }) => ({ row: track.row, type: typeOf(setup, track.row, Number(track.id.split('/')[1])), value })).sort((a, b) => a.row - b.row || a.type - b.type) }));
  const unique = [...new Map(cues.map((c) => [c.key, c])).values()], added = addCues(setup, unique, projectId), id = new Map(unique.map((c, i) => [c.key, added.setup.cues.items[added.places[i]].guid]));
  return { setup: added.setup, cues: cues.map((c) => ({ t: c.t, id: id.get(c.key) })) };
}

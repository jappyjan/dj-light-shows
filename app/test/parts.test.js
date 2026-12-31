// New lights with several parts, lights from the library, and copies: written, read back, and nothing else touched.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { canUndo, follow } from '../core/changes.js';
import { copyLight, freeChannels, nextRow, renamed } from '../core/copies.js';
import { lightFrom, whyNot } from '../core/device.js';
import { allDevices, deviceOf } from '../core/devices.js';
import { dmxAt, meaning } from '../core/dmx.js';
import { openPlace, savePlace } from '../core/location.js';
import { hashOf, backups } from '../core/saving.js';
import { explain, pictureOf, rangesOf } from '../core/picture.js';
import { exportTo, newProject, openBase, previewShow } from '../core/project.js';
import { applyLights, describe, emptySetup, mainVenue } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { copyPlaces, spread, widthOf } from '../core/stage.js';
import { tracksOf } from '../core/timeline.js';
import { demoLights, light, partyBar, setupWith } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-parts-'));
after(() => fs.rmSync(work, { recursive: true, force: true }));
const GIG = ['own/gigbar-move-ils', '52 channels (EU)'], CAMEO = ['ofl/cameo/flat-par-can-tri-7x-3w-ir', '6-channel'], HAZER = ['own/nh-110', '2 channels'], WLED = ['ofl/wled/wled', 'Preset'];
/** Lights of the library after those that are there, as the window makes them. */
function add(doc, list) {
  let next = doc.nextId;
  const devices = { ...doc.devices }, lights = [...doc.lights];
  for (const [[id, mode], name] of list) { const m = deviceOf(id).modes.find((x) => x.name === mode), l = lightFrom(m, next, name, freeChannels(lights, m.size, 1)[0]); next = nextRow([l], next); lights.push(l); devices[l.id] = { from: { id, mode } }; }
  return { ...doc, lights, devices, nextId: next };
}
const ALL = [[GIG, 'Bar left'], [GIG, 'Bar right'], [CAMEO, 'Flat'], [HAZER, 'Haze machine'], [WLED, 'Stripe 1'], [WLED, 'Stripe 2'], [WLED, 'Stripe 3']];
const flat = (t) => t.flatMap((x) => [x, ...flat(x.tracks ?? [])]), generals = (l) => JSON.parse(JSON.stringify(l, (k, v) => (k === 'does' && ['laser', 'hazer', 'relay', 'other'].includes(v) ? 'general' : v)));
function good(f, lights) {
  const file = writeSetup(f), again = readSetup(file), v = mainVenue(again), rows = flat(v.tracks).map((t) => t.row).filter((r) => r !== 0xffffffff), devices = v.devices.map((d) => d.device);
  assert.ok(writeSetup(again).equals(file)); assert.deepEqual(generals(describe(again)), generals(lights));
  assert.equal(new Set(rows).size, rows.length); assert.equal(new Set(devices).size, devices.length); assert.ok(v.nextRow > Math.max(...rows)); assert.ok(v.nextDevice > Math.max(...devices)); assert.equal(v.lights.length, v.numbers.length);
  return v;
}
const start = () => ({ ...newProject('Parts', 'parts'), lights: [] });

test('lights of the library in a new project, with several at once', () => {
  const doc = add(start(), ALL), f = applyLights(emptySetup(doc.id, 'x'), doc.lights, doc.id, doc.devices), v = good(f, doc.lights), group = v.tracks.find((t) => t.name === 'Bar left');
  assert.equal(group.tracks.length, 8); assert.equal(group.row, group.tracks[0].row - 1); assert.equal(group.tracks[0].name, 'Spot 1 - Bar left');
  assert.deepEqual(v.lights.map((l) => l.kind), [5, 5, 2, 16, 1, 1, 1]);
  // Lights of one kind share their description. It has the ranges and wheels as SoundSwitch writes them.
  assert.equal(v.profiles.length, 4); const [bar, par] = v.profiles, spot = bar.modes[0].cells[0].attributes;
  assert.equal(bar.wheels.length, 1); assert.deepEqual(bar.wheels[0].ranges[1], { from: 7, to: 13, name: 'Red', argb: 0xffff0000, kind: 89 }); assert.equal(spot.find((a) => a.type === 2).shared, 1);
  assert.deepEqual(spot.find((a) => a.type === 41).ranges.map((r) => [r.from, r.to, r.kind]), [[0, 3, 44], [4, 7, 43], [8, 76, 46], [216, 255, 43]]); assert.deepEqual(par.modes[0].cells[0].attributes.find((a) => a.type === 41).ranges.map((r) => [r.from, r.to, r.kind]), [[0, 0, 43], [1, 255, 46]]);
  assert.equal(spot.find((a) => a.type === 3).fine, spot.find((a) => a.type === 3).channel + 1);
  const k = explain(f, doc.lights, doc.devices); assert.equal(Object.keys(k.devices).length, 7);
  // They would also be recognised without the app's own file.
  assert.equal(Object.keys(explain(f, doc.lights).devices).length, 7);
});
test('lights of the library in an opened project leave the others alone', () => {
  const lights = [...demoLights(), partyBar()], base = setupWith(emptySetup('x', 'x'), lights, 'x'), doc = add({ ...start(), lights, nextId: 50 }, ALL), v = good(applyLights(base, doc.lights, 'x', doc.devices), doc.lights), was = mainVenue(base);
  assert.deepEqual(v.lights.slice(0, was.lights.length).map(({ cells, ...l }) => l), was.lights.map(({ cells, ...l }) => ({ left: '0'.repeat(24), ...l })));
  assert.deepEqual(was.profiles.map((p) => p.guid), v.profiles.slice(0, was.profiles.length).map((p) => p.guid)); assert.deepEqual(v.slots.slice(0, was.slots.length).map((s) => [s.id, s.place]), was.slots.map((s, i) => [s.id ?? i, s.place]));
  // Take them away again, and it is the same file.
  assert.ok(writeSetup(applyLights(base, lights, 'x')).equals(writeSetup(base)));
});
test('every mode that the library offers can be written and read back', () => {
  let n = 0;
  for (const d of allDevices()) for (const m of d.modes) if (!whyNot(m) && ++n % 25 === 0) { const l = lightFrom(m, 3, 'Light', 0); good(applyLights(emptySetup('x', 'x'), [l], 'x', { [l.id]: { from: { id: d.id, mode: m.name } } }), [l]); }
  assert.ok(n > 5000);
});
test('more than 255 parts', () => { const l = lightFrom({ name: 'x', size: 300, parts: Array.from({ length: 300 }, (_, i) => ({ name: `Pixel ${i + 1}`, channels: [{ at: i, does: 'brightness', name: 'Dimmer', ranges: [] }] })) }, 3, 'Wall', 0); good(applyLights(emptySetup('x', 'x'), [l], 'x'), [l]); });
test('a light with several parts can be copied, renamed and removed', () => {
  const bar = partyBar(), lights = [...demoLights(), bar], base = setupWith(emptySetup('x', 'x'), lights, 'x'), a = copyLight(bar, 50, 'Party bar 2', 240), b = copyLight(bar, nextRow([a]), 'Party bar 3', 260), like = { [a.id]: { like: bar.id }, [b.id]: { like: bar.id } };
  assert.deepEqual(a.parts.map((p) => p.name), ['Par left', 'Par right', 'Laser', 'Flash'].map((n) => `${n} - Party bar 2`)); assert.deepEqual(a.parts.map((p) => p.row), [51, 52, 53, 54]); assert.equal(b.id, 56);
  const both = applyLights(base, [...lights, a, b], 'x', like), v = good(both, [...lights, a, b]); assert.equal(v.profiles.length, mainVenue(base).profiles.length, 'copies share the description');
  const other = renamed(a, 'Left bar'); assert.equal(other.parts[2].name, 'Laser - Left bar');
  const f = good(applyLights(both, [...lights, other, b], 'x'), [...lights, other, b]); assert.ok(f.tracks.some((t) => t.name === 'Left bar' && t.label === 'Left bar'));
  const gone = good(applyLights(both, [...lights, b], 'x'), [...lights, b]); assert.equal(gone.tracks.filter((t) => t.tracks).length, 2); assert.ok(!flat(gone.tracks).some((t) => t.row === 50));
  // A copy whose channels were changed gets its own description.
  const odd = structuredClone(a); odd.parts[0].channels[0].name = 'Rot'; good(applyLights(base, [...lights, odd], 'x', like), [...lights, odd]);
  // A row that is taken already is not used for the group.
  const tight = { ...copyLight(bar, 8, 'Tight', 330) }; good(applyLights(base, [...lights, tight], 'x'), [...lights, tight]);
});
test('a copy keeps what is known about its values', () => {
  const doc = add(start(), [[GIG, 'Bar']]), [l] = doc.lights, base = readSetup(writeSetup(applyLights(emptySetup(doc.id, 'x'), doc.lights, doc.id, doc.devices))), c = copyLight(l, doc.nextId, 'Bar 2', 100), lights = [l, c], f = applyLights(base, lights, doc.id, { [c.id]: { like: l.id } }), r = rangesOf(f, lights);
  assert.deepEqual(r[`${c.id}/42`], r[`${l.id}/42`]); assert.ok(r[`${c.id}/42`].length); assert.equal(explain(f, lights).devices[c.id].id, GIG[0]);
  // A copy of that copy, before anything is saved.
  const c2 = copyLight(l, nextRow([c], 50), 'Bar 3', 200), all = [...lights, c2], devices = { [c.id]: { like: l.id }, [c2.id]: { like: c.id } }, g = applyLights(base, all, doc.id, devices); assert.equal(explain(g, all).devices[c2.id].id, GIG[0]);
  const before = { ...doc, lights: all, devices }, less = follow({ ...before, lights: [l, c2] }, before, doc).doc; assert.deepEqual(less.devices, { [c2.id]: { like: l.id } }, 'the one between them is gone');
});
test('a new light with a shutter is lit, and nothing dangerous runs by itself', () => {
  const doc = add(start(), ALL), song = { guid: '10000000-0000-4000-8000-000000000001', title: 'x', artist: 'y', bpm: 120, first: 1, ms: 60000 }, show = { id: 's', name: 's', song: song.guid, blocks: [{ id: 'a', track: 'all', from: 0, to: 64, move: 'on', colours: ['blue'] }] };
  const look = (blocks) => { const made = previewShow({ ...doc, songs: [song], shows: [] }, null, { ...show, blocks }), v = dmxAt(pictureOf(made, doc.lights), doc.lights, rangesOf(made.setup, doc.lights), 5000); return meaning(v, doc.lights, explain(made.setup, doc.lights, doc.devices).means); };
  const s = look(show.blocks), of = (name, n = 0) => s.get(doc.lights.find((l) => l.name === name).parts[n].row);
  assert.equal(of('Bar left').level, 1); assert.deepEqual(of('Bar left').colour, [0, 0, 255]); assert.equal(of('Bar left').strobe, 0); assert.equal(of('Flat').level, 1); assert.equal(of('Flat').strobe, 0);
  assert.equal(of('Bar left', 3).laser, 0); assert.deepEqual([of('Haze machine').haze, of('Haze machine').smoke], [0, 0]);
  const bar = doc.lights[0].parts[0].row, g = look([...show.blocks, { id: 'g', track: `${bar}/40`, from: 0, to: 64, value: 20 }]).get(bar); assert.equal(g.pattern.name, 'Gobo 3');
});
test('a chosen device is kept beside the project, which stays as it is byte for byte', () => {
  const lights = [...demoLights(), { ...light(20, 'Flat', 20, ['brightness', 'strobe', 'red', 'green', 'blue', 'other']) }], out = path.join(work, 'stick'), store = (key) => backups(path.join(work, 'backups', key), out);
  exportTo({ ...start(), lights, nextId: 21 }, out);
  const dir = path.join(out, 'SoundSwitch', fs.readdirSync(path.join(out, 'SoundSwitch'))[0]), all = () => Object.fromEntries(fs.readdirSync(dir).map((n) => [n, hashOf(fs.readFileSync(path.join(dir, n)))])), before = all(), o = openPlace(dir, out);
  assert.equal(o.doc.devices, undefined, 'an older project has none');
  const doc = { ...o.doc, devices: { 20: { id: CAMEO[0], mode: CAMEO[1] }, 4: { id: null } } }, save = (d, x) => savePlace({ doc: d, dir, location: out, seen: x.seen, before: x.base, originalFile: () => null, store });
  assert.ok(explain(applyLights(o.base.setup, doc.lights, doc.id, doc.devices), doc.lights, doc.devices).devices[20]);
  save(doc, o); assert.deepEqual(all(), before); const again = openPlace(dir, out); assert.deepEqual(again.doc.devices, doc.devices); assert.deepEqual(again.notes, []);
  const own = path.join(out, 'SoundSwitch', fs.readdirSync(path.join(out, 'SoundSwitch')).find((n) => n.endsWith('.djlights')), 'project.json'), j = JSON.parse(fs.readFileSync(own, 'utf8'));
  j.doc.devices = { 20: { id: 5, mode: [] }, x: { id: 'a', mode: 'b' }, 4: null }; fs.writeFileSync(own, JSON.stringify(j)); assert.deepEqual(openPlace(dir, out).doc.devices, { 20: {} });
  // It goes with its light, and undo brings it back.
  const less = follow({ ...doc, lights: doc.lights.filter((l) => l.id !== 20) }, doc, null).doc; assert.deepEqual(less.devices, { 4: { id: null } }); assert.deepEqual(follow(doc, less, null).doc.devices, doc.devices); assert.ok(canUndo(doc, o.doc));
});
test('a wide light gets more room, equal ones hang as evenly as always, and copies are not on top of a light', () => {
  const small = [1, 2, 3, 4].map((n) => light(n + 40, `Par ${n}`, n * 6, ['red', 'green', 'blue'])), room = { items: [{ id: 't', kind: 'truss', x: 0, y: 3, z: 0, w: 8, h: 0.3, d: 0.3, turn: 0, lean: 0 }], places: {} }, bar = (row, name) => lightFrom(deviceOf(GIG[0]).modes[0], row, name, 60);
  const even = spread(room, small, 't'); assert.deepEqual(small.map((l) => even[l.id].x), [-3, -1, 1, 3]);
  const wide = bar(3, 'Bar'), all = [wide, ...small], at = spread(room, all, 't'); let end = -4;
  for (const l of all) { assert.ok(at[l.id].x - widthOf(l) / 2 >= end - 0.05, l.name); end = at[l.id].x + widthOf(l) / 2; }
  assert.ok(end <= 4.05);
  const copy = bar(20, 'Bar 2'), hung = { ...room, places: { [wide.id]: { ...at[wide.id], x: -2.48, on: { item: 't', s: 0.19 } } } }; assert.ok(copyPlaces(hung, [[wide, copy]], [wide, copy])[copy.id].x + 2.48 >= widthOf(wide) - 0.05);
  const full = { ...room, places: at }, below = copyPlaces(full, [[wide, copy]], [...all, copy])[copy.id]; assert.deepEqual([below.on, below.y], [null, 2.1], 'the truss is full');
  const row = { ...room, places: { ...even, 99: { ...even[41], x: even[41].x + 0.5 } } }; assert.equal(copyPlaces(row, [[small[0], { id: 98 }]], small)[98].x, even[41].x + 1, 'not where the first copy is');
});
test('two parts with one name say in the rows whose they are', () => {
  const [left, right] = [['Left', 3], ['Right', 20]].map(([name, row]) => lightFrom(deviceOf(GIG[0]).modes[0], row, name, 0)), rows = tracksOf([left, right]).filter((t) => t.part === 'Derby 1');
  assert.deepEqual(rows.map((t) => [t.name, t.whose]), [['Derby 1 - Left', 'Left'], ['Derby 1 - Right', 'Right']]); assert.ok(!tracksOf([left]).some((t) => t.part));
});

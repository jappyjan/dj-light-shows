// Devices, relays and what is saved of them: the cases that are easy to break without noticing. Made-up data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { dropChannel, follow, marked, unmarked } from '../core/changes.js';
import { channelGroups, says } from '../core/channels.js';
import { copyLight, nextRow, withFreeRows } from '../core/copies.js';
import { joined, lightFrom } from '../core/device.js';
import { deviceOf, recognise, useMine } from '../core/devices.js';
import { dmxAt, meaning } from '../core/dmx.js';
import { openPlace, savePlace } from '../core/location.js';
import { cleaned, Mine } from '../core/mine.js';
import { explain, pictureOf, rangesOf } from '../core/picture.js';
import { alwaysOn, starts } from '../core/looks.js';
import { exportTo, newProject, previewShow } from '../core/project.js';
import { backups } from '../core/saving.js';
import { addCues, applyLights, describe, emptySetup, mainVenue, takenOver } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { defaultStage, onStage, partOffset, widthOf } from '../core/stage.js';
import { tracksOf } from '../core/timeline.js';
import { checkedWired, fitWired, namedTracks, setKind, wireSays, wireState, wireValue } from '../core/wired.js';
import { light, png } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-gaps-')); after(() => fs.rmSync(work, { recursive: true, force: true }));
const GIG = ['own/gigbar-move-ils', '52 channels (EU)'], CAMEO = ['ofl/cameo/flat-par-can-tri-7x-3w-ir', '6-channel'], WLED = ['ofl/wled/wled', 'Preset'];
const mode = ([id, name]) => deviceOf(id).modes.find((m) => m.name === name), said = (l, [id, m]) => ({ [l.id]: { from: { id, mode: m } } }), empty = () => emptySetup('x', 'x'), box = light(6, 'Relay box', 199, ['relay', 'relay', 'relay', 'relay']);
const song = { guid: '10000000-0000-4000-8000-000000000001', title: 'x', artist: 'y', bpm: 120, first: 1, ms: 60000 };
const put = (doc, name) => { const stick = path.join(work, name); exportTo(doc, stick); const up = path.join(stick, 'SoundSwitch'), dir = path.join(up, fs.readdirSync(up).find((n) => n.endsWith('.ssproj'))), store = (key) => backups(path.join(work, 'b', key), stick); return { stick, dir, save: (o, d) => savePlace({ doc: d, dir, location: stick, seen: o.seen, originalFile: () => null, store }) }; };

test('not this device, a wrong choice, and more than one possible mode', () => {
  const l = lightFrom(mode(GIG), 3, 'Bar', 0), setup = applyLights(empty(), [l], 'x', said(l, GIG)); assert.equal(explain(setup, [l]).devices[l.id].id, GIG[0], 'it would be recognised');
  const no = explain(setup, [l], { [l.id]: { id: null } }); assert.deepEqual(no.devices, {}); assert.ok(!Object.keys(no.means).some((k) => k.endsWith('/known')));
  assert.deepEqual(explain(setup, [l], { [l.id]: { id: CAMEO[0], mode: CAMEO[1] } }).devices, {}, 'a mode that does not fit');
  assert.equal(recognise(light(3, 'x', 0, ['other', 'other', 'other']), { maker: 'Cameo', name: 'CLPFLAT1TRI3WIR' }), null, 'two modes with three channels');
});
test('everything about a wire comes back, also without a stage', () => {
  const w = { '6/0': { kind: 'lamp', name: 'A', low: true, size: 1.5, count: 2, colour: '#ff0000', dims: false } }; assert.deepEqual(checkedWired(w), w);
  const p = put({ ...newProject('Wire', 'wire'), lights: [box], nextId: 9 }, 'g2'), o = openPlace(p.dir, p.stick); p.save(o, { ...o.doc, stages: [], wired: w }); assert.deepEqual(openPlace(p.dir, p.stick).doc.wired, w);
});
test('what a device says about its relay counts in the picture, the channels and the rows', () => {
  const ranges = [{ from: 0, to: 9, name: 'Off', what: 'other' }, { from: 10, to: 255, name: 'On', what: 'other' }], means = { '6/0': ranges }, w = { '6/0': { kind: 'lamp' } }, v = new Uint8Array(512); v[199] = 20;
  assert.equal(meaning(v, [box], means, w).get('6/0').level, 1); assert.equal(says(channelGroups([box], means, w).flatMap((g) => g.channels)[199], 20), 'On'); assert.equal(namedTracks(tracksOf([box]), w, means).find((t) => t.id === '6/0').ranges, ranges);
  const back = [{ from: 0, to: 9, name: 'Off', what: 'closed' }, { from: 10, to: 255, name: 'Dimmer', what: 'level', speed: -1 }]; assert.deepEqual([10, 255].map((x) => wireSays({ kind: 'lamp' }, x, back)), ['100%', '0%']); assert.equal(wireValue({ kind: 'lamp' }, 1, back), 10);
});
test('a channel is taken out: own settings go along, other lights do not', () => {
  const own = { '6/1': { move: 'on' }, '7/1': { move: 'on' } }, doc = { ...newProject('D', 'd'), lights: [box, light(7, 'Other box', 300, ['relay', 'relay'])], wired: { '6/1': { kind: 'fan' }, '7/1': { kind: 'lamp' } }, stages: [], shows: [{ id: 'a', blocks: [], parts: [{ id: 'p', own }] }] }, r = dropChannel(doc, 6, 0);
  assert.deepEqual(Object.keys(r.wired), ['6/0', '7/1']); assert.deepEqual(Object.keys(r.shows[0].parts[0].own), ['6/0', '7/1']); assert.equal(r.lights[0].size, 3);
});
test('a fine channel moves with its channel', () => {
  const head = { id: 3, name: 'Head', address: 0, size: 3, parts: [{ row: 3, name: 'Head', channels: [{ at: 0, does: 'brightness', name: 'D' }, { at: 1, fine: 2, does: 'pan', name: 'P' }] }] };
  assert.deepEqual(dropChannel({ lights: [head], stages: [], shows: [] }, 3, 0).lights[0].parts[0].channels, [{ at: 0, fine: 1, does: 'pan', name: 'P' }]);
});
test('groups get free rows where the one before their parts is taken', () => {
  const two = (row, address) => ({ id: row, name: `L${row}`, address, size: 2, parts: [0, 1].map((i) => ({ row: row + i, name: `P${i} - L${row}`, channels: [{ at: i, does: 'brightness', name: 'D' }] })) }), v = mainVenue(applyLights(empty(), [light(3, 'S', 0, ['uv']), two(4, 10), two(6, 20)], 'x')), rows = v.tracks.flatMap((t) => [t.row, ...(t.tracks ?? []).map((x) => x.row)]);
  assert.equal(new Set(rows).size, rows.length); assert.ok(v.nextRow > Math.max(...rows)); assert.throws(() => applyLights(empty(), [light(3, 'A', 0, ['uv']), light(3, 'B', 9, ['uv'])], 'x'), /same number/);
});
test('another light after a save and an undo gets a number of its own, and is written as what it is', () => {
  const doc = { ...newProject('Undo', 'undo'), nextId: 3 }, add = (d, l, is) => ({ ...d, nextId: nextRow([l], d.nextId), lights: [...d.lights, l], devices: { ...d.devices, ...said(l, is) } }), one = add(doc, lightFrom(mode(WLED), 3, 'First', 0), WLED), p = put(one, 'undo'), o = openPlace(p.dir, p.stick);
  const back = follow(doc, o.doc, o.doc).doc; assert.equal(back.lights.length, 0); assert.ok(back.nextId >= one.nextId); const two = lightFrom(mode(CAMEO), back.nextId, 'Second', 0), next = add(back, two, CAMEO); assert.ok(!o.doc.lights.some((l) => l.id === two.id));
  const alone = applyLights(empty(), [two], 'x', said(two, CAMEO)); assert.deepEqual(rangesOf(applyLights(o.base.setup, next.lights, doc.id, next.devices), [two]), rangesOf(alone, [two]));
  assert.equal(follow(o.doc, back, o.doc).doc, o.doc, 'redo gives the very same project');
});
test('a copy keeps the mode and the flags', () => {
  const l = light(3, 'A', 0, ['brightness', 'strobe']), f = applyLights(empty(), [l], 'x'), v = mainVenue(f), p = v.profiles[0]; p.modes.unshift({ ...structuredClone(p.modes[0]), name: 'Other', cells: [{ ...structuredClone(p.modes[0].cells[0]), attributes: [] }], channels: 1 }); Object.assign(v.lights[0], { mode: 1, flag: 1, controlGroup: 2 });
  const c = copyLight(l, 4, 'B', 10), g = mainVenue(applyLights(f, [l, c], 'x', { 4: { like: 3 } })); assert.deepEqual([g.lights[1].mode, g.lights[1].flag, g.lights[1].controlGroup, g.profiles.length], [1, 1, 2, 1]);
});
test('a channel for brightness and strobe is open at its brightest', () => {
  for (const speed of [1, -1]) {
    const d = { id: 'mine/00000000-0000-4000-8000-000000000001', maker: '', name: 'Dim', codes: [], source: 'mine', modes: [{ name: 'M', size: 1, parts: [{ name: 'L', channels: [{ at: 0, does: 'strobe', name: 'S', ranges: [{ from: 0, to: 9, name: 'Off', what: 'closed' }, { from: 10, to: 199, name: 'Dimmer', what: 'level', speed }, { from: 200, to: 255, name: 'Strobe', what: 'strobe', speed: 1 }] }] }] }] }; useMine([d]);
    const l = lightFrom(d.modes[0], 3, 'L', 0), r = rangesOf(applyLights(empty(), [l], 'x', said(l, [d.id, 'M'])), [l])['3/0'], top = speed > 0 ? 199 : 10; assert.deepEqual(r.filter((x) => x.kind === 43).map((x) => [x.from, x.to]), [[top, top]]);
  }
  useMine([]);
});
test('saying that a channel is a relay leaves the setup alone', () => {
  const strip = light(6, 'Power strip', 0, ['other', 'other']), base = structuredClone(applyLights(empty(), [strip], 'x')); mainVenue(base).values.reverse();
  assert.equal(applyLights(base, [{ ...strip, parts: [{ ...strip.parts[0], channels: strip.parts[0].channels.map((c) => ({ ...c, does: 'relay' })) }] }], 'x'), base);
});
test('what a project says is found by the row, not by the place in the list', () => {
  const a = lightFrom(mode(CAMEO), 3, 'A', 0), b = lightFrom(mode(GIG), 4, 'B', 100), f = applyLights(empty(), [a, b], 'x', { ...said(a, CAMEO), ...said(b, GIG) });
  assert.deepEqual(explain(f, [b, a]).names, explain(f, [a, b]).names); assert.equal(explain(f, [b, a]).devices[a.id].id, CAMEO[0]);
});
test('channels of the own devices', () => {
  const does = (id, size) => Object.fromEntries(deviceOf(id).modes.find((x) => x.size === size).parts.map((p) => [p.name, p.channels.map((c) => `${c.at + 1} ${c.does}`).join(', ')])), big = does(GIG[0], 52);
  assert.deepEqual(does('own/nh-110', 2), { Hazer: '1 hazer, 2 smoke' }); assert.equal(big['Par 1'], '1 red, 2 green, 3 blue, 4 amber, 5 white, 6 uv, 7 strobe'); assert.equal(big['Derby 1'], '15 red, 16 green, 17 blue, 18 white, 19 strobe, 20 other');
  assert.deepEqual(does(GIG[0], 30), { Spot: '22 pan, 24 tilt, 26 other, 27 wheel, 28 gobo, 29 brightness, 30 strobe', Derby: '8 red, 9 green, 10 blue, 11 white, 12 strobe, 13 other', Par: '1 red, 2 green, 3 blue, 4 amber, 5 white, 6 uv, 7 strobe', Laser: '19 laser, 20 laser, 21 laser', Flash: '14 other, 15 other, 16 other, 17 other, 18 strobe' });
});
test('the cues of a relay are called on, off and by their percentage', () => {
  const { setup } = previewShow({ ...newProject('Cue', 'cue'), lights: [box], songs: [song] }, null, { id: 'a', name: 'A', song: song.guid, blocks: [{ id: '1', track: '6/0', from: 0, to: 4 }, { id: '2', track: '6/0', from: 4, to: 8, value: 128 }] });
  assert.deepEqual(setup.cues.items.slice(1).map((c) => [c.name, c.venues[0].values[0].value]).sort(), [['Relay 1 50%', 0x80808080], ['Relay 1 off', 0], ['Relay 1 on', 0xffffffff]]);
});
test('a part for the whole device closes, colours and gives its pattern to the others', () => {
  const l = { id: 3, name: 'x', address: 0, size: 6, parts: [{ row: 3, name: 'Head', channels: ['red', 'green', 'blue'].map((does, at) => ({ at, does, name: does })) }, { row: 4, name: 'Main', channels: [{ at: 3, does: 'strobe', name: 's' }, { at: 4, does: 'other', name: 'm' }] }, { row: 5, name: 'Laser', channels: [{ at: 5, does: 'laser', name: 'l' }] }] };
  const means = { '3/known': [], '4/known': [], '5/known': [], '4/master': [], '4/3': [{ from: 0, to: 9, what: 'closed', name: 'Closed' }, { from: 10, to: 255, what: 'open', name: 'Open' }], '4/4': [{ from: 0, to: 9, what: 'none', name: 'No' }, { from: 10, to: 99, what: 'colour', name: 'Green', colours: ['#00ff00'] }, { from: 100, to: 255, what: 'gobo', name: 'Star', shape: 'star' }] }, see = (...v) => { const s = meaning(Uint8Array.from(v), [l], means); return [s.get(3), s.get(5)]; };
  const on = (v) => see(255, 0, 0, v, 0, 255).map((s, i) => (i ? s.laser : s.level)); assert.deepEqual([on(0), on(20)], [[0, 0], [1, 1]]); assert.deepEqual(see(255, 0, 0, 20, 50, 0)[0].colour, [0, 255, 0]); assert.equal(see(255, 0, 0, 20, 150, 0)[0].pattern.shape, 'star');
});
test('what each thing on a relay does, and what another kind takes over', () => {
  const s = (kind, level) => wireState({ kind }, level); assert.deepEqual([s('laser', 1).level, s('laser', 1).laser, s('smoke', 1).smoke, s('smoke', 1).level], [0, 1, 1, 0]); assert.ok(s('strobe', 1).strobe > 0); assert.equal(s('strobe', 0).strobe, 0); for (const k of ['ball', 'fan']) { assert.ok(s(k, 1).turn > 0); assert.equal(s(k, 0).turn, undefined); } assert.notDeepEqual(s('uv', 1).colour, [255, 255, 255]);
  const was = { a: { kind: 'lamp', name: 'Lamp 2', count: 12, colour: '#ff0000' } }; assert.deepEqual(setKind(was, 'a', 'laser'), { kind: 'laser', name: 'Laser', count: 1, colour: '#ff0000' }); assert.equal(setKind(was, 'a', 'fan').colour, undefined); assert.equal(onStage([box], { '6/0': { kind: 'bar', count: 12 } })[0].parts.length, 4);
});
test('a value with a fine channel takes two bytes', () => {
  const l = lightFrom(mode(GIG), 3, 'Bar', 0), v = mainVenue(applyLights(empty(), [l], 'x')), size = (t) => { const { id } = v.values.find((x) => x.type === t); return v.slots.find((s) => s.id === id).size; }; assert.deepEqual([size(3), size(4), size(8)], [2, 2, 1]);
});
test('changed outside: a wired one stays a relay under another name, a real function wins, and what is gone is gone', () => {
  const strip = { ...box, name: 'Power strip', parts: [{ ...box.parts[0], name: 'Power strip' }] }, p = put({ ...newProject('Out', 'out'), lights: [strip, light(20, 'Strip', 300, ['relay'])], nextId: 30 }, 'g15'), file = path.join(p.dir, 'SoundSwitchVenues.bin'); let o = openPlace(p.dir, p.stick);
  p.save(o, { ...o.doc, wired: { '6/0': { kind: 'lamp' }, '6/1': { kind: 'fan' }, '20/0': { kind: 'fan' } }, devices: { 6: { id: null }, 20: { id: null } } });
  const f = readSetup(fs.readFileSync(file)), a = f.venues[0].profiles.find((x) => x.modes[0].channels === 4).modes[0].cells[0].attributes; a[0].name = 'Bar'; a[1].type = 14; fs.writeFileSync(file, writeSetup(applyLights(f, describe(f).filter((l) => l.id !== 20), 'other')));
  o = openPlace(p.dir, p.stick); assert.deepEqual(o.doc.lights[0].parts[0].channels.slice(0, 2).map((c) => c.does), ['relay', 'red']); assert.deepEqual(Object.keys(o.doc.wired), ['6/0', '6/1']); assert.deepEqual(o.doc.devices, { 6: { id: null } });
});
test('own devices: a list of a newer app, too large pictures, and what a person made comes first', () => {
  const file = path.join(work, 'mine.json'), id = 'mine/00000000-0000-4000-8000-000000000001', made = (channel) => ({ id, maker: 'Cameo', name: 'Flat PAR Can Tri 7x 3W IR', codes: [], source: 'mine', modes: [{ name: 'Six', size: 6, parts: [{ name: 'L', channels: [{ at: 0, ...channel }] }] }] });
  fs.writeFileSync(file, JSON.stringify({ format: 2, devices: [] })); assert.equal(new Mine(file).damaged, true);
  assert.throws(() => cleaned(made({ does: 'gobo', name: 'G', ranges: [{ from: 0, to: 9, name: 'a', what: 'gobo', shape: 'any', image: png(200, 150_000) }] })), /picture/);
  useMine([made({ does: 'brightness', name: 'D', ranges: [] })]); assert.equal(recognise(light(3, 'x', 0, ['brightness', 'strobe', 'red', 'green', 'blue', 'other']), { maker: 'Cameo', name: 'Flat Par Can Tri 7x 3W IR' }).id, id); useMine([]);
});
test('widths of large things and of many pixels', () => {
  const [large, small] = [1.5, 0.7].map((size) => widthOf(onStage([box], { '6/0': { kind: 'lamp', size } })[0])); assert.ok(large > small);
  const parts = (n, does) => ({ id: 3, name: 'M', address: 0, size: n, parts: Array.from({ length: n }, (_, i) => ({ row: 3 + i, name: `P${i}`, channels: [{ at: i, does: does(i), name: 'x' }] })) }), mixed = parts(3, (i) => (i === 2 ? 'relay' : 'brightness')); assert.ok(widthOf(parts(64, () => 'brightness')) <= 2.57); assert.equal(partOffset(mixed, 0), -partOffset(mixed, 1));
});
test('a strobe is sent inside the strobe range of the light, and a dimmer on that channel dims', () => {
  const l = lightFrom(mode(GIG), 3, 'Bar', 0), made = previewShow({ ...newProject('S', 's'), lights: [l], devices: said(l, GIG), songs: [song] }, null, { id: 'a', name: 'A', song: song.guid, blocks: [{ id: '1', track: String(l.id), from: 0, to: 32, move: 'on', strobe: 100, colours: ['white'] }] }); assert.equal(dmxAt(pictureOf(made, [l]), [l], rangesOf(made.setup, [l]), 5000)[42], 76);
  const s = (x) => meaning(Uint8Array.of(255, 0, 0, x), [light(3, 'L', 0, ['red', 'green', 'blue', 'strobe'])], { '3/known': [], '3/3': [{ from: 0, to: 9, name: 'Off', what: 'closed' }, { from: 10, to: 255, name: 'Dimmer', what: 'level', speed: 1 }] }).get(3).level; assert.deepEqual([s(0), s(10), s(255)], [0, 0, 1]);
});

const own = (n, channels, more = {}) => ({ id: `mine/00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, maker: 'Me', name: `Own ${n}`, codes: [], source: 'mine', modes: [{ name: 'M', size: channels.length, parts: [{ name: 'L', channels: channels.map(([does, ranges = []], at) => ({ at, does, name: does, ranges })) }] }], ...more });
const SHUTTER = [{ from: 0, to: 9, name: 'Closed', what: 'closed' }, { from: 10, to: 19, name: 'Open', what: 'open' }, { from: 20, to: 255, name: 'Strobe', what: 'strobe', speed: 1 }], copyFor = (d) => ({ from: { id: d.id, mode: 'M', made: d } });
test('a new light keeps the ranges of its device when it got a channel, lost one, or its device went away', () => {
  const d = own(1, [['brightness'], ['strobe', SHUTTER], ['red'], ['green'], ['blue']]); useMine([d]);
  const l = lightFrom(d.modes[0], 3, 'L', 0), of = (x, is) => rangesOf(applyLights(empty(), [x], 'x', { 3: is }), [x]), all = of(l, { from: { id: d.id, mode: 'M' } })['3/1']; assert.equal(all.length, 3);
  const longer = { ...l, size: 6, parts: [{ ...l.parts[0], channels: [...l.parts[0].channels, { at: 5, does: 'other', name: 'x' }] }] }; assert.deepEqual(of(longer, { from: { id: d.id, mode: 'M' } })['3/1'], all);
  const [less] = dropChannel({ lights: [l], stages: [], shows: [] }, 3, 0).lights; assert.deepEqual(of(less, { from: { id: d.id, mode: 'M' } })['3/0'], all);
  useMine([own(1, [['red']])]); assert.deepEqual(of(l, copyFor(d))['3/1'], all, 'its device is another one now'); useMine([]); assert.deepEqual(of(l, copyFor(d))['3/1'], all, 'its device was deleted');
});
test('the next light of a device is that device, also when the first one was changed after it was saved', () => {
  const a = lightFrom(mode(CAMEO), 3, 'A', 0), b = lightFrom(mode(CAMEO), 4, 'B', 10), first = readSetup(writeSetup(applyLights(empty(), [a], 'x', said(a, CAMEO)))), two = applyLights(first, [a, b], 'x', said(b, CAMEO)); assert.equal(mainVenue(two).profiles.length, 1, 'they share one description');
  const other = { ...a, parts: [{ ...a.parts[0], channels: a.parts[0].channels.map((c) => (c.does === 'red' ? { ...c, does: 'white', name: 'White' } : c)) }] }, base = readSetup(writeSetup(applyLights(first, [other], 'x'))), f = applyLights(base, [other, b], 'x', said(b, CAMEO)), v = mainVenue(f);
  assert.deepEqual(describe(f), [other, b]); assert.equal(v.profiles.length, 2); assert.equal(new Set(v.profiles.map((p) => p.guid)).size, 2);
});
test('a moved light keeps its description when a channel was only said to be a relay', () => {
  const a = light(3, 'Strip', 0, ['other', 'other']), b = light(4, 'Strip 2', 10, ['other', 'other']), f = applyLights(applyLights(empty(), [a], 'x'), [a, b], 'x', { 4: { like: 3 } }), relay = { ...a, address: 40, parts: [{ ...a.parts[0], channels: a.parts[0].channels.map((c) => ({ ...c, does: 'relay' })) }] };
  assert.equal(mainVenue(applyLights(f, [relay, b], 'x')).profiles.length, mainVenue(f).profiles.length);
});
test('what is on a relay goes along when another program put a channel before it, and goes away with its channel', () => {
  const p = put({ ...newProject('Shift', 'shift'), lights: [box], nextId: 30 }, 'shift'), file = path.join(p.dir, 'SoundSwitchVenues.bin'); let o = openPlace(p.dir, p.stick); const wired = { '6/0': { kind: 'lamp' }, '6/1': { kind: 'fan' }, '6/3': { kind: 'uv' } };
  const blocks = [{ id: '1', track: '6/1', from: 0, to: 4 }, { id: '2', track: '6/3', from: 0, to: 4 }], d = follow({ ...o.doc, wired, stages: [defaultStage(onStage([box], wired))], shows: [{ id: 's', name: 's', song: null, parts: [], blocks }] }, o.doc, o.doc).doc; p.save(o, d);
  // Relay 1 goes to the second channel, relay 2 to the third, and relay 4 is not there any more.
  const f = readSetup(fs.readFileSync(file)), a = f.venues[0].profiles[0].modes[0].cells[0].attributes, names = a.map((x) => x.name); a[0].name = 'Reset'; for (let i = 1; i < 4; i++) a[i].name = names[i - 1]; fs.writeFileSync(file, writeSetup(f));
  o = openPlace(p.dir, p.stick); assert.deepEqual(o.doc.wired, { '6/1': { kind: 'lamp' }, '6/2': { kind: 'fan' } }); assert.deepEqual(o.doc.lights[0].parts[0].channels.map((c) => c.does), ['relay', 'relay', 'relay', 'relay']); assert.deepEqual(o.doc.shows[0].blocks.map((b) => b.track), ['6/2']);
  assert.deepEqual(o.doc.stages[0].places['6/2'], d.stages[0].places['6/1']); assert.ok(o.notes.some((n) => /Check what is connected to “Relay box”/.test(n)));
});
test('a channel that is no relay any more stays that, although something was connected', () => {
  const p = put({ ...newProject('No', 'no'), lights: [box], nextId: 30 }, 'no'), file = path.join(p.dir, 'SoundSwitchVenues.bin'); let o = openPlace(p.dir, p.stick); p.save(o, { ...o.doc, wired: { '6/0': { kind: 'lamp' } }, lights: [{ ...box, parts: [{ ...box.parts[0], channels: box.parts[0].channels.map((c, i) => (i ? c : { ...c, does: 'laser' })) }] }] });
  const f = readSetup(fs.readFileSync(file)); f.venues[0].name = 'Other'; fs.writeFileSync(file, writeSetup(f)); o = openPlace(p.dir, p.stick); assert.equal(o.doc.lights[0].parts[0].channels[0].does, 'laser');
});
test('damaged lights, stages and places in the app’s own file do not keep a project from opening', () => {
  const p = put({ ...newProject('Bad', 'bad'), lights: [box, light(20, 'Par', 0, ['brightness', 'red', 'green', 'blue'])], nextId: 30 }, 'bad'), up = path.join(p.stick, 'SoundSwitch'), o = openPlace(p.dir, p.stick), file = path.join(up, 'Bad.djlights/project.json'); p.save(o, { ...o.doc, stages: [defaultStage(o.doc.lights)], wired: { '6/0': { kind: 'lamp' } } });
  const was = fs.readFileSync(file, 'utf8'), open = (go) => { const j = JSON.parse(was); go(j.doc); fs.writeFileSync(file, JSON.stringify(j)); return openPlace(p.dir, p.stick).doc; };
  for (const bad of [[null], [{}], [{ ...box, parts: [{ row: 6, name: 'x', channels: [{ at: 0, name: 'x', does: 'toString' }] }] }], 'x']) assert.equal(open((d) => { d.lights = bad; }).lights.length, 2);
  const s = open((d) => { d.stages[0].items.push(null, { id: 'q', kind: 'moon' }); d.stages[0].places[20] = { x: 'a' }; d.stages.push(5); }).stages; assert.equal(s.length, 1); assert.ok(s[0].items.every((i) => i.w)); assert.ok(Number.isFinite(s[0].places[20].x)); assert.deepEqual(open((d) => { d.positions = 5; }).positions, o.doc.positions);
});
test('a block for a movement stays on a light that only moves, and other blocks go with what they did', () => {
  const head = light(8, 'Scanner', 0, ['pan', 'tilt']), lamp = light(9, 'UV', 10, ['uv']), doc = { ...newProject('Use', 'use'), lights: [head, lamp], stages: [], songs: [song], shows: [{ id: 's', name: 's', song: song.guid, parts: [], blocks: [{ id: '1', track: '8', from: 0, to: 4, move: 'move', shape: 0 }, { id: '2', track: '9', from: 0, to: 4, move: 'on' }] }] };
  const relay = { ...lamp, parts: [{ ...lamp.parts[0], channels: [{ at: 0, does: 'relay', name: 'Relay' }] }] }, r = follow({ ...doc, lights: [head, relay] }, doc, null); assert.deepEqual([r.lost, r.doc.shows[0].blocks.map((b) => b.id)], [1, ['1']]); assert.ok(previewShow(r.doc, null, r.doc.shows[0]));
});
test('only what a block turns on is named before saving, and what is on by itself is known', () => {
  const tracks = namedTracks(tracksOf([box]), { '6/0': { kind: 'lamp', name: 'A', low: true }, '6/1': { kind: 'fan', name: 'B', dims: true } }), runs = (track, value) => starts({ blocks: [{ id: '1', track, from: 0, to: 4, value }] }, tracks);
  assert.deepEqual([runs('6/0'), runs('6/0', 0), runs('6/1', 0), runs('6/1', 30), runs('6/2', 0), runs('6/2')], [[], ['A'], [], ['B'], [], ['Relay box']]); assert.deepEqual(alwaysOn(tracks), ['A']);
});
test('a box with a UV lamp: SoundSwitch knows that channel, and it can be something else in the picture', () => {
  const uv = light(6, 'Box', 100, ['uv', 'relay']), see = (wired) => onStage([uv], wired).map((l) => [l.id, l.wire.kind]); assert.deepEqual([see({}), see({ '6/0': { kind: 'bar' } }), see({ '6/0': { kind: 'none' } })], [[['6/0', 'uv']], [['6/0', 'bar']], []]);
  const v = new Uint8Array(512); v[100] = 255; assert.equal(meaning(v, [uv], {}, {}).get('6/0').level, 1); assert.equal(channelGroups([uv], {}, { '6/0': { kind: 'bar', name: 'Front' } }).flatMap((g) => g.channels)[100].name, 'Front');
  const [t] = namedTracks(tracksOf([uv]), { '6/0': { kind: 'bar', name: 'Front' } }); assert.deepEqual([t.id, t.kind, t.name], ['6', 'uv', 'Front']);
});
test('a cue that an earlier version made for a relay is used again', () => {
  const show = { id: 'a', name: 'A', song: song.guid, blocks: [{ id: '1', track: '6/0', from: 0, to: 4, value: 128 }] }, doc = { ...newProject('Old', 'old'), lights: [box], songs: [song] }, f = applyLights(emptySetup(doc.id, 'x'), [box], doc.id), old = addCues(f, [{ name: 'Relay 1 on', values: [{ row: 6, type: 82, value: 0x80808080 }] }], doc.id).setup;
  const { setup } = previewShow(doc, { setup: old, guids: new Set(), songs: [] }, show); assert.equal(setup.cues.items.filter((c) => c.venues[0].values[0]?.value === 0x80808080).length, 1);
});
test('own devices: the newer one counts, two windows do not lose anything, and one that is damaged is put aside', () => {
  const file = path.join(work, 'two.json'), a = new Mine(file), b = new Mine(file), d = own(1, [['red']]); a.keep(d); b.keep(own(2, [['blue']])); assert.equal(new Mine(file).damaged, false); assert.deepEqual([deviceOf(own(1, []).id)?.name, deviceOf(own(2, []).id)?.name], ['Own 1', 'Own 2']);
  const now = deviceOf(d.id).changed; assert.ok(now); assert.equal(a.take([{ ...d, name: 'Older', changed: now - 5 }, { ...own(2, [['blue']]), name: 'No time' }]), 0); assert.equal(a.take([{ ...d, name: 'Newer', changed: now + 5 }]), 1); assert.equal(deviceOf(d.id).name, 'Newer');
  const j = JSON.parse(fs.readFileSync(file)); j.devices.push({ id: 'x' }); fs.writeFileSync(file, JSON.stringify(j)); const c = new Mine(file); assert.equal(c.damaged, true); assert.ok(deviceOf(d.id)); assert.equal(new Mine(file).damaged, false); assert.ok(fs.readdirSync(work).some((n) => /^two\.json\..*old$/.test(n)));
  assert.throws(() => cleaned(own(3, [['gobo', [{ from: 0, to: 9, name: 'a', what: 'gobo', shape: 'any', image: png(60_000) }]]])), /picture/); assert.throws(() => cleaned({ ...d, id: [d.id] })); useMine([]);
});
test('names of ranges that only differ in their direction say it, and those without a name get one', () => {
  const r = joined([], [{ from: 0, to: 9, name: 'Turn', what: 'turn', way: 1 }, { from: 10, to: 19, name: 'Turn', what: 'turn', way: -1 }, { from: 20, to: 29, name: '', what: 'gobo' }]); assert.deepEqual(r.map((x) => x.name), ['Turn, clockwise', 'Turn, counterclockwise', 'Pattern']);
});
test('a relay that its device calls on at 0 is on by itself, and one that is reversed on top is not', () => {
  const ranges = { '6/0': [{ from: 0, to: 127, name: 'On', what: 'other' }, { from: 128, to: 255, name: 'Off', what: 'other' }] }, by = (low) => alwaysOn(namedTracks(tracksOf([box]), { '6/0': { kind: 'smoke', name: 'Fog', ...(low ? { low } : {}) } }, ranges)); assert.deepEqual([by(false), by(true)], [['Fog'], []]);
  const tracks = namedTracks(tracksOf([box]), { '6/0': { kind: 'smoke', name: 'Fog' } }); assert.deepEqual([0, 255].map((value) => starts({ blocks: [], parts: [{ own: { '6/0': { move: 'on', value } } }] }, tracks)), [[], ['Fog']]);
});
test('a smoke machine does not stay on a channel that looks turn on', () => {
  const uv = light(6, 'Box', 100, ['uv', 'relay']), lamp = { kind: 'lamp', name: 'A' }; assert.deepEqual(fitWired({ '6/0': { kind: 'smoke' }, '6/1': { kind: 'smoke' } }, [uv]), { '6/1': { kind: 'smoke' } }); assert.deepEqual(fitWired({ '6/0': { ...lamp, low: true } }, [uv]), {}); const fine = { '6/0': lamp }; assert.equal(fitWired(fine, [uv]), fine);
});
test('a device that is changed here is newer than the one it was, also when that came from a clock that is ahead', () => {
  const m = new Mine(path.join(work, 'clock.json')), d = own(7, [['red']]), later = Date.now() + 3600000; m.take([{ ...d, changed: later }]); assert.ok(m.keep({ ...d, name: 'Mine now' }).changed > later); assert.equal(m.take([{ ...d, changed: later }]), 0);
});
test('new lights get other numbers when a redo brought theirs back', () => {
  const a = light(3, 'A', 0, ['red']), b = light(3, 'B', 9, ['red']), c = light(4, 'C', 10, ['red']), r = withFreeRows([b, c], { 3: { x: 1 }, 4: { x: 2 } }, [a], 3); assert.deepEqual([r.lights.map((l) => [l.id, l.parts[0].row, l.name]), r.places], [[[4, 4, 'B'], [5, 5, 'C']], { 4: { x: 1 }, 5: { x: 2 } }]); assert.deepEqual(withFreeRows([c], {}, [a], 3).lights, [c]);
});
test('switches of SoundSwitch stay on their relay when one before it is removed', () => {
  const three = light(6, 'Box', 100, ['relay', 'relay', 'relay']), f = applyLights(empty(), [three], 'x'), of = (s) => mainVenue(s).profiles[0].modes[0].cells[0].attributes.map((a) => [a.name, a.type]), was = of(f), less = dropChannel({ lights: [three], stages: [], shows: [] }, 6, 0).lights;
  assert.deepEqual(of(applyLights(f, less, 'x')), was.slice(1)); const more = { ...three, size: 4, parts: [{ ...three.parts[0], channels: [...three.parts[0].channels, { at: 3, does: 'relay', name: 'New' }] }] }; assert.deepEqual(of(applyLights(f, [more], 'x')).slice(0, 3), was);
});
test('damaged blocks, parts and positions are left out, and blocks on a light that another program removed do not stop a save', () => {
  const p = put({ ...newProject('Gone', 'gone'), lights: [box, light(20, 'Par', 0, ['brightness', 'red', 'green', 'blue'])], nextId: 30 }, 'gone'), up = path.join(p.stick, 'SoundSwitch'), file = path.join(up, 'Gone.djlights/project.json'), setup = path.join(p.dir, 'SoundSwitchVenues.bin'); let o = openPlace(p.dir, p.stick);
  p.save(o, { ...o.doc, shows: [{ id: 's', name: 's', song: null, parts: [{ from: 0, to: 4 }], blocks: [{ id: '1', track: '20', from: 0, to: 4, move: 'on' }, { id: '2', track: '6/1', from: 0, to: 4 }] }] }); const was = fs.readFileSync(file, 'utf8'), open = (go) => { const j = JSON.parse(was); go(j.doc); fs.writeFileSync(file, JSON.stringify(j)); return openPlace(p.dir, p.stick).doc; };
  const s = open((d) => { d.shows[0].blocks.push(null, { id: '3', from: 0, to: 1 }); d.shows[0].parts.push(null); d.shows[0].parts[0].own = { '6/0': null }; d.positions.push(null); }); assert.deepEqual([s.shows[0].blocks.map((b) => b.id), s.shows[0].parts.map((x) => x.own), s.positions.length], [['1', '2'], [{}], o.doc.positions.length]); assert.deepEqual(open((d) => { d.shows[0].parts = 5; }).shows[0].parts, []);
  fs.writeFileSync(file, was); fs.writeFileSync(setup, writeSetup(applyLights(readSetup(fs.readFileSync(setup)), [box], 'x'))); o = openPlace(p.dir, p.stick); assert.deepEqual([o.doc.lights.map((l) => l.id), o.doc.shows[0].blocks.map((b) => b.id)], [[6], ['2']]); assert.ok(o.notes.some((n) => /^One block went with/.test(n)));
});
test('switches stay on their relay after several changes at once, also without different names', () => {
  const box3 = (...names) => ({ ...light(6, 'Box', 100, names.map(() => 'relay')), parts: [{ row: 6, name: 'Box', channels: names.map((name, at) => ({ at, does: 'relay', name })) }] }), typesOf = (f) => Object.fromEntries(mainVenue(f).profiles[0].modes[0].cells[0].attributes.map((a) => [a.channel, a.type]));
  for (const names of [['A', 'B', 'C'], ['Relay', 'Relay', 'Relay']]) {
    const three = box3(...names), f = applyLights(empty(), [three], 'x'), was = typesOf(f), { types } = explain(f, [three]), [less] = dropChannel({ lights: [three], stages: [], shows: [] }, 6, 0, types).lights, now = (l) => typesOf(applyLights(f, [l], 'x')), with_ = (make) => ({ ...less, ...make(less.parts[0].channels) });
    assert.deepEqual(now(less), { 0: was[1], 1: was[2] });
    const more = with_((c) => ({ size: 3, parts: [{ ...less.parts[0], channels: [...c, { at: 2, does: 'relay', name: 'New' }] }] })); assert.deepEqual([now(more)[0], now(more)[1], Object.values(was).includes(now(more)[2])], [was[1], was[2], false], 'a switch for the one that is gone does nothing');
    assert.deepEqual(now(with_((c) => ({ parts: [{ ...less.parts[0], channels: c.with(1, { ...c[1], name: 'Fog' }) }] }))), { 0: was[1], 1: was[2] });
    const again = applyLights(f, [less], 'x'); assert.equal(applyLights(again, [less], 'x'), again, 'nothing changes the second time');
  }
});
test('a relay can be removed, saved, opened and changed again, and switches stay on their relay', () => {
  const abc = { ...box, size: 3, parts: [{ ...box.parts[0], channels: ['A', 'B', 'C'].map((name, at) => ({ at, does: 'relay', name })) }] }, p = put({ ...newProject('Drop', 'drop'), lights: [abc], nextId: 30 }, 'drop'), file = path.join(p.stick, 'SoundSwitch/Drop.djlights/project.json'), base = () => readSetup(fs.readFileSync(path.join(p.dir, 'SoundSwitchVenues.bin')));
  const { types } = explain(base(), [abc]), is = () => explain(base(), openPlace(p.dir, p.stick).doc.lights).types, edit = (l, make) => ({ ...l, parts: [{ ...l.parts[0], channels: make(l.parts[0].channels) }] }), save = (make) => { const o = openPlace(p.dir, p.stick), lights = o.doc.lights.map(make); p.save(o, { ...o.doc, lights, wired: { '6/0': { kind: 'lamp' } } }); assert.ok(!('type' in JSON.parse(fs.readFileSync(file, 'utf8')).doc.lights[0].parts[0].channels[0])); return lights; };
  const [less] = save((l) => dropChannel({ lights: [l], stages: [], shows: [] }, 6, 0, types).lights[0]); assert.equal(less.parts[0].channels[0].type, types['6/1']); assert.deepEqual(is(), { '6/0': types['6/1'], '6/1': types['6/2'] });
  save((l) => edit(l, (c) => c.with(1, { ...c[1], name: 'Fog' }))); assert.deepEqual(is(), { '6/0': types['6/1'], '6/1': types['6/2'] });
  save((l) => ({ ...edit(l, (c) => [...c, { at: 2, does: 'relay', name: 'New' }]), size: 3 })); assert.deepEqual([is()['6/0'], is()['6/1'], new Set(Object.values(is())).size], [types['6/1'], types['6/2'], 3]);
});
test('a new relay never gets the switch of a removed one, also after a save, and going back gives every relay its own again', () => {
  const doc = (l) => ({ lights: [l], stages: [], shows: [] }), named = (...names) => ({ ...box, size: names.length, parts: [{ ...box.parts[0], channels: names.map((name, at) => ({ at, does: 'relay', name })) }] }), typesOf = (f, l) => explain(f, [l]).types;
  const withNew = (l) => ({ ...l, size: l.size + 1, parts: [{ ...l.parts[0], channels: [...l.parts[0].channels, { at: l.size, does: 'relay', name: 'New' }] }] });
  for (const names of [['A', 'B', 'C'], ['Relay', 'Relay', 'Relay']]) {
    const abc = named(...names), start = applyLights(empty(), [abc], 'x'), types = typesOf(start, abc), base = addCues(start, [0, 1, 2].map((n) => ({ name: `Switch ${n}`, values: [{ row: 6, type: types[`6/${n}`], value: 0xffffffff }] })), 'theirs').setup;
    // The light's own list of values has to name the same types as its channels.
    const save = (f, l) => { const g = applyLights(f, [l], 'x'), v = mainVenue(g), has = v.devices[0].values.map((id) => v.values.find((x) => x.id === id).type).filter((t) => t > 81 && t < 86); assert.deepEqual(has, Object.values(typesOf(g, l)).sort()); return { f: g, l: unmarked([l])[0], over: takenOver(f, g, [l], 'x') }; }, back = (f, l) => marked([l], typesOf(applyLights(f, [l], 'x'), l))[0], drop = (f, l, at) => dropChannel(doc(l), 6, at, typesOf(f, l)).lights[0];
    const one = save(base, drop(base, abc, 0)), more = save(one.f, withNew(one.l)); assert.equal(typesOf(more.f, more.l)['6/2'], 85); assert.deepEqual([one.over, more.over], [[], []]);
    const swap = save(base, withNew(drop(base, abc, 0))); assert.deepEqual(typesOf(swap.f, swap.l), { '6/0': types['6/1'], '6/1': types['6/2'], '6/2': 85 }); save(more.f, back(base, abc));
    // The same with a new one that looks exactly like the others.
    const alike = withNew(drop(base, abc, 0)); alike.parts[0].channels[2].name = names[2]; const same = save(base, alike); assert.deepEqual(typesOf(same.f, same.l), { '6/0': types['6/1'], '6/1': types['6/2'], '6/2': 85 }); const again = save(same.f, back(base, abc)); assert.deepEqual(typesOf(again.f, again.l), types); assert.equal(save(again.f, again.l).f, again.f);
    // Two removals with a save after each, then back one step at a time.
    const first = back(base, abc), second = back(one.f, one.l), two = save(one.f, drop(one.f, one.l, 0)); assert.deepEqual(typesOf(applyLights(two.f, [second], 'x'), second), { '6/0': types['6/1'], '6/1': types['6/2'] }); assert.deepEqual(typesOf(applyLights(two.f, [first], 'x'), first), types);
    // Only with four relays there is no other type, so then it is said.
    const full = save(base, withNew(abc)), gone = save(full.f, drop(full.f, full.l, 0)), last = save(gone.f, withNew(gone.l)), atOnce = save(full.f, withNew(drop(full.f, full.l, 0))); assert.deepEqual([full.over, gone.over, last.over, atOnce.over], [[], [], [{ name: 'Switch 0', on: 'New' }], [{ name: 'Switch 0', on: 'New' }]]);
    // A switch that sets this only in another venue says nothing about this one.
    const else_ = structuredClone(full.f); for (const c of else_.cues.items) if (c.name === 'Switch 0') c.venues[0].guid = 'other'; const lessOther = save(else_, drop(else_, full.l, 0)); assert.deepEqual(save(lessOther.f, withNew(lessOther.l)).over, []);
  }
});
test('a new box keeps its types when a relay is removed before the first save', () => {
  const four = { ...box, id: 9, parts: [{ ...box.parts[0], row: 9 }] }, seen = (l) => explain(applyLights(empty(), [l], 'x'), [l]).types, drop = (l, at, t = seen(l)) => dropChannel({ lights: [l], stages: [], shows: [] }, 9, at, t).lights[0], all = seen(four), one = drop(four, 0), two = drop(one, 1);
  assert.deepEqual(seen(one), { '9/0': all['9/1'], '9/1': all['9/2'], '9/2': all['9/3'] }); assert.deepEqual(seen(two), { '9/0': all['9/1'], '9/1': all['9/3'] });
  const add = { ...one, size: 4, parts: [{ ...one.parts[0], channels: [...one.parts[0].channels, { at: 3, does: 'relay', name: 'New' }] }] }, less = drop(add, 0, { '9/3': all['9/2'] }).parts[0].channels; assert.deepEqual(less.map((c) => c.type), [all['9/2'], all['9/3'], undefined], 'old numbers never give one type to two');
  assert.ok(!JSON.stringify(unmarked([add])).includes('"type"')); assert.equal(unmarked([four])[0], four);
});
test('what is cut off because looks turn its channel on is named', () => {
  const doc = { ...newProject('Cut', 'cut'), lights: [box], wired: { '6/0': { kind: 'smoke', name: 'Fog' } } }, uv = { ...box, parts: [{ ...box.parts[0], channels: box.parts[0].channels.map((c, i) => (i ? c : { ...c, does: 'uv' })) }] };
  assert.deepEqual([follow({ ...doc, lights: [uv] }, doc, null).cut, follow({ ...doc, lights: [] }, doc, null).cut], [['Fog'], []]);
  const p = put({ ...newProject('Uv', 'uv'), lights: [uv], nextId: 30 }, 'uv'), o = openPlace(p.dir, p.stick), file = path.join(p.stick, 'SoundSwitch/Uv.djlights/project.json'); p.save(o, { ...o.doc, wired: { '6/1': { kind: 'lamp' } } }); const j = JSON.parse(fs.readFileSync(file, 'utf8')); j.doc.wired['6/0'] = { kind: 'smoke', name: 'Fog' }; fs.writeFileSync(file, JSON.stringify(j));
  const n = openPlace(p.dir, p.stick); assert.deepEqual(Object.keys(n.doc.wired), ['6/1']); assert.ok(n.notes.some((x) => /^“Fog”: not connected/.test(x)));
});

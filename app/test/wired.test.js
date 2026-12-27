// What is connected to a relay box: how it is drawn, what a value does to it, and that nothing of it reaches SoundSwitch's files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { follow } from '../core/changes.js';
import { channelGroups, says } from '../core/channels.js';
import { copyLight } from '../core/copies.js';
import { dmxAt, meaning } from '../core/dmx.js';
import { openPlace, savePlace } from '../core/location.js';
import { starts } from '../core/looks.js';
import { pictureOf, rangesOf } from '../core/picture.js';
import { exportTo, newProject, previewShow } from '../core/project.js';
import { backups } from '../core/saving.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { copyPlaces, defaultStage, freePlaces, moveBy, onStage, setPlace, widened, widthOf } from '../core/stage.js';
import { checkBlocks, tracksOf } from '../core/timeline.js';
import { checkedWired, copyWired, dimmable, dropChannel, fitWired, namedTracks, setKind, wireLevel, wireFrom, wireSays, wireValue, WIRES } from '../core/wired.js';
import { demoLights, light, partyBar } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-wired-'));
after(() => fs.rmSync(work, { recursive: true, force: true }));
const box = light(6, 'Relay box', 199, ['relay', 'relay', 'relay', 'relay']), lights = [...demoLights().filter((l) => l.id !== 6), box];
const wired = { '6/0': { kind: 'lamp', name: 'Bar lamp left', dims: true, count: 3 }, '6/1': { kind: 'lamp', name: 'Exit lamp', colour: '#ff0000' }, '6/2': { kind: 'fan', name: 'Stage fan' }, '6/3': { kind: 'none' } };
const at = (...v) => { const x = new Uint8Array(512); x.set(v, 199); return meaning(x, lights, {}, wired); };
const song = { guid: '11111111-1111-4111-8111-111111111111', title: 'Try', artist: '', bpm: 120, first: 1, ms: 32001 };

test('a relay box is not on the stage, what is connected to it is, each in its own place', () => {
  const things = onStage(lights, wired); assert.ok(!things.some((l) => l.id === 6)); assert.deepEqual(things.filter((l) => l.wire).map((l) => [l.id, l.name, l.parts.length]), [['6/0', 'Bar lamp left', 3], ['6/1', 'Exit lamp', 1], ['6/2', 'Stage fan', 1]]);
  assert.ok(widthOf(things.find((l) => l.id === '6/0')) > 1); const s = defaultStage(things); assert.equal(Object.keys(s.places).length, things.length); assert.ok(s.places['6/1'].on, 'a lamp hangs'); assert.equal(s.places['6/2'].y, 0, 'a fan stands');
  const more = onStage(lights, { ...wired, '6/1': { ...wired['6/1'], count: 12, size: 1.5 } }), row = more.find((l) => l.id === '6/1'), grown = widened(s, things, more).places; assert.ok(grown['6/1'].x - widthOf(row) / 2 > -4.01 && grown['6/1'].x + widthOf(row) / 2 < 4.01, 'twelve large lamps stay on the truss'); assert.deepEqual(grown['6/2'], s.places['6/2']);
  const moved = moveBy(s, ['light 6/1'], { x: 1, y: -1 }, { attach: false }); assert.notDeepEqual(moved.places['6/1'], s.places['6/1']); assert.deepEqual(moved.places['6/0'], s.places['6/0']);
  assert.deepEqual(onStage([box], {}), []); assert.equal(onStage([partyBar()], wired).length, 1);
  // Relays inside a device with other parts: the rest is drawn as it was.
  const mixed = { ...partyBar(), parts: [...partyBar().parts, { row: 60, name: 'Plug - Party bar', channels: [{ at: 11, does: 'relay', name: 'Plug' }] }] }; assert.equal(widthOf(mixed), widthOf(partyBar())); assert.deepEqual(onStage([mixed], { '60/11': { kind: 'ball' } }).map((l) => [l.id, l.name]), [[40, 'Party bar'], ['60/11', 'Plug']]);
  // Far more than there is room for: they overlap, but none is on top of another one.
  const boxes = [0, 1, 2].map((n) => ({ ...box, id: 50 + n, parts: [{ ...box.parts[0], row: 50 + n }] })), full = Object.fromEntries(boxes.flatMap((b) => [0, 1, 2, 3].map((at) => [`${b.id}/${at}`, { kind: 'lamp', count: 3 }]))), spots = Object.values(defaultStage(onStage(boxes, full)).places).map((p) => p.x).sort((a, b) => a - b);
  // The same when they come one by one, and each is a single lamp first.
  let room = defaultStage([]), now = {}; for (const [k, w] of Object.entries(full)) { const one = { ...now, [k]: { kind: 'lamp' } }, few = onStage(boxes, one); room = { ...room, places: { ...room.places, ...freePlaces(room, few.filter((l) => l.id === k), few) } }; now = { ...now, [k]: w }; room = widened(room, few, onStage(boxes, now)); }
  const slow = Object.values(room.places).map((p) => p.x).sort((a, b) => a - b); assert.ok(slow.every((x, i) => !i || x - slow[i - 1] > 0.1), slow.join());
  assert.equal(spots.length, 12); assert.ok(spots.every((x, i) => !i || x - spots[i - 1] > 0.15), spots.join());
});

test('on above 127, dimmed by the value, or what the device says about its values', () => {
  const look = (m) => ['6/0', '6/0.2', '6/1', '6/2'].map((k) => Math.round(m.get(k).level * 100));
  assert.deepEqual(look(at(0, 0, 0, 255)), [0, 0, 0, 0]); assert.deepEqual(look(at(128, 127, 0)), [50, 50, 0, 0]); assert.deepEqual(look(at(255, 128, 200)), [100, 100, 100, 100]);
  assert.deepEqual(at(0, 255).get('6/1').colour, [255, 0, 0]); assert.ok(!at(255, 255, 255, 255).has('6/3'));
  assert.deepEqual(meaning(new Uint8Array(512), lights), meaning(new Uint8Array(512), lights, {}, {}), 'without anything connected it is what it was');
  const low = { kind: 'lamp', low: true }; assert.deepEqual([0, 127, 128, 255].map((v) => wireSays(low, v)), ['On', 'On', 'Off', 'Off']); assert.equal(wireSays({ ...low, dims: true }, 64), '75%');
  const switched = [{ from: 0, to: 9, name: 'Off', what: 'other' }, { from: 10, to: 255, name: 'On', what: 'other' }], strong = [{ from: 0, to: 9, name: 'Off', what: 'closed' }, { from: 10, to: 255, name: 'Dimmer', what: 'level', speed: 1 }];
  assert.deepEqual([5, 20, 200].map((v) => wireSays({ kind: 'lamp' }, v, switched)), ['Off', 'On', 'On']); assert.ok(dimmable({ kind: 'lamp' }, strong)); assert.ok(!dimmable({ kind: 'lamp' }, switched)); assert.ok(!dimmable({ kind: 'lamp', dims: false }, strong)); assert.ok(!dimmable({ kind: 'smoke', dims: true }, strong), 'a smoke machine is not dimmed');
  for (const [w, r] of [[{ kind: 'lamp', dims: true }], [{ kind: 'lamp', dims: true, low: true }], [{ kind: 'lamp' }, strong]]) for (const x of [0, 0.25, 0.5, 1]) assert.ok(Math.abs(wireLevel(w, wireValue(w, x, r), r) - x) < 0.01);
  for (const kind of Object.keys(WIRES)) { const s = meaning(new Uint8Array(512).fill(255), lights, {}, { '6/0': { kind } }).get('6/0'); assert.equal(Math.max(s.level, s.smoke, s.laser), 1, kind); }
  assert.equal(wireFrom({ kind: 'lamp' }), 128); assert.equal(wireFrom({ kind: 'lamp', low: true }, [{ from: 0, to: 9, what: 'other', name: 'Off' }, { from: 10, to: 255, what: 'other', name: 'On' }]), 10); assert.equal(wireFrom({ kind: 'lamp' }, [{ from: 0, to: 9, what: 'other', name: 'On' }]), null);
});

test('names of what is connected are in the rows, the channels and the question before saving', () => {
  const tracks = namedTracks(tracksOf(lights), wired), mine = tracks.filter((t) => t.row === 6); assert.deepEqual(mine.map((t) => t.name), ['Bar lamp left', 'Exit lamp', 'Stage fan', 'Relay 4']);
  assert.ok(tracks.every((t) => t.kind !== 'colour' || t.row !== 6)); assert.equal(tracks.length, tracksOf(lights).length, 'a lamp on a relay is no light');
  const all = channelGroups(lights, {}, wired).flatMap((g) => g.channels), c = (n) => all.find((x) => x.n === n - 1); assert.deepEqual([[c(200).name, says(c(200), 153)], [c(201).name, says(c(201), 153)], [c(203).name, says(c(203), 0)]], [['Bar lamp left', '60%'], ['Exit lamp', 'On'], ['Relay 4', 'Off']]);
  assert.deepEqual(starts({ blocks: [{ id: 1, track: '6/0', from: 0, to: 4, move: 'on', value: 128 }] }, tracks), ['Bar lamp left']);
});

test('a show for all lights starts nothing on a box, and a percentage is written and read as that value', () => {
  const doc = { ...newProject('Try', 'try'), lights, wired, nextId: 9, songs: [song] }, seen = (blocks) => { const made = previewShow(doc, null, { id: 'a', name: 'A', song: song.guid, blocks }), p = { picture: pictureOf(made, lights), ranges: rangesOf(made.setup, lights) }; return (beat) => { const v = dmxAt(p.picture, lights, p.ranges, song.first + beat * 500); return [...v.slice(199, 203)]; }; };
  const all = seen([{ id: '1', track: 'all', from: 0, to: 32, move: 'on', colours: ['red'] }]); for (let b = 0; b < 40; b += 1.5) assert.deepEqual(all(b), [0, 0, 0, 0]);
  const own = seen([{ id: '1', track: '6/0', from: 0, to: 4, move: 'on' }, { id: '2', track: '6/0', from: 4, to: 8, move: 'on', value: 128 }, { id: '3', track: '6/1', from: 6, to: 10, move: 'on' }]);
  assert.deepEqual([1, 5, 7, 9, 12].map(own), [[255, 0, 0, 0], [128, 0, 0, 0], [128, 255, 0, 0], [0, 255, 0, 0], [0, 0, 0, 0]]);
  assert.throws(() => checkBlocks([{ track: '6/0', from: 0, to: 1, value: 300 }], tracksOf(lights)), /0 to 255/);
});

test('saved, opened and changed without a byte in SoundSwitch’s files', () => {
  const stick = path.join(work, 'stick'), made = exportTo({ ...newProject('Try', 'try'), lights, nextId: 9 }, stick), up = path.join(stick, 'SoundSwitch'), dir = path.join(up, fs.readdirSync(up).find((n) => n.endsWith('.ssproj'))); assert.ok(made);
  const store = (key) => backups(path.join(work, 'backups', key), stick), files = () => Object.fromEntries(fs.readdirSync(dir).sort().map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')])), before = files(), save = (o, doc) => savePlace({ doc, dir, location: stick, seen: o.seen, originalFile: () => null, store });
  let o = openPlace(dir, stick); const doc = follow({ ...o.doc, wired, stages: [defaultStage(onStage(o.doc.lights, wired))] }, o.doc, o.doc).doc; save(o, doc);
  assert.deepEqual(files(), before); o = openPlace(dir, stick); assert.deepEqual(o.doc.wired, wired); assert.deepEqual(o.doc.stages, doc.stages);
  // Only what is connected and nothing else is reason enough for the app's own file. One from an earlier version has a place for the box.
  const own = path.join(up, 'Try.djlights/project.json'), j = JSON.parse(fs.readFileSync(own)); j.doc.stages[0].places[6] = { x: 0, y: 3, z: 0, turn: 0, hang: true, on: null }; j.doc.wired['6/1'] = { kind: 'moon', name: 5, colour: 'url(x)', count: -1, extra: 1 }; j.doc.wired.x = {}; fs.writeFileSync(own, JSON.stringify(j));
  o = openPlace(dir, stick); assert.ok(!('6' in o.doc.stages[0].places)); assert.deepEqual(o.doc.wired['6/1'], { kind: 'other' }); assert.ok(!('x' in o.doc.wired));
  assert.deepEqual(checkedWired(null), {});
});

test('copied, taken away, undone, and in step with the channels', () => {
  const doc = { ...newProject('Try', 'try'), lights, wired, stages: [defaultStage(onStage(lights, wired))], shows: [{ id: 'a', song: null, blocks: [{ id: '1', track: '6/0', from: 0, to: 1, move: 'on' }, { id: '2', track: '6/2', from: 0, to: 1, move: 'on' }] }] }, copy = copyLight(box, 20, 'Relay box 2', 300), c = copyWired(wired, [[box, copy]]);
  assert.deepEqual(c.keys, [['6/0', '20/0'], ['6/1', '20/1'], ['6/2', '20/2'], ['6/3', '20/3']]); assert.equal(c.wired['20/0'].name, 'Bar lamp left 2'); assert.deepEqual(c.wired['6/0'], wired['6/0']);
  const all = onStage([...lights, copy], c.wired), of = (id) => all.find((l) => l.id === id), put = copyPlaces(doc.stages[0], [[of('6/1'), of('20/1')]], all); assert.notEqual(put['20/1'].x, doc.stages[0].places['6/1'].x);
  const every = copyPlaces(doc.stages[0], c.keys.filter(([k]) => of(k)).map(([a, b]) => [of(a), of(b)]), all); assert.ok(Object.keys(every).length > 1); for (const [k, p] of Object.entries(every)) assert.ok(Math.abs(p.x) <= 4, `${k} stays on the stage`);
  const less = follow({ ...doc, lights: lights.filter((l) => l !== box) }, doc, null); assert.deepEqual(less.doc.wired, {}); assert.equal(less.lost, 2); assert.ok(!Object.keys(less.doc.stages[0].places).some((k) => k.includes('/'))); assert.equal(follow(doc, less.doc, null).doc, doc, 'undo gives the very same project');
  const off = follow({ ...doc, wired: { ...wired, '6/0': { kind: 'none' } } }, doc, null).doc; assert.ok(!('6/0' in off.stages[0].places)); assert.equal(off.shows, doc.shows, 'its blocks stay');
  // One channel less: the others keep what is theirs.
  const placed = { ...doc, stages: [setPlace(doc.stages[0], '6/2', { x: 1.5 })] }, r = follow(dropChannel(placed, 6, 0), placed, null); assert.deepEqual(Object.keys(r.doc.wired), ['6/0', '6/1', '6/2']); assert.equal(r.doc.wired['6/1'].name, 'Stage fan'); assert.equal(r.doc.stages[0].places['6/1'].x, 1.5); assert.deepEqual(r.doc.shows[0].blocks.map((b) => b.track), ['6/1']); assert.equal(r.lost, 1);
  assert.equal(fitWired(wired, lights), wired);
  let w = setKind({}, '6/0', 'lamp'); w = { '6/0': w }; assert.equal(setKind(w, '6/1', 'lamp').name, 'Lamp 2'); assert.equal(setKind(w, '6/0', 'fan').name, 'Fan'); assert.equal(setKind({ '6/0': { kind: 'lamp', name: 'Mine' } }, '6/0', 'fan').name, 'Mine');
});

test('what somebody said about a channel stays when another program changed the lights', () => {
  const stick = path.join(work, 'outside'), power = { ...box, name: 'Power strip', parts: box.parts.map((p) => ({ ...p, name: 'Power strip', channels: p.channels.map((c, i) => ({ ...c, name: ['Plug', 'Stage fan', 'Spare', 'Laser'][i] })) })) };
  exportTo({ ...newProject('Out', 'out'), lights: [power, { ...light(20, 'Power strip 2', 300, ['relay', 'relay']), parts: [{ row: 20, name: 'Power strip 2', channels: [{ at: 0, does: 'relay', name: 'A' }, { at: 1, does: 'relay', name: 'B' }] }] }], nextId: 30 }, stick);
  const up = path.join(stick, 'SoundSwitch'), dir = path.join(up, fs.readdirSync(up).find((n) => n.endsWith('.ssproj'))), venues = path.join(dir, 'SoundSwitchVenues.bin'), store = (key) => backups(path.join(work, 'backups', key), stick), save = (o, doc) => savePlace({ doc, dir, location: stick, seen: o.seen, originalFile: () => null, store }), does = (o) => o.doc.lights.map((l) => l.parts[0].channels.map((c) => c.does).join());
  fs.rmSync(path.join(up, 'Out.djlights'), { recursive: true, force: true });
  let o = openPlace(dir, stick); assert.deepEqual(does(o), ['other,hazer,other,laser', 'other,other'], 'only guessed');
  // Saying what the channels are is kept, and is nothing for SoundSwitch's file.
  const relays = (l) => ({ ...l, parts: l.parts.map((p) => ({ ...p, channels: p.channels.map((c) => ({ ...c, does: 'relay' })) })) }), before = fs.readFileSync(venues);
  save(o, { ...o.doc, lights: o.doc.lights.map(relays) }); assert.ok(fs.readFileSync(venues).equals(before)); o = openPlace(dir, stick); assert.deepEqual(does(o), ['relay,relay,relay,relay', 'relay,relay']);
  save(o, follow({ ...o.doc, wired, stages: [defaultStage(onStage(o.doc.lights, wired))] }, o.doc, o.doc).doc); assert.ok(fs.readFileSync(venues).equals(before));
  const f = readSetup(before); f.venues[0].name = 'Changed elsewhere'; f.venues[0].profiles.find((p) => p.modes[0].channels === 2).modes[0].cells[0].attributes[1].name = 'Laser'; fs.writeFileSync(venues, writeSetup(f));
  o = openPlace(dir, stick); assert.match(o.notes[0], /changed outside/); assert.deepEqual(does(o), ['relay,relay,relay,relay', 'relay,laser'], 'one with another name now is guessed again'); assert.deepEqual(o.doc.wired, wired); assert.equal(o.doc.stages[0].places['6/0'].on.item, 'truss');
  assert.deepEqual(checkedWired({ '1/0': { kind: 'toString' } }), { '1/0': { kind: 'other' } });
});

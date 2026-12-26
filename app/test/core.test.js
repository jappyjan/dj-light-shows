// Made-up data only. The last tests compare with real sticks and are skipped where `local/` is not there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { designShow } from '../../poc/src/design.js';
import { readScript } from '../../poc/src/script.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { findBeat } from '../core/beats.js';
import { problems } from '../core/lights.js';
import { fileName, forStick, readTags } from '../core/mp3.js';
import { lookAt } from '../core/original.js';
import { buildFiles, exportTo, newProject, openBase, openedProject, openShow } from '../core/project.js';
import { applyLights, describe, describePositions, emptySetup } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { lightKeys, tracksOf } from '../core/timeline.js';
import { testProject } from '../tools/make-test-stick.js';
import { demoLights, demoProject, light, madeUpSong } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-test-')), at = (n) => path.join(work, n);
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
/** Not real music, but enough for everything that only looks at the tags. */
const mp3 = (n, seed) => { const b = Buffer.alloc(4000, seed); b.writeUInt32BE(0xfffb9000, 0); fs.writeFileSync(at(n), b); return at(n); };
const song = (n, seed, title) => ({ mp3: mp3(n, seed), title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 });
const songs = [song('a.mp3', 1, 'One'), song('b.mp3', 2, 'Two'), song('c.mp3', 3, 'Three')];
demoProject(at('stick'), songs);
const everything = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]));
const rowOf = (file, id) => readScript(file).venues[0].rows.find((r) => r.id === id), lit = (r) => r.lanes.some((l) => l.keys.some((k) => k.level > 0));
const ssfile = (files, guid) => Object.entries(files).find(([n]) => n.endsWith(`{${guid}}.ssfile`))[1];

test('a light setup made from nothing reads back the same, also with the reader of ss-designer', () => {
  const file = writeSetup(applyLights(emptySetup('p', 'Room'), demoLights(), 'p')), venue = readVenues(file)[0];
  assert.deepEqual(describe(readSetup(file)), demoLights());
  assert.ok(venue.complete);
  assert.deepEqual(venue.fixtures.map((f) => f.address), demoLights().map((l) => l.address));
});

test('a new project has every file and plays by the rules', () => {
  const doc = testProject(songs[0].mp3, { bpm: 131, first: 38, ms: 60000 }), { files } = buildFiles(doc), names = Object.keys(files).map((n) => path.basename(n));
  for (const n of ['SoundSwitchVenues.bin', 'SoundSwitchTrackMap.bin', 'SoundSwitchAutoLoops.bin', '.ssproj', 'SSAutoLoop1.ssfile', 'SSAutoLoop128.ssfile', 'Scratch test.mp3']) assert.ok(names.includes(n), n);
  assert.equal(readTags(files['Scratch test.mp3']).id, doc.songs[0].guid);
  assert.ok(!lit(rowOf(Object.entries(files).find(([n]) => n.endsWith('SSAutoLoop1.ssfile'))[1], 3)));
});

test('on and blink are the same as in the show that a Denon played', () => {
  const doc = testProject(songs[0].mp3, { bpm: 131, first: 38, ms: 60000 }), show = readScript(ssfile(buildFiles(doc).files, doc.songs[0].guid));
  const plan = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../poc/plans/uv.json'))), { show: before } = designShow(show, plan, new Map([[3, { id: 3, name: 'UV', colour: true }]]), { ms: 60000 });
  const keys = (s) => s.venues[0].rows.find((r) => r.id === 3).lanes.find((l) => l.attr === 4).keys;
  assert.deepEqual(keys(show), keys(before));
});

test('exporting an opened project without changes gives the same files, and never touches the original', () => {
  const before = everything(at('stick')), doc = openedProject(openBase(at('stick')));
  exportTo(doc, at('same'));
  assert.deepEqual(everything(at('same/SoundSwitch')), everything(at('stick/SoundSwitch')));
  assert.deepEqual(everything(at('stick')), before);
  assert.throws(() => exportTo(doc, path.join(doc.base, 'inside')), /cannot go into/);
});

test('one changed light changes only that light', () => {
  const doc = openedProject(openBase(at('stick')));
  doc.lights = doc.lights.map((l) => (l.id === 4 ? { ...l, address: 300 } : l));
  const { files } = buildFiles(doc), [name] = Object.keys(files);
  assert.equal(Object.keys(files).length, 1);
  assert.deepEqual(describe(readSetup(files[name])), doc.lights);
  const was = fs.readFileSync(path.join(doc.base, 'SoundSwitchVenues.bin'));
  assert.equal(files[name].length, was.length);
  assert.ok([...was].filter((b, i) => b !== files[name][i]).length <= 4);
});

test('lights can be added, changed and removed in an opened project', () => {
  const doc = openedProject(openBase(at('stick')));
  const [uv, left, right, relay, , head] = doc.lights, lamp = { id: doc.nextId, name: 'Lamp', address: 400, size: 1, parts: [{ row: doc.nextId, name: 'Lamp', channels: [{ at: 0, does: 'brightness', name: 'Dimmer' }] }] };
  const wider = { ...right, name: 'Bar', size: 6, parts: [{ ...right.parts[0], name: 'Bar', channels: [...right.parts[0].channels, { at: 5, does: 'white', name: 'White' }] }] };
  doc.lights = [uv, left, wider, relay, head, lamp];
  assert.deepEqual(describe(readSetup(Object.values(buildFiles(doc).files)[0])), doc.lights);
});

/** A new project with all demo lights and one show. */
const withShow = (blocks, more = {}) => { const doc = { ...newProject('x', 'x'), ...more, lights: demoLights(), songs: [{ ...songs[0], guid: forStick(fs.readFileSync(songs[0].mp3), songs[0]).guid }] }; doc.shows = [{ id: 'a', name: 'A', song: doc.songs[0].guid, blocks }]; const { files } = buildFiles(doc); return { doc, files, setup: readSetup(Object.entries(files).find(([n]) => n.endsWith('Venues.bin'))[1]), show: readScript(ssfile(files, doc.songs[0].guid)) }; };
/** What the show sets on one channel, as [time, value from 0 to 255]. */
const sets = ({ show, setup }, row, type) => show.cues.flatMap((c) => setup.cues.items[c.index].venues[0].values.filter((v) => v.row === row && (type === undefined || v.type === type)).map((v) => [c.t, v.value & 255]));

test('a hazer or laser only runs where it has a block of its own', () => {
  const fog = { ...light(9, 'Fog machine', 400, ['brightness']) };
  assert.deepEqual(tracksOf([...demoLights().filter((l) => l.id === 7), fog]).map((t) => [t.kind, t.risky]), [['value', true], ['value', true], ['brightness', true]]);
  assert.deepEqual(sets(withShow([{ id: '1', track: '4', from: 0, to: 40, move: 'on' }]), 7), [], 'without a block nothing touches it');
  const used = withShow([{ id: '1', track: '7/0', from: 4, to: 8, value: 200 }]);
  assert.deepEqual(sets(used, 7), [[0, 0], [2100, 200], [4100, 0]]);
});

test('positions, movements, strobe, flowing colours and channel values, also read with the reader of ss-designer', () => {
  const home = { id: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE', own: true, name: 'Wall', aims: { 8: [0x10000000, 0xe0000000] } }, start = newProject('x', 'x').positions;
  const made = withShow([
    { id: '1', track: 'main/pos', from: 0, to: 0.5, position: start[0].id }, { id: '2', track: '8/pos', from: 8, to: 16, position: home.id }, { id: '3', track: '8/shape', from: 16, to: 32, shape: 5, speed: 50, size: 20, sizeTo: 80, reverse: true },
    { id: '4', track: '8', from: 0, to: 16, move: 'fadein', colours: ['red', 'blue'], every: 8, blend: true, strobe: 60 }, { id: '5', track: '8/6', from: 4, to: 6, value: 64 },
  ], { positions: [...start, home] }), row = made.show.venues[0].rows.find((r) => r.id === 8), index = (guid) => row.positions.presets.find((p) => p.guid === guid).index;
  assert.deepEqual(row.positions.at, [{ t: 4100, index: index(home.id) }]); assert.deepEqual(row.positionSpans, [{ start: 4100, end: 8100 }]);
  assert.deepEqual(made.show.main.positions.at, [{ t: 100, index: index(start[0].id) }]);
  assert.deepEqual(row.shapes, [{ params: [0.5, 0.5, 0.2, 0.8], flag: 1, start: 8100, end: 16100, kind: 5 }]);
  assert.deepEqual(row.strobes, [{ start: 100, end: 8100, from: 60, to: 60 }]);
  assert.deepEqual(row.colours.map((c) => [c.from, c.to]), [[0xffff0000, 0xff0000ff], [0xff0000ff, 0xffff0000]]);
  assert.deepEqual(sets(made, 8, 8), [[0, 0], [2100, 64], [3100, 0]]);
  const other = readVenues(writeSetup(made.setup))[0].positions.find((p) => p.guid === home.id);
  assert.equal(other.name, 'Wall'); assert.deepEqual(describePositions(made.setup)[1].aims[8], home.aims[8]);
});

test('a show from SoundSwitch: opened as blocks, unchanged stays unchanged, and a change stays where it was made', () => {
  const base = openBase(at('stick')), doc = openedProject(base), guid = base.songs.find((s) => s.title === 'Three').guid, { data, show } = openShow(doc, base, guid), was = readScript(data), lookBoth = (now, id, t) => [lookAt(was, show.from.venue, id, t), lookAt(now, show.from.venue, id, t)];
  assert.deepEqual([...new Set(show.blocks.map((b) => b.track))].sort(), ['4', 'cues', 'main', 'main/pos', 'main/shape']);
  doc.songs = [{ ...songs[2], guid, listed: true, mp3: undefined }];
  const build = (blocks) => { doc.shows = [{ ...show, blocks }]; const { files } = buildFiles(doc, base, () => data), f = Object.entries(files).find(([n]) => n.endsWith(`{${guid}}.ssfile`)), setup = Object.entries(files).find(([n]) => n.endsWith('Venues.bin')); return { files, show: f && readScript(f[1]), setup: setup ? readSetup(setup[1]) : base.setup }; };
  assert.deepEqual(build(show.blocks).files, {});

  // One part of the row all lights follow becomes red.
  const part = show.blocks.filter((b) => b.track === 'main')[1], red = build(show.blocks.map((b) => (b === part ? { ...b, move: 'on', colours: ['red'] } : b))).show, a = 100 + part.from * 500, z = 100 + part.to * 500;
  for (let t = 0; t < 60000; t += 211) { const [x, y] = lookBoth(red, '5', t); if (t < a - 1 || t > z) assert.deepEqual(y, x, `at ${t}`); else assert.equal(y.colour, 0xffff0000); }
  assert.deepEqual([red.main.positions, red.main.shapes, red.cues], [was.main.positions, was.main.shapes, was.cues]);

  // An exchanged colour stays away, also where a cut goes through a fade.
  const fading = { ...part, to: part.from + 6, swap: { 'ff0040ff/0': 'green' } }, swapped = build(show.blocks.map((b) => (b === part ? fading : b))).show;
  assert.ok(swapped.main.colours.filter((c) => c.start >= a && c.end <= a + 3000).every((c) => (c.from & 255) < 0xf0 || (c.from >>> 16 & 255) > 0));

  // Positions, movements and switches: one moved, one added, one taken away. Lights and everything else stay.
  const places = show.blocks.filter((b) => b.track === 'main/pos'), next = build(show.blocks.filter((b) => b.track !== 'main/shape' && b !== places[1]).concat({ id: 'n', track: '8/shape', from: 4, to: 8, shape: 0, speed: 20, size: 20 }, { id: 'v', track: '7/1', from: 40, to: 44, value: 90 }, { id: 'g', track: '8/6', from: 40, to: 44, value: 10 }));
  assert.deepEqual(next.show.main.positions.at, was.main.positions.at.filter((p, i) => i !== 1)); assert.deepEqual(next.show.main.shapes, []);
  assert.deepEqual(next.show.venues[0].rows.find((r) => r.id === 8).shapes.map((s) => [s.start, s.end, s.kind]), [[2100, 4100, 0]]);
  assert.deepEqual(sets(next, 7), [[20100, 90], [22100, 0]]);
  assert.deepEqual(sets(next, 8, 8).filter(([t]) => t >= 16000), [[16100, 64], [20100, 10], [22100, 64], [32100, 0]], 'afterwards the pattern of the show itself comes back');
  assert.deepEqual(next.show.main.lanes, was.main.lanes);
});

test('relays: every state is a cue, all are off at the start and at the end', () => {
  const doc = openedProject(openBase(at('stick')));
  doc.songs = [{ ...songs[0], listed: true, guid: openBase(at('stick')).songs[0].guid, mp3: undefined }];
  doc.shows = [{ id: 'a', name: 'A', song: doc.songs[0].guid, blocks: [{ id: '1', track: '6/0', from: 4, to: 8 }, { id: '2', track: '6/1', from: 6, to: 12 }] }];
  const { files } = buildFiles(doc), setup = readSetup(Object.entries(files).find(([n]) => n.endsWith('Venues.bin'))[1]), show = readScript(ssfile(files, doc.songs[0].guid));
  const states = show.cues.map((c) => [c.t, ...setup.cues.items[c.index].venues[0].values.map((v) => (v.value ? 1 : 0))]);
  assert.deepEqual(states, [[0, 0, 0], [2100, 1, 0], [3100, 1, 1], [4100, 0, 1], [6100, 0, 0]]);
  assert.deepEqual(describe(setup), doc.lights);
});

test('moves', () => {
  const clock = (b) => b * 500, level = (blocks, track = { kind: 'colour', dims: true }) => lightKeys(blocks, clock, 8000, track).keys.map((k) => [k.t, Math.round(k.level / 655.35)]);
  const peak = Math.max(...level([{ from: 0, to: 4, move: 'on', level: 50 }]).map((k) => k[1]));
  assert.ok(peak > 0);
  assert.ok(Math.max(...level([{ from: 0, to: 4, move: 'on' }]).map((k) => k[1])) >= peak * 1.9);
  for (const move of ['on', 'blink', 'pulse', 'swell', 'fadein', 'fadeout']) assert.equal(level([{ from: 1, to: 5, move }]).at(-1)[1], 0, `${move} ends dark`);
  assert.deepEqual(level([{ from: 0, to: 4, move: 'pulse', level: 10 }], { kind: 'uv', dims: false }), level([{ from: 0, to: 4, move: 'blink' }], { kind: 'uv', dims: false }), 'a lamp that cannot dim blinks at full');
});

test('what is wrong with lights is said in words', () => {
  const [uv, left, right] = demoLights();
  assert.deepEqual(problems([uv, left, right]), []);
  assert.match(problems([left, { ...right, address: 3 }])[0].text, /channel 4 is already used by LED bar left/);
  assert.match(problems([{ ...left, address: 510 }])[0].text, /between 1 and 512/);
});

test('songs keep the ID they have, and get safe file names', () => {
  const tagged = forStick(fs.readFileSync(songs[0].mp3), songs[0]);
  assert.deepEqual(readTags(tagged.data), { title: 'One', artist: 'Demo Band', id: tagged.guid });
  assert.ok(forStick(tagged.data, { title: 'Other', artist: 'x' }).data.equals(tagged.data));
  assert.equal(fileName('../AC/DC: "Live"?'), '-AC-DC- -Live--.mp3');
  assert.equal(fileName(`${'a'.repeat(119)}🎧`), `${'a'.repeat(119)}.mp3`); // never half of a sign
});

test('finds tempo and first beat', () => {
  for (const [bpm, first] of [[128, 200], [93.5, 40], [140.2, 333]]) {
    const rate = 11025, x = new Float32Array(rate * 40);
    for (let i = 0; i < x.length; i++) { const t = i / rate - first / 1000, b = ((t % (60 / bpm)) + 60 / bpm) % (60 / bpm); x[i] = t < 0 ? 0 : 0.8 * Math.sin(2 * Math.PI * 60 * b) * Math.exp(-b * 12) + 0.05 * Math.sin(2 * Math.PI * 440 * t); }
    const r = findBeat(x, rate);
    assert.ok(Math.abs(r.bpm - bpm) < 0.02 && Math.abs(r.first - first) < 10, `${bpm} at ${first}: ${JSON.stringify(r)}`);
  }
  // Quiet parts with chords must not hide the beat of the loud ones.
  for (const bpm of [100, 126, 128, 160]) for (const parts of [[['intro', 8], ['drop', 16], ['break', 16], ['drop', 8]], [['intro', 16], ['break', 24], ['drop', 8], ['break', 16]]]) {
    const r = findBeat(madeUpSong(parts, { rate: 44100, bpm, first: 200 }), 44100), beat = 60000 / bpm, off = (((r.first - 200) % beat) + beat * 1.5) % beat - beat / 2;
    assert.ok(Math.abs(r.bpm - bpm) < 0.02 && Math.abs(off) < 12, `${bpm}: ${JSON.stringify(r)}`);
  }
  assert.equal(findBeat(new Float32Array(44100 * 20), 44100), null);
});

// Only read here. DJ_LOCAL says where the private test data is.
const local = process.env.DJ_LOCAL ?? '', real = path.join(local, 'dad-stick-original'), proven = path.join(local, 'worked-on-the-denon'), skip = !fs.existsSync(real) || !fs.existsSync(proven);
test('a real project: unchanged means unchanged, and a new show is what a Denon has already played', { skip }, () => {
  const base = openBase(real), doc = openedProject(base), names = { title: 'Christmas light test', artist: 'Light test' }, file = path.join(local, 'test-song.mp3');
  assert.deepEqual(buildFiles(doc, base).files, {});
  const made = testProject(file, { ...names, bpm: 131, first: 38, ms: 299624 }), row = String(doc.lights.find((l) => l.address === 495).parts[0].row);
  doc.songs = made.songs; doc.shows = made.shows.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, track: row })) }));
  const { files } = buildFiles(doc, base), want = everything(proven);
  assert.deepEqual(Object.keys(files).sort(), Object.keys(want).sort());
  for (const [n, d] of Object.entries(files)) assert.ok(d.equals(Buffer.from(want[n], 'base64')), path.basename(n));
});

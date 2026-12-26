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
import { buildFiles, exportTo, newProject, openBase, openedProject } from '../core/project.js';
import { applyLights, describe, emptySetup } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { lightKeys, tracksOf } from '../core/timeline.js';
import { testProject } from '../tools/make-test-stick.js';
import { demoLights, demoProject } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-test-')), at = (n) => path.join(work, n);
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
/** Not real music, but enough for everything that only looks at the tags. */
const mp3 = (n, seed) => { const b = Buffer.alloc(4000, seed); b.writeUInt32BE(0xfffb9000, 0); fs.writeFileSync(at(n), b); return at(n); };
const song = (n, seed, title) => ({ mp3: mp3(n, seed), title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 });
const songs = [song('a.mp3', 1, 'One'), song('b.mp3', 2, 'Two')];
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
  const [uv, left, right, relay] = doc.lights, lamp = { id: doc.nextId, name: 'Lamp', address: 400, size: 1, parts: [{ row: doc.nextId, name: 'Lamp', channels: [{ at: 0, does: 'brightness', name: 'Dimmer' }] }] };
  const wider = { ...right, name: 'Bar', size: 6, parts: [{ ...right.parts[0], name: 'Bar', channels: [...right.parts[0].channels, { at: 5, does: 'white', name: 'White' }] }] };
  doc.lights = [uv, left, wider, relay, lamp];
  assert.deepEqual(describe(readSetup(Object.values(buildFiles(doc).files)[0])), doc.lights);
});

test('hazers and lasers cannot be used, whatever their channels are called', () => {
  const [hazer] = demoLights().slice(-1), named = { ...hazer, id: 8, name: 'Fog machine', parts: [{ row: 8, name: 'Fog machine', channels: [{ at: 0, does: 'brightness', name: 'Output' }] }] };
  assert.deepEqual(tracksOf([hazer, named]).map((t) => t.kind), ['locked', 'locked']);
  const doc = { ...newProject('x', 'x'), lights: demoLights(), songs: [{ ...songs[0], guid: forStick(fs.readFileSync(songs[0].mp3), songs[0]).guid }] };
  doc.shows = [{ id: 'a', name: 'A', song: doc.songs[0].guid, blocks: [{ id: '1', track: '7', from: 0, to: 4, move: 'on' }] }];
  assert.throws(() => buildFiles(doc), /cannot be used/);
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
  for (const move of ['on', 'blink', 'pulse', 'swell']) assert.equal(level([{ from: 1, to: 5, move }]).at(-1)[1], 0, `${move} ends dark`);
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
});

test('finds tempo and first beat', () => {
  for (const [bpm, first] of [[128, 200], [93.5, 40], [140.2, 333]]) {
    const rate = 11025, x = new Float32Array(rate * 40);
    for (let i = 0; i < x.length; i++) { const t = i / rate - first / 1000, b = ((t % (60 / bpm)) + 60 / bpm) % (60 / bpm); x[i] = t < 0 ? 0 : 0.8 * Math.sin(2 * Math.PI * 60 * b) * Math.exp(-b * 12) + 0.05 * Math.sin(2 * Math.PI * 440 * t); }
    const r = findBeat(x, rate);
    assert.ok(Math.abs(r.bpm - bpm) < 0.02 && Math.abs(r.first - first) < 10, `${bpm} at ${first}: ${JSON.stringify(r)}`);
  }
  assert.equal(findBeat(new Float32Array(44100 * 20), 44100), null);
});

const local = path.join(import.meta.dirname, '../../local'), real = path.join(local, 'dad-stick-original'), proven = path.join(local, 'worked-on-the-denon'), skip = !fs.existsSync(real) || !fs.existsSync(proven);
test('a real project: unchanged means unchanged, and a new show is what a Denon has already played', { skip }, () => {
  const base = openBase(real), doc = openedProject(base), names = { title: 'Christmas light test', artist: 'Light test' }, file = path.join(local, 'test-song.mp3');
  assert.deepEqual(buildFiles(doc, base).files, {});
  const made = testProject(file, { ...names, bpm: 131, first: 38, ms: 299624 }), row = String(doc.lights.find((l) => l.address === 495).parts[0].row);
  doc.songs = made.songs; doc.shows = made.shows.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, track: row })) }));
  const { files } = buildFiles(doc, base), want = everything(proven);
  assert.deepEqual(Object.keys(files).sort(), Object.keys(want).sort());
  for (const [n, d] of Object.entries(files)) assert.ok(d.equals(Buffer.from(want[n], 'base64')), path.basename(n));
});

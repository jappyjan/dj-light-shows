// Rules that are easy to break without noticing: things that must stay as they are, and values at the edge. Made-up data only.
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { giveSongId, readSongList, writeSongList } from '../../poc/src/song-list.js';
import { Receiver } from '../core/artnet.js';
import { findBeat } from '../core/beats.js';
import { dmxAt, meaning } from '../core/dmx.js';
import { Library } from '../core/library.js';
import { openPlace, savePlace } from '../core/location.js';
import { applyMood, compile, starts } from '../core/looks.js';
import { forStick } from '../core/mp3.js';
import { applyBlocks, lookAt, timing } from '../core/original.js';
import { rangesOf } from '../core/picture.js';
import { buildFiles, newProject, openBase, openedProject, openShow, previewShow } from '../core/project.js';
import { backups, repairAll } from '../core/saving.js';
import { applyLights, emptySetup } from '../core/setup.js';
import { copyItems, defaultStage, moveBy, newItem, partOffset } from '../core/stage.js';
import { findParts } from '../core/structure.js';
import { tracksOf, valueStates } from '../core/timeline.js';
import { toldBy } from '../core/devices.js';
import { demoLights, demoProject, light, madeUpSong, partyBar, setupWith } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-edges-')); process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const noise = (seed) => { const b = Buffer.alloc(4000, seed); b.writeUInt32BE(0xfffb9000, 0); return b; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); return f; };
let n = 0;
demoProject(path.join(work, 'model'), ['One', 'Two', 'Three'].map((title, i) => ({ mp3: put(path.join(work, 'music', `${title}.mp3`), noise(i + 1)), title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 })));
const setting = (io) => { const stick = path.join(work, String(++n), 'stick'), home = path.join(work, String(n), 'mac'); fs.cpSync(path.join(work, 'model'), stick, { recursive: true }); const s = { stick, home, dir: path.join(stick, 'SoundSwitch', 'Village Hall.ssproj'), store: (key) => backups(path.join(home, key), stick, io), originals: new Map() }; s.open = () => (s.at = openPlace(s.dir, stick)); s.save = (doc, more) => { const r = savePlace({ doc, dir: s.dir, location: stick, seen: s.at.seen, before: s.at.base, store: s.store, originalFile: (f) => s.originals.get(f.hash), ...more }); Object.assign(s.at, { base: r.base, seen: r.seen, key: r.key }); return r; }; return s; };
const LOOSE = { guid: forStick(noise(9), {}).guid, title: 'Loose', artist: 'Someone', bpm: 120, first: 50, ms: 30000 };
/** A song with a new show, as the window makes it. */
const withShow = (doc, song) => ({ ...doc, songs: [...doc.songs, song], shows: [...doc.shows, { id: 'x', name: 'x', song: song.guid, blocks: [{ id: 'x', track: '4', from: 0, to: 8, move: 'on' }] }] });
const renamed = (doc, id, name) => ({ ...doc, lights: doc.lights.map((l) => (l.id === id ? { ...l, name, parts: l.parts.map((p) => ({ ...p, name })) } : l)) });

test('a different song with the same name stays', () => {
  const s = setting(), theirs = put(path.join(s.stick, 'Loose.mp3'), noise(77)), mine = put(path.join(work, 'music', 'Loose.mp3'), noise(9)), { doc } = s.open(), r = s.save(withShow(doc, { ...LOOSE, mp3: mine }));
  assert.ok(fs.readFileSync(theirs).equals(noise(77))); assert.notEqual(r.mp3s[LOOSE.guid], theirs);
});
test('a file that is another song now is refused', () => { const s = setting(), f = put(path.join(s.stick, 'Loose.mp3'), noise(10)); const { doc } = s.open(); assert.throws(() => s.save(withShow(doc, { ...LOOSE, mp3: f })), /not the one/); });
test('patterns for songs without a show do not count as shows', () => { const s = setting(), { base } = s.open(); assert.equal(base.guids.size, 3); });
test('a project with two lights on the same channels is not written', () => assert.throws(() => buildFiles({ ...newProject('x'), lights: [light(3, 'A', 0, ['red']), light(4, 'B', 0, ['red'])], nextId: 5 }), /already used/));
test('giving a song an ID changes only its own entry', () => {
  const e = (title, file) => ({ guid: null, title, artist: 'N', file, bpm: 121, ms: 61000, minor: 1, key: 3, grid: 1, beats: [{ first: 0.3, bpm: 121.5 }] }), all = [e('Same', '/a.mp3'), e('Same', '/b.mp3'), e('C', '/c.mp3')], id = LOOSE.guid;
  assert.deepEqual(readSongList(giveSongId(writeSongList(all), { title: 'Same', artist: 'N', file: '/b.mp3' }, id)), all.map((x, i) => (i === 1 ? { ...x, guid: id } : x)));
});
test('two copies of one project are kept apart', () => { const a = setting(), b = setting(); a.open(); b.open(); assert.equal(a.at.base.id, b.at.base.id); assert.notEqual(a.at.key, b.at.key); });
test('a show that was changed elsewhere is not overwritten', () => {
  const s = setting(), f = put(path.join(s.stick, 'Loose.mp3'), noise(9)), { doc } = s.open(); s.save(withShow(doc, { ...LOOSE, mp3: f })); const o = s.open().doc, file = path.join(s.dir, `{${LOOSE.guid}}.ssfile`), theirs = fs.readFileSync(path.join(s.dir, 'SSAutoLoop1.ssfile')); fs.writeFileSync(file, theirs);
  assert.throws(() => s.save({ ...o, shows: [{ ...o.shows[0], blocks: [{ id: 'x', track: '4', from: 0, to: 12, move: 'on' }] }] }), { code: 'outside' }); assert.ok(fs.readFileSync(file).equals(theirs));
});
test('lights that were changed elsewhere count, and the stages stay', () => {
  const s = setting(), { doc } = s.open(); s.save({ ...doc, stages: [defaultStage(doc.lights)] }); const o = openPlace(s.dir, s.stick);
  fs.writeFileSync(path.join(s.dir, 'SoundSwitchVenues.bin'), Object.values(buildFiles(renamed(o.doc, 4, 'Renamed elsewhere'), o.base).files)[0]);
  const again = s.open(); assert.equal(again.doc.lights.find((l) => l.id === 4).name, 'Renamed elsewhere'); assert.equal(again.doc.stages.length, 1); assert.match(again.notes[0], /lights were changed/);
});
test('work from the first version of the app comes along', () => {
  const s = setting(), base = openBase(s.dir), old = { id: 'A', name: 'Village Hall', base: s.dir, lights: base ? openedProject(base).lights : [], nextId: 9, songs: [LOOSE], shows: [{ id: 'a', name: 'Old show', song: LOOSE.guid, blocks: [{ id: '1', track: '4', from: 0, to: 4, move: 'on', colours: ['red'] }] }] };
  const { doc } = openPlace(s.dir, s.stick, { old }); assert.deepEqual(doc.shows, old.shows); assert.deepEqual(doc.songs, old.songs); assert.ok(doc.positions.length && Array.isArray(doc.stages)); assert.ok(previewShow(doc, base, doc.shows[0]).show);
});
test('an older backup also takes back what later saves did to other files', () => {
  const s = setting(), before = fs.readFileSync(path.join(s.dir, 'SoundSwitchVenues.bin')), f = put(path.join(s.stick, 'Loose.mp3'), noise(9)), { doc } = s.open(), one = s.save(renamed(doc, 4, 'A')), id = one.backup; s.save(withShow(renamed(doc, 4, 'A'), { ...LOOSE, mp3: f }));
  s.store(one.key).restore(id); assert.ok(fs.readFileSync(path.join(s.dir, 'SoundSwitchVenues.bin')).equals(before)); assert.ok(fs.readFileSync(f).equals(noise(9))); assert.ok(!fs.existsSync(path.join(s.dir, `{${LOOSE.guid}}.ssfile`)));
});
test('the first backup brings back files that only a thrown away backup knew', () => {
  const place = path.join(work, 'tidy'), b = backups(path.join(work, 'tidy mac'), place); put(path.join(place, 'a'), Buffer.from('a0')); put(path.join(place, 'b'), Buffer.from('b0'));
  b.commit({ a: Buffer.from('a1') }); b.commit({ b: Buffer.from('b1') }); for (let i = 2; i < 26; i++) b.commit({ a: Buffer.from(`a${i}`) });
  b.restore(b.list().at(-1).id); assert.equal(fs.readFileSync(path.join(place, 'b'), 'utf8'), 'b0'); assert.equal(fs.readFileSync(path.join(place, 'a'), 'utf8'), 'a0');
});
test('going back never touches a song that was exchanged since, and names it', () => {
  const s = setting(), f = put(path.join(s.stick, 'Loose.mp3'), noise(9)), { doc } = s.open(), r = s.save(withShow(doc, { ...LOOSE, mp3: f })); fs.writeFileSync(f, noise(42)); assert.deepEqual(s.store(r.key).restore(r.backup).left, ['Loose.mp3']); assert.ok(!fs.existsSync(path.join(s.dir, `{${LOOSE.guid}}.ssfile`))); assert.ok(fs.readFileSync(f).equals(noise(42)));
  const t = setting(), out = put(path.join(work, 'music', 'Loose.mp3'), noise(9)), q = (t.open(), t.save(withShow(t.at.doc, { ...LOOSE, mp3: out }))), copy = path.join(t.stick, 'Loose.mp3'); fs.writeFileSync(copy, noise(43)); t.store(q.key).restore(q.backup); assert.ok(fs.readFileSync(copy).equals(noise(43)));
});
test('a disk that does not keep what was written is noticed', () => {
  const s = setting({ write: (fd, d) => { const x = Buffer.from(d); x[x.length >> 1] ^= 1; fs.writeSync(fd, x); } }), was = fs.readFileSync(path.join(s.dir, 'SoundSwitchVenues.bin')); s.open(); assert.throws(() => s.save(renamed(s.at.doc, 4, 'A')), { code: 'disk' }); assert.ok(fs.readFileSync(path.join(s.dir, 'SoundSwitchVenues.bin')).equals(was));
});
test('a cut off save is not taken back over what somebody else wrote since', () => {
  const place = path.join(work, 'foreign'), home = path.join(work, 'foreign mac'), away = `${place} away`; put(path.join(place, 'a'), Buffer.from('a0')); let k = 0;
  const b = backups(path.join(home, 'p'), place, { step: (x) => { if (x === 'place' && ++k === 3) { fs.renameSync(place, away); throw Object.assign(new Error('x'), { code: 'EIO' }); } } });
  assert.throws(() => b.commit({ a: Buffer.from('a1'), b: Buffer.from('b1'), c: Buffer.from('c1') })); fs.renameSync(away, place); fs.writeFileSync(path.join(place, 'a'), 'theirs'); fs.writeFileSync(path.join(place, 'b'), 'theirs too');
  const other = path.join(work, 'other place'); put(path.join(other, 'x'), Buffer.from('x')); assert.equal(repairAll(home, other), null); assert.deepEqual(fs.readdirSync(other), ['x']);
  assert.equal(repairAll(home, place), 'left'); assert.equal(fs.readFileSync(path.join(place, 'a'), 'utf8'), 'theirs'); assert.equal(fs.readFileSync(path.join(place, 'b'), 'utf8'), 'theirs too');
  assert.deepEqual(fs.readdirSync(place).sort(), ['a', 'b'], 'nothing of the save is left over'); assert.equal(repairAll(home, place), null);
  // What it was like before is still in the backup.
  b.restore(b.list()[0].id); assert.equal(fs.readFileSync(path.join(place, 'a'), 'utf8'), 'a0');
});
test('library: order by artist, every word, next page, file on this Mac, changing tempo', () => {
  const e = (title, artist, file = '/x/y.mp3', beats = 1) => ({ guid: null, title, artist, file, bpm: 120, ms: 60000, beats: Array.from({ length: beats }, () => ({ first: 0.1, bpm: 120 })) }), here = put(path.join(work, 'Mac', 'here.mp3'), noise(1));
  const l = new Library({ location: '/Volumes/S', songs: [e('A', 'Zed'), e('B', 'Yan', here), e('C', 'Xi', '/x/y.mp3', 2)] }), t = (q) => l.page({ filter: 'all', ...q }).rows.map((r) => r.title);
  assert.deepEqual(t({ sort: 'artist' }), ['C', 'B', 'A']); assert.deepEqual(t({ text: 'a zed' }), ['A']); assert.deepEqual(t({ from: 1, count: 1 }), ['B']); assert.equal(l.page({ filter: 'all', from: 1 }).total, 3);
  assert.deepEqual(l.page({ filter: 'all' }).rows.map((r) => [r.there, r.steady]), [[false, true], [true, true], [false, false]]);
});
const recorded = (extra) => { // a SoundSwitch show for a rig in which a laser has a dimmer and follows Main
  const lights = [...demoLights(), partyBar(), light(50, 'Old fogger', 400, ['brightness'])], dir = path.join(work, `rec ${++n}`), s = newProject('Rec', 'rec'), song = { ...LOOSE, bpm: 120, first: 100, ms: 60000 };
  const base = { setup: setupWith(emptySetup(s.id, 'Rec'), lights, s.id), guids: new Set(), songs: [] }, doc = { ...s, lights, nextId: 60, songs: [song], shows: [] }, made = previewShow(doc, base, { id: 's', name: 's', song: song.guid, parts: [], blocks: [] });
  const show = structuredClone(made.show); for (const v of show.venues) for (const r of v.rows) { r.active = []; r.colours = []; } return { lights, base, doc, made, show, venue: show.venues[0].guid };
};
test('“All lights” in a SoundSwitch show does not start a laser or smoke machine that follows Main', () => {
  const { lights, show, venue } = recorded(), tracks = tracksOf(lights), ids = tracks.map((t) => t.id), blocks = compile({ from: { venue, tracks: ids }, parts: [], blocks: [{ id: 'a', track: 'all', from: 4, to: 8, move: 'on', colours: ['red'] }] }, tracks, 119);
  const out = applyBlocks(show, venue, [{ id: 'main', kind: 'colour', dims: true, lamps: [] }, ...tracks], blocks, { positions: [], cues: [] });
  assert.ok(lookAt(out, venue, 'main', 3000).level > 0); assert.ok(lookAt(out, venue, '4', 3000).level > 0);
  assert.equal(lookAt(out, venue, '50', 3000).level, 0); assert.equal(lookAt(out, venue, '42', 3000).level, 0);
});
test('the warning also names what a part starts', () => assert.deepEqual(starts({ blocks: [], parts: [{ own: { 42: { move: 'on' } } }] }, tracksOf([partyBar()])), ['Laser']));
test('UV for all lights is white on a light without a UV lamp', () => { const [b] = compile({ parts: [], blocks: [{ id: 'a', track: 'all', from: 0, to: 4, move: 'on', colours: ['uv'] }] }, tracksOf([demoLights()[1]]), 100); assert.deepEqual(b.colours, ['white']); });
test('“Do it for me” keeps what a light does of its own', () => assert.deepEqual(applyMood([{ id: 'p', name: 'Drop', from: 0, to: 4, look: null, own: { 4: { move: 'on' } } }], 'party')[0].own, { 4: { move: 'on' } }));
test('names say what is risky too, of the light and of its part', () => { for (const x of ['Nebelmaschine', 'Dunst', 'Laser 1', 'Smoke', 'Hazer']) assert.ok(tracksOf([light(1, x, 0, ['brightness'])])[0].risky, x); const bar = partyBar(); bar.parts[2].channels = [bar.parts[2].channels[1]]; assert.deepEqual(tracksOf([bar]).map((t) => t.risky), [false, false, true, false]); });
test('a channel that is on at the end of the song goes off', () => { const t = tracksOf([demoLights()[3]]); assert.equal(valueStates([{ track: '6/0', from: 0, to: 500 }], t, (b) => b * 500, 60000).at(-1).values[0].value, 0); });
test('dmx: a 16-bit head, white, amber and UV, a position, a colour wheel and a shutter, from the show to the picture', () => {
  const head = { id: 3, name: 'Head', address: 0, size: 6, parts: [{ row: 3, name: 'Head', channels: [{ at: 0, fine: 1, does: 'pan', name: 'Pan' }, { at: 2, fine: 3, does: 'tilt', name: 'Tilt' }, { at: 4, does: 'brightness', name: 'D' }, { at: 5, does: 'wheel', name: 'W' }] }] }, par = light(4, 'Par', 10, ['red', 'green', 'blue', 'white', 'amber', 'uv']), lights = [head, par], v = 'V';
  const row = (id, extra) => ({ id, owner: 1, lanes: [{ attr: 4, keys: [{ t: 0, level: 0xffffffa0 }] }], active: [{ start: 0, end: 1000 }], colours: [{ start: 0, end: 1000, from: 0xff0000ff, fromExtra: extra, to: 0xff0000ff, toExtra: extra }], strobes: [], positions: { presets: [{ guid: 'P', index: 0 }], at: [{ t: 0, index: 0 }] }, positionSpans: [{ start: 0, end: 1000 }], shapes: [] });
  const pic = { venue: v, cues: [], aims: { P: { 3: [0x40404040, 0xc0c0c0c0] } }, show: { venues: [{ guid: v, rows: [row(3, 0), row(4, 0x11223300)] }], main: { lanes: [], positions: { at: [], presets: [] } } } }, ranges = { '3/5': [{ from: 0, to: 9, argb: 0xffff0000 }, { from: 10, to: 19, argb: 0xff0000f0 }] }, x = dmxAt(pic, lights, ranges, 10);
  assert.deepEqual([...x.slice(0, 6)], [0x40, 0x40, 0xc0, 0xc0, 255, 14]); assert.deepEqual([...x.slice(10, 16)], [0, 0, 255, 0x22, 0x11, 0x33]); assert.deepEqual(meaning(x, lights, toldBy(ranges)).get(3).colour, [0, 0, 240]);
  x[20] = 255; x[21] = 3; assert.equal(meaning(x, [light(5, 'S', 20, ['brightness', 'strobe'])], toldBy({ '5/1': [{ from: 0, to: 9, kind: 44 }] })).get(5).level, 0);
});
test('the ranges of a wheel are known without its colours', () => { const doc = { lights: [light(3, 'W', 0, ['brightness', 'wheel'])] }, setup = structuredClone(applyLights(emptySetup('p', 'P'), doc.lights, 'p')); for (const p of setup.venues.flatMap((x) => x.profiles)) for (const a of p.modes.flatMap((m) => m.cells.flatMap((c) => c.attributes))) if (a.type === 2) { a.wheel = null; a.ranges = [{ from: 1, to: 2, argb: 3, kind: 4 }]; } assert.deepEqual(rangesOf(setup, doc.lights), { '3/1': [{ from: 1, to: 2, argb: 3, kind: 4 }] }); });
test('stage: not below the floor, parts side by side, a light stands on a stand, a copy is the same thing', () => {
  const s = { id: 's', name: 's', items: [newItem('speaker', 'a', { turn: 20 }), newItem('stand', 'st', { x: 5, h: 2 })], places: { 1: { x: 0, y: 0, z: 0, turn: 0, hang: true, on: null } } };
  assert.equal(moveBy(s, ['a'], { y: -1 }).items[0].y, 0); assert.equal(new Set(partyBar().parts.map((_, i) => partOffset(partyBar(), i))).size, 4); assert.equal(moveBy(s, ['light 1'], { x: 5, y: 2 }).places[1].hang, false);
  const [, , c] = copyItems(s, ['a'], () => 'c').stage.items; assert.deepEqual({ ...c, x: 0, id: 'a' }, s.items[0]);
});
test('a risky light that follows Main keeps doing what SoundSwitch recorded', () => {
  const { lights, show, venue } = recorded(), tracks = tracksOf(lights); show.main.lanes = show.main.lanes.map((l) => (l.attr === 4 ? { ...l, keys: [{ t: 0, level: 0xffffffa0 }, { t: 60000, level: 0xffffffa0 }] } : l));
  const out = applyBlocks(show, venue, [{ id: 'main', kind: 'colour', dims: true, lamps: [] }, ...tracks], compile({ from: { venue, tracks: tracks.map((t) => t.id) }, parts: [], blocks: [{ id: 'm', track: 'main', from: 0, to: 119, move: 'original', src: { track: 'main', at: 0 } }, { id: 'a', track: 'all', from: 4, to: 8, move: 'off' }] }, tracks, 119), { positions: [], cues: [] });
  assert.equal(lookAt(out, venue, '4', 3000).level, 0); assert.equal(lookAt(out, venue, '50', 3000).level, lookAt(show, venue, '50', 3000).level);
});
test('a show with a changing tempo is not opened', () => assert.throws(() => timing({ tempo: [{ t: 0, bpm: 100 }, { t: 9, bpm: 120 }], main: { lanes: [] }, venues: [] }), /tempo changes/));
test('a program that shares the port is noticed too', async () => { const o = dgram.createSocket({ type: 'udp4', reuseAddr: true }); await new Promise((ok) => o.bind(0, ok)); const r = new Receiver({ port: o.address().port }); await r.start(); const s = r.status.state; await r.stop(); o.close(); assert.equal(s, 'busy'); });
test('a socket that opens after leaving is closed again', async () => { let ready, closed = 0; const r = new Receiver({ open: () => new Promise((ok) => { ready = ok; }) }), going = r.start(); await new Promise((ok) => setImmediate(ok)); await r.stop(); ready({ close: (ok) => { closed++; ok?.(); } }); await going; assert.equal(closed, 1); });
test('the tempo of a fast song is right', () => assert.ok(Math.abs(findBeat(madeUpSong([['intro', 8], ['drop', 32], ['break', 8]], { rate: 44100, bpm: 174 }), 44100).bpm - 174) < 0.02));
test('a quiet part without a rise is a break', () => assert.deepEqual(findParts(madeUpSong([['intro', 8], ['drop', 16], ['break', 8], ['drop', 16]]), 11025, { bpm: 126, first: 200 }).parts.map((p) => p.name), ['Intro', 'Drop', 'Break', 'Drop']));
test('a new part is found when only the chord changes', () => {
  const rate = 11025, bar = 4 * 60 / 126, x = new Float32Array(Math.ceil(rate * bar * 48)), A = [262, 330, 392], B = [294, 370, 440]; for (let i = 0; i < x.length; i++) for (const f of Math.floor(i / rate / bar / 16) === 1 ? B : A) x[i] += 0.1 * Math.sin(2 * Math.PI * f * i / rate);
  assert.deepEqual(findParts(x, rate, { bpm: 126, first: 0 }).parts.map((p) => p.from / 4), [0, 16, 32]);
});

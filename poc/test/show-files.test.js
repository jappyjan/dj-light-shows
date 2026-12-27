import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { main as addSong } from '../add-song.js';
import { startViewer } from '../artnet-viewer.js';
import { main } from '../make-show.js';
import { beatClock, checkPlan } from '../src/design.js';
import { openProject } from '../src/project.js';
import { FULL, readScript, writeScript } from '../src/script.js';
import { addToSongList, readSongList, writeSongList } from '../src/song-list.js';
import { tagSong } from '../src/tag.js';
import { venueFile } from '../vendor/ss-designer/venue-file.ts';
import { watch } from '../watch-dmx.js';

const id = (n) => `${n.toString(16).toUpperCase().padStart(8, '0')}-5D00-4000-8000-0123456789AB`;
const VENUE = id(1), PAR = id(2), SMOKE = id(3), PRESET = id(4), FIRST = id(0xa1), SECOND = id(0xa2), BARE = id(0xa3), LAMP = id(5);
const profile = (guid, name, attributes) => ({ guid, name, maker: 'Test', modes: [{ name: 'Mode', channels: attributes.length, cells: [{ name: 'Main', attributes: attributes.map(([type, n], channel) => ({ type, name: n, channel })) }] }] });

const lane = (attr, keys = [], fallback = null) => ({ attr, fallback, keys });
const row = (r) => ({ lanes: [lane(4, [], 0)], active: null, owner: 1, colours: null, positions: null, strobes: null, positionSpans: null, shapes: null, ...r });
/** A show that uses everything the format has, so that nothing of it may survive in ours. */
const busyShow = () => ({
  version: 13,
  venues: [{ guid: VENUE, rows: [
    row({ id: 10, lanes: [lane(4, [{ t: 0, level: 0 }, { t: 90000, level: FULL }], 0)], active: [{ start: 0, end: 90000 }], strobes: [{ start: 0, end: 500, from: 10, to: 90 }] }),
    row({ id: 11, positions: { presets: [{ guid: PRESET, index: 0 }], at: [{ t: 100, index: 0 }] }, positionSpans: [{ start: 100, end: 900 }] }),
    row({ id: 12, lanes: [lane(4, [{ t: 0, level: FULL }], 0)], active: [{ start: 0, end: 60000 }] }),
  ] }],
  tempo: [{ t: 158, bpm: 120 }], afterTempo: [1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  main: row({ id: 2, owner: 0, lanes: [lane(4, [{ t: 0, level: FULL }], 0), ...[2, 3, 4, 5, 6, 7].map((a) => lane(a))], shapes: [{ params: [0.5, 0.5, 0.5, 0.5], flag: 0, start: 0, end: 1000, kind: 2 }] }),
  cuePresets: [{ guid: PRESET, index: 0 }], cues: [{ t: 2500, index: 0 }], afterCues: Array(10).fill(0), ending: [255, 255, 255, 255, 7, 0, 0, 0, ...Buffer.from('Default')],
});

const listed = (s) => ({ artist: 'Someone', bpm: 120, ms: 90000, minor: 1, key: -1, grid: 1, beats: [{ first: 0.158, bpm: 120 }], ...s });

function stick(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'show-files-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  t.mock.method(console, 'log', () => {});
  const dir = path.join(root, 'stick/SoundSwitch/Party.ssproj');
  fs.mkdirSync(dir, { recursive: true });
  const put = (name, data) => fs.writeFileSync(path.join(dir, name), data);
  put('SoundSwitchVenues.bin', venueFile({ positions: [], cues: [], venues: [{ guid: VENUE, name: 'Party',
    profiles: [profile(PAR, 'PAR', [[1, 'Intensity'], [14, 'Red'], [15, 'Green'], [16, 'Blue']]), profile(SMOKE, 'Smoke', [[1, 'Intensity']]), profile(LAMP, 'Lamp', [[106, 'UV'], [82, 'Relay']])],
    fixtures: [{ row: 10, name: 'PAR left', profile: PAR, address: 0 }, { row: 11, name: 'PAR right', profile: PAR, address: 4 }, { row: 12, name: 'Smoke machine', profile: SMOKE, address: 8 }, { row: 13, name: 'UV lamp', profile: LAMP, address: 495 }] }] }));
  put('SoundSwitchTrackMap.bin', writeSongList([
    { guid: FIRST, title: 'Kitchen Disco', artist: 'Testers', file: 'C:\\a.mp3' },
    { guid: null, title: 'No ID', artist: '', file: 'x', grid: 0, beats: [] },
    { guid: SECOND, title: 'Späti', artist: 'Late Bus', file: 'F:\\b.mp3' },
    { guid: BARE, title: 'No Show Yet', artist: 'Someone', file: 'C:\\c.mp3' },
  ].map(listed)));
  for (const g of [FIRST, SECOND]) { put(`{${g}}.ssfile`, writeScript(busyShow())); put(`{${g}}.ssa`, 'analysis'); }
  put('.ssproj', '{}');
  return { root, dir, out: path.join(root, 'out') };
}
const files = (dir) => Object.fromEntries(fs.readdirSync(dir).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('hex')]));

test('a show with everything in it survives reading and writing', () => {
  const data = writeScript(busyShow()), again = readScript(data);
  assert.deepEqual(again, busyShow());
  assert.deepEqual(writeScript(again), data);
});

test('damaged or unknown files are refused', () => {
  const data = writeScript(busyShow());
  assert.throws(() => readScript(data.slice(0, -40)));
  const other = data.slice(); other[16] = 14;
  assert.throws(() => readScript(other), /version 14/);
});

test('finds the songs that have a show, and knows which lights mix colours', (t) => {
  const p = openProject(stick(t).dir);
  assert.deepEqual(p.songs.map((s) => [s.title, s.hasShow, s.guid]), [['Kitchen Disco', true, FIRST], ['No ID', false, null], ['Späti', true, SECOND], ['No Show Yet', false, BARE]]);
  assert.deepEqual([...p.lights.values()].map((l) => [l.name, l.colour]), [['PAR left', true], ['PAR right', true], ['Smoke machine', false], ['UV lamp', false]]);
});

test('changes one file in a copy, and nothing in the original', (t) => {
  const s = stick(t), before = files(s.dir);
  const { out, file } = main([path.join(s.root, 'stick'), '--song', 'späti', '--out', s.out]);
  assert.deepEqual(files(s.dir), before);
  const after = files(out);
  assert.equal(file, `{${SECOND}}.ssfile`);
  assert.deepEqual(Object.keys(after).filter((n) => after[n] !== before[n]), [file]);
  assert.deepEqual(Object.keys(after), Object.keys(before));
});

test('the show hits the beat, and the smoke machine stays off', (t) => {
  const s = stick(t);
  const { out, file } = main([s.dir, '--song', 'kitchen', '--out', s.out]);
  const show = readScript(fs.readFileSync(path.join(out, file))), [left, right, smoke] = show.venues[0].rows;
  const hits = left.lanes[0].keys.filter((k) => k.level === FULL).slice(0, 3).map((k) => k.t);
  assert.deepEqual(hits, [158, 658, 1158]); // 120 BPM, first beat at 158 ms
  assert.deepEqual(left.colours[0], { start: 158, end: 16158, from: 0xffff0000, fromExtra: 0, to: 0xffff0000, toExtra: 0 });
  const chase = (r) => r.lanes[0].keys.filter((k) => k.level === FULL && k.t >= 32158 && k.t < 34158).map((k) => k.t);
  assert.deepEqual([chase(left), chase(right)], [[32158, 33158], [32658, 33658]]);
  for (const r of [smoke, show.main]) assert.ok(r.lanes.every((l) => l.keys.every((k) => k.level === 0)));
  assert.deepEqual(smoke.active, [{ start: 0, end: 90000 }]);
  for (const r of [left, right, smoke, show.main]) {
    assert.deepEqual([r.strobes, r.shapes, r.positionSpans, r.positions?.at].map((x) => x?.length ?? 0), [0, 0, 0, 0]);
    for (const l of r.lanes) assert.ok(l.keys.every((k, i) => i === 0 || k.t > l.keys[i - 1].t), 'points are in order');
  }
});

test('follows songs whose tempo changes', () => {
  const at = beatClock([{ t: 200, bpm: 100 }, { t: 24200, bpm: 120 }]);
  assert.deepEqual([at(0), at(1), at(40), at(41)], [200, 800, 24200, 24700]);
});

test('says what is wrong instead of writing something', (t) => {
  const s = stick(t), go = (...a) => () => main([s.dir, '--out', s.out, ...a]);
  assert.throws(go('--song', 'no show'), /No song with a show/);
  assert.throws(go('--song', 'e'), /More than one/);
  assert.throws(go('--song', 'kitchen', '--also', 'laser'), /No light is called/);
  assert.throws(() => main([s.dir, '--song', 'kitchen', '--out', path.join(s.root, 'stick')]), /cannot go into the original/);
  go('--song', 'kitchen')();
  assert.throws(go('--song', 'kitchen'), /already exists/);
  assert.throws(() => checkPlan({ parts: [{ bars: [1, 8], colours: ['red'], move: 'on' }, { bars: [8, 9], colours: ['red'], move: 'on' }] }), /already used/);
  assert.throws(() => checkPlan({ parts: [{ bars: [1, 8], colours: ['mauve'], move: 'on' }] }), /colours/);
});

test('adds the ID to a song that has tags already', () => {
  const sound = Buffer.from([0xff, 0xfb, 1, 2, 3]), first = tagSong(sound, id(1), { title: 'A', artist: 'B' });
  const plain = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 23]), Buffer.from('TIT2'), Buffer.from([0, 0, 0, 3, 0, 0, 0, 72, 105]), Buffer.alloc(10), sound]);
  const second = tagSong(plain, id(1), {});
  assert.throws(() => tagSong(first, id(1), {}), /already has/);
  for (const x of [first, second]) assert.deepEqual(x.subarray(-5), sound);
  assert.ok(second.includes('Hi') && second.includes(Buffer.from(`{${id(1)}}`, 'utf16le')));
});

test('the viewer reads a channel from Art-Net and answers a sender that looks for it', async (t) => {
  const got = [], viewer = await watch({ channel: 496, port: 0, onValue: (v) => got.push(v) }), sender = dgram.createSocket('udp4');
  t.after(() => { viewer.close(); sender.close(); });
  const head = (code) => { const b = Buffer.alloc(18); b.write('Art-Net\0', 'latin1'); b.writeUInt16LE(code, 8); return b; }, frame = Buffer.concat([head(0x5000), Buffer.alloc(512)]);
  frame.writeUInt16BE(512, 16); frame[18 + 495] = 191;
  const answer = once(sender, 'message'), send = (b) => new Promise((ok) => sender.send(b, viewer.address().port, '127.0.0.1', ok));
  await send(frame); await send(Buffer.from('noise')); await send(head(0x2000));
  assert.equal((await answer)[0].readUInt16LE(8), 0x2100);
  assert.deepEqual(got, [191]);
});

test('the live view keeps universes and senders apart, and says when the signal or the port is gone', async (t) => {
  const view = await startViewer({ artnetPort: 0, webPort: 0, lostAfter: 150 }), sender = dgram.createSocket('udp4');
  t.after(() => { view.close(); sender.close(); });
  const port = view.artnetPort(), send = (universe, ...values) => {
    const b = Buffer.alloc(18 + values.length); b.write('Art-Net\0', 'latin1'); b.writeUInt16LE(0x5000, 8); b.writeUInt16LE(universe, 14); b.writeUInt16BE(values.length, 16); b.set(values, 18);
    return new Promise((ok) => sender.send(b, port, '127.0.0.1', ok));
  };
  assert.deepEqual([view.state().port, view.state().sources], ['open', []]);
  await send(1, 9, 8); await send(0, 1, 2); await send(0, 255, 3);
  for (let i = 0; i < 50 && (view.state().sources[0]?.packets ?? 0) < 2; i++) await new Promise((ok) => setTimeout(ok, 5));
  const { sources } = view.state();
  assert.deepEqual(sources.map((s) => [s.universe, s.from, s.packets, [...Buffer.from(s.values, 'base64')], s.live]), [[0, '127.0.0.1', 2, [255, 3], true], [1, '127.0.0.1', 1, [9, 8], true]]);
  await new Promise((ok) => setTimeout(ok, 200));
  assert.ok(view.state().sources.every((s) => !s.live && s.perSecond === 0));
  const second = await startViewer({ artnetPort: port, webPort: 0 });
  t.after(() => second.close());
  assert.equal(second.state().port, 'busy');
  const page = await fetch(second.url);
  assert.match(await page.text(), /Art-Net/);
});

test('the song list survives reading and writing, and is refused when damaged', () => {
  const songs = [{ guid: FIRST, title: 'A', artist: '', file: 'a.mp3' }, { guid: null, title: 'B', beats: [], file: '' }].map(listed), data = writeSongList(songs);
  assert.deepEqual(readSongList(data), songs);
  assert.deepEqual(readSongList(addToSongList(data, listed({ guid: SECOND, title: 'C', file: 'c' }))).map((s) => s.title), ['A', 'B', 'C']);
  assert.throws(() => addToSongList(data, songs[0]), /already/);
  assert.throws(() => readSongList(data.subarray(0, -4)));
});

test('adds a song that moves the UV lamp only, and leaves the stick alone', (t) => {
  const s = stick(t), song = path.join(s.root, 'song.mp3'), before = files(s.dir);
  fs.writeFileSync(song, Buffer.concat([Buffer.from([0xff, 0xfb, 0xd0, 0x44]), Buffer.alloc(3000, 7)]));
  const go = (light, out = s.out) => addSong([path.join(s.root, 'stick'), song, '--light', light, '--plan', path.join(import.meta.dirname, '../plans/uv.json'), '--bpm', '120', '--first', '100', '--ms', '40000', '--title', 'New', '--out', out]);
  assert.throws(() => go('PAR'), /not every chosen light has it/);
  assert.throws(() => go('laser'), /No light is called/);
  const { project, guid, out } = go('uv');
  assert.deepEqual(fs.readFileSync(path.join(out, 'New.mp3')).subarray(-3004), fs.readFileSync(song));
  assert.deepEqual(files(s.dir), before);
  assert.deepEqual(fs.readdirSync(project).sort(), ['SoundSwitchTrackMap.bin', `{${guid}}.ssfile`].sort());
  assert.deepEqual(readSongList(fs.readFileSync(path.join(project, 'SoundSwitchTrackMap.bin'))).at(-1).guid, guid);
  const show = readScript(fs.readFileSync(path.join(project, `{${guid}}.ssfile`))), lamp = show.venues[0].rows.find((r) => r.id === 13);
  assert.ok(lamp.colours.length && lamp.colours.every((c) => c.from === 0 && c.fromExtra === 0xff00 && c.toExtra === 0xff00));
  for (const r of show.venues[0].rows) for (const section of ['active', 'colours', 'strobes', 'positionSpans', 'shapes']) assert.ok(Array.isArray(r[section]), `${section} is there, as in SoundSwitch's files`);
  // The lamp cannot dim: 2 seconds per bar from 0.1 s, 2 bars on, 2 off, 1 on, 1 off, then a beat on and a beat off.
  const { keys } = lamp.lanes[0];
  assert.ok(keys.every((k, i) => (k.level === 0 || k.level === FULL) && (!i || k.level === keys[i - 1].level || k.t - keys[i - 1].t === 1)), 'only on or off, with nothing in between');
  assert.deepEqual(keys.filter((k, i) => i && k.level !== keys[i - 1].level).slice(0, 9).map((k) => k.t), [100, 4100, 8100, 10100, 12100, 12600, 13100, 13600, 14100]);
  for (const r of [show.main, ...show.venues[0].rows.filter((x) => x !== lamp)]) assert.ok(r.lanes.every((l) => l.keys.every((k) => k.level === 0)));
});

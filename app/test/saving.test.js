// Opening a location, saving into it and going back. Made-up data only, except the last test: it uses a copy of a real project where the
// variable DJ_LOCAL says where one is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { giveSongId, readSongList, writeSongList } from '../../poc/src/song-list.js';
import { forStick, readTags } from '../core/mp3.js';
import { copyFolder, exportTo, newProject, openBase, openShow } from '../core/project.js';
import { findAgain, lookAt, newPlace, openPlace, ownForCopy, savePlace } from '../core/location.js';
import { canUndo, follow } from '../core/changes.js';
import { backups, freshName, repairAll, splitTag } from '../core/saving.js';
import { defaultStage, onStage } from '../core/stage.js';
import { demoLights, demoProject, light } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-saving-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const everything = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]).sort(([a], [b]) => (a < b ? -1 : 1)));
const differing = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => a[n] !== b[n]).sort();
const noise = (seed, size = 4000) => { const b = Buffer.alloc(size, seed); b.writeUInt32BE(0xfffb9000, 0); return b; };
const mp3 = (file, seed) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, noise(seed)); return file; };
const sound = (file) => { const d = fs.readFileSync(file); return d.subarray(splitTag(d)).toString('base64'); };

/** A stick with a project on it, a place for the app's own things, and what a person needs to work with both. */
let n = 0;
const names = ['One', 'Two', 'Three'], model = path.join(work, 'model');
demoProject(path.join(model, 'stick'), names.map((title, i) => ({ mp3: mp3(path.join(model, 'music', `${title}.mp3`), i + 1), title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 })));
function setting({ io } = {}) {
  const dir = path.join(work, String(++n)), stick = path.join(dir, 'stick'), home = path.join(dir, 'mac'), originals = new Map();
  fs.cpSync(model, dir, { recursive: true });
  const s = { dir, stick, home, project: path.join(stick, 'SoundSwitch', 'Village Hall.ssproj'), store: (key) => backups(path.join(home, 'backups', key), stick, io), originalFile: (from) => originals.get(from.hash) };
  s.keep = (data, hash) => originals.set(hash, data);
  s.open = (dir = s.project) => { const r = openPlace(dir, stick); s.at = r; return r; };
  s.save = (doc, more = {}) => { const r = savePlace({ doc, dir: s.at.base.dir, location: stick, seen: s.at.seen, before: s.at.base, originalFile: s.originalFile, store: s.store, ...more }); Object.assign(s.at, { base: r.base, seen: r.seen, key: r.key }); return r; };
  return s;
}
/** A song of the location with a new show, as the window makes it. */
const withShow = (doc, song, blocks = [{ id: 'x', track: '4', from: 0, to: 8, move: 'on', colours: ['red'] }]) => ({ ...doc, songs: [...doc.songs, song], shows: [...doc.shows, { id: `show ${song.guid}`, name: song.title, song: song.guid, blocks }] });
const LOOSE = { guid: forStick(noise(9), {}).guid, title: 'Loose', artist: 'Someone', bpm: 120, first: 50, ms: 30000 };

const called = (l, name) => ({ ...l, name, parts: l.parts.map((p) => ({ ...p, name })) });

test('finds the project and its location, whatever was chosen', () => {
  const s = setting(), want = { location: s.stick, projects: [{ dir: s.project, name: 'Village Hall' }] };
  for (const chosen of [s.stick, path.dirname(s.project), s.project]) assert.deepEqual(lookAt(chosen), want);
  const alone = path.join(s.dir, 'other', 'Garden.ssproj');
  fs.cpSync(s.project, alone, { recursive: true });
  assert.deepEqual(lookAt(alone), { location: path.dirname(alone), projects: [{ dir: alone, name: 'Garden' }] });
  fs.cpSync(s.project, path.join(s.stick, 'SoundSwitch', 'Garden.ssproj'), { recursive: true });
  assert.deepEqual(lookAt(s.stick).projects.map((p) => p.name).sort(), ['Garden', 'Village Hall']);
  assert.deepEqual(lookAt(path.join(s.dir, 'music')).projects, []);
  assert.throws(() => lookAt(path.join(s.dir, 'nowhere')), { code: 'missing' });
});

test('saving without a change writes nothing at all', () => {
  const s = setting(), before = everything(s.stick), { doc } = s.open(), r = s.save(doc);
  assert.equal(r.unchanged, true);
  assert.deepEqual(everything(s.stick), before);
  assert.ok(!fs.existsSync(s.home));
});

test('one new light changes only the light setup', () => {
  const s = setting(), before = everything(s.stick), { doc } = s.open();
  s.save({ ...doc, lights: [...doc.lights, light(20, 'New lamp', 60, ['brightness'])], nextId: 21 });
  assert.deepEqual(differing(before, everything(s.stick)), ['SoundSwitch/Village Hall.ssproj/SoundSwitchVenues.bin']);
});

test('a song in the location gets the ID, its sound and everything else stay the same', () => {
  const s = setting(), file = mp3(path.join(s.stick, 'Music', 'Loose.mp3'), 9), was = sound(file), before = everything(s.stick), { doc } = s.open();
  const r = s.save(withShow(doc, { ...LOOSE, mp3: file }));
  assert.deepEqual(differing(before, everything(s.stick)), ['Music/Loose.mp3', 'SoundSwitch/Village Hall.djlights/project.json', 'SoundSwitch/Village Hall.ssproj/SoundSwitchTrackMap.bin', `SoundSwitch/Village Hall.ssproj/{${LOOSE.guid}}.ssfile`].sort());
  assert.equal(sound(file), was);
  assert.equal(readTags(fs.readFileSync(file)).id, LOOSE.guid);
  assert.equal(r.mp3s[LOOSE.guid], file);
  assert.deepEqual(r.base.songs.at(-1).guid, LOOSE.guid);
  // The same again: nothing more to write.
  assert.equal(s.save({ ...withShow(doc, { ...LOOSE, mp3: file }) }).unchanged, true);
  // Back again, with the old tags.
  const [b] = s.store(r.key).list();
  assert.equal(b.first, true);
  s.store(r.key).restore(b.id);
  assert.deepEqual(everything(s.stick), before);
  assert.equal(s.store(r.key).list().length, 2);
});

test('a song from somewhere else is copied, and the original is not touched', () => {
  const s = setting(), file = mp3(path.join(s.dir, 'music', 'Loose.mp3'), 9), before = everything(path.join(s.dir, 'music')), { doc } = s.open(), r = s.save(withShow(doc, { ...LOOSE, mp3: file }));
  assert.deepEqual(everything(path.join(s.dir, 'music')), before);
  assert.equal(r.mp3s[LOOSE.guid], path.join(s.stick, 'Loose.mp3'));
  assert.equal(sound(path.join(s.stick, 'Loose.mp3')), sound(file));
});

test('a song of the list without an ID gets one there, and no other entry changes', () => {
  const s = setting(), list = path.join(s.project, 'SoundSwitchTrackMap.bin'), entry = { guid: null, title: 'Plain', artist: 'Nobody', file: '/Users/dj/Plain.mp3', bpm: 120, ms: 60000, minor: 0, key: -1, grid: 1, beats: [{ first: 0.1, bpm: 120 }] };
  const songs = readSongList(fs.readFileSync(list));
  fs.writeFileSync(list, writeSongList([...songs, entry, { ...entry, title: 'Plain two', file: '/Users/dj/Plain two.mp3' }]));
  const old = fs.readFileSync(list), file = mp3(path.join(s.stick, 'Plain.mp3'), 7), { doc } = s.open(), song = { ...LOOSE, title: 'Plain', artist: 'Nobody', mp3: file, entry: { title: 'Plain', artist: 'Nobody', file: '/Users/dj/Plain.mp3' } };
  s.save(withShow(doc, song));
  const now = readSongList(fs.readFileSync(list));
  assert.equal(now.length, songs.length + 2);
  assert.deepEqual(now.map((x) => x.guid), [...songs.map((x) => x.guid), LOOSE.guid, null]);
  assert.ok(fs.readFileSync(list).equals(giveSongId(old, song.entry, LOOSE.guid)));
});

test('stages, parts and looks are there again without the folder of the app', () => {
  const s = setting(), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open();
  let next = withShow(doc, { ...LOOSE, mp3: file }, [{ id: 'b1', track: 'all', from: 4, to: 6, move: 'pulse', every: 1, colours: ['blue'] }]);
  next.shows[0].parts = [{ id: 'p1', name: 'Intro', from: 0, to: 32, look: 'chill', own: {} }, { id: 'p2', name: 'Drop', from: 32, to: 60, look: 'drop', own: { 7: { move: 'on' } } }];
  next = { ...next, stages: [defaultStage(doc.lights)] };
  s.save(next);
  const again = s.open();
  assert.deepEqual(again.doc.stages, next.stages);
  assert.deepEqual(again.doc.shows, next.shows);
  assert.equal(again.doc.songs[0].mp3, file);
  assert.equal(s.save(again.doc).unchanged, true);
  // Also when the project has another name now. Its own folder is found by the ID.
  const moved = path.join(path.dirname(s.project), 'Hall.ssproj');
  fs.renameSync(s.project, moved);
  assert.deepEqual(s.open(moved).doc.stages, next.stages);
  s.save({ ...s.at.doc, lights: s.at.doc.lights.map((l) => (l.id === 4 ? called(l, 'Bar') : l)) });
  assert.deepEqual(fs.readdirSync(path.dirname(moved)).sort(), ['Hall.djlights', 'Hall.ssproj']);
});

test('an edited SoundSwitch show opens again as it was edited, and as it is in the file when someone else changed it', () => {
  const s = setting(), { doc, base } = s.open(), three = base.songs.find((x) => x.title === 'Three').guid, { data, show } = openShow(doc, base, three), file = path.join(s.project, `{${three}}.ssfile`), was = fs.readFileSync(file);
  s.keep(data, show.from.hash);
  const edited = { ...show, blocks: [...show.blocks, { id: 'n', track: '5', from: 2, to: 4, move: 'on', colours: ['green'] }] };
  s.save({ ...doc, shows: [edited] });
  assert.ok(!fs.readFileSync(file).equals(was));
  assert.ok(fs.readFileSync(path.join(path.dirname(s.project), 'Village Hall.djlights', 'originals', `${show.from.hash}.ssfile`)).equals(was));
  assert.deepEqual(s.open().doc.shows, [edited]);
  fs.writeFileSync(file, was);
  const other = s.open();
  assert.equal(other.doc.shows[0].song, null);
  assert.equal(other.doc.shows[0].was, three);
  assert.equal(other.notes.length, 1);
  assert.deepEqual(other.doc.shows[0].blocks, edited.blocks);
});

test('a removed show is gone from the project, and comes back from the backup', () => {
  const s = setting(), before = everything(s.stick), { doc, base } = s.open(), one = base.songs.find((x) => x.title === 'One').guid, r = s.save({ ...doc, removed: [one] });
  assert.deepEqual(differing(before, everything(s.stick)), [`SoundSwitch/Village Hall.ssproj/{${one}}.ssfile`]);
  s.store(r.key).restore(r.backup);
  assert.deepEqual(everything(s.stick), before);
});

const stop = (code) => Object.assign(new Error(code), { code });
test('when a save fails at any moment, everything is as it was', () => {
  for (const moment of ['write', 'place', 'check']) for (const nth of [1, 2, 3]) {
    let count = 0;
    const s = setting({ io: { step: (name) => { if (name === moment && ++count === nth) throw stop('EIO'); } } }), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), before = everything(s.stick), { doc } = s.open();
    assert.throws(() => s.save(withShow(doc, { ...LOOSE, mp3: file })), { code: 'disk' });
    assert.deepEqual(everything(s.stick), before, `${moment} ${nth}`);
  }
  const half = setting({ io: { write: (f, d) => { fs.writeSync(f, d.subarray(0, 100)); throw stop('ENOSPC'); } } }), before = everything(half.stick);
  assert.throws(() => half.save({ ...half.open().doc, lights: demoLights().slice(1) }), { code: 'full' });
  assert.deepEqual(everything(half.stick), before);
});

test('a stick that is pulled out while saving is put right when it is back', () => {
  for (const moment of ['place', 'check']) {
    let count = 0, s;
    const gone = () => `${s.stick} is away`, io = { step: (name) => { if (name === moment && ++count === 2) { fs.renameSync(s.stick, gone()); throw stop('EIO'); } } };
    s = setting({ io });
    const file = mp3(path.join(s.stick, 'Loose.mp3'), 9), before = everything(s.stick), { doc, key } = s.open(), next = withShow(doc, { ...LOOSE, mp3: file });
    assert.throws(() => s.save(next), { code: 'missing' });
    assert.throws(() => s.save(next), { code: 'missing' });
    fs.renameSync(gone(), s.stick);
    assert.ok(s.store(key).repair());
    if (moment === 'place') { assert.deepEqual(everything(s.stick), before); s.open(); s.save(next); }
    assert.equal(s.store(key).repair(), null);
    assert.deepEqual(Object.keys(everything(s.stick)).filter((x) => x.includes('djlights-new')), []);
    assert.equal(s.open().doc.shows.length, 1);
  }
});

test('a folder that a pulled stick leaves behind is not taken for the stick', () => {
  let count = 0, s;
  s = setting({ io: { step: (name) => { if (name === 'place' && ++count === 2) { fs.renameSync(s.stick, `${s.stick} is away`); fs.mkdirSync(s.stick); throw stop('EIO'); } } } });
  const before = everything(s.stick), { doc } = s.open(), all = path.join(s.home, 'backups');
  assert.throws(() => s.save(withShow(doc, { ...LOOSE, mp3: mp3(path.join(s.stick, 'Loose.mp3'), 9) })));
  assert.deepEqual(everything(s.stick), {}, 'nothing is written into what was left behind');
  assert.equal(repairAll(all, s.stick), null);
  fs.rmdirSync(s.stick); fs.renameSync(`${s.stick} is away`, s.stick);
  assert.equal(repairAll(all, s.stick), 'back');
  assert.deepEqual(Object.fromEntries(Object.entries(everything(s.stick)).filter(([n]) => n !== 'Loose.mp3')), before);
});

test('a cut off save is taken back before the next one, never after it', () => {
  let away = false, s;
  s = setting({ io: { step: (name) => { if (away && name === 'place') { fs.renameSync(s.stick, `${s.stick} is away`); throw stop('EIO'); } } } });
  const { doc } = s.open(), all = path.join(s.home, 'backups'), named = (name) => ({ ...doc, lights: doc.lights.map((l, i) => (i ? l : called(l, name))) });
  away = true; assert.throws(() => s.save(named('First')), { code: 'missing' });
  away = false; assert.equal(repairAll(all, s.stick), null, 'nothing can be done while it is away');
  fs.renameSync(`${s.stick} is away`, s.stick);
  assert.equal(repairAll(all, s.stick), 'back');
  s.save(named('Second'));
  const after = everything(s.stick);
  assert.equal(repairAll(all, s.stick), null); assert.deepEqual(everything(s.stick), after); assert.equal(s.open().doc.lights[0].name, 'Second');
});

test('a cut off first save leaves nothing behind that is in the way', () => {
  const dir = path.join(work, 'cut'), place = path.join(dir, 'stick'), home = path.join(dir, 'mac'); fs.mkdirSync(place, { recursive: true });
  const doc = { ...newProject('My room'), lights: demoLights(), nextId: 9 }, target = newPlace(place, 'My room');
  // The app is gone in the middle: even taking it back does not happen.
  let n = 0; assert.throws(() => savePlace({ doc, dir: target, location: place, seen: null, store: (key) => { const b = backups(path.join(home, key), place, { step: (name) => { if (name === 'place' && ++n === 3) { fs.renameSync(place, `${place} away`); throw stop('EIO'); } } }); return b; } }));
  fs.renameSync(`${place} away`, place);
  assert.throws(() => newPlace(place, 'My room'), { code: 'exists' });
  repairAll(home, place);
  assert.deepEqual(everything(place), {}); assert.equal(newPlace(place, 'My room'), target);
});

test('a damaged file of the app is not in the way of the project', () => {
  const s = setting(), { doc } = s.open(), own = path.join(path.dirname(s.project), 'Village Hall.djlights', 'project.json');
  s.save({ ...doc, stages: [defaultStage(doc.lights)] });
  for (const bad of ['{"format": 1, "doc"', '{}', 'null']) {
    fs.writeFileSync(own, bad);
    const r = s.open(); assert.equal(r.doc.lights.length, doc.lights.length); assert.match(r.notes[0], /damaged/);
    s.save({ ...r.doc, stages: [defaultStage(doc.lights)] }); assert.equal(s.open().doc.stages.length, 1);
  }
  fs.writeFileSync(own, '{"format": 99}'); assert.throws(() => s.open(), /newer version/);
  fs.rmSync(path.join(s.project, 'SoundSwitchVenues.bin')); assert.throws(() => s.open(), /damaged or not complete/);
});

test('long names work, also when they are cut after a space', () => {
  const place = path.join(work, 'long'), name = `${'x'.repeat(99)} and more`, dir = newPlace(place, name); fs.mkdirSync(place);
  assert.equal(path.basename(dir), `${'x'.repeat(99)}.ssproj`);
  const r = savePlace({ doc: { ...newProject(name), lights: demoLights(), nextId: 9 }, dir, location: place, seen: null, store: () => backups(path.join(work, 'long mac'), place) });
  assert.equal(r.base.dir, dir); assert.deepEqual(fs.readdirSync(path.join(place, 'SoundSwitch')), [path.basename(dir)]);
});

test('going back to the SoundSwitch show after a save writes the first one again', () => {
  const s = setting(), { doc, base } = s.open(), three = base.songs.find((x) => x.title === 'Three').guid, { data, show } = openShow(doc, base, three), file = path.join(s.project, `{${three}}.ssfile`), was = fs.readFileSync(file);
  s.keep(data, show.from.hash);
  s.save({ ...doc, shows: [{ ...show, blocks: [...show.blocks, { id: 'n', track: '5', from: 2, to: 4, move: 'on', colours: ['green'] }] }] });
  assert.ok(!fs.readFileSync(file).equals(was));
  s.save({ ...doc, shows: [show] });
  assert.ok(fs.readFileSync(file).equals(was));
});

test('a place that cannot be written to says so', () => {
  const s = setting(), { doc } = s.open(), before = everything(s.stick);
  fs.chmodSync(s.project, 0o555);
  try { assert.throws(() => s.save({ ...doc, lights: doc.lights.slice(1) }), { code: 'readonly' }); } finally { fs.chmodSync(s.project, 0o755); }
  assert.deepEqual(everything(s.stick), before);
});

test('what someone else changed is never replaced without asking', () => {
  const s = setting(), { doc } = s.open(), one = light(30, 'Theirs', 60, ['brightness']), two = light(31, 'Mine', 61, ['brightness']), other = openPlace(s.project, s.stick);
  savePlace({ doc: { ...other.doc, lights: [...other.doc.lights, one] }, dir: s.project, location: s.stick, seen: other.seen, before: other.base, store: () => backups(path.join(s.dir, 'elsewhere'), s.stick) });
  const theirs = everything(s.stick), mine = { ...doc, lights: [...doc.lights, two] };
  assert.throws(() => s.save(mine), { code: 'outside' });
  assert.deepEqual(everything(s.stick), theirs);
  const r = s.save(mine, { force: true });
  assert.deepEqual(s.open().doc.lights.map((l) => l.name).filter((x) => ['Mine', 'Theirs'].includes(x)), ['Mine']);
  s.store(r.key).restore(r.backup);
  assert.deepEqual(everything(s.stick), theirs);
});

test('the first backup stays forever, with the latest 20', () => {
  const s = setting(), before = everything(s.stick), { doc } = s.open();
  let key;
  for (let i = 0; i < 26; i++) key = s.save({ ...doc, lights: doc.lights.map((l) => (l.id === 4 ? called(l, `Bar ${i}`) : l)) }).key;
  const list = s.store(key).list();
  assert.equal(list.length, 21);
  assert.equal(list.at(-1).first, true);
  s.store(key).restore(list[3].id);
  assert.equal(s.open().doc.lights.find((l) => l.id === 4).name, 'Bar 21');
  s.store(key).restore(list.at(-1).id);
  assert.deepEqual(everything(s.stick), before);
});

test('a project from nothing is saved, opened and saved under another name', () => {
  const dir = path.join(work, 'fresh'), first = path.join(dir, 'a'), second = path.join(dir, 'b'), store = (where) => (key) => backups(path.join(dir, 'mac', key), where);
  for (const d of [first, second]) fs.mkdirSync(d, { recursive: true });
  const file = mp3(path.join(dir, 'music', 'Loose.mp3'), 9), doc = withShow({ ...newProject('My room'), lights: demoLights(), nextId: 9 }, { ...LOOSE, mp3: file }), target = newPlace(first, 'My room');
  assert.equal(target, path.join(first, 'SoundSwitch', 'My room.ssproj'));
  const r = savePlace({ doc, dir: target, location: first, seen: null, store: store(first) }), a = openPlace(target, first);
  assert.equal(a.key, r.key);
  assert.deepEqual(a.doc.shows, doc.shows);
  assert.deepEqual(a.doc.lights, doc.lights);
  assert.throws(() => newPlace(first, 'My room'), { code: 'exists' });
  assert.deepEqual(savePlace({ doc: a.doc, dir: target, location: first, seen: a.seen, before: a.base, store: store(first) }).written, []);
  assert.equal(Object.keys(everything(first)).filter((x) => x.includes('SSAutoLoop')).length, 128);
});

test('an empty project can be saved too, and its lights come later', () => {
  const dir = path.join(work, 'empty'), home = path.join(dir, 'mac'), store = (key) => backups(path.join(home, key), dir);
  fs.mkdirSync(dir, { recursive: true });
  const target = newPlace(dir, 'Empty');
  savePlace({ doc: newProject('Empty'), dir: target, location: dir, seen: null, store });
  const a = openPlace(target, dir);
  assert.deepEqual(a.doc.lights, []);
  savePlace({ doc: { ...a.doc, lights: demoLights(), nextId: 9 }, dir: target, location: dir, seen: a.seen, before: a.base, store });
  assert.deepEqual(openPlace(target, dir).doc.lights, demoLights());
});

test('a copy is complete and can be opened and changed', () => {
  const s = setting(), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open(), next = { ...withShow(doc, { ...LOOSE, mp3: file }), stages: [defaultStage(doc.lights)] };
  s.save(next);
  const out = path.join(s.dir, 'copy');
  exportTo({ ...next, base: s.project }, out, s.originalFile, ownForCopy(next, s.at.base, s.originalFile));
  const copy = openPlace(path.join(out, 'SoundSwitch', 'Village Hall.ssproj'), out);
  assert.deepEqual(copy.notes, []);
  assert.deepEqual(copy.doc.stages, next.stages);
  assert.deepEqual(copy.doc.shows, next.shows);
});

// --- Saves that were cut off ------------------------------------------------------------------------------------------------------

/** A setting whose save is cut off at the file `at`, so that nothing can be put right: the stick is pulled. Plug it in again with `back`. */
function pulled(at, before = () => {}) {
  let s, on = true;
  s = setting({ io: { step: (name, file) => { if (on && name === 'place' && at.test(file)) { on = false; before(s, file); fs.renameSync(s.stick, `${s.stick} away`); throw stop('EIO'); } } } });
  s.home = path.join(s.home, 'backups'); s.back = () => fs.renameSync(`${s.stick} away`, s.stick);
  return s;
}
const named = (doc, name) => ({ ...doc, lights: doc.lights.map((l, i) => (i ? l : called(l, name))) });

test('a second stick with the same name and project is left alone, and the right one is put right later', () => {
  const s = pulled(/TrackMap/), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), before = everything(s.stick), { doc } = s.open();
  assert.throws(() => s.save(withShow(doc, { ...LOOSE, mp3: file })), { cut: true });
  fs.cpSync(path.join(model, 'stick'), s.stick, { recursive: true });
  const twin = everything(s.stick);
  assert.equal(repairAll(s.home, s.stick), null); assert.deepEqual(everything(s.stick), twin);
  // The first one can come back under another name too.
  const moved = `${s.stick} 1`; fs.renameSync(`${s.stick} away`, moved);
  assert.equal(repairAll(s.home, moved), 'back'); assert.deepEqual(everything(moved), before); assert.equal(repairAll(s.home, moved), null);
});

test('work that somebody did after a cut off save stays, and the backup from before is there', () => {
  const s = pulled(/TrackMap/), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open(), venues = path.join(s.project, 'SoundSwitchVenues.bin'), first = fs.readFileSync(venues);
  assert.throws(() => s.save(withShow(named(doc, 'New name'), { ...LOOSE, mp3: file })));
  s.back(); fs.writeFileSync(venues, 'made by SoundSwitch later');
  assert.equal(repairAll(s.home, s.stick), 'left'); assert.equal(fs.readFileSync(venues, 'utf8'), 'made by SoundSwitch later');
  assert.deepEqual(Object.keys(everything(s.stick)).filter((n) => n.includes('djlights-')), [], 'nothing is left over'); assert.equal(repairAll(s.home, s.stick), null);
  const b = s.store(s.at.key); b.restore(b.list()[0].id); assert.ok(fs.readFileSync(venues).equals(first));
});

test('a song that was between two names when the stick was pulled gets its sound back', () => {
  // Some sticks take the old file away first.
  const s = pulled(/Loose\.mp3$/, (x, f) => fs.rmSync(path.join(x.stick, f))), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), before = everything(s.stick), { doc } = s.open();
  assert.throws(() => s.save(withShow(doc, { ...LOOSE, mp3: file }))); s.back(); assert.ok(!fs.existsSync(file));
  assert.equal(repairAll(s.home, s.stick), 'back'); assert.deepEqual(everything(s.stick), before);
});

test('a locked stick and one from another Mac can still be opened after a cut off save', () => {
  const s = pulled(/Venues/), { doc } = s.open();
  assert.throws(() => s.save(named(doc, 'New name'))); s.back();
  assert.equal(repairAll(path.join(s.dir, 'another mac'), s.stick), 'elsewhere');
  fs.chmodSync(s.stick, 0o555); fs.chmodSync(s.project, 0o555);
  try { assert.equal(repairAll(s.home, s.stick), 'locked'); assert.equal(s.open().doc.lights.length, doc.lights.length); } finally { fs.chmodSync(s.stick, 0o755); fs.chmodSync(s.project, 0o755); }
  assert.equal(repairAll(s.home, s.stick), 'back');
});

test('what the app wrote itself is not a change by another program', () => {
  // The app stopped after the save and before it could remember what the files are now.
  const s = setting(), { doc, seen } = s.open(); s.save({ ...named(doc, 'One'), stages: [defaultStage(doc.lights)] });
  s.at.seen = seen; s.save({ ...named(doc, 'Two'), stages: [defaultStage(doc.lights)] });
  assert.equal(s.open().doc.lights[0].name, 'Two');
});

test('a project that changes while it is saved is not written over', () => {
  let s; s = setting({ io: { step: (name, file) => { if (name === 'place' && /Venues/.test(file)) fs.writeFileSync(path.join(s.stick, file), 'theirs'); } } });
  const { doc } = s.open(); assert.throws(() => s.save(named(doc, 'New name')), { code: 'outside' });
  assert.equal(fs.readFileSync(path.join(s.project, 'SoundSwitchVenues.bin'), 'utf8'), 'theirs');
});

// --- Files and names ----------------------------------------------------------------------------------------------------------------

test('a stick with prepared files cannot lead the app out of the location', () => {
  const s = setting(), out = mp3(path.join(s.dir, 'private.mp3'), 5), { doc } = s.open(); s.save({ ...doc, stages: [defaultStage(doc.lights)] });
  const file = path.join(path.dirname(s.project), 'Village Hall.djlights', 'project.json'), own = JSON.parse(fs.readFileSync(file)), other = '22222222-2222-4222-8222-222222222222', show = { id: 'x', name: 'x', blocks: [] };
  own.doc.songs = [{ ...LOOSE, file: '../private.mp3' }, { ...LOOSE, guid: other, mp3: out }, { ...LOOSE, guid: '../../x', file: 'a.mp3' }, { ...LOOSE, guid: other.replaceAll('2', '3'), file: 'SoundSwitch/secret.txt' }];
  own.doc.shows = [{ ...show, song: '../../../x' }, { ...show, song: LOOSE.guid, from: { guid: LOOSE.guid, hash: '../../x', venue: 'x', tracks: [] } }, { ...show, song: LOOSE.guid }];
  fs.writeFileSync(file, JSON.stringify(own));
  const r = s.open().doc; assert.deepEqual(r.songs.map((x) => [x.guid, x.mp3]), [[LOOSE.guid, undefined], [other, undefined], [other.replaceAll('2', '3'), undefined]]); assert.equal(r.shows.length, 1);
  assert.throws(() => s.store('x').commit({ '../out.txt': Buffer.from('x') }), /outside the location/); assert.ok(!fs.existsSync(path.join(s.dir, 'out.txt')));
});

test('links where the app wants to write are not followed', () => {
  const s = setting(), out = path.join(s.dir, 'private.txt'); fs.writeFileSync(out, 'mine');
  for (const n of ['.djlights-saving', freshName('SoundSwitch/Village Hall.ssproj/SoundSwitchVenues.bin')]) fs.symlinkSync(out, path.join(s.stick, n));
  const { doc } = s.open(); s.save(named(doc, 'New name')); assert.equal(fs.readFileSync(out, 'utf8'), 'mine'); assert.equal(s.open().doc.lights[0].name, 'New name');
});

test('two projects never share a folder for the app’s own things', () => {
  const s = setting(), { doc } = s.open(), up = path.dirname(s.project); s.save({ ...doc, stages: [{ ...defaultStage(doc.lights), name: 'First' }] });
  fs.renameSync(s.project, path.join(up, 'Renamed.ssproj'));
  assert.throws(() => newPlace(s.stick, 'Village Hall'), { code: 'exists' });
  // Another project takes the old name in the Finder.
  fs.cpSync(path.join(model, 'stick', 'SoundSwitch', 'Village Hall.ssproj'), s.project, { recursive: true });
  const own = path.join(s.project, '.ssproj'); fs.writeFileSync(own, fs.readFileSync(own, 'utf8').replace(/[0-9A-F-]{36}/i, '44444444-4444-4444-8444-444444444444'));
  const b = s.open(); assert.deepEqual(b.doc.stages, []); s.save({ ...b.doc, stages: [{ ...defaultStage(doc.lights), name: 'Second' }] });
  assert.equal(s.open().doc.stages[0].name, 'Second'); assert.equal(s.open(path.join(up, 'Renamed.ssproj')).doc.stages[0].name, 'First');
});

test('a project with a new name is found again by its ID, but never one of two', () => {
  const s = setting(), { base } = s.open(), to = path.join(path.dirname(s.project), 'Renamed.ssproj');
  assert.equal(findAgain(s.project, s.stick, base.id), null);
  fs.renameSync(s.project, to); assert.equal(findAgain(s.project, s.stick, base.id), to); assert.equal(findAgain(s.project, s.stick, 'another'), null);
  fs.cpSync(to, path.join(path.dirname(to), 'Copy.ssproj'), { recursive: true }); assert.equal(findAgain(s.project, s.stick, base.id), null);
});

test('songs whose names differ only in big and small letters do not replace each other', () => {
  const s = setting(), there = mp3(path.join(s.stick, 'loose.mp3'), 40), a = mp3(path.join(s.dir, 'music', 'a.mp3'), 9), b = mp3(path.join(s.dir, 'music', 'b.mp3'), 10), other = { ...LOOSE, guid: forStick(noise(10), {}).guid, title: 'LOOSE' }, { doc } = s.open();
  const r = s.save(withShow(withShow(doc, { ...LOOSE, mp3: a }), { ...other, mp3: b })), names = [there, r.mp3s[LOOSE.guid], r.mp3s[other.guid]].map((f) => f.toLowerCase());
  assert.equal(new Set(names).size, 3); assert.equal(sound(there), noise(40).toString('base64')); assert.equal(sound(r.mp3s[LOOSE.guid]), noise(9).toString('base64')); assert.equal(sound(r.mp3s[other.guid]), noise(10).toString('base64'));
});

test('a song whose file went away does not keep the rest from being saved', () => {
  const s = setting(), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open(), next = withShow(doc, { ...LOOSE, mp3: file }); s.save(next); fs.rmSync(file);
  assert.deepEqual(s.save(named(next, 'New name')).lost, ['Loose']); assert.equal(s.open().doc.lights[0].name, 'New name'); assert.equal(s.open().doc.shows.length, 1);
});

test('going back leaves out a song that was moved, and names it', () => {
  const s = setting(), file = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open(), r = s.save(withShow(doc, { ...LOOSE, mp3: file })); fs.renameSync(file, path.join(s.stick, 'Moved.mp3'));
  assert.deepEqual(s.store(r.key).restore(r.backup).left, ['Loose.mp3']); assert.ok(!fs.existsSync(path.join(s.project, `{${LOOSE.guid}}.ssfile`)));
});

test('what undo gives up after a save is written like that: our show goes, SoundSwitch’s comes back', () => {
  const s = setting(), { doc, base } = s.open(), three = base.songs.find((x) => x.title === 'Three').guid, { data, show } = openShow(doc, base, three), file = path.join(s.project, `{${three}}.ssfile`), was = fs.readFileSync(file); s.keep(data, show.from.hash);
  const before = { ...doc, shows: [] }, edited = { ...withShow(doc, { ...LOOSE, mp3: mp3(path.join(s.stick, 'Loose.mp3'), 9) }) }, saved = { ...edited, shows: [...edited.shows, { ...show, blocks: [...show.blocks, { id: 'n', track: '5', from: 2, to: 4, move: 'on', colours: ['green'] }] }] };
  s.save(saved); assert.ok(!fs.readFileSync(file).equals(was)); assert.equal(canUndo(saved, doc), true);
  const { doc: undone } = follow(before, saved, saved);
  assert.deepEqual(undone.removed, [LOOSE.guid]); assert.deepEqual(undone.back, [show.from]);
  s.save(undone); assert.ok(fs.readFileSync(file).equals(was)); assert.ok(!fs.existsSync(path.join(s.project, `{${LOOSE.guid}}.ssfile`)));
  assert.equal(canUndo(undone, saved), false, 'after that there is nothing to go back to');
});

test('a position that was removed or undone after a save does not keep the project from being saved', () => {
  const s = setting(), { doc } = s.open(), mine = { id: '77777777-7777-4777-8777-777777777777', own: true, name: 'Mine', aims: {} };
  s.save({ ...doc, positions: [...doc.positions, mine] }); s.save(doc); s.save({ ...doc, positions: doc.positions.slice(1) });
  assert.deepEqual(s.open().doc.positions.map((p) => p.id), doc.positions.slice(1).map((p) => p.id));
});

const local = process.env.DJ_LOCAL, real = local && path.join(local, 'dad-stick-original');
test('a copy of a real project: unchanged means unchanged, and going back means every byte', { skip: !real || !fs.existsSync(real) }, () => {
  const place = path.join(work, 'real'), home = path.join(work, 'real mac');
  fs.cpSync(real, place, { recursive: true });
  for (const x of ['', ...fs.readdirSync(place, { recursive: true })]) fs.chmodSync(path.join(place, x), 0o755);
  const { location, projects } = lookAt(place), before = everything(place), store = (key) => backups(path.join(home, key), location), o = openPlace(projects[0].dir, location), args = { dir: projects[0].dir, location, store, originalFile: (f) => fs.readFileSync(path.join(projects[0].dir, `{${f.guid}}.ssfile`)) };
  assert.equal(savePlace({ ...args, doc: o.doc, seen: o.seen, before: o.base }).unchanged, true);
  assert.ok(JSON.stringify(everything(place)) === JSON.stringify(before), 'something was written');
  const kept = new Map(), shows = [...o.base.guids].flatMap((g) => { try { const r = openShow(o.doc, o.base, g); kept.set(r.show.from.hash, r.data); return [r.show]; } catch { return []; } });
  const file = mp3(path.join(location, 'Loose.mp3'), 9), with1 = everything(place), originalFile = (f) => kept.get(f.hash), doc = { ...withShow({ ...o.doc, shows }, { ...LOOSE, mp3: file }, [{ id: 'x', track: 'all', from: 0, to: 8, move: 'on' }]), stages: [defaultStage(onStage(o.doc.lights, o.doc.wired))] };
  const r = savePlace({ ...args, doc, seen: o.seen, before: o.base, originalFile }), changed = differing(with1, everything(place));
  assert.ok(changed.every((x) => /Loose\.mp3|TrackMap|djlights/.test(x) || x.includes(LOOSE.guid)), 'only what had to change');
  const was = o.base.songs, now = openBase(projects[0].dir).songs;
  assert.equal(now.length, was.length + 1);
  assert.deepEqual(openPlace(projects[0].dir, location).doc.stages, doc.stages);
  store(r.key).restore(r.backup);
  assert.ok(JSON.stringify(everything(place)) === JSON.stringify(with1), 'every byte is back');
  assert.ok(JSON.stringify(everything(real)) === JSON.stringify(before), 'the original was not touched');
});

test('folders that are only links are not written into, emptied or copied', () => {
  const s = setting(), out = path.join(s.dir, 'documents'), { doc } = s.open(), up = path.dirname(s.project), own = path.join(up, 'Village Hall.djlights'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'letter.txt'), 'mine');
  s.save({ ...doc, stages: [defaultStage(doc.lights)] }); fs.symlinkSync(out, path.join(own, 'x')); fs.symlinkSync('.', path.join(s.project, 'round')); fs.symlinkSync(out, path.join(s.project, 'y'));
  const to = path.join(s.dir, 'copy'); copyFolder(s.project, to); assert.ok(!fs.existsSync(path.join(to, 'y')) && !fs.existsSync(path.join(to, 'round')) && fs.existsSync(path.join(to, '.ssproj')));
  const next = path.join(up, 'Renamed.ssproj'); fs.renameSync(s.project, next); const o = s.open(next); s.save(named(o.doc, 'New name')); assert.equal(fs.readFileSync(path.join(out, 'letter.txt'), 'utf8'), 'mine');
  // The folder itself is a link.
  const real = path.join(s.dir, 'elsewhere'); fs.renameSync(up, real); fs.symlinkSync(real, up); const setup = path.join(real, 'Renamed.ssproj', 'SoundSwitchVenues.bin'), before = fs.readFileSync(setup), again = s.open(next);
  assert.throws(() => s.save(named(again.doc, 'Newest')), { code: 'link' }); assert.ok(fs.readFileSync(setup).equals(before));
});

test('going back leaves the tags alone that another program wrote since', () => {
  const s = setting(), f = mp3(path.join(s.stick, 'Loose.mp3'), 9), { doc } = s.open(), r = s.save(withShow(doc, { ...LOOSE, mp3: f })), theirs = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x10', 'latin1'), Buffer.alloc(16), noise(9)]); fs.writeFileSync(f, theirs);
  assert.deepEqual(s.store(r.key).restore(r.backup).left, ['Loose.mp3']); assert.ok(fs.readFileSync(f).equals(theirs));
});

test('a copy made in the Finder does not take the folder of the first project away', () => {
  const s = setting(), { doc } = s.open(), up = path.dirname(s.project), main = path.join(up, 'Main.ssproj'), copy = path.join(up, 'Village Hall copy.ssproj'); s.save({ ...doc, stages: [{ ...defaultStage(doc.lights), name: 'First' }] });
  fs.cpSync(s.project, copy, { recursive: true }); fs.renameSync(s.project, main);
  const c = s.open(copy); s.save({ ...c.doc, stages: [{ ...c.doc.stages[0], name: 'In the copy' }] });
  assert.equal(s.open(main).doc.stages[0].name, 'First'); assert.equal(s.open(copy).doc.stages[0].name, 'In the copy');
});

test('a copy of a half saved stick is put right too, also when the first one was already', () => {
  const s = pulled(/Venues/), before = everything(s.stick), { doc } = s.open(); assert.throws(() => s.save({ ...named(doc, 'New name'), stages: [defaultStage(doc.lights)] })); s.back();
  const twin = path.join(s.dir, 'twin'); fs.cpSync(s.stick, twin, { recursive: true });
  assert.equal(repairAll(s.home, s.stick), 'back'); assert.deepEqual(everything(s.stick), before); assert.equal(repairAll(s.home, twin), 'back'); assert.deepEqual(everything(twin), before);
});

test('names as long as a disk allows can be saved, and put back when it is cut off', () => {
  const place = path.join(work, 'long names'), home = path.join(work, 'long names mac'), name = `${'x'.repeat(251)}.mp3`; fs.mkdirSync(place); fs.writeFileSync(path.join(place, name), 'old'); let cut = true;
  const b = backups(path.join(home, 'p'), place, { step: (x) => { if (x === 'check' && cut) { cut = false; fs.renameSync(place, `${place} away`); throw Object.assign(new Error('x'), { code: 'EIO' }); } } });
  assert.throws(() => b.commit({ [name]: Buffer.from('new') })); fs.renameSync(`${place} away`, place); fs.writeFileSync(path.join(place, 'z'), 'z');
  assert.equal(repairAll(home, place), 'done'); b.commit({ [name]: Buffer.from('newer') }); assert.equal(fs.readFileSync(path.join(place, name), 'utf8'), 'newer');
  assert.throws(() => b.commit({ [`${'y'.repeat(300)}`]: Buffer.from('x') }), { code: 'name' }); assert.deepEqual(fs.readdirSync(place).sort(), [name, 'z']);
});

test('a show whose file has small letters is not removed when somebody changed it', () => {
  const s = setting(), { doc } = s.open(), f = mp3(path.join(s.stick, 'Loose.mp3'), 9); s.save(withShow(doc, { ...LOOSE, mp3: f }));
  const file = path.join(s.project, `{${LOOSE.guid}}.ssfile`), low = path.join(s.project, `{${LOOSE.guid.toLowerCase()}}.ssfile`); fs.renameSync(file, low); const o = s.open().doc; fs.copyFileSync(path.join(s.project, 'SSAutoLoop1.ssfile'), low);
  assert.throws(() => s.save({ ...o, shows: [], removed: [LOOSE.guid] }), { code: 'outside' }); assert.ok(fs.existsSync(low));
});

test('a song whose entry in the list was changed meanwhile gets a new one', () => {
  const s = setting(), file = path.join(s.project, 'SoundSwitchTrackMap.bin'), e = { guid: null, title: 'Loose', artist: 'Someone', file: '/Loose.mp3', bpm: 120, ms: 30000, minor: 0, key: -1, grid: 1, beats: [{ first: 0.05, bpm: 120 }] }, list = readSongList(fs.readFileSync(file));
  fs.writeFileSync(file, writeSongList([...list, { ...e, title: 'Renamed there' }])); const { doc } = s.open(), f = mp3(path.join(s.stick, 'Loose.mp3'), 9);
  s.save(withShow(doc, { ...LOOSE, mp3: f, entry: { title: e.title, artist: e.artist, file: e.file } })); assert.deepEqual(readSongList(fs.readFileSync(file)).slice(-2).map((x) => [x.title, x.guid]), [['Renamed there', null], ['Loose', LOOSE.guid]]);
});

test('the ending of a project folder can have capital letters', () => {
  const s = setting(), to = path.join(path.dirname(s.project), 'Loud.SSPROJ'); fs.renameSync(s.project, to);
  assert.deepEqual(lookAt(s.stick).projects, [{ dir: to, name: 'Loud' }]); const o = s.open(to); assert.equal(o.doc.name, 'Loud'); s.save(named(o.doc, 'New name')); assert.equal(s.open(to).doc.lights[0].name, 'New name');
});

test('undo more than one step after a save still takes the show off the stick', () => {
  const s = setting(), { doc } = s.open(), f = mp3(path.join(s.stick, 'Loose.mp3'), 9), one = named(doc, 'New name'), two = withShow(one, { ...LOOSE, mp3: f }), saved = { ...two, ...{} }; s.save(two);
  const back = follow(one, two, saved).doc, all = follow(doc, back, saved).doc; assert.deepEqual(all.removed, [LOOSE.guid]); s.save(all); assert.ok(!fs.existsSync(path.join(s.project, `{${LOOSE.guid}}.ssfile`)));
  // A show that is empty again counts as none.
  const empty = { ...two, shows: two.shows.map((x) => ({ ...x, blocks: [] })) }; assert.deepEqual(follow(empty, two, saved).doc.removed, [LOOSE.guid]);
});

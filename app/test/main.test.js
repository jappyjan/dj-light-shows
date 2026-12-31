// The main process as the window uses it, with a stand-in for Electron. Every "Mac" has its own folder for the app and shares the sticks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { dropChannel, follow } from '../core/changes.js';
import { freshName } from '../core/saving.js';
import { addCues } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { defaultStage } from '../core/stage.js';
import { demoProject } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-main-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const FAKE = `const mac = globalThis.nextMac; export const app = { getPath: () => mac.home, whenReady: () => new Promise(() => {}), on() {}, quit() {} }, BrowserWindow = class {}, Menu = {}, nativeTheme = {}, shell = {};
export const dialog = { showOpenDialog: async () => ({ canceled: !mac.picks.length, filePaths: [mac.picks.shift()] }) }, ipcMain = { handle: (name, go) => { mac.actions[name] = go; } };`;
let n = 0;
registerHooks({ resolve: (name, context, next) => (name === 'electron' ? { url: `data:text/javascript,${encodeURIComponent(FAKE)}//${n}`, shortCircuit: true } : next(name, context)) });
async function mac() {
  const m = globalThis.nextMac = { home: path.join(work, `mac ${++n}`), picks: [], actions: {} };
  fs.mkdirSync(m.home); await import(`../main/main.js?${n}`);
  m.ask = async (name, ...args) => { const r = await m.actions[name](null, ...args); if (!r.ok) throw Object.assign(new Error(r.message), { code: r.code }); return r.value; };
  return m;
}
const noise = (seed) => { const b = Buffer.alloc(4000, seed); b.writeUInt32BE(0xfffb9000, 0); return b; }, put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); return f; };
demoProject(path.join(work, 'model'), ['One', 'Two'].map((title, i) => ({ mp3: put(path.join(work, 'music', `${title}.mp3`), noise(i + 1)), title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 })));
const stick = (name = 'STICK') => { const to = path.join(work, `volumes ${++n}`, name); fs.cpSync(path.join(work, 'model'), to, { recursive: true }); return to; }, project = (s, name = 'Village Hall') => path.join(s, 'SoundSwitch', `${name}.ssproj`);
const called = (doc, name) => ({ ...doc, lights: doc.lights.map((l, i) => (i ? l : { ...l, name, parts: l.parts.map((p) => ({ ...p, name })) })) }), first = (r) => r.doc.lights[0].name;
/** A save that ends in the middle, as when the stick is pulled out. */
async function cutOff(m, s, doc) {
  const real = fs.renameSync, away = `${s} away`;
  fs.renameSync = (a, b) => { if (String(b).endsWith('SoundSwitchVenues.bin')) { fs.renameSync = real; real(a, b); real(s, away); throw Object.assign(new Error('x'), { code: 'EIO' }); } return real(a, b); };
  // More than one file, so that it has to go back.
  doc = { ...doc, stages: [defaultStage(doc.lights)] };
  await m.ask('keep', doc, true);
  try { await assert.rejects(m.ask('save', doc)); } finally { fs.renameSync = real; }
  return (to = s) => { fs.renameSync(away, to); return to; };
}
/** An opened SoundSwitch show with a red block on top. */
async function edited(m, doc) {
  const guid = (await m.ask('songs', { filter: 'show' }, null)).rows[0].guid, { show, song } = await m.ask('openShow', doc, guid);
  return { ...doc, songs: [...doc.songs, song], shows: [...doc.shows, { ...show, blocks: [...show.blocks, { id: 'mine', track: '4', from: 0, to: 8, move: 'on', colours: ['red'] }] }] };
}

test('a stick that comes back under another path still has its work and backups', async () => {
  const m = await mac(), s = stick(), { doc } = await m.ask('open', s), r = await m.ask('save', called(doc, 'Saved'));
  await m.ask('keep', called(r.doc, 'Not saved'), true);
  const to = `${s} 1`; fs.renameSync(s, to);
  const again = await m.ask('open', to); assert.equal(first(again), 'Not saved'); assert.equal(again.dirty, true); assert.equal((await m.ask('backups')).length, 1);
  await m.ask('save', again.doc); assert.equal(first(await m.ask('open', to)), 'Not saved');
  // Another stick with a copy of the project is not the same one.
  await m.ask('keep', called(again.doc, 'Only for the first'), true); const twin = path.join(work, `volumes ${++n}`, 'OTHER'); fs.cpSync(to, twin, { recursive: true }); fs.renameSync(to, `${to} away`);
  assert.equal(first(await m.ask('open', twin)), 'Not saved');
});

test('two sticks with nearly the same name keep their own work', async () => {
  const m = await mac(), s = stick('DJ 1'), { doc } = await m.ask('open', s), r = await m.ask('save', called(doc, 'Saved')), two = path.join(path.dirname(s), 'DJ 2'); fs.cpSync(s, two, { recursive: true });
  await m.ask('keep', called(r.doc, 'Not saved'), true); fs.renameSync(s, `${s} away`);
  const other = await m.ask('open', two); assert.equal(first(other), 'Saved'); assert.equal(other.dirty, false); assert.equal((await m.ask('backups')).length, 0);
  const again = `${s} 1`; fs.renameSync(`${s} away`, again); const back = await m.ask('open', again); assert.equal(first(back), 'Not saved'); assert.equal((await m.ask('backups')).length, 1);
  // Under the old path it is all there too.
  fs.renameSync(again, s); assert.equal(first(await m.ask('open', s)), 'Not saved'); assert.equal((await m.ask('backups')).length, 1);
});

test('a song that another Mac needs since stays when a cut off save is put right', async () => {
  for (const there of [true, false]) {
    const [a, b] = [await mac(), await mac()], s = stick(), { doc } = await a.ask('open', s), file = put(path.join(there ? s : path.join(work, `new ${++n}`), 'New.mp3'), noise(50));
    const [song] = (await a.ask('addFiles', [file])).songs, withShow = (d, x) => ({ ...d, songs: [...d.songs, { bpm: 120, first: 50, ms: 30000, ...x }], shows: [...d.shows, { id: 'n', name: 'New', song: x.guid, blocks: [{ id: 'x', track: '4', from: 0, to: 8, move: 'on', colours: ['red'] }] }] });
    (await cutOff(a, s, withShow(called(doc, 'From A'), song)))(); const mp3 = path.join(s, 'New.mp3'), was = fs.readFileSync(mp3), show = path.join(project(s, 'Garden'), `{${song.guid}}.ssfile`);
    b.picks.push(s); const made = await b.ask('create', 'Garden'), [mine] = (await b.ask('addFiles', [mp3])).songs; assert.equal(mine.guid, song.guid); await b.ask('saveAs', withShow({ ...made.doc, lights: doc.lights, nextId: doc.nextId }, mine), 'Garden');
    const r = await a.ask('openProject', project(s), s); assert.match(r.notes[0], /cut off/); assert.equal(r.dirty, true); assert.ok(fs.existsSync(show)); assert.ok(fs.readFileSync(mp3).equals(was));
    await a.ask('save', r.doc); assert.equal(first(await a.ask('openProject', project(s), s)), 'From A');
  }
});

test('a cut off save is put right under another path, and nothing that was not saved is lost', async () => {
  const m = await mac(), s = stick(), { doc } = await m.ask('open', s), back = await cutOff(m, s, called(doc, 'New')), to = back(`${s} 1`), r = await m.ask('open', to);
  assert.equal(first(r), 'New'); assert.equal(r.dirty, true); assert.match(r.notes[0], /cut off/);
  await m.ask('save', r.doc); assert.equal(first(await m.ask('open', to)), 'New');
});

test('a save on another Mac does not hide one that was cut off here', async () => {
  const [a, b] = [await mac(), await mac()], s = stick(), { doc } = await a.ask('open', s), was = fs.readFileSync(path.join(project(s), 'SoundSwitchVenues.bin')), garden = project(s, 'Garden');
  (await cutOff(a, s, called(doc, 'From A')))();
  // The other Mac saves another project on the same stick.
  b.picks.push(s); const made = await b.ask('create', 'Garden'); await b.ask('saveAs', called({ ...made.doc, lights: doc.lights, nextId: doc.nextId }, 'From B'), 'Garden');
  assert.equal((await b.ask('openProject', garden, s)).notes.length, 0, 'this is said once, not every time');
  const r = await a.ask('openProject', project(s), s); assert.match(r.notes[0], /cut off/); assert.ok(fs.readFileSync(path.join(project(s), 'SoundSwitchVenues.bin')).equals(was)); assert.equal(first(r), 'From A');
  assert.equal(first(await b.ask('openProject', garden, s)), 'From B'); assert.ok(!fs.existsSync(path.join(s, '.djlights-saving')));
});

test('what another Mac saved over a cut off save stays, and the backup from before is there', async () => {
  const [a, b] = [await mac(), await mac()], s = stick(), { doc } = await a.ask('open', s);
  (await cutOff(a, s, called(doc, 'From A')))();
  const other = await b.ask('open', s); assert.match(other.notes[0], /another Mac/); await b.ask('save', called(other.doc, 'From B'));
  const r = await a.ask('open', s); assert.ok(r.notes.some((x) => /changed since/.test(x))); assert.equal((await a.ask('backups')).length, 1);
  assert.equal(first(await b.ask('open', s)), 'From B');
});

test('an edited SoundSwitch show can be saved on another Mac, after a new name and with Save As', async () => {
  const [a, b, c] = [await mac(), await mac(), await mac()], s = stick(), { doc } = await a.ask('open', s); await a.ask('save', await edited(a, doc));
  c.picks.push(stick('EMPTY')); fs.rmSync(path.join(c.picks[0], 'SoundSwitch'), { recursive: true });
  const o = await c.ask('open', s), copy = await c.ask('saveAs', called(o.doc, 'In the copy'), 'Copy'); assert.equal(copy.doc.shows.length, 1);
  fs.renameSync(project(s), project(s, 'Renamed')); const r = await b.ask('open', s); assert.equal(r.doc.shows.length, 1);
  await b.ask('save', called(r.doc, 'New name')); const last = await b.ask('open', s); assert.equal(first(last), 'New name'); assert.equal(last.doc.shows.length, 1); assert.ok(await b.ask('original', last.doc.shows[0].from));
});

test('nothing is written while a cut off save waits for a locked stick', async () => {
  const m = await mac(), s = stick(), { doc } = await m.ask('open', s); (await cutOff(m, s, called(doc, 'New')))();
  fs.chmodSync(project(s), 0o555);
  try { const r = await m.ask('open', s); assert.ok(r.notes.some((x) => /Unlock/.test(x))); await assert.rejects(m.ask('save', called(r.doc, 'Newer')), { code: 'readonly' }); } finally { fs.chmodSync(project(s), 0o755); }
  await m.ask('open', s); assert.ok(!fs.existsSync(path.join(s, '.djlights-saving'))); assert.ok(!fs.existsSync(path.join(s, freshName('SoundSwitch/Village Hall.ssproj/SoundSwitchVenues.bin'))));
});

test('three Macs after each other do not undo what the last one saved', async () => {
  const [a, b, c] = [await mac(), await mac(), await mac()], s = stick(), garden = project(s, 'Garden'); fs.cpSync(project(s), garden, { recursive: true });
  (await cutOff(a, s, called((await a.ask('openProject', project(s), s)).doc, 'From A')))(); (await cutOff(b, s, called((await b.ask('openProject', garden, s)).doc, 'From B')))();
  await c.ask('save', called((await c.ask('openProject', project(s), s)).doc, 'From C'));
  await b.ask('openProject', garden, s); await a.ask('openProject', garden, s); const r = await c.ask('openProject', project(s), s); assert.equal(first(r), 'From C'); assert.deepEqual(r.notes, []);
});

test('a SoundSwitch show can be removed after undo, and an empty one gives the first version back', async () => {
  const m = await mac(), s = stick(), { doc } = await m.ask('open', s), next = await edited(m, doc), { from } = next.shows[0], file = path.join(project(s), `{${from.guid}}.ssfile`), was = fs.readFileSync(file), { doc: saved } = await m.ask('save', next); assert.ok(!fs.readFileSync(file).equals(was));
  const { doc: undone } = follow({ ...saved, shows: [] }, saved, saved); assert.deepEqual(undone.back, [from]);
  const r = await m.ask('save', { ...undone, shows: [{ id: 'e', name: 'Empty', song: from.guid, blocks: [] }] }); assert.ok(fs.readFileSync(file).equals(was));
  const again = await m.ask('save', { ...r.doc, shows: saved.shows }); await m.ask('save', { ...again.doc, shows: [], back: [from], removed: [from.guid] }); assert.ok(!fs.existsSync(file));
});

test('after a save the next light gets a number that no group of parts has', async () => {
  const m = await mac(), s = stick(), { doc } = await m.ask('open', s), n = doc.nextId, bar = (row, address) => ({ id: row, name: `Bar ${row}`, address, size: 2, parts: [0, 1].map((i) => ({ row: row + i, name: `P${i} - Bar ${row}`, channels: [{ at: i, does: 'brightness', name: 'D' }] })) });
  const { doc: saved } = await m.ask('save', { ...doc, lights: [...doc.lights, bar(n, 400), bar(n + 2, 410)], nextId: n + 4 }); assert.ok(saved.nextId > n + 4, 'the groups took numbers too');
  const again = await m.ask('save', { ...saved, lights: [...saved.lights, bar(saved.nextId, 420)], nextId: saved.nextId + 2 }); assert.equal(again.doc.lights.length, doc.lights.length + 3);
});

test('undo after a save has the types of the relays, and a switch that turns on something new is named', async () => {
  const m = await mac(), at = path.join(work, `volumes ${++n}`, 'BOX'); fs.mkdirSync(at, { recursive: true }); const doc = await m.ask('create', 'Box', at), l = { id: 5, name: 'Box', address: 0, size: 4, parts: [{ row: 5, name: 'Box', channels: ['A', 'B', 'C', 'D'].map((name, i) => ({ at: i, does: 'relay', name })) }] };
  let r = await m.ask('save', { ...doc.doc, lights: [l], nextId: 9 }); assert.deepEqual(r.switches, []);
  const file = path.join(project(at, 'Box'), 'SoundSwitchVenues.bin'), of = (lights) => m.ask('known', { ...r.doc, lights }).then((k) => k.types), types = await of([l]); fs.writeFileSync(file, writeSetup(addCues(readSetup(fs.readFileSync(file)), [{ name: 'Fog', values: [{ row: 5, type: types['5/0'], value: 0xffffffff }] }], 'theirs').setup)); r = await m.ask('open', at);
  const old = r.doc.lights, [tagged, same] = await m.ask('marked', r.doc, [old, old]); assert.deepEqual(tagged, same); assert.deepEqual(tagged[0].parts[0].channels.map((c) => c.type), Object.values(types));
  r = await m.ask('save', dropChannel(r.doc, 5, 0, types)); assert.deepEqual(r.switches, []); assert.ok(!JSON.stringify(r.doc.lights).includes('"type"')); assert.deepEqual(await of(tagged), types);
  const [less] = r.doc.lights; r = await m.ask('save', { ...r.doc, lights: [{ ...less, size: 4, parts: [{ ...less.parts[0], channels: [...less.parts[0].channels, { at: 3, does: 'relay', name: 'New' }] }] }] }); assert.deepEqual(r.switches, [{ name: 'Fog', on: 'New' }]);
});

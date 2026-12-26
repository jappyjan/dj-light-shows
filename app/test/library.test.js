// The list of songs, also when it is very long. Made-up data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readSongList, writeSongList } from '../../poc/src/song-list.js';
import { Library, remembered, scan } from '../core/library.js';
import { forStick } from '../core/mp3.js';
import { manySongs } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-library-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (guid, title, artist, file, more = {}) => ({ guid, title, artist, file, bpm: 120, ms: 60000, minor: 0, key: -1, grid: 1, beats: [{ first: 0.1, bpm: 120 }], ...more });
const file = (name, more = {}) => ({ file: name, mp3: /\.mp3$/i.test(name), title: '', artist: '', id: null, ...more });
const states = (l, filter = 'all') => Object.fromEntries(l.page({ filter }).rows.map((r) => [r.title, r.state]));

test('markers and numbers are right', () => {
  const l = new Library({ location: '/Volumes/STICK', guids: new Set([id(1), id(2), id(99)]), songs: [
    entry(id(1), 'Has show', 'A', 'C:\\Music\\Has show.mp3'), entry(id(1), 'Has show', 'A', '/other/Has show.mp3'), entry(id(2), 'Show, no file', 'B', '/x/gone.mp3'),
    entry(id(3), 'No show', 'C', '/x/No show.mp3'), entry(null, 'No ID', 'D', '/Users/dj/No ID.mp3'), entry(null, 'Missing', 'E', '/x/Missing.mp3'), entry(id(4), 'Flac', 'F', '/x/Flac.flac'),
  ] });
  l.setFiles([file('Has show.mp3', { id: id(1) }), file('Deep/No show.mp3', { title: 'No show', artist: 'C' }), file('No ID.mp3', { artist: 'D' }), file('Flac.flac'), file('New here.mp3')]);
  assert.deepEqual(states(l), { 'Has show': 'show', 'Show, no file': 'show', 'No show': 'none', 'No ID': 'none', Missing: 'missing', Flac: 'mp3-only', 'New here': 'none', 'Song without a name': 'show' });
  assert.deepEqual(l.page().counts, { here: 7, show: 3, none: 3, all: 8 });
  assert.deepEqual(Object.keys(states(l, 'none')).sort(), ['New here', 'No ID', 'No show']);
  assert.deepEqual(l.page({ text: 'd id', filter: 'all' }).rows.map((r) => r.title), ['No ID']);
  assert.deepEqual(l.page({ filter: 'all', sort: 'show' }).rows.at(-1).title, 'Missing');
  assert.equal(l.find(id(1)).mp3, '/Volumes/STICK/Has show.mp3');
});

test('what is not saved yet is in the list too', () => {
  const l = new Library({ location: '/Volumes/STICK', guids: new Set([id(1)]), songs: [entry(id(1), 'One', 'A', '/x/One.mp3'), entry(null, 'Two', 'B', '/x/Two.mp3')] });
  l.setFiles([file('One.mp3', { id: id(1) }), file('Two.mp3', { title: 'Two' }), file('Three.mp3')]);
  const song = (guid, title, more) => ({ guid, title, artist: '', bpm: 100, ms: 1000, ...more });
  const doc = { songs: [song(id(2), 'Two', { mp3: '/Volumes/STICK/Two.mp3', entry: { title: 'Two', artist: 'B', file: '/x/Two.mp3' } }), song(id(3), 'Three', { mp3: '/Volumes/STICK/Three.mp3' }), song(id(4), 'Elsewhere', { mp3: '/Users/dj/Elsewhere.mp3' })], shows: [id(2)], removed: [id(1)], changed: [id(2), id(4)] };
  const { rows, counts } = l.page({ filter: 'all', doc });
  assert.deepEqual(rows.map((r) => [r.title, r.state, r.unsaved]), [['Elsewhere', 'none', true], ['One', 'none', false], ['Three', 'none', false], ['Two', 'show', true]]);
  assert.deepEqual(counts, { here: 4, show: 1, none: 3, all: 4 });
  assert.equal(l.page({ filter: 'all' }).rows.length, 3);
});

test('a song whose file was copied here without an ID stays one line', () => {
  const l = new Library({ location: '/Volumes/STICK', guids: new Set(), songs: [entry(id(1), 'Lost', 'A', '/x/Lost.mp3'), entry(null, 'Whole path', 'B', '/Users/dj/Whole.mp3')] });
  l.setFiles([file('Lost copy.mp3', { title: 'Added One' }), file('Another.mp3')]);
  const doc = { songs: [{ guid: id(1), title: 'Lost', artist: 'A', bpm: 100, ms: 1000, mp3: '/Volumes/STICK/Lost copy.mp3' }], shows: [], removed: [], changed: [id(1)] };
  for (const sort of ['title', 'artist', 'show']) assert.deepEqual(l.page({ filter: 'here', sort, doc }).rows.map((r) => r.title).sort(), ['Another', 'Lost']);
  assert.equal(l.page({ filter: 'here' }).rows.length, 2); assert.equal(l.find('nothing', doc), null);
  assert.equal(l.entryAt('/Users/dj/Whole.mp3').title, 'Whole path'); assert.equal(l.entryAt('/x/Lost.mp3'), null);
});

test('a new show for a file without an ID stays one line, also when the list has no such song', () => {
  const l = new Library({ location: '/Volumes/STICK', guids: new Set(), songs: [entry(id(1), 'One', 'A', '/x/One.mp3')] });
  l.setFiles([file('Night Bus.mp3', { title: 'Night Bus' })]);
  const doc = { songs: [{ guid: id(2), title: 'Night Bus', artist: '', bpm: 100, ms: 1000, mp3: '/Volumes/STICK/Night Bus.mp3' }], shows: [id(2)], removed: [], changed: [id(2)] };
  assert.deepEqual(l.page({ filter: 'here', doc }).rows.map((r) => [r.title, r.state, r.unsaved]), [['Night Bus', 'show', true]]);
});

test('files find their entry by path and name, and nothing is guessed when two would fit', () => {
  const songs = [entry(id(1), 'Same', 'A', 'D:\\Music\\A\\Track.mp3'), entry(id(2), 'Same', 'B', 'D:\\Music\\B\\Track.mp3'), entry(id(3), 'Twin', 'C', '/a/Twin.mp3'), entry(id(4), 'Twin', 'C', '/b/Twin.mp3'), entry(id(5), 'Umlaut Ü', 'D', '/a/Umlaut U\u0308.mp3')];
  const l = new Library({ location: '/Volumes/S', guids: new Set(), songs });
  l.setFiles([file('Music/B/Track.mp3', { title: 'Same' }), file('Track.mp3', { title: 'Same', artist: 'A' }), file('Twin.mp3', { title: 'Twin', artist: 'C' }), file('Umlaut Ü.mp3', { title: 'Umlaut Ü' })]);
  assert.equal(l.find(id(2)).mp3, '/Volumes/S/Music/B/Track.mp3');
  assert.equal(l.find(id(5)).mp3, '/Volumes/S/Umlaut Ü.mp3');
  assert.equal(l.find(id(3)).state, 'missing');
  assert.equal(l.find(id(4)).state, 'missing');
  assert.equal(l.page({ filter: 'here', text: 'twin' }).rows.length, 1);
});

test('looks through a location, and reads only what is new', async () => {
  const noise = Buffer.alloc(4000, 3); noise.writeUInt32BE(0xfffb9000, 0);
  const tagged = forStick(noise, { title: 'Tagged', artist: 'X' }), put = (n, d) => { const f = path.join(work, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); return f; };
  put('Music/a.mp3', tagged.data); put('Engine Library/Music/X/z.mp3', noise); put('b.MP3', noise); put('c.flac', noise); put('note.txt', noise); put('._a.mp3', noise); put('.hidden/d.mp3', noise); put('X.ssproj/e.mp3', noise);
  fs.symlinkSync(path.join(work, 'Music'), path.join(work, 'Link'));
  const first = await scan(work), short = (r) => r.files.map((f) => [f.file, f.title, f.id, f.mp3]).sort();
  // Engine DJ keeps the music of a stick in its own folder.
  assert.deepEqual(short(first), [['Engine Library/Music/X/z.mp3', '', null, true], ['Music/a.mp3', 'Tagged', tagged.guid, true], ['b.MP3', '', null, true], ['c.flac', '', null, false]]);
  first.known['b.MP3'][2] = { title: 'Remembered', artist: '', id: null };
  assert.equal((await scan(work, { known: first.known })).files.find((f) => f.file === 'b.MP3').title, 'Remembered');
  fs.utimesSync(path.join(work, 'b.MP3'), 1, 1);
  assert.equal((await scan(work, { known: first.known })).files.find((f) => f.file === 'b.MP3').title, '');
});

test('123,301 songs: opened within 3 seconds, every search within 200 ms', () => {
  // The best of three tries counts, because other programs run too.
  const { songs, guids, files } = manySongs(), data = writeSongList(songs), took = (go) => { const t = performance.now(), value = go(); return [performance.now() - t, value]; };
  const [opening, l] = took(() => { const x = new Library({ songs: readSongList(data), guids, location: '/Volumes/STICK' }); x.setFiles(files); x.page(); return x; });
  assert.ok(opening < 3000, `opening took ${opening} ms`);
  assert.equal(l.page().counts.all, new Set(songs.map((s, i) => s.guid ?? i)).size);
  const doc = { songs: [{ guid: id(7), title: 'Mine', artist: 'Me', bpm: 1, ms: 1, mp3: '/x.mp3' }], shows: [id(7)], removed: [], changed: [id(7)] };
  const [first] = took(() => l.page({ sort: 'artist' }));
  assert.ok(first < 1500, `the first order by artist took ${first} ms`);
  for (const q of [{ filter: 'all' }, { filter: 'all', text: 'night' }, { filter: 'none' }, { filter: 'all', from: 90000 }, { filter: 'all', doc }, { filter: 'all', sort: 'show' }, { filter: 'all', sort: 'artist', doc }, { text: 'zzz' }]) {
    const tries = [0, 1, 2].map(() => took(() => l.page(q))), ms = Math.min(...tries.map(([t]) => t)), [, r] = tries[0];
    assert.ok(ms < 200, `${JSON.stringify(q)} took ${ms} ms`);
    assert.ok(r.rows.length <= 60);
  }
});

test('a file with an ID that this project does not know is matched by its path and name', () => {
  const songs = [entry(null, 'Open', 'A', '/x/Open.mp3'), entry(id(1), 'Has its own', 'B', '/x/Own.mp3')], l = new Library({ location: '/Volumes/S', guids: new Set([id(3)]), songs });
  l.setFiles([file('Open.mp3', { title: 'Open', id: id(2) }), file('Own.mp3', { title: 'Has its own', id: id(4) }), file('Other/Open.mp3', { title: 'Open', id: id(3) })]);
  assert.deepEqual(l.page({ filter: 'all', text: 'open' }).rows.map((r) => [r.title, r.listed, r.state]).sort(), [['Open', false, 'show'], ['Open', true, 'none']]);
  assert.equal(l.find(id(1)).state, 'missing', 'an entry with an ID never takes a file with another one');
});

test('names of songs may start with any sign, only folders of the system are left out', async () => {
  const dir = path.join(work, 'signs'), noise = Buffer.alloc(4000, 3);
  for (const n of ['$ave Me.mp3', '~ Wave ~.mp3', '.hidden.mp3', '$RECYCLE.BIN/x.mp3', 'A/$1000.mp3']) { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), noise); }
  const { files, known } = await scan(dir);
  assert.deepEqual(files.map((f) => f.file).sort(), ['$ave Me.mp3', 'A/$1000.mp3', '~ Wave ~.mp3']);
  assert.deepEqual(remembered(known), files, 'the list can be shown again before the next look');
});

test('songs with the same file name and artist are not mixed up, and none is left out', () => {
  const l = new Library({ location: '/Volumes/S', guids: new Set(), songs: [entry(null, 'Alpha', 'Band', '/Users/dj/Old/01.mp3')] }), beta = file('Album2/01.mp3', { title: 'Beta', artist: 'Band', id: id(7) }), rows = () => l.page({ filter: 'all' }).rows.map((r) => [r.title, r.state]).sort();
  l.setFiles([beta]); assert.deepEqual(rows(), [['Alpha', 'missing'], ['Beta', 'none']]);
  l.setFiles([file('Album1/01.mp3', { title: 'Alpha', artist: 'Band' }), beta]); assert.deepEqual(rows(), [['Alpha', 'none'], ['Beta', 'none']]);
});

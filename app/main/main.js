// The part of the app that reads and writes files. The window only asks for things by name (see preload.js).
// Work that is not saved yet is kept in the app's own folder. Into a location the app only writes when the person saves (see core/saving.js).
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Receiver } from '../core/artnet.js';
import { Library, scan } from '../core/library.js';
import { lookAt, newPlace, openPlace, ownForCopy, savePlace } from '../core/location.js';
import { forStick, readTags } from '../core/mp3.js';
import { pictureOf, rangesOf } from '../core/picture.js';
import { exportTo, newProject, openShow, originalOf, previewShow, withPositions } from '../core/project.js';
import { backups, hashOf, plainly, repairAll, SaveError } from '../core/saving.js';
import { applyLights, describeCues, emptySetup } from '../core/setup.js';

let window = null, leaving = false;
/** The open project: { key, dir, location, base, seen, library, name, dirty, run }. `dir` is null until it is saved for the first time. */
let now = null;
const own = (...n) => { const d = path.join(app.getPath('userData'), ...n); fs.mkdirSync(d, { recursive: true }); return d; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const writeJson = (file, value) => { fs.writeFileSync(`${file}.new`, JSON.stringify(value)); fs.renameSync(`${file}.new`, file); };
const workFile = (key) => { if (!/^[0-9A-F-]{36}$/.test(key)) throw new Error('Unknown project'); return path.join(own('projects'), `${key}.json`); };
const settings = (more) => { const file = path.join(own(), 'app.json'), all = { ...readJson(file), ...more }; if (more) writeJson(file, all); return all; };
const store = (location) => (key) => backups(path.join(own('backups'), key), location);
/** Before anything in a location is read or written: puts saves right that were cut off. Says whether there was one. */
const mend = (location) => { let done = null; try { done = location && repairAll(own('backups'), location); } catch (e) { throw plainly(e, location); } if (done && now?.seen && now.location === location) for (const [file, hash] of Object.entries(done)) { const n = path.basename(file), mine = path.dirname(path.join(location, file)); if (mine === now.dir) now.seen[n] = hash; else if (n === 'project.json' && mine === now.dir.replace(/\.ssproj$/i, '.djlights')) now.seen.own = hash; } return !!done; };
const tell = (what, value) => { if (window && !window.isDestroyed()) window.webContents.send(what, value); };
const pick = async (options) => { const r = await dialog.showOpenDialog(window, options); return r.canceled ? null : r.filePaths; };
const pickFolder = async (options) => (await pick({ properties: ['openDirectory', 'createDirectory'], ...options }))?.[0] ?? null;

/** SoundSwitch shows as they were when they were opened. An edited show refers to its original. */
const originalPath = (hash) => { if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('Unknown show'); return path.join(own('originals'), `${hash}.ssfile`); };
function originalFile(from) {
  const mine = originalPath(from.hash), beside = now?.dir && path.join(now.dir.replace(/\.ssproj$/i, '.djlights'), 'originals', `${from.hash}.ssfile`);
  if (!fs.existsSync(mine) && beside && fs.existsSync(beside)) { const data = fs.readFileSync(beside); if (hashOf(data) === from.hash) fs.writeFileSync(mine, data); }
  if (!fs.existsSync(mine)) throw new Error('The SoundSwitch original of this show is missing. Restore a backup');
  return fs.readFileSync(mine);
}

const keep = (doc, dirty) => { now.dirty = dirty; now.drop = false; now.name = doc.name; writeJson(workFile(now.key), { format: 2, name: doc.name, dir: now.dir, location: now.location, seen: now.seen, dirty, doc }); };
const about = () => ({ key: now.key, name: now.name, location: now.location, dir: now.dir, saved: !!now.dir, cues: now.base ? describeCues(now.base.setup) : [], songs: now.base?.songs.length ?? 0 });

/** Looks for the music in the location while the person is already working. */
async function look() {
  const mine = now, file = path.join(own('scan'), `${now.key}.json`);
  now.library = new Library({ songs: now.base?.songs, guids: now.base?.guids, location: now.location });
  if (!now.location) { mine.scanning = false; return; }
  mine.scanning = true;
  const stop = () => now !== mine;
  const { files, known } = await scan(mine.location, { known: readJson(file) ?? {}, stop, tell: (found) => tell('library', { scanning: true, found }) });
  if (stop()) return;
  mine.files = files; mine.library.setFiles(files); mine.scanning = false;
  writeJson(file, known);
  tell('library', { scanning: false, found: files.length });
}

/** Changes that the person did not want to save go away only now, when something else really opens. A project that was never saved is put aside, not deleted. */
function letGo() {
  if (!now?.drop) return;
  now.drop = false;
  if (now.dir) writeJson(workFile(now.key), { ...readJson(workFile(now.key)), dirty: false }); else fs.renameSync(workFile(now.key), legacyName(now.key));
}
/** Opens a project folder. Work from last time that was not saved is there again. `old` is what the first version of the app kept. */
function use(dir, location, old = null, mended = false) {
  const cut = mend(location) || mended;
  there(dir);
  const o = openPlace(dir, location, { before: now?.base?.dir === dir ? now.base : null, old });
  letGo();
  const work = readJson(workFile(o.key));
  // Bringing an old version's work along counts as not saved: it is only in the app so far.
  const saved = old ? openPlace(dir, location).doc : o.doc, mine = work?.dirty ? work : null, dirty = !!mine || (!!old && (old.shows.length > 0 || old.songs.length > 0 || JSON.stringify(old.lights) !== JSON.stringify(saved.lights) || JSON.stringify(o.doc.positions) !== JSON.stringify(saved.positions)));
  const doc = mine ? { ...withPositions(mine.doc, o.base), base: dir } : o.doc;
  now = { key: o.key, dir, location, base: o.base, seen: mine?.seen ?? o.seen, name: doc.name, dirty };
  keep(doc, dirty);
  settings({ last: o.key });
  look();
  return { doc, saved: dirty ? (mine ? o.doc : saved) : doc, dirty, about: about(), notes: mine ? [cut ? 'The last save was cut off. Nothing is lost, your changes are still here' : 'Your unsaved changes are still here'] : cut ? ['The last save was cut off. Everything is in order again', ...o.notes] : o.notes };
}
function useNew(doc, location = null, dirty = true) {
  letGo();
  now = { key: doc.id, dir: null, location, base: null, seen: null, name: doc.name, dirty };
  keep(doc, dirty); settings({ last: doc.id }); look();
  return { doc, saved: null, dirty: true, about: about(), notes: [] };
}
/** What a person chose: one project is opened at once, several have to be chosen from, and where there is none a new one can be made. */
function openFolder(folder) {
  let { location, projects } = lookAt(folder);
  const mended = mend(location);
  if (mended && fs.existsSync(folder)) ({ location, projects } = lookAt(folder));
  if (projects.length === 1) return use(projects[0].dir, location, null, mended);
  return projects.length ? { choose: projects, location } : { none: true, location };
}
const legacyName = (key) => `${workFile(key).slice(0, -5)}.old`;
function openWork(key) {
  const work = readJson(workFile(key));
  if (!work) throw new Error('This project is not there any more');
  if (work.doc) return work.dir ? there(work.dir) && use(work.dir, work.location) : useNew(work.doc, work.location);
  // Made with the first version of the app.
  const r = work.base ? there(work.base) && use(work.base, lookAt(work.base).location, work) : useNew({ stages: [], removed: [], ...withPositions(work), version: 2 });
  if (work.base) fs.renameSync(workFile(key), legacyName(key));
  return r;
}
const there = (dir) => { if (!fs.existsSync(dir)) throw new SaveError('missing', 'This location is not connected. Connect it and try again'); return true; };

/** Title, artist and ID of an MP3. `wanted` is set when it belongs to a song from the list. */
function songFrom(file, wanted) {
  if (path.extname(file).toLowerCase() !== '.mp3') throw new Error(`“${path.basename(file)}” is not an MP3`);
  const data = fs.readFileSync(file), tags = readTags(data), title = tags.title || path.basename(file, path.extname(file)), artist = tags.artist || 'Unknown';
  let guid;
  try { ({ guid } = forStick(data, { title, artist }, wanted)); } catch (e) { throw new Error(/not look like/.test(e.message) ? `“${path.basename(file)}” is not a working MP3` : `“${path.basename(file)}”: ${e.message}`); }
  // A song of the list without an ID can be meant with its whole path.
  const entry = !wanted && !tags.id && now.library?.entryAt(file);
  if (entry) return { guid, title: entry.title || title, artist: entry.artist || artist, mp3: file, tagged: false, listed: true, entry: entry.from, bpm: entry.bpm, first: entry.first, ms: entry.ms, steady: entry.steady };
  const known = now.base?.songs.find((s) => s.guid === guid);
  return { guid, title, artist, mp3: file, tagged: !!tags.id, ...(known ? { listed: true, title: known.title || title, artist: known.artist || artist, bpm: known.beats[0]?.bpm ?? known.bpm, first: Math.max(1, Math.round((known.beats[0]?.first ?? 0) * 1000)), ms: known.ms } : {}) };
}
const mp3s = { filters: [{ name: 'MP3', extensions: ['mp3'] }] };
const readAll = (files) => { const songs = [], wrong = []; for (const f of files) try { songs.push(songFrom(f)); } catch (e) { wrong.push(e.message); } return { songs, wrong }; };

function saveNow(doc, { force = false } = {}) {
  mend(now.location);
  const r = savePlace({ doc, dir: now.dir, location: now.location, seen: now.seen, before: now.base, force, originalFile, store: store(now.location) }), first = now.key !== r.key, old = now.key;
  Object.assign(now, { base: r.base, seen: r.seen, key: r.key });
  const listed = new Set(r.base.songs.map((s) => s.guid));
  // The songs are where they were saved to, and what was removed is gone.
  const next = { ...doc, base: now.dir, name: path.basename(now.dir).slice(0, -7), removed: [], songs: doc.songs.map(({ entry, ...s }) => ({ ...s, ...(entry && !listed.has(s.guid) ? { entry } : {}), ...(r.mp3s[s.guid] ? { mp3: r.mp3s[s.guid] } : {}) })) };
  keep(next, false); settings({ last: r.key });
  if (first) fs.rmSync(workFile(old), { force: true });
  if (!r.unchanged) look();
  return { doc: next, about: about(), unchanged: r.unchanged, report: r.report };
}
/** Where somebody wanted to save last, to try another name there. */
let tried = null;
/** A complete copy that can be written to, even when what it is made from cannot. */
function copyAll(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const n of fs.readdirSync(from)) {
    const a = path.join(from, n), b = path.join(to, n), s = fs.statSync(a);
    if (s.isDirectory()) copyAll(a, b); else { fs.writeFileSync(b, fs.readFileSync(a)); fs.utimesSync(b, s.atime, s.mtime); }
  }
}
/** Saves under a name in a place where it was not before. An opened project is copied completely first, then saved there. */
function saveTo(doc, location, name) {
  tried = location;
  mend(location);
  const dir = newPlace(location, name), before = { ...now }, from = now.dir;
  if (from) there(from);
  try {
    if (from) {
      const temp = `${dir}.new`;
      fs.rmSync(temp, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dir), { recursive: true });
      try { copyAll(from, temp); fs.renameSync(temp, dir); } catch (e) { fs.rmSync(temp, { recursive: true, force: true }); throw e; }
      const o = openPlace(dir, location);
      Object.assign(now, { dir, location, base: o.base, seen: o.seen, key: o.key });
    } else Object.assign(now, { dir, location, seen: null });
    const r = saveNow(doc), old = from && readJson(workFile(before.key));
    // The changes are in the copy now, so the project they were made in is as it was saved.
    if (old && before.key !== now.key) { const f = workFile(before.key), { atime, mtime } = fs.statSync(f); writeJson(f, { ...old, dirty: false }); fs.utimesSync(f, atime, mtime); }
    return r;
  } catch (e) {
    now = before;
    // Only what was just made here goes away again.
    if (from) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* The place is not there any more */ }
    throw plainly(e, location);
  }
}

const receiver = new Receiver({ tell: (s) => tell('live', s), data: (v) => tell('dmx', v) });
const setupOf = (doc) => applyLights(now.base?.setup ?? emptySetup(doc.id, doc.name), doc.lights, doc.id);

const actions = {
  start: () => { const { last } = settings(), work = last && readJson(workFile(last)); return { reopen: work && (!(work.dir ?? work.base) || fs.existsSync(work.dir ?? work.base)) ? last : null }; },
  recent: () => fs.readdirSync(own('projects')).filter((n) => n.endsWith('.json')).map((n) => ({ n, at: fs.statSync(path.join(own('projects'), n)).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, 12).flatMap(({ n }) => {
    const w = readJson(path.join(own('projects'), n)), dir = w?.dir ?? w?.base ?? null;
    return w?.name ? [{ id: n.slice(0, -5), name: w.name, folder: dir ? w.location ?? path.dirname(dir) : null, there: !dir || fs.existsSync(dir), unsaved: w.doc ? w.dirty || !dir : !dir || w.shows?.length > 0 }] : [];
  }),
  create: (name, location = null) => useNew(newProject(String(name).trim() || 'My lights'), location),
  open: async (folder = null) => { const dir = folder ?? await pickFolder({ message: 'Choose a stick, a music folder or a SoundSwitch project', buttonLabel: 'Open' }); return dir ? openFolder(dir) : null; },
  openProject: (dir, location) => use(dir, location),
  openRecent: (id) => openWork(id),
  close: () => { letGo(); now = null; settings({ last: null }); receiver.stop(); },
  /** The person does not want to save. Nothing is thrown away before something else opens, because they can still change their mind. */
  discard: () => { if (now) now.drop = true; },
  reload: () => { const { dir, location, key } = now; there(dir); fs.rmSync(workFile(key), { force: true }); return use(dir, location); },
  leave: () => { if (now?.drop) { letGo(); settings({ last: now.dir ? now.key : null }); } leaving = true; window.close(); },
  keep: (doc, dirty) => { if (now) keep(doc, dirty); },

  save: async (doc, options = {}) => {
    if (now.dir) return saveNow(doc, options);
    const location = now.location ?? await pickFolder({ message: 'Where should this project go? Choose the stick or your music folder', buttonLabel: 'Save here' });
    return location ? saveTo(doc, lookAt(location).location, doc.name) : null;
  },
  /** `again`: in the same place as before, because the name was taken there. */
  saveAs: async (doc, name, again = false) => { const location = again ? tried : await pickFolder({ defaultPath: now.location ?? undefined, message: 'Where should it go? Choose the stick or your music folder', buttonLabel: 'Save here' }); return location ? saveTo(doc, lookAt(location).location, name) : null; },
  export: async (doc) => {
    const where = await pickFolder({ defaultPath: app.getPath('desktop'), buttonLabel: 'Create here', message: 'Where should the copy go?' });
    if (!where) return null;
    if (now.dir) there(now.dir);
    const stamp = new Date().toLocaleString('sv-SE').slice(0, 16).replace(':', '.');
    let out = path.join(where, `${doc.name.replace(/[\\/:]/g, '-')} copy ${stamp}`);
    for (let i = 2; fs.existsSync(out); i++) out = out.replace(/( \(\d+\))?$/, ` (${i})`);
    const full = { ...doc, base: now.dir };
    return exportTo(full, out, originalFile, ownForCopy(full, now.base, originalFile));
  },
  backups: () => (now.dir ? store(now.location)(now.key).list().filter((b) => !b.start) : []),
  restore: (id) => { there(now.dir); mend(now.location); const { dir, location, key } = now; try { store(location)(key).restore(id); } catch (e) { throw plainly(e, location); } fs.rmSync(workFile(key), { force: true }); return use(dir, location); },
  reveal: (file = null) => shell.showItemInFolder(file ?? now.dir ?? now.location),

  songs: (what, doc) => ({ ...now.library.page({ ...what, doc }), scanning: !!now.scanning }),
  /** Everything about one song that a new show needs. */
  song: (key, doc) => {
    const row = now.library.find(key, doc);
    if (!row) throw new Error('This song is not in the list any more');
    const { guid, title, artist, bpm, first, ms, steady, listed, entry, mp3 } = row;
    if (!mp3 && !guid) return { title, artist, bpm, first, ms, steady, listed, entry, needsFile: true };
    const made = mp3 && /\.mp3$/i.test(mp3) ? songFrom(mp3, guid ?? undefined) : null;
    if (guid) return { guid, title, artist, bpm, first, ms, steady, listed, ...(made ? { mp3 } : {}) };
    // An entry without an ID gets the one of the file. Tempo and first beat in the list count.
    return { ...made, ...(listed ? { title, artist, bpm, first, ms, steady, listed: true, entry } : {}) };
  },
  pickSongs: async () => { const files = await pick({ properties: ['openFile', 'multiSelections'], ...mp3s }); return files ? readAll(files) : null; },
  addFiles: (files) => readAll(files),
  /** The MP3 for a song of the list whose file is missing. */
  attach: async (guid) => {
    const file = (await pick({ properties: ['openFile'], ...mp3s }))?.[0];
    if (!file) return null;
    const s = songFrom(file, guid ?? undefined);
    if (guid ? s.guid !== guid : s.listed || now.base?.guids.has(s.guid)) throw new Error('This MP3 belongs to another song. Choose the right one');
    return s;
  },
  readSong: (file) => { if (path.extname(file).toLowerCase() !== '.mp3') throw new Error('Only MP3 files can be played'); if (!fs.existsSync(file)) throw new Error('The music file is not there any more'); return fs.readFileSync(file); },

  openShow: (doc, guid) => { const { data, show } = openShow(doc, now.base, guid), to = originalPath(show.from.hash), s = now.base.songs.find((x) => x.guid === guid); if (!fs.existsSync(to)) fs.writeFileSync(to, data); const row = now.library.find(guid); return { show, song: { guid, title: s?.title ?? 'Song without a name', artist: s?.artist ?? '', ms: s?.ms ?? 0, listed: true, ...(row?.mp3 && /\.mp3$/i.test(row.mp3) ? { mp3: row.mp3 } : {}) } }; },
  original: (from) => originalOf(originalFile(from)),
  /** What the live picture needs: the show as it would be saved right now. */
  preview: (doc, show) => { const made = previewShow(doc, now.base, show, originalFile); return { picture: pictureOf(made, doc.lights), ranges: rangesOf(made.setup, doc.lights) }; },
  ranges: (doc) => rangesOf(setupOf(doc), doc.lights),
  live: (on) => (on ? receiver.start() : receiver.stop()),
};
for (const [name, go] of Object.entries(actions)) ipcMain.handle(name, async (_, ...args) => {
  try { return { ok: true, value: await go(...args) }; } catch (e) { return { ok: false, message: e.message, code: e.code ?? null }; }
});

const item = (label, what, accelerator) => ({ label, accelerator, click: () => tell('menu', what) }), line = { type: 'separator' };
const menu = () => Menu.setApplicationMenu(Menu.buildFromTemplate([
  { role: 'appMenu' },
  { label: 'File', submenu: [item('New…', 'new', 'Cmd+N'), item('Open…', 'open', 'Cmd+O'), line, item('Save', 'save', 'Cmd+S'), item('Save As…', 'saveAs', 'Cmd+Shift+S'), item('Export a Copy…', 'export'), item('Restore a Backup…', 'restore'), line, item('Show in Finder', 'reveal'), line, { role: 'close' }] },
  { label: 'Edit', submenu: [item('Undo', 'undo', 'Cmd+Z'), item('Redo', 'redo', 'Cmd+Shift+Z'), line, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
  { label: 'View', submenu: [item('Songs', 'songs', 'Cmd+1'), item('Stage', 'stage', 'Cmd+2'), item('Live', 'live', 'Cmd+3'), line, { role: 'togglefullscreen' }] },
  { role: 'windowMenu' },
]));

app.whenReady().then(() => {
  menu();
  window = new BrowserWindow({ width: 1320, height: 860, minWidth: 1000, minHeight: 640, titleBarStyle: 'hiddenInset', backgroundColor: nativeTheme.shouldUseDarkColors ? '#17161a' : '#ffffff', webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  // The window asks what should happen with unsaved changes, and calls `leave` when that is settled.
  window.on('close', (e) => { if (!leaving && now && !window.webContents.isCrashed()) { e.preventDefault(); tell('menu', 'close'); } });
  window.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());

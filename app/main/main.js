// The part of the app that reads and writes files. The window only asks for things by name (see preload.js).
// Work that is not saved yet is kept in the app's own folder. Into a location the app only writes when the person saves (see core/saving.js).
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Receiver } from '../core/artnet.js';
import { marked, unmarked } from '../core/changes.js';
import { deviceOf, madeFor, searchDevices, shownDevice } from '../core/devices.js';
import { Library, remembered, scan } from '../core/library.js';
import { findAgain, lookAt, newPlace, openPlace, ownFolder, ownForCopy, savePlace } from '../core/location.js';
import { Mine } from '../core/mine.js';
import { forStick, readTags } from '../core/mp3.js';
import { explain, pictureOf, rangesOf } from '../core/picture.js';
import { copyFolder, exportTo, inside, newProject, openShow, originalOf, previewShow, slashes, withPositions } from '../core/project.js';
import { backups, hashOf, inWords, markOf, plainly, repairAll, SaveError } from '../core/saving.js';
import { applyLights, describeCues, emptySetup, mainVenue, takenOver } from '../core/setup.js';

let window = null, leaving = false;
/** The open project: { key, id, dir, location, base, seen, library, files, scanning, turn, name, dirty, drop, beside }. `dir` is null until it is saved for the first time.
 * `beside` are folders that can have the originals of SoundSwitch shows: the app's own one can still have an old name, or be with the project this one was copied from. */
let now = null;
const own = (...n) => { const d = path.join(app.getPath('userData'), ...n); fs.mkdirSync(d, { recursive: true }); return d; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const writeJson = (file, value) => { fs.writeFileSync(`${file}.new`, JSON.stringify(value)); fs.renameSync(`${file}.new`, file); };
const workFile = (key) => { if (!/^[0-9A-F-]{36}$/.test(key)) throw new Error('Unknown project'); return path.join(own('projects'), `${key}.json`); };
const settings = (more) => { const file = path.join(own(), 'app.json'), all = { ...readJson(file), ...more }; if (more) writeJson(file, all); return all; };
const store = (location) => (key) => backups(path.join(own('backups'), key), location);
/** Before anything in a location is read or written: puts a save right that was cut off. Gives what repairAll says. */
let mendedSave = null;
const mend = (location) => { try { const save = location && markOf(location), r = location ? repairAll(own('backups'), location) : null; if (r) mendedSave = save; return r; } catch (e) { throw plainly(e, location); } };
/** The same before a save. As long as a save that was cut off waits for a locked place, nothing new goes on top of it. */
const mendFirst = (location) => { if (mend(location) === 'locked') throw new SaveError('readonly', 'This location cannot be written to. Choose Save As, or unlock it'); };
const CUT = {
  back: 'The last save was cut off. Everything in the project is as it was before it', done: 'The last save was cut off. Everything is in order again',
  left: 'The last save was cut off, and the project was changed since. It stays as it is. Restore a backup has it from before',
  locked: 'The last save was cut off. Unlock this location and open the project again', elsewhere: 'A save from another Mac was cut off here. Open the project on that Mac to put it right',
};
/** The devices the person made, in the app's own folder. */
let ownDevices = null;
const shelf = () => (ownDevices ??= new Mine(path.join(own(), 'my-devices.json')));
/** Takes in the devices that came with a project, but only those that its lights are. */
const takeIn = (made, doc) => { const used = new Set(Object.values(doc.devices ?? {}).flatMap((x) => [x.id, x.from?.id])); shelf().take((Array.isArray(made) ? made : []).filter((d) => used.has(d?.id))); };
/** Said once when the list could not be read. */
const listLost = () => { const lost = shelf().damaged; shelf().damaged = false; return lost ? ['Something in the list of your own devices is damaged, and was put aside. Those that this project uses are here'] : []; };
const tell = (what, value) => { if (window && !window.isDestroyed()) window.webContents.send(what, value); };
const pick = async (options) => { const r = await dialog.showOpenDialog(window, options); return r.canceled ? null : r.filePaths; };
const pickFolder = async (options) => (await pick({ properties: ['openDirectory', 'createDirectory'], ...options }))?.[0] ?? null;

/** SoundSwitch shows as they were when they were opened. An edited show refers to its original. */
const originalPath = (hash) => { if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('Unknown show'); return path.join(own('originals'), `${hash}.ssfile`); };
function originalFile(from) {
  const mine = originalPath(from.hash);
  for (const folder of now?.dir ? [ownFolder(now.dir, now.base?.id), ...(now.beside ?? [])] : []) { const file = path.join(folder ?? '', 'originals', `${from.hash}.ssfile`); if (!folder || fs.existsSync(mine) || !fs.existsSync(file)) continue; const data = fs.readFileSync(file); if (hashOf(data) === from.hash) fs.writeFileSync(mine, data); }
  if (!fs.existsSync(mine)) throw new Error('The SoundSwitch original of this show is missing. Restore a backup');
  return fs.readFileSync(mine);
}

const keep = (doc, dirty) => { now.dirty = dirty; now.drop = false; now.name = doc.name; now.id = doc.id; writeJson(workFile(now.key), { format: 2, project: now.base?.id ?? null, name: doc.name, dir: now.dir, location: now.location, seen: now.seen, dirty, made: madeFor(doc.devices), doc }); };
const about = () => ({ location: now.location, saved: !!now.dir, cues: now.base ? describeCues(now.base.setup, now.id) : [] });

/** Looks for the music in the location while the person is already working. What was found before is there until then. */
async function look() {
  const mine = now, turn = mine.turn = {}, file = path.join(own('scan'), `${mine.key}.json`), before = readJson(file) ?? {};
  mine.library = new Library({ songs: mine.base?.songs, guids: mine.base?.guids, location: mine.location });
  mine.scanning = !!mine.location;
  if (!mine.location) return;
  mine.files ??= remembered(before); mine.library.setFiles(mine.files);
  // The project can be closed, saved or have another place before this is through. Then another run does it.
  const stop = () => now !== mine || mine.turn !== turn;
  const { files, known } = await scan(mine.location, { known: before, stop, tell: (found) => { if (!stop()) tell('library', { scanning: true, found }); } });
  if (stop()) return;
  mine.files = files; mine.library.setFiles(files); mine.scanning = false;
  writeJson(file, known);
  tell('library', { scanning: false, found: files.length });
}
/** After a save, songs have the ID they were given and can be in a new place. */
function noteSaved(songs) {
  const at = new Map(songs.filter((s) => s.mp3 && inside(now.location, s.mp3)).map((s) => [slashes(inside(now.location, s.mp3)), s])), had = new Set(now.files?.map((f) => f.file));
  now.files = [...(now.files ?? []).map((f) => (at.has(f.file) && now.base.guids.has(at.get(f.file).guid) ? { ...f, id: at.get(f.file).guid } : f)), ...[...at].filter(([file]) => !had.has(file)).map(([file, s]) => ({ file, mp3: true, title: s.title, artist: s.artist, id: now.base.guids.has(s.guid) ? s.guid : null }))];
}

/** Changes that the person did not want to save go away only now, when something else really opens. A project that was never saved is put aside, not deleted. */
function letGo() {
  if (!now?.drop) return;
  now.drop = false;
  if (now.dir) writeJson(workFile(now.key), { ...readJson(workFile(now.key)), dirty: false }); else fs.renameSync(workFile(now.key), legacyName(now.key));
}
/** Opens a project folder. Work from last time that was not saved is there again. `old` is what the first version of the app kept. */
function use(dir, location, old = null, mended = null) {
  const cut = mend(location) ?? mended;
  there(dir);
  const o = openPlace(dir, location, { before: now?.base?.dir === dir ? now.base : null, old });
  letGo();
  adopt(o, cut);
  takeIn(o.made, o.doc);
  const work = readJson(workFile(o.key));
  // Bringing an old version's work along counts as not saved: it is only in the app so far.
  const saved = old ? openPlace(dir, location).doc : o.doc, mine = work?.dirty ? work : null;
  if (mine) takeIn(mine.made, mine.doc);
  const dirty = !!mine || (!!old && (old.shows.length > 0 || old.songs.length > 0 || JSON.stringify(old.lights) !== JSON.stringify(saved.lights) || JSON.stringify(o.doc.positions) !== JSON.stringify(saved.positions)));
  const doc = mine ? { ...withPositions(mine.doc, o.base), base: dir, name: o.base.name } : o.doc;
  now = { key: o.key, dir, location, base: o.base, seen: mine?.seen ?? o.seen, name: doc.name, dirty, beside: [o.folder] };
  keep(doc, dirty);
  settings({ last: o.key });
  look();
  const fine = !cut || cut === 'back' || cut === 'done', notes = mine ? [cut && fine ? 'The last save was cut off. Nothing is lost, your changes are still here' : 'Your unsaved changes are still here', ...(fine ? [] : [CUT[cut]])] : [...(cut ? [CUT[cut]] : []), ...o.notes];
  notes.push(...listLost());
  return { doc, saved: dirty ? (mine ? o.doc : saved) : doc, dirty, about: about(), notes };
}
function useNew(doc, location = null, dirty = true) {
  letGo();
  now = { key: doc.id, dir: null, location, base: null, seen: null, name: doc.name, dirty };
  keep(doc, dirty); settings({ last: doc.id }); look();
  return { doc, saved: null, dirty: true, about: about(), notes: listLost() };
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
  if (work.doc && !work.dir) { takeIn(work.made, work.doc); return useNew(work.doc, work.location); }
  if (work.doc) { const cut = mend(work.location), at = follow(work, key); return use(at?.base.dir ?? work.dir, work.location, null, cut); }
  // Made with the first version of the app.
  const r = work.base ? there(work.base) && use(work.base, lookAt(work.base).location, work) : useNew({ stages: [], removed: [], ...withPositions(work), version: 2 });
  if (work.base) fs.renameSync(workFile(key), legacyName(key));
  return r;
}
/** A project that got another name in its place is found again by its ID, and the work that is kept for it goes along. */
function follow(work, key) {
  const dir = findAgain(work.dir, work.location, work.project);
  if (!dir) return null;
  const o = openPlace(dir, work.location), to = workFile(o.key), seen = work.seen && { ...work.seen, own: o.seen.own };
  if (work.dirty && readJson(to)?.dirty) fs.renameSync(workFile(key), legacyName(key)); else { if (work.dirty) writeJson(to, { ...work, dir, seen }); fs.rmSync(workFile(key), { force: true }); }
  return { ...o, seen };
}
/**
 * A stick can come back under another path: when a folder with its name was left behind, the Mac calls it "STICK 1". Then it gets the work and the
 * backups that are kept for it: when the old path is gone, the name fits, and either the files are what they were or the save that was cut off
 * there was one of this project. A second stick can be just the same, so nothing is taken away from the old path.
 */
function adopt(o, cut) {
  const to = workFile(o.key), rel = (location, dir) => path.relative(location, dir).normalize('NFC'), counted = (a, b) => a === b || (a.startsWith(`${b} `) && /^\d+$/.test(a.slice(b.length + 1)));
  const alike = (...dirs) => { const [a, b] = dirs.map((d) => path.basename(d).normalize('NFC')); return counted(a, b) || counted(b, a); };
  if (!o.base.id || fs.existsSync(to)) return;
  for (const n of fs.readdirSync(own('projects')).filter((x) => x.endsWith('.json'))) {
    const w = readJson(path.join(own('projects'), n)), key = n.slice(0, -5);
    if (w?.project !== o.base.id || !w.doc || !w.dir || !w.location || fs.existsSync(w.dir) || rel(w.location, w.dir) !== rel(o.location, o.base.dir) || !alike(w.location, o.location)) continue;
    if (!isDeepStrictEqual(w.seen, o.seen) && !(cut && mendedSave && store(o.location)(key).has(mendedSave))) continue;
    const songs = w.doc.songs.map((s) => { const at = s.mp3 && inside(w.location, s.mp3); return at ? { ...s, mp3: path.join(o.location, at) } : s; }), [from, there] = [key, o.key].map((k) => path.join(own('backups'), k));
    if (fs.existsSync(from) && !fs.existsSync(there)) fs.cpSync(from, there, { recursive: true });
    if (w.dirty) writeJson(to, { ...w, dir: o.base.dir, location: o.location, doc: { ...w.doc, base: o.base.dir, songs } });
    return;
  }
}
const reachable = (work) => { const dir = work.dir ?? work.base; return !dir || fs.existsSync(dir) || !!(work.dir && findAgain(work.dir, work.location, work.project)); };
const there = (dir) => { if (!fs.existsSync(dir)) throw new SaveError('missing', 'This location is not connected. Connect it and try again'); return true; };

/** Title, artist and ID of an MP3. `wanted` is set when it belongs to a song from the list. */
async function songFrom(file, wanted) {
  if (path.extname(file).toLowerCase() !== '.mp3') throw new Error(`“${path.basename(file)}” is not an MP3`);
  const data = await fs.promises.readFile(file), tags = readTags(data), title = tags.title || path.basename(file, path.extname(file)), artist = tags.artist || 'Unknown';
  let guid;
  try { ({ guid } = forStick(data, { title, artist }, wanted)); } catch (e) { throw new Error(/not look like/.test(e.message) ? `“${path.basename(file)}” is not a working MP3` : `“${path.basename(file)}”: ${e.message}`); }
  // A song of the list without an ID can be meant with its whole path. An ID that this project does not know says nothing else.
  const known = now?.base?.songs.find((s) => s.guid === guid), entry = !wanted && !known && !now?.base?.guids.has(guid) && now?.library?.entryAt(file);
  if (entry) return { guid, title: entry.title || title, artist: entry.artist || artist, mp3: file, listed: true, entry: entry.from, bpm: entry.bpm, first: entry.first, ms: entry.ms, steady: entry.steady };
  return { guid, title, artist, mp3: file, ...(known ? { listed: true, title: known.title || title, artist: known.artist || artist, bpm: known.beats[0]?.bpm ?? known.bpm, first: Math.max(1, Math.round((known.beats[0]?.first ?? 0) * 1000)), ms: known.ms } : {}) };
}
const mp3s = { filters: [{ name: 'MP3', extensions: ['mp3'] }] };
const readAll = async (files) => { const songs = [], wrong = []; for (const f of files) try { songs.push(await songFrom(f)); } catch (e) { wrong.push(inWords(e)); } return { songs, wrong }; };

function saveNow(doc, { force = false } = {}) {
  mendFirst(now.location);
  if (now.seen) { const o = follow({ ...readJson(workFile(now.key)), dir: now.dir, location: now.location, project: now.base?.id, seen: now.seen, dirty: true }, now.key); if (o) Object.assign(now, { dir: o.base.dir, base: o.base, seen: o.seen, key: o.key, beside: [...(now.beside ?? []), o.folder] }); }
  const had = now.base?.guids, setup = now.base?.setup, r = savePlace({ doc, dir: now.dir, location: now.location, seen: now.seen, before: now.base, force, originalFile, store: store(now.location) }), first = now.key !== r.key, old = now.key;
  Object.assign(now, { base: r.base, seen: r.seen, key: r.key });
  const listed = new Set(r.base.songs.map((s) => s.guid));
  // The songs are where they were saved to, and what was removed is gone.
  const next = { ...doc, lights: unmarked(doc.lights), nextId: Math.max(doc.nextId ?? 0, mainVenue(r.base.setup).nextRow), base: now.dir, name: path.basename(now.dir).slice(0, -7), removed: [], back: [], songs: doc.songs.map(({ entry, ...s }) => ({ ...s, ...(entry && !listed.has(s.guid) ? { entry } : {}), ...(r.mp3s[s.guid] ? { mp3: r.mp3s[s.guid] } : {}) })) };
  keep(next, false); settings({ last: r.key });
  if (first) fs.rmSync(workFile(old), { force: true });
  if (!r.unchanged) { noteSaved(next.songs); look(); }
  let switches = []; try { if (setup) switches = takenOver(setup, r.base.setup, doc.lights, now.id); } catch { /* Everything is saved already, and this is only a hint. */ }
  return { doc: next, about: about(), unchanged: r.unchanged, lost: r.lost, switches, replaced: doc.shows.filter((s) => !s.from && had?.has(s.song)).map((s) => s.song) };
}
/** Where somebody wanted to save last, to try another name there. */
let tried = null;
/** Saves under a name in a place where it was not before. An opened project is copied completely first, then saved there. */
function saveTo(doc, location, name) {
  tried = location;
  mendFirst(location);
  const dir = newPlace(location, name), before = { ...now }, from = now.dir;
  if (from) there(from);
  try {
    if (from) {
      const temp = `${dir}.new`;
      fs.rmSync(temp, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dir), { recursive: true });
      try { copyFolder(from, temp); fs.renameSync(temp, dir); } catch (e) { fs.rmSync(temp, { recursive: true, force: true }); throw e; }
      const o = openPlace(dir, location);
      Object.assign(now, { dir, location, base: o.base, seen: o.seen, key: o.key, beside: [...(before.beside ?? []), o.folder], ...(location === before.location ? {} : { files: null }) });
    } else Object.assign(now, { dir, location, seen: null, ...(location === before.location ? {} : { files: null }) });
    const r = saveNow(doc), old = from && readJson(workFile(before.key));
    // The changes are in the copy now, so the project they were made in is as it was saved.
    if (old && before.key !== now.key) { const f = workFile(before.key), { atime, mtime } = fs.statSync(f); writeJson(f, { ...old, dirty: false }); fs.utimesSync(f, atime, mtime); }
    // Nothing new had to be written, but the songs around it can be others.
    if (r.unchanged) look();
    return r;
  } catch (e) {
    now = before; look();
    // Only what was just made here goes away again.
    if (from) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* The place is not there any more */ }
    throw plainly(e, location);
  }
}

/** Players always use the same port. Only the tests take another one. */
const receiver = new Receiver({ ...(process.env.DJ_ARTNET_PORT ? { port: Number(process.env.DJ_ARTNET_PORT) } : {}), tell: (s) => tell('live', s), data: (v) => tell('dmx', v) });
const setupOf = (doc) => applyLights(now.base?.setup ?? emptySetup(doc.id, doc.name), doc.lights, doc.id, doc.devices);

const actions = {
  start: () => { const { last } = settings(), work = last && readJson(workFile(last)); return { reopen: work && reachable(work) ? last : null }; },
  recent: () => fs.readdirSync(own('projects')).filter((n) => n.endsWith('.json')).map((n) => ({ n, at: fs.statSync(path.join(own('projects'), n)).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, 12).flatMap(({ n }) => {
    const w = readJson(path.join(own('projects'), n)), dir = w?.dir ?? w?.base ?? null;
    return w?.name ? [{ id: n.slice(0, -5), name: w.name, folder: dir ? w.location ?? path.dirname(dir) : null, there: reachable(w), unsaved: w.doc ? w.dirty || !dir : !dir || w.shows?.length > 0 }] : [];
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
  restore: (id) => { there(now.dir); mend(now.location); const { dir, location, key } = now; let left; try { ({ left } = store(location)(key).restore(id)); } catch (e) { throw plainly(e, location); } fs.rmSync(workFile(key), { force: true }); return { ...use(dir, location), left }; },
  reveal: (file = null) => shell.showItemInFolder(file ?? now.dir ?? now.location),

  songs: (what, doc) => ({ ...now.library.page({ ...what, doc }), scanning: !!now.scanning }),
  /** Everything about one song that a new show needs. */
  song: async (key, doc) => {
    const row = now.library.find(key, doc);
    if (!row) throw new Error('This song is not in the list any more');
    const { guid, title, artist, bpm, first, ms, steady, listed, entry, mp3 } = row;
    if (!mp3 && !guid) return { title, artist, bpm, first, ms, steady, listed, entry, needsFile: true };
    const made = mp3 && /\.mp3$/i.test(mp3) ? await songFrom(mp3, guid ?? undefined) : null;
    if (guid) return { guid, title, artist, bpm, first, ms, steady, listed, ...(made ? { mp3 } : {}) };
    // An entry without an ID gets the one of the file. Tempo and first beat in the list count.
    return { ...made, ...(listed ? { title, artist, bpm, first, ms, steady, listed: true, entry } : {}) };
  },
  pickSongs: async () => { const files = await pick({ properties: ['openFile', 'multiSelections'], ...mp3s }); return files; },
  addFiles: (files) => readAll(files),
  /** The MP3 for a song of the list whose file is missing. */
  attach: async (guid) => {
    const file = (await pick({ properties: ['openFile'], ...mp3s }))?.[0];
    if (!file) return null;
    const s = await songFrom(file, guid ?? undefined);
    if (guid ? s.guid !== guid : s.listed || now.base?.guids.has(s.guid)) throw new Error('This MP3 belongs to another song. Choose the right one');
    return s;
  },
  readSong: (file) => { if (path.extname(file).toLowerCase() !== '.mp3') throw new Error('Only MP3 files can be played'); if (!fs.existsSync(file)) throw new Error('The music file is not there any more'); return fs.promises.readFile(file); },

  /** A show that is to lose its changes with the next save is opened as SoundSwitch made it. */
  openShow: (doc, guid) => { const was = doc.back?.find((f) => f.guid === guid), { data, show } = openShow(doc, now.base, guid, was ? originalFile(was) : null), to = originalPath(show.from.hash), s = now.base.songs.find((x) => x.guid === guid); if (!fs.existsSync(to)) fs.writeFileSync(to, data); const row = now.library.find(guid); return { show, song: { guid, title: s?.title ?? 'Song without a name', artist: s?.artist ?? '', ms: s?.ms ?? 0, listed: true, ...(row?.mp3 && /\.mp3$/i.test(row.mp3) ? { mp3: row.mp3 } : {}) } }; },
  original: (from) => originalOf(originalFile(from)),
  /** What the live picture needs: the show as it would be saved right now. */
  preview: (doc, show) => { const made = previewShow(doc, now.base, show, originalFile); return { picture: pictureOf(made, doc.lights), ranges: rangesOf(made.setup, doc.lights) }; },
  /** Which devices the lights are, and what their values mean. */
  known: (doc) => explain(setupOf(doc), doc.lights, doc.devices),
  /** Earlier versions of the lights, each with the types its relays have before a save. Undo needs them after it. */
  marked: (doc, all) => { const seen = new Map(); return all.map((lights) => { const key = JSON.stringify(lights.map((l) => [l.id, l.parts])); if (!seen.has(key)) { let types = {}; try { types = explain(setupOf({ ...doc, lights }), lights, doc.devices).types; } catch { /* Lights that cannot be saved stay as they are. */ } seen.set(key, types); } return marked(lights, seen.get(key)); }); },
  /** Devices from the library. With `light` only those that it can be, and without a text those of its maker. */
  devices: (text, light = null, maker = null) => searchDevices(String(text), 40, { light, maker }),
  device: (id, light = null) => shownDevice(id, light),
  /** Everything about a device, to change it or to begin one of your own with it. */
  wholeDevice: (id) => deviceOf(id),
  keepDevice: (device, light = null) => shownDevice(shelf().keep(device).id, light),
  dropDevice: (id) => shelf().drop(id),
  networkSettings: () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork'),
  live: (on) => (on ? receiver.start() : receiver.stop()),
};
for (const [name, go] of Object.entries(actions)) ipcMain.handle(name, async (_, ...args) => {
  try { return { ok: true, value: await go(...args) }; } catch (e) { return { ok: false, message: inWords(e), code: e.code ?? null }; }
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
  menu(); shelf();
  window = new BrowserWindow({ width: 1320, height: 860, minWidth: 1000, minHeight: 640, titleBarStyle: 'hiddenInset', backgroundColor: nativeTheme.shouldUseDarkColors ? '#17161a' : '#ffffff', webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  // The window asks what should happen with unsaved changes, and calls `leave` when that is settled.
  window.on('close', (e) => { if (!leaving && now && !window.webContents.isCrashed()) { e.preventDefault(); tell('menu', 'close'); } });
  window.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());

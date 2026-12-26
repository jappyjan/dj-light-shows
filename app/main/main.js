// The part of the app that reads and writes files. The window only asks for things by name (see preload.js).
// Work in progress is kept in the app's own folder. An opened project is only read, never changed.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { forStick, readTags } from '../core/mp3.js';
import { exportTo, newProject, openBase, openedProject } from '../core/project.js';

let window = null, base = null; // `base` is the opened project of the current one, if it has any
const folder = () => { const d = path.join(app.getPath('userData'), 'projects'); fs.mkdirSync(d, { recursive: true }); return d; };
const fileOf = (id) => { if (!/^[0-9A-F-]{36}$/.test(id)) throw new Error('Unknown project'); return path.join(folder(), `${id}.json`); };
const store = (doc) => { const to = fileOf(doc.id), temp = `${to}.new`; fs.writeFileSync(temp, JSON.stringify(doc)); fs.renameSync(temp, to); };
const load = (id) => JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const about = () => (base ? { songs: base.songs.length, withShow: base.songs.filter((s) => s.hasShow).length } : null);
const pick = async (options) => { const r = await dialog.showOpenDialog(window, options); return r.canceled ? null : r.filePaths[0]; };

function useBase(dir) {
  base = openBase(dir);
  const fresh = { ...openedProject(base), setupHash: hash(base.setupFile) };
  if (!fs.existsSync(fileOf(fresh.id))) return { doc: fresh, base: about() };
  const doc = load(fresh.id);
  // The project was changed somewhere else since: its lights count, our songs and shows stay.
  if (doc.setupHash !== fresh.setupHash) return { doc: { ...fresh, songs: doc.songs, shows: doc.shows }, base: about(), note: 'The lights of this project were changed outside this app. The app now shows them as they are in the project.' };
  return { doc: { ...doc, base: base.dir, name: base.name }, base: about() };
}

/** Title, artist and ID of an MP3. `wanted` is set when it belongs to a song from the list. */
function songFrom(file, wanted) {
  const data = fs.readFileSync(file), tags = readTags(data), title = tags.title || path.basename(file, path.extname(file)), artist = tags.artist || '';
  const { guid } = forStick(data, { title, artist: artist || 'Unknown' }, wanted);
  return { guid, title, artist: artist || 'Unknown', mp3: file, hadId: !!tags.id };
}
const mp3Filter = { properties: ['openFile'], filters: [{ name: 'MP3', extensions: ['mp3'] }] };

const actions = {
  recent: () => fs.readdirSync(folder()).filter((n) => n.endsWith('.json')).map((n) => ({ at: fs.statSync(path.join(folder(), n)).mtimeMs, n })).sort((a, b) => b.at - a.at).slice(0, 8).flatMap(({ n, at }) => {
    try { const d = load(n.slice(0, -5)); return [{ id: d.id, name: d.name, opened: !!d.base, there: !d.base || fs.existsSync(d.base), lights: d.lights.length, shows: d.shows.length, at }]; } catch { return []; }
  }),
  create: (name) => { base = null; const doc = newProject(String(name).trim() || 'My lights'); store(doc); return { doc, base: null }; },
  open: async () => {
    const dir = await pick({ properties: ['openDirectory'], message: 'Choose the stick, its SoundSwitch folder or one project (.ssproj)' });
    if (!dir) return null;
    const r = useBase(dir); store(r.doc); return r;
  },
  openRecent: (id) => { const doc = load(id); if (doc.base) { const r = useBase(doc.base); store(r.doc); return r; } base = null; return { doc, base: null }; },
  save: (doc) => store(doc),
  search: (text) => {
    if (!base) return { hits: [], more: 0 };
    const words = text.toLowerCase().split(/\s+/).filter(Boolean), seen = new Set(), hits = base.songs.filter((s) => { if (!s.guid || seen.has(s.guid)) return false; const t = `${s.artist} ${s.title}`.toLowerCase(); if (!words.every((w) => t.includes(w))) return false; seen.add(s.guid); return true; });
    hits.sort((a, b) => b.hasShow - a.hasShow);
    return { more: Math.max(0, hits.length - 60), hits: hits.slice(0, 60).map((s) => ({ guid: s.guid, title: s.title, artist: s.artist, bpm: s.beats[0]?.bpm ?? s.bpm, first: Math.max(1, Math.round((s.beats[0]?.first ?? 0) * 1000)), ms: s.ms, hasShow: s.hasShow, steady: s.beats.length === 1 })) };
  },
  addSong: async () => {
    const file = await pick(mp3Filter);
    if (!file) return null;
    const s = songFrom(file), known = base?.songs.find((x) => x.guid === s.guid);
    return { ...s, listed: !!known, hasShow: !!known?.hasShow };
  },
  attachSong: async (guid) => {
    const file = await pick(mp3Filter);
    if (!file) return null;
    if (songFrom(file, guid).guid !== guid) throw new Error('This MP3 belongs to another song: it carries a different SoundSwitch ID');
    return file;
  },
  readSong: (file) => { if (path.extname(file).toLowerCase() !== '.mp3') throw new Error('Only MP3 files'); if (!fs.existsSync(file)) throw new Error(`The file is not there any more: ${file}`); return fs.readFileSync(file); },
  export: async (doc) => {
    const where = await pick({ properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('desktop'), buttonLabel: 'Create here', message: 'Where should the folder with the files for the stick go?' });
    if (!where) return null;
    const stamp = new Date().toLocaleString('sv-SE').slice(0, 16).replace(':', '.');
    let out = path.join(where, `${doc.name.replace(/[\\/:]/g, '-')} for the stick ${stamp}`);
    for (let i = 2; fs.existsSync(out); i++) out = out.replace(/( \(\d+\))?$/, ` (${i})`);
    return exportTo(doc, out);
  },
  reveal: (file) => shell.showItemInFolder(file),
};
for (const [name, go] of Object.entries(actions)) ipcMain.handle(name, async (_, ...args) => {
  try { return { ok: true, value: await go(...args) }; } catch (e) { return { ok: false, message: e.message }; }
});

app.whenReady().then(() => {
  window = new BrowserWindow({ width: 1320, height: 860, minWidth: 1000, minHeight: 640, titleBarStyle: 'hiddenInset', backgroundColor: '#15171c', webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  window.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());

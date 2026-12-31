// A location is the folder a person opens: a stick, a music folder, a SoundSwitch folder or one project. This finds the projects in it, puts
// together what the app knows about one, and saves into it.
//
// What SoundSwitch has no place for (stages, parts, looks, beat effects, which device a light is, what is connected to a relay) is in a folder beside the project, `<name>.djlights/`:
//   project.json              { format, id, name, files: { file in the .ssproj: its hash when we saved }, made, doc }
//                             `made`: the devices a person made themselves that lights in it are (see mine.js)
//   originals/<hash>.ssfile   shows as SoundSwitch made them, because an edited show refers to its original
// It belongs to the project with the same ID, so a new name does not lose it.
import fs from 'node:fs';
import path from 'node:path';
import { projectsIn } from '../../poc/src/project.js';
import { follow, moveKeys, unmarked } from './changes.js';
import { madeFor } from './devices.js';
import { DOES } from './lights.js';
import { cleaned } from './mine.js';
import { safeName } from './mp3.js';
import { buildFiles, inside, openBase, openedProject, projectId, SETUP, slashes, SONGS, withPositions } from './project.js';
import { hashOf, SaveError } from './saving.js';
import { describe, describePositions, guidFrom } from './setup.js';
import { fitStages, KINDS, onStage } from './stage.js';
import { cutOff, checkedWired, fitWired, isWired } from './wired.js';

export const FORMAT = 1;
const ID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;
const showName = (guid) => `{${guid}}.ssfile`;

/** What a person chose, as { location, projects: [{ dir, name }] }. */
export function lookAt(folder) {
  const dir = path.resolve(folder);
  if (!fs.existsSync(dir)) throw new SaveError('missing', 'This location is not connected');
  if (!fs.statSync(dir).isDirectory()) throw new Error('Choose a folder');
  const up = path.dirname(dir), named = (d) => path.basename(d).toLowerCase() === 'soundswitch';
  if (dir.toLowerCase().endsWith('.ssproj')) return { location: named(up) ? path.dirname(up) : up, projects: [{ dir, name: path.basename(dir).slice(0, -7) }] };
  return { location: named(dir) ? up : dir, projects: projectsIn(dir).map((d) => ({ dir: d, name: path.basename(d).slice(0, -7) })) };
}

/** Work and backups are kept per project and place, so that two copies of one project never mix. */
const keyFor = (dir, id) => guidFrom('place', id ?? '', dir.normalize('NFC'));
export const keyOf = (base) => keyFor(base.dir, base.id);

const nameFor = (dir) => dir.replace(/\.ssproj$/i, '.djlights'), rawOwn = (folder) => { try { return JSON.parse(fs.readFileSync(path.join(folder, 'project.json'), 'utf8')); } catch { return null; } };
/** Where the app's own files of a project are. When another project left its folder under this name, this one gets a number. */
export function ownFolder(dir, id) {
  const other = (f) => { const o = rawOwn(f); return !!(id && o?.id && o.id !== id); };
  let folder = nameFor(dir);
  for (let i = 2; other(folder); i++) folder = nameFor(dir).replace(/\.djlights$/, ` (${i}).djlights`);
  return folder;
}
function readOwn(folder) {
  const file = path.join(folder, 'project.json');
  if (!fs.existsSync(file)) return null;
  let own;
  try { own = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { own = null; }
  if (own?.format > FORMAT) throw new Error('This project was saved by a newer version of this app. Update the app first');
  if (!Array.isArray(own?.doc?.songs) || !Array.isArray(own.doc.shows)) throw new SaveError('damaged', 'The app’s own file of this project is damaged');
  return { ...own, folder };
}
/** The app's own data of a project: beside it, or under an old name of the same project. */
function findOwn(base) {
  const mine = ownFolder(base.dir, base.id), fits = (o) => o && (!base.id || !o.id || o.id === base.id);
  let own = null;
  // The project itself is fine without it, so a damaged one must not be in the way.
  try { own = readOwn(mine); } catch (e) { if (e.code !== 'damaged') throw e; return { damaged: true }; }
  if (fits(own)) return own;
  if (!base.id) return null;
  const up = path.dirname(base.dir), others = fs.readdirSync(up).filter((n) => /\.djlights$/i.test(n) && path.join(up, n) !== mine).map((n) => { try { return readOwn(path.join(up, n)); } catch { return null; } }).filter((o) => o?.id === base.id);
  const alone = (o) => !fs.existsSync(o.folder.replace(/\.djlights$/i, '.ssproj'));
  return others.find(alone) ?? others[0] ?? null;
}

/** A show is the same whether its file is written in small or capital letters. */
const isShow = (n) => /^\{[0-9A-F-]{36}\}\.ssfile$/i.test(n), inList = (n) => (isShow(n) ? `${n.slice(0, 38).toUpperCase()}.ssfile` : n);
/** All files in a folder and below it. Links are left out, they can lead anywhere. */
const filesIn = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => { const n = path.join(rel, e.name); return e.isDirectory() ? filesIn(dir, n) : e.isFile() ? [n] : []; });
/** The hashes of everything a save could replace. */
function look(base) {
  const seen = { [SETUP]: hashOf(base.setupFile), [SONGS]: hashOf(base.songFile) };
  for (const n of fs.readdirSync(base.dir)) if (isShow(n)) seen[inList(n)] = hashOf(fs.readFileSync(path.join(base.dir, n)));
  const own = path.join(ownFolder(base.dir, base.id), 'project.json');
  seen.own = fs.existsSync(own) ? hashOf(fs.readFileSync(own)) : null;
  return seen;
}

const all = (x, ...names) => names.every((n) => Number.isFinite(x?.[n])), lists = (x) => (Array.isArray(x) ? x : []), entries = (o) => Object.entries(o && typeof o === 'object' ? o : {});
/** Whether the lights in the app's own file are any. When not, those of the project count. */
const isLight = (l) => all(l, 'id', 'address', 'size') && typeof l.name === 'string' && lists(l.parts).length > 0 && l.parts.every((p) => all(p, 'row') && typeof p.name === 'string' && Array.isArray(p.channels) && p.channels.every((c) => all(c, 'at') && typeof c.name === 'string' && Object.hasOwn(DOES, c.does)));
/** The stages without anything that cannot be drawn. */
const stagesIn = (list) => lists(list).filter((s) => typeof s?.id === 'string' && typeof s.name === 'string').map((s) => ({
  ...s, items: lists(s.items).filter((i) => typeof i?.id === 'string' && Object.hasOwn(KINDS, i.kind) && all(i, 'x', 'y', 'z', 'w', 'h', 'd', 'turn', 'lean')),
  places: Object.fromEntries(entries(s.places).filter(([, p]) => all(p, 'x', 'y', 'z')).map(([k, p]) => [k, all(p.on, 's') && typeof p.on.item === 'string' ? p : { ...p, on: null }])),
}));
/** A device a person made, as it was when a light of it was added, or nothing when it is damaged. */
const copyOf = (d) => { try { return d ? { made: cleaned(d) } : {}; } catch { return {}; } };
/** What is in the app's own file. It can come from anywhere, so nothing in it may lead out of the location, and what is damaged is left out. */
function checked(doc, location) {
  const songs = doc.songs.filter((s) => ID.test(s?.guid)).map(({ file, mp3, ...s }) => { const at = typeof file === 'string' && /\.mp3$/i.test(file) && path.join(location, ...file.split('/')); return at && inside(location, at) ? { ...s, mp3: at } : s; });
  const devices = Object.fromEntries(entries(doc.devices).filter(([id, d]) => /^\d+$/.test(id) && d && typeof d === 'object').map(([id, { id: device, mode, from, like }]) => [id, { ...(typeof device === 'string' && typeof mode === 'string' ? { id: device, mode } : device === null ? { id: null } : {}), ...(typeof from?.id === 'string' && typeof from.mode === 'string' ? { from: { id: from.id, mode: from.mode, ...copyOf(from.made) } } : {}), ...(Number.isInteger(like) ? { like } : {}) }]));
  const { lights, stages, positions, ...rest } = doc;
  return { ...rest, songs, ...(lists(lights).length && lights.every(isLight) ? { lights } : {}), ...(stages ? { stages: stagesIn(stages) } : {}), ...(Array.isArray(positions) ? { positions: positions.filter((p) => p && typeof p === 'object' && typeof p.name === 'string') } : {}), ...(doc.devices ? { devices } : {}), ...(doc.wired ? { wired: checkedWired(doc.wired) } : {}), shows: doc.shows.filter((s) => Array.isArray(s?.blocks) && (s.song == null || ID.test(s.song)) && (!s.from || (ID.test(s.from.guid) && /^[0-9a-f]{64}$/.test(s.from.hash)))).map((s) => ({ ...s, blocks: s.blocks.filter((b) => typeof b?.track === 'string' && all(b, 'from', 'to')), ...(s.parts ? { parts: lists(s.parts).filter((p) => all(p, 'from', 'to')).map((p) => (p.own ? { ...p, own: Object.fromEntries(entries(p.own).filter(([, b]) => b && typeof b === 'object')) } : p)) } : {}) })) };
}

/**
 * The lights as they are in the project now, where another program changed them: { lights, moved, check }. What a channel does that SoundSwitch
 * has no number for is a guess there, so what somebody said about it in this app stays. A channel is known by its name: `moved` says where one
 * is now, { "row/at": "row/at" or null }, and `check` names the lights where something is connected to another channel than before, or to none.
 */
function withSaid(fresh, ours, wired) {
  const old = new Map(ours.flatMap((l) => l.parts.map((p) => [p.row, p.channels]))), moved = new Map(), check = new Set(), once = (list, c) => list.filter((x) => x.name === c.name).length === 1;
  const lights = fresh.map((l) => ({ ...l, parts: l.parts.map((p) => {
    const was = old.get(p.row) ?? [], key = (c) => `${p.row}/${c.at}`, from = (c) => {
      const here = was.find((x) => x.at === c.at), there = here?.name !== c.name && once(was, c) && once(p.channels, c) ? was.find((x) => x.name === c.name) : null;
      // With a new name, and the old one nowhere: it was only called something else.
      return there ?? (here && (here.name === c.name || !p.channels.some((x) => x.name === here.name)) ? here : null);
    }, list = p.channels.map((c) => [c, from(c)]);
    for (const x of was) { const now = list.find(([, y]) => y === x)?.[0]; if (now?.at === x.at) continue; moved.set(key(x), now ? key(now) : null); if (isWired(wired?.[key(x)])) check.add(l.name); }
    return { ...p, channels: list.map(([c, x]) => (DOES[c.does] || !x ? c : x.name === c.name && !DOES[x.does] ? { ...c, does: x.does } : isWired(wired?.[key(x)]) ? { ...c, does: 'relay' } : c)) };
  }) }));
  return { lights, moved, check: [...check] };
}
/** The positions of the project, and after them those that were made in this app. */
const joined = (fresh, ours = []) => [...fresh, ...ours.filter((p) => p.own && !fresh.some((x) => x.id === p.id))];

/**
 * Opens one project: { doc, base, location, seen, key, notes, folder, made }. `old` is what an earlier version of the app kept for it.
 * Lights that were changed elsewhere count as they are in the project. A show that was changed elsewhere is opened as it is in the file, and
 * our version stays as a show without a song. `folder` is where the app's own files are, which can still have an old name.
 */
export function openPlace(dir, location, { before = null, old = null } = {}) {
  const base = openBase(dir, before), seen = look(base), found = findOwn(base), own = found?.damaged ? null : found, fresh = openedProject(base), notes = [], key = keyOf(base), folder = own?.folder ?? null;
  if (found?.damaged) notes.push('The app’s own file here is damaged, so stages and looks are missing. A backup may still have them');
  if (!own) return { doc: old ? { ...withPositions(old, base), version: 2, stages: old.stages ?? [], removed: old.removed ?? [], back: [], base: dir, name: base.name } : fresh, base, location, seen, key, notes, folder };
  const doc = { ...fresh, ...checked(own.doc, location), version: 2, base: dir, name: base.name, removed: [], back: [] };
  if (own.files?.[SETUP] !== seen[SETUP]) {
    const { lights, moved, check } = withSaid(fresh.lights, doc.lights, doc.wired);
    if (moved.size) { Object.assign(doc, moveKeys(doc, (k) => (moved.has(k) ? moved.get(k) : k))); doc.shows = doc.shows.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.track !== 'gone') })); }
    Object.assign(doc, { lights, ...(doc.devices ? { devices: Object.fromEntries(Object.entries(doc.devices).filter(([id]) => fresh.lights.some((l) => String(l.id) === id))) } : {}), positions: joined(fresh.positions, doc.positions) });
    notes.push('The lights were changed outside this app. You see them as they are in the project');
    // Blocks on a light or channel that is not there any more would keep the show from being saved.
    const { doc: left, lost } = follow(doc, { ...doc, lights: null }, null);
    Object.assign(doc, left, doc.wired ? { wired: doc.wired } : {});
    if (lost) notes.push(`${lost === 1 ? 'One block' : `${lost} blocks`} went with lights or channels that are gone`);
    if (check.length) notes.push(`Check what is connected to ${check.map((n) => `“${n}”`).join(' and ')}`);
  }
  const wired = fitWired(doc.wired, doc.lights), cut = wired === doc.wired ? [] : cutOff(doc.wired, wired, doc.lights);
  if (doc.wired) doc.wired = wired;
  if (cut.length) notes.push(`${cut.map((n) => `“${n}”`).join(', ')}: not connected any more, because looks turn that channel on. If it is still plugged in there, change that`);
  // A number that the project uses is never given to another light.
  doc.nextId = Math.max(fresh.nextId, doc.nextId ?? 0);
  // What was saved by an earlier version can have a place for a relay box, which is not drawn any more.
  if (doc.stages?.length) doc.stages = fitStages(doc.stages, onStage(doc.lights, doc.wired));
  let away = 0;
  doc.shows = doc.shows.map((s) => {
    const name = s.song && showName(s.song);
    if (!name || !own.files?.[name] || seen[name] === own.files[name]) return s;
    away++;
    return { ...s, song: null, was: s.song, name: `${s.name} (your version)` };
  });
  if (away) notes.push(`${away === 1 ? 'A show was' : `${away} shows were`} changed outside this app. Your ${away === 1 ? 'version is' : 'versions are'} under “Shows without a song”`);
  return { doc, base, location, seen, key, notes, folder, made: own.made };
}

/** Always in the same order, so that the same content gives the same file. */
const ordered = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
/** The app's own files of a project, as { path: data }. Songs are named by their place in the location. */
function ownFiles(doc, base, id, folder, hashes, mp3s, location, originalFile) {
  const { base: _, name: __, removed: ___, version: ____, back: _____, ...rest } = doc, dir = ownFolder(folder, id), files = {};
  const made = madeFor(doc.devices), songs = doc.songs.map(({ mp3, entry, ...s }) => { const file = mp3s[s.guid] ?? (mp3 && location && inside(location, mp3)); return { ...s, ...(file ? { file: slashes(file) } : {}) }; });
  files[path.join(dir, 'project.json')] = Buffer.from(`${JSON.stringify({ format: FORMAT, id, name: doc.name, files: ordered(hashes), ...(made.length ? { made } : {}), doc: ordered({ ...rest, lights: unmarked(doc.lights), songs }) }, null, 1)}\n`);
  for (const s of doc.shows) if (s.from) files[path.join(dir, 'originals', `${s.from.hash}.ssfile`)] = originalFile(s.from);
  return files;
}
/** What the channels are used for. SoundSwitch's files only have a guess about some of them. */
const uses = (lights) => JSON.stringify(lights.map((l) => l.parts.map((p) => p.channels.map((c) => c.does))));
/** Whether there is anything that SoundSwitch's own files do not say. */
const plain = (doc, setup) => !Object.keys(doc.devices ?? {}).length && !Object.keys(doc.wired ?? {}).length && !doc.shows.length && !doc.songs.length && !doc.stages?.length && (!setup || uses(describe(setup)) === uses(doc.lights)) && (!setup || !doc.positions || describePositions(setup).every((p) => doc.positions.some((x) => x.id === p.id)));

/** The projects in a folder that have this ID. A copy made in the Finder has the same one. */
const withId = (folder, id) => projectsIn(folder).filter((d) => { try { return projectId(fs.readFileSync(path.join(d, '.ssproj'), 'utf8')) === id; } catch { return false; } });
/** A project that is not where it was: under a new name in the same place, or null. `id` is the one in its own file. */
export function findAgain(dir, location, id) {
  if (!id || fs.existsSync(dir) || !fs.existsSync(location)) return null;
  const same = withId(location, id);
  return same.length === 1 ? same[0] : null;
}

/** The name of a new project folder, or a message why it cannot be used. */
export function newPlace(location, name) {
  const safe = safeName(name, 'My lights', 100), dir = path.join(location, 'SoundSwitch', `${safe}.ssproj`);
  // A project that got another name can have left its own folder here.
  if (fs.existsSync(dir) || fs.existsSync(nameFor(dir))) throw new SaveError('exists', `The name “${safe}” is taken here. Choose another one`);
  return dir;
}

/**
 * Saves into the location. `seen` is what the files were like when they were opened: if someone else changed one that would be replaced, it
 * stops with the code "outside" unless `force` is set. Gives { base, seen, key, mp3s, lost, backup,
 * unchanged }: `mp3s` says where the songs are now, `lost` which ones have no file any more.
 */
export function savePlace({ doc, dir, location, seen, before = null, force = false, originalFile, store }) {
  if (!fs.existsSync(location)) throw new SaveError('missing', 'The location is not connected. Your work is kept. Connect it and save again');
  const first = !fs.existsSync(dir);
  if (first && seen) throw new SaveError('missing', 'The project is not in its place any more. Put it back and save again. Your work is kept');
  // What was added to the song list elsewhere is kept: our changes go on top of the list as it is now.
  const base = first ? null : openBase(dir, before), named = { ...doc, base: first ? null : dir, name: path.basename(dir).slice(0, -7) };
  const { files, gone, mp3s, lost, folder, setup } = buildFiles(named, base, originalFile, { location });
  const id = base?.id ?? (first ? doc.id : null), hashes = {}, own = path.relative(location, ownFolder(dir, id));
  if (base) for (const n of [SETUP, ...doc.shows.filter((s) => s.song).map((s) => showName(s.song))]) { const d = files[path.join(folder, n)]; if (d) hashes[n] = hashOf(d); else if (fs.existsSync(path.join(dir, n))) hashes[n] = hashOf(fs.readFileSync(path.join(dir, n))); }
  else for (const [n, d] of Object.entries(files)) if (path.dirname(n) === folder && (path.basename(n) === SETUP || path.basename(n).startsWith('{'))) hashes[path.basename(n)] = hashOf(d);
  const ownName = path.join(own, 'project.json'), other = base && findOwn(base), known = other?.damaged ? null : other;
  if (!plain(doc, setup) || known) {
    for (const [n, d] of Object.entries(ownFiles(named, base, id, path.join(location, folder), hashes, mp3s, location, originalFile))) { const rel = path.relative(location, n), at = path.join(location, rel); if (!fs.existsSync(at) || !fs.readFileSync(at).equals(d)) files[rel] = d; }
    // Beside a project that has a new name now, its folder still has the old one. With a copy of the project here it can belong to that.
    if (known && known.folder !== ownFolder(dir, id) && !fs.existsSync(known.folder.replace(/\.djlights$/i, '.ssproj')) && !withId(path.dirname(dir), id).some((d) => d !== dir)) for (const n of filesIn(known.folder)) gone.push(path.relative(location, path.join(known.folder, n)));
  }
  if (base && seen && !force) {
    const now = look(base), names = new Map([...Object.keys(files), ...gone].filter((n) => path.dirname(n) === folder || n === ownName).map((n) => [n === ownName ? 'own' : inList(path.basename(n)), n])), wrote = store(keyFor(dir, id)).wrote();
    // What this app wrote itself is not from outside, also when it was cut off before it could remember that.
    const other = [...names].filter(([n, file]) => (now[n] ?? null) !== (seen[n] ?? null) && (now[n] ?? null) !== wrote[file]).map(([n]) => n);
    if (other.length) throw new SaveError('outside', 'This project was changed outside this app since you opened it', { files: other });
  }
  const written = [...Object.keys(files), ...gone];
  const backup = written.length ? store(keyFor(dir, id)).commit(files, gone, { name: named.name, why: 'save' }) : null;
  const after = openBase(dir, base ?? before);
  return { base: after, seen: look(after), key: keyOf(after), mp3s: Object.fromEntries(Object.entries(mp3s).map(([g, f]) => [g, path.join(location, f)])), lost, written, backup, unchanged: !written.length };
}

/** The app's own files for a complete copy, so that the copy can be opened and changed too. */
export const ownForCopy = (doc, base, originalFile) => (folder, files, mp3s) => {
  if (plain(doc, base?.setup)) return {};
  const hashes = {};
  for (const n of [SETUP, ...doc.shows.filter((s) => s.song).map((s) => showName(s.song))]) { const d = files[path.join(folder, n)] ?? (base && fs.existsSync(path.join(base.dir, n)) ? fs.readFileSync(path.join(base.dir, n)) : null); if (d) hashes[n] = hashOf(d); }
  return ownFiles({ ...doc, songs: doc.songs.map(({ mp3, ...s }) => s) }, base, base?.id ?? doc.id, folder, hashes, mp3s, null, originalFile);
};

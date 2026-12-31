// A project of the app, and how it becomes the files for a stick. A new project and an opened one are the same thing here: a list of
// lights, songs and shows. The only difference is `base`: the folder of the opened project, or null.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { findProjects } from '../../poc/src/project.js';
import { addToSongList, giveSongId, readSongList, writeSongList } from '../../poc/src/song-list.js';
import { readScript, writeScript } from '../../poc/src/script.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { compile, isEmpty, lastBeat } from './looks.js';
import { applyBlocks, editable, partsOf, putCues, timing, usable } from './original.js';
import { LOOP_COUNT, newLoops } from './loops.js';
import { fileName, forStick, tagsIn } from './mp3.js';
import { DOES, problems } from './lights.js';
import { hashOf } from './saving.js';
import { applyLights, applyPositions, describe, describePositions, emptySetup, guidFrom, mainVenue, typeOf, valueCues } from './setup.js';
import { readSetup, writeSetup } from './setup-format.js';
import { buildShow, darkLoop, endingFor } from './show.js';
import { tracksOf, valueStates } from './timeline.js';

export const SETUP = 'SoundSwitchVenues.bin', SONGS = 'SoundSwitchTrackMap.bin';

export const newProject = (name, seed = `${Date.now()} ${Math.random()}`) => withPositions({ version: 2, id: guidFrom('project', name, seed), name, base: null, lights: [], nextId: 3, songs: [], shows: [], stages: [], removed: [], back: [] });
/** Projects saved by the first version of the app have no positions yet. */
export const withPositions = (doc, base = null) => (doc.positions ? doc : { ...doc, positions: describePositions(base?.setup ?? emptySetup(doc.id, doc.name)) });

/** The ID in a project's own file, or null. */
export const projectId = (data) => { try { return /[0-9A-F-]{36}/i.exec(JSON.parse(data).id)?.[0].toUpperCase() ?? null; } catch { return null; } };

/** What is in a project folder. Only reads. `before` is the same project from earlier: a song list that did not change is not read again. */
export function openBase(folder, before = null) {
  const found = findProjects(folder);
  if (found.length > 1) throw new Error(`There is more than one project here. Choose one of these folders itself:\n${found.map((d) => path.basename(d)).join('\n')}`);
  const [dir] = found, read = (n) => fs.readFileSync(path.join(dir, n)), whole = (go) => { try { return go(); } catch (e) { if (e.code && e.code !== 'ENOENT') throw e; const x = new Error(/version \d+ is not known/.test(e.message) ? 'This project is from a SoundSwitch version that this app does not know yet' : 'This project is damaged or not complete. Use a copy of it that works'); x.cause = e; throw x; } };
  const [setupFile, songFile] = whole(() => [read(SETUP), read(SONGS)]), setup = whole(() => readSetup(setupFile));
  if (!writeSetup(setup).equals(setupFile)) throw new Error('The light setup of this project has parts that are not understood yet, so it cannot be opened safely');
  const shows = new Set(fs.readdirSync(dir).flatMap((n) => /^\{([0-9A-F-]{36})\}\.ssfile$/i.exec(n)?.[1].toUpperCase() ?? []));
  const list = before?.songFile.equals(songFile) ? before.songs : whole(() => readSongList(songFile)), own = path.join(dir, '.ssproj');
  return { dir, id: fs.existsSync(own) ? projectId(fs.readFileSync(own, 'utf8')) : null, name: path.basename(dir).slice(0, -7), setup, setupFile, songFile, guids: shows, songs: list.map((s) => (s.hasShow === shows.has(s.guid) ? s : { ...s, hasShow: shows.has(s.guid) })) };
}

export function openedProject(base) {
  const v = mainVenue(base.setup);
  return { version: 2, id: guidFrom('opened', v.guid), name: base.name, base: base.dir, lights: describe(base.setup), nextId: v.nextRow, songs: [], shows: [], stages: [], removed: [], back: [], positions: describePositions(base.setup) };
}

const showFile = (base, guid) => fs.readFileSync(path.join(base.dir, `{${guid}}.ssfile`));
/**
 * A show that SoundSwitch made, ready for the timeline. `data` is its file, which has to be kept: the edited show refers to it. With `original` it is
 * made from that instead of the file in the project.
 */
export function openShow(doc, base, guid, original = null) {
  const song = base.songs.find((s) => s.guid === guid), data = original ?? showFile(base, guid), show = readScript(data), venue = mainVenue(base.setup).guid;
  timing(show);
  const tracks = editable(doc.lights, show, venue);
  return { data, show: { id: `original ${guid}`, name: song?.title ?? 'Song without a name', song: guid, from: { guid, hash: hashOf(data), venue, tracks: tracks.map((t) => t.id) }, blocks: partsOf(show, venue, tracks) } };
}
/** What the window needs to draw it. */
export const originalOf = (data) => ({ show: readScript(data) });

/** The rows a show can use, and its blocks the way they are written. */
const rowsFor = (doc) => tracksOf(doc.lights), centreOf = (doc) => doc.positions[0]?.id ?? null;
export const blocksOf = (doc, show, song) => compile(show, rowsFor(doc), lastBeat(song), centreOf(doc));
const recordedBlocks = (doc, show, data) => compile(show, usable(rowsFor(doc), show.from), timing(data).last, centreOf(doc));

/** An opened show with the blocks as they are now. Gives the show, or the same object when nothing changed, and the setup it belongs to. */
function editShow(show, blocks, from, { setup, lights, id }) {
  const all = editable(lights, show, from.venue), values = all.filter((t) => ['relay', 'value'].includes(t.kind)), tracks = all.filter((t) => from.tracks.includes(t.id) && !values.includes(t));
  const missing = blocks.find((b) => b.move !== 'original' && ![...tracks, ...values].some((t) => t.id === b.track));
  if (missing) throw new Error('a block is on a light that this show does not have');
  const order = (f) => ({ positions: f.positions.items.map((p) => p.guid), cues: f.cues.items.map((c) => c.guid) });
  let out = applyBlocks(show, from.venue, tracks, blocks, order(setup));

  // Channels with a value are switched by saved switches. After a block, what the show itself says about the channel counts again.
  const { clock, end } = timing(show), cueOf = new Map(out.cuePresets.map((p) => [p.index, setup.cues.items.find((c) => c.guid === p.guid)]));
  const says = (cue, track) => cueOf.get(cue.index)?.venues.find((v) => v.guid === from.venue)?.values.find((v) => v.row === track.row && v.type === typeOf(setup, track.row, Number(track.id.split('/')[1])))?.value;
  const used = values.filter((t) => blocks.some((b) => b.track === t.id)), sets = out.cues.filter((c) => used.some((t) => says(c, t) !== undefined));
  const moments = valueStates(blocks, values, clock, end, (track, t) => sets.filter((c) => c.t <= t).reduce((v, c) => says(c, track) ?? v, 0), sets.map((c) => c.t));
  if (moments.length) { const made = valueCues(setup, moments, id); setup = made.setup; out = putCues(out, made.cues, order(setup).cues); }
  if (out === show) return { show, setup };
  const moving = [out.main, ...out.venues.flatMap((v) => v.rows)].some((r) => r.shapes?.length);
  return { show: { ...out, ending: moving ? out.ending ?? endingFor(mainVenue(setup).name) : null }, setup };
}

const projectFile = (id) => `${JSON.stringify({
  id: `{${id}}`, readOnly: true,
  spectra: { blackoutOverride: false, colorsOverride: false, display: '', editMode: false, enabled: false, fullscreen: false, movementOverride: false, perfMode: false, strobeOverride: false, whiteOverride: false, windowHeight: 600, windowWidth: 800, windowX: 0, windowY: 0 },
  version: { build: 0, hotfix: 2, major: 2, minor: 11 },
}, null, 4)}\n`;

const listEntry = (s, file) => ({ guid: s.guid, title: s.title, artist: s.artist, file: `/${file}`, bpm: Math.floor(s.bpm), ms: Math.floor(s.ms / 1000) * 1000, minor: 0, key: -1, grid: 1, beats: [{ first: (s.first / 1000) % (60 / s.bpm), bpm: s.bpm }] });

/** Reads a written setup back in two ways: with our own reader and with the one of ss-designer, which knows nothing of ours. */
function checkSetup(file, lights) {
  const again = readSetup(file), v = mainVenue(again), other = readVenues(file).find((x) => x.guid === v.guid);
  if (!writeSetup(again).equals(file) || plain(describe(again)) !== plain(lights)) throw new Error('The light setup did not come out right, so nothing was saved. Your work is kept');
  for (const l of lights) for (const p of l.parts) {
    const f = other.fixtures.find((x) => x.row === p.row);
    if (other.complete && f?.address !== l.address) throw new Error(`${l.name} did not come out right, so nothing was saved. Your work is kept`);
  }
}
/** Relays, hazers, lasers and other things have the same numbers in the file, so what they are cannot be read back. */
const plain = (lights) => JSON.stringify([...lights].sort((a, b) => a.id - b.id), (k, v) => (k === 'type' ? undefined : k === 'does' && !DOES[v] ? 'general' : v));

/** The same show, where only the lists of positions and saved switches it could use have grown since it was written. */
function sameShow(now, next) {
  if (now.equals(next)) return true;
  try {
    const a = readScript(now), b = readScript(next), covers = (few, many) => few.every((p) => many.some((x) => x.guid === p.guid && x.index === p.index)), rows = (s) => [s.main, ...s.venues.flatMap((v) => v.rows)];
    const used = new Set(b.cues.map((c) => c.index)), aims = new Set(rows(b).flatMap((r) => r.positions?.at.map((p) => p.index) ?? []));
    if (!covers(a.cuePresets, b.cuePresets) || [...used].some((i) => !a.cuePresets.some((p) => p.index === i))) return false;
    if (rows(a).some((r) => r.positions && ([...aims].some((i) => !r.positions.presets.some((p) => p.index === i)) || !covers(r.positions.presets, rows(b)[0].positions.presets)))) return false;
    const bare = (s) => { const row = (r) => ({ ...r, positions: r.positions && { ...r.positions, presets: [] } }); return { ...s, cuePresets: [], main: row(s.main), venues: s.venues.map((v) => ({ ...v, rows: v.rows.map(row) })) }; };
    return isDeepStrictEqual(bare(a), bare(b));
  } catch { return false; }
}

/** The path of a file inside a folder, or null when it is not in it. */
export const inside = (folder, file) => { const r = path.relative(folder, file); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : null; };
export const slashes = (n) => n.split(path.sep).join('/');

/**
 * Everything that has to be written, as { path: data }. For an opened project these are only the files that differ from it. `report` says in
 * plain words what happens. With `location`, the folder the project lives in, songs that are in it stay where they are and only get their ID,
 * others go to the top of it. `mp3s` says which song is in which file, `gone` which files belong to shows that were removed, `lost` which songs
 * have no file any more. `doc.back` are SoundSwitch shows that lost their changes again: their first version is written.
 */
export function buildFiles(doc, base = doc.base ? openBase(doc.base) : null, originalFile = (from) => showFile(base, from.guid), { location = null } = {}) {
  if (!doc.lights.length && !location) throw new Error('Add at least one light first');
  const wrong = problems(doc.lights);
  if (!base && wrong.length) throw new Error(wrong.map((w) => w.text).join('\n'));
  const files = {}, report = [], mp3s = {}, lost = [], names = new Set(), start = base ? base.setup : emptySetup(doc.id, doc.name);
  doc = withPositions(doc, base);
  const lit = applyLights(start, doc.lights, doc.id, doc.devices), aimed = applyPositions(lit, doc.positions, doc.lights);
  let setup = aimed, list = base?.songFile;
  const inProject = {}, shows = doc.shows.filter((s) => s.song && !s.from && !isEmpty(s)), added = [];

  // First what every show needs from the setup, so that all of them are made for the same one.
  const songOf = (show) => { const s = doc.songs.find((x) => x.guid === show.song); if (!s) throw new Error(`The song of "${show.name}" is missing`); if (!(s.bpm > 0) || !(s.ms > 0)) throw new Error(`The tempo of "${s.title}" is not known yet. Open it once`); return s; };
  const make = (show) => named(show, () => { const song = songOf(show); return buildShow({ setup, lights: doc.lights, blocks: blocksOf(doc, show, song), song, projectId: doc.id }); });
  const made = new Map();
  for (const show of shows) { const m = make(show); setup = m.setup; made.set(show, m); }
  const originals = doc.shows.filter((x) => x.from && x.song).map((s) => { const data = originalFile(s.from), show = readScript(data); return { s, data, show, blocks: named(s, () => recordedBlocks(doc, s, show)) }; });
  for (const { s, show, blocks } of originals) setup = named(s, () => editShow(show, blocks, s.from, { setup, lights: doc.lights, id: doc.id })).setup;

  // Most disks take "A.mp3" and "a.mp3" for the same file.
  const alike = (file) => file.normalize('NFC').toLowerCase(), taken = (file) => names.has(alike(file)) || (location && fs.existsSync(path.join(location, file)));
  /** Where a song goes, and its file with the ID in it. */
  const place = (song) => {
    const at = location && inside(location, song.mp3), show = shows.some((s) => s.song === song.guid) || doc.shows.some((s) => s.from && s.song === song.guid), other = () => new Error(`The file of "${song.title}" is not the one that was added. Choose it again`);
    if (!fs.existsSync(song.mp3)) throw new Error(`The file of "${song.title}" is gone. Open the song, then choose the file again in Details`);
    // A song that is in its place and has its ID is not read as a whole. There can be hundreds of them.
    if (at) { if (!show) return at; const { id } = tagsIn(song.mp3); if (id === song.guid) return at; if (id) throw other(); }
    const data = fs.readFileSync(song.mp3);
    const tagged = show ? named({ name: song.title }, () => forStick(data, { title: song.title, artist: song.artist }, song.listed || song.entry ? song.guid : undefined)) : { guid: song.guid, data };
    if (tagged.guid !== song.guid) throw other();
    if (at) { if (!tagged.data.equals(data)) files[at] = tagged.data; return at; }
    const list = [fileName(song.title), fileName(`${song.title} - ${song.artist}`), ...(location ? Array.from({ length: 98 }, (_, i) => fileName(`${song.title} (${i + 2})`)) : [])];
    // The same song may be there already, from an earlier save that was undone here.
    const file = list.find((n) => !names.has(alike(n)) && location && fs.existsSync(path.join(location, n)) && fs.readFileSync(path.join(location, n)).equals(tagged.data)) ?? list.find((n) => !taken(n));
    if (!file) throw new Error(`Two songs are called "${song.title}". Give one of them another title`);
    if (!location || !fs.existsSync(path.join(location, file))) files[file] = tagged.data;
    names.add(alike(file));
    return file;
  };

  for (const show of shows) {
    const song = songOf(show), known = base?.songs.find((s) => s.guid === song.guid);
    inProject[`{${song.guid}}.ssfile`] = (made.get(show).setup === setup ? made.get(show) : make(show)).file;
    // A show of a song that is in the list plays without this file too: the song can have another place now.
    if (known && song.mp3 && !fs.existsSync(song.mp3)) lost.push(song.title);
    else if (song.mp3) {
      const file = place(song);
      mp3s[song.guid] = file;
      let given = null;
      // The entry can have been changed or taken away by another program since. Then the song gets a new one.
      if (!known && song.entry && list) try { given = giveSongId(list, song.entry, song.guid); } catch { /* not there any more */ }
      if (given) list = given; else if (!known) added.push(listEntry(song, slashes(file)));
    } else if (!known) throw new Error(`"${song.title}" has no MP3 file`);
    report.push(known?.hasShow ? `The show "${show.name}" replaces the one "${song.title}" had` : `The show "${show.name}" plays with "${song.title}"`);
    if (known && !song.mp3 && !location) report.push(`"${song.title}" itself is not in the export: it has to be on the stick already, with its SoundSwitch ID`);
  }
  // Songs that were only added so far come along too. They have no show, so they get no ID yet.
  if (location) for (const song of doc.songs) if (song.mp3 && !mp3s[song.guid] && !lost.includes(song.title)) { if (fs.existsSync(song.mp3)) mp3s[song.guid] = place(song); else lost.push(song.title); }
  for (const from of base ? doc.back ?? [] : []) if (!doc.shows.some((s) => s.song === from.guid && !isEmpty(s)) && !doc.removed?.includes(from.guid)) { const data = originalFile(from); if (hashOf(data) !== from.hash) throw new Error('The SoundSwitch original of a show is damaged. Restore a backup'); inProject[`{${from.guid}}.ssfile`] = data; }

  for (const { s, data, show, blocks } of originals) named(s, () => {
    const { show: changed } = editShow(show, blocks, s.from, { setup, lights: doc.lights, id: doc.id }), now = base.guids.has(s.from.guid) ? showFile(base, s.from.guid) : null;
    if (hashOf(data) !== s.from.hash) throw new Error('the original is not the one that was opened. Open it again');
    if (changed === show && now && hashOf(now) === s.from.hash) return report.push(`The SoundSwitch show of "${s.name}" is not changed`);
    const file = changed === show ? data : Buffer.from(writeScript(changed));
    if (!isDeepStrictEqual(readScript(file), changed)) throw new Error('the show did not come out right, so nothing was saved. Your work is kept');
    if (!now || !file.equals(now)) inProject[`{${s.from.guid}}.ssfile`] = file;
    report.push(`The SoundSwitch show of "${s.name}" has your changes`);
    if (now && hashOf(now) !== s.from.hash && !file.equals(now) && !location) report.push(`The show of "${s.name}" was also changed outside this app since you opened it. Yours takes its place`);
  });

  if (setup !== start || !base) { inProject[SETUP] = writeSetup(setup); checkSetup(inProject[SETUP], doc.lights); }
  if (base) {
    if (added.length || list !== base.songFile) inProject[SONGS] = added.length ? addToSongList(list, ...added) : list;
    if (lit !== start) report.push('The light setup is changed. A changed setup has not been tried on a Denon yet');
    if (aimed !== lit) report.push('Positions are changed or added. That has not been tried on a Denon yet');
    if (setup !== aimed) report.push('Switches for relays and other channels are added to the light setup. That has not been tried on a Denon yet');
    // What is in the project already, bit by bit or in meaning, is not written again.
    for (const [n, d] of Object.entries(inProject)) { const at = path.join(base.dir, n); if (fs.existsSync(at)) { const now = fs.readFileSync(at); if (now.equals(d) || (n.endsWith('.ssfile') && sameShow(now, d))) delete inProject[n]; } }
  } else {
    inProject[SONGS] = writeSongList(added);
    inProject['.ssproj'] = Buffer.from(projectFile(doc.id));
    Object.assign(inProject, newLoops());
    const dark = darkLoop(setup);
    for (let i = 1; i <= LOOP_COUNT; i++) inProject[`SSAutoLoop${i}.ssfile`] = dark;
    report.push('The complete project was made by this app. Songs without a show stay dark');
  }

  const folder = base && location ? inside(location, base.dir) : path.join('SoundSwitch', `${base ? base.name : fileName(doc.name).slice(0, -4)}.ssproj`);
  for (const [n, d] of Object.entries(inProject)) files[path.join(folder, n)] = d;
  const used = new Set(doc.shows.filter((s) => s.song && !isEmpty(s)).map((s) => s.song)), gone = base ? (doc.removed ?? []).filter((g) => !used.has(g) && base.guids.has(g)).map((g) => path.join(folder, fs.readdirSync(base.dir).find((n) => n.toUpperCase() === `{${g}}.SSFILE`))) : [];
  return { files, report, folder, mp3s, gone, lost, setup };
}
function named(show, go) { try { return go(); } catch (e) { throw new Error(`${show.name}: ${e.message}`); } }

/** One show as it would be written now, for the live picture: { show, setup }. */
export function previewShow(doc, base, show, originalFile) {
  const start = base ? base.setup : emptySetup(doc.id, doc.name), setup = applyPositions(applyLights(start, doc.lights, doc.id, doc.devices), doc.positions, doc.lights);
  if (show.from) { const data = readScript(originalFile(show.from)); return editShow(data, recordedBlocks(doc, show, data), show.from, { setup, lights: doc.lights, id: doc.id }); }
  const song = doc.songs.find((s) => s.guid === show.song);
  return buildShow({ setup, lights: doc.lights, blocks: blocksOf(doc, show, song), song, projectId: doc.id });
}

/** Writes a file and reads it back. */
function put(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); if (!fs.readFileSync(file).equals(data)) throw new Error(`"${path.basename(file)}" was not copied correctly. Use another disk`); }
/** A complete copy of a folder that can be written to, even when the first one cannot. `skip` leaves files out, and links stay behind: they can lead anywhere. Gives how many were copied. */
export function copyFolder(from, to, skip = () => false, rel = '') {
  let n = 0;
  fs.mkdirSync(path.join(to, rel), { recursive: true });
  for (const e of fs.readdirSync(path.join(from, rel), { withFileTypes: true })) {
    const name = path.join(rel, e.name), a = path.join(from, name), b = path.join(to, name);
    if (e.isDirectory()) { n += copyFolder(from, to, skip, name); continue; }
    if (!e.isFile() || skip(name)) continue;
    const s = fs.statSync(a);
    put(b, fs.readFileSync(a)); fs.utimesSync(b, s.atime, s.mtime); n++;
  }
  return n;
}

/** Writes the export into a folder that does not exist yet. An opened project is copied completely, then the changed files go over it. */
export function exportTo(doc, out, originalFile, more = null) {
  if (fs.existsSync(out)) throw new Error(`${out} already exists. Choose another name`);
  const base = doc.base ? openBase(doc.base) : null;
  if (base) { if (out === base.dir || inside(base.dir, out)) throw new Error('The export cannot go into the opened project'); }
  const { files, report, folder, gone, mp3s, lost } = buildFiles(doc, base, originalFile), left = new Set(gone.map((n) => path.basename(n)));
  fs.mkdirSync(path.join(out, folder), { recursive: true });
  const kept = base ? copyFolder(base.dir, path.join(out, folder), (n) => path.join(folder, n) in files || left.has(n)) : 0;
  Object.assign(files, more?.(folder, files, mp3s));
  for (const [n, d] of Object.entries(files)) put(path.join(out, n), d);
  return { out, report, kept, lost, written: Object.keys(files) };
}

// A project of the app, and how it becomes the files for a stick. A new project and an opened one are the same thing here: a list of
// lights, songs and shows. The only difference is `base`: the folder of the opened project, or null.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { findProjects } from '../../poc/src/project.js';
import { addToSongList, giveSongId, readSongList, writeSongList } from '../../poc/src/song-list.js';
import { readScript, writeScript } from '../../poc/src/script.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { compile, isEmpty } from './looks.js';
import { applyBlocks, partsOf, putCues, timing } from './original.js';
import { LOOP_COUNT, newLoops } from './loops.js';
import { fileName, forStick } from './mp3.js';
import { DOES, problems } from './lights.js';
import { applyLights, applyPositions, describe, describePositions, emptySetup, guidFrom, mainVenue, typeOf, valueCues } from './setup.js';
import { readSetup, writeSetup } from './setup-format.js';
import { buildShow, darkLoop, endingFor } from './show.js';
import { commonTracks, tracksOf, valueStates } from './timeline.js';

const SETUP = 'SoundSwitchVenues.bin', SONGS = 'SoundSwitchTrackMap.bin';

export const newProject = (name, seed = `${Date.now()} ${Math.random()}`) => withPositions({ version: 2, id: guidFrom('project', name, seed), name, base: null, lights: [], nextId: 3, songs: [], shows: [], stages: [], removed: [] });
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
  return { dir, id: fs.existsSync(own) ? projectId(fs.readFileSync(own, 'utf8')) : null, name: path.basename(dir, '.ssproj'), setup, setupFile, songFile, guids: shows, songs: list.map((s) => (s.hasShow === shows.has(s.guid) ? s : { ...s, hasShow: shows.has(s.guid) })) };
}

export function openedProject(base) {
  const v = mainVenue(base.setup);
  return { version: 2, id: guidFrom('opened', v.guid), name: base.name, base: base.dir, lights: describe(base.setup), nextId: v.nextRow, songs: [], shows: [], stages: [], removed: [], positions: describePositions(base.setup) };
}

const hashOf = (data) => createHash('sha256').update(data).digest('hex');
const showFile = (base, guid) => fs.readFileSync(path.join(base.dir, `{${guid}}.ssfile`));
/** The rows of the timeline for an opened show: everything that has a row in it. */
const editable = (lights, show, venue) => { const rows = new Set(show.venues.find((v) => v.guid === venue)?.rows.map((r) => r.id)), own = tracksOf(lights).filter((t) => rows.has(t.row)); return [...commonTracks(own, { main: true, cues: true }), ...own]; };

/** A show that SoundSwitch made, ready for the timeline. `data` is its file, which has to be kept: the edited show refers to it. */
export function openShow(doc, base, guid) {
  const song = base.songs.find((s) => s.guid === guid), data = showFile(base, guid), show = readScript(data), venue = mainVenue(base.setup).guid;
  timing(show);
  const tracks = editable(doc.lights, show, venue);
  return { data, show: { id: `original ${guid}`, name: song?.title ?? 'Song without a name', song: guid, from: { guid, hash: hashOf(data), venue, tracks: tracks.map((t) => t.id) }, blocks: partsOf(show, venue, tracks) } };
}
/** What the window needs to draw it. */
export const originalOf = (data) => ({ show: readScript(data) });

/** The rows a show can use, and its blocks the way they are written. */
const rowsFor = (doc) => tracksOf(doc.lights), centreOf = (doc) => doc.positions[0]?.id ?? null, lastBeat = (song) => Math.max(0, (song.ms - song.first) * song.bpm / 60000);
export const blocksOf = (doc, show, song) => compile(show, rowsFor(doc), lastBeat(song), centreOf(doc));
const recordedBlocks = (doc, show, data) => compile(show, rowsFor(doc).filter((t) => show.from.tracks.includes(t.id) || ['relay', 'value'].includes(t.kind)), timing(data).last, centreOf(doc));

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
const plain = (lights) => JSON.stringify([...lights].sort((a, b) => a.id - b.id), (k, v) => (k === 'does' && !DOES[v] ? 'general' : v));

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

const inside = (folder, file) => { const r = path.relative(folder, file); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : null; };
const slashes = (n) => n.split(path.sep).join('/');

/**
 * Everything that has to be written, as { path: data }. For an opened project these are only the files that differ from it. `report` says in
 * plain words what happens. With `location`, the folder the project lives in, songs that are in it stay where they are and only get their ID,
 * others go to the top of it. `mp3s` says which song is in which file, `gone` which files belong to shows that were removed.
 */
export function buildFiles(doc, base = doc.base ? openBase(doc.base) : null, originalFile = (from) => showFile(base, from.guid), { location = null } = {}) {
  if (!doc.lights.length && !location) throw new Error('Add at least one light first');
  const wrong = problems(doc.lights);
  if (!base && wrong.length) throw new Error(wrong.map((w) => w.text).join('\n'));
  const files = {}, report = [], mp3s = {}, start = base ? base.setup : emptySetup(doc.id, doc.name);
  doc = withPositions(doc, base);
  const lit = applyLights(start, doc.lights, doc.id), aimed = applyPositions(lit, doc.positions, doc.lights);
  let setup = aimed, list = base?.songFile;
  const inProject = {}, shows = doc.shows.filter((s) => s.song && !s.from && !isEmpty(s)), added = [];

  // First what every show needs from the setup, so that all of them are made for the same one.
  const songOf = (show) => { const s = doc.songs.find((x) => x.guid === show.song); if (!s) throw new Error(`The song of "${show.name}" is missing`); if (!(s.bpm > 0) || !(s.ms > 0)) throw new Error(`The tempo of "${s.title}" is not known yet. Open it once`); return s; };
  const make = (show) => named(show, () => { const song = songOf(show); return buildShow({ setup, lights: doc.lights, blocks: blocksOf(doc, show, song), song, projectId: doc.id }); });
  for (const show of shows) setup = make(show).setup;
  const originals = doc.shows.filter((x) => x.from && x.song).map((s) => { const data = originalFile(s.from), show = readScript(data); return { s, data, show, blocks: named(s, () => recordedBlocks(doc, s, show)) }; });
  for (const { s, show, blocks } of originals) setup = named(s, () => editShow(show, blocks, s.from, { setup, lights: doc.lights, id: doc.id })).setup;

  const taken = (file) => files[file] || (location && fs.existsSync(path.join(location, file)));
  /** Where a song goes, and its file with the ID in it. */
  const place = (song) => {
    const at = location && inside(location, song.mp3), data = fs.readFileSync(song.mp3), show = shows.some((s) => s.song === song.guid) || doc.shows.some((s) => s.from && s.song === song.guid);
    if (!show) { if (at) return at; }
    const made = show ? named({ name: song.title }, () => forStick(data, { title: song.title, artist: song.artist }, song.listed || song.entry ? song.guid : undefined)) : { guid: song.guid, data };
    if (made.guid !== song.guid) throw new Error(`The file of "${song.title}" is not the one that was added. Choose it again`);
    if (at) { if (!made.data.equals(data)) files[at] = made.data; return at; }
    const names = [fileName(song.title), fileName(`${song.title} - ${song.artist}`), ...(location ? Array.from({ length: 98 }, (_, i) => fileName(`${song.title} (${i + 2})`)) : [])];
    // The same song may be there already, from an earlier save that was undone here.
    const file = names.find((n) => !files[n] && location && fs.existsSync(path.join(location, n)) && fs.readFileSync(path.join(location, n)).equals(made.data)) ?? names.find((n) => !taken(n));
    if (!file) throw new Error(`Two songs are called "${song.title}". Give one of them another title`);
    if (!location || !fs.existsSync(path.join(location, file))) files[file] = made.data;
    return file;
  };

  for (const show of shows) {
    const song = songOf(show), known = base?.songs.find((s) => s.guid === song.guid);
    inProject[`{${song.guid}}.ssfile`] = make(show).file;
    if (song.mp3) {
      const file = place(song);
      mp3s[song.guid] = file;
      if (!known && song.entry && list) list = giveSongId(list, song.entry, song.guid);
      else if (!known) added.push(listEntry(song, slashes(file)));
    } else if (!known) throw new Error(`"${song.title}" has no MP3 file`);
    report.push(known?.hasShow ? `The show "${show.name}" replaces the one "${song.title}" had` : `The show "${show.name}" plays with "${song.title}"`);
    if (known && !song.mp3 && !location) report.push(`"${song.title}" itself is not in the export: it has to be on the stick already, with its SoundSwitch ID`);
  }
  // Songs that were only added so far come along too. They have no show, so they get no ID yet.
  if (location) for (const song of doc.songs) if (song.mp3 && !mp3s[song.guid] && fs.existsSync(song.mp3)) mp3s[song.guid] = place(song);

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
    if (added.length || list !== base.songFile) inProject[SONGS] = added.reduce(addToSongList, list);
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
  return { files, report, folder, mp3s, gone, setup };
}
function named(show, go) { try { return go(); } catch (e) { throw new Error(`${show.name}: ${e.message}`); } }

/** One show as it would be written now, for the live picture: { show, setup }. */
export function previewShow(doc, base, show, originalFile) {
  const start = base ? base.setup : emptySetup(doc.id, doc.name), setup = applyPositions(applyLights(start, doc.lights, doc.id), doc.positions, doc.lights);
  if (show.from) { const data = readScript(originalFile(show.from)); return editShow(data, recordedBlocks(doc, show, data), show.from, { setup, lights: doc.lights, id: doc.id }); }
  const song = doc.songs.find((s) => s.guid === show.song);
  return buildShow({ setup, lights: doc.lights, blocks: blocksOf(doc, show, song), song, projectId: doc.id });
}

/** Writes the export into a folder that does not exist yet. An opened project is copied completely, then the changed files go over it. */
export function exportTo(doc, out, originalFile, more = null) {
  if (fs.existsSync(out)) throw new Error(`${out} already exists. Choose another name`);
  const base = doc.base ? openBase(doc.base) : null;
  if (base) { if (out === base.dir || inside(base.dir, out)) throw new Error('The export cannot go into the opened project'); }
  const { files, report, folder, gone, mp3s } = buildFiles(doc, base, originalFile), left = new Set(gone.map((n) => path.basename(n)));
  fs.mkdirSync(path.join(out, folder), { recursive: true });
  let kept = 0;
  if (base) for (const n of fs.readdirSync(base.dir, { recursive: true })) {
    const from = path.join(base.dir, n), to = path.join(out, folder, n);
    if (fs.statSync(from).isDirectory()) { fs.mkdirSync(to, { recursive: true }); continue; }
    if (path.join(folder, n) in files || left.has(n)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const data = fs.readFileSync(from);
    fs.writeFileSync(to, data); fs.utimesSync(to, fs.statSync(from).atime, fs.statSync(from).mtime);
    if (!fs.readFileSync(to).equals(data)) throw new Error(`${n} was not copied correctly`);
    kept++;
  }
  Object.assign(files, more?.(folder, files, mp3s));
  for (const [n, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true }); fs.writeFileSync(path.join(out, n), d); if (!fs.readFileSync(path.join(out, n)).equals(d)) throw new Error(`${n} was not written correctly`); }
  return { out, report, kept, written: Object.keys(files) };
}

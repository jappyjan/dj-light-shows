// A project of the app, and how it becomes the files for a stick. A new project and an opened one are the same thing here: a list of
// lights, songs and shows. The only difference is `base`: the folder of the opened project, or null.
import fs from 'node:fs';
import path from 'node:path';
import { findProjects } from '../../poc/src/project.js';
import { addToSongList, readSongList, writeSongList } from '../../poc/src/song-list.js';
import { readVenues } from '../../poc/vendor/ss-designer/venue.ts';
import { LOOP_COUNT, newLoops } from './loops.js';
import { fileName, forStick } from './mp3.js';
import { DOES, problems } from './lights.js';
import { applyLights, describe, emptySetup, guidFrom, mainVenue } from './setup.js';
import { readSetup, writeSetup } from './setup-format.js';
import { buildShow, darkLoop } from './show.js';

const SETUP = 'SoundSwitchVenues.bin', SONGS = 'SoundSwitchTrackMap.bin';

export const newProject = (name, seed = `${Date.now()} ${Math.random()}`) => ({ version: 1, id: guidFrom('project', name, seed), name, base: null, lights: [], nextId: 3, songs: [], shows: [] });

/** What is in a project folder. Only reads. */
export function openBase(folder) {
  const found = findProjects(folder);
  if (found.length > 1) throw new Error(`There is more than one project here. Choose one of these folders itself:\n${found.map((d) => path.basename(d)).join('\n')}`);
  const [dir] = found, read = (n) => fs.readFileSync(path.join(dir, n)), setupFile = read(SETUP), songFile = read(SONGS);
  const setup = readSetup(setupFile);
  if (!writeSetup(setup).equals(setupFile)) throw new Error('The light setup of this project has parts that are not understood yet, so it cannot be opened safely');
  const shows = new Set(fs.readdirSync(dir).flatMap((n) => /^\{([0-9A-F-]{36})\}\.ssfile$/i.exec(n)?.[1].toUpperCase() ?? []));
  return { dir, name: path.basename(dir, '.ssproj'), setup, setupFile, songFile, songs: readSongList(songFile).map((s) => ({ ...s, hasShow: shows.has(s.guid) })) };
}

export function openedProject(base) {
  const v = mainVenue(base.setup);
  return { version: 1, id: guidFrom('opened', v.guid), name: base.name, base: base.dir, lights: describe(base.setup), nextId: v.nextRow, songs: [], shows: [] };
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
  if (!writeSetup(again).equals(file) || plain(describe(again)) !== plain(lights)) throw new Error('The light setup does not read back the same, so nothing was written');
  for (const l of lights) for (const p of l.parts) {
    const f = other.fixtures.find((x) => x.row === p.row);
    if (other.complete && f?.address !== l.address) throw new Error(`${l.name} does not read back the same, so nothing was written`);
  }
}
/** Relays, hazers, lasers and other things have the same numbers in the file, so what they are cannot be read back. */
const plain = (lights) => JSON.stringify([...lights].sort((a, b) => a.id - b.id), (k, v) => (k === 'does' && !DOES[v] ? 'general' : v));

/**
 * Everything that goes on the stick, as { path: data }. For an opened project these are only the files that differ from it.
 * `report` says in plain words what happens.
 */
export function buildFiles(doc, base = doc.base ? openBase(doc.base) : null) {
  if (!doc.lights.length) throw new Error('Add at least one light first');
  const wrong = problems(doc.lights);
  if (!base && wrong.length) throw new Error(wrong.map((w) => w.text).join('\n'));
  const files = {}, report = [], start = base ? base.setup : emptySetup(doc.id, doc.name);
  let setup = applyLights(start, doc.lights, doc.id);
  const inProject = {}, shows = doc.shows.filter((s) => s.song && s.blocks.length), added = [];
  const lightsChanged = setup !== start;

  // First what every show needs from the setup, so that all of them are made for the same one.
  const songOf = (show) => { const s = doc.songs.find((x) => x.guid === show.song); if (!s) throw new Error(`The song of "${show.name}" is missing`); return s; };
  for (const show of shows) setup = named(show, () => buildShow({ setup, lights: doc.lights, blocks: show.blocks, song: songOf(show), projectId: doc.id })).setup;
  for (const show of shows) {
    const song = songOf(show), known = base?.songs.find((s) => s.guid === song.guid);
    inProject[`{${song.guid}}.ssfile`] = named(show, () => buildShow({ setup, lights: doc.lights, blocks: show.blocks, song, projectId: doc.id })).file;
    if (song.mp3) {
      const made = forStick(fs.readFileSync(song.mp3), { title: song.title, artist: song.artist }, song.listed ? song.guid : undefined);
      if (made.guid !== song.guid) throw new Error(`The file of "${song.title}" is not the one that was added. Choose it again`);
      let file = fileName(song.title);
      if (files[file]) file = fileName(`${song.title} - ${song.artist}`);
      if (files[file]) throw new Error(`Two songs are called "${song.title}". Give one of them another title`);
      files[file] = made.data;
      if (!known) added.push(listEntry(song, file));
    } else if (!known) throw new Error(`"${song.title}" has no MP3 file`);
    report.push(known?.hasShow ? `The show "${show.name}" replaces the one "${song.title}" had` : `The show "${show.name}" plays with "${song.title}"`);
    if (known && !song.mp3) report.push(`"${song.title}" itself is not in the export: it has to be on the stick already, with its SoundSwitch ID`);
  }

  if (setup !== start) { inProject[SETUP] = writeSetup(setup); checkSetup(inProject[SETUP], doc.lights); }
  if (base) {
    if (added.length) inProject[SONGS] = added.reduce(addToSongList, base.songFile);
    if (lightsChanged) report.push('The light setup is changed. A changed setup has not been tried on a Denon yet');
    else if (setup !== start) report.push('Relay switches are added to the light setup. That has not been tried on a Denon yet');
  } else {
    inProject[SONGS] = writeSongList(added);
    inProject['.ssproj'] = Buffer.from(projectFile(doc.id));
    Object.assign(inProject, newLoops());
    const dark = darkLoop(setup);
    for (let i = 1; i <= LOOP_COUNT; i++) inProject[`SSAutoLoop${i}.ssfile`] = dark;
    report.push('The complete project was made by this app. Songs without a show stay dark');
  }

  const folder = path.join('SoundSwitch', `${base ? base.name : fileName(doc.name).slice(0, -4)}.ssproj`);
  for (const [n, d] of Object.entries(inProject)) files[path.join(folder, n)] = d;
  return { files, report, folder };
}
function named(show, go) { try { return go(); } catch (e) { throw new Error(`${show.name}: ${e.message}`); } }

/** Writes the export into a folder that does not exist yet. An opened project is copied completely, then the changed files go over it. */
export function exportTo(doc, out) {
  if (fs.existsSync(out)) throw new Error(`${out} already exists. Choose another name`);
  const base = doc.base ? openBase(doc.base) : null;
  if (base) { const inside = path.relative(base.dir, out); if (!inside.startsWith('..') && !path.isAbsolute(inside)) throw new Error('The export cannot go into the opened project'); }
  const { files, report, folder } = buildFiles(doc, base);
  fs.mkdirSync(path.join(out, folder), { recursive: true });
  let kept = 0;
  if (base) for (const n of fs.readdirSync(base.dir, { recursive: true })) {
    const from = path.join(base.dir, n), to = path.join(out, folder, n);
    if (fs.statSync(from).isDirectory()) { fs.mkdirSync(to, { recursive: true }); continue; }
    if (path.join(folder, n) in files) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const data = fs.readFileSync(from);
    fs.writeFileSync(to, data); fs.utimesSync(to, fs.statSync(from).atime, fs.statSync(from).mtime);
    if (!fs.readFileSync(to).equals(data)) throw new Error(`${n} was not copied correctly`);
    kept++;
  }
  for (const [n, d] of Object.entries(files)) { fs.writeFileSync(path.join(out, n), d); if (!fs.readFileSync(path.join(out, n)).equals(d)) throw new Error(`${n} was not written correctly`); }
  return { out, report, kept, written: Object.keys(files) };
}

// Finds the projects, songs and lights in a `SoundSwitch` folder. Only reads.
import fs from 'node:fs';
import path from 'node:path';
import { attributesOf, readVenues } from '../vendor/ss-designer/venue.ts';
import { readSongList } from './song-list.js';

/** All projects in a stick, a SoundSwitch folder or any other folder. None is not an error. */
export function projectsIn(folder) {
  const dir = path.resolve(folder);
  if (!fs.existsSync(dir)) throw new Error(`There is no folder ${dir}`);
  const named = (n) => n.toLowerCase().endsWith('.ssproj');
  if (named(dir)) return [dir];
  const at = fs.existsSync(path.join(dir, 'SoundSwitch')) ? path.join(dir, 'SoundSwitch') : dir;
  return fs.readdirSync(at, { withFileTypes: true }).filter((e) => e.isDirectory() && named(e.name) && !e.name.startsWith('.')).map((e) => path.join(at, e.name)).sort();
}
/** The same, for those that need one. */
export function findProjects(folder) {
  const found = projectsIn(folder);
  if (!found.length) throw new Error(`No SoundSwitch project (a folder ending in .ssproj) in ${path.resolve(folder)}`);
  return found;
}

const flatten = (tracks = [], group = null) => tracks.flatMap((t) => [{ id: t.row, name: t.name, group, isGroup: !!t.tracks }, ...flatten(t.tracks, t.name)]);
const RED = 14, UV = 106;

/** Every light by row number. `colour`: true it can mix colours, false it cannot, null not known. `uv`: it has a UV lamp. */
export function readLights(d) {
  const lights = new Map();
  for (const venue of readVenues(d)) {
    for (const t of flatten(venue.trackList?.tracks)) lights.set(t.id, { ...t, venue: venue.name, colour: null });
    for (const f of venue.fixtures) {
      const known = lights.get(f.row) ?? { id: f.row, name: f.name, group: null, isGroup: false, venue: venue.name };
      const can = attributesOf(venue, f);
      lights.set(f.row, { ...known, colour: can.length ? can.some((a) => a.type === RED) : null, uv: can.some((a) => a.type === UV) });
    }
  }
  return lights;
}

export function openProject(dir) {
  const read = (name) => fs.readFileSync(path.join(dir, name));
  const shows = new Map(fs.readdirSync(dir).flatMap((n) => { const m = /^\{([0-9A-F-]{36})\}\.ssfile$/i.exec(n); return m ? [[m[1].toUpperCase(), n]] : []; }));
  return { dir, name: path.basename(dir, '.ssproj'), shows, songs: readSongList(read('SoundSwitchTrackMap.bin')).map((s) => ({ ...s, hasShow: shows.has(s.guid) })), lights: readLights(read('SoundSwitchVenues.bin')) };
}

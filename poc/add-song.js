// node add-song.js <stick> <song.mp3> --light "UV" --plan plans/uv.json --bpm 131 --first 38 --ms 299624 --title … --out <new folder>
// Adds a song with our show to a project on a stick. Reads the stick only: --out gets just the files to copy onto it.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { blankShow } from './src/blank.js';
import { designShow } from './src/design.js';
import { findProjects, readLights } from './src/project.js';
import { readScript, writeScript } from './src/script.js';
import { addToSongList } from './src/song-list.js';
import { songId, tagSong } from './src/tag.js';
import { readVenues } from './vendor/ss-designer/venue.ts';

export function main(args) {
  const { values: v, positionals: [stick, song] } = parseArgs({ args, allowPositionals: true, options: Object.fromEntries(['light', 'plan', 'bpm', 'first', 'ms', 'title', 'artist', 'out'].map((n) => [n, { type: 'string' }])) });
  if (!stick || !song || !v.light || !v.plan || !v.out) throw new Error('Needs a stick, a song, --light, --plan, --bpm, --first, --ms and --out');
  const [bpm, first, ms] = ['bpm', 'first', 'ms'].map((n) => { const x = Number(v[n]); if (!(x > 0)) throw new Error(`--${n} must be a number above 0`); return x; });
  const out = path.resolve(v.out), projects = findProjects(stick);
  if (fs.existsSync(out)) throw new Error(`${out} already exists. Move it away or choose another --out`);
  if (projects.length > 1) throw new Error('There is more than one project here. Name the .ssproj folder itself');
  const read = (name) => fs.readFileSync(path.join(projects[0], name));

  // Only the named lights take part. The rest stays dark, and nothing is switched through special channels.
  const setup = read('SoundSwitchVenues.bin'), plan = JSON.parse(fs.readFileSync(v.plan));
  const lights = new Map([...readLights(setup)].map(([id, l]) => [id, { ...l, colour: !l.isGroup && l.name.toLowerCase().includes(v.light.toLowerCase()) }]));
  const chosen = [...lights.values()].filter((l) => l.colour);
  if (!chosen.length) throw new Error(`No light is called "${v.light}"`);
  if (plan.parts?.some((p) => p.colours?.includes('uv')) && chosen.some((l) => !l.uv)) throw new Error('The plan uses UV, but not every chosen light has it');
  const { show, used, unused } = designShow(blankShow(readVenues(setup)), plan, lights, { tempo: [{ t: Math.round(first), bpm }], ms: Math.round(ms) });
  const script = writeScript(show);
  if (!isDeepStrictEqual(readScript(script), show)) throw new Error('The show does not read back the same, so it was not written');

  const mp3 = fs.readFileSync(song), guid = songId(mp3), title = v.title ?? path.basename(song, path.extname(song)), artist = v.artist ?? 'Light test';
  const list = addToSongList(read('SoundSwitchTrackMap.bin'), { guid, title, artist, file: `/${title}.mp3`, bpm: Math.floor(bpm), ms: Math.floor(ms / 1000) * 1000, minor: 0, key: -1, grid: 1, beats: [{ first: (first / 1000) % (60 / bpm), bpm }] });
  const project = path.join(out, 'SoundSwitch', path.basename(projects[0]));
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(out, `${title}.mp3`), tagSong(mp3, guid, { title, artist }));
  fs.writeFileSync(path.join(project, `{${guid}}.ssfile`), script);
  fs.writeFileSync(path.join(project, 'SoundSwitchTrackMap.bin'), list);
  console.log(`Song: ${title}.mp3, ID {${guid}}\nMoves: ${used.map((l) => l.name).join(', ')}\nDark:  ${unused.map((l) => l.name).join(', ')}\nCopy what is in ${out} onto the stick`);
  return { out, project, guid };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}

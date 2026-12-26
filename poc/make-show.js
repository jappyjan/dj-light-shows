// node make-show.js <SoundSwitch folder>                  lists projects, lights and songs
// node make-show.js <SoundSwitch folder> --song "title"   writes a copy in which that song has our show
//   --also "name"     also use lights with this in their name that were not recognised as colour lights (repeatable)
//   --plan file.json  what the show does; --project name  when there are several; --out folder  where the copy goes
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { designShow } from './src/design.js';
import { findProjects, openProject } from './src/project.js';
import { readScript, writeScript } from './src/script.js';

const here = import.meta.dirname;

export function main(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    song: { type: 'string' }, project: { type: 'string' }, plan: { type: 'string', default: path.join(here, 'plans/test.json') }, out: { type: 'string' }, also: { type: 'string', multiple: true, default: [] },
  } });
  if (!positionals[0]) throw new Error('Which folder? Use: node make-show.js <SoundSwitch folder> [--song "title"]');
  let projects = findProjects(positionals[0]).map(openProject);
  if (values.project) projects = projects.filter((p) => p.name.toLowerCase().includes(values.project.toLowerCase()));
  if (!projects.length) throw new Error(`No project is called "${values.project}"`);
  if (!values.song) return projects.forEach(list);

  const wanted = values.song.toLowerCase();
  const hits = projects.flatMap((p) => p.songs.filter((s) => s.hasShow && `${s.artist} ${s.title}`.toLowerCase().includes(wanted)).map((s) => ({ p, s })));
  if (!hits.length) throw new Error(`No song with a show matches "${values.song}"`);
  if (new Set(hits.map((h) => h.p.dir + h.s.guid)).size > 1) throw new Error(`More than one match, be more exact or add --project:\n${hits.map((h) => `  ${h.s.artist} - ${h.s.title}  (${h.p.name})`).join('\n')}`);
  const { p, s } = hits[0], file = p.shows.get(s.guid);
  for (const name of values.also) {
    const lights = [...p.lights.values()].filter((l) => !l.isGroup && l.name.toLowerCase().includes(name.toLowerCase()));
    if (!lights.length) throw new Error(`No light is called "${name}"`);
    for (const l of lights) p.lights.set(l.id, { ...l, colour: true });
  }

  const before = fs.readFileSync(path.join(p.dir, file)), base = readScript(before);
  if (!before.equals(writeScript(base))) throw new Error('This show has parts that are not understood yet, so it was not touched');
  const made = designShow(base, JSON.parse(fs.readFileSync(values.plan)), p.lights, { ms: s.ms });
  const data = writeScript(made.show);
  if (!isDeepStrictEqual(readScript(data), made.show)) throw new Error('The new show does not read back the same, so it was not written');

  const out = path.resolve(values.out ?? path.join(here, 'out'), 'SoundSwitch', path.basename(p.dir));
  const inside = path.relative(p.dir, out);
  if (!inside || !inside.startsWith('..')) throw new Error('The copy cannot go into the original');
  if (fs.existsSync(out)) throw new Error(`${out} already exists. Move it away or choose another --out`);
  fs.cpSync(p.dir, out, { recursive: true, preserveTimestamps: true });
  fs.writeFileSync(path.join(out, file), data);

  console.log(`New show for "${s.artist} - ${s.title}", ${Math.round(made.end / 1000)} seconds, ${s.bpm} BPM`);
  console.log(`Lights used: ${names(made.used)}`);
  if (made.unused.length) console.log(`Held dark:   ${names(made.unused)}  (--also "name" uses them too)`);
  console.log(`Copy:        ${out}\nChanged:     ${file}  (everything else is as it was)`);
  return { out, file };
}

const names = (lights) => [...new Set(lights.map((l) => l.name))].join(', ');
function list(p) {
  const known = [...p.lights.values()].filter((l) => !l.isGroup);
  const songs = p.songs.filter((s) => s.hasShow);
  console.log(`\n${p.name}: ${p.songs.length} songs, ${songs.length} with a show`);
  console.log(`Colour lights: ${names(known.filter((l) => l.colour)) || 'none'}`);
  const other = known.filter((l) => !l.colour);
  if (other.length) console.log(`Other or not recognised: ${names(other)}`);
  for (const s of songs) console.log(`  ${s.artist} - ${s.title}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}

// node tools/make-test-stick.js <song.mp3> <new folder> --bpm 131 --first 38 --ms 299624 [--title "Scratch test"] [--channel 496]
// A stick made completely by us: one UV lamp that can only be on or off, one song, and the on/off pattern of poc/plans/uv.json.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { forStick } from '../core/mp3.js';
import { exportTo, newProject } from '../core/project.js';

export function testProject(song, { bpm, first, ms, title = 'Scratch test', artist = 'Light test', channel = 496 }) {
  const doc = newProject('Scratch Test', 'test stick');
  doc.lights = [{ id: 3, name: 'UV', address: channel - 1, size: 1, parts: [{ row: 3, name: 'UV', channels: [{ at: 0, does: 'uv', name: 'UV' }] }] }];
  doc.songs = [{ guid: forStick(fs.readFileSync(song), { title, artist }).guid, title, artist, bpm, first, ms, mp3: song }];
  // Bars 1 and 2 on, 3 and 4 off, 5 on, 6 off, 7 and 8 on and off with the beat. Then again.
  const blocks = [];
  for (let bar = 0; first + bar * 4 * 60000 / bpm < ms; bar += 8) for (const [from, to, move] of [[0, 2, 'on'], [4, 5, 'on'], [6, 8, 'blink']]) blocks.push({ id: `${bar}${from}`, track: '3', from: (bar + from) * 4, to: (bar + to) * 4, move });
  doc.shows = [{ id: 'test', name: 'UV on and off', song: doc.songs[0].guid, blocks }];
  return doc;
}

if (process.argv[1] === import.meta.filename) {
  const { values: v, positionals: [song, out] } = parseArgs({ allowPositionals: true, options: Object.fromEntries(['bpm', 'first', 'ms', 'title', 'channel'].map((n) => [n, { type: 'string' }])) });
  const r = exportTo(testProject(song, { bpm: +v.bpm, first: +v.first, ms: +v.ms, title: v.title, channel: v.channel ? +v.channel : undefined }), out);
  console.log(`${r.report.join('\n')}\n${r.written.length} files in ${r.out}`);
}

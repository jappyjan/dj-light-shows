// Made-up things to try the app with: a song that is only a drum and a few notes, and a project with four lights.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { exportTo, newProject } from '../core/project.js';
import { forStick } from '../core/mp3.js';

/** Writes an MP3 with a steady beat. Needs ffmpeg. */
export function demoSong(file, { bpm = 124, first = 250, seconds = 96, note = 55, title, artist = 'Demo Band' }) {
  const rate = 44100, data = new Int16Array(rate * seconds), beat = 60 / bpm;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate - first / 1000;
    if (t < 0) continue;
    const n = Math.floor(t / beat), x = t - n * beat, bar = Math.floor(n / 4), quiet = Math.floor(bar / 8) % 3 === 1, off = (t + beat / 2) % beat;
    const kick = quiet && n % 4 ? 0 : Math.sin(2 * Math.PI * (48 * x + 9 * (1 - Math.exp(-x * 28)))) * Math.exp(-x * 9);
    const hat = (Math.random() * 2 - 1) * Math.exp(-off * 60) * 0.18, pad = Math.sin(2 * Math.PI * note * [4, 4.76, 6, 5.34][bar % 4] * t) * (quiet ? 0.28 : 0.13);
    data[i] = 26000 * Math.max(-1, Math.min(1, kick * 0.75 + hat + pad));
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', '-', ...(title ? ['-metadata', `title=${title}`, '-metadata', `artist=${artist}`] : []), '-id3v2_version', '3', '-b:a', '128k', file], { input: Buffer.from(data.buffer) });
}

const light = (id, name, address, does) => ({ id, name, address, size: does.length, parts: [{ row: id, name, channels: does.map((d, at) => ({ at, does: d, name: `${d[0].toUpperCase()}${d.slice(1)} ${at + 1}` })) }] });
export const demoLights = () => [light(3, 'UV tubes', 99, ['uv']), light(4, 'LED bar left', 0, ['brightness', 'red', 'green', 'blue', 'strobe']), light(5, 'LED bar right', 5, ['brightness', 'red', 'green', 'blue', 'strobe']), light(6, 'Relay box', 199, ['relay', 'relay']), light(7, 'Hazer', 509, ['hazer', 'hazer'])];

/** A finished project folder that stands in for one that somebody already has. */
export function demoProject(out, songs) {
  const doc = { ...newProject('Village Hall', 'demo'), lights: demoLights(), nextId: 8 };
  doc.songs = songs.map((s) => ({ ...s, guid: forStick(fs.readFileSync(s.mp3), s).guid }));
  doc.shows = [{ id: 'a', name: 'First', song: doc.songs[0].guid, blocks: [{ id: '1', track: '4', from: 0, to: 32, move: 'pulse', colours: ['red'] }] }, { id: 'b', name: 'Second', song: doc.songs[1].guid, blocks: [{ id: '2', track: '5', from: 0, to: 16, move: 'on', colours: ['blue'] }] }];
  return exportTo(doc, out);
}

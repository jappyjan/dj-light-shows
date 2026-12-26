// Made-up things to try the app with: a song that is only a drum and a few notes, and a project with a few lights.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readScript, writeScript } from '../../poc/src/script.js';
import { exportTo, newProject, openBase } from '../core/project.js';
import { addCues, mainVenue } from '../core/setup.js';
import { writeSetup } from '../core/setup-format.js';
import { endingFor } from '../core/show.js';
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

export const light = (id, name, address, does) => ({ id, name, address, size: does.length, parts: [{ row: id, name, channels: does.map((d, at) => ({ at, does: d, name: `${d[0].toUpperCase()}${d.slice(1)} ${at + 1}` })) }] });
export const demoLights = () => [light(3, 'UV tubes', 99, ['uv']), light(4, 'LED bar left', 0, ['brightness', 'red', 'green', 'blue', 'strobe']), light(5, 'LED bar right', 5, ['brightness', 'red', 'green', 'blue', 'strobe']), light(6, 'Relay box', 199, ['relay', 'relay']), light(7, 'Hazer', 509, ['hazer', 'hazer']), light(8, 'Moving head', 299, ['pan', 'tilt', 'brightness', 'red', 'green', 'blue', 'gobo'])];

/** A finished project folder that stands in for one that somebody already has. */
export function demoProject(out, songs) {
  const doc = { ...newProject('Village Hall', 'demo'), lights: demoLights(), nextId: 9 };
  doc.positions = [...doc.positions, { id: '11111111-2222-4333-8444-555555555555', name: 'Dance floor', aims: { 8: [0x40000000, 0x20000000] } }, { id: '66666666-7777-4888-9999-AAAAAAAAAAAA', name: 'Ceiling', aims: { 8: [0x7fffffff, 0xf0000000] } }];
  doc.songs = songs.map((s) => ({ ...s, guid: forStick(fs.readFileSync(s.mp3), s).guid }));
  doc.shows = [{ id: 'a', name: 'First', song: doc.songs[0].guid, blocks: [{ id: '1', track: '4', from: 0, to: 32, move: 'pulse', colours: ['red'] }] }, { id: 'b', name: 'Second', song: doc.songs[1].guid, blocks: [{ id: '2', track: '5', from: 0, to: 16, move: 'on', colours: ['blue'] }] }, ...(doc.songs[2] ? [{ id: 'c', name: 'Third', song: doc.songs[2].guid, blocks: [{ id: '3', track: '4', from: 0, to: 16, move: 'on' }] }] : [])];
  const r = exportTo(doc, out), base = openBase(out), file = path.join(base.dir, `{${doc.songs[2]?.guid ?? doc.songs[1].guid}}.ssfile`);
  if (doc.songs[2]) likeSoundSwitch(base, doc.songs[2], file);
  return r;
}

/** Turns the third show into one like SoundSwitch makes: everything in the row that all lights follow, with positions, movements and saved switches. */
function likeSoundSwitch(base, song, file) {
  const { setup, places } = addCues(base.setup, [{ name: 'Stars', values: [{ row: 8, type: 8, value: 0x40404040 }] }, { name: 'No pattern', values: [{ row: 8, type: 8, value: 0 }] }], 'demo');
  fs.writeFileSync(path.join(base.dir, 'SoundSwitchVenues.bin'), writeSetup(setup));
  const show = readScript(fs.readFileSync(file)), beat = 60000 / song.bpm, at = (b) => Math.round(song.first + b * beat), end = song.ms, keys = [{ t: 0, level: 0 }], colours = [];
  for (let b = 0; at(b + 1) < end; b++) keys.push({ t: at(b), level: b % 64 < 32 || b % 2 === 0 ? 0xffffffa0 : 0x60000000 }, { t: at(b + 1) - 2, level: b % 64 < 32 ? 0x50000000 : 0xb0000000 });
  const hues = [0xffff0000, 0xff0040ff, 0xffff00a0, 0xff00d0ff];
  for (let b = 0; at(b + 4) < end; b += 4) { const from = hues[(b / 4) % 4], to = b % 64 < 32 ? from : hues[(b / 4 + 1) % 4]; colours.push({ start: at(b), end: at(b + 4), from, fromExtra: 0, to, toExtra: 0 }); }
  const lanes = (r, k) => r.lanes.map((l) => (l.attr === 4 ? { ...l, keys: k } : l)), index = (name) => setup.positions.items.findIndex((p) => p.name === name), aims = Array.from({ length: 6 }, (_, i) => ({ t: at(i * 32), index: index(i % 2 ? 'Ceiling' : 'Dance floor') })).filter((p) => p.t < end);
  const own = (r) => r.id === 4; // one light does something of its own for a while
  const next = {
    ...show, ending: endingFor(mainVenue(setup).name),
    cuePresets: setup.cues.items.map((c, i) => ({ guid: c.guid, index: i })).sort((a, b) => (a.guid < b.guid ? -1 : 1)), cues: [{ t: 0, index: places[1] }, { t: at(32), index: places[0] }, { t: at(64), index: places[1] }],
    main: { ...show.main, lanes: lanes(show.main, keys), colours, positions: { ...show.main.positions, at: aims }, shapes: [{ params: [0.4, 0.4, 0.3, 0.3], flag: 0, start: at(64), end: at(96), kind: 5 }] },
    venues: show.venues.map((v) => ({ ...v, rows: v.rows.map((r) => ({ ...r, colours: own(r) ? [{ start: at(16), end: at(32), from: 0xffffff00, fromExtra: 0, to: 0xffffff00, toExtra: 0 }] : [], active: own(r) ? [{ start: at(16), end: at(32) }] : [], lanes: lanes(r, own(r) ? [{ t: 0, level: 0 }, { t: at(16), level: 0xffffffa0 }, { t: at(32) - 1, level: 0xffffffa0 }] : []) })) })),
  };
  fs.writeFileSync(file, writeScript(next));
}

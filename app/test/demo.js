// Made-up things to try the app with: a song that is only a drum and a few notes, and a project with a few lights.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readScript, writeScript } from '../../poc/src/script.js';
import { joined } from '../core/device.js';
import { exportTo, newProject, openBase } from '../core/project.js';
import { addCues, applyLights, mainVenue } from '../core/setup.js';
import { writeSetup } from '../core/setup-format.js';
import { endingFor } from '../core/show.js';
import { forStick } from '../core/mp3.js';

/** The start of a PNG that says how large it is. */
export const png = (size, more = 0) => { const b = Buffer.alloc(33 + more); b.write('\x89PNG\r\n\x1a\n', 'latin1'); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(size, 16); b.writeUInt32BE(size, 20); return `data:image/png;base64,${b.toString('base64')}`; };
/** The ranges of a project in the words of the library, as the picture needs them. */
export const toldBy = (ranges) => Object.fromEntries(Object.entries(ranges).map(([k, r]) => [k, joined(r)]));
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

/** A song list as long as a real one: 123,301 entries, only 24,644 with an ID, some of them twice, with paths from Macs and Windows. */
export function manySongs(count = 123301, withId = 24644) {
  const A = ['Night', 'Silver', 'Summer', 'Electric', 'Golden', 'Lost', 'Neon', 'Velvet', 'Midnight', 'Paper'], B = ['Drive', 'Hearts', 'Rain', 'Avenue', 'Signal', 'Garden', 'Echo', 'Parade', 'Mirror', 'Coast'], bands = ['Demo Band', 'The Placeholders', 'DJ Sample', 'Test Pilots', 'Lorem & Ipsum', 'Made Up'];
  const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`, songs = [], guids = new Set(), files = [];
  for (let i = 0; i < count; i++) {
    const title = `${A[i % 10]} ${B[Math.floor(i / 10) % 10]} ${Math.floor(i / 100)}`, artist = `${bands[i % 6]} ${i % 700}`, guid = i % 5 === 0 && i / 5 < withId ? id(i / 5 < withId - 13 ? i / 5 : i / 5 - 13) : null, name = `${artist} - ${title}.${i % 11 ? 'mp3' : 'flac'}`;
    songs.push({ guid, title, artist, file: i % 3 ? `/Users/dj/Music/${artist}/${name}` : `D:\\Music\\${name}`, bpm: 90 + (i % 60), ms: 180000 + (i % 100) * 1000, minor: 0, key: -1, grid: 1, beats: [{ first: 0.2, bpm: 90 + (i % 60) }] });
    if (guid && i % 1500 === 0) guids.add(guid);
    if (i % 400 === 0) files.push({ file: `Music/${name}`, mp3: !!(i % 11), title, artist, id: guid });
  }
  return { songs, guids, files };
}

/** A bar with four parts in one light: two coloured lamps, a laser and a flash. Such lights cannot be made in the app, only opened. */
export const partyBar = (row = 40, address = 220) => ({ id: row, name: 'Party bar', address, size: 11, parts: [
  { row, name: 'Par left - Party bar', channels: ['red', 'green', 'blue'].map((does, at) => ({ at, does, name: does })) }, { row: row + 1, name: 'Par right - Party bar', channels: ['red', 'green', 'blue'].map((does, i) => ({ at: 3 + i, does, name: does })) },
  { row: row + 2, name: 'Laser - Party bar', channels: [{ at: 6, does: 'laser', name: 'Laser' }, { at: 7, does: 'brightness', name: 'Dimmer' }] }, { row: row + 3, name: 'Flash - Party bar', channels: [{ at: 8, does: 'brightness', name: 'Dimmer' }, { at: 9, does: 'strobe', name: 'Strobe' }, { at: 10, does: 'white', name: 'White' }] }] });
/** A setup with lights of several parts, put together from single ones. */
export function setupWith(setup, lights, id) {
  const ones = lights.flatMap((l) => (l.parts.length < 2 ? [l] : l.parts.map((p) => { const min = Math.min(...p.channels.map((c) => c.at)); return { id: p.row, name: p.name, address: l.address + min, size: Math.max(...p.channels.map((c) => c.at)) - min + 1, parts: [{ ...p, channels: p.channels.map((c) => ({ ...c, at: c.at - min })) }] }; })));
  const f = structuredClone(applyLights(setup, ones, id)), v = mainVenue(f);
  for (const l of lights) if (l.parts.length > 1) {
    const from = ones.findIndex((o) => o.id === l.parts[0].row), n = l.parts.length, lamps = v.lights.slice(from, from + n), profiles = lamps.map((x) => v.profiles.find((p) => p.guid === x.profile)), [first] = profiles;
    first.name = l.name;
    first.modes[0] = { ...first.modes[0], channels: l.size, cells: profiles.map((p, i) => { const min = Math.min(...l.parts[i].channels.map((c) => c.at)); return { ...p.modes[0].cells[0], attributes: p.modes[0].cells[0].attributes.map((a) => ({ ...a, channel: a.channel + min, fine: a.fine + min })) }; }) };
    v.profiles = v.profiles.filter((p) => p === first || !profiles.includes(p));
    v.lights.splice(from, n, { ...lamps[0], address: l.address, cells: lamps.flatMap((x) => x.cells) }); v.numbers.splice(from, n, v.numbers[from]);
    ones.splice(from, n, { id: null });
    const rows = new Set(l.parts.map((p) => p.row)), mine = v.tracks.filter((t) => rows.has(t.row));
    v.tracks = [...v.tracks.filter((t) => !rows.has(t.row)), { row: 0xffffffff, name: l.name, label: l.name, tracks: mine, colour: mine[0].colour }];
  }
  return f;
}

/** One packet of light data, as a player sends it. */
export function artDmx(values, universe = 0) {
  const p = Buffer.alloc(18 + values.length);
  p.write('Art-Net\0', 'latin1'); p.writeUInt16LE(0x5000, 8); p.writeUInt16BE(14, 10); p.writeUInt16LE(universe, 14); p.writeUInt16BE(values.length, 16);
  p.set(values, 18);
  return p;
}

/** A song with sections that are known: [[kind, bars]]. `level`: all of them are equally loud. */
export function madeUpSong(sections, { rate = 11025, bpm = 126, first = 200, level = false } = {}) {
  const beat = 60 / bpm, length = sections.reduce((n, [, b]) => n + b, 0) * 4 * beat, out = new Float32Array(Math.ceil((first / 1000 + length) * rate)), tone = (f, t) => Math.sin(2 * Math.PI * f * t);
  let seed = 1, at = 0;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  for (const [kind, n] of sections) {
    const from = Math.round((first / 1000 + at * 4 * beat) * rate), to = Math.min(out.length, Math.round((first / 1000 + (at + n) * 4 * beat) * rate));
    let sum = 0;
    for (let i = from; i < to; i++) {
      const t = i / rate - first / 1000, x = t % beat, off = (t + beat / 2) % beat, way = (i - from) / (to - from), bar = Math.floor(t / beat / 4) % 4, root = [55, 65.4, 49, 58.3][bar];
      const kick = Math.sin(2 * Math.PI * (50 * x + 8 * (1 - Math.exp(-x * 30)))) * Math.exp(-x * 8), hat = noise() * Math.exp(-off * 60), chord = (o) => tone(root * 4 * o, t) + tone(root * 6 * o, t) + tone(root * 4.76 * o, t);
      const v = kind === 'intro' ? hat * 0.12 + chord(1) * 0.04 : kind === 'outro' ? hat * 0.1 + chord(1) * 0.03 : kind === 'break' ? chord(1) * 0.1 : kind === 'build' ? noise() * (0.03 + 0.3 * way) + chord(2) * 0.05 * (1 + way) : kind === 'drop' ? kick * 0.6 + tone(root, t) * 0.25 + hat * 0.2 + chord(1) * 0.05 : kind === 'low chord' ? chord(1) * 0.2 : kind === 'high chord' ? (chord(3) + tone(root * 25, t)) * 0.15 : 0;
      out[i] = v; sum += v * v;
    }
    if (level) { const by = 0.2 / Math.sqrt(sum / (to - from)); for (let i = from; i < to; i++) out[i] *= by; }
    at += n;
  }
  return out;
}

/** A small picture file as somebody could have drawn it: a black arrow on white, as an SVG. */
export const drawnPattern = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#fff"/><path d="M150 40L250 160H185V260H115V160H50z"/></svg>';

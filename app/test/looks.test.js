// Parts, looks and beat effects, what they become in the show, and that the live picture shows the same.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { readScript } from '../../poc/src/script.js';
import { dmxAt, meaning, WAYS } from '../core/dmx.js';
import { applyMood, compile, cutBlock, EFFECTS, effectsFor, fill, fitParts, joinPart, lay, LOOKS, MOODS, moveEdge, pattern, repeat, splitPart, starts } from '../core/looks.js';
import { lookAt } from '../core/original.js';
import { pictureOf, rangesOf } from '../core/picture.js';
import { buildFiles, newProject, openBase, openedProject, openShow, previewShow } from '../core/project.js';
import { checkBlocks, commonTracks, SHAPES, tracksOf } from '../core/timeline.js';
import { describe, emptySetup } from '../core/setup.js';
import { readSetup, writeSetup } from '../core/setup-format.js';
import { demoLights, demoProject, light, partyBar, setupWith, toldBy } from './demo.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-looks-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
/** Also a light with several parts, one of them a laser, and lamps that cannot dim. */
const lights = [...demoLights(), partyBar(), light(50, 'Old fogger', 400, ['brightness'])], tracks = tracksOf(lights), risky = tracks.filter((t) => t.risky || t.kind === 'relay').map((t) => t.id);
const seed = newProject('Looks', 'seed'), base = { setup: setupWith(emptySetup(seed.id, 'Looks'), lights, seed.id), guids: new Set(), songs: [] };
const song = { guid: 'AAAAAAAA-1111-4111-8111-000000000001', title: 'Song', artist: 'Band', bpm: 120, first: 100, ms: 60000 }, last = (song.ms - song.first) * song.bpm / 60000, clock = (b) => Math.round(song.first + b * 500);
const part = (name, from, to, look, own = {}) => ({ id: `${name} ${from}`, name, from, to, look, own }), block = (track, from, to, move, more = {}) => ({ id: `${track} ${from}`, track, from, to, move, ...more });
const doc = (show) => ({ ...seed, lights, nextId: 60, songs: [song], shows: [{ id: 's', name: 'Song', song: song.guid, parts: [], blocks: [], ...show }] });
/** What the written show does: a function from beat and row to { level, colour, … }. */
function played(show) {
  const d = doc(show), made = previewShow(d, base, d.shows[0]), venue = made.show.venues[0].guid, picture = pictureOf(made, lights), ranges = rangesOf(made.setup, lights);
  return { made, at: (beat, row) => lookAt(made.show, venue, String(row), clock(beat)), seen: (beat) => meaning(dmxAt(picture, lights, ranges, clock(beat)), lights, toldBy(ranges), { '6/0': { kind: 'lamp' }, '6/1': { kind: 'lamp' } }), made, picture };
}

test('the made-up bar with several parts is a good light setup', () => assert.deepEqual(describe(readSetup(writeSetup(base.setup))), lights));

test('nothing for all lights ever starts a hazer, smoke machine, laser or relay', () => {
  assert.deepEqual(new Set(risky), new Set(['6/0', '6/1', '7/0', '7/1', '42/6', '42', '50']));
  const parts = [part('Intro', 0, 32, null), part('Build', 32, 48, null), part('Drop', 48, last, null)], tries = [
    ...Object.keys(LOOKS).map((look) => ({ parts: parts.map((p) => ({ ...p, look })) })), ...Object.keys(MOODS).map((m) => ({ parts: applyMood(parts, m) })),
    ...Object.values(EFFECTS).map((e) => ({ blocks: [{ id: 'x', track: 'all', from: 0, to: last, ...e.block, colours: ['uv'] }] })),
  ];
  for (const show of tries) {
    const blocks = compile({ blocks: [], ...show }, tracks, last, 'p');
    assert.ok(!blocks.some((b) => risky.includes(b.track) || risky.includes(b.track.split('/')[0])), JSON.stringify(show));
    assert.deepEqual(starts({ blocks: [], ...show }, tracks), []);
    checkBlocks(blocks.map((b) => (b.position === 'p' ? { ...b } : b)), [...commonTracks(tracks), ...tracks]);
    const p = played({ ...show });
    for (let b = 0; b < last; b += 3.3) { const m = p.seen(b); assert.ok(!m.get(7).haze && !m.get(42).level && !m.get(50).level && ['6/0', '6/1'].every((k) => !m.get(k).level)); }
  }
  const own = { blocks: [block('7/0', 0, 4, undefined, { value: 200 }), block('6/1', 4, 8), block('42', 8, 10, 'on'), block('50', 8, 10, 'off')] };
  assert.deepEqual(starts(own, tracks), ['Hazer', 'Relay box', 'Laser']);
  const m = played(own);
  assert.ok(m.seen(1).get(7).haze > 0.7 && !m.seen(5).get(7).haze && m.seen(5).get('6/1').level && m.seen(9).get(42).level === 1);
});

test('the strongest one counts: own block, all lights, own setting in the part, look of the part', () => {
  const p = played({ parts: [part('One', 0, 16, 'warm', { 5: { move: 'on', colours: ['green'] } }), part('Two', 16, last, 'dark')], blocks: [block('all', 4, 8, 'on', { colours: ['blue'] }), block('4', 6, 10, 'on', { colours: ['red'] })] }), colour = (b, row) => p.at(b, row).colour & 0xffffff;
  const green = colour(2, 5), warm = colour(1, 4), blue = colour(5, 4), red = colour(7, 4);
  assert.equal(new Set([green, warm, blue, red]).size, 4);
  assert.equal(colour(5, 5), blue); assert.equal(colour(9, 4), red); assert.equal(colour(9, 5), green); assert.equal(colour(7, 5), blue);
  assert.ok(!p.at(20, 4).level && !p.at(20, 5).level);
  // The parts of one light do things of their own.
  const own = played({ parts: [part('One', 0, last, 'dark', { 40: { move: 'on', colours: ['red'] } })] });
  assert.ok(own.seen(3).get(40).level && !own.seen(3).get(41).level);
});

test('effects do what they say, and what a light cannot do is replaced or not offered', () => {
  const t = (id) => tracks.find((x) => x.id === String(id));
  assert.deepEqual(effectsFor(t(3)), ['on', 'strobe', 'off', 'blink']);
  assert.ok(!effectsFor(t(4)).includes('move') && effectsFor(t(8)).includes('move'));
  assert.ok(effectsFor({ id: 'all' }, true).includes('move') && !effectsFor({ id: 'all' }, false).includes('move'));
  const all = played({ blocks: [block('all', 0, 2, 'pulse', { every: 1, colours: ['red'] }), block('all', 2, 4, 'on', { level: 50, colours: ['red'] }), block('all', 4, 6, 'strobe'), block('all', 6, 8, 'fadein'), block('all', 8, 10, 'fadeout'), block('all', 10, 12, 'on'), block('4', 11, 12, 'off')] });
  assert.ok(all.at(0, 4).level > all.at(0.5, 4).level && all.at(1, 4).level > all.at(0.9, 4).level);
  assert.ok(all.seen(3).get(4).level > 0.45 && all.seen(3).get(4).level < 0.55 && all.seen(3).get(3).level === 1, 'UV that cannot dim is simply on');
  assert.ok(all.seen(5).get(4).strobe > 0.5, 'a strobe channel');
  const flicker = Array.from({ length: 8 }, (_, i) => all.seen(4 + i / 8 + 0.03).get(40).level);
  assert.deepEqual(flicker, [1, 0, 1, 0, 1, 0, 1, 0], 'fast on and off without one');
  assert.ok(all.at(6.2, 5).level < all.at(7.8, 5).level && all.at(8.2, 5).level > all.at(9.8, 5).level);
  assert.ok(all.at(10.5, 4).level && !all.at(11.5, 4).level && all.at(11.5, 5).level);
  // A quarter of a beat is exact.
  const short = played({ blocks: [block('4', 1.25, 1.5, 'on')] });
  assert.deepEqual([1.24, 1.26, 1.49, 1.51].map((b) => !!short.at(b, 4).level), [false, true, true, false]);
});

test('moving lights move with a look, a beat effect and their own setting', () => {
  const p = played({ parts: [part('One', 0, 32, 'drop'), part('Two', 32, last, 'dark', { '8/move': { shape: 1, speed: 30, size: 60 } })], blocks: [block('all', 8, 16, 'move', { shape: 2, speed: 80, size: 80 }), block('8', 12, 16, 'move', { shape: 3, speed: 10, size: 10 })] });
  const row = p.made.show.venues[0].rows.find((r) => r.id === 8), main = (b) => row.shapes.find((s) => s.start <= clock(b) && clock(b) < s.end)?.kind;
  assert.deepEqual([2, 9, 13, 20, 40].map(main), [LOOKS.drop.move.shape, 2, 3, LOOKS.drop.move.shape, 1]);
  const pans = [0, 1, 2, 3, 4, 5, 6].map((b) => p.seen(b).get(8).pan);
  assert.ok(Math.max(...pans) - Math.min(...pans) > 0.02);
  assert.equal(WAYS.length, SHAPES.length);
});

test('the live picture shows what the written show says', () => {
  const p = played({ parts: applyMood([part('Intro', 0, 32, null), part('Drop', 32, 90, null), part('Outro', 90, last, null)], 'party'), blocks: [block('6/0', 10, 20)] });
  for (let b = 0.05; b < last; b += 0.37) {
    const m = p.seen(b);
    for (const id of [4, 5, 8]) {
      const want = p.at(b, id), level = Math.min(1, want.level / 0xffffffa0 * 1), got = m.get(id);
      assert.ok(Math.abs(got.level - level) < 0.03 || !(want.colour & 0xffffff), `beat ${b}, light ${id}: ${got.level} and ${level}`);
      if (level > 0.1 && want.colour & 0xffffff) { const c = [16, 8, 0].map((s) => (want.colour >>> s) & 255), top = Math.max(...c); c.forEach((v, i) => assert.ok(Math.abs(v / top - got.colour[i] / 255) < 0.03)); }
    }
    assert.equal(m.get('6/0').level, Number(b >= 10 && b < 20));
  }
});

test('meaning: 16 bits, colour without a dimmer, unknown colour wheels stay white', () => {
  const two = { id: 1, name: 'Head', address: 10, size: 5, parts: [{ row: 1, name: 'Head', channels: [{ at: 0, fine: 1, does: 'pan' }, { at: 2, does: 'tilt' }, { at: 3, does: 'brightness' }, { at: 4, does: 'wheel' }] }] }, all = [two, light(2, 'Par', 30, ['red', 'green', 'blue']), light(3, 'Spot', 40, ['brightness', 'strobe', 'uv', 'laser', 'smoke', 'gobo'])], v = new Uint8Array(512);
  v.set([128, 64, 255, 128, 77], 10); v.set([0, 64, 0], 30);
  const m = meaning(v, all, {});
  assert.ok(Math.abs(m.get(1).pan - (128 * 256 + 64) / 65535) < 1e-9);
  assert.deepEqual([m.get(1).tilt, m.get(1).colour], [1, [255, 255, 255]]);
  assert.deepEqual([m.get(2).colour, m.get(2).level], [[0, 255, 0], 64 / 255]);
  assert.deepEqual(meaning(v, all, toldBy({ '1/4': [{ from: 70, to: 80, argb: 0xffff8000, kind: 89 }] })).get(1).colour, [255, 128, 0]);
  v.set([255, 100, 255, 51, 25, 9], 40);
  const s = meaning(v, all, toldBy({ '3/1': [{ from: 0, to: 9, kind: 43 }, { from: 10, to: 210, kind: 46 }] })).get(3);
  assert.ok(Math.abs(s.strobe - 0.45) < 0.01 && s.laser === 0.2 && Math.abs(s.smoke - 25 / 255) < 1e-9 && s.gobo === 9 && s.colour[2] === 255);
});

test('a SoundSwitch show: nothing changed stays the same, an effect changes only its row and time', () => {
  const songs = ['One', 'Two', 'Three'].map((title, i) => { const f = path.join(work, `${title}.mp3`), b = Buffer.alloc(4000, i + 1); b.writeUInt32BE(0xfffb9000, 0); fs.writeFileSync(f, b); return { mp3: f, title, artist: 'Demo Band', bpm: 120, first: 100, ms: 60000 }; });
  demoProject(path.join(work, 'stick'), songs);
  const base = openBase(path.join(work, 'stick')), d = openedProject(base), guid = base.songs.find((s) => s.title === 'Three').guid, { data, show } = openShow(d, base, guid), original = readScript(data), venue = show.from.venue, get = () => data;
  assert.ok(isDeepStrictEqual(previewShow(d, base, show, get).show, original));
  assert.deepEqual(Object.keys(buildFiles({ ...d, shows: [show] }, base, get).files), []);
  // Cutting a block in two where it lies changes nothing either.
  const own = show.blocks.find((x) => x.track === 'main' && x.move === 'original'), mid = Math.round((own.from + own.to) / 2), half = (from, to) => ({ ...own, id: `half ${from}`, from, to, src: { ...own.src, at: own.src.at + from - own.from } });
  assert.ok(isDeepStrictEqual(previewShow(d, base, { ...show, blocks: [...show.blocks.filter((x) => x !== own), half(own.from, mid), half(mid, own.to)] }, get).show, original));
  const compare = (next, rows, from, to) => { const a = previewShow(d, base, next, get).show; for (const row of [3, 4, 5, 8]) for (let b = 0.1; b < 100; b += 0.7) { const x = lookAt(original, venue, String(row), clock(b)), y = lookAt(a, venue, String(row), clock(b)), inside = rows.includes(row) && b >= from && b < to; if (!inside) assert.deepEqual([y.level, y.level ? y.colour : 0], [x.level, x.level ? x.colour : 0], `row ${row}, beat ${b}`); } return a; };
  const one = compare({ ...show, blocks: [...show.blocks, block('5', 40, 44, 'on', { colours: ['green'] })] }, [5], 40, 44);
  assert.ok(lookAt(one, venue, '5', clock(42)).colour !== lookAt(original, venue, '5', clock(42)).colour);
  compare({ ...show, blocks: [...show.blocks, block('all', 40, 44, 'on', { colours: ['green'] })] }, [3, 4, 5, 8], 40, 44);
  // Saved switches and the hazer of the show stay what they are.
  assert.deepEqual(one.cues, original.cues);
});

test('fills, repeats and patterns are ordinary blocks', () => {
  let n = 0;
  const id = () => `n${++n}`, make = (from, to) => ({ id: id(), track: '4', from, to, move: 'on' }), spans = (list) => list.map((b) => [b.from, b.to]);
  assert.deepEqual(spans(fill(make, 0, 4, 1, 1)), [[0, 1], [1, 2], [2, 3], [3, 4]]);
  assert.deepEqual(spans(fill(make, 0, 8, 2, 1)), [[0, 1], [2, 3], [4, 5], [6, 7]]);
  assert.deepEqual(spans(fill(make, 0, 10, 4, 1)), [[0, 1], [4, 5], [8, 9]]);
  assert.deepEqual(spans(fill(make, 0, 0.75, 0.5, 0.25)), [[0, 0.25], [0.5, 0.75]]);
  const two = [block('4', 0, 1, 'on'), block('5', 7, 9, 'on'), block('4', 12, 13, 'off'), block('3', 20, 21, 'on')], r = repeat(two, 0, 8, 0, 20, id);
  assert.deepEqual(r.filter((b) => b.track === '4').map((b) => [b.from, b.to]).sort((a, b) => a[0] - b[0]), [[0, 1], [8, 9], [16, 17]]);
  assert.deepEqual(r.filter((b) => b.track === '5').map((b) => [b.from, b.to]).sort((a, b) => a[0] - b[0]), [[7, 8], [15, 16]]);
  assert.equal(r.filter((b) => b.track === '3').length, 1);
  const on = (...list) => Array.from({ length: 16 }, (_, i) => list.includes(i)), steps = [{ on: on(0, 4), block: { track: '4', move: 'pulse' } }, { on: on(8, 9, 10), block: { track: '5', move: 'on' } }], end = [{ on: on(15), block: { track: '4', move: 'on' } }], p = pattern(steps, end, 32, 80, id);
  assert.deepEqual(p.filter((b) => b.track === '4').map((b) => b.from), [32, 36, 48, 52, 79]);
  assert.deepEqual(spans(p.filter((b) => b.track === '5')), [[40, 43], [56, 59]]);
  assert.equal(new Set(p.map((b) => b.id)).size, p.length);
  // Something new takes the place of what was there in the same row.
  assert.deepEqual(spans(lay([block('4', 0, 8, 'on'), block('5', 0, 8, 'on')], [block('4', 2, 4, 'off')])), [[0, 2], [4, 8], [0, 8], [2, 4]]);
});

test('parts have no gaps and do not overlap, whatever is done to them', () => {
  const whole = (list) => { assert.equal(list[0].from, 0); assert.equal(list.at(-1).to, last); list.slice(1).forEach((p, i) => assert.equal(p.from, list[i].to)); return list; };
  let parts = [part('A', 0, 32, 'chill'), part('B', 32, 64, 'drop'), part('C', 64, last, 'warm')];
  parts = whole(moveEdge(parts, 0, 40)); assert.equal(parts[1].from, 40);
  parts = whole(moveEdge(parts, 0, 500)); assert.equal(parts[1].from, 63);
  parts = whole(splitPart(parts, parts[0].id, 16, 'new')); assert.deepEqual(parts.map((p) => p.look), ['chill', 'chill', 'drop', 'warm']);
  assert.equal(splitPart(parts, 'new', 16, 'x').length, 4);
  parts = whole(joinPart(parts, parts[0].id)); assert.equal(parts.length, 3);
  assert.equal(joinPart(parts, parts[2].id), parts);
  assert.deepEqual(fitParts([part('A', 0, 32, null), part('B', 32, 64, null)], 48).map((p) => p.to), [32, 48]);
});

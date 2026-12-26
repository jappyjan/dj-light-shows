// Finding the parts of songs. All songs are made here, so what is right is known.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findParts } from '../core/structure.js';
import { madeUpSong } from './demo.js';

const RATE = 11025, bars = (list) => list.map((p) => [p.from / 4, p.to / 4]), look = (song, more = {}) => findParts(madeUpSong(song, { rate: RATE, ...more }), RATE, { bpm: more.bpm ?? 126, first: more.first ?? 200 });
const whole = ({ parts }) => { assert.equal(parts[0].from, 0); parts.slice(1).forEach((p, i) => assert.equal(p.from, parts[i].to)); };

test('a club song: intro, build, drop, break, build, drop, outro', () => {
  const r = look([['intro', 16], ['build', 8], ['drop', 16], ['break', 16], ['build', 8], ['drop', 16], ['outro', 8]]);
  whole(r); assert.equal(r.sure, true);
  assert.deepEqual(bars(r.parts).map(([a]) => a), [0, 16, 24, 40, 56, 64, 80]);
  assert.deepEqual(r.parts.map((p) => p.name), ['Intro', 'Build', 'Drop', 'Break', 'Build', 'Drop', 'Outro']);
  assert.equal(r.parts[2].same, r.parts[5].same); assert.notEqual(r.parts[2].same, r.parts[3].same);
  assert.deepEqual(look([['intro', 16], ['build', 8], ['drop', 16], ['break', 16], ['build', 8], ['drop', 16], ['outro', 8]]), r, 'the same again');
});

test('a change of sound is found although the loudness stays the same', () => {
  const r = look([['low chord', 16], ['high chord', 16], ['low chord', 16]], { level: true });
  whole(r); assert.deepEqual(bars(r.parts).map(([a]) => a), [0, 16, 32]); assert.equal(r.parts[0].same, r.parts[2].same); assert.notEqual(r.parts[0].same, r.parts[1].same);
  assert.equal(r.sure, false); assert.deepEqual(r.parts.map((p) => p.name), ['Part 1', 'Part 2', 'Part 3']);
});

test('a song that never changes gets numbered parts, and the app says that it is not sure', () => {
  for (const r of [look([['drop', 64]]), findParts(new Float32Array(RATE * 60), RATE, { bpm: 120, first: 100 })]) { whole(r); assert.equal(r.sure, false); assert.ok(r.parts.every((p) => /^Part \d$/.test(p.name))); }
});

test('other speeds, and bars that start later than the first beat', () => {
  const song = [['intro', 8], ['drop', 16], ['break', 8], ['drop', 16]];
  for (const bpm of [92.5, 140]) { const r = look(song, { bpm }); whole(r); assert.deepEqual(bars(r.parts).map(([a]) => a), [0, 8, 24, 32], `${bpm}`); }
  // The first beat that was found is two beats before the first bar.
  const beat = 60000 / 126, r = findParts(madeUpSong(song, { rate: RATE, first: 200 + 2 * beat }), RATE, { bpm: 126, first: 200 });
  assert.equal(r.shift, 2); assert.deepEqual(bars(r.parts).map(([a]) => a), [0, 8, 24, 32]);
});

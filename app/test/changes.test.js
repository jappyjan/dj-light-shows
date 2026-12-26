// What happens around a change: what goes along with it, what can be undone, and what a show does and does not start. Made-up data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { framesOf } from '../../poc/src/tag.js';
import { canUndo, follow } from '../core/changes.js';
import { problems } from '../core/lights.js';
import { compile, moveEdge, retime, starts } from '../core/looks.js';
import { forStick, readTags } from '../core/mp3.js';
import { applyBlocks, lookAt, partsOf } from '../core/original.js';
import { newProject, previewShow } from '../core/project.js';
import { addCues, applyLights, describeCues, emptySetup } from '../core/setup.js';
import { defaultStage } from '../core/stage.js';
import { lightKeys, tracksOf } from '../core/timeline.js';
import { demoLights, light } from './demo.js';

const block = (id, track, more) => ({ id, track, from: 0, to: 4, move: 'on', ...more }), show = (id, song, more) => ({ id, name: id, song, blocks: [block(`${id}1`, '4')], ...more });

test('blocks and settings of a light that goes away go too, and the light gets no place any more', () => {
  const lights = demoLights(), doc = { lights, stages: [defaultStage(lights)], removed: [], back: [], shows: [show('a', 'A', { blocks: [block('1', '4'), block('2', '7/0'), block('3', 'all')], parts: [{ id: 'p', own: { 4: { move: 'on' }, '8/move': { move: 'move' }, 7: { move: 'on' } } }] }), show('b', 'B')] };
  const { doc: next, lost } = follow({ ...doc, lights: lights.filter((l) => ![7, 8].includes(l.id)) }, doc, null);
  assert.equal(lost, 1); assert.deepEqual(next.shows[0].blocks.map((b) => b.id), ['1', '3']); assert.deepEqual(Object.keys(next.shows[0].parts[0].own), ['4']); assert.equal(next.shows[1], doc.shows[1]);
  assert.ok(!(7 in next.stages[0].places) && 4 in next.stages[0].places);
});

test('a show that is in the location but not in the project any more is remembered, once', () => {
  const ours = show('a', 'A'), theirs = show('b', 'B', { from: { guid: 'B', hash: 'h' } }), empty = show('c', 'C', { blocks: [] }), saved = { shows: [ours, theirs, empty], lights: [] }, doc = { ...saved, removed: [], back: [] };
  const { doc: next } = follow({ ...doc, shows: [] }, doc, saved); assert.deepEqual([next.removed, next.back], [['A'], [theirs.from]]);
  assert.deepEqual(follow({ ...next, shows: [] }, doc, saved).doc.back.length, 1);
  assert.deepEqual(follow({ ...doc, shows: [], removed: ['B'] }, doc, saved).doc.back, [], 'one that was removed on purpose does not come back');
  assert.deepEqual(follow({ ...doc, shows: [] }, doc, null).doc.removed, [], 'nothing is saved yet');
});

test('undo ends at a save that took something away', () => {
  const saved = { shows: [show('a', 'A')], lights: [{ id: 1 }] }, doc = { shows: [show('a', 'A')], lights: [{ id: 1 }, { id: 2 }], removed: [], back: [] };
  assert.equal(canUndo(doc, saved, ['A']), true); assert.equal(canUndo(doc, null), true);
  for (const bad of [{ removed: ['X'] }, { back: [{}] }, { lights: [{ id: 2 }] }]) assert.equal(canUndo({ ...doc, ...bad }, saved), false);
  assert.equal(canUndo(doc, saved, ['B']), false, 'a SoundSwitch show that ours replaced is only in the backup');
});

test('half and double tempo keep everything at the same time, a small correction keeps the beats', () => {
  const song = { bpm: 140, first: 0, ms: 60000 }, s = { blocks: [block('1', '4', { from: 8, to: 16 })], parts: [{ id: 'a', from: 0, to: 32 }, { id: 'b', from: 32, to: 140 }] };
  const half = retime(s, song, { ...song, bpm: 70 }); assert.deepEqual([half.blocks[0].from, half.blocks[0].to], [4, 8]); assert.deepEqual(half.parts.map((p) => [p.from, p.to]), [[0, 16], [16, 70]]);
  const back = retime(half, { ...song, bpm: 70 }, song); assert.deepEqual(back.blocks, s.blocks); assert.deepEqual(back.parts, s.parts);
  const little = retime(s, song, { ...song, bpm: 141 }); assert.deepEqual(little.blocks, s.blocks); assert.equal(little.parts.at(-1).to, 141);
});

test('colours take turns with every blink', () => {
  const [t] = tracksOf([light(4, 'Bar', 0, ['brightness', 'red', 'green', 'blue'])]), { keys, colours } = lightKeys([block('1', '4', { move: 'blink', every: 1, colours: ['red', 'blue'], to: 8 })], (b) => b * 500, 8000, t);
  const at = (beat) => { const x = beat * 500 + 100, c = colours.find((s) => s.start <= x && x < s.end); return keys.findLast((k) => k.t <= x).level ? c.from & 0xffffff : null; };
  const red = at(0), blue = at(2); assert.notEqual(red, blue); assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(at), [red, null, blue, null, red, null, blue, null]);
});

test('an own effect does not stop the movement of the look', () => {
  const lights = [light(8, 'Head', 0, ['pan', 'tilt', 'brightness', 'red', 'green', 'blue'])], go = (own) => compile({ blocks: [], parts: [{ id: 'p', from: 0, to: 16, look: 'chill', own }] }, tracksOf(lights), 16, 'C').filter((b) => b.track === '8/shape').length;
  assert.ok(go({}) > 0); assert.equal(go({ 8: { move: 'on', colours: ['red'] } }), go({}));
});

test('saved switches that turn on a hazer or relay are named before saving', () => {
  const lights = demoLights(), { setup } = addCues(applyLights(emptySetup('p', 'P'), lights, 'p'), [{ name: 'Haze', values: [{ row: 7, type: 82, value: 0xffffffff }] }, { name: 'Stars', values: [{ row: 8, type: 8, value: 5 }] }, { name: 'All off', values: [{ row: 7, type: 82, value: 0 }] }], 'theirs'), cues = describeCues(setup, 'p');
  const runs = (name) => starts({ blocks: [{ id: 'x', track: 'cues', from: 0, to: 1, cue: [cues.find((c) => c.name === name).id] }] }, tracksOf(lights), cues);
  assert.deepEqual([runs('Haze'), runs('Stars'), runs('All off')], [['Hazer'], [], []]);
  assert.ok(!cues.some((c) => c.own)); assert.deepEqual(describeCues(setup, 'theirs').filter((c) => c.own).map((c) => c.name).sort(), ['All off', 'Haze', 'Stars']);
});

test('a recorded block of a hazer or laser that is removed or moved leaves the light off, not on Main', () => {
  const lights = [...demoLights(), light(50, 'Old fogger', 400, ['brightness'])], s = newProject('Rec', 'rec'), song = { guid: 'G', title: 'x', bpm: 120, first: 100, ms: 60000 };
  const { show } = previewShow({ ...s, lights, songs: [song] }, null, { id: 's', name: 's', song: 'G', parts: [], blocks: [block('1', '50', { from: 8, to: 16 })] }), venue = show.venues[0].guid;
  // Everything else is on all the time, and the smoke machine follows it except where it has its own block.
  show.main.lanes = show.main.lanes.map((l) => (l.attr === 4 ? { ...l, keys: [{ t: 0, level: 0xffffffa0 }, { t: 60000, level: 0xffffffa0 }] } : l));
  for (const r of show.venues[0].rows) if (r.id === 50) { r.active = [{ start: 4100, end: 8100 }]; r.lanes = r.lanes.map((l) => (l.attr === 4 ? { ...l, keys: [{ t: 0, level: 0 }, { t: 4100, level: 0xffffffa0 }, { t: 8099, level: 0xffffffa0 }] } : l)); }
  const tracks = tracksOf(lights), all = [{ id: 'main', kind: 'colour', dims: true, lamps: [] }, ...tracks], own = partsOf(show, venue, tracks), mine = own.find((b) => b.track === '50'), at = (out, t) => lookAt(out, venue, '50', t).level;
  assert.ok(mine && at(show, 5000) > 0);
  const gone = applyBlocks(show, venue, all, partsOf(show, venue, all).filter((b) => b.track !== '50'), { positions: [], cues: [] }); assert.equal(at(gone, 5000), 0);
  const moved = applyBlocks(show, venue, all, partsOf(show, venue, all).map((b) => (b.track === '50' ? { ...b, from: b.from + 40, to: b.to + 40 } : b)), { positions: [], cues: [] }); assert.equal(at(moved, 5000), 0); assert.ok(at(moved, 25000) > 0);
  assert.deepEqual(starts({ blocks: [{ ...mine, from: mine.from + 40, to: mine.to + 40 }] }, tracks), ['Old fogger']); assert.deepEqual(starts({ blocks: [mine] }, tracks), []);
});

test('what is wrong with a light is said in the words of the screen', () => assert.match(problems([light(3, 'A', 0, ['uv', 'uv'])])[0].text, /“UV” is there twice/));

test('tags with sizes the way iTunes writes them keep their picture, and a damaged tag is left alone', () => {
  const size7 = (n) => Buffer.from([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]), frame = (name, body) => { const h = Buffer.alloc(10); h.write(name, 'latin1'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
  const title = frame('TIT2', Buffer.from('\x03Song', 'latin1')), picture = frame('APIC', Buffer.alloc(300, 0x41)), sound = Buffer.alloc(4000, 7); sound.writeUInt32BE(0xfffb9000, 0);
  const file = (...frames) => { const body = Buffer.concat(frames); return Buffer.concat([Buffer.from('ID3\x04\x00\x00', 'latin1'), size7(body.length), body, sound]); };
  const { data, guid } = forStick(file(title, picture), { title: 'Song', artist: 'A' }), tag = data.subarray(10, data.length - sound.length);
  assert.ok(data.includes(Buffer.alloc(300, 0x41))); assert.ok(data.subarray(-sound.length).equals(sound)); assert.deepEqual([readTags(data).title, readTags(data).id], ['Song', guid]);
  assert.ok(framesOf(tag, 4).ok); assert.equal(framesOf(tag, 4).list.filter((f) => f.name === 'APIC').length, 1);
  const broken = Buffer.concat([title, picture.subarray(0, 50)]); assert.throws(() => forStick(Buffer.concat([Buffer.from('ID3\x04\x00\x00', 'latin1'), size7(broken.length), broken, sound]), { title: 'Song', artist: 'A' }), /damaged tag/);
});

test('a change that is undone leaves the very same project', () => {
  const lights = demoLights(), doc = { lights, stages: [defaultStage(lights)], removed: [], back: [], shows: [show('a', 'A')] }, other = { ...doc, lights: lights.map((l) => ({ ...l })) };
  assert.equal(follow(doc, other, doc).doc, doc);
});

test('what SoundSwitch recorded is only named when it was moved or changed', () => {
  const lights = demoLights(), tracks = tracksOf(lights), haze = tracks.find((t) => t.risky), b = { id: 'cues@0', track: 'cues', from: 2, to: 3, cue: ['c'], was: { from: 2, cue: ['c'] } }, cues = [{ id: 'c', sets: [haze.id] }, { id: 'd', sets: [haze.id] }], go = (more) => starts({ blocks: [{ ...b, ...more }] }, tracks, cues).length;
  assert.deepEqual([go({}), go({ from: 4 }), go({ cue: ['d'] }), go({ was: undefined })], [0, 1, 1, 1]);
});

test('borders of parts are always on a beat', () => assert.deepEqual(moveEdge([{ id: 'a', from: 0, to: 8 }, { id: 'b', from: 8, to: 300.37 }], 0, 400).map((p) => [p.from, p.to]), [[0, 299], [299, 300.37]]));

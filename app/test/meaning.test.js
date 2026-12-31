// What the values of known devices look like: every range at its first and last value.
import assert from 'node:assert/strict';
import test from 'node:test';
import { saysOf } from '../core/device.js';
import { lightFrom } from '../core/device.js';
import { deviceOf, shownDevice } from '../core/devices.js';
import { dmxAt, meaning } from '../core/dmx.js';
import { hue, moment } from '../core/motion.js';
import { explain, pictureOf, rangesOf } from '../core/picture.js';
import { newProject, previewShow } from '../core/project.js';
import { applyLights, emptySetup } from '../core/setup.js';
import { drawnAs } from '../core/stage.js';
import { light } from './demo.js';

const GIG = 'own/gigbar-move-ils', CAMEO = 'ofl/cameo/flat-par-can-tri-7x-3w-ir', WLED = 'ofl/wled/wled', P = newProject('Meaning', 'meaning');
const from = (id, size, row, name, address) => { const mode = deviceOf(id).modes.find((m) => m.size === size && whole(m)); return { light: lightFrom(mode, row, name, address), is: { from: { id, mode: mode.name } } }; }, whole = (m) => m.parts.every((p) => p.channels.length);
/** A made-up light of a device with its values: `see({ 32: 50 }, 'Laser')`, channels counted from 1 as in the manual. */
function rig(id, size) {
  const { light: l, is } = from(id, size, 3, 'Test', 0), devices = { [l.id]: is }, k = explain(applyLights(emptySetup(P.id, 'x'), [l], P.id, devices), [l], devices), values = new Uint8Array(512);
  return { l, k, part: (n) => l.parts.find((p) => p.name.startsWith(n)), see(set, name) { values.fill(0); for (const [c, v] of Object.entries(set)) values[c - 1] = v; return meaning(values, [l], k.means).get(l.parts.find((p) => p.name.startsWith(name)).row); } };
}
const bar = rig(GIG, 52), RED = [255, 0, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255], WHITE = [255, 255, 255];
const both = (a, z, go) => { for (const v of [a, z]) go(v); };

for (const [spot, at] of [['Spot 1', 35], ['Spot 2', 44]]) {
  const see = (more) => bar.see({ [at + 7]: 255, [at + 8]: 5, ...more }, spot);
  test(`${spot}: colour wheel`, () => {
    for (const [a, z, c] of [[0, 6, WHITE], [7, 13, RED], [14, 20, [255, 128, 0]], [21, 27, [255, 255, 0]], [28, 34, GREEN], [35, 41, BLUE], [42, 48, [255, 180, 107]], [49, 55, [0, 255, 255]], [56, 62, [255, 0, 255]], [63, 64, [191, 255, 0]]]) both(a, z, (v) => { const s = see({ [at + 5]: v }); assert.deepEqual(s.colour, c, String(v)); assert.equal(s.cycle, undefined); assert.equal(s.level, 1); });
    for (const [a, z] of [[65, 189], [190, 221], [224, 255]]) both(a, z, (v) => assert.ok(see({ [at + 5]: v }).cycle, String(v)));
    assert.equal(see({ [at + 5]: 190 }).cycle.way, 1); assert.ok(see({ [at + 5]: 190 }).cycle.speed > see({ [at + 5]: 221 }).cycle.speed); assert.equal(see({ [at + 5]: 255 }).cycle.way, -1); assert.ok(see({ [at + 5]: 255 }).cycle.speed > see({ [at + 5]: 224 }).cycle.speed);
    both(222, 223, (v) => assert.equal(see({ [at + 5]: v }).cycle, undefined));
  });
  test(`${spot}: gobo wheel`, () => {
    const shapes = ['dots', 'blades', 'swirl', 'star', 'circles', 'coil', 'trefoil', 'ring', 'flower'];
    for (const [a, z] of [[0, 5], [118, 127]]) both(a, z, (v) => assert.equal(see({ [at + 6]: v }).pattern, undefined));
    shapes.forEach((shape, i) => both(6 + i * 6, i === 8 ? 63 : 11 + i * 6, (v) => { const s = see({ [at + 6]: v }); assert.deepEqual([s.pattern.shape, s.pattern.name, s.pattern.shake, s.text], [shape, `Gobo ${i + 1}`, 0, `Gobo ${i + 1}`]); }));
    shapes.toReversed().forEach((shape, i) => both(64 + i * 6, 69 + i * 6, (v) => { const s = see({ [at + 6]: v }); assert.equal(s.pattern.shape, shape); assert.ok(s.pattern.shake > 0); }));
    both(128, 189, (v) => assert.ok(see({ [at + 6]: v }).pattern.scroll > 0)); both(194, 255, (v) => assert.ok(see({ [at + 6]: v }).pattern.scroll < 0)); both(190, 193, (v) => assert.ok(!see({ [at + 6]: v }).pattern?.scroll));
  });
  test(`${spot}: shutter, dimmer and movement`, () => {
    both(0, 3, (v) => assert.equal(see({ [at + 8]: v }).level, 0));
    for (const [a, z] of [[4, 7], [216, 255]]) both(a, z, (v) => { const s = see({ [at + 8]: v }); assert.equal(s.level, 1); assert.equal(s.strobe, 0); });
    for (const [a, z, flash] of [[8, 76, 'strobe'], [77, 145, 'pulse'], [146, 215, 'random']]) { both(a, z, (v) => assert.equal(see({ [at + 8]: v }).flash, flash)); assert.ok(see({ [at + 8]: z }).strobe > see({ [at + 8]: a }).strobe); }
    assert.equal(see({ [at + 7]: 0 }).level, 0);
    const s = see({ [at]: 128, [at + 1]: 0, [at + 2]: 255, [at + 3]: 255 }); assert.ok(Math.abs(s.pan - 0.5) < 0.01); assert.equal(s.tilt, 1);
  });
}
test('derbies: colour, strobe, and which way they turn', () => {
  for (const [name, at] of [['Derby 1', 15], ['Derby 2', 21]]) {
    const see = (more) => bar.see({ [at]: 255, ...more }, name);
    assert.deepEqual(see({}).colour, RED); assert.equal(see({}).turn, undefined); assert.equal(see({ [at + 5]: 128 }).turn, undefined);
    both(1, 127, (v) => assert.ok(see({ [at + 5]: v }).turn > 0)); both(129, 255, (v) => assert.ok(see({ [at + 5]: v }).turn < 0));
    assert.ok(see({ [at + 5]: 127 }).turn > see({ [at + 5]: 1 }).turn); assert.ok(see({ [at + 5]: 255 }).turn < see({ [at + 5]: 129 }).turn);
    assert.equal(see({ [at + 4]: 0 }).strobe, 0); for (const v of [1, 250, 251, 255]) assert.ok(see({ [at + 4]: v }).strobe > 0);
    assert.equal(drawnAs(bar.l, bar.part(name), bar.k.means), 'derby');
  }
});
test('pars mix their colours', () => {
  for (const [name, at] of [['Par 1', 1], ['Par 2', 8]]) { assert.deepEqual(bar.see({ [at + 1]: 255 }, name).colour, GREEN); assert.equal(bar.see({ [at + 2]: 128 }, name).level.toFixed(2), '0.50'); assert.ok(bar.see({ [at + 5]: 255 }, name).level > 0); assert.equal(bar.see({ [at + 6]: 255 }, name).level, 0); assert.equal(bar.see({ [at + 6]: 0 }, name).strobe, 0); for (const v of [1, 250, 251, 255]) assert.ok(bar.see({ [at + 6]: v }, name).strobe > 0, String(v)); }
});
test('the flash is as bright as the brightest of its four lamps', () => {
  assert.equal(bar.see({ 28: 128, 30: 255, 27: 3 }, 'Flash').level, 1); assert.equal(bar.see({ 28: 51 }, 'Flash').level, 0.2); assert.deepEqual(bar.see({ 28: 51 }, 'Flash').colour, WHITE); assert.equal(bar.see({ 31: 200 }, 'Flash').level, 0);
  assert.equal(bar.see({ 28: 255 }, 'Flash').strobe, 0); for (const v of [1, 250, 251, 255]) assert.ok(bar.see({ 28: 255, 31: v }, 'Flash').strobe > 0, String(v)); assert.equal(drawnAs(bar.l, bar.part('Flash'), bar.k.means), 'lamp');
});
test('the laser is only on when its colour is', () => {
  both(0, 5, (v) => assert.equal(bar.see({ 32: v, 33: 255, 34: 200 }, 'Laser').laser, 0)); assert.equal(bar.see({ 34: 200 }, 'Laser').level, 0);
  for (const [a, z, list] of [[6, 41, [RED]], [42, 77, [GREEN]], [78, 113, [BLUE]], [114, 149, [RED, GREEN]], [150, 185, [RED, BLUE]], [186, 221, [GREEN, BLUE]], [222, 255, [RED, GREEN, BLUE]]]) both(a, z, (v) => { const s = bar.see({ 32: v }, 'Laser'); assert.equal(s.laser, 1); assert.deepEqual(s.colours ?? [s.colour], list); });
  for (const v of [0, 128]) assert.equal(bar.see({ 32: 10, 34: v }, 'Laser').turn, undefined); both(1, 127, (v) => assert.ok(bar.see({ 32: 10, 34: v }, 'Laser').turn > 0)); both(129, 255, (v) => assert.ok(bar.see({ 32: 10, 34: v }, 'Laser').turn < 0));
  assert.equal(bar.see({ 32: 10, 33: 0 }, 'Laser').strobe, 0); both(1, 255, (v) => assert.ok(bar.see({ 32: 10, 33: v }, 'Laser').strobe > 0));
  // Without a device it stays as it was.
  assert.ok(meaning(Uint8Array.of(0, 0, 200), [light(3, 'x', 0, ['laser', 'laser', 'laser'])]).get(3).laser > 0.7);
});
test('a colour macro takes the place of red, green and blue', () => {
  const par = rig(CAMEO, 6), see = (v, more = {}) => par.see({ 1: 255, 3: 255, 6: v, ...more }, 'Test');
  both(0, 4, (v) => { assert.deepEqual(see(v).colour, RED); assert.equal(see(v).level, 1); });
  both(16, 26, (v) => assert.deepEqual(see(v).colour, GREEN)); both(71, 80, (v) => assert.deepEqual(see(v, { 3: 0 }).colour, WHITE)); assert.equal(see(20, { 3: 0 }).level, 1); assert.equal(see(20, { 1: 0 }).level, 0);
  for (const v of [81, 150, 151, 220, 221, 255]) assert.ok(see(v).cycle, String(v));
  assert.equal(see(0, { 2: 0 }).strobe, 0); assert.ok(see(0, { 2: 1 }).strobe > 0);
});
test('a lamp with nothing but a channel that dims and flashes is as bright as that says', () => {
  const alone = { id: 3, name: 'x', address: 0, size: 1, parts: [{ row: 3, name: 'x', channels: [{ at: 0, does: 'strobe', name: 's' }] }] };
  const means = { '3/known': [], '3/0': [{ from: 0, to: 128, what: 'level', speed: 1 }, { from: 129, to: 255, what: 'strobe', speed: 1 }] }, see = (v) => meaning(Uint8Array.of(v), [alone], means).get(3);
  assert.equal(see(0).level, 0); assert.equal(see(128).level, 1); assert.equal(see(64).level, 0.5); assert.equal(see(128).strobe, 0); assert.equal(see(200).level, 1); assert.ok(see(200).strobe > 0);
});
test('WLED says which preset it is', () => {
  const w = rig(WLED, 2), see = (v) => w.see({ 1: 128, 2: v }, 'Test');
  assert.deepEqual([see(0).text, see(1).text, see(250).text, see(251).text, see(255).text], [undefined, 'Preset 1', 'Preset 250', 'Preset 250', 'Preset 250']);
  assert.deepEqual(see(7).colour, WHITE); assert.equal(see(7).level.toFixed(2), '0.50');
});
test('one part can dim and move all the others', () => {
  const l = { id: 3, name: 'x', address: 0, size: 6, parts: [{ row: 3, name: 'Pixel 1', channels: ['red', 'green', 'blue'].map((does, at) => ({ at, does, name: does })) }, { row: 4, name: 'Main', channels: [{ at: 3, does: 'brightness', name: 'd' }, { at: 4, does: 'pan', name: 'p' }, { at: 5, does: 'strobe', name: 's' }] }] };
  const s = meaning(Uint8Array.of(255, 0, 0, 51, 255, 200), [l], { '3/known': [], '4/known': [], '4/master': [], '4/5': [{ from: 0, to: 9, what: 'open' }, { from: 10, to: 255, what: 'strobe', speed: 1 }] });
  assert.deepEqual([s.get(3).level, s.get(3).pan, s.get(4).level], [0.2, 1, 0]); assert.ok(s.get(3).strobe > 0);
});
test('what moves by itself, and nothing does when less movement is wanted', () => {
  const s = { colour: RED, strobe: 1, flash: 'strobe' }, on = (x, calm) => new Set(Array.from({ length: 200 }, (_, i) => moment(x, i * 7, calm).on)).size, base = { colour: RED, strobe: 0 };
  assert.equal(on(s), 2); assert.equal(on({ ...s, flash: 'random' }), 2); assert.ok(on({ ...s, flash: 'pulse' }) > 20); assert.equal(on(base), 1);
  for (const x of [{ ...s, flash: 'pulse' }, { ...base, cycle: { way: 1, speed: 1 } }, { ...base, turn: 1 }, { ...base, pattern: { shake: 1, scroll: 0 } }]) { assert.notDeepEqual(moment(x, 100), moment(x, 330)); assert.deepEqual(moment(x, 100, true), moment(x, 330, true)); }
  assert.ok(moment({ ...base, turn: 0.5 }, 100).spin > 0); assert.ok(moment({ ...base, turn: -0.5 }, 100).spin < 0); assert.deepEqual([hue(0), hue(1 / 3), hue(2 / 3)].map((c) => c.join()).toSorted(), ['0,0,255', '0,255,0', '255,0,0']);
});
test('what is sent does not depend on a device that is only recognised, and unknown lights look the same', () => {
  const { light: l } = from(GIG, 52, 3, 'GigBar Move ILS (EU) 52 ch', 0), lights = [l, light(60, 'Bar', 100, ['brightness', 'red', 'green', 'blue', 'strobe'])], song = { guid: '10000000-0000-4000-8000-000000000001', title: 'x', artist: 'y', bpm: 120, first: 1, ms: 60000 }, show = { id: 's', name: 's', song: song.guid, blocks: [{ id: 'a', track: 'all', from: 0, to: 64, move: 'on', colours: ['red'] }] };
  const values = (devices) => { const doc = { ...P, lights, devices, songs: [song], shows: [] }, made = previewShow(doc, null, show); return dmxAt(pictureOf(made, lights), lights, rangesOf(made.setup, lights), 5000); };
  // This light is new and made by hand, so nothing about it may come from the device that somebody chose for it.
  const chosen = { [l.id]: { id: GIG, mode: '52 channels (EU)' } }, setup = applyLights(emptySetup(P.id, 'x'), lights, P.id);
  assert.deepEqual(values(chosen), values(undefined)); assert.deepEqual(applyLights(emptySetup(P.id, 'x'), lights, P.id, chosen), setup);
  const k = explain(setup, lights, chosen); assert.ok(k.devices[l.id]); assert.equal(k.devices[60], undefined); assert.ok(!Object.keys(k.means).some((x) => x.startsWith('60/')));
  assert.deepEqual(explain(setup, lights, { [l.id]: { id: null } }).means, {}); assert.deepEqual(explain(setup, lights, { [l.id]: { id: 'not there', mode: 'x' } }).devices, {});
  assert.equal(shownDevice(GIG, l).modes.filter((m) => m.fits).length, 1);
});
test('programmes without a laser leave it off, and other lamps are on', () => {
  const small = rig(GIG, 3), see = (v) => small.see({ 1: v }, 'Test'), at = (name) => deviceOf(GIG).modes[2].parts[0].channels[0].ranges.find((r) => r.name === name).from;
  for (const name of ['Mix 1', 'Laser only', 'Pars, laser']) assert.ok(see(at(name)).laser > 0, name);
  for (const name of ['Derbies only', 'Pars only', 'Spots only', 'Pars, derbies, spots']) { const s = see(at(name)); assert.equal(s.laser, 0, name); assert.ok(s.wash && s.level > 0 && s.cycle, name); }
  assert.equal(see(0).level, 0);
});
test('what a project says about a lamp counts, whatever the device has there', () => {
  const { light: l, is } = from(CAMEO, 6, 3, 'Flat', 0), changed = structuredClone(l); changed.parts[0].channels.at(-1).does = 'white';
  const see = (x) => { const k = explain(applyLights(emptySetup(P.id, 'x'), [x], P.id), [x], { [x.id]: is }), s = meaning(Uint8Array.of(255, 0, 0, 0, 0, 255), [x], k.means).get(3); return [!!s.cycle, k.devices[3]?.name]; };
  assert.deepEqual(see(l), [true, 'Flat PAR Can Tri 7x 3W IR']); assert.deepEqual(see(changed), [false, 'Flat PAR Can Tri 7x 3W IR']);
});
test('jumping colours have steps, and a speed is told the right way round', () => {
  const s = { colour: RED, strobe: 0, cycle: { way: 1, speed: 1 } }, all = (x) => new Set(Array.from({ length: 300 }, (_, i) => moment(x, i * 13).colour.join())).size;
  assert.ok(all(s) > 50); assert.equal(all({ ...s, cycle: { ...s.cycle, jump: true } }), 6);
  const wheel = bar.k.names[`${bar.part('Spot 1').row}/39`]; assert.deepEqual([190, 221].map((v) => saysOf('wheel', v, wheel)), ['Scroll clockwise, 100%', 'Scroll clockwise, 0%']);
  assert.equal(saysOf('strobe', 255, bar.k.names[`${bar.part('Par 1').row}/6`]), 'Strobe to sound'); assert.equal(saysOf('strobe', 0, bar.k.names[`${bar.part('Par 1').row}/6`]), 'No strobe');
});

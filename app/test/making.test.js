// Devices that a person makes: put together step by step, kept, taken along with a project, and used like those of the library. And the view of all channels.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { channelGroups, groupName, says } from '../core/channels.js';
import { calledBy, choices, firstValue, lightFrom, valueFor } from '../core/device.js';
import { deviceOf, madeFor, recognise, searchDevices, shownDevice, useMine } from '../core/devices.js';
import { meaning } from '../core/dmx.js';
import { asLight, copyMode, copyOf, copyPart, copyRun, deviceFromLight, movePart, newDevice, newMode, nextRange, patch, removePart, resize, rowsOf, setDoes, setFine, setWhat, toPart, tryValues, wrongRanges } from '../core/making.js';
import { cleaned, Mine } from '../core/mine.js';
import { explain } from '../core/picture.js';
import { applyLights, describe, emptySetup } from '../core/setup.js';
import { tracksOf } from '../core/timeline.js';
import { openPlace, savePlace } from '../core/location.js';
import { newProject } from '../core/project.js';
import { backups } from '../core/saving.js';
import { OWN } from '../library/own.js';
import { png } from './demo.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, PROJECT = '00000000-0000-4000-8000-00000000AAAA', temps = [], temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-mine-')); temps.push(d); return d; };
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const simple = (n = 1, name = 'Starfall') => { const d = newDevice(id(n), { name, size: 5 }); d.modes[0] = ['brightness', 'red', 'green', 'blue', 'strobe'].reduce((m, does, at) => setDoes(m, at, does), d.modes[0]); return d; };
const DOT = png(200);

test('a simple light needs a name and what its channels do', () => {
  const d = cleaned(simple()); assert.deepEqual(d.modes[0].parts[0].channels.map((c) => [c.at, c.does, c.name]), [[0, 'brightness', 'Brightness'], [1, 'red', 'Red'], [2, 'green', 'Green'], [3, 'blue', 'Blue'], [4, 'strobe', 'Strobe']]); assert.equal(d.modes[0].name, '5 channels');
  const { light, means } = asLight(d.modes[0]), s = meaning(tryValues(d.modes[0]), [light], means).get(light.parts[0].row); assert.equal(s.level, 1); assert.deepEqual(s.colour, [255, 255, 255]);
});
test('channels: fine halves, parts, copies, and fewer of them', () => {
  let m = newMode(6); m = setDoes(m, 0, 'pan'); m = setDoes(m, 1, 'fine'); m = setDoes(m, 2, 'tilt'); m = setFine(m, 5, 2); assert.deepEqual(rowsOf(m).map((r) => (r.channel ? r.channel.does : r.fineOf ? `fine ${r.fineOf.at}` : '')), ['pan', 'fine 0', 'tilt', '', '', 'fine 2']);
  assert.equal(rowsOf(setDoes(m, 1, 'red'))[0].channel.fine, undefined, 'a channel has one use'); assert.equal(rowsOf(resize(m, 4))[2].channel.fine, undefined);
  const two = copyPart(m, 0); assert.equal(two.size, 12); assert.deepEqual(two.parts[1].channels.map((c) => [c.at, c.fine]), [[6, 7], [8, 11]]); assert.equal(two.parts[1].name, 'Light 2'); assert.deepEqual(movePart(two, 1, -1).parts.map((p) => p.name), ['Light 2', 'Light']); assert.equal(removePart(two, 1).parts.length, 1);
  const run = copyRun(m, 0, 1, 3); assert.deepEqual(rowsOf(run).slice(3, 5).map((r) => r.channel?.does ?? r.fineOf?.does), ['pan', 'pan']); assert.equal(toPart(two, 0, 1).parts[1].channels[0].at, 0); assert.equal(copyMode(m, [m.name]).name, '6 channels copy');
  assert.equal(copyPart(newMode(512), 0).parts.length, 2); const full = Array.from({ length: 300 }, (_, i) => i).reduce((x, at) => setDoes(x, at, 'other'), newMode(300)); assert.equal(copyPart(full, 0), full, 'not more than 512');
});
test('values: the next one goes on from the last, and what is wrong is said', () => {
  const c = { does: 'gobo', ranges: [{ from: 6, to: 11, name: 'Gobo 1', what: 'gobo', shape: 'dots' }] }; assert.deepEqual(nextRange(c, ['dots', 'star']), { from: 12, to: 17, name: 'Gobo 2', what: 'gobo', shape: 'star' });
  assert.equal(nextRange({ does: 'gobo', ranges: [{ from: 0, to: 255, name: 'x', what: 'open' }] }), null); assert.deepEqual(setWhat({ from: 0, to: 9, name: 'A', what: 'colour', colours: ['#ff0000'] }, 'open'), { from: 0, to: 9, name: 'A', what: 'open' });
  assert.deepEqual(Object.keys(wrongRanges([{ from: 0, to: 9 }, { from: 5, to: 12 }, { from: 20, to: 13 }])), ['1', '2']);
  assert.throws(() => cleaned({ ...simple(), modes: [patch(simple().modes[0], 4, { ranges: [{ from: 0, to: 9, name: 'a', what: 'open' }, { from: 5, to: 12, name: 'b', what: 'strobe' }] })] })); assert.throws(() => cleaned({ ...simple(), name: ' ' }), /name/);
  assert.throws(() => cleaned({ ...simple(), modes: [patch(simple().modes[0], 4, { ranges: [{ from: 0, to: 9, name: 'a', what: 'gobo', shape: 'any', image: 'https://example.org/x.png' }] })] }), /picture/); assert.throws(() => cleaned({ ...simple(), id: '../x' }));
});
test('a copy of every kind of library device can be kept without losing anything', () => {
  for (const d of [...OWN, deviceOf('ofl/wled/wled'), deviceOf('ofl/cameo/flat-par-can-tri-7x-3w-ir')]) assert.deepEqual(cleaned(copyOf(d, id(9))).modes, JSON.parse(JSON.stringify(d.modes)));
});
test('one brightness for the whole device', () => {
  let m = newMode(9); for (const [at, does] of ['brightness', 'strobe'].entries()) m = setDoes(m, at, does); m = { ...m, parts: [{ ...m.parts[0], name: 'Everything', whole: true }, { name: 'Left', channels: [] }, { name: 'Right', channels: [] }] };
  for (const [i, does] of ['red', 'green', 'blue', 'red', 'green', 'blue', 'brightness'].entries()) m = setDoes(m, i + 2, does, i < 3 ? 1 : 2);
  const { light, means } = asLight(m), v = new Uint8Array(512), see = () => { const s = meaning(v, [light], means); return light.parts.slice(1).map((p) => s.get(p.row).level.toFixed(1)); }; v.set([255, 0, 255, 0, 0, 255, 0, 0, 128]); assert.deepEqual(see(), ['1.0', '0.5']); v[0] = 0; assert.deepEqual(see(), ['0.0', '0.0']);
});

test('devices are kept, come back, and are used like those of the library', () => {
  const dir = temp(), file = path.join(dir, 'my-devices.json'); let mine = new Mine(file); const d = simple(); d.modes[0] = patch(d.modes[0], 4, { ranges: [{ from: 0, to: 9, name: 'Open', what: 'open' }, { from: 10, to: 255, name: 'Star', what: 'gobo', shape: 'any', image: DOT }] }); mine.keep(d);
  mine = new Mine(file); assert.equal(deviceOf(d.id).name, 'Starfall'); assert.deepEqual(searchDevices('starf').found.slice(0, 1).map((x) => [x.id, x.mine]), [[d.id, true]]); assert.deepEqual(searchDevices('').found.map((x) => x.id), [d.id]);
  const l = lightFrom(d.modes[0], 3, 'Left', 0), said = { 3: { from: { id: d.id, mode: d.modes[0].name } } }, setup = applyLights(emptySetup(PROJECT, 'x'), [l], PROJECT, said), k = explain(setup, [l], said); assert.deepEqual(describe(setup).map((x) => x.name), ['Left']); assert.equal(k.devices[3].mine, true); assert.deepEqual(k.names['3/4'].map((r) => r.name), ['Open', 'Star']); assert.equal(meaning(Uint8Array.from([255, 255, 0, 0, 20]), [l], k.means).get(3).pattern.image, DOT);
  assert.deepEqual(recognise(l, { maker: '', name: 'Starfall' }), { id: d.id, mode: '5 channels' }); assert.deepEqual(explain(setup, [l], {}).devices[3].id, d.id, 'found by its name'); assert.deepEqual(madeFor(said).map((x) => x.id), [d.id]);
  mine.keep({ ...d, name: 'Starfall II', modes: [{ ...d.modes[0], name: 'Club' }] }); assert.equal(explain(setup, [l], said).devices[3].mode, 'Club', 'a new name for the mode does no harm');
  mine.drop(d.id); assert.equal(deviceOf(d.id), null); const gone = explain(setup, [l], said); assert.deepEqual(gone.devices, {}); assert.equal(meaning(Uint8Array.from([255, 255, 0, 0, 0]), [l], gone.means).get(3).level, 1, 'the light works on'); assert.equal(JSON.stringify(applyLights(emptySetup(PROJECT, 'x'), [l], PROJECT, said).lights), JSON.stringify(applyLights(emptySetup(PROJECT, 'x'), [l], PROJECT, {}).lights));
  fs.writeFileSync(file, 'broken'); assert.equal(new Mine(file).damaged, true); assert.equal(new Mine(file).damaged, false); assert.ok(fs.readdirSync(dir).some((n) => n.endsWith('.old')), 'what cannot be read is put aside'); useMine([]);
});
test('a project has the devices of its lights with it', () => {
  const dir = temp(), file = path.join(dir, 'my-devices.json'), stick = path.join(dir, 'stick'), d = simple(), mine = new Mine(file); fs.mkdirSync(stick); mine.keep(d); mine.keep(simple(2, 'Another'));
  const l = lightFrom(d.modes[0], 3, 'Left', 0), said = { 3: { from: { id: d.id, mode: '5 channels' } } }, doc = { ...newProject('Party'), lights: [l], devices: said, nextId: 4 }, ssproj = path.join(stick, 'SoundSwitch/Party.ssproj');
  savePlace({ doc, dir: ssproj, location: stick, seen: null, originalFile: () => null, store: (key) => backups(path.join(dir, 'backups', key), stick) });
  mine.drop(d.id); const o = openPlace(ssproj, stick); assert.deepEqual(o.made.map((x) => x.name), ['Starfall'], 'only what is used'); assert.equal(o.doc.made, undefined); assert.equal(mine.take(o.made), 1); assert.equal(mine.take(o.made), 0); assert.equal(explain(o.base.setup, o.doc.lights, o.doc.devices).devices[3].name, 'Starfall');
  assert.equal(mine.take([{ id: 'mine/x' }, null, { ...d, id: `mine/${id(7)}`, modes: [] }, 5]), 0, 'nonsense in a project does no harm'); useMine([]);
});
test('a light of a project can be the start of a device', () => {
  const bar = lightFrom(OWN[0].modes[0], 10, 'Bar', 0), d = cleaned(deviceFromLight(bar, id(3))); assert.deepEqual(d.modes[0].parts.map((p) => p.name), OWN[0].modes[0].parts.map((p) => p.name)); useMine([d]); assert.ok(shownDevice(d.id, bar).modes[0].fits); useMine([]);
});

test('choosing by name gives a value inside, and the block says it', () => {
  const at = (name, i) => OWN[0].modes[0].parts.find((p) => p.name === name).channels.find((c) => c.at === i).ranges, gobos = at('Spot 1', 40), three = gobos.find((r) => r.name === 'Gobo 3'), v = valueFor(three); assert.ok(v >= 18 && v <= 23); assert.equal(calledBy(gobos, v), 'Gobo 3');
  assert.equal(valueFor(gobos.find((r) => r.name === 'Scroll clockwise')), 128, 'the slow end'); assert.equal(valueFor({ from: 190, to: 221, speed: -1 }), 221); assert.equal(calledBy(gobos, firstValue(gobos)), 'Gobo 1'); assert.equal(choices(at('Spot 1', 38)), null); assert.equal(firstValue(undefined), 255); for (const m of OWN[0].modes) for (const p of m.parts) for (const c of p.channels) for (const r of c.ranges) assert.ok(valueFor(r) >= r.from && valueFor(r) <= r.to);
  const [a, b] = [10, 30].map((n, i) => lightFrom(OWN[0].modes[0], n, `Bar ${i + 1}`, i * 60)); assert.ok(tracksOf([a]).some((t) => t.name === 'Par 1')); const names = tracksOf([a, b]).filter((t) => !t.extra).map((t) => t.name); assert.equal(new Set(names).size, names.length, 'two bars do not look the same');
});
test('all channels know their light and what a value says', () => {
  const l = lightFrom(OWN[0].modes[0], 10, 'Bar', 9), k = explain(applyLights(emptySetup(PROJECT, 'x'), [l], PROJECT, {}), [l], { [l.id]: { id: OWN[0].id, mode: OWN[0].modes[0].name } }), groups = channelGroups([l], k.names), all = groups.flatMap((g) => g.channels.map((c) => ({ ...c, g })));
  assert.deepEqual(all.map((c) => c.n), Array.from({ length: 512 }, (_, i) => i)); assert.equal(groupName(all[0].g), 'Not used'); assert.equal(groupName(all[49].g), 'Spot 1 · Bar'); assert.equal(says(all[49], 20), 'Gobo 3'); assert.equal(all[44].fineOf, 43); assert.equal(says(all[9], 128), '50%'); assert.equal(says(all[0], 128), ''); assert.equal(says({ does: 'relay' }, 255), 'On');
});

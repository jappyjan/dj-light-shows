// The library of devices: that every entry makes sense, what is found, and which device a light in a project is taken for.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { faults, fits, lightFrom, whyNot } from '../core/device.js';
import { allDevices, deviceOf, packed, recognise, searchDevices } from '../core/devices.js';
import { light } from './demo.js';

const GIG = 'own/gigbar-move-ils', CAMEO = 'ofl/cameo/flat-par-can-tri-7x-3w-ir', mode = (id, size) => deviceOf(id).modes.find((m) => m.size === size), channelsOf = (id) => deviceOf(id).modes.flatMap((m) => m.parts.flatMap((p) => p.channels));

test('every device in the library makes sense', () => {
  const all = allDevices();
  assert.ok(all.length > 2000);
  assert.deepEqual(all.flatMap((d) => faults(d).map((f) => `${d.id}: ${f}`)), []);
  assert.equal(new Set(all.map((d) => d.id)).size, all.length);
  // A laser, hazer or smoke machine must be one for the app, or it would run without a block of its own.
  assert.deepEqual(all.filter((d) => /\blaser\b|\bhazer\b|\bfog/i.test(d.name) && !d.modes.some((m) => m.parts.some((p) => p.channels.some((c) => ['laser', 'hazer', 'smoke'].includes(c.does))))).map((d) => d.id), []);
});
test('a channel that dims in one range and flashes in another is a shutter, and a menu for dimmer curves is none', () => {
  const find = (id, name) => channelsOf(id).find((c) => c.name === name), whats = (c) => [c.does, ...c.ranges.map((r) => r.what)];
  for (const [id, name] of [['qlc/Briteq/Briteq-LDP-Powerbar-12TC', 'Dimmer/Strobe'], ['qlc/Contest/Contest-MiniCube-6TCb', 'Dimmer/Strobe'], ['qlc/UKing/UKing-7x10W-Mini-Moving-Head', 'Off / Master Dimmer / Strobe / Open']]) assert.deepEqual(whats(find(id, name)), ['strobe', 'closed', 'level', 'strobe', 'open'], id);
  // The brightest value of this one is in the middle, and 255 flashes.
  assert.deepEqual(whats(find('qlc/Showtec/Showtec-LED-Pixel-Track-Pro', 'Dimmer/Strobe')), ['strobe', 'level', 'strobe']);
  // Without colours nothing else could make the light dark.
  assert.equal(find('qlc/Ledj/Ledj-Slimline-36-RGBA', 'Master dimmer 2').does, 'brightness');
  // At 255 these do something else, so no look may send that.
  for (const [id, name] of [['qlc/Martin/Martin-MX-1', 'Dimmer, strobe, reset'], ['qlc/Martin/Martin-Acrobat', 'Dimmer, Strobe, Reset'], ['qlc/AVE/AVE-Cobra-Wash-200', 'Dimmer-Strobe 5ch']]) { const c = find(id, name); assert.equal(c.does, 'other', id); assert.ok(c.ranges.length > 2); }
  assert.equal(find('qlc/Chauvet/Chauvet-COLORado-2-Quad-Zoom', 'Dimmer Speed').does, 'other'); assert.equal(find('qlc/Chauvet/Chauvet-CORE-3x3', 'Dimmer Mode').does, 'other');
});
test('a channel with a space too many in its name is still known', () => {
  assert.deepEqual(channelsOf('qlc/Elation/Elation-OPTI-TRI-30').filter((c) => /^Red/.test(c.name) && c.does !== 'red'), []);
  assert.ok(deviceOf('qlc/Chauvet/Chauvet-Q-Beam-260-LED').modes.at(-1).parts[0].channels.filter((c) => ['pan', 'tilt'].includes(c.does)).every((c) => c.fine !== undefined));
});
test('faults are found', () => {
  const d = structuredClone(deviceOf('own/nh-110')), bad = (go) => { const x = structuredClone(d); go(x.modes[0]); return faults(x).length; };
  assert.deepEqual(faults(d), []);
  assert.ok(bad((m) => { m.parts[0].channels[0].does = 'magic'; }));
  assert.ok(bad((m) => { m.parts[0].channels[1].at = 2; }));
  assert.ok(bad((m) => { m.parts[0].channels[1].at = 0; }));
  assert.ok(bad((m) => { m.parts[0].channels[0].ranges[0].to = 256; }));
  assert.ok(bad((m) => { m.parts[0].channels[0].ranges.push({ from: 255, to: 255, name: 'x', what: 'other' }); }));
});
test('the file says where it is from, and both licences are beside it', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../library/devices.json', import.meta.url), 'utf8'));
  for (const s of Object.values(raw.sources)) assert.match(s.commit, /^[0-9a-f]{40}$/);
  assert.match(fs.readFileSync(new URL('../library/licenses/open-fixture-library.txt', import.meta.url), 'utf8'), /MIT License/);
  assert.match(fs.readFileSync(new URL('../library/licenses/qlcplus.txt', import.meta.url), 'utf8'), /Apache License/);
  assert.deepEqual(packed(deviceOf(raw.devices[0][0])), raw.devices[0]);
});
test('a search finds devices by maker, name and model code', () => {
  const first = (t) => searchDevices(t).found[0]?.id;
  assert.equal(first('CLPFLAT1TRI3WIR'), CAMEO); assert.equal(first('cameo tri 7x'), CAMEO);
  assert.equal(first('gigbar move ils'), GIG); assert.equal(first('NH-110'), 'own/nh-110'); assert.equal(first('nh110'), 'own/nh-110'); assert.equal(first('wled'), 'ofl/wled/wled');
  assert.deepEqual(searchDevices('there is no such thing'), { found: [], more: 0 }); assert.deepEqual(searchDevices('  '), { found: [], more: 0 });
  const many = searchDevices('led', 10);
  assert.equal(many.found.length, 10); assert.ok(many.more > 100);
  // The best of several counts, because other work on the computer can slow one down.
  const took = Array.from({ length: 5 }, () => { const t = performance.now(); for (const x of ['a', 'led', 'chauvet dj', 'moving head']) searchDevices(x); return performance.now() - t; });
  assert.ok(Math.min(...took) < 400, 'quick enough to search while typing');
  const makers = new Set(allDevices().map((d) => d.maker)); assert.ok(makers.has('Chauvet') && !makers.has('Chauvet DJ'), 'a maker has one spelling'); assert.ok(searchDevices('chauvet dj gigbar').found.length, 'and is found by every spelling');
});
test('the bar with 52 channels is the EU version, and not the older one or the one for the US', () => {
  const name = 'GigBar Move ILS (EU) 52 ch - made up', of = (l) => recognise(l, { maker: 'Chauvet', name }), l = lightFrom(mode(GIG, 52), 3, 'Bar', 0);
  assert.equal(l.parts.length, 8);
  assert.deepEqual(of(l), { id: GIG, mode: '52 channels (EU)' });
  assert.equal(of({ ...l, size: 51 }), null);
  // The older bar has 35 channels.
  const old = lightFrom(mode('qlc/Chauvet/Chauvet-GigBAR-Move', 35), 3, 'Bar', 0);
  assert.equal(of(old), null);
  assert.deepEqual(recognise(old, { maker: 'Chauvet DJ', name: 'GigBAR Move' }), { id: 'qlc/Chauvet/Chauvet-GigBAR-Move', mode: '35-channel' });
  // One channel that does something else, and it is not the device.
  const other = structuredClone(l);
  other.parts[2].channels[0].does = 'blue'; other.parts[2].channels[2].does = 'red';
  assert.equal(of(other), null);
});
test('the flat PAR is recognised by its name and by its code, with six channels', () => {
  const l = light(3, 'x', 0, ['brightness', 'strobe', 'red', 'green', 'blue', 'other']), six = { id: CAMEO, mode: '6-channel' };
  assert.deepEqual(recognise(l, { maker: 'Cameo', name: 'Flat Par Can Tri 7x 3W IR' }), six);
  assert.deepEqual(recognise(l, { maker: 'Cameo', name: 'something (CLPFLAT1TRI3WIR)' }), six);
  assert.deepEqual(recognise(l, { maker: '', name: 'Cameo Flat Par Can (CLPFLAT1TRI3WIR) left' }), six);
  // Without a code or the whole name it could be several.
  assert.equal(recognise(l, { maker: 'Cameo', name: 'Flat Par' }), null);
  assert.equal(recognise(light(3, 'x', 0, ['red', 'green', 'blue', 'other', 'strobe', 'brightness']), { maker: 'Cameo', name: 'CLPFLAT1TRI3WIR' }), null);
});
test('a relay box is no device, and neither is a light made by hand', () => {
  assert.equal(recognise(light(3, 'Relay box', 0, ['uv', 'relay', 'relay']), { maker: 'Self made', name: 'Relay box' }), null);
  assert.equal(recognise(light(3, 'LED bar', 0, ['brightness', 'red', 'green', 'blue', 'strobe']), { maker: 'Own light', name: 'LED bar' }), null);
});
test('modes that cannot be written say why', () => {
  const all = allDevices().flatMap((d) => d.modes.map(whyNot));
  assert.ok(all.filter((w) => w === null).length > 5000);
  for (const w of new Set(all.filter(Boolean))) assert.match(w, /SoundSwitch can(not)? store/);
  for (const [id, size] of [[GIG, 52], [GIG, 30], [CAMEO, 6], ['own/nh-110', 2], ['ofl/wled/wled', 2]]) assert.equal(whyNot(mode(id, size)), null);
  assert.ok(fits(lightFrom(mode(GIG, 30), 3, 'x', 0), mode(GIG, 30)));
});

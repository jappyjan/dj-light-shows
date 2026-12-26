import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dmxPacket, initPackets, DmxOutput } from '../src/controlone-usb.js';
import { toAction, litNotes } from '../src/controlone-midi.js';
import { parseRig, toDmx } from '../src/rig.js';
import { Show, PATTERNS } from '../src/show.js';
import { DenonLink, broadcastAddresses } from '../src/denon.js';

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const rigText = fs.readFileSync(new URL('../rig.json', import.meta.url), 'utf8');
const lead = (beat, bpm = 120) => ({ beat, bpm });

test('USB packets match the documented bytes', () => {
  assert.deepEqual(initPackets(2).map(hex), ['735452740200040000000100', '73545274020004000100ffff', '735452740200040000000100', '735452740200040001000100']);
  const packet = dmxPacket(1, Uint8Array.from({ length: 512 }, (_, i) => i % 256));
  assert.equal(packet.length, 522);
  assert.equal(hex(packet.slice(0, 13)), '73545274010002020100000102');
});

function fakeUsb({ failAfter = Infinity } = {}) {
  const calls = { packets: [], opened: 0, closed: 0 };
  const device = {
    async open() { calls.opened++; }, async close() { calls.closed++; }, async claimInterface() {},
    async transferOut(endpoint, data) {
      assert.equal(endpoint, 1);
      if (calls.packets.length === failAfter) { calls.packets.push(null); throw new Error('device unplugged'); }
      calls.packets.push(hex(data));
      return { bytesWritten: data.length, status: 'ok' };
    },
  };
  return { calls, findDeviceByIds: async (vendor, product) => (vendor === 0x15e4 && product === 0x54 ? device : undefined) };
}

test('Control One: init, both universes, then blackout on exit', async () => {
  const usb = fakeUsb();
  const output = new DmxOutput(usb, () => [new Uint8Array(512).fill(9), new Uint8Array(512).fill(7)]);
  output.start();
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(output.status.connected, true);
  await output.stop();
  const { packets } = usb.calls;
  assert.deepEqual(packets.slice(0, 4), initPackets(2).map(hex));
  assert.ok(packets.includes(hex(dmxPacket(0, new Uint8Array(512).fill(9)))));
  assert.ok(packets.includes(hex(dmxPacket(1, new Uint8Array(512).fill(7)))));
  for (const p of packets.slice(-6)) assert.match(p.slice(20), /^0+$/);
  assert.equal(usb.calls.closed, 1);
});

test('Control One: reconnects after being unplugged', async () => {
  const usb = fakeUsb({ failAfter: 12 });
  const output = new DmxOutput(usb, () => [new Uint8Array(512), new Uint8Array(512)]);
  output.start();
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(usb.calls.opened, 2);
  assert.equal(output.status.connected, true);
  await output.stop();
});

test('MIDI messages map to actions', () => {
  assert.deepEqual(toAction([0x90, 2, 127]), { type: 'pattern', index: 2 });
  assert.equal(toAction([0x80, 2, 0]), null);
  assert.deepEqual(toAction([0x90, 45, 127]), { type: 'hold', name: 'white', on: true });
  assert.deepEqual(toAction([0x90, 45, 0]), { type: 'hold', name: 'white', on: false });
  assert.deepEqual(toAction([0xe0, 127, 127]), { type: 'intensity', value: 1 });
  assert.deepEqual(toAction([0xb0, 71, 127]), { type: 'speedStep', step: -1 });
  assert.equal(toAction([0x90, 59, 127]), null); // Smoke does nothing, on purpose
});

test('rig.json is valid and mistakes are explained', () => {
  assert.equal(parseRig(rigText).length, 6);
  const rig = (...fixtures) => () => parseRig(JSON.stringify({ fixtures }));
  assert.throws(rig({ name: 'A', address: 1, channels: ['red', 'green'] }, { name: 'B', address: 2, channels: ['red'] }), /B and A both use universe 1, channel 2/);
  assert.throws(rig({ address: 512, channels: ['red', 'green'] }), /address/);
  assert.throws(rig({ address: 1, channels: ['rde'] }), /unknown channel "rde"/);
  assert.throws(() => parseRig('{'), /not valid JSON/);
});

test('DMX: dimmerless lights scale colour, fixed and strobe values are honoured, the rest stays 0', () => {
  const fixtures = parseRig(JSON.stringify({ fixtures: [
    { address: 1, channels: ['red', 'green', 'blue'] },
    { universe: 2, address: 10, channels: ['dimmer', 'red', 200, { role: 'strobe', on: 180, off: 255 }] },
  ] }));
  const light = { red: 1, green: 0.5, blue: 0, dim: 0.5, strobe: false };
  const [one, two] = toDmx(fixtures, [light, { ...light, strobe: true }]);
  assert.deepEqual([...one.slice(0, 4)], [128, 64, 0, 0]);
  assert.deepEqual([...two.slice(9, 13)], [128, 255, 200, 180]);
  assert.equal(two.slice(13).some(Boolean), false);
});

test('show: every pattern gives sane values, including before beat 0', () => {
  const fixtures = parseRig(rigText);
  const show = new Show();
  PATTERNS.forEach((_, index) => {
    show.apply({ type: 'pattern', index });
    for (let beat = -5; beat < 40; beat += 0.13) {
      show.tick(lead(beat), false);
      for (const l of show.render(fixtures)) for (const k of ['red', 'green', 'blue', 'dim']) assert.ok(l[k] >= 0 && l[k] <= 1, `${PATTERNS[index]} ${k}=${l[k]} at ${beat}`);
    }
  });
});

test('show: flashes on the beat, and blackout beats everything', () => {
  const fixtures = parseRig(rigText);
  const show = new Show();
  show.apply({ type: 'pattern', index: 0 });
  const dimAt = (beat) => { show.tick(lead(beat), false); return show.render(fixtures)[0].dim; };
  assert.ok(dimAt(8.01) > 0.95);
  assert.ok(dimAt(8.9) < 0.15);
  show.apply({ type: 'hold', name: 'white', on: true });
  show.apply({ type: 'hold', name: 'strobe', on: true });
  show.apply({ type: 'hold', name: 'black', on: true });
  assert.ok(toDmx(fixtures, show.render(fixtures)).every((u) => u.every((v) => v === 0)));
});

test('show: tap tempo, holding the tempo when the Denon vanishes, idle when it just stops', () => {
  const show = new Show();
  for (let i = 0; i < 5; i++) show.apply({ type: 'tap' }, i * 500);
  assert.ok(Math.abs(show.bpm - 120) < 0.01);
  show.tick(lead(10, 100), false, 3000);
  show.tick(null, true, 3600);
  assert.equal(show.source, 'holding');
  assert.ok(Math.abs(show.beat - 11) < 0.01);
  show.tick(null, false, 3700);
  assert.equal(show.source, 'idle');
});

test('show: auto mode changes the look every 32 beats, manual mode does not', () => {
  const show = new Show();
  const looks = new Set();
  for (let beat = 0; beat < 32 * 6; beat++) { show.tick(lead(beat), false); looks.add(show.pattern); }
  assert.ok(looks.size > 2);
  show.apply({ type: 'pattern', index: 3 });
  for (let beat = 0; beat < 100; beat++) show.tick(lead(beat), false);
  assert.equal(show.pattern, 3);
});

test('show: bad input is refused', () => {
  const show = new Show();
  for (const action of [{ type: 'pattern', index: 99 }, { type: 'intensity', value: 'x' }, { type: 'nope' }, { type: 'hold', name: '__proto__', on: true }, { type: 'tester', universe: 3, channel: 1, value: 1 }]) assert.throws(() => show.apply(action));
});

test('button lights follow the show', () => {
  const show = new Show();
  show.apply({ type: 'pattern', index: 4 });
  show.apply({ type: 'palette', index: 2 });
  show.apply({ type: 'color', index: 1 });
  assert.deepEqual([...litNotes(show)].sort((a, b) => a - b), [4, 10, 37, 51]);
});

test('lights follow the louder deck and do not flip-flop mid-blend', () => {
  const link = new DenonLink();
  const deck = (n, volume) => ({ key: `x:${n}`, n, playing: true, bpm: 120, beat: n, beatAt: 0, volume, fader: null });
  const set = (a, b) => link.decks = new Map([['x:1', deck(1, a)], ['x:2', deck(2, b)]]);
  set(1, 0); assert.equal(link.lead(0).n, 1);
  set(0.5, 0.55); assert.equal(link.lead(0).n, 1);
  set(0.2, 0.9); assert.equal(link.lead(0).n, 2);
  assert.equal(link.lead(500).beat, 3); // half a second at 120 BPM is one beat
  assert.equal(link.lead(5000), null);
});

test('announces on every network interface', () => {
  const nic = (address, netmask, internal = false) => ({ address, netmask, internal, family: 'IPv4' });
  assert.deepEqual(broadcastAddresses({ lo0: [nic('127.0.0.1', '255.0.0.0', true)], en0: [nic('192.168.1.20', '255.255.255.0')], en5: [nic('169.254.10.2', '255.255.0.0')] }), ['192.168.1.255', '169.254.255.255']);
});

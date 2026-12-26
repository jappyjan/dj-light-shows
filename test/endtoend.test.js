// The real app, talking real StageLinQ to the simulator and real CoreMIDI to a pretend Control One.
// Only the USB cable is faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import midi from '@julusian/midi';
import { startApp } from '../src/app.js';
import { DenonSimulator } from '../src/simulator.js';

const rigFile = new URL('../rig.json', import.meta.url).pathname;

async function until(check, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.fail(`timed out waiting for: ${what}`);
}

test('Denon beat in, DMX out, Control One pads in charge', { skip: process.platform !== 'darwin' && 'needs macOS' }, async (t) => {
  // Virtual MIDI ports under the real device's name.
  const padsOut = new midi.Output();
  const padsIn = new midi.Input();
  const leds = new Map();
  padsIn.on('message', (_d, [, note, velocity]) => leds.set(note, velocity));
  padsOut.openVirtualPort('SoundSwitch Control One');
  padsIn.openVirtualPort('SoundSwitch Control One');

  const frames = [];
  const usb = {
    findDeviceByIds: async (_v, product) => (product !== 0x54 ? undefined : {
      open: async () => {}, close: async () => {}, claimInterface: async () => {},
      transferOut: async (_e, data) => { if (data.length === 522 && data[8] === 0) frames.push({ at: performance.now(), dmx: data.slice(10) }); return { bytesWritten: data.length }; },
    }),
  };
  const app = await startApp({ usb, rigFile, port: 0, loopback: { port: 51537, destinationPort: 51538, broadcastAddress: '127.0.0.1' } });
  const newSimulator = () => new DenonSimulator({ port: 51538, destinationPort: 51537 });
  let denon = newSimulator();
  await denon.start();
  t.after(async () => {
    await app.stop();
    await denon.stop();
    padsOut.destroy();
    padsIn.destroy();
  });
  const post = (action, headers) => fetch(`${app.url}action`, { method: 'POST', body: JSON.stringify(action), headers });

  await until(() => app.show.source === 'denon', 'beat from the Denon');
  await until(() => app.pads.connected && app.dmx.status.connected, 'Control One');
  assert.equal([...app.denon.decks.values()].find((d) => d.n === 1).title, 'Kitchen Disco');

  await t.test('stays dark until told to go live', async () => {
    assert.ok(frames.every((f) => f.dmx.every((v) => v === 0)));
    assert.equal((await post({ type: 'live', on: true })).status, 204);
    await until(() => frames.at(-1).dmx.some(Boolean), 'light');
  });

  await t.test('DMX hits land on the Denon beat', async () => {
    padsOut.sendMessage([0x90, 0, 127]); // pad 1: Pulse
    padsOut.sendMessage([0x80, 0, 0]);
    await until(() => !app.show.auto && app.show.pattern === 0, 'pad 1');
    const from = frames.length;
    await new Promise((r) => setTimeout(r, 4000));
    const errors = [];
    for (let i = from + 1; i < frames.length; i++) {
      if (frames[i].dmx[0] - frames[i - 1].dmx[0] < 120) continue; // dimmer of PAR 1 jumps up
      const beat = ((frames[i].at - denon.t0) / 60000) * 124;
      errors.push((beat - Math.round(beat)) * (60000 / 124));
    }
    const worst = Math.max(...errors.map(Math.abs));
    t.diagnostic(`${errors.length} hits in 4 s, worst ${worst.toFixed(1)} ms off the beat`);
    assert.ok(errors.length >= 7 && errors.length <= 9, `${errors.length} hits`);
    assert.ok(worst < 60, `worst ${worst} ms`);
  });

  await t.test('button lights, touch strip and hold buttons', async () => {
    await until(() => leds.get(0) === 127 && leds.get(1) === 0, 'pad 1 lit');
    padsOut.sendMessage([0xe0, 0, 0]);
    await until(() => app.show.intensity === 0 && frames.at(-1).dmx[0] === 0, 'strip at zero');
    padsOut.sendMessage([0xe0, 127, 127]);
    padsOut.sendMessage([0x90, 45, 127]);
    await until(() => frames.at(-1).dmx.slice(0, 4).every((v) => v === 255), 'white while held');
    padsOut.sendMessage([0x90, 45, 0]);
    await until(() => !frames.at(-1).dmx.slice(0, 4).every((v) => v === 255), 'white released');
  });

  await t.test('a crash in the MIDI library does not stop the lights', async () => {
    padsOut.sendMessage([0x90, 57, 127]);
    await until(() => app.show.held.has('strobe'), 'strobe held');
    const crashed = app.pads.worker.pid;
    const before = frames.length;
    process.kill(crashed, 'SIGABRT');
    await until(() => !app.show.held.has('strobe'), 'held button released');
    await until(() => app.pads.connected && app.pads.worker.pid !== crashed, 'pads back');
    const gaps = frames.slice(before).map((f, i) => f.at - frames[before + i - 1].at);
    assert.ok(Math.max(...gaps) < 150, `longest pause ${Math.max(...gaps)} ms`);
  });

  await t.test('other websites cannot press buttons', async () => {
    assert.equal((await post({ type: 'live', on: false }, { origin: 'https://example.com' })).status, 403);
    assert.equal((await post({ type: 'pattern', index: 1e9 })).status, 400);
  });

  await t.test('Denon disappears: tempo holds; comes back: follows it again', async () => {
    await denon.stop();
    await until(() => app.show.source === 'holding', 'holding tempo');
    assert.ok(frames.at(-1).dmx.some(Boolean));
    denon = newSimulator();
    await denon.start();
    await until(() => app.show.source === 'denon', 'reconnected');
  });
});

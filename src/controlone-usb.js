// DMX output through the SoundSwitch Control One (or Micro) over USB.
// Packet format learned from the Apache-2.0 QLC+ SoundSwitch Integration project:
// https://github.com/jloops412/qlcplus-soundswitch-integration
import { log } from './log.js';

const VENDOR = 0x15e4;
const MODELS = [
  { product: 0x0054, name: 'Control One', universes: 2, warmup: 2, settleMs: 0 },
  { product: 0x005a, name: 'SoundSwitch Micro', universes: 1, warmup: 50, settleMs: 200 },
  { product: 0x0053, name: 'SoundSwitch Micro', universes: 1, warmup: 50, settleMs: 200 },
];
const FRAME_MS = 25;

const control = (...tail) => Uint8Array.from([0x73, 0x54, 0x52, 0x74, 2, 0, 4, 0, ...tail]); // "sTRt"
const A = control(0, 0, 1, 0);
const B = control(1, 0, 0xff, 0xff);
const C = control(1, 0, 1, 0);
export const initPackets = (universes) => (universes === 2 ? [A, B, A, C] : [A, B]);

export function dmxPacket(port, slots) {
  const packet = new Uint8Array(522);
  packet.set([0x73, 0x54, 0x52, 0x74, 1, 0, 2, 2, port, 0]);
  packet.set(slots, 10);
  return packet;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class DmxOutput {
  status = { connected: false, name: null, error: null };
  #device = null;
  #model = null;
  #stopped = false;
  #loop;

  /** `getFrame()` returns the two 512-byte universes to send right now. */
  constructor(usb, getFrame) {
    this.usb = usb;
    this.getFrame = getFrame;
  }

  start() {
    this.#loop = this.#run();
  }

  async #run() {
    let next = performance.now();
    while (!this.#stopped) {
      try {
        if (!this.#device && !(await this.#open())) {
          await sleep(1000);
          next = performance.now();
          continue;
        }
        await this.#send(this.getFrame());
      } catch (error) {
        this.#fail(error);
        await this.#close();
        await sleep(1000);
        next = performance.now();
        continue;
      }
      next = Math.max(next + FRAME_MS, performance.now());
      await sleep(Math.max(0, next - performance.now()));
    }
  }

  async #open() {
    let device;
    for (const model of MODELS) {
      device = await this.usb.findDeviceByIds(VENDOR, model.product);
      if (device) {
        this.#model = model;
        break;
      }
    }
    if (!device) {
      this.status = { connected: false, name: null, error: null };
      return false;
    }
    await device.open();
    this.#device = device;
    await device.claimInterface(0);
    for (const packet of initPackets(this.#model.universes)) await this.#write(packet);
    await sleep(this.#model.settleMs);
    const dark = [new Uint8Array(512), new Uint8Array(512)];
    for (let i = 0; i < this.#model.warmup; i++) {
      await this.#send(dark);
      await sleep(FRAME_MS);
    }
    this.status = { connected: true, name: this.#model.name, error: null };
    log('dmx', `${this.#model.name} connected, sending DMX`);
    return true;
  }

  async #send(universes) {
    for (let port = 0; port < this.#model.universes; port++) await this.#write(dmxPacket(port, universes[port]));
  }

  async #write(packet) {
    const { bytesWritten } = await this.#device.transferOut(1, packet, 500);
    if (bytesWritten !== packet.length) throw new Error(`USB accepted ${bytesWritten} of ${packet.length} bytes`);
  }

  #fail(error) {
    // The usual cause is SoundSwitch still running and holding the device.
    const message = /access|busy|exclusive|claim|in use/i.test(error.message)
      ? `USB is in use. Quit SoundSwitch, then replug it. (${error.message})`
      : error.message;
    if (this.status.error !== message) log('dmx', message);
    this.status = { connected: false, name: this.#model?.name ?? null, error: message };
  }

  async #close() {
    const device = this.#device;
    this.#device = null;
    try {
      await device?.close();
    } catch {
      // Already unplugged.
    }
  }

  /** Leaves the lights dark rather than frozen on the last look. */
  async stop() {
    this.#stopped = true;
    await this.#loop;
    if (!this.#device) return;
    try {
      for (let i = 0; i < 3; i++) {
        await this.#send([new Uint8Array(512), new Uint8Array(512)]);
        await sleep(FRAME_MS);
      }
    } catch (error) {
      log('dmx', `could not black out on exit: ${error.message}`);
    }
    await this.#close();
  }
}

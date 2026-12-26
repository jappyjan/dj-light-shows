// The Control One's pads, buttons, encoders and touch strip are a normal MIDI device.
import path from 'node:path';
import { fork } from 'node:child_process';
import { log } from './log.js';

// Note numbers from the QLC+ SoundSwitch Integration mapping reference (Apache-2.0).
export const NOTES = {
  color: 36, // 36-43 red..pink, 44 full colour
  white: 45, black: 46, uv: 47,
  play: 51, shift: 52, tap: 54, strobe: 57, auto: 60,
};

/** Turns one MIDI message into a show action, or null if we don't use that control. */
export function toAction([status, data1, data2 = 0]) {
  const kind = status & 0xf0;
  if (kind === 0x90 || kind === 0x80) {
    const down = kind === 0x90 && data2 > 0;
    const hold = { [NOTES.white]: 'white', [NOTES.uv]: 'uv', [NOTES.black]: 'black', [NOTES.strobe]: 'strobe' }[data1];
    if (hold) return { type: 'hold', name: hold, on: down };
    if (!down) return null;
    if (data1 < 8) return { type: 'pattern', index: data1 };
    if (data1 < 16) return { type: 'palette', index: data1 - 8 };
    if (data1 >= 36 && data1 <= 43) return { type: 'color', index: data1 - 36 };
    if (data1 === 44) return { type: 'color', index: null };
    if (data1 === NOTES.play) return { type: 'freeze' };
    if (data1 === NOTES.tap) return { type: 'tap' };
    if (data1 === NOTES.auto) return { type: 'auto' };
    return null;
  }
  if (kind === 0xb0 && data1 === 71 && data2 !== 0) return { type: 'speedStep', step: data2 < 64 ? 1 : -1 };
  if (kind === 0xe0) return { type: 'intensity', value: (data1 | (data2 << 7)) / 16383 };
  return null;
}

/** Which button lights should be on for the current show state. */
export function litNotes(show) {
  const lit = new Set([show.pattern, 8 + show.palette]);
  if (show.color !== null) lit.add(NOTES.color + show.color);
  for (const name of show.held) lit.add(NOTES[name]);
  if (show.auto) lit.add(NOTES.auto);
  if (!show.frozen) lit.add(NOTES.play);
  return lit;
}

const LED_NOTES = [...Array(16).keys(), ...Array.from({ length: 12 }, (_, i) => 36 + i), NOTES.play, NOTES.strobe, NOTES.auto];

export class ControlPads {
  connected = false;
  worker = null;
  #stopping = false;
  #pressed = new Set();
  #leds = new Map();

  constructor(onAction) {
    this.onAction = onAction;
  }

  start() {
    const worker = fork(path.join(import.meta.dirname, 'midi-worker.js'), { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    this.worker = worker;
    worker.on('message', (event) => {
      if (event.type === 'midi') this.#receive(event.message);
      if (event.type === 'disconnected') this.#disconnected();
      if (event.type === 'connected') {
        this.connected = true;
        log('pads', `Control One pads connected${event.lights ? '' : ' (no button lights)'}`);
      }
    });
    worker.on('error', (error) => log('pads', `MIDI helper: ${error.message}`));
    worker.on('exit', (code, signal) => {
      if (this.#stopping) return;
      log('pads', `MIDI helper stopped (${signal ?? code}), restarting it`);
      this.#disconnected();
      setTimeout(() => this.#stopping || this.start(), 1000);
    });
  }

  #disconnected() {
    if (!this.connected) return;
    this.connected = false;
    this.#leds.clear();
    this.#pressed.clear();
    this.onAction({ type: 'releaseAll' }); // a held strobe must not stick when the cable comes out
    log('pads', 'Control One pads disconnected');
  }

  #receive(message) {
    const kind = message[0] & 0xf0;
    if (kind === 0x90 && message[2] > 0) {
      // Setting a button light can echo back as a second press.
      if (this.#pressed.has(message[1])) return;
      this.#pressed.add(message[1]);
    } else if (kind === 0x80 || kind === 0x90) {
      this.#pressed.delete(message[1]);
    }
    const action = toAction(message);
    if (kind !== 0xe0) log('pads', `${message.join(' ')} -> ${action ? JSON.stringify(action) : 'unused'}`);
    if (action) this.onAction(action);
  }

  #send(message) {
    if (this.worker?.connected) this.worker.send(message, () => {}); // a dying helper is handled by 'exit'
  }

  showLeds(lit) {
    if (!this.connected) return;
    const leds = LED_NOTES.map((note) => [note, lit.has(note)]).filter(([note, on]) => this.#leds.get(note) !== on);
    if (leds.length === 0) return;
    for (const [note, on] of leds) this.#leds.set(note, on);
    this.#send({ leds });
  }

  async stop() {
    this.#stopping = true;
    if (!this.worker || this.worker.exitCode !== null || this.worker.signalCode !== null) return;
    const exited = new Promise((resolve) => this.worker.once('exit', resolve));
    this.showLeds(new Set());
    this.#send({ stop: true });
    const timer = setTimeout(() => this.worker.kill('SIGKILL'), 500);
    await exited;
    clearTimeout(timer);
  }
}

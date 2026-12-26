// Reads songs and plays them. Without a file it counts time silently, so that a show can be watched without its song.
import { api } from './api.js';

const RATE = 44100, STEP = 5; // STEP: milliseconds per point of the picture
const loaded = new Map(), KEEP = 2;
/** A song that is ready to play takes a lot of memory, so only the last ones are kept. */
export const forgetAudio = (keep = 0) => { for (const f of [...loaded.keys()].slice(0, Math.max(0, loaded.size - keep))) loaded.delete(f); };

/** Finds tempo, first beat and parts, away from the window so that nothing freezes. With `known` ({ bpm, first }) only the parts. */
let helper = null, asked = 0;
function listen(samples, known = null) {
  helper ??= new Worker('worker.js');
  const id = ++asked;
  return new Promise((ok, no) => {
    const done = (e) => { if (e.data.id !== id) return; helper.removeEventListener('message', done); if (e.data.wrong) no(new Error(e.data.wrong)); else ok(e.data); };
    helper.addEventListener('message', done);
    helper.addEventListener('error', () => no(new Error('Listening did not work. Open the song again')), { once: true });
    helper.postMessage({ id, samples, rate: RATE, known });
  });
}

/** { buffer, peaks, step, ms } of an MP3. */
export function readAudio(file) {
  if (!loaded.has(file)) loaded.set(file, (async () => {
    const data = await api.readSong(file), buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buffer.numberOfChannels; }
    const hop = RATE * STEP / 1000, peaks = new Float32Array(Math.ceil(mono.length / hop));
    let top = 0.01;
    for (let i = 0; i < mono.length; i++) { const p = Math.floor(i / hop), v = Math.abs(mono[i]); if (v > peaks[p]) peaks[p] = v; if (v > top) top = v; }
    for (let i = 0; i < peaks.length; i++) peaks[i] /= top;
    return { buffer, peaks, step: STEP, ms: buffer.length / RATE * 1000, listen: (known) => listen(mono, known) };
  })().catch((e) => { loaded.delete(file); throw new Error(e.name === 'EncodingError' ? 'This MP3 cannot be played. Choose another file' : e.message); }));
  const mine = loaded.get(file);
  loaded.delete(file); loaded.set(file, mine); forgetAudio(KEEP);
  return mine;
}

export class Player {
  playing = false; click = false;
  #ctx = null; #source = null; #from = 0; #at = 0; #listeners = new Set(); #audio = null; #song = null; #timer = 0; #next = 0;

  subscribe(f) { this.#listeners.add(f); return () => this.#listeners.delete(f); }
  #tell() { for (const f of this.#listeners) f(); }

  /** Another song stops the playing. New tempo or first beat of the same one does not. */
  use(song, audio) {
    if (song?.guid !== this.#song?.guid || (audio !== this.#audio && this.playing)) { this.stop(); }
    if (song?.guid !== this.#song?.guid) this.#from = 0;
    this.#song = song; this.#audio = audio;
    this.#next = this.#beatAfter(this.position());
    this.#tell();
  }
  get audio() { return this.#audio; }
  position() { return this.playing ? Math.min(this.#from + Math.max(0, this.#ctx.currentTime - this.#at) * 1000, this.#song?.ms ?? Infinity) : this.#from; }
  #beatAfter(ms) { return this.#song ? Math.max(0, Math.ceil((ms - this.#song.first) / (60000 / this.#song.bpm) - 1e-6)) : 0; }

  play(from = this.#from) {
    if (!this.#song) return;
    this.stop();
    if (from >= this.#song.ms - 50) from = 0;
    this.#ctx ??= new AudioContext({ sampleRate: RATE });
    this.#ctx.resume();
    this.#from = from; this.#at = this.#ctx.currentTime + 0.03; this.playing = true;
    if (this.#audio) {
      this.#source = new AudioBufferSourceNode(this.#ctx, { buffer: this.#audio.buffer });
      this.#source.connect(this.#ctx.destination);
      this.#source.start(this.#at, from / 1000);
    }
    this.#next = this.#beatAfter(from);
    this.#timer = setInterval(() => this.#ahead(), 40);
    this.#ahead();
    this.#tell();
  }
  /** Clicks are planned a little ahead, so that they sit exactly on the beat. */
  #ahead() {
    if (this.position() >= this.#song.ms) { this.stop(); this.#from = 0; this.#tell(); return; }
    const { first, bpm } = this.#song;
    for (;; this.#next++) {
      const at = this.#at + (first + this.#next * 60000 / bpm - this.#from) / 1000;
      if (at > this.#ctx.currentTime + 0.12) break;
      if (!this.click || at < this.#ctx.currentTime) continue;
      const o = new OscillatorNode(this.#ctx, { frequency: this.#next % 4 ? 1100 : 1700 }), v = new GainNode(this.#ctx, { gain: 0.5 });
      v.gain.setValueAtTime(0.5, at); v.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
      o.connect(v).connect(this.#ctx.destination); o.start(at); o.stop(at + 0.06);
    }
  }
  stop() {
    if (!this.playing) return;
    this.#from = this.position(); this.playing = false;
    clearInterval(this.#timer);
    try { this.#source?.stop(); } catch { /* had not started */ }
    this.#source = null;
    this.#tell();
  }
  toggle() { if (this.playing) this.stop(); else this.play(); }
  seek(ms) { const to = Math.max(0, Math.min(ms, this.#song?.ms ?? 0)); if (this.playing) this.play(to); else { this.#from = to; this.#tell(); } }
}

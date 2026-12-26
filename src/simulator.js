// A pretend 4-deck Denon that speaks real StageLinQ, on this Mac only. Track names are made up.
import { Peer, DeviceId, StateMapServer, BeatInfoServer } from 'stagelinq-js';

const TRACKS = [
  { title: 'Kitchen Disco', artist: 'The Test Pressings', bpm: 124 },
  { title: 'Late Bus Home', artist: 'Mono Avenue', bpm: 126 },
];
const MIX_BEATS = 64; // how long each deck plays before blending into the other
const BLEND_BEATS = 16;

export class DenonSimulator {
  playing = true;
  #sockets = new Set();
  #beats = new Set();
  #timers = [];

  constructor({ port, destinationPort }) {
    this.peer = new Peer({
      config: { deviceId: DeviceId.random('mid'), deviceName: 'prime4-sim', softwareName: 'JC11', softwareVersion: '4.3.0' },
      discoveryOptions: { port, destinationPort, broadcastAddress: '127.0.0.1', announceIntervalMs: 500 },
    });
  }

  async start() {
    const states = new StateMapServer(this.peer.config.deviceId, this.peer.registry);
    states.on('connection', (connection) => {
      const wanted = new Set();
      const socket = { connection, wanted };
      this.#sockets.add(socket);
      connection.on('request', (name) => {
        const value = this.#states()[name];
        if (value === undefined) return connection.reject(name);
        wanted.add(name);
        connection.respond(name, JSON.stringify(value));
      });
      connection.on('close', () => this.#sockets.delete(socket));
      connection.on('error', () => {});
    });
    const beats = new BeatInfoServer(this.peer.config.deviceId, this.peer.registry);
    beats.on('connection', (connection) => {
      connection.on('start', () => this.#beats.add(connection));
      connection.on('close', () => this.#beats.delete(connection));
      connection.on('error', () => {});
    });
    this.peer.addServer(states);
    this.peer.addServer(beats);
    this.peer.on('error', () => {});
    this.t0 = performance.now();
    await this.peer.start();
    this.#timers.push(setInterval(() => this.#sendBeats(), 30));
    this.#timers.push(setInterval(() => this.push(), 100));
  }

  beat(i) {
    return ((performance.now() - this.t0) / 60000) * TRACKS[i].bpm;
  }

  #volumes() {
    const at = this.beat(0) % (2 * MIX_BEATS);
    const blend = Math.min(1, Math.max(0, ((at % MIX_BEATS) - (MIX_BEATS - BLEND_BEATS)) / BLEND_BEATS));
    return at < MIX_BEATS ? [1 - blend, blend] : [blend, 1 - blend];
  }

  #states() {
    const volumes = this.#volumes();
    return Object.fromEntries(TRACKS.flatMap((track, i) => {
      const deck = `/Engine/Deck${i + 1}`;
      return [
        [`${deck}/Play`, { state: this.playing, type: 1 }],
        [`${deck}/CurrentBPM`, { value: track.bpm, type: 0 }],
        [`${deck}/ExternalMixerVolume`, { value: volumes[i], type: 0 }],
        [`${deck}/Track/SongName`, { string: track.title, type: 8 }],
        [`${deck}/Track/ArtistName`, { string: track.artist, type: 8 }],
        [`${deck}/Track/SongLoaded`, { state: true, type: 1 }],
      ];
    }));
  }

  #sent = {};
  push() {
    const states = this.#states();
    for (const [name, value] of Object.entries(states)) {
      const json = JSON.stringify(value);
      if (this.#sent[name] === json) continue;
      this.#sent[name] = json;
      for (const { connection, wanted } of this.#sockets) if (wanted.has(name)) connection.respond(name, json);
    }
  }

  #sendBeats() {
    if (!this.playing) return;
    const decks = [0, 1, 2, 3].map((i) => (TRACKS[i]
      ? { beat: this.beat(i), totalBeats: 512, bpm: TRACKS[i].bpm, samplePosition: 0 }
      : { beat: 0, totalBeats: 0, bpm: 0, samplePosition: 0 }));
    const clock = BigInt(Math.round(performance.now() * 1e6));
    for (const connection of this.#beats) connection.sendBeat(2, clock, decks);
  }

  async stop() {
    this.#timers.forEach(clearInterval);
    for (const { connection } of this.#sockets) connection.close();
    for (const connection of this.#beats) connection.close();
    await this.peer.stop();
  }
}

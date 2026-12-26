// Reads live deck data from Denon / Engine OS gear over StageLinQ.
import os from 'node:os';
import dgram from 'node:dgram';
import {
  Peer, DeviceId, StateMapConnection, BeatInfoConnection, parseStateValue, encodeDiscoveryFrame,
} from 'stagelinq-js';
import { log } from './log.js';

// The peer with the lower ID dials the other one. All-zero leading bytes mean we always
// dial, which is also how Resolume Arena joins a Denon network.
const DEVICE_ID = process.env.STAGELINQ_DEVICE_ID ?? '00000000-0000-4bc8-a2df-29abd401b9d2';
const STAGELINQ_PORT = 51337;
const PEER_TIMEOUT_MS = 6000;
const BEAT_FRESH_MS = 2000;
const HOWDY = 'DISCOVERER_HOWDY_';
const EXIT = 'DISCOVERER_EXIT_';

const deckStates = [1, 2, 3, 4].flatMap((n) => [
  `/Engine/Deck${n}/Play`,
  `/Engine/Deck${n}/CurrentBPM`,
  `/Engine/Deck${n}/ExternalMixerVolume`,
  `/Engine/Deck${n}/Track/SongName`,
  `/Engine/Deck${n}/Track/ArtistName`,
  `/Engine/Deck${n}/Track/SongLoaded`,
]);
const mixerStates = [1, 2, 3, 4].map((n) => `/Mixer/CH${n}faderPosition`);

export function broadcastAddresses(interfaces = os.networkInterfaces()) {
  const result = new Set();
  for (const nic of Object.values(interfaces).flat()) {
    if (!nic || nic.internal || nic.family !== 'IPv4' || nic.netmask === '255.255.255.255') continue;
    const ip = nic.address.split('.').map(Number);
    const mask = nic.netmask.split('.').map(Number);
    result.add(ip.map((octet, i) => (octet & mask[i]) | (~mask[i] & 255)).join('.'));
  }
  return [...result];
}

export class DenonLink {
  decks = new Map();
  devices = new Map();
  #peer;
  #leadKey = null;
  #timers = [];
  #announcer;

  /** `loopback` talks only to the simulator on this Mac and never touches the network. */
  constructor({ loopback } = {}) {
    this.loopback = loopback;
  }

  async start() {
    const config = {
      deviceId: DeviceId.fromUuid(DEVICE_ID),
      deviceName: 'dadlights',
      softwareName: 'DadLights',
      softwareVersion: '0.1.0',
    };
    const peer = new Peer({
      config,
      // The Denon runs small helper programs that announce themselves too; they have no deck data.
      shouldDialPeer: (p) => p.servicePort !== 0 && !/^(OfflineAnalyzer|SoundSwitch|SSS|Resolume)/i.test(p.softwareName),
      // Real announcements go out through #announce, on every network interface. The library
      // itself only knows one address, so it is pointed at this Mac.
      discoveryOptions: this.loopback ?? { port: STAGELINQ_PORT, broadcastAddress: '127.0.0.1' },
    });
    this.#peer = peer;

    peer.on('peerFound', ({ peer: p, willDial }) => {
      log('denon', `found ${p.deviceName} at ${p.address}:${p.servicePort} (${p.softwareName} ${p.softwareVersion})${willDial ? '' : ', ignored'}`);
      if (willDial) this.devices.set(p.deviceId.toUuid(), { name: p.deviceName, version: p.softwareVersion, address: p.address, seen: Date.now(), beats: false, services: new Set() });
    });
    peer.on('peerLeft', (p) => this.#forget(p));
    peer.on('dialError', ({ peer: p, error }) => log('denon', `connection to ${p.deviceName} failed: ${error.message} (retrying)`));
    peer.on('error', (error) => log('denon', `network error: ${error.message}`));
    peer.on('serviceAvailable', (event) => void this.#useService(event));

    await peer.start();
    peer.discovery.on('peer', (p) => {
      const device = this.devices.get(p.deviceId.toUuid());
      if (device) Object.assign(device, { seen: Date.now(), peer: p });
    });
    this.#timers.push(setInterval(() => this.#dropSilentPeers(), 1000));
    if (!this.loopback) {
      this.#announcer = dgram.createSocket('udp4');
      this.#announcer.on('error', (error) => log('denon', `announce error: ${error.message}`));
      await new Promise((resolve) => this.#announcer.bind(0, resolve));
      this.#announcer.setBroadcast(true);
      this.#announce(HOWDY);
      this.#timers.push(setInterval(() => this.#announce(HOWDY), 1000));
      log('denon', `looking for a Denon on ${broadcastAddresses().join(', ') || 'no network yet'}`);
    }
  }

  #announce(connectionType) {
    const { config, registry } = this.#peer;
    const servicePort = registry.list(config.deviceId).find((s) => /directory/i.test(s.serviceName))?.port ?? 0;
    const frame = encodeDiscoveryFrame({ ...config, connectionType, servicePort });
    // Recomputed every time, so plugging in the cable after starting just works.
    for (const address of broadcastAddresses()) this.#announcer.send(frame, STAGELINQ_PORT, address, () => {});
  }

  async #useService({ peer: p, serviceName, port, directory }) {
    const id = p.deviceId.toUuid();
    const device = this.devices.get(id);
    if (!device || device.services.has(serviceName)) return;
    device.services.add(serviceName);
    if (serviceName !== 'StateMap' && serviceName !== 'BeatInfo') return;
    try {
      const Connection = serviceName === 'StateMap' ? StateMapConnection : BeatInfoConnection;
      const connection = await Connection.connect(p.address, port, this.#peer.config.deviceId, p.deviceId);
      log('denon', `${serviceName} connected on ${p.deviceName}`);
      connection.on('error', (error) => log('denon', `${serviceName} error: ${error.message}`));
      // Closing the directory makes the library forget this device and redial it.
      connection.on('close', () => directory.close());
      if (serviceName === 'StateMap') {
        connection.on('request', (name) => connection.reject(name));
        connection.on('response', ({ name, json }) => this.#onState(id, name, json));
        connection.requestAll([...deckStates, ...mixerStates], 50);
      } else {
        connection.on('beat', ({ decks }) => {
          device.beats = true;
          this.#onBeat(id, decks);
        });
        connection.start();
      }
    } catch (error) {
      log('denon', `${serviceName} failed: ${error.message}`);
      directory.close();
    }
  }

  #deck(id, n) {
    const key = `${id}:${n}`;
    if (!this.decks.has(key)) {
      this.decks.set(key, { key, n, title: '', artist: '', loaded: false, playing: false, bpm: 0, volume: null, fader: null, beat: 0, beatAt: -Infinity });
    }
    return this.decks.get(key);
  }

  #onState(id, name, json) {
    if (json === null) return;
    let value;
    try {
      value = parseStateValue(json).value;
    } catch {
      return log('denon', `unreadable value for ${name}: ${json}`);
    }
    if (value === undefined) return;
    const fader = name.match(/^\/Mixer\/CH(\d)faderPosition$/);
    if (fader) {
      this.#deck(id, Number(fader[1])).fader = value;
      return;
    }
    const match = name.match(/^\/Engine\/Deck(\d)\/(.+)$/);
    if (!match) return;
    const deck = this.#deck(id, Number(match[1]));
    switch (match[2]) {
      case 'Play': deck.playing = value === true; log('denon', `deck ${deck.n} ${deck.playing ? 'playing' : 'stopped'}`); break;
      case 'CurrentBPM': deck.bpm = value; break;
      case 'ExternalMixerVolume': deck.volume = value; break;
      case 'Track/SongName': deck.title = value; if (value) log('denon', `deck ${deck.n} loaded "${value}"`); break;
      case 'Track/ArtistName': deck.artist = value; break;
      case 'Track/SongLoaded': deck.loaded = value === true; break;
    }
  }

  #onBeat(id, decks) {
    const now = performance.now();
    decks.forEach((info, i) => {
      if (!Number.isFinite(info.beat)) return;
      const deck = this.#deck(id, i + 1);
      deck.beat = info.beat;
      deck.beatAt = now;
      if (info.bpm > 0) deck.bpm = info.bpm;
    });
  }

  /** The deck the crowd hears: the loudest playing one, with some stickiness during a blend. */
  lead(now = performance.now()) {
    const level = (d) => d.volume ?? d.fader ?? 1;
    const playing = [...this.decks.values()].filter((d) => d.playing && d.bpm > 0 && now - d.beatAt < BEAT_FRESH_MS);
    const loudest = playing.reduce((a, b) => (!a || level(b) > level(a) ? b : a), null);
    const current = playing.find((d) => d.key === this.#leadKey);
    const lead = current && level(loudest) - level(current) < 0.1 ? current : loudest;
    this.#leadKey = lead?.key ?? null;
    return lead && { key: lead.key, n: lead.n, bpm: lead.bpm, beat: lead.beat + ((now - lead.beatAt) / 60000) * lead.bpm };
  }

  /** True when the Denon is gone or its beat stream dried up mid-song, as opposed to the DJ pressing stop. */
  isLost(now = performance.now()) {
    return this.devices.size === 0 || [...this.decks.values()].some((d) => d.playing && now - d.beatAt >= BEAT_FRESH_MS);
  }

  #dropSilentPeers() {
    for (const device of this.devices.values()) {
      if (Date.now() - device.seen < PEER_TIMEOUT_MS || !device.peer) continue;
      log('denon', `${device.name} went silent (cable unplugged or switched off?)`);
      // Same path as a polite goodbye, so it is found again as soon as it comes back.
      this.#peer.discovery.emit('peer', { ...device.peer, connectionType: EXIT });
    }
  }

  #forget(p) {
    const id = p.deviceId.toUuid();
    if (!this.devices.delete(id)) return;
    for (const key of this.decks.keys()) if (key.startsWith(id)) this.decks.delete(key);
    log('denon', `${p.deviceName} disconnected`);
  }

  async stop() {
    this.#timers.forEach(clearInterval);
    if (this.#announcer) {
      this.#announce(EXIT);
      await new Promise((resolve) => setTimeout(resolve, 30));
      this.#announcer.close();
    }
    await this.#peer?.stop();
  }
}

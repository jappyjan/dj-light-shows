// Listens for the light data of a player on the network (Art-Net). The packets are read by poc/src/artnet.js. It only answers a player that
// asks who is there, and sends an empty byte to nobody to find out whether the Mac lets it use the network.
import { listen, networkBlocked } from '../../poc/src/artnet.js';

export const LOST_AFTER = 5000, ASK_EVERY = 2000;

/**
 * `tell` gets { state, from, universe, blocked } whenever something changes, `data` gets the 512 values of the first universe.
 * `blocked`: the Mac does not let the app hear other devices. The socket gives no error then, so the app has to find out by itself.
 * States: "waiting", "connected", "lost", "busy" (another program has the port), "other" (data only on another universe), "off".
 */
export class Receiver {
  #socket = null; #timer = null; #last = 0; #other = null; #from = null; #values = new Uint8Array(512); #run = 0; #ask = null;
  status = { state: 'off' };
  constructor({ tell = () => {}, data = () => {}, port, lostAfter = LOST_AFTER, now = Date.now, open = listen, blocked = networkBlocked, askEvery = ASK_EVERY } = {}) { Object.assign(this, { tell, data, port, lostAfter, now, open, blocked, askEvery }); }

  #set(next) { const s = { ...this.status, ...next }; if (JSON.stringify(s) !== JSON.stringify(this.status)) { this.status = s; this.tell(s); } }

  async start() {
    await this.stop();
    const run = this.#run;
    this.#from = null; this.#other = null; this.#values.fill(0);
    this.#set({ state: 'waiting', from: null, universe: null, blocked: false });
    if (await this.#listen(run)) this.#askMac(run);
  }
  async #listen(run) {
    try {
      // The port is not shared: two programs that share it get no error, and one of them simply hears nothing.
      const socket = await this.open({ port: this.port, share: false, onDmx: (d, from) => this.#take(d, from), onError: (e) => { if (['EHOSTUNREACH', 'EPERM', 'EACCES', 'ENETUNREACH'].includes(e.code)) this.#set({ blocked: true }); } });
      if (run !== this.#run) { socket.close(); return false; }
      this.#socket = socket;
      this.#timer = setInterval(() => this.#check(), Math.min(500, this.lostAfter / 4));
      return true;
    } catch (e) { if (run === this.#run) this.#set(e.code === 'EADDRINUSE' ? { state: 'busy' } : { state: 'waiting', blocked: true }); return false; }
  }
  /** Asks again and again while no data comes, because the person can allow or forbid it at any time. */
  async #askMac(run) {
    if (this.status.state !== 'connected') {
      const blocked = await this.blocked().catch(() => null);
      if (run !== this.#run) return;
      if (blocked !== null && this.status.state !== 'connected') {
        const allowed = this.status.blocked && !blocked;
        this.#set({ blocked });
        // A socket from before the permission may stay deaf, so a new one takes its place.
        if (allowed) { await this.#close(); if (run !== this.#run || !await this.#listen(run)) return; }
      }
    }
    if (run === this.#run) this.#ask = setTimeout(() => this.#askMac(run), this.askEvery);
  }
  async stop() {
    this.#run++;
    clearTimeout(this.#ask);
    await this.#close();
    this.#set({ state: 'off' });
  }
  async #close() {
    clearInterval(this.#timer);
    const s = this.#socket;
    this.#socket = null;
    if (s) await new Promise((ok) => s.close(ok));
  }
  get address() { return this.#socket?.address(); }

  #take({ universe, values }, from) {
    const now = this.now();
    if (universe !== 0) { this.#other = { universe: universe + 1, from, at: now }; if (this.status.state === 'waiting') this.#set({ state: 'other', universe: universe + 1, from }); return; }
    // With several senders the first one counts, until it is gone.
    if (this.#from && this.#from !== from && now - this.#last <= this.lostAfter) return;
    this.#from = from; this.#last = now;
    this.#values.set(values);
    this.#set({ state: 'connected', from, universe: null, blocked: false });
    this.data(this.#values);
  }
  #check() {
    const now = this.now();
    if (this.status.state === 'connected' && now - this.#last > this.lostAfter) this.#set({ state: 'lost' });
    if (this.status.state === 'other' && now - this.#other.at > this.lostAfter) this.#set({ state: 'waiting', universe: null, from: null });
  }
}

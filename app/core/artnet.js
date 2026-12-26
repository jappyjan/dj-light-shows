// Listens for the light data of a player on the network (Art-Net). The packets are read by poc/src/artnet.js. It only answers a player that
// asks who is there, and sends nothing else.
import { listen } from '../../poc/src/artnet.js';

export const LOST_AFTER = 5000;

/**
 * `tell` gets { state, from, universe, blocked } whenever something changes, `data` gets the 512 values of the first universe.
 * States: "waiting", "connected", "lost", "busy" (another program has the port), "other" (data only on another universe), "off".
 */
export class Receiver {
  #socket = null; #timer = null; #last = 0; #other = null; #from = null; #values = new Uint8Array(512); #run = 0;
  status = { state: 'off' };
  constructor({ tell = () => {}, data = () => {}, port, lostAfter = LOST_AFTER, now = Date.now, open = listen } = {}) { Object.assign(this, { tell, data, port, lostAfter, now, open }); }

  #set(next) { const s = { ...this.status, ...next }; if (JSON.stringify(s) !== JSON.stringify(this.status)) { this.status = s; this.tell(s); } }

  async start() {
    await this.stop();
    const run = this.#run;
    this.#from = null; this.#other = null; this.#values.fill(0);
    this.#set({ state: 'waiting', from: null, universe: null, blocked: false });
    try {
      // The port is not shared: two programs that share it get no error, and one of them simply hears nothing.
      const socket = await this.open({ port: this.port, share: false, onDmx: (d, from) => this.#take(d, from), onError: (e) => { if (['EHOSTUNREACH', 'EPERM', 'EACCES', 'ENETUNREACH'].includes(e.code)) this.#set({ blocked: true }); } });
      if (run !== this.#run) { socket.close(); return; }
      this.#socket = socket;
      this.#timer = setInterval(() => this.#check(), Math.min(500, this.lostAfter / 4));
    } catch (e) { if (run === this.#run) this.#set(e.code === 'EADDRINUSE' ? { state: 'busy' } : { state: 'waiting', blocked: true }); }
  }
  async stop() {
    this.#run++;
    clearInterval(this.#timer);
    const s = this.#socket;
    this.#socket = null;
    if (s) await new Promise((ok) => s.close(ok));
    this.#set({ state: 'off' });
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

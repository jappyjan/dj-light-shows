// The light show: turns a beat position into colours. No I/O, so it is easy to test.

export const PATTERNS = ['Pulse', 'Chase', 'Bounce', 'Alternate', 'Sparkle', 'Wave', 'Build', 'Wash'];
export const PALETTES = [
  { name: 'Party', colors: ['#ff0030', '#00a0ff', '#ffb000', '#b000ff'] },
  { name: 'Sunset', colors: ['#ff3000', '#ff7a00', '#ff0060'] },
  { name: 'Ocean', colors: ['#0030ff', '#00c8ff', '#00ffb0'] },
  { name: 'Forest', colors: ['#00ff40', '#90ff00', '#00b060'] },
  { name: 'Candy', colors: ['#ff40a0', '#a040ff', '#40c0ff'] },
  { name: 'Fire', colors: ['#ff1000', '#ff5000', '#ffa000'] },
  { name: 'Ice', colors: ['#80d0ff', '#ffffff', '#3060ff'] },
  { name: 'Warm', colors: ['#ff9030', '#ffb060'] },
];
export const COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Pink'];
export const COLOR_HEX = ['#ff0000', '#ff6000', '#ffc800', '#00ff00', '#00ffff', '#0020ff', '#9000ff', '#ff30a0'];
export const SPEEDS = [0.25, 0.5, 1, 2, 4];
const PHRASE_BEATS = 32;
const HOLDS = ['white', 'black', 'uv', 'strobe'];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hash = (a, b = 0) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Brightness of light `i` of `n` at beat `b`, plus which palette colour it takes. */
function pattern(name, b, i, n) {
  const step = Math.floor(b);
  const phase = b - step;
  const hit = (1 - phase) ** 1.6; // bright on the beat, then falling away
  switch (name) {
    case 'Pulse': return { level: 0.08 + 0.92 * hit, color: step };
    case 'Chase': return { level: mod(step, n) === i ? 0.4 + 0.6 * hit : 0.04, color: Math.floor(step / n) };
    case 'Bounce': {
      const span = Math.max(1, 2 * n - 2);
      const at = mod(step, span);
      return { level: (at < n ? at : span - at) === i ? 0.4 + 0.6 * hit : 0.04, color: Math.floor(step / span) };
    }
    case 'Alternate': return { level: mod(step + i, 2) === 0 ? 0.35 + 0.65 * hit : 0.05, color: mod(step + i, 2) + Math.floor(step / 8) };
    case 'Sparkle': return { level: hash(step, i) > 0.55 ? hit : 0.04, color: Math.floor(hash(i, step) * 16) };
    case 'Wave': return { level: 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (b / 4 - i / n))) ** 2, color: i + Math.floor(b / 16) };
    case 'Build': {
      const filled = ((mod(step, 4) + 1) / 4) * n;
      return { level: i < filled ? 0.5 + 0.5 * hit : 0.03, color: Math.floor(step / 4) };
    }
    default: return { level: 0.7, color: b / 16 + i / n, blend: true }; // Wash
  }
}

export class Show {
  pattern = 0;
  palette = 0;
  color = null;
  intensity = 1;
  speed = 1;
  auto = true;
  frozen = false;
  live = false;
  offsetMs = 0;
  held = new Set();
  tester = null;

  // Clock
  beat = 0;
  bpm = 120;
  source = 'idle'; // denon | tap | holding | idle
  #last = null;
  #phrase = null;
  #taps = [];

  apply(action, now = performance.now()) {
    const { type } = action;
    const index = (list) => {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= list.length) throw new Error(`bad ${type} index`);
      return action.index;
    };
    const number = (lo, hi) => {
      if (!Number.isFinite(action.value)) throw new Error(`bad ${type} value`);
      return clamp(action.value, lo, hi);
    };
    switch (type) {
      case 'pattern': this.pattern = index(PATTERNS); this.auto = false; break;
      case 'palette': this.palette = index(PALETTES); this.color = null; this.auto = false; break;
      case 'color': {
        const next = action.index === null ? null : index(COLORS);
        this.color = next === this.color ? null : next;
        break;
      }
      case 'hold':
        if (!HOLDS.includes(action.name)) throw new Error('bad hold name');
        this.held[action.on ? 'add' : 'delete'](action.name);
        break;
      case 'releaseAll': this.held.clear(); break;
      case 'intensity': this.intensity = number(0, 1); break;
      case 'speed': if (!SPEEDS.includes(action.value)) throw new Error('bad speed'); this.speed = action.value; break;
      case 'speedStep': this.speed = SPEEDS[clamp(SPEEDS.indexOf(this.speed) + Math.sign(action.step), 0, SPEEDS.length - 1)]; break;
      case 'offset': this.offsetMs = number(-250, 250); break;
      case 'auto': this.auto = !this.auto; this.#phrase = null; break;
      case 'freeze': this.frozen = !this.frozen; break;
      case 'live': this.live = action.on === true; break;
      case 'tap': this.#tap(now); break;
      case 'tester': {
        if (action.channel === null) { this.tester = null; break; }
        const ok = [1, 2].includes(action.universe) && Number.isInteger(action.channel) && action.channel >= 1 && action.channel <= 512;
        if (!ok) throw new Error('The test channel must be a number from 1 to 512');
        this.tester = { universe: action.universe, channel: action.channel, value: Math.round(number(0, 255)) };
        break;
      }
      default: throw new Error(`unknown action ${type}`);
    }
  }

  #tap(now) {
    if (now - (this.#taps.at(-1) ?? -Infinity) > 2000) this.#taps = [];
    this.#taps.push(now);
    this.#taps = this.#taps.slice(-8);
    if (this.#taps.length >= 3) this.bpm = clamp(60000 / ((now - this.#taps[0]) / (this.#taps.length - 1)), 50, 220);
    this.beat = Math.round(this.beat);
    this.#last = now;
    if (this.source !== 'denon') this.source = 'tap';
  }

  /**
   * Moves the clock. `lead` is the Denon deck the crowd hears, or null.
   * If the Denon vanishes mid-song the show keeps running at the last tempo.
   */
  tick(lead, denonGone, now = performance.now()) {
    const elapsed = this.#last === null ? 0 : now - this.#last;
    this.#last = now;
    if (lead) {
      this.source = 'denon';
      this.bpm = lead.bpm;
      this.beat = lead.beat + (this.offsetMs / 60000) * lead.bpm;
    } else {
      if (this.source === 'denon' || this.source === 'holding') this.source = denonGone ? 'holding' : 'idle';
      const bpm = this.source === 'idle' ? 30 : this.bpm;
      this.beat += (elapsed / 60000) * bpm;
    }
    const phrase = Math.floor(this.beat / PHRASE_BEATS);
    if (this.auto && this.source !== 'idle' && phrase !== this.#phrase) {
      if (this.#phrase !== null) {
        this.pattern = (this.pattern + 1 + Math.floor(hash(phrase) * (PATTERNS.length - 1))) % PATTERNS.length;
        this.palette = (this.palette + 1 + Math.floor(hash(phrase, 7) * (PALETTES.length - 1))) % PALETTES.length;
      }
      this.#phrase = phrase;
    }
  }

  #frozenAt = null;

  /** One entry per light: r/g/b/... 0..1, dim 0..1, strobe on/off. */
  render(fixtures, { calm = false } = {}) {
    // The on-screen copy never flashes more than three times a second, whatever the lights do.
    const speed = calm ? Math.min(this.speed, 170 / this.bpm) : this.speed;
    this.#frozenAt = this.frozen ? (this.#frozenAt ?? this.beat) : null;
    const b = (this.#frozenAt ?? this.beat) * speed;
    const name = this.source === 'idle' ? 'Wash' : PATTERNS[this.pattern];
    const colors = (this.color === null ? PALETTES[this.palette].colors : [COLOR_HEX[this.color]]).map(rgb);
    const strobe = this.held.has('strobe');
    const black = this.held.has('black');
    const n = fixtures.length;
    return fixtures.map((fixture, i) => {
      const { level, color, blend } = pattern(name, b, i, n);
      const at = Math.floor(color);
      let [red, green, blue] = colors[mod(at, colors.length)];
      if (blend) [red, green, blue] = mix([red, green, blue], colors[mod(at + 1, colors.length)], color - at);
      const light = { red, green, blue, white: 0, amber: 0, uv: 0, dim: level, strobe: false, pan: 0.5 + 0.25 * Math.sin((b / 16) * Math.PI + i), tilt: 0.5 + 0.15 * Math.sin((b / 8) * Math.PI + i) };
      if (this.held.has('uv')) Object.assign(light, fixture.hasUv ? { red: 0, green: 0, blue: 0, uv: 1, dim: 1 } : { red: 0.3, green: 0, blue: 1, dim: 1 });
      if (this.held.has('white')) Object.assign(light, { red: 1, green: 1, blue: 1, white: 1, uv: 0, dim: 1 });
      if (strobe) {
        light.dim = 1;
        light.strobe = true;
        // Lights without a strobe channel are flashed in software, four times per beat.
        if (!fixture.hasStrobe && !calm) light.dim = mod(this.beat * 4, 1) < 0.4 ? 1 : 0;
      }
      light.dim *= this.intensity;
      // Colours go to zero too, so a light with a wrongly configured dimmer still goes dark.
      if (black) Object.assign(light, { red: 0, green: 0, blue: 0, white: 0, uv: 0, dim: 0, strobe: false });
      return light;
    });
  }

  get state() {
    const { pattern, palette, color, intensity, speed, auto, frozen, live, offsetMs, tester, source, bpm, beat } = this;
    return { pattern, palette, color, intensity, speed, auto, frozen, live, offsetMs, tester, source, bpm, beat, held: [...this.held] };
  }
}

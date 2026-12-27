// What moves by itself in a light: strobes, colours that change, patterns and beams that turn. The values stay the same meanwhile, so
// meaning() in dmx.js cannot say it, and this says how it looks at a moment. How fast a device really goes is not known, only which is faster.
const part = (x) => x - Math.floor(x), noise = (n) => part(Math.sin(n * 127.1 + 311.7) * 43758.5453);
/** The colours of the rainbow, `x` from 0 to 1 once around. */
export const hue = (x) => [0, 2 / 3, 1 / 3].map((o) => Math.round(255 * Math.max(0, Math.min(1, Math.abs(part(x + o) * 6 - 3) - 1))));

/**
 * What a part looks like at `t` ms, as { on, colour, colours, spin, sway }: `on` is how much of its brightness is there, `spin` how far it or its
 * pattern has turned in degrees, `sway` how far a pattern shakes to the side in degrees. With `calm` nothing moves or flashes.
 */
export function moment(s, t, calm = false) {
  const now = t / 1000, still = { on: 1, colour: s.colour, colours: s.colours ?? null, spin: 0, sway: 0 };
  if (calm) return still;
  const round = s.cycle ? now * s.cycle.way * (0.12 + 0.9 * s.cycle.speed) : 0, every = 3 + s.strobe * 15, scroll = s.pattern?.scroll ?? 0, turns = (x) => (Math.sign(x) * now * (20 + 220 * Math.abs(x))) % 360;
  return {
    on: !(s.strobe > 0) ? 1 : s.flash === 'pulse' ? 0.1 + 0.9 * (1 - part(now * every / 4)) : s.flash === 'random' ? (noise(Math.floor(now * every)) > 0.55 ? 1 : 0) : part(now * every) > 0.5 ? 0 : 1,
    colour: s.cycle ? hue(s.cycle.jump ? Math.floor(round * 6) / 6 : round) : s.colour, colours: s.cycle ? null : s.colours ?? null,
    spin: s.turn ? turns(s.turn) : scroll ? turns(scroll) : 0, sway: s.pattern?.shake ? 14 * Math.sin(now * 2 * Math.PI * (1.5 + 6 * s.pattern.shake)) : 0,
  };
}

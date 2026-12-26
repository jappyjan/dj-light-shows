// Wires the parts together: Denon beat -> show -> DMX, with the Control One and web page as controls.
import { DenonLink } from './denon.js';
import { DmxOutput } from './controlone-usb.js';
import { ControlPads, litNotes } from './controlone-midi.js';
import { Rig, toDmx } from './rig.js';
import { Show, PATTERNS, PALETTES, COLORS, COLOR_HEX, SPEEDS } from './show.js';
import { createServer } from './server.js';
import { log, recent, logFile } from './log.js';

export async function startApp({ usb, rigFile, port, loopback, demo = false, pads: usePads = true }) {
  const show = new Show();
  const rig = new Rig(rigFile, (r) => log('rig', r.error ?? `${r.fixtures.length} lights loaded`));
  const denon = new DenonLink({ loopback });

  const act = (action) => {
    show.apply(action);
    if (action.type === 'live') log('show', `DMX output ${show.live ? 'ON' : 'off'}`);
    pads.showLeds(litNotes(show));
  };
  const pads = new ControlPads(act);

  const getFrame = () => {
    show.tick(denon.lead(), denon.isLost());
    const frame = show.live ? toDmx(rig.fixtures, show.render(rig.fixtures)) : [new Uint8Array(512), new Uint8Array(512)];
    if (show.tester) frame[show.tester.universe - 1][show.tester.channel - 1] = show.tester.value;
    return frame;
  };
  const dmx = new DmxOutput(usb, getFrame);

  const snapshot = () => {
    const lead = denon.lead();
    show.tick(lead, denon.isLost());
    pads.showLeds(litNotes(show)); // auto mode changes the lit pads by itself
    return {
      show: show.state,
      lights: show.render(rig.fixtures, { calm: true }).map((l, i) => ({
        name: rig.fixtures[i].name,
        rgb: [l.red + l.uv * 0.4 + l.amber, l.green + l.amber * 0.5, l.blue + l.uv].map((v) => Math.round(Math.min(1, v) * 255)),
        dim: Number(l.dim.toFixed(3)),
        strobe: l.strobe,
      })),
      denon: [...denon.devices.values()].map(({ name, version, beats }) => ({ name, version, beats })),
      decks: [...denon.decks.values()].filter((d) => d.loaded || d.title).map((d) => ({ n: d.n, title: d.title, artist: d.artist, playing: d.playing, bpm: d.bpm, level: d.volume ?? d.fader ?? 1, lead: d.key === lead?.key })),
      dmx: dmx.status,
      pads: pads.connected,
      rigError: rig.error,
      log: recent.slice(-12),
    };
  };

  const web = createServer({
    snapshot,
    info: { patterns: PATTERNS, palettes: PALETTES, colors: COLORS.map((name, i) => ({ name, hex: COLOR_HEX[i] })), speeds: SPEEDS, demo, logFile },
    onAction: act,
    // Closing the page while holding Strobe must not leave it on. The tester is page-only too.
    onLastClientGone: () => {
      act({ type: 'releaseAll' });
      act({ type: 'tester', channel: null });
    },
  });
  await new Promise((resolve, reject) => {
    web.server.once('error', reject);
    web.server.listen(port, '127.0.0.1', resolve);
  });
  await denon.start();
  if (usePads) pads.start();
  dmx.start();

  return {
    show, rig, denon, dmx, pads,
    url: `http://127.0.0.1:${web.server.address().port}/`,
    async stop() {
      await dmx.stop(); // lights first
      await pads.stop();
      rig.stop();
      web.stop();
      await denon.stop();
    },
  };
}

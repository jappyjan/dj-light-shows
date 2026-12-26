// node watch-dmx.js [channel]    shows one DMX channel of the first universe live
// Listens for Art-Net, which a Denon sends when "Broadcast Art-Net" is on in its Engine Lighting preferences.
import { listen, PORT } from './src/artnet.js';

export { readDmx } from './src/artnet.js';
export const watch = ({ channel, port = PORT, onValue }) => listen({ port, onDmx: ({ universe, values }, from) => { if (universe === 0 && values.length >= channel) onValue(values[channel - 1], from, values); } });

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const channel = Number(process.argv[2] ?? 496);
  if (!Number.isInteger(channel) || channel < 1 || channel > 512) { console.error('The channel must be from 1 to 512'); process.exit(1); }
  let last, others;
  await watch({ channel, onValue: (value, from, all) => {
    const active = all.reduce((n, v, i) => n + (v && i !== channel - 1 ? 1 : 0), 0);
    if (value === last && active === others) return;
    last = value; others = active;
    process.stdout.write(`\r${from}  channel ${channel}: ${String(value).padStart(3)} ${'#'.repeat(Math.round(value / 6.4)).padEnd(40, '.')}  other channels on: ${String(active).padEnd(4)}`);
  } }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'Another program on this Mac is already listening for Art-Net. Quit it first.' : e.message); process.exit(1); });
  console.log(`Waiting for light data on channel ${channel} of universe 1... (Ctrl+C to stop)`);
}

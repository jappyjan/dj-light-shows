// node watch-dmx.js [channel]    shows one DMX channel of the first universe live
// Listens for Art-Net, which a Denon sends when "Broadcast Art-Net" is on in its Engine Lighting preferences.
import dgram from 'node:dgram';
import os from 'node:os';

const PORT = 6454, ID = Buffer.from('Art-Net\0', 'latin1'), POLL = 0x2000, REPLY = 0x2100, DMX = 0x5000;

/** The universe and its values, or null when the packet is something else. */
export function readDmx(p) {
  if (p.length < 18 || !p.subarray(0, 8).equals(ID) || p.readUInt16LE(8) !== DMX) return null;
  return { universe: p.readUInt16LE(14), values: p.subarray(18, 18 + p.readUInt16BE(16)) };
}

/** Tells a sender that asks around that there is something to send to. */
function reply(address) {
  const b = Buffer.alloc(239);
  ID.copy(b); b.writeUInt16LE(REPLY, 8); address.split('.').forEach((n, i) => { b[10 + i] = Number(n); }); b.writeUInt16LE(PORT, 14);
  b.write('DMX viewer', 26, 'latin1'); b.write('DMX viewer', 44, 'latin1');
  b[173] = 1; b[174] = 0x80; b[182] = 0x80; // one output, universe 0
  return b;
}
const addressTowards = (peer) => { const all = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4'); return (all.find((i) => i.address.split('.').slice(0, 3).join() === peer.split('.').slice(0, 3).join()) ?? all.find((i) => !i.internal) ?? all[0]).address; };

export function watch({ channel, port = PORT, onValue }) {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  socket.on('message', (p, from) => {
    if (p.length >= 10 && p.subarray(0, 8).equals(ID) && p.readUInt16LE(8) === POLL) return void socket.send(reply(addressTowards(from.address)), from.port, from.address);
    const dmx = readDmx(p);
    if (dmx?.universe === 0 && dmx.values.length >= channel) onValue(dmx.values[channel - 1], from.address, dmx.values);
  });
  return new Promise((ok, no) => { socket.once('error', no); socket.bind(port, () => { socket.setBroadcast(true); ok(socket); }); });
}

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

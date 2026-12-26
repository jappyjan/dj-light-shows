// Art-Net: light data over the network. A Denon sends it when "Broadcast Art-Net" is on in its Engine Lighting preferences.
import dgram from 'node:dgram';
import os from 'node:os';

export const PORT = 6454;
const ID = Buffer.from('Art-Net\0', 'latin1'), POLL = 0x2000, REPLY = 0x2100, DMX = 0x5000;

/** The universe and its values, or null when the packet is something else or damaged. */
export function readDmx(p) {
  if (p.length < 18 || !p.subarray(0, 8).equals(ID) || p.readUInt16LE(8) !== DMX) return null;
  const size = p.readUInt16BE(16);
  if (size < 1 || size > 512 || p.length < 18 + size) return null;
  return { universe: p.readUInt16LE(14), values: p.subarray(18, 18 + size) };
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

/** Listens until the socket is closed. `onDmx` gets every good packet and who sent it, `onError` what goes wrong later on. */
export function listen({ port = PORT, share = true, onDmx, onPoll = () => {}, onError = () => {} }) {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: share });
  socket.on('message', (p, from) => {
    if (p.length >= 10 && p.subarray(0, 8).equals(ID) && p.readUInt16LE(8) === POLL) { onPoll(from.address); try { socket.send(reply(addressTowards(from.address)), from.port, from.address, (e) => { if (e) onError(e); }); } catch (e) { onError(e); } return; }
    const dmx = readDmx(p);
    if (dmx) onDmx(dmx, from.address);
  });
  return new Promise((ok, no) => { socket.once('error', no); socket.bind(port, () => { socket.setBroadcast(true); socket.off('error', no); socket.on('error', onError); ok(socket); }); });
}

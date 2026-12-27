// Art-Net: light data over the network. A Denon sends it when "Broadcast Art-Net" is on in its Engine Lighting preferences.
import dgram from 'node:dgram';
import { randomBytes } from 'node:crypto';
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

/**
 * Whether macOS keeps this program from hearing other devices: true, false, or null when that cannot be told.
 * Without the Local Network permission a socket opens as usual and simply hears nothing. Broadcasts even seem to go out. Only sending to a
 * single address fails, at once. So this sends one byte to a made-up address that nobody has. That is also what Apple suggests to make the
 * Mac ask for the permission (TN3179). Programs started in the Terminal are always allowed.
 */
export async function networkBlocked({ platform = process.platform, interfaces = os.networkInterfaces(), create = dgram.createSocket } = {}) {
  if (platform !== 'darwin') return null;
  const names = Object.entries(interfaces).filter(([name, all]) => /^en\d+$/.test(name) && all.some((i) => i.family === 'IPv4') && all.some((i) => i.family === 'IPv6' && i.address.startsWith('fe80:'))).map(([name]) => name);
  const results = await Promise.all(names.map((name) => new Promise((ok) => {
    const socket = create('udp6'), done = (e) => { try { socket.close(); } catch { /* closed already */ } ok(e?.code ?? 'sent'); };
    socket.once('error', done);
    socket.send(Buffer.alloc(1), 9, `fe80::${randomBytes(8).toString('hex').match(/.{4}/g).join(':')}%${name}`, done);
  })));
  return results.includes('sent') ? false : results.includes('EHOSTUNREACH') ? true : null;
}

/** Listens until the socket is closed. `onDmx` gets every good packet and who sent it, `onOther` who sent something that cannot be read as light data, `onError` what goes wrong later on. */
export function listen({ port = PORT, share = true, onDmx, onPoll = () => {}, onOther = () => {}, onError = () => {} }) {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: share });
  socket.on('message', (p, from) => {
    if (p.length >= 10 && p.subarray(0, 8).equals(ID) && p.readUInt16LE(8) === POLL) { onPoll(from.address); try { socket.send(reply(addressTowards(from.address)), from.port, from.address, (e) => { if (e) onError(e); }); } catch (e) { onError(e); } return; }
    const dmx = readDmx(p);
    if (dmx) onDmx(dmx, from.address); else onOther(from.address);
  });
  return new Promise((ok, no) => { socket.once('error', no); socket.bind(port, () => { socket.setBroadcast(true); socket.off('error', no); socket.on('error', onError); ok(socket); }); });
}

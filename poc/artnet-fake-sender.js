// node artnet-fake-sender.js    FAKE light data for trying artnet-viewer.js. Not a Denon, and it only sends to this Mac.
import dgram from 'node:dgram';

const TO = '127.0.0.1', PORT = 6454, socket = dgram.createSocket('udp4');
const header = (code, extra) => { const b = Buffer.alloc(10 + extra); b.write('Art-Net\0', 'latin1'); b.writeUInt16LE(code, 8); return b; };
const send = (b) => socket.send(b, PORT, TO, () => {}); // nobody listening is fine
const dmx = (universe, set) => {
  const b = header(0x5000, 8 + 512);
  b[11] = 14; b.writeUInt16LE(universe, 14); b.writeUInt16BE(512, 16);
  set((channel, value) => { b[17 + channel] = value; });
  send(b);
};

socket.on('message', (p) => { if (p.length > 10 && p.readUInt16LE(8) === 0x2100) console.log('The viewer answered the ArtPoll.'); });
socket.on('error', () => {});
const poll = header(0x2000, 4); poll[11] = 14;
send(poll);

const start = performance.now();
setInterval(() => {
  const t = (performance.now() - start) / 1000, beat = Math.floor(t * 2), wave = (x) => Math.round(127.5 + 127.5 * Math.sin(x));
  dmx(0, (put) => {
    for (let light = 0; light < 8; light++) { // eight made-up lights of 4 channels: level, red, green, blue
      const at = 1 + light * 4;
      put(at, beat % 8 === light ? 255 : 40); put(at + 1, 255); put(at + 2, 0); put(at + 3, 120);
    }
    put(101, wave(t)); put(102, 255 - wave(t)); // slow fades
    put(496, beat % 4 < 2 ? 255 : 0); // on and off, like the UV lamp in plans/uv.json
    put(512, 1);
  });
  dmx(1, (put) => { for (let c = 1; c <= 64; c++) put(c, wave(t * 2 - c / 5)); });
}, 25);
console.log(`FAKE sender: made-up data for Art-Net universes 0 and 1, only to this Mac (${TO}). Ctrl+C to stop.`);

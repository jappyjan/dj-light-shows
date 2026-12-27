// node artnet-viewer.js [--no-open]    shows the 512 channels of a DMX universe live in the browser
// Only receives. "Broadcast Art-Net" must be on in the Denon's Engine Lighting preferences.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { listen, networkBlocked } from './src/artnet.js';

const PAGE = path.join(import.meta.dirname, 'artnet-viewer.html'), WINDOW = 2000; // ms over which packets are counted

export async function startViewer({ artnetPort = 6454, webPort = 6480, lostAfter = 3000 } = {}) {
  const sources = new Map(), pages = new Set();
  let socket, port = 'opening', problem = '', poll = null, other = null, blocked = null, retry, closed = false;

  const onDmx = ({ universe, values }, from) => {
    const now = performance.now(), key = `${universe} ${from}`, s = sources.get(key) ?? { key, universe, from, packets: 0, times: [] };
    s.values = Buffer.from(values.subarray(0, 512)); s.packets++; s.times.push(now); // a copy: the packet is gone afterwards
    while (s.times[0] < now - WINDOW) s.times.shift();
    sources.set(key, s);
  };
  // Not shared: another listener on this Mac could otherwise take the data without anyone noticing.
  const open = async () => {
    try {
      const opened = await listen({ port: artnetPort, share: false, onDmx, onPoll: (from) => { poll = from; }, onOther: (from) => { other = { from, packets: (other?.packets ?? 0) + 1 }; }, onError: (e) => { problem = e.message; } });
      if (closed) return void opened.close();
      socket = opened; port = 'open'; problem = '';
    } catch (e) {
      port = e.code === 'EADDRINUSE' ? 'busy' : 'failed'; problem = e.message;
      if (!closed) retry = setTimeout(open, 2000);
    }
  };
  const state = () => {
    const now = performance.now();
    return {
      port, problem, poll, other, blocked, artnetPort,
      addresses: Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address),
      sources: [...sources.values()].sort((a, b) => a.universe - b.universe || a.from.localeCompare(b.from)).map(({ times, values, ...s }) => {
        const live = now - times.at(-1) < lostAfter;
        return { ...s, live, age: Math.round(now - times.at(-1)), perSecond: live ? Math.round(times.filter((t) => t > now - WINDOW).length / (WINDOW / 1000)) : 0, values: values.toString('base64') };
      }),
    };
  };

  const web = http.createServer((req, res) => {
    if (req.url === '/live') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      pages.add(res); res.on('close', () => pages.delete(res));
    } else if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(fs.readFileSync(PAGE));
    } else res.writeHead(404).end();
  });
  const serve = (p) => new Promise((ok, no) => { web.once('error', no); web.listen(p, '127.0.0.1', () => { web.off('error', no); ok(); }); });
  await serve(webPort).catch((e) => { if (e.code !== 'EADDRINUSE') throw e; return serve(0); });
  await open();
  const ask = async () => { blocked = await networkBlocked().catch(() => null); }, asking = setInterval(ask, 2000);
  await ask();
  const timer = setInterval(() => {
    if (!pages.size) return;
    const message = `data: ${JSON.stringify(state())}\n\n`;
    for (const page of pages) if (!page.writableNeedDrain) page.write(message);
  }, 40);

  return {
    state, url: `http://127.0.0.1:${web.address().port}/`, artnetPort: () => socket?.address().port,
    close() { closed = true; clearInterval(timer); clearInterval(asking); clearTimeout(retry); socket?.close(); web.close(); web.closeAllConnections(); },
  };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const viewer = await startViewer();
  console.log(`Art-Net viewer: ${viewer.url}  (Ctrl+C to stop)`);
  if (!process.argv.includes('--no-open') && process.platform === 'darwin') execFile('open', [viewer.url], () => {});
  let last;
  setInterval(() => {
    const { port, problem, sources, blocked } = viewer.state(), live = sources.filter((s) => s.live);
    const now = port === 'busy' ? 'Another program on this Mac already uses the Art-Net port (UDP 6454). Quit it; the viewer keeps trying.'
      : port !== 'open' ? `Cannot listen for Art-Net: ${problem}`
        : live.length ? `Receiving ${live.map((s) => `Art-Net universe ${s.universe} from ${s.from}`).join(', ')}`
          : blocked ? 'macOS blocks the local network for this program'
            : sources.length ? 'Signal lost' : 'Waiting for light data...';
    if (now !== last) console.log(last = now);
  }, 500);
}

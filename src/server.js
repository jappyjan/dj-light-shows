// Local web page: live state out over server-sent events, button presses in over POST.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const page = path.join(import.meta.dirname, '..', 'public', 'index.html');

export function createServer({ snapshot, info, onAction, onLastClientGone }) {
  const clients = new Set();
  const server = http.createServer((req, res) => {
    // Only this Mac's own page may talk to us: blocks other sites and DNS rebinding.
    const host = `127.0.0.1:${server.address().port}`;
    const local = [host, host.replace('127.0.0.1', 'localhost')];
    if (!local.includes(req.headers.host) || (req.headers.origin && !local.includes(req.headers.origin.replace('http://', '')))) {
      return res.writeHead(403).end();
    }
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return fs.createReadStream(page).pipe(res);
    }
    if (req.method === 'GET' && req.url === '/info') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(info));
    }
    if (req.method === 'GET' && req.url === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      clients.add(res);
      res.on('close', () => {
        clients.delete(res);
        if (clients.size === 0) onLastClientGone();
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/action') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1000) req.destroy();
      });
      req.on('end', () => {
        try {
          onAction(JSON.parse(body));
          res.writeHead(204).end();
        } catch (error) {
          res.writeHead(400, { 'content-type': 'text/plain' }).end(error.message);
        }
      });
      return;
    }
    res.writeHead(404).end();
  });
  const timer = setInterval(() => {
    if (clients.size === 0) return;
    const data = `data: ${JSON.stringify(snapshot())}\n\n`;
    for (const client of clients) if (!client.writableNeedDrain) client.write(data);
  }, 40);
  return {
    server,
    stop() {
      clearInterval(timer);
      for (const client of clients) client.end();
      server.close();
      server.closeAllConnections();
    },
  };
}

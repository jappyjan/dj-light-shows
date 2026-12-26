import path from 'node:path';
import { execFile } from 'node:child_process';
import { usb } from 'usb';
import { startApp } from './app.js';
import { DenonSimulator } from './simulator.js';
import { log } from './log.js';

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT ?? 4460);
const ports = { app: 51437, simulator: 51438 };

let app;
let simulator;
let stopping = false;
async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(code), 3000).unref();
  await app?.stop().catch((error) => log('app', error.message));
  await simulator?.stop().catch(() => {});
  process.exit(code);
}
// SIGHUP is what closing the Terminal window sends.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void shutdown(0));
process.on('uncaughtException', (error) => {
  log('app', `crashed: ${error.stack}`);
  void shutdown(1);
});

try {
  app = await startApp({
    usb,
    port,
    demo,
    rigFile: path.join(import.meta.dirname, '..', 'rig.json'),
    loopback: demo ? { port: ports.app, destinationPort: ports.simulator, broadcastAddress: '127.0.0.1' } : undefined,
  });
  if (demo) {
    simulator = new DenonSimulator({ port: ports.simulator, destinationPort: ports.app });
    await simulator.start();
  }
  log('app', `${demo ? 'Demo' : 'Dad Lights'} running at ${app.url}  (Ctrl+C to stop)`);
  if (process.stdout.isTTY) execFile('open', [app.url]);
} catch (error) {
  log('app', error.code === 'EADDRINUSE' ? `Already running, or port ${port} is taken. Close the other window first.` : `could not start: ${error.stack}`);
  void shutdown(1);
}

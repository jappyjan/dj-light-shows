// node share/package.js [out]    puts the viewer in a zip for somebody without Node. Works on Apple and Intel Macs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname, poc = path.dirname(here), NODE = 'v24.24.0', site = `https://nodejs.org/dist/${NODE}`;
const out = path.resolve(process.argv[2] ?? path.join(poc, 'out')), work = fs.mkdtempSync(path.join(os.tmpdir(), 'artnet-viewer-')), run = (...a) => execFileSync(a[0], a.slice(1), { stdio: 'inherit' });
const get = async (name) => { const r = await fetch(`${site}/${name}`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
try {
  const sums = (await get('SHASUMS256.txt')).toString();
  const nodes = await Promise.all(['arm64', 'x64'].map(async (cpu) => {
    const name = `node-${NODE}-darwin-${cpu}.tar.xz`, data = await get(name);
    if (!sums.includes(`${createHash('sha256').update(data).digest('hex')}  ${name}`)) throw new Error(`${name} is damaged`);
    fs.writeFileSync(path.join(work, name), data); run('tar', 'xf', path.join(work, name), '-C', work);
    return path.join(work, name.replace('.tar.xz', ''));
  }));
  const folder = path.join(work, 'Art-Net Viewer'), files = path.join(folder, 'files');
  fs.mkdirSync(path.join(files, 'src'), { recursive: true });
  run('lipo', '-create', ...nodes.map((n) => path.join(n, 'bin/node')), '-output', path.join(files, 'node'));
  fs.copyFileSync(path.join(nodes[0], 'LICENSE'), path.join(files, 'node-license.txt'));
  for (const f of ['artnet-viewer.js', 'artnet-viewer.html', 'src/artnet.js']) fs.copyFileSync(path.join(poc, f), path.join(files, f));
  fs.writeFileSync(path.join(files, 'package.json'), '{ "type": "module" }\n');
  fs.copyFileSync(path.join(here, 'LIESMICH.txt'), path.join(folder, 'LIESMICH.txt'));
  fs.copyFileSync(path.join(here, 'viewer.command'), path.join(folder, 'Art-Net Viewer.command')); fs.chmodSync(path.join(folder, 'Art-Net Viewer.command'), 0o755);
  fs.mkdirSync(out, { recursive: true });
  const zip = path.join(out, 'Art-Net-Viewer-mac.zip'); fs.rmSync(zip, { force: true });
  run('ditto', '-c', '-k', '--keepParent', folder, zip); console.log(zip);
} finally { fs.rmSync(work, { recursive: true, force: true }); }

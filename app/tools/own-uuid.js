// node tools/own-uuid.js <app>...    gives packaged apps a build ID of their own, and signs them again for this Mac
// Every app made with the same Electron has the same ID in its main program. macOS uses that ID for the Local Network permission, and Apple
// says the permission goes wrong when apps share one (TN3179).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FAT = 0xcafebabe, MACHO_64 = 0xfeedfacf, LC_UUID = 0x1b;

/** The program with a new ID in every architecture. The same seed gives the same IDs. */
export function withUuid(program, seed) {
  const b = Buffer.from(program), parts = b.readUInt32BE(0) === FAT ? Array.from({ length: b.readUInt32BE(4) }, (_, i) => b.readUInt32BE(16 + i * 20)) : [0];
  for (const at of parts) {
    if (b.readUInt32LE(at) !== MACHO_64) throw new Error('This is not a Mac program');
    let p = at + 32, found = false;
    for (let left = b.readUInt32LE(at + 16); left > 0; left--) {
      if (b.readUInt32LE(p) === LC_UUID) {
        const id = createHash('sha256').update(`${seed} ${b.readUInt32LE(at + 4)}`).digest().subarray(0, 16);
        id[6] = (id[6] & 0x0f) | 0x50; id[8] = (id[8] & 0x3f) | 0x80;
        id.copy(b, p + 8); found = true;
      }
      p += b.readUInt32LE(p + 4);
    }
    if (!found) throw new Error('This program has no ID');
  }
  return b;
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const apps = process.argv.slice(2);
  if (!apps.length) throw new Error('Which app?');
  for (const app of apps) {
    const info = (key) => execFileSync('plutil', ['-extract', key, 'raw', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim();
    const program = path.join(app, 'Contents/MacOS', info('CFBundleExecutable'));
    fs.writeFileSync(program, withUuid(fs.readFileSync(program), info('CFBundleIdentifier')));
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app]);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  }
}

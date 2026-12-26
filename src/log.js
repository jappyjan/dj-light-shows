// Console + file log. The file is what to send home when something fails on site.
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, '..', 'logs');
fs.mkdirSync(dir, { recursive: true });
export const logFile = path.join(dir, `session-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
export const recent = [];

export function log(area, message) {
  const line = `${new Date().toISOString().slice(11, 23)} [${area}] ${message}`;
  console.log(line);
  recent.push(line);
  if (recent.length > 60) recent.shift();
  try {
    fs.appendFileSync(logFile, line + '\n');
  } catch {
    // A full disk must never stop the lights.
  }
}

// Writes files into somebody's own folder without ever losing what was there. Used for every save and for going back to a backup.
//
// First everything that will change is copied into a backup on the Mac. Then every new file is written beside the old one and read back.
// Only when all of them are complete do they take the places of the old ones. If anything goes wrong, everything is put back. The backup
// folder says how far it got, so that a save that was cut off (stick pulled out, power gone) is put right when the project is opened again.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const hashOf = (data) => createHash('sha256').update(data).digest('hex');
const KEEP = 20, NEW = '.djlights-new';

/** A problem with a message for the person using the app, and a `code` for the window. */
export class SaveError extends Error { constructor(code, message, more = {}) { super(message); this.code = code; Object.assign(this, more); } }
/** What went wrong with a disk, in plain words. */
export function plainly(e, location) {
  if (e instanceof SaveError) return e;
  if (!fs.existsSync(location)) return new SaveError('missing', 'The location is not connected. Your work is kept. Connect it and save again');
  if (['EROFS', 'EACCES', 'EPERM'].includes(e.code)) return new SaveError('readonly', 'This location cannot be written to. Choose Save As, or unlock it');
  if (['ENOSPC', 'EDQUOT'].includes(e.code)) return new SaveError('full', 'There is not enough space here. Make room and save again');
  if (['EIO', 'ENOENT', 'ENXIO', 'ENODEV', 'EBUSY'].includes(e.code)) return new SaveError('disk', 'The location stopped answering. Your work is kept. Check it and save again');
  return e;
}

/**
 * Puts every save right that was cut off in a location, whichever project it was for. `home` is the folder with all backups. Has to run before
 * anything there is read or written: a save that is only taken back later would take newer work with it. Gives { path: hash it has now, or
 * null } for the files of saves that were complete, and null when no save was cut off.
 */
export function repairAll(home, location) {
  if (!fs.existsSync(home) || !fs.existsSync(location)) return null;
  let done = null;
  for (const key of fs.readdirSync(home)) {
    const dir = path.join(home, key);
    if (!fs.statSync(dir).isDirectory() || !fs.readdirSync(dir).some((id) => { const m = readJson(path.join(dir, id, 'backup.json')); return m?.state === 'writing' && m.location === location; })) continue;
    // What cannot be put right yet stays to be done, and is not in the way of other projects there.
    try { done = { ...done, ...backups(dir, location).repair() }; } catch (e) { if (e.code !== 'missing') throw e; }
  }
  return done;
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const writeJson = (file, value) => { fs.writeFileSync(`${file}.new`, JSON.stringify(value)); fs.renameSync(`${file}.new`, file); };
/** Writes a file and makes sure that it is really on the disk. */
function writeSafely(file, data, io) {
  const f = fs.openSync(file, 'w');
  try { (io.write ?? fs.writeFileSync)(f, data); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  if (!fs.readFileSync(file).equals(data)) throw new SaveError('disk', 'The disk did not keep what was written. Use another one');
}

/** The tag at the start of an MP3, and the sound after it. Only the tag of a song ever changes, so only that goes into the backup. */
export function splitTag(data) {
  if (data.toString('latin1', 0, 3) !== 'ID3' || data.length < 10) return 0;
  return Math.min(data.length, 10 + ((data[6] << 21) | (data[7] << 14) | (data[8] << 7) | data[9]));
}

/**
 * Everything about the backups of one project. `home` is their folder on the Mac, `location` the folder with the project in it.
 * `io` is only for tests: { write, step } to make a save fail at a chosen moment.
 */
export function backups(home, location, io = {}) {
  const dir = (id) => path.join(home, id), at = (n) => path.join(location, n), step = (name, file) => io.step?.(name, file);
  const manifest = (id) => readJson(path.join(dir(id), 'backup.json')), put = (id, m) => writeJson(path.join(dir(id), 'backup.json'), m);
  const ids = () => (fs.existsSync(home) ? fs.readdirSync(home).filter((n) => /^\d{8,}/.test(n)).sort() : []);
  /** The bytes a file had when the backup was made. `now` is needed for songs, where only the tag was kept. */
  const bytes = (id, f) => {
    const kept = fs.readFileSync(path.join(dir(id), f.copy));
    if (!f.tagOnly) return kept;
    const now = fs.readFileSync(at(f.path)), old = Buffer.concat([kept, now.subarray(splitTag(now))]);
    if (hashOf(old) !== f.hash) throw new SaveError('changed', `"${path.basename(f.path)}" is another file now, so its old tags cannot be put back`);
    return old;
  };

  /** Keeps what the files are like now. `files` are { path: new data, or null when it goes away }. */
  function keep(files, about) {
    const stamp = new Date().toISOString().replace(/\D/g, '');
    let id = stamp;
    for (let i = 1; fs.existsSync(dir(id)); i++) id = `${stamp}-${String(i).padStart(3, '0')}`;
    fs.mkdirSync(dir(id), { recursive: true });
    const list = Object.entries(files).map(([name, next], i) => {
      if (!fs.existsSync(at(name))) return { path: name, was: false, next: next && hashOf(next) };
      const data = fs.readFileSync(at(name)), cut = splitTag(data), tagOnly = !!next && /\.mp3$/i.test(name) && data.subarray(cut).equals(next.subarray(splitTag(next))), copy = `${i}.bin`;
      const part = tagOnly ? data.subarray(0, cut) : data;
      fs.writeFileSync(path.join(dir(id), copy), part);
      if (!fs.readFileSync(path.join(dir(id), copy)).equals(part)) throw new Error('The backup could not be made, so nothing was changed');
      return { path: name, was: true, hash: hashOf(data), copy, ...(tagOnly ? { tagOnly } : {}), next: next && hashOf(next) };
    });
    put(id, { version: 1, at: new Date().toISOString(), location, ...about, files: list, state: 'writing' });
    return id;
  }

  /** Puts everything back that an unfinished save has touched. */
  function rollBack(id) {
    const m = manifest(id), kept = m.files.filter((f) => f.was && f.next), ours = new Set(m.files.map((f) => f.path.split('/')[0]));
    // A stick that was pulled out can leave its folder behind, with nothing in it but what this save made there.
    const left = () => kept.length > 0 && !kept.some((f) => fs.existsSync(at(f.path))) && fs.readdirSync(location).every((n) => n.startsWith('.') || ours.has(n.replace(NEW, '')));
    const here = () => { if (!fs.existsSync(location) || left()) throw new SaveError('missing', 'The location is not connected. Connect it and open the project again'); };
    // Without the location everything looks as if it was gone already. Nothing is made there then, and the work stays to be done.
    here();
    for (const f of m.files) {
      fs.rmSync(`${at(f.path)}${NEW}`, { force: true });
      const there = fs.existsSync(at(f.path)), now = there ? hashOf(fs.readFileSync(at(f.path))) : null;
      // Neither the old nor the new file: half written, or from someone else. It is kept beside the backup, just in case.
      if (there && now !== f.next && now !== f.hash) fs.copyFileSync(at(f.path), path.join(dir(id), `found-${path.basename(f.path)}`));
      // A song that someone exchanged or took away since then has no old tag to get back. It is left alone.
      let old = null;
      if (f.was && now !== f.hash) { if (f.tagOnly && !there) continue; try { old = bytes(id, f); } catch (e) { if (e.code === 'changed') continue; throw e; } }
      if (old) { fs.mkdirSync(path.dirname(at(f.path)), { recursive: true }); writeSafely(`${at(f.path)}${NEW}`, old, {}); fs.renameSync(`${at(f.path)}${NEW}`, at(f.path)); }
      // Only what this save has made is taken away again.
      if (!f.was && there && now === f.next) fs.rmSync(at(f.path));
    }
    for (const d of m.folders ?? []) try { fs.rmdirSync(at(d)); } catch { /* not empty, or never made */ }
    here();
    put(id, { ...m, state: 'undone' });
  }

  return {
    /** All backups, newest first: { id, at, files, first, start }. `start`: there was no project before it. */
    list() { const all = ids(), done = all.map((id) => ({ id, m: manifest(id) })).filter((x) => x.m?.state === 'done'); return done.map(({ id, m }, i) => ({ id, at: m.at, why: m.why ?? 'save', files: m.files.length, first: i === 0, start: m.files.some((f) => !f.was && f.path.endsWith('SoundSwitchVenues.bin')) })).reverse(); },

    /** Writes and removes files. Either all of it happens, or none. */
    commit(files, gone = [], about = {}) {
      if (!fs.existsSync(location)) throw new SaveError('missing', 'The location is not connected. Your work is kept. Connect it and save again');
      const plan = { ...files, ...Object.fromEntries(gone.filter((n) => fs.existsSync(at(n))).map((n) => [n, null])) }, names = Object.keys(plan);
      if (!names.length) return null;
      const need = Object.values(files).reduce((n, d) => n + d.length, 0);
      let id = null;
      try {
        const { bavail, bsize } = fs.statfsSync(location);
        if (bavail * bsize < need + 1e6) throw new SaveError('full', 'There is not enough space here. Make room and save again');
        const folders = [...new Set(names.flatMap((n) => { const out = []; for (let d = path.dirname(n); d !== '.'; d = path.dirname(d)) out.push(d); return out; }))].filter((d) => !fs.existsSync(at(d))).sort((a, b) => b.length - a.length);
        id = keep(plan, { ...about, folders });
        for (const [n, data] of Object.entries(files)) { step('write', n); fs.mkdirSync(path.dirname(at(n)), { recursive: true }); writeSafely(`${at(n)}${NEW}`, data, io); }
        for (const n of names) { step('place', n); if (plan[n]) fs.renameSync(`${at(n)}${NEW}`, at(n)); else fs.rmSync(at(n)); }
        for (const [n, data] of Object.entries(files)) { step('check', n); if (!fs.readFileSync(at(n)).equals(data)) throw new SaveError('disk', 'The disk did not keep what was written. Use another one'); }
        put(id, { ...manifest(id), state: 'done' });
        // A folder of the app that has nothing left in it goes too.
        for (const n of names) if (!plan[n]) for (let d = path.dirname(n); d.includes('.djlights'); d = path.dirname(d)) try { fs.rmdirSync(at(d)); } catch { break; }
      } catch (e) {
        const plain = plainly(e, location);
        if (id) try { rollBack(id); } catch { plain.message += '. The save was cut off. The app puts that right when you save or open it again'; plain.cut = true; }
        throw plain;
      }
      this.tidy();
      return id;
    },

    /** Finishes or takes back a save that was cut off. Null when there was none, otherwise the files of the ones that were complete. */
    repair() {
      let found = null;
      for (const id of ids()) {
        const m = manifest(id);
        if (m?.state !== 'writing') continue;
        found ??= {};
        const ready = m.files.every((f) => { const there = fs.existsSync(at(f.path)); return f.next ? there && hashOf(fs.readFileSync(at(f.path))) === f.next : !there; });
        if (ready) { put(id, { ...m, state: 'done' }); for (const f of m.files) found[f.path] = f.next ?? null; } else rollBack(id);
      }
      return found;
    },

    /** Puts the files back as they were before the save `id`, also undoing every save after it. What is there now is backed up first. */
    restore(id) {
      const later = ids().filter((x) => x >= id && manifest(x)?.state === 'done'), files = {}, gone = [], seen = new Set();
      if (!later.includes(id)) throw new Error('This backup is not there any more');
      for (const x of later) for (const f of manifest(x).files) {
        if (seen.has(f.path)) continue;
        seen.add(f.path);
        if (f.was) { const data = bytes(x, f); if (!fs.existsSync(at(f.path)) || !fs.readFileSync(at(f.path)).equals(data)) files[f.path] = data; }
        // A song that this app copied here goes away again, but never one that was changed since.
        else if (fs.existsSync(at(f.path)) && (!/\.mp3$/i.test(f.path) || hashOf(fs.readFileSync(at(f.path))) === f.next)) gone.push(f.path);
      }
      return this.commit(files, gone, { why: 'restore' });
    },

    /** Keeps the first backup and the latest ones. What only an old one knows goes over to the first, so that it stays complete. */
    tidy() {
      const all = ids(), done = all.filter((id) => manifest(id)?.state === 'done');
      for (const id of all) if (manifest(id)?.state === 'undone') fs.rmSync(dir(id), { recursive: true, force: true });
      const [first, ...rest] = done;
      for (const id of rest.slice(0, Math.max(0, rest.length - KEEP))) {
        const a = manifest(first), known = new Set(a.files.map((f) => f.path));
        for (const f of manifest(id).files) if (!known.has(f.path)) { const copy = f.copy && `${id}-${f.copy}`; if (copy) fs.copyFileSync(path.join(dir(id), f.copy), path.join(dir(first), copy)); a.files.push({ ...f, ...(copy ? { copy } : {}) }); }
        put(first, a);
        fs.rmSync(dir(id), { recursive: true, force: true });
      }
    },
  };
}

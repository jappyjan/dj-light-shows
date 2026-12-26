// Writes files into somebody's own folder without ever losing what was there. Used for every save and for going back to a backup.
//
// First everything that will change is copied into a backup on the Mac. Then every new file is written beside the old one and read back.
// Only when all of them are complete do they take the places of the old ones. If anything goes wrong, everything is put back. The backup
// folder says how far it got, so that a save that was cut off (stick pulled out, power gone) is put right when the project is opened again.
// While a save runs there is a small file in the location with the number of that save. Two sticks can have the same name and one stick can
// come back under another, so this file, and not the path, says where something has to be put right.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const hashOf = (data) => createHash('sha256').update(data).digest('hex');
/** The name a file has until it is complete. It is short, because the real one can be as long as a disk allows. */
export const freshName = (n) => path.join(path.dirname(n), `${NEW}-${hashOf(path.basename(n)).slice(0, 12)}`);
const KEEP = 20, NEW = '.djlights-new', MARK = '.djlights-saving';

/** A problem with a message for the person using the app, and a `code` for the window. */
export class SaveError extends Error { constructor(code, message, more = {}) { super(message); this.code = code; Object.assign(this, more); } }
/** What went wrong with a disk, in plain words. */
export function plainly(e, location) {
  if (e instanceof SaveError) return e;
  if (!fs.existsSync(location)) return new SaveError('missing', 'The location is not connected. Your work is kept. Connect it and save again');
  if (['EROFS', 'EACCES', 'EPERM'].includes(e.code)) return new SaveError('readonly', 'This location cannot be written to. Choose Save As, or unlock it');
  if (['ENOSPC', 'EDQUOT'].includes(e.code)) return new SaveError('full', 'There is not enough space here. Make room and save again');
  if (e.code === 'ENAMETOOLONG') return new SaveError('name', 'A name is too long for this disk. Give the song or project a shorter one');
  if (['EIO', 'ENOENT', 'ENXIO', 'ENODEV', 'EBUSY'].includes(e.code)) return new SaveError('disk', 'The location stopped answering. Your work is kept. Check it and save again');
  return e;
}

/** What went wrong with any file, when it was the Mac that said so. Everything else has words of its own already. */
export function inWords(e) {
  if (!e.syscall) return e.message;
  if (e.code === 'ENOENT') return 'A file is not in its place any more. Check that everything is connected and try again';
  if (['EROFS', 'EACCES', 'EPERM'].includes(e.code)) return 'This place cannot be read or written to. Choose another one, or unlock it';
  if (['ENOSPC', 'EDQUOT'].includes(e.code)) return 'There is not enough space. Make room and try again';
  if (e.code === 'ENAMETOOLONG') return 'A name is too long for this disk. Give the song or project a shorter one';
  return 'The disk stopped answering. Check it and try again';
}

/** The number of the save that is going on in a location or was cut off there, or null. */
export const markOf = (location) => readJson(path.join(location, MARK))?.save ?? null;

/**
 * Puts a save right that was cut off in a location, whichever project it was for. `home` is the folder with all backups. Has to run before
 * anything there is read or written: a save that is only taken back later would take newer work with it. Gives null when there was none,
 * otherwise "done" (it was complete), "back" (everything is as before it), "left" (somebody changed the project since, so it stays as it is
 * and there is a backup from before), "locked" (nothing can be written there now) or "elsewhere" (another Mac has the backup, and nothing was saved
 * here since).
 */
export function repairAll(home, location) {
  const { save: mark, over } = readJson(path.join(location, MARK)) ?? {};
  if (!mark) return null;
  for (const key of fs.existsSync(home) ? fs.readdirSync(home) : []) {
    const dir = path.join(home, key);
    if (!fs.statSync(dir).isDirectory() || !fs.readdirSync(dir).some((id) => readJson(path.join(dir, id, 'backup.json'))?.save === mark)) continue;
    try { return backups(dir, location).repair(); } catch (e) { if (plainly(e, location).code === 'readonly') return 'locked'; throw e; }
  }
  return over?.length ? null : 'elsewhere';
}

const slashes = (n) => n.split(path.sep).join('/');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const writeJson = (file, value) => { writeSafely(`${file}.new`, Buffer.from(JSON.stringify(value)), {}); fs.renameSync(`${file}.new`, file); };
/** Makes sure that new names in a folder are really on the disk. Not every kind of disk can do that. */
const settle = (dir) => { try { const f = fs.openSync(dir, 'r'); try { fs.fsyncSync(f); } finally { fs.closeSync(f); } } catch { /* then it happens a little later */ } };
/** Writes a new file and makes sure that it is really on the disk. What has its name already goes away, and a link is never followed. */
function writeSafely(file, data, io) {
  fs.rmSync(file, { force: true });
  const f = fs.openSync(file, 'wx');
  try { (io.write ?? fs.writeFileSync)(f, data); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  if (!fs.readFileSync(file).equals(data)) throw new SaveError('disk', 'The disk did not keep what was written. Use another one');
}

/** Where the tag at the start of an MP3 ends and the sound begins. Only the tag of a song ever changes, so only that goes into the backup. */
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
  const mark = path.join(location, MARK), marked = () => readJson(mark)?.save ?? null, isSong = (n) => /\.mp3$/i.test(n);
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
      const data = fs.readFileSync(at(name)), cut = splitTag(data), tagOnly = !!next && isSong(name) && data.subarray(cut).equals(next.subarray(splitTag(next))), copy = `${i}.bin`;
      writeSafely(path.join(dir(id), copy), tagOnly ? data.subarray(0, cut) : data, {});
      return { path: name, was: true, hash: hashOf(data), copy, ...(tagOnly ? { tagOnly } : {}), next: next && hashOf(next) };
    });
    put(id, { version: 1, at: new Date().toISOString(), location, save: randomUUID(), ...about, files: list, state: 'writing' });
    settle(dir(id));
    return id;
  }

  /** What a file of the save `f` is now: "new", "old", "gone", or "other" when neither this save nor what was before it made it. */
  const stateOf = (f) => { if (!fs.existsSync(at(f.path))) return 'gone'; const h = hashOf(fs.readFileSync(at(f.path))); return h === f.next ? 'new' : f.was && h === f.hash ? 'old' : 'other'; };
  /** The location with this save in it. Without it nothing is touched, and the work stays to be done. */
  const here = (m) => { if (!fs.existsSync(location) || marked() !== m.save) throw new SaveError('missing', 'The location is not connected. Connect it and open the project again'); };
  /**
   * The save is through. When one from another Mac was cut off here before it, that one gets its sign back, together with the folders that were
   * written into since (`over`), so that the other Mac can still put right what nobody has touched.
   */
  const finish = (id, state) => {
    const m = { ...manifest(id), state }, older = readJson(mark)?.older;
    put(id, m);
    const note = (o) => ({ ...o, over: [...new Set([...(o.over ?? []), ...foldersOf(m)])], ...(o.older ? { older: note(o.older) } : {}) });
    if (older) writeJson(mark, state === 'done' ? note(older) : older); else fs.rmSync(mark, { force: true });
    settle(location);
  };
  const foldersOf = (m) => m.files.filter((f) => !isSong(f.path)).map((f) => slashes(path.dirname(f.path)));
  /** Nothing in the location may lead out of it. A stick can be prepared with links to other folders of the Mac. */
  const straight = (n) => { for (let d = path.dirname(n); d !== '.'; d = path.dirname(d)) if (fs.lstatSync(at(d), { throwIfNoEntry: false })?.isSymbolicLink()) throw new SaveError('link', `“${path.basename(d)}” is only a link to another place, so nothing was saved. Put the folder itself there`); };

  /** Puts everything back that an unfinished save has touched. A file that somebody else has changed since is left alone. */
  function rollBack(id) {
    const m = manifest(id), shared = readJson(mark)?.over?.length > 0;
    here(m);
    for (const f of m.files) {
      const now = stateOf(f), fresh = at(freshName(f.path));
      let old = null;
      // When another Mac saved here since, its shows can need this song. An ID or a song too many does no harm.
      if (shared && isSong(f.path) && now === 'new') { fs.rmSync(fresh, { force: true }); continue; }
      if (f.was && (now === 'new' || now === 'gone')) {
        if (!f.tagOnly) old = bytes(id, f);
        // Of a song only the tag was kept. When it was cut off between two names, its sound is only in the new file.
        else { const from = now === 'new' ? at(f.path) : fs.existsSync(fresh) && hashOf(fs.readFileSync(fresh)) === f.next ? fresh : null; if (from) { const d = fs.readFileSync(from); old = Buffer.concat([fs.readFileSync(path.join(dir(id), f.copy)), d.subarray(splitTag(d))]); } }
      }
      if (old) { const back = `${fresh}-b`; fs.mkdirSync(path.dirname(back), { recursive: true }); writeSafely(back, old, {}); fs.renameSync(back, at(f.path)); }
      fs.rmSync(fresh, { force: true });
      // Only what this save has made is taken away again.
      if (!f.was && now === 'new') fs.rmSync(at(f.path));
    }
    for (const d of m.folders ?? []) try { fs.rmdirSync(at(d)); } catch { /* not empty, or never made */ }
    here(m);
    finish(id, m.state === 'done' ? 'done' : 'undone');
  }

  return {
    /** All backups, newest first: { id, at, files, first, start }. `start`: there was no project before it. */
    list() { const all = ids(), done = all.map((id) => ({ id, m: manifest(id) })).filter((x) => x.m?.state === 'done'); return done.map(({ id, m }, i) => ({ id, at: m.at, why: m.why ?? 'save', files: m.files.length, first: i === 0, start: m.files.some((f) => !f.was && f.path.endsWith('SoundSwitchVenues.bin')) })).reverse(); },

    /** Writes and removes files. Either all of it happens, or none. */
    commit(files, gone = [], about = {}) {
      if (!fs.existsSync(location)) throw new SaveError('missing', 'The location is not connected. Your work is kept. Connect it and save again');
      const plan = { ...files, ...Object.fromEntries(gone.filter((n) => fs.existsSync(at(n))).map((n) => [n, null])) }, names = Object.keys(plan);
      if (!names.length) return null;
      if (names.some((n) => path.isAbsolute(n) || path.normalize(n).split(path.sep)[0] === '..')) throw new Error('A file would go outside the location, so nothing was saved');
      names.forEach(straight);
      const need = Object.values(files).reduce((n, d) => n + d.length, 0);
      let id = null, begun = false;
      try {
        const { bavail, bsize } = fs.statfsSync(location);
        if (bavail * bsize < need + 1e6) throw new SaveError('full', 'There is not enough space here. Make room and save again');
        const folders = [...new Set(names.flatMap((n) => { const out = []; for (let d = path.dirname(n); d !== '.'; d = path.dirname(d)) out.push(d); return out; }))].filter((d) => !fs.existsSync(at(d))).sort((a, b) => b.length - a.length);
        id = keep(plan, { ...about, folders });
        const m = manifest(id), was = new Map(m.files.map((f) => [f.path, f]));
        const { save: old, ...rest } = readJson(mark) ?? {};
        writeJson(mark, { save: m.save, what: 'DJ Light Shows is saving here', ...(old && old !== m.save ? { older: { save: old, ...rest } } : {}) }); begun = true; settle(location);
        for (const [n, data] of Object.entries(files)) { step('write', n); fs.mkdirSync(path.dirname(at(n)), { recursive: true }); writeSafely(at(freshName(n)), data, io); }
        for (const n of names) {
          step('place', n);
          // Writing can take a while on a slow stick, and another program can have saved meanwhile.
          const f = was.get(n), now = stateOf(f);
          if (now !== (f.was ? 'old' : 'gone') && now !== 'new') throw new SaveError('outside', 'This project was changed outside this app just now', { files: [path.basename(n)] });
          if (plan[n]) fs.renameSync(at(freshName(n)), at(n)); else fs.rmSync(at(n));
        }
        for (const [n, data] of Object.entries(files)) { step('check', n); if (!fs.readFileSync(at(n)).equals(data)) throw new SaveError('disk', 'The disk did not keep what was written. Use another one'); }
        for (const d of new Set(names.map((n) => path.dirname(at(n))))) settle(d);
        finish(id, 'done');
        // A folder of the app that has nothing left in it goes too.
        for (const n of names) if (!plan[n]) for (let d = path.dirname(n); d.includes('.djlights'); d = path.dirname(d)) try { fs.rmdirSync(at(d)); } catch { break; }
      } catch (e) {
        const plain = plainly(e, location);
        if (id && !begun) { put(id, { ...manifest(id), state: 'undone' }); try { fs.rmSync(`${mark}.new`, { force: true }); } catch { /* it was never made */ } }
        else if (id) try { rollBack(id); } catch { plain.message += '. The save was cut off. The app puts that right when you save or open it again'; plain.cut = true; }
        throw plain;
      }
      this.tidy();
      return id;
    },

    /** Finishes or takes back the save that was cut off in this location. See repairAll. */
    repair() {
      const { save, over = [] } = readJson(mark) ?? {}, id = save && ids().find((x) => manifest(x)?.save === save), m = id && manifest(id);
      if (!m) return null;
      // Whatever the backup says, the files count: this can be a copy of the stick from when it was half saved.
      const now = m.files.map((f) => [f, stateOf(f)]), kept = now.filter(([f]) => f.was && !isSong(f.path)), later = (f) => m.state !== 'writing' && isSong(f.path);
      const clean = () => { for (const f of m.files) fs.rmSync(at(freshName(f.path)), { force: true }); };
      if (m.state !== 'undone' && now.every(([f, x]) => later(f) || (f.next ? x === 'new' : x === 'gone'))) { clean(); finish(id, 'done'); return 'done'; }
      if (m.state === 'undone' && now.every(([f, x]) => later(f) || (f.was ? x === 'old' : x === 'gone'))) { clean(); finish(id, 'undone'); return 'back'; }
      // Somebody went on with the project as it was cut off, or took it away. Going back would throw that away.
      if (foldersOf(m).some((d) => over.includes(d)) || now.some(([f, x]) => x === 'other' && !isSong(f.path)) || (kept.length > 0 && kept.every(([f, x]) => x === 'gone' && !fs.existsSync(path.dirname(at(f.path)))))) {
        clean();
        finish(id, 'done');
        return 'left';
      }
      rollBack(id);
      return 'back';
    },
    /** Whether the save with this number was one of this project. */
    has: (save) => ids().some((id) => manifest(id)?.save === save),
    /** What this app wrote last into every file: { path: hash, or null when it took it away }. */
    wrote() { const out = {}; for (const id of ids()) { const m = manifest(id); if (m?.state === 'done') for (const f of m.files) out[f.path] = f.next || null; } return out; },

    /**
     * Puts the files back as they were before the save `id`, also undoing every save after it. What is there now is backed up first. A song that
     * was moved, exchanged or changed by another program since keeps the tag it has: `left` names those.
     */
    restore(id) {
      const later = ids().filter((x) => x >= id && manifest(x)?.state === 'done'), files = {}, gone = [], left = [], seen = new Set(), wrote = this.wrote();
      if (!later.includes(id)) throw new Error('This backup is not there any more');
      for (const x of later) for (const f of manifest(x).files) {
        if (seen.has(f.path)) continue;
        seen.add(f.path);
        if (f.was) { let data; try { data = bytes(x, f); if (f.tagOnly) { const now = hashOf(fs.readFileSync(at(f.path))); if (now !== f.hash && now !== wrote[f.path]) throw new SaveError('changed', 'Another program changed this song'); } } catch (e) { if (f.tagOnly && (e.code === 'changed' || e.code === 'ENOENT')) { left.push(path.basename(f.path)); continue; } throw e; } if (!fs.existsSync(at(f.path)) || !fs.readFileSync(at(f.path)).equals(data)) files[f.path] = data; }
        // A song that this app copied here goes away again, but never one that was changed since.
        else if (fs.existsSync(at(f.path)) && (!isSong(f.path) || hashOf(fs.readFileSync(at(f.path))) === f.next)) gone.push(f.path);
      }
      return { id: this.commit(files, gone, { why: 'restore' }), left };
    },

    /** Keeps the first backup and the latest ones. What only an old one knows goes over to the first, so that it stays complete. */
    tidy() {
      const all = ids(), done = all.filter((id) => manifest(id)?.state === 'done');
      for (const id of all) if (['undone', undefined].includes(manifest(id)?.state)) fs.rmSync(dir(id), { recursive: true, force: true });
      const [first, ...rest] = done;
      for (const id of rest.slice(0, Math.max(0, rest.length - KEEP))) {
        const a = manifest(first), known = new Map(a.files.map((f) => [f.path, f]));
        for (const f of manifest(id).files) if (known.has(f.path)) known.get(f.path).next = f.next; else { const copy = f.copy && `${id}-${f.copy}`; if (copy) fs.copyFileSync(path.join(dir(id), f.copy), path.join(dir(first), copy)); a.files.push({ ...f, ...(copy ? { copy } : {}) }); }
        put(first, a);
        fs.rmSync(dir(id), { recursive: true, force: true });
      }
    },
  };
}

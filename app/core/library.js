// All songs of a location in one list: what the song list of the project knows, what music files are really there, and what has a show.
// Works for lists with more than 100,000 songs, so everything that is slow happens once and is kept.
import fs from 'node:fs';
import path from 'node:path';
import { readTags } from './mp3.js';

const AUDIO = /\.(mp3|m4a|mp4|aac|flac|wav|aif|aiff|ogg)$/i, SKIP = /^(\.|\$|~)|^(System Volume Information|RECYCLER|node_modules)$|\.(ssproj|djlights|app)$/i;
const plain = (s) => s.normalize('NFC').toLowerCase(), slashes = (s) => s.replaceAll('\\', '/'), last = (s) => s.slice(s.lastIndexOf('/') + 1);

/** The tag at the start of a file, without reading the music. */
async function tagsOf(file) {
  const f = await fs.promises.open(file);
  try {
    const head = Buffer.alloc(10);
    if ((await f.read(head, 0, 10, 0)).bytesRead < 10 || head.toString('latin1', 0, 3) !== 'ID3') return { title: '', artist: '', id: null };
    const size = 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]), all = Buffer.alloc(Math.min(size, 32e6));
    await f.read(all, 0, all.length, 0);
    return readTags(all);
  } finally { await f.close(); }
}

/** The files an earlier scan found, to have something to show until the next one is through. */
export const remembered = (known) => Object.entries(known).map(([file, [, , tags]]) => ({ file, mp3: /\.mp3$/i.test(file), ...tags }));

/**
 * Finds the music files in a location: [{ file, title, artist, id, mp3 }], `file` counted from the location. `known` are results from before,
 * { file: [size, time, tags] }: a file that did not change is not read again. `stop()` may end it early.
 */
export async function scan(location, { known = {}, tell = () => {}, stop = () => false } = {}) {
  const found = [], next = {};
  async function walk(dir, rel) {
    let list;
    try { list = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (stop()) return;
      if (e.isSymbolicLink() || (e.isDirectory() ? SKIP.test(e.name) : e.name.startsWith('.'))) continue;
      const at = path.join(dir, e.name), name = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { await walk(at, name); continue; }
      if (!e.isFile() || !AUDIO.test(e.name)) continue;
      try {
        const { size, mtimeMs } = await fs.promises.stat(at), mp3 = /\.mp3$/i.test(e.name), old = known[name];
        const tags = old && old[0] === size && old[1] === mtimeMs ? old[2] : mp3 ? await tagsOf(at) : { title: '', artist: '', id: null };
        next[name] = [size, mtimeMs, tags];
        found.push({ file: name, mp3, ...tags });
      } catch { /* It went away while we looked, or cannot be read */ }
      if (found.length % 50 === 0) tell(found.length);
    }
  }
  await walk(location, '');
  return { files: found, known: next };
}

const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

export class Library {
  #entries = []; #files = []; #rows = []; #orders = new Map(); #base = new Map(); #there = new Map(); #location; #key = null;

  /** `songs` is the song list of the project, `guids` the shows in it. Patterns for songs without a show are not among them. */
  constructor({ songs = [], guids = new Set(), location = null }) { this.#location = location; this.guids = guids; this.#entries = this.#once(songs); this.#build(); }

  /** Entries with the same ID are one song. */
  #once(songs) {
    const seen = new Map(), out = [];
    songs.forEach((s, i) => {
      if (s.guid && seen.has(s.guid)) return;
      const e = { key: s.guid ?? `entry ${i}`, guid: s.guid, title: s.title || last(slashes(s.file)) || 'No name', artist: s.artist, bpm: s.beats[0]?.bpm ?? s.bpm, ms: s.ms, first: Math.max(1, Math.round((s.beats[0]?.first ?? 0) * 1000)), steady: s.beats.length < 2, path: s.file, from: { title: s.title, artist: s.artist, file: s.file } };
      if (s.guid) seen.set(s.guid, e);
      out.push(e);
    });
    return out;
  }

  /** The music files that were found. */
  setFiles(files) { this.#files = files; this.#build(); }

  /** Which entry a file belongs to: by its ID, by its whole path, by its path in the location, then by its name together with the title, or with the artist when there is no title. If two would fit, none is taken. */
  #build() {
    const entries = this.#entries, byId = new Map(entries.filter((e) => e.guid).map((e) => [e.guid, e])), names = new Set(this.#files.filter((f) => !f.id || !byId.has(f.id)).map((f) => plain(last(f.file)))), byName = new Map(), file = new Map(), rest = [];
    if (names.size) for (const e of entries) { const n = plain(last(slashes(e.path))); if (names.has(n)) byName.set(n, [...(byName.get(n) ?? []), e]); }
    const only = (list) => (list.length === 1 ? list[0] : null);
    for (const f of this.#files) {
      let e = f.id ? byId.get(f.id) : null;
      // A file can have an ID that this project does not know. Then it can only be meant by an entry that has none itself.
      if (!e && !this.guids.has(f.id)) {
        const all = (byName.get(plain(last(f.file))) ?? []).filter((x) => !f.id || !x.guid), full = plain(path.join(this.#location ?? '', f.file)), end = `/${plain(f.file)}`;
        for (const fits of [(x) => plain(slashes(x.path)) === full, (x) => plain(slashes(x.path)).endsWith(end) && f.file.includes('/'), (x) => (f.title && x.from.title ? plain(f.title) === plain(x.title) : (f.artist && plain(f.artist) === plain(x.artist)) || (!f.title && plain(last(f.file)).includes(plain(x.title)) && x.title.length > 2))]) {
          const hits = all.filter(fits);
          if (hits.length) { e = only(hits); break; }
        }
      }
      // An entry without an ID can take the one in the file.
      if (e && !file.has(e.key)) file.set(e.key, f); else if (!e || !e.guid || f.id !== e.guid) rest.push(f);
    }
    const seen = new Set();
    this.#rows = entries.map((e) => { const f = file.get(e.key); return this.#row({ ...e, id: f?.id ?? null, listed: true }, f); });
    for (const f of rest) {
      if (f.id && seen.has(f.id)) continue;
      if (f.id) seen.add(f.id);
      this.#rows.push(this.#row({ key: f.id ?? `file ${f.file}`, guid: f.id, title: f.title || last(f.file).replace(/\.[^.]+$/, ''), artist: f.artist, bpm: 0, ms: 0, first: 1, steady: true, listed: false }, f));
    }
    // A show whose song is nowhere to be found is still a show.
    const have = new Set(this.#rows.map((r) => r.guid));
    for (const g of this.guids) if (!have.has(g)) this.#rows.push(this.#row({ key: g, guid: g, title: 'Song without a name', artist: '', bpm: 0, ms: 0, first: 1, steady: true, listed: false }, null));
    this.#orders.clear(); this.#base.clear(); this.#key = null; this.#there.clear();
  }
  #row(s, f) { return { ...s, file: f?.file ?? null, mp3: f ? f.mp3 : /\.mp3$/i.test(s.path ?? '.mp3'), show: !!s.guid && this.guids.has(s.guid), text: plain(`${s.artist} ${s.title}`) }; }

  /** The rows together with what is not saved yet. `doc` has { songs: [{ guid, title, artist, bpm, ms, mp3, entry }], shows: [guid], removed: [guid], changed: [guid] }. */
  #with(doc) {
    const key = JSON.stringify(doc ?? {});
    if (key === this.#key) return this.#mixed;
    const shows = new Set(doc?.shows), removed = new Set((doc?.removed ?? []).filter((g) => !shows.has(g))), changed = new Set(doc?.changed), songs = new Map((doc?.songs ?? []).map((s) => [s.guid, s])), byEntry = new Map((doc?.songs ?? []).filter((s) => s.entry).map((s) => [JSON.stringify([s.entry.title, s.entry.artist, s.entry.file]), s])), used = new Set();
    const byFile = new Map((doc?.songs ?? []).filter((s) => s.mp3 && this.#location).map((s) => [plain(path.relative(this.#location, s.mp3)), s]));
    const touch = songs.size || shows.size || removed.size;
    const rows = !touch ? this.#rows : this.#rows.map((r) => {
      const s = songs.get(r.guid) ?? (!r.guid && byEntry.size && r.from ? byEntry.get(JSON.stringify([r.from.title, r.from.artist, r.from.file])) : null) ?? (r.file && !r.guid ? byFile.get(plain(r.file)) : null);
      // The song has its row already, so this is only its file.
      if (s && used.has(s.guid)) return r.guid ? r : null;
      const guid = s?.guid ?? r.guid;
      if (s) used.add(s.guid);
      const show = guid && (shows.has(guid) || (r.show && !removed.has(guid)));
      if (!s && show === r.show && !changed.has(guid)) return r;
      return { ...r, guid, ...(s ? { bpm: s.bpm || r.bpm, ms: s.ms || r.ms, own: s.mp3 ?? null } : {}), show: !!show, unsaved: changed.has(guid) };
    });
    const added = [...songs.values()].filter((s) => !used.has(s.guid)).map((s) => ({ key: s.guid, guid: s.guid, title: s.title, artist: s.artist, bpm: s.bpm ?? 0, ms: s.ms ?? 0, first: s.first ?? 1, steady: true, listed: false, file: null, own: s.mp3 ?? null, mp3: true, show: shows.has(s.guid), unsaved: true, text: plain(`${s.artist} ${s.title}`) }));
    this.#key = key; this.#mixed = added.length ? [...rows, ...added] : rows;
    this.#orders.clear();
    return this.#mixed;
  }
  #mixed = [];

  /** Puts rows in order. Sorting this many names is slow, so it happens once, and what is not saved yet is put in between. */
  #sorted(rows, sort) {
    if (this.#orders.has(sort)) return this.#orders.get(sort);
    let out;
    if (sort === 'show') {
      const mark = (r) => ({ show: 0, none: 1, 'mp3-only': 2, missing: 3 })[this.stateOf(r)], piles = [[], [], [], []];
      for (const r of this.#sorted(rows, 'title')) piles[mark(r)].push(r);
      out = piles.flat();
    } else {
      const by = { title: (a, b) => compare(a.title, b.title) || compare(a.artist, b.artist), artist: (a, b) => compare(a.artist, b.artist) || compare(a.title, b.title) }[sort];
      if (!this.#base.has(sort)) this.#base.set(sort, this.#rows.map((_, i) => i).sort((a, b) => by(this.#rows[a], this.#rows[b])));
      out = this.#base.get(sort).map((i) => rows[i]).filter(Boolean);
      for (const r of rows.slice(this.#rows.length)) { let lo = 0, hi = out.length; while (lo < hi) { const m = (lo + hi) >> 1; if (by(out[m], r) <= 0) lo = m + 1; else hi = m; } out.splice(lo, 0, r); }
    }
    this.#orders.set(sort, out);
    return out;
  }

  /** "show", "none", "missing" or "mp3-only". A show counts first, whether its song is there or not. */
  stateOf(r) { return r.show ? 'show' : !this.hasFile(r) ? 'missing' : r.mp3 ? 'none' : 'mp3-only'; }
  hasFile(r) { return !!(r.file || r.own || this.#there.get(r.path)); }
  /** The file of a song on this Mac, or null. Files outside the location are only looked for when a song is on the screen. */
  fileOf(r) {
    if (r.own) return r.own;
    if (r.file) return path.join(this.#location, r.file);
    if (!r.path?.startsWith('/')) return null;
    if (!this.#there.has(r.path)) this.#there.set(r.path, fs.existsSync(r.path));
    return this.#there.get(r.path) ? r.path : null;
  }

  /**
   * One screen of the list: { rows, total, counts }. `filter`: "here" (songs in this location and all with a show), "show", "none" (songs that
   * are here and have no show yet) or "all".
   */
  page({ text = '', filter = 'here', sort = 'title', from = 0, count = 60, doc = null } = {}) {
    const all = this.#with(doc), rows = this.#sorted(all, ['artist', 'show'].includes(sort) ? sort : 'title'), words = plain(text).split(/\s+/).filter(Boolean), fits = (r) => words.every((w) => r.text.includes(w));
    const counts = { here: 0, show: 0, none: 0, all: 0 }, out = [];
    let total = 0;
    for (const r of rows) {
      if (words.length && !fits(r)) continue;
      const here = !!(r.file || r.own), none = here && !r.show && r.mp3, on = { here: here || r.show, show: r.show, none, all: true };
      for (const k in counts) if (on[k]) counts[k]++;
      if (on[filter]) { if (total >= from && out.length < count) out.push(r); total++; }
    }
    return { rows: out.map((r) => this.#forWindow(r)), total, counts };
  }
  #forWindow(r) {
    const file = this.fileOf(r);
    return { key: r.key, guid: r.guid, id: r.id ?? null, title: r.title, artist: r.artist, bpm: r.bpm, ms: r.ms, first: r.first, steady: r.steady, listed: r.listed, entry: r.listed && !this.#listedId(r) ? r.from : null, state: this.stateOf(r), there: !!file, here: !!(r.file || r.own), unsaved: !!r.unsaved, saved: !!r.guid && this.guids.has(r.guid) };
  }
  #listedId(r) { return this.#entries.length && !r.key.startsWith('entry '); }
  /** The song of the list without an ID whose whole path is this file. */
  entryAt(file) {
    if (!this.#paths) { this.#paths = new Map(); for (const e of this.#entries) if (!e.guid) { const p = plain(slashes(e.path)); this.#paths.set(p, this.#paths.has(p) ? null : e); } }
    return this.#paths.get(plain(file)) ?? null;
  }
  #paths = null;
  /** One song by its key. */
  find(key, doc = null) { const r = this.#with(doc).find((x) => x && (x.key === key || x.guid === key)); return r ? { ...this.#forWindow(r), mp3: this.fileOf(r) } : null; }
}

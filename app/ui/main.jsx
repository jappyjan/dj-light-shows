// The window: which project is open, what was changed in it, and which screen is on.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { canUndo, follow } from '../core/changes.js';
import { problems } from '../core/lights.js';
import { alwaysOn, fitParts, isEmpty, starts } from '../core/looks.js';
import { defaultStage, fitStages, onStage } from '../core/stage.js';
import { tracksOf } from '../core/timeline.js';
import { namedTracks } from '../core/wired.js';
import { api, on } from './api.js';
import { forgetAudio, Player, readAudio } from './audio.js';
import { partsFrom } from './find.js';
import { Live } from './live.jsx';
import { Choice, Icon, newId, Sheet, TextField, useKey, useLatest, useTopSheet } from './parts.jsx';
import { useKnown } from './see.js';
import { Song } from './song.jsx';
import { Songs } from './songs.jsx';
import { Stage } from './stage.jsx';
import { Start } from './start.jsx';

const player = new Player();

/** What is not saved yet, for the list of songs. */
const overlayOf = (s) => s && { songs: s.doc.songs.map(({ guid, title, artist, bpm, ms, first, mp3, entry }) => ({ guid, title, artist, bpm, ms, first, mp3, entry })), shows: s.doc.shows.filter((x) => x.song && !isEmpty(x)).map((x) => x.song), removed: s.doc.removed, changed: s.doc.shows.filter((x) => x.song && !same(x, s.saved?.shows.find((y) => y.id === x.id))).map((x) => x.song) };
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** What the list of songs shows at first. */
const LIST = { text: '', filter: 'here', sort: 'title' };

function App() {
  const top = useTopSheet();
  // The project: { doc, clean, saved, about, past, future, merge }. `clean` is the version that is in the location, `saved` what was there last.
  const box = useRef(null), timer = useRef(0), [, draw] = useReducer((n) => n + 1, 0), put = useCallback((next) => { box.current = next; draw(); }, []), state = box.current, doc = state?.doc;
  const [screen, setScreen] = useState('songs'), [open, setOpen] = useState(null), [drafts, setDrafts] = useState({}), [stageId, setStageId] = useState(null), [message, setMessage] = useState(null), [question, setQuestion] = useState(null), [busy, setBusy] = useState(null), [picking, setPicking] = useState(null), [list, setList] = useState(LIST), [ready, setReady] = useState(false);
  const say = useCallback((text, kind = 'info') => setMessage({ text, kind, id: Math.random() }), []);
  // Problems stay until they are read. Everything else goes away by itself.
  useEffect(() => { if (!message || message.kind === 'bad') return; const id = setTimeout(() => setMessage(null), Math.max(6000, message.text.length * 90)); return () => clearTimeout(id); }, [message]);
  const attempt = useCallback(async (go) => { try { return await go(); } catch (e) { say(e.message, 'bad'); return null; } }, [say]);
  /** Asks something in a sheet. `buttons` are [[answer, name, kind]]. Closing the sheet answers null. */
  const ask = useCallback((q) => new Promise((ok) => setQuestion({ ...q, answer: (v) => { setQuestion(null); ok(v); } })), []);
  const dirty = !!state && state.doc !== state.clean;

  // What is on the screen is also in the app's own folder, so nothing is lost when the app or the Mac stops.
  const flush = useCallback(async () => { clearTimeout(timer.current); timer.current = 0; const s = box.current; if (s && s.kept !== s.doc) { s.kept = s.doc; await api.keep(s.doc, s.doc !== s.clean); } }, []);
  useEffect(() => { if (!state || state.kept === state.doc) return; clearTimeout(timer.current); timer.current = setTimeout(() => flush().catch((e) => say(`Your work could not be kept: ${e.message}`, 'bad')), 250); }, [doc, state?.clean, flush, say]);
  useEffect(() => { document.title = doc ? `${doc.name}${dirty ? ' (not saved)' : ''}` : 'DJ Light Shows'; }, [doc?.name, dirty]);

  /** Every change goes through here. Changes with the same `merge` name shortly after each other are undone together. */
  const change = useCallback((make, merge = null) => {
    const s = box.current, made = make(s.doc);
    if (made === s.doc) return 0;
    const { doc: next, lost, cut } = follow(made, s.doc, s.saved), together = merge && s.merge?.name === merge && Date.now() - s.merge.at < 1500;
    if (cut.length) say(`${cut.map((n) => `“${n}”`).join(', ')}: not connected any more, because looks turn that channel on. If it is still plugged in there, change that`, 'bad');
    else if (lost) say(`${lost} ${lost === 1 ? 'block' : 'blocks'} of this light went too. Undo brings all back`);
    put({ ...s, doc: next, past: together ? s.past : [...s.past.slice(-200), s.doc], future: [], merge: merge && { name: merge, at: Date.now() } });
    return lost;
  }, [put, say]);
  // A save lies between the versions sometimes, so what it wrote has to be put right by the next one.
  const undo = () => { const s = box.current; if (s?.past.length) put({ ...s, doc: follow(s.past.at(-1), s.doc, s.saved).doc, past: s.past.slice(0, -1), future: [s.doc, ...s.future], merge: null }); };
  const redo = () => { const s = box.current; if (s?.future.length) put({ ...s, doc: follow(s.future[0], s.doc, s.saved).doc, past: [...s.past, s.doc], future: s.future.slice(1), merge: null }); };

  const load = (r, to = 'songs') => {
    player.stop(); place.current = { top: 0, key: null };
    put({ doc: r.doc, kept: r.doc, clean: r.dirty ? null : r.doc, saved: r.saved, about: r.about, past: [], future: [], merge: null, agreed: '' });
    setOpen(null); setDrafts({}); setStageId(null); setPicking(null); setMessage(null); setScreen(r.doc.lights.length ? to : 'stage'); setList(LIST);
    const damaged = r.notes?.find((n) => /damaged/.test(n));
    if (r.notes?.length) say(r.notes.join('. '), damaged ? 'bad' : 'info');
  };
  // The last project opens again by itself.
  useEffect(() => { (async () => { const r = await attempt(async () => { const { reopen } = await api.start(); return reopen ? api.openRecent(reopen) : null; }); if (r) load(r); setReady(true); })(); }, []);

  // A project has a copy of the devices that somebody made for it. When one of them is another one now, there is something to save.
  const touched = useCallback((id) => { const s = box.current; if (s && Object.values(s.doc.devices ?? {}).some((x) => x.id === id || x.from?.id === id)) put({ ...s, clean: null, kept: null }); }, [put]);
  const known = useKnown(doc, touched), tracks = useMemo(() => (doc ? namedTracks(tracksOf(doc.lights), doc.wired, known.means) : []), [doc?.lights, doc?.wired, known.means]);
  /** Hazers, lasers and so on that will run, as one short line. */
  const runs = (d = box.current.doc) => [...new Set(d.shows.filter((s) => s.song).flatMap((s) => starts(s, tracks, box.current.about.cues)))];
  /** Things that are on without a block, as a sentence. */
  const always = () => { const all = alwaysOn(tracks); return all.length ? ` On by ${all.length === 1 ? 'itself' : 'themselves'} except where a block turns ${all.length === 1 ? 'it' : 'them'} off: ${all.join(', ')}.` : ''; };

  /** Writes into the location. Gives true when everything is saved. */
  const save = async ({ go = null } = {}) => {
    const s = box.current;
    if (!s || busy) return false;
    if (!go && s.about.saved && s.doc === s.clean) { say('Everything is saved already'); return true; }
    const risky = runs(), by = always(), key = risky.join() + by;
    if (key && key !== s.agreed && (await ask({ title: 'These will run', text: `${risky.length ? `${risky.join(', ')}. Only where you gave them a block.` : ''}${by}`.trim(), buttons: [[null, 'Cancel'], ['yes', 'Save', 'main']] })) !== 'yes') return false;
    s.agreed = key;
    await flush().catch(() => {});
    setBusy('Saving…');
    try {
      const olds = [...new Set(s.past.map((d) => d.lights))], known = olds.length ? await api.marked(s.doc, olds).catch(() => olds) : [], lightsOf = new Map(olds.map((l, i) => [l, known[i]]));
      let r;
      try { r = await (go ? go(s.doc) : api.save(s.doc)); } catch (e) {
        if (e.code !== 'outside') throw e;
        setBusy(null);
        const a = await ask({ title: 'Changed by another program', text: 'The project is not as it was when you opened it.', more: '“Use mine” keeps a backup of the other version. “Reload it” throws your changes away.', buttons: [[null, 'Cancel'], ['load', 'Reload it', 'bad'], ['mine', 'Use mine', 'main']] });
        if (a === 'load') { const again = await attempt(() => api.reload()); if (again) load(again); }
        if (a !== 'mine') return false;
        setBusy('Saving…'); r = await api.save(s.doc, { force: true });
      }
      if (!r) return false;
      // Songs are where they were saved to, also in what can be undone.
      const at = new Map(r.doc.songs.map((x) => [x.guid, x])), moved = (d) => ({ ...d, lights: lightsOf.get(d.lights) ?? d.lights, base: r.doc.base, name: r.doc.name, songs: d.songs.map((x) => (at.has(x.guid) ? { ...x, mp3: at.get(x.guid).mp3 } : x)) }), keep = canUndo(s.doc, s.saved, r.replaced);
      put({ ...box.current, doc: r.doc, kept: r.doc, clean: r.doc, saved: r.doc, about: r.about, agreed: key, merge: null, past: keep ? s.past.map(moved) : [], future: [] });
      if (r.lost?.length) say(`Saved. The file of ${r.lost.length === 1 ? `“${r.lost[0]}”` : `${r.lost.length} songs`} is missing`, 'bad'); else if (r.switches?.length) say(`Saved. ${r.switches.map((x) => `SoundSwitch’s switch “${x.name}” now turns on “${x.on}”`).join('. ')}`, 'bad'); else say(r.unchanged ? 'Everything is saved already' : 'Saved');
      return true;
    } catch (e) {
      if (e.code !== 'exists') { say(e.message, 'bad'); return false; }
      setBusy(null);
      const name = await ask({ title: 'This name is taken', text: e.message, field: 'Name', value: '', buttons: [[null, 'Cancel'], ['ok', 'Save', 'main']] });
      return name ? save({ go: (d) => api.saveAs(d, name, true) }) : false;
    } finally { setBusy(null); }
  };
  const saveAs = async () => { const name = await ask({ title: 'Save as', field: 'Name', value: doc.name, buttons: [[null, 'Cancel'], ['ok', 'Choose where…', 'main']] }); if (name) await save({ go: (d) => api.saveAs(d, name) }); };
  /** Before something else opens: what about unsaved changes? Gives false when the person wants to stay. */
  const settle = async () => {
    const s = box.current;
    if (!s) return true;
    if (s.doc !== s.clean) {
      const a = await ask({ title: 'Save your changes?', text: s.about.saved ? null : 'This project is not saved anywhere yet.', buttons: [[null, 'Cancel'], ['no', 'Don’t save', 'bad'], ['yes', 'Save', 'main']] });
      if (!a) return false;
      if (a === 'yes') return save();
      return (await attempt(async () => { await flush(); await api.discard(); return true; })) ?? false;
    }
    await flush().catch(() => {});
    return true;
  };
  const home = async () => { if (!(await settle())) return; player.stop(); setMessage(null); await attempt(() => api.close()); forgetAudio(); put(null); };

  // Opening
  const opened = async (go) => {
    let r = await attempt(go);
    if (r?.choose) { const { location, choose } = r, dir = await ask({ title: 'Which project?', list: choose.map((p) => [p.dir, p.name]) }); r = dir && await attempt(() => api.openProject(dir, location)); }
    if (r?.none) { const { location } = r, name = await ask({ title: 'No project here yet', text: 'Make a new one for this music?', field: 'Name', value: 'My lights', buttons: [[null, 'Cancel'], ['ok', 'New project here', 'main']] }); r = name && await attempt(() => api.create(name, location)); }
    if (r) load(r);
  };
  const openPlace = async () => { if (await settle()) await opened(() => api.open()); };
  const openRecent = async (id) => { if (await settle()) await opened(() => api.openRecent(id)); };
  const create = async () => { if (!(await settle())) return; const name = await ask({ title: 'New project', field: 'Name', value: 'My lights', buttons: [[null, 'Cancel'], ['ok', 'Start', 'main']] }); if (name) await opened(() => api.create(name)); };
  const exportCopy = async () => {
    setBusy('Copying…');
    const r = await attempt(() => api.export(box.current.doc));
    setBusy(null);
    if (r) { const a = await ask({ title: 'Your copy is ready', steps: ['Open the copy. Put everything in it on the stick.', state.about.saved ? 'Your music is not in the copy. It has to be on the stick already.' : 'Plug the stick into the Denon.', 'On the Denon: Engine Lighting on, “Override Scripted Tracks” off.', 'Load a song and press play.'], text: `${runs().length ? `Will run: ${runs().join(', ')}.` : ''}${always()}`.trim() || null, buttons: [['show', 'Show in Finder'], [null, 'Done', 'main']] }); if (a) attempt(() => api.reveal(r.out)); }
  };
  const restore = async () => {
    const all = await attempt(() => api.backups());
    if (!all) return;
    if (!all.length) return say(state.about.saved ? 'There is nothing older to go back to yet' : 'Save the project first');
    const minute = (b) => b.at.slice(0, 16), id = await ask({ title: 'Restore a backup', text: 'How it is now gets a backup too.', list: all.map((b) => [b.id, new Date(b.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...(all.filter((x) => minute(x) === minute(b)).length > 1 ? { second: '2-digit' } : {}) }), b.first ? 'Before the first save' : b.why === 'restore' ? 'Before restoring' : 'Before saving']) });
    if (!id || (dirty && (await ask({ title: 'Restore anyway?', text: 'Your unsaved changes will be gone.', buttons: [[null, 'Cancel'], ['yes', 'Restore', 'bad']] })) !== 'yes')) return;
    clearTimeout(timer.current); setBusy('Restoring…');
    const r = await attempt(() => api.restore(id));
    setBusy(null);
    if (r) { load(r); const n = r.left.length; if (n) say(`Restored. ${n === 1 ? `“${r.left[0]}” stays` : `${n} songs stay`} as ${n === 1 ? 'it is, because it was' : 'they are, because they were'} moved or changed since`, 'bad'); else if (!r.notes.length) say('Restored'); }
  };

  // Songs and shows
  const overlay = useMemo(() => overlayOf(state), [doc?.songs, doc?.shows, doc?.removed, state?.saved]);
  const go = (to) => { setMessage(null); if (to !== 'songs') player.stop(); setScreen(to); };
  const openSong = async (row) => {
    setMessage(null);
    const mine = doc.shows.find((s) => s.song && s.song === row.guid);
    if (!mine) {
      const r = await attempt(() => api.openShow(doc, row.guid));
      if (!r) return;
      setDrafts({ [row.guid]: r });
    }
    setOpen(row.guid); setScreen('songs');
  };
  // A SoundSwitch show that is only looked at depends on the lights, on where its song is, and on what an undo gave up again.
  const [scans, scanned] = useReducer((n) => n + 1, 0), draftOf = useRef(null), place = useRef({ top: 0, key: null });
  useEffect(() => on('library', (x) => { if (!x.scanning) scanned(); }), []);
  useEffect(() => {
    if (!open || doc?.shows.some((s) => s.song === open) || !(drafts[open] || doc?.back?.some((f) => f.guid === open))) return;
    const mine = draftOf.current = {};
    attempt(() => api.openShow(doc, open)).then((r) => { if (r && mine === draftOf.current) setDrafts({ [open]: r }); });
  }, [doc?.lights, doc?.back, doc?.shows, scans]);
  /** Makes a show for a song. `from` is another show that it starts with, `move`: that one gets the song instead of a copy. */
  const make = async (row, from = null, move = false) => {
    setMessage(null);
    if (from?.from && row.guid !== from.from.guid) return say('A SoundSwitch show only fits its own song', 'bad');
    if (row.state === 'show' && (await ask({ title: 'Replace its show?', text: `“${row.title}” has a show already.`, buttons: [[null, 'Cancel'], ['yes', 'Replace', 'main']] })) !== 'yes') return;
    const got = await attempt(async () => {
      let s = await api.song(row.key, overlayOf(box.current));
      if (s.needsFile) { const file = await api.attach(null); if (!file) return null; if (box.current.doc.songs.some((x) => x.guid === file.guid)) throw new Error('This MP3 is another song in the list already'); const { needsFile, ...known } = s; s = { ...file, ...known }; }
      if (from?.from) return { s, show: { ...from, song: s.guid } };
      setBusy('Listening to the song…');
      const known = s.listed && s.bpm > 0 ? { bpm: s.bpm, first: s.first } : null, audio = s.mp3 ? await readAudio(s.mp3) : null, found = audio ? await audio.listen(known) : null, beat = known ?? found?.beat ?? { bpm: 120, first: 1 }, ms = Math.round(s.ms || audio?.ms || 0), first = beat.first + (found?.shift ?? 0) * 60000 / beat.bpm;
      if (!ms) throw new Error('The length of this song is not known. Find its file first');
      const song = { ...s, bpm: beat.bpm, first: Math.max(1, Math.round(first)), ms, ...(known || found?.beat ? {} : { unclear: true }) }, last = (ms - song.first) * song.bpm / 60000;
      const parts = from?.parts?.length ? fitParts(from.parts, last) : partsFrom(found, last);
      return { s: song, show: from ? { ...structuredClone(from), ...(move ? {} : { id: newId(), name: song.title }), song: s.guid, parts, blocks: from.blocks.filter((b) => b.from < last).map((b) => ({ ...b, to: Math.min(b.to, last) })) } : { id: newId(), name: song.title, song: s.guid, parts, sure: found?.sure ?? false, blocks: [] } };
    });
    setBusy(null);
    if (!got) return;
    change((d) => ({ ...d, songs: [...d.songs.filter((x) => x.guid !== got.s.guid), got.s], shows: [...d.shows.filter((x) => x.song !== got.s.guid && x.id !== got.show.id), got.show] }));
    setPicking(null); setDrafts((d) => { const { [got.s.guid]: _, ...rest } = d; return rest; }); setOpen(got.s.guid); setScreen('songs');
  };
  const remove = async (row) => {
    if ((await ask({ title: 'Remove this show?', text: `“${row.title}” stays. A backup keeps the show.`, buttons: [[null, 'Cancel'], ['yes', 'Remove show', 'bad']] })) !== 'yes') return;
    change((d) => ({ ...d, shows: d.shows.filter((s) => s.song !== row.guid), removed: row.saved && !d.removed.includes(row.guid) ? [...d.removed, row.guid] : d.removed }));
    if (open === row.guid) setOpen(null);
    say('Show removed. Undo brings it back');
  };
  const addSongs = async (files = null) => {
    const chosen = files ?? await attempt(() => api.pickSongs());
    if (!chosen?.length) return;
    setBusy('Adding songs…');
    const r = await attempt(() => api.addFiles(chosen));
    setBusy(null);
    if (!r) return;
    const fresh = r.songs.filter((s) => !box.current.doc.songs.some((x) => x.guid === s.guid));
    if (fresh.length) change((d) => ({ ...d, songs: [...d.songs, ...fresh] }));
    if (r.wrong.length) say(r.wrong.length === 1 ? r.wrong[0] : `${r.wrong.length} files are not MP3s and were left out`, 'bad'); else if (!fresh.length) say(r.songs.length === 1 ? 'This song is in the list already' : 'These songs are in the list already'); else if (r.songs.length > 1) say(`${fresh.length} ${fresh.length === 1 ? 'song' : 'songs'} added`);
    setList({ ...LIST, text: r.songs.length === 1 ? r.songs[0].title : '' });
  };

  const onMenu = useLatest((what) => {
    const asking = !!document.querySelector('dialog[open]');
    if (what === 'close') { if (!asking) settle().then((ok) => ok && api.leave()); return; }
    if (asking || busy) return;
    if (what === 'open') openPlace(); else if (what === 'new') create();
    if (!box.current) return;
    ({ save: () => save(), saveAs, export: exportCopy, restore, reveal: () => (state.about.saved ? attempt(() => api.reveal()) : say('Save the project first')), undo, redo, songs: () => go('songs'), stage: () => go('stage'), live: () => go('live') })[what]?.();
  });
  useEffect(() => on('menu', onMenu), [onMenu]);
  useKey((e) => {
    if (!e.metaKey || e.altKey || e.ctrlKey) return;
    const what = { s: e.shiftKey ? 'saveAs' : 'save', z: e.shiftKey ? 'redo' : 'undo', n: 'new', o: 'open', 1: 'songs', 2: 'stage', 3: 'live' }[e.key.toLowerCase()];
    if (what) { e.preventDefault(); onMenu(what); }
  });

  // Until something is moved, a project without a stage has a simple room.
  const placed = useMemo(() => (doc ? onStage(doc.lights, doc.wired) : []), [doc?.lights, doc?.wired]), stages = useMemo(() => (!doc ? [] : doc.stages.length ? fitStages(doc.stages, placed) : [defaultStage(placed)]), [doc?.stages, placed]), stage = stages.find((s) => s?.id === stageId) ?? stages[0];
  const extras = <>
    {question && <Question {...question} />}
    {busy && !question && <Sheet title={busy} close={() => {}}><div className="working" /></Sheet>}
    {createPortal(<div className="toast-place" role="status">{message && <div key={message.id} className={`toast ${message.kind}`}><span>{message.text}</span><button className="icon" aria-label="Close" onClick={() => setMessage(null)}><Icon n="close" size={18} /></button></div>}</div>, top ?? document.body)}
  </>;
  if (!doc) return <>{ready && <Start {...{ openPlace, create, openRecent }} />}{extras}</>;

  const wrong = problems(doc.lights).length > 0, show = open && (doc.shows.find((s) => s.song === open) ?? drafts[open]?.show), song = show && (doc.songs.find((s) => s.guid === open) ?? drafts[open]?.song);
  const common = { doc, placed, known, all: tracks, change, attempt, say, ask, player, about: state.about, stages, stage, setStageId, go };
  return <div className="shell">
    <header>
      <div className="place"><button className="icon" aria-label="All projects" title="All projects" onClick={home}><Icon n="back" /></button><span><b>{doc.name}</b><small title={state.about.location ?? undefined}>{state.about.location?.split('/').pop() ?? 'Not saved yet'}</small></span></div>
      <nav aria-label="Main"><Choice label="Screen" value={screen} onChange={(v) => { if (v === 'songs' && screen === 'songs') setOpen(null); go(v); }} list={[['songs', 'Songs'], ['stage', <>Stage{wrong && <i className="dot" title="Something is not right yet" />}</>], ['live', 'Live']]} /></nav>
      <div className="doing"><span className={`saved${dirty ? ' not' : ''}`} role="status">{dirty ? 'Unsaved changes' : 'Saved'}</span><button className="icon" aria-label="Undo" title="Undo" disabled={!state.past.length} onClick={undo}><Icon n="undo" /></button><button className="icon" aria-label="Redo" title="Redo" disabled={!state.future.length} onClick={redo}><Icon n="redo" /></button><button className="main" disabled={!dirty && state.about.saved} onClick={() => save()}>Save</button>
        <button className="icon" aria-label="More" title="More" popoverTarget="more"><Icon n="more" /></button>
        <div id="more" popover="auto" className="menu" onClick={(e) => e.currentTarget.hidePopover()}><button onClick={saveAs}>Save as…</button><button onClick={exportCopy}>Export a copy…</button><button onClick={restore}>Restore a backup…</button>{state.about.saved && <button onClick={() => attempt(() => api.reveal())}>Show in Finder</button>}</div></div>
    </header>
    <main>
      {screen === 'songs' && (show && song ? <Song key={show.id} {...{ ...common, show, song, inFile: !!state.saved?.shows.some((s) => s.id === show.id), back: () => { setMessage(null); player.stop(); setOpen(null); }, commit: () => { if (box.current.doc.shows.some((s) => s.song === open)) return (d) => d; const draft = drafts[open]; return (d) => ({ ...d, songs: d.songs.some((s) => s.guid === open) ? d.songs : [...d.songs, draft.song], shows: [...d.shows, draft.show], removed: d.removed.filter((g) => g !== open) }); } }} />
        : <Songs {...{ ...common, quiet: () => setMessage(null), place, overlay, list, setList, openSong, make, remove, addSongs, picking, setPicking }} />)}
      {screen === 'stage' && <Stage key={stage.id} {...common} />}
      {screen === 'live' && <Live {...common} />}
    </main>
    {extras}
  </div>;
}

/** One question at a time: a text, a name to type, or a list to choose from. */
function Question({ title, text, more, field, value, list, steps, buttons = [[null, 'Cancel']], answer }) {
  const [typed, setTyped] = useState(value ?? ''), sheet = <>
    {text && <p>{text}</p>}
    {steps && <ol className="steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>}
    {field && <TextField label={field} value={typed} onChange={setTyped} autoFocus onFocus={(e) => e.target.select()} />}
    {list && <ul className="choose">{list.map(([v, name, under]) => <li key={v}><button type="button" onClick={() => answer(v)}><b>{name}</b>{under && <small>{under}</small>}</button></li>)}</ul>}
    {more && <p className="soft">{more}</p>}
    <div className="foot">{buttons.map(([v, name, kind]) => <button key={name} type={kind === 'main' && field ? 'submit' : 'button'} autoFocus={kind === 'main' && !field} className={kind} disabled={!!field && kind === 'main' && !typed.trim()} onClick={kind === 'main' && field ? undefined : () => answer(v)}>{name}</button>)}</div></>;
  return <Sheet title={title} close={() => answer(null)}>{field ? <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) answer(typed.trim()); }}>{sheet}</form> : sheet}</Sheet>;
}

createRoot(document.getElementById('app')).render(<App />);

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { timing } from '../core/original.js';
import { commonTracks, tracksOf } from '../core/timeline.js';
import { problems } from '../core/lights.js';
import { Player, readAudio } from './audio.js';
import { Export } from './export.jsx';
import { Lights } from './lights.jsx';
import { Shows } from './shows.jsx';
import { Songs } from './songs.jsx';
import { Start } from './start.jsx';

const player = new Player();
/** Blocks whose light or channel is gone go with it. */
function fit(doc) {
  const own = tracksOf(doc.lights), usable = new Set([...commonTracks(own, { main: true, cues: true }), ...own].map((t) => t.id));
  let lost = 0;
  const shows = doc.shows.map((s) => { const blocks = s.blocks.filter((b) => usable.has(b.track)); lost += s.blocks.length - blocks.length; return blocks.length === s.blocks.length ? s : { ...s, blocks }; });
  return lost ? { doc: { ...doc, shows }, lost } : { doc, lost };
}

function App() {
  const [state, setState] = useState(null); // { doc, base, past, future, merge }
  const [tab, setTab] = useState('lights'), [message, setMessage] = useState(null), [songId, setSongId] = useState(null), [showId, setShowId] = useState(null);
  const doc = state?.doc;
  const say = useCallback((text, kind = 'info') => setMessage({ text, kind, id: Math.random() }), []);
  // Problems stay until they are read. Everything else goes away by itself.
  useEffect(() => { if (!message || message.kind === 'bad') return; const id = setTimeout(() => setMessage(null), 7000); return () => clearTimeout(id); }, [message]);
  const attempt = useCallback(async (go) => { try { return await go(); } catch (e) { say(e.message, 'bad'); return null; } }, [say]);

  /** Every change goes through here. Changes with the same `merge` name shortly after each other are undone together. */
  const change = useCallback((make, merge = null) => setState((s) => {
    const next = fit(make(s.doc));
    if (next.doc === s.doc) return s;
    if (next.lost) queueMicrotask(() => say(`${next.lost} ${next.lost === 1 ? 'block' : 'blocks'} of this light ${next.lost === 1 ? 'was' : 'were'} removed from your shows. Undo brings everything back`));
    const together = merge && s.merge?.name === merge && Date.now() - s.merge.at < 1500;
    return { ...s, doc: next.doc, past: together ? s.past : [...s.past.slice(-200), s.doc], future: [], merge: merge && { name: merge, at: Date.now() } };
  }), [say]);
  const undo = useCallback(() => setState((s) => (s?.past.length ? { ...s, doc: s.past.at(-1), past: s.past.slice(0, -1), future: [s.doc, ...s.future], merge: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s?.future.length ? { ...s, doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), merge: null } : s)), []);

  // What is on the screen is also in the app's own folder. Nothing has to be saved by hand.
  const saved = useRef(null);
  useEffect(() => {
    if (!doc || saved.current === doc) return;
    const id = setTimeout(() => { saved.current = doc; window.api.save(doc).catch((e) => say(`Your work could not be saved: ${e.message}`, 'bad')); }, 250);
    return () => clearTimeout(id);
  }, [doc, say]);
  useEffect(() => { document.title = doc ? `${doc.name} – DJ Light Shows` : 'DJ Light Shows'; }, [doc?.name]);

  const begin = async (go) => {
    const r = await attempt(go);
    if (!r) return;
    saved.current = r.doc;
    setState({ doc: r.doc, base: r.base, past: [], future: [], merge: null });
    setTab('lights'); setSongId(r.doc.songs[0]?.guid ?? null); setShowId(r.doc.shows[0]?.id ?? null);
    setMessage(r.note ? { text: r.note, kind: 'info', id: 0 } : null);
  };
  const leave = async () => { player.stop(); if (saved.current !== doc && !(await attempt(async () => { await window.api.save(doc); return true; }))) return; setState(null); setMessage(null); };

  // The song that belongs to the open screen, for playing and for its picture.
  const show = doc?.shows.find((s) => s.id === showId) ?? doc?.shows[0], listed = doc?.songs.find((s) => s.guid === (tab === 'shows' ? show?.song : songId)) ?? (tab === 'songs' ? doc?.songs[0] : null) ?? null;
  // A show that SoundSwitch made comes with its own tempo and length.
  const [originals, setOriginals] = useState({}), hash = tab === 'shows' ? show?.from?.hash : undefined, original = hash ? originals[hash] : null;
  useEffect(() => { if (hash && !originals[hash]) attempt(() => window.api.original(hash)).then((o) => o && setOriginals((all) => ({ ...all, [hash]: { ...o, ...timing(o.show) } }))); }, [hash, originals, attempt]);
  const song = useMemo(() => (listed && original ? { ...listed, first: original.first, bpm: original.bpm, ms: Math.max(listed.ms, original.end) } : listed), [listed, original]);
  const file = song?.mp3 ?? null, [audio, setAudio] = useState({ file: null });
  useEffect(() => {
    if (!file) return;
    let current = true;
    readAudio(file).then((data) => current && setAudio({ file, data }), (e) => { if (current) { setAudio({ file, failed: true }); say(e.message, 'bad'); } });
    return () => { current = false; };
  }, [file, say]);
  const sound = audio.file === file ? audio.data ?? null : null, waiting = !!file && audio.file !== file;
  const played = useMemo(() => song ?? (tab === 'shows' && show ? { guid: `none ${show.id}`, first: 0, bpm: 120, ms: 128000 } : null), [song, tab, show?.id]);
  useEffect(() => { player.use(tab === 'songs' || tab === 'shows' ? played : null, sound); }, [played, sound, tab]);
  const playing = useSyncExternalStore(useCallback((f) => player.subscribe(f), []), () => player.playing);

  useEffect(() => {
    const key = (e) => {
      const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select');
      if (e.metaKey && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (e.key === ' ' && !typing && !e.target.matches('button, summary, input') && (tab === 'songs' || tab === 'shows')) { e.preventDefault(); player.toggle(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [undo, redo, tab]);

  /** Puts a SoundSwitch show of the project on the timeline. */
  const openOriginal = async (guid) => {
    const there = doc.shows.find((s) => s.from?.guid === guid);
    if (!there) {
      const r = await attempt(() => window.api.openShow(doc, guid));
      if (!r) return;
      change((d) => ({ ...d, songs: d.songs.some((s) => s.guid === guid) ? d.songs : [...d.songs, { ...r.song, listed: true }], shows: [...d.shows.map((s) => (s.song === guid ? { ...s, song: null } : s)), r.show] }));
      setShowId(r.show.id);
    } else { if (there.song !== guid) change((d) => ({ ...d, shows: d.shows.map((s) => (s.id === there.id ? { ...s, song: guid } : s.song === guid ? { ...s, song: null } : s)) })); setShowId(there.id); }
    setTab('shows');
  };

  const toast = <div className="toast-place" role="status">{message && <div key={message.id} className={`toast ${message.kind}`}><span>{message.text}</span><button onClick={() => setMessage(null)}>OK</button></div>}</div>;
  if (!doc) return <><Start begin={begin} />{toast}</>;

  const wrong = problems(doc.lights).length, tabs = [['lights', 'Lights', doc.lights.length], ['songs', 'Songs', doc.songs.length], ['shows', 'Shows', doc.shows.length], ['export', 'Put on the stick']];
  const common = { original, openOriginal, doc, change, attempt, say, player, playing, song, sound, waiting, base: state.base, go: (to, id) => { if (to === 'shows' && id) setShowId(id); if (to === 'songs' && id) setSongId(id); setTab(to); } };
  return (
    <div className="shell">
      <header className="bar">
        <button className="quiet" onClick={leave}>‹ All projects</button>
        <h1>{doc.name}</h1><span className="tag">{doc.base ? 'Opened project' : 'Made from scratch'}</span>
        <nav aria-label="Steps"><ol>{tabs.map(([id, name, n]) => <li key={id}><button aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{name}{n !== undefined && <small>{n}</small>}{id === 'lights' && wrong > 0 && <b className="dot" title="Something is not right yet" />}</button></li>)}</ol></nav>
        <div className="undo"><button onClick={undo} disabled={!state.past.length}>Undo</button><button onClick={redo} disabled={!state.future.length}>Redo</button></div>
      </header>
      <main>
        {tab === 'lights' && <Lights {...common} />}
        {tab === 'songs' && <Songs {...common} pick={setSongId} />}
        {tab === 'shows' && <Shows {...common} show={show} pick={setShowId} />}
        {tab === 'export' && <Export {...common} />}
      </main>
      {toast}
    </div>
  );
}

createRoot(document.getElementById('app')).render(<App />);

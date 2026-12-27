// One song: its parts, a look for each of them, and beat effects on top. The picture above shows what the lights will really do.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { effectOf, effectsFor, joinPart, LOOKS, applyMood, MOODS, moveEdge, retime, splitPart } from '../core/looks.js';
import { editable, partsOf, timing, usable } from '../core/original.js';
import { isLook, tracksOf } from '../core/timeline.js';
import { api } from './api.js';
import { readAudio } from './audio.js';
import { Beats } from './beats.jsx';
import { Channels } from './channels.jsx';
import { Colours, css, Effects, Looks, makeEffect, Movement } from './looks.jsx';
import { partsFrom } from './find.js';
import { Choice, clamp, Icon, mouse, newId, NumberField, Slider, TextField, time, typing, useFrame, useKey, Wave } from './parts.jsx';
import { StageView } from './picture.jsx';
import { namedTracks } from '../core/wired.js';
import { useSeen } from './see.js';

const ALL = { id: 'all', name: 'All lights', kind: 'colour', dims: true, lamps: [] };

export function Song({ doc, placed, known, change, commit, show, song: listed, attempt, say, ask, player, about, stages, stage, setStageId, back, go, inFile }) {
  const [original, setOriginal] = useState(null), [sound, setSound] = useState({ file: null }), [auto, setAuto] = useState(null), [mode, setMode] = useState('look'), [partId, setPartId] = useState(null), [view, setView] = useState('front'), [draft, setDraft] = useState(null), [finding, setFinding] = useState(false), [, redraw] = useReducer((n) => n + 1, 0), clock = useRef(null), screen = useRef(null);
  const from = show.from, song = useMemo(() => (original ? { ...listed, first: original.first, bpm: original.bpm, ms: Math.max(listed.ms, original.end) } : listed), [listed, original]);
  const setShow = useCallback((make, merge) => { const into = commit(); change((d) => { const c = into(d); return { ...c, shows: c.shows.map((s) => (s.id === show.id ? make(s) : s)) }; }, merge && `${show.id} ${merge}`); }, [commit, change, show.id]);
  const setSong = (more, merge) => { const into = commit(); change((d) => { const c = into(d); return { ...c, songs: c.songs.map((s) => (s.guid === listed.guid ? { ...s, ...more } : s)) }; }, merge && `${listed.guid} ${merge}`); };

  /** A new tempo or first beat. The parts are fitted to it, and after half or double everything stays at the same time. */
  const setTempo = (more, merge) => { const into = commit(); setAuto(null); change((d) => { const c = into(d), was = c.songs.find((s) => s.guid === listed.guid) ?? listed, now = { ...was, ...more }; return { ...c, songs: c.songs.map((s) => (s.guid === listed.guid ? { ...s, ...more, unclear: false } : s)), shows: c.shows.map((s) => (s.id === show.id ? retime(s, was, now) : s)) }; }, merge && `${listed.guid} ${merge}`); };

  // A show that SoundSwitch made comes with its own tempo and length.
  useEffect(() => { if (from) attempt(() => api.original(from)).then((o) => o && setOriginal({ ...o, ...timing(o.show) })); }, [from?.hash, attempt]);
  useEffect(() => { let on = true; if (listed.mp3) readAudio(listed.mp3).then((audio) => on && setSound({ file: listed.mp3, audio }), (e) => { if (on) { setSound({ file: listed.mp3, wrong: e.message }); say(e.message, 'bad'); } }); return () => { on = false; }; }, [listed.mp3, say]);
  const audio = sound.file === listed.mp3 ? sound.audio ?? null : null, waiting = !!listed.mp3 && sound.file !== listed.mp3, loading = !!from && !original;
  useEffect(() => { if (!loading) player.use(song, audio); }, [player, song, audio, loading]);
  useEffect(() => player.subscribe(redraw), [player]);
  const beatMs = 60000 / song.bpm, last = Math.max(1, Math.floor((song.ms - song.first) / beatMs * 2 + 1e-6) / 2), beatOf = (ms) => (ms - song.first) / beatMs, msOf = (beat) => song.first + beat * beatMs;

  // Shows from before have no parts yet. They are found again whenever the song is opened, until somebody changes them.
  const search = async () => { const found = audio ? await audio.listen({ bpm: song.bpm, first: song.first }) : null, moved = found?.parts.map((p) => ({ ...p, from: p.from + found.shift, to: p.to + found.shift })); return { parts: partsFrom(found && { parts: moved }, last), sure: found?.sure ?? false }; };
  useEffect(() => { if (show.parts?.length || waiting || loading || auto) return; let on = true; attempt(search).then((a) => on && a && setAuto(a)); return () => { on = false; }; }, [show.parts, waiting, loading, audio, auto]);
  const parts = draft ?? (show.parts?.length ? show.parts : auto?.parts ?? []), sure = show.parts?.length ? show.sure !== false : !auto || auto.sure, part = parts.find((p) => p.id === partId) ?? parts[0];
  const setParts = (make, merge, more = {}) => setShow((s) => ({ ...s, parts: make(s.parts?.length ? s.parts : auto?.parts ?? []), sure: s.parts?.length ? s.sure : auto?.sure ?? true, ...more }), merge), setPart = (make, merge) => setParts((l) => l.map((p) => (p.id === part.id ? make(p) : p)), merge && `${part.id} ${merge}`);
  const findAgain = async () => {
    const looks = show.parts?.some((p) => p.look || Object.keys(p.own ?? {}).length);
    if ((looks || show.edited) && !(await ask({ title: 'Find the parts again?', text: `${looks ? 'The looks of your parts' : 'Your borders and names'} will be gone. Beat effects stay.`, buttons: [[null, 'Cancel'], ['yes', 'Find again', 'main']] }))) return;
    setFinding(true); const a = await attempt(search); setFinding(false);
    if (a) { setShow(({ edited, ...s }) => ({ ...s, ...a })); setPartId(null); say(a.sure ? `${a.parts.length} parts found` : 'Not sure about the parts. Please check them'); }
  };

  const all = useMemo(() => namedTracks(tracksOf(doc.lights), doc.wired, known.means), [doc.lights, doc.wired, known.means]);
  /** The show as SoundSwitch made it. When ours is in the project already, the first one has to be written there again. */
  const goBack = () => {
    if (inFile) setShow(({ parts, sure, edited, ...s }) => ({ ...s, blocks: partsOf(original.show, from.venue, editable(doc.lights, original.show, from.venue)) })); else change((d) => ({ ...d, shows: d.shows.filter((s) => s.id !== show.id) }));
    say('Your changes are gone. Undo brings them back');
  };
  // What this app adds for relays by itself is not for choosing.
  const cues = useMemo(() => about.cues.filter((c) => !c.own), [about.cues]);
  const tracks = useMemo(() => { if (!from) return all; const rows = new Set(original?.show.venues.find((v) => v.guid === from.venue)?.rows.map((r) => r.id)); return usable(all.filter((t) => rows.has(t.row)), from); }, [all, from, original]);
  /** Every light, or part of a light, that gets a row. */
  const rows = useMemo(() => { const looks = tracks.filter(isLook), have = new Set(looks.map((t) => t.row)); return [...looks, ...tracks.filter((t) => t.kind === 'position' && !have.has(t.row)).map((t) => ({ ...t, id: String(t.row), name: t.of, kind: 'none', extra: false }))]; }, [tracks]);
  const everyone = useMemo(() => ({ ...ALL, lamps: [...new Set(rows.flatMap((t) => (t.risky ? [] : t.lamps ?? [])))], moves: rows.some((t) => t.moves && !t.risky) }), [rows]);
  const { at, sent, picture, wrong } = useSeen(doc, known, loading ? null : show, song), frame = useCallback(() => at(player.position()), [at, player]), values = useCallback(() => sent(player.position()), [sent, player]);
  useFrame(player, (ms) => { if (clock.current) clock.current.textContent = `${time(ms)} / ${time(song.ms)}`; });
  useKey((e) => { if (e.key === 'Escape' && document.fullscreenElement) document.exitFullscreen(); if (e.key === ' ' && !typing(e) && (mouse || !e.target.closest('button, summary, [role=slider]')) && !document.querySelector('dialog[open]')) { e.preventDefault(); player.toggle(); } });

  const moods = !from && <span className="moods" role="group" aria-label="Do it for me"><span>Do it for me</span>{Object.entries(MOODS).map(([id, m]) => <button key={id} onClick={() => setParts((l) => applyMood(l, id))}>{m.name}</button>)}</span>;
  return <section className="editor">
    <div className="tools">
      <button className="icon" aria-label="All songs" title="All songs" onClick={back}><Icon n="back" /></button><span className="what"><b>{song.title}</b><small>{song.artist}</small></span>
      <button className="play" aria-label={player.playing ? 'Pause' : 'Play'} disabled={waiting || loading} onClick={() => player.toggle()}><Icon n={player.playing ? 'pause' : 'play'} size={22} /></button><span className="clock" ref={clock} />
      <span className="grow" />{!song.mp3 && <button onClick={async () => { const s = await attempt(() => api.attach(song.guid)); if (s) setSong({ mp3: s.mp3 }); }}><Icon n="missing" size={16} />Find file…</button>}
      {stages.length > 1 && <select aria-label="Stage" value={stage.id} onChange={(e) => setStageId(e.target.value)}>{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      <Choice label="View" value={view} onChange={setView} list={[['front', 'Front'], ['top', 'Top'], ['channels', 'Channels']]} small /><button className="icon" aria-label="Full screen" title="Full screen" onClick={(e) => { e.currentTarget.blur(); screen.current.requestFullscreen(); }}><Icon n="full" /></button>
    </div>
    <div className="watch" ref={screen}>{view === 'channels' ? <Channels {...{ lights: doc.lights, wired: doc.wired, known, values }} /> : <StageView {...{ stage, lights: placed, means: known.means, view, frame, running: player.playing }} />}{!doc.lights.length && <div className="card small"><p>No lights yet.</p><button className="main" onClick={() => go('stage')}>Add lights</button></div>}{wrong && <div className="card small" role="alert"><p>{wrong}</p></div>}<button className="leave" onClick={() => document.exitFullscreen()}>Exit full screen</button></div>
    <Strip {...{ parts, part, setPartId, song, audio, player, beatOf, msOf, last, setDraft, draft, setParts }} />
    <div className="part-tools">{part && <>
      <Choice label="What to change" value={mode} onChange={setMode} list={[['look', 'Look'], ['beats', 'Beats'], ['details', 'Details']]} />
      <TextField className="inline" label="Part" value={part.name} onChange={(name) => setParts((l) => l.map((p) => (p.id === part.id ? { ...p, name } : p)), `${part.id} name`, { edited: true })} />
      <button onClick={() => { const b = Math.round(beatOf(player.position())); if (b <= part.from || b >= part.to) return say('First click in this part, where you want to split it'); const id = newId(); setParts((l) => splitPart(l, part.id, b, id), null, { sure: true, edited: true }); setPartId(id); }}>Split at line</button>
      <button disabled={part === parts.at(-1)} title={part === parts.at(-1) ? 'This is the last part' : undefined} onClick={() => setParts((l) => joinPart(l, part.id), null, { sure: true, edited: true })}>Join with next</button>
      <button disabled={!audio || finding} title={!audio ? 'The song has to be there to listen to it' : undefined} onClick={findAgain}>{finding ? 'Listening…' : 'Find again'}</button>
      <span className="grow" />{!sure && <span className="check"><Icon n="missing" size={16} />Not sure. Please check the parts<button onClick={() => setParts((l) => l, null, { sure: true })}>OK</button></span>}</>}
      {!part && <span className="soft">Listening to the song…</span>}
    </div>
    <div className="lower">{part && !loading && <>
      {mode === 'look' && <LookPanel key={part.id} {...{ part, setPart, rows, everyone, moods, positions: doc.positions, recorded: !!from }} />}
      {mode === 'beats' && <Beats {...{ doc, known, show, setShow, song, part, tracks, rows, everyone, player, beatOf, msOf, last, picture, original, say, cues, go }} />}
      {mode === 'details' && <Details {...{ song, listed, setSong, setTempo, audio, player, attempt, say, original, mine: doc.shows.some((s) => s.id === show.id), still: from ? all.filter((t) => !t.extra && !tracks.includes(t)) : [], goBack }} />}</>}</div>
  </section>;
}

/** The whole song with its parts. The borders between parts can be pulled: to beats, with Shift to whole bars. */
function Strip({ parts, part, setPartId, song, audio, player, beatOf, msOf, last, setDraft, draft, setParts }) {
  const box = useRef(null), line = useRef(null), drag = useRef(null), at = (beat) => `${msOf(beat) / song.ms * 100}%`, msAt = (e) => { const r = box.current.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * song.ms; };
  useFrame(player, (ms) => { line.current.style.left = `${ms / song.ms * 100}%`; });
  const nearby = (list, i, beat, bars) => moveEdge(list, i, bars ? Math.round(beat / 4) * 4 : Math.round(beat));
  return <div className="strip" ref={box} onPointerDown={(e) => { if (e.button || e.target.closest('.edge')) return; const ms = msAt(e), b = beatOf(ms), p = parts.find((x) => x.from <= b && b < x.to); player.seek(ms); if (p) setPartId(p.id); e.currentTarget.setPointerCapture(e.pointerId); drag.current = 'seek'; }}
    onPointerMove={(e) => { if (drag.current === 'seek') player.seek(msAt(e)); else if (drag.current) { const { i, was } = drag.current; setDraft(nearby(was, i, beatOf(msAt(e)), e.shiftKey)); } }}
    onPointerUp={() => { if (drag.current?.was && draft) { const list = draft; setParts(() => list, null, { sure: true, edited: true }); } drag.current = null; setDraft(null); }} onPointerCancel={() => { drag.current = null; setDraft(null); }}>
    <Wave audio={audio} from={0} to={song.ms} height="100%" />
    {parts.map((p) => <button key={p.id} className="part" aria-pressed={p.id === part?.id} style={{ left: at(p.from), width: `calc(${(msOf(p.to) - msOf(p.from)) / song.ms * 100}% - 2px)`, '--tint': p.look ? css(LOOKS[p.look].tint[0]) : 'transparent' }} onClick={(e) => { if (e.detail) return; setPartId(p.id); player.seek(msOf(p.from)); }}><b>{p.name}</b>{p.look && <small>{LOOKS[p.look].name}</small>}</button>)}
    {parts.slice(0, -1).map((p, i) => <span key={p.id} className="edge" role="slider" tabIndex={0} aria-label={`Border after ${p.name}`} title="Drag to move. Hold Shift for whole bars" aria-valuemin={0} aria-valuemax={last} aria-valuenow={p.to} aria-valuetext={`Bar ${Math.floor(p.to / 4) + 1}${p.to % 4 >= 1 ? `, beat ${Math.floor(p.to % 4) + 1}` : ''}`} style={{ left: at(p.to) }} onPointerDown={(e) => { e.stopPropagation(); box.current.setPointerCapture(e.pointerId); drag.current = { i, was: parts }; }}
      onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setParts((l) => moveEdge(l, i, Math.round(l[i].to) + d * (e.shiftKey ? 4 : 1)), `edge ${p.id}`, { sure: true, edited: true }); } }} />)}
    <i className="playhead" ref={line} /></div>;
}

/** The look of a part, or what one light does of its own in it. */
function LookPanel({ part, setPart, rows, everyone, moods, positions, recorded }) {
  const [who, setWho] = useState('all'), t = rows.find((r) => r.id === who), own = t && part.own?.[t.id], movement = t?.moves ? part.own?.[`${t.row}/move`] : null;
  const setOwn = (key, block, merge) => setPart((p) => { const { [key]: _, ...rest } = p.own ?? {}; return { ...p, own: block ? { ...rest, [key]: block } : rest }; }, merge);
  const put = (more, merge) => setOwn(t.id, { move: 'on', ...own, ...more }, merge);
  return <div className="look-panel">
    <div className="line"><label className="field inline"><span>For</span><select value={who} onChange={(e) => setWho(e.target.value)}><option value="all">All lights</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}{part.own?.[r.id] || part.own?.[`${r.row}/move`] ? ' •' : ''}</option>)}</select></label>{!t && moods}</div>
    {!t ? <><div className="looks-row"><Looks value={part.look} onChange={(look) => setPart((p) => ({ ...p, look: p.look === look ? null : look }))} /></div>{recorded && <p className="soft">{part.look ? 'Press the look again to get the SoundSwitch show back.' : 'Without a look, the SoundSwitch show plays.'}</p>}</>
      : <div className="own">
        {isLook(t) && <Effects list={effectsFor(t).filter((x) => x !== 'move')} all value={own ? effectOf(own) : null} onChange={(id) => put(makeEffect(id, own))} extra={<button aria-pressed={!own} onClick={() => setOwn(t.id, null)}>{t.risky ? 'Not running' : 'Like the others'}</button>} />}
        {own && own.move !== 'off' && <div className="pair">{t.kind === 'colour' && <Colours value={own.colours} many lamps={t.lamps} onChange={(colours) => put({ colours })} />}{t.dims && <Slider label="Brightness" value={own.level ?? 100} min={5} onChange={(level) => put({ level }, `${t.id} level`)} />}</div>}
        {t.moves && <><h3>Movement</h3><div className="line"><button aria-pressed={!movement} onClick={() => setOwn(`${t.row}/move`, null)}>As in the look</button></div><Movement value={movement}  positions={positions} more onChange={(more, merge) => setOwn(`${t.row}/move`, { ...makeEffect('move'), shape: null, ...movement, ...more }, merge && `${t.id} ${merge}`)} /></>}
        {t.risky && <p className="soft">Only runs where you turn it on.</p>}
      </div>}
  </div>;
}
/** Tempo, first beat and file of the song, and what is special about this show. */
function Details({ song, listed, setSong, setTempo: set, audio, player, attempt, say, original, mine, still, goBack }) {
  const [click, setClick] = useState(player.click);
  return <div className="details">
    {original ? <><p>{Math.round(song.bpm * 100) / 100} bpm, as SoundSwitch saved it.</p>{still.length > 0 && <p className="soft">Not part of this show: {still.map((t) => t.name).join(', ')}.</p>}{mine && <button className="bad" onClick={goBack}>Back to the SoundSwitch show</button>}</>
      : <><div className="exact"><NumberField label="Tempo" value={Math.round(song.bpm * 1000) / 1000} min={40} max={250} step={0.001} suffix="bpm" onChange={(bpm) => set({ bpm }, 'bpm')} /><NumberField label="First beat" value={Math.round(song.first)} min={1} max={60000} suffix="ms" onChange={(first) => set({ first }, 'first')} /></div>
        <div className="line"><button disabled={song.bpm < 80} title={song.bpm < 80 ? 'Half of this is too slow' : undefined} onClick={() => set({ bpm: song.bpm / 2 })}>Half</button><button disabled={song.bpm > 125} title={song.bpm > 125 ? 'Double of this is too fast' : undefined} onClick={() => set({ bpm: song.bpm * 2 })}>Double</button><button onClick={() => set({ first: Math.max(1, song.first - 10) }, 'nudge')}>Earlier</button><button onClick={() => set({ first: song.first + 10 }, 'nudge')}>Later</button>
          <button disabled={!audio} onClick={async () => { const f = await attempt(() => audio.listen(null)); if (f?.beat) set({ bpm: f.beat.bpm, first: f.beat.first }); else say('No clear beat was found', 'bad'); }}>Find tempo again</button></div>
        {song.unclear && <p className="wrong">The tempo is not clear. Please check it with the click.</p>}{listed.steady === false && <p className="wrong">The tempo of this song changes. The show follows only the first one.</p>}</>}
    <label className="tick"><input type="checkbox" checked={click} onChange={(e) => { player.click = e.target.checked; setClick(e.target.checked); }} />Click on every beat</label>
    <p className="soft">{listed.mp3 ? listed.mp3.split('/').pop() : 'No music file. The show can be edited without sound.'}</p>
    <button onClick={async () => { const s = await attempt(() => api.attach(listed.guid)); if (s) setSong({ mp3: s.mp3 }); }}>{listed.mp3 ? 'Choose another file…' : 'Find file…'}</button>
  </div>;
}

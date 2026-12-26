// The timeline: one row per light, blocks that follow the beat.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { applyBlocks, colourAt, contentOf, levelAt, lookAt, originalColours } from '../core/original.js';
import { beatClock, COLOURS, commonTracks, FULL, isEvent, isLook, lightKeys, SHAPES, tracksOf } from '../core/timeline.js';
import { newId, NumberField, TextField, time, useFrame, useView, Wave } from './parts.jsx';

const HEAD = 190, PALETTE = ['red', 'amber', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'white'];
const LAMPS = { uv: '#7b2dff', 'white lamp': '#f4f7ff', 'amber lamp': '#ff9a2e' };
const css = (name) => (LAMPS[name] ?? (name in COLOURS ? `#${COLOURS[name].toString(16).padStart(6, '0')}` : name));
const MOVES = [['on', 'On', 'Steady light'], ['blink', 'Blink', 'On and off in turns'], ['pulse', 'Pulse', 'Flashes and fades'], ['swell', 'Swell', 'Slowly up and down'], ['fadein', 'Fade in', 'From dark to bright over the whole block'], ['fadeout', 'Fade out', 'From bright to dark over the whole block']];
const DARK = ['off', 'Dark', 'Off, also when all others are on'];
const isValue = (t) => t.kind === 'relay' || t.kind === 'value', percent = (v) => `${Math.round(v * 10) / 10}%`;
/** What a block of a position, movement, switch or channel says on the timeline. */
const words = (b, t, names) => (t.kind === 'position' ? names.positions.get(b.position) ?? 'A position' : t.kind === 'shape' ? SHAPES[b.shape] ?? 'A movement' : t.kind === 'cue' ? b.cue.map((c) => names.cues.get(c) ?? 'A switch').join(', ') : t.kind === 'relay' ? 'On' : String(b.value ?? 255));
const TINT = { position: '#38507d', shape: '#5b3f86', cue: '#4c5261', relay: '#1f7a58', value: '#1f7a58' };
const under = (t) => (t.id === 'main' ? 'What all follow' : t.of && !isLook(t) ? t.of : t.kind === 'uv' ? (t.dims ? 'UV' : 'UV, on or off') : t.kind === 'colour' ? 'Colour' : 'Brightness');
const EVERY = [[0.5, 'half beat'], [1, 'beat'], [2, '2 beats'], [4, 'bar'], [8, '2 bars'], [16, '4 bars']];
const everyOf = (b) => b.every || (b.move === 'swell' ? 4 : 1);
/** Beats as "bar 3" or "bar 3, beat 2". */
const spot = (beat) => `bar ${Math.floor(beat / 4) + 1}${beat % 4 ? `, beat ${Math.round((beat % 4 + 1) * 100) / 100}` : ''}`;
const long = (beats) => (beats % 4 === 0 ? `${beats / 4} ${beats === 4 ? 'bar' : 'bars'}` : `${Math.round(beats * 100) / 100} ${beats === 1 ? 'beat' : 'beats'}`);

const coloursOf = (b, track) => (track.kind === 'uv' ? ['uv'] : track.kind === 'brightness' ? ['#ffe3b0'] : b.colours?.length ? b.colours : ['white']);

/** The look of a block: its colours in turns, and stripes or slopes for what the light does. */
function skin(b, track, ppb) {
  const step = everyOf(b) * ppb, list = coloursOf(b, track).map(css), images = [];
  const move = b.move === 'off' ? 'off' : track.dims ? b.move : b.move === 'on' ? 'on' : 'blink';
  if (move === 'off') return 'repeating-linear-gradient(135deg, #20242d 0 6px, #2c313c 6px 12px)';
  if (move === 'fadein') images.push('linear-gradient(90deg, rgba(10,12,16,.88), transparent)');
  if (move === 'fadeout') images.push('linear-gradient(90deg, transparent, rgba(10,12,16,.88))');
  if (step >= 3) {
    if (move === 'blink') images.push(`repeating-linear-gradient(90deg, transparent 0 ${step}px, rgba(10,12,16,.82) ${step}px ${2 * step}px)`);
    if (move === 'pulse') images.push(`repeating-linear-gradient(90deg, transparent 0, rgba(10,12,16,.82) ${step}px)`);
    if (move === 'swell') images.push(`repeating-linear-gradient(90deg, rgba(10,12,16,.82) 0, transparent ${step / 2}px, rgba(10,12,16,.82) ${step}px)`);
  }
  images.push(list.length > 1 && step >= 3 ? `repeating-linear-gradient(90deg, ${b.blend ? [...list, list[0]].map((c, i) => `${c} ${i * step}px`).join(', ') : list.map((c, i) => `${c} ${i * step}px ${(i + 1) * step}px`).join(', ')})` : `linear-gradient(90deg, ${list[0]}, ${list.at(-1)})`);
  return images.join(', ');
}

export function Shows(props) {
  const { doc, change, show, pick, go, base, openOriginal } = props, [text, setText] = useState('');
  const others = (base?.shows ?? []).filter((s) => !doc.shows.some((x) => x.from?.guid === s.guid)), found = others.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(text.toLowerCase()));
  const add = () => { const s = { id: newId(), name: `Show ${doc.shows.length + 1}`, song: null, blocks: [] }; change((d) => ({ ...d, shows: [...d.shows, s] })); pick(s.id); };
  if (!base?.shows.length && !tracksOf(doc.lights).length) return <div className="empty"><h2>First your lights</h2><p>A show needs at least one light.</p><button className="main" onClick={() => go('lights')}>Go to the lights</button></div>;
  return (
    <div className="split narrow">
      <aside>
        <h2>Your shows</h2>
        <ul className="list">{doc.shows.map((s) => <li key={s.id}><button aria-current={s === show || undefined} onClick={() => pick(s.id)}><b>{s.name || 'No name'}</b><small>{s.from ? (s.song ? 'From SoundSwitch' : 'From SoundSwitch, not in use') : doc.songs.find((x) => x.guid === s.song)?.title ?? 'No song yet'}</small></button></li>)}</ul>
        <button className="add" onClick={add}>+ New show</button>
        {others.length > 0 && <><h2 className="second">Shows in this project</h2>{others.length > 12 && <TextField label="Search" value={text} onChange={setText} type="search" />}
          <ul className="list">{found.slice(0, 200).map((s) => <li key={s.guid}><button onClick={() => openOriginal(s.guid)}><b>{s.title}</b><small>{s.artist}</small></button></li>)}</ul></>}
      </aside>
      {show?.from && !props.original ? <section className="work"><p className="soft">Reading the show…</p></section> : show ? <Editor key={show.id} {...props} /> : <section className="work"><div className="empty">{others.length ? <><h2>Open a show, or make a new one</h2><p>The shows of this project are on the left. Click one to see and change it.</p></> : <><h2>Make your first show</h2><p>A show is a row of blocks for every light. You can also start from a song.</p></>}<button className="main" onClick={add}>New show</button></div></section>}
    </div>
  );
}

function Editor({ original, base, go, doc, change, say, attempt, show, song: real, sound, waiting, player, playing, pick }) {
  const song = real ?? { first: 0, bpm: 120, ms: 128000 };
  const [ppb, setPpb] = useState(12), [snap, setSnap] = useState(1), [chosen, setChosen] = useState(null), [drag, setDrag] = useState(null), [bars, setBars] = useState(null), [style, setStyle] = useState({ move: 'on', colours: ['blue'], level: 100 });
  const box = useRef(null), head = useRef(null), clockText = useRef(null), lamps = useRef(new Map()), view = useView(box);
  const from = show.from, all = useMemo(() => tracksOf(doc.lights), [doc.lights]);
  const usable = useMemo(() => { if (!from) return all; const rows = new Set(original.show.venues.find((v) => v.guid === from.venue)?.rows.map((r) => r.id)); return all.filter((t) => rows.has(t.row) && (isValue(t) || from.tracks.includes(t.id))); }, [all, from, original]);
  const tracks = useMemo(() => [...commonTracks(usable, { main: !!from, cues: !!base?.cues.length }), ...usable], [from, usable, base]), still = from ? all.filter((t) => !t.extra && !usable.includes(t)) : [];
  const names = useMemo(() => ({ positions: new Map(doc.positions.map((p) => [p.id, p.name])), cues: new Map((base?.cues ?? []).map((c) => [c.id, c.name])) }), [doc.positions, base]);
  // Position, movement and other channels of a light are folded away until they are needed.
  const [open, setOpen] = useState(() => new Set(tracks.filter((t) => t.extra && show.blocks.some((b) => b.track === t.id)).map((t) => t.row))), withMore = useMemo(() => new Map(tracks.filter((t) => t.row && isLook(t)).map((t) => [t.row, tracks.filter((x) => x.extra && x.row === t.row)])), [tracks]);
  const shown = tracks.filter((t) => !t.extra || open.has(t.row) || !withMore.has(t.row)), [recent, setRecent] = useState({});
  /** What a new block in a row is. It takes over what was chosen last. */
  const fresh = (t) => (isLook(t) ? { ...style, colours: style.colours.filter((c) => !(c in LAMPS) || t.lamps?.includes(c)) } : { ...{ position: { position: doc.positions[0]?.id }, shape: { shape: 0, speed: 40, size: 40 }, cue: { cue: [base?.cues[0]?.id] }, value: { value: 255 }, relay: {} }[t.kind], ...recent[t.kind] });
  const beatMs = 60000 / song.bpm, k = ppb / beatMs, wide = song.ms * k, zero = song.first * k, last = Math.floor((song.ms - song.first) / beatMs * 2) / 2;
  const blocks = show.blocks, selected = blocks.find((b) => b.id === chosen), track = selected && tracks.find((t) => t.id === selected.track), recorded = selected?.move === 'original';

  const setShow = (make, merge) => change((d) => ({ ...d, shows: d.shows.map((s) => (s.id === show.id ? make(s) : s)) }), merge && `${show.id} ${merge}`);
  const setBlocks = (make, merge) => setShow((s) => ({ ...s, blocks: make(s.blocks) }), merge);
  const edit = (more, merge) => { setBlocks((l) => l.map((b) => (b.id === chosen ? { ...b, ...more } : b)), merge); if (!isLook(track)) setRecent((x) => ({ ...x, [track.kind]: { ...x[track.kind], ...more } })); else setStyle((s) => ({ ...s, ...Object.fromEntries(Object.entries(more).filter(([n, v]) => ['move', 'colours', 'level', 'every', 'blend', 'strobe'].includes(n) && v !== 'off' && !(recorded && !more.move))) })); };
  const remove = () => { setBlocks((l) => l.filter((b) => b.id !== chosen)); setChosen(null); };
  /** The room around a beat in a row: where the neighbours end and start. */
  const room = (trackId, beat, not) => { let lo = 0, hi = last; for (const b of blocks) if (b.track === trackId && b.id !== not) { if (b.to <= beat + 1e-6) lo = Math.max(lo, b.to); else if (b.from >= beat - 1e-6) hi = Math.min(hi, b.from); else return null; } return [lo, hi]; };
  const beatAt = (e) => (e.clientX - box.current.getBoundingClientRect().left - HEAD + box.current.scrollLeft - zero) / ppb;
  const round = (beat) => Math.round(beat / snap) * snap, clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Dragging only changes a draft. When the mouse is let go it becomes one change, so one undo takes it back.
  const down = (e, t) => {
    if (e.button) return;
    const id = e.target.closest('[data-block]')?.dataset.block, at = beatAt(e), b = blocks.find((x) => x.id === id);
    if (b) { setChosen(id); const space = room(t.id, b.from, id) ?? [b.from, b.to]; setDrag({ kind: e.target.dataset.edge ?? 'move', id, at, was: b, from: b.from, to: b.to, room: b.src && e.target.dataset.edge === 'start' ? [Math.max(space[0], b.from - b.src.at), space[1]] : space }); }
    else {
      const from = Math.floor(Math.max(0, at) / snap) * snap, free = room(t.id, Math.max(0, at));
      if (!free || at > last) return;
      const start = Math.max(from, free[0]);
      setDrag({ kind: 'new', event: isEvent(t), track: t.id, at, start, from: start, to: Math.min(start + (isEvent(t) ? 0.5 : 4), free[1]), room: free });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!drag) return;
    const at = beatAt(e), [lo, hi] = drag.room, d = round(at - drag.at);
    if (drag.kind === 'move') { const size = drag.was.to - drag.was.from, from = clamp(drag.was.from + d, lo, hi - size); setDrag({ ...drag, from, to: from + size }); }
    if (drag.kind === 'end') setDrag({ ...drag, to: clamp(round(drag.was.to + at - drag.at), drag.from + Math.min(snap, 0.5), hi) });
    if (drag.kind === 'start') setDrag({ ...drag, from: clamp(round(drag.was.from + at - drag.at), lo, drag.to - Math.min(snap, 0.5)) });
    if (drag.kind === 'new' && !drag.event && Math.abs(at - drag.at) * ppb > 5) { const x = clamp(round(at), lo, hi); setDrag({ ...drag, from: Math.min(drag.start, x), to: Math.max(drag.start + snap, x) }); }
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    const { from, to } = drag;
    if (drag.kind === 'new') {
      if (to - from < 0.25) return;
      const b = { ...fresh(tracks.find((t) => t.id === drag.track)), id: newId(), track: drag.track, from, to };
      setBlocks((l) => [...l, b]); setChosen(b.id);
    } else if (from !== drag.was.from || to !== drag.was.to) setBlocks((l) => l.map((b) => (b.id === drag.id ? { ...b, from, to, ...(b.src && drag.kind === 'start' ? { src: { ...b.src, at: b.src.at + from - drag.was.from } } : {}) } : b)));
  };
  /** Cuts a recorded part in two where the song is now, so that one half can be changed alone. */
  const beatNow = () => Math.round((player.position() - song.first) / beatMs / Math.min(snap, 1)) * Math.min(snap, 1);
  const split = () => {
    const at = beatNow(), b = selected;
    if (!(at > b.from + 0.2 && at < b.to - 0.2)) return say('First put the line where you want to cut: click above the rows, inside this part', 'bad');
    const second = { ...b, id: newId(), from: at, src: { ...b.src, at: b.src.at + at - b.from } };
    setBlocks((l) => [...l.map((x) => (x.id === b.id ? { ...x, to: at } : x)), second]); setChosen(second.id);
  };
  const keys = (e, b) => {
    const [lo, hi] = room(b.track, b.from, b.id) ?? [b.from, b.to], d = { ArrowLeft: -snap, ArrowRight: snap }[e.key];
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    if (!d) return;
    e.preventDefault();
    if (e.shiftKey) { if (isEvent(tracks.find((t) => t.id === b.track))) return; const to = clamp(b.to + d, b.from + Math.min(snap, 0.5), hi); if (to !== b.to) setBlocks((l) => l.map((x) => (x.id === b.id ? { ...x, to } : x)), `size ${b.id}`); }
    else { const from = clamp(b.from + d, lo, hi - (b.to - b.from)); if (from !== b.from) setBlocks((l) => l.map((x) => (x.id === b.id ? { ...x, from, to: from + b.to - b.from } : x)), `move ${b.id}`); }
  };

  // What each light does, from the same code that writes the file for the Denon.
  // An opened show is worked out as a whole, because lights follow the row "All lights" where they have nothing of their own.
  const edited = useMemo(() => { if (!original) return null; try { return applyBlocks(original.show, from.venue, tracks, blocks); } catch { return original.show; } }, [original, from, tracks, blocks]);
  const plan = useMemo(() => { if (original) return null; const clock = beatClock([{ t: Math.round(song.first), bpm: song.bpm }]), end = Math.round(song.ms); return new Map(tracks.map((t) => { const mine = blocks.filter((b) => b.track === t.id); return [t.id, isLook(t) ? lightKeys(mine, clock, end, t) : null]; })); }, [blocks, tracks, song.first, song.bpm, song.ms, original]);
  useFrame(player, (ms) => {
    const x = ms * k, el = box.current;
    head.current.style.transform = `translateX(${x}px)`; clockText.current.textContent = `${time(ms)}, ${ms < song.first ? 'before the first beat' : spot(Math.floor((ms - song.first) / beatMs + 1e-6))}`;
    if (player.playing && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - HEAD - 60)) el.scrollLeft = x - 40;
    const on = player.playing || ms > 0, beat = (ms - song.first) / beatMs;
    for (const t of shown) { const lamp = lamps.current.get(t.id); if (lamp) { if (isValue(t)) { const b = on && blocks.find((x) => x.track === t.id && x.from <= beat && beat < x.to); shine(lamp, b ? (t.kind === 'relay' ? 1 : (b.value ?? 255) / 255) : 0, '#34d399'); } else if (edited) shine(lamp, ...(on ? seen(lookAt(edited, from.venue, t.id, ms), t) : [0, ''])); else shine(lamp, ...planned(plan.get(t.id), t, on ? ms : -1)); } }
  });

  const end = Math.max(0, ...blocks.map((b) => b.to)), pattern = bars ?? Math.min(64, 2 ** Math.ceil(Math.log2(Math.max(1, end / 4))));
  const repeat = () => {
    const size = pattern * 4, base = blocks.filter((b) => b.from < size).map((b) => ({ ...b, to: Math.min(b.to, size) })), out = [...base];
    for (let at = size; at < last; at += size) for (const b of base) if (at + b.from < last) out.push({ ...b, id: newId(), from: at + b.from, to: Math.min(at + b.to, last) });
    setBlocks(() => out); say(`The first ${pattern} ${pattern === 1 ? 'bar now repeats' : 'bars now repeat'} until the end of the song`);
  };
  const again = () => {
    const size = selected.to - selected.from, free = room(selected.track, selected.to, selected.id);
    if (!free || free[1] - selected.to < size) return say('There is no room right after this block', 'bad');
    const b = { ...selected, id: newId(), ...(selected.src ? { src: { ...selected.src } } : {}), from: selected.to, to: selected.to + size };
    setBlocks((l) => [...l, b]); setChosen(b.id);
  };
  const alike = !track || track.id === 'main' || isValue(track) || track.kind === 'cue' ? [] : usable.filter((t) => t.id !== track.id && (isLook(track) ? isLook(t) && !t.risky : t.kind === track.kind)), label = (t) => (isLook(t) ? t.name : `${t.of}: ${t.name}`);
  const copyRow = (to) => {
    const mine = blocks.filter((b) => b.track === selected.track), into = alike.filter((t) => to === 'all' || t.id === to), ids = new Set(into.map((t) => t.id));
    setBlocks((l) => [...l.filter((b) => !ids.has(b.track)), ...into.flatMap((t) => mine.map((b) => ({ ...b, id: newId(), track: t.id, ...(b.colours ? { colours: b.colours.filter((c) => !(c in LAMPS) || t.lamps?.includes(c)) } : {}) })))]);
    say(`Copied to ${into.length === 1 ? label(into[0]) : `${into.length} other lights`}`);
  };
  useEffect(() => { const el = box.current, wheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setPpb((p) => clamp(p * Math.exp(-e.deltaY / 200), 2, 60)); }; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); }, []);

  const every = 2 ** Math.max(0, Math.ceil(Math.log2(34 / (ppb * 4)))), firstBar = Math.max(0, Math.floor((view.left - zero) / (ppb * 4) / every) * every), numbers = [];
  for (let bar = firstBar; bar * 4 < last && zero + bar * 4 * ppb < view.left + view.width; bar += every) numbers.push(bar);
  const grid = { backgroundImage: `linear-gradient(90deg, var(--bar-line) 1px, transparent 1px)${ppb >= 8 ? ', linear-gradient(90deg, var(--beat-line) 1px, transparent 1px)' : ''}`, backgroundSize: `${ppb * 4 * (ppb < 3 ? 4 : 1)}px 100%, ${ppb}px 100%`, backgroundPosition: `${zero}px 0` };

  return (
    <section className="work show">
      <div className="row top">
        <TextField label="Name of the show" value={show.name} onChange={(name) => setShow((s) => ({ ...s, name }), 'name')} className="wide" />
        {from ? <div className="field wide"><span>Song</span><output>{real ? `${real.title} – ${real.artist}` : 'Not in use. Open it again from the song'}</output></div> : <label className="field wide"><span>Song</span><select value={show.song ?? ''} onChange={(e) => { const id = e.target.value || null; change((d) => ({ ...d, shows: d.shows.map((s) => (s.id === show.id ? { ...s, song: id } : id && s.song === id ? { ...s, song: null } : s)) })); }}><option value="">No song yet</option>{doc.songs.map((s) => <option key={s.guid} value={s.guid}>{s.title} – {s.artist}{doc.shows.some((x) => x.song === s.guid && x !== show) ? ' (now with another show)' : ''}</option>)}</select></label>}
        {from ? <button className="danger" onClick={() => { change((d) => ({ ...d, shows: d.shows.filter((s) => s.id !== show.id) })); say('Your changes to this show are gone. Undo brings them back'); }}>Back to the original</button> : <><button onClick={() => { const s = { ...show, id: newId(), name: `${show.name} copy`, song: null, blocks: blocks.map((b) => ({ ...b, id: newId() })) }; change((d) => ({ ...d, shows: [...d.shows, s] })); pick(s.id); }}>Duplicate</button>
        <button className="danger" onClick={() => change((d) => ({ ...d, shows: d.shows.filter((s) => s.id !== show.id) }))}>Delete</button></>}
      </div>
      <div className="transport">
        <button className="main" onClick={() => player.toggle()} disabled={waiting}>{playing ? 'Stop' : 'Play'}</button><button onClick={() => { player.seek(0); box.current.scrollLeft = 0; }}>To the start</button><span ref={clockText} className="clock" />
        <span className="grow" />
        <label className="zoom"><span>Blocks snap to</span><select value={snap} onChange={(e) => setSnap(Number(e.target.value))}><option value="4">bars</option><option value="1">beats</option><option value="0.5">half beats</option></select></label>
        <label className="zoom"><span>Zoom</span><input type="range" min="1" max="6" step="0.05" value={Math.log2(ppb)} onChange={(e) => { const p = 2 ** e.target.value, el = box.current, beat = el.scrollLeft / ppb; setPpb(p); requestAnimationFrame(() => { el.scrollLeft = beat * p; }); }} /></label>
      </div>
      <div className="timeline" ref={box}>
        <div className="inner" style={{ width: HEAD + wide }}>
          <div className="ruler" style={{ '--head': `${HEAD}px` }} onPointerDown={(e) => { if (e.clientX - box.current.getBoundingClientRect().left > HEAD) player.seek((beatAt(e) * ppb + zero) / k); }}>
            <div className="corner">{real ? `${Math.round(song.bpm * 100) / 100} bpm` : 'No song: 120 bpm'}</div>
            <div className="numbers">{numbers.map((n) => <span key={n} style={{ left: zero + n * 4 * ppb }}>{n + 1}</span>)}</div>
            <div className="picture"><Wave audio={sound} song={{ ...song, bpm: 0 }} pxPerMs={k} left={view.left} width={Math.max(0, view.width - HEAD)} height={44} /></div>
          </div>
          {shown.map((t) => { const more = !t.extra && withMore.get(t.row), event = isEvent(t), mine = blocks.filter((b) => b.track === t.id).sort((a, b) => a.from - b.from), hasMore = more?.length > 0; return (
            <div className={`track${t.extra && withMore.has(t.row) ? ' sub' : ''}`} key={t.id}>
              <div className="track-head" title={label(t)}>{isLook(t) || isValue(t) ? <i className="lamp" ref={(el) => { if (el) lamps.current.set(t.id, el); else lamps.current.delete(t.id); }} /> : <i className={`sign ${t.kind}`} />}<span><b>{t.name}</b><small>{under(t)}</small></span>
                {hasMore && <button className="quiet more" aria-expanded={open.has(t.row)} title={`More of this light: ${more.map((x) => x.name).join(', ')}`} aria-label={`More of ${t.name}`} onClick={() => setOpen((o) => { const n = new Set(o); if (!n.delete(t.row)) n.add(t.row); return n; })}>{open.has(t.row) ? '–' : `+${more.length}`}</button>}</div>
              <div className="lane" data-track={isLook(t) || !t.of ? t.name : label(t)} style={{ ...grid, width: wide }} onPointerDown={(e) => down(e, t)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
                {[...mine.map((b) => (drag?.id === b.id ? { ...b, from: drag.from, to: drag.to } : b)), ...(drag?.kind === 'new' && drag.track === t.id ? [{ ...fresh(t), id: 'new', from: drag.from, to: drag.to }] : [])].filter((b) => b.from < last).map((b) => {
                  // A position or switch counts until the next one, so that is how long it is drawn.
                  const to = event ? Math.min(last, ...mine.filter((x) => x.id !== b.id && x.from > b.from).map((x) => x.from)) : Math.min(b.to, last), size = Math.max(3, (to - b.from) * ppb - 1), text = isLook(t) ? null : words(b, t, names);
                  return (
                    <button key={b.id} data-block={b.id} className={`block${text === null ? '' : ' says'}`} aria-pressed={b.id === chosen} aria-label={`${label(t)}: ${text ?? (b.move === 'original' ? 'SoundSwitch part' : b.move ?? 'on')}, from ${spot(b.from)}, ${event ? 'until the next one' : `${long(b.to - b.from)} long`}`} title={text ?? undefined} onFocus={() => setChosen(b.id)} onKeyDown={(e) => keys(e, b)}
                      style={{ left: zero + b.from * ppb, width: size, ...(text !== null ? { backgroundImage: `linear-gradient(${TINT[t.kind]}, ${TINT[t.kind]})` } : { backgroundImage: b.move === 'original' ? 'none' : skin(b, t, ppb), opacity: b.move === 'original' ? 1 : t.dims ? 0.45 + 0.55 * (b.level ?? 100) / 100 : 1 }) }}>
                      {text !== null && size > 22 && <span>{text}</span>}{b.move === 'original' && original && <Recording show={original.show} venue={from.venue} block={b} track={t} last={last} width={size} />}{!event && <><i data-edge="start" /><i data-edge="end" /></>}</button>
                  ); })}
              </div>
            </div>
          ); })}
          <div className="over" style={{ left: HEAD, width: wide }}><i ref={head} className="playhead" /></div>
        </div>
      </div>
      {from && still.length > 0 && <p className="soft tight">Not part of this show: {still.map((t) => t.name).join(', ')}</p>}
      <section className="inspector" aria-label="Chosen block">
        {selected && track ? <>
          <div className="head"><h3>{label(track)}: {spot(selected.from)}, {isEvent(track) ? 'until the next one' : long(selected.to - selected.from)}</h3><div className="buttons">{recorded && <button onClick={split}>Cut at the line</button>}{!isEvent(track) && <button onClick={again}>Once more after it</button>}{alike.length > 0 && <select aria-label="Copy this row to another light" value="" onChange={(e) => copyRow(e.target.value)}><option value="" disabled>Copy this row to…</option>{alike.length > 1 && <option value="all">All other lights</option>}{alike.map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}</select>}<button className="danger" onClick={remove}>Delete block</button></div></div>
          {!isLook(track) ? <Extra block={selected} track={track} edit={edit} positions={doc.positions} cues={base?.cues ?? []} go={go} /> : <div className="row">
            <fieldset><legend>What it does</legend><div className="buttons">{selected.src && <button title="What SoundSwitch made" aria-pressed={recorded} onClick={() => edit({ move: 'original', level: 100 })}>As in SoundSwitch</button>}{[...MOVES.filter(([m]) => track.dims || m === 'on' || m === 'blink'), ...(from ? [DARK] : [])].map(([m, name, hint]) => <button key={m} title={hint} aria-pressed={(track.dims || ['on', 'off', 'original'].includes(selected.move) ? selected.move : 'blink') === m} onClick={() => edit({ move: m, every: m === 'swell' ? 4 : 1, ...(recorded ? { level: 100, colours: selected.colours ?? style.colours } : {}) })}>{name}</button>)}</div></fieldset>
            {recorded && <Swaps show={original.show} venue={from.venue} block={selected} track={track} set={(swap) => edit({ swap })} />}
            {track.kind === 'colour' && !recorded && selected.move !== 'off' && <fieldset><legend>Colours, several take turns</legend><div className="swatches">{[...PALETTE, ...track.lamps].map((c) => { const list = coloursOf(selected, track), n = list.indexOf(c); return <button key={c} aria-pressed={n >= 0} aria-label={c} title={c} style={{ background: css(c) }} onClick={() => edit({ colours: n < 0 ? [...list, c] : list.length > 1 ? list.filter((x) => x !== c) : list })}>{n >= 0 && list.length > 1 ? n + 1 : n >= 0 ? '✓' : ''}</button>; })}</div></fieldset>}
            {track.kind === 'colour' && !recorded && selected.move !== 'off' && coloursOf(selected, track).length > 1 && <fieldset><legend>From colour to colour</legend><div className="buttons"><button aria-pressed={!selected.blend} onClick={() => edit({ blend: false })}>Jump</button><button aria-pressed={!!selected.blend} onClick={() => edit({ blend: true })}>Flow</button></div></fieldset>}
            {!recorded && selected.move !== 'off' && (['blink', 'pulse', 'swell'].includes(selected.move) || (track.kind === 'colour' && coloursOf(selected, track).length > 1)) && <label className="field"><span>Changes every</span><select value={everyOf(selected)} onChange={(e) => edit({ every: Number(e.target.value) })}>{EVERY.map(([n, name]) => <option key={n} value={n}>{name}</option>)}</select></label>}
            {selected.move === 'off' ? null : track.dims ? <label className="field"><span>Brightness: {selected.level ?? 100}%</span><input type="range" min="5" max="100" step="5" value={selected.level ?? 100} onChange={(e) => edit({ level: Number(e.target.value) }, `level ${chosen}`)} /></label> : <p className="soft">This lamp can only be on or off.</p>}
            {track.dims && !recorded && selected.move !== 'off' && <label className="field"><span>Strobe: {selected.strobe ? `${selected.strobe}% speed` : 'off'}</span><input type="range" min="0" max="100" step="5" value={selected.strobe ?? 0} onChange={(e) => edit({ strobe: Number(e.target.value) }, `strobe ${chosen}`)} /></label>}
          </div>}
          {track.risky && <p className="soft tight">This belongs to a hazer, smoke machine or laser. It only runs where you give it a block.</p>}
        </> : from ? <p className="soft">Click a part to change it. All lights follow the first row. Where a light has a block of its own, it does that instead: click in its row to add one. “+” beside a light shows its position, movement and other channels.</p> : <p className="soft">Click in a row to add a block, or drag to make it longer. Pull a block to move it, pull its edges to change its length. Everything without a block is off.{[...withMore.values()].some((m) => m.length) ? ' “+” beside a light shows its position, movement and other channels.' : ''}</p>}
        {!from && blocks.length > 0 && <div className="row repeat"><NumberField label="Repeat the first" value={pattern} min={1} max={128} onChange={setBars} suffix="bars" /><button onClick={repeat} disabled={pattern * 4 >= last}>Repeat until the end of the song</button></div>}
      </section>
    </section>
  );
}

/** Settings of a position, a movement, a saved switch or a channel. */
function Extra({ block, track, edit, positions, cues, go }) {
  if (track.kind === 'position') return <div className="row"><fieldset><legend>Where the light points</legend><div className="buttons">{positions.map((p) => <button key={p.id} aria-pressed={p.id === block.position} onClick={() => edit({ position: p.id })}>{p.name}</button>)}</div></fieldset><button className="quiet" onClick={() => go('lights')}>Add or change positions</button></div>;
  if (track.kind === 'cue') return <div className="row"><fieldset><legend>Saved in SoundSwitch. What it sets stays that way until another one changes it</legend><div className="buttons">{cues.map((c) => { const on = block.cue.includes(c.id); return <button key={c.id} aria-pressed={on} onClick={() => edit({ cue: !on ? [...block.cue, c.id] : block.cue.length > 1 ? block.cue.filter((x) => x !== c.id) : block.cue })}>{c.name}</button>; })}</div></fieldset></div>;
  if (track.kind === 'relay') return <p className="soft">It is switched on for as long as this block.</p>;
  if (track.kind === 'value') return <div className="row"><NumberField label="Value, 0 to 255" value={block.value ?? 255} min={0} max={255} onChange={(value) => edit({ value }, `value ${block.id}`)} /><label className="field wide"><span>{percent((block.value ?? 255) / 2.55)}</span><input type="range" min="0" max="255" value={block.value ?? 255} onChange={(e) => edit({ value: Number(e.target.value) }, `value ${block.id}`)} /></label><p className="soft tight">For as long as the block. The manual of the light says what the values do.</p></div>;
  const slide = (label, name) => <label className="field"><span>{label}: {percent(block[name] ?? 40)}</span><input type="range" min="0" max="100" value={block[name] ?? 40} onChange={(e) => edit({ [name]: Number(e.target.value) }, `${name} ${block.id}`)} /></label>, grows = block.speedTo !== undefined || block.sizeTo !== undefined;
  return <div className="row">
    <Path shape={block.shape} size={(block.size ?? 40) / 100} />
    <label className="field"><span>Movement</span><select value={block.shape} onChange={(e) => edit({ shape: Number(e.target.value) })}>{SHAPES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
    {slide(grows ? 'Speed at the start' : 'Speed', 'speed')}{grows && slide('Speed at the end', 'speedTo')}{slide(grows ? 'Size at the start' : 'Size', 'size')}{grows && slide('Size at the end', 'sizeTo')}
    <div className="buttons"><button aria-pressed={!!block.reverse} onClick={() => edit({ reverse: !block.reverse })}>Other way round</button><button aria-pressed={grows} onClick={() => edit(grows ? { speedTo: undefined, sizeTo: undefined } : { speedTo: block.speed ?? 40, sizeTo: block.size ?? 40 })}>Changes on the way</button></div>
  </div>;
}
/** The way a moving light goes, as a small drawing. */
function Path({ shape, size }) {
  const at = [(t) => [Math.cos(t), Math.sin(t)], (t) => [Math.cos(t), 0], (t) => [0, Math.cos(t)], (t) => [Math.cos(t), Math.sin(t) / 2], (t) => [Math.cos(t) / 2, Math.sin(t)], (t) => [Math.sin(t), Math.sin(2 * t) / 2], (t) => [Math.sin(2 * t) / 2, Math.sin(t)],
    (t) => { const c = Math.cos(t), s = Math.sin(t), m = Math.max(Math.abs(c), Math.abs(s)); return [c / m * 0.8, s / m * 0.8]; }, (t) => [Math.sin(t), Math.sin(3 * t) / 2], (t) => [Math.sin(3 * t) / 2, Math.sin(t)]][shape];
  if (!at) return null;
  const r = 5 + 21 * size, d = Array.from({ length: 121 }, (_, i) => at(i / 60 * Math.PI).map((v) => (30 + v * r).toFixed(1)).join(' ')).join('L');
  return <svg className="path" viewBox="0 0 60 60" aria-hidden="true"><path d={`M${d}`} /></svg>;
}

/** Red, green, blue plus the amber, white and UV lamps, as one colour for the screen. */
function onScreen(colour, extra) {
  const add = [[0xff7a00, extra >>> 24], [0xffffff, (extra >>> 16) & 255], [0x7b2dff, (extra >>> 8) & 255]];
  return `rgb(${[16, 8, 0].map((s) => Math.min(255, Math.round(((colour >>> s) & 255) + add.reduce((n, [c, x]) => n + ((c >>> s) & 255) * x / 255, 0)))).join(' ')})`;
}
/** How a light looks in an opened show. A UV lamp only answers to the UV part of a colour, other plain lamps only to brightness. */
const seen = ({ level, colour, extra }, track) => {
  const x = level / FULL;
  if (track.kind === 'uv') return [Math.min(1, x) * ((extra >>> 8) & 255) / 255, css('uv')];
  if (track.kind === 'brightness') return [Math.min(1, x), '#ffe3b0'];
  return [(colour & 0xffffff) || extra ? Math.min(1, x) : 0, onScreen(colour, extra)];
};

/** A part of an opened show as a picture: height is brightness, colour is colour. */
function Recording({ show, venue, block, track, last, width }) {
  const ref = useRef(null), key = JSON.stringify([block.from, block.to, block.src, block.level, block.swap]);
  const c = useMemo(() => contentOf(show, venue, block, track), [show, venue, key, track.id]);
  useLayoutEffect(() => {
    const el = ref.current, k = devicePixelRatio, height = 36, g = el.getContext('2d');
    el.width = Math.max(1, width * k); el.height = height * k;
    const n = el.width, per = (c.z - c.a) / n;
    let i = 0;
    for (let x = 0; x < n; x++) {
      const t = c.a + x * per, level = levelAt(c.keys, t);
      while (i < c.colours.length - 1 && c.colours[i].end <= t) i++;
      const hue = c.colours[i] && c.colours[i].start <= t && t < c.colours[i].end ? c.colours[i] : null, f = hue ? (t - hue.start) / (hue.end - hue.start) : 0, part = (a, b, s) => Math.round(((a >>> s) & 255) * (1 - f) + ((b >>> s) & 255) * f);
      g.fillStyle = hue ? onScreen(part(hue.from, hue.to, 16) << 16 | part(hue.from, hue.to, 8) << 8 | part(hue.from, hue.to, 0), (part(hue.fromExtra, hue.toExtra, 24) * 2 ** 24) + (part(hue.fromExtra, hue.toExtra, 16) << 16) + (part(hue.fromExtra, hue.toExtra, 8) << 8)) : '#8b93a5';
      const h = Math.max(1, Math.min(1, level / FULL) * el.height);
      g.fillRect(x, el.height - h, 1, h);
    }
  }, [c, width, last]);
  return <canvas ref={ref} style={{ width: '100%', height: '100%' }} aria-hidden="true" />;
}

/** The colours in a recorded part. Each can be exchanged for another one. */
function Swaps({ show, venue, block, track, set }) {
  const [open, setOpen] = useState(null), list = useMemo(() => originalColours(show, venue, block), [show, venue, block.src.track, block.src.at, block.from, block.to, track.id]).slice(0, 12);
  if (!list.length) return <p className="soft">Its colours come from “All lights”.</p>;
  const swap = block.swap ?? {};
  return <fieldset><legend>{open ? 'Take this colour instead' : 'Colours in this part. Click one to change it'}</legend><div className="swatches">
    {open ? <>{[...PALETTE, ...track.lamps].map((c) => <button key={c} aria-label={c} title={c} style={{ background: css(c) }} onClick={() => { set({ ...swap, [open]: c }); setOpen(null); }} />)}<button className="wide-button" onClick={() => { const { [open]: _, ...rest } = swap; set(rest); setOpen(null); }}>As it was</button></>
      : list.map((c, i) => <button key={c.key} aria-label={`Change colour ${i + 1}`} title="Change this colour" style={{ background: swap[c.key] ? css(swap[c.key]) : onScreen(c.colour, c.extra) }} onClick={() => setOpen(c.key)} />)}
  </div></fieldset>;
}

/** Brightness (0 to 1) and colour of a light in one of our own shows. */
const planned = (plan, track, ms) => (ms < 0 ? [0, ''] : seen({ level: levelAt(plan.keys, ms), ...colourAt(plan.colours, ms) }, track));
function shine(el, level, colour) {
  el.style.background = level > 0 ? `color-mix(in srgb, ${colour} ${Math.round(level * 100)}%, #22262f)` : '';
  el.style.boxShadow = level > 0.05 ? `0 0 ${Math.round(4 + 12 * level)}px ${colour}` : '';
}

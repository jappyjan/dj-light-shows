// The timeline: one row per light, blocks that follow the beat.
import { useEffect, useMemo, useRef, useState } from 'react';
import { beatClock, COLOURS, FULL, lightKeys, tracksOf } from '../core/timeline.js';
import { newId, Note, NumberField, TextField, time, useFrame, useView, Wave } from './parts.jsx';

const HEAD = 190, PALETTE = ['red', 'amber', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'white'];
const css = (name) => (name === 'uv' ? '#7b2dff' : name in COLOURS ? `#${COLOURS[name].toString(16).padStart(6, '0')}` : name);
const MOVES = [['on', 'On', 'Steady light'], ['blink', 'Blink', 'On and off in turns'], ['pulse', 'Pulse', 'Flashes and fades'], ['swell', 'Swell', 'Slowly up and down']];
const EVERY = [[0.5, 'half beat'], [1, 'beat'], [2, '2 beats'], [4, 'bar'], [8, '2 bars'], [16, '4 bars']];
const everyOf = (b) => b.every || (b.move === 'swell' ? 4 : 1);
/** Beats as "bar 3" or "bar 3, beat 2". */
const spot = (beat) => `bar ${Math.floor(beat / 4) + 1}${beat % 4 ? `, beat ${Math.round((beat % 4 + 1) * 100) / 100}` : ''}`;
const long = (beats) => (beats % 4 === 0 ? `${beats / 4} ${beats === 4 ? 'bar' : 'bars'}` : `${Math.round(beats * 100) / 100} ${beats === 1 ? 'beat' : 'beats'}`);

const coloursOf = (b, track) => (track.kind === 'uv' ? ['uv'] : track.kind === 'relay' ? ['#34d399'] : track.kind === 'brightness' ? ['#ffe3b0'] : b.colours?.length ? b.colours : ['white']);

/** The look of a block: its colours in turns, and stripes or slopes for what the light does. */
function skin(b, track, ppb) {
  const step = everyOf(b) * ppb, list = coloursOf(b, track).map(css), images = [];
  const move = track.kind === 'relay' ? 'on' : track.dims ? b.move : b.move === 'on' ? 'on' : 'blink';
  if (step >= 3) {
    if (move === 'blink') images.push(`repeating-linear-gradient(90deg, transparent 0 ${step}px, rgba(10,12,16,.82) ${step}px ${2 * step}px)`);
    if (move === 'pulse') images.push(`repeating-linear-gradient(90deg, transparent 0, rgba(10,12,16,.82) ${step}px)`);
    if (move === 'swell') images.push(`repeating-linear-gradient(90deg, rgba(10,12,16,.82) 0, transparent ${step / 2}px, rgba(10,12,16,.82) ${step}px)`);
  }
  images.push(list.length > 1 && step >= 3 ? `repeating-linear-gradient(90deg, ${list.map((c, i) => `${c} ${i * step}px ${(i + 1) * step}px`).join(', ')})` : `linear-gradient(90deg, ${list[0]}, ${list.at(-1)})`);
  return images.join(', ');
}

export function Shows(props) {
  const { doc, change, show, pick, go } = props;
  const add = () => { const s = { id: newId(), name: `Show ${doc.shows.length + 1}`, song: null, blocks: [] }; change((d) => ({ ...d, shows: [...d.shows, s] })); pick(s.id); };
  if (!tracksOf(doc.lights).some((t) => t.kind !== 'locked' && t.kind !== 'unknown')) return <div className="empty"><h2>First your lights</h2><p>A show needs at least one light that it may switch.</p><button className="main" onClick={() => go('lights')}>Go to the lights</button></div>;
  return (
    <div className="split narrow">
      <aside>
        <h2>Your shows</h2>
        <ul className="list">{doc.shows.map((s) => <li key={s.id}><button aria-current={s === show || undefined} onClick={() => pick(s.id)}><b>{s.name || 'No name'}</b><small>{doc.songs.find((x) => x.guid === s.song)?.title ?? 'No song yet'}</small></button></li>)}</ul>
        <button className="add" onClick={add}>+ New show</button>
      </aside>
      {show ? <Editor key={show.id} {...props} /> : <section className="work"><div className="empty"><h2>Make your first show</h2><p>A show is a row of blocks for every light. You can also start from a song.</p><button className="main" onClick={add}>New show</button></div></section>}
    </div>
  );
}

function Editor({ doc, change, say, show, song: real, sound, waiting, player, playing, pick }) {
  const song = real ?? { first: 0, bpm: 120, ms: 128000 };
  const [ppb, setPpb] = useState(12), [snap, setSnap] = useState(1), [chosen, setChosen] = useState(null), [drag, setDrag] = useState(null), [bars, setBars] = useState(null), [style, setStyle] = useState({ move: 'on', colours: ['blue'], level: 100 });
  const box = useRef(null), head = useRef(null), clockText = useRef(null), lamps = useRef(new Map()), view = useView(box);
  const all = useMemo(() => tracksOf(doc.lights), [doc.lights]), tracks = all.filter((t) => t.kind !== 'locked' && t.kind !== 'unknown'), off = all.filter((t) => t.kind === 'locked'), unused = all.filter((t) => t.kind === 'unknown');
  const beatMs = 60000 / song.bpm, k = ppb / beatMs, wide = song.ms * k, zero = song.first * k, last = Math.floor((song.ms - song.first) / beatMs * 2) / 2;
  const blocks = show.blocks, selected = blocks.find((b) => b.id === chosen), track = selected && tracks.find((t) => t.id === selected.track);

  const setShow = (make, merge) => change((d) => ({ ...d, shows: d.shows.map((s) => (s.id === show.id ? make(s) : s)) }), merge && `${show.id} ${merge}`);
  const setBlocks = (make, merge) => setShow((s) => ({ ...s, blocks: make(s.blocks) }), merge);
  const edit = (more, merge) => { setBlocks((l) => l.map((b) => (b.id === chosen ? { ...b, ...more } : b)), merge); setStyle((s) => ({ ...s, ...Object.fromEntries(Object.entries(more).filter(([n]) => ['move', 'colours', 'level', 'every'].includes(n))) })); };
  const remove = () => { setBlocks((l) => l.filter((b) => b.id !== chosen)); setChosen(null); };
  /** The room around a beat in a row: where the neighbours end and start. */
  const room = (trackId, beat, not) => { let lo = 0, hi = last; for (const b of blocks) if (b.track === trackId && b.id !== not) { if (b.to <= beat + 1e-6) lo = Math.max(lo, b.to); else if (b.from >= beat - 1e-6) hi = Math.min(hi, b.from); else return null; } return [lo, hi]; };
  const beatAt = (e) => (e.clientX - box.current.getBoundingClientRect().left - HEAD + box.current.scrollLeft - zero) / ppb;
  const round = (beat) => Math.round(beat / snap) * snap, clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Dragging only changes a draft. When the mouse is let go it becomes one change, so one undo takes it back.
  const down = (e, t) => {
    if (e.button) return;
    const id = e.target.closest('[data-block]')?.dataset.block, at = beatAt(e), b = blocks.find((x) => x.id === id);
    if (b) { setChosen(id); setDrag({ kind: e.target.dataset.edge ?? 'move', id, at, was: b, from: b.from, to: b.to, room: room(t.id, b.from, id) }); }
    else {
      const from = Math.floor(Math.max(0, at) / snap) * snap, free = room(t.id, Math.max(0, at));
      if (!free || at > last) return;
      setDrag({ kind: 'new', track: t.id, at, start: Math.max(from, free[0]), from: Math.max(from, free[0]), to: Math.min(from + 4, free[1]), room: free });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!drag) return;
    const at = beatAt(e), [lo, hi] = drag.room, d = round(at - drag.at);
    if (drag.kind === 'move') { const size = drag.was.to - drag.was.from, from = clamp(drag.was.from + d, lo, hi - size); setDrag({ ...drag, from, to: from + size }); }
    if (drag.kind === 'end') setDrag({ ...drag, to: clamp(round(drag.was.to + at - drag.at), drag.from + Math.min(snap, 0.5), hi) });
    if (drag.kind === 'start') setDrag({ ...drag, from: clamp(round(drag.was.from + at - drag.at), lo, drag.to - Math.min(snap, 0.5)) });
    if (drag.kind === 'new' && Math.abs(at - drag.at) * ppb > 5) { const x = clamp(round(at), lo, hi); setDrag({ ...drag, from: Math.min(drag.start, x), to: Math.max(drag.start + snap, x) }); }
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    const { from, to } = drag;
    if (drag.kind === 'new') {
      if (to - from < 0.25) return;
      const b = { id: newId(), track: drag.track, from, to, ...style, colours: style.colours.filter((c) => c !== 'uv' || tracks.find((t) => t.id === drag.track).uv) };
      setBlocks((l) => [...l, b]); setChosen(b.id);
    } else if (from !== drag.was.from || to !== drag.was.to) setBlocks((l) => l.map((b) => (b.id === drag.id ? { ...b, from, to } : b)));
  };
  const keys = (e, b) => {
    const [lo, hi] = room(b.track, b.from, b.id) ?? [b.from, b.to], d = { ArrowLeft: -snap, ArrowRight: snap }[e.key];
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    if (!d) return;
    e.preventDefault();
    if (e.shiftKey) { const to = clamp(b.to + d, b.from + Math.min(snap, 0.5), hi); if (to !== b.to) setBlocks((l) => l.map((x) => (x.id === b.id ? { ...x, to } : x)), `size ${b.id}`); }
    else { const from = clamp(b.from + d, lo, hi - (b.to - b.from)); if (from !== b.from) setBlocks((l) => l.map((x) => (x.id === b.id ? { ...x, from, to: from + b.to - b.from } : x)), `move ${b.id}`); }
  };

  // What each light does, from the same code that writes the file for the Denon.
  const plan = useMemo(() => { const clock = beatClock([{ t: Math.round(song.first), bpm: song.bpm }]), end = Math.round(song.ms); return new Map(tracks.map((t) => { const mine = blocks.filter((b) => b.track === t.id); return [t.id, t.kind === 'relay' ? { spans: mine.map((b) => [clock(b.from), clock(b.to)]) } : lightKeys(mine, clock, end, t)]; })); }, [blocks, all, song.first, song.bpm, song.ms]);
  useFrame(player, (ms) => {
    const x = ms * k, el = box.current;
    head.current.style.transform = `translateX(${x}px)`; clockText.current.textContent = `${time(ms)}, ${ms < song.first ? 'before the first beat' : spot(Math.floor((ms - song.first) / beatMs + 1e-6))}`;
    if (player.playing && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - HEAD - 60)) el.scrollLeft = x - 40;
    for (const t of tracks) { const lamp = lamps.current.get(t.id); if (lamp) shine(lamp, plan.get(t.id), t, player.playing || ms > 0 ? ms : -1); }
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
    const b = { ...selected, id: newId(), from: selected.to, to: selected.to + size };
    setBlocks((l) => [...l, b]); setChosen(b.id);
  };
  const copyRow = (to) => {
    const mine = blocks.filter((b) => b.track === selected.track), into = tracks.filter((t) => t.id !== selected.track && t.kind !== 'relay' && (to === 'all' || t.id === to)), ids = new Set(into.map((t) => t.id));
    setBlocks((l) => [...l.filter((b) => !ids.has(b.track)), ...into.flatMap((t) => mine.map((b) => ({ ...b, id: newId(), track: t.id, colours: b.colours?.filter((c) => c !== 'uv' || t.uv) })))]);
    say(`Copied to ${into.length === 1 ? into[0].name : `${into.length} other lights`}`);
  };
  useEffect(() => { const el = box.current, wheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setPpb((p) => clamp(p * Math.exp(-e.deltaY / 200), 2, 60)); }; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); }, []);

  const every = 2 ** Math.max(0, Math.ceil(Math.log2(34 / (ppb * 4)))), from = Math.max(0, Math.floor((view.left - zero) / (ppb * 4) / every) * every), numbers = [];
  for (let bar = from; bar * 4 < last && zero + bar * 4 * ppb < view.left + view.width; bar += every) numbers.push(bar);
  const grid = { backgroundImage: `linear-gradient(90deg, var(--bar-line) 1px, transparent 1px)${ppb >= 8 ? ', linear-gradient(90deg, var(--beat-line) 1px, transparent 1px)' : ''}`, backgroundSize: `${ppb * 4 * (ppb < 3 ? 4 : 1)}px 100%, ${ppb}px 100%`, backgroundPosition: `${zero}px 0` };

  return (
    <section className="work show">
      <div className="row top">
        <TextField label="Name of the show" value={show.name} onChange={(name) => setShow((s) => ({ ...s, name }), 'name')} className="wide" />
        <label className="field wide"><span>Song</span><select value={show.song ?? ''} onChange={(e) => { const id = e.target.value || null; change((d) => ({ ...d, shows: d.shows.map((s) => (s.id === show.id ? { ...s, song: id } : id && s.song === id ? { ...s, song: null } : s)) })); }}><option value="">No song yet</option>{doc.songs.map((s) => <option key={s.guid} value={s.guid}>{s.title} – {s.artist}{doc.shows.some((x) => x.song === s.guid && x !== show) ? ' (now with another show)' : ''}</option>)}</select></label>
        <button onClick={() => { const s = { ...show, id: newId(), name: `${show.name} copy`, song: null, blocks: blocks.map((b) => ({ ...b, id: newId() })) }; change((d) => ({ ...d, shows: [...d.shows, s] })); pick(s.id); }}>Duplicate</button>
        <button className="danger" onClick={() => change((d) => ({ ...d, shows: d.shows.filter((s) => s.id !== show.id) }))}>Delete</button>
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
          {tracks.map((t) => (
            <div className="track" key={t.id}>
              <div className="track-head" title={t.name}><i className="lamp" ref={(el) => { if (el) lamps.current.set(t.id, el); else lamps.current.delete(t.id); }} /><span><b>{t.name}</b><small>{t.kind === 'relay' ? 'Relay' : t.kind === 'uv' && !t.dims ? 'UV, on or off' : t.kind === 'uv' ? 'UV' : t.kind === 'colour' ? 'Colour' : 'Brightness'}</small></span></div>
              <div className="lane" data-track={t.name} style={{ ...grid, width: wide }} onPointerDown={(e) => down(e, t)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
                {[...blocks.filter((b) => b.track === t.id).map((b) => (drag?.id === b.id ? { ...b, from: drag.from, to: drag.to } : b)), ...(drag?.kind === 'new' && drag.track === t.id ? [{ id: 'new', ...style, from: drag.from, to: drag.to }] : [])].filter((b) => b.from < last).map((b) => (
                  <button key={b.id} data-block={b.id} className="block" aria-pressed={b.id === chosen} aria-label={`${t.name}: ${b.move ?? 'on'}, from ${spot(b.from)}, ${long(b.to - b.from)} long`} onFocus={() => setChosen(b.id)} onKeyDown={(e) => keys(e, b)}
                    style={{ left: zero + b.from * ppb, width: Math.max(3, (Math.min(b.to, last) - b.from) * ppb - 1), backgroundImage: skin(b, t, ppb), opacity: t.dims ? 0.45 + 0.55 * (b.level ?? 100) / 100 : 1 }}><i data-edge="start" /><i data-edge="end" /></button>
                ))}
              </div>
            </div>
          ))}
          <div className="over" style={{ left: HEAD, width: wide }}><i ref={head} className="playhead" /></div>
        </div>
      </div>
      {off.length > 0 && <p className="off">Always off, in every show: {off.map((t) => t.name).join(', ')}</p>}
      {unused.length > 0 && <p className="soft tight">Not used in shows: {unused.map((t) => t.name).join(', ')}</p>}

      <section className="inspector" aria-label="Chosen block">
        {selected && track ? <>
          <div className="head"><h3>{track.name}: {spot(selected.from)}, {long(selected.to - selected.from)}</h3><div className="buttons"><button onClick={again}>Once more after it</button>{track.kind !== 'relay' && tracks.filter((t) => t.kind !== 'relay').length > 1 && <select aria-label="Copy this row to another light" value="" onChange={(e) => copyRow(e.target.value)}><option value="" disabled>Copy this row to…</option><option value="all">All other lights</option>{tracks.filter((t) => t.id !== track.id && t.kind !== 'relay').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}<button className="danger" onClick={remove}>Delete block</button></div></div>
          {track.kind === 'relay' ? <p className="soft">The relay is on for as long as this block. Relays have not been tried on a Denon yet.</p> : <div className="row">
            <fieldset><legend>What it does</legend><div className="buttons">{MOVES.filter(([m]) => track.dims || m === 'on' || m === 'blink').map(([m, name, hint]) => <button key={m} title={hint} aria-pressed={(track.dims || selected.move === 'on' ? selected.move : 'blink') === m} onClick={() => edit({ move: m, every: m === 'swell' ? 4 : 1 })}>{name}</button>)}</div></fieldset>
            {track.kind === 'colour' && <fieldset><legend>Colours, several take turns</legend><div className="swatches">{[...PALETTE, ...(track.uv ? ['uv'] : [])].map((c) => { const list = coloursOf(selected, track), n = list.indexOf(c); return <button key={c} aria-pressed={n >= 0} aria-label={c} title={c} style={{ background: css(c) }} onClick={() => edit({ colours: n < 0 ? [...list, c] : list.length > 1 ? list.filter((x) => x !== c) : list })}>{n >= 0 && list.length > 1 ? n + 1 : n >= 0 ? '✓' : ''}</button>; })}</div></fieldset>}
            {(selected.move !== 'on' || (track.kind === 'colour' && coloursOf(selected, track).length > 1)) && <label className="field"><span>Changes every</span><select value={everyOf(selected)} onChange={(e) => edit({ every: Number(e.target.value) })}>{EVERY.map(([n, name]) => <option key={n} value={n}>{name}</option>)}</select></label>}
            {track.dims ? <label className="field"><span>Brightness: {selected.level ?? 100}%</span><input type="range" min="5" max="100" step="5" value={selected.level ?? 100} onChange={(e) => edit({ level: Number(e.target.value) }, `level ${chosen}`)} /></label> : <p className="soft">This lamp can only be on or off.</p>}
          </div>}
        </> : <p className="soft">Click in a row to add a block, or drag to make it longer. Pull a block to move it, pull its edges to change its length. Everything without a block is dark.</p>}
        {blocks.length > 0 && <div className="row repeat"><NumberField label="Repeat the first" value={pattern} min={1} max={128} onChange={setBars} suffix="bars" /><button onClick={repeat} disabled={pattern * 4 >= last}>Repeat until the end of the song</button></div>}
      </section>
    </section>
  );
}

/** Colours one lamp the way the light would look at this moment. */
function shine(el, plan, track, ms) {
  let level = 0, colour = '#34d399';
  if (track.kind === 'relay') level = plan.spans.some(([a, b]) => a <= ms && ms < b) ? 1 : 0;
  else if (ms >= 0) {
    const keys = plan.keys;
    let lo = 0, hi = keys.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (keys[m].t <= ms) lo = m; else hi = m - 1; }
    const a = keys[lo], b = keys[lo + 1] ?? a;
    level = (b.t > a.t ? a.level + (b.level - a.level) * (ms - a.t) / (b.t - a.t) : a.level) / FULL;
    const c = plan.colours.find((x) => x.start <= ms && ms < x.end);
    colour = track.kind === 'brightness' ? '#ffe3b0' : c?.fromExtra ? css('uv') : c ? `#${(c.from & 0xffffff).toString(16).padStart(6, '0')}` : '#ffffff';
  }
  el.style.background = level > 0 ? `color-mix(in srgb, ${colour} ${Math.round(level * 100)}%, #22262f)` : '';
  el.style.boxShadow = level > 0.05 ? `0 0 ${Math.round(4 + 12 * level)}px ${colour}` : '';
}

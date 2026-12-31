// The beat grid: one row for all lights and one per light. A block lies on top of the look of the part.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { effectOf, EFFECTS, effectsFor, fill, isMove, lay, pattern, repeat } from '../core/looks.js';
import { calledBy, choices, firstValue } from '../core/device.js';
import { contentOf, levelAt, lookAt, originalColours } from '../core/original.js';
import { commonTracks, EXTRA, FULL, isEvent, isLook, SHAPES } from '../core/timeline.js';
import { screenColour } from '../core/dmx.js';
import { dimmable, trackName, wireLevel, wireSays, wireValue } from '../core/wired.js';
import { Colours, css, Effects, makeEffect, Movement, PALETTE } from './looks.jsx';
import { Named } from './ranges.jsx';
import { Canvas, Choice, clamp, count, Icon, newId, NumberField, Sheet, Slider, typing, useFrame, useKey, Wave } from './parts.jsx';

const HEAD = 150, INK = 'rgba(10,10,14,.84)', percent = (b) => `${Math.round((b.value ?? 255) / 2.55)}%`, STRENGTH = ['hazer', 'smoke', 'laser'], isValue = (t) => t.kind === 'relay' || t.kind === 'value', dimsHere = (t) => t?.kind === 'relay' && dimmable(t.wire, t.ranges), event = (t) => t && t.kind !== 'none' && isEvent(t);
const EVERY = [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar'], [8, '2 bars']], everyOf = (b) => b.every || (b.move === 'swell' ? 4 : 1);
/** Beats as "bar 3" or "bar 3, beat 2". */
const spot = (at) => { const beat = Math.round(at * 100) / 100; return `bar ${Math.floor(beat / 4) + 1}${beat % 4 ? `, beat ${Math.round((beat % 4 + 1) * 100) / 100}` : ''}`; }, long = (beats) => (beats % 4 === 0 ? count(beats / 4, 'bar') : count(Math.round(beats * 100) / 100, 'beat'));

/** The look of a block: its colours in turns, and stripes or slopes for what the light does. */
function skin(b, track, ppb) {
  if (isMove(b)) return 'linear-gradient(#8f7bff, #8f7bff)';
  const step = everyOf(b) * ppb, own = track.kind === 'uv' ? ['uv'] : b.colours?.length ? b.colours : track.kind === 'brightness' ? ['#ffe3b0'] : ['#c9c9d6'], list = own.map(css), images = [], move = b.move, turn = move === 'blink' ? 2 * step : step;
  if (move === 'off') return 'repeating-linear-gradient(135deg, #17171c 0 6px, #2b2b33 6px 12px)';
  if (move === 'fadein') images.push(`linear-gradient(90deg, ${INK}, transparent)`);
  if (move === 'fadeout') images.push(`linear-gradient(90deg, transparent, ${INK})`);
  if (move === 'strobe') images.push(`repeating-linear-gradient(90deg, transparent 0 3px, ${INK} 3px 6px)`);
  if (step >= 3) {
    if (move === 'blink') images.push(`repeating-linear-gradient(90deg, transparent 0 ${step}px, ${INK} ${step}px ${2 * step}px)`);
    if (move === 'pulse') images.push(`repeating-linear-gradient(90deg, transparent 0, ${INK} ${step}px)`);
    if (move === 'swell') images.push(`repeating-linear-gradient(90deg, ${INK} 0, transparent ${step / 2}px, ${INK} ${step}px)`);
  }
  images.push(list.length > 1 && step >= 3 ? `repeating-linear-gradient(90deg, ${b.blend ? [...list, list[0]].map((c, i) => `${c} ${i * step}px`).join(', ') : list.map((c, i) => `${c} ${i * turn}px ${(i + 1) * turn}px`).join(', ')})` : `linear-gradient(90deg, ${list[0]}, ${list.at(-1)})`);
  return images.join(', ');
}
const onScreen = (colour, extra) => `rgb(${screenColour(colour, extra).join(' ')})`;
/** Brightness as height, colour as colour, from `a` to `z` in milliseconds. */
function paint(g, w, h, a, z, at) {
  for (let x = 0; x < w; x += 2) { const s = at(a + x / w * (z - a)), top = Math.min(1, s.level / FULL) * h; if (top < 0.5) continue; g.fillStyle = s.kind === 'uv' ? css('uv') : (s.colour & 0xffffff) || s.extra ? onScreen(s.colour, s.extra) : '#d8d3c8'; g.fillRect(x, h - top, 2, top); }
}
/** The recorded part of a SoundSwitch show. */
function Recording({ original, venue, block, track }) {
  const key = JSON.stringify([block.from, block.to, block.src, block.level, block.swap]), c = useMemo(() => contentOf(original.show, venue, block, { ...track, id: block.track }), [original, venue, key]);
  return <Canvas height="100%" deps={[c]} draw={(g, w, h) => { let i = 0; paint(g, w, h, c.a, c.z, (t) => { while (i < c.colours.length - 1 && c.colours[i].end <= t) i++; const s = c.colours[i], on = s && s.start <= t && t < s.end; return { level: levelAt(c.keys, t), colour: on ? s.from : 0, extra: on ? s.fromExtra : 0 }; }); }} />;
}

export function Beats({ doc, known, show, setShow, song, part, tracks, rows: lights, everyone, player, beatOf, msOf, last, picture, original, say, cues, go }) {
  const [bars, setBars] = useState(4), [step, setStep] = useState(1), [start, setStart] = useState(Math.floor(part.from / 4) * 4), [chosen, setChosen] = useState(new Set()), [row, setRow] = useState('all'), [brush, setBrush] = useState({ ...EFFECTS.flash.block, level: 100, colours: [] }), [drag, setDrag] = useState(null), [more, setMore] = useState(false), [pat, setPat] = useState(false), [recent, setRecent] = useState({}), [wide, setWide] = useState(600);
  const area = useRef(null), line = useRef(null), nudge = useRef(null), [clip, setClip] = useState([]), follow = useRef(true), from = show.from;
  useEffect(() => { setStart(Math.floor(part.from / 4) * 4); }, [part.id]);
  useLayoutEffect(() => { const el = area.current, go = () => setWide(Math.max(200, el.clientWidth - HEAD)), size = new ResizeObserver(go); size.observe(el); go(); return () => size.disconnect(); }, []);
  const span = bars * 4, ppb = wide / span, end = start + span, limit = Math.max(0, Math.ceil(last / 4) * 4 - span), jump = (b) => { follow.current = false; setStart(clamp(Math.round(b / 4) * 4, 0, limit)); };
  const blocks = show.blocks, common = useMemo(() => commonTracks(tracks, { main: false, cues: !!from && cues.length > 0 }), [tracks, from, cues]), extras = useMemo(() => [...common, ...tracks.filter((t) => t.extra)], [common, tracks]);
  const rows = [everyone, ...lights.flatMap((t) => [t, ...extras.filter((x) => x.row === t.row && (more || blocks.some((b) => b.track === x.id)))]), ...extras.filter((x) => !lights.some((t) => t.row === x.row) && (more || isValue(x) || blocks.some((b) => b.track === x.id)))];
  /** A row that is not below the light it belongs to, so it says whose it is. */
  const alone = (t) => !isLook(t) && t.kind !== 'none' && !lights.some((l) => l.row === t.row);
  const rowOf = (b) => (b.track === 'main' ? 'all' : b.track), trackOf = (b) => rows.find((t) => t.id === rowOf(b)), picked = blocks.filter((b) => chosen.has(b.id)), first = picked[0], track = (first && trackOf(first)) ?? rows.find((t) => t.id === row) ?? everyone, plain = isLook(track) || track.kind === 'none', /* Names only where they are the same for every chosen block. */ sameNames = picked.every((b) => b.track === track.id || JSON.stringify(known.names[b.track]) === JSON.stringify(known.names[track.id])), label = (t) => (t.wire ? t.name : t.extra || (t.of && !isLook(t) && t.kind !== 'none') ? `${t.of}: ${t.name}` : t.name);
  const setBlocks = (make, merge) => setShow((s) => ({ ...s, blocks: make(s.blocks).map((b) => (b.track === 'main' && b.move !== 'original' ? { ...b, track: 'all' } : b)) }), merge);

  /** What a new block in a row is. It takes over what was chosen last. */
  const fresh = (t) => { if (isLook(t) || t.kind === 'none') { const can = effectsFor(t, everyone.moves), b = can.includes(effectOf(brush)) ? brush : makeEffect(can[0], brush); return { ...b, ...(b.every && b.move !== 'swell' ? { every: Math.min(b.every, step < 1 ? step : b.every) } : {}), ...(b.colours ? { colours: b.colours.filter((c) => !(c in EXTRA) || t.lamps?.includes(c)) } : {}) }; } return { ...{ position: { position: doc.positions[0]?.id }, shape: { shape: 0, speed: 40, size: 40 }, cue: { cue: [cues[0]?.id] }, value: { value: firstValue(known.names[t.id]) }, relay: {} }[t.kind], ...recent[isValue(t) ? t.id : t.kind] }; };
  /** A channel that only goes on and off takes no value from another row that is chosen too. */
  const takes = (b, more) => more.value === undefined || trackOf(b)?.kind !== 'relay' || dimsHere(trackOf(b));
  const edit = (more, merge) => { if (picked.length) setBlocks((l) => l.map((b) => (chosen.has(b.id) && takes(b, more) ? { ...b, ...more } : b)), merge && `${first.id} ${merge}`); if (!plain) { const kind = isValue(track) ? track.id : track.kind; setRecent((x) => ({ ...x, [kind]: { ...x[kind], ...more } })); } else if (first?.move !== 'original') setBrush((b) => ({ ...b, ...more })); };
  const choose = (id) => { const b = { level: 100, colours: [], ...makeEffect(id, isMove(brush) || brush.move === 'off' ? { colours: brush.colours, level: brush.level } : brush, step < 1 ? step : 1), ...(brush.colours && id !== 'move' ? { colours: brush.colours } : {}) }; setBrush(b); if (picked.length) setBlocks((l) => { const add = picked.map(({ id: i, track: t, from: f, to, src }) => ({ ...b, id: i, track: t, from: f, to, ...(src && id !== 'move' ? { src } : {}) })); return lay(l, add, chosen); }); };
  const remove = () => { setBlocks((l) => l.filter((b) => !chosen.has(b.id))); setChosen(new Set()); };

  // Dragging only changes a draft. When the mouse is let go it becomes one change, so one undo takes it back.
  const beatAt = (e) => start + (e.clientX - area.current.getBoundingClientRect().left - HEAD) / ppb, snap = (b) => Math.round(b / step) * step;
  const down = (e, t) => {
    if (e.button) return;
    follow.current = false; setRow(t.id);
    const id = e.target.closest('[data-block]')?.dataset.block, at = beatAt(e);
    area.current.setPointerCapture(e.pointerId);
    if (id) {
      let ids = chosen;
      if (e.shiftKey || e.metaKey) { ids = new Set(chosen); if (!ids.delete(id)) ids.add(id); setChosen(ids); return; }
      // What SoundSwitch recorded fills the rows. Dragging over it draws something new on top, unless it was chosen before.
      if (!chosen.has(id) && blocks.find((b) => b.id === id)?.move === 'original') { setDrag({ kind: 'over', id, track: t, at, x: e.clientX }); return; }
      if (!chosen.has(id)) { ids = new Set([id]); setChosen(ids); }
      setDrag({ kind: e.target.dataset.edge ?? 'move', at, ids, by: 0 }); return;
    }
    if (e.shiftKey) { setDrag({ kind: 'box', at, to: at, y: e.clientY, y2: e.clientY, ids: chosen }); return; }
    if (at < 0 || at >= last) return;
    const from = Math.floor(at / step + 1e-6) * step; setChosen(new Set()); setDrag({ kind: 'new', track: t, at, start: from, from, to: Math.min(last, from + step) });
  };
  const move = (e) => {
    if (!drag) return;
    const at = clamp(beatAt(e), start, end);
    if (drag.kind === 'over') { if (Math.abs(e.clientX - drag.x) > 4) { const from = Math.floor(drag.at / step + 1e-6) * step; setChosen(new Set()); setDrag({ kind: 'new', track: drag.track, at: drag.at, start: from, from, to: Math.min(last, from + step) }); } }
    else if (drag.kind === 'new') { const cell = Math.floor(clamp(at, 0, last - 1e-3) / step) * step; setDrag({ ...drag, from: Math.min(drag.start, cell), to: Math.min(last, Math.max(drag.start, cell) + step) }); }
    else if (drag.kind === 'box') setDrag({ ...drag, to: at, y2: e.clientY });
    else setDrag({ ...drag, by: snap(at - drag.at) });
  };
  const moved = (b) => {
    if (!drag?.ids?.has(b.id) || !drag.by || drag.kind === 'box') return b;
    const by = drag.by;
    if (drag.kind === 'move') { const list = blocks.filter((x) => drag.ids.has(x.id)), d = clamp(by, -Math.min(...list.map((x) => x.from)), last - Math.max(...list.map((x) => x.to))); return { ...b, from: b.from + d, to: b.to + d }; }
    if (drag.kind === 'end') return { ...b, to: clamp(b.to + by, b.from + Math.min(step, b.to - b.from), last) };
    const f = clamp(b.from + by, Math.max(0, b.src ? b.from - b.src.at : 0), b.to - Math.min(step, b.to - b.from)); return { ...b, from: f, ...(b.src ? { src: { ...b.src, at: b.src.at + f - b.from } } : {}) };
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.kind === 'over') setChosen(new Set([drag.id]));
    else if (drag.kind === 'new') { const b = { ...fresh(drag.track), id: newId(), track: drag.track.id, from: drag.from, to: drag.to }; setBlocks((l) => lay(l, [b])); setChosen(new Set([b.id])); }
    else if (drag.kind === 'box') { const [a, z] = [Math.min(drag.at, drag.to), Math.max(drag.at, drag.to)], lanes = [...area.current.querySelectorAll('.lane')].filter((el) => { const r = el.getBoundingClientRect(); return r.top < Math.max(drag.y, drag.y2) && r.bottom > Math.min(drag.y, drag.y2); }).map((el) => el.dataset.row); setChosen(new Set([...drag.ids, ...blocks.filter((b) => lanes.includes(rowOf(b)) && b.move !== 'original' && b.from < z && b.to > a).map((b) => b.id)])); }
    else if (drag.by) setBlocks((l) => lay(l, l.filter((b) => drag.ids.has(b.id)).map(moved), drag.ids));
  };
  const copy = () => { if (picked.length) { const at = Math.floor(Math.min(...picked.map((b) => b.from)) / 4) * 4; setClip(picked.map((b) => ({ ...b, by: b.from - at }))); say(`${count(picked.length, 'block')} copied`); } };
  const paste = () => { const list = clip; if (!list.length) return; const now = beatOf(player.position()), at = now >= start && now < end ? Math.floor(now / 4 + 1e-6) * 4 : start, add = list.map(({ by, ...b }) => ({ ...b, id: newId(), from: at + by, to: Math.min(last, at + by + b.to - b.from) })).filter((b) => b.to > b.from && rows.some((t) => t.id === rowOf(b))); setBlocks((l) => lay(l, add)); setChosen(new Set(add.map((b) => b.id))); };
  const cut = () => { const at = Math.round(beatOf(player.position()) / step) * step, hit = picked.filter((b) => at > b.from + 1e-6 && at < b.to - 1e-6); if (!hit.length) return say('First click above the rows, where you want to cut'); setBlocks((l) => l.flatMap((b) => (hit.includes(b) ? [{ ...b, to: at }, { ...b, id: newId(), from: at, ...(b.src ? { src: { ...b.src, at: b.src.at + at - b.from } } : {}) }] : [b]))); };
  useKey((e) => {
    if (typing(e) || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (e.metaKey && k === 'c' && picked.length) { e.preventDefault(); copy(); }
    if (e.metaKey && k === 'v' && clip.length) { e.preventDefault(); paste(); }
    if (e.metaKey && k === 'a') { e.preventDefault(); setChosen(new Set(blocks.filter((b) => b.move !== 'original' && b.from < part.to && b.to > part.from).map((b) => b.id))); }
    if (k === 'escape') setChosen(new Set());
    if (!picked.length || e.metaKey) return;
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); }
    const d = { arrowleft: -step, arrowright: step }[k];
    if (d && !e.target.matches('input, [role=slider]')) {
      e.preventDefault();
      // Every press counts from where the blocks were first, so what they only pass on their way stays.
      const size = e.shiftKey, was = nudge.current, on = was && was.out === blocks && was.size === size && was.chosen === chosen ? was : { base: blocks, by: 0, size, chosen }, by = on.by + d, mine = on.base.filter((b) => chosen.has(b.id));
      if ((!size && Math.min(...mine.map((b) => b.from)) + by < 0) || Math.max(...mine.map((b) => b.to)) + by > last || (size && mine.some((b) => b.to + by <= b.from))) return;
      const out = lay(on.base, mine.map((b) => (size ? { ...b, to: b.to + by } : { ...b, from: b.from + by, to: b.to + by })), chosen);
      nudge.current = { ...on, by, out };
      setShow((s) => ({ ...s, blocks: out }), `keys ${first.id}`);
    }
  });
  useFrame(player, (ms) => {
    const b = beatOf(ms);
    if (!player.playing) follow.current = true; else if (follow.current && (b < start || b >= end)) { const to = clamp(Math.floor(b / span) * span, 0, limit); if (to !== start) setStart(to); }
    line.current.style.transform = `translateX(${(b - start) * ppb}px)`; line.current.hidden = b < start || b > end;
  });

  const clear = (l, id, a, z) => { const gap = { id: 'gap', track: id, from: a, to: z }; return lay(l, [{ ...gap, move: 'on' }, { ...gap, move: 'move' }]).filter((b) => b.id !== 'gap'); };
  /** The part without what was drawn there before. What SoundSwitch recorded stays between the new blocks. */
  const room = (l, id, kind) => [...l.filter((b) => b.move === 'original'), ...lay(l.filter((b) => b.move !== 'original'), [{ id: 'gap', track: id, from: part.from, to: part.to, move: kind }]).filter((b) => b.id !== 'gap')];
  const pour = (every, size) => { const t = plain ? track : everyone, b = fresh(t), add = fill((f, to) => ({ ...b, ...(b.every && every && b.move !== 'swell' ? { every: Math.min(b.every, to - f) } : {}), id: newId(), track: t.id, from: f, to }), part.from, part.to, every || part.to - part.from, size || part.to - part.from); setBlocks((l) => lay(room(l, t.id, isMove(b) ? 'move' : 'on'), add)); setChosen(new Set()); };
  const short = ['pulse', 'fadein', 'fadeout'].includes(brush.move) ? 1 : 0.5;
  const drawn = [...blocks.map(moved), ...(drag?.kind === 'new' ? [{ ...fresh(drag.track), id: 'new', track: drag.track.id, from: drag.from, to: drag.to }] : [])].filter((b) => b.to > start && b.from < end).sort((a, b) => (b.move === 'original') - (a.move === 'original'));
  /** What these bars have, and which of it only runs where it has a block. */
  const here = blocks.filter((b) => b.move !== 'original' && b.from < end && b.to > start), risky = [...new Set(here.map(trackOf).filter((t) => t && (t.risky || t.kind === 'relay')).map(trackName))];
  const recorded = first?.move === 'original', shown = first ?? (plain ? fresh(track) : null), can = plain ? effectsFor(track, everyone.moves) : [];

  return <div className="beats">
    <div className="grid-side">
      <div className="line"><span className="seg small"><button aria-label="Bars before" disabled={start <= 0} onClick={() => jump(start - span)}><Icon n="back" size={16} /></button><button aria-label="Bars after" disabled={start >= limit} onClick={() => jump(start + span)}><Icon n="next" size={16} /></button></span>
        <Choice small label="Bars on the screen" value={bars} onChange={(b) => { setBars(b); setStart((s) => clamp(s, 0, Math.max(0, Math.ceil(last / 4) * 4 - b * 4))); }} list={[[2, '2'], [4, '4'], [8, '8 bars']]} /><Choice small label="Step" value={step} onChange={setStep} list={[[1, '1'], [0.5, '½'], [0.25, '¼ beat']]} />
        <button onClick={() => { setBlocks((l) => repeat(l, start, span, start, part.to, newId)); say(`Repeats to the end of ${part.name}${risky.length ? `. Also ${risky.join(', ')}` : ''}`); }} disabled={end >= part.to || !here.length} title={end >= part.to ? `There is nothing after these bars in ${part.name}` : !here.length ? 'There are no blocks in these bars' : undefined}>Repeat these bars</button>
        <button onClick={() => setPat(true)} disabled={!plain} title={plain ? undefined : 'Choose the row of a light first'}>Pattern…</button><span className="grow" /><button aria-pressed={more} onClick={() => setMore(!more)}>More rows</button></div>
      <div className="grid" ref={area} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} style={{ '--beat': `${ppb}px`, '--head': `${HEAD}px`, '--cell': `${ppb * step}px` }}>
        <div className="ruler" onPointerDown={(e) => { const b = beatAt(e); if (b >= start) player.seek(msOf(b)); }}><span className="corner">{part.name}</span><Wave audio={song.mp3 ? player.audio : null} from={msOf(start)} to={msOf(end)} height={34} />{Array.from({ length: bars }, (_, i) => <b key={i} style={{ left: HEAD + i * 4 * ppb + 5 }}>{start / 4 + i + 1}</b>)}</div>
        {rows.map((t) => <div key={t.id} className={`row${t.extra && !alone(t) ? ' sub' : ''}${t.id === row ? ' on' : ''}`}>
          <button className="row-head" title={label(t)} aria-pressed={t.id === row} onClick={() => { setRow(t.id); setChosen(new Set()); }}>{t.part ?? t.name}{t.part ? <small>{t.whose}</small> : alone(t) && t.of && <small>{t.of}</small>}</button>
          <div className={`lane${effectsFor(t, everyone.moves).includes('move') && isLook(t) ? ' two' : ''}`} data-row={t.id} data-track={label(t)} onPointerDown={(e) => down(e, t)}>
            {picture && isLook(t) && (t.id !== 'all' || from) && <Canvas className="under" height="100%" deps={[picture, start, end, song.bpm, song.first, t.id]} draw={(g, w, h) => paint(g, w, h, msOf(start), msOf(end), (ms) => ({ ...(ms < 0 ? { level: 0 } : lookAt(picture.show, picture.venue, t.id === 'all' ? 'main' : t.id, ms)), kind: t.kind }))} />}
            <span className="cells" style={{ backgroundPositionX: 0 }} />
            {part.from > start && <i className="outside" style={{ left: 0, width: (part.from - start) * ppb }} />}{part.to < end && <i className="outside" style={{ left: (part.to - start) * ppb, right: 0 }} />}
            {drawn.filter((b) => rowOf(b) === t.id).map((b) => {
              // A position or switch counts until the next one, so that is how long it is drawn.
              const to = event(t) ? Math.min(last, ...blocks.filter((x) => x.track === t.id && x.id !== b.id && x.from > b.from).map((x) => x.from)) : b.to, a = b.move === 'original' ? Math.max(b.from, start) : b.from, z = b.move === 'original' ? Math.min(to, end) : to, text = isLook(t) || t.kind === 'none' ? (isMove(b) ? SHAPES[b.shape] ?? 'Still' : null) : words(b, t, doc.positions, cues, known.names[t.id]), size = Math.max(3, (z - a) * ppb - 1);
              return <button key={b.id} data-block={b.id} className={`block ${b.move === 'original' ? 'original' : isMove(b) ? 'moves' : ''}${text ? ' says' : ''}`} aria-pressed={chosen.has(b.id)} aria-label={`${label(t)}: ${text ?? (b.move === 'original' ? 'SoundSwitch part' : EFFECTS[effectOf(b)]?.name ?? 'On')}, ${spot(b.from)}, ${event(t) ? 'until the next one' : long(b.to - b.from)}`} onFocus={(e) => { if (e.target.matches(':focus-visible') && !chosen.has(b.id)) { setChosen(new Set([b.id])); setRow(t.id); } }} style={{ left: (a - start) * ppb, width: size, ...(b.move === 'original' ? {} : { backgroundImage: text && !isMove(b) ? undefined : skin(b, t, ppb), opacity: isLook(t) && t.dims && !isMove(b) ? 0.45 + 0.55 * (b.level ?? 100) / 100 : dimsHere(t) ? 0.7 + 0.3 * wireLevel(t.wire, b.value ?? 255, t.ranges) : 1 }) }}>
                {b.move === 'original' && original && <Recording original={original} venue={from.venue} track={t} block={{ ...b, from: a, to: z, src: { ...b.src, at: b.src.at + a - b.from } }} />}{text && size > 24 && <span>{text}</span>}{!event(t) && <><i data-edge="start" /><i data-edge="end" /></>}</button>;
            })}
          </div></div>)}
        <div className="over-grid" style={{ height: 36 + rows.reduce((n, t) => n + (t.extra && !alone(t) ? 28 : 38), 0) }}><i className="playhead" ref={line} /></div>
        {drag?.kind === 'box' && <i className="marquee" style={{ position: 'fixed', left: area.current.getBoundingClientRect().left + HEAD + (Math.min(drag.at, drag.to) - start) * ppb, width: Math.abs(drag.to - drag.at) * ppb, top: Math.min(drag.y, drag.y2), height: Math.abs(drag.y - drag.y2) }} />}
      </div>
    </div>
    <aside className="brush" aria-label="Block">
      <h3>{picked.length > 1 ? count(picked.length, 'block') : label(track)}</h3>
      {(picked.length > 0 || clip.length > 0) && <div className="line">{picked.length > 0 && <><button onClick={copy}>Copy</button><button onClick={cut}>Cut at line</button></>}{clip.length > 0 && <button onClick={paste}>Paste</button>}{picked.length > 0 && <button className="bad" onClick={remove}>Remove</button>}</div>}
      {plain ? <>
        <Effects list={can} all={more} value={shown && !recorded ? effectOf(shown) : null} onChange={choose} extra={first?.src && <button aria-pressed={recorded} onClick={() => edit({ move: 'original' })}>SoundSwitch</button>} />
        {recorded && <Swaps original={original} venue={from.venue} block={first} lamps={track.lamps} set={(swap) => edit({ swap })} />}
        {shown && isMove(shown) ? <Movement value={shown} positions={doc.positions} more={more} onChange={edit} /> : shown && shown.move !== 'off' && <>
          {track.kind === 'colour' && !recorded && <Colours value={shown.colours} many lamps={track.lamps} onChange={(colours) => edit({ colours })} />}
          {!recorded && shown.colours?.length > 1 && <Choice small label="From colour to colour" value={!!shown.blend} onChange={(blend) => edit({ blend })} list={[[false, 'Jump'], [true, 'Flow']]} />}
          {track.dims && <Slider label="Brightness" value={shown.level ?? 100} min={5} onChange={(level) => edit({ level }, 'level')} />}
          {!recorded && (['pulse', 'blink', 'swell'].includes(shown.move) || shown.colours?.length > 1) && <label className="field"><span>Again every</span><select value={everyOf(shown)} onChange={(e) => edit({ every: Number(e.target.value) })}>{EVERY.map(([n, name]) => <option key={n} value={n}>{name}</option>)}</select></label>}
          {shown.move === 'strobe' && track.strobes !== false && <Slider label="Strobe speed" value={shown.strobe || 80} min={5} onChange={(strobe) => edit({ strobe }, 'strobe')} />}</>}
        {!picked.length && <div className="fills" role="group" aria-label={`Fill ${part.name}`}><span>Fill {part.name}</span><button onClick={() => pour(1, short)}>Every beat</button><button onClick={() => pour(2, 1)}>Every 2nd</button><button onClick={() => pour(4, 1)}>Every bar</button><button onClick={() => pour(0, 0)}>Whole part</button><button onClick={() => { setBlocks((l) => clear(l, track.id, part.from, part.to)); setChosen(new Set()); }}>Clear</button></div>}
        {track.risky && <p className="soft">Only runs where it has a block.</p>}{track.id === 'all' && lights.some((t) => t.risky) && <p className="soft">Hazers and lasers need their own block.</p>}
      </> : <Extra {...{ block: first, track, edit, positions: doc.positions, cues, go, ranges: sameNames ? known.names[track.id] : null }} />}
    </aside>
    {pat && <Pattern {...{ track, can: can.filter((x) => !['move', 'blink', 'swell'].includes(x)), brush, part, close: () => setPat(false), put: (steps, last16) => { setBlocks((l) => lay(clear(l, track.id, part.from, part.to), pattern(steps, last16, part.from, part.to, newId).map((b) => ({ ...b, track: track.id })))); setPat(false); setChosen(new Set()); } }} />}
  </div>;
}

/** What a block of a position, movement, switch or channel says. */
const words = (b, t, positions, cues, ranges) => (t.kind === 'position' ? positions.find((p) => p.id === b.position)?.name ?? 'A position' : t.kind === 'shape' ? SHAPES[b.shape] ?? 'A movement' : t.kind === 'cue' ? b.cue.map((c) => cues.find((x) => x.id === c)?.name ?? 'A switch').join(', ') : t.kind === 'relay' ? (t.wire ? wireSays(t.wire, b.value ?? 255, t.ranges) : (b.value ?? 255) > 127 ? 'On' : 'Off') : calledBy(ranges, b.value ?? 255) ?? (STRENGTH.includes(t.does) ? percent(b) : String(b.value ?? 255)));

/** Settings of a position, a movement, a saved switch or a channel. */
function Extra({ block, track, edit, positions, cues, go, ranges }) {
  if (!block) return <p className="soft">Draw in the row to add a block.</p>;
  if (track.kind === 'position') return <><div className="chips">{positions.map((p) => <button key={p.id} aria-pressed={p.id === block.position} onClick={() => edit({ position: p.id })}>{p.name}</button>)}</div><button onClick={() => go('stage')}>Change positions</button></>;
  if (track.kind === 'cue') return <><p className="soft">Stays until the next one.</p><div className="chips">{cues.map((c) => { const on = block.cue.includes(c.id); return <button key={c.id} aria-pressed={on} onClick={() => edit({ cue: !on ? [...block.cue, c.id] : block.cue.length > 1 ? block.cue.filter((x) => x !== c.id) : block.cue })}>{c.name}</button>; })}</div></>;
  if (track.kind === 'relay') {
    const v = block.value ?? 255, w = track.wire, now = w ? wireLevel(w, v, track.ranges) : Number(v > 127), rest = w ? wireLevel(w, 0, track.ranges) : 0;
    if (dimsHere(track)) return <><Slider label={w.kind === 'fan' ? 'Speed' : w.kind === 'other' ? 'Strength' : 'Brightness'} value={Math.round(now * 100)} onChange={(x) => edit({ value: wireValue(w, x / 100, track.ranges) }, 'value')} /><p className="soft">It jumps to this value and stays there for as long as the block. SoundSwitch’s files have no fade for a relay channel. For steps, put blocks with other values after each other.</p></>;
    return <><p className="soft">{now ? 'On' : 'Off'} for as long as the block.{rest ? ' Without a block it is on.' : ''}</p>{v !== 0 && v !== 255 && <><p className="soft">This block still has the value {v}, from when the channel was dimmable.</p><button onClick={() => edit({ value: !now === !w?.low ? 0 : undefined })}>Use the full value</button></>}</>;
  }
  const exact = <NumberField label="Value, 0 to 255" value={block.value ?? 255} min={0} max={255} onChange={(value) => edit({ value }, 'value')} />;
  if (track.kind === 'value' && choices(ranges)) return <><Named ranges={ranges} value={block.value ?? 255} onChange={(value, merge) => edit({ value }, merge)} />{exact}</>;
  if (STRENGTH.includes(track.does)) return <Slider label="Strength" value={Math.round((block.value ?? 255) / 2.55)} min={5} onChange={(v) => edit({ value: Math.round(v * 2.55) }, 'value')} />;
  if (track.kind === 'value') return <>{exact}<Slider label="Value" min={0} max={255} step={1} text={percent(block)} value={block.value ?? 255} onChange={(value) => edit({ value }, 'value')} /></>;
  const grows = block.speedTo !== undefined || block.sizeTo !== undefined, slide = (label, name) => <Slider label={label} value={Math.round(block[name] ?? 40)} onChange={(v) => edit({ [name]: v }, name)} />;
  return <><label className="field"><span>Movement</span><select value={block.shape} onChange={(e) => edit({ shape: Number(e.target.value) })}>{SHAPES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>{slide(grows ? 'Speed at the start' : 'Speed', 'speed')}{grows && slide('Speed at the end', 'speedTo')}{slide(grows ? 'Size at the start' : 'Size', 'size')}{grows && slide('Size at the end', 'sizeTo')}
    <div className="line"><button aria-pressed={!!block.reverse} onClick={() => edit({ reverse: !block.reverse })}>Other way</button><button aria-pressed={grows} onClick={() => edit(grows ? { speedTo: undefined, sizeTo: undefined } : { speedTo: block.speed ?? 40, sizeTo: block.size ?? 40 })}>Changes on the way</button></div></>;
}

/** The colours in a recorded part. Each can be exchanged for another one. */
function Swaps({ original, venue, block, lamps, set }) {
  const [open, setOpen] = useState(null), list = useMemo(() => originalColours(original.show, venue, block), [original, venue, block.src.track, block.src.at, block.from, block.to]).slice(0, 12), swap = block.swap ?? {};
  if (!list.length) return <p className="soft">Its colours come from “All lights”.</p>;
  return <div><p className="soft">{open ? 'Use this colour instead' : 'Click a colour to change it'}</p><div className="dots">{open ? <>{[...PALETTE, ...lamps].map((c) => <button key={c} aria-label={c} title={c} style={{ background: css(c) }} onClick={() => { set({ ...swap, [open]: c }); setOpen(null); }} />)}<button className="word" onClick={() => { const { [open]: _, ...rest } = swap; set(rest); setOpen(null); }}>As it was</button></>
    : list.map((c, i) => <button key={c.key} aria-label={`Change colour ${i + 1}`} style={{ background: swap[c.key] ? css(swap[c.key]) : onScreen(c.colour, c.extra) }} onClick={() => setOpen(c.key)} />)}</div></div>;
}

/** 16 beats that repeat through the part. They become ordinary blocks. */
function Pattern({ track, can, brush, part, close, put }) {
  const none = () => Object.fromEntries(can.map((c) => [c, Array(16).fill(false)])), [main, setMain] = useState(() => { const n = none(); if (n[can[0]]) n[can[0]] = n[can[0]].map((_, i) => i % 4 === 0); return n; }), [end, setEnd] = useState(null), [colours, setColours] = useState(brush.colours ?? []);
  const flip = (set) => (fx, i) => set((s) => Object.fromEntries(Object.entries(s).map(([k, l]) => [k, l.map((v, j) => (j !== i ? v : k === fx ? !v : false))]))), steps = (s) => Object.entries(s).map(([fx, on]) => ({ on, block: { ...makeEffect(fx, { colours, level: brush.level }) } }));
  const table = (s, set, name) => <div className="pattern" role="group" aria-label={name}>{can.map((fx) => <div key={fx}><b>{EFFECTS[fx].name}</b>{s[fx].map((on, i) => <button key={i} aria-pressed={on} aria-label={`${EFFECTS[fx].name}, beat ${i + 1}`} onClick={() => flip(set)(fx, i)}>{i % 4 === 0 ? i / 4 + 1 : ''}</button>)}</div>)}</div>;
  return <Sheet wide title={`Pattern for ${track.name}`} close={close}><p>16 beats that repeat in {part.name}.</p>{table(main, setMain, 'Pattern')}{track.kind === 'colour' && <Colours value={colours} many lamps={track.lamps} onChange={setColours} />}
    <label className="tick"><input type="checkbox" checked={!!end} disabled={part.to - part.from <= 16} onChange={(e) => setEnd(e.target.checked ? structuredClone(main) : null)} />Different ending</label>{end && table(end, setEnd, 'Ending')}
    <div className="foot"><button onClick={close}>Cancel</button><button className="main" onClick={() => put(steps(main), end && steps(end))}>Use it</button></div></Sheet>;
}

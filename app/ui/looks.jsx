// Buttons for looks, effects, colours and movements.
import { useEffect, useMemo, useRef } from 'react';
import { COLOURS, lightKeys, SHAPES } from '../core/timeline.js';
import { levelAt } from '../core/original.js';
import { WAYS } from '../core/dmx.js';
import { EFFECTS, LOOKS } from '../core/looks.js';
import { calm, Slider } from './parts.jsx';

export const PALETTE = ['red', 'amber', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'white'];
const LAMPS = { uv: '#7b2dff', 'white lamp': '#fff4e5', 'amber lamp': '#ff8c1a' };
export const css = (name) => (LAMPS[name] ?? (name in COLOURS ? `#${COLOURS[name].toString(16).padStart(6, '0')}` : name));
const saying = (c) => ({ uv: 'UV', 'white lamp': 'White lamp', 'amber lamp': 'Amber lamp' }[c] ?? c[0].toUpperCase() + c.slice(1));

/** Four lamps that show what a look does. */
export function LookPreview({ look, n = 4 }) {
  const box = useRef(null), plans = useMemo(() => {
    const track = { id: 'x', kind: 'colour', dims: true, lamps: ['uv'] }, clock = (b) => b * 500;
    return [...Array(n)].map((_, i) => lightKeys(LOOKS[look].make(i, 0, 32, track).map((b) => ({ ...b, colours: b.colours ?? [LOOKS[look].tint[i % 2]] })), clock, 16000, track));
  }, [look, n]);
  useEffect(() => {
    let id;
    const go = () => { const t = calm.matches ? 2600 : performance.now() % 16000; [...box.current.children].forEach((el, i) => { const p = plans[i], c = p.colours.find((x) => x.start <= t && t < x.end), l = levelAt(p.keys, t) / 0xffffffa0; el.style.setProperty('--c', c ? (c.fromExtra ? '#7b2dff' : `#${(c.from & 0xffffff).toString(16).padStart(6, '0')}`) : '#fff'); el.style.setProperty('--l', Math.min(1, l).toFixed(2)); }); id = requestAnimationFrame(go); };
    go();
    return () => cancelAnimationFrame(id);
  }, [plans]);
  return <span className="lamps" ref={box} aria-hidden="true">{plans.map((_, i) => <i key={i} />)}</span>;
}
export const Looks = ({ value, onChange, small }) => <div className={`looks${small ? ' small' : ''}`} role="group" aria-label="Look">{Object.entries(LOOKS).map(([id, l]) => <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}><LookPreview look={id} /><b>{l.name}</b></button>)}</div>;

const CURVES = { flash: 'M2 3 13 18H2zM14 3l11 15H14zM26 3l12 15H26z', on: 'M2 3h36v15H2z', strobe: 'M2 3h3v15H2zM9 3h3v15H9zM16 3h3v15h-3zM23 3h3v15h-3zM30 3h3v15h-3z', fadein: 'M2 18 38 3v15z', fadeout: 'M2 3 38 18H2z', off: 'M2 16h36v2H2z', move: 'M20 10C26 1 36 3 36 10S26 19 20 10 4 1 4 10s10 9 16 0', blink: 'M2 3h8v15H2zM18 3h8v15h-8zM34 3h4v15h-4z', swell: 'M2 18Q11-12 20 18T38 18z', original: 'M4 8h3v6H4zM10 4h3v13h-3zM16 7h3v8h-3zM22 3h3v15h-3zM28 6h3v9h-3zM34 9h3v4h-3z' };
export const EffectIcon = ({ fx }) => <svg viewBox="0 0 40 20" width="40" height="20" aria-hidden="true"><path d={CURVES[fx]} fill={fx === 'move' ? 'none' : 'currentColor'} stroke={fx === 'move' ? 'currentColor' : undefined} strokeWidth="2" /></svg>;
/** `list` are the effects this row can do. */
export const Effects = ({ list, value, onChange, all = false, extra = null }) => <div className="fx" role="group" aria-label="Effect">{extra}{Object.entries(EFFECTS).filter(([id, e]) => (all || !e.more) && (id !== 'move' || list.includes('move'))).map(([id, e]) => <button key={id} disabled={!list.includes(id)} aria-pressed={value === id} onClick={() => onChange(id)}><EffectIcon fx={id} />{e.name}</button>)}</div>;

/** Colours. With `many`, several can be chosen and take turns. An empty list is the colour of the look. */
export function Colours({ value, onChange, lamps = [], many = false, own = true }) {
  const list = value ?? [];
  const press = (c) => { if (!many) return onChange([c]); onChange(list.includes(c) ? list.filter((x) => x !== c) : [...list, c]); };
  return <div className="dots" role="group" aria-label="Colour">{own && <button className="own" aria-label="Colour of the look" title="Colour of the look" aria-pressed={!list.length} onClick={() => onChange([])} />}{[...PALETTE, ...lamps].map((c) => { const n = list.indexOf(c); return <button key={c} aria-label={saying(c)} title={saying(c)} aria-pressed={n >= 0} style={{ background: css(c) }} onClick={() => press(c)}>{many && list.length > 1 && n >= 0 ? n + 1 : ''}</button>; })}</div>;
}

/** The way a moving light goes, as a small drawing. */
export function Path({ shape, size = 1 }) {
  const way = WAYS[shape], r = 12 * size, d = Array.from({ length: 81 }, (_, i) => way(i / 40 * Math.PI).map((v) => (16 + v * r).toFixed(1)).join(' ')).join('L');
  return <svg className="path" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d={`M${d}`} /></svg>;
}
/** Where a movement goes, how, how fast and how wide. `value` is { position, shape, speed, size }. `more`: also what is rarely needed. */
export function Movement({ value, onChange, positions, more = false }) {
  // Without a value nothing is chosen: the light moves as in the look.
  const v = { speed: 40, size: 40, ...value }, shapes = more ? SHAPES.map((_, i) => i) : [0, 1, 2, 5];
  return <div className="movement">
    <div className="ways" role="group" aria-label="Movement"><button aria-pressed={!!value && v.shape == null} onClick={() => onChange({ shape: null })}>Still</button>{shapes.map((i) => <button key={i} aria-label={SHAPES[i]} title={SHAPES[i]} aria-pressed={v.shape === i} onClick={() => onChange({ shape: i })}><Path shape={i} /></button>)}</div>
    {v.shape != null && <div className="pair"><Slider label="Speed" value={v.speed} onChange={(speed) => onChange({ speed }, 'speed')} /><Slider label="Size" value={v.size} onChange={(size) => onChange({ size }, 'size')} /></div>}
    <label className="field"><span>Points at</span><select value={v.position ?? ''} onChange={(e) => onChange({ position: e.target.value || undefined })}><option value="">Where it is</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  </div>;
}
/** A new effect. It takes over colours and brightness of the one that was there. */
export function makeEffect(id, before = null, every = null) {
  const { colours, level, blend } = before ?? {}, b = EFFECTS[id].block;
  return { ...b, ...(every && b.every ? { every: id === 'swell' ? 4 : every } : {}), ...(id === 'move' || id === 'off' ? {} : { ...(colours ? { colours } : {}), ...(level !== undefined ? { level } : {}), ...(blend ? { blend } : {}) }) };
}


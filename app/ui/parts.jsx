// Small things that several screens use.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

export const newId = () => crypto.randomUUID();
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const time = (ms) => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const typing = (e) => e.target.matches?.('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select');
/** The person asked the Mac for less movement: nothing flashes then. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

const PATHS = {
  play: 'M7 4.5v15l12.5-7.5z', pause: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z', check: 'M9.6 17.4 4.4 12.2l1.7-1.7 3.5 3.5 8.3-8.3 1.7 1.7z', back: 'M14.8 5.2 8 12l6.8 6.8 1.6-1.6L11.2 12l5.2-5.2z', next: 'M9.2 5.2 7.6 6.8l5.2 5.2-5.2 5.2 1.6 1.6L16 12z',
  close: 'm6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z', undo: 'M9 5 4 10l5 5v-3.6h4.5a3.3 3.3 0 0 1 0 6.6H9v2h4.5a5.3 5.3 0 0 0 0-10.6H9z', redo: 'm15 5 5 5-5 5v-3.6h-4.5a3.3 3.3 0 0 0 0 6.6H15v2h-4.5a5.3 5.3 0 0 1 0-10.6H15z',
  missing: 'M11 5h2v9h-2zM11 16.5h2V19h-2z', none: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z', music: 'M9 5l10-2v12.5a2.8 2.8 0 1 1-2-2.6V7l-6 1.2V17.5a2.8 2.8 0 1 1-2-2.6z', more: 'M5 10.5h3v3H5zM10.5 10.5h3v3h-3zM16 10.5h3v3h-3z', folder: 'M3 6h7l2 2h9v11H3z', find: 'M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.3 4.2-1.4 1.4-4.3-4.2A6.5 6.5 0 1 1 10.5 4zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
  full: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
};
export const Icon = ({ n, size = 20 }) => <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PATHS[n]} /></svg>;

/** A number that can be typed freely. It counts when it makes sense, and jumps back when it does not. */
export function NumberField({ label, value, min, max, step = 1, onChange, onWrong, suffix, className, hidden = false }) {
  const [text, setText] = useState(null), [back, setBack] = useState(false), shown = text ?? String(value);
  const fits = (t) => { const n = Number(t.replace(',', '.')); return t.trim() && Number.isFinite(n) && n >= min && n <= max && (step < 1 || Number.isInteger(n)) ? n : null; }, take = (t) => { const n = fits(t); if (n !== null) onChange(n); };
  const wrong = text !== null && fits(text) === null;
  useEffect(() => { onWrong?.(wrong); return () => { if (wrong) onWrong?.(false); }; }, [wrong]);
  useEffect(() => { if (!back) return; const id = setTimeout(() => setBack(false), 4000); return () => clearTimeout(id); }, [back]);
  return (
    <label className={`field ${className ?? ''}`}>{!hidden && <span>{label}</span>}
      <span className="with-suffix"><input inputMode="decimal" aria-label={hidden ? label : undefined} aria-invalid={wrong || undefined} value={shown} onChange={(e) => { setText(e.target.value); setBack(false); take(e.target.value); }} onBlur={() => { setBack(wrong); setText(null); }}
        onKeyDown={(e) => { const size = step < 1 ? Math.max(step, 0.1) : 1, d = { ArrowUp: size, ArrowDown: -size }[e.key]; if (d) { e.preventDefault(); setText(null); onChange(clamp(Math.round((value + d) * 1000) / 1000, min, max)); } }} />{suffix && <i>{suffix}</i>}</span>
      {(wrong || back) && <small className="wrong" role="status">Use {min} to {max}</small>}
    </label>
  );
}
export const TextField = ({ label, value, onChange, className, ...rest }) => <label className={`field ${className ?? ''}`}><span>{label}</span><input value={value} onChange={(e) => onChange(e.target.value)} {...rest} /></label>;
export const Slider = ({ label, value, unit = '%', min = 0, max = 100, step = 5, onChange, text }) => <label className="field"><span>{label}<i>{text ?? `${value}${unit}`}</i></span><input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text ?? `${value}${unit}`} onChange={(e) => onChange(Number(e.target.value))} /></label>;
/** Buttons of which one is chosen. `list` is [[value, name]]. */
export const Choice = ({ label, value, onChange, list, small }) => <span className={`seg${small ? ' small' : ''}`} role="group" aria-label={label}>{list.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</span>;

/** The top of a panel. When what was clicked went away, the keyboard goes on from here. */
export function Top({ back, title }) {
  const ref = useRef(null);
  useEffect(() => { if (document.activeElement === document.body) ref.current.focus({ preventScroll: true }); }, []);
  return <div className="panel-top"><button ref={ref} className="icon" aria-label="Back" onClick={back}><Icon n="back" /></button><h2>{title}</h2></div>;
}
/** The number on the back of a light. */
export const Display = ({ n, small }) => <span className={`display${small ? ' small' : ''}`} aria-label={`Number ${n}`}><i>A</i>{String(n).padStart(3, '0')}</span>;
/** How something is fixed on the stage. `on` is the name of what it hangs on. */
export const Fixed = ({ place, put, on, off }) => <div className="buttons"><Choice label="How it is fixed" small value={place.hang ? 'hang' : 'stand'} onChange={(v) => put({ hang: v === 'hang' })} list={[['hang', 'Hanging'], ['stand', 'Standing']]} />{on && <button onClick={off}>Take off {on[0].toLowerCase()}{on.slice(1)}</button>}</div>;
/** The exact numbers of a place. */
export const Exact = ({ place, put }) => <div className="exact">{[['Left, right', 'x', -20, 20], ['Height', 'y', 0, 20], ['Front, back', 'z', -20, 20]].map(([label, k, min, max]) => <NumberField key={k} label={label} value={place[k]} min={min} max={max} step={0.01} suffix="m" onChange={(v) => put({ [k]: v, on: null }, k)} />)}{[['Turn', 'turn'], ['Lean', 'lean']].map(([label, k]) => <NumberField key={k} label={label} value={place[k] ?? 0} min={-180} max={180} suffix="°" onChange={(v) => put({ [k]: v }, k)} />)}</div>;

// Everything outside an open sheet cannot be used, so messages have to be inside the top one.
const sheets = [], watching = new Set(), shift = (go) => { go(); for (const f of watching) f(); };
export const useTopSheet = () => useSyncExternalStore((f) => { watching.add(f); return () => watching.delete(f); }, () => sheets.at(-1) ?? null);
/** A window in the window. Escape and a click beside it close it. The keyboard starts at its field or main button, and goes back to where it was. `onKey` gets every key first. */
export function Sheet({ title, close, children, wide, onKey, className = wide ? 'wide' : undefined }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const d = box.current, was = document.activeElement;
    d.showModal(); (d.querySelector('input:not([type=checkbox]), .foot .main:not(:disabled)'))?.focus({ preventScroll: true });
    shift(() => sheets.push(d));
    return () => { d.close(); shift(() => sheets.splice(sheets.indexOf(d), 1)); if (was?.isConnected) was.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={box} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClose={() => { const d = box.current; /* The second Escape in a row closes it by itself. */ if (d?.isConnected && !d.open) { d.showModal(); close(); } }} onKeyDown={(e) => { onKey?.(e); if (e.key !== 'Escape') e.stopPropagation(); }} onMouseDown={(e) => { if (e.target === box.current) { /* The keyboard goes back to where it was, not to the page. */ e.preventDefault(); close(); } }}><div><h2>{title}</h2>{children}</div></dialog>;
}

/** Whether the last thing the person used was the mouse. Then Space plays, also when a button was clicked just before. */
export let mouse = false;
addEventListener('pointerdown', () => { mouse = true; }, true); addEventListener('keydown', (e) => { if (e.key === 'Tab') mouse = false; }, true);
/** The latest version of a function, so that listeners do not have to be renewed. */
export function useLatest(f) { const r = useRef(f); r.current = f; return useCallback((...a) => r.current(...a), []); }
export function useKey(go) { const f = useLatest(go); useEffect(() => { addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [f]); }

/** Calls `draw` with the place in the song: on every frame while it plays, and once whenever something changes. */
export function useFrame(player, draw) {
  const latest = useRef(draw);
  latest.current = draw;
  useLayoutEffect(() => { latest.current(player.position()); });
  useEffect(() => {
    let id = 0;
    const go = () => { latest.current(player.position()); id = player.playing ? requestAnimationFrame(go) : 0; };
    const start = () => { if (!id) id = requestAnimationFrame(go); };
    const stop = player.subscribe(start);
    start();
    return () => { stop(); cancelAnimationFrame(id); };
  }, [player]);
}

/** A canvas that draws again whenever its size or `deps` change. */
export function Canvas({ draw, deps, className, height }) {
  const ref = useRef(null), f = useRef(draw);
  f.current = draw;
  useLayoutEffect(() => {
    const c = ref.current, go = () => { const k = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; c.width = Math.max(1, w * k); c.height = Math.max(1, h * k); const g = c.getContext('2d'); g.scale(k, k); f.current(g, w, h); }, size = new ResizeObserver(go);
    size.observe(c); go();
    return () => size.disconnect();
  }, deps);
  return <canvas ref={ref} className={className} style={{ height }} aria-hidden="true" />;
}
/** The loudness of a stretch of the song. */
export const Wave = ({ audio, from, to, colour, height }) => <Canvas className="wave" height={height} deps={[audio, from, to, colour]} draw={(g, w, h) => {
  g.fillStyle = colour ?? '#8d8d99';
  for (let x = 0; x < w; x += 2) {
    const a = from + x / w * (to - from), b = from + (x + 2) / w * (to - from);
    let top = 0;
    if (audio) for (let i = Math.max(0, Math.floor(a / audio.step)), n = Math.max(i + 1, Math.floor(b / audio.step)); i < n && i < audio.peaks.length; i++) top = Math.max(top, audio.peaks[i]);
    const v = Math.max(2, top * (h - 2));
    g.fillRect(x, (h - v) / 2, 1.5, v);
  }
}} />;

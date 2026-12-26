// Small things that several screens use.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const newId = () => crypto.randomUUID();
export const time = (ms) => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
export const range = (l) => (l.size > 1 ? `${l.address + 1}–${l.address + l.size}` : `${l.address + 1}`);

/** A number that can be typed freely. It counts when it makes sense, and jumps back when it does not. */
export function NumberField({ label, value, min, max, step = 1, onChange, suffix, className }) {
  const [text, setText] = useState(null), shown = text ?? String(value);
  const take = (t) => { const n = Number(t.replace(',', '.')); if (t.trim() && Number.isFinite(n) && n >= min && n <= max && (step < 1 || Number.isInteger(n))) onChange(n); };
  return (
    <label className={`field ${className ?? ''}`}><span>{label}</span>
      <span className="with-suffix"><input inputMode="decimal" value={shown} onChange={(e) => { setText(e.target.value); take(e.target.value); }} onBlur={() => setText(null)}
        onKeyDown={(e) => { const d = { ArrowUp: step < 1 ? 0.1 : 1, ArrowDown: step < 1 ? -0.1 : -1 }[e.key]; if (d) { e.preventDefault(); setText(null); onChange(Math.min(max, Math.max(min, Math.round((value + d) * 1000) / 1000))); } }} />{suffix && <i>{suffix}</i>}</span>
    </label>
  );
}

export function TextField({ label, value, onChange, className, ...rest }) {
  return <label className={`field ${className ?? ''}`}><span>{label}</span><input value={value} onChange={(e) => onChange(e.target.value)} {...rest} /></label>;
}

export const Note = ({ kind = 'info', children }) => <p className={`note ${kind}`}>{children}</p>;

/** Calls `draw` on every frame while the player runs, and once whenever something it uses changes. */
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

/** Which part of a wide area is visible, so that only that is drawn. */
export function useView(ref) {
  const [view, set] = useState({ left: 0, width: 800 });
  useEffect(() => {
    const el = ref.current, look = () => set({ left: el.scrollLeft, width: el.clientWidth }), size = new ResizeObserver(look);
    el.addEventListener('scroll', look, { passive: true });
    size.observe(el);
    return () => { el.removeEventListener('scroll', look); size.disconnect(); };
  }, [ref]);
  return view;
}

/** The song as a picture, with lines for beats and bars. `pxPerMs` is the zoom, `left` where the visible part starts. */
export function Wave({ audio, song, pxPerMs, left, width, height }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const c = ref.current, k = devicePixelRatio;
    c.width = Math.max(1, width * k); c.height = height * k;
    const g = c.getContext('2d');
    g.scale(k, k);
    if (audio) {
      g.fillStyle = '#5b8def';
      for (let x = 0; x < width; x++) {
        const from = Math.floor((left + x) / pxPerMs / audio.step), to = Math.max(from + 1, Math.floor((left + x + 1) / pxPerMs / audio.step));
        let top = 0;
        for (let i = Math.max(0, from); i < to && i < audio.peaks.length; i++) top = Math.max(top, audio.peaks[i]);
        const h = top * (height - 4);
        if (h > 0) g.fillRect(x, (height - h) / 2, 1, h);
      }
    }
    if (song.bpm > 0) {
      const beat = 60000 / song.bpm, px = beat * pxPerMs, start = Math.max(0, Math.floor((left / pxPerMs - song.first) / beat)), end = Math.min(song.ms, (left + width) / pxPerMs);
      for (let i = start; song.first + i * beat <= end; i++) {
        const bar = i % 4 === 0;
        if (!bar && px < 7) continue;
        if (bar && px * 4 < 7 && i % 16) continue;
        g.fillStyle = bar ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.28)';
        g.fillRect(Math.round((song.first + i * beat) * pxPerMs - left), 0, 1, height);
      }
    }
  }, [audio, song.bpm, song.first, song.ms, pxPerMs, left, width, height]);
  return <canvas ref={ref} className="wave" style={{ width, height }} aria-hidden="true" />;
}

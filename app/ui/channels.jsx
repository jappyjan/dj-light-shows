// The plain values of all 512 channels, with the light each of them belongs to. For finding out what a player or a show really sends.
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { channelGroups, groupName, says } from '../core/channels.js';
import { calm } from './parts.jsx';

/** How long a channel stays marked after it changed. */
const MARKED = 1000, SLOW = 500;
/** `values()` gives the 512 values of now, or null. They are asked for all the time. */
export function Channels({ lights, wired, known, values, dim = false }) {
  const groups = useMemo(() => channelGroups(lights, known.names, wired), [lights, wired, known]), box = useRef(null), cells = useRef([]), last = useRef([]), draw = useRef(null);
  // What a channel is can change, so its words are written again then.
  useLayoutEffect(() => {
    const all = Array(512); let i = 0;
    const nodes = box.current.querySelectorAll('.channel');
    for (const g of groups) for (const c of g.channels) { const el = nodes[i++]; all[c.n] = { c, el, value: el.querySelector('b'), text: el.querySelector('small'), was: undefined, until: 0 }; }
    cells.current = all;
  }, [groups]);
  draw.current = () => {
    const now = values(), t = performance.now(), old = last.current;
    for (let n = 0; n < 512; n++) {
      const x = cells.current[n], v = now ? now[n] : null;
      if (!x) continue;
      if (v !== x.was) {
        // Only what was seen with another value before did change. The first values are no change.
        if (v !== null && old[n] !== undefined && old[n] !== v) x.until = t + MARKED;
        x.was = v; if (v !== null) old[n] = v;
        x.value.textContent = v ?? '–'; x.el.style.setProperty('--v', (v ?? 0) / 255);
        const text = v === null ? '' : says(x.c, v); if (x.text.textContent !== text) x.text.textContent = text;
        x.el.classList.toggle('zero', !v);
      }
      const marked = x.until > t;
      if (marked !== x.marked) { x.marked = marked; x.el.classList.toggle('changed', marked); }
    }
  };
  useLayoutEffect(() => { draw.current(); });
  useEffect(() => { let id, last = 0; /* With less movement on the Mac the bars do not flash. */ const go = (t = 0) => { if (!calm.matches || t - last >= SLOW) { last = t; draw.current(); } id = requestAnimationFrame(go); }; go(); return () => cancelAnimationFrame(id); }, []);
  return <div className={`channels${dim ? ' dim' : ''}`} ref={box} tabIndex={0} role="region" aria-label="Channels"><Cells groups={groups} /></div>;
}
const Cells = memo(({ groups }) => groups.map((g) => { const a = g.channels[0].n + 1, z = g.channels.at(-1).n + 1; return <section key={a} className={g.light ? 'used' : 'free'}>
  <h3>{groupName(g)}<small>{a === z ? a : `${a} to ${z}`}</small></h3>
  <ul>{g.channels.map((c) => <li key={c.n} className="channel zero" title={g.light ? `Channel ${c.n + 1}: ${c.name}` : undefined}><i /><span>{c.n + 1}{g.light && <em>{c.name}</em>}</span><b>–</b><small /></li>)}</ul></section>; }));

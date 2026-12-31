// The drawing of a stage and its lights, from the front or from above. Used for setting it up, while editing and live.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { moment } from '../core/motion.js';
import { beam, drawnAs, flickers, KINDS, overhang, partOffset, pictureKind, rail, seen, shownParts, spot, still, widthOf } from '../core/stage.js';
import { calm } from './parts.jsx';

/** A picture of a light, 64 by 64. The lens takes --c (colour) and --l (brightness). */
export function Fixture({ kind, size = 64 }) {
  const body = '#34343b', edge = '#6a6a76', shine = { opacity: 'var(--l,.85)' }, lens = (cx, cy, r) => <g key={`${cx} ${cy}`}><circle cx={cx} cy={cy} r={r} fill="#0c0c10" stroke={edge} strokeWidth="1.5" /><circle cx={cx} cy={cy} r={r - 1.5} fill="var(--c,#fff)" style={shine} /></g>;
  return <svg className="fixture" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">{{
    par: <><path d="M12 14h40v3H12zM13 16v18h4V16zM47 16v18h4V16z" fill={edge} /><circle cx="32" cy="35" r="19" fill={body} stroke={edge} />{[[32, 35], [32, 24.5], [32, 45.5], [22.5, 30], [41.5, 30], [22.5, 40.5], [41.5, 40.5]].map(([x, y]) => lens(x, y, 4.6))}</>,
    bar: <><path d="M10 40h5l-2 9H8zM54 40h-5l2 9h5z" fill={edge} /><rect x="2" y="23" width="60" height="18" rx="3" fill={body} stroke={edge} />{[10.5, 21.25, 32, 42.75, 53.5].map((x) => lens(x, 32, 5))}</>,
    mover: <><rect x="14" y="49" width="36" height="10" rx="2.5" fill={body} stroke={edge} /><path d="M15 49V26q0-3 4-3h1v26zM49 49V26q0-3-4-3h-1v26z" fill={edge} /><rect x="20" y="8" width="24" height="36" rx="8" fill={body} stroke={edge} />{lens(32, 21, 9.5)}<path d="M26 36h12M26 39h12" stroke={edge} strokeWidth="1.5" /></>,
    uv: <><rect x="3" y="20" width="58" height="24" rx="3" fill={body} stroke={edge} /><rect x="8" y="25" width="48" height="5.5" rx="2.7" fill="var(--c,#8f4dff)" style={shine} /><rect x="8" y="33.5" width="48" height="5.5" rx="2.7" fill="var(--c,#8f4dff)" style={shine} /></>,
    lamp: <><path d="M12 14h40v3H12zM16 16h4v14h-4zM44 16h4v14h-4z" fill={edge} /><rect x="14" y="20" width="36" height="32" rx="6" fill={body} stroke={edge} />{lens(32, 36, 12)}</>,
    hazer: <><path d="M8 24q-4-7 4-9 2-8 10-5 7-5 11 3 8 0 5 7" fill="#c9ccd6" style={{ opacity: 'calc(.15 + .75 * var(--l,.5))' }} /><rect x="8" y="29" width="48" height="24" rx="3" fill={body} stroke={edge} /><rect x="14" y="21" width="15" height="9" rx="2" fill={edge} /><path d="M36 36h14M36 41h14M36 46h14" stroke={edge} strokeWidth="2" /><circle cx="20" cy="41" r="4" fill="#0c0c10" stroke={edge} /></>,
    laser: <><rect x="12" y="24" width="40" height="28" rx="3" fill={body} stroke={edge} /><circle cx="32" cy="38" r="8" fill="#0c0c10" stroke={edge} /><circle cx="32" cy="38" r="4" fill="var(--c,#33e06f)" style={shine} /></>,
    derby: <><path d="M12 12h40v3H12z" fill={edge} /><rect x="14" y="14" width="36" height="16" rx="3" fill={body} stroke={edge} /><path d="M12 30h40a20 22 0 0 1-40 0z" fill={body} stroke={edge} />{[[21, 35], [32, 36], [43, 35], [26, 44], [38, 44]].map(([x, y]) => lens(x, y, 4.2))}</>,
    switch: <><rect x="10" y="16" width="44" height="34" rx="4" fill={body} stroke={edge} />{[[22, 27], [42, 27], [22, 40], [42, 40]].map(([x, y]) => <g key={`${x}${y}`}><rect x={x - 6} y={y - 4} width="12" height="8" rx="4" fill="#0c0c10" stroke={edge} /><circle cx={x + 2} cy={y} r="2.6" fill="var(--c,#7ee0a6)" style={shine} /></g>)}</>,
    other: <><rect x="12" y="18" width="40" height="30" rx="4" fill={body} stroke={edge} />{lens(32, 33, 7)}</>,
    strobe: <><path d="M12 12h40v3H12zM12 15h4v16h-4zM48 15h4v16h-4z" fill={edge} /><rect x="6" y="20" width="52" height="28" rx="4" fill={body} stroke={edge} /><rect x="11" y="25" width="42" height="18" rx="2" fill="#0c0c10" stroke={edge} /><rect x="13" y="31" width="38" height="6" rx="3" fill="var(--c,#fff)" style={shine} /></>,
    ball: <><path d="M32 0v13" stroke={edge} strokeWidth="2" /><rect x="26" y="7" width="12" height="7" rx="2" fill={edge} /><circle cx="32" cy="34" r="20" fill="#8d93a6" stroke={edge} /><path d="M13 28h38M12 34h40M13 40h38M18 21h28M18 47h28M32 14v40M23 16q-7 18 0 36M41 16q7 18 0 36" fill="none" stroke={body} strokeWidth="1.4" /><path d="M22 26l5-5M38 41l6-6M28 34l4-4" stroke="#fff" strokeWidth="3" style={{ opacity: 'calc(.25 + .75 * var(--l,.85))' }} /></>,
    fan: <><path d="M22 60h20M32 60V50" stroke={edge} strokeWidth="4" /><circle cx="32" cy="29" r="23" fill={body} stroke={edge} strokeWidth="2.5" /><g className="blades" fill="#c9ccd6">{[0, 120, 240].map((a) => <path key={a} d="M32 29q-10-8-3-19 13 2 3 19z" transform={`rotate(${a} 32 29)`} />)}</g><circle cx="32" cy="29" r="16" fill="none" stroke={edge} /><circle cx="32" cy="29" r="4" fill="#0c0c10" stroke={edge} /></>,
    thing: <><path d="M26 6v9M38 6v9" stroke={edge} strokeWidth="4" /><path d="M20 15h24v12q0 12-12 12t-12-12z" fill={body} stroke={edge} strokeWidth="1.5" /><circle cx="32" cy="26" r="5" fill="var(--c,#7ee0a6)" style={shine} /><path d="M32 39v7q0 8 10 8h8" fill="none" stroke={edge} strokeWidth="3" /></>,
    empty: <circle cx="32" cy="32" r="17" fill="none" stroke={edge} strokeWidth="2.5" strokeDasharray="6 5" />,
  }[kind]}</svg>;
}

const M = 100; // units of the drawing per metre
const WHITE = [255, 255, 255], METAL = '#8b8798', DIM = '#4a4752';
const lattice = (w, h) => { const n = Math.max(1, Math.round(w / h)), s = w / n; return [...Array(n)].map((_, i) => `M${i * s} ${h}L${(i + 0.5) * s} 0L${(i + 1) * s} ${h}`).join(''); };

/** One thing on the stage, drawn around its own middle. */
function Thing({ i, top }) {
  const w = i.w * M * (top ? seen(i, true).part : 1), h = i.h * M, d = i.d * M, k = i.kind;
  if (top) {
    const [ox, oy] = overhang(i).map((x) => x * M), leans = Math.hypot(ox, oy) > 1 && <path stroke={METAL} strokeWidth="5" d={`M0 0L${ox} ${oy}`} />;
    if (k === 'crowd') return <g fill="#26242d" stroke="#3b3843">{heads(w, d).map(([x, y], n) => <circle key={n} cx={x} cy={y} r="14" />)}</g>;
    if (k === 'stand' || k === 'tbar') return <g stroke={METAL} strokeWidth="5" fill="none"><path stroke={DIM} strokeWidth="4" d={`M0 0L0 ${-d / 2}M0 0L${d * 0.43} ${d / 4}M0 0L${-d * 0.43} ${d / 4}`} /><circle r="7" fill="#17161b" />{k === 'tbar' && <path strokeWidth="8" d={`M${ox - w / 2} ${oy}h${w}`} />}{leans}</g>;
    if (k === 'truss') return <g stroke={METAL} strokeWidth="3" fill="none"><path fill="#ffffff08" d={`M${-w / 2} ${-d / 2}h${w}v${d}h${-w}z`} /><path strokeWidth="1.5" transform={`translate(${-w / 2} ${-d / 2})`} d={lattice(w, d)} /></g>;
    return <g fill={{ riser: '#24222b', screen: '#454152' }[k] ?? '#17161b'} stroke={k === 'tower' ? METAL : '#77738a'} strokeWidth="2"><rect x={-w / 2} y={-d / 2} width={w} height={d} rx="3" />{k === 'tower' && <path d={`M${-w / 2} ${-d / 2}L${w / 2} ${d / 2}M${w / 2} ${-d / 2}L${-w / 2} ${d / 2}`} />}{k === 'tower' && leans}{k === 'desk' && <path fill="#2a2830" d={`M${-w * 0.42} ${-d * 0.25}h${w * 0.24}v${d * 0.5}h${-w * 0.24}zM${w * 0.18} ${-d * 0.25}h${w * 0.24}v${d * 0.5}h${-w * 0.24}z`} />}</g>;
  }
  if (k === 'truss') return <g stroke={METAL} strokeWidth="3" fill="none"><path fill="#ffffff06" d={`M${-w / 2} ${-h / 2}h${w}v${h}h${-w}z`} /><path strokeWidth="1.5" transform={`translate(${-w / 2} ${-h / 2})`} d={lattice(w, h)} /></g>;
  if (k === 'tower') return <g stroke={METAL} strokeWidth="3" fill="none" transform="rotate(-90)"><path fill="#ffffff06" d={`M0 ${-w / 2}h${h}v${w}h${-h}z`} /><path strokeWidth="1.5" transform={`translate(0 ${-w / 2})`} d={lattice(h, w)} /></g>;
  if (k === 'stand' || k === 'tbar') return <g stroke={METAL} fill="none" strokeWidth="5"><path d={`M0 0V${-h}`} /><path stroke={DIM} d={`M${-i.d * 35} 0L0 -45L${i.d * 35} 0`} />{k === 'tbar' && <path strokeWidth="7" d={`M${-w / 2} ${-h}H${w / 2}`} />}</g>;
  if (k === 'desk') return <g fill="#08080a" stroke="#77738a" strokeWidth="2"><path stroke="none" d={`M-24 ${-h - 12}q-2-36 11-44-4-24 13-24t13 24q13 8 11 44z`} /><path d={`M${-w / 2} 0L${-w * 0.44} ${-h}H${w * 0.44}L${w / 2} 0z`} /><path fill="#2a2830" d={`M${-w * 0.38} ${-h - 8}h${w * 0.25}v8h${-w * 0.25}zM${w * 0.13} ${-h - 8}h${w * 0.25}v8h${-w * 0.25}zM-18 ${-h - 12}h36v12h-36z`} /></g>;
  if (k === 'speaker') return <g fill="#101014" stroke="#77738a" strokeWidth="2"><rect x={-w / 2} y={-h} width={w} height={h} rx="4" /><circle cy={-h * 0.36} r={Math.min(w * 0.38, h * 0.26)} fill="#1d1c22" /><circle cy={-h * 0.78} r={Math.min(w * 0.2, h * 0.12)} fill="#1d1c22" /></g>;
  if (k === 'screen') return <g stroke="#77738a" strokeWidth="3"><rect x={-w / 2} y={-h} width={w} height={h} fill="#23212b" /><path stroke="none" fill="#ffffff0a" d={`M${-w / 2} ${-h}h${w * 0.6}l${-w * 0.3} ${h}h${-w * 0.3}z`} /></g>;
  if (k === 'crowd') { const n = Math.max(2, Math.round(w / 46)), s = w / n; return <path fill="#050506" fillOpacity=".6" stroke="#5d5a69" strokeWidth="1.5" d={`M${-w / 2} 0${[...Array(n)].map((_, j) => { const up = h * (0.86 + (j * 7) % 5 / 35), x = -w / 2 + j * s, r = Math.min(s * 0.24, h * 0.3); return `L${x} ${-up + r * 2.7}Q${x + s * 0.12} ${-up + r * 2} ${x + s / 2 - r * 0.6} ${-up + r * 1.8}A${r} ${r} 0 1 1 ${x + s / 2 + r * 0.6} ${-up + r * 1.8}Q${x + s * 0.88} ${-up + r * 2} ${x + s} ${-up + r * 2.7}`; }).join('')}L${w / 2} 0z`} />; }
  return <rect x={-w / 2} y={-h} width={w} height={h} rx="3" fill={k === 'riser' ? '#24222b' : '#1a191f'} stroke="#77738a" strokeWidth="2" />;
}
const heads = (w, d) => { const out = [], n = Math.max(1, Math.floor(w / 48)), m = Math.max(1, Math.floor(d / 48)); for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) out.push([(a + 0.5) / n * w - w / 2 + (b % 2 ? 10 : -10), (b + 0.5) / m * d - d / 2]); return out; };

/** The light that a part gives, drawn from its lens downwards. */
function Beam(props) {
  const { kind, fill } = props;
  // Each part has gradients of its own, because they take its colour.
  return <><defs><linearGradient id={`${fill}b`} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".85" /><stop offset=".55" stopColor="currentColor" stopOpacity=".28" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient><radialGradient id={`${fill}g`}><stop stopColor="currentColor" stopOpacity=".75" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient></defs><Ray {...props} /></>;
}
function Ray({ kind, top, fill }) {
  const glow = `url(#${fill}g)`, ray = `url(#${fill}b)`;
  if (kind === 'uv') return <ellipse rx={top ? 150 : 210} ry={top ? 110 : 140} fill={glow} />;
  if (kind === 'hazer') return <g fill={glow}><ellipse cx="-60" cy="-60" rx="190" ry="70" /><ellipse cx="70" cy="-110" rx="150" ry="50" /></g>;
  if (kind === 'laser') return <><g className="rays" stroke="currentColor" strokeWidth="2.5">{FAN.map((a) => <path key={a} d="M0 0V430" transform={`rotate(${a})`} />)}</g><path className="wash" d={top ? 'M-9 6H9L80 240H-80z' : 'M-9 8H9L100 360H-100z'} fill={ray} /></>;
  if (kind === 'derby') return <g className="rays" fill={ray}>{ROUND.map((n) => <path key={n} d={top ? 'M-3 4H3L20 280H-20z' : 'M-3 6H3L22 380H-22z'} transform={`rotate(${(n - 3) * 17})`} />)}</g>;
  if (kind === 'thing') return <circle r="42" fill={glow} />;
  if (kind === 'strobe') return <><ellipse rx={top ? 150 : 190} ry={top ? 110 : 130} fill={glow} />{!top && <path d="M-20 6H20L150 330H-150z" fill={ray} />}</>;
  if (kind === 'ball') return <><circle r="60" fill={glow} opacity=".5" /><g className="rays" fill="currentColor">{SPECKS.map((_, n) => <circle key={n} r={3 + n % 3} />)}</g></>;
  if (kind === 'fan') return <g fill="none" stroke="#bfe3ff" strokeWidth="4" strokeLinecap="round">{[-1, 0, 1].map((n) => <path key={n} d={top ? `M${n * 16} 20q10 16 0 32t0 32` : `M26 ${n * 14 - 6}q16 -9 32 0t32 0`} />)}</g>;
  if (kind === 'other' || kind === 'lamp') return <><ellipse rx="70" ry="70" fill={glow} />{!top && <path d="M-8 6H8L90 330H-90z" fill={ray} />}</>;
  if (top) return <path d={kind === 'mover' ? 'M-5 6H5L40 300H-40z' : 'M-9 6H9L80 240H-80z'} fill={ray} />;
  return <path d={kind === 'bar' ? 'M-46 8H46L140 330H-140z' : kind === 'mover' ? 'M-6 8H6L42 420H-42z' : 'M-9 8H9L100 360H-100z'} fill={ray} />;
}

/** Where the dots of a mirror ball are: how far around it, and how far down, since it hangs near the top of the room. */
const SPECKS = Array.from({ length: 30 }, (_, i) => [i * 2.4, ((i * 7) % 30) / 29]);
const FAN = [-50, -30, -10, 10, 30, 50], ROUND = [0, 1, 2, 3, 4, 5, 6];
/** The patterns in a beam, drawn for this app: 100 by 100 around their middle. They are not the exact pictures in a device. */
const round = (n, go) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${i * 360 / n})`}>{go(i)}</g>), curl = (turns, r) => Array.from({ length: 49 }, (_, i) => { const a = i / 48 * turns * 2 * Math.PI, d = i / 48 * r; return `${i ? 'L' : 'M'}${(d * Math.cos(a)).toFixed(1)} ${(d * Math.sin(a)).toFixed(1)}`; }).join('');
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 7, strokeLinecap: 'round' };
export const GOBOS = {
  dots: round(9, () => <circle cy="-37" r="8" />), blades: round(6, () => <path d="M0 -7Q22 -14 24 -44Q2 -38 0 -7z" />), swirl: <g {...line} strokeWidth="10">{round(3, () => <path d="M0 -4Q30 -12 20 -40" />)}</g>,
  star: <><circle r="7" />{round(5, () => <><circle cy="-19" r="5.5" /><circle cy="-31" r="4.5" /><circle cy="-42" r="3.5" /></>)}</>, circles: <g {...line}>{round(4, () => <circle cy="-23" r="15" />)}</g>, coil: <path {...line} d={curl(3, 44)} />,
  trefoil: <g {...line}>{round(3, () => <path d="M0 0C-30 -22 -20 -46 0 -46S30 -22 0 0z" />)}</g>, ring: <circle {...line} strokeWidth="5" r="41" />, flower: round(6, () => <ellipse cy="-27" rx="10" ry="18" />),
  any: <>{round(3, () => <path d="M-7 -14L9 -18L14 -40L-12 -36z" />)}{round(3, () => <circle cx="20" cy="-12" r="6" />)}</>,
};
/** `images` are pictures that somebody chose for a device of their own: white where the light goes through. They take the colour of the light. */
const Gobos = ({ id, images }) => <>{Object.entries(GOBOS).map(([k, g]) => <symbol key={k} id={`${id}gobo-${k}`} viewBox="-50 -50 100 100" overflow="visible"><g fill="currentColor">{g}</g></symbol>)}
  {images.map((src, n) => <symbol key={src} id={`${id}gobo-own${n}`} viewBox="-50 -50 100 100" overflow="visible"><mask id={`${id}mask${n}`} maskUnits="userSpaceOnUse" x="-50" y="-50" width="100" height="100"><image href={src} x="-50" y="-50" width="100" height="100" /></mask><rect x="-50" y="-50" width="100" height="100" fill="currentColor" mask={`url(#${id}mask${n})`} /></symbol>)}</>;
/** One of them by itself, for choosing it. */
export const GoboIcon = ({ shape, image, size = 30 }) => (image ? <i className="gobo-icon" style={{ width: size, height: size, maskImage: `url(${image})` }} aria-hidden="true" /> : <svg width={size} height={size} viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">{(Object.hasOwn(GOBOS, shape) && GOBOS[shape]) || GOBOS.any}</svg>);

/** Those that are drawn upright, also when they hang. */
const UPRIGHT = ['uv', 'hazer', 'laser', 'ball', 'fan', 'thing'];
/**
 * One view of a stage. `lights` is from onStage() in core/stage.js. `means` says what is known about the values (see explain() in core/picture.js). `frame()` gives a Map from row to what that part does right now (see core/dmx.js), and is asked again while `running`.
 * Everything about changing the stage is in `edit`: { chosen: Set, down, pull, focus, grips, box }. `within` is the stage that has to fit in, when that is another one.
 */
export function StageView({ stage, lights, means = null, view = 'front', frame = null, running = false, edit = null, names = false, zoom = 1, move = [0, 0], dim = false, svgRef, label = 'Stage', children, ghost = null, within = stage }) {
  const id = useId().replaceAll(':', ''), top = view === 'top', mine = useRef(null), svg = svgRef ?? mine, refs = useRef(new Map()), [room, setRoom] = useState([1000, 600]);
  useLayoutEffect(() => { const go = () => { const r = svg.current.getBoundingClientRect(); if (r.width && r.height) setRoom([r.width, r.height]); }, watch = new ResizeObserver(go); watch.observe(svg.current); go(); return () => watch.disconnect(); }, []);
  // Everything fits in at zoom 1, whatever the shape of the space is.
  const [x0, x1, y0, y1] = useMemo(() => bounds(within, top), [within, top]), k = Math.min(room[0] / (x1 - x0), room[1] / (y1 - y0)) * zoom, w = room[0] / k, h = room[1] / k; let left = (x0 + x1) / 2 - w / 2 + move[0] * M, up = top || zoom > 1 ? (y0 + y1) / 2 - h / 2 + move[1] * M : y1 - h + (h - y1 + y0) * 0.3 + move[1] * M;
  const at = (p) => [p.x * M, top ? -p.z * M : -p.y * M], places = useMemo(() => new Map(lights.map((l) => { const p = stage.places[l.id]; return [l.id, p && { ...p, ...spot(stage, p) }]; })), [stage, lights]);
  const kinds = useMemo(() => new Map(lights.flatMap((l) => shownParts(l).map((p) => [p.row, drawnAs(l, p, means ?? undefined)]))), [lights, means]);

  const images = useMemo(() => [...new Set(Object.values(means ?? {}).flatMap((l) => l.flatMap((r) => r.image ?? [])))], [means]);

  // Names of lights that are close to each other go below one another.
  const size = Math.max(12, 13 / k), short = (n) => (n.length > 22 ? `${n.slice(0, 20).trim()}…` : n), levels = new Map(), put = [];
  if (names) { for (const { l, p } of lights.map((l) => ({ l, p: places.get(l.id) })).filter((x) => x.p).sort((a, b) => a.p.x - b.p.x)) { const [x, y] = at(p), half = short(l.name).length * size * 0.29, base = y + (top ? 40 : p.hang ? 64 : 30); let n = 0; while (n < 4 && put.some((o) => Math.abs(o.x - x) < o.half + half && Math.abs(o.y - base - n * size * 1.15) < size)) n++; levels.set(l.id, n); put.push({ x, y: base + n * size * 1.15, half }); } }

  // Names below one another on the floor stay in the picture.
  if (!top && zoom <= 1) up += Math.max(0, Math.min(0.5 * M, Math.max(...put.map((o) => o.y + size * 0.4)) - up - h));

  const draw = useRef(null), quick = useRef(new Map());
  draw.current = () => {
    const now = frame?.() ?? null, t = performance.now();
    for (const l of lights) {
      const place = places.get(l.id);
      if (!place) continue;
      for (const p of l.parts) {
        const el = refs.current.get(p.row), s = now?.get(p.row);
        if (!el) continue;
        const kind = kinds.get(p.row), special = kind === 'hazer' ? Math.max(s?.haze ?? 0, s?.smoke ?? 0, s?.level ?? 0) : kind === 'laser' ? Math.max(s?.laser ?? 0, s?.level ?? 0) : s?.level ?? 0;
        let mem = quick.current.get(p.row); if (!mem) quick.current.set(p.row, mem = still());
        // With less movement wanted, a light that goes on and off quickly stays on in its colour, and the strobe sign says what it really does.
        const calmed = calm.matches && flickers(mem, special, t), flash = (s?.strobe > 0 && special > 0) || calmed, m = s && moment(s, t, calm.matches), on = calmed ? mem.high : special * (m?.on ?? 1), rgb = kind === 'laser' && !(m?.colour && (m.colours || m.colour.some((c) => c !== 255))) ? [51, 224, 111] : (calmed && special <= 0.15 && mem.colour) || (m?.colour ?? WHITE);
        if (special > 0.15) mem.colour = rgb;
        el.style.setProperty('--c', `rgb(${rgb.join(' ')})`); el.style.setProperty('--l', now ? on.toFixed(3) : 0); el.style.color = `rgb(${rgb.join(' ')})`;
        const b = beam(top ? { ...place, turn: 0 } : place, s, view), ray = el.querySelector('.beam');
        ray.style.opacity = now ? (on * (kind === 'hazer' ? 0.7 : 0.95)).toFixed(3) : 0;
        ray.setAttribute('transform', kind === 'fan' && !top && place.x > 0 ? 'scale(-1 1)' /* to the middle, not out of the picture */ : ['uv', 'hazer', 'ball', 'fan', 'thing'].includes(kind) ? '' : `rotate(${b.angle.toFixed(1)}) scale(1 ${b.length.toFixed(2)})`);
        el.dataset.strobe = flash && calm.matches ? 'on' : ''; el.dataset.wash = s?.wash ? 'on' : '';
        // Beams that turn: those in front are brighter than those behind, so it can be seen which way they go.
        if (kind === 'fan') el.querySelector('.blades').setAttribute('transform', `rotate(${(m?.spin ?? 0).toFixed(1)} 32 29)`);
        const rays = ['laser', 'derby', 'ball'].includes(kind) ? ray.querySelector('.rays').children : [];
        for (let i = 0; i < rays.length; i++) {
          const c = m?.colours?.[i % m.colours.length], a = (m?.spin ?? 0) * Math.PI / 180 + i / rays.length * 2 * Math.PI;
          if (kind === 'ball') { const [around, high] = SPECKS[i], turn = around + (m?.spin ?? 0) * Math.PI / 180, far = 70 + 110 * Math.sqrt(1 - (high - 0.4) ** 2 * 1.6); rays[i].setAttribute('transform', `translate(${(far * Math.sin(turn)).toFixed(1)} ${(top ? far * Math.cos(turn) : 210 * high - 15).toFixed(1)})`); rays[i].style.opacity = top ? 0.8 : (0.45 + 0.45 * Math.cos(turn)).toFixed(2); } else if (kind === 'laser') { rays[i].setAttribute('transform', `rotate(${(s?.turn && !calm.matches ? 55 * Math.sin(a) : FAN[i]).toFixed(1)})`); rays[i].style.stroke = c ? `rgb(${c.join(' ')})` : ''; } else { rays[i].setAttribute('transform', `rotate(${(58 * Math.sin(a)).toFixed(1)})`); rays[i].style.opacity = (0.55 + 0.45 * Math.cos(a)).toFixed(2); }
        }
        const gobo = el.querySelector('.gobo'), p0 = s?.pattern && special > 0 ? s.pattern : null, shape = p0 && (p0.image ? `own${images.indexOf(p0.image)}` : Object.hasOwn(GOBOS, p0.shape) ? p0.shape : 'any');
        if (gobo.dataset.shape !== (shape ?? '')) { gobo.dataset.shape = shape ?? ''; if (shape) gobo.firstChild.setAttribute('href', `#${id}gobo-${shape}`); }
        if (shape) gobo.setAttribute('transform', `translate(${(m.sway * 1.1).toFixed(1)} ${top ? 235 : 300}) scale(1 ${(1 / b.length).toFixed(2)}) rotate(${(m.spin + m.sway).toFixed(1)})`);
        const says = s?.text && special > 0 ? s.text : '', text = el.querySelector('.light-says');
        if (text.textContent !== says) text.textContent = says;
      }
    }
  };
  useLayoutEffect(() => { draw.current(); });
  useEffect(() => { if (!running) return; let n; const go = () => { draw.current(); n = requestAnimationFrame(go); }; go(); return () => cancelAnimationFrame(n); }, [running]);

  const things = [...stage.items].sort((a, b) => (top ? a.y + a.h - b.y - b.h : b.z - a.z)), behind = things.filter((i) => i.kind !== 'crowd' || top), crowd = top ? [] : things.filter((i) => i.kind === 'crowd');
  const take = (what, name) => (edit ? { role: 'button', tabIndex: 0, 'aria-label': name, 'aria-pressed': edit.chosen.has(what), 'data-take': what, onPointerDown: (e) => edit.down(e, what, view), onFocus: (e) => { if (e.target.matches(':focus-visible')) edit.focus(what); } } : {});
  const thing = (i, front = false) => { const [x, y] = at(i), on = edit?.chosen.has(i.id), box = top ? above(i) : i.kind === 'truss' ? [-i.w / 2, -i.h / 2, i.w, i.h] : i.kind === 'tower' ? [-i.w / 2, -i.h, i.w, i.h] : [-Math.max(i.w, i.kind === 'stand' ? i.d * 0.8 : 0) / 2, -i.h, Math.max(i.w, i.kind === 'stand' ? i.d * 0.8 : 0), i.h], { angle, part, side } = seen(i, top), thin = top ? 1 : Math.max(0.08, part + side / i.w);
    const place = `translate(${x} ${y}) rotate(${angle}) scale(${thin} 1)`, ring = <rect className="ring" x={box[0] * M - 6} y={box[1] * M - 6} width={box[2] * M + 12} height={box[3] * M + 12} rx="6" vectorEffect="non-scaling-stroke" />;
    // The frame and the grips of the chosen thing are in front of everything, or they could be out of reach.
    if (front) return <g key={`${i.id} grips`} transform={place} className="chosen in-front">{ring}{edit.chosen.size === 1 && edit.grips(i, top).map((g) => <circle key={g.what} className="grip" cx={g.x * M} cy={g.y * M} r={8 / k} vectorEffect="non-scaling-stroke" data-grip={g.what} onPointerDown={(e) => edit.pull(e, i, g.what, view)}><title>{g.what === 'turn' ? 'Turn' : 'Size'}</title></circle>)}</g>;
    return <g key={i.id} transform={place} className={`thing${edit ? ' can' : ''}${on ? ' chosen' : ''}`} {...take(i.id, i.label || KINDS[i.kind].name)}>
      <Thing i={i} top={top} />{edit && ring}
      {i.label && <text y={top ? 5 : -i.h * M / 2 + 6} textAnchor="middle" className="stagename">{i.label}</text>}</g>; };
  return <div className={`stage${dim ? ' dim' : ''}`} data-view={view}><svg ref={svg} viewBox={`${left} ${up} ${w} ${h}`} style={{ fontSize: size }} role={edit ? 'group' : 'img'} aria-label={`${label}, ${top ? 'from above' : 'from the front'}`} onPointerDown={edit ? (e) => edit.down(e, null, view) : undefined}>
    <defs><Gobos id={id} images={images} />
      <linearGradient id={`${id}w`} x2="0" y2="1"><stop stopColor="#1b1a20" /><stop offset="1" stopColor="#0d0c10" /></linearGradient>
      {top && <pattern id={`${id}m`} width={M} height={M} patternUnits="userSpaceOnUse"><path d={`M${M} 0H0V${M}`} fill="none" stroke="#25232b" strokeWidth="2" /></pattern>}
    </defs>
    {top ? <rect x="-10000" y="-10000" width="20000" height="20000" fill={`url(#${id}m)`} /> : <><rect x="-10000" y="-10000" width="20000" height="10000" fill="#15141a" /><rect x="-10000" y="-600" width="20000" height="600" fill={`url(#${id}w)`} /><rect x="-10000" width="20000" height="10000" fill="#232129" /></>}
    {behind.map((i) => thing(i))}
    {lights.map((l) => {
      const p = places.get(l.id);
      if (!p) return null;
      const [x, y] = at(p), wide = widthOf(l) * M, what = `light ${l.id}`, parts = shownParts(l), many = parts.length > 1, size_ = l.wire?.size ?? 1, bar = l.wire ? pictureKind(l) === 'bar' : pictureKind(l, parts[0]) === 'bar' && !many, small = l.wire ? size_ * (bar ? M / 64 : 0.58) : many ? 0.5 : bar ? wide / 64 : 0.58, flip = p.hang && !top, low = !top && (p.hang ? 26 : -4) * size_;
      return <g key={l.id} transform={`translate(${x} ${y})`} className={`lightbox${edit ? ' can' : ''}${edit?.chosen.has(what) ? ' chosen' : ''}${ghost?.has(l.id) ? ' ghost' : ''}`} {...take(what, l.name)}>
        {!top && !p.hang && p.y > 0.05 && !p.on && <path d={`M0 0V${p.y * M}M-24 ${p.y * M}L0 ${p.y * M - 34}L24 ${p.y * M}`} stroke={DIM} strokeWidth="4" fill="none" />}
        <g transform={top ? `rotate(${p.turn})` : undefined}>
          {many && l.wire && (flip || top) && <path d={`M${-wide / 2} 0H${wide / 2}${flip ? parts.map((_, n) => `M${partOffset(l, n) * M} 0V${low - 12 * size_}`).join('') : ''}`} stroke="#6a6a76" strokeWidth="3" fill="none" />}
          {many && !l.wire && <rect x={-wide / 2} y={flip ? -2 : top ? -8 : -12} width={wide} height={top ? 16 : 12} rx="3" fill="#2a2830" stroke="#6a6a76" />}
          {parts.map((part, n) => <g key={part.row} data-row={part.row} transform={`translate(${many ? partOffset(l, n) * M : 0} ${top ? 0 : low})`} ref={(el) => { if (el) refs.current.set(part.row, el); else refs.current.delete(part.row); }} style={{ '--l': 0 }}>
            <g transform={`scale(${small}) ${flip && !UPRIGHT.includes(kinds.get(part.row)) && (!l.wire || bar) ? 'rotate(180)' : ''} translate(-32 ${flip ? -32 : top ? -32 : -52})`}><Fixture kind={kinds.get(part.row)} /></g>
            <path className="strobe" d="M4 -34L-12 -10H-3L-6 12L12 -14H2z" fill="#fff" stroke="#000" />
            <g className="beam" color="inherit"><Beam kind={kinds.get(part.row)} top={top} fill={`${id}${part.row}`} /><g className="gobo" data-shape=""><use x="-46" y="-46" width="92" height="92" /></g></g>
            <text className="light-says" y={top ? 26 : flip ? 34 : 18} fontSize={size * 0.86} textAnchor="middle" />
          </g>)}
        </g>
        {edit && <rect className="ring" x={-wide / 2 - 8} y={top ? -26 * size_ : low - (flip ? 22 : 34) * size_} width={wide + 16} height={(top ? 52 : 50) * size_} rx="8" transform={top ? `rotate(${p.turn})` : undefined} vectorEffect="non-scaling-stroke" />}
        {names && <text y={(top ? 40 : flip ? 60 * size_ + size * 1.15 : 30) + (levels.get(l.id) ?? 0) * size * 1.15} textAnchor="middle" className="stagename">{short(l.name)}</text>}
        {edit?.chosen.has(what) && edit.chosen.size === 1 && <circle className="grip" cx={Math.sin(-(top ? p.turn : (p.lean ?? 0) + (p.hang ? 0 : 180)) * Math.PI / 180) * 90} cy={Math.cos((top ? p.turn : (p.lean ?? 0) + (p.hang ? 0 : 180)) * Math.PI / 180) * 90} r={8 / k} vectorEffect="non-scaling-stroke" data-grip="turn" onPointerDown={(e) => edit.pull(e, l, 'turn', view)}><title>Turn</title></circle>}
      </g>;
    })}
    {crowd.map((i) => thing(i))}
    {things.filter((i) => edit?.chosen.has(i.id)).map((i) => thing(i, true))}
    {edit?.box?.view === view && <rect className="marquee" x={Math.min(edit.box.a[0], edit.box.b[0]) * M} y={-Math.max(edit.box.a[1], edit.box.b[1]) * M} width={Math.abs(edit.box.a[0] - edit.box.b[0]) * M} height={Math.abs(edit.box.a[1] - edit.box.b[1]) * M} vectorEffect="non-scaling-stroke" />}
  </svg>{children}</div>;
}
/** The frame around something as seen from above. The bar of a T-bar that leans is not over its foot. */
function above(i) {
  const [x, y] = overhang(i), half = i.w * seen(i, true).part / 2;
  if (i.kind !== 'tbar') return [-half, -i.d / 2, half * 2, i.d];
  const left = Math.min(-i.d / 2, x - half), up = Math.min(-i.d / 2, y - 0.1);
  return [left, up, Math.max(i.d / 2, x + half) - left, Math.max(i.d / 2, y + 0.1) - up];
}
/** What has to be visible: everything on the stage with some room around it, in units of the drawing. */
function bounds(stage, top) {
  let x0 = -3.5, x1 = 3.5, y0 = top ? -0.5 : 0, y1 = top ? 3 : 3;
  for (const i of stage.items) { const half = Math.max(i.w, top ? i.d : 0) / 2, r = rail(i); x0 = Math.min(x0, i.x - (i.kind === 'crowd' ? Math.min(half, 4) : half), ...(r ?? []).map((p) => p.x)); x1 = Math.max(x1, i.x + (i.kind === 'crowd' ? Math.min(half, 4) : half), ...(r ?? []).map((p) => p.x)); if (top) { y0 = Math.min(y0, i.z - i.d / 2); y1 = Math.max(y1, i.z + i.d / 2); } else y1 = Math.max(y1, i.y + i.h, ...(r ?? []).map((p) => p.y)); }
  for (const p of Object.values(stage.places)) { x0 = Math.min(x0, p.x - 0.5); x1 = Math.max(x1, p.x + 0.5); if (top) { y0 = Math.min(y0, p.z - 0.5); y1 = Math.max(y1, p.z + 0.5); } else y1 = Math.max(y1, p.y); }
  return [(x0 - 0.5) * M, (x1 + 0.5) * M, -(y1 + 0.5) * M, top ? -(y0 - 0.5) * M : 0.45 * M];
}
/** Where the mouse is on the stage, in metres: [across, up or back]. */
export const spotOf = (svg, e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x / M, -p.y / M]; };

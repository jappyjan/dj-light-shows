// The values of a channel by their names, and pictures for them.
import { shareOf, valueFor } from '../core/device.js';
import { Slider } from './parts.jsx';
import { GoboIcon } from './picture.jsx';

/** A colour, a pattern, or nothing. */
export const Mark = ({ r }) => (r.what === 'gobo' ? <GoboIcon shape={r.shape} image={r.image} size={22} /> : r.what === 'colours' ? <i className="swatch many" aria-hidden="true" /> : r.colours?.length ? <i className="swatch" aria-hidden="true" style={{ background: r.colours.length > 1 ? `linear-gradient(90deg, ${r.colours.map((c, i, l) => `${c} ${i / l.length * 100}% ${(i + 1) / l.length * 100}%`).join(', ')})` : r.colours[0] }} /> : null);
/** Choosing a value by its name. Where a range has different speeds, a slider goes through them. */
export function Named({ ranges, value, onChange }) {
  const now = ranges.find((r) => r.from <= value && value <= r.to), slides = now && now.to > now.from && (now.speed || now.what === 'preset'), /* To the right is always more. */ turned = (v) => (now.speed === -1 ? now.from + now.to - v : v);
  return <><div className="named" role="group" aria-label="What it does">{ranges.map((r) => <button key={r.from} aria-pressed={r === now} title={`${r.from} to ${r.to}`} onClick={() => onChange(valueFor(r))}><Mark r={r} /><span>{r.name.replace(/(counter)(clockwise)/i, '$1\u00ad$2')}</span></button>)}</div>
    {slides && <Slider label={now.what === 'preset' ? 'Number' : /strobe|pulse|random|turn|gobo|colour/.test(now.what) ? 'Speed' : now.name} min={now.from} max={now.to} step={1} value={turned(value)} text={now.what === 'preset' ? String(value) : `${Math.round(shareOf(now, value) * 100)}%`} onChange={(v) => onChange(turned(v), 'value')} />}</>;
}

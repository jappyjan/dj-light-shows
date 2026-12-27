// What is connected to a relay box: the list in the panel of the box, and the panel of one connected thing.
import { useState } from 'react';
import { dimmable, isWired, relaysOf, setKind, SIZES, wireFrom, wireName, WIRES } from '../core/wired.js';
import { css, PALETTE } from './looks.jsx';
import { Choice, count, Icon, NumberField, TextField } from './parts.jsx';
import { Fixture } from './picture.jsx';

const picture = (w) => (isWired(w) ? WIRES[w.kind].picture : 'empty'), colour = (w) => ({ '--c': w?.kind === 'uv' ? css('uv') : w?.colour ?? WIRES[w?.kind]?.colour });
const Display = ({ n }) => <span className="display small" aria-label={`Number ${n}`}><i>A</i>{String(n).padStart(3, '0')}</span>;
/** One channel in a list: what is on it, or that nobody said that yet. */
function Row({ r, w, choose, chosen }) {
  const set = isWired(w), says = !w ? 'Say what is connected' : !set ? 'Nothing connected' : null;
  return <button className={!w ? 'ask' : undefined} aria-pressed={chosen} onClick={() => choose(`light ${r.key}`)} style={colour(w)}><Fixture kind={picture(w)} size={26} /><b>{set ? wireName(w, r.channel.name) : r.channel.name || 'Switch'}{says && <small>{says}</small>}</b><Display n={r.light.address + r.channel.at + 1} /></button>;
}
/** The channels of one light, or null when it has no relays. */
export function Connections({ light, wired, choose, known, box }) {
  const list = relaysOf([light]);
  // A project of SoundSwitch only has names, and a relay box can be called anything.
  if (!list.length) return !known && light.parts.every((p) => p.channels.every((c) => c.does === 'other')) ? <section className="wires"><p className="soft">Does it switch lamps or other things on and off?</p><button onClick={box}>It is a relay box</button></section> : null;
  return <section className="wires"><h2>What is connected</h2>{!list.some((r) => wired?.[r.key]) && <p className="soft">{light.parts.every((p) => p.channels.every((c) => c.does === 'relay')) ? 'The box itself is not on the stage. ' : ''}Say what is on each channel, and you see that instead.</p>}
    <ul className="list">{list.map((r) => <li key={r.key}><Row {...{ r, w: wired?.[r.key], choose }} /></li>)}</ul></section>;
}
/** The same below a box in the list of all lights. A box without anything has one line that says what to do. */
export function Below({ light, wired, choose }) {
  const all = relaysOf([light]), left = all.filter((r) => !wired?.[r.key]).length, set = all.filter((r) => isWired(wired?.[r.key]));
  return <>{left > 0 && <button className="hint" onClick={() => choose(`light ${light.id}`)}><Icon n="missing" size={16} />{left === all.length ? 'Say what is connected' : `${count(left, 'channel')} left to set up`}</button>}
    {set.length > 0 && <ul className="list">{set.map((r) => <li key={r.key}><Row {...{ r, w: wired[r.key], choose }} /></li>)}</ul>}</>;
}

/** One relay channel: what is on it, how that looks and where it is. `set(make, merge)` changes everything that is connected in the project. */
export function Wire({ r, wired, ranges, set, place, put, off, remove, back }) {
  const w = wired?.[r.key], it = isWired(w), kind = it && WIRES[w.kind], [picking, setPicking] = useState(!it), more = (x, merge) => set((all) => ({ ...all, [r.key]: { ...all[r.key], ...x } }), merge && `${r.key} ${merge}`), dims = dimmable(w, ranges), from = it && wireFrom(w, ranges);
  const pick = (k) => { set((all) => ({ ...all, [r.key]: setKind(all, r.key, k) })); if (k !== 'none') setPicking(false); }, dots = [['#ffe3b0', 'Warm white'], ...PALETTE.map((c) => [css(c), c[0].toUpperCase() + c.slice(1)])], now = w?.colour ?? kind?.colour;
  return <><div className="panel-top"><button className="icon" aria-label="Back" onClick={back}><Icon n="back" /></button><h2>{it ? wireName(w, r.channel.name) : r.channel.name || 'Switch'}</h2></div>
    <p className="soft">Channel {r.light.address + r.channel.at + 1} of {r.light.name}</p>
    {picking ? <><h2>What is connected?</h2><div className="kinds wired" role="group" aria-label="What is connected"><button aria-pressed={w?.kind === 'none'} onClick={() => pick('none')}><Fixture kind="empty" size={40} /><b>Nothing</b></button>{Object.entries(WIRES).map(([k, t]) => <button key={k} aria-pressed={w?.kind === k} style={colour({ kind: k })} onClick={() => pick(k)}><Fixture kind={t.picture} size={40} /><b>{t.name}</b></button>)}</div>{it && <button onClick={() => setPicking(false)}>Keep {kind.name.toLowerCase()}</button>}</>
      : it && <button className="is" style={colour(w)} onClick={() => setPicking(true)}><Fixture kind={kind.picture} size={40} /><b>{kind.name}</b><span>Change</span></button>}
    {it && !picking && <>
      <TextField label="Name" maxLength={80} value={w.name ?? ''} placeholder={r.channel.name} onChange={(name) => more({ name }, 'name')} />
      {kind.dims ? <div className="switched"><Choice label="How it is switched" small value={dims} onChange={(d) => more({ dims: d })} list={[[false, 'On/off'], [true, 'Dimmable']]} /><p className="soft">{dims ? 'The value says how strong it is, from 0 to 100%. The box must be able to dim this channel.' : from ? `On from the value ${from}.` : 'The device says which values are on.'}</p></div> : null}
      <label className="tick"><input type="checkbox" checked={!!w.low} onChange={(e) => more({ low: e.target.checked || undefined })} />Reversed: on when the value is low</label>{w.low && <p className="soft">It is on by itself. A block turns it {dims ? 'down' : 'off'}.</p>}
      {kind.colour && <div className="field"><span>Colour</span><div className="dots" role="group" aria-label="Colour">{dots.map(([c, name]) => <button key={c} aria-label={name} title={name} aria-pressed={now === c} style={{ background: c }} onClick={() => more({ colour: c })} />)}<input type="color" aria-label="Another colour" title="Another colour" value={now} onChange={(e) => more({ colour: e.target.value }, 'colour')} /></div></div>}
      {kind.most > 1 && <NumberField label="How many on this channel" value={w.count ?? 1} min={1} max={kind.most} onChange={(n) => more({ count: n }, 'count')} />}
      <div className="buttons"><Choice label="Size" small value={w.size ?? 1} onChange={(size) => more({ size })} list={SIZES} /></div>
      {place && <div className="buttons"><Choice label="How it is fixed" small value={place.hang ? 'hang' : 'stand'} onChange={(v) => put({ hang: v === 'hang' })} list={[['hang', 'Hanging'], ['stand', 'Standing']]} />{place.on && <button onClick={off}>Take off</button>}</div>}
      <div className="buttons"><button className="bad" onClick={remove}>Disconnect</button></div>
      {place && <details><summary>Details</summary><div className="exact">{[['Left, right', 'x', -20, 20], ['Height', 'y', 0, 20], ['Front, back', 'z', -20, 20]].map(([label, k, min, max]) => <NumberField key={k} label={label} value={place[k]} min={min} max={max} step={0.01} suffix="m" onChange={(v) => put({ [k]: v, on: null }, k)} />)}<NumberField label="Turn" value={place.turn ?? 0} min={-180} max={180} suffix="°" onChange={(turn) => put({ turn }, 'turn')} /><NumberField label="Lean" value={place.lean ?? 0} min={-180} max={180} suffix="°" onChange={(lean) => put({ lean }, 'lean')} /></div></details>}</>}</>;
}

// What is connected to a relay box: the list in the panel of the box, and the panel of one connected thing.
import { useEffect, useRef, useState } from 'react';
import { DOES } from '../core/lights.js';
import { RISKY } from '../core/timeline.js';
import { dimmable, isWired, relaysOf, setKind, SIZES, wireAt, wireFrom, wireName, WIRES } from '../core/wired.js';
import { css, PALETTE } from './looks.jsx';
import { Choice, count, Display, Exact, Fixed, Icon, NumberField, TextField, Top } from './parts.jsx';
import { Fixture } from './picture.jsx';

const picture = (w) => (isWired(w) ? WIRES[w.kind].picture : 'empty'), colour = (w) => ({ '--c': w?.kind === 'uv' ? css('uv') : w?.colour ?? WIRES[w?.kind]?.colour });
/** What can be on a channel that looks turn on as a UV lamp. */
const LIT = ['lamp', 'spot', 'bar', 'uv', 'strobe'];
/** One channel in a list: what is on it, or that nobody said that yet. */
function Row({ r, w, choose, chosen }) {
  const set = isWired(w), says = !w ? 'Say what is connected' : !set ? 'Nothing connected' : null;
  return <button className={!w ? 'ask' : undefined} aria-pressed={chosen} onClick={() => choose(`light ${r.key}`)} style={colour(w)}><Fixture kind={picture(w)} size={26} /><b>{set ? wireName(w, r.channel.name) : r.channel.name || 'Relay'}{says && <small>{says}</small>}</b><Display small n={r.light.address + r.channel.at + 1} /></button>;
}
/** Whether an unknown light could be a relay box. A project of SoundSwitch only has names, and what is on a box can be called anything, such as "Fan" or "Laser". */
function couldBeBox(light) {
  const all = light.parts.flatMap((p) => p.channels.map((c) => c.does)), kinds = new Set(all.filter((d) => d !== 'other'));
  return all.every((d) => !DOES[d]) && !all.every((d) => d === 'relay') && (kinds.size !== 1 || kinds.has('relay') || (all.includes('other') && !RISKY.test(light.name)));
}
/** The channels of one light, or null when it has no relays. */
export function Connections({ light, wired, choose, known, box }) {
  const list = relaysOf([light]), ask = !known && couldBeBox(light) && <><p className="soft">{list.length ? 'Does every channel switch something?' : 'Does it switch lamps or other things on and off?'}</p><button onClick={box}>It is a relay box</button></>;
  if (!list.length) return ask ? <section className="wires">{ask}</section> : null;
  return <section className="wires"><h2>What is connected</h2>{!list.some((r) => wired?.[r.key]) && <p className="soft">{list.length === light.parts.flatMap((p) => p.channels).length ? 'The box itself is not on the stage. ' : ''}Say what is on each channel, and you see that instead.</p>}
    <ul className="list">{list.map((r) => <li key={r.key}><Row {...{ r, w: wireAt(wired, r), choose }} /></li>)}</ul>{ask}</section>;
}
/** The same below a box in the list of all lights. A box without anything has one line that says what to do. */
export function Below({ light, wired, choose }) {
  const all = relaysOf([light]), left = all.filter((r) => !wireAt(wired, r)).length, set = all.filter((r) => isWired(wireAt(wired, r)));
  return <>{left > 0 && <button className="hint" onClick={() => choose(`light ${light.id}`)}><Icon n="missing" size={16} />{left === all.length ? 'Say what is connected' : `${count(left, 'channel')} left to set up`}</button>}
    {set.length > 0 && <ul className="list">{set.map((r) => <li key={r.key}><Row {...{ r, w: wireAt(wired, r), choose }} /></li>)}</ul>}</>;
}

/** One relay channel: what is on it, how that looks and where it is. `set(make, merge)` changes everything that is connected in the project, `on` is the name of what it hangs on. */
export function Wire({ r, wired, ranges, set, place, put, on, off, remove, back }) {
  const w = wireAt(wired, r), it = isWired(w), kind = it && WIRES[w.kind], [picking, setPicking] = useState(false), open = picking || !it, more = (x, merge) => set((all) => ({ ...all, [r.key]: { ...w, ...all[r.key], ...x } }), merge && `${r.key} ${merge}`), dims = dimmable(w, ranges), from = it && wireFrom(w, ranges);
  const pick = (k) => { set((all) => ({ ...all, [r.key]: setKind(all, r.key, k) })); setPicking(false); }, dots = [['#ffe3b0', 'Warm white'], ...PALETTE.map((c) => [css(c), c[0].toUpperCase() + c.slice(1)])], now = w?.colour ?? kind?.colour;
  // The keyboard goes along between what is connected and the choice.
  const box = useRef(null), was = useRef(open);
  useEffect(() => { if (was.current === open) return; was.current = open; if (document.activeElement === document.body) (box.current.matches('.is') ? box.current : box.current.querySelector('[aria-pressed=true]') ?? box.current.firstChild).focus({ preventScroll: true }); }, [open]);
  return <><Top back={back} title={it ? wireName(w, r.channel.name) : r.channel.name || 'Relay'} />
    <p className="soft">Channel {r.light.address + r.channel.at + 1} of {r.light.name}{r.uv ? '. SoundSwitch knows it as a UV lamp, so looks turn it on' : ''}</p>
    {open ? <><h2>What is connected?</h2><div className="kinds wired" ref={box} role="group" aria-label="What is connected"><button aria-pressed={w?.kind === 'none'} onClick={() => pick('none')}><Fixture kind="empty" size={40} /><b>Nothing</b></button>{Object.entries(WIRES).filter(([k]) => !r.uv || LIT.includes(k)).map(([k, t]) => <button key={k} aria-pressed={w?.kind === k} style={colour({ kind: k })} onClick={() => pick(k)}><Fixture kind={t.picture} size={40} /><b>{t.name}</b></button>)}</div>{it && <button onClick={() => setPicking(false)}>Keep {kind.name[0].toLowerCase() === 'u' ? kind.name : kind.name.toLowerCase()}</button>}</>
      : <button className="is" ref={box} style={colour(w)} onClick={() => setPicking(true)}><Fixture kind={kind.picture} size={40} /><b>{kind.name}</b><span>Change</span></button>}
    {!open && <>
      <TextField label="Name" maxLength={80} value={w.name ?? ''} placeholder={r.channel.name} onChange={(name) => more({ name }, 'name')} />
      {!r.uv && <>{kind.dims ? <div className="switched"><Choice label="How it is switched" small value={dims} onChange={(d) => more({ dims: d })} list={[[false, 'On/off'], [true, 'Dimmable']]} /><p className="soft">{dims ? 'The value says how strong it is, from 0 to 100%. The box must be able to dim this channel.' : from ? `On ${w.low ? 'below' : 'from'} the value ${from}.` : 'The device says which values are on.'}</p></div> : null}
        <label className="tick"><input type="checkbox" checked={!!w.low} onChange={(e) => more({ low: e.target.checked || undefined })} />Reversed: on when the value is low</label>{w.low && <p className="soft">It is on by itself, also without a show. A block turns it {dims ? 'down' : 'off'}.</p>}</>}
      {kind.colour && <div className="field"><span>Colour</span><div className="dots" role="group" aria-label="Colour">{dots.map(([c, name]) => <button key={c} aria-label={name} title={name} aria-pressed={now === c} style={{ background: c }} onClick={() => more({ colour: c })} />)}<input type="color" aria-label="Another colour" title="Another colour" value={now} onChange={(e) => more({ colour: e.target.value }, 'colour')} /></div></div>}
      {kind.most > 1 && <NumberField label="How many on this channel" value={w.count ?? 1} min={1} max={kind.most} onChange={(n) => more({ count: n }, 'count')} />}
      <div className="buttons"><Choice label="Size" small value={w.size ?? 1} onChange={(size) => more({ size })} list={SIZES} /></div>
      {place && <Fixed {...{ place, put, on, off }} />}
      <div className="buttons"><button className="bad" onClick={remove}>Disconnect</button></div>
      {place && <details><summary>Details</summary><Exact {...{ place, put }} /></details>}</>}</>;
}

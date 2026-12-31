// A device of your own, step by step: its name, what the channels do, and what their values look like. A simple light needs only the first two.
import { useEffect, useMemo, useRef, useState } from 'react';
import { plainName, valueFor, whyNot } from '../core/device.js';
import { meaning } from '../core/dmx.js';
import { onStage } from '../core/stage.js';
import { addPart, asLight, copyMode, copyOf, copyPart, copyRun, deviceFromLight, LOOKS_LIKE, movePart, newDevice, newMode, nextRange, patch, removePart, resize, rowsOf, setDoes, setFine, setWhat, toPart, tryValues, wrongRanges } from '../core/making.js';
import { api, on } from './api.js';
import { DeviceSearch } from './devices.jsx';
import { GROUPS, WORDS } from './kinds.js';
import { Choice, count, Icon, newId, NumberField, Sheet, Slider, TextField, useLatest } from './parts.jsx';
import { patternFrom, swapped } from './pattern-picture.js';
import { GOBOS, GoboIcon, StageView } from './picture.jsx';
import { Mark } from './ranges.jsx';

const SHAPES = Object.keys(GOBOS);

/** `start` is { device } to change one, { light } to begin with the channels of a light, or empty. `done` gets the device as it was kept. `for_` is a light it should fit. */
export function MakeDevice({ start = {}, for_ = null, close, done }) {
  const [device, setDevice] = useState(() => start.device ?? (start.light ? deviceFromLight(start.light, newId()) : newDevice(newId(), { name: start.name })));
  const [step, setStep] = useState(start.device ? 'channels' : 'name'), [modeAt, setModeAt] = useState(0), [at, setAt] = useState(null), [part, setPart] = useState(0), [past, setPast] = useState([]), [wrong, setWrong] = useState(null), [leaving, setLeaving] = useState(false), [busy, setBusy] = useState(false), last = useRef(null), [off, setOff] = useState({});
  /** While a number is typed that cannot be, there is no way on: it would jump back to the one before. */
  const wrongIn = (field) => (w) => setOff((o) => (!!o[field] === w ? o : { ...o, [field]: w })), stuck = Object.values(off).some(Boolean);
  const first = useRef(device), [big, setBig] = useState(device.modes.length > 1 || device.modes[0].parts.length > 1), fixed = !!start.device;
  const mode = device.modes[modeAt] ?? device.modes[0], faulty = useMemo(() => faultOf(device), [device]);
  /** Typing into one field is one step back. */
  const put = (next, merge = null) => { if (!merge || last.current !== merge) setPast((p) => [...p.slice(-60), { device, modeAt, part }]); last.current = merge; setDevice(next); setWrong(null); };
  const back = () => { const p = past.at(-1); if (!p) return; last.current = null; setPast(past.slice(0, -1)); setDevice(p.device); setModeAt(p.modeAt); setPart(p.part); if (at !== null && at >= p.device.modes[p.modeAt].size) setAt(null); };
  const undo = useLatest(back), keys = (e) => { if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } };
  useEffect(() => on('menu', (what) => { if (what === 'undo') undo(); }), [undo]);
  const setMode = (make, merge) => put({ ...device, modes: device.modes.map((m, i) => (i === modeAt ? make(m) : m)) }, merge);
  /** While a number is typed, every key counts from what was there before: on the way from 10 to 12 it is 1 for a moment. */
  const setSize = (n, merge) => { const from = last.current === merge && past.length ? past.at(-1).device : device; put({ ...device, modes: device.modes.map((m, i) => (i === modeAt ? resize(from.modes[i], n) : m)) }, merge); };
  // The keyboard goes along to the next page of this window, and back to where it was.
  const seen = useRef({ step, at, leaving });
  useEffect(() => {
    const was = seen.current, box = [...document.querySelectorAll('dialog[open]')].at(-1), to = (what) => box?.querySelector(what)?.focus();
    seen.current = { step, at, leaving };
    if (leaving && !was.leaving) to('.foot button'); else if (was.leaving && !leaving) to('.foot .leave-it, .foot .main'); else if (at !== was.at) to(at === null ? `[aria-label="Values of channel ${was.at + 1}"]` : '.making-main input, .making-main button'); else if (step !== was.step) to(step === 'channels' ? '.making-table select' : 'input');
  }, [step, at, leaving]);
  const leave = () => { if (device !== first.current) setLeaving(true); else close(); };
  const save = async () => { setBusy(true); try { await done(await api.keepDevice(device, for_)); } catch (e) { setWrong(e.message); setBusy(false); } };
  const begin = async (d) => { const whole = await api.wholeDevice(d.id); put(copyOf(whole, newId())); setModeAt(0); setPart(0); setBig(whole.modes.length > 1 || whole.modes[0].parts.length > 1); setStep('name'); };

  const foot = (main) => <div className="foot">{leaving ? <><span className="grow wrong" role="alert">Leave without saving?</span><button onClick={() => setLeaving(false)}>Stay</button><button className="bad" onClick={close}>Leave</button></> : <>{past.length > 0 && <button className="quiet" onClick={back}><Icon n="undo" size={16} />Undo</button>}<span className="grow" />{main}</>}</div>;
  const saving = <button className={step === 'name' ? undefined : 'main'} disabled={!!faulty || busy || stuck} onClick={save}>{fixed ? 'Save' : 'Save device'}</button>, names = <div className="exact"><TextField label="Name" value={device.name} maxLength={80} onChange={(name) => put({ ...device, name }, 'name')} /><TextField label="Maker, if you like" value={device.maker} maxLength={80} onChange={(maker) => put({ ...device, maker }, 'maker')} /></div>;

  if (step === 'name') return <Sheet title="Your own device" close={leave} onKey={keys}>
    <div onKeyDown={(e) => { if (e.key === 'Enter' && device.name.trim() && !stuck) { e.preventDefault(); setStep('channels'); } }}>{names}</div>
    {device.modes.length === 1 ? <NumberField label="How many channels" value={mode.size} min={1} max={512} onWrong={wrongIn('size')} onChange={(n) => setSize(n, 'size')} /> : <p className="soft">{count(device.modes.length, 'mode')}: {device.modes.map((m) => m.name).join(', ')}</p>}
    {device.modes.length === 1 && <p className="soft">It is in the manual, or in the menu of the light.</p>}
    {!start.light && <button onClick={() => setStep('begin')}><Icon n="find" size={16} />Begin with a similar device…</button>}
    {foot(<><button className="leave-it" onClick={leave}>Cancel</button><button className="main" disabled={!device.name.trim() || stuck} onClick={() => setStep('channels')}>Next</button></>)}
  </Sheet>;
  if (step === 'begin') return <Sheet title="Which one is similar?" close={leave}><DeviceSearch put={begin} none={<p>Nothing found.</p>} />{foot(<button onClick={() => setStep('name')}>Back</button>)}</Sheet>;

  const c = at === null ? null : rowsOf(mode)[at]?.channel;
  return <Sheet className="maker" onKey={keys} title={c ? `${device.name}: channel ${at + 1}, ${c.name}` : device.name || 'Your own device'} close={leave}>
    <div className="making">{c ? <Values key={`${modeAt} ${at}`} {...{ mode, c, setMode, wrongIn }} />
      : <><div className="making-main">
        {fixed && names}{fixed && !big && <NumberField label="How many channels" value={mode.size} min={1} max={512} onWrong={wrongIn('size')} onChange={(n) => setSize(n, 'size')} />}
        {big && <Modes {...{ device, put, modeAt, setModeAt: (i) => { setModeAt(i); setPart(0); }, mode, setMode, setSize, wrongIn }} />}
        {big && <Parts {...{ mode, setMode, part, setPart }} />}
        <Table {...{ mode, setMode, part, big, open: setAt }} />
        <div className="line">{!big && <><button disabled={mode.size >= 512} onClick={() => setMode((m) => resize(m, m.size + 1))}><Icon n="plus" size={16} />Channel</button><button onClick={() => setBig(true)}>It has several parts or modes</button></>}</div>
        <CopyRun {...{ mode, setMode }} />
      </div><Preview mode={mode} /></>}</div>
    {(wrong ?? faulty) && <p className={wrong ? 'wrong' : 'soft'} role="status">{wrong ?? faulty}</p>}{!faulty && whyNot(mode) && <p className="soft">You can choose “{mode.name}” for a light that is already there, but not add a new light with it: {whyNot(mode)}.</p>}
    {foot(c ? <button className="main" disabled={stuck} onClick={() => setAt(null)}>Back to the channels</button> : <>{!fixed && <button disabled={stuck} onClick={() => setStep('name')}>Back</button>}<button className="leave-it" onClick={leave}>Cancel</button>{saving}</>)}
  </Sheet>;
}
/** What is still missing, in words, or null. */
function faultOf(d) {
  if (!d.name.trim()) return 'It needs a name';
  for (const m of d.modes) {
    if (!m.name.trim()) return 'A mode needs a name';
    if (d.modes.some((x) => x !== m && x.name.trim() === m.name.trim())) return `Two modes are called ${m.name}`;
    const all = m.parts.flatMap((p) => p.channels), bad = all.find((c) => Object.keys(wrongRanges(c.ranges)).length);
    if (!all.length) return `${d.modes.length > 1 ? `${m.name}: say` : 'Say'} what at least one channel does`;
    if (bad) return `Check the values of channel ${bad.at + 1}`;
  }
  return null;
}

/** The device with the values that are tried, drawn as it is on the stage. */
function Preview({ mode, at = null, value = 0, children }) {
  const it = useMemo(() => asLight(mode), [mode]), values = useMemo(() => tryValues({ ...mode, parts: mode.parts.filter((p) => p.channels.length) }, at, value), [mode, at, value]), stage = useMemo(() => ({ items: [], places: it ? { [it.light.id]: { x: 0, y: 3, z: 0, turn: 0, hang: true, on: null } } : {} }), [it]);
  return <aside className="making-side"><div className="making-stage">{it && !onStage([it.light]).length ? <p className="soft">Relays are not in the picture. After you add the device, say what is connected to each of them.</p> : it ? <StageView stage={stage} lights={[it.light]} means={it.means} frame={() => meaning(values, [it.light], it.means)} running zoom={it.light.parts.length > 1 ? 1.5 : 1.3} label="Preview" /> : <p className="soft">Here you see the device.</p>}</div>{children}</aside>;
}

/** Buttons, or a list when there would be too many of them. */
const Pick = ({ label, value, onChange, list }) => (list.length <= 12 ? <Choice small {...{ label, value, onChange, list }} /> : <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>{list.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>);
function Modes({ device, put, modeAt, setModeAt, mode, setMode, setSize, wrongIn }) {
  const names = device.modes.map((m) => m.name), add = (m) => { put({ ...device, modes: [...device.modes, m] }); setModeAt(device.modes.length); };
  const fresh = () => { let m = newMode(mode.size), n = 2; while (names.includes(m.name)) m = newMode(mode.size, `Mode ${n++}`); add(m); };
  return <section><div className="line"><h3>Modes</h3><Pick label="Mode" value={modeAt} onChange={setModeAt} list={names.map((n, i) => [i, n || 'No name'])} /><button onClick={() => add(copyMode(mode, names))}>Copy mode</button><button onClick={fresh}><Icon n="plus" size={16} />Mode</button>{names.length > 1 && <button className="bad" onClick={() => { put({ ...device, modes: device.modes.toSpliced(modeAt, 1) }); setModeAt(Math.max(0, modeAt - 1)); }}>Remove</button>}</div>
    <div className="exact"><TextField label="Name of the mode" value={mode.name} maxLength={80} onChange={(name) => setMode((m) => ({ ...m, name }), `mode ${modeAt}`)} /><NumberField label="Channels" value={mode.size} min={1} max={512} onWrong={wrongIn('size')} onChange={(n) => setSize(n, `size ${modeAt}`)} /></div></section>;
}
function Parts({ mode, setMode, part, setPart }) {
  const p = mode.parts[part] ?? mode.parts[0], i = mode.parts.indexOf(p), used = p.channels.length;
  return <section><div className="line"><h3>Parts</h3><Pick label="Part" value={i} onChange={setPart} list={mode.parts.map((x, n) => [n, x.name || 'No name'])} /><button onClick={() => { setMode((m) => addPart(m)); setPart(mode.parts.length); }}><Icon n="plus" size={16} />Part</button></div>
    <div className="line"><TextField className="inline" label="Name of the part" value={p.name} maxLength={80} onChange={(name) => setMode((m) => ({ ...m, parts: m.parts.map((x, n) => (n === i ? { ...x, name } : x)) }), `part ${i}`)} />
      <button disabled={!used} title="With all its channels and values, in the next free place" onClick={() => { const next = copyPart(mode, i); if (next === mode) return; setMode(() => next); setPart(i + 1); }}>Copy part</button><button className="icon" aria-label="Move to the left" disabled={!i} onClick={() => { setMode((m) => movePart(m, i, -1)); setPart(i - 1); }}><Icon n="back" size={16} /></button><button className="icon" aria-label="Move to the right" disabled={i === mode.parts.length - 1} onClick={() => { setMode((m) => movePart(m, i, 1)); setPart(i + 1); }}><Icon n="next" size={16} /></button>{mode.parts.length > 1 && <button className="bad" onClick={() => { setMode((m) => removePart(m, i)); setPart(Math.max(0, i - 1)); }}>Remove</button>}</div>
    {mode.parts.length > 1 && <label className="tick"><input type="checkbox" checked={!!p.whole} onChange={(e) => setMode((m) => ({ ...m, parts: m.parts.map(({ whole, ...x }, n) => (n === i && e.target.checked ? { ...x, whole: true } : x)) }))} />These channels count for the whole device, such as one brightness for all parts</label>}
    <p className="soft">Channels you say something about below go into {p.name || 'this part'}.</p></section>;
}

/** Every channel in one line. */
function Table({ mode, setMode, part, big, open }) {
  const [at, setAt] = useState(null), rows = rowsOf(mode), /* Hundreds of long lists are slow to draw, so only the row that is used has them. */ full = (r) => rows.length <= 64 || r.at === at, several = mode.parts.length > 1, halves = (at) => rows.filter((r) => r.channel && r.at !== at && r.channel.fine === undefined && Math.abs(r.at - at) <= 16);
  return <table className="making-table"><thead><tr><th scope="col">No.</th><th scope="col">What it does</th><th scope="col">Name</th>{several && <th scope="col">Part</th>}<th scope="col">Values</th></tr></thead><tbody>{rows.map((r) => {
    const n = r.at + 1, c = r.channel;
    return <tr key={r.at} className={r.part === undefined ? 'free' : several && r.part === part ? 'mine' : undefined} onPointerOver={() => setAt(r.at)} onFocus={() => setAt(r.at)}><td>{n}</td>
      <td><select aria-label={`What channel ${n} does`} value={c ? c.does : r.fineOf ? `fine ${r.fineOf.at}` : ''} onChange={(e) => { const v = e.target.value; setMode((m) => (v.startsWith('fine ') ? setFine(m, r.at, Number(v.slice(5))) : setDoes(m, r.at, v || null, Math.min(part, m.parts.length - 1)))); }}>
        <option value="">Nothing, or not sure</option>{!full(r) && (c || r.fineOf) && <option value={c ? c.does : `fine ${r.fineOf.at}`}>{c ? WORDS[c.does] : `Fine for ${r.fineOf.at + 1}, ${r.fineOf.name}`}</option>}{full(r) && <>{GROUPS.map(([g, list]) => <optgroup key={g} label={g}>{list.map((d) => <option key={d} value={d}>{WORDS[d]}</option>)}</optgroup>)}
        <optgroup label="Makes another one finer">{r.fineOf && <option value={`fine ${r.fineOf.at}`}>Fine for {r.fineOf.at + 1}, {r.fineOf.name}</option>}{halves(r.at).map((x) => <option key={x.at} value={`fine ${x.at}`}>Fine for {x.at + 1}, {x.channel.name}</option>)}</optgroup></>}</select></td>
      <td>{c && <input aria-label={`Name of channel ${n}`} value={c.name} maxLength={80} onChange={(e) => setMode((m) => patch(m, r.at, { name: e.target.value }), `name ${r.at}`)} />}</td>
      {several && <td>{c && <select aria-label={`Part of channel ${n}`} value={r.part} onChange={(e) => setMode((m) => toPart(m, r.at, Number(e.target.value)))}>{mode.parts.map((p, i) => (full(r) || i === r.part) && <option key={i} value={i}>{p.name}</option>)}</select>}</td>}
      <td>{c && <button aria-label={`Values of channel ${n}`} onClick={() => open(r.at)}>{c.ranges.length ? <><span className="marks">{c.ranges.filter((x) => x.colours || x.shape).slice(0, 3).map((x, i) => <Mark key={i} r={x} />)}</span>{c.ranges.length}</> : 'Add…'}</button>}</td></tr>;
  })}</tbody></table>;
}
/** Channels that come again somewhere else are typed only once. */
function CopyRun({ mode, setMode }) {
  const [[from, to, onto], setRun] = useState([1, Math.min(mode.size, 4), Math.min(512, mode.size + 1)]), set = (i, n) => setRun((r) => r.with(i, n)), fits = to >= from && onto + to - from <= 512;
  return <details><summary>Copy channels</summary><div className="line run"><NumberField label="From" value={from} min={1} max={mode.size} onChange={(n) => set(0, n)} /><NumberField label="To" value={to} min={1} max={mode.size} onChange={(n) => set(1, n)} /><NumberField label="So that they begin at" value={onto} min={1} max={512} onChange={(n) => set(2, n)} /><button disabled={!fits || onto === from} onClick={() => { setMode((m) => copyRun(m, from - 1, to - 1, onto - 1)); /* Once more goes behind it. */ set(2, Math.min(512, onto + to - from + 1)); }}>Copy</button></div><p className="soft">With their names and values. What was there before goes away.</p></details>;
}

/** What the values of one channel do, and how that looks. */
function Values({ mode, c, setMode, wrongIn }) {
  const [chosen, setChosen] = useState(0), [tried, setTried] = useState(() => (c.ranges[0] ? valueFor(c.ranges[0]) : 255)), [picking, setPicking] = useState(null), wrong = wrongRanges(c.ranges), others = rowsOf(mode).filter((r) => r.channel && r.at !== c.at && r.channel.ranges.length);
  const set = (ranges, merge) => setMode((m) => patch(m, c.at, { ranges }), merge && `${c.at} ${merge}`), change = (i, r, merge) => { set(c.ranges.with(i, r), merge && `${i} ${merge}`); }, look = (i, r = c.ranges[i]) => { setChosen(i); if (r) setTried(r.speed ? Math.round(r.from + (r.to - r.from) * (r.speed === -1 ? 0.4 : 0.6)) : (r.from + r.to) >> 1); };
  // A new line gets the keyboard. When the one that had it went away, the last line does.
  const list = useRef(null), before = useRef(c.ranges.length), added = useRef(false);
  useEffect(() => { const n = c.ranges.length, lost = document.activeElement === document.body || document.activeElement?.matches('dialog'); if (added.current || (n < before.current && lost)) list.current.querySelector('li:last-child input')?.focus(); before.current = n; added.current = false; }, [c.ranges.length]);
  const add = () => { const r = nextRange(c, SHAPES.filter((s) => s !== 'any')); if (r) { added.current = true; set([...c.ranges, r]); look(c.ranges.length, r); } }, end = c.ranges.at(-1)?.to ?? -1, now = c.ranges.find((r) => r.from <= tried && tried <= r.to);
  return <><div className="making-main"><p className="soft">The manual has a table with values, such as “10 to 19: Gobo 3”. You can leave this out: then the light works, and the picture is simpler.</p>
    <ul className="values" ref={list}>{c.ranges.map((r, i) => { const has = LOOKS_LIKE[r.what].slice(1); return <li key={i} className={i === chosen ? 'on' : undefined} onFocus={() => { if (i !== chosen) { look(i); setPicking(null); } }}>
      <div className="value"><NumberField hidden label={`First value of ${i + 1}`} value={r.from} min={0} max={255} onWrong={wrongIn(`from ${i}`)} onChange={(from) => { change(i, { ...r, from }, 'from'); look(i, { ...r, from }); }} /><span>to</span><NumberField hidden label={`Last value of ${i + 1}`} value={r.to} min={0} max={255} onWrong={wrongIn(`to ${i}`)} onChange={(to) => { change(i, { ...r, to }, 'to'); look(i, { ...r, to }); }} />
        <select aria-label={`What ${r.from} to ${r.to} is`} value={r.what} onChange={(e) => { const next = setWhat(r, e.target.value); change(i, next); look(i, next); }}>{Object.entries(LOOKS_LIKE).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>
        <input aria-label={`Name of ${r.from} to ${r.to}`} placeholder={plainName(c.ranges, i)} value={r.name} maxLength={80} onChange={(e) => change(i, { ...r, name: e.target.value }, 'name')} /><button className="icon" aria-label={`Remove ${r.from} to ${r.to}`} onClick={() => { set(c.ranges.toSpliced(i, 1)); setPicking(null); }}><Icon n="close" size={16} /></button></div>
      {has.length > 0 && <div className="line how">
        {has.includes('colours') && <>{r.colours.map((x, n) => <span key={n} className="colour"><input type="color" aria-label={`Colour ${n + 1}`} value={x} onChange={(e) => change(i, { ...r, colours: r.colours.with(n, e.target.value) }, `colour ${n}`)} />{r.colours.length > 1 && <button className="icon" aria-label={`Remove colour ${n + 1}`} onClick={() => change(i, { ...r, colours: r.colours.toSpliced(n, 1) })}><Icon n="close" size={12} /></button>}</span>)}{r.what === 'colour' && r.colours.length < 8 && <button onClick={() => change(i, { ...r, colours: [...r.colours, '#0000ff'] })}><Icon n="plus" size={14} />{r.colours.length > 1 ? 'Colour' : 'Second colour'}</button>}</>}
        {has.includes('shape') && <><button aria-expanded={picking === i} onClick={() => setPicking(picking === i ? null : i)}><GoboIcon shape={r.shape} image={r.image} size={24} />Picture</button><label className="tick"><input type="checkbox" checked={!!r.shake} onChange={(e) => { const { shake, speed, ...x } = r; change(i, e.target.checked ? { ...x, shake: true, speed: 1 } : x); }} />Shakes</label></>}
        {has.includes('way') && <select aria-label="Which way" value={r.way ?? 0} onChange={(e) => { const v = Number(e.target.value), { way, ...x } = r; change(i, v ? { ...x, way: v } : x); }}><option value="1">Clockwise</option><option value="-1">Counterclockwise</option>{r.what !== 'turn' && <option value="0">No direction</option>}</select>}
        {has.includes('speed') && (r.what !== 'gobo' || r.shake) && <select aria-label="How fast or strong" value={r.speed ?? 0} onChange={(e) => { const v = Number(e.target.value), { speed, ...x } = r; change(i, v ? { ...x, speed: v } : x); }}><option value="1">{['level', 'lamp', 'other'].includes(r.what) ? 'More with higher values' : 'Faster with higher values'}</option><option value="-1">{['level', 'lamp', 'other'].includes(r.what) ? 'More with lower values' : 'Faster with lower values'}</option><option value="0">Always the same</option></select>}
      </div>}
      {picking === i && has.includes('shape') && <Pictures r={r} all={c.ranges} put={(more) => { const { image, ...x } = r; change(i, { ...x, ...more }); }} />}
      {wrong[i] && <p className="wrong" role="alert">{wrong[i]}</p>}</li>; })}</ul>
    <div className="line"><button onClick={add} disabled={end >= 255} title={end >= 255 ? 'Every value up to 255 is taken' : undefined}><Icon n="plus" size={16} />{c.ranges.length ? 'Next values' : 'Values'}</button>{others.length > 0 && <select aria-label="Same values as" value="" onChange={(e) => { const from = others.find((r) => r.at === Number(e.target.value)); set(structuredClone(from.channel.ranges)); look(0, from.channel.ranges[0]); }}><option value="">Same as another channel…</option>{others.map((r) => <option key={r.at} value={r.at}>{r.at + 1}, {r.channel.name}{mode.parts.length > 1 ? `, ${mode.parts[r.part].name}` : ''}</option>)}</select>}</div>
  </div><Preview mode={mode} at={c.at} value={tried}><Slider label="Try a value" min={0} max={255} step={1} value={tried} text={`${tried}${now?.name ? `: ${now.name}` : ''}`} onChange={(v) => { setTried(v); const i = c.ranges.findIndex((r) => r.from <= v && v <= r.to); if (i >= 0) setChosen(i); }} /></Preview></>;
}
/** The patterns this app can draw, and pictures of one's own. */
function Pictures({ r, all, put }) {
  const [wrong, setWrong] = useState(null), file = useRef(null), own = [...new Set(all.flatMap((x) => x.image ?? []))];
  const take = async (f) => { if (!f) return; try { put({ shape: 'any', image: await patternFrom(f) }); setWrong(null); } catch (e) { setWrong(e.message); } };
  return <div className="pictures"><div className="patterns" role="group" aria-label="Picture">{SHAPES.map((s) => <button key={s} aria-label={s === 'any' ? 'Simple pattern' : `Pattern ${s}`} aria-pressed={!r.image && r.shape === s} onClick={() => put({ shape: s })}><GoboIcon shape={s} size={38} /></button>)}{own.map((x, i) => <button key={x} aria-label={`Your picture ${i + 1}`} aria-pressed={r.image === x} onClick={() => put({ shape: 'any', image: x })}><GoboIcon image={x} size={38} /></button>)}</div>
    <div className="line"><button onClick={() => file.current.click()}>Your own picture…</button>{r.image && <button onClick={async () => put({ shape: 'any', image: await swapped(r.image) })}>Swap light and dark</button>}<input ref={file} type="file" accept="image/*" hidden aria-label="Picture file" onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} /></div>
    {wrong && <p className="wrong" role="alert">{wrong}</p>}</div>;
}

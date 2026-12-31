// Devices from the library and those a person made: looking for one, and saying which one a light is.
import { useEffect, useRef, useState } from 'react';
import { fits } from '../core/device.js';
import { onStage } from '../core/stage.js';
import { api } from './api.js';
import { MakeDevice } from './making.jsx';
import { count, Icon, Sheet } from './parts.jsx';

/** What to say when lights that were this device cannot be it any more after it was changed, or null. */
export function misfits(d, lights, known) {
  const n = lights.filter((l) => known.devices[l.id]?.id === d.id && !d.modes.some((m) => fits(l, m))).length;
  return n ? `${count(n, 'light')} no longer ${n === 1 ? 'fits' : 'fit'} “${d.name}”: no mode has the same channels` : null;
}

/** A field and what fits to it. `typed` is a ref that keeps the text for when a person comes back. `light`: only devices that it can be. Without a text, those a person made and those of its `maker`. `put` gets the whole device. `none` is shown when nothing was found, and can be a function of the text. */
export function DeviceSearch({ light = null, maker = null, put, none, focus = true, typed = null, label = 'Maker, name or model code' }) {
  const [text, setText] = useState(typed?.current ?? ''), [result, setResult] = useState(null), turn = useRef(0), box = useRef(null);
  useEffect(() => {
    const mine = ++turn.current;
    const id = setTimeout(() => api.devices(text, light, maker).then((r) => { if (mine === turn.current) setResult({ ...r, text }); }, () => {}), 60);
    return () => clearTimeout(id);
  }, [text, light, maker]);
  // The arrows go through what was found, from the field and back.
  const step = (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const all = [box.current.querySelector('input'), ...box.current.querySelectorAll('.found button')];
    all[Math.max(0, Math.min(all.length - 1, all.indexOf(document.activeElement) + d))]?.focus();
  };
  const found = result?.found ?? [];
  return <div className="devices" ref={box} onKeyDown={step}>
    <label className="field search"><span className="hidden">{label}</span><Icon n="find" size={18} /><input type="search" placeholder={label} value={text} autoFocus={focus} onChange={(e) => { setText(e.target.value); if (typed) typed.current = e.target.value; }} onKeyDown={(e) => { if (e.key === 'Enter' && found.length) { e.preventDefault(); box.current.querySelector('.found button').click(); } }} /></label>
    {found.length > 0 && <ul className="found" aria-label="Devices">{found.map((d) => <li key={d.id}><button type="button" onClick={async () => put(await api.device(d.id, light))}><b>{d.name}</b><small>{[d.maker, ...d.codes, ...(d.mine ? ['made by you'] : [])].filter(Boolean).join(' · ')}</small></button></li>)}</ul>}
    <p className="soft" role="status">{!result ? '' : result.more ? `${count(result.more, 'more', 'more')}. Type more of the name` : light && !text.trim() && !found.length ? 'Type a maker or a name.' : text.trim() && !found.length ? <span className="hidden">Nothing found</span> : ''}</p>
    {/* More letters find nothing either. Other texts are looked for first. */ result && !found.length && result.text.trim() && text.startsWith(result.text) && (typeof none === 'function' ? none(text.trim()) : none)}
  </div>;
}

/** Which device a light is, and choosing another one. It only says what the values mean: nothing in the project changes. */
export function Device({ light, lights, known, chosen, set, say }) {
  const [make, setMake] = useState(null), [open, setOpen] = useState(false), [device, setDevice] = useState(null), typed = useRef(''), is = known.devices[light.id], close = () => { setOpen(false); setDevice(null); typed.current = ''; };
  const use = (d, m) => { set({ id: d.id, mode: m.name }); close(); };
  const take = (d) => { const list = d.modes.filter((m) => m.fits); if (list.length === 1) use(d, list[0]); else setDevice({ ...d, modes: list }); };
  const change = async (id) => setMake({ start: { device: await api.wholeDevice(id) } });
  /** A new device is what this light is, when one of its modes fits. After a change it stays what it was. */
  const made = (d) => { const was = make.start.device; setMake(null); close(); known.again(d.id); const list = d.modes.filter((m) => m.fits); if (was) { const lost = misfits(d, lights, known); if (lost) say(lost, 'bad'); return; } if (list.length === 1) use(d, list[0]); else if (list.length) { setDevice({ ...d, modes: list }); setOpen(true); } else say(`${d.name} is kept, but it has no mode that fits this light`, 'bad'); };
  return <section className="device" aria-label="Device">
    <span className="soft">Device</span>
    {is ? <><b>{[is.maker, is.name].filter(Boolean).join(' ')}</b><small>{is.mode}. {is.mine ? 'Made by you' : `From: ${is.source}`}</small></> : <b>Not known</b>}
    <div className="buttons"><button onClick={() => setOpen(true)}>{is ? 'Change…' : 'Choose…'}</button>{is?.mine && <button onClick={() => change(is.id)}>Edit device…</button>}{is && <button onClick={() => set({ id: null })}>Not this device</button>}{chosen && 'id' in chosen && <button onClick={() => set(null)}>Let the app find it</button>}</div>
    {!is && <p className="soft">{onStage([light]).length ? 'With a device, the picture shows its colours and patterns.' : 'A relay box does not need one.'}</p>}
    {open && <Sheet title={device ? `${device.maker} ${device.name}`.trim() : 'Which device is it?'} close={close}>
      {device ? <><p>Which mode?</p><div className="modes">{device.modes.map((m) => <button key={m.name} onClick={() => use(device, m)}><b>{m.name}</b>{m.name !== count(m.size, 'channel') && <span>{count(m.size, 'channel')}</span>}</button>)}</div><div className="foot"><button onClick={() => setDevice(null)}>Back</button></div></>
        : <><p className="soft">Only devices with a mode of {count(light.size, 'channel')} that fits this light. Your project stays as it is.</p><DeviceSearch typed={typed} light={light} maker={known.makers[light.id]} put={take} none={<p>Nothing found that fits. The light works without a device too, or you make one.</p>} /><div className="foot"><button onClick={() => setMake({ start: { light } })}>Make your own device…</button><span className="grow" /><button onClick={close}>Cancel</button></div></>}
    </Sheet>}
    {make && <MakeDevice start={make.start} for_={light} close={() => setMake(null)} done={made} />}
  </section>;
}

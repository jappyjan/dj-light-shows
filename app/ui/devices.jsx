// Devices from the library: looking for one, and saying which one a light is.
import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { count, Icon, Sheet } from './parts.jsx';

/** A field and what fits to it. `light`: only devices that it can be. Without a text, those of its `maker`. `put` gets the whole device. `none` is shown when nothing was found. */
export function DeviceSearch({ light = null, maker = null, put, none, label = 'Maker, name or model code' }) {
  const [text, setText] = useState(''), [result, setResult] = useState(null), turn = useRef(0), box = useRef(null);
  useEffect(() => {
    const mine = ++turn.current;
    if (!text.trim() && !maker) { setResult(null); return; }
    const id = setTimeout(() => api.devices(text, light, maker).then((r) => { if (mine === turn.current) setResult(r); }, () => {}), 60);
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
    <label className="field search"><span className="hidden">{label}</span><Icon n="find" size={18} /><input type="search" placeholder={label} value={text} autoFocus onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found.length) { e.preventDefault(); box.current.querySelector('.found button').click(); } }} /></label>
    {found.length > 0 && <ul className="found" aria-label="Devices">{found.map((d) => <li key={d.id}><button type="button" onClick={async () => put(await api.device(d.id, light))}><b>{d.name}</b><small>{[d.maker, ...d.codes].join(' · ')}</small></button></li>)}</ul>}
    <p className="soft" role="status">{!result ? '' : result.more ? `${count(result.more, 'more', 'more')}. Type more of the name` : ''}</p>
    {result && !found.length && (text.trim() ? none : null)}
  </div>;
}

/** Which device a light is, and choosing another one. It only says what the values mean: nothing in the project changes. */
export function Device({ light, known, chosen, set }) {
  const [open, setOpen] = useState(false), [device, setDevice] = useState(null), is = known.devices[light.id], close = () => { setOpen(false); setDevice(null); };
  const fits = device?.modes.filter((m) => m.fits), use = (d, m) => { set({ id: d.id, mode: m.name }); close(); };
  const take = (d) => { const list = d.modes.filter((m) => m.fits); if (list.length === 1) use(d, list[0]); else setDevice({ ...d, modes: list }); };
  return <section className="device" aria-label="Device">
    <span className="soft">Device</span>
    {is ? <><b>{is.maker} {is.name}</b><small>{is.mode}. From: {is.source}</small></> : <b>Not known</b>}
    <div className="buttons"><button onClick={() => setOpen(true)}>{is ? 'Change…' : 'Choose…'}</button>{is && <button onClick={() => set({ id: null })}>Not this device</button>}{chosen && 'id' in chosen && <button onClick={() => set(null)}>Find it by itself</button>}</div>
    {!is && <p className="soft">With a device, the picture shows its colours and patterns.</p>}
    {open && <Sheet title={device ? `${device.maker} ${device.name}` : 'Which device is it?'} close={close}>
      {device ? <><p>Which mode?</p><div className="modes">{fits.map((m) => <button key={m.name} onClick={() => use(device, m)}><b>{m.name}</b><span>{count(m.size, 'channel')}</span></button>)}</div><div className="foot"><button onClick={() => setDevice(null)}>Back</button></div></>
        : <><p className="soft">Only devices with a mode of {count(light.size, 'channel')} that fits this light. Your project stays as it is.</p><DeviceSearch light={light} maker={known.makers[light.id]} put={take} none={<p>Nothing found that fits. The light works without a device too.</p>} /><div className="foot"><button onClick={close}>Cancel</button></div></>}
    </Sheet>}
  </section>;
}

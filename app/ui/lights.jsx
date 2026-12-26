// Lights and other things: what they are called, where they start and what each channel does.
import { useState } from 'react';
import { newId, Note, NumberField, range, TextField } from './parts.jsx';
import { DOES, LIMITS, problems } from '../core/lights.js';
import { abilities } from '../core/timeline.js';

const WORDS = {
  brightness: 'Brightness', red: 'Red', green: 'Green', blue: 'Blue', white: 'White', amber: 'Amber', uv: 'UV', strobe: 'Strobe', pan: 'Turn left/right (pan)', tilt: 'Up/down (tilt)', wheel: 'Colour wheel', gobo: 'Pattern (gobo)',
  relay: 'Relay: switches something', hazer: 'Hazer', smoke: 'Smoke', laser: 'Laser', other: 'Something else',
};
const GROUPS = [['Light', ['brightness', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'strobe']], ['Movement', ['pan', 'tilt', 'wheel', 'gobo']], ['Things', ['relay', 'hazer', 'smoke', 'laser', 'other']]];
const PRESETS = [
  ['UV lamp, only on or off', 'UV lamp', ['uv'], 'One channel'],
  ['UV lamp that can dim', 'UV lamp', ['brightness', 'uv'], 'Brightness and UV'],
  ['LED light', 'LED light', ['red', 'green', 'blue'], 'Red, green, blue'],
  ['LED light with dimmer', 'LED light', ['brightness', 'red', 'green', 'blue'], 'Brightness, red, green, blue'],
  ['LED bar with strobe', 'LED bar', ['brightness', 'red', 'green', 'blue', 'strobe'], 'Brightness, colours, strobe'],
  ['Lamp on a dimmer', 'Lamp', ['brightness'], 'One channel'],
  ['Relay box', 'Relay box', ['relay', 'relay', 'relay', 'relay'], 'Switches four things on and off'],
  ['Moving light', 'Moving light', ['pan', 'tilt', 'brightness', 'red', 'green', 'blue', 'strobe'], 'Turns, with brightness and colours'],
  ['Hazer', 'Hazer', ['hazer', 'hazer'], 'Only runs where a show says so'],
  ['Laser', 'Laser', ['laser'], 'Only runs where a show says so'],
  ['Something else', 'New light', ['other'], 'Say yourself what each channel does'],
];
const named = (does, i, all) => { const word = WORDS[does].split(/[:(]/)[0].trim(), same = all.filter((d) => d === does).length; return same > 1 ? `${word} ${all.slice(0, i + 1).filter((d) => d === does).length}` : word; };

/** The first free place for `size` channels, or null. */
function free(lights, size) {
  const taken = new Set(lights.flatMap((l) => Array.from({ length: l.size }, (_, i) => l.address + i)));
  for (let at = 0; at + size <= LIMITS.channels; at++) if (!Array.from({ length: size }, (_, i) => at + i).some((c) => taken.has(c))) return at;
  return null;
}

/** What shows can do with a light, in one sentence. */
function can(l) {
  const list = l.parts.map((p) => abilities(l, p)), kinds = new Set(list.map((a) => a.control)), values = list.flatMap((a) => a.values), relays = values.filter((c) => c.does === 'relay').length, others = values.length - relays, out = [];
  if (kinds.has('colour')) out.push('brightness and colour');
  else if (kinds.has('uv')) out.push(list.find((a) => a.control === 'uv').dims ? 'UV with brightness' : 'UV on and off');
  else if (kinds.has('brightness')) out.push('brightness');
  if (list.some((a) => a.moves)) out.push('position and movement');
  if (relays) out.push(`${relays} ${relays === 1 ? 'relay' : 'relays'}`);
  if (others) out.push(`${others} ${out.length ? 'other ' : ''}${others === 1 ? 'channel' : 'channels'}`);
  return { risky: list.some((a) => a.risky), text: (out.join(', ') || 'nothing yet').replace(/^./, (c) => c.toUpperCase()) };
}
const moving = (lights) => lights.flatMap((l) => l.parts.filter((p) => abilities(l, p).moves).map((p) => ({ row: p.row, name: l.parts.length > 1 ? `${l.name}: ${p.name}` : l.name, pan: p.channels.some((c) => c.does === 'pan'), tilt: p.channels.some((c) => c.does === 'tilt') })));

export function Lights({ doc, change, say }) {
  const [id, setId] = useState(doc.lights[0]?.id ?? 'add'), light = doc.lights.find((l) => l.id === id), wrong = problems(doc.lights), position = doc.positions.find((p) => p.id === id), adding = !light && !position, movers = moving(doc.lights);
  const addPosition = () => { const p = { id: newId().toUpperCase(), own: true, name: `Position ${doc.positions.length + 1}`, aims: { ...doc.positions[0]?.aims } }; change((d) => ({ ...d, positions: [...d.positions, p] })); setId(p.id); };
  const update = (make, merge) => change((d) => ({ ...d, lights: d.lights.map((l) => (l.id === id ? make(l) : l)) }), merge && `${id} ${merge}`);
  const add = ([, name, does]) => {
    const address = free(doc.lights, does.length);
    if (address === null) return say('There is no room left for this many channels in a row', 'bad');
    const n = doc.lights.filter((l) => l.name.replace(/ \d+$/, '') === name).length, full = n ? `${name} ${n + 1}` : name;
    change((d) => ({ ...d, nextId: d.nextId + 1, lights: [...d.lights, { id: d.nextId, name: full, address, size: does.length, parts: [{ row: d.nextId, name: full, channels: does.map((x, i) => ({ at: i, does: x, name: named(x, i, does) })) }] }] }));
    setId(doc.nextId);
  };
  return (
    <div className="split">
      <aside>
        <h2>Lights and things</h2>
        <ul className="list">{doc.lights.map((l) => { const c = can(l); return (
          <li key={l.id}><button aria-current={l.id === id || undefined} onClick={() => setId(l.id)}><b>{l.name || 'No name'}</b><span className="channels">{range(l)}</span><small>{c.text}</small>{wrong.some((w) => w.light === l.id) && <em>Something is not right yet</em>}</button></li>
        ); })}</ul>
        <button className="add" aria-current={adding || undefined} onClick={() => setId('add')}>+ Add a light</button>
        {movers.length > 0 && <><h2 className="second">Positions</h2>
          <ul className="list">{doc.positions.map((p) => <li key={p.id}><button aria-current={p.id === id || undefined} onClick={() => setId(p.id)}><b>{p.name || 'No name'}</b></button></li>)}</ul>
          <button className="add" onClick={addPosition}>+ New position</button></>}
      </aside>
      <section className="work">
        <Strip lights={doc.lights} id={id} pick={setId} />
        {position ? <Position key={id} position={position} movers={movers} opened={!!doc.base} used={doc.shows.reduce((n, s) => n + s.blocks.filter((b) => b.position === id).length, 0)}
          update={(make, merge) => change((d) => ({ ...d, positions: d.positions.map((p) => (p.id === id ? make(p) : p)) }), `${id} ${merge}`)}
          remove={() => { change((d) => ({ ...d, positions: d.positions.filter((p) => p.id !== id), shows: d.shows.map((s) => (s.blocks.some((b) => b.position === id) ? { ...s, blocks: s.blocks.filter((b) => b.position !== id) } : s)) })); setId(doc.positions[0]?.id ?? 'add'); }} /> : adding ? <>
          <h2>{doc.lights.length ? 'What do you want to add?' : 'Add your first light'}</h2>
          <p className="soft">Take what is closest. Everything can be changed afterwards. The manual of the light has a table that says what each channel does.</p>
          <div className="presets">{PRESETS.map((p) => <button key={p[0]} onClick={() => add(p)}><b>{p[0]}</b><small>{p[3]}</small></button>)}</div>
        </> : <Editor key={id} light={light} update={update} opened={!!doc.base} wrong={wrong.filter((w) => w.light === id)} remove={() => { change((d) => ({ ...d, lights: d.lights.filter((l) => l.id !== id) })); setId(doc.lights.find((l) => l.id !== id)?.id ?? 'add'); }} />}
      </section>
    </div>
  );
}

const FULL = 0xffffffff, CENTRE = 0x7fffffff, share = (v) => Math.round(v / FULL * 1000) / 10;
/** A place all moving lights can point at. Half of the way is straight ahead. */
function Position({ position, movers, used, opened, update, remove }) {
  const aim = (row) => position.aims[row] ?? [CENTRE, CENTRE], set = (row, i, v) => update((p) => { const a = [...(p.aims[row] ?? [CENTRE, CENTRE])]; a[i] = Math.round(v / 100 * FULL); return { ...p, aims: { ...p.aims, [row]: a } }; }, `${row} ${i}`);
  const slider = (m, i, text) => <label className="field wide"><span>{text}: {share(aim(m.row)[i])}%</span><input type="range" min="0" max="100" step="0.5" value={share(aim(m.row)[i])} onChange={(e) => set(m.row, i, Number(e.target.value))} /></label>;
  return <>
    <div className="head"><h2>{position.name || 'No name'}</h2>{position.own && <button className="danger" onClick={remove}>Remove this position</button>}</div>
    <p className="soft">A position says where every moving light points. In a show you only choose the position. {used ? `It is used ${used} ${used === 1 ? 'time' : 'times'} in your shows, and changes there too.` : ''}</p>
    <div className="row"><TextField label="Name" value={position.name} onChange={(name) => update((p) => ({ ...p, name }), 'name')} className="wide" />
      {movers.length > 1 && <button onClick={() => update((p) => ({ ...p, aims: { ...p.aims, ...Object.fromEntries(movers.map((m) => [m.row, aim(movers[0].row)])) } }), 'all')}>All like {movers[0].name}</button>}</div>
    {movers.map((m) => <section key={m.row} className="part"><h3>{m.name}</h3><div className="row aim">{m.pan && slider(m, 0, 'Left to right')}{m.tilt && slider(m, 1, 'Down to up')}</div></section>)}
    <Note>50% is the middle of what the light can do. Which side is left and which way is up depends on how the light hangs, so try it out and correct it here.{opened && !position.own ? ' This position was made in SoundSwitch. Other shows on the stick that use it change too.' : ''}</Note>
  </>;
}

function Strip({ lights, id, pick }) {
  return (
    <div className="strip-box"><div className="strip" role="group" aria-label="All 512 channels">{lights.filter((l) => l.address >= 0 && l.address < 512).map((l) => (
      <button key={l.id} className={abilities(l, l.parts[0]).risky ? 'risky' : ''} aria-pressed={l.id === id} title={`${l.name}: ${range(l)}`} aria-label={`${l.name}, channels ${range(l)}`} style={{ left: `${l.address / 5.12}%`, width: `${l.size / 5.12}%` }} onClick={() => pick(l.id)} />
    ))}</div><div className="scale" aria-hidden="true">{[1, 128, 256, 384, 512].map((n) => <span key={n} style={{ left: `${(n - 0.5) / 5.12}%` }}>{n}</span>)}</div></div>
  );
}

function Editor({ light, update, wrong, opened, remove }) {
  const single = light.parts.length === 1, fine = light.parts.some((p) => p.channels.some((c) => c.fine !== undefined && c.fine !== c.at)), c = can(light);
  const rename = (name) => update((l) => ({ ...l, name, parts: l.parts.length === 1 ? [{ ...l.parts[0], name }] : l.parts }), 'name');
  const part = (i, make, merge) => update((l) => ({ ...l, parts: l.parts.map((p, j) => (i === j ? make(p) : p)) }), merge);
  const setChannel = (i, at, make, merge) => part(i, (p) => ({ ...p, channels: p.channels.map((x) => (x.at === at ? make(x) : x)) }), merge);
  const addChannel = () => update((l) => ({ ...l, size: l.size + 1, parts: [{ ...l.parts[0], channels: [...l.parts[0].channels, { at: l.size, does: 'other', name: 'Something else' }] }] }));
  const removeChannel = (at) => update((l) => ({ ...l, size: l.size - 1, parts: [{ ...l.parts[0], channels: l.parts[0].channels.filter((x) => x.at !== at).map((x) => (x.at > at ? { ...x, at: x.at - 1 } : x)) }] }));
  return <>
    <div className="head"><h2>{light.name || 'No name'}</h2><button className="danger" onClick={remove}>Remove this light</button></div>
    {wrong.map((w) => <Note key={w.text} kind="bad">{w.text}</Note>)}
    <div className="row">
      <TextField label="Name" value={light.name} onChange={rename} className="wide" />
      <NumberField label="First channel" value={light.address + 1} min={1} max={512} onChange={(n) => update((l) => ({ ...l, address: n - 1 }), 'address')} />
      <div className="field"><span>Channels</span><output>{range(light)}</output></div>
    </div>
    <p className="soft">The first channel is the DMX address that is set on the light itself.</p>
    <Note>In shows: {c.text.replace(/^(?!UV)./, (x) => x.toLowerCase())}.{c.risky ? ' A hazer or laser never starts by itself. It only runs where you give it a block in a show.' : ''}</Note>
    {light.parts.map((p, i) => (
      <section key={p.row} className="part">
        {!single && <h3><TextField label={`Part ${i + 1}`} value={p.name} onChange={(name) => part(i, (x) => ({ ...x, name }), `part ${i}`)} /></h3>}
        <table><thead><tr><th scope="col">Channel</th><th scope="col">What it does</th><th scope="col">Name</th>{single && !fine && <th><span className="hidden">Remove</span></th>}</tr></thead>
          <tbody>{p.channels.map((x) => { const n = light.address + x.at + 1; return (
            <tr key={x.at}>
              <td className="number">{n}{x.fine !== undefined && x.fine !== x.at ? ` + ${light.address + x.fine + 1}` : ''}</td>
              <td><select aria-label={`What channel ${n} does`} value={x.does} onChange={(e) => { const does = e.target.value; setChannel(i, x.at, (o) => ({ ...o, does, name: Object.keys(WORDS).some((k) => o.name.replace(/ \d+$/, '') === named(k, 0, [k])) ? named(does, 0, [does]) : o.name })); }}>
                {GROUPS.map(([g, list]) => <optgroup key={g} label={g}>{list.filter((d) => d in DOES).map((d) => <option key={d} value={d}>{WORDS[d]}</option>)}</optgroup>)}</select></td>
              <td><input aria-label={`Name of channel ${n}`} value={x.name} onChange={(e) => setChannel(i, x.at, (o) => ({ ...o, name: e.target.value }), `channel ${i} ${x.at}`)} /></td>
              {single && !fine && <td><button className="quiet" disabled={p.channels.length < 2} aria-label={`Remove channel ${n}`} onClick={() => removeChannel(x.at)}>×</button></td>}
            </tr>
          ); })}</tbody></table>
      </section>
    ))}
    {single && !fine ? <button onClick={addChannel}>+ Add a channel</button> : <Note>{single ? 'Some channels of this light belong together in pairs' : 'This light has several parts'}. Its name, first channel and what the channels do can be changed. Adding or removing channels cannot be done safely yet, so the app does not offer it.</Note>}
    {opened && <p className="soft">Changing lights of an opened project has not been tried on a Denon yet. Lights you do not touch stay exactly as they were.</p>}
  </>;
}

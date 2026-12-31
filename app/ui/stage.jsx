// Lights and room: what lights there are, where they are, and everything else on the stage.
import { useEffect, useMemo, useRef, useState } from 'react';
import { clashes, copyLight, freeChannels, howMany, newNames, nextRow, renamed, withFreeRows } from '../core/copies.js';
import { dropChannel } from '../core/changes.js';
import { lightFrom } from '../core/device.js';
import { alwaysOn, LOOKS } from '../core/looks.js';
import { DOES, LIMITS, problems } from '../core/lights.js';
import { copyItems, copyPlaces, defaultStage, detach, freePlaces, KINDS as THINGS, moveBy, nearest, newItem, onStage, overhang, pictureKind, pulled, removeItems, seen, setItem, setPlace, spread, widened } from '../core/stage.js';
import { abilities, tracksOf } from '../core/timeline.js';
import { copyWired, namedTracks, relaysOf, thingsOf, wireAt, wireState } from '../core/wired.js';
import { api } from './api.js';
import { Device, DeviceSearch, misfits } from './devices.jsx';
import { GROUPS, isPlain, KINDS, makeLight, named, WORDS } from './kinds.js';
import { LookPreview } from './looks.jsx';
import { MakeDevice } from './making.jsx';
import { Choice, clamp, count, Display, Exact, Fixed, Icon, newId, NumberField, Sheet, TextField, Top, typing, useKey, useLatest } from './parts.jsx';
import { Fixture, spotOf, StageView } from './picture.jsx';
import { useTry } from './see.js';
import { Below, Connections, Wire } from './wires.jsx';

/** Everything with a place is "light 4", or "light 6/0" for what is connected to a relay, and items have an ID of their own. */
const lightId = (what) => (/^light \d+$/.test(what) ? Number(what.slice(6)) : null), wireKey = (what) => (/^light \d+\/\d+$/.test(what) ? what.slice(6) : null), HALF = 0x7fffffff;
export const movers = (lights) => lights.flatMap((l) => l.parts.filter((p) => abilities(l, p).moves).map((p) => ({ row: p.row, name: l.parts.length > 1 ? p.name : l.name })));

export function Stage({ doc, placed, known, change, say, stages, stage, setStageId, about }) {
  const [taken, setChosen] = useState(new Set()), [adding, setAdding] = useState(!doc.lights.length), [draft, setDraft] = useState(null), [things, setThings] = useState(false), [views, setViews] = useState('front'), [snap, setSnap] = useState(true), [look, setLook] = useState('chill'), [zoom, setZoom] = useState({ front: [1, 0, 0], top: [1, 0, 0] }), [pull, setPull] = useState(null), [box, setBox] = useState(null), [position, setPosition] = useState(null), drag = useRef(null), area = useRef(null);
  const relays = useMemo(() => relaysOf(doc.lights), [doc.lights]);
  // After an undo, something that was chosen can be gone.
  const chosen = useMemo(() => new Set([...taken].filter((w) => (lightId(w) !== null ? doc.lights.some((l) => l.id === lightId(w)) : wireKey(w) ? relays.some((r) => r.key === wireKey(w)) : stage.items.some((i) => i.id === w)))), [taken, stage.items, doc.lights, relays]);
  const wrong = problems(doc.lights), tried = useTry(doc, known, look), step = snap ? 0.1 : 0;
  /** Changes the open stage. A project without one gets the simple room first. */
  const setStage = (make, merge) => change((d) => { const list = d.stages.length ? d.stages : [stage]; return { ...d, stages: list.map((s) => (s.id === stage.id ? make(s) : s)) }; }, merge);
  const setLight = (id, make, merge) => change((d) => ({ ...d, lights: d.lights.map((l) => (l.id === id ? make(l) : l)) }), merge && `${id} ${merge}`);

  /** Says which device a light is, or with null that the app has to find out again. That is only in the app's own file. */
  const setDevice = (id, is) => change((d) => { const { [id]: was, ...rest } = d.devices ?? {}, { id: _, mode: __, ...kept } = was ?? {}, next = { ...kept, ...is }; return { ...d, devices: Object.keys(next).length ? { ...rest, [id]: next } : rest }; });

  /** Says what is connected to relays. Every channel that has something new gets a place for it (see follow in core/changes.js). */
  const setWired = (make, merge) => change((d) => { const wired = make(d.wired ?? {}), was = thingsOf(d.lights, d.wired), is = thingsOf(d.lights, wired); return { ...d, stages: (d.stages.length ? d.stages : [stage]).map((s) => widened(s, was, is)), wired }; }, merge);

  // New lights are shown before they are added.
  const base = draft ? { ...stage, places: { ...stage.places, ...draft.places } } : stage, lights = draft ? [...placed, ...draft.lights] : placed, shown = pull ?? base, ghost = useMemo(() => new Set(draft?.lights.map((l) => l.id)), [draft]);
  const one = chosen.size === 1 ? [...chosen][0] : null, light = one && doc.lights.find((l) => l.id === lightId(one)), relay = one && relays.find((r) => r.key === wireKey(one)), item = one && stage.items.find((i) => i.id === one), choose = (...list) => { setChosen(new Set(list)); setPosition(null); };

  const start = (e, go, end) => { drag.current = { go, end }; e.stopPropagation(); };
  useEffect(() => {
    const move = (e) => drag.current?.go(e), up = (e) => { const d = drag.current; drag.current = null; d?.end(e); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, []);
  const delta = (a, b, view) => (view === 'top' ? { x: b[0] - a[0], z: b[1] - a[1] } : { x: b[0] - a[0], y: b[1] - a[1] });
  const down = (e, what, view) => {
    if (e.button) return;
    const svg = e.currentTarget.ownerSVGElement ?? e.currentTarget, a = spotOf(svg, e);
    if (draft) { e.stopPropagation(); return place(a, view); }
    if (what === null) {
      if (!e.shiftKey) choose();
      let b = a;
      return start(e, (m) => { b = spotOf(svg, m); setBox({ view, a, b }); }, () => {
        setBox(null);
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.1) return;
        const inside = (x, y) => x > Math.min(a[0], b[0]) && x < Math.max(a[0], b[0]) && y > Math.min(a[1], b[1]) && y < Math.max(a[1], b[1]), v = view === 'top' ? 'z' : 'y';
        setChosen((old) => new Set([...(e.shiftKey ? old : []), ...stage.items.filter((i) => inside(i.x, v === 'z' || i.kind === 'truss' ? i[v] : i.y + i.h / 2)).map((i) => i.id), ...Object.entries(stage.places).filter(([, p]) => inside(p.x, p[v])).map(([id]) => `light ${id}`)]));
      });
    }
    setAdding(false); setPosition(null);
    let ids = chosen;
    if (e.shiftKey || e.metaKey) { ids = new Set(chosen); if (!ids.delete(what)) ids.add(what); setChosen(ids); if (!ids.has(what)) { e.stopPropagation(); return; } } else if (!chosen.has(what)) { ids = new Set([what]); setChosen(ids); }
    let next = null;
    start(e, (m) => { const b = spotOf(svg, m), d = delta(a, b, view); if (!next && Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) return; next = moveBy(stage, [...ids], d, { snap: step, view, attach: snap }); setPull(next); }, () => { setPull(null); if (next) setStage(() => next); });
  };
  const grips = (i, top) => {
    const out = [];
    if (top) { if (i.kind !== 'stand' && i.kind !== 'tower') { const [x, y] = overhang(i), bar = i.kind === 'tbar'; out.push({ what: 'w', x: (bar ? x : 0) + i.w * seen(i, true).part / 2, y: bar ? y : 0 }); } if (!['truss', 'tbar', 'stand', 'tower', 'screen'].includes(i.kind)) out.push({ what: 'd', x: 0, y: i.d / 2 }); if (i.kind !== 'stand') out.push({ what: 'turn', x: 0, y: -i.d / 2 - 0.4 }); return out; }
    if (!['stand', 'tower'].includes(i.kind)) out.push({ what: 'w', x: i.w / 2, y: i.kind === 'truss' ? 0 : i.kind === 'tbar' ? -i.h : -i.h / 2 });
    if (i.kind !== 'truss') out.push({ what: 'h', x: 0, y: -i.h });
    if (i.kind === 'truss') out.push({ what: 'lean', x: 0, y: -0.5 });
    return out;
  };
  const pullGrip = (e, t, what, view) => {
    if (e.button) return;
    const svg = e.currentTarget.ownerSVGElement, isLight = !!t.parts, v = view === 'top' ? 'z' : 'y', turned = (deg) => (snap ? Math.round(deg / 5) * 5 : Math.round(deg)), sized = (x) => (snap ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100);
    let next = null;
    start(e, (m) => {
      const b = spotOf(svg, m), p = isLight ? stage.places[t.id] : t, dx = b[0] - p.x, dy = b[1] - p[v];
      if (isLight) { const a = Math.atan2(-dx, -dy) * 180 / Math.PI; next = setPlace(stage, t.id, view === 'top' ? { turn: turned(a) } : { lean: turned(p.hang ? a : a > 0 ? a - 180 : a + 180) }); }
      else if (what === 'turn') next = setItem(stage, t.id, { turn: turned(Math.atan2(dx, dy) * 180 / Math.PI) });
      else if (what === 'lean') next = setItem(stage, t.id, { lean: turned(pulled(t, 'lean', dx, dy, false)) });
      else next = setItem(stage, t.id, { [what]: sized(pulled(t, what, dx, dy, view === 'top')) });
      setPull(next);
    }, () => { setPull(null); if (next) setStage(() => next); });
  };
  const edit = { chosen: draft ? new Set() : chosen, down, pull: pullGrip, focus: (what) => { if (!draft && !chosen.has(what)) choose(what); }, grips, box };

  // Adding things to the stage
  const addThing = (kind) => { const i = newItem(kind, newId()); setStage((s) => { let x = i.x; while (s.items.some((o) => o.kind === kind && Math.abs(o.x - x) < 0.4 && Math.abs(o.z - i.z) < 0.4)) x += 0.8; return { ...s, items: [...s.items, { ...i, x }] }; }); setThings(false); choose(i.id); };
  const remove = () => {
    const ids = new Set([...chosen].map(lightId).filter((x) => x !== null)), wires = relays.filter((r) => chosen.has(`light ${r.key}`) && wireAt(doc.wired, r) && !ids.has(r.light.id));
    // An empty channel cannot be removed, only a whole box.
    if (!ids.size && !wires.length && ![...chosen].some((w) => stage.items.some((i) => i.id === w))) return;
    const blocks = change((d) => { const list = d.stages.length ? d.stages : [stage]; return { ...d, stages: list.map((s) => (s.id === stage.id ? removeItems(s, [...chosen]) : s)), lights: ids.size ? d.lights.filter((l) => !ids.has(l.id)) : d.lights, ...(wires.length ? { wired: Object.fromEntries([...Object.entries(d.wired ?? {}).filter(([k]) => !wires.some((r) => r.key === k)), /* A channel for a UV lamp has one unless somebody says that it is empty. */ ...wires.filter((r) => r.uv).map((r) => [r.key, { kind: 'none' }])]) } : {}) }; });
    if (wires.length && !ids.size) say(`${wires.length === 1 ? 'Disconnected in the picture' : `${wires.length} things disconnected in the picture`}. Undo brings ${wires.length === 1 ? 'it' : 'them'} back`);
    if (ids.size) say(`${count(ids.size, 'light')}${blocks ? ` and ${count(blocks, 'block')} in your shows` : ''} removed. Undo brings ${ids.size === 1 && !blocks ? 'it' : 'them'} back`);
    choose();
  };
  const copy = () => {
    const ids = [...chosen].map(lightId).filter((x) => x !== null), from = doc.lights.filter((l) => ids.includes(l.id));
    if (!from.length && ![...chosen].some((w) => stage.items.some((i) => i.id === w))) return say('Something on a relay box cannot be copied by itself. Choose it on another channel');
    const left = relays.filter((r) => chosen.has(`light ${r.key}`) && !ids.includes(r.light.id)).length;
    const made = [], devices = {};
    let next = doc.nextId;
    for (const l of from) { const all = [...doc.lights, ...made], [address] = freeChannels(all, l.size, 1); if (address === undefined) return say('There are no free numbers left', 'bad'); const name = newNames(all, l.name.replace(/ \d+$/, ''), 1)[0], copied = copyLight(l, next, name, address); next = nextRow([copied], next); made.push(copied); devices[copied.id] = { ...doc.devices?.[l.id], like: l.id }; }
    let picked = [];
    const wires = copyWired(doc.wired, made.map((m, i) => [from[i], m])), all = onStage([...doc.lights, ...made], wires.wired), of = (id) => all.find((l) => l.id === id), pairs = [...made.map((m, i) => [from[i].id, m.id]), ...wires.keys].map(([a, b]) => [of(a), of(b)]).filter(([a, b]) => a && b);
    change((d) => { const list = d.stages.length ? d.stages : [stage]; return { ...d, nextId: Math.max(d.nextId, next), devices: { ...d.devices, ...devices }, ...(wires.keys.length ? { wired: wires.wired } : {}), lights: [...d.lights, ...made], stages: list.map((s) => { if (s.id !== stage.id) return s; const c = copyItems(s, [...chosen], newId); picked = c.ids; return moveBy({ ...c.stage, places: { ...c.stage.places, ...(pairs.length ? copyPlaces(s, pairs, all) : {}) } }, pairs.map(([, m]) => `light ${m.id}`), {}, { attach: snap }); }) }; });
    queueMicrotask(() => choose(...picked, ...made.map((m) => `light ${m.id}`)));
    if (left) say(`${left === 1 ? 'One thing' : `${left} things`} on a relay box ${left === 1 ? 'was' : 'were'} not copied. Each needs a channel of its own`);
  };
  useKey((e) => {
    if (typing(e) || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') { if (draft) return; setThings(false); return choose(); }
    if (e.metaKey && e.key === 'a') { e.preventDefault(); return setChosen(new Set([...stage.items.map((i) => i.id), ...doc.lights.map((l) => `light ${l.id}`), ...placed.filter((l) => l.wire).map((l) => `light ${l.id}`)])); }
    if (!chosen.size || draft) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    if (e.metaKey && e.key.toLowerCase() === 'd') { e.preventDefault(); copy(); }
    const by = e.shiftKey ? 0.5 : 0.1, d = { ArrowLeft: { x: -by }, ArrowRight: { x: by }, ArrowUp: views === 'top' ? { z: by } : { y: by }, ArrowDown: views === 'top' ? { z: -by } : { y: -by } }[e.key];
    if (d && !e.target.closest('.aimpad, [type=range]')) { e.preventDefault(); setStage((s) => moveBy(s, [...chosen], d, { view: views === 'top' ? 'top' : 'front', attach: snap && d.x !== undefined && 'keep' }), `nudge ${[...chosen].join()}`); }
  });

  // Placing new lights: a click for each of them.
  const place = ([across, other], view) => {
    const x = Math.round(across * 100) / 100, v = Math.round(other * 100) / 100;
    const next = draft.lights.find((l) => !draft.placed.includes(l.id));
    if (!next) return;
    const p = view === 'top' ? { x, y: 0, z: v } : { x, y: Math.max(0, v), z: 2 }, on = nearest(stage, p, view, 0.6), carrier = on && stage.items.find((i) => i.id === on.item);
    const made = setPlace(stage, next.id, { turn: 0, ...p, on, hang: carrier ? carrier.kind !== 'stand' : view !== 'top' && p.y > 2.2 }).places[next.id];
    setDraft({ ...draft, places: { ...draft.places, [next.id]: made }, placed: [...draft.placed, next.id] });
  };
  const finish = (given = draft) => {
    const { from } = given, { lights: made, places } = withFreeRows(given.lights, given.places, doc.lights, doc.nextId), missing = onStage(made).filter((l) => !places[l.id]);
    change((d) => { const list = d.stages.length ? d.stages : [stage]; return { ...d, // While they were placed, an undo can have set the counter back.
      nextId: nextRow(made, d.nextId), ...(from ? { devices: { ...d.devices, ...Object.fromEntries(made.map((l) => [l.id, { from }])) } } : {}), lights: [...d.lights, ...made], stages: list.map((s) => { if (s.id !== stage.id) return s; const some = { ...s, places: { ...s.places, ...places } }; return { ...some, places: { ...some.places, ...freePlaces(some, missing, onStage([...d.lights, ...made], d.wired)) } }; }) }; });
    // Only relays: there is nothing to see yet, so the next thing is to say what is connected.
    setDraft(null); setAdding(false); choose(...(onStage(made).length ? made : made.slice(0, 1)).map((l) => `light ${l.id}`));
  };

  const view = (v) => <StageView key={v} {...{ stage: shown, lights, means: known.means, ghost, edit, names: true, view: v, within: stage, frame: aimed ?? (lit ? () => new Map([...((look && tried()) || []), ...lit()]) : tried), running: !aimed && (!!look || !!lit), zoom: zoom[v][0], move: [zoom[v][1], zoom[v][2]] }} />;
  const at = doc.positions.find((p) => p.id === position), aimed = at ? () => new Map(doc.lights.flatMap((l) => l.parts.map((p) => { const a = abilities(l, p), [pan, tilt] = at.aims[p.row] ?? [HALF, HALF]; return [p.row, { level: a.moves ? 0.9 : 0, colour: [255, 255, 255], strobe: 0, pan: a.moves ? pan / 0xffffffff : null, tilt: a.moves ? tilt / 0xffffffff : null, haze: 0, smoke: 0, laser: 0 }]; }))) : null;
  // What is connected to a relay is on while it, or its box, is chosen. So it can be seen how it looks, and which things belong to a box.
  const shining = thingsOf(relay ? [relay.light] : light ? [light] : [], doc.wired).filter((t) => light || t.id === relay.key), lit = shining.length ? () => new Map(shining.flatMap((t) => t.parts.map((p) => [p.row, wireState(t.wire, 1)]))) : null;
  const wheel = useLatest((e) => {
    const v = e.target.closest('.stage')?.dataset.view;
    if (!v) return;
    e.preventDefault();
    setZoom((z) => { const [k, x, y] = z[v]; return { ...z, [v]: e.ctrlKey || e.metaKey ? [clamp(k * Math.exp(-e.deltaY / 200), 1, 8), x, y] : [k, clamp(x + e.deltaX / 100 / k, -10, 10), clamp(y + e.deltaY / 100 / k, -8, 8)] }; });
  });
  useEffect(() => { const el = area.current; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); }, [wheel]);
  const nearer = (by) => setZoom((z) => Object.fromEntries(Object.entries(z).map(([v, [k, x, y]]) => [v, [clamp(k * by, 1, 8), x, y]])));

  return <div className="side-by-side">
    <aside className="panel" aria-label="Lights and stage">
      {adding || draft ? <Wizard {...{ doc, known, say, stage, draft, setDraft, finish, close: () => { setDraft(null); setAdding(false); } }} />
        : relay ? <Wire key={relay.key} {...{ r: relay, wired: doc.wired, ranges: known.means[relay.key], set: setWired, place: stage.places[relay.key], put: (more, merge) => setStage((s) => setPlace(s, relay.key, more), merge && `${relay.key} ${merge}`), on: carrierOf(stage, stage.places[relay.key]), off: () => setStage((s) => detach(s, relay.key)), remove, back: () => choose(`light ${relay.light.id}`) }} />
        : light ? <Light key={light.id} {...{ light, doc, known, say, change, choose, setDevice, setLight, stage, setStage, remove, copy, back: () => choose(), wrong: wrong.filter((w) => w.light === light.id || w.with === light.id) }} />
          : item ? <Thing key={item.id} {...{ item, setStage, remove, copy, back: () => choose() }} />
            : chosen.size > 1 ? <><Top back={() => choose()} title={`${chosen.size} things`} /><div className="buttons">{[...chosen].some((w) => !wireKey(w)) && <button onClick={copy}>Copy</button>}<button className="bad" onClick={remove}>{[...chosen].every(wireKey) ? 'Disconnect' : 'Remove'}</button></div><p className="soft">Drag to move them together.</p></>
              : <>
                <Stages {...{ placed, change, say, stages, stage, setStageId }} />
                <h2>Lights</h2>
                {wrong.length > 0 && <p className="wrong" role="alert">{wrong[0].text}</p>}
                <ul className="list">{doc.lights.map((l) => <li key={l.id}><button onClick={() => choose(`light ${l.id}`)}><Fixture kind={l.parts.length > 1 ? 'bar' : pictureKind(l)} size={30} /><b>{l.name || 'No name'}</b><Display n={l.address + 1} small /></button><Below {...{ light: l, wired: doc.wired, choose }} /></li>)}</ul>
                <button className="main" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add a light</button>
                <button onClick={() => setThings(true)}><Icon n="plus" size={18} />Add to the stage</button>
                {movers(doc.lights).length > 0 && <Positions {...{ doc, change, say, position, setPosition }} />}
              </>}
    </aside>
    <div className="stage-area">
      <div className="tools">
        <Choice label="View" value={views} onChange={setViews} list={[['front', 'Front'], ['top', 'Top'], ['both', 'Both']]} small />
        <label className="tick"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />Snap</label>
        <span className="grow" />
        <span className="seg small" role="group" aria-label="Zoom"><button aria-label="Smaller" onClick={() => nearer(1 / 1.3)}>−</button><button onClick={() => setZoom({ front: [1, 0, 0], top: [1, 0, 0] })}>Fit</button><button aria-label="Bigger" onClick={() => nearer(1.3)}>+</button></span>
      </div>
      <div className={`stages ${views}${draft ? ' placing' : ''}`} ref={area}>{views !== 'top' && view('front')}{views !== 'front' && view('top')}
        {draft && draft.placed.length < draft.lights.length && <p className="tell">Click where “{draft.lights.find((l) => !draft.placed.includes(l.id)).name}” goes</p>}
      </div>
      {doc.lights.length > 0 && <div className="tryout" role="group" aria-label="Try a look">{Object.entries(LOOKS).filter(([id]) => !['dark', 'uv'].includes(id)).map(([id, l]) => <button key={id} aria-pressed={look === id && !at} onClick={() => { setPosition(null); setLook(look === id && !at ? null : id); }}><LookPreview look={id} />{l.name}</button>)}</div>}
    </div>
    {things && <Sheet title="Add to the stage" close={() => setThings(false)}><div className="cards">{Object.entries(THINGS).map(([k, t]) => <button key={k} onClick={() => addThing(k)}><ThingIcon kind={k} /><b>{t.name}</b></button>)}</div></Sheet>}
  </div>;
}

/** The name of what something hangs on, or null. */
const carrierOf = (stage, place) => { const i = place?.on && stage.items.find((x) => x.id === place.on.item); return i ? THINGS[i.kind].name : null; };
const ThingIcon = ({ kind }) => { const i = newItem(kind, 'x'), w = Math.min(i.w, 2.6), tall = i.h + (kind === 'desk' ? 0.8 : 0); return <span className="thing-icon" aria-hidden="true"><StageView stage={{ items: [{ ...i, x: 0, y: kind === 'truss' ? 1 : 0, w, label: undefined }], places: {} }} lights={[]} zoom={Math.min(8 / (w + 0.7), 5 / (tall + 0.7))} move={[0, 1.5 - (kind === 'truss' ? 1 : tall / 2)]} /></span>; };

function Stages({ placed, change, say, stages, stage, setStageId }) {
  const [asking, setAsking] = useState(null), [name, setName] = useState('');
  const set = (make) => change((d) => ({ ...d, stages: make(d.stages.length ? d.stages : [stage]) }));
  const save = (e) => { e.preventDefault(); const n = name.trim(); if (!n) return; if (asking === 'rename') set((l) => l.map((s) => (s.id === stage.id ? { ...s, name: n } : s))); else { const s = { ...(asking === 'copy' ? structuredClone(stage) : defaultStage(placed)), id: newId(), name: n }; set((l) => [...l, s]); setStageId(s.id); } setAsking(null); };
  const ask = (what) => { setName(what === 'rename' ? stage.name : what === 'copy' ? `${stage.name} copy` : `Stage ${stages.length + 1}`); setAsking(what); };
  return <div className="stage-pick"><label className="field"><span>Stage</span><select value={stage.id} onChange={(e) => { const v = e.target.value; if (v === '+new') ask('new'); else if (v === '+copy') ask('copy'); else if (v === '+rename') ask('rename'); else if (v === '+remove') { set((l) => l.filter((s) => s.id !== stage.id)); setStageId(null); say(`“${stage.name}” removed. Undo brings it back`); } else setStageId(v); }}>
    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<hr /><option value="+new">New stage…</option><option value="+copy">Copy this stage…</option><option value="+rename">Rename…</option>{stages.length > 1 && <option value="+remove">Remove this stage</option>}</select></label>
    {asking && <Sheet title={{ new: 'New stage', copy: 'Copy this stage', rename: 'Rename this stage' }[asking]} close={() => setAsking(null)}><form onSubmit={save}><TextField label="Name" value={name} onChange={setName} autoFocus /><div className="foot"><button type="button" onClick={() => setAsking(null)}>Cancel</button><button className="main">OK</button></div></form></Sheet>}</div>;
}

/** What is it, which mode, how many, which numbers, and where. */
function Wizard({ doc, known, say, stage, draft, setDraft, finish, close }) {
  const [kind, setKind] = useState(null), [device, setDevice] = useState(null), [make, setMake] = useState(null), [drop, setDrop] = useState(false), [mode, setMode] = useState(null), [own, setOwn] = useState(LIMITS.general), [many, setMany] = useState(1), [made, setMade] = useState(null), typed = useRef(''), [off, setOff] = useState({}), [on, setOn] = useState(() => stage.items.find((i) => i.kind === 'truss')?.id ?? '');
  const k = device ?? KINDS[kind], from = device?.modes.find((m) => m.name === mode), does = device ? null : mode === 'own' || (k && !k.modes.length) ? Array(own).fill(kind === 'switch' ? 'relay' : 'other') : k?.modes[mode]?.[1], size = from?.size ?? does?.length ?? 1, most = howMany(doc.lights, size), bad = made ? clashes(doc.lights, made, size) : {};
  const fresh = (n, s = size) => { const a = freeChannels(doc.lights, s, n); return newNames(doc.lights, k.name, n).slice(0, a.length).map((name, i) => ({ name, address: a[i] })); };
  // Names and numbers that were typed stay. Untouched ones are made new, so that they fit together.
  const count_ = (n) => { setMany(n); setMade((l) => { if (!l || JSON.stringify(l) === JSON.stringify(fresh(l.length))) return fresh(n); if (n <= l.length) return l.slice(0, n); const all = [...doc.lights, ...l.map((m) => ({ ...m, size }))], a = freeChannels(all, size, n - l.length); return [...l, ...newNames(all, k.name, a.length).map((name, i) => ({ name, address: a[i] }))]; }); };
  const set = (i, more) => setMade((l) => l.map((x, j) => (i === j ? { ...x, ...more } : x)));
  // Of a light with only relays there is nothing to place: what is connected to it gets places later.
  const nowhere = made && !onStage([from ? lightFrom(from, 3, 'x', 0) : makeLight(3, 'x', 0, does)]).length;
  if (draft) { const left = draft.lights.length - draft.placed.length; return <><h1>Place {draft.lights.length === 1 ? 'it' : 'them'}</h1><p className="soft">{left ? `Click on the stage. ${left} to go.` : 'All of them have a place.'}</p>
    <label className="field"><span>Or spread out on</span><select value={on} onChange={(e) => setOn(e.target.value)}>{stage.items.filter((i) => THINGS[i.kind].carries && i.kind !== 'stand').map((i, _, list) => { const same = list.filter((x) => x.kind === i.kind && !x.label); return <option key={i.id} value={i.id}>{i.label || `${THINGS[i.kind].name}${same.length > 1 ? ` ${same.indexOf(i) + 1}` : ''}`}</option>; })}<option value="">The floor</option></select></label>
    <button onClick={() => setDraft({ ...draft, places: spread(stage, draft.lights, on || null), placed: draft.lights.map((l) => l.id) })}>Spread out</button>
    <button className="main" onClick={() => finish()}>{left ? 'Place the rest for me' : 'Done'}</button><button className="quiet" onClick={close}>Cancel</button></>; }
  /** A device from the library or one's own. With one usable mode there is nothing to choose, but it is still said which one it is. */
  const take = (d) => { const can = d.modes.filter((m) => !m.wrong); setDevice(d); setMade(null); setMany(1); setMode(can.length === 1 ? can[0].name : null); };
  const uses = device?.mine ? doc.lights.filter((l) => known.devices[l.id]?.id === device.id) : [];
  const maker = make && <MakeDevice start={make} close={() => setMake(null)} done={(d) => { setMake(null); known.again(d.id); take(d); const lost = misfits(d, doc.lights, known); if (lost) say(lost, 'bad'); }} />;
  /** All its channels are lamps for the app, whatever is plugged in. */
  const pack = device?.modes.some((m) => m.size > 1 && m.parts.every((p) => p.channels.every((c) => c.does === 'brightness')));
  if (!kind && !device) return <><div className="panel-top">{doc.lights.length > 0 && <button className="icon" aria-label="Back" onClick={close}><Icon n="back" /></button>}<h1>{doc.lights.length ? 'What is it?' : 'What light do you have?'}</h1></div>
    <DeviceSearch focus={false} typed={typed} put={take} none={(text) => <div className="nothing"><p><b>Nothing found for “{text}”.</b> {/rela[iy]|switch|schalt|dimm/i.test(text) ? 'For a box that switches or dims other things, choose “Relay box” below.' : 'Make this device yourself, or choose a kind below.'}</p><button onClick={() => setMake({ name: text })}>Make your own device…</button></div>} />
    <h2>Or choose a kind</h2><div className="kinds">{Object.entries(KINDS).map(([id, t]) => <button key={id} onClick={() => { setKind(id); setMode(t.modes.length ? null : 'own'); }}><Fixture kind={t.picture} size={54} /><b>{t.name}</b></button>)}</div><button onClick={() => setMake({})}><Icon n="plus" size={16} />Make your own device…</button>{maker}</>;
  const back = () => { if (made) setMade(null); else { setKind(null); setDevice(null); setMode(null); } };
  if (!made && device) return <><div className="panel-top"><button className="icon" aria-label="Back" onClick={back}><Icon n="back" /></button><h1>Which mode?</h1></div><p><b>{device.name}</b><br /><small>{[device.maker, device.mine ? 'made by you' : `from: ${device.source}`].filter(Boolean).join(', ')}</small></p><p className="soft">It is in the menu of the light.</p>
    <div className="modes">{device.modes.map((m) => <button key={m.name} disabled={!!m.wrong} aria-pressed={mode === m.name} onClick={() => setMode(m.name)}><b>{m.name}</b><span>{m.wrong ? `Cannot be added: ${m.wrong}` : [m.name === count(m.size, 'channel') ? null : count(m.size, 'channel'), m.parts.length > 1 ? count(m.parts.length, 'part') : null].filter(Boolean).join(', ')}</span></button>)}</div>
    {pack && <p className="soft">Looks dim everything on it like lamps. For a fan, a smoke machine or other things on it, choose the kind “Relay box” instead.</p>}
    {device.modes.every((m) => m.wrong) && <p className="soft">SoundSwitch’s files have no place for this device. Choose a kind instead, or make your own device with fewer channels in one part.</p>}
    <button className="main" disabled={!from || !most} onClick={() => count_(1)}>Next</button>{from && !most && <p className="wrong" role="alert">There is no room for this light</p>}
    {device.mine && <div className="buttons"><button onClick={async () => setMake({ device: await api.wholeDevice(device.id) })}>Edit device…</button><button className="bad" onClick={() => setDrop(true)}>Delete device…</button></div>}
    {drop && <Sheet title={`Delete “${device.name}”?`} close={() => setDrop(false)}><p>{uses.length ? `${count(uses.length, 'light')} in this project ${uses.length === 1 ? 'is' : 'are'} this device. ${uses.length === 1 ? 'It stays and keeps' : 'They stay and keep'} working, but the picture no longer knows what the values mean.` : 'No light in this project is this device.'}</p><p className="soft">This cannot be undone. Lights in other projects stay too.</p><div className="foot"><button onClick={() => setDrop(false)}>Cancel</button><button className="bad" onClick={async () => { await api.dropDevice(device.id); known.again(device.id); setDrop(false); setDevice(null); setMode(null); say(`“${device.name}” deleted`); }}>Delete</button></div></Sheet>}{maker}</>;
  if (!made) return <><div className="panel-top"><button className="icon" aria-label="Back" onClick={back}><Icon n="back" /></button><h1>{k.modes.length ? 'Which mode?' : 'How many channels?'}</h1></div><p className="soft">It is in the menu of the light.</p>
    <div className="modes">{k.modes.map(([what, d], i) => <button key={what} aria-pressed={mode === i} onClick={() => setMode(i)}><b>{d.length} channel{d.length === 1 ? '' : 's'}</b><span>{what}</span></button>)}{k.modes.length > 0 && <button aria-pressed={mode === 'own'} onClick={() => setMode('own')}><b>Another one</b><span>{kind === 'switch' ? 'Another number of relays' : 'Say yourself what they do'}</span></button>}</div>
    {mode === 'own' && <Stepper label="Channels" value={own} min={1} max={kind === 'switch' ? LIMITS.general : 64} set={setOwn} />}
    {kind === 'switch' ? <p className="soft">A box with more than {LIMITS.general} channels? Add it as two or more boxes with {LIMITS.general} each. The second one starts {LIMITS.general} numbers after the first.</p> : mode === 'own' && own > LIMITS.general && <p className="soft">After placing it, say in Details what each channel does.</p>}
    <button className="main" disabled={mode === null || !most} onClick={() => count_(1)}>Next</button>{mode !== null && !most && <p className="wrong" role="alert">There is no room for this light</p>}</>;
  return <><div className="panel-top"><button className="icon" aria-label="Back" onClick={back}><Icon n="back" /></button><h1>How many?</h1></div>
    <Stepper label={`${k.name}: how many`} value={many} min={1} max={most} set={count_} />{many === most && <p className="soft">{most === 1 ? 'Only one fits.' : `No more than ${most} fit.`}</p>}
    <h2>Set these numbers</h2><p className="soft">Each light needs its own start number.</p>
    <ul className="copies">{made.map((m, i) => <li key={i}><TextField label={`Name ${i + 1}`} value={m.name} onChange={(name) => set(i, { name })} /><NumberField label="Number" className="red" onWrong={(w) => setOff((o) => ({ ...o, [i]: w }))} value={m.address + 1} min={1} max={LIMITS.channels} onChange={(n) => set(i, { address: n - 1 })} />{bad[i] && <p className="wrong" role="alert">{bad[i]}</p>}</li>)}</ul>
    <button className="main" disabled={Object.keys(bad).length > 0 || made.some((_, i) => off[i])} onClick={() => { let next = doc.nextId; (nowhere ? finish : setDraft)({ lights: made.map((m) => { const l = from ? lightFrom(from, next, m.name.trim(), m.address) : makeLight(next, m.name.trim(), m.address, does); next = nextRow([l], next); return l; }), places: {}, placed: [], ...(from ? { from: { id: device.id, mode: from.name, ...(device.mine ? { made: { id: device.id, maker: device.maker, name: device.name, codes: [], modes: [{ name: from.name, size: from.size, parts: from.parts }] } } : {}) } } : {}) }); }}>{nowhere ? 'Next: what is connected' : `Next: place ${many === 1 ? 'it' : 'them'}`}</button></>;
}
const Stepper = ({ label, value, min, max, set }) => <div className="stepper" role="group" aria-label={label}><button aria-label="One less" disabled={value <= min} onClick={() => set(value - 1)}>−</button><NumberField hidden label={label} value={value} min={min} max={max} onChange={set} /><button aria-label="One more" disabled={value >= max} onClick={() => set(value + 1)}>+</button></div>;

function Light({ light, doc, known, say, change, choose, setDevice, setLight, stage, setStage, remove, copy, back, wrong }) {
  const [detailed] = useState(() => wrong.some((w) => /what the others do/.test(w.text)));
  const place = stage.places[light.id], put = (more, merge) => setStage((s) => setPlace(s, light.id, more), merge && `${light.id} ${merge}`), moves = light.parts.some((p) => abilities(light, p).moves), risky = light.parts.filter((p) => abilities(light, p).risky || p.channels.some((c) => c.does === 'relay'));
  const always = alwaysOn(namedTracks(tracksOf([light]), doc.wired, known.means));
  const other = wrong.find((w) => /already used/.test(w.text)), free = () => { const [a] = freeChannels(doc.lights.filter((l) => l !== light), light.size, 1); if (a !== undefined) setLight(light.id, (l) => ({ ...l, address: a })); };
  return <><Top back={back} title={light.name || 'No name'} />
    {wrong.map((w) => <p key={w.text} className="wrong" role="alert">{w.text}</p>)}{other && <button onClick={free}>Find a free number</button>}
    <TextField label="Name" value={light.name} onChange={(name) => setLight(light.id, (l) => renamed(l, name), 'name')} />
    <NumberField label="Number on the light" className="red" value={light.address + 1} min={1} max={LIMITS.channels - light.size + 1} onChange={(n) => setLight(light.id, (l) => ({ ...l, address: n - 1 }), 'address')} />
    {risky.length > 0 && <p className="soft">{light.parts.length > risky.length ? `${risky.map((p) => p.name.replace(` - ${light.name}`, '')).join(', ')}: only` : 'Only'} runs where you give it a block.{always.length ? ` ${always.join(', ')} ${always.length === 1 ? 'is' : 'are'} on by ${always.length === 1 ? 'itself' : 'themselves'}, except where a block turns ${always.length === 1 ? 'it' : 'them'} off.` : ''}</p>}
    <Device {...{ light, known, chosen: doc.devices?.[light.id], lights: doc.lights, set: (is) => setDevice(light.id, is), say }} />
    <Connections {...{ light, wired: doc.wired, choose, known: known.devices[light.id], box: () => setLight(light.id, (l) => ({ ...l, parts: l.parts.map((p) => ({ ...p, channels: p.channels.map((c, i) => ({ ...c, does: 'relay', name: isPlain(c.name) ? named('relay', i, p.channels.map(() => 'relay')) : c.name })) })) })) }} />
    {place && <Fixed {...{ place, put, on: carrierOf(stage, place), off: () => setStage((s) => detach(s, light.id)) }} />}
    {moves && <div className="ticks"><label className="tick"><input type="checkbox" checked={!!place?.swapPan} onChange={(e) => put({ swapPan: e.target.checked })} />Swap left and right</label><label className="tick"><input type="checkbox" checked={!!place?.swapTilt} onChange={(e) => put({ swapTilt: e.target.checked })} />Swap up and down</label></div>}
    <div className="buttons"><button onClick={copy}>Copy</button><button className="bad" onClick={remove}>Remove</button></div>
    <details open={detailed || undefined}><summary>Details</summary>
      {place && <Exact {...{ place, put }} />}
      <Channels light={light} update={(make, merge) => setLight(light.id, make, merge)} drop={(at) => { const lost = change((d) => dropChannel(d, light.id, at, known.types)), last = at === light.size - 1; if (!last || lost) say(`Channel ${light.address + at + 1} removed${lost ? `, with ${count(lost, 'block')} in your shows` : ''}.${last ? ' Undo brings it back' : ' Those after it have one number less now. If that is not so on the light itself, undo it'}`); }} />
    </details></>;
}
/** What every channel does, for people who have the manual open. */
function Channels({ light, update, drop }) {
  const single = light.parts.length === 1, fine = light.parts.some((p) => p.channels.some((c) => c.fine !== undefined && c.fine !== c.at)), open = single && !fine;
  const part = (i, make, merge) => update((l) => ({ ...l, parts: l.parts.map((p, j) => (i === j ? make(p) : p)) }), merge), set = (i, at, make, merge) => part(i, (p) => ({ ...p, channels: p.channels.map((x) => (x.at === at ? make(x) : x)) }), merge);
  const add = () => update((l) => ({ ...l, size: l.size + 1, parts: [{ ...l.parts[0], channels: [...l.parts[0].channels, { at: l.size, does: 'other', name: WORDS.other }] }] }));
  return <>{light.parts.map((p, i) => <section key={p.row}>{!single && <TextField label={`Part ${i + 1}`} value={p.name} onChange={(name) => part(i, (x) => ({ ...x, name }), `part ${i}`)} />}
    <table><thead><tr><th scope="col">No.</th><th scope="col">Does</th><th scope="col">Name</th>{open && <th><span className="hidden">Remove</span></th>}</tr></thead><tbody>{p.channels.map((x) => { const n = light.address + x.at + 1; return <tr key={x.at}><td>{n}{x.fine !== undefined && x.fine !== x.at ? `+${light.address + x.fine + 1}` : ''}</td>
      <td><select aria-label={`What channel ${n} does`} value={x.does} onChange={(e) => { const does = e.target.value; set(i, x.at, (o) => ({ ...o, does, name: isPlain(o.name) ? named(does, 0, [does]) : o.name })); }}>{GROUPS.map(([g, list]) => <optgroup key={g} label={g}>{list.filter((d) => d in DOES).map((d) => <option key={d} value={d}>{WORDS[d]}</option>)}</optgroup>)}</select></td>
      <td><input aria-label={`Name of channel ${n}`} value={x.name} onChange={(e) => set(i, x.at, (o) => ({ ...o, name: e.target.value }), `channel ${i} ${x.at}`)} /></td>{open && <td><button className="icon" disabled={p.channels.length < 2} aria-label={`Remove channel ${n}`} onClick={() => drop(x.at)}><Icon n="close" size={16} /></button></td>}</tr>; })}</tbody></table></section>)}
    {open ? <button onClick={add}><Icon n="plus" size={16} />Channel</button> : <p className="soft">Channels of this light cannot be added or removed.</p>}</>;
}

function Thing({ item, setStage, remove, copy, back }) {
  const kind = THINGS[item.kind], set = (more, merge) => setStage((s) => setItem(s, item.id, more), `${item.id} ${merge}`), field = (label, name, more) => <NumberField key={name} label={label} value={item[name]} step={0.01} suffix="m" min={-20} max={20} {...more} onChange={(v) => set({ [name]: v }, name)} />, size = { min: 0.1, max: 40 }, k = item.kind;
  return <><Top back={back} title={item.label || kind.name} />
    <div className="exact">{k !== 'stand' && k !== 'tower' && field(k === 'truss' ? 'Length' : 'Width', 'w', size)}{k !== 'truss' && field('Height', 'h', size)}{!['truss', 'stand', 'tbar', 'tower'].includes(k) && field('Depth', 'd', size)}</div>
    <div className="exact">{field('Left, right', 'x')}{field('Above the floor', 'y', { min: 0 })}{field('Front, back', 'z')}{k !== 'stand' && <NumberField label="Turn" value={item.turn} min={-180} max={180} suffix="°" onChange={(turn) => set({ turn }, 'turn')} />}{['truss', 'tower', 'tbar'].includes(k) && <NumberField label="Lean" value={item.lean} min={-90} max={90} suffix="°" onChange={(lean) => set({ lean }, 'lean')} />}</div>
    <TextField label="Text on it" value={item.label ?? ''} onChange={(label) => set({ label }, 'label')} />
    <div className="buttons"><button onClick={copy}>Copy</button><button className="bad" onClick={remove}>Remove</button></div></>;
}

/** Places that all moving lights can point at. */
function Positions({ doc, change, say, position, setPosition }) {
  const p = doc.positions.find((x) => x.id === position), list = movers(doc.lights), update = (make, merge) => change((d) => ({ ...d, positions: d.positions.map((x) => (x.id === position ? make(x) : x)) }), `${position} ${merge}`);
  const add = () => { const n = { id: newId().toUpperCase(), own: true, name: `Position ${doc.positions.length + 1}`, aims: { ...(p ?? doc.positions[0])?.aims } }; change((d) => ({ ...d, positions: [...d.positions, n] })); setPosition(n.id); };
  const drop = () => { const uses = (b) => b?.position === position, n = doc.shows.reduce((n, s) => n + s.blocks.filter(uses).length, 0); change((d) => ({ ...d, positions: d.positions.filter((x) => x.id !== position), shows: d.shows.map((s) => ({ ...s, blocks: s.blocks.filter((b) => !(uses(b) && b.move !== 'move')).map((b) => (uses(b) ? { ...b, position: undefined } : b)), ...(s.parts ? { parts: s.parts.map((x) => ({ ...x, own: Object.fromEntries(Object.entries(x.own ?? {}).map(([k, b]) => [k, uses(b) ? { ...b, position: undefined } : b])) })) } : {}) })) })); setPosition(null); say(`“${p.name}” removed${n ? `, also from ${count(n, 'block')} in your shows` : ''}. Undo brings it back`); };
  return <details open={!!p || undefined}><summary>Positions</summary><div className="chips" role="group" aria-label="Position">{doc.positions.map((x) => <button key={x.id} aria-pressed={x.id === position} onClick={() => setPosition(x.id === position ? null : x.id)}>{x.name}</button>)}<button onClick={add}><Icon n="plus" size={16} />New</button></div>
    {p && <><TextField label="Name" value={p.name} onChange={(name) => update((x) => ({ ...x, name }), 'name')} />{list.map((m) => { const [a, b] = p.aims[m.row] ?? [HALF, HALF]; return <AimPad key={m.row} name={m.name} value={[a / 0xffffffff, b / 0xffffffff]} onChange={(x, y) => update((o) => ({ ...o, aims: { ...o.aims, [m.row]: [Math.round(x * 0xffffffff), Math.round(y * 0xffffffff)] } }), m.row)} />; })}
      <div className="buttons">{list.length > 1 && <button onClick={() => update((x) => ({ ...x, aims: { ...x.aims, ...Object.fromEntries(list.map((m) => [m.row, x.aims[list[0].row] ?? [HALF, HALF]])) } }), 'all')}>All like the first</button>}{p.own && <button className="bad" onClick={drop}>Remove</button>}</div></>}</details>;
}
function AimPad({ name, value: [x, y], onChange }) {
  const put = (e) => { const r = e.currentTarget.getBoundingClientRect(); onChange(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); };
  return <div className="aim"><b>{name}</b><div className="aimpad" role="slider" tabIndex={0} aria-label={`${name} points at`} aria-valuenow={Math.round(x * 100)} aria-valuetext={`${Math.round(x * 100)}% across, ${Math.round(y * 100)}% up or down`} onKeyDown={(e) => { const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onChange(clamp(x + d[0], 0, 1), clamp(y + d[1], 0, 1)); } }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); put(e); }} onPointerMove={(e) => e.buttons && put(e)}><i style={{ left: `${x * 100}%`, top: `${y * 100}%` }} /></div></div>;
}

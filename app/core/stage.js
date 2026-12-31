// The stage: what stands and hangs where, in metres. `x` goes from left (-) to right (+) as the crowd sees it, `y` is the height above the
// floor, `z` goes from the front (0) to the back. The front view shows x and y, the top view x and z, both of the same things.
//
// A stage is { id, name, items, places }. An item is { id, kind, x, y, z, w, h, d, turn, lean, label }: `turn` as seen from above and `lean` as
// seen from the front, in degrees. `places` has every light: { x, y, z, turn, lean, hang, swapPan, swapTilt, on: { item, s } }. A light that is `on`
// something is `s` of the way along it, from 0 to 1, and moves with it. What is connected to a relay box has a place too, under "row/at", and the
// box has none (see onStage). The window uses this file.
import { abilities } from './timeline.js';
import { isBox, thingsOf, WIRES } from './wired.js';

const DEG = Math.PI / 180, round = (v, step = 0.001) => Math.round(v / step) * step, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), tidy = (v) => Math.round(v * 1000) / 1000;
/** Everything that can be put on a stage. `carries`: lights can hang on it. */
export const KINDS = {
  truss: { name: 'Truss', w: 4, h: 0.3, d: 0.3, y: 3, z: 2.5, carries: true },
  tower: { name: 'Upright truss', w: 0.3, h: 3, d: 0.3, z: 2.5, carries: true },
  stand: { name: 'Stand', w: 0.8, h: 2, d: 0.8, z: 2, carries: true },
  tbar: { name: 'Stand with T-bar', w: 1.2, h: 2.4, d: 0.8, z: 2, carries: true },
  desk: { name: 'DJ desk', w: 1.8, h: 1, d: 0.7, z: 1.5 },
  riser: { name: 'Riser', w: 3, h: 0.4, d: 2, z: 2 },
  speaker: { name: 'Speaker', w: 0.5, h: 1.5, d: 0.5, z: 1 },
  screen: { name: 'Screen', w: 3, h: 1.7, d: 0.1, y: 1.2, z: 3.8 },
  crowd: { name: 'Crowd', w: 5.5, h: 0.8, d: 3, z: -2.5 },
  box: { name: 'Box', w: 1, h: 1, d: 1, z: 2, label: 'Box' },
};
const MIN = { truss: { w: 0.5 }, tower: { h: 0.5 }, stand: { h: 0.5 }, tbar: { h: 0.5, w: 0.4 } };

export const newItem = (kind, id, at = {}) => { const { name, carries, ...k } = KINDS[kind]; return { id, kind, x: 0, y: 0, turn: 0, lean: 0, ...k, ...at }; };

/** Where lights are fixed to something: from one end to the other, in metres. Null when it carries nothing. */
export function rail(i) {
  const c = Math.cos(i.turn * DEG), s = Math.sin(i.turn * DEG), lc = Math.cos(i.lean * DEG), ls = Math.sin(i.lean * DEG), along = (half, y, x = i.x) => [{ x: x - half * c * lc, y: y - half * ls, z: i.z + half * s * lc }, { x: x + half * c * lc, y: y + half * ls, z: i.z - half * s * lc }];
  if (i.kind === 'truss') return along(i.w / 2, i.y);
  if (i.kind === 'tbar') return along(i.w / 2, i.y + i.h * lc, i.x - i.h * ls); // it leans around its foot
  if (i.kind === 'tower') return [{ x: i.x, y: i.y, z: i.z }, { x: i.x + i.h * ls, y: i.y + i.h * lc, z: i.z }];
  if (i.kind === 'stand') return [{ x: i.x, y: i.y + i.h, z: i.z }, { x: i.x, y: i.y + i.h, z: i.z }];
  return null;
}
/** Where a light really is. */
export function spot(stage, place) {
  const on = place.on && stage.items.find((i) => i.id === place.on.item), r = on && rail(on);
  if (!r) return { x: place.x, y: place.y, z: place.z };
  const [a, b] = r, s = place.on.s;
  return { x: tidy(a.x + (b.x - a.x) * s), y: tidy(a.y + (b.y - a.y) * s), z: tidy(a.z + (b.z - a.z) * s) };
}
/** How far the upper end of something that leans is from its foot, seen from above: along its own two directions, the second one to the front. */
export function overhang(i) {
  const x = i.kind === 'tbar' ? -i.h * Math.sin(i.lean * DEG) : i.kind === 'tower' ? i.h * Math.sin(i.lean * DEG) : 0;
  return [x * Math.cos(i.turn * DEG), -x * Math.sin(i.turn * DEG)];
}
/** How something is seen: turned by `angle` degrees (clockwise), and `part` of its width plus `side`, the part of its depth that shows. */
export function seen(i, top) {
  const c = Math.cos(i.turn * DEG), flat = Math.max(0.05, Math.abs(Math.cos(i.lean * DEG)));
  if (top) return { angle: i.turn, part: i.kind === 'truss' || i.kind === 'tbar' ? flat : 1, side: 0 };
  const thin = !['tower', 'stand', 'crowd'].includes(i.kind), part = thin ? Math.abs(c) : 1, side = thin ? i.d * Math.abs(Math.sin(i.turn * DEG)) : 0;
  if (i.kind === 'truss') { const dx = part * Math.cos(i.lean * DEG), dy = (c < 0 ? -1 : 1) * Math.sin(i.lean * DEG); return { angle: -Math.atan2(dy, dx) / DEG, part: Math.hypot(dx, dy), side }; }
  return { angle: i.kind === 'tower' ? i.lean : ['tbar', 'box'].includes(i.kind) ? -i.lean : 0, part, side };
}
/** The size or lean something gets when its grip is pulled to (dx, dy) from where it stands, in metres as seen in one view. */
export function pulled(i, what, dx, dy, top) {
  const { angle, part, side } = seen(i, top), r = -angle * DEG, x = dx * Math.cos(r) + dy * Math.sin(r), y = -dx * Math.sin(r) + dy * Math.cos(r);
  if (what === 'lean') { const c = Math.cos(i.turn * DEG), a = -Math.atan2(dx, dy); return Math.atan2((c < 0 ? -1 : 1) * Math.sin(a), Math.cos(a) / Math.max(0.05, Math.abs(c))) / DEG; }
  if (what === 'w') return Math.max(0.1, (Math.abs(x - (top && i.kind === 'tbar' ? overhang(i)[0] : 0)) * 2 - side) / Math.max(0.1, part));
  return what === 'd' ? Math.abs(y) * 2 : Math.max(0.1, y);
}
/** The nearest thing a light could be fixed to, as { item, s }, or null. `view` is "front" or "top": what the person cannot see does not count. */
export function nearest(stage, p, view = 'front', reach = 0.35) {
  const [u, v] = view === 'top' ? ['x', 'z'] : ['x', 'y'];
  let best = null, far = reach;
  for (const i of stage.items) {
    const r = rail(i);
    if (!r) continue;
    const [a, b] = r, dx = b[u] - a[u], dy = b[v] - a[v], len = dx * dx + dy * dy, s = len ? clamp(((p[u] - a[u]) * dx + (p[v] - a[v]) * dy) / len, 0, 1) : i.kind === 'tower' ? 1 : 0.5;
    const d = Math.hypot(p[u] - a[u] - dx * s, p[v] - a[v] - dy * s);
    if (d < far) { far = d; best = { item: i.id, s: tidy(s) }; }
  }
  return best;
}

/** What a light looks like. */
export function pictureKind(light, part = light.parts[0]) {
  if (light.wire) return WIRES[light.wire.kind].picture;
  // Before the name counts: a box called "Laser relay" is still a box.
  if (isBox(part)) return 'switch';
  const a = abilities(light, part), has = (d) => part.channels.some((c) => c.does === d);
  if (a.moves) return 'mover';
  if (has('laser') || (a.risky && /laser/i.test(`${light.name} ${part.name}`))) return 'laser';
  if (has('hazer') || has('smoke') || a.risky) return 'hazer';
  if (a.control === 'uv') return 'uv';
  if (a.control === 'colour') return /bar|leiste|strip|batten/i.test(part.name) && light.parts.length === 1 ? 'bar' : 'par';
  if (a.control === 'brightness') return 'lamp';
  if (has('relay')) return 'switch';
  return 'other';
}
/** The same with what is known about its values (see explain() in picture.js): something with beams that turn, and lamps of its own. */
export function drawnAs(light, part, means = {}) {
  const kind = pictureKind(light, part), says = (what) => part.channels.some((c) => c.does !== 'laser' && means[`${part.row}/${c.at}`]?.some((r) => r.what === what));
  if (!means[`${part.row}/known`] || !['par', 'bar', 'lamp', 'other'].includes(kind)) return kind;
  return says('turn') ? 'derby' : kind === 'other' && says('lamp') ? 'lamp' : kind;
}
/** The parts of a light that can be seen. Relays cannot: what they switch is on the stage by itself. */
export const shownParts = (light) => (light.wire ? light.parts : light.parts.filter((p) => pictureKind(light, p) !== 'switch'));
/** Everything that has a place on a stage: the lights, without those that are only relays, and what is connected to relays. */
export const onStage = (lights, wired) => [...lights.filter((l) => shownParts(l).length), ...thingsOf(lights, wired)];

const FLOOR = new Set(['uv', 'hazer', 'laser', 'fan', 'thing', 'other']), WIDE = { bar: 1, uv: 0.6 };
/** How far the parts of a light are from each other. Many pixels sit closer together, or a light could be wider than the room. */
const space = (light) => (light.wire ? (WIDE[pictureKind(light)] ?? 0.34) * (light.wire.size ?? 1) * 1.3 : Math.min(0.32, 2.56 / shownParts(light).length));
/** How wide a light is, in metres. One with several parts is a bar with all of them side by side. */
export const widthOf = (light) => { const n = shownParts(light).length; return n > 1 ? n * space(light) : (WIDE[pictureKind(light, shownParts(light)[0])] ?? 0.34) * (light.wire?.size ?? 1); };
export const partOffset = (light, i) => (i - (shownParts(light).length - 1) / 2) * space(light);

const placed = (stage, id, on, more = {}) => { const p = { turn: 0, hang: true, x: 0, y: 0, z: 0, ...more, on }; return { ...p, ...spot(stage, p) }; };
/** Free places for lights that have none: on a truss, stand or T-bar where there is one, others on the floor. `all` has the lights that hang there already, to know how wide they are. */
export function freePlaces(stage, lights, all = lights) {
  const wide = new Map(all.map((l) => [String(l.id), widthOf(l)])), carriers = stage.items.filter((i) => i.kind === 'truss' || i.kind === 'tbar');
  const out = {}, taken = new Map(carriers.map((i) => [i.id, Object.entries(stage.places).filter(([, p]) => p.on?.item === i.id).map(([id, p]) => ({ s: p.on.s, half: (wide.get(id) ?? 0.34) / 2 }))]));
  let floor = Object.values(stage.places).filter((p) => !p.on && p.y < 0.5).length;
  for (const l of lights) {
    if (!FLOOR.has(pictureKind(l)) && carriers.length) {
      // The middle of the widest gap that is left. One where the light fits comes before every other.
      const half = widthOf(l) / 2;
      let best = null;
      // Where nothing fits, the place furthest from the others counts, so that they do not pile up at one end.
      const offer = (i, x, free, room) => { const fits = free >= 2 * half - 1e-9, gap = fits ? room : Math.min(i.w, ...taken.get(i.id).map((o) => Math.abs(o.s * i.w - x))); if (!best || (fits && !best.fits) || (fits === best.fits && gap > best.gap + 1e-9)) best = { i, s: clamp(x / i.w, 0, 1), gap, fits }; };
      for (const i of carriers) {
        const on = taken.get(i.id).slice().sort((a, b) => a.s - b.s), last = on.at(-1);
        if (!last) { offer(i, i.w / 2, i.w, i.w); continue; }
        const left = on[0].s * i.w - on[0].half, right = i.w - last.s * i.w - last.half;
        offer(i, Math.max(half, Math.min(on[0].s * i.w / 3, left - half)), left, on[0].s * i.w);
        on.slice(1).forEach((z, k) => { const from = on[k].s * i.w + on[k].half, to = z.s * i.w - z.half; offer(i, (from + to) / 2, to - from, (z.s - on[k].s) * i.w / 2); });
        offer(i, i.w - Math.max(half, Math.min((1 - last.s) * i.w / 3, right - half)), right, (1 - last.s) * i.w);
      }
      taken.get(best.i.id).push({ s: best.s, half });
      out[l.id] = placed(stage, l.id, { item: best.i.id, s: tidy(best.s) });
    } else { const side = floor % 2 ? 1 : -1, n = Math.floor(floor / 2); out[l.id] = { x: tidy(side * Math.max(0.5, 3.6 - n * 0.8)), y: 0, z: tidy(1.6 + (n % 3) * 0.5), turn: 0, hang: false, on: null }; floor++; }
  }
  return out;
}
/** Evenly on one truss, T-bar or upright, or along the floor (`item` null). */
export function spread(stage, lights, item) {
  // The same room between all of them, so a wide light gets more. When they do not fit, each gets its share.
  const on = item && stage.items.find((i) => i.id === item), wide = lights.map(widthOf), sum = wide.reduce((a, b) => a + b, 0), long = on ? (on.kind === 'tower' ? on.h : on.w) : 8, free = long - sum, room = wide.map((w) => (free > 0 ? (w + free / lights.length) / long : w / sum));
  let from = 0;
  return Object.fromEntries(lights.map((l, k) => { const s = tidy(from + room[k] / 2); from += room[k]; return [l.id, on ? placed(stage, l.id, { item, s }, { hang: on.kind !== 'stand' }) : { x: tidy(-4 + 8 * s), y: 0, z: 2, turn: 0, hang: false, on: null }]; }));
}

/**
 * Where copies of lights go: `pairs` are [light, its copy], `all` every light with the copies. Beside the first ones, and not on top of a light.
 * A wide light that hangs on a truss gets a free place there. Gives the places of the copies.
 */
export function copyPlaces(stage, pairs, all) {
  // Things on a relay box hang all over the stage, so each copy is near its own first one and they do not move as one group.
  const wired = pairs.filter(([l]) => l.wire);
  if (wired.length && pairs.length > 1) {
    const lights = pairs.filter(([l]) => !l.wire), out = lights.length ? copyPlaces(stage, lights, all) : {};
    for (const pair of wired) Object.assign(out, copyPlaces({ ...stage, places: { ...stage.places, ...out } }, [pair], all));
    return out;
  }
  const widest = Math.max(0.34, ...pairs.map(([l]) => widthOf(l))), was = ([l]) => stage.places[l.id], carried = (p) => p.on && ['truss', 'tbar'].includes(stage.items.find((i) => i.id === p.on.item)?.kind);
  if (widest > 0.5 && pairs.every((p) => carried(was(p)))) {
    const free = freePlaces(stage, pairs.map(([, c]) => c), all), wide = new Map(all.map((l) => [String(l.id), widthOf(l)])), put = { ...stage.places };
    const hits = (id, p) => Object.entries(put).some(([o, x]) => o !== String(id) && Math.abs(x.y - p.y) < 0.4 && Math.abs(x.z - p.z) < 0.3 && Math.hypot(x.x - p.x, x.y - p.y) < ((wide.get(o) ?? 0.34) + wide.get(String(id))) / 2 - 0.05);
    for (const pair of pairs) {
      const id = pair[1].id, { on, x, y, z } = free[id];
      let at = { ...was(pair), ...(on ? { on, x, y, z } : {}) };
      // Nothing is free up there: below the first one it can be seen, and moved from there.
      if (hits(id, at)) for (at = { ...was(pair), on: null, y: was(pair).y - 0.9 }; at.y > 0 && hits(id, at);) at = { ...at, y: at.y - 0.9 };
      put[id] = { ...at, y: Math.max(0, tidy(at.y)) };
    }
    return Object.fromEntries(pairs.map((p) => [p[1].id, put[p[1].id]]));
  }
  const there = Object.values(stage.places), step = Math.max(0.5, widest + 0.1);
  // Towards the middle for a thing on a relay box that stands at the right, so that it stays on the stage.
  const way = wired.length && was(wired[0]).x > 2 ? -1 : 1;
  let by = step * way;
  while (Math.abs(by) < 20 && pairs.some((p) => there.some((o) => Math.hypot(o.x - was(p).x - by, o.y - was(p).y, o.z - was(p).z) < 0.2))) by += step * way;
  return Object.fromEntries(pairs.map((p) => [p[1].id, { ...was(p), x: tidy(was(p).x + by) }]));
}

/** A simple room for a project that has no stage yet, with all its lights in it. */
export function defaultStage(all, name = 'Main stage') {
  const lights = all.filter((l) => shownParts(l).length), stage = { id: 'first', name, items: [newItem('truss', 'truss', { w: 8, y: 3.2 }), newItem('tower', 'tower-left', { x: -4, h: 3.2 }), newItem('tower', 'tower-right', { x: 4, h: 3.2 }), newItem('desk', 'desk'), newItem('crowd', 'crowd')], places: {} };
  const up = lights.filter((l) => !FLOOR.has(pictureKind(l))), down = lights.filter((l) => FLOOR.has(pictureKind(l)));
  stage.places = { ...spread(stage, up, 'truss') };
  stage.places = { ...stage.places, ...freePlaces(stage, down, lights) };
  return stage;
}
/** Every stage with every light in it, and no light that is gone. The same object when nothing had to be done. */
export function fitStages(stages, lights) {
  // A box with a UV lamp was drawn as that lamp in earlier versions. The lamp gets the place that the box had.
  const boxes = lights.filter((l) => l.wire?.kind === 'uv').map((l) => [l.id, String(l.id).split('/')[0]]).filter(([, box], i, all) => all.findIndex((x) => x[1] === box) === i && !lights.some((l) => String(l.id) === box)), old = (s) => boxes.filter(([id, box]) => !s.places[id] && s.places[box]);
  stages = stages.some((s) => old(s).length) ? stages.map((s) => ({ ...s, places: { ...s.places, ...Object.fromEntries(old(s).map(([id, box]) => [id, s.places[box]])) } })) : stages;
  const ids = new Set(lights.map((l) => String(l.id)));
  let changed = false;
  const out = stages.map((s) => {
    const missing = lights.filter((l) => !s.places[l.id]), gone = Object.keys(s.places).filter((id) => !ids.has(id));
    if (!missing.length && !gone.length) return s;
    changed = true;
    const left = { ...s, places: Object.fromEntries(Object.entries(s.places).filter(([id]) => ids.has(id))) };
    return { ...left, places: { ...left.places, ...freePlaces(left, missing, lights) } };
  });
  return changed ? out : stages;
}

// --- Changing a stage ---------------------------------------------------------------------------------------------------------

/** Lights that are fixed to something are always where it is. */
export const settle = (stage) => ({ ...stage, places: Object.fromEntries(Object.entries(stage.places).map(([id, p]) => [id, p.on ? { ...p, ...spot(stage, p) } : p])) });
/** Moves items and lights by the same distance, in metres. A light that hangs on something that moves too goes along anyway.
 * With `attach` "keep", only lights that are fixed already are fixed again. */
export function moveBy(stage, ids, d, { snap = 0, view = 'front', attach = true } = {}) {
  const chosen = new Set(ids.map(String)), step = (v) => (snap ? tidy(round(v, snap)) : tidy(v)), items = stage.items.map((i) => (chosen.has(String(i.id)) ? { ...i, x: step(i.x + (d.x ?? 0)), y: Math.max(0, step(i.y + (d.y ?? 0))), z: step(i.z + (d.z ?? 0)) } : i)), next = { ...stage, items }, places = { ...stage.places };
  for (const [id, p] of Object.entries(places)) {
    if (p.on && chosen.has(String(p.on.item))) continue;
    if (!chosen.has(`light ${id}`)) continue;
    const at = { x: step(p.x + (d.x ?? 0)), y: Math.max(0, step(p.y + (d.y ?? 0))), z: step(p.z + (d.z ?? 0)) }, on = attach && (attach !== 'keep' || p.on) ? nearest(next, at, view) : null;
    places[id] = on ? { ...p, ...at, on, ...(on.item === p.on?.item ? {} : { hang: next.items.find((i) => i.id === on.item).kind !== 'stand' }) } : { ...p, ...at, on: null };
  }
  return settle({ ...next, places });
}
/** Changes one item. What hangs on it goes along. */
export const setItem = (stage, id, more) => settle({ ...stage, items: stage.items.map((i) => { if (i.id !== id) return i; const n = { ...i, ...more }, min = MIN[i.kind] ?? {}; return { ...n, w: tidy(clamp(n.w, min.w ?? 0.1, 40)), h: tidy(clamp(n.h, min.h ?? 0.1, 20)), d: tidy(clamp(n.d, 0.1, 40)), y: Math.max(0, tidy(n.y)), x: tidy(n.x), z: tidy(n.z), turn: tidy(n.turn), lean: tidy(n.lean) }; }) });
export const setPlace = (stage, id, more) => { const p = { ...stage.places[id], ...more }; return settle({ ...stage, places: { ...stage.places, [id]: p } }); };
/** Something that became wider than `before` moves along its truss or T-bar, so that it does not stick out. Where another one hangs already, it gets a free place. */
export function widened(stage, before, after) {
  const places = { ...stage.places };
  for (const l of after) {
    const was = before.find((x) => x.id === l.id), p = places[l.id], on = p?.on && stage.items.find((i) => i.id === p.on.item && ['truss', 'tbar'].includes(i.kind)), half = on && Math.min(0.5, widthOf(l) / 2 / on.w);
    if (was && on && widthOf(l) > widthOf(was) && (p.on.s < half || p.on.s > 1 - half)) {
      const inside = (o) => (o.item === on.id ? { ...o, s: tidy(clamp(o.s, half, 1 - half)) } : o), { [l.id]: _, ...others } = places, now = inside(p.on);
      const free = Object.values(others).some((o) => o.on?.item === on.id && Math.abs(o.on.s - now.s) * on.w < 0.15) && freePlaces({ ...stage, places: others }, [l], after)[l.id].on;
      places[l.id] = { ...p, on: free ? inside(free) : now };
    }
  }
  return settle({ ...stage, places });
}
/** Takes a light off what it is fixed to. It stays where it is. */
export const detach = (stage, id) => { const p = stage.places[id]; return { ...stage, places: { ...stage.places, [id]: { ...p, ...spot(stage, p), on: null } } }; };
/** Removes items. Lights that were fixed to them stay where they are. */
export function removeItems(stage, ids) {
  const gone = new Set(ids), places = Object.fromEntries(Object.entries(stage.places).map(([id, p]) => [id, p.on && gone.has(p.on.item) ? { ...p, ...spot(stage, p), on: null } : p]));
  return { ...stage, places, items: stage.items.filter((i) => !gone.has(i.id)) };
}
export const copyItems = (stage, ids, id) => { const made = stage.items.filter((i) => ids.includes(i.id)).map((i) => ({ ...i, id: id(), x: tidy(i.x + 0.5) })); return { stage: { ...stage, items: [...stage.items, ...made] }, ids: made.map((i) => i.id) }; };

/** Where the beam of a light goes, seen in one view: an angle in degrees, 0 is straight down (front) or to the crowd (top). */
export function beam(place, state, view) {
  const pan = ((state?.pan ?? 0.5) - 0.5) * (place.swapPan ? -1 : 1), tilt = ((state?.tilt ?? 0.5) - 0.5) * (place.swapTilt ? -1 : 1), moves = state?.pan != null || state?.tilt != null;
  if (view === 'top') return { angle: place.turn + (moves ? pan * 270 : 0), length: 1 };
  const up = place.hang ? 0 : 180;
  // Left and right are seen from the front, up and down make the beam shorter or longer.
  return { angle: up + (place.lean ?? 0) + (moves ? pan * 150 * (place.hang ? -1 : 1) : 0), length: moves ? 0.65 + 0.7 * clamp(0.5 + tilt, 0, 1) : 1 };
}

export const still = () => ({ top: 0, low: true, min: 0, high: 0, rise: -1e9, before: -2e9 });
/**
 * Does a light go on and off so quickly that it is a strobe? `m` starts as still() and remembers what the light did, `now` is how bright it is
 * at `t` ms. A flash counts once, when the light gets brighter again after it was at less than half.
 */
export function flickers(m, now, t) {
  if (!m.low && now < m.top * 0.5) { m.low = true; m.min = now; }
  if (m.low) { m.min = Math.min(m.min, now); if (now > m.min + 0.15) { m.low = false; m.top = 0; m.before = m.rise; m.rise = t; } }
  m.top = Math.max(m.top, now); m.high = Math.max(now, m.high * 0.98);
  return m.rise - m.before < 350 && t - m.rise < 400;
}

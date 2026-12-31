// Several lights at once, and the stage.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashes, freeChannels, howMany, newNames } from '../core/copies.js';
import { problems } from '../core/lights.js';
import { beam, copyItems, defaultStage, detach, fitStages, flickers, freePlaces, KINDS, moveBy, nearest, newItem, onStage, overhang, pictureKind, pulled, rail, removeItems, seen, setItem, setPlace, spot, spread, still, widthOf } from '../core/stage.js';
import { demoLights, light, partyBar } from './demo.js';

const par = (id, address) => light(id, `Par ${id}`, address, ['brightness', 'red', 'green', 'blue']), near = (a, b) => Object.keys(b).forEach((k) => assert.ok(Math.abs(a[k] - b[k]) < 0.002, `${k}: ${a[k]} and ${b[k]}`));

test('new lights get names that go on, and channels that are free', () => {
  assert.deepEqual(newNames([], 'LED spot', 1), ['LED spot']);
  assert.deepEqual(newNames([], 'LED spot', 3), ['LED spot 1', 'LED spot 2', 'LED spot 3']);
  assert.deepEqual(newNames([{ name: 'LED spot' }], 'LED spot', 2), ['LED spot 2', 'LED spot 3']);
  assert.deepEqual(newNames([{ name: 'LED spot 4' }, { name: 'LED spotlight 9' }], 'LED spot', 1), ['LED spot 5']);
  const at = (address, size) => ({ name: 'x', address, size });
  assert.deepEqual(freeChannels([at(0, 10)], 5, 3), [10, 15, 20]);
  assert.deepEqual(freeChannels([at(5, 5), at(30, 482)], 5, 4), [10, 15, 20, 25]);
  assert.deepEqual(freeChannels([at(5, 5), at(20, 492)], 5, 3), [0, 10, 15]);
  assert.deepEqual(freeChannels([at(0, 505)], 5, 3), [505]);
  assert.equal(howMany([at(0, 505)], 5), 1); assert.equal(howMany([], 512), 1); assert.equal(howMany([at(3, 1)], 512), 0);
  const made = freeChannels(demoLights(), 7, 20).map((address, i) => ({ ...light(100 + i, `N${i}`, address, ['other']), size: 7 }));
  assert.deepEqual(problems([...demoLights(), ...made]), []);
  assert.deepEqual(clashes([{ name: 'Old', address: 0, size: 5 }], [{ name: 'A', address: 3 }, { name: 'B', address: 20 }, { name: 'C', address: 22 }, { name: 'D', address: 510 }, { name: ' ', address: 100 }], 5), { 0: 'Old uses this number', 2: 'B uses this number', 3: 'Use a number from 1 to 508', 4: 'It needs a name' });
});

test('every thing on a stage can be moved, turned, resized, copied and removed', () => {
  let s = { id: 's', name: 'S', items: Object.keys(KINDS).map((k) => newItem(k, k)), places: {} };
  for (const kind of Object.keys(KINDS)) {
    const get = (id = kind) => s.items.find((i) => i.id === id), was = get();
    s = moveBy(s, [kind], { x: 1, y: 0.5, z: -0.25 }); near(get(), { x: was.x + 1, y: was.y + 0.5, z: was.z - 0.25 });
    s = setItem(s, kind, { turn: 30, w: 2.5, h: 1.25, d: 0.75 }); near(get(), { turn: 30, w: 2.5, h: 1.25, d: 0.75 });
    const c = copyItems(s, [kind], () => 'copy'); s = c.stage; near(get('copy'), { x: get().x + 0.5, w: 2.5 });
    s = removeItems(s, ['copy']); assert.equal(get('copy'), undefined); assert.ok(get());
  }
  near(moveBy(s, ['box'], { x: 0.13 }, { snap: 0.25 }).items.find((i) => i.id === 'box'), { x: 1.25 });
  assert.equal(setItem(s, 'stand', { h: -3 }).items.find((i) => i.id === 'stand').h, 0.5);
});

test('lights hold on to a truss, stand or T-bar and go along with it', () => {
  const base = { id: 's', name: 'S', items: [newItem('truss', 'truss', { x: 0, y: 3, w: 4 }), newItem('stand', 'stand', { x: 5, h: 2 }), newItem('tbar', 'tbar', { x: -5, h: 2, w: 1 }), newItem('tower', 'tower', { x: 8, h: 4 })], places: { 1: { x: 0, y: 0, z: 0, turn: 0, hang: true, on: null } } };
  for (const [item, x, y, to] of [['truss', 1.1, 2.8, { x: 1.1, y: 3 }], ['stand', 5.1, 2.1, { x: 5, y: 2 }], ['tbar', -5.4, 2.2, { x: -5.4, y: 2 }], ['tower', 8.2, 1, { x: 8, y: 1 }]]) {
    let s = moveBy(base, ['light 1'], { x, y });
    assert.equal(s.places[1].on.item, item); near(s.places[1], to);
    s = moveBy(s, [item], { x: 1, y: 0.5 }); near(s.places[1], { x: to.x + 1, y: to.y + 0.5 });
    const off = detach(s, 1); near(off.places[1], { x: to.x + 1, y: to.y + 0.5 }); assert.equal(off.places[1].on, null);
    const gone = removeItems(s, [item]); near(gone.places[1], { x: to.x + 1, y: to.y + 0.5 }); assert.equal(gone.places[1].on, null);
    near(moveBy(off, [item], { x: 3 }).places[1], { x: to.x + 1 });
  }
  // Both chosen: moved once, not twice.
  const s = moveBy(base, ['light 1'], { x: 1, y: 3 }); near(moveBy(s, ['truss', 'light 1'], { x: 1 }).places[1], { x: 2 });
  // A taller stand lifts the light, a longer truss spreads them, a turned one takes them along.
  near(setItem(moveBy(base, ['light 1'], { x: 5, y: 2 }), 'stand', { h: 2.6 }).places[1], { y: 2.6 });
  near(setItem(s, 'truss', { w: 8 }).places[1], { x: 2 }); near(setItem(s, 'truss', { turn: 90 }).places[1], { x: 0, z: 1.5 });
  // A turned truss is drawn clockwise, seen from above: its right end comes to the front. A stand leans around its foot, the bar with it.
  near(rail({ ...newItem('truss', 't', { x: 0, z: 2, w: 4 }), turn: 30 })[1], { x: 1.732, z: 1 });
  near(rail({ ...newItem('tbar', 't', { x: 1, h: 2, w: 2 }), lean: 90 })[1], { x: -1, y: 1 });
  assert.equal(nearest(base, { x: 0, z: 2.5 }, 'top').item, 'truss'); assert.equal(nearest(base, { x: 0, y: 1, z: 2.5 }, 'front'), null);
  assert.equal(moveBy(base, ['light 1'], { x: 1, y: 3 }, { attach: false }).places[1].on, null);
  // The arrow keys keep a light on its truss, but do not catch one that only stands near it.
  assert.equal(moveBy(s, ['light 1'], { x: 0.1 }, { attach: 'keep' }).places[1].on.item, 'truss');
  assert.equal(moveBy(base, ['light 1'], { x: 0.1, z: 2.4 }, { view: 'top', attach: 'keep' }).places[1].on, null);
});

test('things are drawn where their lights are, and their grips follow the mouse', () => {
  for (const turn of [0, 30, 60, 120, 200]) for (const lean of [0, 20, -35]) for (const kind of ['truss', 'tbar', 'tower', 'box']) {
    const i = { ...newItem(kind, 'i', { x: 0, y: 0, z: 0, w: 2, h: 2, d: 0.4 }), turn, lean }, about = `${kind} ${turn} ${lean}`, r = rail(i);
    if (kind === 'truss') { const v = seen(i), a = v.angle * Math.PI / 180, half = v.part * 1, end = r[turn > 90 && turn < 270 ? 0 : 1]; near({ x: half * Math.cos(a), y: -half * Math.sin(a) }, { x: end.x, y: end.y }); }
    if (kind === 'tbar' || kind === 'tower') { const [u, v] = overhang(i), t = turn * Math.PI / 180, mid = kind === 'tbar' ? (r[0].x + r[1].x) / 2 : r[1].x; near({ x: u * Math.cos(t) - v * Math.sin(t), y: u * Math.sin(t) + v * Math.cos(t) }, { x: mid, y: 0 }); }
    // A grip that is pulled to where it is already changes nothing.
    const { angle, part, side } = seen(i), a = angle * Math.PI / 180, half = (part * i.w + side) / 2, up = kind === 'truss' ? 0 : i.h;
    if (kind !== 'tower') assert.ok(Math.abs(pulled(i, 'w', half * Math.cos(a) + up * Math.sin(a), -half * Math.sin(a) + up * Math.cos(a)) - i.w) < 0.01, `width of ${about}`);
    if (kind !== 'truss') assert.ok(Math.abs(pulled(i, 'h', i.h * Math.sin(a), i.h * Math.cos(a)) - i.h) < 0.01, `height of ${about}`);
    else assert.ok(Math.abs(pulled(i, 'lean', Math.sin(a), Math.cos(a)) - lean) < 0.01, `lean of ${about}`);
  }
});

test('with less movement wanted a strobe is held, but a flash on every beat is not', () => {
  const held = (every, level) => { const m = still(); let n = 0, all = 0; for (let t = 0; t < 6000; t += 16) { const on = flickers(m, level((t % every) / every), t); if (t > 1000) { all++; n += on; } } return n / all; };
  const fades = (x) => Math.max(0, 1 - x * 1.4), hard = (x) => (x < 0.5 ? 1 : 0);
  assert.equal(held(476, fades), 0); assert.equal(held(476, hard), 0); assert.equal(held(1000, fades), 0);
  assert.ok(held(120, hard) > 0.9); assert.ok(held(120, fades) > 0.9); assert.ok(held(238, fades) > 0.8);
});

test('every light is on every stage, and nowhere on top of another', () => {
  const all = [...demoLights(), partyBar()], lights = onStage(all), first = defaultStage(all);
  assert.deepEqual(Object.keys(first.places).map(Number).sort((a, b) => a - b), all.map((l) => l.id).filter((id) => id !== 6).sort((a, b) => a - b), 'all but the relay box');
  for (const p of Object.values(first.places)) near(spot(first, p), { x: p.x, y: p.y, z: p.z });
  assert.equal(fitStages([first], lights)[0], first);
  const more = [...lights, par(100, 400), par(101, 404), par(102, 408)], [grown] = fitStages([first], more), places = Object.values(grown.places).map((p) => `${p.x} ${p.y} ${p.z}`);
  assert.equal(new Set(places).size, more.length); assert.deepEqual(grown.places[4], first.places[4]);
  assert.equal(fitStages([grown], lights)[0].places[100], undefined);
  // A wide one goes where it fits, not where the middle of a gap between others is.
  const room = { ...defaultStage([par(1)]), places: {} }, two = freePlaces(room, [partyBar(), { ...partyBar(), id: 98 }, par(99)]), [a, b, c] = Object.values(two).map((p) => p.x).sort((x, y) => x - y);
  assert.ok(b - a > 0.34 && c - b > 0.34 && Math.abs(two[partyBar().id].x - two[98].x) >= widthOf(partyBar()), `${[a, b, c]}`);
  const even = spread(first, [par(1), par(2), par(3), par(4)], 'truss'); assert.deepEqual(Object.values(even).map((p) => p.x), [-3, -1, 1, 3]);
  assert.ok(Object.values(spread(first, [par(1), par(2)], null)).every((p) => p.y === 0 && !p.on));
  assert.equal(Object.keys(freePlaces({ items: [], places: {} }, more)).length, more.length);
  assert.deepEqual(all.map((l) => pictureKind(l)), ['uv', 'bar', 'bar', 'switch', 'hazer', 'mover', 'par']); assert.ok(widthOf(partyBar()) > 1);
});

test('beams follow the light, its mounting and the swap switches', () => {
  const p = { turn: 0, hang: true, swapPan: false, swapTilt: false }, left = beam(p, { pan: 0.2, tilt: 0.5 }, 'front').angle;
  assert.equal(beam({ ...p, swapPan: true }, { pan: 0.2, tilt: 0.5 }, 'front').angle, -left); assert.equal(beam({ ...p, hang: false }, null, 'front').angle, 180);
  assert.ok(beam(p, { pan: 0.5, tilt: 1 }, 'front').length > beam({ ...p, swapTilt: true }, { pan: 0.5, tilt: 1 }, 'front').length);
  assert.equal(beam({ ...setPlace({ items: [], places: { 1: p } }, 1, { turn: 45 }).places[1] }, null, 'top').angle, 45);
});

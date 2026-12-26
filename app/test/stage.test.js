// Several lights at once, and the stage.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashes, freeChannels, howMany, newNames } from '../core/copies.js';
import { problems } from '../core/lights.js';
import { beam, copyItems, defaultStage, detach, fitStages, freePlaces, KINDS, moveBy, nearest, newItem, pictureKind, removeItems, setItem, setPlace, spot, spread, widthOf } from '../core/stage.js';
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
  near(setItem(s, 'truss', { w: 8 }).places[1], { x: 2 }); near(setItem(s, 'truss', { turn: 90 }).places[1], { x: 0, z: 3.5 });
  assert.equal(nearest(base, { x: 0, z: 2.5 }, 'top').item, 'truss'); assert.equal(nearest(base, { x: 0, y: 1, z: 2.5 }, 'front'), null);
  assert.equal(moveBy(base, ['light 1'], { x: 1, y: 3 }, { attach: false }).places[1].on, null);
});

test('every light is on every stage, and nowhere on top of another', () => {
  const lights = [...demoLights(), partyBar()], first = defaultStage(lights);
  assert.deepEqual(Object.keys(first.places).map(Number).sort((a, b) => a - b), lights.map((l) => l.id).sort((a, b) => a - b));
  for (const p of Object.values(first.places)) near(spot(first, p), { x: p.x, y: p.y, z: p.z });
  assert.equal(fitStages([first], lights)[0], first);
  const more = [...lights, par(100, 400), par(101, 404), par(102, 408)], [grown] = fitStages([first], more), places = Object.values(grown.places).map((p) => `${p.x} ${p.y} ${p.z}`);
  assert.equal(new Set(places).size, more.length); assert.deepEqual(grown.places[4], first.places[4]);
  assert.equal(fitStages([grown], lights)[0].places[100], undefined);
  const even = spread(first, [par(1), par(2), par(3), par(4)], 'truss'); assert.deepEqual(Object.values(even).map((p) => p.x), [-3, -1, 1, 3]);
  assert.ok(Object.values(spread(first, [par(1), par(2)], null)).every((p) => p.y === 0 && !p.on));
  assert.equal(Object.keys(freePlaces({ items: [], places: {} }, more)).length, more.length);
  assert.deepEqual(lights.map((l) => pictureKind(l)), ['uv', 'bar', 'bar', 'switch', 'hazer', 'mover', 'par']); assert.ok(widthOf(partyBar()) > 1);
});

test('beams follow the light, its mounting and the swap switches', () => {
  const p = { turn: 0, hang: true, swapPan: false, swapTilt: false }, left = beam(p, { pan: 0.2, tilt: 0.5 }, 'front').angle;
  assert.equal(beam({ ...p, swapPan: true }, { pan: 0.2, tilt: 0.5 }, 'front').angle, -left); assert.equal(beam({ ...p, hang: false }, null, 'front').angle, 180);
  assert.ok(beam(p, { pan: 0.5, tilt: 1 }, 'front').length > beam({ ...p, swapTilt: true }, { pan: 0.5, tilt: 1 }, 'front').length);
  assert.equal(beam({ ...setPlace({ items: [], places: { 1: p } }, 1, { turn: 45 }).places[1] }, null, 'top').angle, 45);
});

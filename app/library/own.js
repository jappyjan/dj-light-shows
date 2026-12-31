// Devices that no database has, typed from the manuals of their makers (facts only, no text and no pictures), and what is missing in a
// database entry. A device looks the same as in core/devices.js. Values and offsets count from 0, so channel 1 of a manual is 0 here.
const r = (from, to, name, what, more = {}) => ({ from, to, name, what, ...more }), c = (does, name, ranges = []) => ({ does, name, ranges });
/** Puts channels one after the other. `null` is a fine channel that belongs to the one before it. */
const part = (name, first, list) => { const channels = []; list.forEach((x, i) => { if (x) channels.push({ at: first + i, ...x }); else channels.at(-1).fine = first + i; }); return { name, channels }; };
const LAMPS = { red: 'Red', green: 'Green', blue: 'Blue', amber: 'Amber', white: 'White', uv: 'UV' }, lamps = (...does) => does.map((d) => c(d, LAMPS[d]));

// Chauvet DJ GigBAR Move + ILS, EU version. Source: user manual EU, Rev. 13, pages 17 to 23.
// https://www.chauvetdj.com/wp-content/uploads/2022/05/GigBAR_MOVE_ILS_UM_EU_Rev13.pdf
// The US version (3, 29 and 51 channels) and older revisions (46, 50) are different.
const flashes = c('strobe', 'Strobe', [r(0, 0, 'No strobe', 'open'), r(1, 250, 'Strobe', 'strobe', { speed: 1 }), r(251, 255, 'Strobe to sound', 'strobe')]);
const turns = (name, does = 'other') => c(does, name, [r(0, 0, 'Stop', 'stop'), r(1, 127, 'Clockwise', 'turn', { way: 1, speed: 1 }), r(128, 128, 'Stop', 'stop'), r(129, 255, 'Counterclockwise', 'turn', { way: -1, speed: 1 })]);
const par = [...lamps('red', 'green', 'blue', 'amber', 'white', 'uv'), flashes], derby = [...lamps('red', 'green', 'blue', 'white'), flashes, turns('Rotation')];
const flash = [...[1, 2, 3, 4].map((n) => c('other', `White LED ${n}`, [r(0, 255, 'Brightness', 'lamp', { colours: ['#ffffff'], speed: 1 })])), flashes];
const [R, G, B] = ['#ff0000', '#00ff00', '#0000ff'], laser = [
  c('laser', 'Laser colour', [r(0, 5, 'Blackout', 'closed'), r(6, 41, 'Red', 'colour', { colours: [R] }), r(42, 77, 'Green', 'colour', { colours: [G] }), r(78, 113, 'Blue', 'colour', { colours: [B] }), r(114, 149, 'Red and green', 'colour', { colours: [R, G] }), r(150, 185, 'Red and blue', 'colour', { colours: [R, B] }), r(186, 221, 'Green and blue', 'colour', { colours: [G, B] }), r(222, 255, 'Red, green and blue', 'colour', { colours: [R, G, B] })]),
  c('laser', 'Laser strobe', [r(0, 0, 'No strobe', 'open'), r(1, 255, 'Strobe', 'strobe', { speed: 1 })]), turns('Laser rotation', 'laser'),
];
const SHAPES = ['dots', 'blades', 'swirl', 'star', 'circles', 'coil', 'trefoil', 'ring', 'flower'], gobo = (n, more) => ({ shape: SHAPES[n - 1], ...more });
const spot = [
  c('pan', 'Pan'), null, c('tilt', 'Tilt'), null, c('other', 'Pan/tilt speed', [r(0, 255, 'Speed', 'other', { speed: 1 })]),
  c('wheel', 'Colour wheel', [...[['White', '#ffffff', 0, 6], ['Red', '#ff0000', 7, 13], ['Orange', '#ff8000', 14, 20], ['Yellow', '#ffff00', 21, 27], ['Green', '#00ff00', 28, 34], ['Blue', '#0000ff', 35, 41], ['CTO', '#ffb46b', 42, 48], ['Cyan', '#00ffff', 49, 55], ['Magenta', '#ff00ff', 56, 62], ['Lime', '#bfff00', 63, 64]].map(([name, colour, from, to]) => r(from, to, name, 'colour', { colours: [colour] })), r(65, 189, 'Colour index', 'colours'), r(190, 221, 'Scroll clockwise', 'colours', { way: 1, speed: -1 }), r(222, 223, 'Stop', 'stop'), r(224, 255, 'Scroll counterclockwise', 'colours', { way: -1, speed: 1 })]),
  c('gobo', 'Gobo wheel', [r(0, 5, 'Open', 'open'), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => r(n * 6, n * 6 + 5, `Gobo ${n}`, 'gobo', gobo(n))), r(54, 63, 'Gobo 9', 'gobo', gobo(9)), ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map((n, i) => r(64 + i * 6, 69 + i * 6, `Gobo ${n} shake`, 'gobo', gobo(n, { shake: true, speed: 1 }))), r(118, 127, 'Open', 'open'), r(128, 189, 'Scroll clockwise', 'gobos', { way: 1, speed: 1 }), r(190, 193, 'Stop', 'stop'), r(194, 255, 'Scroll counterclockwise', 'gobos', { way: -1, speed: 1 })]),
  c('brightness', 'Dimmer'),
  c('strobe', 'Strobe', [r(0, 3, 'Closed', 'closed'), r(4, 7, 'Open', 'open'), r(8, 76, 'Strobe', 'strobe', { speed: 1 }), r(77, 145, 'Pulse', 'pulse', { speed: 1 }), r(146, 215, 'Random strobe', 'random', { speed: 1 }), r(216, 255, 'Open', 'open')]),
];
const programmes = c('laser', 'Programme with laser', [
  'Mix 1', 'Mix 2', 'Mix 3', 'Mix 4', 'Pars, derbies, laser, strobes', 'Pars, derbies, laser, spots', 'Pars, derbies, strobes, spots', 'Pars, laser, strobes, spots', 'Derbies, laser, strobes, spots', 'Pars, derbies, laser', 'Pars, derbies, strobes', 'Pars, derbies, spots', 'Pars, laser, strobes', 'Pars, laser, spots', 'Pars, strobes, spots',
  'Pars, derbies', 'Pars, laser', 'Pars, strobes', 'Pars, spots', 'Derbies, laser', 'Derbies, strobes', 'Derbies, spots', 'Laser, strobes', 'Laser, spots', 'Strobes, spots', 'Pars only', 'Derbies only', 'Laser only', 'Strobes only', 'Spots only',
].reduce((list, name, i, all) => { const from = list.at(-1).to + 1; return [...list, r(from, i === all.length - 1 ? 255 : from + (i === 0 || i > 14 ? 7 : 8), name, 'colours', /^mix|laser/i.test(name) ? {} : { laser: false })]; }, [r(0, 5, 'Blackout', 'closed')]));

export const OWN = [
  { id: 'own/gigbar-move-ils', maker: 'Chauvet DJ', name: 'GigBAR Move + ILS', codes: [], source: 'own', modes: [
    // The parts are in the order in which they hang on the bar, with the flash behind them.
    { name: '52 channels (EU)', size: 52, parts: [part('Spot 1', 34, spot), part('Derby 1', 14, derby), part('Par 1', 0, par), part('Laser', 31, laser), part('Par 2', 7, par), part('Derby 2', 20, derby), part('Spot 2', 43, spot), part('Flash', 26, flash)] },
    { name: '30 channels (EU)', size: 30, parts: [part('Spot', 21, spot), part('Derby', 7, derby), part('Par', 0, par), part('Laser', 18, laser), part('Flash', 13, flash)] },
    { name: '3 channels (EU)', size: 3, parts: [part('Everything', 0, [programmes, c('other', 'Speed', [r(0, 127, 'Speed', 'other', { speed: 1 }), r(128, 255, 'To sound', 'other', { speed: 1 })]), c('other', 'Spot speed', [r(0, 255, 'Speed', 'other', { speed: 1 })])])] },
  ] },
  // The maker's data sheet says two channels. What they do is from a real project. Their values are taken as 0 to 100%.
  { id: 'own/nh-110', maker: 'Eurolite', name: 'NH-110 Tour Hazer', codes: ['NH-110'], source: 'own', told: 'the maker’s data sheet. Its values are assumed', modes: [
    { name: '2 channels', size: 2, parts: [part('Hazer', 0, [c('hazer', 'Fan speed', [r(0, 255, 'Strength', 'level', { speed: 1 })]), c('smoke', 'Smoke', [r(0, 255, 'Strength', 'level', { speed: 1 })])])] },
  ] },
];

/** What a database does not say: { device: { channel: ranges } }. */
export const FIXES = {
  // WLED's own code (wled00/e131.cpp): 0 changes nothing, 1 to 250 is the number of a preset, everything above counts as 250.
  'ofl/wled/wled': { Preset: [r(0, 0, 'No change', 'none'), r(1, 250, 'Preset', 'preset'), r(251, 255, 'Preset 250', 'preset')] },
};

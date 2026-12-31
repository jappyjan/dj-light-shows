// Makes library/devices.json from two databases that volunteers keep. Only needed to bring the library up to date: the result is in git.
//   node tools/make-library.js            loads the pinned versions
//   node tools/make-library.js <folder>   takes them from <folder>/ofl and <folder>/qlc, unpacked already
// It says what it left out and why. To update: put new commits here, run it, run the tests, and look at what changed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { faults, whyNot } from '../core/device.js';
import { makerOf, packed } from '../core/devices.js';
import { FIXES, OWN } from '../library/own.js';

/** Makers that the databases write in more than one way. */
const MAKERS = { cameo: 'Cameo', beamz: 'BeamZ', eurolite: 'Eurolite', fungeneration: 'Fun Generation', kam: 'KAM', ledj: 'LEDJ', megalite: 'MegaLite', pr: 'PR Lighting', prolights: 'Prolights', uking: 'UKing', imgstageline: 'IMG Stageline' };
const PINNED = {
  ofl: { name: 'Open Fixture Library', repo: 'OpenLightingProject/open-fixture-library', commit: '965acfda6a492fd069840010cf0a1f30cf27bb9c', licence: 'MIT' },
  qlc: { name: 'QLC+', repo: 'mcallegari/qlcplus', commit: '41480336a480e1d2787f7c008b6f299fbaea95fb', licence: 'Apache-2.0' },
};
const root = path.resolve(import.meta.dirname, '..'), left = new Map(), notes = new Map(), leave = (why, what) => { left.set(why, [...(left.get(why) ?? []), what]); }, note = (what) => notes.set(what, (notes.get(what) ?? 0) + 1);
const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : e.isFile() ? [path.join(dir, e.name)] : [])).sort();
const short = (t, n = 40) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trim()}…` : s; };
const uniq = (list) => [...new Set(list)];

// --- What a text says about values ---------------------------------------------------------------------------------------------

const COLOURS = { red: '#ff0000', green: '#00ff00', blue: '#0000ff', white: '#ffffff', amber: '#ffb000', yellow: '#ffff00', orange: '#ff8000', magenta: '#ff00ff', pink: '#ff69b4', purple: '#8000ff', violet: '#8000ff', lavender: '#b57edc', cyan: '#00ffff', turquoise: '#40e0d0', lime: '#bfff00', uv: '#7b2dff', indigo: '#4b0082', 'light blue': '#80c0ff', 'light green': '#80ff80', 'dark blue': '#0000a0', 'dark green': '#006400', cto: '#ffb46b', ctb: '#b4d2ff', rose: '#ff007f', 'warm white': '#ffe0b0', 'cold white': '#eaf2ff', 'cool white': '#eaf2ff' };
const named = (t) => COLOURS[t.toLowerCase().replace(/colou?r|open|\d+|[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()];
/** The colours of a name such as "Red + Blue" or "Yellow/Green". */
const coloursIn = (t) => { const whole = named(t); if (whole) return [whole]; const parts = t.split(/[+/&,]| and /).map(named); return parts.length > 1 && parts.every(Boolean) ? parts.slice(0, 3) : null; };
const speedIn = (t) => (/fast\W.*slow|decreas|high\W.*low/i.test(t) ? -1 : /slow\W.*fast|increas|low\W.*high|speed|rate/i.test(t) ? 1 : undefined), wayIn = (t) => (/counter|anti|ccw/i.test(t) ? -1 : 1);
const quick = (t, wide) => { const speed = speedIn(t) ?? (wide ? 1 : undefined); return speed ? { speed } : {}; };
/** A range that is only described in words, on a channel for `kind`. */
function said(text, kind, wide, channel = '') {
  const t = ` ${text} `, is = (r) => r.test(t);
  if (kind === 'strobe') {
    if (is(/clos|black ?out|shutter off|light off/i)) return { what: 'closed' };
    if (is(/no (strob|func|effect|flash|flick)|strobe off|\bopen\b|led on|light on|\bon\b|not used|no use/i)) return { what: 'open' };
    if (is(/random/i)) return { what: 'random', ...quick(t, wide) };
    if (is(/puls|ramp|breath/i)) return { what: 'pulse', ...quick(t, wide) };
    if (is(/sound|music|audio/i)) return { what: 'strobe' };
    if (is(/strob|flash|flick|\bhz\b|speed|slow|fast/i)) return { what: 'strobe', ...quick(t, wide) };
    if (is(/dimm|intens|bright|0 ?%? ?(-|–|to|…) ?100/i)) return { what: 'level', speed: is(/100 ?%? ?(-|–|to|…) ?0/) ? -1 : 1 };
    return is(/^\s*off\s*$/i) ? { what: 'open' } : {};
  }
  if (kind === 'colour') {
    const colours = coloursIn(text);
    if (colours) return { what: 'colour', colours };
    if (is(/no func|not used|no use|^\s*(off|none|open)\s*$|manual|rgb/i)) return { what: 'none' };
    if (is(/black ?out/i)) return { what: 'closed' };
    if (is(/\bstop/i)) return { what: 'stop' };
    if (is(/scroll|rainbow|rotat|spin|cycl|chang|fad|jump|prog|auto|sound|music|macro|mix|index|flow|chase|strob|puls|effect|show|random|clockwise|\bcc?w\b|speed|trans|dream/i)) return { what: 'colours', ...(is(/clockwise|\bcc?w\b/i) ? { way: wayIn(t) } : {}), ...(speedIn(t) ? { speed: speedIn(t) } : {}) };
    return {};
  }
  if (kind === 'gobo') {
    if (is(/no func|\bopen\b|no gobo|^\s*(off|none|white|circle)\s*$/i)) return { what: 'open' };
    if (is(/\bstop/i)) return { what: 'stop' };
    if (is(/shak|jitter|bounc/i)) return { what: 'gobo', shape: 'any', shake: true, ...quick(t, wide) };
    if (is(/scroll|rotat|rainbow|spin|cycl|flow|clockwise|\bcc?w\b|sound|auto/i)) return { what: 'gobos', way: wayIn(t), ...quick(t, wide) };
    return is(/reset|speed/i) ? {} : { what: 'gobo', shape: 'any' };
  }
  if (kind === 'turn') {
    if (is(/stop|no (func|rot)|not used|^\s*off/i)) return { what: 'stop' };
    if (is(/clockwise|\bcc?w\b|rotat|spin|speed|turn|forward|backward|reverse|slow|fast/i)) return { what: 'turn', way: is(/backward|reverse/i) ? -1 : wayIn(t), ...quick(t, wide) };
    return {};
  }
  if (/no func|not used|no use/i.test(t) || /^\s*none\s*$/i.test(t)) return { what: 'none' };
  if (kind === 'laser' && /black ?out|laser off|^\s*off\s*$/i.test(t)) return { what: 'closed' };
  return speedIn(t) && !/sound|reset/i.test(`${t} ${channel}`) ? { speed: speedIn(t) } : {};
}
/** Whether a channel turns the light itself, as a derby or a mirror ball does, and not a pattern or a prism in it. */
const turning = (name) => /rotat|motor|derby|mirror|\bspin|barrel|moonflower|\bball\b/i.test(name) && !/gobo|prism|pattern|iris|frost|zoom|focus|wheel|colou?r|pan|tilt|laser|index|program|strobe|macro|effect|dimm/i.test(name);
const LAMP = { lime: '#bfff00', cyan: '#00ffff', magenta: '#ff00ff', yellow: '#ffff00', indigo: '#4b0082', orange: '#ff8000' };

// --- Open Fixture Library -------------------------------------------------------------------------------------------------------

const num = (x) => (typeof x === 'number' ? x : { slow: 0.2, fast: 1, stop: 0, off: 0, 'slow reverse': -0.2, 'fast reverse': -1, 'slow CW': 0.2, 'fast CW': 1, 'slow CCW': -0.2, 'fast CCW': -1, low: 0.2, high: 1, dark: 0.1, bright: 1, closed: 0, open: 1 }[x] ?? parseFloat(x));
/** Speed and way of something that goes from `a` to `b`. */
const going = (a, b) => { const x = num(a), y = num(b ?? a); return { way: x + y < 0 ? -1 : 1, ...(b !== undefined && Math.abs(x) !== Math.abs(y) ? { speed: Math.abs(y) > Math.abs(x) ? 1 : -1 } : {}) }; };
const MOVES = { Strobe: 'strobe', Pulse: 'pulse', RampUp: 'pulse', RampDown: 'pulse', RampUpDown: 'pulse', Lightning: 'random', Spikes: 'random', Burst: 'strobe', Open: 'open', Closed: 'closed' };

function oflRange(x, name, wheels, kind) {
  const slot = (n) => { const w = wheels[[x.wheel ?? name].flat()[0]] ?? null; return w?.slots[(Math.floor(n) - 1) % w.slots.length]; }, says = x.comment || x.effectName || '';
  const ask = (k) => said(says, k, false, name);
  switch (x.type) {
    case 'NoFunction': return [says || 'No function', { what: 'none' }];
    case 'ShutterStrobe': { const what = x.randomTiming && MOVES[x.shutterEffect] === 'strobe' ? 'random' : MOVES[x.shutterEffect] ?? 'strobe', { way, ...speed } = x.speedStart !== undefined ? going(x.speedStart, x.speedEnd) : {}; return [says || { open: 'Open', closed: 'Closed', strobe: x.soundControlled ? 'Strobe to sound' : 'Strobe', pulse: 'Pulse', random: 'Random strobe' }[what], { what, ...(['open', 'closed'].includes(what) ? {} : speed) }]; }
    case 'StrobeSpeed': { const { way, ...speed } = going(x.speedStart ?? x.speed, x.speedEnd); return [says || 'Strobe', { what: 'strobe', ...speed }]; }
    case 'Intensity': return [says || 'Brightness', { what: 'level', speed: num(x.brightnessStart ?? 'dark') > num(x.brightnessEnd ?? 'bright') ? -1 : 1 }];
    case 'ColorIntensity': return [says || x.color, { what: 'level', speed: 1 }];
    case 'ColorPreset': { const c = (x.colors ?? x.colorsStart ?? []).map((v) => v.toLowerCase()); return [says || 'Colour', c.length ? (c.every((v) => v === '#000000') ? { what: 'closed' } : { what: 'colour', colours: c.slice(0, 3) }) : ask('colour')]; }
    case 'WheelSlot': case 'WheelShake': {
      const s = slot(x.slotNumber ?? x.slotNumberStart ?? 1), shake = x.type === 'WheelShake' || x.isShaking ? { shake: true, ...(x.shakeSpeedStart ? { speed: going(x.shakeSpeedStart, x.shakeSpeedEnd).speed ?? 1 } : {}) } : {}, n = x.slotNumber ?? null, next = n && n % 1 ? slot(n + 1) : null, called = says || s?.name || '';
      if (!s) return [called || 'Slot', ask(kind)];
      if (s.type === 'Open') return kind === 'gobo' ? [called || 'Open', next && next.type === 'Gobo' ? { what: 'gobo', shape: 'any' } : { what: 'open' }] : [called || 'White', { what: 'colour', colours: ['#ffffff', ...(next?.colors ?? []).slice(0, 1).map((c) => c.toLowerCase())] }];
      if (s.type === 'Closed') return [called || 'Closed', { what: 'closed' }];
      if (s.type === 'Color') { const c = [...(s.colors ?? []), ...(next?.colors ?? (next?.type === 'Open' ? ['#ffffff'] : []))].map((v) => v.toLowerCase()); return [called || 'Colour', c.length ? { what: 'colour', colours: c.slice(0, 2) } : said(called, 'colour', false)]; }
      if (/^Gobo|^Animation/.test(s.type)) { const no = wheels[[x.wheel ?? name].flat()[0]].slots.filter((v) => v.type === s.type).indexOf(s) + 1; return [called ? (shake.shake && !/shak/i.test(called) ? `${called} shake` : called) : `Gobo ${no}${shake.shake ? ' shake' : ''}`, { what: 'gobo', shape: 'any', ...shake }]; }
      return [called || s.type, {}];
    }
    case 'WheelRotation': { const g = going(x.speedStart ?? x.speed ?? x.angleStart ?? 'slow', x.speedEnd ?? x.angleEnd), still = num(x.speed ?? 1) === 0; return [says || (still ? 'Stop' : 'Scroll'), still ? { what: 'stop' } : kind === 'gobo' ? { what: 'gobos', ...g } : kind === 'colour' ? { what: 'colours', ...g } : {}]; }
    case 'Rotation': { if (kind !== 'turn') return [says || 'Rotation', {}]; const still = num(x.speed ?? 1) === 0; return [says || (still ? 'Stop' : 'Rotation'), still ? { what: 'stop' } : { what: 'turn', ...going(x.speedStart ?? x.speed ?? 'slow', x.speedEnd) }]; }
    case 'Effect': { const paints = x.effectPreset?.startsWith('Color') || kind === 'colour', { way, ...speed } = x.speedStart !== undefined ? going(x.speedStart, x.speedEnd) : {}; return [says || x.effectPreset?.replace(/([a-z])([A-Z])/g, '$1 $2') || 'Effect', paints ? { what: 'colours', ...speed } : speed]; }
    case 'Fog': case 'FogOutput': return [says || 'Output', { what: 'level', speed: 1 }];
    default: { const pair = [[x.speedStart, x.speedEnd], [x.parameterStart, x.parameterEnd], [x.timeStart, x.timeEnd]].find(([a]) => a !== undefined), { way, ...speed } = pair ? going(...pair) : {}; return [says || x.type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase()), Number.isFinite(speed.speed) && !/Angle|Position|Zoom|Focus|Iris/.test(x.type) ? speed : {}]; }
  }
}

function oflChannel(key, ch, wheels, laser) {
  const name = ch.name ?? key, caps = (ch.capabilities ?? [{ ...ch.capability, dmxRange: null }]), high = Math.max(...caps.map((c) => c.dmxRange?.[1] ?? 0)), shift = high > 65535 ? 16 : high > 255 ? 8 : 0, wide = (c) => (c.dmxRange ? c.dmxRange[1] - c.dmxRange[0] + 1 : 256), weigh = (test) => caps.filter(test).reduce((n, c) => n + wide(c), 0);
  const flashes = (c) => /^(ShutterStrobe|StrobeSpeed)$/.test(c.type);
  const wheelOf = (c) => wheels[[c.wheel ?? name].flat()[0]], on = (c, type) => wheelOf(c)?.slots.some((s) => type.test(s.type)), isWheel = (c) => /^Wheel(Slot|Shake|Rotation)$/.test(c.type);
  const share = { colour: weigh((c) => c.type === 'ColorPreset' || (isWheel(c) && on(c, /^Color/)) || (c.type === 'Effect' && c.effectPreset?.startsWith('Color'))), gobo: weigh((c) => isWheel(c) && on(c, /^Gobo|^Anim/) && !on(c, /^Color/)), strobe: caps.some((c) => flashes(c) && c.shutterEffect !== 'Closed') ? weigh(flashes) : 0, brightness: weigh((c) => c.type === 'Intensity'), fog: weigh((c) => /^Fog(Output)?$/.test(c.type)), turn: turning(name) || caps.some((c) => c.type === 'Rotation') && !/gobo|prism|pattern|colou?r|wheel/i.test(name) ? weigh((c) => c.type === 'Rotation') : 0 };
  const top = Object.entries(share).filter(([k]) => k !== 'brightness').sort((a, b) => b[1] - a[1])[0], colour = caps.find((c) => c.type === 'ColorIntensity')?.color, first = caps[0].type;
  let kind = top[1] > 0 ? top[0] : null, does = 'other';
  if (/^Pan$/.test(first) || caps.some((c) => c.type === 'Pan')) { does = 'pan'; kind = null; } else if (caps.some((c) => c.type === 'Tilt')) { does = 'tilt'; kind = null; } else if (colour && !share.strobe) { does = { Red: 'red', Green: 'green', Blue: 'blue', White: 'white', 'Warm White': 'white', 'Cold White': 'white', Amber: 'amber', UV: 'uv' }[colour] ?? 'other'; kind = does === 'other' ? 'lamp' : null; }
  else if (kind === 'strobe') does = 'strobe'; else if (share.brightness && share.brightness >= (top[1] || 0)) { does = 'brightness'; kind = null; } else if (kind === 'colour') does = 'wheel'; else if (kind === 'gobo') does = 'gobo'; else if (kind === 'fog') does = caps.some((c) => c.fogType === 'Haze') ? 'hazer' : 'smoke';
  if (kind === null && laser && does === 'other') kind = 'laser';
  let ranges = caps.map((c) => { const [text, more] = oflRange(c, name, wheels, kind), [from, to] = (c.dmxRange ?? [0, 255 << shift]).map((v) => v >> shift); return { from, to, name: short(text), what: 'other', ...more }; });
  if (kind === 'lamp') ranges = [{ from: 0, to: 255, name: colour, what: 'lamp', colours: [LAMP[colour.toLowerCase()] ?? '#ffffff'], speed: 1 }];
  return { does, name: short(name), ranges: useful(does, ranges), true: kind === 'colour' && caps.some((c) => isWheel(c)) };
}

function readOfl(file, makers) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8')), key = `${path.basename(path.dirname(file))}/${path.basename(file, '.json')}`;
  if (j.redirectTo) return leave('only points to another entry', key);
  const type = j.categories.find((c) => ['Hazer', 'Smoke', 'Laser'].includes(c)) ?? null, wheels = j.wheels ?? {}, laser = type === 'Laser', made = new Map(), fine = new Map();
  const pixels = keysOf(j.matrix ?? {}), swaps = new Set(Object.values(j.availableChannels ?? {}).flatMap((c) => (c.capabilities ?? []).flatMap((x) => Object.keys(x.switchChannels ?? {}))));
  const learn = (name, ch, part = null) => { const c = oflChannel(name, ch, wheels, laser); made.set(name, { ...c, part, ...(part ? { name: short(bare(c.name, part)) } : {}) }); (ch.fineChannelAliases ?? []).forEach((f, i) => fine.set(f, { of: name, nth: i })); };
  for (const [name, ch] of Object.entries(j.availableChannels ?? {})) learn(name, ch);
  for (const [name, ch] of Object.entries(j.templateChannels ?? {})) for (const p of [...pixels.all, ...pixels.groups]) learn(name.replaceAll('$pixelKey', p), { ...ch, ...(ch.name ? { name: ch.name.replaceAll('$pixelKey', p) } : {}), fineChannelAliases: ch.fineChannelAliases?.map((f) => f.replaceAll('$pixelKey', p)) }, p);
  const modes = j.modes.map((m) => {
    const list = m.channels.flatMap((c) => {
      if (c === null || typeof c === 'string') return [c];
      const keys = Array.isArray(c.repeatFor) ? c.repeatFor : c.repeatFor === 'eachPixelGroup' ? pixels.groups : pixels.order(c.repeatFor.slice(9)), of = (t, p) => t?.replaceAll('$pixelKey', p) ?? null;
      return c.channelOrder === 'perPixel' ? keys.flatMap((p) => c.templateChannels.map((t) => of(t, p))) : c.templateChannels.flatMap((t) => keys.map((p) => of(t, p)));
    });
    const channels = [], places = new Map();
    list.forEach((n, at) => { if (n === null || fine.has(n)) return; const c = made.get(n); if (!c) { note(swaps.has(n) ? 'channels that change with another one: known by name only' : 'channels that are not described'); channels.push({ at, does: 'other', name: short(n), ranges: [], part: null }); return; } const x = { at, ...c }; channels.push(x); places.set(n, x); });
    list.forEach((n, at) => { const f = n !== null && fine.get(n), c = f && places.get(f.of); if (f && !c) channels.push({ at, does: 'other', name: short(n), ranges: [], part: null }); else if (f && f.nth === 0 && canBeFine(c.does)) c.fine = at; });
    return { name: short(m.shortName && m.name.length > 40 ? m.shortName : m.name), size: list.length, channels, called: true };
  });
  return { id: `ofl/${key}`, maker: makers[key.split('/')[0]]?.name ?? key.split('/')[0], name: j.name, codes: j.shortName && j.shortName !== j.name ? [j.shortName] : [], type, modes };
}
/** The names of all pixels of a matrix, in the ways a mode can go through them. */
function keysOf(m) {
  const cells = [];
  if (m.pixelKeys) m.pixelKeys.forEach((layer, z) => layer.forEach((row, y) => row.forEach((k, x) => { if (k !== null) cells.push({ x, y, z, k }); })));
  else if (m.pixelCount) { const [nx, ny, nz] = m.pixelCount, dims = m.pixelCount.filter((n) => n > 1).length; for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) cells.push({ x, y, z, k: dims <= 1 ? String(Math.max(x, y, z) + 1) : dims === 2 ? `(${(nx > 1 ? [x, ny > 1 ? y : z] : [y, z]).map((v) => v + 1).join(', ')})` : `(${x + 1}, ${y + 1}, ${z + 1})` }); }
  const all = cells.map((c) => c.k), order = (by) => { const [a, b, c] = by === 'ABC' ? ['', '', ''] : by.toLowerCase().split(''); return by === 'ABC' ? all.slice().sort((p, q) => p.localeCompare(q, 'en', { numeric: true })) : cells.slice().sort((p, q) => p[c] - q[c] || p[b] - q[b] || p[a] - q[a]).map((v) => v.k); };
  return { all, groups: Object.keys(m.pixelGroups ?? {}), order };
}
const bare = (name, part) => name.replace(part, '').replace(/[-–:]\s*$/, '').replace(/\s+/g, ' ').trim() || name;

// --- QLC+ ----------------------------------------------------------------------------------------------------------------------

const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }, clear = (t) => t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (_, e) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e] ?? ''));
/** Enough of XML for these files: { tag, at: attributes, text, in: children }. */
function xml(t) {
  const top = { tag: '', at: {}, text: '', in: [] }, open = [top];
  for (const m of t.replace(/<!--[^]*?-->|<\?[^]*?\?>|<!DOCTYPE[^>]*>/g, '').matchAll(/<(\/?)([\w:]+)((?:\s+[\w:]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { open.at(-1).text += clear(m[5]); continue; }
    if (m[1]) { if (open.at(-1).tag !== m[2]) throw new Error(`</${m[2]}> without its beginning`); open.pop(); continue; }
    const el = { tag: m[2], at: Object.fromEntries([...m[3].matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((a) => [a[1], clear(a[2] ?? a[3])])), text: '', in: [] };
    open.at(-1).in.push(el);
    if (!m[4]) open.push(el);
  }
  if (open.length !== 1) throw new Error(`<${open.at(-1).tag}> without its end`);
  return top;
}
const child = (el, tag) => el.in.find((x) => x.tag === tag), children = (el, tag) => el.in.filter((x) => x.tag === tag), textOf = (el, tag) => child(el, tag)?.text.trim() ?? '';

const HAS = { ShutterOpen: { what: 'open' }, ShutterClose: { what: 'closed' }, StrobeSlowToFast: { what: 'strobe', speed: 1 }, StrobeFastToSlow: { what: 'strobe', speed: -1 }, StrobeRandom: { what: 'random' }, StrobeRandomSlowToFast: { what: 'random', speed: 1 }, StrobeRandomFastToSlow: { what: 'random', speed: -1 }, StrobeFrequency: { what: 'strobe' }, StrobeFreqRange: { what: 'strobe', speed: 1 }, PulseSlowToFast: { what: 'pulse', speed: 1 }, PulseFastToSlow: { what: 'pulse', speed: -1 }, PulseFrequency: { what: 'pulse' }, PulseFreqRange: { what: 'pulse', speed: 1 }, RampUpSlowToFast: { what: 'pulse', speed: 1 }, RampUpFastToSlow: { what: 'pulse', speed: -1 }, RampDownSlowToFast: { what: 'pulse', speed: 1 }, RampDownFastToSlow: { what: 'pulse', speed: -1 }, RampUpFrequency: { what: 'pulse' }, RampDownFrequency: { what: 'pulse' }, RampUpFreqRange: { what: 'pulse', speed: 1 }, RampDownFreqRange: { what: 'pulse', speed: 1 }, SlowToFast: { speed: 1 }, FastToSlow: { speed: -1 } };
function qlcRange(c, kind, channel) {
  const from = Number(c.at.Min), to = Number(c.at.Max), text = c.text.trim(), preset = c.at.Preset ?? '', a = c.at.Res1 ?? c.at.Res ?? '', b = c.at.Res2 ?? '', isHex = (v) => /^#[0-9a-f]{6}$/i.test(v), wide = to - from > 24;
  let more = said(text, kind, wide, channel);
  if ((preset === 'ColorMacro' || preset === 'ColorDoubleMacro' || (!preset && isHex(a))) && isHex(a)) more = a === '#000000' && !isHex(b) ? (more.what === 'none' ? more : { what: 'closed' }) : { what: 'colour', colours: [a, ...(isHex(b) ? [b] : [])].map((v) => v.toLowerCase()) };
  else if (/^Gobo(Shake)?Macro$/.test(preset)) more = /open\.\w+$/i.test(a) && !/Shake/.test(preset) ? { what: 'open' } : { what: 'gobo', shape: 'any', ...(/Shake/.test(preset) ? { shake: true, ...quick(text, wide) } : {}) };
  else if (HAS[preset]) more = kind === 'strobe' || !HAS[preset].what ? { ...(HAS[preset].what ? {} : more), ...HAS[preset] } : more;
  else if (/^Rotation/.test(preset)) { const turn = { way: /Counter/.test(preset) ? -1 : 1, ...(/SlowToFast/.test(preset) ? { speed: 1 } : /FastToSlow/.test(preset) ? { speed: -1 } : {}) }; more = preset === 'RotationIndexed' ? (kind === 'colour' ? { what: 'colours' } : {}) : preset === 'RotationStop' ? { what: ['turn', 'gobo', 'colour'].includes(kind) ? 'stop' : 'other' } : { turn: { what: 'turn', ...turn }, gobo: { what: 'gobos', ...turn }, colour: { what: 'colours', ...turn } }[kind] ?? (turn.speed ? { speed: turn.speed } : {}); }
  else if (preset === 'ColorWheelIndex') more = { what: 'colours' };
  const has = Object.fromEntries(Object.entries(more).filter(([, v]) => v !== undefined));
  return { from: Math.min(from, to), to: Math.max(from, to), name: short(text || preset || 'Something'), what: 'other', ...has };
}
/**
 * A channel that dims in one range and flashes in another is a shutter that also dims, wherever the database puts it. Its ranges, or null.
 * One in the group for brightness stays there when its highest value is just bright.
 */
function dimsAndFlashes(caps, group) {
  if (caps.length > 8 || group === 'Shutter') return null;
  const list = useful('other', caps.map((c) => { const r = qlcRange(c, 'strobe', ''), t = c.text, wide = r.to - r.from > 24, blank = { from: r.from, to: r.to, name: r.name, what: 'other' };
    if (/strob\w* off/i.test(t)) return { ...blank, what: 'open' };
    if (r.what === 'strobe') return /strob|flash/i.test(t + (c.at.Preset ?? '')) && !/colou?r/i.test(t) ? r : blank;
    if (/sound|music|audio|auto|macro|chang|gobo|sequence|no (func|effect)|based on/i.test(t)) return /based on/i.test(t) ? { ...blank, what: 'open' } : blank;
    if (/\boff\b/i.test(t) && !/strob/i.test(t)) return { ...blank, what: 'closed' };
    if (!wide && (r.what === 'level' || /\b(full|max)/i.test(t))) return { ...blank, what: 'open' };
    return r;
  })), size = (what) => list.filter((r) => what.includes(r.what)).reduce((n, r) => n + r.to - r.from + 1, 0);
  if (size(['level']) < 25 || list.filter((r) => r.what === 'level').length > 1 || size(['strobe']) < 10 || size(['none', 'other']) > 100) return null;
  return group === 'Intensity' && ['open', 'level'].includes(list.at(-1).what) ? null : list;
}
const QLC = { IntensityRed: 'red', IntensityGreen: 'green', IntensityBlue: 'blue', IntensityWhite: 'white', IntensityAmber: 'amber', IntensityUV: 'uv', IntensityDimmer: 'brightness', IntensityMasterDimmer: 'brightness', PositionPan: 'pan', PositionTilt: 'tilt', ColorWheel: 'wheel', GoboWheel: 'gobo' };
function qlcChannel(el, laser) {
  const name = short(el.at.Name), preset = el.at.Preset ?? '', caps = children(el, 'Capability'), group = textOf(el, 'Group'), byte = child(el, 'Group')?.at.Byte ?? '0', colour = textOf(el, 'Colour').toLowerCase();
  if (/Fine$/.test(preset) || byte === '1') return { does: 'fine', name, ranges: [] };
  if (preset) {
    if (/^ShutterStrobe/.test(preset)) return { does: 'strobe', name, ranges: useful('strobe', [{ from: 0, to: 255, name: 'Strobe', what: 'strobe', speed: /FastSlow/.test(preset) ? -1 : 1 }]) };
    const lamp = LAMP[preset.replace('Intensity', '').toLowerCase()];
    return { does: QLC[preset] ?? 'other', name, ranges: lamp ? [{ from: 0, to: 255, name: preset.replace('Intensity', ''), what: 'lamp', colours: [lamp], speed: 1 }] : /^Speed/.test(preset) ? [{ from: 0, to: 255, name: 'Speed', what: 'other', speed: /FastSlow/.test(preset) ? -1 : 1 }] : [] };
  }
  const own = caps.filter((c) => /^Color(Double)?Macro$/.test(c.at.Preset ?? '') || coloursIn(c.text)).length, gobos = caps.filter((c) => /^Gobo/.test(c.at.Preset ?? '') || /gobo|pattern/i.test(c.text)).length, strobes = caps.filter((c) => /^(Strobe|Shutter|Pulse)/.test(c.at.Preset ?? '') || /strob/i.test(c.text)).length;
  const both = dimsAndFlashes(caps, group);
  if (both) return { does: 'strobe', name, ranges: useful('strobe', both), both: true };
  let does = 'other', kind = null;
  if (group === 'Pan' && !/speed|time|fine|macro|contin|endless/i.test(name)) does = 'pan';
  else if (group === 'Tilt' && !/speed|time|fine|macro|contin|endless/i.test(name)) does = 'tilt';
  else if (group === 'Intensity' && strobes < 2) { const c = Object.keys(LAMPS_BY).find((k) => colour === k || (!colour || colour === 'generic') && new RegExp(`\\b${k}\\b`, 'i').test(name)); does = c ? LAMPS_BY[c] : LAMP[colour] ? 'other' : 'brightness'; if (does === 'other') return { does, name, ranges: [{ from: 0, to: 255, name: short(colour), what: 'lamp', colours: [LAMP[colour]], speed: 1 }] }; }
  else if ((group === 'Shutter' && !/iris|blade|frost/i.test(name)) || (group === 'Intensity' && strobes > 1)) { does = 'strobe'; kind = 'strobe'; }
  else if (group === 'Colour' && own > 1) { does = 'wheel'; kind = 'colour'; }
  else if (group === 'Gobo' && gobos > 1 && !/rotat|index|spin|speed/i.test(name)) { does = 'gobo'; kind = 'gobo'; }
  else if (turning(name)) kind = 'turn';
  else if (own > 1 && ['Effect', 'Maintenance', 'Colour'].includes(group)) kind = 'colour';
  else if (laser) kind = 'laser';
  return { does, name, ranges: useful(does, caps.map((c) => qlcRange(c, kind, name))), true: does === 'wheel' && /wheel/i.test(name) };
}
const LAMPS_BY = { red: 'red', green: 'green', blue: 'blue', white: 'white', amber: 'amber', uv: 'uv', ultraviolet: 'uv' };

function readQlc(file) {
  const key = `${path.basename(path.dirname(file))}/${path.basename(file, '.qxf')}`;
  let top;
  try { top = child(xml(fs.readFileSync(file, 'utf8')), 'FixtureDefinition'); } catch (e) { return leave('cannot be read', `${key}: ${e.message}`); }
  if (!top) return leave('cannot be read', key);
  const kind = textOf(top, 'Type'), type = ['Hazer', 'Smoke', 'Laser'].includes(kind) ? kind : null, made = new Map(children(top, 'Channel').map((c) => [c.at.Name.trim(), qlcChannel(c, type === 'Laser')]));
  const modes = children(top, 'Mode').map((m) => {
    const list = [];
    for (const c of children(m, 'Channel')) list[Number(c.at.Number)] = c.text.trim();
    const heads = children(m, 'Head').map((h) => children(h, 'Channel').map((c) => Number(c.text))), of = (at) => { const mine = heads.flatMap((h, i) => (h.includes(at) ? [i] : [])); return heads.length > 1 && mine.length === 1 ? `Head ${mine[0] + 1}` : null; };
    const channels = [];
    [...list].forEach((n, at) => {
      if (n === undefined) return;
      const c = made.get(n) ?? { does: 'other', name: short(n), ranges: [] };
      if (c.does !== 'fine') { channels.push({ at, ...c, part: of(at) }); return; }
      // A fine channel belongs to the one that has its name without "fine", or else to the one before it.
      const plain = (t) => t.toLowerCase().replace(/fine|16 ?bit|\(.*?\)|[^a-z0-9]/g, ''), mine = channels.filter((x) => x.fine === undefined && canBeFine(x.does)), coarse = mine.findLast((x) => plain(x.name) === plain(n)) ?? mine.find((x) => x.at === at - 1);
      if (coarse) coarse.fine = at; else channels.push({ at, does: 'other', name: short(n), ranges: [], part: of(at) });
    });
    return { name: short(m.at.Name), size: list.length, channels };
  });
  return { id: `qlc/${key}`, maker: textOf(top, 'Manufacturer'), name: textOf(top, 'Model'), codes: [], type, modes };
}

// --- The same for both ----------------------------------------------------------------------------------------------------------

const canBeFine = (does) => ['pan', 'tilt', 'brightness', 'red', 'green', 'blue', 'white', 'amber', 'uv'].includes(does);
/** Ranges in order and without overlaps, and none where they say nothing. */
function useful(does, ranges) {
  if (canBeFine(does)) return [];
  const out = [];
  for (const r of ranges.filter((x) => Number.isInteger(x.from) && Number.isInteger(x.to)).map((x) => ({ ...x, from: Math.max(0, x.from), to: Math.min(255, x.to) })).filter((x) => x.to >= x.from).sort((a, b) => a.from - b.from || a.to - b.to)) {
    const last = out.at(-1);
    if (last && r.from <= last.to) { note('ranges that overlap: the first one counts'); if (r.to <= last.to) continue; r.from = last.to + 1; }
    out.push(r);
  }
  if (does === 'strobe') {
    // Something has to be "no strobe", or a light with this channel at 0 would never be steady.
    const steady = out.some((r) => ['open', 'none', 'level'].includes(r.what)), first = out[0];
    if (!steady && first?.from === 0 && first.what !== 'closed' && first.what !== 'other') { if (first.to === 0) first.what = 'open'; else { first.from = 1; out.unshift({ from: 0, to: 0, name: 'No strobe', what: 'open' }); } }
    for (const r of out) if (r.what === 'none') r.what = 'open';
  }
  return out.length === 1 && out[0].from === 0 && out[0].to === 255 && out[0].what === 'other' && !out[0].speed ? [] : out;
}

/** Channels into parts, and each part so that a light setup can take it where that is possible. */
function shaped(m, type, name) {
  let list = m.channels.map((c) => ({ ...c }));
  // Without heads in the database, a number in the names tells which channels belong together.
  if (!list.some((c) => c.part)) {
    const twice = (l) => { const seen = new Set(); return l.some((c) => ['brightness', 'red', 'green', 'blue', 'strobe', 'pan', 'tilt'].includes(c.does) && (seen.has(c.does) || !seen.add(c.does))); };
    if (twice(list)) { const no = (c) => /(?:^|[^\d])(\d{1,3})(?!\d|\s*bit|\s*ch)/i.exec(c.name)?.[1] ?? null, split = list.map((c) => ({ ...c, part: no(c) && `Part ${Number(no(c))}` })), groups = Map.groupBy(split, (c) => c.part); if (groups.size > 1 && [...groups.values()].every((g) => !twice(g))) list = split.map((c) => (c.part ? { ...c, name: bare(c.name, String(no(c))) } : c)); }
  }
  // Where nothing else makes it bright or dark, a channel that also flashes is its brightness. As a shutter it would always be open.
  if (!list.some((c) => ['brightness', 'red', 'green', 'blue', 'white', 'amber', 'uv'].includes(c.does))) list = list.map((c) => {
    // At 255 some do something else, such as a reset. Those stay a channel with values to choose, so that no look sends that.
    return !c.both ? c : ['open', 'level', 'strobe'].includes(c.ranges.at(-1).what) ? { ...c, does: 'brightness', ranges: [] } : { ...c, does: 'other' };
  });
  const groups = [...Map.groupBy(list, (c) => c.part ?? null)], order = groups.length > 1 ? [...groups.filter(([k]) => k), ...groups.filter(([k]) => !k)] : groups;
  const parts = order.map(([key, own]) => {
    const has = (d) => own.some((c) => c.does === d), seen = new Set(), mixes = has('red') && has('green') && has('blue');
    let channels = own.map((c) => {
      let { does, ranges } = c;
      // A colour channel beside red, green and blue is a macro that takes their place. A second wheel, pattern or lamp is one of the other channels.
      if (does === 'wheel' && mixes) does = 'other';
      if (['wheel', 'gobo', 'white', 'amber', 'uv'].includes(does)) { if (seen.has(does)) { if (canBeFine(does)) ranges = [{ from: 0, to: 255, name: c.name, what: 'lamp', colours: [{ white: '#ffffff', amber: '#ff8c1a', uv: '#7b2dff' }[does]], speed: 1 }]; does = 'other'; } else seen.add(does); }
      // Beside red, green and blue a macro at 0 leaves the colour to them. Without them, "blackout" is dark, whatever the database calls it.
      if (does === 'other' && mixes && ranges.some((r) => r.what === 'colour')) ranges = ranges.map((r) => (r.from === 0 && r.what === 'closed' ? { ...r, what: 'none', name: r.name.replace(/^black ?out$/i, 'No function') } : r));
      if (does === 'wheel') ranges = ranges.map((r) => (r.what === 'none' && /black ?out/i.test(r.name) ? { ...r, what: 'closed' } : r));
      // A light that mixes colours can be steady, also where the database only has "closed" for the values without strobe.
      if (does === 'strobe' && mixes && ranges[0]?.from === 0 && ranges[0].what === 'closed' && !ranges.some((r) => ['open', 'level'].includes(r.what))) ranges = [{ ...ranges[0], name: 'No strobe', what: 'open' }, ...ranges.slice(1)];
      // Cyan, magenta and yellow on their own take light away. The picture does not know that.
      if (does === 'other' && !mixes && ranges[0]?.what === 'lamp' && /cyan|magenta|yellow/i.test(ranges[0].name)) ranges = [];
      return { at: c.at, ...(c.fine !== undefined && canBeFine(does) ? { fine: c.fine } : {}), does, name: c.name, ranges };
    });
    // Hazers, smoke and lasers only run with a block of their own. A setup tells that by names, so theirs have to say what they are.
    const say = (c, word) => (new RegExp(word, 'i').test(c.name) ? c.name : short(`${word} ${c.name.toLowerCase()}`));
    channels = channels.map((c) => (c.does === 'other' && /laser/i.test(c.name) ? { ...c, does: 'laser' } : c.does === 'brightness' && /laser/i.test(c.name) ? { ...c, does: 'laser', ranges: [{ from: 0, to: 0, name: 'Off', what: 'closed' }, { from: 1, to: 255, name: 'Brightness', what: 'level', speed: 1 }] } : ['other', 'brightness'].includes(c.does) && /haz(e|er)\b|fog|smoke/i.test(c.name) ? { ...c, does: /haz/i.test(c.name) ? 'hazer' : 'smoke' } : c));
    if (type === 'Hazer' || type === 'Smoke') { const does = type === 'Hazer' ? 'hazer' : 'smoke'; if (!channels.some((c) => ['hazer', 'smoke'].includes(c.does))) channels = channels.map((c, i) => (c.does === 'brightness' || (i === 0 && !channels.some((x) => x.does === 'brightness')) ? { ...c, does, name: say(c, type === 'Hazer' ? 'Haze' : 'Smoke') } : c)); }
    if (type === 'Laser' && !channels.some((c) => c.does === 'laser')) { const pick = channels.find((c) => c.does === 'other' && c.ranges.some((r) => r.what === 'colour')) ?? channels.find((c) => c.does === 'brightness') ?? channels.find((c) => c.does === 'other') ?? channels[0]; channels = channels.map((c) => (c === pick ? { ...c, does: 'laser', name: say(c, 'Laser'), ranges: c.ranges.length ? c.ranges : [{ from: 0, to: 0, name: 'Off', what: 'closed' }, { from: 1, to: 255, name: 'On', what: 'level', speed: 1 }] } : c)); }
    // Second functions that are one of the few "general" ones can be told apart by their names.
    channels = channels.map((c) => { const { fine, ...rest } = c; return c.fine === undefined || canBeFine(c.does) ? c : rest; });
    return { name: key === null ? (groups.length > 1 ? 'Main' : name) : short(/^\d/.test(key) || key.startsWith('(') ? `Pixel ${key}` : key), channels };
  });
  return { name: m.name, size: m.size, parts };
}

function build(raw) {
  const names = new Map(), maker = short(raw.maker, 60), d = { id: raw.id, maker: MAKERS[makerOf(maker)] ?? maker, name: short(raw.name, 80), codes: raw.codes.map((c) => short(c, 40)), source: raw.id.split('/')[0] };
  const says = (word) => new RegExp(word, 'i').test(raw.name) && !raw.modes.some((m) => m.channels.some((c) => new RegExp(word, 'i').test(c.name))), type = raw.type ?? (says('laser') ? 'Laser' : says('\\bhaze') ? 'Hazer' : says('\\bfog|\\bsmoke') ? 'Smoke' : null);
  const modes = raw.modes.filter((m) => { const fine = m.size > 0 && m.size <= 512 && m.channels.length; if (!fine) leave('modes without channels, or with more than 512', `${raw.id}: ${m.name}`); return fine; }).map((m) => shaped(m, type, d.name)).map((m) => { const n = names.get(m.name) ?? 0; names.set(m.name, n + 1); return n ? { ...m, name: `${m.name} (${n + 1})` } : m; });
  for (const [channel, ranges] of Object.entries(FIXES[raw.id] ?? {})) for (const m of modes) for (const p of m.parts) for (const c of p.channels) if (c.name === channel) c.ranges = ranges;
  if (!modes.length) return leave('no modes', raw.id);
  const wrong = faults({ ...d, modes });
  if (wrong.length) return leave('does not make sense', `${raw.id}: ${wrong[0]}`);
  return { ...d, modes };
}

// --- All of it ------------------------------------------------------------------------------------------------------------------

async function load(dir) {
  for (const [key, { repo, commit }] of Object.entries(PINNED)) {
    const to = path.join(dir, key), file = path.join(dir, `${key}.tgz`), r = await fetch(`https://codeload.github.com/${repo}/tar.gz/${commit}`);
    if (!r.ok) throw new Error(`${repo}: ${r.status}`);
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); fs.mkdirSync(to);
    execFileSync('tar', ['xzf', file, '-C', to, '--strip-components', '1', ...(key === 'ofl' ? ['*/fixtures', '*/LICENSE'] : ['*/resources/fixtures', '*/COPYING'])]);
  }
  return dir;
}
const given = process.argv[2], from = given ? path.resolve(given) : await load(fs.mkdtempSync(path.join(os.tmpdir(), 'dj-library-')));
try {
  const makers = JSON.parse(fs.readFileSync(path.join(from, 'ofl/fixtures/manufacturers.json'), 'utf8'));
  const raw = [
    ...filesIn(path.join(from, 'ofl/fixtures')).filter((f) => f.endsWith('.json') && !f.endsWith('fixtures/manufacturers.json')).map((f) => readOfl(f, makers)),
    ...filesIn(path.join(from, 'qlc/resources/fixtures')).filter((f) => f.endsWith('.qxf')).map(readQlc),
  ].filter(Boolean), devices = [], have = new Map();
  // The first one of a device counts: our own, then the Open Fixture Library, then QLC+.
  const keys = (d) => uniq([d.name, ...d.codes].map((n) => `${makerOf(d.maker)}/${n.toLowerCase().replace(/[^a-z0-9+]/g, '')}`));
  for (const d of OWN) for (const k of keys(d)) have.set(k, d.id);
  for (const r of raw) { const d = build(r); if (!d) continue; const other = keys(d).map((k) => have.get(k)).find(Boolean); if (other) { leave('there already from a better source', `${d.id} is ${other}`); continue; } for (const k of keys(d)) have.set(k, d.id); devices.push(d); }
  devices.sort((a, b) => (a.id < b.id ? -1 : 1));
  const text = `{\n"sources": ${JSON.stringify(PINNED)},\n"devices": [\n${devices.map((d) => JSON.stringify(packed(d))).join(',\n')}\n]\n}\n`;
  fs.writeFileSync(path.join(root, 'library/devices.json'), text);
  for (const [key, file, to] of [['ofl', 'LICENSE', 'open-fixture-library.txt'], ['qlc', 'COPYING', 'qlcplus.txt']]) fs.copyFileSync(path.join(from, key, file), path.join(root, 'library/licenses', to));
  const modes = devices.flatMap((d) => d.modes), cannot = Map.groupBy(modes.map(whyNot).filter(Boolean), (w) => w.replace(/“.*?”/, 'The same function'));
  console.log(`${devices.length} devices with ${modes.length} modes, ${(text.length / 1e6).toFixed(1)} MB. ${modes.length - [...cannot.values()].flat().length} modes can be added as new lights.`);
  for (const [why, l] of cannot) console.log(`  cannot be added: ${l.length} modes. ${why}`);
  for (const [what, n] of notes) console.log(`  ${n} ${what}`);
  for (const [why, l] of left) console.log(`Left out, ${why}: ${l.length}\n  ${(process.env.ALL ? l : l.slice(0, 8)).join('\n  ')}${!process.env.ALL && l.length > 8 ? '\n  … ALL=1 shows all' : ''}`);
} finally { if (!given) fs.rmSync(from, { recursive: true, force: true }); }

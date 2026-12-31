// Looks for whole parts of a song, moods for whole songs, and how looks and beat effects become the plain blocks of timeline.js.
//
// A show has `parts`: [{ id, name, from, to, look, own: { track: block without from and to } }] and `blocks`. A block on the track of a light
// is that light's own effect. A block on the track "all" is for all lights. Strongest first: a light's own block, "all", what a light has of
// its own in a part, the look of the part. In a show from SoundSwitch what was recorded lies under all of them, and "all" is its Main row.
// Nothing for "all" ever reaches a hazer, smoke machine, laser or relay. Those only get blocks of their own.
import { EXTRA, FLICKER, isLook } from './timeline.js';
import { trackName, wireLevel } from './wired.js';

const S = (n, i) => { const x = Math.sin(n * 127.1 + i * 311.7) * 43758.5453; return x - Math.floor(x); };
const WHEEL = ['red', 'amber', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
const turned = (list, i) => [...list.slice(i % list.length), ...list.slice(0, i % list.length)];
const steps = (from, to, size, make) => { const out = []; for (let n = 0; from + n * size < to - 1e-6; n++) { const b = make(n, from + n * size); if (b) out.push({ from: from + n * size, to: Math.min(from + (n + 1) * size, to), ...b }); } return out; };

/**
 * What a look does with one light. `i` is the number of the light among those that take part, `from` and `to` are beats.
 * A lamp that cannot dim is on or off, so it gets something of its own where flashing would be too much.
 */
export const LOOKS = {
  chill: { name: 'Chill', tint: ['#3a5bff', '#7b2dff'], move: { shape: 5, speed: 12, size: 25 }, make: (i, from, to, t) => {
    if (!t.dims) return [{ from, to, move: 'on' }];
    const colours = [i % 2 ? 'purple' : 'blue'], half = Math.min(from + 4, to), calm = { colours, low: 20, level: 90 };
    return i % 2 ? [{ from, to: half, move: 'fadeout', ...calm }, ...(half < to ? [{ from: half, to, move: 'swell', every: 8, ...calm }] : [])] : [{ from, to, move: 'swell', every: 8, ...calm }];
  } },
  warm: { name: 'Warm', tint: ['#ff7a00', '#ffb03c'], move: { shape: 0, speed: 8, size: 15 }, make: (i, from, to, t) => [{ from, to, move: 'on', level: t.dims ? 75 : 100, colours: turned(['#ff6a2b', '#ffa53c'], i), every: 8, blend: true }] },
  build: { name: 'Build', tint: ['#ffffff', '#a9b0d2'], make: (i, from, to, t) => {
    const third = Math.max(1, Math.round((to - from) / 3 / 4) * 4), cuts = [from, Math.min(from + third, to), Math.min(from + 2 * third, to), to];
    return [[1, 50], [0.5, 75], [0.25, 100]].flatMap(([every, level], n) => (cuts[n + 1] > cuts[n] ? [{ from: cuts[n], to: cuts[n + 1], move: t.dims ? 'pulse' : 'blink', every, level, low: 5, colours: ['white'] }] : []));
  } },
  drop: { name: 'Drop', tint: ['#ff1f34', '#ffffff'], move: { shape: 0, speed: 55, size: 45 }, make: (i, from, to, t) => [t.dims ? { from, to, move: 'pulse', every: 1, low: 20, colours: ['red', 'red', 'red', 'white'] } : { from, to, move: 'blink', every: 1 }] },
  bounce: { name: 'Bounce', tint: ['#ff2fa0', '#19d3ff'], move: { shape: 1, speed: 45, size: 40 }, make: (i, from, to, t) => steps(from, to, 1, (n) => ((n + i) % 2 ? null : { move: t.dims ? 'pulse' : 'on', every: 1, low: 45, colours: [i % 2 ? 'cyan' : 'pink'] })) },
  rainbow: { name: 'Rainbow', tint: ['#2fd16b', '#2f50ff'], move: { shape: 5, speed: 25, size: 35 }, make: (i, from, to) => [{ from, to, move: 'on', level: 90, colours: turned(WHEEL, i * 3), every: 2, blend: true }] },
  sparkle: { name: 'Sparkle', tint: ['#19c8e8', '#ffffff'], make: (i, from, to, t) => steps(from, to, t.dims ? 0.5 : 1, (n) => (S(i + 1, n) > 0.45 ? { move: t.dims ? 'pulse' : 'on', every: 0.5, low: 10, colours: [S(i + 9, n) > 0.5 ? 'white' : 'cyan'] } : null)) },
  uv: { name: 'UV only', tint: ['#7b2dff', '#7b2dff'], make: (i, from, to, t) => (t.kind === 'uv' || t.lamps?.includes('uv') ? [{ from, to, move: 'on', colours: ['uv'] }] : []) },
  dark: { name: 'Dark', tint: ['#3a3a44', '#3a3a44'], make: () => [] },
};

export const MOODS = {
  party: { name: 'House party', set: { Intro: ['chill'], Build: ['build'], Drop: ['bounce', 'drop'], Break: ['rainbow'], Outro: ['chill'] }, rest: ['chill', 'bounce', 'rainbow', 'drop'] },
  easy: { name: 'Easy evening', set: { Intro: ['warm'], Build: ['chill'], Drop: ['rainbow', 'sparkle'], Break: ['warm'], Outro: ['warm'] }, rest: ['warm', 'chill', 'rainbow', 'chill'] },
  hard: { name: 'Full power', set: { Intro: ['uv'], Build: ['build'], Drop: ['drop', 'bounce'], Break: ['sparkle'], Outro: ['uv'] }, rest: ['chill', 'drop', 'sparkle', 'bounce'] },
};
/** Gives every part a look that fits its name. What single lights do of their own in a part, and all beat effects, stay. */
export function applyMood(parts, mood) {
  const seen = {}, { set, rest } = MOODS[mood];
  return parts.map((p) => { const base = p.name.replace(/ \d+$/, ''), list = set[base] ?? rest, key = set[base] ? base : '', n = seen[key] = (seen[key] ?? -1) + 1; return { ...p, look: list[n % list.length] }; });
}

/** The effects of the beat grid, as blocks. */
export const EFFECTS = {
  flash: { name: 'Flash', block: { move: 'pulse', every: 1 } }, on: { name: 'On', block: { move: 'on' } }, strobe: { name: 'Strobe', block: { move: 'strobe' } },
  fadein: { name: 'Fade in', block: { move: 'fadein' } }, fadeout: { name: 'Fade out', block: { move: 'fadeout' } }, off: { name: 'Dark', block: { move: 'off' } }, move: { name: 'Move', block: { move: 'move', shape: 5, speed: 40, size: 40 } },
  blink: { name: 'Blink', block: { move: 'blink', every: 1 }, more: true }, swell: { name: 'Swell', block: { move: 'swell', every: 4 }, more: true },
};
export const effectOf = (b) => ({ pulse: 'flash' }[b.move] ?? b.move);
/** Which effects make sense in a row. `movers`: there is a light that can move. */
export function effectsFor(track, movers = false) {
  if (!track) return [];
  if (track.id === 'all' || track.id === 'main') return Object.keys(EFFECTS).filter((e) => e !== 'move' || movers);
  const moves = track.moves ? ['move'] : [];
  if (!isLook(track)) return moves;
  return [...(track.dims ? Object.keys(EFFECTS).filter((e) => e !== 'move') : ['on', 'strobe', 'off', 'blink']), ...moves];
}

export const isMove = (b) => b.move === 'move';
const overlaps = (a, b) => a.from < b.to - 1e-6 && a.to > b.from + 1e-6;
/** One block without the stretches in `holes`. Every piece goes on exactly where the whole block would be. */
export function cutBlock(b, holes) {
  let left = [[b.from, b.to]];
  for (const h of holes) if (overlaps(b, h)) left = left.flatMap(([x, y]) => (h.to <= x || h.from >= y ? [[x, y]] : [[x, h.from], [h.to, y]].filter(([p, q]) => q - p > 1e-6)));
  if (left.length === 1 && left[0][0] === b.from && left[0][1] === b.to) return [b];
  return left.map(([from, to]) => piece(b, from, to));
}
function piece(b, from, to) {
  if (b.move === 'original') return { ...b, id: `${b.id}~${from}`, from, to, src: { ...b.src, at: b.src.at + from - b.from } };
  const share = (x, a, z) => Math.round((a + (z - a) * (x - b.from) / (b.to - b.from)) * 10) / 10;
  if (b.shape != null && (b.speedTo !== undefined || b.sizeTo !== undefined)) { const s = [b.speed ?? 40, b.speedTo ?? b.speed ?? 40], z = [b.size ?? 40, b.sizeTo ?? b.size ?? 40]; return { ...b, id: `${b.id}~${from}`, from, to, speed: share(from, ...s), speedTo: share(to, ...s), size: share(from, ...z), sizeTo: share(to, ...z) }; }
  return { ...b, id: `${b.id}~${from}`, from, to, ...(b.move && b.move !== 'off' && !isMove(b) ? { whole: b.whole ?? { from: b.from, to: b.to } } : {}) };
}
/** Puts `over` on top of `under`: what is covered is cut away. */
export const onTop = (under, over) => (over.length ? [...under.flatMap((b) => cutBlock(b, over)), ...over] : under);

/** An effect as a light can do it. `tint` is the colour it gets when it has none of its own. `shared`: it was not made for this light. */
function fit(b, t, tint, shared = false) {
  const out = { ...b, track: t.id };
  if (t.kind === 'colour' && !out.colours?.length && !['original', 'off'].includes(out.move)) out.colours = [tint ?? 'white'];
  if (out.colours) { const list = out.colours.filter((c) => !(c in EXTRA) || t.lamps?.includes(c)); out.colours = list.length ? list : [tint ?? 'white']; }
  if (shared && !t.dims && ['fadein', 'fadeout', 'swell'].includes(out.move)) out.move = 'on';
  if (shared && !t.dims && out.move === 'pulse') { out.move = 'blink'; out.every = Math.min(out.every ?? 1, (out.whole ?? out).to - (out.whole ?? out).from) / 2; }
  if (out.move === 'strobe') { if (t.strobes && t.dims) { out.move = 'on'; out.strobe ??= 80; } else { out.move = 'blink'; out.every = FLICKER; delete out.strobe; } }
  else if (out.move === 'pulse') out.every = Math.min(out.every ?? 1, (out.whole ?? out).to - (out.whole ?? out).from);
  return out;
}

const clip = (b, last) => (b.to <= last ? [b] : b.from >= last ? [] : [piece(b, b.from, last)]);
const lookColour = (parts, beat, i) => { const p = parts.find((x) => x.from <= beat && beat < x.to), look = LOOKS[p?.look]; return look && p.look !== 'dark' && p.look !== 'uv' ? look.tint[i % look.tint.length] : null; };

/**
 * All blocks of a show as timeline.js and original.js understand them: every row has blocks one after the other, without "all" and effects.
 * `tracks` are the rows the show can use, `last` is where it ends, in beats. `centre` is the position that moving looks go around.
 */
export function compile(show, tracks, last, centre = null) {
  const parts = (show.parts ?? []).flatMap((p) => clip(p, last)), blocks = show.blocks.flatMap((b) => (b.track === 'cues' || b.track === 'main/pos' ? [b] : clip(b, last))), out = [], recorded = !!show.from;
  const all = blocks.filter((b) => b.move !== 'original' && (b.track === 'all' || (recorded && b.track === 'main'))), looks = tracks.filter((t) => isLook(t) && t.id !== 'main'), quiet = blocks.some((b) => b.track.startsWith('main/'));
  const on = (id) => blocks.filter((b) => b.track === id), done = new Set(['all']);
  let i = 0;
  for (const t of looks) {
    const mine = on(t.id), n = t.risky ? 0 : i++, tint = (b) => (b.colours?.length ? null : lookColour(parts, b.from, n));
    let list = mine.filter((b) => b.move === 'original');
    const look = parts.flatMap((p) => {
      const own = p.own?.[t.id];
      if (own) return [{ ...own, id: `${p.id}/${t.id}`, from: p.from, to: p.to }];
      if (t.risky || !LOOKS[p.look]) return [];
      return LOOKS[p.look].make(n, p.from, p.to, t).map((b, k) => ({ id: `${p.id}/${t.id}/${k}`, ...b }));
    }), covers = parts.filter((p) => p.own?.[t.id] || (!t.risky && LOOKS[p.look])).map((p) => ({ from: p.from, to: p.to }));
    list = [...list.flatMap((b) => cutBlock(b, covers)), ...look.map((b) => fit(b, t, tint(b), true))];
    // Where a recorded show gets a dark look, the light must not follow Main.
    if (recorded) for (const p of covers) list.push(...cutBlock({ id: `${p.from}/${t.id}/dark`, track: t.id, from: p.from, to: p.to, move: 'off' }, look));
    const together = t.risky ? [] : all.filter((b) => !isMove(b)).flatMap((b) => (recorded ? covers.filter((c) => overlaps(b, c)).map((c) => piece(b, Math.max(b.from, c.from), Math.min(b.to, c.to))) : [b]));
    list = onTop(list, together.map((b) => fit(b, t, tint(b), true)));
    list = onTop(list, mine.filter((b) => b.move !== 'original' && !isMove(b)).map((b) => fit(b, t, tint(b))));
    out.push(...list); done.add(t.id);
  }
  if (recorded) {
    const main = { id: 'main', kind: 'colour', dims: true, strobes: false, lamps: Object.keys(EXTRA) }, mine = on('main');
    out.push(...onTop(mine.filter((b) => b.move === 'original'), all.filter((b) => !isMove(b)).map((b) => fit(b, main, null)))); done.add('main');
  }
  // Movements: the same order, on the rows for position and movement.
  for (const t of tracks.filter((x) => x.kind === 'position' && x.row)) {
    const row = String(t.row), go = `${row}/shape`, still = recorded || quiet, own = on(row).filter(isMove);
    const from = (b, id) => ({ aim: b.position ? [{ id: `${id}/aim`, track: t.id, from: b.from, to: b.to, position: b.position }] : [], go: b.shape === null || b.shape === undefined ? [] : [{ id: `${id}/go`, track: go, from: b.from, to: b.to, shape: b.shape, speed: b.speed ?? 40, size: b.size ?? 40, ...(b.speedTo !== undefined ? { speedTo: b.speedTo } : {}), ...(b.sizeTo !== undefined ? { sizeTo: b.sizeTo } : {}), ...(b.reverse ? { reverse: true } : {}) }] });
    let aim = [], shape = [];
    for (const p of parts) {
      const set = p.own?.[`${row}/move`] ?? (!t.risky && !still && LOOKS[p.look]?.move ? { position: centre, ...LOOKS[p.look].move } : null);
      if (set) { const x = from({ ...set, from: p.from, to: p.to }, `${p.id}/${row}`); aim.push(...x.aim); shape.push(...x.go); }
    }
    const over = (list) => { for (const b of list) { const x = from(b, b.id); if (x.aim.length) aim = onTop(aim, x.aim); shape = [...shape.flatMap((s) => cutBlock(s, [b])), ...x.go]; } };
    const plainAim = on(t.id), plainGo = on(go);
    if (recorded) { aim = [...aim.length ? plainAim.flatMap((b) => cutBlock(b, aim)) : plainAim, ...aim]; shape = [...shape.length ? plainGo.flatMap((b) => cutBlock(b, shape)) : plainGo, ...shape]; }
    if (!t.risky) over(all.filter(isMove));
    if (!recorded) { aim = onTop(aim, plainAim); shape = onTop(shape, plainGo); }
    over(own);
    out.push(...aim, ...shape); for (const id of [t.id, go, row]) done.add(id);
  }
  out.push(...blocks.filter((b) => !done.has(b.track)));
  return out;
}

/** Whether a show does anything at all. */
export const isEmpty = (show) => !show.from && !show.blocks.length && !(show.parts ?? []).some((p) => p.look || Object.keys(p.own ?? {}).length);
/**
 * Hazers, smoke machines, lasers and relays that this show starts, by name. `cues` are the saved switches, with what each of them sets. What
 * SoundSwitch recorded only counts where it was moved to another time or changed. A block that turns something off does not count.
 */
export function starts(show, tracks, cues = []) {
  const risky = new Map(tracks.filter((t) => t.risky || t.kind === 'relay').map((t) => [t.id, t])), off = (b, id = b.track) => { const t = risky.get(id); return t?.kind === 'relay' && (t.wire ? !wireLevel(t.wire, b.value ?? 255, t.ranges) : b.value === 0); }, sets = new Map(cues.map((c) => [c.id, c.sets ?? []])), moved = (b) => b.move === 'original' && Math.abs(b.src.at - b.from) > 1e-6;
  const ids = [
    ...show.blocks.flatMap((b) => (b.cue ? (b.was && b.was.from === b.from && String(b.was.cue) === String(b.cue) ? [] : b.cue).flatMap((c) => sets.get(c) ?? []) : b.move === 'off' || off(b) || (b.move === 'original' && !moved(b)) ? [] : [b.track])),
    ...(show.parts ?? []).flatMap((p) => Object.entries(p.own ?? {}).filter(([k, b]) => b.move !== 'off' && !off(b, k)).map(([k]) => k)),
  ];
  return [...new Set(ids.filter((id) => risky.has(id)).map((id) => trackName(risky.get(id))))];
}
/** What is on by itself, because its relay is on at the value 0. Only a block turns it off. */
export const alwaysOn = (tracks) => tracks.filter((t) => t.kind === 'relay' && t.wire && wireLevel(t.wire, 0, t.ranges) > 0).map(trackName);

// --- Changing blocks -----------------------------------------------------------------------------------------------------------

const room = (b) => (isMove(b) ? 'move' : b.move === 'original' ? 'original' : 'look');
/** Puts blocks into a list and takes away what they cover in the same row. A movement, an effect and what was recorded lie on top of each other. */
export function lay(list, add, without = new Set()) {
  return [...list.filter((b) => !without.has(b.id)).flatMap((b) => cutLay(b, add.filter((n) => n.track === b.track && room(n) === room(b)))), ...add];
}
const cutLay = (b, holes) => { const out = cutBlock(b, holes); return out.length === 1 && out[0] === b ? out : out.map(({ whole, ...x }) => x); };
/** Every `step` beats a block of `size` beats, from `from` to `to`. */
export const fill = (make, from, to, step, size) => { const out = []; for (let b = from; b < to - 1e-6; b += step) out.push(make(b, Math.min(b + size, to))); return out; };
/** The blocks of a stretch, again and again until `to`. Only rows in `rows` change, when given. */
export function repeat(list, from, size, start, to, id, rows = null) {
  const inside = (b) => (!rows || rows.has(b.track)) && b.move !== 'original' && b.from < from + size - 1e-6 && b.to > from + 1e-6, mine = list.filter(inside).map((b) => ({ ...b, from: Math.max(b.from, from), to: Math.min(b.to, from + size) })), others = [];
  for (let at = start; at < to - 1e-6; at += size) if (Math.abs(at - from) > 1e-6) for (const b of mine) { const a = at + b.from - from; if (a < to - 1e-6) others.push({ ...b, id: id(), from: a, to: Math.min(at + b.to - from, to) }); }
  const used = new Set(mine.map((b) => b.track)), hole = [{ from: start, to: from }, { from: from + size, to }].filter((h) => h.to > h.from);
  const kept = list.flatMap((b) => (b.move !== 'original' && (rows ? rows.has(b.track) : used.has(b.track)) ? cutLay(b, hole) : [b]));
  return [...kept, ...others];
}
/**
 * A pattern of 16 beats, written as ordinary blocks: `steps` is [{ on: [16 × true or false], block }]. Steps next to each other become one
 * block. `end` are the steps for the last 16 beats of the part, when they should be different.
 */
export function pattern(steps, end, from, to, id) {
  const out = [];
  for (let at = from; at < to - 1e-6; at += 16) for (const { on, block } of end && at + 16 >= to - 1e-6 && at > from ? end : steps) for (let i = 0; i < 16; i++) {
    if (!on[i] || (i && on[i - 1] && !single(block))) continue;
    let e = i + 1;
    if (!single(block)) while (e < 16 && on[e]) e++;
    if (at + i < to) out.push({ ...block, id: id(), from: at + i, to: Math.min(at + e, to) });
  }
  return out;
}
const single = (b) => b.move === 'pulse';

// --- Changing parts -----------------------------------------------------------------------------------------------------------

/** Moves the border between part `i` and the next one. */
export const moveEdge = (parts, i, beat, min = 1) => { const a = parts[i], b = parts[i + 1]; if (!b) return parts; const at = Math.max(a.from + min, Math.min(Math.floor(b.to - min), beat)); return parts.map((p) => (p === a ? { ...p, to: at } : p === b ? { ...p, from: at } : p)); };
export const splitPart = (parts, id, beat, newId) => parts.flatMap((p) => (p.id === id && beat > p.from + 1e-6 && beat < p.to - 1e-6 ? [{ ...p, to: beat }, { ...p, id: newId, from: beat }] : [p]));
export const joinPart = (parts, id) => { const i = parts.findIndex((p) => p.id === id), next = parts[i + 1]; return i < 0 || !next ? parts : parts.flatMap((p) => (p === next ? [] : p.id === id ? [{ ...p, to: next.to }] : [p])); };
/**
 * The show after its tempo was changed: with twice or half as many beats in the song, everything stays at the same time. A small correction
 * keeps the beats. `was` and `now` are { bpm, first, ms }.
 */
export function retime(show, was, now) {
  const last = lastBeat(now), by = [0.5, 2].find((x) => Math.abs(now.bpm / was.bpm / x - 1) < 0.01) ?? 1, scaled = (b) => ({ ...b, from: b.from * by, to: b.to * by });
  const parts = (show.parts ?? []).map((p) => ({ ...p, from: Math.round(p.from * by), to: Math.round(p.to * by) })).filter((p) => p.to > p.from);
  return { ...show, ...(show.parts ? { parts: fitParts(parts, last) } : {}), blocks: by === 1 ? show.blocks : show.blocks.map(scaled) };
}
/** Where a song ends, in beats. */
export const lastBeat = (song) => Math.max(0, (song.ms - song.first) * song.bpm / 60000);
/** Parts cover the song from the first beat to the last, whatever its length is. */
export function fitParts(parts, last) {
  const out = parts.filter((p) => p.from < last - 1e-6).map((p) => ({ ...p, to: Math.min(p.to, last) }));
  if (out.length) { out[0].from = 0; out.at(-1).to = last; }
  return out;
}

// Shows that SoundSwitch made, on the same timeline as our own. `show` is what readScript gives.
//
// In such a show most of it is in the Main row. A light follows Main, except where its own row (or that of its group) is active or has
// colours. The app cuts the original into parts: { track, from, to, move: 'original', src: { track, at }, level, swap }. `src` says where in the
// original it comes from, so a part can be moved, copied, cut and recoloured without the app having to understand its pattern.
// Positions, movements and saved switches become ordinary blocks. Only what was changed is written anew.
// The window uses this file too.
import { compareGuids } from '../../poc/vendor/ss-designer/io.ts';
import { argb, beatClock, commonTracks, cutColours, cutKeys, cutStrobes, EXTRA, INTENSITY, isEvent, isLook, levelAt, lightKeys, mix, shapeOf, tracksOf } from './timeline.js';

export { levelAt };

const [MAIN] = commonTracks([], { main: true });
const PART = 32; // beats: 8 bars

const keysOf = (r) => r.lanes.find((l) => l.attr === INTENSITY)?.keys ?? [];
const allRows = (show) => show.venues.flatMap((v) => v.rows);
const rowOf = (show, venue, id) => (id === 'main' ? show.main : show.venues.find((v) => v.guid === venue)?.rows.find((r) => String(r.id) === id));

/** Time and length of a show. Shows with several tempos cannot be put on a timeline of equal beats, so they are refused. */
export function timing(show) {
  if (show.tempo.length !== 1) throw new Error(show.tempo.length ? 'The tempo changes inside this show. The app cannot show it yet. It stays as it is' : 'This show has no tempo, so the app cannot show it. It stays as it is');
  const [{ t: first, bpm }] = show.tempo, end = Math.max(0, ...[show.main, ...allRows(show)].flatMap((r) => [keysOf(r).at(-1)?.t ?? 0, r.colours?.at(-1)?.end ?? 0, r.active?.at(-1)?.end ?? 0]));
  return { first, bpm, end, clock: beatClock(show.tempo), beat: (t) => Math.max(0, (t - first) * bpm / 60000), last: Math.floor((end - first) * bpm / 60000 * 2) / 2 };
}

const cutSpans = (list, a, z) => (list ?? []).filter((s) => s.end > a && s.start < z).map((s) => ({ ...s, start: Math.max(s.start, a), end: Math.min(s.end, z) }));
/** The same, with black where there is no colour. */
const coloursOrBlack = (list, a, z) => { const have = cutColours(list, a, z); return [...have, ...without([[a, z]], union(have.map((c) => [c.start, c.end]))).map(([start, end]) => ({ start, end, from: 0xff000000, fromExtra: 0, to: 0xff000000, toExtra: 0 }))].sort((x, y) => x.start - y.start); };
const shift = (list, d) => (d ? list.map((x) => ({ ...x, ...('t' in x ? { t: x.t + d } : { start: x.start + d, end: x.end + d }) })) : list);
const union = (spans) => { const out = []; for (const [a, z] of spans.filter(([a, z]) => z > a).sort((x, y) => x[0] - y[0])) if (out.length && a <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], z); else out.push([a, z]); return out; };
/** What is left of `spans` without `holes`. */
function without(spans, holes) {
  let out = spans;
  for (const [a, z] of holes) out = out.flatMap(([x, y]) => (z <= x || a >= y ? [[x, y]] : [[x, a], [z, y]].filter(([p, q]) => q > p)));
  return out;
}

export const colourKey = (c, extra) => `${c.toString(16)}/${extra.toString(16)}`;
/** The colours in a part, without black. */
function coloursIn(colours) {
  const seen = new Map();
  for (const c of colours) for (const [v, x] of [[c.from, c.fromExtra], [c.to, c.toExtra]]) if ((v & 0xffffff) || x) seen.set(colourKey(v, x), { colour: v, extra: x });
  return [...seen].map(([key, c]) => ({ key, ...c }));
}

/** The colours an original part is made of, before any exchange. */
export const originalColours = (show, venue, block) => { const { clock, end, last } = timing(show), from = clock(block.src.at), to = block.src.at + block.to - block.from >= last ? end : clock(block.src.at + block.to - block.from); return coloursIn((rowOf(show, venue, block.src.track)?.colours ?? []).filter((c) => c.end > from && c.start < to)); };

/** Dark from `a` to `z`. With one point only, it would get brighter all the way to the next one. */
const darkKeys = (a, z) => (z - a > 1 ? [{ t: a, level: 0 }, { t: z - 1, level: 0 }] : [{ t: a, level: 0 }]);
/** What a block does, in song time: points, colours, where the light leaves Main, and strobe. */
export function contentOf(show, venue, block, track) {
  const { clock, end, last } = timing(show), a = clock(block.from), z = block.to >= last ? end : clock(block.to), whole = [{ start: a, end: z }];
  if (block.move === 'off') return { a, z, keys: darkKeys(a, z), active: whole, colours: [], strobes: [] };
  if (block.move !== 'original') { const own = lightKeys([block], clock, end, track); return { a, z, keys: cutKeys(own.keys, a, z), active: whole, colours: cutColours(own.colours, a, z), strobes: cutStrobes(own.strobes, a, z) }; }
  const r = rowOf(show, venue, block.src.track), d = a - clock(block.src.at), from = a - d, to = Math.min(z - d, end), scale = (block.level ?? 100) / 100;
  if (!r) throw new Error('A part of the original show was not found any more');
  const swap = (c, x) => { const name = block.swap?.[colourKey(c, x)]; return name ? (EXTRA[name] ? [0, EXTRA[name]] : [(0xff000000 | argb(name)) >>> 0, 0]) : [c, x]; };
  return {
    a, z, keys: shift(cutKeys(keysOf(r), from, to), d).map((k) => (scale === 1 ? k : { ...k, level: Math.round(k.level * scale) })),
    active: block.src.track === 'main' ? whole : shift(cutSpans(r.active, from, to), d),
    // Exchanged before cutting, so that a fade that is cut goes to the new colour too.
    colours: shift(cutColours((r.colours ?? []).filter((c) => c.end > from && c.start < to).map((c) => { const [f, fx] = swap(c.from, c.fromExtra), [t, tx] = swap(c.to, c.toExtra); return { ...c, from: f, fromExtra: fx, to: t, toExtra: tx }; }), from, to), d),
    strobes: shift(cutStrobes(r.strobes, from, to), d),
  };
}

/** The rows of the timeline for an opened show: everything that has a row in it. */
export const editable = (lights, show, venue) => { const rows = new Set(show.venues.find((v) => v.guid === venue)?.rows.map((r) => r.id)), own = tracksOf(lights).filter((t) => rows.has(t.row)); return [...commonTracks(own, { main: true, cues: true }), ...own]; };
/** Those a block may be on: the ones it was opened with, and every switch and value. `from` is what the show says about its original. */
export const usable = (tracks, from) => tracks.filter((t) => from.tracks.includes(t.id) || ['relay', 'value'].includes(t.kind));

/** The original as blocks. A light only gets blocks where it does not follow Main. */
export function partsOf(show, venue, tracks) {
  return [...lookParts(show, venue, tracks.filter((t) => isLook(t) && t.id !== 'main')), ...tracks.flatMap((t) => extraParts(show, venue, t).map((p) => p.block))];
}
function lookParts(show, venue, tracks) {
  const { clock, end, beat, last } = timing(show), out = [], lit = (keys, a, z) => cutKeys(keys, a, z).some((k) => k.level > 0), main = keysOf(show.main);
  const add = (track, from, to) => { if (to - from > 0.01) out.push({ id: `${track}@${Math.round(from * 100) / 100}`, track, from, to, move: 'original', src: { track, at: from } }); };
  for (let from = 0; from < last; from += PART) {
    const to = Math.min(from + PART, last), a = from ? clock(from) : 0, z = to >= last ? end : clock(to);
    if (lit(main, a, z)) add('main', from, to);
    for (const t of tracks) {
      const r = rowOf(show, venue, t.id);
      if (!r) continue;
      for (const [x, y] of union([...cutSpans(r.active, a, z), ...cutColours(r.colours, a, z)].map((s) => [s.start, s.end]))) {
        const own = cutSpans(r.active, x, y).length > 0;
        if (own ? lit(keysOf(r), x, y) || lit(main, x, y) : true) add(t.id, x <= a ? from : beat(x), y >= z ? to : beat(y));
      }
    }
  }
  return out;
}
const isExtra = (t) => ['position', 'shape', 'cue'].includes(t.kind);
/** Positions, movements and saved switches of one row as blocks, each with the exact times it has in the file. */
function extraParts(show, venue, t) {
  if (!isExtra(t)) return [];
  const { beat, last, end } = timing(show), r = t.kind === 'cue' ? null : rowOf(show, venue, t.id.split('/')[0]), out = [];
  const add = (a, z, more) => { const from = Math.min(beat(a), last), to = z >= end ? last : beat(z); if (to - from > 0.01) out.push({ a, z, block: { id: `${t.id}@${Math.round(a)}`, track: t.id, from, to, ...more } }); };
  if (isEvent(t)) {
    const list = t.kind === 'cue' ? show.cues : r?.positions?.at ?? [], names = new Map((t.kind === 'cue' ? show.cuePresets : r?.positions?.presets ?? []).map((p) => [p.index, p.guid])), times = [...new Set(list.map((x) => x.t))].sort((a, b) => a - b);
    times.forEach((at, i) => {
      const ids = list.filter((x) => x.t === at).map((x) => names.get(x.index)), from = beat(at), to = Math.min(from + 0.5, last, i + 1 < times.length ? beat(times[i + 1]) : last);
      if (to - from > 0.01 && ids.every(Boolean)) out.push({ a: at, z: at, block: { id: `${t.id}@${at}`, track: t.id, from, to, ...(t.kind === 'cue' ? { cue: ids, was: { from, cue: ids } } : { position: ids.at(-1) }) } });
    });
  } else if (t.kind === 'position') {
    const at = r?.positions?.at ?? [], names = new Map((r?.positions?.presets ?? []).map((p) => [p.index, p.guid]));
    for (const s of r?.positionSpans ?? []) {
      const cuts = [...new Set([s.start, ...at.map((p) => p.t).filter((x) => x > s.start && x < s.end)])].sort((a, b) => a - b);
      cuts.forEach((a, i) => { const id = names.get(at.filter((p) => p.t <= a).at(-1)?.index); if (id) add(a, cuts[i + 1] ?? s.end, { position: id }); });
    }
  } else {
    let done = 0;
    const whole = (x) => Math.round(x * 1000) / 10;
    for (const s of [...(r?.shapes ?? [])].sort((a, b) => a.start - b.start)) {
      if (s.start < done) continue;
      const [speed, speedTo, size, sizeTo] = s.params.map(whole), n = out.length;
      add(s.start, s.end, { shape: s.kind, speed, speedTo, size, sizeTo, reverse: !!s.flag });
      if (out.length > n) { out.at(-1).shape = s; done = s.end; }
    }
  }
  return out;
}
const extraMark = (b, event) => JSON.stringify([b.from, event ? 0 : b.to, b.position, b.cue, b.shape, b.speed, b.speedTo, b.size, b.sizeTo, !!b.reverse]);

/** The number of a position or saved switch in this show. New ones are added to `list`. `order` are all of them in the light setup. */
function numbers(list, order = []) {
  const by = new Map(list.map((p) => [p.guid, p.index])), taken = new Set(by.values());
  let grown = false;
  return {
    of(guid) { if (!by.has(guid)) { const n = order.indexOf(guid), index = n >= 0 && !taken.has(n) ? n : Math.max(-1, ...taken) + 1; by.set(guid, index); taken.add(index); grown = true; } return by.get(guid); },
    list: () => (grown ? [...by].map(([guid, index]) => ({ guid, index })).sort((a, b) => compareGuids(a.guid, b.guid)) : list),
  };
}
const inTime = (list) => list.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (a.t ?? a.start) - (b.t ?? b.start) || i - j).map(([x]) => x);
/** Puts { t, id } into the show, `id` being a saved switch. Those at the times in `gone` are taken out. */
export function putCues(show, added, order, gone = new Set()) {
  const n = numbers(show.cuePresets, order), cues = inTime([...show.cues.filter((c) => !gone.has(c.t)), ...added.map((c) => ({ t: c.t, index: n.of(c.id) }))]);
  return { ...show, cues, cuePresets: n.list() };
}

/** Writes changed positions, movements and saved switches. Those that were not changed keep their exact times. */
function applyExtras(show, source, venue, tracks, blocks, start, stop, order) {
  const presets = numbers(source.main.positions?.presets ?? [], order?.positions);
  for (const t of tracks.filter(isExtra)) {
    const was = extraParts(source, venue, t), now = blocks.filter((b) => b.track === t.id), event = isEvent(t), old = new Map(was.map((p) => [extraMark(p.block, event), p])), next = new Set(now.map((b) => extraMark(b, event)));
    const gone = was.filter((p) => !next.has(extraMark(p.block, event))), fresh = now.filter((b) => !old.has(extraMark(b, event)));
    if (!gone.length && !fresh.length) continue;
    if (t.kind === 'cue') { show = putCues(show, fresh.flatMap((b) => b.cue.map((id) => ({ t: start(b), id }))), order?.cues, new Set(gone.map((p) => p.a))); continue; }
    const id = t.id.split('/')[0], change = (r) => {
      if (t.kind === 'shape') { const out = new Set(gone.map((p) => p.shape)); return { ...r, shapes: inTime([...(r.shapes ?? []).filter((s) => !out.has(s)), ...fresh.map((b) => shapeOf(b, start(b), stop(b)))]) }; }
      const positions = r.positions ?? { presets: source.main.positions?.presets ?? [], at: [] };
      if (event) { const out = new Set(gone.map((p) => p.a)); return { ...r, positions: { ...positions, at: inTime([...positions.at.filter((p) => !out.has(p.t)), ...fresh.map((b) => ({ t: start(b), index: presets.of(b.position) }))]) } }; }
      // A light has positions of its own only inside these stretches, so the whole row is written from its blocks.
      const list = now.map((b) => { const p = old.get(extraMark(b, event)); return { a: p?.a ?? start(b), z: p?.z ?? stop(b), index: presets.of(b.position) }; }).sort((a, b) => a.a - b.a);
      return { ...r, positions: { ...positions, at: list.map((x) => ({ t: x.a, index: x.index })) }, positionSpans: union(list.map((x) => [x.a, x.z])).map(([a, z]) => ({ start: a, end: z })) };
    };
    show = id === 'main' ? { ...show, main: change(show.main) } : { ...show, venues: show.venues.map((v) => (v.guid === venue ? { ...v, rows: v.rows.map((r) => (String(r.id) === id ? change(r) : r)) } : v)) };
  }
  if (presets.list() === (source.main.positions?.presets ?? [])) return show;
  const all = (r) => (r.positions ? { ...r, positions: { ...r.positions, presets: presets.list() } } : r);
  return { ...show, main: all(show.main), venues: show.venues.map((v) => ({ ...v, rows: v.rows.map(all) })) };
}

const mark = (b) => JSON.stringify([b.track, b.from, b.to, b.move, b.src?.track, b.src?.at, b.level ?? 100, Object.entries(b.swap ?? {}).sort(), b.move === 'original' ? 0 : [b.every, b.colours, b.blend, b.strobe, b.low, b.whole]]);
/** A piece of the original that is where it always was. Cutting it off from the rest changes nothing. */
const still = (b) => b.move === 'original' && b.src.track === b.track && Math.abs(b.src.at - b.from) < 1e-6 && (b.level ?? 100) === 100 && !Object.keys(b.swap ?? {}).length;

/** One layer of a row: the old list outside `regions`, the new pieces inside. */
function layer(list, regions, pieces, cut) {
  const kept = without([[0, Infinity]], regions).flatMap(([a, z]) => { const l = cut(list ?? [], a, z); return a === 0 && cut === cutKeys ? l.filter((k) => k.t || list[0]?.t === 0) : l; });
  return [...kept, ...pieces].map((x, i) => [x, i]).sort(([x, i], [y, j]) => (x.t ?? x.start) - (y.t ?? y.start) || i - j).map(([x]) => x);
}
const setKeys = (r, keys, zero) => { const at = r.lanes.findIndex((l) => l.attr === INTENSITY); return r.lanes.map((l, i) => (i === at ? { ...l, ...(zero ? { fallback: 0 } : {}), keys } : l)); };

function rewrite(r, regions, contents) {
  const dark = without(regions, contents.map((c) => [c.a, c.z])).flatMap(([a, z]) => darkKeys(a, z));
  const all = (n) => contents.flatMap((c) => c[n]);
  return {
    ...r, lanes: setKeys(r, layer(keysOf(r), regions, [...dark, ...all('keys')], cutKeys), regions[0][0] === 0),
    active: r === null || r.active === null ? r.active : layer(r.active, regions, all('active'), cutSpans),
    colours: layer(r.colours, regions, all('colours'), cutColours), strobes: r.strobes === null && !all('strobes').length ? null : layer(r.strobes, regions, all('strobes'), cutStrobes),
  };
}

/**
 * The show with the blocks as they are now. Gives back the same object when nothing was changed. Hazers, lasers, lights the app does not
 * understand and other venues keep doing what they did where they followed Main and Main is changed: only a block of their own changes them.
 * `order` has the positions and saved switches of the light setup, for those that the show does not know yet.
 */
export function applyBlocks(show, venue, tracks, blocks, order) {
  const { clock, end, last } = timing(show), rows = tracks.filter((t) => isLook(t) && t.id !== 'main'), all = [MAIN, ...rows], before = lookParts(show, venue, rows);
  const start = (b) => (b.from <= 0 ? 0 : clock(b.from)), stop = (b) => (b.to >= last ? end : clock(b.to));
  const changed = new Map(all.flatMap((t) => {
    const was = before.filter((b) => b.track === t.id), now = blocks.filter((b) => b.track === t.id), old = new Set(was.map(mark)), next = new Set(now.map(mark)), sorted = [...now].sort((a, b) => a.from - b.from);
    if (sorted.some((b, i) => !(b.from >= 0 && b.to > b.from) || (i && b.from < sorted[i - 1].to - 1e-6))) throw new Error(`${t.name}: two blocks are on top of each other`);
    const fresh = now.filter((b) => !old.has(mark(b)) && !still(b)), regions = without(union([...was.filter((b) => !next.has(mark(b))), ...fresh].map((b) => [start(b), stop(b)])), now.filter(still).map((b) => [start(b), stop(b)]));
    if (!regions.length) return [];
    const contents = fresh.map((b) => contentOf(show, venue, b, t));
    // Where a hazer or laser had a block and has none any more, it is off. Otherwise it would follow Main there.
    if (t.risky) contents.push(...without(regions, contents.map((c) => [c.a, c.z])).map(([a, z]) => ({ a, z, keys: darkKeys(a, z), active: [{ start: a, end: z }], colours: [], strobes: [] })));
    return [[t.id, { regions, contents }]];
  }));
  const extras = (s) => applyExtras(s, show, venue, tracks, blocks, start, stop, order);
  if (!changed.size) return extras(show);
  const main = changed.get('main'), mine = new Set(rows.filter((t) => !t.risky).map((t) => t.id));
  const venues = show.venues.map((v) => {
    const byId = new Map(v.rows.map((r) => [r.id, r])), groups = new Set(v.rows.map((r) => r.owner));
    return { ...v, rows: v.rows.map((old) => {
      const edit = v.guid === venue && changed.get(String(old.id)), r = edit ? rewrite(old, edit.regions, edit.contents) : old;
      if (!main || groups.has(r.id) || (v.guid === venue && mine.has(String(r.id)))) return r;
      const chain = [];
      for (let x = r; x && !chain.includes(x); x = byId.get(x.owner)) chain.push(x);
      const free = (name) => without(main.regions, chain.flatMap((x) => (x[name] ?? []).map((s) => [s.start, s.end])));
      const levels = free('active'), hues = free('colours'), strobes = show.main.strobes?.length ? free('strobes') : [], m = show.main;
      return {
        ...r, ...(levels.length ? { lanes: setKeys(r, layer(keysOf(r), levels, levels.flatMap(([a, z]) => cutKeys(keysOf(m), a, z)), cutKeys)), active: layer(r.active, levels, levels.map(([a, z]) => ({ start: a, end: z })), cutSpans) } : {}),
        ...(hues.length ? { colours: layer(r.colours, hues, hues.flatMap(([a, z]) => coloursOrBlack(m.colours, a, z)), cutColours) } : {}),
        ...(strobes.length ? { strobes: layer(r.strobes, strobes, strobes.flatMap(([a, z]) => cutStrobes(m.strobes, a, z)), cutStrobes) } : {}),
      };
    }) };
  });
  return extras({ ...show, venues, main: main ? rewrite(show.main, main.regions, main.contents) : show.main });
}

const share = (s, t) => (t - s.start) / (s.end - s.start || 1);
/** The colour at a moment, or black. */
export const colourAt = (colours, t) => { const c = colours.find((s) => s.start <= t && t < s.end); return { colour: c ? mix(c.from, c.to, share(c, t)) : 0, extra: c ? mix(c.fromExtra, c.toExtra, share(c, t)) : 0 }; };

/** What a light really does at a moment: its own row first, then its group, then Main. */
export function lookAt(show, venue, id, t) {
  const rows = id === 'main' ? [] : (show.venues.find((v) => v.guid === venue)?.rows ?? []), chain = [];
  for (let r = rows.find((x) => String(x.id) === id); r && !chain.includes(r); r = rows.find((x) => x.id === r.owner)) chain.push(r);
  const inside = (list) => list?.find((s) => s.start <= t && t < s.end), level = levelAt(keysOf(chain.find((r) => inside(r.active)) ?? show.main), t);
  return { level, ...colourAt([...chain, show.main].map((r) => inside(r.colours)).filter(Boolean), t) };
}

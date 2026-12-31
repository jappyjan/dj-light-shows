// What has to change along with a change in the project, whichever screen it was made on. Undo and redo go through here too.
import { isEmpty, isMove } from './looks.js';
import { DOES } from './lights.js';
import { fitStages, onStage } from './stage.js';
import { commonTracks, tracksOf } from './timeline.js';
import { cutOff, fitWired } from './wired.js';

/**
 * The project after a change, as { doc, lost, cut }. Blocks and own settings whose light or channel is gone go with it (`lost` says how many, `cut` what is not connected any more to a channel that is still there), and
 * every light, and everything that is connected to a relay, has a place on every stage. `saved` is what is in the location. A show that is there but not in the project any more goes into
 * `removed`, or into `back` when SoundSwitch made it: then its first version is written again.
 */
export function follow(doc, before, saved) {
  let next = doc, lost = 0;
  if (doc.lights !== before.lights || doc.wired !== before.wired) {
    const wired = fitWired(doc.wired, doc.lights);
    if (wired !== doc.wired) next = { ...next, wired };
    const there = Object.fromEntries(Object.entries(doc.devices ?? {}).filter(([id]) => doc.lights.some((l) => String(l.id) === id)));
    if (Object.keys(there).length !== Object.keys(doc.devices ?? {}).length) {
      // A copy of a copy that is gone, and was never saved, is one of what that was a copy of.
      const lasts = (id) => [...doc.lights, ...(saved?.lights ?? [])].some((l) => l.id === id), first = (id) => { for (let n = 0; id !== undefined && !lasts(id) && n < 100; n++) id = doc.devices[id]?.like; return id; };
      next = { ...next, devices: Object.fromEntries(Object.entries(there).map(([id, d]) => { if (d.like === undefined || lasts(d.like)) return [id, d]; const { like, ...rest } = d, to = first(like); return [id, to === undefined ? d : { ...rest, like: to }]; })) };
    }
    const own = tracksOf(doc.lights), usable = new Set([...commonTracks(own, { main: true, cues: true }), ...own].map((t) => t.id).concat('all', 'main')), movers = new Set(own.filter((t) => t.kind === 'position').map((t) => String(t.row))), known = (k) => usable.has(k) || (k.endsWith('/move') && usable.has(`${k.slice(0, -5)}/shape`));
    const shows = doc.shows.map((s) => {
      const blocks = s.blocks.filter((b) => usable.has(b.track) || (isMove(b) && movers.has(b.track))), parts = s.parts?.map((p) => (Object.keys(p.own ?? {}).every(known) ? p : { ...p, own: Object.fromEntries(Object.entries(p.own).filter(([k]) => known(k))) }));
      lost += s.blocks.length - blocks.length;
      return blocks.length === s.blocks.length && (!parts || parts.every((p, i) => p === s.parts[i])) ? s : { ...s, blocks, ...(parts ? { parts } : {}) };
    });
    const same = shows.every((s, i) => s === doc.shows[i]), stages = doc.stages.length ? fitStages(doc.stages, onStage(doc.lights, wired)) : doc.stages;
    // When nothing goes along it stays the same object: that is how the window knows that a change was undone completely.
    if (!same || stages !== doc.stages) next = { ...next, stages, shows: same ? doc.shows : shows };
  }
  // Every time, not only when the shows change: undo goes back to a project that was not saved then and does not know what is there now.
  if (saved) {
    // A light that is in the location keeps its number, also after it was undone here. Another one must not get it.
    if ((saved.nextId ?? 0) > (doc.nextId ?? 0)) next = { ...next, nextId: saved.nextId };
    const now = new Set(doc.shows.filter((s) => !isEmpty(s)).map((s) => s.song)), removed = next.removed ?? [], back = next.back ?? [], gone = saved.shows.filter((s) => s.song && !isEmpty(s) && !now.has(s.song) && !removed.includes(s.song));
    const ours = gone.filter((s) => !s.from).map((s) => s.song), theirs = gone.filter((s) => s.from && !back.some((f) => f.guid === s.from.guid)).map((s) => s.from);
    if (ours.length) next = { ...next, removed: [...removed, ...ours] };
    if (theirs.length) next = { ...next, back: [...back, ...theirs] };
  }
  return { doc: next, lost, cut: next.wired === doc.wired ? [] : cutOff(doc.wired, next.wired, doc.lights) };
}

/** Everything that is said about channels ("row/at") under the keys that `to` gives, or null for one that is gone. A block of that is on "gone" then. */
export function moveKeys(doc, to) {
  const keys = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [to(k), v]).filter(([k]) => k !== null));
  return {
    ...doc, ...(doc.wired ? { wired: keys(doc.wired) } : {}), stages: doc.stages.map((s) => ({ ...s, places: keys(s.places) })),
    shows: doc.shows.map((s) => ({ ...s, blocks: s.blocks.map((b) => { const track = to(b.track) ?? 'gone'; return track === b.track ? b : { ...b, track }; }), ...(s.parts ? { parts: s.parts.map((p) => (p.own ? { ...p, own: keys(p.own) } : p)) } : {}) })),
  };
}
/**
 * Takes a channel out of a light with one part. Those behind it move up, and what is connected to them, their places and their blocks go along. With `types` (see explain() in picture.js) they
 * say which one SoundSwitch's switches know them by, because their place does not tell that any more.
 */
export function dropChannel(doc, id, at, types = {}) {
  const light = doc.lights.find((l) => l.id === id), { row } = light.parts[0], less = (n) => (n > at ? n - 1 : n), own = new Set(light.parts[0].channels.map((x) => x.type)), known = (x) => types[`${row}/${x.at}`], type = (x) => x.type ?? (own.has(known(x)) ? undefined : known(x)), to = (k) => { const m = new RegExp(`^${row}/(\\d+)$`).exec(k), n = m && Number(m[1]); return !m ? k : n === at ? null : `${row}/${less(n)}`; };
  return { ...moveKeys(doc, to), lights: doc.lights.map((l) => (l === light ? { ...l, size: l.size - 1, parts: [{ ...l.parts[0], channels: l.parts[0].channels.filter((x) => x.at !== at).map((x) => ({ ...x, ...(type(x) && !DOES[x.does] ? { type: type(x) } : {}), at: less(x.at), ...(x.fine === undefined ? {} : { fine: less(x.fine) }) })) }] } : l)) };
}
/** The same lights with the types that their channels have now, for going back to them after a save. `types` is from explain() in picture.js. */
export const marked = (lights, types) => lights.map((l) => ({ ...l, parts: l.parts.map((p) => ({ ...p, channels: p.channels.map((c) => (DOES[c.does] || c.type || !types[`${p.row}/${c.at}`] ? c : { ...c, type: types[`${p.row}/${c.at}`] })) })) }));
/** The lights as they are saved. The types are in SoundSwitch's own file then, so the marks of dropChannel() are not needed any more. */
export const unmarked = (lights) => lights.map((l) => (l.parts.some((p) => p.channels.some((c) => 'type' in c)) ? { ...l, parts: l.parts.map((p) => ({ ...p, channels: p.channels.map(({ type, ...c }) => c) })) } : l));

/**
 * Whether what was done before a save can still be undone after it. It cannot when the save took something out of the project that undo does
 * not know how to put back: a show, a light, or a SoundSwitch show that one of ours took the place of (`replaced`).
 */
export const canUndo = (doc, saved, replaced = []) => !doc.removed?.length && !doc.back?.length && !(saved?.lights ?? []).some((l) => !doc.lights.some((x) => x.id === l.id)) && replaced.every((g) => saved?.shows.some((s) => s.song === g));

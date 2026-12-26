// What has to change along with a change in the project, whichever screen it was made on. Undo and redo go through here too.
import { isEmpty } from './looks.js';
import { fitStages } from './stage.js';
import { commonTracks, tracksOf } from './timeline.js';

/**
 * The project after a change, as { doc, lost }. Blocks and own settings whose light or channel is gone go with it (`lost` says how many), and
 * every light has a place on every stage. `saved` is what is in the location. A show that is there but not in the project any more goes into
 * `removed`, or into `back` when SoundSwitch made it: then its first version is written again.
 */
export function follow(doc, before, saved) {
  let next = doc, lost = 0;
  if (doc.lights !== before.lights) {
    const own = tracksOf(doc.lights), usable = new Set([...commonTracks(own, { main: true, cues: true }), ...own].map((t) => t.id).concat('all', 'main', own.map((t) => String(t.row)))), known = (k) => usable.has(k) || (k.endsWith('/move') && usable.has(`${k.slice(0, -5)}/shape`));
    const shows = doc.shows.map((s) => {
      const blocks = s.blocks.filter((b) => usable.has(b.track)), parts = s.parts?.map((p) => (Object.keys(p.own ?? {}).every(known) ? p : { ...p, own: Object.fromEntries(Object.entries(p.own).filter(([k]) => known(k))) }));
      lost += s.blocks.length - blocks.length;
      return blocks.length === s.blocks.length && (!parts || parts.every((p, i) => p === s.parts[i])) ? s : { ...s, blocks, ...(parts ? { parts } : {}) };
    });
    next = { ...next, shows: shows.every((s, i) => s === doc.shows[i]) ? doc.shows : shows, ...(doc.stages.length ? { stages: fitStages(doc.stages, doc.lights) } : {}) };
  }
  if (doc.shows !== before.shows && saved) {
    const now = new Set(doc.shows.map((s) => s.song)), removed = next.removed ?? [], back = next.back ?? [], gone = saved.shows.filter((s) => s.song && !isEmpty(s) && !now.has(s.song) && !removed.includes(s.song));
    const ours = gone.filter((s) => !s.from).map((s) => s.song), theirs = gone.filter((s) => s.from && !back.some((f) => f.guid === s.from.guid)).map((s) => s.from);
    if (ours.length) next = { ...next, removed: [...removed, ...ours] };
    if (theirs.length) next = { ...next, back: [...back, ...theirs] };
  }
  return { doc: next, lost };
}

/**
 * Whether what was done before a save can still be undone after it. It cannot when the save took something out of the project that undo does
 * not know how to put back: a show, a light, or a SoundSwitch show that one of ours took the place of (`replaced`).
 */
export const canUndo = (doc, saved, replaced = []) => !doc.removed?.length && !doc.back?.length && !(saved?.lights ?? []).some((l) => !doc.lights.some((x) => x.id === l.id)) && replaced.every((g) => saved?.shows.some((s) => s.song === g));

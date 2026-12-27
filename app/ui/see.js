// What the lights do in a show, for the picture of the stage. It comes from the very data that would be saved.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dmxAt, meaning } from '../core/dmx.js';
import { api } from './api.js';

const NOTHING = { devices: {}, means: {}, names: {}, makers: {} };
/** Which devices the lights are and what their values mean, the same for every screen. See explain() in core/devices.js. */
export function useKnown(doc) {
  const [known, setKnown] = useState(NOTHING), turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    if (!doc?.lights.length) { setKnown(NOTHING); return; }
    // While a light is changed it can be wrong for a moment. What was known counts until it is right again.
    api.known({ id: doc.id, name: doc.name, lights: doc.lights, devices: doc.devices }).then((k) => { if (mine === turn.current) setKnown(k); }, () => {});
  }, [doc?.id, doc?.base, doc?.lights, doc?.devices]);
  return known;
}

/** Gives { picture, at(ms), wrong }. `at` is a Map from row to what that part of a light does. Worked out again shortly after every change. */
export function useSeen(doc, known, show, song) {
  const [seen, setSeen] = useState(null), [wrong, setWrong] = useState(null), values = useRef(new Uint8Array(512)), turn = useRef(0), busy = useRef(false), next = useRef(null), none = useRef(0);
  // While one is worked out, only the newest of the others waits.
  const run = useCallback(async (go) => {
    if (busy.current) { next.current = go; return; }
    busy.current = true;
    try { await go(); } finally { busy.current = false; }
    const more = next.current;
    next.current = null;
    if (more) run(more);
  }, []);
  useEffect(() => {
    const mine = ++turn.current;
    if (!show || !song || !doc.lights.length) { none.current = mine; setSeen(null); return; }
    const id = setTimeout(() => run(async () => {
      if (mine !== turn.current) return;
      try {
        const r = await api.preview({ id: doc.id, name: doc.name, lights: doc.lights, devices: doc.devices, positions: doc.positions, songs: [song], shows: [] }, show);
        // While something is dragged there is always a newer one. The picture goes along anyway.
        if (mine > none.current) { setSeen({ ...r, lights: doc.lights }); setWrong(null); }
      } catch (e) { if (mine === turn.current) setWrong(e.message); }
    }), seen ? 90 : 0);
    return () => clearTimeout(id);
  }, [doc.id, doc.name, doc.lights, doc.devices, doc.positions, show, song?.guid, song?.first, song?.bpm, song?.ms]);
  const at = useCallback((ms) => (seen ? meaning(dmxAt(seen.picture, seen.lights, seen.ranges, ms, values.current), seen.lights, known.means) : null), [seen, known]);
  return { picture: seen?.picture ?? null, at, wrong };
}

const TRY = { guid: '00000000-0000-4000-8000-000000000000', title: 'Try', artist: '', bpm: 120, first: 1, ms: 32001 };
/** A look that is only tried out, going round and round. */
export function useTry(doc, known, look) {
  const [show, setShow] = useState(null);
  useEffect(() => { setShow(look && { id: 'try', name: 'Try', song: TRY.guid, blocks: [], parts: [{ id: 'try', name: 'Try', from: 0, to: 64, look, own: {} }] }); }, [look]);
  const { at } = useSeen(doc, known, show, look ? TRY : null);
  return useCallback(() => (look ? at(performance.now() % 32000) : null), [at, look]);
}

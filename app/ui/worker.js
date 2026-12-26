// Listens to a song beside the window: tempo, first beat and parts.
import { findBeat } from '../core/beats.js';
import { findParts } from '../core/structure.js';

self.onmessage = ({ data: { id, samples, rate, known } }) => {
  try {
    const beat = known ?? findBeat(samples, rate), found = findParts(samples, rate, beat ?? { bpm: 120, first: 1 });
    postMessage({ id, beat: beat && { bpm: beat.bpm, first: beat.first }, ...found });
  } catch (e) { postMessage({ id, wrong: e.message }); }
};

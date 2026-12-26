import { fitParts } from '../core/looks.js';
import { newId } from './parts.jsx';

/** The parts that were found, or even pieces where there is nothing to listen to. */
export function partsFrom(found, last) {
  const list = found?.parts.length ? found.parts : Array.from({ length: Math.max(1, Math.ceil(last / 32)) }, (_, i) => ({ name: `Part ${i + 1}`, from: i * 32, to: (i + 1) * 32 }));
  return fitParts(list.map(({ name, from, to }) => ({ id: newId(), name, from, to, look: null, own: {} })), last);
}

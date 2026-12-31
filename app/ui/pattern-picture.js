// Turns a picture that somebody chose into a pattern for a beam: white where the light goes through, clear where it does not, in a circle.
const SIZE = 200, MOST = 20_000_000;
const NO = 'This file is not a picture that can be used. Try a PNG, JPG or SVG';

const read = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('This file cannot be read')); r.readAsDataURL(file); });
const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const inside = (i) => { const x = i % SIZE - SIZE / 2 + 0.5, y = Math.floor(i / SIZE) - SIZE / 2 + 0.5; return Math.hypot(x, y) <= SIZE / 2; };
/** Goes through the pixels and gives the picture as text. `light(r, g, b, a)` says how much light goes through, from 0 to 255. */
function through(c, g, light) {
  const d = g.getImageData(0, 0, SIZE, SIZE), p = d.data;
  let sum = 0, all = 0, low = 255, high = 0;
  for (let i = 0; i < p.length; i += 4) { const on = inside(i / 4), v = on ? light(p[i], p[i + 1], p[i + 2], p[i + 3]) : 0; if (on) { sum += v; all++; low = Math.min(low, v); high = Math.max(high, v); } p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = v; }
  g.putImageData(d, 0, 0);
  return { image: c.toDataURL('image/png'), share: sum / all / 255, range: high - low };
}
/** A picture with clear parts is taken as it is drawn. In others the light goes through what is bright, or through what is dark when the edge is bright. */
export async function patternFrom(file) {
  if (!/^image\//.test(file.type)) throw new Error(NO);
  if (file.size > MOST) throw new Error('This picture is too big. Use one below 20 MB');
  const img = new Image();
  img.src = await read(file);
  try { await img.decode(); } catch { throw new Error(NO); }
  const [c, g] = canvas(), w = img.naturalWidth || SIZE, h = img.naturalHeight || SIZE, k = SIZE / Math.max(w, h);
  g.drawImage(img, (SIZE - w * k) / 2, (SIZE - h * k) / 2, w * k, h * k);
  const p = g.getImageData(0, 0, SIZE, SIZE).data, x0 = Math.ceil((SIZE - w * k) / 2), y0 = Math.ceil((SIZE - h * k) / 2), x1 = SIZE - 1 - x0, y1 = SIZE - 1 - y0, bright = (r, gr, b) => 0.3 * r + 0.59 * gr + 0.11 * b;
  let clear = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { n++; if (p[(y * SIZE + x) * 4 + 3] < 128) clear++; }
  const edge = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].reduce((s, [x, y]) => s + bright(...p.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3)), 0) / 4, dark = edge > 127;
  const made = through(c, g, clear / n > 0.02 ? (r, gr, b, a) => a : (r, gr, b, a) => (a ? (dark ? 255 - bright(r, gr, b) : bright(r, gr, b)) : 0));
  if (made.share < 0.005 || made.share > 0.995 || made.range < 25) throw new Error('This picture has only one colour. A pattern needs light and dark');
  return made.image;
}
/** The other way round: light where it was dark. */
export async function swapped(image) { const img = new Image(); img.src = image; await img.decode(); const [c, g] = canvas(); g.drawImage(img, 0, 0); return through(c, g, (r, gr, b, a) => 255 - a).image; }

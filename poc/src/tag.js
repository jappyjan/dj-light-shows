// Adds SoundSwitch's ID to an MP3 as a text tag. The sound itself is not touched.
import { createHash } from 'node:crypto';

/** The same song always gets the same ID. */
export function songId(mp3) {
  const h = createHash('sha256').update(mp3).digest('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const size7 = (n) => Buffer.from([n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127]);
const from7 = (b, at) => (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3];

/**
 * The pieces of a tag, as { list: [{ name, body }], used, ok }. `used` is how much of it they fill, the rest is empty. Some programs (old iTunes)
 * write the sizes in a newer tag the old way, which would end in the middle of a picture. `ok` is false when neither way fits.
 */
export function framesOf(known, version) {
  const walk = (size) => {
    const list = [];
    let used = 0;
    while (used + 10 <= known.length && known[used]) { const n = size(used + 4); list.push({ name: known.toString('latin1', used, used + 4), body: known.subarray(used + 10, used + 10 + n) }); used += 10 + n; }
    return { list, used, ok: used <= known.length && list.every((f) => /^[ -~]{4}$/.test(f.name)) && (known.length - used < 10 || known.subarray(used).every((b) => !b)) };
  };
  const plain = (at) => known.readUInt32BE(at), first = walk(version === 4 ? (at) => from7(known, at) : plain);
  if (first.ok || version !== 4) return first;
  const second = walk(plain);
  return second.ok ? second : first;
}

function frame(id, text, version) {
  const body = Buffer.concat([Buffer.from([1]), ...text.map((t, i) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t + (i < text.length - 1 ? '\0' : ''), 'utf16le')]))]);
  const head = Buffer.alloc(10);
  head.write(id, 'latin1');
  if (version === 4) size7(body.length).copy(head, 4); else head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** `names` (title, artist) are only added to a file that has no tag at all. */
export function tagSong(mp3, guid, names) {
  const id = (version) => frame('TXXX', ['SOUNDSWITCH_ID', `{${guid}}`], version);
  const wrap = (version, body) => Buffer.concat([Buffer.from(['I', 'D', '3'].map((c) => c.charCodeAt())), Buffer.from([version, 0, 0]), size7(body.length), body]);
  if (mp3.toString('latin1', 0, 3) !== 'ID3') {
    if (mp3[0] !== 0xff || (mp3[1] & 0xe0) !== 0xe0) throw new Error('This does not look like an MP3 file');
    return Buffer.concat([wrap(3, Buffer.concat([frame('TIT2', [names.title], 3), frame('TPE1', [names.artist], 3), id(3)])), mp3]);
  }
  const version = mp3[3], end = 10 + from7(mp3, 6), known = mp3.subarray(10, end);
  if ((version !== 3 && version !== 4) || mp3[5]) throw new Error('This MP3 has a kind of tag that is not supported yet');
  if (known.includes('SOUNDSWITCH_ID') || known.includes(Buffer.from('SOUNDSWITCH_ID', 'utf16le'))) throw new Error('This song already has a SoundSwitch ID');
  const { used, ok } = framesOf(known, version);
  if (!ok) throw new Error('This MP3 has a damaged tag, so it is left as it is');
  return Buffer.concat([wrap(version, Buffer.concat([known.subarray(0, used), id(version)])), mp3.subarray(end)]);
}

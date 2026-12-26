// Title, artist and SoundSwitch ID of an MP3. The ID is written with poc/src/tag.js, as in the file that a Denon played.
import { songId, tagSong } from '../../poc/src/tag.js';

const size7 = (b, at) => (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3];
function decode(b) {
  const kind = b[0], body = b.subarray(1);
  if (kind === 1 || kind === 2) {
    const big = kind === 2 || (body[0] === 0xfe && body[1] === 0xff), even = Buffer.from(body.subarray(0, body.length & ~1));
    return (big ? even.swap16() : even).toString('utf16le').replace(/\ufeff/g, '');
  }
  return body.toString(kind === 3 ? 'utf8' : 'latin1');
}

export function readTags(mp3) {
  const out = { title: '', artist: '', id: null };
  if (mp3.toString('latin1', 0, 3) !== 'ID3' || mp3[3] < 3 || mp3[3] > 4) return out;
  const end = Math.min(10 + size7(mp3, 6), mp3.length);
  for (let at = 10; at + 10 <= end && mp3[at];) {
    const name = mp3.toString('latin1', at, at + 4), size = mp3[3] === 4 ? size7(mp3, at + 4) : mp3.readUInt32BE(at + 4), body = mp3.subarray(at + 10, Math.min(at + 10 + size, end));
    if (size < 1) break;
    const text = () => decode(body).replace(/\0+$/, '').split('\0');
    if (name === 'TIT2') out.title = text()[0];
    if (name === 'TPE1') out.artist = text()[0];
    if (name === 'TXXX') { const [what, value] = text(); if (what === 'SOUNDSWITCH_ID') out.id = /[0-9A-F-]{36}/i.exec(value ?? '')?.[0].toUpperCase() ?? null; }
    at += 10 + size;
  }
  return out;
}

/** The song as it goes on the stick. A song that has an ID keeps it and is not changed at all. `wanted` is the ID it has in the song list. */
export function forStick(mp3, names, wanted) {
  const { id } = readTags(mp3);
  if (id) return { guid: id, data: mp3 };
  const guid = wanted ?? songId(mp3);
  return { guid, data: tagSong(mp3, guid, names) };
}
/** A name that works as a file or folder on every stick. Cut first: a cut can leave a space at the end, which is not allowed there. */
export const safeName = (name, other, size = 120) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, size).replace(/[\ud800-\udbff]$/, '').replace(/^\.+|[. ]+$/g, '') || other;
export const fileName = (title) => `${safeName(title, 'Song')}.mp3`;

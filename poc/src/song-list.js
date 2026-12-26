// Reads and writes SoundSwitch's song list, SoundSwitchTrackMap.bin: one song after the other, each followed by "one more" (1) or "that was all" (0).
import { IO } from '../vendor/ss-designer/io.ts';

const START = 20;

function song(io, s) {
  if (io.u32(4) !== 4) throw new Error('The song list has a kind of entry that is not known');
  const guid = io.u8(s.guid ? 1 : 0) ? io.guid(s.guid) : null;
  const text = (v) => { io.k('song', 1); return io.wstr(v); };
  const [title, artist, file] = [text(s.title), text(s.artist), text(s.file)];
  const [bpm, ms, minor, key, grid, count] = [io.u32(s.bpm), io.u32(s.ms), io.u8(s.minor), io.i32(s.key), io.u8(s.grid), io.u32(s.beats?.length)];
  const beats = [];
  for (let i = 0; i < count; i++) beats.push({ first: io.f64(s.beats[i]?.first), bpm: io.f64(s.beats[i]?.bpm) });
  return { guid, title, artist, file, bpm, ms, minor, key, grid, beats };
}

export function readSongList(data) {
  const io = new IO(data), songs = [];
  io.header(); io.k('song list', 1);
  while (io.u32() === 1) songs.push(song(io, { beats: [] }));
  if (io.u32() !== 0 || io.pos !== data.length) throw new Error('The song list does not end where it should');
  return songs;
}

export function writeSongList(songs) {
  const io = new IO();
  io.header(); io.k('song list', 1);
  for (const s of songs) { io.u32(1); song(io, s); }
  io.u32(0); io.u32(0);
  return Buffer.from(io.done());
}

/** Puts songs at the end. What was there stays as it was, byte for byte. */
export function addToSongList(data, ...songs) {
  const have = new Set(readSongList(data).map((x) => x.guid));
  for (const s of songs) { if (have.has(s.guid)) throw new Error('This song is in the song list already'); have.add(s.guid); }
  return Buffer.concat([data.subarray(0, -8), writeSongList(songs).subarray(START)]);
}

/**
 * Gives a song that is in the list without an ID the one of its show. `want` is what the list says about it: { title, artist, file }.
 * Only this entry changes, everything before and after it stays as it was, byte for byte.
 */
export function giveSongId(data, want, guid) {
  const io = new IO(data);
  let found = null;
  io.header(); io.k('song list', 1);
  while (io.u32() === 1) {
    const from = io.pos, s = song(io, { beats: [] });
    if (s.guid === guid) throw new Error('This song is in the song list already');
    if (!found && !s.guid && s.title === want.title && s.artist === want.artist && s.file === want.file) found = { from, to: io.pos, s };
  }
  if (!found) throw new Error('This song is not in the song list any more');
  return Buffer.concat([data.subarray(0, found.from), writeSongList([{ ...found.s, guid }]).subarray(START + 4, -8), data.subarray(found.to)]);
}

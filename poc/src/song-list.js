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

/** Puts a song at the end. What was there stays as it was, byte for byte. */
export function addToSongList(data, s) {
  if (readSongList(data).some((x) => x.guid === s.guid)) throw new Error('This song is in the song list already');
  return Buffer.concat([data.subarray(0, -8), writeSongList([s]).subarray(START)]);
}

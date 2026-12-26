# The files on the stick

Checked against a real SoundSwitch 2.11 project: all 129 shows and the list of 123,301 songs can be read and written back byte for byte.
"Unknown" means just that.

```
Some song.mp3                          carries the ID of its show in a tag
SoundSwitch/<name>.ssproj/
  .ssproj                              JSON: project ID and SoundSwitch version
  SoundSwitchVenues.bin                the light setup: lights, channels, positions, static looks
  SoundSwitchTrackMap.bin              the song list
  {ID}.ssfile                          the show of one song
  SSAutoLoop<n>.ssfile                 patterns for songs without a show, same format
  {ID}.ssa                             encrypted song analysis. Not needed and never touched
  SoundSwitchAutoLoops.bin, …Ex.bin, recordable/, automation_presets/     not used by us
Engine Library/                        Denon's own music library. It does not mention the shows
```

## How a song finds its show

The MP3 has an ID3 text tag `TXXX:SOUNDSWITCH_ID` with the value `{ID}`, in capitals and with the braces. The show is the `.ssfile` with
that name. The paths in the song list are from the computer that made the stick, so they cannot be what links them.

A new song needs the tag, its `.ssfile` and an entry in the song list. We always wrote all three, so whether the list entry is really
necessary is unknown. The song does not have to be in the Engine Library: it plays from the Folder view.

## Show (`.ssfile`)

The exact layout is [`poc/src/script.js`](../poc/src/script.js), one grammar for reading and writing. In short:

- One row per light and per group, plus a Main row that lights follow where they have no "active" block of their own.
- Brightness is a list of points in milliseconds with straight lines in between. A sudden change is two points 1 ms apart.
- Colour is a list of blocks: `AARRGGBB`, and a second value `AAWWUU00` for amber, white and UV. UV alone is `00000000` and `0000FF00`.
- Lights without a brightness channel can still be switched by the brightness points. Confirmed with a UV lamp.
- Sections without content are written as empty, never left out. This holds for every row in the real project.
- Version 12 works on the Denon. Version 13 exists too.

## Song list (`SoundSwitchTrackMap.bin`)

One song after the other, no counter: a `1` in front of each, two `0` at the end. Per song: ID (optional), title, artist, path, tempo,
length, key and beat grid. See [`poc/src/song-list.js`](../poc/src/song-list.js).

## Light setup (`SoundSwitchVenues.bin`)

We can read lights, their channels, positions and looks. Writing a complete setup is not proven. Universe and address are counted from 0.

## On the Denon

Engine Lighting must be on, and "Override Scripted Tracks" must be **Off** in its preferences.

## Sources

[nextrack](https://github.com/nansravn/nextrack) and [ss-designer](https://github.com/novoapro/ss-designer) (both MIT) worked out most of the show
and light setup formats. The song list, the empty sections and the test on a Denon are from this project.

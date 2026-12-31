# The files on the stick

Checked against a real SoundSwitch 2.11 project: all 129 `.ssfile` files and the list of 123,301 songs can be read and written back byte for
byte. Only one of those files is the show of a song. The other 128 are automatic patterns, `SSAutoLoop<n>`, for songs without a show.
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
  SoundSwitchAutoLoops.bin, …Ex.bin    the list of those patterns: 4 banks of 32
  recordable/, automation_presets/     buttons and MIDI. Not written by us
SoundSwitch/<name>.djlights/           from our app, not from SoundSwitch, see below
  project.json                         stages, parts of songs, looks, beat effects, devices and what is on relay boxes
  originals/<hash>.ssfile              shows as SoundSwitch made them, before our app changed them
Engine Library/                        Denon's own music library, often with the music in Music/. It does not mention the shows
```

## What our app adds

SoundSwitch has no place for stages, parts, looks and beat effects. The app keeps them in `<name>.djlights/`, **beside** the project and never
inside it. `project.json` has a version number and the ID of the project, so the two still belong together after a new name. Without the folder
the shows play just the same, and the app shows them as blocks. That SoundSwitch and the Denon do not mind the folder is **not proven yet**.

While the app saves there is a small file `.djlights-saving` at the top of the location. It has the number of that save. When a save is cut off it
stays, and tells the app which backup belongs to it, also when the stick comes back under another name. The app takes it away itself.
When another Mac saves on top of a cut-off save, the file also remembers that (`over`: the folders written since), so that the first Mac only puts
back what nobody has touched. Folders that are links are never written into or copied, because they can lead out of the location.

`project.json` also says which device of the library a light is, in `doc.devices`: `{ "<row of the light>": { id, mode } }` when the person chose it,
`id: null` for "not this device", and `from: { id, mode, made }` or `like: <row>` for a light that was added from the library or is a copy. `made` is only there for a device that a person made: how it was when the light
was added, so that a later change of the device does not change a light that is in shows already. What the app
recognised by itself is not written. Nothing of this is in the `.ssproj`, and choosing a device changes no byte there. Ranges that the project has itself
always win; the device only fills the gaps.

What is connected to a relay channel is in `doc.wired`: `{ "<row>/<channel in the row, from 0>": { kind, name, colour, count, size, dims, low } }`. `kind: "none"` means
that nothing is connected, no entry means that nobody has said it yet. `dims` is for a dimmable lamp, `low` for a thing that is on when the value is low.
A UV channel beside relay channels can be in it too. It keeps its row of a UV lamp in shows, and without an entry it is a UV lamp. The place on a stage has the same key. The `.ssproj` has nothing of it and does not change when it changes.

Devices that a person made are in `~/Library/Application Support/DJ Light Shows/my-devices.json` on the Mac, with ids that begin with `mine/`. Pictures of
patterns are inside, as small PNGs. `project.json` has a copy of those that were chosen for its lights, in `made`, brought up to date
whenever the project is saved. Another Mac takes them
over when it opens the project. When it has that device already, the one with the newer `changed` counts. Entries of `my-devices.json` that cannot be
read stay in a file beside it, with `.old` in its name.

Backups are not on the stick. They are on the Mac, in `~/Library/Application Support/DJ Light Shows/backups/`.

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
- Brightness and positions of a row only count inside its "active" stretches and position stretches. Colour, strobe and movement count wherever
  the row has a block. Where a row has nothing, its group counts, then Main.
- Positions are in the setup. A show has a list of their IDs, each with a number, and points in time with such a number. On Main a position
  counts until the next one.
- A movement is a block with a kind (0 to 9: circle, left-right, up-down, wide and tall oval, lying and standing eight, square, wide and tall
  triple eight), speed and size from 0 to 1 at its start and end, and a flag for the other way round. A file with movements has a table of them
  at the end, then `FFFFFFFF` and the name of the venue.
- Strobe is a block with a speed in percent at its start and end.
- A saved switch (*attribute cue*) stays in force until another one sets the same thing.
- Sections without content are written as empty, never left out. This holds for every row in the real project.
- Version 12 works on the Denon. Version 13 exists too.

## Song list (`SoundSwitchTrackMap.bin`)

One song after the other, no counter: a `1` in front of each, two `0` at the end. Per song: ID (optional), title, artist, path, tempo,
length, key and beat grid. See [`poc/src/song-list.js`](../poc/src/song-list.js).

## Light setup (`SoundSwitchVenues.bin`)

The exact layout is [`app/core/setup-format.js`](../app/core/setup-format.js), again one grammar for reading and writing. Two real setups
(versions 10 and 11) come back byte for byte. That a Denon accepts a setup made from nothing is **not proven yet**.

- A *venue* has *profiles* (what a kind of light can do, per mode and part), *lights* (a profile, a mode and an address), and *tracks*, the
  rows that shows refer to. Addresses are counted from 0. Row 2 is Main, lights start at 3.
- Every part of a light has a brightness and a strobe value, also when it has no channel for it.
- Channels have a type number: 1 brightness, 14 to 16 red, green and blue, 41 strobe, 87 white, 105 amber, 106 UV. Relays, hazers and lasers
  have none of their own and use the general numbers 82 to 85, so only their names tell what they are.
- A light with several parts has a *group* row with the parts as rows in it. The group has a number of its own, right before its first part. Then
  shows can use the whole light or one part.
- Channels can have *ranges*: from, to, a name, a kind and sometimes a colour. For new lights the app writes the kinds that were seen in real
  projects: open, closed, strobe and wheel colours. What is known about patterns, lasers and directions stays in the app.
- A strobe or shutter channel needs a range that is marked as open, or the light would stay dark. Where one channel strobes and dims, its brightest
  value is the open one.
- Relays are switched by *attribute cues*, which are in the setup. A show names a cue by its place in the list and the time. A cue has a value
  from 0 to 255 for a channel, which stays until the next cue. There is no fade. For a dimmable lamp the app writes values in between, with a cue named after
  the percentage. The cues for off and on are the same as before.
- What others call the universe of a light is the number of its mode. Where the universe is stored is unknown.
- Some fields hold leftover memory. They differ between lights that are the same, so they seem not to matter.
- Shows and looks may refer to lights that are gone. That is normal in real projects.

## On the Denon

Engine Lighting must be on, and "Override Scripted Tracks" must be **Off** in its preferences.

## Sources

[nextrack](https://github.com/nansravn/nextrack) and [ss-designer](https://github.com/novoapro/ss-designer) (both MIT) worked out most of the show
and light setup formats. The song list, the empty sections and the test on a Denon are from this project.

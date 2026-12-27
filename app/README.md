# DJ Light Shows, the Mac app

A first version to try out. It makes light shows that a Denon DJ player plays by itself from a USB stick. SoundSwitch is not needed.

![A show](../docs/pictures/show.png)

## Start it

Needs [Node](https://nodejs.org) 22.18 or newer. In the Terminal, in this folder:

```
npm install
npm start
```

`npm run package` makes an app to double-click, in `out/`. It is not signed, so it only opens without questions on the Mac that made it.

## What it does

1. **Open a location** (a USB stick, a music folder or a SoundSwitch project) **or start a new project.** The app opens the last one again.
2. **Songs:** first the songs that are really there, and all that have a show. "All" is the whole song list. Every song says whether it has a
   show, has none, or misses its file.

   ![Songs](../docs/pictures/songs.png)

3. **Stage:** say what light you have, how many, and which number to set on them. The app finds free numbers. Then click where they hang. Truss,
   stands, T-bars, desk, speakers and more can be added, from the front and from above. A project can have several stages.

   ![Several lights at once](../docs/pictures/copies.png)
   ![Front and top view](../docs/pictures/stage.png)

4. **A show:** the app finds the parts of the song. Pick a look for every part, or let "Do it for me" pick them.

   ![A look for every part](../docs/pictures/look.png)

   Under "Beats", draw effects for all lights or for one light, on whole, half or quarter beats, and repeat them. The picture on top is made
   from what will really be saved. Shows from SoundSwitch open in the same grid. Tempo, first beat and the music file are under
   "Details", relays and hazers have rows of their own, and positions are on the stage.

   ![Effects on beats](../docs/pictures/show.png)

5. **Live:** see on your own stage what the player tells the lights right now. The Mac and the player have to be in the same network, with
   "Broadcast Art-Net" on in the Engine Lighting preferences of the player. The app only listens.
   The Mac must allow the app under System Settings, Privacy & Security, Local Network. The app says when it does not.

   ![Live](../docs/pictures/live.png)

## Saving and backups

**Save** (Cmd+S) writes into the opened location, and only the files that changed. Before that the app copies what it replaces to
`~/Library/Application Support/DJ Light Shows/backups/` on the Mac. It keeps the first backup of every project for good, and the latest 20.
"Restore a backup" in the menu puts one back, byte for byte. A song
that was moved or exchanged since stays as it is, and the app says which one.

- Work that is not saved yet stays in the app, also after a crash or without the stick.
- If something goes wrong halfway, everything is put back. If the app is stopped halfway, this happens when the project is opened again.
  When somebody changed the project before that, it stays as it is, and the backup from before is there.
- If another program changed the project in the meantime, the app asks before it writes.
- A song in the location gets its ID in its tag, and the sound stays the same. A song from elsewhere is copied into the location.
- Stages, parts, looks and beat effects go into `<project name>.djlights/`, beside the project and never inside it.
- "Export a copy" makes a complete copy of the project in another folder.

## Safety

Everything can be used, also hazers, smoke machines and lasers. They only run where you give them a block of their own, never because all
other lights are on, and never because of a look or a pattern. In a show that SoundSwitch made they keep doing what they did there. Which lights are treated this way goes by what a
channel does and by names such as "Hazer" or "Laser", so call things what they are. The app says before saving if one of them will run.
For a first test unplug them anyway.

## Tried on a Denon

| What | Tried |
|---|---|
| A new song with an on/off show in an existing project | yes, the app writes the same bytes as the proof of concept |
| A project made completely from scratch | not yet |
| Saving straight into the project on the stick, with a `.djlights` folder beside it | not yet |
| An ID added to a song that was in the list without one | not yet |
| Looks, beat effects and patterns | not yet |
| The Live view with a real player | yes, with 0.1.0 on 27 December 2026 |
| Opening a saved project in SoundSwitch again | not yet |
| Changed or added lights in an existing project | not yet |
| Shows from SoundSwitch that were changed in the app | not yet |
| Colours, pulse, swell, fades, strobe and brightness | not yet |
| Relays, hazers and other channels | not yet |
| Positions and movements | not yet |

## Not possible yet

- DMX universes other than the first.
- New lights with several parts, such as a bar with two moving heads. In an opened project they can be used, renamed and moved.
- New lights in shows that SoundSwitch made. They work in new shows.
- Songs whose tempo changes: a new show follows the first tempo only, and such a SoundSwitch show cannot be edited. It is kept as it is.
- New shows for songs that are not MP3 files.
- More than one SoundSwitch venue: the app uses the one with lights in it.
- More than four relay, hazer, laser or other channels in one light. Split it into two.

## How it is made

Electron, because the code of the proof of concept in [`poc/`](../poc/) runs in it as it is. The window is React.

| Where | What |
|---|---|
| `core/` | Everything about files and shows, without a window. `project.js` is the way in |
| `core/location.js`, `saving.js` | Finds projects, saves with backups, puts them back |
| `core/changes.js` | What goes along with a change, and what undo can do after a save |
| `core/library.js`, `structure.js` | The song list, and the parts of a song |
| `core/stage.js`, `picture.js`, `dmx.js`, `artnet.js` | The stage, and what light data means on it |
| `main/` | Opens and saves files, listens to the player |
| `ui/` | The window. It never touches files itself |
| `tools/make-test-stick.js` | Makes a small test stick from scratch, without the app |

```
npm test         # made-up data only. With DJ_LOCAL=<folder with real sticks> it also compares with those, and never writes to them
npm run walk     # goes through the whole app like a person and takes pictures. Needs ffmpeg
```

Parts of the file formats come from [ss-designer](https://github.com/novoapro/ss-designer) (MIT), see `../poc/vendor/`. `core/loops.js` and parts of
`core/setup-format.js` follow its code too, so its licence has to stay even if that folder goes one day. The build puts it and the
licences of the bundled packages into `licenses.txt`, inside the app under `Contents/Resources`.

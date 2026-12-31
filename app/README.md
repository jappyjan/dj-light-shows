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

   Search for a light by its maker or name: about 2,260 devices come with the app, also bars with several parts. No internet is needed. Then
   choose the mode that is in the menu of the light. Or take a simple kind, such as "LED spot".

   ![Search for a light](../docs/pictures/search.png)

   In a project that you open, the app recognises lights by their maker, name and channels, and only when there is no doubt. Click on a light to
   see what the app takes it for. "Change…" picks another one, "Not this device" none, and "Let the app find it" goes back to what the app
   recognised. This is only for the picture and for choosing
   by name: nothing in the SoundSwitch project changes.

   **Is it not in the list? Make your own device.** Give it a name and say what its channels do. That is enough. If you like, go on with what the
   values mean, with a picture for every pattern (also one of your own), colours, directions and speeds, and try them at once.
   Lights with several parts and modes work too, and you can start from a copy of any device. Your devices stay when the app is
   updated, and a saved project has those that it uses with it. To change or delete one, choose it under "Add a light"
   and click "Edit device…" or "Delete device…". The project then says "Unsaved changes", and saving brings its copy up to date. When two Macs
   have different versions of a device, the newer one counts.

   ![Your own device](../docs/pictures/own-device.png)

   **A relay box is not on the stage itself.** Click on it in the list and say what is on each channel: a lamp, spot, light bar, UV lamp, strobe,
   laser, mirror ball, fan, smoke machine or something else. Give it a name, a colour, a size and how many there are, and put it where
   it hangs. A channel with nothing on it stays out of the picture. If the box can dim, choose "Dimmable" for a lamp. "Reversed" is for a thing
   that is on when the value is low: it changes the picture and the words, and blocks then turn it off. All of this is only in the app: the SoundSwitch
   project does not change.

   A light can have four relay channels. Add a box with eight as two boxes, the second one four numbers later. If the app does not know that
   something is a relay box, because its channels have other names, click on it and choose "It is a relay box".

   ![What is connected to a relay box](../docs/pictures/relay-box.png)

   ![Several lights at once](../docs/pictures/copies.png)
   ![Front and top view](../docs/pictures/stage.png)

4. **A show:** the app finds the parts of the song. Pick a look for every part, or let "Do it for me" pick them.

   ![A look for every part](../docs/pictures/look.png)

   Under "Beats", draw effects for all lights or for one light, on whole, half or quarter beats, and repeat them. The picture on top is made
   from what will really be saved. Shows from SoundSwitch open in the same grid. Tempo, first beat and the music file are under
   "Details", relays and hazers have rows of their own, with the name of what is connected, and positions are on the stage. "More rows" shows the
   other channels of a light, such as its patterns. For a light the app knows, choose patterns and speeds by name instead of a number. The exact
   number from 0 to 255 is still there. A colour wheel has no row: it follows the colours of the look.

   ![Patterns by name](../docs/pictures/by-name.png)

   A block for something on a relay box is on for as long as the block. For a dimmable lamp it also has a brightness. It jumps to
   that value: SoundSwitch's files have no fade for these channels, so put blocks with other values after each other.

   ![A dimmable lamp on a relay box](../docs/pictures/dimmed.png)

   ![Effects on beats](../docs/pictures/show.png)

5. **Live:** see on your own stage what the player tells the lights right now. The Mac and the player have to be in the same network, with
   "Broadcast Art-Net" on in the Engine Lighting preferences of the player. The app only listens.
   The Mac must allow the app under System Settings, Privacy & Security, Local Network. The app says when it does not.

   ![Live](../docs/pictures/live.png)
   ![Live, with things on a relay box](../docs/pictures/relay-live.png)

   "Channels" shows the plain values of all 512 channels instead, with the light they belong to and what they mean. What just changed
   has a yellow edge. The same view is there for a song that you edit.

   ![All channels](../docs/pictures/channels.png)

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
- Stages, parts, looks, beat effects, your own devices and what is on relay boxes go into `<project name>.djlights/`, beside the project and never inside it.
- "Export a copy" makes a complete copy of the project in another folder.

## Safety

Everything can be used, also hazers, smoke machines and lasers. They only run where you give them a block of their own, never because all
other lights are on, and never because of a look or a pattern. The exception is a thing on a relay that is on at the value 0, because you set it to "Reversed" or its device says so: it is on by itself until a block turns it off, and the app
says so before saving. In a show that SoundSwitch made they keep doing what they did there. Which lights are treated this way goes by what a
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
| A relay channel with a value between off and on, for a dimmable lamp | not yet |
| Positions and movements | not yet |
| A light from the library with a shutter that has to be open | not yet |
| A new or copied light with several parts | not yet |
| Patterns, wheel colours and other values chosen by name | not yet |

## Not possible yet

- DMX universes other than the first.
- New lights in shows that SoundSwitch made. They work in new shows.
- Songs whose tempo changes: a new show follows the first tempo only, and such a SoundSwitch show cannot be edited. It is kept as it is.
- New shows for songs that are not MP3 files.
- More than one SoundSwitch venue: the app uses the one with lights in it.
- New lights with more than four relay, hazer, laser or other channels in one part, or with the same function twice in one part. The
  app says so where you choose the mode. In an opened project they can still be recognised.
- Fades on a relay channel. SoundSwitch's files only have steps for them.
- Channels whose meaning depends on another channel. The picture then shows only one of the meanings.
- What a preset of a WLED controller really looks like. The picture shows its number.
- Fixture files from other programs (QLC+, Open Fixture Library, GDTF).

## How it is made

Electron, because the code of the proof of concept in [`poc/`](../poc/) runs in it as it is. The window is React.

| Where | What |
|---|---|
| `core/` | Everything about files and shows, without a window. `project.js` is the way in |
| `core/location.js`, `saving.js` | Finds projects, saves with backups, puts them back |
| `core/changes.js` | What goes along with a change, and what undo can do after a save |
| `core/library.js`, `structure.js` | The song list, and the parts of a song |
| `core/device.js`, `devices.js` | What a device is and what its values mean. The library: search and recognise |
| `core/making.js`, `mine.js` | Devices that the person makes, and where they are kept |
| `core/stage.js`, `picture.js`, `dmx.js`, `artnet.js`, `channels.js` | The stage, and what light data means on it |
| `core/wired.js` | What is connected to the channels of a relay box, and what a value means for it |
| `main/` | Opens and saves files, listens to the player |
| `ui/` | The window. It never touches files itself |
| `library/` | The devices that come with the app, ours in `own.js`, and the licences of the others |
| `tools/make-library.js` | Makes `library/devices.json` from the two databases below. Only needed to update it |
| `tools/make-test-stick.js` | Makes a small test stick from scratch, without the app |

```
npm test         # made-up data only. With DJ_LOCAL=<folder with real sticks> it also compares with those, and never writes to them
npm run walk     # goes through the whole app like a person and takes pictures. Needs ffmpeg. Listens on ports of its own, so the app can stay open
```

The devices come from the [Open Fixture Library](https://open-fixture-library.org) (MIT) and [QLC+](https://www.qlcplus.org) (Apache 2.0), from fixed
versions that are named in `tools/make-library.js`. Volunteers made them, so they can have mistakes. The pictures of patterns are our own.

Parts of the file formats come from [ss-designer](https://github.com/novoapro/ss-designer) (MIT), see `../poc/vendor/`. `core/loops.js` and parts of
`core/setup-format.js` follow its code too, so its licence has to stay even if that folder goes one day. The build puts it and the
licences of the bundled packages into `licenses.txt`, inside the app under `Contents/Resources`.

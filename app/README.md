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

1. **Start from scratch or open a SoundSwitch project.** Both use the same screens.
2. **Lights:** name lights and other things, set the first channel, say what every channel does.
3. **Songs:** add an MP3 or take a song from the opened project. Tempo and first beat are found automatically and can be corrected.
4. **Shows:** draw blocks for every light on a timeline that follows the beat.
5. **Put on the stick:** makes a folder that is copied onto the stick.

Work is saved by itself in the app's own folder. An opened project is only read. The export is a complete copy, and every file and every
light that was not changed stays as it was, byte for byte.

## Safety

Hazers, smoke machines and lasers are locked: they have no row in a show, and nothing in the app can start them. Everything without a block
stays dark. This goes by what a channel does and by names such as "Hazer" or "Laser", so call things what they are. For a first test unplug
them anyway.

## Tried on a Denon

| What | Tried |
|---|---|
| A new song with an on/off show in an existing project | yes, the app writes the same bytes as the proof of concept |
| A project made completely from scratch | not yet |
| Changed or added lights in an existing project | not yet |
| Colours, pulse, swell and brightness | not yet |
| Relays | not yet |

## Not possible yet

- DMX universes other than the first.
- New lights with several parts, such as a bar with two moving heads. In an opened project they can be used, renamed and moved.
- Movement, gobos and strobe in shows.
- Seeing or editing shows that SoundSwitch made. They are kept, or replaced as a whole.
- Songs whose tempo changes: a show follows the first tempo only.
- More than four relay, hazer, laser or other channels in one light. Split it into two.

## How it is made

Electron, because the code of the proof of concept in [`poc/`](../poc/) runs in it as it is. The window is React.

| Where | What |
|---|---|
| `core/` | Everything about files and shows, without a window. `project.js` is the way in |
| `main/` | Opens and saves files |
| `ui/` | The window. It never touches files itself |
| `tools/make-test-stick.js` | Makes a small test stick from scratch, without the app |

```
npm test         # needs nothing else. Compares with real sticks when they are in ../local
npm run walk     # goes through the whole app like a person and takes pictures. Needs ffmpeg
```

Parts of the file formats come from [ss-designer](https://github.com/novoapro/ss-designer) (MIT), see `../poc/vendor/`.

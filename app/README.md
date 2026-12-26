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
2. **Lights:** name lights and other things, set the first channel, say what every channel does. Moving lights get positions here.
3. **Songs:** add an MP3 or take a song from the opened project. Tempo and first beat are found automatically and can be corrected.
4. **Shows:** draw blocks for every light on a timeline that follows the beat: brightness, colours, blink, pulse, fades, strobe. "+" beside a
   light opens its position, movement and other channels.
   Shows that SoundSwitch made open on the same timeline. They come in parts of 8 bars that can be moved, cut, recoloured or replaced.

   ![A show from SoundSwitch](../docs/pictures/opened-show.png)

5. **Put on the stick:** makes a folder that is copied onto the stick.

Work is saved by itself in the app's own folder. An opened project is only read. The export is a complete copy, and every file and every
light that was not changed stays as it was, byte for byte.

## Safety

Everything can be used, also hazers, smoke machines and lasers. They only run where you give them a block of their own, never because all
other lights are on. In a show that SoundSwitch made they keep doing what they did there. Which lights are treated this way goes by what a
channel does and by names such as "Hazer" or "Laser", so call things what they are. The app says before the export if one of them will run.
For a first test unplug them anyway.

## Tried on a Denon

| What | Tried |
|---|---|
| A new song with an on/off show in an existing project | yes, the app writes the same bytes as the proof of concept |
| A project made completely from scratch | not yet |
| Changed or added lights in an existing project | not yet |
| Shows from SoundSwitch that were changed in the app | not yet |
| Colours, pulse, swell, fades, strobe and brightness | not yet |
| Relays, hazers and other channels | not yet |
| Positions and movements | not yet |

## Not possible yet

- DMX universes other than the first.
- New lights with several parts, such as a bar with two moving heads. In an opened project they can be used, renamed and moved.
- Seeing positions, movement and strobe while a song plays in the app. The lamps show brightness and colour.
- New lights in shows that SoundSwitch made. They work in new shows.
- Songs whose tempo changes: a new show follows the first tempo only, and such a SoundSwitch show cannot be opened. It is kept as it is.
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

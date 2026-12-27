# Proof of concept

Command line tools that write SoundSwitch's per-song show files. **It worked on a real Denon on 26 December 2026** with `add-song.js`
and `plans/uv.json`: a UV lamp switched on and off as planned. It stays here as a reference for the app and is not meant to grow.

None of the tools change the stick they read. They write to a folder that you copy onto it.

| Tool | What it does | Tried on a Denon |
|---|---|---|
| `add-song.js` | Adds a new song with a show to an existing project | yes |
| `make-show.js` | Lists lights and songs, or replaces the show of a song that has one | no |
| `watch-dmx.js` | Shows a DMX channel live when the Denon has "Broadcast Art-Net" on | no |
| `artnet-viewer.js` | Shows all 512 channels live in the browser | yes |
| `artnet-fake-sender.js` | Made-up light data for trying the viewer, sent only to this Mac | not meant for it |
| `share/package.js` | Puts the viewer in a zip for somebody without Node, in `out/` | |

```
node make-show.js <stick>
node make-show.js <stick> --song "title"
node add-song.js <stick> <song.mp3> --light "UV" --plan plans/uv.json --bpm 131 --first 38 --ms 299624 --title "Light test" --out out/new
node watch-dmx.js 496
node artnet-viewer.js
node artnet-fake-sender.js
node share/package.js
```

`--first` is the first beat and `--ms` the length, both in milliseconds.

**Safety:** lights that are not chosen or not recognised stay dark, so hazers and lasers do not start. Still, unplug them for a first
test, and work on a copy of the stick.

## The plan

A show is a few lines of JSON, see `plans/`. `repeat` starts it again every so many bars. Each part has `bars` from and to, `colours`,
a `move` and optionally a `level` in percent.

| Move | Light |
|---|---|
| `on` | steady |
| `blink` | one beat on, one beat off, for lights that cannot dim |
| `pulse` | flashes on every beat and fades |
| `chase` | one light after the other |
| `swell` | slowly up and down once per bar |

## Limits

- Needs a project that SoundSwitch made.
- Tempo, first beat and length are typed in.
- No movement, strobe or gobos. `make-show.js` removes them from the show it replaces.

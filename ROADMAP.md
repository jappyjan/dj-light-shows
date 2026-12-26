# Roadmap

## Done: proof of concept

A show written by our code plays on a real Denon. See [`poc/`](poc/).

## Short term: a Mac app

A first version is in [`app/`](app/).

1. **Create everything from scratch.** This comes first: lights, songs and shows without any SoundSwitch project, not even as a hidden
   template. The app writes all files itself. *Written, and waiting for its first test on a Denon.*
2. **Open an existing SoundSwitch project** just as well, with the same screens: see and change its lights, songs and shows, add new ones,
   export a copy. What is not changed stays byte for byte the same. *Works. A new show in an existing project is proven on a Denon, changed
   lights and changed SoundSwitch shows are not yet.*
3. Map DMX channels to lights and other things (relays, UV, hazers, lasers). Everything can be used, that is up to the person who makes the
   show. Nothing starts without a block. *Works for lights with one part.*
4. Make light shows by hand, with looks for the parts of a song and effects on its beats. *Works for brightness, colour,
   fades, flowing colours, strobe, positions, movements, and a value for any other channel.*
5. Assign shows to songs, find tempo and first beat by itself, save straight onto the stick, with backups. *Works.*
6. Build the stage from the front and from above, and see every light on it while making a show. *Works, as a flat picture.*
7. See live what the player tells the lights (Art-Net). *Works with a made-up sender, not tried with a real player yet.*

**To find out on a Denon:** does it accept a setup made from scratch, changed lights, changed SoundSwitch shows, relays and
other channels switched from a show, positions, movements and strobe? Do speed and size of a movement look right on real lights?

Then: new lights with several parts, more than one DMX universe, songs whose tempo changes, songs that are not MP3 files, more than one
SoundSwitch venue, and finding the parts of a song with a small AI if the rules of today are not good enough.

## Mid term: the Control One

Support for the SoundSwitch Control One, so that the app can drive lights itself:

- Send DMX from the Mac through it, to try a show or a position on the real lights without a stick.
- Use its pads and knobs to play looks live.

The first experiment (commit `719c5f4`, `src/controlone-usb.js` and `src/controlone-midi.js`) has a start for both.

## Mid term: a library of devices

- Ready-made devices with their DMX channels, so that nobody has to read a manual to add a light.
- Channels appear as what they are: brightness, colour, movement, strobe, gobo and so on, each with a fitting control.
- Know what a device cannot do. The first real test had a UV lamp that can only be on or off.

To look at: [Open Fixture Library](https://open-fixture-library.org) as a source.

## Long term: shows made by AI

- Describe what you want, and get a show that fits the song.
- See it on the stage in the app before it goes on the stick.

The proof of concept already describes a show as a few lines of JSON (`poc/plans/`). An AI could write that instead of the files themselves.

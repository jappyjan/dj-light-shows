# Roadmap

## Done: proof of concept

A show written by our code plays on a real Denon. See [`poc/`](poc/).

## Short term: a Mac app

A first version is in [`app/`](app/).

1. **Create everything from scratch.** This comes first: lights, songs and shows without any SoundSwitch project, not even as a hidden
   template. The app writes all files itself. *Written, and waiting for its first test on a Denon.*
2. **Open an existing SoundSwitch project** just as well, with the same screens: see its lights and songs, change them, add shows, export a
   copy. What is not changed stays byte for byte the same. *Works. A new show in an existing project is proven on a Denon, changed lights are
   not yet.*
3. Map DMX channels to lights and other things (relays, UV, hazer). *Works for lights with one part.*
4. Make light shows by hand, on a timeline that follows the beat. *Works for brightness, colour and relays.*
5. Assign shows to songs, find tempo and first beat by itself, put everything on the stick. *Works.*

**To find out on a Denon:** does it accept a setup made from scratch, changed lights, and relays switched from a show?

Then: lights with several parts, more than one DMX universe, movement and strobe, songs whose tempo changes.

## Mid term: a library of devices

- Ready-made devices with their DMX channels, so that nobody has to read a manual to add a light.
- Channels appear as what they are: brightness, colour, movement, strobe, gobo and so on, each with a fitting control.
- Know what a device cannot do. The first real test had a UV lamp that can only be on or off.

To look at: [Open Fixture Library](https://open-fixture-library.org) as a source.

## Long term: shows made by AI

- Describe what you want, and get a show that fits the song.
- See it in a simulation before it goes on the stick.

The proof of concept already describes a show as a few lines of JSON (`poc/plans/`). An AI could write that instead of the files themselves.

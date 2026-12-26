# Roadmap

## Done: proof of concept

A show written by our code plays on a real Denon. See [`poc/`](poc/).

## Short term: a Mac app

- Map DMX channels to lights and other things (relays, UV, hazer).
- Make light shows by hand.
- Assign shows to songs, and put everything on the stick.

**Find out first:** can we write a complete light setup (`SoundSwitchVenues.bin`) that the Denon accepts? So far we only play shows on a
setup that SoundSwitch made. Until this works, the app needs an existing project to start from.

Also needed: find tempo, first beat and length of a song automatically. In the proof of concept they are typed in.

## Mid term: a library of devices

- Ready-made devices with their DMX channels, so that nobody has to read a manual to add a light.
- Channels appear as what they are: brightness, colour, movement, strobe, gobo and so on, each with a fitting control.
- Know what a device cannot do. The first real test had a UV lamp that can only be on or off.

To look at: [Open Fixture Library](https://open-fixture-library.org) as a source.

## Long term: shows made by AI

- Describe what you want, and get a show that fits the song.
- See it in a simulation before it goes on the stick.

The proof of concept already describes a show as a few lines of JSON (`poc/plans/`). An AI could write that instead of the files themselves.

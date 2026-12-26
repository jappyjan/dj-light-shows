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

## What comes next

Everything still open is in the [issues](https://github.com/jappyjan/dj-light-shows/issues).

**Short term**

- [Test the app's files on a real Denon](https://github.com/jappyjan/dj-light-shows/issues/11)
- [Update the app by itself from GitHub releases](https://github.com/jappyjan/dj-light-shows/issues/18)
- [Windows version](https://github.com/jappyjan/dj-light-shows/issues/17)
- [Save unsaved work to another place when the original location is gone for good](https://github.com/jappyjan/dj-light-shows/issues/8)
- [Create new lights with several parts](https://github.com/jappyjan/dj-light-shows/issues/14)
- [Support more than one DMX universe](https://github.com/jappyjan/dj-light-shows/issues/4)
- [Edit shows for songs whose tempo changes](https://github.com/jappyjan/dj-light-shows/issues/12)
- [New shows for FLAC, M4A and WAV songs](https://github.com/jappyjan/dj-light-shows/issues/3)
- [Support several SoundSwitch venues](https://github.com/jappyjan/dj-light-shows/issues/9)
- [Find song parts with a small AI model](https://github.com/jappyjan/dj-light-shows/issues/6)

**Mid term**

- [Use the app on an iPad](https://github.com/jappyjan/dj-light-shows/issues/16)
- [Control One: send DMX from the Mac](https://github.com/jappyjan/dj-light-shows/issues/10)
- [Control One: play looks live with its pads and knobs](https://github.com/jappyjan/dj-light-shows/issues/13)
- [A library of ready-made devices](https://github.com/jappyjan/dj-light-shows/issues/5)

**Long term**

- [Light shows made by AI](https://github.com/jappyjan/dj-light-shows/issues/7)

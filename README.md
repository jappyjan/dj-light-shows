# DJ light shows

Make light shows on a Mac that a Denon DJ player plays by itself from a USB stick, without editing them in SoundSwitch. Open a stick, see
which songs have a show, set up your lights and stage, make shows down to single beats, and watch live what the player does.

**Status: a first app to try out.** On 26 December 2026 a Denon played a show from a stick that this code wrote, and the light followed it.
The app builds on that. Most of what it can do has not been tried on a Denon yet: see [the list](app/README.md#tried-on-a-denon).

![A song in the app: the stage, the parts of the song, and effects on its beats](docs/pictures/show.png)

| Where | What |
|---|---|
| [`app/`](app/) | The Mac app, and how to start it |
| [`poc/`](poc/) | The proof of concept: reads a SoundSwitch project, writes shows, adds songs |
| [`docs/files.md`](docs/files.md) | What is on the stick, how the files belong together, and what is still unknown |
| [`ROADMAP.md`](ROADMAP.md) | Where this is going |

```
cd app && npm install && npm start      # needs Node 22.18 or newer
```

Real sticks, music and shows belong in `local/`. Git ignores that folder, and it must stay that way: they hold private data and other
people's music.

Not affiliated with SoundSwitch, inMusic or Denon DJ. `poc/vendor/` has code from [ss-designer](https://github.com/novoapro/ss-designer) (MIT).

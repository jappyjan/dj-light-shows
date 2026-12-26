# DJ light shows

Make light shows on a Mac that a Denon DJ player plays by itself from a USB stick, without editing them in SoundSwitch.

**Status: proof of concept, and it works.** On 26 December 2026 a Denon played a show from a stick that this code wrote, and the light
followed it. There is no app yet, only command line tools.

| Where | What |
|---|---|
| [`poc/`](poc/) | The proof of concept: reads a SoundSwitch project, writes shows, adds songs |
| [`docs/files.md`](docs/files.md) | What is on the stick, how the files belong together, and what is still unknown |
| [`ROADMAP.md`](ROADMAP.md) | Where this is going |

```
cd poc && npm test      # needs Node 22.18 or newer, nothing to install
```

Real sticks, music and shows belong in `local/`. Git ignores that folder, and it must stay that way: they hold private data and other
people's music.

Not affiliated with SoundSwitch, inMusic or Denon DJ. `poc/vendor/` has code from [ss-designer](https://github.com/novoapro/ss-designer) (MIT).

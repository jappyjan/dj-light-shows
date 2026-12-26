# Dad Lights (proof of concept)

Follows the beat of a Denon / Engine DJ unit over the network and runs DMX lights through a SoundSwitch
Control One. No SoundSwitch software or subscription involved.

```
Denon --network cable--> Mac (this app) --USB--> Control One --DMX--> lights
                                        <--USB-- pads, touch strip
```

**Demo without any gear:** double-click `demo.command`. A Control One can be plugged in during the demo.
**For real:** double-click `start.command`.

## Put it on another Mac

1. Run `./pack.sh`. It makes `dist/DadLights.zip` for Intel and Apple Silicon Macs (macOS 11 or newer), with Node included.
2. AirDrop the zip or copy it on a USB stick, and double-click it to unpack.
3. **First start only:** open Terminal, type `bash` and a space, drag `start.command` into the window, press Return.
   macOS blocks a double-click because the app isn't signed by a registered developer. This start removes that mark
   from the DadLights folder only, so from then on double-clicking works.
4. If macOS asks whether Terminal may use the folder or the network, allow it.

A newer zip brings its own `rig.json`. Keep the old one if the lights are already set up.

## First test at Dad's

1. Quit SoundSwitch completely. Only one program can use the Control One.
2. Connect the Denon's network (LINK) port to the Mac or the same router. Connect the Control One by USB.
3. Start `start.command` (first time: see above).
4. Play a track. **Pass:** the title and BPM appear and the four dots follow the beat.
5. Press pads 1-8. **Pass:** the pattern changes on screen and the pad lights up.
6. Disconnect smoke machines and lasers from DMX. Then open "Set up lights" and test channel 1, 2, 3...
   **Pass:** a light reacts. Write each light's address and channels into `rig.json`; it reloads when saved.
7. Press "Send to lights". **Pass:** the lights follow the music.

If a step fails, send the newest file from `logs/`. It records what the Denon and the pads sent.

## Control One buttons

| Control | Does |
|---|---|
| Pads 1-8 / 9-16 | Pattern / colours |
| Colour buttons | One colour only; press again to release |
| White, Black, UV, Strobe | While held |
| Auto Loop | Change the look every 8 bars |
| Play/Pause | Freeze the look |
| BPM | Tap tempo when there is no Denon |
| Touch strip | Brightness |
| Pan/Speed knob | Speed |

Smoke does nothing on purpose.

## rig.json

`universe` is the DMX socket (1 or 2), `address` the light's start address, `channels` what each channel does, in order:
`dimmer red green blue white amber uv strobe pan tilt unused`, a fixed number such as `255`, or
`{ "role": "strobe", "on": 200, "off": 255 }` for lights whose shutter needs a value to stay open.

## Development

`npm test` runs everything, including the app against a simulated Denon and a pretend Control One.
If a real Denon ignores the app, try `STAGELINQ_DEVICE_ID=52fdfc07-2182-654f-163f-5f0f9a621d72 node src/main.js`,
the ID used by the older StageLinq library (chrisle/StageLinq).

Built on [stagelinq-js](https://github.com/honusz/stagelinq-js) (MIT). The Control One's USB and MIDI details come from the
[QLC+ SoundSwitch Integration](https://github.com/jloops412/qlcplus-soundswitch-integration) (Apache-2.0).
Not affiliated with Denon DJ, inMusic or SoundSwitch.

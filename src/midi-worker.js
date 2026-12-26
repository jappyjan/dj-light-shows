// Runs in its own process. When macOS's MIDI service is starting or stopping, the MIDI library
// can abort the whole process (an uncatchable C++ exception). In here, that can't stop the lights.
import midi from '@julusian/midi';

const PORT_NAME = /control one/i;
let input;
let output;

function disconnect() {
  input?.destroy();
  output?.destroy();
  input = output = undefined;
  process.send({ type: 'disconnected' });
}

function scan() {
  const port = midi.Input.getPortNames().findIndex((name) => PORT_NAME.test(name));
  if (port < 0 && input) disconnect();
  if (port < 0 || input) return;
  input = new midi.Input();
  input.on('message', (_delta, message) => process.send({ type: 'midi', message }));
  input.openPort(port);
  const outPort = midi.Output.getPortNames().findIndex((name) => PORT_NAME.test(name));
  if (outPort >= 0) {
    output = new midi.Output();
    output.openPort(outPort);
  }
  process.send({ type: 'connected', lights: outPort >= 0 });
}

process.on('message', ({ leds, stop }) => {
  for (const [note, on] of leds ?? []) output?.sendMessage([0x90, note, on ? 127 : 0]);
  if (stop) process.exit(0);
});
process.on('disconnect', () => process.exit(0));
// Ctrl+C reaches this process too; wait for the app to say stop, so the button lights go off.
for (const signal of ['SIGINT', 'SIGHUP']) process.on(signal, () => {});

scan();
setInterval(scan, 2000);

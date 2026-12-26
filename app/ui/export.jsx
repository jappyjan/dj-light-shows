import { useState } from 'react';
import { problems } from '../core/lights.js';
import { tracksOf } from '../core/timeline.js';
import { Note } from './parts.jsx';

export function Export({ doc, attempt, go }) {
  const [done, setDone] = useState(null), [busy, setBusy] = useState(false);
  const wrong = problems(doc.lights), ready = doc.shows.filter((s) => s.song && (s.from || s.blocks.length)), not = doc.shows.filter((s) => !ready.includes(s)), stop = !doc.lights.length || (!doc.base && wrong.length > 0);
  const songOf = (s) => doc.songs.find((x) => x.guid === s.song), names = new Map(tracksOf(doc.lights).filter((t) => t.risky).map((t) => [t.id, t.of])), risky = [...new Set(ready.flatMap((s) => s.blocks.filter((b) => names.has(b.track) && !['original', 'off'].includes(b.move)).map((b) => `${names.get(b.track)} in “${s.name}”`)))];
  const make = async () => { setBusy(true); const r = await attempt(() => window.api.export(doc)); if (r) setDone({ ...r, doc }); setBusy(false); };
  const mp3s = done?.written.filter((n) => n.endsWith('.mp3') && !n.includes('/')) ?? [];
  return (
    <div className="page">
      <h2>Put it on the stick</h2>
      <p>The app makes a folder with everything the stick needs. {doc.base ? 'The project you opened is not changed. The folder has a complete copy of it, with your changes in it.' : 'Nothing else is needed, also no SoundSwitch.'}</p>
      <section className="panel"><h3>What goes in</h3>
        <ul className="checks">
          <li className={stop ? 'bad' : wrong.length ? 'warn' : 'good'}>{doc.lights.length ? `${doc.lights.length} ${doc.lights.length === 1 ? 'light' : 'lights'}` : 'No lights yet'}{wrong.length > 0 && `. ${wrong[0].text}`}{(!doc.lights.length || wrong.length > 0) && <button className="link" onClick={() => go('lights')}>Go to the lights</button>}</li>
          {ready.map((s) => <li key={s.id} className="good">{s.from ? <>The SoundSwitch show of “{songOf(s)?.title}”, with your changes if you made any</> : <>“{s.name}” plays with “{songOf(s)?.title}”</>}</li>)}
          {not.map((s) => <li key={s.id} className="warn">“{s.name}” is left out: {!s.song ? 'it has no song' : 'it is still empty'}<button className="link" onClick={() => go('shows', s.id)}>Open it</button></li>)}
          {risky.length > 0 && <li className="warn">Will run because a show has a block for it: {risky.join(', ')}</li>}
          {!doc.shows.length && <li className="warn">No shows yet. {doc.base ? 'You get a copy of the project as it is.' : 'All lights will stay dark.'}</li>}
        </ul>
        <button className="main" onClick={make} disabled={stop || busy}>{busy ? 'Writing…' : 'Make the folder for the stick…'}</button>
      </section>
      <Note kind="warn"><b>Still a test version.</b> A show with a light that goes on and off has worked on a real Denon. Everything else, such as {doc.base ? 'changed lights, changed SoundSwitch shows' : 'a light setup made completely by this app, colours'}, positions, movements and relays, still has to be tried. Always use a spare stick, and unplug hazers and lasers for the first test.</Note>
      {done && <section className="panel done" aria-live="polite"><h3>The folder is ready</h3>
        {done.doc !== doc && <Note kind="warn">You changed something since. Make a new folder to have it on the stick.</Note>}
        <p><button onClick={() => window.api.reveal(done.out)}>Show it in the Finder</button></p>
        <ul>{done.report.map((r) => <li key={r}>{r}</li>)}{done.kept > 0 && <li>{done.kept} other files of the project were copied exactly as they were</li>}</ul>
        <h4>Then</h4>
        <ol>
          <li>{doc.base ? 'Take a spare stick with a copy of everything from the old one.' : 'Take an empty stick.'}</li>
          <li>Open the new folder and copy everything in it onto the stick, not into another folder.{doc.base && ' Let the Mac replace the project folder that is there.'}</li>
          <li>On the Denon: Engine Lighting on, and “Override Scripted Tracks” off.</li>
          <li>Open the stick, go to the folder view and load {mp3s.length ? `“${mp3s[0].slice(0, -4)}”` : 'the song'}.</li>
          <li>Press play. The lights should do what the show here in the app does. Lights without blocks stay dark.</li>
        </ol>
      </section>}
    </div>
  );
}

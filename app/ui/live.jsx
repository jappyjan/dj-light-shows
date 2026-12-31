// What a player on the network sends to the lights right now.
import { useCallback, useEffect, useRef, useState } from 'react';
import { meaning } from '../core/dmx.js';
import { api, on } from './api.js';
import { Channels } from './channels.jsx';
import { Choice } from './parts.jsx';
import { StageView } from './picture.jsx';

const HELP = ['Mac and Denon on the same network.', 'Engine Lighting is on.', '“Broadcast Art-Net” is on, in its Engine Lighting preferences.'];
const SAYS = { waiting: 'Waiting for the Denon', connected: 'Connected', lost: 'Signal lost', busy: 'Another program is listening', other: 'Data on another universe', off: 'Starting…' };

export function Live({ doc, placed, known, attempt, stages, stage, setStageId }) {
  const [status, setStatus] = useState({ state: 'off' }), [view, setView] = useState('front'), [what, setWhat] = useState('stage'), values = useRef(null), s = status.state;
  const begin = useCallback(() => attempt(() => api.live(true)), [attempt]);
  // It only listens while this screen is open.
  useEffect(() => {
    const off = [on('live', (x) => setStatus(x)), on('dmx', (v) => { values.current = v; })];
    begin();
    return () => { off.forEach((f) => f()); api.live(false).catch(() => {}); };
  }, [begin]);
  const shown = s === 'connected' || s === 'lost';
  // The values keep coming in, whatever is on the screen.
  const now = useCallback(() => (shown ? values.current : null), [shown]);
  const frame = useCallback(() => (values.current ? meaning(values.current, doc.lights, known.means, doc.wired) : null), [doc.lights, doc.wired, known]), blocked = status.blocked && s === 'waiting', says = blocked ? 'The Mac blocks the network' : SAYS[s];
  return <section className="live">
    <div className="tools">
      <span className={`status ${s}`} role="status"><i />{says}{s === 'connected' && <small>{status.from}</small>}</span>
      <span className="grow" />{what === 'stage' && stages.length > 1 && <select aria-label="Stage" value={stage.id} onChange={(e) => setStageId(e.target.value)}>{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      {what === 'stage' && <Choice label="View" value={view} onChange={setView} list={[['front', 'Front'], ['top', 'Top'], ['both', 'Both']]} small />}
      <Choice label="What to see" value={what} onChange={setWhat} list={[['stage', 'Stage'], ['channels', 'Channels']]} small /></div>
    <div className={`stages ${what === 'stage' ? view : 'numbers'}`}>{what === 'channels' ? <Channels lights={doc.lights} wired={doc.wired} known={known} values={now} dim={s !== 'connected'} /> : ['front', 'top'].filter((v) => view === v || view === 'both').map((v) => <StageView key={v} {...{ stage, lights: placed, means: known.means, view: v, frame: shown ? frame : null, running: shown, dim: s !== 'connected' }} />)}
      {!shown && s !== 'off' && <div className="card" aria-live="polite"><h2>{says}</h2>
        {blocked ? <><p>So the app cannot hear the Denon.</p><ol className="steps"><li>If the Mac asks about devices on your network, click Allow.</li><li>If not, turn on DJ Light Shows in System Settings, Privacy &amp; Security, Local Network. If it is on already, turn it off and on again.</li></ol><p className="soft">Still blocked? Quit the app and open it again.</p><button className="main" onClick={() => attempt(() => api.networkSettings())}>Open System Settings</button></>
          : s === 'waiting' ? <ol className="steps">{HELP.map((h) => <li key={h}>{h}</li>)}</ol>
            : s === 'busy' ? <><p>Close SoundSwitch and other lighting programs.</p><button className="main" onClick={begin}>Try again</button></>
              : <p>The player uses universe {status.universe}. Set it to universe 1.</p>}
        {s === 'waiting' && !blocked && <p className="soft">Still nothing? Close other lighting programs. In System Settings, Privacy &amp; Security, Local Network, turn on DJ Light Shows.</p>}</div>}
      {s === 'lost' && <div className="card small" role="alert"><h2>Signal lost</h2><p>It connects again by itself.</p></div>}</div>
  </section>;
}

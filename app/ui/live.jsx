// What a player on the network sends to the lights right now.
import { useCallback, useEffect, useRef, useState } from 'react';
import { meaning } from '../core/dmx.js';
import { api, on } from './api.js';
import { Choice } from './parts.jsx';
import { StageView } from './picture.jsx';

const HELP = ['Mac and Denon on the same network.', 'Engine Lighting is on.', '“Broadcast Art-Net” is on, in its Engine Lighting preferences.'];
const SAYS = { waiting: 'Waiting for the Denon', connected: 'Connected', lost: 'Signal lost', busy: 'Another program is listening', other: 'Data on another universe', off: 'Starting…' };

export function Live({ doc, attempt, stages, stage, setStageId }) {
  const [status, setStatus] = useState({ state: 'off' }), [view, setView] = useState('front'), [ranges, setRanges] = useState({}), values = useRef(null), s = status.state;
  const begin = useCallback(() => attempt(() => api.live(true)), [attempt]);
  // It only listens while this screen is open.
  useEffect(() => {
    const off = [on('live', (x) => setStatus(x)), on('dmx', (v) => { values.current = v; })];
    begin();
    return () => { off.forEach((f) => f()); api.live(false).catch(() => {}); };
  }, [begin]);
  useEffect(() => { attempt(() => api.ranges(doc)).then((r) => r && setRanges(r)); }, [doc.lights, attempt]);
  const frame = useCallback(() => (values.current ? meaning(values.current, doc.lights, ranges) : null), [doc.lights, ranges]), shown = s === 'connected' || s === 'lost';
  return <section className="live">
    <div className="tools">
      <span className={`status ${s}`} role="status"><i />{SAYS[s]}{s === 'connected' && <small>{status.from}</small>}</span>
      <span className="grow" />{stages.length > 1 && <select aria-label="Stage" value={stage.id} onChange={(e) => setStageId(e.target.value)}>{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      <Choice label="View" value={view} onChange={setView} list={[['front', 'Front'], ['top', 'Top'], ['both', 'Both']]} small /></div>
    <div className={`stages ${view}`}>{['front', 'top'].filter((v) => view === v || view === 'both').map((v) => <StageView key={v} {...{ stage, lights: doc.lights, view: v, frame: shown ? frame : null, running: shown, dim: s !== 'connected' }} />)}
      {!shown && s !== 'off' && <div className="card" aria-live="polite"><h2>{SAYS[s]}</h2>
        {status.blocked ? <><p>The Mac may be blocking the network.</p><p>Open System Settings, Privacy &amp; Security, Local Network. Turn on DJ Light Shows.</p><button className="main" onClick={begin}>Try again</button></>
          : s === 'waiting' ? <ol className="steps">{HELP.map((h) => <li key={h}>{h}</li>)}</ol>
            : s === 'busy' ? <><p>Close SoundSwitch and other lighting programs.</p><button className="main" onClick={begin}>Try again</button></>
              : <p>The player uses universe {status.universe}. Set it to universe 1.</p>}
        {s === 'waiting' && !status.blocked && <p className="soft">Still nothing? Close other lighting programs. In System Settings, Privacy &amp; Security, Local Network, turn on DJ Light Shows.</p>}</div>}
      {s === 'lost' && <div className="card small" role="alert"><h2>Signal lost</h2><p>It connects again by itself.</p></div>}</div>
  </section>;
}

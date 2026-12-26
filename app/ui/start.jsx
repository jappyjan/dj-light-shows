import { useEffect, useState } from 'react';

export function Start({ begin }) {
  const [name, setName] = useState(''), [recent, setRecent] = useState([]);
  useEffect(() => { window.api.recent().then(setRecent, () => {}); }, []);
  return (
    <div className="start">
      <header><h1>DJ Light Shows</h1><p>Light shows that the Denon plays by itself from a USB stick.</p></header>
      <main>
        <div className="ways">
          <form className="card" onSubmit={(e) => { e.preventDefault(); begin(() => window.api.create(name)); }}>
            <h2>Start from scratch</h2>
            <p>Set up your lights, make shows, and get a complete stick. You do not need SoundSwitch.</p>
            <label className="field"><span>Name of the project</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Party room" /></label>
            <button className="main">Start a new project</button>
          </form>
          <section className="card">
            <h2>Open a SoundSwitch project</h2>
            <p>See the lights and songs that are already there, change them and add shows. Choose the USB stick or its SoundSwitch folder.</p>
            <p className="soft">The stick itself is never changed. You always get a copy.</p>
            <button className="main" onClick={() => begin(() => window.api.open())}>Open a project…</button>
          </section>
        </div>
        {recent.length > 0 && <section className="recent"><h2>Continue</h2><ul>{recent.map((r) => (
          <li key={r.id}><button disabled={!r.there} onClick={() => begin(() => window.api.openRecent(r.id))}><b>{r.name}</b><span>{r.opened ? 'Opened project' : 'Made from scratch'} · {r.lights} {r.lights === 1 ? 'light' : 'lights'} · {r.shows} {r.shows === 1 ? 'show' : 'shows'}{!r.there && ' · its stick or folder is not connected'}</span></button></li>
        ))}</ul></section>}
      </main>
    </div>
  );
}

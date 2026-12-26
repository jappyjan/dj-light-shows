// The first screen: open a location, make a new project, or go on with one from before.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Icon } from './parts.jsx';

export function Start({ openPlace, create, openRecent, attempt }) {
  const [recent, setRecent] = useState([]);
  useEffect(() => { attempt(() => api.recent()).then((r) => r && setRecent(r)); }, []);
  return <main className="start"><div>
    <h1>Light shows for your songs</h1>
    <button className="big" onClick={openPlace}><Icon n="folder" size={30} /><span><b>Open location…</b><small>A stick, a music folder or a project</small></span></button>
    <button className="big other" onClick={create}><Icon n="plus" size={30} /><span><b>New project</b><small>Start with your lights</small></span></button>
    {recent.length > 0 && <><h2>Recent</h2><ul className="recent">{recent.map((p) => <li key={p.id}><button disabled={!p.there} onClick={() => openRecent(p.id)}><span><b>{p.name}</b><small>{p.folder ?? 'Not saved yet'}</small></span>{!p.there ? <em><Icon n="missing" size={16} />Not connected</em> : p.unsaved && <em>Unsaved changes</em>}</button></li>)}</ul></>}
  </div></main>;
}

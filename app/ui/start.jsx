// The first screen: open a location, make a new project, or go on with one from before.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Icon } from './parts.jsx';

export function Start({ openPlace, create, openRecent }) {
  const [recent, setRecent] = useState([]);
  // A stick can be plugged in or pulled out while this is open.
  useEffect(() => { let on = true; const read = () => api.recent().then((r) => on && setRecent(r), () => {}), id = setInterval(read, 2500); read(); addEventListener('focus', read); return () => { on = false; clearInterval(id); removeEventListener('focus', read); }; }, []);
  return <main className="start"><div>
    <h1>Light shows for your songs</h1>
    <button className="big" onClick={openPlace}><Icon n="folder" size={30} /><span><b>Open location…</b><small>A stick, a music folder or a project</small></span></button>
    <button className="big other" onClick={create}><Icon n="plus" size={30} /><span><b>New project</b><small>Start with your lights</small></span></button>
    {recent.length > 0 && <><h2>Recent</h2><ul className="recent">{recent.map((p) => <li key={p.id}><button disabled={!p.there} onClick={() => openRecent(p.id)}><span><b>{p.name}</b>{p.folder ? <small className="folder" title={p.folder}><bdi>{p.folder}</bdi></small> : <small>Not saved yet</small>}</span>{!p.there ? <em><Icon n="missing" size={16} />Not connected</em> : p.unsaved && <em>Unsaved changes</em>}</button></li>)}</ul></>}
  </div></main>;
}

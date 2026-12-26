// Songs: from an MP3 file, or from the list of the opened project. Tempo and first beat are found by the app and can be corrected.
import { useEffect, useRef, useState } from 'react';
import { readAudio } from './audio.js';
import { newId, Note, NumberField, TextField, time, useFrame, useView, Wave } from './parts.jsx';

export function Songs(props) {
  const { doc, change, attempt, say, base, song, pick } = props, [busy, setBusy] = useState(false), [finding, setFinding] = useState(false);
  const add = async () => {
    const f = await attempt(() => window.api.addSong());
    if (!f) return;
    if (doc.songs.some((s) => s.guid === f.guid)) { pick(f.guid); setFinding(false); return say('This song is already here'); }
    setBusy(true);
    await attempt(async () => {
      const audio = await readAudio(f.mp3), beat = audio.beat();
      change((d) => ({ ...d, songs: [...d.songs, { guid: f.guid, title: f.title, artist: f.artist, bpm: beat?.bpm ?? 120, first: beat?.first ?? 1, ms: Math.floor(audio.ms), mp3: f.mp3, found: !!beat, tagged: f.hadId, listed: f.listed, hasShow: f.hasShow }] }));
      pick(f.guid); setFinding(false);
    });
    setBusy(false);
  };
  const take = (s) => {
    if (!doc.songs.some((x) => x.guid === s.guid)) change((d) => ({ ...d, songs: [...d.songs, { ...s, listed: true }] }));
    pick(s.guid); setFinding(false);
  };
  const empty = !doc.songs.length;
  return (
    <div className="split">
      <aside>
        <h2>Songs for your shows</h2>
        <ul className="list">{doc.songs.map((s) => <li key={s.guid}><button aria-current={(s === song && !finding) || undefined} onClick={() => { pick(s.guid); setFinding(false); }}><b>{s.title}</b><small>{s.artist}</small><small>{doc.shows.find((x) => x.song === s.guid) ? `Show: ${doc.shows.find((x) => x.song === s.guid).name}` : 'No show yet'}</small></button></li>)}</ul>
        <button className="add" onClick={add} disabled={busy}>{busy ? 'Listening to the song…' : '+ Add an MP3'}</button>
        {base && <button className="add" aria-current={finding || (empty) || undefined} onClick={() => setFinding(true)}>+ Take one from this project</button>}
      </aside>
      <section className="work">
        {base && (finding || empty) ? <Search base={base} take={take} have={doc.songs} /> : song ? <Song key={song.guid} {...props} /> : <div className="empty"><h2>Add your first song</h2><p>Choose an MP3 from this Mac. The app finds the tempo and the first beat by itself.</p><button className="main" onClick={add} disabled={busy}>{busy ? 'Listening to the song…' : 'Choose an MP3…'}</button></div>}
      </section>
    </div>
  );
}

function Search({ base, take, have }) {
  const [text, setText] = useState(''), [found, setFound] = useState(null);
  useEffect(() => { let current = true; const id = setTimeout(() => window.api.search(text).then((r) => current && setFound(r)), 150); return () => { current = false; clearTimeout(id); }; }, [text]);
  return <>
    <h2>Songs in this project</h2>
    <p className="soft">{base.songs.toLocaleString('en')} songs, {base.withShow} of them with a SoundSwitch show.</p>
    <TextField label="Search for title or artist" value={text} onChange={setText} type="search" autoFocus />
    {found && <><ul className="list songs">{found.hits.map((s) => <li key={s.guid}><button onClick={() => take(s)}><b>{s.title}</b><small>{s.artist} · {time(s.ms)} · {Math.round(s.bpm * 10) / 10} bpm</small>{s.hasShow && <span className="tag">Has a show</span>}{have.some((x) => x.guid === s.guid) && <span className="tag">Added</span>}</button></li>)}</ul>
      <p className="soft" role="status">{!found.hits.length ? 'Nothing found' : found.more ? `And ${found.more.toLocaleString('en')} more. Type more letters to find a song` : ''}</p></>}
  </>;
}

function Song({ doc, change, attempt, song, sound, waiting, player, playing, go, openOriginal }) {
  const [zoom, setZoom] = useState(0.12), [click, setClick] = useState(false), box = useRef(null), head = useRef(null), clock = useRef(null), view = useView(box);
  const show = doc.shows.find((s) => s.song === song.guid), beat = 60000 / song.bpm, wide = song.ms * zoom;
  const update = (more, merge) => change((d) => ({ ...d, songs: d.songs.map((s) => (s.guid === song.guid ? { ...s, ...more } : s)) }), merge && `${song.guid} ${merge}`);
  const setFirst = (ms) => update({ first: Math.max(1, Math.min(Math.round(ms), Math.floor(song.ms / 2))) }, 'first');
  const setBpm = (bpm) => update({ bpm: Math.round(bpm * 1000) / 1000 }, 'bpm');
  useEffect(() => { player.click = click; return () => { player.click = false; }; }, [click, player]);
  useFrame(player, (ms) => {
    head.current.style.transform = `translateX(${ms * zoom}px)`; clock.current.textContent = `${time(ms)} / ${time(song.ms)}`;
    const el = box.current, x = ms * zoom;
    if (player.playing && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40)) el.scrollLeft = x - 60;
  });
  const jump = (ms) => { box.current.scrollLeft = ms * zoom - 100; player.seek(Math.max(0, ms)); };
  const attach = async () => { const mp3 = await attempt(() => window.api.attachSong(song.guid)); if (mp3) update({ mp3 }); };
  const assign = (id) => change((d) => {
    if (id !== 'new') return { ...d, shows: d.shows.map((s) => (s.id === id ? { ...s, song: song.guid } : s.song === song.guid ? { ...s, song: null } : s)) };
    const s = { id: newId(), name: song.title, song: song.guid, blocks: [] };
    queueMicrotask(() => go('shows', s.id));
    return { ...d, shows: [...d.shows.map((x) => (x.song === song.guid ? { ...x, song: null } : x)), s] };
  });
  const locked = song.listed; // names of songs in the list belong to the project
  return <>
    <div className="head"><h2>{song.title}</h2><button className="danger" onClick={() => change((d) => ({ ...d, songs: d.songs.filter((s) => s !== song && s.guid !== song.guid), shows: d.shows.map((s) => (s.song === song.guid ? { ...s, song: null } : s)) }))}>Remove from this list</button></div>
    {song.tagged || locked ? <p className="soft">{song.artist} · {time(song.ms)}</p> : <div className="row"><TextField label="Title" value={song.title} onChange={(title) => update({ title }, 'title')} className="wide" /><TextField label="Artist" value={song.artist} onChange={(artist) => update({ artist }, 'artist')} className="wide" /><div className="field"><span>Length</span><output>{time(song.ms)}</output></div></div>}

    <section className="panel"><h3>Light show</h3>
      <div className="row"><label className="field wide"><span>This song plays</span><select value={show?.id ?? ''} onChange={(e) => assign(e.target.value)}><option value="">{song.hasShow ? 'Its SoundSwitch show, as it is' : 'No show'}</option>{doc.shows.filter((s) => !s.from || s.song === song.guid || s.from.guid === song.guid).map((s) => <option key={s.id} value={s.id}>{s.name}{s.song && s.song !== song.guid ? ' (now with another song)' : ''}</option>)}</select></label>
        {show ? <button onClick={() => go('shows', show.id)}>Open this show</button> : <>{song.hasShow && <button className="main" onClick={() => openOriginal(song.guid)}>View and edit its show</button>}<button className={song.hasShow ? '' : 'main'} onClick={() => assign('new')}>{song.hasShow ? 'Replace it with a new one' : 'Make a new show'}</button></>}</div>
      {song.hasShow && show && !show.from && <Note kind="warn">This song has a SoundSwitch show already. In the export, your new show takes its place. The original stays on the old stick.</Note>}
    </section>

    <section className="panel"><h3>Tempo and first beat</h3>
      {song.hasShow && (!show || show.from) && <Note>Its SoundSwitch show has its own tempo and first beat. What you set here only counts for new shows.</Note>}
      {song.steady === false && <Note kind="warn">The tempo of this song changes. Your show follows only the first tempo, so it will drift away later in the song.</Note>}
      {song.found === false && <Note kind="warn">No clear beat was found. Please set tempo and first beat yourself.</Note>}
      <div className="transport"><button className="main" onClick={() => player.toggle()} disabled={waiting}>{playing ? 'Stop' : 'Play'}</button><label className="check"><input type="checkbox" checked={click} onChange={(e) => setClick(e.target.checked)} />Click on every beat</label><span ref={clock} className="clock" />
        <span className="grow" /><button onClick={() => jump(song.first)}>Start</button><button onClick={() => jump(song.ms / 2)}>Middle</button><button onClick={() => jump(song.ms - 15000)}>End</button>
        <label className="zoom"><span>Zoom</span><input type="range" min="-7" max="0" step="0.1" value={Math.log2(zoom)} onChange={(e) => { const z = 2 ** e.target.value, el = box.current, mid = (el.scrollLeft + el.clientWidth / 2) / zoom; setZoom(z); requestAnimationFrame(() => { el.scrollLeft = mid * z - el.clientWidth / 2; }); }} /></label></div>
      <div className="wave-box" ref={box} onClick={(e) => player.seek((e.clientX - box.current.getBoundingClientRect().left + box.current.scrollLeft) / zoom)}>
        <div style={{ width: wide }}><Wave audio={sound} song={song} pxPerMs={zoom} left={view.left} width={view.width} height={110} /><i ref={head} className="playhead" /></div>
      </div>
      {!song.mp3 ? <p className="soft">To hear and see this song, <button className="link" onClick={attach}>choose its MP3 file</button>. It is not needed for the show.</p> : waiting ? <p className="soft">Reading the song…</p> : <p className="soft">Bright lines are the start of a bar. They should sit on the kick drum at the start, in the middle and at the end. Click in the picture to listen from there.</p>}
      <div className="row">
        <NumberField label="Tempo" value={song.bpm} min={40} max={250} step={0.001} onChange={setBpm} suffix="bpm" />
        <div className="buttons"><button onClick={() => setBpm(song.bpm / 2)} disabled={song.bpm < 80}>Half</button><button onClick={() => setBpm(song.bpm * 2)} disabled={song.bpm > 125}>Double</button></div>
        <NumberField label="First beat" value={song.first} min={1} max={Math.floor(song.ms / 2)} onChange={setFirst} suffix="ms" />
        <div className="buttons"><button onClick={() => setFirst(song.first - 5)}>Earlier</button><button onClick={() => setFirst(song.first + 5)}>Later</button><button onClick={() => setFirst(song.first >= beat ? song.first - beat : song.first + 3 * beat)}>One beat back</button><button onClick={() => setFirst(song.first + beat)}>One beat on</button></div>
        {sound && <button onClick={() => { const b = sound.beat(); if (b) update({ ...b, found: true }); }}>Find again</button>}
      </div>
    </section>
  </>;
}

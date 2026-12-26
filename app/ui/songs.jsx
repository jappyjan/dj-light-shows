// All songs: which have a show, and which can get one.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isEmpty } from '../core/looks.js';
import { api, on, pathOf } from './api.js';
import { Choice, clamp, Icon, Sheet, time } from './parts.jsx';

const ROW = 58, PIECE = 60;
const MARKS = { show: ['check', 'Show'], none: ['none', 'No show'], missing: ['missing', 'File missing'], 'mp3-only': ['music', 'MP3 only'] };

/** `place` is where the list was when a song was opened: { top, key }. It goes back there. */
export function Songs({ doc, change, attempt, say, ask, quiet, place, about, overlay, list, setList, openSong, make, remove, addSongs, picking, setPicking }) {
  const [page, setPage] = useState({ total: 0, counts: {}, scanning: true, pieces: new Map() }), [top, setTop] = useState(place.current.top), [high, setHigh] = useState(700), [found, setFound] = useState(null), [asked, setAsked] = useState(null), [over, setOver] = useState(false), box = useRef(null), run = useRef({ key: null, asked: new Set() }), late = useRef(null), want = useRef(place.current.top || place.current.key ? { ...place.current } : null);
  const key = JSON.stringify([list, overlay]), first = Math.max(0, Math.floor(top / ROW / PIECE)), last = Math.floor((top + high) / ROW / PIECE);
  // Every piece that comes back counts, also when the list was scrolled on meanwhile. Only a new search makes the old ones worthless.
  const read = useCallback(async (keep) => {
    if (!keep) run.current = { key, asked: new Set() };
    const mine = run.current;
    for (let i = first; i <= last; i++) {
      if (mine.asked.has(i)) continue;
      mine.asked.add(i);
      const r = await attempt(() => api.songs({ ...list, from: i * PIECE, count: PIECE }, overlay));
      if (!r) { mine.asked.delete(i); return; }
      if (mine !== run.current) return;
      late.current = key;
      setPage((p) => ({ run: mine, total: r.total, counts: r.counts, scanning: r.scanning, pieces: new Map(p.run === mine ? p.pieces : []).set(i, r.rows) }));
    }
  }, [key, first, last, attempt]);
  // Typing and new counts start again from the first song that is on the screen.
  useEffect(() => { read(run.current.key === key); }, [key, first, last]);
  useEffect(() => { if (box.current && late.current && late.current !== key) box.current.scrollTop = 0; }, [list.text, list.filter, list.sort]);
  useLayoutEffect(() => {
    if (!want.current || !page.total) return;
    box.current.scrollTop = want.current.top;
    const row = [...box.current.querySelectorAll('.open')].find((b) => b.dataset.key === want.current.key);
    row?.focus({ preventScroll: true });
    // The song can be in a piece of the list that is still on its way.
    if (row || page.pieces.size > last - first) want.current = null;
  }, [page]);
  const again = useRef(read); again.current = read;
  useEffect(() => on('library', (s) => { setFound(s.scanning ? s.found : null); if (!s.scanning) again.current(false); }), []);
  useEffect(() => { const size = new ResizeObserver(() => box.current && setHigh(box.current.clientHeight)); size.observe(box.current); return () => size.disconnect(); }, []);

  const press = (row) => { place.current.key = row.key; if (picking) { if (row.state === 'mp3-only') return say('Only MP3s can get a new show', 'bad'); if (!row.guid || row.guid !== picking.show.song) make(row, picking.show, picking.move); } else if (row.state === 'show' || doc.shows.some((s) => s.song && s.song === row.guid)) openSong(row); else if (row.state === 'mp3-only') say('Only MP3s can get a new show', 'bad'); else { quiet(); setAsked(row); } };
  const loose = doc.shows.filter((s) => !s.song), rows = [];
  for (let i = Math.max(0, Math.floor(top / ROW) - 6); i < Math.min(page.total, Math.ceil((top + high) / ROW) + 6); i++) { const r = page.pieces.get(Math.floor(i / PIECE))?.[i % PIECE]; rows.push(r ? <Row key={r.key} {...{ row: r, i, press, doc, setPicking, remove, picking }} /> : <div key={i} className="song" style={{ top: i * ROW }} />); }
  const forget = async (s) => {
    if ((await ask({ title: 'Remove this show?', text: `“${s.name}” has no song, so it is only here.`, buttons: [[null, 'Cancel'], ['yes', 'Remove show', 'bad']] })) !== 'yes') return;
    change((d) => ({ ...d, shows: d.shows.filter((x) => x.id !== s.id) }));
    say('Show removed. Undo brings it back');
  };
  const drop = (e) => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files].map(pathOf).filter(Boolean); if (files.length) addSongs(files); };
  const keys = (e) => { const n = Number(document.activeElement?.closest('.song')?.dataset.i), d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d || Number.isNaN(n)) return; e.preventDefault(); const to = clamp(n + d, 0, page.total - 1), y = to * ROW, el = box.current; if (y < el.scrollTop) el.scrollTop = y; else if (y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW - el.clientHeight; setTimeout(() => el.querySelector(`[data-i="${to}"] .open`)?.focus(), 30); };
  const looking = found !== null || (page.run !== undefined && page.scanning), { text, filter, sort } = list, set = (more) => setList({ ...list, ...more });
  return <section className={`songs${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }} onDrop={drop}>
    {picking && <div className="notice"><b>{picking.move ? `Choose the song for “${picking.show.name}”` : `Copy the show of “${picking.show.name}” to…`}</b><button onClick={() => setPicking(null)}>Cancel</button></div>}
    <div className="tools">
      <label className="search"><Icon n="find" size={18} /><input type="search" aria-label="Search title or artist" placeholder="Search" value={text} onChange={(e) => set({ text: e.target.value })} /></label>
      <Choice label="Which songs" value={filter} onChange={(v) => set({ filter: v })} list={[['here', 'Here'], ['show', 'With show'], ['none', 'No show'], ['all', 'All']].map(([v, n]) => [v, <>{n}<small>{(page.counts[v] ?? 0).toLocaleString('en')}</small></>])} />
      <span className="grow" />{looking && <span className="soft" role="status">Looking for music… {found || ''}</span>}
      <button className="main" onClick={() => addSongs()}><Icon n="plus" size={18} />Add songs</button>
    </div>
    <div className="song-head" role="group" aria-label="Sort by">{[['title', 'Title'], ['artist', 'Artist'], [null, 'Tempo'], [null, 'Length'], ['show', 'Show']].map(([s, n]) => (s ? <button key={n} aria-pressed={sort === s} onClick={() => set({ sort: s })}>{n}</button> : <span key={n}>{n}</span>))}</div>
    <div className="song-list" ref={box} role="list" aria-label="Songs" onKeyDown={keys} onScroll={(e) => { place.current.top = e.currentTarget.scrollTop; setTop(e.currentTarget.scrollTop); }}>
      <div style={{ height: page.total * ROW }}>{rows}</div>
      {!page.total && late.current && <div className="empty">{text ? <><h2>Nothing found</h2>{filter !== 'all' && page.counts.all > 0 && <button onClick={() => set({ filter: 'all' })}>Look in all songs</button>}</> : filter === 'show' ? <><h2>No shows yet</h2><button onClick={() => set({ filter: 'here' })}>Choose a song</button></> : <><h2>{looking ? 'Looking for music…' : 'No songs here yet'}</h2><p>Drop MP3s here, or add them.</p></>}</div>}
    </div>
    {loose.length > 0 && <div className="loose"><h2>Shows without a song</h2><ul>{loose.map((s) => <li key={s.id}><b>{s.name}</b><button onClick={() => (s.from ? change((d) => ({ ...d, shows: d.shows.map((x) => (x.id === s.id ? { ...x, song: x.from.guid } : x.song === s.from.guid ? { ...x, song: null } : x)) })) : setPicking({ show: s, move: true }))}>{s.from ? 'Use it again' : 'Use for a song'}</button><button className="icon" aria-label={`Remove ${s.name}`} onClick={() => forget(s)}><Icon n="close" size={16} /></button></li>)}</ul></div>}
    {asked && <Sheet title={asked.title} close={() => setAsked(null)}><p>{asked.artist}</p>{asked.state === 'missing' && <p>{about.location ? 'Its file is not here.' : 'Its file is missing.'}</p>}{asked.steady === false && <p className="wrong">Its tempo changes. The show follows only the first tempo.</p>}<div className="foot"><button onClick={() => setAsked(null)}>Cancel</button>{asked.state === 'missing' && asked.guid && asked.ms > 0 && asked.bpm > 0 && <button disabled={!doc.lights.length} onClick={() => { setAsked(null); make(asked); }}>Make it without sound</button>}{asked.state === 'missing' && asked.guid && <button className={doc.lights.length ? 'main' : undefined} onClick={async () => { const s = await attempt(() => api.attach(asked.guid)); if (!s) return; change((d) => ({ ...d, songs: [...d.songs.filter((x) => x.guid !== s.guid), s] })); setAsked(null); make({ ...asked, state: 'none' }); }}>Find file…</button>}{(asked.state !== 'missing' || !asked.guid) && <button className="main" autoFocus disabled={!doc.lights.length} onClick={() => { setAsked(null); make(asked); }}>{asked.state === 'missing' ? 'Find file…' : 'Make a show'}</button>}</div>{!doc.lights.length && <p className="soft">First add your lights, on Stage.</p>}</Sheet>}
  </section>;
}

function Row({ row, i, press, doc, setPicking, remove, picking }) {
  const own = doc.shows.find((s) => s.song && s.song === row.guid), started = own && isEmpty(own), [icon, word] = started ? ['none', 'Empty show'] : MARKS[row.state], id = `row-${i}`;
  return <div className="song" role="listitem" data-i={i} style={{ top: i * ROW }}>
    <button className="open" data-key={row.key} onClick={() => press(row)}><b>{row.title}</b><span>{row.artist}</span><i>{row.bpm ? `${Math.round(row.bpm)} bpm` : ''}</i><i>{row.ms ? time(row.ms) : ''}</i><em className={`mark ${row.state}`}><Icon n={icon} size={16} />{word}{row.state === 'show' && !row.there && <small>· File missing</small>}</em>{row.unsaved && <small className="unsaved" title="Not saved yet">Not saved</small>}</button>
    {(row.state === 'show' || own) && !picking && <><button className="icon" aria-label={`More for ${row.title}`} popoverTarget={id} style={{ anchorName: `--${id}` }}><Icon n="more" size={18} /></button>
      <div id={id} popover="auto" className="menu at" style={{ positionAnchor: `--${id}` }} onClick={(e) => e.currentTarget.hidePopover()}>{own && !own.from && <button onClick={() => setPicking({ show: own, move: false })}>Copy show to another song</button>}<button className="bad" onClick={() => remove(row)}>Remove show</button></div></>}
  </div>;
}

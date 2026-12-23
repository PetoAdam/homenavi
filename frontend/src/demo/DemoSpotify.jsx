import React, { useState, useSyncExternalStore } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBackwardStep, faForwardStep, faHeadphones, faListUl, faMagnifyingGlass, faPause, faPlay, faPlus, faRepeat, faShuffle, faVolumeHigh } from '@fortawesome/free-solid-svg-icons';
import { faSpotify } from '@fortawesome/free-brands-svg-icons';
import WidgetShell from '../components/common/WidgetShell/WidgetShell';
import './DemoSpotify.css';

const tracks = [
  { title: 'Aberystwyth', duration: 174 },
  { title: 'To Where You Are', duration: 258 },
  { title: 'How Great Thou Art', duration: 223 },
];
const initialState = () => ({ index: 0, playing: true, shuffle: false, repeat: false, volume: 65, position: 84, device: 'Living room', queue: [1, 2] });
let state = initialState();
const listeners = new Set();
let ticker;
const subscribe = (listener) => {
  listeners.add(listener);
  if (!ticker) ticker = setInterval(() => {
    if (!state.playing) return;
    if (state.position + 1 >= tracks[state.index].duration) advanceTrack();
    else update({ position: state.position + 1 });
  }, 1000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { clearInterval(ticker); ticker = undefined; }
  };
};
const snapshot = () => state;
function update(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function advanceTrack(manual = false) {
  if (state.repeat && !manual) update({ position: 0 });
  else if (state.queue.length) update({ index: state.queue[0], queue: state.queue.slice(1), position: 0 });
  else update({ index: (state.index + (state.shuffle ? 2 : 1)) % tracks.length, position: 0 });
}

function Player({ expanded = false }) {
  const player = useSyncExternalStore(subscribe, snapshot);
  const track = tracks[player.index];
  const duration = track.duration;
  const changeTrack = (offset) => update({ index: (player.index + (offset > 0 && player.shuffle ? 2 : offset) + tracks.length) % tracks.length, position: 0 });
  const time = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div className={`demo-spotify${expanded ? ' demo-spotify--expanded' : ''}`}>
      <div className="demo-spotify__heading"><span><FontAwesomeIcon icon={faSpotify} /> Spotify <span className={`demo-spotify__eq${player.playing ? ' is-playing' : ''}`} aria-hidden="true"><i /><i /><i /></span></span><span className="demo-spotify__badge">{player.playing ? 'Playing' : 'Paused'}</span></div>
      <div className="demo-spotify__track">
        <img className="demo-spotify__art" src="/demo/to-where-you-are.jpg" alt="To Where You Are album cover" />
        <div className="demo-spotify__copy">
          <strong>{track.title}</strong><span>The Morriston Orpheus Choir</span>
          <div className="demo-spotify__times"><span>{time(player.position)}</span><input className="demo-spotify__progress" type="range" min="0" max={duration} aria-label="Track position" value={player.position} onChange={(event) => update({ position: Number(event.target.value) })} /><span>{time(duration)}</span></div>
          <div className="demo-spotify__controls">
            <button type="button" aria-label="Shuffle" aria-pressed={player.shuffle} onClick={() => update({ shuffle: !player.shuffle })}><FontAwesomeIcon icon={faShuffle} /></button>
            <button type="button" aria-label="Previous track" onClick={() => changeTrack(-1)}><FontAwesomeIcon icon={faBackwardStep} /></button>
            <button className="demo-spotify__play" type="button" aria-label={player.playing ? 'Pause' : 'Play'} onClick={() => update({ playing: !player.playing })}><FontAwesomeIcon icon={player.playing ? faPause : faPlay} /></button>
            <button type="button" aria-label="Next track" onClick={() => advanceTrack(true)}><FontAwesomeIcon icon={faForwardStep} /></button>
            <button type="button" aria-label="Repeat" aria-pressed={player.repeat} onClick={() => update({ repeat: !player.repeat })}><FontAwesomeIcon icon={faRepeat} /></button>
          </div>
        </div>
      </div>
      <div className="demo-spotify__bottom">
        <div className="demo-spotify__volume"><label htmlFor={expanded ? 'spotify-volume-page' : 'spotify-volume-widget'}><FontAwesomeIcon icon={faVolumeHigh} /> Volume</label><input id={expanded ? 'spotify-volume-page' : 'spotify-volume-widget'} type="range" min="0" max="100" value={player.volume} onChange={(event) => update({ volume: Number(event.target.value) })} /></div>
        <div className="demo-spotify__device"><label htmlFor={expanded ? 'spotify-device-page' : 'spotify-device-widget'}>Device</label><div><select id={expanded ? 'spotify-device-page' : 'spotify-device-widget'} value={player.device} onChange={(event) => update({ device: event.target.value })}><option>Living room</option><option>Office</option><option>Bedroom</option></select><FontAwesomeIcon icon={faHeadphones} /></div></div>
      </div>
      <div className="demo-spotify__credit">Simulated · no audio · Cover: <a href="https://commons.wikimedia.org/wiki/File:To_Where_You_Are,_album_cover.jpg" target="_blank" rel="noreferrer">Sain (Recordiau) Cyf.</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a></div>
      {expanded ? <div className="demo-spotify__queue"><h2><FontAwesomeIcon icon={faListUl} /> Queue</h2>{player.queue.length ? player.queue.map((trackIndex, index) => <div className="demo-spotify__queue-item" key={`${trackIndex}-${index}`}><strong>{tracks[trackIndex].title}</strong><span>The Morriston Orpheus Choir</span></div>) : <span>Queue is empty.</span>}</div> : null}
    </div>
  );
}

export function DemoSpotifyWidget(props) {
  return <WidgetShell showHeader={false} flush editMode={props.editMode} onSettings={props.onSettings} onRemove={props.onRemove}><Player /></WidgetShell>;
}

export function DemoSpotifyPage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const search = (event) => {
    event.preventDefault();
    const term = query.trim().toLowerCase();
    setResults(term ? tracks.map((track, index) => ({ ...track, index })).filter((track) => `${track.title} The Morriston Orpheus Choir`.toLowerCase().includes(term)) : []);
  };
  return (
    <div className="demo-spotify-page">
      <section className="demo-spotify demo-spotify--expanded demo-spotify__search" aria-label="Search Spotify">
        <div className="demo-spotify__heading"><span><FontAwesomeIcon icon={faMagnifyingGlass} /> Search</span><span className="demo-spotify__badge">search</span></div>
        <form className="demo-spotify__search-form" onSubmit={search}>
          <input aria-label="Search for a song, artist, or album" placeholder="Search for a song, artist, or album" value={query} onChange={(event) => setQuery(event.target.value)} />
          <button type="submit" disabled={!query.trim()}>Search</button>
        </form>
        {results.length ? results.map((track) => <div className="demo-spotify__search-result" key={track.title}><div><strong>{track.title}</strong><span>The Morriston Orpheus Choir</span></div><div className="demo-spotify__search-actions"><button type="button" onClick={() => { update({ index: track.index, position: 0, playing: true }); setResults([]); setQuery(''); }}><FontAwesomeIcon icon={faPlay} /> Play now</button><button type="button" onClick={() => { update({ queue: [...state.queue, track.index] }); setResults([]); setQuery(''); }}><FontAwesomeIcon icon={faPlus} /> Add to queue</button></div></div>) : <span className="demo-spotify__empty">Search results appear here.</span>}
      </section>
      <Player expanded />
    </div>
  );
}

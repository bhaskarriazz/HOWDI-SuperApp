import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ZPage,ZCard,ZBtn,ZInput,ZNote,ZField,ZChips,ZRow,ZList} from '../zen/ZenKit.jsx';
import MusicBoundary from './MusicBoundary.jsx';
import {moduleSessionReady,moduleSessionKey} from '../zen/sessionRequest.mjs';
import {musicCatalogue,searchMusic} from './provider.mjs';
import {createMusicPlayer} from './player.mjs';import {createMusicLibrary} from './library.mjs';
import {executeMusicCommand} from './voice.mjs';
import './music.css';
const EMPTY=Object.freeze({status:'idle',track:null,position:0,duration:0,volume:1,error:null}),NO_LIBRARY=Object.freeze({kind:'loading',data:null}),noop=()=>()=>{};
const time=n=>`${Math.floor((n || 0)/60)}:${String(Math.floor((n || 0)%60)).padStart(2,'0')}`;
export function MusicExperience({ctx,params={},back}) {
 const [online,setOnline]=useState(()=>navigator.onLine);const onlineRef=useRef(online);onlineRef.current=online;
 useEffect(()=>{const update=()=>{onlineRef.current=navigator.onLine;setOnline(navigator.onLine)};window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 const scope=moduleSessionKey(ctx);
 const audio=useRef(null),[player,setPlayer]=useState(null),[library,setLibrary]=useState(null);
 const [q,setQ]=useState(params.q || ''),[filter,setFilter]=useState({artist:params.artist || '',language:params.language || '',genre:'',collection:'',album:''}),[tab,setTab]=useState('discover'),[list,setList]=useState({kind:'loading',tracks:[]});
 const [playlistName,setPlaylistName]=useState(''),[selectedList,setSelectedList]=useState('');
 useEffect(()=>{const lib=createMusicLibrary(ctx);setLibrary(lib);void lib.load();const p=createMusicPlayer({audio:audio.current,catalogue:musicCatalogue,isCurrent:()=>moduleSessionReady(ctx),onPlayed:id=>{if(ctx.user&&onlineRef.current&&lib.getSnapshot().kind==='ready')void lib.recent(id);}});setPlayer(p);const unregister=params.registerMusicCommands?.(text=>executeMusicCommand(text,{ctx,player:p,catalogue:musicCatalogue,openMusic:filters=>{if(moduleSessionReady(ctx)){setQ(filters.q || '');setFilter({...filters,genre:'',collection:'',album:''});}}}));return()=>{p.dispose();lib.dispose();if(typeof unregister==='function')unregister();};},[scope]);
 const state=useSyncExternalStore(player?.subscribe || noop,player?.getSnapshot || (()=>EMPTY));
 const saved=useSyncExternalStore(library?.subscribe || noop,library?.getSnapshot || (()=>NO_LIBRARY));
 useEffect(()=>{let live=true;setList({kind:'loading',tracks:[]});searchMusic({q,...filter}).then(r=>live&&setList({kind:'ready',tracks:r.tracks}),e=>live&&setList({kind:'error',tracks:[],error:e.message}));return()=>{live=false};},[q,filter]);
 const tracks=list.tracks,all=musicCatalogue.search().tracks;
 const shown=tracks.filter(t=>tab==='favourites'?saved.data?.favourites.includes(t.id):tab==='recent'?saved.data?.recent.includes(t.id):tab==='playlists'?saved.data?.playlists.find(p=>p.code===selectedList)?.tracks.includes(t.id):true);
 const ordered=tab==='recent'?shown.sort((a,b)=>saved.data.recent.indexOf(a.id)-saved.data.recent.indexOf(b.id)):shown;
 const ready=saved.kind==='ready',saving=Boolean(saved.pending);
 const chooser=(key,label)=>{const values=[...new Set(all.map(t=>t[key]).filter(Boolean))];return <ZField label={label}><select disabled={!values.length} aria-label={label} value={filter[key]} onChange={e=>setFilter({...filter,[key]:e.target.value})}><option value="">{values.length?"All":"Not supplied"}</option>{values.map(v=><option key={v}>{v}</option>)}</select></ZField>;};
 return <ZPage title="Free Music" onBack={back}><div className="howdi-music" data-testid="free-music">
 <ZNote>Artist-licensed music with attribution. This starter catalogue is instrumental; regional-language and album metadata are not supplied.</ZNote>
 <ZNote>{online?"Favourites, playlists and recently played are private to your account.":"Offline — buffered music may continue. Search uses the bundled catalogue; saving your library needs a connection."}</ZNote>
 <ZInput aria-label="Search music" placeholder="Song, artist or genre" value={q} onChange={e=>setQ(e.target.value)}/>
 <div className="hm-filters">{chooser('artist','Artist')}{chooser('album','Album')}{chooser('collection','Collection')}{chooser('genre','Genre')}</div>
 {filter.language&&<ZNote>No verified {filter.language} language catalogue is available.<button className="zk-link" onClick={()=>setFilter({...filter,language:''})}>Clear language filter</button></ZNote>}
 <ZChips scroll value={tab} onChange={setTab} items={[["discover","Discover"],["favourites","Favourites"],["playlists","Playlists"],["recent","Recently played"]]}/>
 {!ctx.user&&<ZNote>Sign in to save favourites, playlists and history.<ZBtn full={false} onClick={()=>ctx.requireLogin?.()}>Sign in</ZBtn></ZNote>}
 {ctx.user&&saved.kind==='loading'&&<p role="status">Loading your music library…</p>}
 {saved.kind==='error'&&<ZNote kind="err">{saved.error}<ZBtn full={false} kind="sec" onClick={()=>library.load()}>Retry library</ZBtn></ZNote>}
 {saving&&<p role="status">Saving your music library…</p>}
 {ready&&saved.error&&<ZNote kind="err">{saved.error}</ZNote>}
 {tab==='recent'&&ready&&<ZBtn kind="sec" disabled={!online||saving} onClick={()=>library.clearRecent()}>Clear recently played</ZBtn>}
 {tab==='playlists'&&ready&&<ZCard><ZField label="Playlist name"><ZInput aria-label="Playlist name" maxLength={80} value={playlistName} onChange={e=>setPlaylistName(e.target.value)}/></ZField><ZBtn disabled={!online||saving||!playlistName.trim()||saved.data.playlists.length>=20} onClick={async()=>{if(await library.createPlaylist(playlistName))setPlaylistName('')}}>Create playlist</ZBtn>
 <ZField label="Your playlists"><select aria-label="Your playlists" value={selectedList} onChange={e=>setSelectedList(e.target.value)}><option value="">Choose a playlist</option>{saved.data.playlists.map(p=><option value={p.code} key={p.code}>{p.name}</option>)}</select></ZField>
 {selectedList&&<ZBtn kind="sec" disabled={!online||saving} onClick={async()=>{if(await library.deletePlaylist(selectedList))setSelectedList('')}}>Delete playlist</ZBtn>}</ZCard>}
 {list.kind==='loading'?<p role="status">Loading licensed catalogue…</p>:list.kind==='error'?<ZNote kind="err">{list.error}</ZNote>:!ordered.length?<ZCard><p>{tab==='discover'?'No verified music matches this search.':'No tracks here yet.'}</p></ZCard>:<ZList>{ordered.map(t=><ZCard key={t.id}><ZRow title={t.title} sub={`${t.artist} · ${t.genre} · ${time(t.duration)}`} right={<ZBtn full={false} onClick={()=>player?.play(t.id,{queue:ordered.map(x=>x.id)})}>Play {t.title}</ZBtn>}/>
 <p className="hm-credit">{t.attribution} <a href={t.sourceUrl} target="_blank" rel="noreferrer">Artist source</a></p>
 <div className="hm-actions"><button disabled={!ready||!online||saving} aria-pressed={Boolean(saved.data?.favourites.includes(t.id))} onClick={()=>library.favourite(t.id,!saved.data.favourites.includes(t.id))}>{saved.data?.favourites.includes(t.id)?'Remove favourite':'Favourite'} {t.title}</button>
 {ready&&saved.data.playlists.length>0&&<select disabled={!online||saving} aria-label={`Add ${t.title} to playlist`} value="" onChange={e=>e.target.value&&library.addToPlaylist(e.target.value,t.id)}><option value="">Add to playlist</option>{saved.data.playlists.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select>}
 {tab==='playlists'&&selectedList&&<button disabled={!online||saving} onClick={()=>library.removeFromPlaylist(selectedList,t.id)}>Remove from playlist</button>}</div></ZCard>)}</ZList>}
 <section className="hm-player" aria-label="Music player"><audio ref={audio} preload="metadata" data-testid="music-audio"/>
 <b>{state.track?.title || 'Choose a song'}</b><p className="hm-credit">{state.track?.attribution}</p>
 {state.error&&<p role="alert">{state.error}</p>}<p role="status">{state.status==='loading'?'Loading audio…':state.status==='playing'?'Playing':state.status==='paused'?'Paused':state.status==='ended'?'Track ended':state.status==='blocked'?'Playback needs your permission':''}</p>
 <div className="hm-actions"><button aria-label="Previous track" onClick={()=>player?.previous()} disabled={!state.track}>Previous</button><button aria-label={state.status==='playing'?'Pause music':'Resume music'} disabled={!state.track} onClick={()=>state.status==='playing'?player?.pause():player?.resume()}>{state.status==='playing'?'Pause':'Play'}</button><button aria-label="Next track" onClick={()=>player?.next()} disabled={!state.track}>Next</button></div>
 <label>Seek {time(state.position)} / {time(state.duration)}<input aria-label="Seek" type="range" min="0" max={state.duration || 0} step="0.1" value={Math.min(state.position,state.duration)} disabled={!state.track} onChange={e=>player?.seek(e.target.value)}/></label>
 <label>Volume<input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={state.volume} onChange={e=>player?.volume(e.target.value)}/></label>
 <small>Background playback depends on your browser and OS. No offline download service is enabled; unavailable audio can be retried with Play.</small>
 </section></div></ZPage>;
}
export default function FreeMusic(props) {return <MusicBoundary {...props} component={MusicExperience}/>;}

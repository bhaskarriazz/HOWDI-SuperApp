import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ZSheet,ZBtn,ZNote,ZInput,ZField,ZCard} from '../zen/ZenKit.jsx';
import MusicBoundary from './MusicBoundary.jsx';import {moduleSessionReady,moduleSessionKey} from '../zen/sessionRequest.mjs';
import {musicCatalogue} from './provider.mjs';import {createMusicPlayer} from './player.mjs';
import './music.css';
export const LICENSED_STORY_TRACKS=musicCatalogue.search({usage:'storySync'}).tracks.map(t=>({...t,music_ref:musicCatalogue.selection(t.id).music_ref,tint:'#1F5AF6'}));
const EMPTY=Object.freeze({status:'idle',track:null,error:null}),noop=()=>()=>{};
export function displayStoryMusicLabel(value){try{return musicCatalogue.parseSelection(value)?.track.title || value || '';}catch{return 'Music unavailable';}}
export function storyTrackLabel(track){if(track?.music_ref){musicCatalogue.parseSelection(track.music_ref);return track.music_ref;}return String(track?.title || '').slice(0,120);}
export function LicensedStoryMusicPicker({ctx,selected,onUse,onClose,inline=false}) {
 const [q,setQ]=useState(''),[trackId,setTrackId]=useState(''),[start,setStart]=useState(0),[duration,setDuration]=useState(15),[error,setError]=useState(''),[player,setPlayer]=useState(null);const audio=useRef(null);
 useEffect(()=>{const p=createMusicPlayer({audio:audio.current,catalogue:musicCatalogue,isCurrent:()=>moduleSessionReady(ctx)});setPlayer(p);return()=>p.dispose();},[moduleSessionKey(ctx)]);
 const s=useSyncExternalStore(player?.subscribe || noop,player?.getSnapshot || (()=>EMPTY));
 useEffect(()=>{try{const clip=musicCatalogue.parseSelection(selected);if(clip){setTrackId(clip.track.id);setStart(clip.start);setDuration(clip.duration);}}catch{setError('The selected recording is no longer available.');}},[selected]);
 const tracks=musicCatalogue.search({q,usage:'storySync'}).tracks,chosen=tracks.find(t=>t.id===trackId);
 const selection=()=>musicCatalogue.selection(trackId,Number(start),Number(duration));
 const preview=async()=>{setError('');try{const clip=selection();await player.play(trackId,{selection:clip});}catch(e){setError(e.message)}};
 const use=()=>{setError('');try{if(!ctx.user||!moduleSessionReady(ctx))throw Error('Sign in again before adding Story music.');const clip=selection();onUse?.({...clip.track,music_ref:clip.music_ref});onClose?.();}catch(e){setError(e.message)}};
 const picker = (
 <div className="howdi-music" data-testid="licensed-story-picker"><ZNote>Credit stays with your Story. Only the selected excerpt plays; no unlicensed recording is uploaded.</ZNote>
 <ZInput aria-label="Search Story music" value={q} onChange={e=>setQ(e.target.value)} placeholder="Song or artist"/>
 {!tracks.length&&<p>No cleared Story music matches.</p>}{tracks.map(t=><ZCard key={t.id}><button type="button" aria-pressed={trackId===t.id} onClick={()=>{player?.pause();setTrackId(t.id);setStart(0);setDuration(15);}}>{t.title} · {t.artist}</button><p className="hm-credit">{t.attribution}<a href={t.sourceUrl} target="_blank" rel="noreferrer"> Artist source</a></p></ZCard>)}
 {chosen&&<><ZField label="Clip starts at (seconds)"><ZInput aria-label="Clip starts at (seconds)" type="number" min="0" max={chosen.duration-Number(duration)} step="0.1" value={start} onChange={e=>{player?.pause();setStart(e.target.value)}}/></ZField>
 <ZField label="Clip length (seconds)"><ZInput aria-label="Clip length (seconds)" type="number" min="1" max="30" value={duration} onChange={e=>{player?.pause();setDuration(e.target.value)}}/></ZField>
 <div className="hm-actions"><ZBtn onClick={preview}>Preview clip</ZBtn><ZBtn kind="sec" onClick={()=>player?.pause()}>Pause preview</ZBtn><ZBtn onClick={use}>Use in Story</ZBtn></div></>}
 {(error||s.error)&&<p role="alert">{error || s.error}</p>}<audio ref={audio} preload="none" data-testid="story-preview-audio"/>
 </div>);
 return inline
  ? <section className="zk sc2-music-picker" aria-label="Find more songs">
    <div className="sc2-mh"><h2>Find more songs</h2><button type="button" onClick={onClose}>Close song picker</button></div>
    {picker}
  </section>
  : <ZSheet title="Find more songs" sub="Licensed recordings for your Story" onClose={onClose}>{picker}</ZSheet>;
}
export function StoryMusicPlayback({ctx,value,compact=false}) {
 const audio=useRef(null),[player,setPlayer]=useState(null),[details,setDetails]=useState(false);let clip=null;try{clip=musicCatalogue.parseSelection(value);}catch{}
 useEffect(()=>{const p=createMusicPlayer({audio:audio.current,catalogue:musicCatalogue,isCurrent:()=>moduleSessionReady(ctx)});setPlayer(p);return()=>p.dispose();},[moduleSessionKey(ctx),value]);
 const state=useSyncExternalStore(player?.subscribe || noop,player?.getSnapshot || (()=>EMPTY));
 const controls=!clip?<small>{value?.startsWith('HOWDI-MUSIC:')?'Music unavailable':value?`♫ ${value} · label only`:''}</small>:<>
 <b>{clip.track.title}</b><p className="hm-credit">{clip.attribution} <a href={clip.track.sourceUrl} target="_blank" rel="noreferrer">Artist source</a></p>
 <ZBtn full={false} onClick={()=>state.status==='playing'?player?.pause():player?.play(clip.track.id,{selection:clip})}>{state.status==='playing'?'Pause Story music':'Play Story music'}</ZBtn>
 {state.error&&<p role="alert">{state.error}</p>}</>;
 return <div className={compact?'hm-story-compact':'howdi-music zk hm-story-player'} data-testid="licensed-story-playback">
 {compact&&clip?<><button type="button" className="hm-story-chip" aria-label={`Story music: ${clip.track.title}`} onClick={()=>{if(moduleSessionReady(ctx))setDetails(true)}}>♫ {clip.track.title}</button>{details&&<ZSheet title="Story music" onClose={()=>{player?.pause();setDetails(false)}}><div className="howdi-music">{controls}</div></ZSheet>}</>:controls}
 <audio ref={audio} preload="none" data-testid="story-playback-audio"/>
 </div>;

}
function PickerScreen({ctx,params}) {return <LicensedStoryMusicPicker ctx={ctx} selected={params.selected} onUse={params.onUse} onClose={params.onClose}/>;}
function PlaybackScreen({ctx,params}) {return <StoryMusicPlayback ctx={ctx} value={params.value} compact={Boolean(params.compact)}/>;}
export const StoryPickerEntry=props=><MusicBoundary {...props} title="Story music" component={PickerScreen}/>;
export const StoryPlaybackEntry=props=><MusicBoundary {...props} title="Story music" component={PlaybackScreen}/>;

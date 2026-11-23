// Reuses exact reviewed PR83 catalogue/player; no new recordings, rights, APIs or credentials.
import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {LICENSED_STORY_TRACKS,LicensedStoryMusicPicker,StoryMusicPlayback,displayStoryMusicLabel,storyTrackLabel} from '../music/StoryMusic.jsx';
import {createMusicPlayer} from '../music/player.mjs';import {musicCatalogue} from '../music/provider.mjs';
import {ZSheet} from '../zen/ZenKit.jsx';
import {captureCustomerScope,customerScopeKey} from './customerScope.mjs';
import './story-licensed-music.css';
export {LICENSED_STORY_TRACKS,storyTrackLabel};
const empty=Object.freeze({status:'idle',track:null,error:null}),noop=()=>()=>{};let layers=0;
function MusicLayer({children}){
 useLayoutEffect(()=>{layers++;document.body.classList.add('cw2-story-music-open');return()=>{if(--layers===0)document.body.classList.remove('cw2-story-music-open')}},[]);
 return <div onKeyDownCapture={e=>{const sheet=e.target.closest?.('.zk-sheet-bg');if(e.key==='Escape'&&sheet?.querySelector('.howdi-music')){e.preventDefault();e.stopPropagation();sheet.querySelector('button[aria-label="Close"]')?.click()}}}>{children}</div>;
}
function context(scope){return {user:scope.phase==='signed_in'?{public_username:scope.handle}:null,sessionBoundary:scope.boundary,authPhase:scope.phase,isLiveInstance:scope.isCurrent,isCurrentBoundary:b=>b===scope.boundary&&scope.isCurrent()};}
export function LicensedPicker({scope,selected,onUse,onClose,inline=false}){
 const picker=<LicensedStoryMusicPicker ctx={context(scope)} selected={selected} onClose={onClose} onUse={track=>{if(scope.isCurrent())onUse(track)}} inline={inline}/>;
 return inline ? picker : <MusicLayer>{picker}</MusicLayer>;
}
export function useLicensedStoryPreview(scope){
 const[player,setPlayer]=useState(null);const current=useRef(null);
 useEffect(()=>{const audio=document.createElement('audio'),p=createMusicPlayer({audio,catalogue:musicCatalogue,isCurrent:scope.isCurrent});current.current=p;setPlayer(p);return()=>{p.dispose();current.current=null}},[scope]);
 const state=useSyncExternalStore(player?.subscribe||noop,player?.getSnapshot||(()=>empty));
 return {state,stop:()=>current.current?.pause(),async preview(track){if(!scope.isCurrent()||!current.current)throw Error('Open this story again before playing music.');if(state.status==='playing'&&state.track?.id===track.id){current.current.pause();return}const clip=musicCatalogue.selection(track.id,0,15);await current.current.play(track.id,{selection:clip})}};
}
function JourneyMusic({scope,value,onActive}){
 const[origin]=useState(()=>captureCustomerScope(scope)),[open,setOpen]=useState(false);
 useEffect(()=>{onActive?.(open);return()=>onActive?.(false)},[open,onActive]);
 if(!origin.isCurrent())return <span className="jy-music">♫ {displayStoryMusicLabel(value)}</span>;
 return <MusicLayer><button type="button" className="jy-music" aria-label={`Story music: ${displayStoryMusicLabel(value)}`} onClick={()=>{if(origin.isCurrent())setOpen(true)}}>♫ {displayStoryMusicLabel(value)}</button>{open&&<ZSheet title="Story music" onClose={()=>setOpen(false)}><StoryMusicPlayback ctx={context(origin)} value={value}/></ZSheet>}</MusicLayer>;
}
export function LicensedJourneyMusic(props){return <JourneyMusic key={`${customerScopeKey(props.scope)}:${props.value}`} {...props}/>}

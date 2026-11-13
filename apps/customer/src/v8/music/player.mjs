// One caller-origin player. No auth token/header, user identity or audio bytes are persisted.
let activeMedia=null;
export function createMusicPlayer({audio,catalogue,isCurrent,onPlayed=()=>{},mediaSession=globalThis.navigator?.mediaSession,timers=globalThis,documentRef=globalThis.document}) {
 let disposed=false,generation=0,queue=[],index=-1,clip=null;const ownerToken=Symbol();
 let state=Object.freeze({status:'idle',track:null,position:0,duration:0,volume:audio.volume,error:null});
 const listeners=new Set(),events=[];let mediaOwner=false;
 const valid=()=>{try{return !disposed&&isCurrent()===true}catch{return false}};
 const emit=changes=>{state=Object.freeze({...state,...changes});for(const f of listeners)f();};
 function releaseMedia(){if(activeMedia?.token!==ownerToken)return;for(const n of Object.keys(handlers))try{mediaSession.setActionHandler(n,null);}catch{}try{mediaSession.metadata=null;}catch{}activeMedia=null;}
 const clear=()=>{generation++;releaseMedia();audio.pause();audio.removeAttribute('src');audio.load();clip=null;queue=[];index=-1;emit({status:'idle',track:null,position:0,duration:0,error:null});};
 function fence(){if(valid())return true;clear();return false;}
 function listen(name,fn){audio.addEventListener(name,fn);events.push([name,fn]);}
 listen('timeupdate',()=>{if(!fence())return;if(clip && audio.currentTime>=clip.start+clip.duration){audio.pause();emit({status:'paused',position:audio.currentTime});return;}emit({position:audio.currentTime});});
 listen('loadedmetadata',()=>{if(!fence())return;emit({duration:Number.isFinite(audio.duration)?audio.duration:state.track?.duration || 0});if(clip)audio.currentTime=clip.start;});
 listen('playing',()=>{if(fence())emit({status:'playing',error:null});});
 listen('waiting',()=>{if(fence())emit({status:'loading'});});
 listen('pause',()=>{if(valid()&&state.track&&state.status!=='error')emit({status:'paused'});});
 listen('error',()=>{if(valid())emit({status:'error',error:'Audio is unavailable. Retry or choose another track.'});});
 listen('ended',()=>{if(!fence())return;if(clip){emit({status:'paused'});return;}if(index+1<queue.length)void play(queue[++index],{queue,index});else emit({status:'ended',position:state.duration});});
 async function play(id,{queue:nextQueue=[id],index:nextIndex=0,selection=null}={}) {
  if(!fence())return false;
  let track;try{track=catalogue.resolve(id,selection?'storySync':'playback');if(documentRef?.visibilityState==='hidden')catalogue.resolve(id,'background');if(selection)selection=catalogue.selection(id,selection.start,selection.duration);}catch(e){clear();emit({status:'error',error:e.message});return false;}
  const n=++generation;audio.pause();queue=nextQueue.filter(x=>{try{catalogue.resolve(x);return true}catch{return false}});index=queue.indexOf(id);if(index<0){queue=[id];index=0;}
  clip=selection;audio.src=track.audioUrl;audio.currentTime=selection?.start || 0;
  emit({status:'loading',track,position:selection?.start || 0,duration:track.duration,error:null});
  try{if(!fence())return false;activateMedia(track);await audio.play();if(!valid()||n!==generation){if(n===generation)clear();return false;}emit({status:'playing'});onPlayed(track.id);return true;}
  catch(e){if(valid()&&n===generation)emit({status:e.name==='NotAllowedError'?'blocked':'error',error:e.name==='NotAllowedError'?'Tap Play to allow audio playback.':'Audio could not play. Check your connection and retry.'});return false;}
 }
 async function resume(){if(!fence()||!state.track)return false;const n=generation;try{catalogue.resolve(state.track.id,clip?'storySync':'playback');if(documentRef?.visibilityState==='hidden')catalogue.resolve(state.track.id,'background');activateMedia(state.track);if(state.status==='error'||audio.error){audio.load();audio.currentTime=clip?.start || 0;}await audio.play();if(n!==generation||!fence())return false;emit({status:'playing',error:null});return true;}catch(e){if(valid()&&n===generation)emit({status:e.name==='NotAllowedError'?'blocked':'error',error:e.code?e.message:e.name==='NotAllowedError'?'Tap Play to resume.':'Audio could not resume. Check your connection and retry.'});return false;}}
 const pause=()=>{if(!fence())return false;audio.pause();emit({status:'paused'});return true;};
 const seek=value=>{if(!fence()||!state.track)return false;const p=Number(value);if(!Number.isFinite(p))return false;audio.currentTime=Math.min(clip?clip.start+clip.duration:state.duration,Math.max(clip?.start || 0,p));emit({position:audio.currentTime});return true;};
 const volume=value=>{if(!fence())return false;const v=Number(value);if(!Number.isFinite(v))return false;audio.volume=Math.min(1,Math.max(0,v));emit({volume:audio.volume});return true;};
 const step=n=>{if(!fence()||index+n<0||index+n>=queue.length)return false;return play(queue[index+n],{queue,index:index+n});};
 const visibility=()=>{if(!fence()||!state.track||documentRef?.visibilityState!=='hidden')return;try{catalogue.resolve(state.track.id,'background');}catch{audio.pause();emit({status:'paused',error:'Background playback is not cleared for this recording.'});}};
 documentRef?.addEventListener?.('visibilitychange',visibility);
 const timer=timers.setInterval(()=>{if(!valid()&&(state.track || audio.getAttribute('src')))clear();},100);
 // MediaSession is an optional OS integration. Autoplay/OS background guarantees are never assumed.
 const handlers={play:resume,pause,previoustrack:()=>step(-1),nexttrack:()=>step(1),seekto:d=>seek(d.seekTime)};
 function activateMedia(track){
  if(activeMedia?.token!==ownerToken)activeMedia?.pause();
  if(!mediaSession?.setActionHandler)return;
  try{for(const [name,fn]of Object.entries(handlers))mediaSession.setActionHandler(name,fn);
    const info={title:track.title,artist:track.artist,album:track.album || track.collection || 'HOWDI Free Music'};
    if(typeof globalThis.MediaMetadata==='function')mediaSession.metadata=new globalThis.MediaMetadata(info);
    mediaOwner=true;activeMedia={token:ownerToken,pause:()=>audio.pause()};
  }catch{/* Native playback still works without OS integration. */}
 }

 return {play,resume,pause,seek,volume,next:()=>step(1),previous:()=>step(-1),getSnapshot:()=>state,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f);},dispose(){if(disposed)return;clear();disposed=true;timers.clearInterval(timer);documentRef?.removeEventListener?.('visibilitychange',visibility);for(const [n,f]of events)audio.removeEventListener(n,f);if(mediaOwner)releaseMedia();listeners.clear();}};
}

import {sessionRequests,moduleSessionReady} from '../zen/sessionRequest.mjs';
export function createMusicLibrary(ctx) {
 const api=sessionRequests(ctx).api;let live=true,loaded=false,version=0,doc=null,tail=Promise.resolve(),pending=0;
 const active=()=>live&&Boolean(ctx.user)&&moduleSessionReady(ctx);
 const check=()=>{if(!active())throw Object.assign(new Error('Your session changed. Reopen Music.'),{code:'SESSION_CHANGED'});};
 const notify=new Set();let state={kind:ctx.user?'loading':'guest',data:null,error:null,pending:0};
 const emit=x=>{state={...state,...x};for(const f of notify)f();};
 async function load(){if(!ctx.user)return;try{check();emit({kind:'loading',data:null});const r=await api('/api/music/library');check();if(!Number.isInteger(r.version)||!Array.isArray(r.library?.favourites)||!Array.isArray(r.library?.playlists)||!Array.isArray(r.library?.recent))throw Error('Invalid music library response.');version=r.version;doc=structuredClone(r.library);loaded=true;emit({kind:'ready',data:structuredClone(doc),error:null});}catch(e){if(active()){loaded=false;emit({kind:'error',data:null,error:e.message || 'Your music library is unavailable.'});}}}
 function mutate(update){
  if(!active())return Promise.resolve(false);
  if(pending>=20){emit({error:"Wait for the current library save before making more changes."});return Promise.resolve(false);}
  pending++;emit({pending});
  const job=tail.then(async()=>{check();if(!loaded)throw Error('Load your music library before saving.');const next=update(structuredClone(doc));check();const r=await api('/api/music/library',{method:'PUT',body:{expected_version:version,library:next}});check();if(r.version!==version+1||!Array.isArray(r.library?.favourites)||!Array.isArray(r.library?.playlists)||!Array.isArray(r.library?.recent))throw Error('Save was not confirmed. Reload before retrying.');version=r.version;doc=structuredClone(r.library);emit({kind:'ready',data:structuredClone(doc),error:null});return true;});
  tail=job.catch(e=>{if(active()){if(e.status===409||e.sent){loaded=false;emit({kind:'error',data:null,error:e.sent?'The save was not confirmed. Reload your library before trying again.':'Your library changed elsewhere. Reload before saving again.'});}else emit({error:e.message || 'Music library save failed.'});}}).finally(()=>{pending=Math.max(0,pending-1);if(active())emit({pending});});return tail;
 }
 return {load,subscribe:f=>{notify.add(f);return()=>notify.delete(f)},getSnapshot:()=>state,
 favourite:(id,on)=>mutate(d=>({...d,favourites:on?[...new Set([...d.favourites,id])]:d.favourites.filter(x=>x!==id)})),
 createPlaylist:name=>mutate(d=>({...d,playlists:[...d.playlists,{code:'MPL-'+crypto.randomUUID(),name:name.trim(),tracks:[]}]})),
 addToPlaylist:(code,id)=>mutate(d=>({...d,playlists:d.playlists.map(p=>p.code===code?{...p,tracks:[...new Set([...p.tracks,id])]}:p)})),
 removeFromPlaylist:(code,id)=>mutate(d=>({...d,playlists:d.playlists.map(p=>p.code===code?{...p,tracks:p.tracks.filter(x=>x!==id)}:p)})),
 deletePlaylist:code=>mutate(d=>({...d,playlists:d.playlists.filter(p=>p.code!==code)})),
 clearRecent:()=>mutate(d=>({...d,recent:[]})),
 recent:id=>mutate(d=>({...d,recent:[id,...d.recent.filter(x=>x!==id)].slice(0,50)})),
 dispose(){live=false;doc=null;loaded=false;notify.clear();state={kind:'closed',data:null,error:null};}};
}

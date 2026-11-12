// Reviewed catalogue adapter: callers supply a published ledger, never arbitrary URLs.
const fail=(code,message,status=403)=>{throw Object.assign(new Error(message),{code,status});};
const licences=new Set(['CC-BY-4.0','CC0-1.0']);
export function createCatalogue(manifest) {
 const tracks=structuredClone(manifest.tracks || []);
 const rows=new Map(tracks.map(t=>[t.id,t]));
 function resolve(id,usage='playback',country='IN') {
  const t=rows.get(id);if(!t)fail('TRACK_NOT_FOUND','This track is unavailable.',404);
  const r=t.rights;
  if(!r || r.status!=='enabled' || !licences.has(t.licence) || r.recording!==true || r.composition!==true || !r.reviewedAt || !r.evidence?.length || !t.attribution || !t.licenceUrl)fail('RIGHTS_UNAVAILABLE','This recording’s rights are not cleared.');
  if(!['playback','storySync','background','offlineCache','redistribute'].includes(usage) || r[usage]!==true)fail('USAGE_NOT_CLEARED','This recording is not cleared for that use.');
  if(r.redistribute!==true)fail('USAGE_NOT_CLEARED','This local recording is not cleared for redistribution.');
  if(!Array.isArray(r.territories) || (!r.territories.includes('*')&&!r.territories.includes(country)))fail('REGION_UNAVAILABLE','This recording is unavailable in your region.');
  if(!/^\/music\/audio\/[A-Z0-9]+\.mp3$/.test(t.audioUrl) || !Number.isFinite(t.duration) || t.duration<=0)fail('TRACK_UNAVAILABLE','This audio asset is unavailable.',503);
  return structuredClone(t);
 }
 function search({q='',artist='',album='',collection='',genre='',language='',limit=24,offset=0,usage='playback',country='IN'}={}) {
  const norm=x=>String(x || '').trim().toLocaleLowerCase();const needle=norm(q).slice(0,120);
  const all=tracks.flatMap(t=>{try{return [resolve(t.id,usage,country)]}catch{return []}}).filter(t=>(!needle||[t.title,t.artist,t.album,t.collection,t.genre].some(x=>norm(x).includes(needle)))&&[['artist',artist],['album',album],['collection',collection],['genre',genre],['language',language]].every(([key,val])=>!val || norm(t[key])===norm(val)));
  const start=Math.max(0,Math.floor(Number(offset)||0)),size=Math.min(50,Math.max(1,Math.floor(Number(limit)||24)));
  return {tracks:all.slice(start,start+size),total:all.length,offset:start,limit:size};
 }
 function selection(id,start=0,seconds=15) {
  const t=resolve(id,'storySync'),a=Number(start),n=Number(seconds);
  if(!Number.isFinite(a)||!Number.isFinite(n)||a<0||n<1||n>30||a+n>t.duration)fail('INVALID_MUSIC_CLIP','Choose a 1–30 second clip inside this recording.',400);
  const from=Math.round(a*1000)/1000,duration=Math.round(n*1000)/1000;
  return {music_ref:`HOWDI-MUSIC:v1:${t.id}:${from}:${duration}`,track:t,start:from,duration,attribution:t.attribution+' Story excerpt: '+from+'–'+(from+duration)+' seconds; synchronized with Story media.'};
 }
 function parseSelection(label) {
  if(typeof label!=='string' || !label.startsWith('HOWDI-MUSIC:'))return null; // Legacy mood label never implies playable audio.
  const m=label.match(/^HOWDI-MUSIC:v1:(KM-[A-Z0-9]+):(\d+(?:\.\d{1,3})?):(\d+(?:\.\d{1,3})?)$/);
  if(!m || label.length>120)fail('INVALID_MUSIC_CLIP','This Story music reference is invalid.',400);
  return selection(m[1],Number(m[2]),Number(m[3]));
 }
 return {resolve,search,selection,parseSelection};
}

'use strict';
const manifest=require('../shared/music/catalogue.json');
const adapter=import('../shared/music/catalogue.mjs').then(m=>m.createCatalogue(manifest));
const fail=(status,code,message)=>{throw Object.assign(new Error(message),{status,code});};
const EMPTY=()=>({favourites:[],playlists:[],recent:[]});
async function normaliseLibrary(input){
 if(!input || typeof input!=='object'||Array.isArray(input)||Buffer.byteLength(JSON.stringify(input))>65536)fail(400,'INVALID_LIBRARY','Invalid music library.');
 const cat=await adapter;
 const ids=(list,max)=>{if(!Array.isArray(list)||list.length>max||new Set(list).size!==list.length)fail(400,'INVALID_LIBRARY','Invalid track list.');for(const id of list){if(typeof id!=='string')fail(400,'INVALID_LIBRARY','Invalid track.');cat.resolve(id);}return [...list];};
 if(!Array.isArray(input.playlists)||input.playlists.length>20)fail(400,'INVALID_LIBRARY','Use at most 20 playlists.');
 const codes=new Set();
 const playlists=input.playlists.map(p=>{if(!p || typeof p.code!=='string'||!/^MPL-[0-9a-f-]{36}$/i.test(p.code)||codes.has(p.code)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||/[\x00-\x1f]/.test(p.name))fail(400,'INVALID_LIBRARY','Use a unique playlist and a name of up to 80 characters.');codes.add(p.code);return {code:p.code,name:p.name.trim(),tracks:ids(p.tracks,200)};});
 return {favourites:ids(input.favourites,200),playlists,recent:ids(input.recent,50)};
}
async function normaliseStoryMusic(label){
 const value=String(label || '').slice(0,120);if(String(label || '').length>120)fail(400,'INVALID_MUSIC_CLIP','Music label is too long.');
 if(value.startsWith('HOWDI-MUSIC:'))return (await adapter).parseSelection(value).music_ref;
 return value; // Legacy labels are retained as labels only and never trigger audio.
}
function createMusic({pool,getUser,getBody,sendJSON}){
 return {async handle(req,res,url){
  const p=url.pathname;if(!['/api/music/catalogue','/api/music/library'].includes(p))return false;
  res.setHeader('Cache-Control','no-store');
  try{
   if(p==='/api/music/catalogue'){
    if(req.method!=='GET')fail(405,'METHOD_NOT_ALLOWED','This method is unavailable.');
    const opts=Object.fromEntries(['q','artist','album','collection','genre','language','limit','offset'].map(k=>[k,url.searchParams.get(k)||undefined]));
    return sendJSON(res,200,{status:'success',...(await adapter).search(opts)}),true;
   }
   const user=await getUser(req);if(!user?.id)fail(401,'LOGIN_REQUIRED','Sign in to use your music library.');
   if(req.method==='GET'){
    const row=(await pool.query('SELECT version,document FROM howdi_music_libraries WHERE user_id=$1',[user.id])).rows[0];
    // Removed/revoked music must not keep playing through an old private library.
    sendJSON(res,200,{status:'success',version:row?.version || 0,library:row?.document || EMPTY()});return true;
   }
   if(req.method==='PUT'){
    const b=await getBody(req);if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_LIBRARY','Invalid music library request.');if(!Number.isSafeInteger(b.expected_version)||b.expected_version<0||b.expected_version>2147483646)fail(400,'INVALID_VERSION','Reload the library before saving.');
    const document=await normaliseLibrary(b.library);
    const row=(await pool.query(`INSERT INTO howdi_music_libraries(user_id,version,document) SELECT $1,1,$2::jsonb WHERE $3=0
      ON CONFLICT(user_id) DO UPDATE SET document=EXCLUDED.document,version=howdi_music_libraries.version+1,updated_at=now()
      WHERE howdi_music_libraries.version=$3 RETURNING version,document`,[user.id,JSON.stringify(document),b.expected_version])).rows[0];
    // For existing rows with expected_version>0 use a direct guarded update (never insert another actor's row).
    if(!row && b.expected_version>0){
      const updated=(await pool.query('UPDATE howdi_music_libraries SET document=$2::jsonb,version=version+1,updated_at=now() WHERE user_id=$1 AND version=$3 RETURNING version,document',[user.id,JSON.stringify(document),b.expected_version])).rows[0];
      if(updated){sendJSON(res,200,{status:'success',version:updated.version,library:updated.document});return true;}
    }
    if(!row)fail(409,'LIBRARY_CHANGED','Your library changed elsewhere. Reload before saving again.');
    sendJSON(res,200,{status:'success',version:row.version,library:row.document});return true;
   }
   fail(405,'METHOD_NOT_ALLOWED','This method is unavailable.');
  }catch(e){
   const unavailable=['42P01','42501'].includes(e.code);
   sendJSON(res,unavailable?503:e.status || 500,{status:'error',code:unavailable?'MUSIC_LIBRARY_UNAVAILABLE':e.status?e.code:'MUSIC_FAILED',message:unavailable?'Your music library is not available yet. Playback remains available.':e.status?e.message:'Music could not be loaded. Retry later.'});return true;
  }
 }};
}
module.exports={createMusic,normaliseLibrary,normaliseStoryMusic};

import {moduleSessionReady} from '../zen/sessionRequest.mjs';
export function parseMusicCommand(input) {
 const text=String(input || '').trim().replace(/^hey\s+howdi[,!.]?\s*/i,'').replace(/[.!?]+$/,'').trim();
 if(/^play (?:songs|music)$/i.test(text))return {action:'play',q:''};
 if(/^open (?:the )?music(?: player)?$/i.test(text))return {action:'open'};
 if(/^(?:pause|pause (?:the )?(?:music|playback))$/i.test(text))return {action:'pause'};
 if(/^(?:resume|resume (?:the )?(?:music|playback))$/i.test(text))return {action:'resume'};
 if(/^(?:next|next (?:song|track))$/i.test(text))return {action:'next'};
 if(/^(?:previous|previous (?:song|track))$/i.test(text))return {action:'previous'};
 let m;if((m=text.match(/^(?:play|search)(?: songs| music)? in (.+)$/i)))return {action:'search',language:m[1].trim()};
 if((m=text.match(/^(?:play|search)(?: songs| music)? by (.+)$/i)))return {action:'search',artist:m[1].trim()};
 if((m=text.match(/^(?:play|search)(?: for)? (.+)$/i)))return {action:text.toLowerCase().startsWith('play ')?'play':'search',q:m[1].trim()};
 return null;
}
export async function executeMusicCommand(input,{ctx,player,catalogue,openMusic}) {
 const intent=typeof input==='string'?parseMusicCommand(input):input;
 if(!intent)return {handled:false};if(!moduleSessionReady(ctx))return {handled:true,status:'session_changed'};
 if(intent.action==='open'){openMusic?.({});return {handled:true,status:'opening'};}
 if(['pause','resume','next','previous'].includes(intent.action))return {handled:true,status:await player?.[intent.action]?.()?'applied':'unavailable'};
 if(!['play','search'].includes(intent.action))return {handled:false};
 const result=catalogue.search(intent);if(!moduleSessionReady(ctx))return {handled:true,status:'session_changed'};
 if(intent.action==='search'){openMusic?.(intent);return {handled:true,status:result.total?'opening':'no_match',count:result.total};}
 if(!result.tracks.length)return {handled:true,status:'no_match'};
 if(!player){openMusic?.(intent);return {handled:true,status:'opening'};}
 return {handled:true,status:await player.play(result.tracks[0].id,{queue:result.tracks.map(t=>t.id)})?'playing':'playback_blocked'};
}

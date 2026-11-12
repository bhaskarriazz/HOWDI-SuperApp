'use strict';
const net=require('node:net');const {createJsonSource,fault}=require('./json-source.cjs');
const LANGUAGES=['','English','Telugu','Hindi','Tamil','Kannada','Marathi'];
function safeURL(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||net.isIP(u.hostname)||u.hostname.includes(':')||!u.hostname.includes('.')||/(?:^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname))return null;return u.href;}catch{return null;}}
function seenDate(s){const m=String(s||'').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);if(!m)return null;const v=`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;return Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace('.000Z','Z')===v?v:null;}
function normaliseArticles(rows){if(!Array.isArray(rows))throw fault(502,'INVALID_PROVIDER_DATA','Invalid news source response.');const seen=new Set();return rows.slice(0,100).flatMap(r=>{const url=safeURL(r.url);if(!url||seen.has(url)||typeof r.title!=='string'||!r.title.trim())return [];seen.add(url);return [{title:r.title.trim().slice(0,300),url,domain:new URL(url).hostname,seenAt:seenDate(r.seendate),language:typeof r.language==='string'?r.language.slice(0,40):null,sourceCountry:typeof r.sourcecountry==='string'?r.sourcecountry.slice(0,80):null}]});}
function createNews(options={}){
 const read=createJsonSource({base:'https://api.gdeltproject.org/api/v2/doc/',ttl:90000,minGap:6000,maxCalls:120,windowMs:900000,...options});
 return {async search({q='India',language='',timespan='24h'}={}){
  q=String(q).trim();if(q.length<3||q.length>120||/[\x00-\x1f]/.test(q))throw fault(400,'INVALID_QUERY','Search with 3–120 characters.');
  if(!LANGUAGES.includes(language)||!['24h','7d'].includes(timespan))throw fault(400,'INVALID_FILTER','Choose an available language and time range.');
  const query='"'+q.replace(/["\\]/g,' ')+'"'+(language?' sourcelang:'+language.toLowerCase():'');
  const r=await read('doc',{query,mode:'artlist',format:'json',maxrecords:30,timespan,sort:'datedesc'});
  if(!r.data||typeof r.data!=='object'||!Array.isArray(r.data.articles))throw fault(502,'INVALID_PROVIDER_DATA','The news source returned an invalid response.');
  return {provider:'GDELT Project',sourceUrl:'https://www.gdeltproject.org/',fetchedAt:r.fetchedAt,cached:r.cached,articles:normaliseArticles(r.data.articles),contentMode:'headline-links-only'};
 }};
}
module.exports={createNews,normaliseArticles,safeURL,LANGUAGES};

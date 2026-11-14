'use strict';
const {createJsonSource,fault}=require('./json-source.cjs');
const STATES=['Maharashtra','Uttar Pradesh','Punjab','Madhya Pradesh','Karnataka'];
const clean=(s,max=100)=>String(s||'').trim().slice(0,max);
const priceValue=v=>((typeof v==='number'||(typeof v==='string'&&v.trim()!==''))&&Number.isFinite(Number(v)))?Number(v):NaN;
function date(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw fault(400,'INVALID_DATE','Use a valid YYYY-MM-DD date.');return s;}
function normalisePrices(rows){if(!Array.isArray(rows))throw fault(502,'INVALID_PROVIDER_DATA','Invalid market price data.');return rows.slice(0,500).map(r=>{let arrival;try{arrival=date(String(r.arrival_date||''))}catch{throw fault(502,'INVALID_PROVIDER_DATA','Invalid source observation date.');}const min=priceValue(r.min_price),max=priceValue(r.max_price),modal=priceValue(r.modal_price);if(![min,max,modal].every(Number.isFinite)||min<0||max<min||modal<min||modal>max||!r.market||!r.commodity)throw fault(502,'INVALID_PROVIDER_DATA','Invalid market price data.');return {state:clean(r.state),district:clean(r.district),market:clean(r.market),commodity:clean(r.commodity),variety:clean(r.variety),grade:clean(r.grade),arrival_date:arrival,min_price:min,max_price:max,modal_price:modal,unit:'INR/quintal'};});}
function createMandi(options={}){
 const read=createJsonSource({base:'https://mandi-api.onrender.com/v1/',maxCalls:60,ttl:300000,...options});
 return {async get(kind,params={}){
  if(!['states','markets','commodities','prices','history'].includes(kind))throw fault(404,'NOT_FOUND','This market operation is unavailable.');
  const p={};for(const k of ['state','market','commodity','variety'])if(params[k])p[k]=clean(params[k]);
  if(p.state&&!STATES.includes(p.state))throw fault(400,'UNSUPPORTED_STATE','This source currently covers five states; Telangana is not included.');
  if(['markets','history'].includes(kind)&&!p.state)throw fault(400,'STATE_REQUIRED','Choose a supported state.');
  if(kind==='history'&&!p.commodity)throw fault(400,'CROP_REQUIRED','Choose a crop for history.');
  if(kind==='prices'&&!p.state&&!p.commodity)throw fault(400,'FILTER_REQUIRED','Choose a state or crop.');
  for(const k of ['date','from','to'])if(params[k])p[k]=date(params[k]);if(p.from&&p.to&&p.from>p.to)throw fault(400,'INVALID_DATE','History end must follow the start.');
  const result=await read(kind==='history'?'prices/history':kind,p,['states','markets','commodities'].includes(kind)?86400000:300000);
  const x=result.data;if(x.success!==true||!Array.isArray(x.data))throw fault(502,'INVALID_PROVIDER_DATA','The market source returned an invalid response.');
  let rows;
  if(kind==='states'){if(x.data.some(s=>typeof s!=='string'))throw fault(502,'INVALID_PROVIDER_DATA','Invalid state list.');rows=x.data.filter(s=>STATES.includes(s));}
  else if(kind==='commodities'){if(x.data.some(s=>typeof s!=='string'))throw fault(502,'INVALID_PROVIDER_DATA','Invalid crop list.');rows=x.data.map(s=>clean(s)).slice(0,300);}
  else if(kind==='markets')rows=x.data.slice(0,500).map(m=>({market:clean(m.market),district:clean(m.district)}));
  else if(kind==='prices')rows=normalisePrices(x.data);
  else rows=x.data.slice(0,500).map(r=>{const day=date(String(r.date||r.arrival_date||'')),price=priceValue(r.avg_modal_price??r.average_modal_price??r.modal_price);if(!Number.isFinite(price)||price<0)throw fault(502,'INVALID_PROVIDER_DATA','Invalid market history.');return {date:day,modal_price:price,aggregation:(r.avg_modal_price!=null||r.average_modal_price!=null)?'average_modal':'modal',unit:'INR/quintal'}});
  return {provider:'Mandi Price API',source:'data.gov.in market data via Mandi Price API',sourceUrl:'https://www.data.gov.in/',licence:'GODL-India (government data)',licenceUrl:'https://data.gov.in/Godl',fetchedAt:result.fetchedAt,cached:result.cached,providerFetchedAt:x.meta?.latest_fetched_at || null,coverage:STATES,rows};
 }};
}
module.exports={createMandi,normalisePrices,STATES};

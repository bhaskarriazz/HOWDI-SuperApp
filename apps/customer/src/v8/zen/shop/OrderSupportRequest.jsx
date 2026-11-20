import {useRef, useState} from 'react';
import {ZArea, ZBtn, ZCard, ZNote} from '../ZenKit.jsx';
import {useLoad, Loading, ErrorBox} from './shared.jsx';
import {moduleSessionReady} from '../sessionRequest.mjs';

// A support case is a request for staff review, never an order/courier/refund mutation.
export default function OrderSupportRequest({ctx, order, kind, instruction = ''}) {
  const categories=useLoad(()=>ctx.api('/api/support/categories'),[ctx]);
  const [category,setCategory]=useState(''), [note,setNote]=useState(''), [busy,setBusy]=useState(false);
  const [error,setError]=useState(''), [ticket,setTicket]=useState(null), [uncertain,setUncertain]=useState(false);
  const request=useRef(null), lock=useRef(false);
  const list=categories.data?.categories || [];
  const selected=list.find(c=>String(c.id)===category) || list.find(c=>/order|shop|delivery/i.test(`${c.category_code} ${c.name}`)) || list[0];
  const reference=order?.order_number || 'your selected Shop order';
  const check=async()=>{
    const result=await ctx.api('/api/support/tickets/me');
    if(!moduleSessionReady(ctx))return;
    const match=(result.tickets || []).find(t=>t.subject===request.current?.subject && (t.message===request.current?.message || t.description===request.current?.message));
    if(match){setTicket(match);setUncertain(false);setError('');}
    else setError('This request is not confirmed yet. Recheck your requests before sending another one. Your order is unchanged.');
  };
  const submit=async()=>{
    if(lock.current || ticket || !selected || !note.trim() || !moduleSessionReady(ctx))return;
    lock.current=true;setBusy(true);setError('');
    try{
      if(uncertain){await check();return;}
      request.current={category_id:selected.id,subject:`Shop ${kind} — ${reference}`.slice(0,200),message:`Order: ${reference}\nRequest: ${kind}\n${instruction ? instruction+'\n' : ''}${note.trim()}`};
      const result=await ctx.api('/api/support/tickets',{method:'POST',body:request.current});
      if(!moduleSessionReady(ctx))return;
      if(!result.ticket?.ticket_code && !result.ticket?.ticket_number)throw new Error('The support request was not confirmed.');
      setTicket(result.ticket);
    }catch(e){
      if(!moduleSessionReady(ctx))return;
      if(e.sent!==false && (!e.status || e.status>=500 || e.sent===true))setUncertain(true);
      setError(e.message || 'Could not confirm your request.');
    }finally{lock.current=false;setBusy(false);}
  };
  if(ticket)return <ZNote kind="info">Support request {ticket.ticket_code || ticket.ticket_number} · {ticket.status || 'OPEN'}. Staff will review it. This has not cancelled an order, changed delivery or issued a refund.</ZNote>;
  return <ZCard>
    <b>Ask for {kind}</b>
    <p className="muted">This sends a support request from your HOWDI account. Staff must confirm any order or delivery change; no refund is issued here.</p>
    {categories.status==='loading'?<Loading label="Loading support options…"/>:categories.status==='error'?<ErrorBox msg={categories.error} onRetry={categories.reload}/>:!selected?<ZNote>No support category is configured. Contact support through My HOWDI.</ZNote>:<>
      <label className="zk-field"><span>Support topic</span><select value={selected.id} disabled={busy || uncertain} onChange={e=>setCategory(e.target.value)}>{list.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <ZArea aria-label="Order support details" placeholder="Tell the team what you need" value={note} maxLength={1800} disabled={busy || uncertain} onChange={e=>setNote(e.target.value)}/>
      {error&&<ZNote kind="err">{error}</ZNote>}
      <ZBtn disabled={busy || !note.trim()} onClick={submit}>{busy?'Confirming request…':uncertain?'Recheck my requests':'Send support request'}</ZBtn>
    </>}
  </ZCard>;
}

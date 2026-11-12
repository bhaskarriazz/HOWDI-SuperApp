import React, { useState } from 'react';
import {useScopedQueue} from '../shop-learn/useScopedQueue.jsx';
import { PageHead, stateView, EmptyState, Denied } from '../core.jsx';
import { holds } from '../live.js';

// Existing Admin card/form vocabulary. Shared App/transport integration is delivered
// as a patch to its owner; no session tokens or caller-supplied actor identities.
export default function ShopReviews({ grants, createClient }) {
  const allowed = holds(grants, 'shop.moderate');
  const queue = useScopedQueue('/api/admin/shop/reviews', allowed ? createClient : undefined);
  const {client} = queue;
  const st = queue.kind === 'ok' && !Array.isArray(queue.data?.reviews) ? {kind:'error',message:'Invalid review queue response.'} : queue;
  const [selected, select] = useState(null), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const load = queue.reload;
  const items = st.data?.reviews || [], review = items.find(r => r.code === selected) || items[0];
  const decide = async status => {
    if (busy || !review || !client?.current()) return;
    if (!note.trim() || note.length > 500) { setMessage({bad:true,text:'Provide a reason of up to 500 characters.'}); return; }
    setBusy(true); setMessage(null);
    const r = await client.call(`/api/admin/shop/reviews/${encodeURIComponent(review.code)}/decision`, {method:'POST',body:{status,note:note.trim()}});
    if (!client.current()) return;
    setBusy(false);
    if (r.ok && r.data?.review?.code === review.code && r.data.review.status === status) {
      setNote(''); select(null); setMessage({text:'Decision recorded in the review audit history.'}); await load();
    } else {
      setMessage({bad:true,text:r.status === 409 ? 'Another reviewer already decided this item. Refresh the queue.' : r.message || 'The decision was not confirmed. Refresh before retrying.'});
    }
  };
  const head = <PageHead kicker="SHOP · MODERATION" title="Shop reviews" />;
  if (!allowed || !createClient) return <>{head}<Denied need="shop.moderate" /></>;
  const state = stateView(st,{what:'Shop reviews',need:'shop.moderate'});
  return <>{head}{message && <p role={message.bad?'alert':'status'} className={'chip '+(message.bad?'danger':'ok')}>{message.text}</p>}
    {state ? <>{state}<button className="btn" onClick={load}>Retry</button></> : !items.length ? <EmptyState what="pending Shop reviews" hint="Only delivered-purchase reviews awaiting moderation appear here." /> :
    <div className="split roles"><div className="card caselist" role="group" aria-label="Pending Shop reviews">
      {items.map(r => <button key={r.code} className={'casecard'+(r.code===review.code?' sel':'')} disabled={busy} aria-pressed={r.code===review.code} onClick={()=>{select(r.code);setNote('');setMessage(null);}}>
        <span className="ct" style={{display:"block"}}>{r.author} · {r.rating}/5</span><span className="cp" style={{display:"block",overflowWrap:"anywhere"}}>{r.code}</span>
      </button>)}
    </div><div className="card"><div className="pad">
      <h2 style={{overflowWrap:'anywhere'}}>Verified purchase · {review.rating}/5</h2>
      <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{review.text}</p>
      <p className="hint">{review.created_at ? new Date(review.created_at).toLocaleString() : ''}</p>
      <label className="fieldlbl" htmlFor="shop-review-reason">Decision reason</label>
      <textarea id="shop-review-reason" className="input" rows={3} maxLength={500} disabled={busy} value={note} onChange={e=>setNote(e.target.value)} style={{height:'auto',minHeight:88}} />
      <div className="row" style={{flexWrap:'wrap',marginTop:16}}>
        <button className="btn danger" style={{minHeight:44}} disabled={busy} onClick={()=>decide('REJECTED')}>Reject review</button>
        <button className="btn primary" style={{minHeight:44}} disabled={busy} onClick={()=>decide('APPROVED')}>Approve review</button>
        <button className="btn" style={{minHeight:44}} disabled={busy} onClick={load}>Refresh queue</button>
      </div><p className="auditline">Staff identity and outcome are recorded by the server. Approval publishes the review; rejection keeps it private.</p>
    </div></div></div>}
  </>;
}

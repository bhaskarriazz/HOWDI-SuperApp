import {useState} from 'react';
import {ZBtn, ZNote} from '../ZenKit.jsx';
import {Screen, useLoad, Loading, ErrorBox, Empty, Tile} from './shared.jsx';
export function WishlistAction({ctx,productId}) {
  const r=useLoad(()=>ctx.user?ctx.api('/api/shop/wishlist'):{ids:[]},[ctx,productId]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const saved=(r.data?.ids||[]).map(String).includes(String(productId));
  return <>
    {r.status==='error'?<ErrorBox msg={r.error} onRetry={r.reload}/>:<ZBtn kind="sec" disabled={busy||r.status==='loading'} onClick={async()=>{
      if(!ctx.user)return ctx.requireLogin?.();if(busy)return;setBusy(true);setError('');
      try{await ctx.api(`/api/shop/wishlist/${encodeURIComponent(productId)}`,{method:saved?'DELETE':'PUT',body:{}});r.reload();}
      catch(e){setError(e.message||'Unable to confirm your wishlist change.');}finally{setBusy(false);}
    }}>{busy?'Saving…':saved?'Remove from wishlist':'Save to wishlist'}</ZBtn>}
    {error&&<ZNote kind="err">{error}</ZNote>}
  </>;
}
export function SH13({ctx,go,back}) {
  const r=useLoad(()=>ctx.user?ctx.api('/api/shop/wishlist'):Promise.resolve(null),[ctx]);
  return <Screen id="SH13" title="Your wishlist" onBack={back}>
    {!ctx.user?<Empty title="Sign in to see your wishlist" action="Sign in" onAction={()=>ctx.requireLogin?.()}/>
      :r.status==='loading'?<Loading label="Loading your wishlist…"/>
      :r.status==='error'?<ErrorBox msg={r.error} onRetry={r.reload}/>
      :!(r.data?.items||[]).length?<Empty title="Your wishlist is empty" sub="Save products to find them here later." action="Browse handmade" onAction={()=>go('SH02')}/>
      :<div className="zs-grid">{r.data.items.map(p=><Tile key={p.id} p={p} onClick={()=>go('SH03',{id:p.id})}/>)}</div>}
    {r.data?.unavailableCount>0&&<ZNote kind="info">Some saved products are unavailable and are hidden from this list.</ZNote>}
  </Screen>;
}

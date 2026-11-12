import {ZCard,ZNote} from '../ZenKit.jsx';
import {useLoad,Loading,ErrorBox} from './shared.jsx';
export default function ProductReviews({ctx,productId}) {
  const r=useLoad(()=>ctx.api(`/api/shop/products/${encodeURIComponent(productId)}/reviews`),[ctx,productId]);
  return <section aria-label="Product reviews">
    <b>Product reviews</b>
    {r.status==='loading'?<Loading label="Loading reviews…"/>:r.status==='error'?<ErrorBox msg={r.error} onRetry={r.reload}/>
      :!r.data?.count?<ZNote>No published reviews yet.</ZNote>:<>
      <p>{Number(r.data.average).toFixed(1)} out of 5 · {r.data.count} verified purchase reviews</p>
      {(r.data.reviews||[]).map(x=><ZCard key={x.code}><b>{x.rating} out of 5 · {x.author}</b><p>{x.text}</p></ZCard>)}
      {r.data.count>r.data.reviews?.length&&<ZNote>Showing the 50 most recent approved reviews.</ZNote>}
    </>}
  </section>;
}

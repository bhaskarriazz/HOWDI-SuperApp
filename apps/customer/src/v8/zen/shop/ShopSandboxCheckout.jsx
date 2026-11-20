// Opt-in synthetic checkout. No real bag, saved addresses, production order API or payment SDK.
import { useEffect, useRef, useState } from 'react';
import { ZBtn, ZCard, ZNote, ZRadio, ZRow, money } from '../ZenKit.jsx';
import { Screen, Loading, ErrorBox } from './shared.jsx';
import { moduleSessionKey, moduleSessionReady } from '../sessionRequest.mjs';
export const SANDBOX_BASE = '/api/v8/sandbox/checkout';
const testState = o => ({simulated_paid:'Simulated paid', simulated_declined:'Simulated declined', cod_pending:'COD test order recorded — unpaid', pending:'Pending', payment_pending:'Payment pending', unpaid:'Unpaid', cancelled:'Cancelled', failed:'Failed'}[o?.state] || 'Status not confirmed');

export default function ShopSandboxCheckout(props) {
  return <Session key={moduleSessionKey(props.ctx)} {...props} />;
}
function Session({ ctx, back }) {
  const [config, setConfig] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [quantities,setQuantities]=useState({});
  const [historyBusy,setHistoryBusy]=useState(false),[historyError,setHistoryError]=useState('');
  const [outcome, setOutcome] = useState('success'), [paymentMethod, setPaymentMethod] = useState('test_wallet'), [busy, setBusy] = useState(false), [order, setOrder] = useState(null), [orders, setOrders] = useState([]);
  const key = useRef(null), lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let current = true; setError(''); setConfig(null);
    ctx.api(SANDBOX_BASE + '/config').then(d => {
      if (!current || !moduleSessionReady(ctx)) return;
      if (!d?.enabled || d.sandbox !== true || d.real_money !== false || !Array.isArray(d.catalogue) || !d.catalogue.length || d.catalogue.some(p => typeof p.sku !== 'string' || !Number.isSafeInteger(p.unit_paise) || p.unit_paise <= 0)) throw Error('Synthetic checkout configuration is unavailable.');
      setConfig(d); setQuantities(Object.fromEntries(d.catalogue.map(p=>[p.sku,1])));
    }).catch(e => { if (current) setError(e.message || 'Could not load synthetic checkout.'); });
    return () => { current = false; };
  }, [ctx, revision]);
  const items = config?.catalogue || [];
  const codAvailable = config?.payment_methods?.cod_test?.enabled === true;
  const chosen=items.filter(p=>quantities[p.sku]>0);
  const total = chosen.reduce((sum, p) => sum + p.unit_paise*quantities[p.sku], 0);
  const submit = async () => {
    if (!config || !chosen.length || lock.current || order || !moduleSessionReady(ctx)) return;
    lock.current = true; setBusy(true); setError('');
    // Retain this key and the frozen payload across lost responses; changing intent is disabled until resolved.
    key.current ||= { value: crypto.randomUUID(), body: {synthetic_preview:true, payment_method:paymentMethod, ...(paymentMethod === 'test_wallet' ? {test_outcome:outcome} : {}), items:chosen.map(p=>({sku:p.sku,quantity:quantities[p.sku]}))} };
    try {
      const r = await ctx.api(SANDBOX_BASE + '/orders', { method: 'POST', headers: { 'Idempotency-Key': key.current.value }, body: key.current.body });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      const walletOrder = paymentMethod === 'test_wallet' && r?.order?.payment_method === 'test_wallet' && ['simulated_paid', 'simulated_declined'].includes(r.order.state);
      const codOrder = paymentMethod === 'cod_test' && r?.order?.payment_method === 'cod_test' && r.order.state === 'cod_pending' && r.order.payment_status === 'unpaid';
      if (!r?.order || r.order.sandbox !== true || r.order.real_money !== false || (!walletOrder && !codOrder)) throw Error('Could not confirm the test order. Retry with the same request.');
      setOrder(r.order); setOrders([]);
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(e.message || 'Test order response was lost. Retry with the same request.'); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const history = async () => {
    if(historyBusy || !moduleSessionReady(ctx))return;
    setHistoryBusy(true);setHistoryError('');
    try { const r = await ctx.api(SANDBOX_BASE + '/orders'); if (alive.current && moduleSessionReady(ctx)) {
      if(!Array.isArray(r.orders) || r.orders.some(o=>o.sandbox!==true || o.real_money!==false))throw Error('Test order history was not confirmed.');
      setOrders(r.orders);
    }} catch (e) { if (alive.current && moduleSessionReady(ctx)) setHistoryError(e.message || 'Could not load test orders.'); }
    finally {if(alive.current)setHistoryBusy(false);}
  };
  const openOrder=async code=>{
    if(busy || !moduleSessionReady(ctx))return;
    setBusy(true);setError('');
    try{const r=await ctx.api(`${SANDBOX_BASE}/orders/${encodeURIComponent(code)}`);if(!alive.current || !moduleSessionReady(ctx))return;
      if(r.order?.sandbox!==true || r.order.real_money!==false || r.order.code!==code)throw Error('This test order could not be confirmed.');
      setOrder(r.order);
    }catch(e){if(alive.current && moduleSessionReady(ctx))setError(e.message || 'Could not load the test order.');}
    finally{if(alive.current)setBusy(false);}
  };
  return <Screen id="SH05" title="Sandbox checkout" onBack={back}>
    <ZNote kind="info">Choose synthetic test items and quantities. Your regular bag, saved address, stock and real money stay separate. No delivery slot is reserved; nothing is dispatched.</ZNote>
    {!config && !error && <Loading label="Loading test wallet…" />}
    {!config && error && <ErrorBox msg={error} onRetry={() => setRevision(n => n + 1)} />}
    {config && <>
      <ZCard>{items.map(p => <ZRow key={p.sku} tile={false} title={p.name} sub={`${money(p.unit_paise/100)} per synthetic item`} right={<input type="number" min="0" max="10" aria-label={`Test quantity for ${p.name}`} style={{width:64}} value={quantities[p.sku] || 0} disabled={busy || Boolean(key.current) || Boolean(order)} onChange={e=>setQuantities(q=>({...q,[p.sku]:Math.max(0,Math.min(10,Math.trunc(Number(e.target.value)||0)))}))}/>} />)}</ZCard>
      <ZCard><ZRow tile={false} title="Synthetic payment" sub="Only the methods enabled by this test service can be selected"/>
        <ZRadio value={paymentMethod} onChange={v=>{if(!busy&&!key.current&&!order)setPaymentMethod(v);}} items={[
          ['test_wallet','HPay test wallet','Synthetic balance only'],
          ...(codAvailable ? [['cod_test','COD — test order','Unpaid synthetic order; no cash collection or dispatch']] : []),
        ]}/>
        {!codAvailable&&<ZRow tile={false} title="COD — test order" sub="Unavailable in this test checkout" right="Unavailable"/>}
        {[['Razorpay — Test','Not available in this test checkout'],['Cashfree — Sandbox','Not available in this test checkout']].map(([title,sub])=><ZRow key={title} tile={false} title={title} sub={sub} right="Unavailable"/>)}
      </ZCard>
      <ZCard><ZRow tile={false} title="Synthetic delivery" sub="No saved address is read. No shipment is created." /></ZCard>
      {paymentMethod === 'test_wallet' && <><b>Simulate payment</b>
      <ZRadio value={outcome} onChange={v => { if (!busy && !key.current && !order) setOutcome(v); }} items={[
        ['success', 'Test wallet payment', 'Synthetic balance only'], ['decline', 'Declined payment', 'Tests failure without debiting the test wallet'],
      ]} /></>}
      <div className="zs-total"><span>Test wallet <b>{money((order?.balance_after ?? config.balance_paise) / 100)}</b></span><span>Synthetic total <b>{money((order?.total_paise ?? total) / 100)}</b></span></div>
      {order ? <>
        <ZNote kind={order.state === 'simulated_paid' || order.state === 'cod_pending' ? 'info' : 'err'}>{testState(order)} · {order.code}. Synthetic record only; no shipment or real money.</ZNote>
        <ZBtn kind="sec" onClick={() => { key.current = null; setOrder(null); setRevision(n => n + 1); }}>New test order</ZBtn>
      </> : <ZBtn disabled={busy || !chosen.length || (paymentMethod === 'cod_test' && !codAvailable)} onClick={submit}>{busy ? 'Recording test order…' : key.current ? 'Retry same test order' : paymentMethod === 'cod_test' ? 'Place COD test order' : 'Place test order'}</ZBtn>}
      {config && error && <ZNote kind="err">{error}</ZNote>}
      <button type="button" className="zk-link" disabled={historyBusy} onClick={history}>{historyBusy ? "Loading test orders…" : "Past test orders"}</button>
      {historyError && <ErrorBox msg={historyError} onRetry={history}/>}
      {orders.map(o => <ZCard key={o.code}><ZRow tile={false} title={o.code} sub={`${testState(o)} · ${money(o.total_paise/100)} · Synthetic order`} chev onClick={()=>openOrder(o.code)}/></ZCard>)}
    </>}
  </Screen>;
}

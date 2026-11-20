// Opt-in sandbox checkout. No real bag, saved addresses, production order API or real-money payment.
import { useEffect, useRef, useState } from 'react';
import { ZBtn, ZCard, ZNote, ZRadio, ZRow, money } from '../ZenKit.jsx';
import { Screen, Loading, ErrorBox } from './shared.jsx';
import { moduleSessionKey, moduleSessionReady } from '../sessionRequest.mjs';
import { clearProviderIntent, providerIntentOwner, readProviderIntent, writeProviderIntent } from './providerCheckoutIntent.mjs';
export const SANDBOX_BASE = '/api/v8/sandbox/checkout';
const testState = o => ({simulated_paid:'Simulated paid', simulated_declined:'Simulated declined', cod_pending:'COD test order recorded — unpaid', pending:'Pending', payment_pending:'Payment pending', unpaid:'Unpaid', cancelled:'Cancelled', failed:'Failed'}[o?.state] || 'Status not confirmed');
const PROVIDER_BASE = SANDBOX_BASE + '/provider-orders';
const PROVIDER_STATES = new Set(['creating', 'pending', 'paid', 'declined', 'failed', 'expired', 'uncertain']);
const providerState = order => ({
  creating: 'Preparing sandbox checkout', pending: 'Payment pending — status not yet confirmed', paid: 'Sandbox payment verified',
  declined: 'Sandbox payment declined', failed: 'Sandbox checkout failed', expired: 'Sandbox checkout expired',
  uncertain: 'Outcome uncertain — operator reconciliation required',
}[order?.state] || 'Provider order status not confirmed');
const providerUnavailable = code => ({
  PROVIDER_SCHEMA_NOT_READY: 'Provider order tables are not ready on this sandbox backend.',
  PROVIDER_CONFIGURATION_REQUIRED: 'Sandbox credentials and webhook configuration are not complete on this backend.',
}[code] || 'This provider is not enabled by the sandbox checkout service.');
function validProviderOrder(order, method) {
  return order && /^SCP-[A-F0-9]{24}$/.test(order.code || '') && order.payment_method === method &&
    PROVIDER_STATES.has(order.state) && order.sandbox === true && order.real_money === false && order.dispatch === false &&
    Number.isSafeInteger(Number(order.total_paise)) && Number(order.total_paise) >= 0 &&
    (order.state !== 'paid' || order.payment_status === 'paid');
}
function loadProviderSdk(src, globalName, datasetKey) {
  if (typeof window === 'undefined') return Promise.reject(new Error('Secure checkout is unavailable in this browser.'));
  if (window[globalName]) return Promise.resolve(window[globalName]);
  const old = document.querySelector(`script[data-howdi-${datasetKey}="1"]`);
  if (old) return new Promise((resolve, reject) => {
    old.addEventListener('load', () => window[globalName] ? resolve(window[globalName]) : reject(new Error('Secure checkout did not initialize.')), { once: true });
    old.addEventListener('error', () => reject(new Error('Unable to load secure sandbox checkout.')), { once: true });
  });
  return new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = src; script.async = true; script.dataset[`howdi${datasetKey[0].toUpperCase()}${datasetKey.slice(1)}`] = '1';
    script.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error('Secure checkout did not initialize.'));
    script.onerror = () => reject(new Error('Unable to load secure sandbox checkout.'));
    document.head.appendChild(script);
  });
}
const loadRazorpay = () => loadProviderSdk('https://checkout.razorpay.com/v1/checkout.js', 'Razorpay', 'razorpay');
const loadCashfree = () => loadProviderSdk('https://sdk.cashfree.com/js/v3/cashfree.js', 'Cashfree', 'cashfree');

export default function ShopSandboxCheckout(props) {
  return <Session key={`${moduleSessionKey(props.ctx)}:${providerIntentOwner(props.ctx?.user)}`} {...props} />;
}
function Session({ ctx, back }) {
  const [config, setConfig] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [quantities,setQuantities]=useState({});
  const [historyBusy,setHistoryBusy]=useState(false),[historyError,setHistoryError]=useState('');
  const intentOwner = providerIntentOwner(ctx.user);
  const [outcome, setOutcome] = useState('success'), [paymentMethod, setPaymentMethod] = useState('test_wallet'), [busy, setBusy] = useState(false), [order, setOrder] = useState(null), [historyOrder, setHistoryOrder] = useState(null), [historyProviderOrder, setHistoryProviderOrder] = useState(null), [providerOrder, setProviderOrder] = useState(null), [orders, setOrders] = useState([]), [providerOrders, setProviderOrders] = useState([]), [providerIntent, setProviderIntent] = useState(() => readProviderIntent(intentOwner));
  const [providerBlocked, setProviderBlocked] = useState(false);
  const key = useRef(null), providerKey = useRef(providerIntent?.request || null), lock = useRef(false), providerLock = useRef(false), providerVerifyLock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (providerIntent?.request?.body?.payment_method) setPaymentMethod(providerIntent.request.body.payment_method);
  }, [providerIntent]);
  useEffect(() => {
    let current = true; setError(''); setConfig(null);
    ctx.api(SANDBOX_BASE + '/config').then(d => {
      if (!current || !moduleSessionReady(ctx)) return;
      if (!d?.enabled || d.sandbox !== true || d.real_money !== false || !Array.isArray(d.catalogue) || !d.catalogue.length || d.catalogue.some(p => typeof p.sku !== 'string' || !Number.isSafeInteger(p.unit_paise) || p.unit_paise <= 0)) throw Error('Synthetic checkout configuration is unavailable.');
      setConfig(d); setQuantities(Object.fromEntries(d.catalogue.map(p=>[p.sku,1])));
    }).catch(e => { if (current) setError(e.message || 'Could not load synthetic checkout.'); });
    return () => { current = false; };
  }, [ctx, revision]);
  useEffect(() => {
    if (!config || !providerIntent?.order_code || !moduleSessionReady(ctx)) return;
    let current = true;
    ctx.api(`${PROVIDER_BASE}/${encodeURIComponent(providerIntent.order_code)}`).then(r => {
      if (!current || !alive.current || !moduleSessionReady(ctx)) return;
      if (!validProviderOrder(r?.order, providerIntent.request.body.payment_method) || r.order.code !== providerIntent.order_code) {
        setError('Your saved provider intent could not be matched to its server order. It remains reserved; do not create another provider order.');
        setProviderBlocked(true); return;
      }
      setProviderOrder(r.order); setProviderBlocked(['uncertain', 'creating'].includes(r.order.state));
      setPaymentMethod(r.order.payment_method);
    }).catch(e => {
      if (current && alive.current && moduleSessionReady(ctx)) {
        setError(`${e.message || 'The saved provider order could not be resumed.'} Its identity is retained; retry only this same provider request.`);
        setProviderBlocked(true);
      }
    });
    return () => { current = false; };
  }, [config, ctx, providerIntent]);
  const items = config?.catalogue || [];
  const codAvailable = config?.payment_methods?.cod_test?.enabled === true;
  const providerCapabilities = config?.payment_methods || {};
  const providerMethods = [
    ['razorpay_test', 'Razorpay — Test', providerCapabilities.razorpay_test],
    ['cashfree_sandbox', 'Cashfree — Sandbox', providerCapabilities.cashfree_sandbox],
  ];
  const methodChoices = [
    ['test_wallet','HPay test wallet','Synthetic balance only'],
    ...(codAvailable ? [['cod_test','COD — test order','Unpaid synthetic order; no cash collection or dispatch']] : []),
    ...providerMethods.filter(([, , capability]) => capability?.enabled === true).map(([code, label]) => [code, label, 'Sandbox provider; server-verified, no real-money production order']),
  ];
  const providerSelected = ['razorpay_test', 'cashfree_sandbox'].includes(paymentMethod);
  const chosen=items.filter(p=>quantities[p.sku]>0);
  const total = chosen.reduce((sum, p) => sum + p.unit_paise*quantities[p.sku], 0);
  const readProviderOrder = async code => {
    if (!code || !moduleSessionReady(ctx)) return;
    try {
      const r = await ctx.api(`${PROVIDER_BASE}/${encodeURIComponent(code)}`);
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!validProviderOrder(r?.order, r?.order?.payment_method)) throw Error('Provider order status could not be confirmed.');
      setProviderOrder(r.order); setProviderBlocked(['uncertain', 'creating'].includes(r.order.state)); setError('');
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(e.message || 'Provider status could not be refreshed.'); }
  };
  const verifyProviderOrder = async (pending, callback) => {
    if (!pending?.code || providerVerifyLock.current || !moduleSessionReady(ctx)) return;
    providerVerifyLock.current = true; setBusy(true); setError('');
    try {
      const r = await ctx.api(`${PROVIDER_BASE}/${encodeURIComponent(pending.code)}/verify`, { method: 'POST', body: callback || {} });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!validProviderOrder(r?.order, pending.payment_method)) throw Error('The provider result did not match this sandbox order. Refresh its server status.');
      setProviderOrder(r.order); setProviderBlocked(['uncertain', 'creating'].includes(r.order.state));
      if (r.order.state === 'pending') setError('The provider has not confirmed payment yet. This order remains pending; refresh its status and do not create a duplicate.');
    } catch (e) {
      if (!alive.current || !moduleSessionReady(ctx)) return;
      await readProviderOrder(pending.code);
      if (alive.current && moduleSessionReady(ctx)) setError(`${e.message || 'Payment verification is still pending.'} The existing provider order is retained; do not create a new order.`);
    } finally { providerVerifyLock.current = false; if (alive.current) setBusy(false); }
  };
  const openProviderCheckout = async pending => {
    if (!validProviderOrder(pending, paymentMethod) || pending.state !== 'pending') return;
    setError('');
    if (pending.payment_method === 'razorpay_test') {
      if (!pending.checkout?.key_id || !pending.checkout?.order_id || !Number.isSafeInteger(Number(pending.checkout?.amount))) {
        setError('The server did not return a complete Razorpay sandbox session. The provider order is retained for status recovery.'); return;
      }
      const Razorpay = await loadRazorpay();
      if (!moduleSessionReady(ctx)) return;
      const checkout = new Razorpay({
        key: pending.checkout.key_id, order_id: pending.checkout.order_id, amount: Number(pending.checkout.amount),
        currency: pending.checkout.currency || 'INR', name: 'HOWDI Sandbox', description: `Test order ${pending.code}`,
        handler: response => verifyProviderOrder(pending, {
          razorpay_order_id: response?.razorpay_order_id,
          razorpay_payment_id: response?.razorpay_payment_id,
          razorpay_signature: response?.razorpay_signature,
        }),
        modal: { ondismiss: () => readProviderOrder(pending.code) },
      });
      checkout.on('payment.failed', () => readProviderOrder(pending.code));
      checkout.open();
      return;
    }
    if (pending.payment_method === 'cashfree_sandbox') {
      if (!pending.checkout?.payment_session_id || pending.checkout?.environment !== 'sandbox') {
        setError('The server did not return a complete Cashfree sandbox session. The provider order is retained for status recovery.'); return;
      }
      const Cashfree = await loadCashfree();
      if (!moduleSessionReady(ctx)) return;
      const cashfree = Cashfree({ mode: 'sandbox' });
      const result = await cashfree.checkout({ paymentSessionId: pending.checkout.payment_session_id, redirectTarget: '_modal' });
      if (!moduleSessionReady(ctx)) return;
      if (result?.error) {
        setError('Cashfree did not confirm a completed payment. The existing order remains; refresh server status before trying again.');
        await refreshProviderOrder(pending); return;
      }
      await verifyProviderOrder(pending, { order_id: pending.checkout.order_id || pending.provider_order_id });
    }
  };
  const continueProviderCheckout = async pending => {
    if (providerLock.current || busy || !moduleSessionReady(ctx)) return;
    providerLock.current = true; setBusy(true); setError('');
    try { await openProviderCheckout(pending); }
    catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(`${e.message || 'Secure sandbox checkout could not open.'} The provider order is retained; retry only with this same order.`); }
    finally { providerLock.current = false; if (alive.current) setBusy(false); }
  };
  const refreshProviderOrder = async pending => {
    if (pending?.payment_method === 'cashfree_sandbox' && pending.state === 'pending') {
      await verifyProviderOrder(pending, { order_id: pending.checkout?.order_id || pending.provider_order_id });
    } else if (pending?.code) await readProviderOrder(pending.code);
  };
  const submitProvider = async () => {
    if (!config || !chosen.length || providerLock.current || providerBlocked || !moduleSessionReady(ctx)) return;
    if (providerCapabilities[paymentMethod]?.enabled !== true) { setError(providerUnavailable(providerCapabilities[paymentMethod]?.reason_code)); return; }
    providerLock.current = true; setBusy(true); setError('');
    if (!providerKey.current) {
      providerKey.current = { key: crypto.randomUUID(), body: Object.freeze({
        synthetic_preview: true, payment_method: paymentMethod,
        items: Object.freeze(chosen.map(p => Object.freeze({ sku: p.sku, quantity: quantities[p.sku] }))),
      }) };
    }
    const pendingIntent = { request: providerKey.current, order_code: providerIntent?.order_code || null };
    if (!writeProviderIntent(intentOwner, pendingIntent)) {
      setError('This browser could not save the account-scoped checkout identity. Enable local storage before starting a provider order.');
      providerLock.current = false; setBusy(false); return;
    }
    setProviderIntent(pendingIntent);
    try {
      const r = await ctx.api(PROVIDER_BASE, { method: 'POST', headers: { 'Idempotency-Key': providerKey.current.key }, body: providerKey.current.body });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!validProviderOrder(r?.order, paymentMethod) || r.sandbox !== true || r.real_money !== false || r.dispatch !== false) {
        throw Error('The provider order did not match the sandbox contract. Its request identity is retained.');
      }
      setProviderOrder(r.order);
      const recordedIntent = { request: providerKey.current, order_code: r.order.code };
      if (!writeProviderIntent(intentOwner, recordedIntent)) {
        setProviderBlocked(true);
        setError('The provider order was created, but this browser could not save its order reference. Keep this screen open and use server status readback; do not create another provider order.');
        return;
      }
      setProviderIntent(recordedIntent);
      setProviderOrder(r.order); setOrders([]); setProviderBlocked(['uncertain', 'creating'].includes(r.order.state));
      if (r.order.state === 'pending') {
        try { await openProviderCheckout(r.order); }
        catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(`${e.message || 'Secure sandbox checkout could not open.'} The provider order is retained; retry only with this same order.`); }
      } else if (['uncertain', 'creating'].includes(r.order.state)) {
        setError('Provider outcome is uncertain. Do not retry with a new key or create another order; operator reconciliation is required.');
      }
    } catch (e) {
      if (!alive.current || !moduleSessionReady(ctx)) return;
      const code = e?.code || e?.data?.code || '';
      if (['PROVIDER_RECONCILIATION_REQUIRED', 'PROVIDER_OUTCOME_UNCERTAIN'].includes(code)) setProviderBlocked(true);
      setError(e.message || 'Provider order could not be confirmed. Retry with the same request identity; never create a duplicate.');
    } finally { providerLock.current = false; if (alive.current) setBusy(false); }
  };
  const submit = async () => {
    if (providerSelected) return submitProvider();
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
    try {
      const [walletResult, providerResult] = await Promise.allSettled([
        ctx.api(SANDBOX_BASE + '/orders'), ctx.api(PROVIDER_BASE),
      ]);
      if (alive.current && moduleSessionReady(ctx)) {
        if (walletResult.status === 'fulfilled' && Array.isArray(walletResult.value?.orders) && walletResult.value.orders.every(o=>o.sandbox===true && o.real_money===false)) setOrders(walletResult.value.orders);
        else setHistoryError(walletResult.status === 'rejected' ? walletResult.reason?.message || 'Could not load synthetic wallet orders.' : 'Test wallet order history was not confirmed.');
        if (providerResult.status === 'fulfilled' && Array.isArray(providerResult.value?.orders) && providerResult.value.orders.every(o=>validProviderOrder(o, o.payment_method))) setProviderOrders(providerResult.value.orders);
        else if (providerResult.status === 'rejected' && (providerMethods.some(([, , cap]) => cap?.enabled) || providerKey.current)) {
          setHistoryError(providerResult.reason?.message || 'Could not load provider order history.');
          setProviderOrders([]);
        } else if (providerResult.status === 'fulfilled' && !Array.isArray(providerResult.value?.orders)) {
          setHistoryError('Provider order history did not match the sandbox contract.'); setProviderOrders([]);
        } else setProviderOrders([]);
      }
    } finally {if(alive.current)setHistoryBusy(false);}
  };
  const openOrder=async code=>{
    if(busy || !moduleSessionReady(ctx))return;
    setBusy(true);setError('');
    try{const r=await ctx.api(`${SANDBOX_BASE}/orders/${encodeURIComponent(code)}`);if(!alive.current || !moduleSessionReady(ctx))return;
      if(r.order?.sandbox!==true || r.order.real_money!==false || r.order.code!==code)throw Error('This test order could not be confirmed.');
      setHistoryOrder(r.order);
    }catch(e){if(alive.current && moduleSessionReady(ctx))setError(e.message || 'Could not load the test order.');}
    finally{if(alive.current)setBusy(false);}
  };
  const openProviderOrder = async code => {
    if (busy || !moduleSessionReady(ctx)) return;
    setBusy(true); setError('');
    try {
      const r = await ctx.api(`${PROVIDER_BASE}/${encodeURIComponent(code)}`);
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!validProviderOrder(r?.order, r?.order?.payment_method)) throw Error('This provider order could not be confirmed.');
      setHistoryProviderOrder(r.order);
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(e.message || 'Could not load this provider order.'); }
    finally { if (alive.current) setBusy(false); }
  };
  const resetWalletIntent = () => { key.current = null; setOrder(null); setError(''); setRevision(n => n + 1); };
  const resetProviderIntent = () => {
    if (providerOrder && !['paid', 'declined', 'failed', 'expired'].includes(providerOrder.state)) return;
    if (!clearProviderIntent(intentOwner)) { setError('This browser could not clear the completed provider intent.'); return; }
    providerKey.current = null; setProviderIntent(null); setProviderBlocked(false); setProviderOrder(null); setError('');
    setPaymentMethod('test_wallet'); setRevision(n => n + 1);
  };
  const intentLocked = busy || Boolean(key.current) || Boolean(providerKey.current) || Boolean(order) || Boolean(providerOrder);
  return <Screen id="SH05" title="Sandbox checkout" onBack={back}>
    <ZNote kind="info">Choose synthetic test items and quantities. Your regular bag, saved address, stock and real money stay separate. No delivery slot is reserved; nothing is dispatched.</ZNote>
    {!config && !error && <Loading label="Loading test wallet…" />}
    {!config && error && <ErrorBox msg={error} onRetry={() => setRevision(n => n + 1)} />}
    {config && <>
      <ZCard>{items.map(p => <ZRow key={p.sku} tile={false} title={p.name} sub={`${money(p.unit_paise/100)} per synthetic item`} right={<input type="number" min="0" max="10" aria-label={`Test quantity for ${p.name}`} style={{width:64}} value={quantities[p.sku] || 0} disabled={intentLocked} onChange={e=>setQuantities(q=>({...q,[p.sku]:Math.max(0,Math.min(10,Math.trunc(Number(e.target.value)||0)))}))}/>} />)}</ZCard>
      <ZCard><ZRow tile={false} title="Sandbox payment" sub="Each method is independently enabled by this test service"/>
        <ZRadio value={paymentMethod} onChange={v=>{if(!intentLocked)setPaymentMethod(v);}} items={methodChoices}/>
        {!codAvailable&&<ZRow tile={false} title="COD — test order" sub="Unavailable in this test checkout" right="Unavailable"/>}
        {providerMethods.filter(([, , capability]) => capability?.enabled !== true).map(([code, title, capability])=><ZRow key={code} tile={false} title={title} sub={providerUnavailable(capability?.reason_code)} right="Not configured"/>)}
      </ZCard>
      <ZCard><ZRow tile={false} title="Synthetic delivery" sub="No saved address is read. No shipment is created." /></ZCard>
      {paymentMethod === 'test_wallet' && <><b>Simulate wallet result</b>
      <ZRadio value={outcome} onChange={v => { if (!intentLocked) setOutcome(v); }} items={[
        ['success', 'Test wallet payment', 'Synthetic balance only'], ['decline', 'Declined payment', 'Tests failure without debiting the test wallet'],
      ]} /></>}
      <div className="zs-total">{!providerSelected && <span>Test wallet <b>{money((order?.balance_after ?? config.balance_paise) / 100)}</b></span>}<span>{providerSelected ? 'Server-priced sandbox total' : 'Synthetic total'} <b>{money(((providerOrder?.total_paise ?? order?.total_paise) ?? total) / 100)}</b></span></div>
      {order && <>
        <ZNote kind={order.state === 'simulated_paid' || order.state === 'cod_pending' ? 'info' : 'err'}>{testState(order)} · {order.code}. Synthetic record only; no shipment or real money.</ZNote>
        <ZBtn kind="sec" onClick={resetWalletIntent}>New test order</ZBtn>
      </>}
      {providerOrder && <ZCard><ZRow tile={false} title={`Provider order ${providerOrder.code}`} sub={`${providerState(providerOrder)} · ${providerOrder.payment_method === 'razorpay_test' ? 'Razorpay Test' : 'Cashfree Sandbox'} · ${money(providerOrder.total_paise/100)}`}/>
        <ZNote kind={providerOrder.state === 'paid' ? 'info' : providerOrder.state === 'declined' || providerOrder.state === 'failed' || providerOrder.state === 'expired' ? 'err' : 'info'}>Sandbox provider record only: no production payment, order fulfilment or dispatch.</ZNote>
        {providerOrder.state === 'pending' && <ZBtn disabled={busy} onClick={() => continueProviderCheckout(providerOrder)}>Continue sandbox checkout</ZBtn>}
        {providerOrder.state === 'uncertain' && <ZNote kind="err">Do not retry with a new key or create another order. Provider reconciliation is required.</ZNote>}
        <ZBtn kind="sec" disabled={busy} onClick={() => refreshProviderOrder(providerOrder)}>Refresh server status</ZBtn>
        {['paid','declined','failed','expired'].includes(providerOrder.state) && <ZBtn kind="sec" onClick={resetProviderIntent}>New provider test order</ZBtn>}
      </ZCard>}
      {!order && !providerOrder && <ZBtn disabled={busy || providerBlocked || !chosen.length || (paymentMethod === 'cod_test' && !codAvailable) || (providerSelected && providerCapabilities[paymentMethod]?.enabled !== true)} onClick={submit}>{busy ? 'Starting sandbox order…' : providerSelected ? (providerKey.current ? 'Retry same provider request' : `Continue with ${paymentMethod === 'razorpay_test' ? 'Razorpay Test' : 'Cashfree Sandbox'}`) : key.current ? 'Retry same test order' : paymentMethod === 'cod_test' ? 'Place COD test order' : 'Place test order'}</ZBtn>}
      {config && error && <ZNote kind="err">{error}</ZNote>}
      <button type="button" className="zk-link" disabled={historyBusy} onClick={history}>{historyBusy ? "Loading test orders…" : "Past test orders"}</button>
      {historyError && <ErrorBox msg={historyError} onRetry={history}/>}
      {historyOrder && <ZCard><ZRow tile={false} title={`Past synthetic order ${historyOrder.code}`} sub={`${testState(historyOrder)} · ${money(historyOrder.total_paise/100)}`} /><ZBtn kind="sec" onClick={() => setHistoryOrder(null)}>Close receipt</ZBtn></ZCard>}
      {historyProviderOrder && <ZCard><ZRow tile={false} title={`Past provider order ${historyProviderOrder.code}`} sub={`${providerState(historyProviderOrder)} · ${historyProviderOrder.payment_method === 'razorpay_test' ? 'Razorpay Test' : 'Cashfree Sandbox'} · ${money(historyProviderOrder.total_paise/100)}`} /><ZNote kind="info">Historical receipt view. The active provider intent is kept separately.</ZNote><ZBtn kind="sec" onClick={() => setHistoryProviderOrder(null)}>Close receipt</ZBtn></ZCard>}
      {orders.map(o => <ZCard key={o.code}><ZRow tile={false} title={o.code} sub={`${testState(o)} · ${money(o.total_paise/100)} · Synthetic order`} chev onClick={()=>openOrder(o.code)}/></ZCard>)}
      {providerOrders.map(o => <ZCard key={o.code}><ZRow tile={false} title={o.code} sub={`${providerState(o)} · ${money(o.total_paise/100)} · ${o.payment_method === 'razorpay_test' ? 'Razorpay Test' : 'Cashfree Sandbox'}`} chev onClick={()=>openProviderOrder(o.code)}/></ZCard>)}
    </>}
  </Screen>;
}

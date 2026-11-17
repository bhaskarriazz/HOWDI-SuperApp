// Opt-in synthetic checkout. No real bag, saved addresses, production order API or payment SDK.
import { useEffect, useRef, useState } from 'react';
import { ZBtn, ZCard, ZNote, ZRadio, ZRow, money } from '../ZenKit.jsx';
import { Screen, Loading, ErrorBox } from './shared.jsx';
import { moduleSessionKey, moduleSessionReady } from '../sessionRequest.mjs';
export const SANDBOX_BASE = '/api/v8/sandbox/checkout';

export default function ShopSandboxCheckout(props) {
  return <Session key={moduleSessionKey(props.ctx)} {...props} />;
}
function Session({ ctx, back }) {
  const [config, setConfig] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [outcome, setOutcome] = useState('success'), [busy, setBusy] = useState(false), [order, setOrder] = useState(null), [orders, setOrders] = useState([]);
  const key = useRef(null), lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let current = true; setError(''); setConfig(null);
    ctx.api(SANDBOX_BASE + '/config').then(d => {
      if (!current || !moduleSessionReady(ctx)) return;
      if (!d?.enabled || d.sandbox !== true || d.real_money !== false || !Array.isArray(d.catalogue) || !d.catalogue.length || d.catalogue.some(p => typeof p.sku !== 'string' || !Number.isSafeInteger(p.unit_paise) || p.unit_paise <= 0)) throw Error('Synthetic checkout configuration is unavailable.');
      setConfig(d);
    }).catch(e => { if (current) setError(e.message || 'Could not load synthetic checkout.'); });
    return () => { current = false; };
  }, [ctx, revision]);
  const items = config?.catalogue || [];
  const total = items.reduce((sum, p) => sum + p.unit_paise, 0);
  const submit = async () => {
    if (!config || lock.current || order || !moduleSessionReady(ctx)) return;
    lock.current = true; setBusy(true); setError('');
    // Retain this key and the frozen payload across lost responses; changing intent is disabled until resolved.
    key.current ||= { value: crypto.randomUUID(), outcome };
    try {
      const r = await ctx.api(SANDBOX_BASE + '/orders', { method: 'POST', headers: { 'Idempotency-Key': key.current.value }, body: {
        synthetic_preview: true, payment_method: 'test_wallet', test_outcome: key.current.outcome, items: items.map(p => ({ sku: p.sku, quantity: 1 })),
      } });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!r?.order || r.order.sandbox !== true || r.order.real_money !== false || !['simulated_paid', 'simulated_declined'].includes(r.order.state)) throw Error('Could not confirm the test order. Retry with the same request.');
      setOrder(r.order);
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(e.message || 'Test order response was lost. Retry with the same request.'); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const history = async () => {
    try { const r = await ctx.api(SANDBOX_BASE + '/orders'); if (alive.current && moduleSessionReady(ctx)) setOrders(r.orders || []); }
    catch (e) { if (alive.current) setError(e.message || 'Could not load test orders.'); }
  };
  return <Screen id="SH05" title="Sandbox checkout" onBack={back}>
    <ZNote kind="info">Synthetic test items and test wallet only. Your real bag, address, stock and money are unchanged. Nothing is dispatched.</ZNote>
    {!config && !error && <Loading label="Loading test wallet…" />}
    {!config && error && <ErrorBox msg={error} onRetry={() => setRevision(n => n + 1)} />}
    {config && <>
      <ZCard>{items.map(p => <ZRow key={p.sku} tile={false} title={p.name} sub="1 synthetic item" right={money(p.unit_paise / 100)} />)}</ZCard>
      <ZCard><ZRow tile={false} title="Synthetic delivery" sub="No saved address is read. No shipment is created." /></ZCard>
      <b>Simulate payment</b>
      <ZRadio value={outcome} onChange={v => { if (!busy && !key.current && !order) setOutcome(v); }} items={[
        ['success', 'Test wallet payment', 'Synthetic balance only'], ['decline', 'Declined payment', 'Tests failure without debiting the test wallet'],
      ]} />
      <div className="zs-total"><span>Test wallet <b>{money((order?.balance_after ?? config.balance_paise) / 100)}</b></span><span>Total <b>{money(total / 100)}</b></span></div>
      {order ? <>
        <ZNote kind={order.state === 'simulated_paid' ? 'info' : 'err'}>{order.state === 'simulated_paid' ? 'Test order recorded — simulated payment only.' : 'Test payment declined — no test balance was deducted.'} {order.code}</ZNote>
        <ZBtn kind="sec" onClick={() => { key.current = null; setOrder(null); setRevision(n => n + 1); }}>New test order</ZBtn>
      </> : <ZBtn disabled={busy} onClick={submit}>{busy ? 'Recording test order…' : key.current ? 'Retry same test order' : 'Place test order'}</ZBtn>}
      {config && error && <ZNote kind="err">{error}</ZNote>}
      <button type="button" className="zk-link" onClick={history}>Past test orders</button>
      {orders.map(o => <ZCard key={o.code}><b>{o.code}</b><p>{o.state === 'simulated_paid' ? 'Simulated paid' : 'Simulated declined'} · {money(o.total_paise / 100)} · No real order</p></ZCard>)}
    </>}
  </Screen>;
}

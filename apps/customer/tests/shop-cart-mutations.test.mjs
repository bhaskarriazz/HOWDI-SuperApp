import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const backendSource = readFileSync(new URL('../../../backend/server.js', import.meta.url), 'utf8');
const maxMatch = backendSource.match(/const SHOP_S2_MAX_QTY\s*=\s*(\d+)\s*;/);
assert.ok(maxMatch, 'persistent cart maximum remains source-defined by the backend');
const backendMaxQuantity = Number(maxMatch[1]);

const storage = new Map();
const localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key), clear: () => storage.clear(),
};
globalThis.window = { localStorage, addEventListener() {} };
const { bag } = await import('../src/v8/zen/shop/bag.js');
const { sessionBag, syncPersistentCart } = await import('../src/v8/zen/shop/sessionBag.mjs');
let boundary = '', epoch = 0;
const item = (productId = '12', variantId = null, quantity = 1) => ({ productId, variantId, quantity, name: 'Server tote', unitPrice: 75, status: 'ok' });
const localItem = (productId = '12') => ({ productId, variantId: null, quantity: 1, name: 'Local tote', price: 1 });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function fixture(name, initial = []) {
  storage.clear(); boundary = name; epoch += 1;
  const user = { public_username: name }, mine = boundary;
  localStorage.setItem('howdiSessionToken', `synthetic-${name}`);
  localStorage.setItem('howdiUser', JSON.stringify(user)); bag.get();
  const state = { lines: initial.map(line => ({ ...line })), calls: [], afterWrite: null, onRead: null };
  const ctx = { user, sessionBoundary: mine, authEpoch: epoch, isLiveInstance: () => boundary === mine, isCurrentBoundary: value => value === boundary,
    api: async (path, options = {}) => {
      const method = options.method || 'GET'; state.calls.push({ path, method, body: options.body });
      if (path === '/api/shop/cart' && method === 'GET') {
        if (state.onRead) return state.onRead();
        return { payload: { lines: state.lines.map(line => ({ ...line })) } };
      }
      if (path === '/api/shop/cart/items') {
        const body = options.body;
        assert.deepEqual(Object.keys(body).sort(), ['productId', 'quantity', 'variantId']);
        const prior = state.lines.find(line => line.productId === body.productId && line.variantId === body.variantId);
        if (method === 'PUT' && body.quantity > backendMaxQuantity) throw Object.assign(new Error(`Quantity must be between 1 and ${backendMaxQuantity}`), { status: 400, sent: false });
        const quantity = method === 'POST' ? (prior?.quantity || 0) + body.quantity : body.quantity;
        if (quantity > backendMaxQuantity) throw Object.assign(new Error(`Only ${backendMaxQuantity} can be added`), { status: 409, sent: false });
        if (prior) prior.quantity = quantity; else state.lines.push(item(body.productId, body.variantId, quantity));
      } else if (method === 'DELETE') {
        const url = new URL(path, 'http://fixture');
        const productId = url.pathname.split('/').pop(), variantId = url.searchParams.get('variantId');
        state.lines = state.lines.filter(line => line.productId !== productId || line.variantId !== variantId);
      } else throw new Error(`Unexpected ${method} ${path}`);
      if (state.afterWrite) return state.afterWrite();
      return { status: 'success' };
    },
  };
  return { ctx, state, cart: sessionBag(ctx) };
}
const writes = state => state.calls.filter(call => call.method !== 'GET');

test('signed-in add persists before success, adopts server prices and survives module re-entry', async () => {
  const { ctx, cart, state } = fixture('cart-add');
  await syncPersistentCart(ctx);
  assert.equal(await cart.add(localItem()), true);
  assert.equal(writes(state).length, 1);
  assert.equal(bag.get().lines[0].price, 75, 'display price comes from authoritative readback');
  bag.replaceLines([]); await syncPersistentCart(ctx);
  assert.equal(bag.get().lines[0].quantity, 1);
  assert.equal(writes(state).length, 1, 're-entry reads without adding again');
});
test('quantity uses absolute PUT; variant removal uses DELETE and cannot resurrect on refresh', async () => {
  const { ctx, cart, state } = fixture('cart-quantity', [item('12', '21'), item('12', '22')]);
  await syncPersistentCart(ctx);
  await cart.setQty('12:21', 3);
  assert.deepEqual(writes(state)[0], { path: '/api/shop/cart/items', method: 'PUT', body: { productId: '12', variantId: '21', quantity: 3 } });
  await cart.setQty('12:21', 0);
  assert.equal(writes(state)[1].path, '/api/shop/cart/items/12?variantId=21');
  assert.deepEqual(state.lines.map(line => line.variantId), ['22']);
  await cart.setQty('12:22', 0); await syncPersistentCart(ctx);
  assert.deepEqual(bag.get().lines, []); assert.deepEqual(state.lines, []);
  assert.equal(writes(state).length, 3);
});
test('backend-approved quantities above ten survive account readback and absolute updates', async () => {
  const { ctx, cart, state } = fixture('cart-large-quantity', [item('12', '21', 12)]);
  await syncPersistentCart(ctx);
  assert.equal(bag.get().lines[0].quantity, 12);
  await cart.setQty('12:21', 13);
  assert.deepEqual(writes(state)[0].body, { productId: '12', variantId: '21', quantity: 13 });
  assert.equal(bag.get().lines[0].quantity, 13);
});
test('persistent cart accepts 11 and the backend maximum, then surfaces one rejection beyond it', async () => {
  const { ctx, cart, state } = fixture('cart-backend-maximum', [item('12', '21', 11)]);
  await syncPersistentCart(ctx);
  await cart.setQty('12:21', backendMaxQuantity);
  assert.equal(state.lines[0].quantity, backendMaxQuantity);
  assert.equal(bag.get().lines[0].quantity, backendMaxQuantity, 'readback confirms the backend-accepted maximum');
  const beforeRejectedUpdate = writes(state).length;
  await assert.rejects(cart.setQty('12:21', backendMaxQuantity + 1), error => error.status === 400);
  assert.equal(writes(state).length, beforeRejectedUpdate + 1, 'one user action sends one rejected absolute update');
  assert.equal(writes(state).filter(call => call.body?.quantity === backendMaxQuantity + 1).length, 1, 'the rejected update is never automatically duplicated');
  assert.equal(state.lines[0].quantity, backendMaxQuantity, 'a rejected update leaves server cart unchanged');
  assert.equal(bag.get().lines[0].quantity, backendMaxQuantity, 'the local account bag keeps its last confirmed readback');
});
test('an add that would exceed the backend maximum is rejected once without incrementing or retrying', async () => {
  const { ctx, cart, state } = fixture('cart-add-over-maximum', [item('12', null, backendMaxQuantity)]);
  await syncPersistentCart(ctx);
  await assert.rejects(cart.add(localItem()), error => error.status === 409);
  assert.equal(writes(state).length, 1, 'the rejected increment is sent once');
  assert.equal(state.lines[0].quantity, backendMaxQuantity, 'the server cart stays at its prior confirmed value');
  assert.equal(bag.get().lines[0].quantity, backendMaxQuantity, 'the local bag keeps the confirmed readback');
});
test('add queues behind pending initial hydration; its result cannot be overwritten by that GET', async () => {
  const { ctx, cart, state } = fixture('cart-hydration');
  const entered = deferred(), release = deferred();
  state.onRead = async () => { entered.resolve(); await release.promise; state.onRead = null; return { lines: [] }; };
  const hydration = syncPersistentCart(ctx); await entered.promise;
  const addition = cart.add(localItem()); await Promise.resolve();
  assert.equal(writes(state).length, 0);
  release.resolve(); await hydration; await addition;
  assert.equal(bag.get().lines[0].quantity, 1); assert.equal(state.lines[0].quantity, 1);
});
test('two concurrent adds serialize readbacks and persist both deliberate increments', async () => {
  const { cart, state } = fixture('cart-serialization');
  await Promise.all([cart.add(localItem()), cart.add(localItem())]);
  assert.equal(state.lines[0].quantity, 2); assert.equal(bag.get().lines[0].quantity, 2);
  assert.equal(writes(state).length, 2);
});
test('lost write response is reconciled without replaying the add on retry', async () => {
  const { cart, state } = fixture('cart-uncertain');
  state.afterWrite = () => { throw Object.assign(new Error('synthetic response loss'), { sent: true }); };
  await assert.rejects(cart.add(localItem()), error => error.code === 'CART_RECONCILIATION_REQUIRED');
  assert.equal(state.lines[0].quantity, 1); assert.deepEqual(bag.get().lines, []);
  state.afterWrite = null;
  await assert.rejects(cart.add(localItem()), error => error.code === 'CART_RECONCILIATION_REQUIRED');
  assert.equal(writes(state).length, 1); assert.equal(bag.get().lines[0].quantity, 1);
});
test('readback failure after acknowledged mutation also fences the next operation', async () => {
  const { ctx, cart, state } = fixture('cart-readback');
  await syncPersistentCart(ctx);
  state.afterWrite = () => { state.onRead = () => { throw new Error('synthetic read outage'); }; return { status: 'success' }; };
  await assert.rejects(cart.add(localItem()), error => error.code === 'CART_RECONCILIATION_REQUIRED');
  state.onRead = null; state.afterWrite = null;
  await assert.rejects(cart.add(localItem()), error => error.code === 'CART_RECONCILIATION_REQUIRED');
  assert.equal(writes(state).length, 1); assert.equal(bag.get().lines[0].quantity, 1);
});
test('Account A pending mutation cannot write into or hydrate Account B', async () => {
  const a = fixture('cart-account-a'); await syncPersistentCart(a.ctx);
  const entered = deferred(), release = deferred();
  a.state.afterWrite = async () => { entered.resolve(); await release.promise; return { status: 'success' }; };
  const pending = a.cart.add(localItem()); await entered.promise;
  const b = fixture('cart-account-b', [item('99')]); await syncPersistentCart(b.ctx);
  release.resolve(); await assert.rejects(pending, error => error.code === 'SESSION_CHANGED');
  assert.deepEqual(bag.get().lines.map(line => line.productId), ['99']);
  assert.equal(await a.cart.add(localItem()), false); assert.equal(writes(b.state).length, 0);
});
test('guest additions and removals remain local and dispatch no persistent-cart request', async () => {
  storage.clear(); boundary = 'guest'; bag.get(); let calls = 0;
  const cart = sessionBag({ user: null, sessionBoundary: 'guest', isLiveGuest: () => true, api: async () => { calls += 1; throw new Error('guest must stay local'); } });
  await cart.add(localItem()); assert.equal(bag.get().lines[0].quantity, 1);
  await cart.setQty('12:', 2); assert.equal(bag.get().lines[0].quantity, 2);
  await cart.setQty('12:', 0); assert.deepEqual(bag.get().lines, []); assert.equal(calls, 0);
});

// A separate Node process discards BOTH bag.js and sessionBag.mjs module memory,
// retaining only the exact browser localStorage data from the failed operation.
// Its authoritative server fixture is empty. Any resurrection POST fails.
function assertReloadDoesNotImport() {
  const script = `
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    const storage=new Map(JSON.parse(readFileSync(0,'utf8')));
    globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},addEventListener(){}};
    const {bag}=await import('./src/v8/zen/shop/bag.js');
    const {syncPersistentCart}=await import('./src/v8/zen/shop/sessionBag.mjs');
    const before=bag.get().lines.length;assert.ok(before>0,'stale cached line must survive in reload fixture');
    const calls=[];
    const ctx={user:JSON.parse(storage.get('howdiUser')),sessionBoundary:'fresh-page',authEpoch:1,isLiveInstance:()=>true,isCurrentBoundary:()=>true,
      api:async(path,options={})=>{calls.push(options.method||'GET');assert.equal(path,'/api/shop/cart');assert.equal(options.method,'GET','reload must not send a resurrection write');return {lines:[]};}};
    const result=await syncPersistentCart(ctx);assert.equal(result.status,'synced');assert.deepEqual(bag.get().lines,[]);assert.deepEqual(calls,['GET']);
    console.log('PASS: fresh modules read empty authoritative cart without replay');
  `;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),input:JSON.stringify([...storage]),encoding:'utf8',
  });
  assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
}
test('full reload after committed DELETE and failed readback never resurrects the stale local line', async()=>{
  const {ctx,cart,state}=fixture('cart-delete-reload',[item()]);
  await syncPersistentCart(ctx);
  state.afterWrite=()=>{state.onRead=()=>{throw new Error('synthetic post-delete read outage');};return {status:'success'};};
  await assert.rejects(cart.setQty('12:',0),error=>error.code==='CART_RECONCILIATION_REQUIRED');
  assert.deepEqual(state.lines,[]);assert.equal(bag.get().lines.length,1,'cached local line intentionally remains until readback');
  assertReloadDoesNotImport();
});
test('full reload after uncertain initial import to empty server never automatically replays that import', async()=>{
  const {ctx,state}=fixture('cart-import-reload');bag.add(localItem());
  state.afterWrite=()=>{state.lines=[];throw Object.assign(new Error('synthetic import rollback or lost response'),{sent:true});};
  const result=await syncPersistentCart(ctx);assert.equal(result.status,'unresolved');
  assert.equal(writes(state).length,1);assert.equal(bag.get().lines.length,1);
  assertReloadDoesNotImport();
});

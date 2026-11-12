'use strict';
// Dedicated Shop adapter. Must be registered by the shared-server owner, behind existing auth.
// No schema creation, money movement or copied credentials in request handling.
const crypto = require('node:crypto');
const TAGS = new Set(['Beautiful finish', 'Warm', 'Fast delivery']);
const dto = r => ({ code: r.code, product_id: r.product_id, rating: r.rating, text: r.body,
  tags: r.tags, thank_maker: r.thank_maker, status: r.status, created_at: r.created_at, author: r.author_handle ? `@${r.author_handle}` : "Verified purchaser" });
const fault = (status, code, message) => Object.assign(new Error(message), { status, code });
const fail = (status, code, message) => { throw fault(status, code, message); };
function createShopReviews({pool, getUser, getBody, sendJSON, authorizeModeration, getPublicProduct}) {
  async function transaction(fn) {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const result = await fn(c); await c.query('COMMIT'); return result; }
    catch(e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
  async function submit(user, input) {
    if (!user?.id) fail(401,'LOGIN_REQUIRED','Sign in to review your purchase.');
    const {order_item_id:item, rating, text, tags = [], thank_maker:thank = false, idempotency_key:key} = input || {};
    if (typeof item !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item) ||
      !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof text !== 'string' ||
      !text.trim() || text.length > 2000 || !Array.isArray(tags) || tags.length > 3 || tags.some(t=>!TAGS.has(t)) ||
      typeof thank !== 'boolean' || typeof key !== 'string' || !/^[\w-]{16,100}$/.test(key))
      fail(400,'INVALID_REVIEW','Choose a delivered item, 1–5 stars and a review of up to 2,000 characters.');
    const values = {item:item.toLowerCase(), rating, text:text.trim(), tags:[...new Set(tags)].sort(), thank};
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex');
    return transaction(async c => {
      // Serializes all reviews by this customer, including same-item / different-key races.
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['shop-review:'+user.id]);
      const prior = (await c.query('SELECT * FROM howdi_shop_reviews WHERE user_id=$1 AND idempotency_key=$2',[user.id,key])).rows[0];
      if (prior) {
        if(prior.fingerprint!==fingerprint) fail(409,'IDEMPOTENCY_CONFLICT','This request key was used for a different review.');
        return {review:dto(prior), replay:true};
      }
      const bought = (await c.query(`SELECT i.product_id,i.fulfillment_status FROM order_items i JOIN orders o ON o.id=i.order_id
        WHERE i.id=$1 AND o.user_id=$2 FOR UPDATE OF i,o`,[values.item,user.id])).rows[0];
      if (!bought) fail(404,'PURCHASE_NOT_FOUND','This purchase is unavailable.');
      if(String(bought.fulfillment_status).toUpperCase()!=='DELIVERED') fail(409,'NOT_DELIVERED','You can review this item after delivery.');
      if ((await c.query('SELECT 1 FROM howdi_shop_reviews WHERE user_id=$1 AND order_item_id=$2',[user.id,values.item])).rowCount)
        fail(409,'ALREADY_REVIEWED','You have already reviewed this item.');
      const code = 'REV-'+crypto.randomBytes(12).toString('hex').toUpperCase();
      const r = (await c.query(`INSERT INTO howdi_shop_reviews(code,user_id,order_item_id,product_id,rating,body,tags,thank_maker,idempotency_key,fingerprint)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,[code,user.id,values.item,bought.product_id,rating,values.text,JSON.stringify(values.tags),thank,key,fingerprint])).rows[0];
      await c.query(`INSERT INTO howdi_shop_review_events(review_code,actor_kind,actor_id,action) VALUES($1,'CUSTOMER',$2,'SUBMITTED')`,[code,user.id]);
      return {review:dto(r),replay:false};
    });
  }
  async function listPublic(product) {
    const rows=(await pool.query(`SELECT r.*,p.public_username author_handle FROM howdi_shop_reviews r LEFT JOIN howdi_connect_profiles p ON p.user_id=r.user_id WHERE product_id=$1 AND r.status='APPROVED' ORDER BY r.created_at DESC,r.code LIMIT 50`,[product])).rows;
    const aggregate=(await pool.query("SELECT count(*)::int count,COALESCE(avg(rating),0)::float average FROM howdi_shop_reviews WHERE product_id=$1 AND status='APPROVED'",[product])).rows[0];
    return {reviews:rows.map(dto),...aggregate};
  }
  async function handle(req,res,url) {
    const p=url.pathname, publicMatch=p.match(/^\/api\/shop\/products\/([\w-]{1,100})\/reviews$/);
    const adminMatch=p.match(/^\/api\/admin\/shop\/reviews\/(REV-[A-F0-9]{24})\/decision$/);
    if(!publicMatch && !adminMatch && p!=='/api/admin/shop/reviews' && p!=='/api/shop/reviews' && p!=='/api/shop/reviews/mine')return false;
    res.setHeader('Cache-Control','no-store');
    try {
      let data;
      if(publicMatch && req.method==='GET') {
        if(!getPublicProduct)fail(503,'REVIEWS_UNAVAILABLE','Reviews are temporarily unavailable.');
        if(!await getPublicProduct(publicMatch[1]))fail(404,'PRODUCT_NOT_FOUND','This product is unavailable.');
        data=await listPublic(publicMatch[1]);
      }
      else if((adminMatch && req.method==='POST') || (p==='/api/admin/shop/reviews' && req.method==='GET')) {
        // Required integration callback must validate an individual staff session, MFA and global
        // shop.moderate grant. Never accept actor/scope/grants from the request body or static tokens.
        const staff=authorizeModeration && await authorizeModeration(req,'shop.moderate');
        if(!staff?.staff_id || staff.scope_kind!=='global')fail(403,'STAFF_FORBIDDEN','Platform Shop moderation permission is required.');
        if(p==='/api/admin/shop/reviews') {
          const rows=(await pool.query("SELECT * FROM howdi_shop_reviews WHERE status='PENDING' ORDER BY created_at,code LIMIT 100")).rows;
          sendJSON(res,200,{status:'success',reviews:rows.map(dto)});return true;
        }
        const {status,note}=await getBody(req);
        if(!['APPROVED','REJECTED'].includes(status) || typeof note!=='string' || !note.trim() || note.length>500)
          fail(400,'INVALID_DECISION','Choose an outcome and provide a reason of up to 500 characters.');
        data=await transaction(async c=>{
          const r=(await c.query(`UPDATE howdi_shop_reviews SET status=$2,decided_at=now() WHERE code=$1 AND status='PENDING' RETURNING *`,[adminMatch[1],status])).rows[0];
          if(!r)fail(409,'DECISION_CONFLICT','This review is unavailable or already decided.');
          await c.query(`INSERT INTO howdi_shop_review_events(review_code,actor_kind,actor_id,action,note) VALUES($1,'STAFF',$2,$3,$4)`,[r.code,staff.staff_id,status,note.trim()]);
          return {review:dto(r)};
        });
      } else if(p==='/api/shop/reviews' && req.method==='POST')data=await submit(await getUser(req),await getBody(req));
      else if(p==='/api/shop/reviews/mine' && req.method==='GET') {
        const user=await getUser(req);if(!user?.id)fail(401,'LOGIN_REQUIRED','Sign in to see your reviews.');
        data={reviews:(await pool.query('SELECT * FROM howdi_shop_reviews WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[user.id])).rows.map(dto)};
      } else fail(405,'METHOD_NOT_ALLOWED','This method is unavailable.');
      sendJSON(res,200,{status:'success',...data});
    } catch(e) {
      if(e.code==='42P01')sendJSON(res,503,{status:'error',code:'REVIEWS_UNAVAILABLE',message:'Reviews are temporarily unavailable. Nothing was posted.'});
      else sendJSON(res,e.status||500,{status:'error',code:e.status?e.code:'REVIEW_FAILED',message:e.status?e.message:'Unable to complete the review. Retry with the same request key.'});
    }
    return true;
  }
  return {handle,submit,listPublic};
}
module.exports={createShopReviews};

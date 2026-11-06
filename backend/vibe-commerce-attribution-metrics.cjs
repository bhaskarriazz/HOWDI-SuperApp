'use strict';

// These state pairs mirror reconcileVibeOrderAttributionV150E. Client event rows
// are intentionally not an authority for paid orders, buyers, or revenue.
const VERIFIED_ORDER_STATES = Object.freeze([
  Object.freeze(['CONVERTED', 'PAID']),
  Object.freeze(['PARTIALLY_REFUNDED', 'PAID']),
  Object.freeze(['REFUNDED', 'PAID']),
  Object.freeze(['REFUNDED', 'REFUNDED']),
]);

const VERIFIED_ORDER_STATE_SQL = `(${VERIFIED_ORDER_STATES.map(([attribution, payment]) =>
  `(UPPER(COALESCE(a.attribution_status,''))='${attribution}' AND UPPER(COALESCE(a.payment_status,''))='${payment}')`,
).join(' OR ')}) AND UPPER(COALESCE(a.order_status,''))<>'CANCELLED' AND a.order_item_id IS NOT NULL`;

const SUMMARY_QUERY = `
  SELECT COUNT(DISTINCT a.order_item_id)::int AS purchases,
         COALESCE(SUM(a.gross_revenue),0)::numeric AS gross_revenue,
         COALESCE(SUM(a.net_revenue),0)::numeric AS net_revenue,
         COUNT(DISTINCT a.customer_user_id)::int AS buyers
  FROM vibe_order_attribution a
  WHERE a.creator_user_id::text=$1 AND ${VERIFIED_ORDER_STATE_SQL}`;

const BEST_VIBES_QUERY = `
  SELECT v.id,v.caption,v.cover_url,
         COUNT(DISTINCT a.order_item_id)::int AS purchases,
         COALESCE(SUM(a.gross_revenue),0)::numeric AS revenue,
         COALESCE(vs.views,0)::int AS views
  FROM vibes v
  LEFT JOIN vibe_order_attribution a
    ON a.vibe_id=v.id AND a.creator_user_id::text=$1 AND ${VERIFIED_ORDER_STATE_SQL}
  LEFT JOIN vibe_stats vs ON vs.vibe_id=v.id
  WHERE v.creator_user_id::text=$1
  GROUP BY v.id,vs.views
  ORDER BY revenue DESC,purchases DESC LIMIT 10`;

const BEST_PRODUCTS_QUERY = `
  SELECT a.product_id AS entity_id,
         MAX(p.name) AS name,MAX(p.image_urls) AS image_urls,
         COUNT(DISTINCT a.order_item_id)::int AS purchases,
         COALESCE(SUM(a.gross_revenue),0)::numeric AS revenue
  FROM vibe_order_attribution a
  LEFT JOIN vendor_products p ON p.id::text=a.product_id
  WHERE a.creator_user_id::text=$1 AND a.product_id IS NOT NULL AND ${VERIFIED_ORDER_STATE_SQL}
  GROUP BY a.product_id
  ORDER BY revenue DESC,purchases DESC LIMIT 10`;

function isVerifiedAttribution(row, creatorUserId) {
  if (!row || row.order_item_id == null || row.creator_user_id == null) return false;
  if (String(row.creator_user_id) !== String(creatorUserId)) return false;
  if (String(row.order_status || '').toUpperCase() === 'CANCELLED') return false;
  const state = `${String(row.attribution_status || '').toUpperCase()}:${String(row.payment_status || '').toUpperCase()}`;
  return VERIFIED_ORDER_STATES.some(([attribution, payment]) => `${attribution}:${payment}` === state);
}

function summarizeVerifiedAttributions(rows, creatorUserId) {
  const byOrderItem = new Map();
  for (const row of rows || []) {
    if (!isVerifiedAttribution(row, creatorUserId)) continue;
    const id = String(row.order_item_id);
    if (!byOrderItem.has(id)) byOrderItem.set(id, row);
  }
  const items = [...byOrderItem.values()];
  const buyers = new Set(items.filter(row => row.customer_user_id != null).map(row => String(row.customer_user_id)));
  const sum = key => items.reduce((total, row) => total + Number(row[key] || 0), 0);
  return {
    purchases: items.length,
    buyers: buyers.size,
    gross_revenue: sum('gross_revenue'),
    net_revenue: sum('net_revenue'),
  };
}

module.exports = {
  BEST_PRODUCTS_QUERY,
  BEST_VIBES_QUERY,
  SUMMARY_QUERY,
  VERIFIED_ORDER_STATES,
  VERIFIED_ORDER_STATE_SQL,
  isVerifiedAttribution,
  summarizeVerifiedAttributions,
};

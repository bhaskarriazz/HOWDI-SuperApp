'use strict';

const PERIODS = Object.freeze({ day: '1 day', week: '7 days', month: '30 days' });
const { isVendorCatalogueEligible } = require('./vendor-catalogue-eligibility.cjs');

function createVendorOrderReport({ pool, getSessionUserFromRequest, getVendorForUser, sendJSON }) {
  if (!pool || typeof getSessionUserFromRequest !== 'function' || typeof getVendorForUser !== 'function' || typeof sendJSON !== 'function') {
    throw new TypeError('vendor order report dependencies are required');
  }

  async function handle(req, res, url) {
    if (req.method !== 'GET' || url.pathname !== '/api/vendor/reports/orders') return false;
    res.setHeader('Cache-Control', 'private, no-store');
    const user = await getSessionUserFromRequest(req);
    if (!user) {
      sendJSON(res, 401, { status: 'error', code: 'VENDOR_SESSION_REQUIRED', message: 'Vendor session is missing or expired.' });
      return true;
    }
    const period = String(url.searchParams.get('period') || 'month').toLowerCase();
    const interval = PERIODS[period];
    if (!interval) {
      sendJSON(res, 400, { status: 'error', code: 'REPORT_PERIOD_INVALID', message: 'Choose day, week or month.' });
      return true;
    }
    const vendor = await getVendorForUser(user.id);
    if (!vendor) {
      sendJSON(res, 403, { status: 'error', code: 'VENDOR_PROFILE_REQUIRED', message: 'Vendor profile not found.' });
      return true;
    }
    let activation;
    try {
      activation = (await pool.query(`
        SELECT LOWER(a.status) AS application_status,LOWER(vp.status) AS profile_status,
               LOWER(COALESCE(vp.kyc_status,'')) IN ('verified','approved') AS profile_documents_verified,
               LOWER(hv.status) AS business_status,LOWER(COALESCE(hv.kyc_status,'')) IN ('verified','approved') AS business_documents_verified,
               hv.active AS business_active,hv.catalogue_access,
               LOWER(COALESCE(vk.status,'')) IN ('verified','approved') AS documents_verified,
               u.is_active=TRUE AND UPPER(COALESCE(u.account_status,''))='ACTIVE' AS account_active,
               EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                 WHERE ur.user_id=vp.user_id AND r.code='VENDOR' AND r.is_active=TRUE AND UPPER(ur.role_status)='ACTIVE') AS capability_active
          FROM vendor_profiles vp JOIN users u ON u.id=vp.user_id
          LEFT JOIN LATERAL (SELECT status,converted_vendor_id FROM howdi_vendor_applications
            WHERE user_id=vp.user_id ORDER BY created_at DESC,id DESC LIMIT 1) a ON TRUE
          LEFT JOIN howdi_vendors hv ON hv.id=a.converted_vendor_id
          LEFT JOIN vendor_kyc vk ON vk.vendor_profile_id=vp.id
         WHERE vp.id=$1 AND vp.user_id=$2 LIMIT 1`, [vendor.id, user.id])).rows[0];
    } catch {
      sendJSON(res, 503, { status: 'error', code: 'VENDOR_CAPABILITY_UNAVAILABLE', message: 'Vendor access could not be verified.' });
      return true;
    }
    if (!isVendorCatalogueEligible(activation)) {
      sendJSON(res, 403, { status: 'error', code: 'VENDOR_CAPABILITY_INACTIVE', message: 'An active, verified Vendor capability is required.' });
      return true;
    }
    try {
      const metrics = (await pool.query(`
        WITH report_window AS (SELECT NOW() - $2::interval AS starts_at), owned AS (
          SELECT o.id AS order_id,o.status AS order_status,o.payment_status,o.created_at,
                 i.quantity,i.line_total,i.commercial_commission_amount,i.commercial_snapshot,i.fulfillment_status
          FROM orders o
          JOIN order_items i ON i.order_id=o.id AND i.vendor_profile_id=$1
          CROSS JOIN report_window w
          WHERE o.created_at >= w.starts_at
        ), order_totals AS (
          SELECT COUNT(DISTINCT order_id)::int AS orders,
                 COUNT(DISTINCT order_id) FILTER(WHERE UPPER(COALESCE(order_status,'')) IN ('CANCELLED','CANCELED'))::int AS cancelled_orders,
                 COUNT(DISTINCT order_id) FILTER(WHERE UPPER(COALESCE(order_status,'')) IN ('REJECTED','DELIVERY_EXCEPTION','FULFILMENT_EXCEPTION'))::int AS exception_orders,
                 COALESCE(SUM(quantity) FILTER(WHERE UPPER(COALESCE(order_status,'')) NOT IN ('CANCELLED','CANCELED')),0)::int AS units,
                 COALESCE(SUM(line_total) FILTER(WHERE UPPER(COALESCE(order_status,'')) NOT IN ('CANCELLED','CANCELED')),0)::numeric AS placed_line_total,
                 COALESCE(SUM(commercial_commission_amount) FILTER(WHERE UPPER(COALESCE(order_status,'')) NOT IN ('CANCELLED','CANCELED')),0)::numeric AS recorded_platform_commission,
                 COUNT(*) FILTER(WHERE UPPER(COALESCE(order_status,'')) NOT IN ('CANCELLED','CANCELED')
                   AND COALESCE(commercial_snapshot,'{}'::jsonb) <> '{}'::jsonb)::int AS items_with_policy_snapshot,
                 COUNT(*) FILTER(WHERE UPPER(COALESCE(order_status,'')) NOT IN ('CANCELLED','CANCELED'))::int AS active_items,
                 COUNT(DISTINCT order_id) FILTER(WHERE UPPER(COALESCE(payment_status,''))='PAID')::int AS provider_confirmed_orders
          FROM owned
        ), shipment_exceptions AS (
          SELECT COUNT(DISTINCT s.order_id)::int AS count
          FROM order_shipments s
          JOIN order_shipment_items osi ON osi.shipment_id=s.id
          JOIN order_items i ON i.id=osi.order_item_id AND i.vendor_profile_id=$1
          CROSS JOIN report_window w
          WHERE s.created_at >= w.starts_at
            AND UPPER(COALESCE(s.status,'')) IN ('DELIVERY_EXCEPTION','NDR','RTO_INITIATED','RTO_IN_TRANSIT')
        ), fulfillment AS (
          SELECT UPPER(COALESCE(fulfillment_status,'UNKNOWN')) AS state,COUNT(*)::int AS count
          FROM owned GROUP BY 1
        )
        SELECT ot.*,se.count AS shipment_exception_orders,
               COALESCE((SELECT jsonb_object_agg(state,count) FROM fulfillment),'{}'::jsonb) AS fulfilment_counts
        FROM order_totals ot CROSS JOIN shipment_exceptions se`, [vendor.id, interval])).rows[0];

      const inventory = (await pool.query(`
        SELECT COUNT(*) FILTER(WHERE LOWER(COALESCE(status,''))='published' AND archived_at IS NULL)::int AS published_products,
               COUNT(*) FILTER(WHERE LOWER(COALESCE(status,''))<>'deleted' AND archived_at IS NULL AND COALESCE(stock,0)<=0)::int AS out_of_stock_products,
               COUNT(*) FILTER(WHERE LOWER(COALESCE(status,''))<>'deleted' AND archived_at IS NULL
                 AND COALESCE(stock,0)>0 AND COALESCE(low_stock_threshold,0)>0 AND stock<=low_stock_threshold)::int AS low_stock_products
          FROM vendor_products WHERE vendor_profile_id=$1`, [vendor.id])).rows[0];

      const fullPolicyCoverage = Number(metrics.active_items || 0) === Number(metrics.items_with_policy_snapshot || 0);
      const netBeforeUnconfiguredCosts = fullPolicyCoverage
        ? Math.max(0, Number(metrics.placed_line_total || 0) - Number(metrics.recorded_platform_commission || 0))
        : null;
      sendJSON(res, 200, {
        status: 'success', version: 'C29-B1-REPORT-1', period,
        window: { startsAt: new Date(Date.now() - ({ day: 86400000, week: 7 * 86400000, month: 30 * 86400000 })[period]).toISOString() },
        orders: { total: Number(metrics.orders || 0), cancelled: Number(metrics.cancelled_orders || 0),
          exceptions: Math.max(Number(metrics.exception_orders || 0), Number(metrics.shipment_exception_orders || 0)),
          providerConfirmed: Number(metrics.provider_confirmed_orders || 0), fulfilmentCounts: metrics.fulfilment_counts || {} },
        inventory: { publishedProducts: Number(inventory.published_products || 0), lowStockProducts: Number(inventory.low_stock_products || 0), outOfStockProducts: Number(inventory.out_of_stock_products || 0) },
        sales: { currency: 'INR', units: Number(metrics.units || 0), placedLineTotal: Number(metrics.placed_line_total || 0),
          recordedPlatformCommission: Number(metrics.recorded_platform_commission || 0),
          expectedVendorNetBeforeProviderFeesTaxRefunds: netBeforeUnconfiguredCosts,
          expectedVendorNetDefinition: 'vendor order-item line totals less recorded item commission; excludes order-level tax/discounts, shipping, packaging, provider fees, refunds, and settlement',
          estimatedNetUnavailableReason: netBeforeUnconfiguredCosts === null ? 'COMMERCIAL_SNAPSHOT_INCOMPLETE' : null,
          providerFeeStatus: 'NOT_DEDUCTED_UNLESS_CONFIGURED', settlementStatus: 'NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION' },
        financialInputStatus: {
          vendorLineTotals: 'ORDER_ITEM_LINE_TOTALS',
          platformCommission: 'RECORDED_ORDER_ITEM_COMMISSION',
          discounts: 'ORDER_LEVEL_DISCOUNTS_NOT_ALLOCATED_TO_VENDOR',
          tax: 'ORDER_LEVEL_TAX_NOT_ALLOCATED_TO_VENDOR',
          shipping: 'SHIPMENT_CHARGES_NOT_ALLOCATED_TO_VENDOR_REPORT',
          packaging: 'NOT_CONFIGURED', providerFees: 'NOT_CONFIGURED',
          settlement: 'NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION',
        },
        sandbox: { moneyOperations: 'disabled', realPayments: false },
      });
      return true;
    } catch {
      sendJSON(res, 503, { status: 'error', code: 'VENDOR_REPORT_UNAVAILABLE', message: 'Order report is temporarily unavailable.' });
      return true;
    }
  }

  return { handle };
}

module.exports = { createVendorOrderReport, PERIODS };

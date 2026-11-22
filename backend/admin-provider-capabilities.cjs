'use strict';

async function listLogisticsProviderCapabilities(pool) {
  const ready = (await pool.query(`
    SELECT to_regclass('public.logistics_providers') IS NOT NULL AS providers,
           to_regclass('public.logistics_service_zones') IS NOT NULL AS zones
  `)).rows[0] || {};
  if (ready.providers !== true || ready.zones !== true) return { ok: false, providers: [] };

  const rows = (await pool.query(`
    SELECT lp.provider_key,lp.provider_name,lp.provider_type,lp.is_enabled,lp.is_operational,
           lp.supports_pickup,lp.supports_tracking,lp.supports_cod,lp.supports_reverse,
           COUNT(z.id) FILTER (WHERE z.is_active IS TRUE)::int AS active_zone_count,
           COUNT(z.id)::int AS total_zone_count
    FROM logistics_providers lp
    LEFT JOIN logistics_service_zones z ON z.provider_key=lp.provider_key
    GROUP BY lp.provider_key
    ORDER BY lp.priority ASC,lp.provider_name ASC
    LIMIT 100
  `)).rows;
  return {
    ok: true,
    providers: rows.map((row) => ({
      provider_key: String(row.provider_key || '').slice(0, 40),
      provider_name: String(row.provider_name || '').slice(0, 120),
      provider_type: String(row.provider_type || '').slice(0, 40),
      enabled_record: row.is_enabled === true,
      operational_record: row.is_operational === true,
      capabilities: {
        pickup: row.supports_pickup === true,
        tracking: row.supports_tracking === true,
        cash_on_delivery: row.supports_cod === true,
        reverse_delivery: row.supports_reverse === true,
      },
      active_service_zone_count: Math.max(0, Number(row.active_zone_count) || 0),
      total_service_zone_count: Math.max(0, Number(row.total_zone_count) || 0),
      runtime_verified: false,
    })),
  };
}

module.exports = { listLogisticsProviderCapabilities };

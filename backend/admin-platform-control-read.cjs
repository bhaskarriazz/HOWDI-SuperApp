"use strict";

const MODULES = new Set(["CONNECT", "SHOP", "WORKS", "LEARN", "HPAY", "MY_HOWDI"]);

function projectFlagConfig(config) {
  let value = config;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { rollout_percentage: null, kill_switch: null };
  const rollout = value.rollout_percentage;
  return {
    rollout_percentage: typeof rollout === "number" && Number.isInteger(rollout) && rollout >= 0 && rollout <= 100 ? rollout : null,
    kill_switch: typeof value.kill_switch === "boolean" ? value.kill_switch : null,
  };
}

async function listModuleControls(pool) {
  const rows = (await pool.query(`
    SELECT module,enabled,maintenance_mode,maintenance_message,updated_at
    FROM howdi_platform_module_controls_v165c
    ORDER BY module
  `)).rows;
  return rows.filter((row) => MODULES.has(String(row.module || "").toUpperCase())).map((row) => ({
    module: String(row.module).toUpperCase(),
    enabled: row.enabled === true,
    maintenance_mode: row.maintenance_mode === true,
    maintenance_message: row.maintenance_message == null ? null : String(row.maintenance_message).slice(0, 240),
    updated_at: row.updated_at || null,
  }));
}

async function listFeatureFlags(pool) {
  const rows = (await pool.query(`
    SELECT flag_key,module,enabled,config,updated_at
    FROM howdi_platform_feature_flags_v165c
    ORDER BY module,flag_key
    LIMIT 500
  `)).rows;
  return rows.map((row) => ({
    flag_key: String(row.flag_key || "").slice(0, 100),
    module: String(row.module || "PLATFORM").toUpperCase().slice(0, 30),
    enabled: row.enabled === true,
    ...projectFlagConfig(row.config),
    updated_at: row.updated_at || null,
  }));
}

module.exports = { projectFlagConfig, listModuleControls, listFeatureFlags };

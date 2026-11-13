"use strict";

// Q004 Option B: this isolation switch is inert unless explicitly selected for
// the named local disposable database. It never selects a referral schema.
const EXCLUDED_TABLES = Object.freeze([
  "user_referral_profiles", "user_referrals", "howdi_referral_codes",
  "howdi_referrals", "howdi_referral_events", "howdi_connect_space_referrals",
  "howdi_connect_creator_invites", "howdi_connect_creator_invite_redemptions",
  "howdi_connect_opportunity_referrals", "howdi_connect_learning_referrals",
  "howdi_shop_referral_events_v162d", "howdi_learning_referral_events_v163c",
]);
const UNAVAILABLE = Object.freeze({
  status: "error", code: "PREVIEW_REFERRALS_UNAVAILABLE",
  message: "Referrals are unavailable in this preview.",
});

function createPreviewReferralGate(env = process.env) {
  const disabled = env.HOWDI_PREVIEW_REFERRALS_DISABLED === "1";
  if (disabled) {
    let db;
    try { db = new URL(env.DATABASE_URL); } catch { /* refused below */ }
    if (!db || !["postgres:", "postgresql:"].includes(db.protocol) ||
        db.hostname !== "127.0.0.1" || db.port !== "55433" ||
        db.pathname !== "/howdi_b0_preview" || env.MONEY_DISABLED !== "true") {
      throw new Error("PREVIEW_REFERRAL_ISOLATION_REQUIRES_APPROVED_LOCAL_PREVIEW");
    }
  }
  function blocks(pathname) {
    if (!disabled) return false;
    let path = String(pathname || "").split("?")[0].split("#")[0];
    try { path = decodeURIComponent(path); } catch { /* raw path still checked */ }
    path = path.replace(/\/{2,}/g, "/").replace(/\/$/, "").toLowerCase();
    return /^\/api\/(?:referrals?|(?:shop|learn)\/[^/]+\/referrals?)(?:\/|$)/.test(path) ||
      /^\/api\/connect\/(?:creator-invites(?:\/|$)|learning-referral(?:\/|$)|spaces\/[^/]+\/referral(?:\/|$)|posts\/[^/]+\/refer(?:\/|$))/.test(path);
  }
  return Object.freeze({
    disabled,
    blocks,
    // Signup must ignore optional referral input before any lookup/attribution.
    signupCode: (value) => disabled ? "" : value,
    unavailable: UNAVAILABLE,
  });
}

module.exports = { createPreviewReferralGate, EXCLUDED_TABLES, UNAVAILABLE };

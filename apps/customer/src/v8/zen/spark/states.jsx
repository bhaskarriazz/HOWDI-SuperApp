// A4 states — Spark: R05 Spark asks first (consent) · R06 Spark can't answer right now (approved Zen V2 amendments, built from the frames).
// There is no Spark assistant, consent or availability API, so: R05 records the choice on this device only (Preview, nothing is sent);
// R06 is reached from a REAL failure — the Shop lookup in Ask Spark (GET /api/search) failing — and keeps the person's real question.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZNote } from "../ZenKit.jsx";
import { ZrPage, ZrTop, ZrPrev, ZrHead, ZrHelp, ZrGetHelp, ZG, useOnline, ZrOffline } from "../zr/zrKit.jsx";
import { firstName } from "./common.jsx";
import { accountCacheOwner } from "../../../howdiAccountCache.js";

// Spark consent belongs to ONE signed-in account (Q-012B): {<feature>: "once" | "always" | "no"} stored under CONSENT_PREFIX + the account's
// public username, on this device only, until Spark has a consent API. No account (guest, signed out) = nothing read, nothing written.
// The old device-wide CONSENT_KEY is never read as a grant. Every key starting with CONSENT_KEY is cleared at each account boundary
// (sign-out, expiry, a different account signing in) by howdiAccountCache, so one account's "Always allow" never reaches another.
export const CONSENT_KEY = "howdi.zen.spark.consent";
export const CONSENT_PREFIX = CONSENT_KEY + ":";
export const consentAccount = (ctx) => { const u = ctx && ctx.user; const k = u ? (u.public_username || u.username || (u.id != null ? String(u.id) : "")) : ""; return k ? String(k) : ""; };
// Read and written only while that account is the device's current owner: a stale tab still showing an account that another tab has
// signed out (or replaced) can neither write nor read a grant.
const consentStore = (account) => (typeof account === "string" && account && accountCacheOwner() === account.trim().toLowerCase() ? CONSENT_PREFIX + account : "");
const plainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
export const consentGet = (account) => { const k = consentStore(account); if (!k) return {}; try { const v = JSON.parse(localStorage.getItem(k)); return plainObject(v) ? v : {}; } catch { return {}; } };
export const consentSet = (account, feature, v) => { const k = consentStore(account); if (!k || !feature) return; try { const all = consentGet(account); if (v) all[feature] = v; else delete all[feature]; localStorage.setItem(k, JSON.stringify(all)); } catch { /* private mode */ } };
// Only an explicit "always" for this account and feature allows Spark to skip asking.
export const consentAllows = (account, feature) => consentGet(account)[feature] === "always";
// "once" is recorded but nothing reads or consumes it yet, and it never allows skipping the question (only "always" does). A feature that
// relies on it must consume it once for the same signed-in owner; see docs/handoffs/Q012A-SPARK-CONSENT-FOLLOWUP.md.

// ---- R05 · Spark asks first -----------------------------------------------------------------------------------------------------------------
// params: { feature, who, uses: [..], wontUse: [..], question, onAllow(scope) } — the feature that needs the data describes itself.
export function R05({ go, back, ctx, params, say }) {
  const online = useOnline(); const who = params.who || "this person"; const feature = params.feature || "gift";
  const uses = params.uses || [`Interests ${who} chose to share with you`, "Your HOWDI Shop orders from the last 6 months"];
  const wont = params.wontUse || [`Your messages with ${who}`, "HPay balance, payments and location"];
  const [done, setDone] = useState("");
  const decide = (scope) => { consentSet(consentAccount(ctx), feature, scope); setDone(scope); if (params.onAllow && scope !== "no") params.onAllow(scope); back(); };
  return (
    <ZrPage id="R05" title="Spark asks first" onBack={back}>
      {!online && <ZrOffline />}
      <ZCard className="zr-card"><ZrTop icon={ZI.spark} title={params.question || `Can I use ${who}'s shared interests and your past orders to suggest gifts?`}><p>Only for this {feature === "gift" ? "gift idea" : "answer"}. Nothing is sent to {who} or to sellers.</p></ZrTop></ZCard>
      <ZCard className="zr-card zr-uses">
        <div className="k"><small>WILL USE</small><span className="zr-scope">Personal</span></div>
        <ul>{uses.map((u) => <li key={u}>{ZI.check}<span>{u}</span></li>)}</ul>
        <hr />
        <div className="k"><small className="no">WON'T USE</small></div>
        <ul>{wont.map((u) => <li key={u} className="no">{ZG.cross}<span>{u}</span></li>)}</ul>
      </ZCard>
      <ZNote kind="info" className="prev">Preview — Spark doesn't read your data yet. Your choice is kept on this phone only; nothing is sent.</ZNote>
      <div className="zr-actions">
        <ZBtn onClick={() => decide("once")}>Allow once</ZBtn>
        <div className="zr-actions two"><ZBtn kind="sec" onClick={() => decide("always")}>Always allow</ZBtn><ZBtn kind="sec" onClick={() => decide("no")}>Don't allow</ZBtn></div>
      </div>
      <ZrHelp><button type="button" className="zk-link" onClick={() => go("SP06")}>Manage what Spark uses</button> · <ZrGetHelp ctx={ctx} /></ZrHelp>
    </ZrPage>
  );
}

// ---- R06 · Spark can't answer right now ----------------------------------------------------------------------------------------------------
// params: { q (the question, kept), error }
export function R06({ go, back, replace, ctx, params, say }) {
  const online = useOnline(); const q = String(params.q || "").trim();
  const name = firstName(ctx.user);
  return (
    <ZrPage id="R06" title="Spark" onBack={back}>
      {!online && <ZrOffline />}
      <ZCard className="zr-card">
        <ZrTop icon={ZG.pause} title="Spark can't answer right now"><p>{online ? "A short pause on our side, not your connection." : "You're offline right now."} Nothing was lost and nothing was shared.</p><ZrPrev>Preview</ZrPrev></ZrTop>
        {q && <div className="zr-q"><small>YOUR QUESTION, KEPT</small><p>“{q}”</p></div>}
      </ZCard>
      <ZBtn onClick={() => (q ? replace("SP02", { q }) : back())}>Try again</ZBtn>
      <ZrHead title="Or try another way" />
      <div className="zk-card zk-list zr-list">
        <button type="button" className="zr-link-row" onClick={() => (ctx.openZen ? ctx.openZen("spark", "SV01", { q }) : say("SmartView isn't available here yet."))}><span className="zk-ric tile">{ZI.globe}</span><span className="zk-rt"><b>Search the web in SmartView</b><small>Your question carried over · <ZrPrev sm>Preview</ZrPrev></small></span><span className="zk-rch">{ZI.chev}</span></button>
        <button type="button" className="zr-link-row" onClick={() => ctx.openZen?.("home", "G08")}><span className="zk-ric tile">{ZI.users}</span><span className="zk-rt"><b>Ask the community</b><small>Real people in Spaces{name ? "" : ""}</small></span><span className="zk-rch">{ZI.chev}</span></button>
      </div>
      <ZrHelp>Still stuck? <ZrGetHelp ctx={ctx} /></ZrHelp>
    </ZrPage>
  );
}

export const SCREENS = { R05, R06 };

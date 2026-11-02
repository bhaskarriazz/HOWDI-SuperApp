// A4 states — Spark: R05 Spark asks first (consent) · R06 Spark can't answer right now (approved Zen V2 amendments, built from the frames).
// There is no Spark assistant, consent or availability API, so: R05 records the choice on this device only (Preview, nothing is sent);
// R06 is reached from a REAL failure — the Shop lookup in Ask Spark (GET /api/search) failing — and keeps the person's real question.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZNote } from "../ZenKit.jsx";
import { ZrPage, ZrTop, ZrPrev, ZrHead, ZrHelp, ZrGetHelp, ZG, useOnline, ZrOffline } from "../zr/zrKit.jsx";
import { firstName } from "./common.jsx";

export const CONSENT_KEY = "howdi.zen.spark.consent"; // {<feature>: "always"} — device-local until Spark has a consent API
export const consentGet = () => { try { return JSON.parse(localStorage.getItem(CONSENT_KEY)) || {}; } catch { return {}; } };
export const consentSet = (feature, v) => { try { const all = consentGet(); if (v) all[feature] = v; else delete all[feature]; localStorage.setItem(CONSENT_KEY, JSON.stringify(all)); } catch { /* private mode */ } };
// "once" is used up by the feature that reads it (the screens re-mount between R05 and the caller, so it travels through storage).

// ---- R05 · Spark asks first -----------------------------------------------------------------------------------------------------------------
// params: { feature, who, uses: [..], wontUse: [..], question, onAllow(scope) } — the feature that needs the data describes itself.
export function R05({ go, back, ctx, params, say }) {
  const online = useOnline(); const who = params.who || "this person"; const feature = params.feature || "gift";
  const uses = params.uses || [`Interests ${who} chose to share with you`, "Your HOWDI Shop orders from the last 6 months"];
  const wont = params.wontUse || [`Your messages with ${who}`, "HPay balance, payments and location"];
  const [done, setDone] = useState("");
  const decide = (scope) => { consentSet(feature, scope); setDone(scope); if (params.onAllow && scope !== "no") params.onAllow(scope); back(); };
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

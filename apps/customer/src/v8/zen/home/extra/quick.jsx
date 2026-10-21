// Owner: A3 quickstart. Zen V2 — Home module: Q01–Q03 Quick Start, Q04 Role contextual, SM01 Share a Moment.
// Proofs: AMENDMENT-REVIEW-20261012 Q01-QuickStart-Goal / Q02-QuickStart-Language / Q03-QuickStart-Ready / Q04-Role-Contextual / SM01-Share-Moment (approved).
//   Q01–Q03  device-local only: goal ("howdi.zen.quickstart"), language/text size/contrast/motion via the existing V8 prefs (same store as G12).
//            "Read aloud" and "More…" languages have no backend/support yet -> inactive with the plain reason.
//   Q04      opens the existing Seller application (roles/BZ01); nothing is granted here.
//   SM01     a Moment draft is saved on this device only. Sharing, photos and audience lists have no backend yet -> inactive.
// No Shop, checkout, payment or cancellation code is touched. No data is invented.
import { useState } from "react";
import { ZI, ZBtn, ZNote, ZPill, ZSheet, ZToggle, ZChips, ZSeg } from "../../ZenKit.jsx";
import { loadV8Prefs, saveV8Prefs, applyV8Prefs } from "../../../V8System.jsx";
import { Page, firstName, lsGet, lsSet } from "../homeShared.jsx";
import "./activity.css";

export const QS_KEY = "howdi.zen.quickstart";
export const MOMENT_DRAFT_KEY = "howdi.zen.momentDraft";
export const QS_GOALS = [["learn", "Learn a skill", ZI.book], ["buy", "Buy handmade", ZI.bag], ["help", "Get help at home", ZI.home], ["ride", "Book a ride", ZI.route], ["earn", "Earn from my skill", ZI.wallet], ["look", "Just look around", ZI.spark]];
export const QS_LANGS = [["en", "English"], ["te", "తెలుగు"], ["hi", "हिन्दी"]];
export const MOODS = ["Reflective", "Grateful", "Joyful", "Calm", "Proud"];
const loadQs = () => { const v = lsGet(QS_KEY, {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
const goalLabel = (g) => QS_GOALS.find(([k]) => k === g)?.[1] || "";

function QsShell({ step, kicker, title, sub, onSkip, children }) {
  return (
    <Page id={`Q0${step}`} bare>
      <div className="zq-top"><b className="zq-logo">HOWDI<i>.</i></b><button type="button" className="zq-skip" onClick={onSkip}>Skip</button></div>
      <div className="zq-dots" role="img" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map((n) => <i key={n} className={n === step ? "on" : ""} />)}</div>
      <small className="zq-kick">{kicker}</small>
      <h1 className="zq-h">{title}</h1>
      {sub && <p className="zq-sub">{sub}</p>}
      {children}
    </Page>
  );
}

// ---------------------------------------------------------------- Q01 What would you like to do first?
export function Q01({ go }) {
  const [sel, setSel] = useState(() => (Array.isArray(loadQs().goals) ? loadQs().goals : []));
  const toggle = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const next = () => { lsSet(QS_KEY, { ...loadQs(), goals: sel }); go("Q02"); };
  return (
    <QsShell step={1} kicker="QUICK START · 1 OF 3" title="What would you like to do first?" sub="Optional — pick any, or none at all." onSkip={() => go("G01")}>
      <div className="zq-grid" data-testid="Q01-goals">{QS_GOALS.map(([k, l, ic]) => <button type="button" key={k} className={`zq-tile${sel.includes(k) ? " on" : ""}`} aria-pressed={sel.includes(k)} onClick={() => toggle(k)}><span className="zk-ric tile">{ic}</span><b>{l}</b></button>)}</div>
      <p className="zq-note">{ZI.refresh}<span>You can change this anytime</span></p>
      <ZBtn onClick={next}>Continue</ZBtn>
    </QsShell>
  );
}

// ---------------------------------------------------------------- Q02 Language & accessibility
export function Q02({ go }) {
  const [p, setP] = useState(loadV8Prefs);
  const upd = (patch) => setP((x) => { const n = { ...x, ...patch }; saveV8Prefs(n); applyV8Prefs(n); return n; });
  const size = p.textScale <= 95 ? 90 : p.textScale >= 110 ? 115 : 100;
  return (
    <QsShell step={2} kicker="QUICK START · 2 OF 3" title="Language & accessibility" sub="Set HOWDI up the way you read best." onSkip={() => go("G01")}>
      <div className="zk-card zk-list zv-grp" data-testid="Q02-card">
        <div className="zq-sec"><b>Language</b>
          <ZChips items={[...QS_LANGS, ["more", "More…"]]} value={p.language || "en"} onChange={(v) => v !== "more" && upd({ language: v })} />
          <small className="zq-hint">More languages aren't available yet. Some screens may still show English.</small></div>
        <div className="zq-sec"><b>Text size</b>
          <ZSeg items={[["90", "A"], ["100", "A"], ["115", "A"]]} value={String(size)} onChange={(v) => upd({ textScale: Number(v) })} /></div>
        <div className="zk-row"><span className="zk-rt"><b>High contrast</b><small>Stronger lines and darker text</small></span><ZToggle on={p.highContrast} onChange={(v) => upd({ highContrast: v })} label="High contrast" /></div>
        <div className="zk-row off" data-soon="1" aria-disabled="true"><span className="zk-rt"><b>Read aloud</b><small>Not available yet</small></span><ZToggle on={false} disabled label="Read aloud" /></div>
        <div className="zk-row"><span className="zk-rt"><b>Reduce motion</b><small>Calmer transitions, no auto-play</small></span><ZToggle on={p.reducedMotion} onChange={(v) => upd({ reducedMotion: v })} label="Reduce motion" /></div>
      </div>
      <p className="zq-note">{ZI.shield}<span><b>Always free.</b> Change these anytime in My HOWDI.</span></p>
      <ZBtn onClick={() => { lsSet(QS_KEY, { ...loadQs(), langDone: true }); go("Q03"); }}>Continue</ZBtn>
    </QsShell>
  );
}

// ---------------------------------------------------------------- Q03 You're set
export function Q03({ go, ctx }) {
  const qs = loadQs(); const p = loadV8Prefs();
  const goals = (Array.isArray(qs.goals) ? qs.goals : []).map(goalLabel).filter(Boolean);
  const lang = QS_LANGS.find(([k]) => k === (p.language || "en"))?.[1] || "English";
  const text = p.textScale <= 95 ? "Smaller text" : p.textScale >= 110 ? "Larger text" : "Default text";
  const name = firstName(ctx);
  const finish = () => { lsSet(QS_KEY, { ...qs, done: true }); go("G01"); };
  return (
    <QsShell step={3} kicker="QUICK START · DONE" title={name ? `You're set, ${name}` : "You're set"} sub="One identity. Many opportunities." onSkip={finish}>
      <div className="zk-card zk-list zv-grp" data-testid="Q03-summary">
        <div className="zk-row"><span className="zk-ric tile">{ZI.book}</span><span className="zk-rt"><small>First up</small><b>{goals.length ? goals.join(" · ") : "Nothing picked — just look around"}</b></span><button type="button" className="zq-change" onClick={() => go("Q01")}>Change</button></div>
        <div className="zk-row"><span className="zk-ric tile">{ZI.globe}</span><span className="zk-rt"><small>Language &amp; reading</small><b>{lang} · {text}</b></span><button type="button" className="zq-change" onClick={() => go("Q02")}>Change</button></div>
        <div className="zk-row"><span className="zk-ric tile">{ZI.user}</span><span className="zk-rt"><small>You start in</small><b>Personal space</b></span></div>
      </div>
      <ZNote icon={ZI.info}>Roles like Seller, Teacher or Kisan are added only when you need them.</ZNote>
      <ZBtn onClick={finish}>Go to HOWDI</ZBtn>
    </QsShell>
  );
}

// ---------------------------------------------------------------- Q04 Role contextual (Seller)
export function Q04({ back, ctx, params }) {
  const [open, setOpen] = useState(true);
  const title = String(params?.title || "").slice(0, 80);
  const close = () => { setOpen(false); back?.(); };
  return (
    <Page id="Q04" bare>
      {title && <h1 className="zq-h" style={{ opacity: .5 }}>{title}</h1>}
      {open && (
        <ZSheet title="To sell on HOWDI, add the Seller role" sub="Takes about 3 minutes" onClose={close}>
          <div className="zv-sheetbody" data-testid="Q04-sheet">
            <small className="zq-kick">SELL SOMETHING SIMILAR</small>
            <b>What it adds</b>
            <div className="zk-card zk-list zv-grp" style={{ boxShadow: "none" }}>
              <div className="zk-row"><span className="zk-ric tile">{ZI.store}</span><span className="zk-rt"><b>Business OS</b><small>Your store, products and orders</small></span></div>
              <div className="zk-row"><span className="zk-ric tile">{ZI.card}</span><span className="zk-rt"><b>Payouts to HPay</b><small>Preview — payments not live</small></span></div>
            </div>
            <ZNote icon={ZI.lock}><span><b>Stays private</b> Your personal profile and wallet history are never shown to customers.</span></ZNote>
            <div className="zh-two"><ZBtn kind="sec" onClick={close}>Not now</ZBtn><ZBtn onClick={() => ctx.openZen?.("roles", "BZ01")}>Add Seller role</ZBtn></div>
          </div>
        </ZSheet>)}
    </Page>
  );
}

// ---------------------------------------------------------------- SM01 Share a Moment (draft, this device only)
export function SM01({ back, say }) {
  const saved = lsGet(MOMENT_DRAFT_KEY, null);
  const [text, setText] = useState(() => String(saved?.text || ""));
  const [mood, setMood] = useState(() => (MOODS.includes(saved?.mood) ? saved.mood : "Reflective"));
  const [hasDraft, setHasDraft] = useState(Boolean(saved));
  const save = () => { lsSet(MOMENT_DRAFT_KEY, { text: text.slice(0, 500), mood, audience: "Only me", at: Date.now() }); setHasDraft(true); say?.("Draft saved on this device."); };
  return (
    <Page id="SM01" bare>
      <div className="zk-head"><div className="l"><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><div className="t"><h1>Share a Moment</h1></div></div><div className="r"><ZPill>Draft</ZPill></div></div>
      <div className="zk-card" data-testid="SM01-card">
        <div className="zq-photo off" data-soon="1" aria-disabled="true">{ZI.camera}<b>Photo — optional</b><small>Not available yet</small></div>
        <textarea className="zq-text" aria-label="Write a few words" placeholder="Write a few words…" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <h2 className="zq-h2">Mood</h2>
      <ZChips items={MOODS.map((m) => [m, m])} value={mood} onChange={setMood} />
      <ZNote icon={ZI.info}>You choose the mood. HOWDI never guesses how you feel.</ZNote>
      <div className="zk-card zk-list zv-grp"><div className="zk-row"><span className="zk-ric tile">{ZI.lock}</span><span className="zk-rt"><small>Who sees it</small><b>Only me</b></span><ZPill>Default</ZPill></div></div>
      <small className="zq-hint">Drafts are private and stay on this device. Sharing Moments isn't available yet.</small>
      <div className="zh-two"><ZBtn kind="sec" className="off" data-soon="1" aria-disabled="true" onClick={() => say?.("Choosing an audience isn't available yet.")}>Choose who sees it</ZBtn><ZBtn onClick={save}>{hasDraft ? "Update draft" : "Save draft"}</ZBtn></div>
    </Page>
  );
}

export const SCREENS = { Q01, Q02, Q03, Q04, SM01 };

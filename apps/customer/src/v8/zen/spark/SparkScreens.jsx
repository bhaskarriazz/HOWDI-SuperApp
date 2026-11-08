// SP01–SP06 (Zen V2): Spark home, Ask, Voice, Snap, Review plan ("Moments"), What Spark uses.
// Real: first name (ctx.user), product lookups in Ask (GET /api/search, same endpoint as Ask HOWDI/global search), "Download my data" (GET /api/v8/me/export).
// Preview only (no Spark assistant / voice / vision / life-moments / privacy-preference APIs exist): sample plan, voice, snap, review, toggles.
import { useEffect, useRef, useState } from "react";
import { streamMessage, errorText, cancelStream, parseStructuredActions, BASE as SPARK } from "./sparkChat.mjs";
import { ZI, ZRow, ZList, ZCard, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZToggle, ZCheck, ZPage } from "../ZenKit.jsx";
import { Scr, firstName, inr, PREVIEW_MSG, Loading, ErrorBox, Empty } from "./common.jsx";
import { consentGet, consentSet } from "./states.jsx"; // R05 consent (device-local, Preview)

const SAMPLE_PLAN = [
  { id: "k", t: "Crochet keychain by Lakshmi", s: "Shop · Hanamkonda", p: 249 },
  { id: "c", t: "Cake + decor", s: "Work · set up tomorrow, 6 pm", p: 600 },
  { id: "m", t: "Midnight wish", s: "Connect · you approve the text", p: 0 },
];

export function SP01({ go, ctx, say, back, depth }) {
  const [q, setQ] = useState(""); const name = firstName(ctx.user);
  const ask = (t) => { const v = String(t ?? q).trim(); if (v) go("SP02", { q: v }); };
  return (
    <Scr id="SP01" kicker="SPARK · YOUR PERSONAL AI" title={name ? `What can I do for you, ${name}?` : "What can I do for you?"} rootBack={depth === 1 && ctx.hasExit ? back : undefined}>
      <form className="zsp-ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <label><span>Ask anything</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Plan, explain, find or learn…" aria-label="Ask anything" /></label>
        <button type="button" className="zsp-sq" aria-label="Voice" onClick={() => go("SP03")}>{ZI.mic}</button>
        <button type="button" className="zsp-sq" aria-label="Snap a photo" onClick={() => go("SP04")}>{ZI.camera}</button>
      </form>
      <ZChips items={["Book an auto", "Find an electrician", "Buy organic vegetables", "Learn a stitch", "Share a vibe"]} onChange={ask} />
      <section className="zk-sec">
        <div className="zk-sec-h"><h2>Coming up</h2><span className="rowf"><ZPreview /><button className="zk-link" onClick={() => go("SP05")}>Life moments</button></span></div>
        <ZList>
          <ZRow icon={ZI.heart} title="Ravi's birthday" sub="Tomorrow · a plan is ready to review" chev onClick={() => go("SP05")} />
          <ZRow icon={ZI.book} title="Arjun's science test" sub="Friday · 15-minute revision together" chev onClick={() => say("Preview — revision plans aren't connected yet")} />
        </ZList>
        <small className="zsp-muted">Sample moments — Spark doesn't read your contacts or calendar yet.</small>
      </section>
      <ZRow className="zk-card" icon={ZI.globe} title="Open SmartView" sub="Search the web inside HOWDI" chev onClick={() => say("SmartView isn't available here yet.")} />{/* R3-B R1: no blank navigation — SmartView is not in this build */}
      <ZLink onClick={() => go("SP06")} className="zsp-uses"><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>{ZI.shield}What Spark uses — you're in control</span></ZLink>
    </Scr>
  );
}

export function SP02({ back, go, params, ctx }) {
  const [msgs, setMsgs] = useState([]); const [t, setT] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [hist, setHist] = useState(null); // null (closed) | { loading, items, error }
  const [st, setSt] = useState(null); const code = useRef(null); const ctl = useRef(null); const bottom = useRef(null); const auto = useRef(false);
  useEffect(() => { if (!ctx.user) return undefined; let live = true; ctx.api(`${SPARK}/status`).then((d) => live && setSt(d), () => live && setSt({ available: false, reason: "Spark couldn’t be reached.", features: {} })); return () => { live = false; }; }, [ctx.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "end" }); }, [msgs]);
  useEffect(() => () => ctl.current?.abort(), []);
  const openHistory = async () => {
    setHist({ loading: true, items: [], error: "" });
    try { const d = await ctx.api(`${SPARK}/conversations`); setHist({ loading: false, items: d?.conversations || [], error: "" }); }
    catch (e) { setHist({ loading: false, items: [], error: errorText(e?.code, e?.status) }); }
  };
  const resume = async (c) => {
    if (busy) return; setErr("");
    try { const d = await ctx.api(`${SPARK}/conversations/${c}`); code.current = c; setMsgs((d?.messages || []).map((m) => ({ role: m.role, content: m.content, status: m.status, mock: m.mock }))); setHist(null); }
    catch (e) { setErr(e?.status === 404 ? "That chat is no longer available." : errorText(e?.code, e?.status)); }
  };
  const removeChat = async (c) => {
    try { await ctx.api(`${SPARK}/conversations/${c}`, { method: "DELETE" }); setHist((h) => (h ? { ...h, items: h.items.filter((x) => x.code !== c) } : h)); if (code.current === c) { code.current = null; setMsgs([]); } }
    catch (e) { setErr(errorText(e?.code, e?.status)); }
  };
  const newChat = () => { if (busy) return; code.current = null; setMsgs([]); setErr(""); setHist(null); };
  useEffect(() => { if (params?.code && ctx.user) resume(params.code); }, [ctx.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const patchLast = (fn) => setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? fn(x) : x)));
  const ask = async (text) => {
    const v = String(text || "").trim(); if (!v || busy) return;
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    setErr(""); setBusy(true); setT(""); setMsgs((m) => [...m, { role: "user", content: v }, { role: "assistant", content: "", status: "streaming", mock: true }]);
    const ac = new AbortController(); ctl.current = ac;
    try {
      if (!code.current) code.current = (await ctx.api(`${SPARK}/conversations`, { method: "POST", body: {} })).conversation.code;
      await streamMessage({ apiBase: ctx.apiBase, headers: ctx.headers(), code: code.current, text: v, signal: ac.signal, onEvent: ({ name, data }) => {
        if (name === "delta") patchLast((x) => ({ ...x, content: x.content + (data?.text || "") }));
        else if (name === "done") { patchLast((x) => ({ ...x, content: data.message.content, status: "complete" })); setSt((s) => (s ? { ...s, quota: data.quota } : s)); }
        else if (name === "error") { patchLast((x) => ({ ...x, status: "failed" })); setErr(errorText(data?.code)); }
      } });
    } catch (e) {
      if (e?.name === "AbortError") patchLast((x) => ({ ...x, status: "cancelled" }));
      else { setMsgs((m) => (m.length && m[m.length - 1].role === "assistant" && !m[m.length - 1].content ? m.slice(0, -1) : m)); setErr(errorText(e?.code, e?.status)); if (e?.code === "QUOTA_EXHAUSTED") setSt((s) => (s ? { ...s, quota: { ...s.quota, remaining: 0 } } : s)); }
    } finally { setBusy(false); ctl.current = null; }
  };
  useEffect(() => { if (!auto.current && params?.q && ctx.user) { auto.current = true; ask(params.q); } }, [ctx.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (e) => { e.preventDefault(); ask(t); };
  const q = st?.quota; const out = q && q.remaining <= 0; const off = st && st.available === false;
  return (
    <Scr id="SP02" title="Ask Spark" onBack={back} foot={null}>
      <ZPreviewBanner>Test mode — answers come from a mock provider, not a real AI. Citations, web search, voice and HOWDI actions aren’t available yet.</ZPreviewBanner>
      {ctx.user && <div className="zsp-histbar"><button type="button" onClick={() => (hist ? setHist(null) : openHistory())} aria-expanded={Boolean(hist)}>Past chats</button><button type="button" onClick={newChat} disabled={busy || !msgs.length}>New chat</button></div>}
      {hist && <div className="zk-card zk-list" data-testid="SP02-history">
        {hist.loading && <Loading label="Loading your chats…" />}
        {hist.error && <ZNote kind="err" icon={ZI.alert}>{hist.error}</ZNote>}
        {!hist.loading && !hist.error && !hist.items.length && <p className="zsp-muted" style={{ padding: 12 }}>No past chats yet.</p>}
        {hist.items.map((c) => <ZRow key={c.code} icon={ZI.spark} title={c.title || "Chat"} sub={new Date(c.updated_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} chev right={<button type="button" className="zk-link" aria-label={`Delete chat ${c.title || ""}`} onClick={(e) => { e.stopPropagation(); removeChat(c.code); }}>Delete</button>} onClick={() => resume(c.code)} />)}
      </div>}
      {!ctx.user && <Empty icon="spark" title="Sign in to ask Spark" sub="Your chats are private to your account."><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></Empty>}
      {ctx.user && !msgs.length && <Empty icon="spark" title="Ask Spark anything" sub="This is a test conversation. Spark can’t search, book or buy for you yet." />}
      {msgs.map((m, i) => m.role === "user" ? <div key={i} className="zsp-bubble">{m.content}</div>
        : <div key={i} className="zsp-ai" data-testid="SP02-answer"><span className="zsp-aihead"><b>{ZI.spark}Spark</b><ZPreview>Test output</ZPreview></span>
          <p>{m.content || (m.status === "streaming" ? "…" : "")}</p>
          {m.status === "cancelled" && <small className="zsp-muted">Stopped.</small>}{m.status === "failed" && <small className="zsp-muted">Interrupted.</small>}</div>)}
      {off && <ZNote kind="lock" icon={ZI.alert}>{st.reason || "Spark isn’t available right now."}</ZNote>}
      {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
      {q && <small className="zsp-muted" data-testid="SP02-quota">{out ? "No test messages left today." : `${q.remaining} of ${q.daily_limit} test messages left today.`}</small>}
      <div ref={bottom} />
      <form className="zsp-follow" onSubmit={send}>
        <button type="button" aria-label="Voice (not available yet)" onClick={() => go("SP03")}>{ZI.mic}</button>
        <input value={t} maxLength={2000} disabled={Boolean(off || out) || !ctx.user} onChange={(e) => setT(e.target.value)} placeholder={ctx.user ? "Ask a follow-up…" : "Sign in to ask"} aria-label="Ask a follow-up" />
        {busy ? <button className="go" type="button" aria-label="Stop" onClick={() => { ctl.current?.abort(); if (code.current) cancelStream({ apiBase: ctx.apiBase, headers: ctx.headers?.(), code: code.current }); }}>{ZI.close || "■"}</button>
          : <button className="go" type="submit" aria-label="Send" disabled={!t.trim() || Boolean(off || out)}>{ZI.send}</button>}
      </form>
    </Scr>
  );
}

export function SP03({ back, replace, prevId }) {
  const [te, setTe] = useState(false);
  return (
    <div data-testid="SP03" className="zsp">
      <ZPage bare title="Spark voice">
        <div className="zsp-voice">
          <div className="zsp-vhead"><button className="zk-ib" aria-label="Close" onClick={back}>{ZI.x}</button>
            <button className="zsp-lang" onClick={() => setTe((v) => !v)} aria-label="Switch language">{te ? "తెలుగు" : "English"} <span style={{ color: "var(--z-cobalt)" }}>⇄</span> {te ? "English" : "తెలుగు"}</button></div>
          <div className="zk-chips" style={{ alignItems: "center" }}><span className="zsp-kick">SPARK VOICE</span><span className="zk-pill">Phase 2 — voice conversation</span><ZPreview /></div>
          <div className="zsp-rings" aria-hidden="true"><i /><i /><i /><i /><b>{ZI.mic}</b></div>
          <ZPreviewBanner>Voice isn't live yet — no microphone is used and nothing is recorded. This is how it will look.</ZPreviewBanner>
          <p className="zsp-trans">Plan something small for a birthday — maybe a cake <span>from the bakery near…</span></p>
          <p className="zsp-muted" style={{ fontSize: 13.5 }}>Spark shows you the plan first. Nothing is ordered or sent until you confirm.</p>
          <div className="zsp-vfoot"><ZBtn kind="sec" onClick={back}>End</ZBtn><ZBtn icon={ZI.edit} onClick={() => (prevId === "SP02" ? back() : replace("SP02", {}))}>Keyboard</ZBtn></div>
        </div>
      </ZPage>
    </div>
  );
}

export function SP04({ back, go, say }) {
  const [te, setTe] = useState(false);
  return (
    <Scr id="SP04" title="Your morning snap" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Photo understanding isn't connected yet. This is a sample snap — no photo is read or stored.</ZPreviewBanner>
      <div className="zsp-snap">[Photo — sunrise over a tulsi plant]<div className="chips"><span>Sunrise</span><span>Tulsi plant</span><span>Calm</span></div></div>
      <div className="zsp-quote">
        <div className="top"><small>YOUR QUOTE</small><div className="lang"><button className={!te ? "on" : ""} onClick={() => setTe(false)}>English</button><button className={te ? "on" : ""} onClick={() => setTe(true)}>తెలుగు</button></div></div>
        <h2>{te ? "“నెమ్మదైన ఉదయాలు బలమైన వేర్లను పెంచుతాయి.”" : "“Slow mornings grow the strongest roots.”"}</h2>
        <p>Spark · from what it sees in your photo</p>
      </div>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Send to someone</ZBtn><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Save to my day</ZBtn></div>
      <ZBtn onClick={() => say("Preview — stickers from Spark aren't connected yet")}>Make a sticker</ZBtn>
      <ZNote kind="lock">Your photo stays on your account; nothing is posted unless you share it.</ZNote>
    </Scr>
  );
}

export function SP05({ back, say }) {
  return (
    <Scr id="SP05" title="Review plan" onBack={back}>
      <ZPreviewBanner>Sample plan — Spark doesn't create plans yet. Nothing will be ordered, sent or paid.</ZPreviewBanner>
      <div className="zk-card" style={{ background: "var(--z-soft)", display: "flex", gap: 12, alignItems: "center" }}>
        <span className="zk-ric" style={{ background: "var(--z-card)" }}>{ZI.heart}</span>
        <div><span className="zsp-kick">LIFE MOMENT</span><b style={{ display: "block", fontSize: 17 }}>Ravi's birthday — tomorrow</b><small className="zsp-muted">Sample moment</small></div>
      </div>
      <ZCard>
        {[["Crochet keychain by Lakshmi", "Shop · delivered tomorrow noon", "₹249"], ["Cake + decor", "Work · tomorrow, 6 pm", "₹600"]].map(([t, s, p]) =>
          <div className="zsp-line" key={t}><span className="t"><b>{t}</b><small>{s}</small></span><em>{p}</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>)}
        <div className="zsp-line" style={{ borderBottom: 0, paddingBottom: 0 }}><span className="t"><b>Midnight wish</b><small>Message to Ravi · 12:00 am</small></span><em>Free</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>
        <p style={{ background: "var(--z-soft)", borderRadius: 14, padding: "12px 14px", fontSize: 14, lineHeight: 1.45, marginTop: 8 }}>"Happy birthday, Ravi! Every stitch of this year should carry a good memory."</p>
      </ZCard>
      <ZCard>
        <div className="zsp-head2"><span className="t" style={{ display: "flex", flexDirection: "column" }}><b>Pay ₹849 with HPay</b><small className="zsp-muted">HPay payments aren't live</small></span><span className="zsp-pill-amt">HPay</span></div>
        <div style={{ marginTop: 10 }}><ZPreview>Preview — payments not live</ZPreview></div>
      </ZCard>
      <b style={{ fontSize: 13.5 }}>Nothing happens until you tap Confirm.</b>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={back}>Change something</ZBtn><ZBtn onClick={() => say("Preview — nothing was ordered, sent or paid")}>Confirm plan</ZBtn></div>
    </Scr>
  );
}

const USES = [
  ["Birthdays from contacts on HOWDI", "Only people already on HOWDI", true], ["What friends choose to share", "Interests they made visible to you", true],
  ["Your purchases", "Orders on HOWDI Shop and Work", true], ["Your searches", "Off — Spark won't learn from them", false],
  ["Location for nearby help", "Area only, never shared", true],
];
export function SP06({ back, ctx, say }) {
  const [on, setOn] = useState(USES.map((u) => u[2]));
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    setBusy(true);
    try {
      const d = await ctx.api("/api/v8/me/export");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" })); a.download = "howdi-my-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    } catch (e) { say(e.message || "Couldn't prepare your data"); } finally { setBusy(false); }
  };
  return (
    <Scr id="SP06" title="What Spark uses" onBack={back}>
      <ZPreviewBanner>Preview — these choices aren't saved yet because Spark doesn't learn from your data yet.</ZPreviewBanner>
      <ZList>
        {USES.map(([t, s], i) => <ZRow key={t} tile={false} title={t} sub={s} right={<ZToggle on={on[i]} label={t} onChange={(v) => setOn((a) => a.map((x, j) => (j === i ? v : x)))} />} />)}
        <ZRow tile={false} title="Photos — only when you snap" sub="Needed to answer a snap" right={<span style={{ display: "inline-flex", gap: 8, alignItems: "center", color: "var(--z-muted)" }}>{ZI.lock}<ZToggle on label="Photos — only when you snap" disabled /></span>} />
      </ZList>
      <ZNote kind="shield"><b>Spark never posts, sends or pays on its own.</b></ZNote>
      <div className="zsp-btnrow"><ZBtn kind="sec" disabled={busy} onClick={download}>{busy ? "Preparing…" : "Download my data"}</ZBtn><ZBtn kind="danger" className="zsp-clear" onClick={() => say("Preview — Spark doesn't store a memory yet, so there is nothing to clear")}>Clear Spark memory</ZBtn></div>
    </Scr>
  );
}

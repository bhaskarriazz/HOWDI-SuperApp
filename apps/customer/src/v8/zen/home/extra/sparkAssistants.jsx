// Zen V2 — Spark assistants SPK010 Business, SPK011 Agriculture, SPK012 Career, SPK013 Event planning, SPK014 Media and entertainment.
// Connected to the provider-neutral Spark gateway (/api/v8/spark/*, backend/spark-gateway.cjs): the assistant is chosen when the chat starts and saved with it; history, streaming, stop and the daily quota are the gateway's.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZInput, ZNote, ZPill } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";
import { streamMessage, errorText, sparkProviderMode, BASE as SPARK } from "../../spark/sparkChat.mjs";

const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
function Assistant({ id, title, kind, hint, back, ctx }) {
  const user = signedIn(ctx); const [st, setSt] = useState(null); const [providerState, setProviderState] = useState(user ? "loading" : "idle");
  const [msgs, setMsgs] = useState([]); const [t, setT] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const code = useRef(null); const ac = useRef(null); const bottom = useRef(null);
  useEffect(() => {
    if (!user) { setSt(null); setProviderState("idle"); return undefined; }
    let live = true;
    setSt(null); setProviderState("loading");
    (async () => {
      try {
        const status = await ctx.api(`${SPARK}/status`);
        if (!live) return;
        setSt(status);
        const mode = sparkProviderMode(status);
        setProviderState(mode === "loading" ? "unconfirmed" : mode);
      } catch {
        if (live) { setSt(null); setProviderState("error"); }
      }
    })();
    return () => { live = false; };
  }, [ctx, user]);
  useEffect(() => {
    if (!user) return undefined;
    let live = true;
    (async () => {
      try {
        const list = await ctx.api(`${SPARK}/conversations?assistant=${kind}`);
        const last = list?.conversations?.[0];
        if (!last || !live) return;
        const data = await ctx.api(`${SPARK}/conversations/${last.code}`);
        if (!live) return;
        code.current = last.code;
        setMsgs((data.messages || []).map((m) => ({ role: m.role, content: m.content, status: m.status, mock: m.mock })));
      } catch (e) {
        if (live) setErr(errorText(e?.code, e?.status));
      }
    })();
    return () => { live = false; ac.current?.abort(); };
  }, [ctx, user, kind]);
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "end" }); }, [msgs]);
  const patch = (fn) => setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? fn(x) : x)));
  const providerMode = !user ? "idle" : providerState;
  const real = providerMode === "real"; const mock = providerMode === "mock";
  const canSend = real || mock;
  const ask = async () => {
    const v = t.trim(); if (!v || busy || !canSend) return; setErr(""); setBusy(true); setT(""); setMsgs((m) => [...m, { role: "user", content: v }, { role: "assistant", content: "", status: "streaming", mock }]);
    ac.current = new AbortController();
    try {
      if (!code.current) code.current = (await ctx.api(`${SPARK}/conversations`, { method: "POST", body: { assistant: kind } })).conversation.code;
      await streamMessage({ apiBase: ctx.apiBase, headers: ctx.headers(), code: code.current, text: v, signal: ac.current.signal, onEvent: ({ name, data }) => {
        if (name === "meta") patch((x) => ({ ...x, mock: typeof data?.mock === "boolean" ? data.mock : x.mock }));
        if (name === "delta") patch((x) => ({ ...x, content: x.content + (data?.text || "") }));
        else if (name === "done") { patch((x) => ({ ...x, content: data.message.content, status: "complete", mock: data.message.mock ?? x.mock })); setSt((s) => (s ? { ...s, quota: data.quota } : s)); }
        else if (name === "cancelled") { patch((x) => ({ ...x, status: "cancelled" })); setSt((s) => (s ? { ...s, quota: data.quota } : s)); }
        else if (name === "error") { patch((x) => ({ ...x, status: "failed" })); setErr(errorText(data?.code)); } } });
    } catch (e) {
      if (e?.name === "AbortError") patch((x) => ({ ...x, status: "cancelled" }));
      else { setMsgs((m) => (m.length && m[m.length - 1].role === "assistant" && !m[m.length - 1].content ? m.slice(0, -1) : m)); setErr(e?.code === "RATE_LIMITED" ? "You're sending messages too quickly. Wait a moment." : errorText(e?.code, e?.status)); }
    }
    setBusy(false);
  };
  const stop = async () => { try { if (code.current) await ctx.api(`${SPARK}/conversations/${code.current}/cancel`, { method: "POST", body: {} }); } catch { /* the stream is also aborted below */ } ac.current?.abort(); };
  const fresh = () => { if (busy) return; code.current = null; setMsgs([]); setErr(""); };
  const pill = mock ? <ZPill>Test mode</ZPill> : real ? <ZPill>AI-generated</ZPill> : null;
  const quota = (real || mock) && st?.quota ? ` · ${st.quota.remaining} of ${st.quota.daily_limit} ${mock ? "test " : ""}messages left today` : "";
  return <Page id={id} bare><Head title={title} onBack={back} pill={pill} />
    {!user ? <ZCard><p>Sign in to use this assistant.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      {providerMode === "loading" && <ZNote kind="info" icon={ZI.alert}>Checking Spark availability. No message will be sent until the provider is confirmed.</ZNote>}
      {mock && <ZNote kind="info" icon={ZI.alert}><span>This assistant uses a mock provider. Replies are test output, not advice. No real AI provider is used{quota}.</span></ZNote>}
      {real && <ZNote kind="info" icon={ZI.alert}><span>This assistant uses a real AI provider. Answers may be inaccurate and aren't professional advice{quota}.</span></ZNote>}
      {providerMode === "unavailable" && <ZNote kind="lock" icon={ZI.alert}>{typeof st?.reason === "string" && st.reason.trim() ? st.reason : "Spark isn’t available right now. No message was sent."}</ZNote>}
      {(providerMode === "error" || providerMode === "unconfirmed") && <ZNote kind="err" icon={ZI.alert}>Spark’s provider mode couldn’t be confirmed. Nothing was sent; reopen this screen to try again.</ZNote>}
      {!msgs.length && <ZCard><p>{hint}</p></ZCard>}
      {msgs.map((m, i) => <ZCard key={i}><b>{m.role === "user" ? "You" : title}</b><p style={{ whiteSpace: "pre-wrap" }}>{m.role === "assistant" && m.mock !== undefined ? `${m.mock ? "Test output: " : "AI-generated: "}` : ""}{m.content || (m.status === "streaming" ? "…" : "")}</p>{m.status === "cancelled" && <small>Stopped. What arrived is kept.</small>}{m.status === "failed" && <small>Couldn't finish this answer.</small>}</ZCard>)}
      <div ref={bottom} />
      {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
      <form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); ask(); }}><ZInput value={t} maxLength={2000} placeholder="Ask something" onChange={(e) => setT(e.target.value)} disabled={busy || !canSend} />
        {busy ? <ZBtn kind="sec" type="button" onClick={stop}>Stop</ZBtn> : <ZBtn type="submit" disabled={!t.trim() || !canSend}>Send</ZBtn>}{!busy && msgs.length > 0 && <ZBtn kind="sec" type="button" onClick={fresh}>New chat</ZBtn>}</form></>}
    <Foot /></Page>;
}
const mk = (id, title, kind, hint) => function S({ back, ctx }) {
  const scope = `${ctx.sessionBoundary || ctx.user?.id || ctx.user?.public_username || "guest"}:${ctx.authEpoch || 0}`;
  return <Assistant key={scope} id={id} title={title} kind={kind} hint={hint} back={back} ctx={ctx} />;
};
export const SPARK_ASSISTANTS = {
  SPK010: mk("SPK010", "Business assistant", "business", "Ask about pricing, customers, stock or invoices."),
  SPK011: mk("SPK011", "Agriculture assistant", "agriculture", "Ask about crops, seasons, soil or pests. Answers aren't farming advice."),
  SPK012: mk("SPK012", "Career assistant", "career", "Ask about CVs, interviews or skills."),
  SPK013: mk("SPK013", "Event planning assistant", "events", "Ask about budgets, guest lists or schedules."),
  SPK014: mk("SPK014", "Media and entertainment assistant", "media", "Ask about scripts, music or content ideas."),
};

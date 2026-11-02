// Zen V2 — Spark assistants SPK010 Business, SPK011 Agriculture, SPK012 Career, SPK013 Event planning, SPK014 Media and entertainment.
// Connected to the provider-neutral Spark gateway (/api/v8/spark/*, backend/spark-gateway.cjs): the assistant is chosen when the chat starts and saved with it; history, streaming, stop and the daily
// quota are the gateway's. Only the MOCK provider exists, so every answer is labelled test output and no assistant is described as live. No paid provider is called.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZInput, ZNote, ZPill } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";
import { streamMessage, errorText, BASE as SPARK } from "../../spark/sparkChat.mjs";

const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
function Assistant({ id, title, kind, hint, back, ctx }) {
  const user = signedIn(ctx); const [st, setSt] = useState(null); const [msgs, setMsgs] = useState([]); const [t, setT] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const code = useRef(null); const ac = useRef(null); const bottom = useRef(null);
  useEffect(() => { if (!user) return undefined; let live = true;
    (async () => { try { const s = await ctx.api(`${SPARK}/status`); if (live) setSt(s); const l = await ctx.api(`${SPARK}/conversations?assistant=${kind}`); const last = l?.conversations?.[0];
      if (last && live) { const d = await ctx.api(`${SPARK}/conversations/${last.code}`); code.current = last.code; setMsgs((d.messages || []).map((m) => ({ role: m.role, content: m.content, status: m.status }))); } } catch (e) { if (live) setErr(errorText(e?.code, e?.status)); } })();
    return () => { live = false; ac.current?.abort(); }; }, [ctx, user, kind]);
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "end" }); }, [msgs]);
  const patch = (fn) => setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? fn(x) : x)));
  const ask = async () => {
    const v = t.trim(); if (!v || busy) return; setErr(""); setBusy(true); setT(""); setMsgs((m) => [...m, { role: "user", content: v }, { role: "assistant", content: "", status: "streaming" }]);
    ac.current = new AbortController();
    try {
      if (!code.current) code.current = (await ctx.api(`${SPARK}/conversations`, { method: "POST", body: { assistant: kind } })).conversation.code;
      await streamMessage({ apiBase: ctx.apiBase, headers: ctx.headers(), code: code.current, text: v, signal: ac.current.signal, onEvent: ({ name, data }) => {
        if (name === "delta") patch((x) => ({ ...x, content: x.content + (data?.text || "") }));
        else if (name === "done") { patch((x) => ({ ...x, content: data.message.content, status: "complete" })); setSt((s) => (s ? { ...s, quota: data.quota } : s)); }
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
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Test mode</ZPill>} />
    {!user ? <ZCard><p>Sign in to use this assistant.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      <ZNote kind="info" icon={ZI.alert}><span>This assistant is not live. Real AI isn't switched on, so answers are labelled test output and aren't advice. Nothing is sent to an outside AI provider{st?.quota ? ` · ${st.quota.remaining} of ${st.quota.daily_limit} test messages left today` : ""}.</span></ZNote>
      {!msgs.length && <ZCard><p>{hint}</p></ZCard>}
      {msgs.map((m, i) => <ZCard key={i}><b>{m.role === "user" ? "You" : title}</b><p style={{ whiteSpace: "pre-wrap" }}>{m.content || (m.status === "streaming" ? "…" : "")}</p>{m.status === "cancelled" && <small>Stopped. What arrived is kept.</small>}{m.status === "failed" && <small>Couldn't finish this answer.</small>}</ZCard>)}
      <div ref={bottom} />
      {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
      <form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); ask(); }}><ZInput value={t} maxLength={2000} placeholder="Ask something" onChange={(e) => setT(e.target.value)} disabled={busy} />
        {busy ? <ZBtn kind="sec" type="button" onClick={stop}>Stop</ZBtn> : <ZBtn type="submit" disabled={!t.trim()}>Send</ZBtn>}{!busy && msgs.length > 0 && <ZBtn kind="sec" type="button" onClick={fresh}>New chat</ZBtn>}</form></>}
    <Foot /></Page>;
}
const mk = (id, title, kind, hint) => function S({ back, ctx }) { return <Assistant id={id} title={title} kind={kind} hint={hint} back={back} ctx={ctx} />; };
export const SPARK_ASSISTANTS = {
  SPK010: mk("SPK010", "Business assistant", "business", "Ask about pricing, customers, stock or invoices. In test mode you will get a labelled placeholder reply."),
  SPK011: mk("SPK011", "Agriculture assistant", "agriculture", "Ask about crops, seasons, soil or pests. In test mode you will get a labelled placeholder reply, not farming advice."),
  SPK012: mk("SPK012", "Career assistant", "career", "Ask about CVs, interviews or skills. In test mode you will get a labelled placeholder reply."),
  SPK013: mk("SPK013", "Event planning assistant", "events", "Ask about budgets, guest lists or schedules. In test mode you will get a labelled placeholder reply."),
  SPK014: mk("SPK014", "Media and entertainment assistant", "media", "Ask about scripts, music or content ideas. In test mode you will get a labelled placeholder reply."),
};

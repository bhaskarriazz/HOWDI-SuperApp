// Spark workspace composition from the Founder correction on PR #138.
// Spark prepares navigation only. Owning pillars retain authentication and final confirmation.
import { useEffect, useRef, useState } from "react";
import { ZI } from "../ZenKit.jsx";
import { SparkMicButton, SparkReadAloud } from "./SparkMascot.jsx";
import { SparkAssistantPane, SparkVoicePrivacy, SparkWorkspace } from "./SparkWorkspace.jsx";
import { useSparkVoice } from "./useSparkVoice.js";
import { isCurrent, openSparkDestination, sparkIntent, SPARK_DESTINATIONS } from "./sparkMascotLogic.mjs";

const ACTIONS = {
  ask: { title: "Ask HOWDI", icon: "msg", destination: "Spark chat", description: "Continue to your existing Spark conversation. Test answers are labelled; no live paid AI is activated.", screen: "SP02" },
  ...SPARK_DESTINATIONS,
  parcel: { title: "Send items", icon: "bag", destination: "HOWDI Move", description: "Explore the existing Move preview. No delivery, quote or dispatch is created here.", area: "move", screen: "M01" },
};
const SHORTCUTS = [
  { key: "place", title: "Find a place", area: "Places", icon: "pin", color: "cyan" },
  { key: "ride", title: "Get a ride", area: "Move", icon: "car", color: "blue" },
  { key: "work", title: "Find a service", area: "Work", icon: "tool", color: "gold" },
  { key: "shop", title: "Find a product", area: "Shop", icon: "bag", color: "peach" },
  { key: "learn", title: "Find a class", area: "Learn", icon: "cap", color: "violet" },
  { key: "kisan", title: "Farm & mandi", area: "Kisan", icon: "globe", color: "green" },
];
const icon = (name) => ZI[name] || ZI.spark;

export { isCurrent };

export default function SparkAurora({ go, ctx, back, depth }) {
  // Clear private UI in the same render as a boundary change, rather than waiting for a passive effect.
  // A same-session token refresh keeps the key and therefore retains the draft.
  const scope = `${ctx.sessionBoundary || ctx.authPhase}:${ctx.authEpoch}`;
  return <SparkAuroraSession key={scope} go={go} ctx={ctx} back={back} depth={depth} />;
}

function SparkAuroraSession({ go, ctx, back, depth }) {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState(null);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const dialog = useRef(null); const closeButton = useRef(null); const opener = useRef(null);
  const input = useRef(null); const current = useRef(ctx); current.current = ctx;
  const mounted = useRef(true); const request = useRef(0);
  const voice = useSparkVoice(ctx, setQuery);
  const mascotState = voice.micActive ? voice.phase : voice.speaking || answer || pending ? "responding" : voice.phase;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current++; }; }, []);
  useEffect(() => {
    request.current++; setQuery(""); setDraft(null); setPending(null); setAnswer(null); setError(""); setBusy(false);
  }, [ctx.sessionBoundary, ctx.authEpoch]);
  useEffect(() => { const update = () => setOnline(navigator.onLine); window.addEventListener("online", update); window.addEventListener("offline", update); return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); }; }, []);
  useEffect(() => {
    if (!pending) return undefined;
    const element = dialog.current;
    element.showModal(); closeButton.current?.focus();
    return () => {
      element.close();
      const target = opener.current;
      if (target?.isConnected && !target.disabled && target.getClientRects().length) target.focus();
      else input.current?.focus();
    };
  }, [pending]);
  const prepare = (key, text = query) => {
    if (!isCurrent(ctx, current.current)) { setError("Your session is changing. Wait for sign-in to finish, then try again."); return; }
    if (!online || voice.micActive) { setError("Go online and finish voice input before preparing a draft."); return; }
    voice.stopSpeech(); setAnswer(null);
    const next = { key, query: String(text).trim().slice(0, 2000), origin: ctx };
    opener.current = document.activeElement; setError(""); setDraft(next); setPending(next);
  };
  const close = () => { request.current++; setPending(null); setBusy(false); setError(""); };
  const continueTo = async () => {
    if (busy || !pending || !online) return;
    if (!isCurrent(pending.origin, current.current)) { setError("Your session changed. Close this draft and prepare it again."); return; }
    const action = ACTIONS[pending.key]; const generation = ++request.current;
    setBusy(true); setError("");
    try {
      if (action.area) await openSparkDestination(pending.origin, action, pending.query);
      else go(action.screen, { q: pending.query });
      if (mounted.current && request.current === generation) { setPending(null); setBusy(false); }
    } catch (e) {
      if (mounted.current && request.current === generation && isCurrent(pending.origin, current.current)) { setError(e.message || "Could not open this feature. Nothing was submitted. Try again."); setBusy(false); }
    }
  };
  const submitQuery = (text) => {
    if (voice.micActive || !online) return;
    if (!isCurrent(ctx, current.current)) {
      setError("Your session is changing. Wait for sign-in to finish, then try again.");
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) { setError("Type a question to prepare a draft."); input.current?.focus(); return; }
    const intent = sparkIntent(trimmed);
    if (intent.kind === "route" || intent.kind === "chat") {
      prepare(intent.key || "ask", trimmed);
      return;
    }
    voice.stopSpeech(); setError(""); setAnswer({ ...intent, query: trimmed });
  };
  const submit = (e) => { e.preventDefault(); submitQuery(query); };
  const trapTab = (e) => {
    if (e.key !== "Tab") return;
    const controls = [...e.currentTarget.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex="0"]')].filter((el) => el.getClientRects().length);
    const first = controls[0]; const last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  const active = pending && ACTIONS[pending.key];
  const text = answer?.query || draft?.query;
  const tools = <details className="spark-work-tools">
    <summary>{ZI.dots}<span>Spark tools</span>{ZI.down}</summary>
    <div className="spark-work-tool-list">
      {[
        ["News", "SP07"], ["Learn & research", "SP08"], ["Weather & Kisan", "SP09"], ["Utilities", "SP10"], ["Product Photo Studio", "SP11"],
        ["Open SmartView", "SV01"], ["Voice conversation preview", "SP03"], ["Snap preview", "SP04"], ["Sample plan", "SP05"], ["Your privacy", "SP06"],
      ].map(([label, screen]) => <button key={screen} type="button" onClick={() => go(screen)}>{label}</button>)}
      <button type="button" onClick={() => prepare("connect", "")}>Music & video in Connect</button>
      <button type="button" onClick={() => prepare("parcel", "")}>Send items</button>
      <button type="button" onClick={() => go("SP02", { q: "Help me prepare a lesson" })}>Teacher help</button>
    </div>
  </details>;

  const conversation = <section className="spark-conversation-pane" aria-label="Conversation and quick actions">
    <div className="spark-work-turn">
      {text && <p className="spark-request-bubble">{text}</p>}
      {answer ? <section className="spark-local-answer spark-reply" aria-label="Spark response">
        <span className="spark-reply-mark" aria-hidden="true">{ZI.spark}</span>
        <div>
          <p role="status">{answer.text}</p>
          {answer.kind === "clarify" && <div className="spark-reply-actions">
            <button type="button" className="spark-mascot-action" onClick={() => { setQuery("Shopping plaza"); submitQuery("Shopping plaza"); }}>Shopping plaza</button>
            <button type="button" className="spark-mascot-action" onClick={() => { setQuery("Pizza"); submitQuery("Pizza"); }}>Pizza</button>
            <button type="button" className="spark-mascot-action" onClick={() => { voice.stopSpeech(); setAnswer(null); setDraft(null); setQuery(""); input.current?.focus(); }}>Another place</button>
          </div>}
          <SparkReadAloud voice={voice} text={answer.text} />
        </div>
      </section> : draft ? <div className="spark-reply">
        <span className="spark-reply-mark" aria-hidden="true">{icon(ACTIONS[draft.key].icon)}</span>
        <div>
          <h2>{ACTIONS[draft.key].title}</h2>
          <p>Draft ready for review.</p>
          <button type="button" className="spark-mascot-action" onClick={() => prepare(draft.key, draft.query)}>Review draft</button>
        </div>
      </div> : <div className="spark-reply spark-welcome-reply">
        <span className="spark-reply-mark" aria-hidden="true">{ZI.spark}</span>
        <div><h2>What can I help you find?</h2><p>Ask a question or choose a shortcut to get started.</p></div>
      </div>}
      {error && !pending && <p className="aurora-error" role="alert">{error}</p>}
    </div>
    <section className="spark-shortcuts" aria-labelledby="spark-shortcut-title">
      <h2 id="spark-shortcut-title">Quick actions</h2>
      <div className="spark-shortcut-grid">
        {SHORTCUTS.map(({ key, title, area, icon: glyph, color }) => <button
          key={key} type="button" className="action-tile"
          onClick={() => key === "place" ? submitQuery("Find a place") : prepare(key)}
          disabled={voice.micActive || !online}
        >
          <span className={`spark-action-icon ${color}`} aria-hidden="true">{icon(glyph)}</span>
          <span className="spark-action-label"><strong>{title}</strong><small>{area}</small></span>
          <span className="spark-action-chevron" aria-hidden="true">{ZI.chev}</span>
        </button>)}
      </div>
    </section>
  </section>;

  const composer = <>
    <form className="spark-composer" onSubmit={submit}>
      <SparkMicButton voice={voice} className="spark-mic" disabled={!online} />
      <input ref={input} value={query} maxLength={2000} onChange={(e) => setQuery(e.target.value)} aria-label="Ask Spark or search HOWDI" placeholder="Ask Spark or tap the mic…" autoComplete="off" />
      <button className="spark-send" type="submit" aria-label="Prepare question" disabled={voice.micActive || !online}>{ZI.send}</button>
    </form>
    <SparkVoicePrivacy />
  </>;

  return <SparkWorkspace screen="SP01" title="Spark" subtitle="Your HOWDI assistant" onBack={depth === 1 && ctx.hasExit ? back : undefined} tools={tools}
    assistant={<SparkAssistantPane state={mascotState} responseKey={answer || pending} voice={voice} offline={!online} />}
    conversation={conversation} composer={composer}>
    <dialog ref={dialog} className="overlay" aria-labelledby="aurora-dialog-title" aria-describedby="aurora-dialog-description" onKeyDown={trapTab} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {active && <section className="dialog"><div className="sheet-handle" aria-hidden="true" /><header className="dialog-head"><span className="dialog-icon">{icon(active.icon)}</span><div className="title-area"><span>SPARK PREPARED ACTION</span><h3 id="aurora-dialog-title">{active.title}</h3></div><button ref={closeButton} type="button" className="x" onClick={close} aria-label="Close action preview">{ZI.x}</button></header>
        <div className="dialog-info"><div className="aurora-status"><span>Status</span><strong>Draft · Not submitted</strong></div><p id="aurora-dialog-description">{active.description}</p>{pending.query && <p className="aurora-query">{pending.query}</p>}<div className="kv"><div><span>Destination</span><strong>{active.destination}</strong></div><div><span>Payment or booking</span><strong>Not initiated</strong></div></div></div><div className="safe-line">{ZI.lock}<span>Continue opens the owning feature. Its sign-in, permissions and confirmation still apply. Spark has not submitted your request.</span></div>
        {error && <p className="aurora-error" role="alert">{error}</p>}<footer className="dialog-actions"><button type="button" onClick={close}>Cancel</button><button type="button" className="primary" disabled={busy || !online} onClick={continueTo}>{busy ? "Opening…" : `Continue to ${active.destination}`}</button></footer>
      </section>}
    </dialog>
  </SparkWorkspace>;
}

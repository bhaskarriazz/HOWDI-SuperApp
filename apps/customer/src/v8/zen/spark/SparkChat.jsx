import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZBtn, ZCard, ZI } from "../ZenKit.jsx";
import { Empty, Loading, inr } from "./common.jsx";
import { SparkFallbackCard } from "./SparkFallbackCard.jsx";
import { cancelSparkRequest, classifySparkPrompt, createSparkConversation, makeSparkTitle, normalizeSparkFailure } from "./sparkChatRuntime.mjs";

const makeId = (n) => `local-${n}`;
const MODE_NAMES = { general: "Ask Spark", student_doubt: "Student doubt", teacher_doubt: "Teacher help" };

function ShopSearchFailure({ message, ctx, onRetry }) {
  const kind = message.failure?.kind;
  const copy = kind === "auth_required" ? "Sign in to search HOWDI Shop."
    : kind === "permission_denied" ? "This session cannot search HOWDI Shop."
      : kind === "rate_limited" ? "Shop search is rate-limited. Try again later."
        : kind === "cancelled" ? "Shop search was cancelled."
          : "HOWDI Shop search is unavailable right now.";
  return <ZCard className="zsp-fallback" role="alert" aria-label="Shop search status">
    <b>{kind === "auth_required" ? "Sign in required" : "Couldn’t search HOWDI Shop"}</b>
    <p>{copy}</p><div className="zsp-original"><b>Your search</b><p>{message.prompt}</p></div>
    {kind === "auth_required" ? <ZBtn kind="sec" full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn> : null}
    {message.failure?.retryEligible ? <ZBtn kind="sec" full={false} disabled={false} onClick={onRetry}>Search again</ZBtn> : null}
  </ZCard>;
}

export function SparkChat({ ctx, params = {}, gatewayAdapter = null }) {
  const firstPrompt = String(params.q || "").trim().slice(0, 2000);
  const initialMode = ["student_doubt", "teacher_doubt"].includes(params.mode) ? params.mode : "general";
  const [conversations, setConversations] = useState(() => []);
  const [activeId, setActiveId] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState(firstPrompt);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const requestRef = useRef(null);
  const requestLock = useRef(false);
  const initialSent = useRef(false);
  const idRef = useRef(0);
  const nextId = useCallback(() => makeId(++idRef.current), []);
  const active = conversations.find((c) => c.id === activeId) || null;
  const gateway = useMemo(() => gatewayAdapter, [gatewayAdapter]);

  const updateConversation = useCallback((conversationId, updater) => {
    setConversations((list) => list.map((c) => c.id === conversationId ? updater(c) : c));
  }, []);

  const sendPrompt = useCallback(async (promptValue, { conversationId = null, mode = initialMode, retry = false } = {}) => {
    const prompt = String(promptValue || "").trim();
    if (!prompt || prompt.length > 2000 || requestLock.current) return false;
    requestLock.current = true;
    setPending(true); setNotice("");

    let conversation = conversations.find((c) => c.id === conversationId) || conversations.find((c) => c.id === activeId) || null;
    const isNewConversation = !conversation;
    if (!conversation) {
      conversation = createSparkConversation(nextId(), makeSparkTitle(prompt), mode);
      setActiveId(conversation.id);
    }
    const assistantId = nextId();
    const userMessage = retry ? null : { id: nextId(), role: "user", content: prompt, status: "complete" };
    const promptClass = classifySparkPrompt(prompt);
    const shopSearch = promptClass.kind === "product_search";
    const assistantMessage = { id: assistantId, role: "assistant", content: "", status: "pending", prompt, failure: null, shopSearch };
    const appendMessages = (current) => ({
      ...current,
      title: current.messages.length ? current.title : makeSparkTitle(prompt),
      mode,
      messages: [...current.messages, ...(userMessage ? [userMessage] : []), assistantMessage],
      updatedAt: Date.now(),
    });
    if (isNewConversation) setConversations((list) => [appendMessages(conversation), ...list]);
    else updateConversation(conversation.id, appendMessages);

    const controller = new AbortController();
    requestRef.current = { controller, conversationId: conversation.id, assistantId, prompt };

    if (shopSearch) {
      try {
        const data = await ctx.api(`/api/search?q=${encodeURIComponent(promptClass.query.slice(0, 80))}&type=products&limit=4`, { signal: controller.signal });
        if (controller.signal.aborted) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
        updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, status: "shop_results", products: Array.isArray(data?.results) ? data.results : [] } : m), updatedAt: Date.now() }));
        return true;
      } catch (error) {
        const failure = normalizeSparkFailure(error, { aborted: controller.signal.aborted });
        updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, status: "failed", failure } : m), updatedAt: Date.now() }));
        return false;
      } finally {
        if (requestRef.current?.assistantId === assistantId) requestRef.current = null;
        requestLock.current = false; setPending(false);
      }
    }

    if (!gateway) {
      updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, status: "failed", failure: { kind: "provider_unavailable", retryEligible: false } } : m) }));
      requestRef.current = null;
      requestLock.current = false; setPending(false);
      return false;
    }
    let streamed = "";
    const priorHistory = conversation.messages
      .filter((m) => m.status === "complete" && ["user", "assistant"].includes(m.role))
      .map((m) => ({ role: m.role, content: m.content }));
    try {
      const result = await gateway.sendTurn({ prompt, conversationId: conversation.id, history: priorHistory }, {
        signal: controller.signal,
        onDelta: (chunk) => {
          if (controller.signal.aborted) return;
          streamed += chunk;
          updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, content: streamed } : m) }));
        },
      });
      if (controller.signal.aborted) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
      const finalText = typeof result === "string" ? result : typeof result?.text === "string" ? result.text : streamed;
      if (!finalText.trim()) throw Object.assign(new Error("Empty provider response"), { code: "EMPTY_RESPONSE" });
      updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, content: streamed || finalText, status: "complete", failure: null } : m), updatedAt: Date.now() }));
      return true;
    } catch (error) {
      const failure = normalizeSparkFailure(error, { aborted: controller.signal.aborted });
      updateConversation(conversation.id, (current) => ({ ...current, messages: current.messages.map((m) => m.id === assistantId ? { ...m, content: streamed, status: "failed", failure: streamed ? { ...failure, kind: "partial" } : failure } : m), updatedAt: Date.now() }));
      return false;
    } finally {
      if (requestRef.current?.assistantId === assistantId) requestRef.current = null;
      requestLock.current = false; setPending(false);
    }
  }, [activeId, conversations, ctx, gateway, initialMode, nextId, updateConversation]);

  useEffect(() => {
    if (firstPrompt && !initialSent.current) {
      initialSent.current = true;
      setDraft("");
      void sendPrompt(firstPrompt, { mode: initialMode });
    }
  }, [firstPrompt, initialMode, sendPrompt]);

  const startNew = () => {
    if (requestLock.current) return;
    setActiveId(null); setDraft(""); setNotice(""); setHistoryOpen(false);
  };
  const chooseConversation = (id) => { if (requestLock.current) return; setActiveId(id); setHistoryOpen(false); setNotice(""); };
  const submit = (event) => { event.preventDefault(); if (pending) return; const prompt = draft.trim(); if (!prompt) return; setDraft(""); void sendPrompt(prompt, { mode: active?.mode || initialMode }); };
  const cancel = async () => {
    const request = requestRef.current;
    if (!request) return;
    setNotice("Cancelling response…");
    await cancelSparkRequest({ controller: request.controller, adapter: gateway, conversationId: request.conversationId });
  };
  const retry = (message) => { if (!requestLock.current) void sendPrompt(message.prompt, { conversationId: activeId, mode: active?.mode || initialMode, retry: true }); };

  return <div className="zsp-chat" data-testid="spark-chat">
    <div className="zsp-chat-tools">
      <ZBtn kind="sec" full={false} disabled={pending} onClick={startNew}>New conversation</ZBtn>
      <button type="button" className="zsp-history-toggle" aria-expanded={historyOpen} aria-controls="zsp-history" onClick={() => setHistoryOpen((v) => !v)}>
        Conversations <span>{conversations.length}</span>
      </button>
      <span className="zsp-session-note">History stays in this tab</span>
    </div>
    {historyOpen ? <nav id="zsp-history" className="zsp-history" aria-label="Spark conversations">
      {conversations.length ? conversations.map((c) => <button key={c.id} type="button" aria-current={activeId === c.id ? "page" : undefined} onClick={() => chooseConversation(c.id)}>{MODE_NAMES[c.mode] || MODE_NAMES.general}<b>{c.title}</b></button>) : <span>No conversations this session.</span>}
    </nav> : null}
    {active && active.mode !== "general" ? <div className="zsp-mode-note"><b>{MODE_NAMES[active.mode] || MODE_NAMES[initialMode]}</b><span>Conversation is session-only until an approved history service is connected.</span></div> : null}
    {!active?.messages.length ? <Empty icon="spark" title={MODE_NAMES[initialMode] || "Ask Spark"} sub={initialMode === "student_doubt" ? "Enter a study question. Spark answers only when an approved response service is connected." : initialMode === "teacher_doubt" ? "Enter a learner's question. No learner data is sent until you submit it." : "Ask a question or start a new conversation. Live AI responses are unavailable in this environment."} /> : null}
    {active?.messages.length ? <div className="zsp-thread" role="log" aria-label="Spark conversation" aria-live="polite">
      {active.messages.map((message) => message.role === "user" ? <div className="zsp-bubble" key={message.id}>{message.content}</div> : <div className="zsp-assistant" key={message.id}>
        {message.status === "pending" ? <><Loading label={message.shopSearch ? "Searching HOWDI Shop…" : "Spark is responding…"} /><button type="button" className="zsp-cancel" onClick={cancel}>Cancel request</button></> : null}
        {message.content && message.status === "complete" ? <ZCard className="zsp-answer"><div className="zsp-answer-label">SPARK</div><p>{message.content}</p></ZCard> : null}
        {message.status === "shop_results" ? <ZCard className="zsp-shop-results"><div className="zsp-answer-label">LIVE HOWDI SHOP RESULTS · NOT AN AI ANSWER</div>{message.products?.length ? message.products.map((product, index) => <button type="button" className="zsp-shop-row" key={product.route || product.id || index} onClick={() => ctx.openArea?.("shop")}><b>{product.title || "Product"}</b><span>{product.store?.name || product.category || "Shop"}</span>{product.price != null ? <strong>{inr(product.price)}</strong> : null}</button>) : <p>No products found. Try different words.</p>}</ZCard> : null}
        {message.status === "failed" ? message.shopSearch
          ? <ShopSearchFailure message={message} ctx={ctx} onRetry={() => retry(message)} />
          : <SparkFallbackCard prompt={message.prompt} kind={message.failure?.kind || "provider_failure"} retryEligible={Boolean(gateway && message.failure?.retryEligible)} onRetry={() => retry(message)} onAuthRequired={() => ctx.requireLogin?.()} partialResponse={message.content} /> : null}
      </div>)}
    </div> : null}
    {notice ? <div className="zsp-cancel-status" role="status">{notice}</div> : null}
    <form className="zsp-composer" onSubmit={submit} aria-label="Spark message composer">
      <label className="sr-only" htmlFor="spark-composer-input">Message Spark</label>
      <textarea id="spark-composer-input" value={draft} maxLength={2000} onChange={(event) => setDraft(event.target.value)} placeholder={initialMode === "student_doubt" ? "Type your study doubt…" : initialMode === "teacher_doubt" ? "Type the learner’s doubt…" : "Ask a follow-up…"} disabled={pending} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
      <span className="zsp-composer-hint">Enter to send · Shift+Enter for a new line · {draft.length}/2000</span>
      {pending ? <ZBtn kind="sec" full={false} onClick={cancel} aria-label="Cancel Spark response">Cancel</ZBtn> : null}
      <button type="button" className="zsp-voice-entry" aria-label="Open Spark voice screen" onClick={() => go?.("SP03")}>{ZI.mic}</button>
      <button className="zsp-send" type="submit" disabled={!draft.trim() || pending} aria-label="Send message to Spark">{ZI.send}</button>
    </form>
  </div>;
}

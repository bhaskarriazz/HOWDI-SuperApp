import { useEffect, useRef, useState } from "react";
import { ZBtn, ZInput, ZNote, ZRow, ZSheet } from "../ZenKit.jsx";
import { Empty, ErrorBox, Loading, Tile, useLoad } from "./shared.jsx";

// Reads the existing public-handle follow graph and catalogue. No second follow
// store or client-supplied account id is introduced.
export function FollowedMakers({ ctx, go, onClose }) {
  const [page, setPage] = useState(0);
  const following = useLoad(() => ctx.user ? ctx.api("/api/connect/connections/mine?type=following") : { people: [] }, [ctx]);
  const handles = [...new Set((following.data?.people || []).map(p => p.public_username).filter(h => /^[A-Za-z0-9_.-]{1,60}$/.test(h || "")))];
  const selected = handles.slice(page * 8, page * 8 + 8);
  const key = selected.join(",");
  const pieces = useLoad(async () => {
    const results = await Promise.all(selected.map(async username => {
      try {
        const value = await ctx.api(`/api/shop/catalogue/products?creator=${encodeURIComponent(username)}&sort=newest&limit=4`);
        const products = (value.products || []).filter(p => String(p.creator?.public_username || "").toLowerCase() === username.toLowerCase());
        return { username, products, total: value.total };
      } catch (error) { return { username, products: [], error: error?.message || "Could not load this maker." }; }
    }));
    return { makers: results.filter(r => r.products.length), failed: results.filter(r => r.error) };
  }, [ctx, key]);
  const makers = pieces.data?.makers || [];
  return <ZSheet title="Makers you follow" onClose={onClose}>
    {!ctx.user ? <Empty title="Sign in to see makers you follow" action="Sign in" onAction={() => ctx.requireLogin?.()} />
      : following.status === "loading" ? <Loading label="Loading your follows…" />
        : following.status === "error" ? <ErrorBox msg={following.error} onRetry={following.reload} />
          : !handles.length ? <Empty title="You aren't following anyone yet" sub="Follow a maker from their storefront to find their published pieces here." />
            : pieces.status === "loading" ? <Loading label="Loading published pieces…" />
              : pieces.status === "error" ? <ErrorBox msg={pieces.error} onRetry={pieces.reload} /> : <>
                {pieces.data?.failed?.length > 0 && <ErrorBox msg="Some followed accounts could not be loaded." onRetry={pieces.reload} />}
                {!makers.length && !pieces.data?.failed?.length && <Empty title="No published pieces in this group" sub="Only published products are shown. Open another group of follows to find more makers." />}
                {makers.map(m => <section key={m.username}>
                  <ZRow title={`@${m.username}`} sub="Published pieces" chev onClick={() => go("SH02", { creator: m.username, title: `Pieces by @${m.username}` })} />
                  <div className="zs-hrow">{m.products.map(p => <Tile key={p.id} p={p} onClick={() => go("SH03", { id: p.id })} />)}</div>
                </section>)}
              </>}
    {ctx.user && handles.length > 8 && <div className="zs-two">
      <ZBtn kind="sec" disabled={!page} onClick={() => setPage(p => p - 1)}>Previous follows</ZBtn>
      <ZBtn kind="sec" disabled={(page + 1) * 8 >= handles.length} onClick={() => setPage(p => p + 1)}>More follows</ZBtn>
    </div>}
  </ZSheet>;
}

const speechError = code => ({
  "not-allowed": "Microphone access was not allowed. You can still type your search.",
  "service-not-allowed": "Your browser's speech service is unavailable. Type your search instead.",
  "audio-capture": "A microphone could not be opened. Check the device or type your search.",
  "no-speech": "No words were heard. Try again or type your search.",
  network: "Your browser's speech service could not connect. Try again or type your search.",
}[code] || "Voice input stopped. Try again or type your search.");

export function VoiceProductSearch({ onSearch, onClose }) {
  const [listening, setListening] = useState(false), [text, setText] = useState(""), [error, setError] = useState("");
  const reader = useRef(null), live = useRef(true);
  const Speech = typeof window === "undefined" ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
  useEffect(() => { live.current = true; return () => { live.current = false; reader.current?.abort(); }; }, []);
  function start() {
    if (!Speech || reader.current) return;
    const recognition = new Speech(); reader.current = recognition;
    recognition.lang = navigator.language || "en-IN";
    recognition.continuous = false; recognition.interimResults = false;
    recognition.onresult = event => {
      if (!live.current || reader.current !== recognition) return;
      const transcript = Array.from(event.results || []).map(result => result[0]?.transcript || "").join(" ").trim();
      setText(transcript.slice(0, 80));
    };
    recognition.onerror = event => { if (live.current && reader.current === recognition && event.error !== "aborted") setError(speechError(event.error)); };
    recognition.onend = () => { if (reader.current === recognition) { reader.current = null; if (live.current) setListening(false); } };
    setError(""); setListening(true);
    try { recognition.start(); } catch { reader.current = null; setListening(false); setError("Voice input could not start. Type your search instead."); }
  }
  return <ZSheet title="Voice product search" onClose={onClose}>
    <ZNote kind="info">Voice input uses your browser's speech service, which may send audio to its provider. HOWDI does not save the audio. Start only when you're ready, then review the words before searching.</ZNote>
    {!Speech && <ZNote>This browser does not support voice input. You can type below.</ZNote>}
    {listening && <p role="status">Listening…</p>}
    {error && <ZNote kind="err">{error}</ZNote>}
    <ZInput aria-label="Words to search" value={text} maxLength={80} onChange={e => setText(e.target.value)} placeholder="What would you like to find?" />
    {Speech && <ZBtn kind="sec" onClick={() => listening ? reader.current?.stop() : start()}>{listening ? "Stop listening" : "Start listening"}</ZBtn>}
    <ZBtn disabled={listening || !text.trim()} onClick={() => onSearch(text.trim())}>Search products</ZBtn>
  </ZSheet>;
}

export function MakerVideo({ url, name, onClose }) {
  const [error, setError] = useState(false);
  // Catalogue DTO accepts only http(s); reject credentials and mixed-content
  // URLs again at the playback boundary. Playback begins only on user action.
  let source = "";
  try { const parsed = new URL(url); if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password && (location.protocol !== "https:" || parsed.protocol === "https:")) source = parsed.href; } catch { /* unavailable media */ }
  return <ZSheet title="Watch it being made" onClose={onClose}>
    {!source ? <Empty title="No playable maker video" sub="This piece does not have a supported video source." /> : <>
      <video controls playsInline preload="metadata" src={source} aria-label={`How ${name || "this piece"} is made`} onError={() => setError(true)} style={{ width: "100%", maxHeight: "60vh", borderRadius: 12 }} />
      {error && <ZNote kind="err">This video could not play. The maker's media may be unavailable or unsupported by your browser.</ZNote>}
    </>}
  </ZSheet>;
}

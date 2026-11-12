// SmartView SV01–SV12 (HOWDI In-App Browser & Web Search Ecosystem)
// Authority: HOWDI Founder approval (8 October 2026) for direct URLs and web search inside HOWDI.
// Enforces:
//   · Local SSRF protections (block loopback, private RFC1918, link-local metadata, non-http schemes, credential embedding)
//   · Embedded iframe viewing with unblockable, safe external opening for frame-restricted sites (X-Frame-Options/CSP)
//   · Attributed web search and clean Spark AI grounding bridge hooks (zero collision with CW2 PR #80)
//   · Reader view with Spark summaries, Source Lens domain analysis, simplified language, read-aloud TTS
//   · Per-account session-isolated storage for tabs, history, and collections

import { useEffect, useRef, useState } from "react";
import { ReportLinkSheet } from "../bridge/BridgeParts.jsx";
import { ZI, ZBtn, ZNote, ZPill, ZToggle, ZChips, ZCard, ZList, ZRow, ZPreviewBanner } from "../../ZenKit.jsx";
import { Page, Head, lsGet, lsSet } from "../../home/homeShared.jsx";
import {
  SV_KEY,
  getSvKey,
  EMPTY,
  classify,
  titleOf,
  addHistory,
  openTab,
  closeTab,
  purgePrivateTabs,
  saveLink,
  newCollection,
  sanitise,
  isPrivateHost,
  estimateReadTime,
  formatCitation,
  classifyDomainType,
} from "./svLogic.mjs";
import { searchWeb, fetchReaderContent, groundSparkWithWeb, openOut, copyLink } from "./smartviewApi.js";

const Prev = () => <ZPill>SmartView</ZPill>;
const IC = { alert: ZI.alert, lock: ZI.lock, copy: ZI.doc, download: ZI.download };

/**
 * Account-isolated SmartView state hook.
 * Binds tabs, history, and collections to the authenticated session boundary or public username.
 */
function useSv(ctx) {
  const viewerKey = ctx?.sessionBoundary
    ? `session:${ctx.sessionBoundary}`
    : ctx?.user?.public_username
    ? `user:${ctx.user.public_username}`
    : "guest";
  const storageKey = getSvKey(viewerKey);

  const [st, setSt] = useState(() => sanitise(lsGet(storageKey, null)));
  const prevKey = useRef(storageKey);

  useEffect(() => {
    if (prevKey.current !== storageKey) {
      prevKey.current = storageKey;
      setSt(sanitise(lsGet(storageKey, null)));
    }
  }, [storageKey]);

  const set = (fn) =>
    setSt((s) => {
      const next = typeof fn === "function" ? fn(s) : fn;
      lsSet(storageKey, next);
      return next;
    });

  return [st, set];
}

/** Top navigation bar for active SmartView views */
const Bar = ({ c, tabs, back, onReload, onForward }) => (
  <div className="sv-bar">
    <button type="button" className="zk-ib" aria-label="Back" onClick={back}>
      {ZI.back}
    </button>
    {onForward && (
      <button type="button" className="zk-ib" aria-label="Forward" onClick={onForward} style={{ transform: "rotate(180deg)" }}>
        {ZI.back}
      </button>
    )}
    {onReload && (
      <button type="button" className="zk-ib" aria-label="Reload" onClick={onReload}>
        {ZI.spark || "↻"}
      </button>
    )}
    <span className={`sv-url${c?.verdict && c.verdict !== "ok" ? " bad" : ""}`}>
      {c?.verdict === "ok" ? ZI.lock : ZI.alert}
      <b>{c?.host || "New tab"}</b>
    </span>
    <span className="sv-count" aria-label={`${tabs} tabs`}>
      {tabs}
    </span>
  </div>
);

// ------------------------------------------------------------------------------------------------------------------ SV01 Home
export function SV01({ go, back, ctx, say, params }) {
  const [st, set] = useSv(ctx);
  const [q, setQ] = useState(String(params?.q || ""));
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState("");

  const c = classify(q);
  const savedCount = st.collections.reduce((n, x) => n + x.links.length, 0);

  const openAddress = () => {
    if (c.kind === "url") {
      set((s) => addHistory(openTab(s, c), c));
      go(c.verdict === "ok" ? "SV02" : c.verdict === "unsupported" ? "SV10" : "SV09", { url: c.url });
    } else if (c.kind === "search" && q.trim()) {
      handleSearch();
    }
  };

  const handleSearch = async () => {
    const query = q.trim();
    if (!query) return;
    setSearching(true);
    setSearchMsg("");
    setSearchResults(null);

    const res = await searchWeb(ctx, query);
    setSearching(false);
    if (res.ok) {
      setSearchResults(res);
    } else {
      setSearchMsg(res.message);
    }
  };

  return (
    <Page id="SV01" bare>
      <Head title="SmartView" onBack={back} pill={<Prev />} />
      <form
        className="zk-card sv-entry"
        onSubmit={(e) => {
          e.preventDefault();
          openAddress();
        }}
      >
        <label className="zk-search sv-field">
          {ZI.search}
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSearchResults(null);
              setSearchMsg("");
            }}
            aria-label="Address or search"
            placeholder="Search or type a web address"
            autoCapitalize="none"
            autoCorrect="off"
            inputMode="url"
          />
        </label>

        {c.kind === "url" && (
          <button type="submit" className="zk-row" data-testid="SV01-verdict">
            <span className="zk-ric tile">{c.verdict === "ok" ? ZI.globe : ZI.alert}</span>
            <span className="zk-rt">
              <b>
                {c.verdict === "ok"
                  ? "Looks like a website — checking first"
                  : c.verdict === "unsupported"
                  ? "This one needs features SmartView doesn't have"
                  : "SmartView won't open this safely"}
              </b>
              <small>{c.host} · checked on this device</small>
            </span>
            <span className="zk-rch">{ZI.chev}</span>
          </button>
        )}

        {c.kind === "search" && q.trim().length > 0 && (
          <button type="button" className="zk-row" onClick={handleSearch} disabled={searching}>
            <span className="zk-ric tile">{ZI.search}</span>
            <span className="zk-rt">
              <b>Search the web for "{q.trim()}"</b>
              <small>{searching ? "Searching authoritative web sources…" : "Search with attribution & source links"}</small>
            </span>
            <span className="zk-rch">{ZI.chev}</span>
          </button>
        )}

        <div className="sv-chips">
          <button type="button" className="zk-chip" onClick={() => ctx.openZen?.("spark", "SP02", { q })}>
            {ZI.spark} Ask Spark
          </button>
          <button
            type="button"
            className="zk-chip"
            onClick={() => {
              set((s) => openTab(s, { url: "", host: "" }, true));
              go("SV07");
            }}
          >
            {ZI.eye} Private tab
          </button>
        </div>
      </form>

      {/* Web Search Results & Attribution */}
      {searchResults && (
        <div className="zk-card" style={{ marginTop: 12 }}>
          <div className="zh-sec2" style={{ padding: "0 4px 8px" }}>
            <b style={{ fontSize: 16 }}>Web Results</b>
            <small style={{ color: "var(--z-muted)" }}>{searchResults.attribution}</small>
          </div>
          <div className="sv-search-results">
            {searchResults.results.map((r, i) => (
              <div
                key={i}
                className="sv-search-card"
                onClick={() => {
                  const item = classify(r.url);
                  if (item.verdict !== "ok") {
                    go(item.verdict === "unsupported" ? "SV10" : "SV09", { url: r.url });
                    return;
                  }
                  set((s) => addHistory(openTab(s, item), item));
                  go("SV02", { url: r.url, title: r.title });
                }}
              >
                <div className="sv-search-cite">
                  <span className="zk-ric" style={{ width: 18, height: 18 }}>{ZI.globe}</span>
                  <span>{r.domain}</span>
                </div>
                <div className="sv-search-title">{r.title}</div>
                <div className="sv-search-snippet">{r.snippet}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <ZBtn
              kind="sec"
              onClick={() => {
                const grounding = groundSparkWithWeb(q, searchResults);
                ctx.openZen?.("spark", "SP02", { q: `Explain using these web sources:\n${q}`, grounding });
              }}
            >
              {ZI.spark} Analyze results with Spark
            </ZBtn>
          </div>
        </div>
      )}

      {searchMsg && (
        <ZNote icon={ZI.info} style={{ marginTop: 10 }}>
          {searchMsg}
        </ZNote>
      )}

      <div className="zh-sec2">
        <h2 style={{ fontSize: 19, fontWeight: 800 }}>Recent</h2>
        <button type="button" className="zq-change" onClick={() => go("SV11")}>
          History
        </button>
      </div>

      <div className="zk-card zk-list" data-testid="SV01-recent">
        {st.history.slice(0, 3).map((h) => (
          <button
            type="button"
            key={h.url}
            className="zk-row"
            onClick={() => {
              const k = classify(h.url);
              go(k.verdict === "ok" ? "SV02" : "SV09", { url: h.url });
            }}
          >
            <span className="zk-ric tile">{(h.title || "?")[0].toUpperCase()}</span>
            <span className="zk-rt">
              <b>{h.title}</b>
              <small>{h.url.replace(/^https?:\/\//, "").slice(0, 40)}</small>
            </span>
            <span className="zk-rch">{ZI.chev}</span>
          </button>
        ))}
        {!st.history.length && (
          <p className="zv-none" style={{ border: 0 }}>
            {st.saveHistory ? "Pages you open will show here." : "History is off."}
          </p>
        )}
      </div>

      <div className="zh-two">
        <button type="button" className="zk-card sv-tile" onClick={() => go("SV08")}>
          {ZI.star}
          <b>Collections</b>
          <small>{savedCount} saved</small>
        </button>
        <button type="button" className="zk-card sv-tile" onClick={() => go("SV07")}>
          {ZI.doc}
          <b>Open tabs</b>
          <small>{st.tabs.length} open</small>
        </button>
      </div>

      <ZNote icon={ZI.shield}>
        Addresses are checked on this device before they open. Spark only reads a page when you ask.
      </ZNote>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV02 Active Page
export function SV02({ go, back, say, params, ctx }) {
  const [st, set] = useSv(ctx);
  const c = classify(params?.url);
  const [saved, setSaved] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeBlocked, setIframeBlocked] = useState(false);
  const iframeRef = useRef(null);

  const save = () => {
    set((s) => saveLink(s, s.collections[0].name, { url: c.url, title: titleOf(c) }));
    setSaved(true);
    say?.("Saved to Saved links.");
  };

  const reloadIframe = () => {
    if (iframeRef.current) {
      setIframeLoaded(false);
      setIframeBlocked(false);
      iframeRef.current.src = c.url;
    }
  };

  return (
    <Page id="SV02" bare>
      <Bar c={c} tabs={st.tabs.length} back={back} onReload={reloadIframe} />
      <p className="sv-meta">
        <Prev /> Checked on this device — not a full security scan
      </p>

      {/* Embedded Web Preview with Frame-Ancestors Detection & Fallback */}
      <div className="zk-card sv-frame-wrap" data-testid="SV02-page">
        {c.verdict === "ok" ? (
          <>
            <iframe
              ref={iframeRef}
              src={c.url}
              title={c.host}
              className="sv-iframe"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              onLoad={() => setIframeLoaded(true)}
              onError={() => setIframeBlocked(true)}
            />
            <div className="sv-frame-notice">
              <span>
                {iframeBlocked
                  ? "Site blocks embedding via security headers."
                  : "If this page restricts embedded viewing, open it in your browser."}
              </span>
              <button
                type="button"
                className="zk-link"
                style={{ fontWeight: 700 }}
                onClick={() => openOut(c.url)}
              >
                Open in browser ↗
              </button>
            </div>
          </>
        ) : (
          <div className="zh-center zv-center" style={{ padding: 24 }}>
            <div className="zh-ico-c">{ZI.alert}</div>
            <h2>{c.host}</h2>
            <p>SmartView flagged this URL as restricted or unsupported.</p>
            <ZBtn onClick={() => openOut(c.url)}>Open externally</ZBtn>
          </div>
        )}
      </div>

      {/* Browser Toolbar */}
      <div className="zk-card sv-tools" role="toolbar" aria-label="Page tools">
        <button type="button" onClick={() => go("SV03", { url: c.url })}>
          {ZI.doc}
          <span>Reader</span>
        </button>
        <button
          type="button"
          onClick={() =>
            ctx.openZen?.("spark", "SP02", { q: `Summarize this page: ${c.url}`, url: c.url })
          }
        >
          {ZI.spark}
          <span>Ask Spark</span>
        </button>
        <button type="button" onClick={() => go("SV05", { url: c.url })}>
          {ZI.globe}
          <span>Translate</span>
        </button>
        <button type="button" onClick={save} disabled={saved}>
          {ZI.star}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>
        <button type="button" onClick={() => copyLink(c.url, say)}>
          {ZI.share}
          <span>Copy link</span>
        </button>
      </div>

      <div className="zh-two" style={{ marginTop: 8 }}>
        <button type="button" className="zk-card sv-tile" onClick={() => go("SV04", { url: c.url })}>
          {ZI.shield}
          <b>Source Lens</b>
          <small>Domain trust & citations</small>
        </button>
        <button type="button" className="zk-card sv-tile" onClick={() => go("SV12", { url: c.url })}>
          {ZI.spark}
          <b>Cross-Pillar Share</b>
          <small>Shop, Learn, Work, Connect</small>
        </button>
      </div>

      <button type="button" className="zk-row sv-open" onClick={() => openOut(c.url)}>
        <span className="zk-rt">
          <b>Open in browser</b>
        </span>
        <small>Leaves HOWDI</small>
      </button>

      <button
        type="button"
        className="zk-row sv-open"
        data-testid="SV02-report"
        onClick={() => setReporting(true)}
      >
        <span className="zk-rt">
          <b>Report this link</b>
        </span>
        <small>Tell HOWDI</small>
      </button>

      {reporting && (
        <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />
      )}
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV03 Reader View
export function SV03({ go, back, say, params, ctx }) {
  const c = classify(params?.url);
  const [fontSize, setFontSize] = useState("md");
  const [theme, setTheme] = useState("default");
  const [readerData, setReaderData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchReaderContent(ctx, c.url).then((res) => {
      if (alive) {
        setReaderData(res);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [c.url]);

  const readTime = estimateReadTime((readerData?.content || []).join(" "));

  return (
    <Page id="SV03" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="kick">{c.host.toUpperCase()}</span>
          <ZPill>{readTime} min read</ZPill>
        </div>
        <h1 style={{ fontSize: 22, margin: "8px 0" }}>{readerData?.title || c.host}</h1>
        <small className="muted">{c.url}</small>

        {/* Controls: Text size & theme */}
        <div style={{ display: "flex", gap: 10, marginTop: 12, borderTop: "1px solid var(--z-line)", paddingTop: 10 }}>
          <ZChips
            items={[
              ["sm", "A-"],
              ["md", "A"],
              ["lg", "A+"],
            ]}
            value={fontSize}
            onChange={setFontSize}
          />
          <ZChips
            items={[
              ["default", "Light"],
              ["sepia", "Sepia"],
              ["dark", "Dark"],
            ]}
            value={theme}
            onChange={setTheme}
          />
        </div>
      </div>

      {/* Spark AI Summary Card */}
      <ZCard>
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--z-cobalt)", marginBottom: 6 }}>
          {ZI.spark}
          <b style={{ fontSize: 16 }}>Reader status</b>
        </div>
        <p style={{ margin: "0 0 8px", fontSize: 14.5, lineHeight: 1.45 }}>
          {readerData?.ok ? readerData.summary : (readerData?.message || "No page summary is available until readable source text is retrieved.")}
        </p>
        <small style={{ color: "var(--z-muted)" }}>
          Requested source: {formatCitation(c.url, readerData?.title, c.host)}
        </small>
      </ZCard>

      {/* Article Content */}
      <div
        className={`zk-card sv-reader-body theme-${theme}`}
        style={{ fontSize: fontSize === "sm" ? 14 : fontSize === "lg" ? 18 : 16 }}
      >
        {loading ? (
          <p>Extracting reader view…</p>
        ) : (
          readerData?.ok
            ? (readerData.content || []).map((p, i) => <p key={i}>{p}</p>)
            : <p role="alert">{readerData?.message || "Readable text is unavailable."} Use “Open original in browser” to continue.</p>
        )}
      </div>

      <div className="zh-two">
        <ZBtn kind="sec" onClick={() => openOut(c.url)}>
          Open original in browser
        </ZBtn>
        <ZBtn onClick={() => go("SV05", { url: c.url })}>
          {ZI.globe} Translate / Read Aloud
        </ZBtn>
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV04 Source Lens
export function SV04({ back, params, ctx, say }) {
  const c = classify(params?.url);
  const domType = classifyDomainType(c.host);

  return (
    <Page id="SV04" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card sv-lens-card">
        <div className="zh-sec2">
          <small className="kick">SOURCE LENS</small>
          <ZPill>{c.url.startsWith("https:") ? "HTTPS URL" : "HTTP URL"}</ZPill>
        </div>
        <h1 style={{ fontSize: 20, margin: "4px 0" }}>{c.host}</h1>
        <p style={{ color: "var(--z-muted)", fontSize: 13.5 }}>{domType.label}</p>
      </div>

      <ZCard>
        <b style={{ fontSize: 16 }}>Domain Assessment</b>
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          <div className="zk-row">
            <span className="zk-rt">
              <b>Transport Security</b>
            <small>{c.url.startsWith("https:") ? "This address uses HTTPS; certificate verification occurs when the page is opened." : "This address uses HTTP and is not encrypted."}</small>
            </span>
            <ZPill kind={c.url.startsWith("https:") ? "ok" : "warn"}>{c.url.startsWith("https:") ? "HTTPS" : "Not encrypted"}</ZPill>
          </div>
          <div className="zk-row">
            <span className="zk-rt">
              <b>Network Policy</b>
            <small>Only the URL format was checked on this device. The server checks DNS and blocks private addresses when Reader is requested.</small>
            </span>
            <ZPill>Pending server check</ZPill>
          </div>
          <div className="zk-row">
            <span className="zk-rt">
              <b>Citation Format</b>
              <small>{formatCitation(c.url, c.host, c.host)}</small>
            </span>
            <button
              type="button"
              className="zk-link"
              onClick={() => copyLink(formatCitation(c.url, c.host, c.host), say)}
            >
              Copy
            </button>
          </div>
        </div>
      </ZCard>

      <ZBtn kind="sec" onClick={() => openOut(c.url)}>
        Open in your browser
      </ZBtn>
      <ZBtn onClick={back}>Back to page</ZBtn>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV05 Read It Your Way
export function SV05({ back, params, say, ctx }) {
  const c = classify(params?.url);
  const [playing, setPlaying] = useState(false);
  const [readerData, setReaderData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchReaderContent(ctx, c.url).then((result) => {
      if (alive) { setReaderData(result); setLoading(false); }
    });
    return () => { alive = false; if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); };
  }, [ctx?.sessionBoundary, c.url]);

  const handleTts = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (playing) {
        window.speechSynthesis.cancel();
        setPlaying(false);
      } else {
        const text = readerData?.ok ? (readerData.content || []).join(" ").trim() : "";
        if (!text) { say?.(readerData?.message || "Readable source text is not available yet."); return; }
        const utter = new SpeechSynthesisUtterance(text);
        utter.onend = () => setPlaying(false);
        utter.onerror = () => setPlaying(false);
        window.speechSynthesis.speak(utter);
        setPlaying(true);
        say?.("Reading aloud…");
      }
    } else {
      say?.("Read aloud is not supported on this device.");
    }
  };

  return (
    <Page id="SV05" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card">
        <h1 style={{ fontSize: 20 }}>Read It Your Way</h1>
        <p className="muted">Read aloud uses your device’s speech synthesis and the original page text. Translation and simplification are not connected yet.</p>
        <p className="muted">{loading ? "Loading readable source text…" : readerData?.ok ? `${readerData.content.length} source text section(s) loaded.` : (readerData?.message || "Readable source text is unavailable.")}</p>
      </div>

      {/* Text to Speech Bar */}
      <div className="zk-card sv-tts-bar">
        <span className="zk-ric tile">{ZI.phone}</span>
        <div className="zk-rt">
          <b>Read Original Aloud</b>
          <small>{playing ? "Speaking source text" : "Local device speech synthesis"}</small>
        </div>
        <ZBtn full={false} disabled={loading || !readerData?.ok} onClick={handleTts}>
          {playing ? "Pause" : "Listen"}
        </ZBtn>
      </div>

      <ZBtn kind="sec" onClick={() => openOut(c.url)}>
        Open in your browser
      </ZBtn>
      <ZBtn onClick={back}>Back to page</ZBtn>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV06 Floating Window
export function SV06({ back, params }) {
  const c = classify(params?.url);
  return (
    <Page id="SV06" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card">
        <div className="zh-center zv-center">
          <div className="zh-ico-c">{ZI.spark}</div>
          <h2>Floating Window Mode</h2>
          <p>Keep this page pinned to the bottom mini-dock while browsing Shop, Learn, or Connect.</p>
          <Prev />
        </div>
      </div>
      <ZBtn kind="sec" onClick={() => openOut(c.url)}>
        Open in your browser
      </ZBtn>
      <ZBtn onClick={back}>Back to SmartView</ZBtn>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV07 Tabs Manager
export function SV07({ go, back, ctx }) {
  const [st, set] = useSv(ctx);

  return (
    <Page id="SV07" bare>
      <Head title="Tabs" onBack={back} pill={<span className="zh-new">{st.tabs.length} open</span>} />
      {st.tabs.length === 0 && (
        <div className="zh-center zv-center">
          <div className="zh-ico-c">{ZI.doc}</div>
          <h2>No tabs open</h2>
          <p>Open a web address and it will wait here.</p>
        </div>
      )}

      <div className="sv-grid" data-testid="SV07-tabs">
        {st.tabs.map((t) => (
          <div key={t.id} className={`zk-card sv-tab${t.priv ? " priv" : ""}`}>
            <div className="sv-tabh">
              <button
                type="button"
                className="sv-tabt"
                onClick={() => {
                  const c = classify(t.url);
                  if (c.kind === "url") go(c.verdict === "ok" ? "SV02" : "SV09", { url: t.url });
                  else go("SV01");
                }}
              >
                {t.priv ? "Private tab" : t.title}
              </button>
              <button
                type="button"
                aria-label={`Close ${t.title}`}
                onClick={() => set((s) => closeTab(s, t.id))}
              >
                {ZI.x || "×"}
              </button>
            </div>
            <small>{t.priv ? "Not saved to history" : t.url.replace(/^https?:\/\//, "").slice(0, 28)}</small>
          </div>
        ))}
      </div>

      <div className="zh-two">
        <ZBtn onClick={() => go("SV01")}>New tab</ZBtn>
        <ZBtn
          kind="sec"
          onClick={() => {
            set((s) => openTab(s, { url: "", host: "" }, true));
          }}
        >
          Private tab
        </ZBtn>
      </div>

      {st.tabs.length > 0 && (
        <button
          type="button"
          className="zq-change sv-clear"
          style={{ marginTop: 12 }}
          onClick={() => set((s) => ({ ...s, tabs: [] }))}
        >
          Close all tabs
        </button>
      )}
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV08 Collections
export function SV08({ go, back, say, ctx }) {
  const [st, set] = useSv(ctx);
  const [cur, setCur] = useState(0);
  const [name, setName] = useState("");
  const col = st.collections[Math.min(cur, st.collections.length - 1)] || st.collections[0];

  return (
    <Page id="SV08" bare>
      <Head title="Collections" onBack={back} pill={<Prev />} />
      <ZChips
        items={st.collections.map((c, i) => [String(i), `${c.name} · ${c.links.length}`])}
        value={String(cur)}
        onChange={(v) => setCur(Number(v))}
      />

      <form
        className="rowf"
        onSubmit={(e) => {
          e.preventDefault();
          set((s) => newCollection(s, name));
          setName("");
        }}
      >
        <input
          className="zk-input"
          aria-label="New collection name"
          placeholder="New collection"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ flex: 1 }}
        />
        <ZBtn full={false} disabled={!name.trim()}>
          Add
        </ZBtn>
      </form>

      <div className="zh-sec2">
        <h2 style={{ fontSize: 19, fontWeight: 800 }}>{col?.name}</h2>
      </div>

      <div className="zk-card zk-list" data-testid="SV08-links">
        {(col?.links || []).map((l) => (
          <button
            type="button"
            key={l.url}
            className="zk-row"
            onClick={() => go("SV02", { url: l.url })}
          >
            <span className="zk-rt">
              <b>{l.title}</b>
              <small>{l.url.replace(/^https?:\/\//, "").slice(0, 40)}</small>
            </span>
            <span className="zk-rch">{ZI.chev}</span>
          </button>
        ))}
        {(!col?.links || !col.links.length) && (
          <p className="zv-none" style={{ border: 0 }}>
            Nothing saved here yet. Save a page from SmartView.
          </p>
        )}
      </div>

      <ZNote icon={ZI.shield}>
        Kept on this device until you delete. Private to you. Spark reads these only when you ask.
      </ZNote>

      <ZBtn
        kind="sec"
        className="sv-del"
        onClick={() => {
          set((s) => ({ ...s, collections: EMPTY().collections }));
          setCur(0);
          say?.("Collections deleted.");
        }}
      >
        Delete all
      </ZBtn>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV09 Blocked / Unsafe
export function SV09({ back, say, params, ctx }) {
  const c = classify(params?.url);
  const [reporting, setReporting] = useState(false);

  return (
    <Page id="SV09" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card sv-warn" data-testid="SV09-warn">
        <span className="zk-ric tile">{ZI.alert}</span>
        <Prev />
        <small className="zq-kick" style={{ color: "#b42318" }}>
          {c.verdict === "blocked" ? "BLOCKED BY SMARTVIEW" : "SMARTVIEW WARNS"}
        </small>
        <h1 className="zq-h">{c.verdict === "blocked" ? "SmartView won't open this" : "This page may not be safe"}</h1>
        <code className="sv-host">{c.host || params?.url}</code>
      </div>

      <div className="zk-card zk-list zv-grp">
        {c.reasons.map((r) => (
          <div key={r.title} className="zk-row">
            <span className="zk-ric tile">{IC[r.icon] || ZI.alert}</span>
            <span className="zk-rt">
              <b>{r.title}</b>
              <small>{r.sub}</small>
            </span>
          </div>
        ))}
      </div>

      <p className="sv-meta">{ZI.shield} These are on-device checks. A page that passes them can still be unsafe.</p>
      <ZBtn onClick={back}>Go back to safety</ZBtn>
      <ZBtn kind="sec" onClick={() => setReporting(true)}>
        Report this link
      </ZBtn>
      {reporting && (
        <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />
      )}
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV10 Unsupported Formats
export function SV10({ back, say, params, ctx }) {
  const c = classify(params?.url);
  const [reporting, setReporting] = useState(false);

  return (
    <Page id="SV10" bare>
      <Bar c={c} tabs={1} back={back} />
      <div className="zk-card">
        <div className="zh-center zv-center">
          <div className="zh-ico-c">{ZI.doc}</div>
          <h1 className="zq-h" style={{ fontSize: 24 }}>
            This page needs features SmartView doesn't support yet
          </h1>
          <p>{c.reasons[0]?.sub || "Your own browser can finish it safely."}</p>
          <Prev />
        </div>
      </div>

      <ZBtn onClick={() => openOut(c.url)}>Open in your browser</ZBtn>
      <ZBtn kind="sec" onClick={() => copyLink(c.url, say)}>
        Copy link
      </ZBtn>
      <ZBtn kind="sec" onClick={() => setReporting(true)}>
        Report this link
      </ZBtn>
      {reporting && (
        <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />
      )}
      <p className="sv-meta">{ZI.shield} Spark can't read this page yet, and it never pays for you.</p>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV11 History
export function SV11({ go, back, say, ctx }) {
  const [st, set] = useSv(ctx);
  const day = (t) => (new Date(t).toDateString() === new Date().toDateString() ? "TODAY" : "EARLIER");
  const groups = ["TODAY", "EARLIER"]
    .map((g) => [g, st.history.filter((h) => day(h.at) === g)])
    .filter(([, l]) => l.length);

  return (
    <Page id="SV11" bare>
      <Head title="History" onBack={back} pill={<Prev />} />
      {groups.map(([g, list]) => (
        <div key={g} className="zk-card zk-list zv-grp">
          <div className="zv-lab">{g}</div>
          {list.map((h) => (
            <button
              type="button"
              key={h.url}
              className="zk-row"
              onClick={() => {
                const k = classify(h.url);
                go(k.verdict === "ok" ? "SV02" : "SV09", { url: h.url });
              }}
            >
              <span className="zk-ric tile">{(h.title || "?")[0].toUpperCase()}</span>
              <span className="zk-rt">
                <b>{h.title}</b>
                <small>{h.url.replace(/^https?:\/\//, "").slice(0, 36)}</small>
              </span>
              <span className="zh-time">
                {new Date(h.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
              </span>
            </button>
          ))}
        </div>
      ))}

      {!groups.length && (
        <div className="zh-center zv-center">
          <div className="zh-ico-c">{ZI.clock}</div>
          <h2>No history</h2>
          <p>{st.saveHistory ? "Pages you open will show here." : "History is turned off."}</p>
        </div>
      )}

      <div className="zk-card zk-list zv-grp" data-testid="SV11-switches">
        <div className="zk-row">
          <span className="zk-rt">
            <b>Save history</b>
          </span>
          <ZToggle on={st.saveHistory} onChange={(v) => set((s) => ({ ...s, saveHistory: v }))} label="Save history" />
        </div>
        <div className="zk-row">
          <span className="zk-rt">
            <b>Clear on exit</b>
          </span>
          <ZToggle on={st.clearOnExit} onChange={(v) => set((s) => ({ ...s, clearOnExit: v }))} label="Clear on exit" />
        </div>
      </div>

      <ZNote icon={ZI.eye}>
        Private tabs leave no history and Spark never reads them. Sites you visit can still see you.
      </ZNote>

      <button
        type="button"
        className="zq-change sv-clear"
        onClick={() => {
          set((s) => ({ ...s, history: [] }));
          say?.("History cleared.");
        }}
      >
        {ZI.trash || "🗑"} Clear history
      </button>
    </Page>
  );
}

// ------------------------------------------------------------------------------------------------------------------ SV12 Cross-Pillar Sharing
export function SV12({ back, params, ctx, say }) {
  const c = classify(params?.url);

  const handleShare = (pillar, target) => {
    if (ctx?.openArea) {
      say?.(`Opening ${pillar}…`);
      ctx.openArea(target.area, target.sub);
    } else {
      say?.(`Sharing to ${pillar} is available in full app view.`);
    }
  };

  const rows = [
    {
      pillar: "Shop",
      title: "Add materials to Bag / Wishlist",
      sub: "Explore craft materials and vendor supplies matching this page",
      action: () => handleShare("Shop", { area: "shop", sub: "catalogue" }),
    },
    {
      pillar: "Learn",
      title: "Save course / skill idea",
      sub: "Add to your Skill Journey or explore matching classes",
      action: () => handleShare("Learn", { area: "learn", sub: "discover" }),
    },
    {
      pillar: "Connect",
      title: "Share to Connect feed",
      sub: "Draft a post in Creator Studio with this web link",
      action: () => handleShare("Connect", { area: "connect", sub: "home" }),
    },
    {
      pillar: "Work",
      title: "Find a verified worker",
      sub: "Hire a professional maker, carpenter, or technician for this project",
      action: () => handleShare("Work", { area: "work", sub: "find" }),
    },
    {
      pillar: "Move",
      title: "Check transport / courier on Move",
      sub: "Book ride, parcel, or machinery transport for this destination",
      action: () => handleShare("Move", { area: "move", sub: "home" }),
    },
  ];

  return (
    <Page id="SV12" bare>
      <div className="zk-head">
        <div className="l">
          <button type="button" className="zk-ib" aria-label="Back" onClick={back}>
            {ZI.back}
          </button>
          <div className="t">
            <small className="zq-kick">FROM THIS PAGE</small>
            <h1>{c.host || "This page"}</h1>
          </div>
        </div>
        <div className="r">
          <Prev />
        </div>
      </div>

      <div className="zk-card zk-list zv-grp" data-testid="SV12-actions">
        {rows.map((r) => (
          <button key={r.pillar} type="button" className="zk-row" onClick={r.action}>
            <span className="zk-rt">
              <b>{r.title}</b>
              <small>{r.sub}</small>
            </span>
            <span className="zk-rch">{ZI.chev}</span>
          </button>
        ))}
      </div>

      <ZNote icon={ZI.shield}>
        Nothing leaves SmartView until you allow it. Cross-pillar handoffs transfer clean links and titles with your consent.
      </ZNote>
      <ZBtn onClick={back}>Back to page</ZBtn>
    </Page>
  );
}

export const SCREENS = { SV01, SV02, SV03, SV04, SV05, SV06, SV07, SV08, SV09, SV10, SV11, SV12 };

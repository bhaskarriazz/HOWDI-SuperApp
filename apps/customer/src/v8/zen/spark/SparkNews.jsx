// Spark News reads only existing permission-filtered Connect articles and the
// existing authenticated SmartView search proxy. External article text is never
// republished; SmartView opens the original URL after its normal URL checks.
import { useEffect, useMemo, useRef, useState } from "react";
import { ZBtn, ZPage } from "../ZenKit.jsx";
import { ErrorBox, Loading } from "./common.jsx";
import { searchWeb } from "./smartview/smartviewApi.js";
import { SPARK_NEWS_REGIONS, newsQueryFor, normalizeCommunityArticles, safeArticleCover } from "./sparkNewsLogic.mjs";
import "./spark-news.css";

const ARTICLE_ENDPOINT = "/api/connect/home?sections=trendingArticles";
const dateLabel = (value) => {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(time)) : "Publication time unavailable";
};
const sessionScope = (ctx) => String(ctx?.sessionBoundary || `${ctx?.user?.public_username || "guest"}:${ctx?.authEpoch || 0}`);

export function SparkSectionNav({ active = "news", go }) {
  const entries = [
    { id: "discover", label: "Discover", screen: "SP01" },
    { id: "news", label: "News", screen: "SP07" },
    { id: "videos", label: "Videos", unavailable: "Official video provider integration is not available in this build." },
    { id: "music", label: "Music", unavailable: "Music is delivered on its separate review branch." },
    { id: "learn", label: "Learn", unavailable: "Spark knowledge providers are not connected in this build." },
    { id: "utilities", label: "Utilities", unavailable: "Utility providers are not connected in this build." },
  ];
  return <nav className="spark-section-nav" aria-label="Spark sections">
    {entries.map((entry) => <button
      type="button"
      key={entry.id}
      className={entry.id === active ? "is-active" : ""}
      aria-current={entry.id === active ? "page" : undefined}
      aria-label={entry.unavailable ? `${entry.label}. ${entry.unavailable}` : entry.label}
      title={entry.unavailable || entry.label}
      disabled={Boolean(entry.unavailable)}
      onClick={() => entry.screen && go?.(entry.screen)}
    >{entry.label}</button>)}
  </nav>;
}

function useConnectArticles(ctx) {
  const scope = sessionScope(ctx);
  const [state, setState] = useState({ kind: "loading", items: [], message: "" });
  const [revision, setRevision] = useState(0);
  const requestNo = useRef(0);
  useEffect(() => {
    const generation = ++requestNo.current;
    const controller = new AbortController();
    setState({ kind: "loading", items: [], message: "" });
    ctx.api(ARTICLE_ENDPOINT, { signal: controller.signal }).then((payload) => {
      if (generation !== requestNo.current || scope !== sessionScope(ctx)) return;
      const items = normalizeCommunityArticles(payload);
      setState({ kind: items.length ? "ready" : "empty", items, message: "" });
    }).catch((error) => {
      if (generation !== requestNo.current || error?.name === "AbortError") return;
      setState({ kind: "error", items: [], message: error?.message || "Connect articles could not be loaded." });
    });
    return () => { controller.abort(); requestNo.current++; };
  }, [ctx, scope, revision]);
  return { ...state, retry: () => setRevision((value) => value + 1) };
}

function articleMeta(item) {
  const author = item.author?.display_name || (item.author?.public_username ? `@${item.author.public_username}` : "HOWDI community");
  return `${author} · ${dateLabel(item.published_at)}`;
}

export function SP07({ ctx, go, back }) {
  const community = useConnectArticles(ctx);
  const [region, setRegion] = useState("world");
  const [locality, setLocality] = useState("");
  const [external, setExternal] = useState({ kind: "idle", result: null, message: "" });
  const searchGeneration = useRef(0);
  const activeQuery = useMemo(() => newsQueryFor(region, locality), [region, locality]);
  useEffect(() => {
    searchGeneration.current++;
    setExternal({ kind: "idle", result: null, message: "" });
  }, [region, locality, ctx.sessionBoundary, ctx.authEpoch, ctx.user?.public_username]);

  const search = async (event) => {
    event?.preventDefault?.();
    if (!activeQuery || external.kind === "loading") return;
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    const generation = ++searchGeneration.current;
    setExternal({ kind: "loading", result: null, message: "" });
    const result = await searchWeb(ctx, activeQuery);
    if (generation !== searchGeneration.current) return;
    if (result.ok) setExternal({ kind: result.results.length ? "ready" : "empty", result, message: "" });
    else setExternal({ kind: result.status === "unconfigured" ? "unavailable" : "error", result: null, message: result.message || "External news search is unavailable." });
  };

  return <div className="spark-news-screen">
    <ZPage title="News" kicker="SPARK · NEWS" sub="Discover reporting with clear sources and safe links." onBack={back} className="spark-news-page">
      <SparkSectionNav active="news" go={go} />
      <section className="spark-news-lead" aria-labelledby="spark-news-lead-title">
        <div className="spark-news-lead-mark" aria-hidden="true">S</div>
        <div><span className="spark-news-overline">SPARK NEWS DESK</span><h2 id="spark-news-lead-title">Stories with a source.</h2><p>Community articles and attributed web discovery, together in one place.</p></div>
      </section>

      <div className="spark-news-body-grid">
      <section className="spark-news-section" aria-labelledby="spark-community-title">
        <div className="spark-news-heading"><div><span className="spark-news-overline">FROM HOWDI</span><h2 id="spark-community-title">Community articles</h2></div><span className="spark-news-count">{community.kind === "ready" ? `${community.items.length} ${community.items.length === 1 ? "article" : "articles"}` : "Connect"}</span></div>
        {community.kind === "loading" && <Loading label="Loading published community articles…" />}
        {community.kind === "error" && <ErrorBox message={community.message} onRetry={community.retry} />}
        {community.kind === "empty" && <div className="spark-news-empty" role="status"><span aria-hidden="true">✦</span><b>No published articles to show yet</b><small>Articles appear here only when Connect confirms they are visible to you.</small></div>}
        {community.kind === "ready" && <div className="spark-news-community-grid">{community.items.map((item) => <article className="spark-news-community-card" key={item.public_key}>
          {safeArticleCover(item.cover_url) ? <img src={safeArticleCover(item.cover_url)} loading="lazy" alt="" /> : <div className="spark-news-art" aria-hidden="true"><span>HOWDI</span><i>✦</i></div>}
          <div className="spark-news-card-copy"><small>{articleMeta(item)}</small><h3>{item.content?.title || item.content?.text_excerpt || "Community article"}</h3><p>{item.content?.text_excerpt || "Open the article to read its published content."}</p>
            <button type="button" className="spark-news-open" disabled={!ctx.openRoute} onClick={() => ctx.openRoute?.(item.route, item)} aria-label={`Open ${item.content?.title || "community article"}`}>Read in HOWDI <span aria-hidden="true">›</span></button>
          </div>
        </article>)}</div>}
      </section>

      <section className="spark-news-section spark-news-external" aria-labelledby="spark-external-title">
        <div className="spark-news-heading"><div><span className="spark-news-overline">THE WIDER WEB</span><h2 id="spark-external-title">Explore news by region</h2></div><span className="spark-news-attribution">Search via SmartView</span></div>
        <div className="spark-news-regions" role="group" aria-label="News region">
    {SPARK_NEWS_REGIONS.map(([key, label]) => <button type="button" key={key} className={region === key ? "is-active" : ""} aria-pressed={region === key} onClick={() => setRegion(key)}>{label}</button>)}
        </div>
        {region === "local" && <label className="spark-news-local">City or area for local coverage<input value={locality} onChange={(event) => setLocality(event.target.value)} maxLength={80} placeholder="Enter a place; HOWDI will not read device location" /></label>}
        <form className="spark-news-search" onSubmit={search}>
          <p>{region === "local" ? "Local search uses only the area you type here. Device location is not accessed." : `Search for ${activeQuery}.`}</p>
          <ZBtn type="submit" full={false} disabled={!activeQuery || external.kind === "loading" || (!ctx.user && !ctx.requireLogin)}>{external.kind === "loading" ? "Searching…" : ctx.user ? "Find coverage" : "Sign in to search"}</ZBtn>
        </form>
        {external.kind === "loading" && <Loading label="Searching attributed web results…" />}
        {external.kind === "unavailable" && <div className="spark-news-provider-state" role="status"><b>External news is not configured</b><p>{external.message}</p><small>No sample headlines are shown. Community articles above remain available if Connect returns them.</small></div>}
        {external.kind === "error" && <ErrorBox message={external.message} onRetry={search} />}
        {external.kind === "empty" && <div className="spark-news-empty" role="status"><b>No results returned</b><small>The search provider returned no results for this query.</small></div>}
        {external.kind === "ready" && <>
          <p className="spark-news-results-source">{external.result.attribution}</p>
          <div className="spark-news-web-list">{external.result.results.map((item, index) => <article className="spark-news-web-card" key={`${item.url}-${index}`}>
            <span className="spark-news-web-index">{String(index + 1).padStart(2, "0")}</span><div><h3>{item.title}</h3><p>{item.snippet}</p><small><b>{item.domain}</b> · Source: {external.result.provider} · Publication time unavailable</small></div>
            <button type="button" className="spark-news-open" onClick={() => go("SV02", { url: item.url })} aria-label={`Open ${item.title} in SmartView`}>Open safely <span aria-hidden="true">›</span></button>
          </article>)}</div>
        </>}
        <small className="spark-news-rights-note">SmartView shows short search excerpts and links to the original publishers. HOWDI does not reproduce full external articles.</small>
      </section>
      </div>
    </ZPage>
  </div>;
}

export default SP07;

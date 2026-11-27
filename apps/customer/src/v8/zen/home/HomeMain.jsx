// G01 Home · G03 Search · G04 Notifications — Zen V2.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZChips, ZLink, ZNote, ZPhoto, ZRow, ZList, ZBtn, ZSection, ZAvatar, ZProgress } from "../ZenKit.jsx";
import { fetchGlobalSearchK5B, GLOBAL_SEARCH_TYPES, parseGlobalSearchDirectRoute } from "../../../globalSearchK5B.js";
import { normalizeAll, unreadCount, filterItems, markLocal } from "../../../components/howdiNotifications.js";
import { readHomeSections } from "../../../components/howdiHomeData.js";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import { homeNotificationRoutes, markAllHomeNotificationsRead, markHomeNotificationRead } from "./homeNotifications.mjs";
import HomeWide from "./HomeWide.jsx";
import { Page, Head, firstName, signedIn, safeImg, loadHomeLayout, lsGet, lsSet, clock, isToday, Skel } from "./homeShared.jsx";
import { homeCourseDestination } from "../learn/homeDestinations.mjs";
import { homeProductDestination, homeCatalogueDestination } from "../shop/homeDestinations.mjs";

const AREA = { shop: "shop", works: "works", work: "works", learn: "learn", hpay: "hpay", connect: "connect", move: "move", spark: "spark", learning: "learn" };
const SECTIONS = "forYou,worksRecommendations,continueYourJourney,dailyQuote";
const SECTION_KEYS = SECTIONS.split(",");
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

// ---------------------------------------------------------------- G01 Home
export function G01({ ctx, ...props }) {
  const scope = moduleSessionKey(ctx);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  // Reset the stateful subtree in the first render of a new session, before effects run.
  return <HomeMain key={scope} {...props} ctx={scoped} isCurrent={isCurrent} />;
}

function HomeMain({ go, ctx, say, isCurrent }) {
  const [state, setSt] = useState({ status: "loading", s: {}, error: null });
  const current = isCurrent();
  const st = current ? state : { status: "loading", s: {}, error: null };
  const [tick, setTick] = useState(0);
  const sectionRequests = useRef(new Map());
  const accountRef = ctx?.user?.public_username || ctx?.user?.id || null;
  const layout = useMemo(() => loadHomeLayout(accountRef), [accountRef]);
  const on = (k) => !layout.off.includes(k);
  useEffect(() => {
    if (!isCurrent()) return undefined;
    let live = true;
    const ctl = new AbortController();
    const canSettle = () => live && !ctl.signal.aborted && isCurrent();
    setSt({ status: "loading", s: {}, error: null });
    readHomeSections(ctx.api, SECTION_KEYS, { signal: ctl.signal }).then((sections) => { if (canSettle()) setSt({ status: "ready", s: sections, error: null }); })
      .catch((error) => {
        if (!canSettle()) return;
        const code = typeof error?.code === "string" && /^[A-Z0-9_]{1,64}$/.test(error.code) ? error.code : null;
        const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : null;
        const reason = error?.timedOut ? "timeout" : typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : null;
        setSt({ status: "error", s: Object.fromEntries(SECTION_KEYS.map((key) => [key, { state: "error", items: [] }])), error: { code, status, reason } });
      });
    return () => {
      live = false;
      ctl.abort();
      sectionRequests.current.forEach((request) => request.abort());
      sectionRequests.current.clear();
    };
  }, [ctx, tick, isCurrent]);
  const retrySection = useCallback((key) => {
    if (!isCurrent()) return;
    sectionRequests.current.get(key)?.abort();
    const ctl = new AbortController();
    sectionRequests.current.set(key, ctl);
    setSt((current) => ({ ...current, status: "ready", s: { ...current.s, [key]: { state: "loading", items: [] } }, error: null }));
    readHomeSections(ctx.api, [key], { signal: ctl.signal }).then((sections) => {
      if (isCurrent() && sectionRequests.current.get(key) === ctl && !ctl.signal.aborted) {
        setSt((current) => ({ ...current, status: "ready", s: { ...current.s, [key]: sections[key] }, error: null }));
      }
    }).catch(() => {
      if (isCurrent() && sectionRequests.current.get(key) === ctl && !ctl.signal.aborted) {
        setSt((current) => ({ ...current, status: "ready", s: { ...current.s, [key]: { state: "error", items: [] } }, error: null }));
      }
    }).finally(() => {
      if (sectionRequests.current.get(key) === ctl) sectionRequests.current.delete(key);
    });
  }, [ctx, isCurrent]);
  const sectionError = (key) => st.status === "error" || st.s[key]?.state === "error";
  const sectionLoading = (key) => st.status === "loading" || st.s[key]?.state === "loading";
  const sectionRetry = (key, label) => <ZNote kind="err" icon={ZI.alert}>{label} couldn’t load. <ZLink onClick={() => retrySection(key)}>Try again</ZLink></ZNote>;
  const items = (k) => (["hidden", "deferred", "error", "loading"].includes(st.s[k]?.state) ? [] : Array.isArray(st.s[k]?.items) ? st.s[k].items : []);
  const course = items("continueYourJourney")[0];
  const quote = st.s.dailyQuote?.item || null;
  const post = items("forYou")[0];
  const worker = items("worksRecommendations")[0];
  const postExcerpt = String(post?.content?.text_excerpt || post?.content?.title || "").trim();
  const postAuthor = post?.author?.display_name || (post?.author?.public_username ? `@${post.author.public_username}` : "HOWDI member");
  const openHomePost = () => {
    const route = parseGlobalSearchDirectRoute(post?.route);
    if (route?.kind === "post" && ctx.openRoute) ctx.openRoute(route.route, post);
    else if (route?.kind === "article" && ctx.openRoute) ctx.openRoute(route.route, post);
    else ctx.openArea("connect");
  };
  const loading = st.status === "loading";
  const user = current && signedIn(ctx);
  const first = user ? firstName(ctx) : "";
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const city = user ? ctx.user?.city || ctx.user?.location : null;

  const courseDest = homeCourseDestination(course);
  const contBlock = on("continue") && (
    <section className="surface zh-journey-card" aria-labelledby="home-journey">
      <div className="zh-journey-inner">
        <span className="zh-journey-icon">{ZI.book}</span>
        <div className="zh-journey-info">
          <h2 id="home-journey" style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--z-text, #0f172a)" }}>Continue your journey</h2>
          {sectionLoading("continueYourJourney") ? (
            <div style={{ marginTop: 6 }}><Skel w="60%" h={12} /></div>
          ) : course ? (
            <div style={{ marginTop: 4 }}>
              <b style={{ fontSize: 14, display: "block" }}>{course.title}</b>
              <ZProgress pct={course.progress_percent || 0} />
            </div>
          ) : sectionError("continueYourJourney") ? (
            <div style={{ marginTop: 4 }}>{sectionRetry("continueYourJourney", "Your learning journey")}</div>
          ) : (
            <p className="zh-empty-copy" style={{ margin: "4px 0 0", fontSize: 13, color: "var(--z-muted, #64748b)" }}>No courses in progress.</p>
          )}
        </div>
        <button
          type="button"
          className="zh-btn-sec"
          onClick={() => {
            if (course && courseDest?.area) ctx.openArea(courseDest.area, courseDest.params);
            else ctx.openArea("learn");
          }}
          aria-label="My learning"
        >
          <span>My learning</span> {ZI.chev}
        </button>
      </div>
    </section>
  );

  const todayBlock = on("today") && (
    <section className="surface zh-panel" aria-labelledby="home-today" style={{ border: "1px solid var(--z-line, #e1e8f4)", borderRadius: 16, padding: "16px 18px", background: "var(--z-card, #ffffff)" }}>
      <header className="zh-panel-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <h2 id="home-today" style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--z-text, #0f172a)" }}>Today for you</h2>
      </header>
      <div className="zh-today-content">
        {/* Daily quote */}
        <div className="zh-quote">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "var(--z-ctext, #1f5af6)", display: "inline-grid", placeItems: "center" }}>{ZI.doc}</span>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>Daily quote</h3>
          </div>
          {sectionLoading("dailyQuote") ? (
            <Skel h={60} r={10} style={{ marginTop: 12 }} />
          ) : quote ? (
            <div style={{ marginTop: 10 }}>
              <q style={{ fontSize: 15, fontWeight: 600, display: "block", fontStyle: "italic" }}>"{quote.text}"</q>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                <span style={{ fontSize: 12, color: "var(--z-muted)" }}>{quote.attribution || "HOWDI"}</span>
                <button type="button" className="zh-text-action" onClick={() => ctx.openArea("spark")}>Open {ZI.chev}</button>
              </div>
            </div>
          ) : sectionError("dailyQuote") ? (
            <div style={{ marginTop: 10 }}>{sectionRetry("dailyQuote", "Today’s quote")}</div>
          ) : (
            <p className="zh-empty-copy" style={{ fontSize: 18, fontWeight: 700, margin: "14px 0 0", color: "var(--z-ink, #0d1a3a)", lineHeight: 1.3 }}>
              No daily quote today.<br />Check back soon.
            </p>
          )}
        </div>

        {/* For You */}
        <div className="zh-spotlight">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: "var(--z-ctext, #1f5af6)", display: "inline-grid", placeItems: "center" }}>{ZI.users}</span>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>For You</h3>
            </div>
            {sectionLoading("forYou") ? (
              <Skel h={60} r={10} style={{ marginTop: 12 }} />
            ) : post ? (
              <div style={{ marginTop: 8, cursor: "pointer" }} onClick={openHomePost}>
                <small style={{ color: "var(--z-muted)", fontSize: 12 }}>{postAuthor}</small>
                <b style={{ fontSize: 13.5, display: "block", margin: "3px 0 5px" }}>{postExcerpt || "Community update"}</b>
                <span style={{ fontSize: 12, color: "var(--z-muted)" }}>{Number(post.counts?.reactions || 0)} reactions · {Number(post.counts?.comments || 0)} comments</span>
              </div>
            ) : sectionError("forYou") ? (
              <div style={{ marginTop: 8 }}>{sectionRetry("forYou", "People you follow")}</div>
            ) : (
              <p className="zh-empty-copy" style={{ fontSize: 13, lineHeight: 1.45, margin: "10px 0 12px", color: "var(--z-muted, #5a6784)" }}>
                Nothing new for you yet. Follow people to see updates from your community.
              </p>
            )}
          </div>
          <button type="button" className="zh-text-action" onClick={() => ctx.openArea("connect")} style={{ marginTop: 8, alignSelf: "flex-start" }}>
            <span>Open Connect</span> <span style={{ marginLeft: 2 }}>→</span>
          </button>
        </div>
      </div>
    </section>
  );

  const circleBlock = on("circle") && (
    <section className="surface zh-panel" aria-labelledby="home-circle" style={{ border: "1px solid var(--z-line, #e1e8f4)", borderRadius: 16, padding: "16px 18px", background: "var(--z-card, #ffffff)" }}>
      <header className="zh-panel-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <h2 id="home-circle" style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--z-text, #0f172a)" }}>Your circle</h2>
      </header>
      <div className="zh-feature-list">
        <button type="button" className="zh-route-btn" onClick={() => ctx.openArea("connect", "stories")}>
          <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.camera}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>Stories</b>
            <small>Catch up with people you follow</small>
          </span>
          <span className="zh-chev">{ZI.chev}</span>
        </button>
        <button type="button" className="zh-route-btn" onClick={() => ctx.openArea("connect", { mode: "vibe" })}>
          <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.play}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>Vibe</b>
            <small>Explore short videos</small>
          </span>
          <span className="zh-chev">{ZI.chev}</span>
        </button>
        <button type="button" className="zh-route-btn" onClick={() => ctx.openArea("connect", "following")}>
          <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.users}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>Following</b>
            <small>Updates from people you follow</small>
          </span>
          <span className="zh-chev">{ZI.chev}</span>
        </button>
        <button type="button" className="zh-route-btn" onClick={() => ctx.openArea("connect", "communities")}>
          <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.users}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>Communities</b>
            <small>Find groups and channels</small>
          </span>
          <span className="zh-chev">{ZI.chev}</span>
        </button>
      </div>
    </section>
  );

  const recommsBlock = on("recommendations") && (
    <section className="surface zh-panel" aria-labelledby="home-recommendations" style={{ border: "1px solid var(--z-line, #e1e8f4)", borderRadius: 16, padding: "16px 18px", background: "var(--z-card, #ffffff)" }}>
      <header className="zh-panel-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <h2 id="home-recommendations" style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--z-text, #0f172a)" }}>Recommended for you</h2>
      </header>
      <div className="zh-recomms-grid">
        {/* Shop products */}
        <article className="zh-recomm-card">
          <div className="zh-recomm-head">
            <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.bag}</span>
            <h3>Shop products</h3>
          </div>
          <p className="zh-empty-copy" style={{ flex: 1, margin: "6px 0 10px", fontSize: 13, color: "var(--z-muted)" }}>No products listed yet.</p>
          <button type="button" className="zh-text-action" onClick={() => ctx.openArea("shop")}>
            <span>Browse Shop</span> <span style={{ marginLeft: 2 }}>→</span>
          </button>
        </article>

        {/* Workers and local services */}
        <article className="zh-recomm-card">
          <div className="zh-recomm-head">
            <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.shield}</span>
            <h3>Workers and local services</h3>
          </div>
          {worker ? (
            <div style={{ flex: 1, margin: "6px 0 10px" }}>
              <b style={{ fontSize: 13.5, display: "block" }}>{[worker.skill, worker.display_name].filter(Boolean).join(" · ") || "Trusted worker"}</b>
            </div>
          ) : sectionError("worksRecommendations") ? (
            <div style={{ flex: 1, margin: "6px 0 10px" }}>{sectionRetry("worksRecommendations", "Local services")}</div>
          ) : (
            <p className="zh-empty-copy" style={{ flex: 1, margin: "6px 0 10px", fontSize: 13, color: "var(--z-muted)" }}>No verified workers to show.</p>
          )}
          <button type="button" className="zh-text-action" onClick={() => ctx.openArea("work")}>
            <span>Find a worker</span> <span style={{ marginLeft: 2 }}>→</span>
          </button>
        </article>

        {/* Courses */}
        <article className="zh-recomm-card">
          <div className="zh-recomm-head">
            <span className="zh-feature-ic" style={{ background: "var(--z-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.book}</span>
            <h3>Courses</h3>
          </div>
          <p className="zh-empty-copy" style={{ flex: 1, margin: "6px 0 10px", fontSize: 13, color: "var(--z-muted)" }}>No course recommendations yet.</p>
          <button type="button" className="zh-text-action" onClick={() => ctx.openArea("learn")}>
            <span>Explore Learn</span> <span style={{ marginLeft: 2 }}>→</span>
          </button>
        </article>
      </div>
    </section>
  );

  const quoteBlock = on("quote") && !on("today") && (sectionLoading("dailyQuote") ? <Skel h={190} r={20} /> : quote ? (
    <div className="zh-quote"><span className="k">DAILY QUOTE</span><q>"{quote.text}"</q>
      <div className="f"><span>{quote.attribution || "HOWDI"}</span><button type="button" onClick={() => ctx.openArea("spark")}>Open</button></div></div>
  ) : sectionError("dailyQuote") ? sectionRetry("dailyQuote", "Today’s quote") : null);

  const storiesBlock = on("stories") && !on("circle") && (
    <ZCard onClick={() => ctx.openArea("connect")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile" style={{ background: "var(--z-cobalt-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)" }}>{ZI.play}</span>
          <div>
            <span className="zh-kk">STORIES & VIBES</span>
            <b style={{ display: "block", fontSize: 15 }}>Catch up on stories</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const followingBlock = on("following") && !on("circle") && (
    <ZCard onClick={() => ctx.openArea("connect")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile">{ZI.users}</span>
          <div>
            <span className="zh-kk">FOLLOWING</span>
            <b style={{ display: "block", fontSize: 15 }}>Updates from people you follow</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const hypeBlock = on("hype") && (
    <ZCard onClick={() => ctx.openArea("connect", { mode: "vibe" })}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile" style={{ background: "#fef3c7", color: "#d97706" }}>✦</span>
          <div>
            <span className="zh-kk">HYPE & TIPS</span>
            <b style={{ display: "block", fontSize: 15 }}>Trending tips and highlights</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const shopBlock = on("shop") && !on("recommendations") && (
    <ZCard onClick={() => ctx.openArea("shop")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile">{ZI.bag}</span>
          <div>
            <span className="zh-kk">SHOP OFFERS</span>
            <b style={{ display: "block", fontSize: 15 }}>Featured artisan collections</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const workBlock = on("work") && !on("today") && !on("recommendations") && (
    worker ? (
      <ZCard className="zh-tile" onClick={() => ctx.openArea("work")}>
        <span className="zk-ric tile">{ZI.shield}</span>
        <span className="zh-kk">WORK NEARBY</span>
        <b style={{ display: "block", fontSize: 15 }}>{[worker.skill, worker.display_name].filter(Boolean).join(" · ") || "Trusted worker nearby"}</b>
      </ZCard>
    ) : null
  );

  const learnBlock = on("learn") && !on("continue") && !on("recommendations") && (
    <ZCard onClick={() => ctx.openArea("learn")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile">{ZI.book}</span>
          <div>
            <span className="zh-kk">LEARN & EARN</span>
            <b style={{ display: "block", fontSize: 15 }}>Explore new classes and skills</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const affairsBlock = on("affairs") && (
    <ZCard onClick={() => ctx.openArea("connect", "articles")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="zk-ric tile">{ZI.doc}</span>
          <div>
            <span className="zh-kk">CURRENT ARTICLES</span>
            <b style={{ display: "block", fontSize: 15 }}>Trending community articles</b>
          </div>
        </div>
        <span className="zk-rch">{ZI.chev}</span>
      </div>
    </ZCard>
  );

  const sectionRendererMap = {
    today: todayBlock,
    continue: contBlock,
    circle: circleBlock,
    recommendations: recommsBlock,
    quote: quoteBlock,
    stories: storiesBlock,
    following: followingBlock,
    hype: hypeBlock,
    shop: shopBlock,
    work: workBlock,
    learn: learnBlock,
    affairs: affairsBlock
  };
  const renderedSections = layout.order
    .map((key) => sectionRendererMap[key])
    .filter(Boolean);

  return (
    <Page id="G01" bare className="zh-home">
      <header className="zh-greeting-bar">
        <div>
          <div className="zh-context">
            <span style={{ color: "var(--z-ctext, #1f5af6)", display: "inline-grid", placeItems: "center" }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v14H4Zm0 5h16M8 3v6m8-6v6" /></svg>
            </span>
            <time className="zh-date" style={{ fontSize: 14 }}>{date}</time>
          </div>
          <h1 className="zh-greet" style={{ fontSize: 32, fontWeight: 700, margin: 0, color: "var(--z-text, #0f172a)", letterSpacing: "-0.02em" }}>
            {user ? `${greeting()}${first ? `, ${first}` : ""}` : greeting()}
          </h1>
        </div>
        <div className="zh-heading-tools">
          <button type="button" className="zh-text-action" onClick={() => ctx.openAccount?.("addresses")} aria-label="Add location">
            <span style={{ color: "var(--z-ctext, #1f5af6)", display: "inline-grid", placeItems: "center" }}>{ZI.pin}</span>
            <span>{city || "Add location"}</span>
          </button>
          <button type="button" className="zh-btn-sec" onClick={() => go("G10")} aria-label="Customise Home">
            <span style={{ display: "inline-grid", placeItems: "center" }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h4m4 0h8M4 12h8m4 0h4M4 17h2m4 0h10M8 5v4m4 1v4m-6 1v4" /></svg>
            </span>
            <span>Customise Home</span>
          </button>
        </div>
      </header>

      {!user && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see your Home</b><small style={{ color: "var(--z-muted)" }}>Continue learning, orders and updates from people you follow.</small><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>Some Home sections couldn’t load{st.error?.status ? ` (HTTP ${st.error.status})` : st.error?.code ? ` (${st.error.code})` : st.error?.reason === "timeout" ? " (request timed out)" : st.error?.reason === "offline" ? " (offline)" : ""}. </span><ZLink onClick={() => setTick((n) => n + 1)}>Retry Home</ZLink></ZNote>}
      <div className="zh-cols">
        <div className="zh-colmain">{renderedSections.map((blk, i) => <Fragment key={i}>{blk}</Fragment>)}</div>
        <HomeWide ctx={ctx} go={go} />
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- G03 Search
const CHIPS = [["all", "All"], ["people", "People"], ["products", "Products"], ["workers", "Workers"], ["courses", "Courses"], ["spaces", "Spaces"]];
const CHIP_TYPES = { all: GLOBAL_SEARCH_TYPES, people: ["people", "creators"], products: ["products"], workers: ["workers"], courses: ["teachers"], spaces: ["groups", "channels"] };
const GROUP = (t) => (t === "person" || t === "creator" ? "People" : t === "product" ? "Products" : t === "worker" ? "Workers" : t === "course" || t === "teacher" ? "Courses" : t === "group" || t === "channel" ? "Spaces" : "More");
const GICON = { People: null, Products: ZI.bag, Workers: ZI.shield, Courses: ZI.book, Spaces: ZI.users, More: ZI.doc };
const RECENT = "howdi.zen.recentSearch";

export function G03({ back, ctx, say, params }) {
  const [q, setQ] = useState(() => String(params?.q || "")); const [chip, setChip] = useState("all");
  useEffect(() => {
    const next = String(params?.q || "").trim();
    if (next) setQ(next);
  }, [params?.q]);
  const [res, setRes] = useState({ status: "idle", results: [], failed: false });
  const [recent, setRecent] = useState(() => lsGet(RECENT, []).filter((x) => typeof x === "string").slice(0, 6));
  const seq = useRef(0);
  const remember = useCallback((term) => { const t = String(term || "").trim(); if (t.length < 2) return; setRecent((r) => { const n = [t, ...r.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6); lsSet(RECENT, n); return n; }); }, []);
  useEffect(() => {
    const term = q.trim(); const n = ++seq.current;
    if (term.length < 2) { setRes({ status: "idle", results: [], failed: false }); return undefined; }
    setRes((r) => ({ ...r, status: "loading" }));
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetchGlobalSearchK5B({ apiBase: ctx.apiBase, query: term, types: CHIP_TYPES[chip], limit: 5, headers: ctx.headers?.() || {}, signal: ctl.signal })
        .then((r) => { if (n === seq.current) setRes({ status: "ready", results: r.results, failed: r.failed_types.length > 0 && !r.results.length }); })
        .catch((e) => { if (e?.name !== "AbortError" && n === seq.current) setRes({ status: "ready", results: [], failed: true }); });
    }, 300);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, chip, ctx]);
  const groups = useMemo(() => { const m = new Map(); for (const r of res.results) { const g = GROUP(r.type); if (!m.has(g)) m.set(g, []); m.get(g).push(r); } return ["People", "Products", "Workers", "Courses", "Spaces", "More"].filter((g) => m.has(g)).map((g) => [g, m.get(g)]); }, [res.results]);
  const open = (r) => { remember(q); const d = parseGlobalSearchDirectRoute(r.route); const area = AREA[d?.area] || null; if (ctx.openRoute && d) ctx.openRoute(r.route, r); else if (area) ctx.openArea(area, r.route); else say("This result can't be opened here yet."); };
  return (
    <Page id="G03" bare>
      <div className="rowf">
        <button type="button" className="zk-ib" aria-label="Back" onClick={back} style={{ border: 0, background: "none" }}>{ZI.back}</button>
        <form className="zk-search" style={{ flex: 1, borderColor: "var(--z-cobalt)", borderWidth: 2 }} onSubmit={(e) => { e.preventDefault(); remember(q); }}>
          {ZI.search}<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, products, workers…" aria-label="Search" />
          {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} style={{ background: "var(--z-tile)", borderRadius: 10 }}>{ZI.x}</button>}
        </form>
      </div>
      <ZChips items={CHIPS} value={chip} onChange={setChip} />
      {res.status === "loading" && <ZCard><div style={{ display: "grid", gap: 14 }}>{[0, 1, 2].map((i) => <div key={i} className="rowf"><Skel w={40} h={40} r={13} /><div style={{ flex: 1, display: "grid", gap: 6 }}><Skel w="60%" /><Skel w="40%" h={10} /></div></div>)}</div></ZCard>}
      {res.status === "ready" && res.failed && <ZNote kind="err" icon={ZI.alert}>Search isn't available right now. <ZLink onClick={() => setQ((x) => x + " ")}>Try again</ZLink></ZNote>}
      {res.status === "ready" && !res.failed && !groups.length && <div className="zh-center"><div className="zh-ico-c">{ZI.search}</div><h2>No results for "{q.trim()}"</h2><p>Check the spelling or try a different word.</p></div>}
      {res.status === "ready" && groups.length > 0 && (
        <ZList>{groups.map(([g, rows]) => (
          <div key={g}><div className="zh-grp">{g}</div>{rows.map((r) => (
            <ZRow key={r.key} onClick={() => open(r)} chev avatar={g === "People" ? <ZAvatar name={r.title} size={40} src={safeImg(r.image_url, ctx.apiBase)} /> : undefined} icon={g === "People" ? undefined : GICON[g]} title={r.title} sub={[r.subtitle, r.meta].filter(Boolean).join(" · ") || r.type_label} />))}</div>))}
        </ZList>)}
      {recent.length > 0 && (
        <ZSection title="Recent" action="Clear" onAction={() => { setRecent([]); lsSet(RECENT, []); }}>
          <div className="zk-chips">{recent.map((t) => <button key={t} type="button" onClick={() => setQ(t)} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ display: "grid" }}>{ZI.clock}</span>{t}</button>)}</div>
        </ZSection>)}
    </Page>
  );
}

// ---------------------------------------------------------------- G04 Notifications
const NCHIPS = [["all", "All"], ["connect", "Connect"], ["shop", "Shop"], ["works", "Work"], ["learn", "Learn"], ["move", "Move"], ["hpay", "HPay"]];
const NLABEL = { connect: "Connect", shop: "Shop", works: "Work", learn: "Learn", hpay: "HPay", move: "Move", system: "HOWDI" };
const NICON = { shop: ZI.bag, works: ZI.shield, learn: ZI.book, hpay: ZI.wallet, move: ZI.pin, system: ZI.bell, connect: ZI.users };

export function G04({ ctx, back, say }) {
  const scope = moduleSessionKey(ctx);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  return <G04Notifications key={scope} ctx={scoped} back={back} say={say} isCurrent={isCurrent} />;
}

function G04Notifications({ ctx, back, say, isCurrent }) {
  const [st, setSt] = useState({ status: "loading", items: [] });
  const [filter, setFilter] = useState("all"); const [tick, setTick] = useState(0);
  const [actionError, setActionError] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  useEffect(() => {
    if (!isCurrent()) return undefined;
    if (!signedIn(ctx)) { setSt({ status: "guest", items: [] }); return undefined; }
    let live = true; setSt((s) => ({ ...s, status: "loading" }));
    const pick = (d) => (Array.isArray(d?.notifications) ? d.notifications : []);
    Promise.allSettled([ctx.api("/api/notifications/me"), ctx.api("/api/communications/user/me"), ctx.api("/api/works/customer/notifications"), ctx.api("/api/connect/notifications?limit=50"), ctx.api("/api/v8/works/notifications")]).then((r) => {
      if (!live || !isCurrent()) return; if (r.every((x) => x.status === "rejected")) return setSt({ status: "error", items: [] });
      const [general, orders, works, connect, v8works] = r.map((x) => (x.status === "fulfilled" ? pick(x.value) : []));
      const routes = homeNotificationRoutes({ general, orders, connect });
      const items = normalizeAll({ general, orders, works, connect, v8works }).map((item) => {
        const directRoute = routes.get(item.key);
        return directRoute ? { ...item, directRoute } : item;
      });
      setSt({ status: "ready", items, partial: r.some((x) => x.status === "rejected") });
    });
    return () => { live = false; };
  }, [ctx, isCurrent, tick]);
  const total = unreadCount(st.items);
  const list = filterItems(st.items, filter);
  const today = list.filter((i) => isToday(i.at)); const earlier = list.filter((i) => !isToday(i.at));
  const markAll = async () => {
    if (markingAll || !isCurrent()) return;
    setMarkingAll(true);
    setActionError(null);
    try {
      const result = await markAllHomeNotificationsRead(ctx.api, st.items);
      if (!isCurrent()) return;
      setSt((current) => ({ ...current, items: markLocal(current.items, current.items.filter((item) => result.readSources.has(item.source)).map((item) => item.key)) }));
      setActionError(result.failedSources.size ? { type: "all" } : null);
    } catch {
      if (isCurrent()) setActionError({ type: "all" });
    } finally {
      if (isCurrent()) setMarkingAll(false);
    }
  };
  const openTarget = (it) => {
    if (it.directRoute && ctx.openRoute) { ctx.openRoute(it.directRoute, { title: it.title }); return; }
    const z = it.target?.zen; if (z && ctx.openZen) { ctx.openZen(z.area, z.screen, z.params); return; } // Works v8 notice → the exact booking / job card
    const area = AREA[it.target?.area]; if (area) ctx.openArea(area, it.target.view); else if (!it.unread) say("Nothing more to open for this one.");
  };
  const openItem = async (it) => {
    if (!isCurrent()) return;
    if (!it.unread) return openTarget(it);
    setActionError(null);
    try {
      const marked = await markHomeNotificationRead(ctx.api, it);
      if (!isCurrent()) return;
      if (marked) setSt((current) => ({ ...current, items: markLocal(current.items, [it.key]) }));
      openTarget(it);
    } catch {
      if (isCurrent()) setActionError({ type: "one", key: it.key });
    }
  };
  const retryAction = () => {
    if (actionError?.type === "all") { void markAll(); return; }
    const item = st.items.find((candidate) => candidate.key === actionError?.key);
    if (item) void openItem(item);
  };
  const row = (it) => (
    <ZRow key={it.key} onClick={() => { void openItem(it); }} icon={it.category === "connect" ? undefined : NICON[it.category] || ZI.bell} avatar={it.category === "connect" ? <ZAvatar name={it.title.replace("@", "")} size={40} /> : undefined}
      title={it.title} sub={[NLABEL[it.category], it.message].filter(Boolean).join(" · ")} right={<span className="zh-time"><span>{clock(it.at)}</span>{it.unread && <i className="zh-dot" aria-label="Unread" />}</span>} />);
  return (
    <Page id="G04" bare>
      <Head title="Notifications" onBack={back} pill={total > 0 ? <span className="zh-new">{total} new</span> : null} right={<ZLink onClick={() => { void markAll(); }} disabled={!total || markingAll} style={{ opacity: total && !markingAll ? 1 : .45 }}>{markingAll ? "Marking…" : "Mark all read"}</ZLink>} />
      <ZChips items={NCHIPS} value={filter} onChange={setFilter} />
      {st.status === "guest" && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see notifications</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {st.status === "loading" && <ZCard><div style={{ display: "grid", gap: 14 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="rowf"><Skel w={40} h={40} r={13} /><div style={{ flex: 1, display: "grid", gap: 6 }}><Skel w="60%" /><Skel w="40%" h={10} /></div></div>)}</div></ZCard>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}>We couldn't load notifications. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {st.status === "ready" && st.partial && <ZNote icon={ZI.info}>Some updates didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {actionError && <ZNote kind="err" icon={ZI.alert}>We couldn't mark {actionError.type === "all" ? "some updates" : "this update"} as read. <ZLink onClick={retryAction}>Try again</ZLink></ZNote>}
      {st.status === "ready" && !list.length && <div className="zh-center"><div className="zh-ico-c">{ZI.bell}</div><h2>{filter === "all" ? "You're all caught up" : "Nothing here yet"}</h2><p>New updates from your orders, learning and people will show up here.</p></div>}
      {today.length > 0 && <ZSection title="Today"><ZList>{today.map(row)}</ZList></ZSection>}
      {earlier.length > 0 && <ZSection title="Earlier"><ZList>{earlier.map(row)}</ZList></ZSection>}
    </Page>
  );
}

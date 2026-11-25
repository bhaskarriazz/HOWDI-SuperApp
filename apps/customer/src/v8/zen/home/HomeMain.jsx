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
  const contBlock = on("continue") && (sectionLoading("continueYourJourney") ? <ZCard className="zh-cont"><Skel w={44} h={44} r={14} /><div style={{ flex: 1, display: "grid", gap: 8 }}><Skel w="40%" h={10} /><Skel w="80%" h={14} /></div></ZCard>
    : course ? (
      <ZCard className="zh-cont" onClick={() => {
        if (courseDest?.area) ctx.openArea(courseDest.area, courseDest.params);
        else ctx.openArea("learn");
      }}>
        <span className="zk-ric tile">{ZI.book}</span>
        <span className="zk-rt"><span className="zh-kk">CONTINUE</span><b style={{ fontSize: 16 }}>{course.title}</b><ZProgress pct={course.progress_percent || 0} /></span>
        <span className="zk-rch">{ZI.chev}</span>
      </ZCard>
    ) : sectionError("continueYourJourney") ? <div className="zh-cont">{sectionRetry("continueYourJourney", "Your learning journey")}</div> : null);

  const todayBlock = on("today") && (
    <ZSection title="Today for you" action="Customise" onAction={() => go("G10")}>
      {on("quote") && (sectionLoading("dailyQuote") ? <Skel h={190} r={20} /> : quote ? (
        <div className="zh-quote"><span className="k">DAILY QUOTE</span><q>"{quote.text}"</q>
          <div className="f"><span>{quote.attribution || "HOWDI"}</span><button type="button" onClick={() => ctx.openArea("spark")}>Open</button></div></div>
      ) : sectionError("dailyQuote") ? sectionRetry("dailyQuote", "Today’s quote")
        : <ZNote>No daily quote today. Check back soon.</ZNote>)}
      {loading ? <div className="zh-two"><Skel h={190} r={18} /><Skel h={190} r={18} /></div> : (post || worker || sectionError("forYou") || sectionError("worksRecommendations")) ? (
        <div className="zh-two">
          {post && <ZCard className="zh-tile zh-post-tile" onClick={openHomePost} aria-label={`Open post by ${postAuthor}`}>
            {safeImg(post.content?.image_url || post.image_url || post.content?.media?.[0]?.url, ctx.apiBase)
              ? <ZPhoto ratio="4/3" src={safeImg(post.content?.image_url || post.image_url || post.content?.media?.[0]?.url, ctx.apiBase)} />
              : <div className="zh-post-preview-media" aria-hidden="true"><span>{ZI.doc}</span><small>{post.content?.has_media ? "MEDIA ATTACHED" : "COMMUNITY POST"}</small></div>}
            <span className="kk">FROM YOUR CIRCLE</span>
            <small className="zh-post-author">{postAuthor}</small>
            <b>{postExcerpt || (post.content?.has_media ? "Open this shared post" : "Open community post")}</b>
            <span className="zh-post-meta">{Number(post.counts?.reactions || 0)} reactions · {Number(post.counts?.comments || 0)} comments</span>
          </ZCard>}
          {worker && <ZCard className="zh-tile" onClick={() => ctx.openArea("work")}><ZPhoto ratio="4/3">{ZI.shield}</ZPhoto><span className="kk">WORK</span><b>{[worker.skill, worker.display_name].filter(Boolean).join(" · ") || "Trusted worker"}</b></ZCard>}
          {sectionError("forYou") ? sectionRetry("forYou", "People you follow") : null}
          {sectionError("worksRecommendations") ? sectionRetry("worksRecommendations", "Nearby services") : null}
        </div>
      ) : !loading && st.status === "ready" ? <ZNote>Nothing new for you yet. Follow people or explore Shop to see updates here.</ZNote> : null}
    </ZSection>);

  const quoteBlock = on("quote") && !on("today") && (sectionLoading("dailyQuote") ? <Skel h={190} r={20} /> : quote ? (
    <div className="zh-quote"><span className="k">DAILY QUOTE</span><q>"{quote.text}"</q>
      <div className="f"><span>{quote.attribution || "HOWDI"}</span><button type="button" onClick={() => ctx.openArea("spark")}>Open</button></div></div>
  ) : sectionError("dailyQuote") ? sectionRetry("dailyQuote", "Today’s quote") : null);

  const storiesBlock = on("stories") && (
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

  const followingBlock = on("following") && (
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

  const shopBlock = on("shop") && (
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

  const workBlock = on("work") && !on("today") && (
    worker ? (
      <ZCard className="zh-tile" onClick={() => ctx.openArea("work")}>
        <span className="zk-ric tile">{ZI.shield}</span>
        <span className="zh-kk">WORK NEARBY</span>
        <b style={{ display: "block", fontSize: 15 }}>{[worker.skill, worker.display_name].filter(Boolean).join(" · ") || "Trusted worker nearby"}</b>
      </ZCard>
    ) : null
  );

  const learnBlock = on("learn") && !on("continue") && (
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
    continue: contBlock,
    today: todayBlock,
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
      <div className="zh-chiprow">
        <button type="button" className="zh-chip" onClick={() => ctx.openAccount("addresses")}>{ZI.pin}{city || "Add location"}</button>
        <button type="button" className="zh-chip soft" onClick={() => go("G08")}>Personal space {ZI.down}</button>
      </div>
      <div><div className="zh-date">{date}</div><h1 className="zh-greet">{user ? `${greeting()}${first ? `, ${first}` : ""}` : "Welcome to HOWDI"}</h1></div>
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

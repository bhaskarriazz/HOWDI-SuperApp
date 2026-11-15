// G01 Home · G03 Search · G04 Notifications — Zen V2.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZChips, ZLink, ZNote, ZPhoto, ZRow, ZList, ZBtn, ZSection, ZAvatar, ZProgress } from "../ZenKit.jsx";
import { fetchGlobalSearchK5B, GLOBAL_SEARCH_TYPES, parseGlobalSearchDirectRoute } from "../../../globalSearchK5B.js";
import { normalizeAll, unreadCount, filterItems, markLocal } from "../../../components/howdiNotifications.js";
import { readHomeSections } from "../../../components/howdiHomeData.js";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import HomeWide from "./HomeWide.jsx";
import { Page, Head, firstName, signedIn, safeImg, loadHomeLayout, lsGet, lsSet, clock, isToday, Skel } from "./homeShared.jsx";

const AREA = { shop: "shop", works: "works", work: "works", learn: "learn", hpay: "hpay", connect: "connect", move: "move", spark: "spark", learning: "learn" };
const SECTIONS = "forYou,worksRecommendations,continueYourJourney,dailyQuote";
const SECTION_KEYS = SECTIONS.split(",");
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const normalizePlace = (value) => String(value || "").trim().split(",")[0].trim().toLowerCase();
function matchesHomePlace(item, place) {
  const wanted = normalizePlace(place);
  if (!wanted || !item || typeof item !== "object") return false;
  const values = [
    item.city, item.city_name, item.district, item.district_name, item.location,
    item.location?.city, item.location?.district, item.content?.city, item.content?.district,
    item.content?.location, item.author?.city, item.author?.district, item.author?.location,
  ];
  return values.some((value) => typeof value === "string" && normalizePlace(value) === wanted);
}
function filterHomeFeed(filter, place, { quote, post, worker }) {
  const local = filter === "local";
  const hasPlace = Boolean(normalizePlace(place));
  return {
    includeQuote: filter === "all" || filter === "quotes" || (local && hasPlace),
    includeUpdates: filter === "all" || filter === "updates" || (local && hasPlace),
    includeWorker: filter === "all" || (local && hasPlace),
    quote: filter === "all" || filter === "quotes" ? quote : local && hasPlace && matchesHomePlace(quote, place) ? quote : null,
    post: filter === "all" || filter === "updates" ? post : local && hasPlace && matchesHomePlace(post, place) ? post : null,
    worker: filter === "all" ? worker : local && hasPlace && matchesHomePlace(worker, place) ? worker : null,
  };
}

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
  const [feedFilter, setFeedFilter] = useState("all");
  const sectionRequests = useRef(new Map());
  const layout = useMemo(loadHomeLayout, []);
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
  const loading = st.status === "loading";
  const user = current && signedIn(ctx);
  const first = user ? firstName(ctx) : "";
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const city = user ? ctx.user?.city || ctx.user?.location : null;
  const district = String(city || "").split(",")[0].trim();
  const feedFilters = [["all", "All"], ["local", district ? `${district} Local` : "Local"], ["updates", "Updates"], ["quotes", "Quotes"]];
  const filtered = filterHomeFeed(feedFilter, district, { quote, post, worker });
  const { includeQuote: showQuote, includeUpdates: showUpdates, includeWorker: showWorker, quote: visibleQuote, post: visiblePost, worker: visibleWorker } = filtered;
  const localFeedFailed = (showQuote && sectionError("dailyQuote")) || (showUpdates && sectionError("forYou")) || (showWorker && sectionError("worksRecommendations"));
  const filterSourcesSettled = [showQuote && st.s.dailyQuote?.state, showUpdates && st.s.forYou?.state, showWorker && st.s.worksRecommendations?.state]
    .filter(Boolean).every((status) => status === "ready" || status === "empty");

  const contBlock = on("continue") && (sectionLoading("continueYourJourney") ? <ZCard className="zh-cont"><Skel w={44} h={44} r={14} /><div style={{ flex: 1, display: "grid", gap: 8 }}><Skel w="40%" h={10} /><Skel w="80%" h={14} /></div></ZCard>
    : course ? (
      <ZCard className="zh-cont" onClick={() => ctx.openArea("learn")}>
        <span className="zk-ric tile">{ZI.book}</span>
        <span className="zk-rt"><span className="zh-kk">CONTINUE</span><b style={{ fontSize: 16 }}>{course.title}</b><ZProgress pct={course.progress_percent || 0} /></span>
        <span className="zk-rch">{ZI.chev}</span>
      </ZCard>
    ) : sectionError("continueYourJourney") ? <div className="zh-cont">{sectionRetry("continueYourJourney", "Your learning journey")}</div> : null);

  const todayBlock = on("today") && (
    <ZSection title="Today for you" action="Customise" onAction={() => go("G10")}>
      {showQuote && on("quote") && (sectionLoading("dailyQuote") ? <Skel h={190} r={20} /> : visibleQuote ? (
        <div className="zh-quote"><span className="k">DAILY QUOTE</span><q>"{visibleQuote.text}"</q>
          <div className="f"><span>{visibleQuote.attribution || "HOWDI"}</span><button type="button" onClick={() => ctx.openArea("spark")}>Open</button></div></div>
      ) : sectionError("dailyQuote") ? sectionRetry("dailyQuote", "Today’s quote")
        : feedFilter === "local" ? null : <ZNote>No daily quote today. Check back soon.</ZNote>)}
      {showUpdates && loading && <div className="zh-two"><Skel h={190} r={18} />{showWorker && <Skel h={190} r={18} />}</div>}
      {showUpdates && !loading && (visiblePost || (showWorker && visibleWorker) || sectionError("forYou") || (showWorker && sectionError("worksRecommendations"))) ? (
        <div className="zh-two">
          {visiblePost && <ZCard className="zh-tile" onClick={() => ctx.openArea("connect")}><ZPhoto ratio="4/3" src={safeImg(visiblePost.content?.image_url || visiblePost.image_url || visiblePost.content?.media?.[0]?.url, ctx.apiBase)} label={visiblePost.content?.image_url ? "" : "Post"} /><span className="kk">FROM YOUR CIRCLE</span><b>{visiblePost.content?.title || visiblePost.content?.text_excerpt || visiblePost.author?.display_name || "New post"}</b></ZCard>}
          {showWorker && visibleWorker && <ZCard className="zh-tile" onClick={() => ctx.openArea("work")}><ZPhoto ratio="4/3">{ZI.shield}</ZPhoto><span className="kk">WORK</span><b>{[visibleWorker.skill, visibleWorker.display_name].filter(Boolean).join(" · ") || "Trusted worker"}</b></ZCard>}
          {sectionError("forYou") ? sectionRetry("forYou", "People you follow") : null}
          {showWorker && sectionError("worksRecommendations") ? sectionRetry("worksRecommendations", "Nearby services") : null}
        </div>
      ) : !loading && st.status === "ready" && feedFilter === "all" ? <ZNote>Nothing new for you yet. Follow people or explore Shop to see updates here.</ZNote>
        : !loading && st.status === "ready" && feedFilter === "updates" && !sectionError("forYou") && ["ready", "empty"].includes(st.s.forYou?.state) ? <ZNote>No updates yet.</ZNote>
          : !loading && st.status === "ready" && feedFilter === "local" && district && filterSourcesSettled && !localFeedFailed ? <ZNote>No local Home updates for {district} yet.</ZNote> : null}
      {feedFilter === "local" && !district && <ZNote>Add your location to filter local Home updates.</ZNote>}
    </ZSection>);
  const order = layout.order.indexOf("continue") <= layout.order.indexOf("today") ? [contBlock, todayBlock] : [todayBlock, contBlock];

  return (
    <Page id="G01" bare className="zh-home">
      <div className="zh-chiprow">
        <button type="button" className="zh-chip" onClick={() => ctx.openAccount("addresses")}>{ZI.pin}{city || "Add location"}</button>
        <button type="button" className="zh-chip soft" onClick={() => go("G08")}>Personal space {ZI.down}</button>
      </div>
      <div><div className="zh-date">{date}</div><h1 className="zh-greet">{user ? `${greeting()}${first ? `, ${first}` : ""}` : "Welcome to HOWDI"}</h1></div>
      <ZChips items={feedFilters} value={feedFilter} onChange={setFeedFilter} />
      {!user && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see your Home</b><small style={{ color: "var(--z-muted)" }}>Continue learning, orders and updates from people you follow.</small><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>Some Home sections couldn’t load{st.error?.status ? ` (HTTP ${st.error.status})` : st.error?.code ? ` (${st.error.code})` : st.error?.reason === "timeout" ? " (request timed out)" : st.error?.reason === "offline" ? " (offline)" : ""}. </span><ZLink onClick={() => setTick((n) => n + 1)}>Retry Home</ZLink></ZNote>}
      <div className="zh-cols">
        <div className="zh-colmain">{order.map((blk, i) => <Fragment key={i}>{blk}</Fragment>)}</div>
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

export function G03({ back, ctx, say }) {
  const [q, setQ] = useState(""); const [chip, setChip] = useState("all");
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
  const [st, setSt] = useState({ status: "loading", items: [] });
  const [filter, setFilter] = useState("all"); const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!signedIn(ctx)) { setSt({ status: "guest", items: [] }); return undefined; }
    let live = true; setSt((s) => ({ ...s, status: "loading" }));
    const pick = (d) => (Array.isArray(d?.notifications) ? d.notifications : []);
    Promise.allSettled([ctx.api("/api/notifications/me"), ctx.api("/api/communications/user/me"), ctx.api("/api/works/customer/notifications"), ctx.api("/api/connect/notifications?limit=50"), ctx.api("/api/v8/works/notifications")]).then((r) => {
      if (!live) return; if (r.every((x) => x.status === "rejected")) return setSt({ status: "error", items: [] });
      const [general, orders, works, connect, v8works] = r.map((x) => (x.status === "fulfilled" ? pick(x.value) : []));
      setSt({ status: "ready", items: normalizeAll({ general, orders, works, connect, v8works }), partial: r.slice(0, 4).some((x) => x.status === "rejected") });
    });
    return () => { live = false; };
  }, [ctx, tick]);
  const total = unreadCount(st.items);
  const list = filterItems(st.items, filter);
  const today = list.filter((i) => isToday(i.at)); const earlier = list.filter((i) => !isToday(i.at));
  const markAll = async () => {
    setSt((s) => ({ ...s, items: markLocal(s.items, s.items.map((i) => i.key)) }));
    await Promise.allSettled([ctx.api("/api/notifications/read-all", { method: "POST", body: {} }), ctx.api("/api/works/customer/notifications/read-all", { method: "PATCH" }), ctx.api("/api/connect/notifications/read-all", { method: "PATCH" }), ctx.api("/api/v8/works/notifications/read", { method: "POST", body: { all: true } })]);
  };
  const openItem = (it) => {
    if (it.unread) {
      setSt((s) => ({ ...s, items: markLocal(s.items, [it.key]) }));
      const id = encodeURIComponent(it.sourceId);
      if (it.source === "general") ctx.api(`/api/notifications/${id}/read`, { method: "POST", body: {} }).catch(() => {});
      if (it.source === "works") ctx.api(`/api/works/customer/notifications/${id}/read`, { method: "PATCH" }).catch(() => {});
      if (it.source === "connect") ctx.api(`/api/connect/notifications/${id}/read`, { method: "PATCH" }).catch(() => {});
      if (it.source === "v8works") ctx.api("/api/v8/works/notifications/read", { method: "POST", body: { booking: it.sourceId } }).catch(() => {});
    }
    const z = it.target?.zen; if (z && ctx.openZen) { ctx.openZen(z.area, z.screen, z.params); return; } // Works v8 notice → the exact booking / job card
    const area = AREA[it.target?.area]; if (area) ctx.openArea(area, it.target.view); else if (!it.unread) say("Nothing more to open for this one.");
  };
  const row = (it) => (
    <ZRow key={it.key} onClick={() => openItem(it)} icon={it.category === "connect" ? undefined : NICON[it.category] || ZI.bell} avatar={it.category === "connect" ? <ZAvatar name={it.title.replace("@", "")} size={40} /> : undefined}
      title={it.title} sub={[NLABEL[it.category], it.message].filter(Boolean).join(" · ")} right={<span className="zh-time"><span>{clock(it.at)}</span>{it.unread && <i className="zh-dot" aria-label="Unread" />}</span>} />);
  return (
    <Page id="G04" bare>
      <Head title="Notifications" onBack={back} pill={total > 0 ? <span className="zh-new">{total} new</span> : null} right={<ZLink onClick={markAll} disabled={!total} style={{ opacity: total ? 1 : .45 }}>Mark all read</ZLink>} />
      <ZChips items={NCHIPS} value={filter} onChange={setFilter} />
      {st.status === "guest" && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see notifications</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {st.status === "loading" && <ZCard><div style={{ display: "grid", gap: 14 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="rowf"><Skel w={40} h={40} r={13} /><div style={{ flex: 1, display: "grid", gap: 6 }}><Skel w="60%" /><Skel w="40%" h={10} /></div></div>)}</div></ZCard>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}>We couldn't load notifications. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {st.status === "ready" && st.partial && <ZNote icon={ZI.info}>Some updates didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {st.status === "ready" && !list.length && <div className="zh-center"><div className="zh-ico-c">{ZI.bell}</div><h2>{filter === "all" ? "You're all caught up" : "Nothing here yet"}</h2><p>New updates from your orders, learning and people will show up here.</p></div>}
      {today.length > 0 && <ZSection title="Today"><ZList>{today.map(row)}</ZList></ZSection>}
      {earlier.length > 0 && <ZSection title="Earlier"><ZList>{earlier.map(row)}</ZList></ZSection>}
    </Page>
  );
}

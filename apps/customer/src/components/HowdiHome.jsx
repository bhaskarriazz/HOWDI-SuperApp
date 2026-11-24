// HOWDI Home (HOWDI logo = Home). Rebuilt from the approved proof set, not from the legacy home:
//  · desktop / tablet: V8-HOME-UTILITY "Desktop — Home" (Spark gallery s04) with REF-BASE as composition anchor —
//    welcome line + Community / Shop / Find a Worker / Learn / Hype / Tips tiles with See all.
//    Ported from the V8 line (apps/customer/src/v8/V8Home.jsx), icons from the approved V8 outline set.
//  · phone: MASTER blueprint p.51 / p.48 Main Home — greeting card, 3×2 pillar tiles, For You with chips.
//    Tile photos in the proof are decorative assets that are not supplied; the tiles use the approved outline icons.
// Continue (VIS-CONTINUE-20261003) is passed in by the App and stays near the top.
// Real data only (K5A Connect Home + Shop catalogue). Nothing is invented: empty sections say so.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import { requestHowdiDestination } from "./HowdiDockV2.jsx";
import { fetchHomeSections, HOME_SECTIONS } from "./howdiHomeData.js";
import "./HowdiHome.css";

const money = (n, currency = "INR") => {
  const v = Number(n || 0);
  try { return v.toLocaleString("en-IN", { style: "currency", currency, maximumFractionDigits: Number.isInteger(v) ? 0 : 2 }); }
  catch { return `₹${v}`; }
};
const safeImg = (u) => (typeof u === "string" && /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(u) ? u : "");
const initial = (s) => String(s || "H").replace(/^@/, "").trim().charAt(0).toUpperCase() || "H";
const since = (iso) => {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return `${m || 1}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24); return d < 30 ? `${d}d ago` : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function Ava({ src, name, small }) {
  const img = safeImg(src);
  return <span className={`v8-ava ${small ? "sm" : ""}`}>{img ? <img src={img} alt="" /> : initial(name)}</span>;
}

function State({ kind = "empty", icon, title, message, actionLabel, onAction }) {
  return (
    <div className={`v8-state ${kind === "error" ? "v8-error" : ""}`} role={kind === "error" ? "alert" : "status"}>
      <span className="v8-state-icon"><HowdiIcon name={icon || (kind === "error" ? "alert" : "empty")} size={24} /></span>
      <b>{title}</b>
      {message ? <p>{message}</p> : null}
      {onAction ? <button type="button" className={`v8-btn ${kind === "error" ? "v8-btn-soft" : "v8-btn-primary"}`} onClick={onAction}>{actionLabel}</button> : null}
    </div>
  );
}

function Tile({ accent, icon, title, onSeeAll, seeAllLabel = "See all", children }) {
  return (
    <section className="v8-card v8-tile" data-accent={accent} aria-labelledby={`howdi-home-tile-${accent}`}>
      <header className="v8-tile-head">
        <span className="v8-tile-ico"><HowdiIcon name={icon} size={18} /></span>
        <h2 id={`howdi-home-tile-${accent}`}>{title}</h2>
        {onSeeAll ? <button type="button" className="v8-link" onClick={onSeeAll} aria-label={`${seeAllLabel}: ${title}`}>{seeAllLabel}</button> : null}
      </header>
      {children}
    </section>
  );
}

function TileSkeleton({ media = true }) {
  return (
    <div aria-busy="true" aria-label="Loading" role="status" style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div className="v8-skel" style={{ width: 40, height: 40, borderRadius: "50%" }} /><div style={{ flex: 1, display: "grid", gap: 6 }}><div className="v8-skel" style={{ height: 12, width: "60%" }} /><div className="v8-skel" style={{ height: 10, width: "40%" }} /></div></div>
      {media ? <div className="v8-skel" style={{ aspectRatio: "16 / 10", width: "100%" }} /> : null}
      <div className="v8-skel" style={{ height: 12, width: "90%" }} /><div className="v8-skel" style={{ height: 12, width: "70%" }} />
    </div>
  );
}

// MASTER p.51 / p.48 phone tiles (Communities · Shop · Find a Worker · Learn · Move · More).
const PHONE_TILES = [
  { key: "community", icon: "users", title: "Community", sub: "People around you", go: "connect" },
  { key: "shop", icon: "shop", title: "Shop", sub: "Handmade & more", go: "shop" },
  { key: "works", icon: "works", title: "Find a Worker", sub: "Trusted local help", go: "work" },
  { key: "learn", icon: "learn", title: "Learn", sub: "Skills & courses", go: "learn" },
  { key: "move", icon: "move", title: "Move", sub: "Ride, parcel & more", go: "move" },
  { key: "more", icon: "grid", title: "More", sub: "More modules", go: "more" },
];
const FOR_YOU_CHIPS = ["All", "People", "Products", "Services", "Learning", "Events"];

export default function HowdiHome({ apiBase, getAuthHeaders, user, displayName, onOpen, onOpenProduct, onCreatePost, continueSlot }) {
  const base = String(apiBase || "").replace(/\/+$/, "");
  const [home, setHome] = useState({ status: "loading", sections: {} });
  const [shop, setShop] = useState({ status: "loading", product: null });
  const [reload, setReload] = useState(0);
  const [chip, setChip] = useState("All");
  const [notice, setNotice] = useState("");
  const signedIn = Boolean(user);
  const viewerKey = String(user?.public_username || user?.username || user?.id || (user ? "signed-in" : "guest"));
  const requestScope = useRef(null);

  useEffect(() => {
    const ctl = new AbortController();
    const scope = {
      active: true,
      base,
      headers: () => (signedIn && getAuthHeaders ? getAuthHeaders() : {}),
      sectionRequests: new Map(),
      shopRequest: null,
    };
    requestScope.current = scope;
    setHome({ status: "loading", sections: {} });
    setShop({ status: "loading", product: null });
    let initialHeaders;
    let headersError = false;
    try { initialHeaders = scope.headers(); } catch { headersError = true; }
    if (headersError) {
      setHome({ status: "error", sections: Object.fromEntries(HOME_SECTIONS.map((key) => [key, { state: "error", items: [] }])) });
    } else {
      fetchHomeSections({ apiBase: base, keys: HOME_SECTIONS, headers: initialHeaders, signal: ctl.signal })
        .then((sections) => { if (scope.active) setHome({ status: "ready", sections }); })
        .catch((e) => {
          if (scope.active && e?.name !== "AbortError") setHome({ status: "error", sections: Object.fromEntries(HOME_SECTIONS.map((key) => [key, { state: "error", items: [] }])) });
        });
    }
    fetch(`${base}/api/shop/catalogue/products?sort=newest&limit=1`, { signal: ctl.signal, headers: { Accept: "application/json" } })
      .then(async (r) => { const b = await r.json().catch(() => null); if (!r.ok || !b || b.status === "error") throw new Error("shop"); return b; })
      .then((b) => { if (scope.active) setShop({ status: "ready", product: (b.products || [])[0] || null, total: b.total || 0 }); })
      .catch((e) => { if (scope.active && e?.name !== "AbortError") setShop({ status: "error", product: null }); });
    return () => {
      scope.active = false;
      ctl.abort();
      scope.sectionRequests.forEach((request) => request.abort());
      scope.shopRequest?.abort();
      if (requestScope.current === scope) requestScope.current = null;
    };
  }, [base, signedIn, viewerKey, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = useCallback(() => setReload((n) => n + 1), []);
  const retryHomeSection = useCallback(async (key) => {
    const scope = requestScope.current;
    if (!scope?.active || !HOME_SECTIONS.includes(key)) return;
    scope.sectionRequests.get(key)?.abort();
    const ctl = new AbortController();
    scope.sectionRequests.set(key, ctl);
    setHome((current) => ({ ...current, status: "ready", sections: { ...current.sections, [key]: { state: "loading", items: [] } } }));
    try {
      const sections = await fetchHomeSections({ apiBase: scope.base, keys: [key], headers: scope.headers(), signal: ctl.signal });
      if (scope.active && scope.sectionRequests.get(key) === ctl) {
        setHome((current) => ({ ...current, status: "ready", sections: { ...current.sections, [key]: sections[key] } }));
      }
    } catch (error) {
      if (scope.active && scope.sectionRequests.get(key) === ctl && error?.name !== "AbortError") {
        setHome((current) => ({ ...current, status: "ready", sections: { ...current.sections, [key]: { state: "error", items: [] } } }));
      }
    } finally {
      if (scope.sectionRequests.get(key) === ctl) scope.sectionRequests.delete(key);
    }
  }, []);
  const retryShop = useCallback(async () => {
    const scope = requestScope.current;
    if (!scope?.active) return;
    scope.shopRequest?.abort();
    const ctl = new AbortController();
    scope.shopRequest = ctl;
    setShop((current) => ({ ...current, status: "loading", product: null }));
    try {
      const response = await fetch(`${scope.base}/api/shop/catalogue/products?sort=newest&limit=1`, { signal: ctl.signal, headers: { Accept: "application/json" } });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || body.status === "error") throw new Error("Shop recommendations are unavailable.");
      if (scope.active && scope.shopRequest === ctl) setShop({ status: "ready", product: (body.products || [])[0] || null, total: body.total || 0 });
    } catch (error) {
      if (scope.active && scope.shopRequest === ctl && error?.name !== "AbortError") setShop({ status: "error", product: null });
    } finally {
      if (scope.shopRequest === ctl) scope.shopRequest = null;
    }
  }, []);
  const S = home.sections;
  const sec = (key) => {
    if (home.status === "loading") return { state: "loading", items: [] };
    if (home.status === "error") return { state: "error", items: [] };
    const s = S[key] || {};
    if (s.state === "loading") return { state: "loading", items: [] };
    if (s.state === "hidden") return { state: "hidden", items: [] };
    if (s.state === "error") return { state: "error", items: [] };
    return { state: (s.items || []).length ? "ready" : "empty", items: s.items || [] };
  };
  const anyError = home.status === "error" || shop.status === "error" || HOME_SECTIONS.some((k) => S[k]?.state === "error");
  const first = String(displayName || user?.full_name || user?.name || "").trim().split(/\s+/)[0];

  const community = sec("forYou");
  const works = sec("worksRecommendations");
  const journey = sec("continueYourJourney");
  const learn = sec("learnRecommendations");
  const course = journey.state === "ready" ? journey.items[0] : null;
  const suggested = learn.items[0];
  const hype = sec("recommendedCreators");
  const tips = sec("trendingArticles");
  const tip = tips.items[0];
  const product = shop.product;
  const errorState = (key) => <State kind="error" icon="alert" title="This section isn’t available right now." message="Your Home is still available. Try this section again." actionLabel="Try again" onAction={() => retryHomeSection(key)} />;
  const forYouErrors = [
    ...(community.state === "error" ? [["forYou", "People"]] : []),
    ...(works.state === "error" ? [["worksRecommendations", "Services"]] : []),
    ...(learn.state === "error" ? [["learnRecommendations", "Learning"]] : []),
    ...(journey.state === "error" ? [["continueYourJourney", "Continue learning"]] : []),
  ];

  const flash = (text) => { setNotice(text); window.setTimeout(() => setNotice(""), 3200); };
  const openPhoneTile = (t) => {
    if (t.go === "more") { flash("More HOWDI modules aren’t available yet."); return; }
    if (!requestHowdiDestination(t.go)) flash(`${t.title} isn’t available on HOWDI yet.`);
  };

  // For You (phone): one list built only from sections that loaded, filtered by chip.
  const forYou = useMemo(() => {
    const out = [];
    community.items.slice(0, 3).forEach((it) => out.push({ kind: "People", key: `p-${it.public_key}`, title: it.author?.display_name || `@${it.author?.public_username}`, sub: it.content?.title || it.content?.text_excerpt || "", meta: since(it.published_at), avatar: it.author?.avatar_url, open: () => onOpen("connect", "home") }));
    if (product) out.push({ kind: "Products", key: `s-${product.id}`, title: product.name, sub: money(product.price?.current), image: product.image, open: () => onOpenProduct(product.id) });
    works.items.slice(0, 2).forEach((wk) => out.push({ kind: "Services", key: `w-${wk.public_key}`, title: wk.skill, sub: `${wk.display_name}${wk.service_area ? ` · ${wk.service_area}` : ""}`, open: () => onOpen("works", "find") }));
    learn.items.slice(0, 2).forEach((c) => out.push({ kind: "Learning", key: `l-${c.public_key}`, title: c.title, sub: [c.level, c.duration_minutes ? `${c.duration_minutes} min` : ""].filter(Boolean).join(" · "), image: c.image_url, open: () => onOpen("learn", "discover") }));
    return out;
  }, [community.items, product, works.items, learn.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const forYouShown = chip === "All" ? forYou : forYou.filter((x) => x.kind === chip);

  return (
    <div className="howdi-home-root v8-page" data-howdi-home>
      <div className="v8-page-inner">
        {notice ? <div className="howdi-home-notice" role="status">{notice}</div> : null}

        {/* phone: MASTER p.51 greeting card */}
        <section className="howdi-home-hero v8-card" aria-label="Welcome">
          <h1>{signedIn ? `${greeting()}${first ? `, ${first}` : ""}` : "Welcome to HOWDI"}</h1>
          <p>A kinder, smarter way to live, learn, work and grow together.</p>
        </section>

        {/* desktop / tablet: V8-HOME-UTILITY welcome line */}
        <div className="v8-home-hello">
          <h1>{signedIn ? `Welcome back${first ? `, ${first}` : ""}` : "Welcome to HOWDI"}</h1>
          <p>People. Opportunities. Skills. A kinder, brighter you.</p>
        </div>

        {continueSlot}

        {anyError ? (
          <div className="v8-banner-error" role="alert">
            <HowdiIcon name="alert" size={20} />
            <span><b>Some of Home didn’t load.</b> Check your connection — everything that loaded is still shown.</span>
            <button type="button" className="v8-btn v8-btn-soft" onClick={retry}><HowdiIcon name="refresh" size={16} />Try again</button>
          </div>
        ) : null}

        {/* phone: 3×2 pillar tiles + For You */}
        <nav className="howdi-home-tiles" aria-label="HOWDI pillars">
          {PHONE_TILES.map((t) => (
            <button key={t.key} type="button" className="howdi-home-ptile" data-accent={t.key} onClick={() => openPhoneTile(t)}>
              <span className="howdi-home-ptile-ico"><HowdiIcon name={t.icon} size={22} /></span>
              <b>{t.title}</b>
              <small>{t.sub}</small>
            </button>
          ))}
        </nav>
        <section className="howdi-home-foryou" aria-labelledby="howdi-home-foryou-title">
          <h2 id="howdi-home-foryou-title">For You</h2>
          <div className="howdi-home-chips" role="tablist" aria-label="For You filter">
            {FOR_YOU_CHIPS.map((c) => <button key={c} type="button" role="tab" aria-selected={chip === c} className={chip === c ? "on" : ""} onClick={() => setChip(c)}>{c}</button>)}
          </div>
          {home.status === "loading" ? <TileSkeleton media={false} /> : <>
            {forYouShown.length ? (
              <ul className="howdi-home-foryou-list">
                {forYouShown.map((x) => (
                  <li key={x.key}>
                    <button type="button" onClick={x.open}>
                      {safeImg(x.image) ? <img src={x.image} alt="" loading="lazy" /> : <Ava src={x.avatar} name={x.title} small />}
                      <span><b>{x.title}</b><small>{[x.sub, x.meta].filter(Boolean).join(" · ")}</small></span>
                      <em>{x.kind}</em>
                    </button>
                  </li>
                ))}
              </ul>
            ) : !forYouErrors.length && shop.status !== "error" ? <State icon="spark" title={chip === "All" ? "Nothing here yet" : `No ${chip.toLowerCase()} for you yet`} message="As people, makers, workers and teachers join near you, they’ll appear here." /> : null}
            {forYouErrors.map(([key]) => <div key={key}>{errorState(key)}</div>)}
            {shop.status === "error" ? <State key="shop-error" kind="error" icon="alert" title="Shop recommendations aren’t available right now." message="Your Home is still available. Try Shop again." actionLabel="Try again" onAction={retryShop} /> : null}
          </>}
        </section>

        {/* desktop / tablet: V8-HOME-UTILITY tiles */}
        <div className="howdi-home-desk">
          <div className="v8-home-grid">
            <Tile accent="community" icon="users" title="Community" onSeeAll={() => onOpen("connect", "home")}>
              {community.state === "loading" ? <TileSkeleton media={false} /> : null}
              {community.state === "error" ? errorState("forYou") : null}
              {community.state === "empty" ? <State icon="comment" title="No posts yet" message="Be the first to share something with your community." actionLabel="Create a post" onAction={onCreatePost} /> : null}
              {community.state === "ready" ? (
                <div className="v8-post-list">
                  {community.items.slice(0, 2).map((it) => (
                    <article key={it.public_key}>
                      <div className="v8-person">
                        <Ava src={it.author?.avatar_url} name={it.author?.display_name} />
                        <span><b>{it.author?.display_name || (it.author?.public_username && it.author.public_username !== "undefined" ? `@${it.author.public_username}` : "HOWDI member")}</b><small>{it.author?.public_username && it.author.public_username !== "undefined" ? `@${it.author.public_username}` : "HOWDI member"}{it.published_at ? ` · ${since(it.published_at)}` : ""}</small></span>
                      </div>
                      <p className="v8-post-text">{it.content?.title ? <strong>{it.content.title}. </strong> : null}{it.content?.text_excerpt}</p>
                      <div className="v8-counts">
                        <span><HowdiIcon name="heart" size={18} fill className="v8-heart" />{it.counts?.reactions ?? 0}<span className="v8-sr"> reactions</span></span>
                        <span><HowdiIcon name="comment" size={18} />{it.counts?.comments ?? 0}<span className="v8-sr"> comments</span></span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </Tile>

            <Tile accent="shop" icon="shop" title="Shop" onSeeAll={() => onOpen("shop", "catalogue")}>
              {shop.status === "loading" ? <TileSkeleton /> : null}
              {shop.status === "error" ? <State kind="error" icon="alert" title="Shop isn’t available right now." message="Your Home is still available. Try Shop again." actionLabel="Try again" onAction={retryShop} /> : null}
              {shop.status === "ready" && !product ? <State icon="shop" title="No products listed yet" message="New handmade pieces from our makers will appear here." actionLabel="Browse the Shop" onAction={() => onOpen("shop", "catalogue")} /> : null}
              {product ? (
                <div style={{ display: "grid", gap: 10 }}>
                  {safeImg(product.image) ? <img className="v8-media" src={product.image} alt="" loading="lazy" /> : <div className="v8-media v8-media-empty">No photo yet</div>}
                  <b style={{ fontSize: 16, fontWeight: 600 }}>{product.name}</b>
                  <div className="v8-price-row">
                    <span className="v8-price">{money(product.price?.current)}{product.price?.onSale && product.price?.original ? <s>{money(product.price.original)}</s> : null}</span>
                    {product.reviews?.count > 0 && product.reviews?.average != null
                      ? <span className="v8-rating"><HowdiIcon name="star" size={16} fill />{Number(product.reviews.average).toFixed(1)} <span className="v8-muted">({product.reviews.count})</span></span>
                      : <span className="v8-muted">{product.reviews?.label || "No reviews yet"}</span>}
                  </div>
                  <button type="button" className="v8-btn v8-btn-soft v8-btn-block" onClick={() => onOpenProduct(product.id)}>View &amp; add to cart</button>
                </div>
              ) : null}
            </Tile>

            <Tile accent="works" icon="works" title="Works" onSeeAll={() => onOpen("works", "find")}>
              {works.state === "loading" ? <TileSkeleton media={false} /> : null}
              {works.state === "error" ? errorState("worksRecommendations") : null}
              {works.state === "empty" ? <State icon="works" title="No verified workers nearby yet" message="We’re verifying local professionals. Try another location." actionLabel="Explore work" onAction={() => onOpen("works", "find")} /> : null}
              {works.state === "ready" ? (
                <ul className="v8-worker-list">
                  {works.items.slice(0, 3).map((wk) => (
                    <li key={wk.public_key}>
                      <div className="v8-person">
                        <Ava name={wk.display_name} small />
                        <span>
                          <b>{wk.skill}</b>
                          <small>By {wk.display_name} {wk.verified ? <span className="v8-verified" title="Verified worker"><HowdiIcon name="check" size={14} stroke={2.4} /><span className="v8-sr">verified</span></span> : null}</small>
                        </span>
                      </div>
                      <div className="v8-counts" style={{ fontSize: 13 }}>
                        <span><HowdiIcon name="pin" size={15} />{wk.service_area}</span>
                        {wk.rating != null ? <span className="v8-rating" style={{ fontSize: 13 }}><HowdiIcon name="star" size={15} fill />{Number(wk.rating).toFixed(1)}</span> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Tile>

            <Tile accent="learn" icon="learn" title="Learn" onSeeAll={() => onOpen("learn", course ? "my-learning" : "discover")}>
              {learn.state === "loading" ? <TileSkeleton media={false} /> : null}
              {journey.state === "error" ? errorState("continueYourJourney") : null}
              {learn.state === "error" ? errorState("learnRecommendations") : null}
              {course ? (
                <>
                  <div className="v8-course">
                    <div className="v8-media v8-media-empty"><HowdiIcon name="play" size={26} fill /></div>
                    <div>
                      <h3>{course.title}</h3>
                      <span className="v8-muted">{course.category}</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
                        <div className="v8-progress" style={{ flex: 1 }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Number(course.progress_percent ?? course.progress ?? 0))} aria-label="Course progress"><i style={{ width: `${Math.min(100, Math.max(0, Number(course.progress_percent ?? course.progress ?? 0)))}%` }} /></div>
                        <b style={{ fontSize: 14 }}>{Math.round(Number(course.progress_percent ?? course.progress ?? 0))}%</b>
                      </div>
                    </div>
                  </div>
                  <button type="button" className="v8-btn v8-btn-soft v8-btn-block" onClick={() => onOpen("learn", "my-learning")}>Continue learning</button>
                </>
              ) : suggested ? (
                <>
                  <div className="v8-course">
                    {safeImg(suggested.image_url) ? <img className="v8-media" src={suggested.image_url} alt="" loading="lazy" /> : <div className="v8-media v8-media-empty"><HowdiIcon name="play" size={26} fill /></div>}
                    <div>
                      <h3>{suggested.title}</h3>
                      <span className="v8-muted">{[suggested.level, suggested.duration_minutes ? `${suggested.duration_minutes} min` : ""].filter(Boolean).join(" · ")}</span>
                    </div>
                  </div>
                  <button type="button" className="v8-btn v8-btn-soft v8-btn-block" onClick={() => onOpen("learn", "discover")}>Start learning</button>
                </>
              ) : learn.state === "empty" && journey.state !== "error" ? <State icon="learn" title="No courses published yet" message="Classes are being prepared." /> : null}
            </Tile>

            <Tile accent="hype" icon="trend" title="Hype" onSeeAll={() => onOpen("connect", "explore")}>
              {hype.state === "loading" ? <TileSkeleton media={false} /> : null}
              {hype.state === "error" ? errorState("recommendedCreators") : null}
              {hype.state === "empty" ? <State icon="trend" title="Nothing trending yet" message="Creators you might like will show up here." /> : null}
              {hype.state === "ready" ? (
                <ul className="v8-hype-list">
                  {hype.items.slice(0, 3).map((c) => (
                    <li key={c.public_username}>
                      <Ava src={c.avatar_url} name={c.display_name} small />
                      <div className="v8-person"><span><b>{c.display_name || (c.public_username && c.public_username !== "undefined" ? `@${c.public_username}` : "Creator")}</b><small>{c.headline || (c.public_username && c.public_username !== "undefined" ? `@${c.public_username}` : "")}</small></span></div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Tile>

            <Tile accent="tips" icon="bulb" title="Tips" onSeeAll={() => onOpen("connect", "explore")}>
              {tips.state === "loading" ? <TileSkeleton /> : null}
              {tips.state === "error" ? errorState("trendingArticles") : null}
              {tips.state === "empty" ? <State icon="bulb" title="No tips yet" message="Helpful articles from the community will appear here." /> : null}
              {tip ? (
                <div style={{ display: "grid", gap: 6 }}>
                  {safeImg(tip.cover_url) ? <img className="v8-media" src={tip.cover_url} alt="" loading="lazy" /> : null}
                  <b style={{ fontSize: 16, fontWeight: 600, color: "var(--v8-ink)" }}>{tip.content?.title || tip.content?.text_excerpt}</b>
                  <span className="v8-muted" style={{ fontSize: 13 }}>By {tip.author?.display_name || (tip.author?.public_username && tip.author.public_username !== "undefined" ? `@${tip.author.public_username}` : "HOWDI member")}</span>
                </div>
              ) : null}
            </Tile>
          </div>
        </div>
      </div>
    </div>
  );
}

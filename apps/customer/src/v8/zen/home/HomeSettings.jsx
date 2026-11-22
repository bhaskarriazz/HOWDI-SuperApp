// G10 Customise Home · G11 Customise Dock · G12 Appearance · G13 Privacy · G14 Saved · G15 Help · G16 Recovery — Zen V2.
import { useEffect, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZPill, ZRow, ZSection, ZSeg, ZTabs, ZToggle, ZField, ZInput, ZChips, ZSheet, ZLink, ZPhoto, ZPreview, ZPreviewBanner, ZSteps } from "../ZenKit.jsx";
import { INTERESTS, loadInterests, saveInterests, toggleInterest } from "../../../howdiInterests.js";
import { loadV8Prefs, saveV8Prefs, applyV8Prefs } from "../../V8System.jsx";
import { Page, Head, HOME_SECTION_DEFS, loadHomeLayout, saveHomeLayout, signedIn, Skel } from "./homeShared.jsx";
import { getThemeById } from "../theme-studio/themeCatalogue.js";
import { applyThemeToDom } from "../theme-studio/themeEngineCore.js";
import { saveAccountTheme } from "../theme-studio/themeStorageAdapter.js";
import { useThemeStudio } from "../theme-studio/CrossPillarThemeProvider.jsx";
import { resolveThemeAccountRef } from "../theme-studio/themeSessionBinding.mjs";

// ---------------------------------------------------------------- G10 Customise Home
export function G10({ back, ctx }) {
  const accountRef = ctx?.user?.public_username || ctx?.user?.id || null;
  const [lay, setLay] = useState(() => loadHomeLayout(accountRef)); const [drag, setDrag] = useState(null); const [over, setOver] = useState(null);
  const [ints, setInts] = useState(() => loadInterests());
  const label = Object.fromEntries(HOME_SECTION_DEFS);
  const commit = (n) => { setLay(n); saveHomeLayout(n, accountRef); };
  const move = (from, to) => { if (to < 0 || to >= lay.order.length || from === to) return; const o = [...lay.order]; const [x] = o.splice(from, 1); o.splice(to, 0, x); commit({ ...lay, order: o }); };
  const toggle = (id) => commit({ ...lay, off: lay.off.includes(id) ? lay.off.filter((x) => x !== id) : [...lay.off, id] });
  return (
    <Page id="G10" bare>
      <Head title="Customise Home" onBack={back} />
      <ZNote icon={ZI.filter}>You stay in control. Drag to reorder. Saved on this device.</ZNote>
      <div className="zk-card zk-list zh-lay">{lay.order.map((id, i) => (
        <div key={id} className={`zk-row${lay.off.includes(id) ? " off" : ""}${over === i ? " over" : ""}`} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragEnd={() => { setDrag(null); setOver(null); }} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}>
          <span className="zh-grip" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((n) => <i key={n} />)}</span>
          <span className="zk-rt"><b>{label[id]}</b></span>
          <span className="zh-mv"><button type="button" aria-label={`Move ${label[id]} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>{ZI.down && <span style={{ transform: "rotate(180deg)", display: "grid" }}>{ZI.down}</span>}</button><button type="button" aria-label={`Move ${label[id]} down`} disabled={i === lay.order.length - 1} onClick={() => move(i, i + 1)}>{ZI.down}</button></span>
          <ZToggle on={!lay.off.includes(id)} onChange={() => toggle(id)} label={label[id]} />
        </div>))}</div>
      <section className="zk-sec" aria-labelledby="g10-int">
        <h2 id="g10-int" style={{ fontSize: 17, fontWeight: 800 }}>What you'd like to explore</h2>
        <ZChips multi items={INTERESTS.map((i) => [i.key, i.label])} value={ints} onChange={(k) => { const n = saveInterests(toggleInterest(ints, k)); setInts(n); }} />
        <small style={{ color: "var(--z-muted)", fontSize: 13 }}>Optional. Your choice doesn't limit you. Everything is always within reach. Saved on this device.</small>
      </section>
      <ZBtn onClick={back}>Done</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- G11 Customise Dock (preview — the shell dock is never changed)
const DEF = [["Connect", ZI.users, "Connect"], ["Shop", ZI.bag, "Shop"], ["Spark", ZI.spark, "Spark"], ["Move", ZI.route, "Move"], ["Work", ZI.briefcase, "Work"], ["Learn", ZI.book, "Learn"]];
const SHORT = [["Vibe", ZI.play], ["Messages", ZI.msg], ["HPay", ZI.wallet], ["Jobs", ZI.doc], ["Classes", ZI.cap], ["Orders", ZI.bag]];
export function G11({ back, say }) {
  const init = () => DEF.map(([label, icon, dest]) => ({ label, icon, dest }));
  const [slots, setSlots] = useState(init); const [sel, setSel] = useState(5);
  const set = (patch) => setSlots((s) => s.map((x, i) => (i === sel ? { ...x, ...patch } : x)));
  const cur = slots[sel];
  return (
    <Page id="G11" bare>
      <div className="zk-head"><button type="button" className="zk-link" style={{ fontSize: 15, color: "var(--z-ink)" }} onClick={back}>Cancel</button>
        <div className="rowf"><ZBtn kind="sec" full={false} style={{ minHeight: 42, padding: "8px 20px", color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }} onClick={() => { setSlots(init()); setSel(5); }}>Reset</ZBtn>
          <ZBtn full={false} style={{ minHeight: 42, padding: "8px 22px", fontSize: 14 }} onClick={() => { say("Preview — dock changes aren't saved yet"); back(); }}>Done</ZBtn></div></div>
      <div><span className="zk-kick" style={{ display: "inline" }}>EDIT MODE</span> <ZPreview /><h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.02em", marginTop: 4 }}>Customise your dock</h1>
        <p style={{ color: "var(--z-muted)", fontSize: 15, marginTop: 6, lineHeight: 1.4 }}>Hold the dock for 2 seconds to customise. Tap a slot to replace it.</p></div>
      <div className="zh-dockbar" role="listbox" aria-label="Dock slots">{slots.map((s, i) => (
        <button type="button" key={i} role="option" aria-selected={sel === i} className={`zh-slot${sel === i ? " sel" : ""}${i === 2 ? " spark" : ""}`} onClick={() => i !== 2 && setSel(i)}>
          {i === 2 ? <span className="c">{s.icon}</span> : s.icon}<span>{s.label}</span>
          {i !== 2 ? <span className="rm" role="button" aria-label={`Reset ${s.label}`} onClick={(e) => { e.stopPropagation(); setSlots((a) => a.map((x, j) => (j === i ? { label: DEF[i][0], icon: DEF[i][1], dest: DEF[i][2] } : x))); }}>−</span> : <span className="rm" style={{ background: "var(--z-card)", color: "var(--z-ink)", border: "1px solid var(--z-line)", width: 18, height: 18, top: -2, right: 8 }}>{ZI.lock}</span>}
        </button>))}</div>
      <small style={{ color: "var(--z-muted)", fontSize: 13 }}>Spark stays in the centre. Six slots, always.</small>
      <ZSection title="Replace with" action="Approved shortcuts" onAction={() => say("Only approved shortcuts can replace a dock slot")}><div className="grid3">{SHORT.map(([l, ic]) => <ZCard key={l} className="zh-scut" onClick={() => set({ label: l, icon: ic, dest: l })}><span>{ic}</span>{l}</ZCard>)}</div></ZSection>
      <ZCard><div style={{ display: "grid", gap: 10 }}><div className="zh-sec2"><h2 style={{ fontSize: 17, fontWeight: 800 }}>Your label</h2><small style={{ color: "var(--z-muted)", fontWeight: 600 }}>Slot opens {cur.dest}</small></div>
        <ZField label="Label shown in the dock"><ZInput value={cur.label} maxLength={10} onChange={(e) => set({ label: e.target.value })} /></ZField>
        <ZNote icon={ZI.info}>Labels change. Destinations don't.</ZNote></div></ZCard>
    </Page>
  );
}

// ---------------------------------------------------------------- G12 Appearance & accessibility
const SWATCH = [
  ["HOWDI Blue", "#1F5AF6", "zen-classic"],
  ["Indigo", "#4F46E5", "velvet-indigo"],
  ["Teal", "#0F766E", "forest-teal"],
  ["Emerald", "#047857", "farm-harvest"],
  ["Saffron", "#B45309", "solar-saffron"],
  ["Rose", "#BE185D", "forever-love"],
  ["Slate", "#334155", "midnight-slate"],
];
export function G12({ back, say, ctx, go }) {
  const themeStudio = useThemeStudio();
  const [p, setP] = useState(loadV8Prefs);
  const upd = (patch) => setP((x) => { const n = { ...x, ...patch }; saveV8Prefs(n); applyV8Prefs(n); return n; });
  const size = p.textScale <= 95 ? 90 : p.textScale >= 110 ? 115 : 100;

  const onSelectColor = (n, c, tKey) => {
    upd({ accentColor: c, themeKey: tKey });
    try {
      const theme = getThemeById(tKey);
      const mode = ["light", "dark"].includes(p.theme) ? p.theme : "system";
      if (theme) {
        const themeConfig = {
          ...theme,
          modePreference: mode,
          tokens: { ...(theme.lightTokens || {}), brand: c },
          lightTokens: { ...(theme.lightTokens || {}), brand: c },
          darkTokens: theme.darkTokens ? { ...theme.darkTokens, brand: c } : undefined,
        };
        applyThemeToDom(document.documentElement, themeConfig, { mode });
        const applied = themeStudio.applyTheme(themeConfig);
        if (!applied) {
          const accountRef = resolveThemeAccountRef(ctx?.user?.id, ctx?.sessionScope) || (ctx?.user?.id ? `account-${ctx.user.id}` : null);
          if (accountRef) saveAccountTheme(accountRef, themeConfig);
        }
      }
      document.documentElement.style.setProperty("--z-cobalt", c);
      document.documentElement.style.setProperty("--v8-primary", c);
      document.documentElement.style.setProperty("--v8-primary-soft", `${c}18`);
      document.documentElement.style.setProperty("--v-cobalt", c);
    } catch {}
    say?.(`${n} applied.`);
  };

  const isSelected = (c, k) => (p.themeKey ? p.themeKey === k : (p.accentColor ? p.accentColor === c : c === "#1F5AF6"));

  return (
    <Page id="G12" bare>
      <Head title="Appearance & accessibility" onBack={back} />
      <section className="zk-sec"><div className="zh-sec2"><h2 style={{ fontSize: 19, fontWeight: 800 }}>Theme</h2><small style={{ color: "var(--z-muted)", fontWeight: 600 }}>Modes are free</small></div>
        <ZCard pad={false}><div style={{ padding: 12, borderBottom: "1px solid var(--z-line)" }}><ZSeg items={[["light", "Light"], ["dark", "Dark"], ["system", "System"]]} value={["light", "dark"].includes(p.theme) ? p.theme : "system"} onChange={(v) => {
          upd({ theme: v });
          themeStudio.setModePreference(v);
          if (p.themeKey) {
            try {
              const theme = getThemeById(p.themeKey);
              if (theme) applyThemeToDom(document.documentElement, theme, { mode: v });
            } catch {}
          }
        }} /></div>
          <div className="zh-swatches">{SWATCH.map(([n, c, k]) => {
            const on = isSelected(c, k);
            return (
              <button type="button" key={n} className={`zh-sw${on ? " on" : ""}`} onClick={() => onSelectColor(n, c, k)} aria-pressed={Boolean(on)}>
                <i style={{ background: c }}>{on && ZI.check}</i>{n}<small>{on ? "ACTIVE" : "SELECT"}</small>
              </button>
            );
          })}</div></ZCard></section>
      <section className="zk-sec"><ZList>
        <ZRow icon={ZI.eye} title="Theme Studio" sub="Explore and personalize your HOWDI appearance" chev onClick={() => ctx?.openThemeStudio?.()} />
        <ZRow icon={ZI.spark} title="Personalized dock & shortcuts" sub="Customize your dock pillars and personalized icons" chev onClick={() => (go ? go("G11") : say("Open Customize Dock"))} />
      </ZList></section>
      <section className="zk-sec"><div className="zh-sec2"><h2 style={{ fontSize: 19, fontWeight: 800 }}>Accessibility</h2><ZPill>Always free</ZPill></div>
        <ZList><ZRow title="Text size" right={<div className="zh-ta" role="group" aria-label="Text size">{[[90, 12], [100, 15], [115, 18]].map(([v, f]) => <button type="button" key={v} aria-pressed={size === v} aria-label={`Text size ${v}%`} style={{ fontSize: f }} onClick={() => upd({ textScale: v })}>A</button>)}</div>} />
          <ZRow title="High contrast" right={<ZToggle on={p.highContrast} onChange={(v) => upd({ highContrast: v })} label="High contrast" />} />
          <ZRow title="Reduce motion" right={<ZToggle on={p.reducedMotion} onChange={(v) => upd({ reducedMotion: v })} label="Reduce motion" />} /></ZList>
        <small style={{ color: "var(--z-muted)", fontSize: 13 }}>Essential accessibility and privacy controls are always free.</small></section>
      <ZNote><span><b style={{ color: "var(--z-cobalt)" }}>Theme packs & icon styles.</b><br />Personalize your HOWDI experience with your chosen appearance.</span></ZNote>
    </Page>
  );
}

// ---------------------------------------------------------------- G13 Privacy & permissions (local preview — no persistence API found)
export function G13({ back, go, say, ctx }) {
  const [v, setV] = useState({ contacts: false, nearby: true, msg: "followers", tags: true }); const [del, setDel] = useState(false);
  return (
    <Page id="G13" bare>
      <Head title="Privacy & permissions" onBack={back} right={<ZPreview />} />
      <ZNote kind="shield">Your number is never shown to anyone.</ZNote>
      <ZPreviewBanner>Preview — these choices aren't saved to your account yet.</ZPreviewBanner>
      <ZList>
        <ZRow title="Find me by contacts" sub="People with your number can't look you up" right={<ZToggle on={v.contacts} onChange={(x) => setV({ ...v, contacts: x })} label="Find me by contacts" />} />
        <ZRow title="Nearby people — mutual only" sub="Only people you both follow" right={<ZToggle on={v.nearby} onChange={(x) => setV({ ...v, nearby: x })} label="Nearby people" />} />
        <div className="zk-row" style={{ flexDirection: "column", alignItems: "flex-start" }}><b style={{ fontSize: 14.5 }}>Who can message me</b><ZChips items={[["everyone", "Everyone"], ["followers", "Followers"], ["nobody", "Nobody"]]} value={v.msg} onChange={(x) => setV({ ...v, msg: x })} /></div>
        <ZRow title="Mentions & tags review" sub="You approve tags before they show" right={<ZToggle on={v.tags} onChange={(x) => setV({ ...v, tags: x })} label="Mentions and tags review" />} />
      </ZList>
      <ZList>
        <ZRow title="Search & viewing history" right={<span style={{ color: "var(--z-cobalt)", fontWeight: 700 }}>Manage</span>} chev onClick={() => say("Preview — not connected yet")} />
        <ZRow title="Download my data" sub="Posts, orders and messages" chev onClick={() => ctx.openAccount("security")} />
        <ZRow title={<span style={{ color: "var(--z-red)" }}>Delete account</span>} chev onClick={() => setDel(true)} />
      </ZList>
      {del && <ZSheet title="Delete account" sub="This can't be undone." onClose={() => setDel(false)}>
        <ZNote kind="err" icon={ZI.alert}>Account deletion isn't available in the app yet, so nothing has been deleted. Our support team can help.</ZNote>
        <ZBtn onClick={() => { setDel(false); go("G15"); }}>Contact support</ZBtn><ZBtn kind="ghost" onClick={() => setDel(false)}>Keep my account</ZBtn></ZSheet>}
    </Page>
  );
}

// ---------------------------------------------------------------- G14 Saved
export function G14({ back, ctx, say }) {
  const [tab, setTab] = useState("all"); const [tick, setTick] = useState(0);
  const [st, setSt] = useState({ status: "loading", saved: [], products: [], unavailable: 0, postsFailed: false, productsFailed: false });
  useEffect(() => {
    if (!signedIn(ctx)) { setSt({ status: "guest", saved: [], products: [], unavailable: 0, postsFailed: false, productsFailed: false }); return undefined; }
    let live = true; setSt((s) => ({ ...s, status: "loading" }));
    // Posts come from Connect, products from the Shop wishlist (own list only). One failing does not hide the other.
    Promise.allSettled([ctx.api("/api/connect/profile-content"), ctx.api("/api/shop/wishlist")]).then(([c, w]) => {
      if (!live) return;
      const postsFailed = c.status === "rejected";
      const productsFailed = w.status === "rejected";
      if (postsFailed && productsFailed) { setSt({ status: "error", saved: [], products: [], unavailable: 0, postsFailed, productsFailed }); return; }
      setSt({
        status: "ready",
        saved: c.status === "fulfilled" && Array.isArray(c.value?.saved) ? c.value.saved : [],
        products: w.status === "fulfilled" && Array.isArray(w.value?.items) ? w.value.items : [],
        unavailable: w.status === "fulfilled" ? Number(w.value?.unavailableCount) || 0 : 0,
        postsFailed,
        productsFailed,
      });
    });
    return () => { live = false; };
  }, [ctx, tick]);
  const removeProduct = async (id) => { try { await ctx.api(`/api/shop/wishlist/${encodeURIComponent(id)}`, { method: "DELETE" }); setTick((n) => n + 1); } catch { say("That didn't work. Try again."); } };
  const posts = tab === "all" || tab === "posts" ? st.saved : []; const prods = tab === "all" || tab === "products" ? st.products : [];
  const shown = [...prods, ...posts];
  const sourceFailed = st.status === "ready" && (tab === "all" ? st.postsFailed || st.productsFailed : tab === "posts" ? st.postsFailed : tab === "products" ? st.productsFailed : false);
  const supportedTab = tab === "all" || tab === "posts" || tab === "products";
  const unavailableEmpty = st.unavailable > 0 && tab !== "posts";
  return (
    <Page id="G14" bare>
      <Head title="Saved" onBack={back} />
      <ZTabs items={[["all", "All"], ["products", "Products"], ["posts", "Posts"], ["courses", "Courses"], ["links", "Links"]]} value={tab} onChange={setTab} />
      <ZSection title="Collections" action="Manage" onAction={() => say("Preview — collections aren't connected yet")}>
        <div className="zh-two"><button type="button" className="zh-newcol" onClick={() => say("Preview — collections aren't connected yet")}><span>{ZI.plus}</span>New collection</button></div>
        <small style={{ color: "var(--z-muted)", fontSize: 13 }}>Collections are a preview and can't be saved yet.</small>
      </ZSection>
      <ZSection title="Recently saved">
        {st.status === "loading" && <ZCard><Skel h={44} /></ZCard>}
        {st.status === "guest" && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see what you saved</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
        {st.status === "error" && <ZNote kind="err" icon={ZI.alert}>Saved items didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
        {st.status === "ready" && sourceFailed && <ZNote kind="err" icon={ZI.alert}>Some saved items couldn't be loaded. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
        {st.status === "ready" && tab === "courses" && <ZPreviewBanner>Preview — saved courses aren't connected yet. Nothing was changed.</ZPreviewBanner>}
        {st.status === "ready" && tab === "links" && <ZPreviewBanner>Preview — saved links aren't connected yet. Nothing was changed.</ZPreviewBanner>}
        {st.status === "ready" && prods.length > 0 && <ZList>{prods.slice(0, 50).map((x) => <ZRow key={"p" + x.id} icon={ZI.cart} title={String(x.name || "Product").slice(0, 60)} sub={`Product${x.price && x.price.current != null ? ` · ₹${x.price.current}` : ""}`} right={<ZLink onClick={() => removeProduct(x.id)}>Remove</ZLink>} />)}</ZList>}
        {st.status === "ready" && st.unavailable > 0 && (tab === "all" || tab === "products") && <small style={{ color: "var(--z-muted)", fontSize: 13 }}>{st.unavailable} saved product{st.unavailable === 1 ? " is" : "s are"} no longer available.</small>}
        {st.status === "ready" && posts.length > 0 && <ZList>{posts.slice(0, 20).map((x, i) => <ZRow key={x.id ?? i} icon={ZI.doc} title={String(x.title || x.article_title || x.content || x.text || "Saved post").slice(0, 60)} sub={`Post${x.author_name ? ` · ${x.author_name}` : ""}`} chev onClick={() => ctx.openArea("connect")} />)}</ZList>}
        {st.status === "ready" && supportedTab && !shown.length && !sourceFailed && <div className="zh-center"><div className="zh-ico-c">{ZI.flag}</div><h2>{unavailableEmpty ? "Saved products unavailable" : tab === "posts" ? "No posts saved yet" : "Nothing saved here yet"}</h2><p>{unavailableEmpty ? "The products you saved aren't available in the Shop right now." : tab === "products" ? "Tap the heart on a product in the Shop to keep it here." : "Save posts and products to find them here."}</p>{tab === "products" && !unavailableEmpty && <ZBtn onClick={() => ctx.openAccount("wishlist")}>Open wishlist</ZBtn>}</div>}
      </ZSection>
    </Page>
  );
}

// ---------------------------------------------------------------- G15 Help & support
const TOPICS = [["Orders", ZI.cart], ["Payments", ZI.wallet], ["Bookings", ZI.calendar], ["Rides", ZI.route], ["Account", ZI.user], ["Safety", ZI.shield]];
export function G15({ back, ctx, say }) {
  const [q, setQ] = useState(""); const [st, setSt] = useState({ status: "loading", t: [] }); const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!signedIn(ctx)) { setSt({ status: "guest", t: [] }); return undefined; }
    let live = true; setSt((s) => ({ ...s, status: "loading" }));
    ctx.api("/api/support/tickets/me").then((d) => live && setSt({ status: "ready", t: Array.isArray(d?.tickets) ? d.tickets : [] })).catch(() => live && setSt({ status: "error", t: [] }));
    return () => { live = false; };
  }, [ctx, tick]);
  const topics = TOPICS.filter(([n]) => n.toLowerCase().includes(q.trim().toLowerCase()));
  const open = st.t.filter((x) => !/resolved|closed/i.test(String(x.status || "")));
  const sup = () => ctx.openAccount("support");
  return (
    <Page id="G15" bare>
      <Head title="Help & support" onBack={back} />
      <form className="zk-search" onSubmit={(e) => { e.preventDefault(); if (q.trim() && !topics.length) sup(); }}>{ZI.search}<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="How can we help?" aria-label="How can we help?" /></form>
      <ZSection title="Your open issues" action={st.status === "ready" ? `${open.length} open` : ""} onAction={sup}>
        {st.status === "loading" && <ZCard><Skel h={44} /></ZCard>}
        {st.status === "guest" && <ZNote>Sign in to see your open issues.</ZNote>}
        {st.status === "error" && <ZNote kind="err" icon={ZI.alert}>Issues didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
        {st.status === "ready" && !open.length && <ZNote>You have no open issues.</ZNote>}
        {open.length > 0 && <ZList>{open.slice(0, 5).map((x, i) => <ZRow key={x.id ?? i} icon={ZI.refresh} title={x.subject || x.title || "Support request"} sub={<><ZPill>{String(x.status || "Open").replace(/_/g, " ")}</ZPill>{x.updated_at ? ` Updated ${new Date(x.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</>} chev onClick={sup} />)}</ZList>}
      </ZSection>
      <ZSection title="Browse topics">{topics.length ? <div className="grid3">{topics.map(([n, ic]) => <ZCard key={n} className="zh-topic" onClick={sup}>{ic}{n}</ZCard>)}</div> : <ZNote>No topic matches "{q}". Press enter to talk to support.</ZNote>}</ZSection>
      <ZBtn icon={ZI.msg} onClick={sup}>Chat with HOWDI support</ZBtn>
      <ZRow tile={false} icon={ZI.alert} title="Safety centre — report or get urgent help" chev onClick={sup} />
    </Page>
  );
}

// ---------------------------------------------------------------- G16 Account recovery (no backend flow found — preview)
export function G16({ back, go, say }) {
  const [email, setEmail] = useState("");
  return (
    <Page id="G16" bare>
      <div className="zk-head"><button type="button" className="zk-ib" aria-label="Back" onClick={back} style={{ border: 0, background: "none" }}>{ZI.back}</button><span className="zh-wm">HOWDI<b>.</b></span></div>
      <div><span className="zk-kick">ACCOUNT RECOVERY</span><h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>Lost your phone?</h1><p style={{ color: "var(--z-muted)", fontSize: 15, marginTop: 8, lineHeight: 1.4 }}>Three short steps and you're back in. Your account stays exactly as you left it.</p></div>
      <ZPreviewBanner>Preview — recovery isn't connected yet. No code is sent.</ZPreviewBanner>
      <ZList className="zh-steps3">
        <div className="zk-row"><span className="num on">1</span><span className="zk-rt"><b>Verify with your registered email</b><small style={{ color: "var(--z-cobalt)", fontWeight: 800 }}>Now</small></span></div>
        <div className="zk-row"><span className="num">2</span><span className="zk-rt"><b style={{ fontWeight: 600 }}>Confirm a trusted contact or device</b></span></div>
        <div className="zk-row"><span className="num">3</span><span className="zk-rt"><b style={{ fontWeight: 600 }}>Set a new PIN</b></span></div>
      </ZList>
      <ZField label="Registered email" hint="We'll send a 6-digit code. It expires in 10 minutes."><ZInput type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></ZField>
      <ZBtn onClick={() => say("Preview — not connected yet")}>Send code</ZBtn>
      <div className="zh-lockc"><span className="i">{ZI.lock}</span><span><b>Your HPay is locked until you're back in.</b><small>No one can send money from it.</small></span></div>
      <ZLink onClick={() => go("G15")} style={{ textAlign: "left", fontSize: 14 }}>No access to your email? Get help</ZLink>
    </Page>
  );
}

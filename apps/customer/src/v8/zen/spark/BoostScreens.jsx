// B01–B08 (Zen V2 Boost). Boost pricing, review, delivery and results APIs do not exist yet: the wizard is a local preview,
// "Submit for review" never submits, budgets/totals are "Price to be announced", and campaign lists/status show sample data only inside Preview cards.
// Real: your latest Vibes as the post to boost (GET /api/v1/vibes/mine), your name from ctx.user, "Visit" opens Shop.
import { useEffect, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZSheet, ZKeyVal, ZAvatar, ZProgress } from "../ZenKit.jsx";
import { Scr, Loading, ErrorBox, Empty, SignIn, Sample, firstName, userName, PREVIEW_MSG } from "./common.jsx";

const fresh = () => ({ kind: "post", post: null, goal: "reach", mode: "custom", locs: ["Warangal", "Hanamkonda"], radius: 15, ageMin: 18, ageMax: 45, interests: ["Handmade", "Home décor", "Gifts"], days: 7, where: ["Shop", "Connect"], storeGoal: "visits" });
let draft = fresh();
function useDraft() { const [, f] = useState(0); return [draft, (p) => { draft = { ...draft, ...p }; f((x) => x + 1); }]; }
const GOALS = { reach: ["More people see it", "Reach past followers", ZI.eye], visits: ["More profile visits", "Grow your followers", ZI.user], msgs: ["More messages", "Get custom orders", ZI.msg], store: ["Visit my store", "Send people to Shop", ZI.store] };
const Step = ({ n }) => <span className="zsp-step">Step {n} of 5</span>;

function useMyVibes(ctx) {
  const [s, setS] = useState({ loading: !!ctx.user, error: "", items: [] }); const [n, setN] = useState(0);
  useEffect(() => {
    if (!ctx.user) return undefined; let live = true; setS((x) => ({ ...x, loading: true, error: "" }));
    ctx.api("/api/v1/vibes/mine").then((d) => live && setS({ loading: false, error: "", items: d?.items || [] })).catch((e) => live && setS({ loading: false, error: e.message || "Couldn't load your posts", items: [] }));
    return () => { live = false; };
  }, [ctx, n]);
  return { ...s, retry: () => setN((x) => x + 1) };
}
const ago = (v) => { const t = v ? new Date(v).getTime() : 0; if (!t) return ""; const d = Math.max(0, Math.floor((Date.now() - t) / 864e5)); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const SAMPLE_POST = { sample: true, caption: "Sample post — your first blanket is finished", cover_url: "" };
const postTitle = (p) => String(p?.caption || "Untitled post").slice(0, 60);

export function B01({ back, go, ctx }) {
  const [d, set] = useDraft(); const v = useMyVibes(ctx); const [pick, setPick] = useState(false);
  useEffect(() => { if (!draft.post && v.items.length) set({ post: v.items[0], kind: "post" }); }, [v.items]); // eslint-disable-line
  const post = d.post;
  return (
    <Scr id="B01" title="Boost this post" onBack={back} right={<Step n={1} />}>
      <ZPreviewBanner>Preview — Boost isn't live yet. You can explore the steps; nothing is submitted or charged.</ZPreviewBanner>
      {!ctx.user ? <SignIn ctx={ctx} what="your posts" /> : v.loading ? <Loading /> : v.error ? <ErrorBox message={v.error} onRetry={v.retry} />
        : !post ? <Empty icon="photo" title="No posts to boost yet" sub="Post a Vibe on Connect first, or look around with a sample."><ZBtn kind="sec" full={false} onClick={() => set({ post: SAMPLE_POST })}>Use a sample post</ZBtn></Empty>
        : <ZCard><div className="zsp-post"><span className="zsp-thumb">{post.cover_url ? <img src={post.cover_url} alt="" /> : "[Photo]"}</span>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{postTitle(post)}</b><small className="zsp-muted" style={{ display: "block" }}>{post.sample ? "Sample post" : `Post · ${ago(post.created_at) || "yours"}`}</small></div>
            {v.items.length > 1 && <ZLink onClick={() => setPick(true)}>Change</ZLink>}</div></ZCard>}
      <h2 className="zsp-h2">What should it do?</h2>
      <div className="zsp-goals" role="radiogroup">{Object.entries(GOALS).map(([k, [t, s, ic]]) => <button key={k} type="button" role="radio" aria-checked={d.goal === k} className="zsp-goal" onClick={() => set({ goal: k })}><span className="ic">{ic}</span><b>{t}</b><small>{s}</small><span className="zk-dot" /></button>)}</div>
      <ZNote>Available for creator, seller and professional profiles. Every boost is reviewed by HOWDI before it runs.</ZNote>
      <ZBtn disabled={!post} onClick={() => go("B02")}>Next: audience</ZBtn>
      {pick && <ZSheet title="Choose a post" onClose={() => setPick(false)}><ZList>{v.items.slice(0, 20).map((x) => <ZRow key={x.id} icon={ZI.photo} title={postTitle(x)} sub={ago(x.created_at)} onClick={() => { set({ post: x }); setPick(false); }} />)}</ZList></ZSheet>}
    </Scr>
  );
}

function AddChip({ onAdd, label = "Add" }) {
  const [on, setOn] = useState(false); const [t, setT] = useState("");
  if (!on) return <button type="button" onClick={() => setOn(true)}>+ {label}</button>;
  return <form style={{ display: "inline-flex", gap: 6 }} onSubmit={(e) => { e.preventDefault(); const v = t.trim(); if (v) onAdd(v.slice(0, 30)); setT(""); setOn(false); }}><input className="zk-input" style={{ width: 130, padding: "7px 12px", borderRadius: 999 }} autoFocus value={t} onChange={(e) => setT(e.target.value)} placeholder={label} aria-label={label} onBlur={() => !t && setOn(false)} /></form>;
}
const toggle = (arr, k) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);

export function B02({ back, go }) {
  const [d, set] = useDraft(); const [locs, setLocs] = useState(() => [...new Set(["Warangal", "Hanamkonda", "Kazipet", ...d.locs])]); const [ints, setInts] = useState(() => [...new Set(["Handmade", "Home décor", "Gifts", "Food", "Learning", ...d.interests])]);
  const custom = d.mode === "custom";
  return (
    <Scr id="B02" title="Who should see it?" onBack={back} right={<Step n={2} />}>
      <div className="zk-card zk-list" role="radiogroup">{[["auto", "Automatic", "People like your followers"], ["custom", "Custom", "Choose places, ages and interests"]].map(([k, t, s]) =>
        <button key={k} type="button" role="radio" aria-checked={d.mode === k} className="zk-row radio" onClick={() => set({ mode: k })}><span className="zk-rt"><b>{t}</b><small>{s}</small></span><span className="zk-dot" /></button>)}</div>
      {custom && <ZCard>
        <span className="zsp-fl">Locations</span>
        <ZChips multi items={locs} value={d.locs} onChange={(k) => set({ locs: toggle(d.locs, k) })} />
        <div className="zk-chips" style={{ marginTop: 8 }}><span className="zk-chips"><AddChip label="Add place" onAdd={(v) => { setLocs((l) => [...new Set([...l, v])]); set({ locs: [...new Set([...d.locs, v])] }); }} /></span></div>
        <div className="zsp-slide" style={{ marginTop: 12 }}><div className="r"><span>Radius</span><b>{d.radius} km</b></div><input type="range" min="1" max="50" value={d.radius} aria-label="Radius in kilometres" onChange={(e) => set({ radius: +e.target.value })} /></div>
        <div className="zsp-slide"><div className="r"><span>Age range</span><b>{d.ageMin} – {d.ageMax}</b></div>
          <div className="zsp-dual">
            <span className="trk" aria-hidden="true"><i style={{ left: `${((d.ageMin - 13) / 52) * 100}%`, right: `${100 - ((d.ageMax - 13) / 52) * 100}%` }} /></span>
            <input type="range" min="13" max="65" value={d.ageMin} aria-label="Minimum age" onChange={(e) => set({ ageMin: Math.min(+e.target.value, d.ageMax) })} />
            <input type="range" min="13" max="65" value={d.ageMax} aria-label="Maximum age" onChange={(e) => set({ ageMax: Math.max(+e.target.value, d.ageMin) })} />
          </div></div>
        <div className="zsp-slide"><span className="zsp-fl" style={{ marginBottom: 0 }}>Interests</span>
          <ZChips multi items={ints} value={d.interests} onChange={(k) => set({ interests: toggle(d.interests, k) })} />
          <div className="zk-chips"><AddChip label="Add interest" onAdd={(v) => { setInts((l) => [...new Set([...l, v])]); set({ interests: [...new Set([...d.interests, v])] }); }} /></div></div>
      </ZCard>}
      <ZNote kind="shield">We never target by religion, caste, health or politics.</ZNote>
      <ZBtn onClick={() => go("B03")}>Next: budget</ZBtn>
    </Scr>
  );
}

export function B03({ back, go, say }) {
  const [d, set] = useDraft();
  return (
    <Scr id="B03" title="Budget & duration" onBack={back} right={<Step n={3} />}>
      <ZPreviewBanner>Boost pricing hasn't been announced, so there is no budget to set yet.</ZPreviewBanner>
      <h2 className="zsp-h2">Daily budget</h2>
      <ZCard><div className="zsp-budget"><button className="zsp-sq2" aria-label="Decrease budget" disabled onClick={() => say(PREVIEW_MSG)}>{ZI.minus}</button><div className="c"><b>Price to be announced</b><small>per day</small></div><button className="zsp-sq2" aria-label="Increase budget" disabled>{ZI.plus}</button></div>
        <p className="zsp-muted zsp-center" style={{ marginTop: 10 }}>You set the limit. Change or stop it any time.</p></ZCard>
      <h2 className="zsp-h2">Duration</h2>
      <ZChips items={[[3, "3 days"], [7, "7 days"], [14, "14 days"]]} value={d.days} onChange={(k) => set({ days: k })} />
      <ZNote>Estimates appear after review — no guaranteed reach.</ZNote>
      <ZCard><div className="zsp-head2"><span style={{ display: "flex", flexDirection: "column" }}><b style={{ fontSize: 16 }}>Total for {d.days} days</b><small className="zsp-muted">Charged only after you approve</small></span><b style={{ fontSize: 15 }}>To be announced</b></div></ZCard>
      <ZBtn onClick={() => go("B04")}>Next: preview</ZBtn>
    </Scr>
  );
}

export function B04({ back, go, ctx }) {
  const [d] = useDraft(); const nm = userName(ctx.user) || "Your name"; const store = d.kind === "store";
  return (
    <Scr id="B04" title="How it will look" onBack={back} right={<Step n={4} />}>
      <ZCard><div className="zsp-feed">
        <div className="zsp-feed"><div className="who"><ZAvatar name={nm} size={40} /><div><b>{store ? `${nm}'s store` : nm}</b><span><span className="zsp-tag">Sponsored</span><small>Your area</small></span></div></div></div>
        {d.post?.cover_url && !store ? <img src={d.post.cover_url} alt="" style={{ width: "100%", borderRadius: 16, aspectRatio: "16/9", objectFit: "cover" }} /> : <div className="zsp-prevphoto">{store ? "[Photo — your store]" : "[Photo — your post]"}</div>}
        {!store && <p style={{ fontSize: 15.5, lineHeight: 1.4 }}>{d.post?.caption || "Your post text appears here."}</p>}
        <div className="zsp-acts" aria-hidden="true">{ZI.heart}{ZI.msg}{ZI.share}</div>
      </div></ZCard>
      <h2 className="zsp-h2">Before it runs</h2>
      <ZList>
        <ZRow icon={ZI.check} tile={false} title="Disclosure" sub={'"Sponsored" label is always shown'} className="zsp-ok-row" />
        <ZRow icon={ZI.clock} title="Content follows guidelines" sub="Checked by HOWDI before it runs" />
      </ZList>
      <ZBtn onClick={() => go("B05")}>Next: confirm</ZBtn>
    </Scr>
  );
}

export function B05({ back, go, say, ctx }) {
  const [d] = useDraft(); const store = d.kind === "store"; const goal = store ? (d.storeGoal === "visits" ? "Store visits" : "Followers") : GOALS[d.goal][0];
  const aud = d.mode === "auto" ? ["Automatic", "People like your followers"] : [d.locs.join(", ") || "Anywhere nearby", `${d.radius} km · Ages ${d.ageMin}–${d.ageMax} · ${d.interests.length} interests`];
  return (
    <Scr id="B05" title="Confirm your boost" onBack={back} right={<Step n={5} />}>
      <ZPreview>Preview — payments not live</ZPreview>
      <ZCard><div className="zk-kv" style={{ gap: 12 }}>
        <div><span>{store ? "Store" : "Post"}</span><b>{store ? `${userName(ctx.user) || "Your"} store` : postTitle(d.post)}</b></div>
        <div><span>Goal</span><b>{goal}</b></div>
        <div><span>Audience</span><b style={{ textAlign: "right" }}>{aud[0]}<small style={{ display: "block", fontWeight: 500, color: "var(--z-muted)" }}>{aud[1]}</small></b></div>
        <div><span>Duration</span><b>{d.days} days</b></div>
        <div><span>Daily budget</span><b>To be announced</b></div>
        <div className="strong"><span>Total</span><b>To be announced</b></div></div></ZCard>
      <ZRow className="zk-card" icon={ZI.card} title="Pay with HPay" sub="You'll approve the charge — nothing is auto-charged" right={<span style={{ color: "var(--z-cobalt)" }}>Change</span>} onClick={() => say("Preview — HPay isn't connected yet")} />
      <ZBtn onClick={() => say("Preview — boosts can't be submitted yet. Nothing was sent or charged.")}>Submit for review</ZBtn>
      <ZLink onClick={() => go("B06")}>See what the status screen will look like</ZLink>
    </Scr>
  );
}

export function B06({ back, go, say }) {
  return (
    <Scr id="B06" title="Boost status" onBack={back} right={<ZLink onClick={() => go("B07")}>All boosts</ZLink>}>
      <ZPreviewBanner>Sample status — you have no running boost. These numbers are examples, not real results.</ZPreviewBanner>
      <ZCard>
        <div className="zsp-post"><span className="zsp-thumb">[Photo]</span><div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>Sample post boost</b><small className="zsp-muted" style={{ display: "block" }}>Post Boost · sample dates</small></div><span className="zk-pill" style={{ background: "var(--z-cobalt)", color: "#fff", padding: "7px 12px", fontSize: 13 }}>Running</span></div>
        <div style={{ display: "flex", alignItems: "flex-start", marginTop: 16 }}>
          {[["In review", "Approved", true], ["Running", "Now · day 3 of 7", true], ["Finished", "—", false]].map(([t, s, on], i, a) => <div key={t} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: i === 0 ? "flex-start" : i === 2 ? "flex-end" : "center", gap: 4, position: "relative" }}>
            <span style={{ width: 24, height: 24, borderRadius: "50%", border: "2px solid " + (on ? "var(--z-cobalt)" : "var(--z-line2)"), background: i === 0 ? "var(--z-cobalt)" : "var(--z-card)", color: "#fff", display: "grid", placeItems: "center" }}>{i === 0 ? ZI.check : i === 1 ? <i style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--z-cobalt)" }} /> : null}</span>
            <b style={{ fontSize: 13, color: i === 1 ? "var(--z-cobalt)" : undefined }}>{t}</b><small className="zsp-muted">{s}</small>{i < a.length - 1 && <i style={{ position: "absolute", top: 11, left: i === 0 ? 28 : "60%", right: i === 0 ? "-10%" : "-40%", height: 2, background: i === 0 ? "var(--z-cobalt)" : "var(--z-line2)" }} />}</div>)}
        </div>
      </ZCard>
      <ZCard>
        <div className="zsp-head2"><span className="zsp-muted">Spend so far</span><b>To be announced</b></div><ZProgress pct={40} className="" />
        <div className="zsp-head2" style={{ marginTop: 14 }}><b style={{ fontSize: 17 }}>Results</b><span className="zk-pill">Sample numbers</span></div>
        <div className="zsp-stat3" style={{ marginTop: 10 }}><div><b>1,240</b><small>People reached</small></div><div><b>86</b><small>Profile visits</small></div><div><b>9</b><small>Messages</small></div></div>
        <p className="zsp-muted" style={{ marginTop: 10 }}>Results appear after delivery. Reach is never guaranteed.</p>
      </ZCard>
      <div className="zsp-btnrow"><ZBtn kind="sec" icon={ZI.minus} onClick={() => say(PREVIEW_MSG)}>Pause</ZBtn><ZBtn kind="sec" icon={ZI.edit} onClick={() => go("B01")}>Edit</ZBtn><ZBtn kind="danger" className="zsp-stop" onClick={() => say(PREVIEW_MSG)}>Stop</ZBtn></div>
    </Scr>
  );
}

export function B07({ back, go, ctx }) {
  const [tab, setTab] = useState("active");
  const start = (kind) => { draft = fresh(); if (kind === "store") { draft.kind = "store"; go("B08"); } else go("B01"); };
  return (
    <Scr id="B07" title="My boosts" onBack={back}>
      <div className="zsp-seg3" role="tablist">{[["active", "Active"], ["review", "In review"], ["done", "Finished"]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Empty icon="trend" title={tab === "active" ? "No active boosts" : tab === "review" ? "Nothing in review" : "No finished boosts"} sub="Boosts you start will be listed here. Boost isn't live yet." />
      {tab === "active" && <Sample label="Sample list">
        <ZList>{[["Sample post boost", "Post Boost · ends soon", ZI.photo, "Running"], ["Sample profile boost", "Profile Boost · ends soon", ZI.user, "Running"], ["Sample product boost", "Product Boost · paused by you", ZI.bag, "Paused"], ["Sample shop boost", "Shop Boost · ends soon", ZI.store, "Running"]].map(([t, s, ic, st]) =>
          <ZRow key={t} icon={ic} title={t} sub={s} right={<span className={st === "Paused" ? "zk-pill" : "zk-pill"} style={st === "Running" ? { background: "var(--z-cobalt)", color: "#fff", padding: "6px 12px" } : { background: "none", border: "1px solid var(--z-line2)", color: "var(--z-ink2)", padding: "6px 12px" }}>{st}</span>} onClick={() => go("B06")} />)}</ZList>
        <ZRow className="zk-card" icon={ZI.refresh} title="Rejected boost — refunded to HPay" sub="Sample · amount to be announced" chev onClick={() => go("B06")} />
      </Sample>}
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => start("store")}>Boost my store</ZBtn><ZBtn icon={ZI.plus} onClick={() => start("post")}>New boost</ZBtn></div>
    </Scr>
  );
}

export function B08({ back, go, ctx }) {
  const [d, set] = useDraft(); const nm = userName(ctx.user) || "Your store";
  useEffect(() => { if (draft.kind !== "store") set({ kind: "store" }); }, []); // eslint-disable-line
  return (
    <Scr id="B08" title="Boost your store" onBack={back}>
      <p style={{ fontSize: 15 }}>Help more people find your store.</p>
      <ZPreviewBanner>Preview — Boost isn't live yet. Nothing is submitted or charged.</ZPreviewBanner>
      <ZCard><div className="zsp-prevphoto" style={{ marginBottom: 12 }}>[Photo — your store]</div>
        <div className="zsp-post"><ZAvatar name={nm} size={44} /><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{nm}</b><div><span className="zsp-tag">Sponsored</span><small className="zsp-muted">Your area</small></div></div><ZBtn full={false} onClick={() => ctx.openArea?.("shop")}>Visit</ZBtn></div></ZCard>
      <h2 className="zsp-h2">Goal</h2>
      <div className="zsp-goals" role="radiogroup" style={{ gap: 10 }}>{[["visits", "Store visits", "Open your Shop"], ["followers", "Followers", "Grow on Connect"]].map(([k, t, s]) => <button key={k} type="button" role="radio" aria-checked={d.storeGoal === k} className="zsp-goal" style={{ minHeight: 0 }} onClick={() => set({ storeGoal: k })}><b>{t}</b><small>{s}</small><span className="zk-dot" /></button>)}</div>
      <h2 className="zsp-h2">Where it shows</h2>
      <ZChips multi items={["Shop", "Connect"]} value={d.where} onChange={(k) => set({ where: toggle(d.where, k) })} />
      <p className="zsp-muted">Always marked Sponsored. HOWDI reviews it before it runs.</p>
      <ZBtn disabled={!d.where.length} onClick={() => go("B02")}>Next: audience</ZBtn>
    </Scr>
  );
}

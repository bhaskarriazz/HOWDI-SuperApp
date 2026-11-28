// B01–B08 (Zen V2 Boost). Review is real (customer-bridge API → the Admin Boost queue → status back here). Pricing, payment and delivery
// do NOT exist: budgets/totals stay "Price to be announced", nothing is charged, and an approved request is shown as "Approved — Not Active".
// Real: your published Vibes (GET /api/v1/vibes/mine) or your store, Submit for review, My boosts, Boost status, Edit-and-resend after Admin asks for changes.
import { useCallback, useEffect, useRef, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZSheet, ZKeyVal, ZAvatar, ZProgress } from "../ZenKit.jsx";
import { Scr, Empty, SignIn, firstName, userName } from "./common.jsx";
import { boostApi, describeError, buildBoostPayload, canSubmitBoost, boostGroup } from "./bridge/bridgeClient.mjs";
import { useBridgeRead, BridgeState, BoostRequestStatus, BoostRequestList } from "./bridge/BridgeParts.jsx";
import { boostDraftScope, createBoostDraftStore } from "./bridge/boostDraftStore.mjs";
import { sessionRequests } from "../sessionRequest.mjs";
const LIVE_NOTE = "Boost review is open. Paid promotion isn't available yet — nothing is charged and nothing runs.";

const fresh = () => ({ kind: "post", post: null, goal: null, mode: null, locs: [], radius: 15, ageMin: 13, ageMax: 65, interests: [], days: 7, storeGoal: null });
const boostDrafts = createBoostDraftStore();
function useDraft(ctx) {
  const scope = boostDraftScope(ctx); const [, render] = useState(0); const liveScope = useRef(scope); liveScope.current = scope;
  const value = boostDrafts.read(scope, fresh);
  const set = useCallback((patch) => {
    if (liveScope.current !== scope) return;
    boostDrafts.update(scope, patch, fresh); render((n) => n + 1);
  }, [scope]);
  const reset = useCallback((patch = {}) => {
    if (liveScope.current !== scope) return;
    boostDrafts.reset(scope, fresh); if (Object.keys(patch).length) boostDrafts.update(scope, patch, fresh); render((n) => n + 1);
  }, [scope]);
  return [value, set, reset];
}
const GOALS = { reach: ["More people see it", "Reach past followers", ZI.eye], visits: ["More profile visits", "Grow your followers", ZI.user], msgs: ["More messages", "Get custom orders", ZI.msg], store: ["Visit my store", "Send people to Shop", ZI.store] };
const Step = ({ n }) => <span className="zsp-step">Step {n} of 5</span>;

function useMyVibes(ctx) {
  const read = useBridgeRead(ctx, (api) => api("/api/v1/vibes/mine"));
  const items = read.status === "ok" ? (read.data?.items || []).filter((v) => String(v.status).toLowerCase() === "published" && String(v.visibility).toLowerCase() === "public" && v.vibe_code) : [];
  return { ...read, items };
}
const ago = (v) => { const t = v ? new Date(v).getTime() : 0; if (!t) return ""; const d = Math.max(0, Math.floor((Date.now() - t) / 864e5)); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const SAMPLE_POST = { sample: true, caption: "Sample post — your first blanket is finished", cover_url: "" };
const postTitle = (p) => String(p?.caption || "Untitled post").slice(0, 60);

export function B01({ back, go, ctx, params }) {
  const [d, set] = useDraft(ctx); const v = useMyVibes(ctx); const [pick, setPick] = useState(false);
  useEffect(() => {
    const target = params?.target || ctx?.params?.target;
    if (target && (!d.post || String(d.post.id) !== String(target.id))) {
      const normalizedTarget = {
        id: target.id,
        caption: target.title || target.caption || target.content || "Post",
        cover_url: target.media_data || target.cover_url || target.img || "",
        created_at: target.created_at || new Date().toISOString(),
        kind: target.type || target.kind || "post"
      };
      set({ post: normalizedTarget, kind: "post" });
    } else if (!d.post && !target && v.items.length) {
      set({ post: v.items[0], kind: "post" });
    }
  }, [params?.target, ctx?.params?.target, v.items]); // eslint-disable-line
  const post = d.post;
  return (
    <Scr id="B01" title="Boost this post" onBack={back} right={<Step n={1} />}>
      <ZPreviewBanner>{LIVE_NOTE}</ZPreviewBanner>
      {!ctx.user ? <SignIn ctx={ctx} what="your posts" /> : v.status !== "ok" ? <BridgeState read={v} ctx={ctx} what="your posts" />
        : !post ? <Empty icon="photo" title="No posts to boost yet" sub="Publish a public Vibe on Connect first, or look around with a sample (a sample can't be submitted)."><ZBtn kind="sec" full={false} onClick={() => set({ post: SAMPLE_POST })}>Use a sample post</ZBtn></Empty>
        : <ZCard><div className="zsp-post"><span className="zsp-thumb">{post.cover_url ? <img src={post.cover_url} alt="" /> : "[Photo]"}</span>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{postTitle(post)}</b><small className="zsp-muted" style={{ display: "block" }}>{post.sample ? "Sample post" : `Post · ${ago(post.created_at) || "yours"}`}</small></div>
            {v.items.length > 1 && <ZLink onClick={() => setPick(true)}>Change</ZLink>}</div></ZCard>}
      <h2 className="zsp-h2">What should it do?</h2>
      <div className="zsp-goals" role="radiogroup">{Object.entries(GOALS).map(([k, [t, s, ic]]) => <button key={k} type="button" role="radio" aria-checked={d.goal === k} className="zsp-goal" onClick={() => set({ goal: k })}><span className="ic">{ic}</span><b>{t}</b><small>{s}</small><span className="zk-dot" /></button>)}</div>
      <ZNote>Available for creator, seller and professional profiles. Every boost is reviewed by HOWDI before it runs.</ZNote>
      <ZBtn disabled={!post || !d.goal} onClick={() => go("B02")}>Next: audience</ZBtn>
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

export function B02({ back, go, ctx }) {
  const [d, set] = useDraft(ctx); const draftKey = boostDraftScope(ctx);
  const custom = d.mode === "custom";
  return (
    <Scr id="B02" title="Who should see it?" onBack={back} right={<Step n={2} />}>
      <div className="zk-card zk-list" role="radiogroup">{[["auto", "Automatic", "People like your followers"], ["custom", "Custom", "Choose places, ages and interests"]].map(([k, t, s]) =>
        <button key={k} type="button" role="radio" aria-checked={d.mode === k} className="zk-row radio" onClick={() => set({ mode: k })}><span className="zk-rt"><b>{t}</b><small>{s}</small></span><span className="zk-dot" /></button>)}</div>
      {custom && <ZCard>
        <span className="zsp-fl">Locations</span>
        <ZChips multi items={d.locs} value={d.locs} onChange={(k) => set({ locs: toggle(d.locs, k) })} />
        <div className="zk-chips" style={{ marginTop: 8 }}><span className="zk-chips"><AddChip key={draftKey} label="Add place" onAdd={(v) => set({ locs: [...new Set([...d.locs, v])] })} /></span></div>
        <div className="zsp-slide" style={{ marginTop: 12 }}><div className="r"><span>Radius</span><b>{d.radius} km</b></div><input type="range" min="1" max="50" value={d.radius} aria-label="Radius in kilometres" onChange={(e) => set({ radius: +e.target.value })} /></div>
        <div className="zsp-slide"><div className="r"><span>Age range</span><b>{d.ageMin} – {d.ageMax}</b></div>
          <div className="zsp-dual">
            <span className="trk" aria-hidden="true"><i style={{ left: `${((d.ageMin - 13) / 52) * 100}%`, right: `${100 - ((d.ageMax - 13) / 52) * 100}%` }} /></span>
            <input type="range" min="13" max="65" value={d.ageMin} aria-label="Minimum age" onChange={(e) => set({ ageMin: Math.min(+e.target.value, d.ageMax) })} />
            <input type="range" min="13" max="65" value={d.ageMax} aria-label="Maximum age" onChange={(e) => set({ ageMax: Math.max(+e.target.value, d.ageMin) })} />
          </div></div>
        <div className="zsp-slide"><span className="zsp-fl" style={{ marginBottom: 0 }}>Interests</span>
          <ZChips multi items={d.interests} value={d.interests} onChange={(k) => set({ interests: toggle(d.interests, k) })} />
          <div className="zk-chips"><AddChip key={draftKey} label="Add interest" onAdd={(v) => set({ interests: [...new Set([...d.interests, v])] })} /></div></div>
      </ZCard>}
      <ZNote kind="shield">We never target by religion, caste, health or politics.</ZNote>
      <ZNote kind="info">Places and interests are entered by you. No location or interest has been preselected.</ZNote>
      <ZBtn disabled={!d.mode || (custom && d.locs.length === 0)} onClick={() => go("B03")}>Next: budget</ZBtn>
    </Scr>
  );
}

export function B03({ back, go, ctx }) {
  const [d, set] = useDraft(ctx);
  return (
    <Scr id="B03" title="Budget & duration" onBack={back} right={<Step n={3} />}>
      <ZPreviewBanner>Budget and paid delivery are unavailable. This screen previews a review request only.</ZPreviewBanner>
      <h2 className="zsp-h2">Daily budget</h2>
      <ZCard><div className="zsp-budget"><button className="zsp-sq2" aria-label="Decrease budget" disabled>{ZI.minus}</button><div className="c"><b>Price to be announced</b><small>per day</small></div><button className="zsp-sq2" aria-label="Increase budget" disabled>{ZI.plus}</button></div>
        <p className="zsp-muted zsp-center" style={{ marginTop: 10 }}>Budget controls are disabled until an approved price and payment contract exist.</p></ZCard>
      <h2 className="zsp-h2">Requested review duration</h2>
      <ZChips items={[[3, "3 days"], [7, "7 days"], [14, "14 days"]]} value={d.days} onChange={(k) => set({ days: k })} />
      <ZNote>No reach or impression estimate is available. A duration preference does not schedule or launch a promotion.</ZNote>
      <ZCard><div className="zsp-head2"><span style={{ display: "flex", flexDirection: "column" }}><b style={{ fontSize: 16 }}>Duration preference</b><small className="zsp-muted">Included in the moderation request</small></span><b style={{ fontSize: 15 }}>{d.days} days</b></div></ZCard>
      <ZBtn onClick={() => go("B04")}>Next: preview</ZBtn>
    </Scr>
  );
}

export function B04({ back, go, ctx }) {
  const [d] = useDraft(ctx); const nm = userName(ctx.user) || "Your name"; const store = d.kind === "store";
  return (
    <Scr id="B04" title="How it will look" onBack={back} right={<Step n={4} />}>
      <ZPreviewBanner>Creative preview only — this isn't a live sponsored placement or paid promotion.</ZPreviewBanner>
      <ZCard><div className="zsp-feed">
        <div className="zsp-feed"><div className="who"><ZAvatar name={nm} size={40} /><div><b>{store ? `${nm}'s store` : nm}</b><span><span className="zsp-tag">Sponsored · preview</span><small>Placement unavailable</small></span></div></div></div>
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
  const [d, set] = useDraft(ctx); const store = d.kind === "store"; const goal = store ? (d.storeGoal === "visits" ? "Store visits" : d.storeGoal === "followers" ? "Followers" : "Not selected") : (d.goal && GOALS[d.goal] ? GOALS[d.goal][0] : "Not selected");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const aud = d.mode === "auto" ? ["Automatic", "Audience preference for reviewer"] : d.mode === "custom" ? [d.locs.join(", ") || "No place selected", `${d.radius} km · Ages ${d.ageMin}–${d.ageMax} · ${d.interests.length} interests`] : ["Not selected", "Choose an audience before sending for review"];
  const audienceReady = d.mode === "auto" || (d.mode === "custom" && d.locs.length > 0);
  const goalReady = store ? ["visits", "followers"].includes(d.storeGoal) : Boolean(d.goal && GOALS[d.goal]);
  const ok = canSubmitBoost(d) && audienceReady && goalReady;
  const submit = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    if (!ok || busy) return; setBusy(true); setErr(null);
    try { const r = await boostApi(sessionRequests(ctx).api).submit(buildBoostPayload(d, firstName(ctx.user) || userName(ctx.user))); say?.("Sent for review. Nothing was charged."); go("B06", { code: r.request.code }); }
    catch (e) { const x = describeError(e); setErr(x); if (x.kind === "signin") ctx.requireLogin?.(); }
    finally { setBusy(false); }
  };
  return (
    <Scr id="B05" title="Confirm your boost" onBack={back} right={<Step n={5} />}>
      <ZPreview>Review is live — payments are not</ZPreview>
      <ZCard><div className="zk-kv" style={{ gap: 12 }}>
        <div><span>{store ? "Store" : "Post"}</span><b>{store ? `${userName(ctx.user) || "Your"} store` : postTitle(d.post)}</b></div>
        <div><span>Goal</span><b>{goal}</b></div>
        <div><span>Audience</span><b style={{ textAlign: "right" }}>{aud[0]}<small style={{ display: "block", fontWeight: 500, color: "var(--z-muted)" }}>{aud[1]}</small></b></div>
        <div><span>Duration</span><b>{d.days} days</b></div>
        <div><span>Daily budget</span><b>To be announced</b></div>
        <div className="strong"><span>Total</span><b>To be announced</b></div></div></ZCard>
      <ZRow className="zk-card" icon={ZI.card} title="Pay with HPay" sub="Not needed yet — nothing is charged" right={<span style={{ color: "var(--z-cobalt)" }}>Change</span>} onClick={() => say("HPay isn't connected yet")} />
      {!ok && <ZNote kind="info">{!goalReady ? "Choose a goal before sending the review request." : !audienceReady ? "Choose an audience and, for Custom, add at least one place before sending the review request." : store ? "" : "Choose one of your published Vibes to submit. A sample can't be sent."}</ZNote>}
      {err && <ZNote kind="err">{err.kind === "duplicate" ? "You already have an active request for this." : err.message}{err.kind === "duplicate" && err.existing && <> <ZLink onClick={() => go("B06", { code: err.existing })}>See it</ZLink></>}</ZNote>}
      <ZBtn disabled={!ok || busy} onClick={submit}>{busy ? "Sending…" : "Submit for review"}</ZBtn>
      <ZLink onClick={() => go("B07")}>My boosts</ZLink>
    </Scr>
  );
}

export function B06({ back, go, say, ctx, params }) {
  const code = params?.code || "";
  const read = useBridgeRead(ctx, (api) => (code ? boostApi(api).get(code) : Promise.resolve(null)), [code]);
  const [busy, setBusy] = useState(false);
  const resend = async () => { // reopens the wizard prefilled is out of scope: resend the same copy, Admin sees it again
    const r = read.data.request; setBusy(true);
    try { await boostApi(sessionRequests(ctx).api).resubmit(r.code, { name: r.name, headline: r.headline || "", sub: r.sub || "" }); say?.("Sent for review again."); read.reload(); }
    catch (e) { say?.(describeError(e).message); } finally { setBusy(false); }
  };
  const withdraw = async () => {
    const r = read.data.request; setBusy(true);
    try { await boostApi(sessionRequests(ctx).api).withdraw(r.code); say?.("Request withdrawn."); read.reload(); }
    catch (e) { say?.(describeError(e).message); } finally { setBusy(false); }
  };
  return (
    <Scr id="B06" title="Boost status" onBack={back} right={<ZLink onClick={() => go("B07")}>All boosts</ZLink>}>
      {!code ? <Empty icon="trend" title="Pick a boost" sub="Open one of your boosts to see where it is."><ZBtn full={false} onClick={() => go("B07")}>My boosts</ZBtn></Empty>
        : read.status !== "ok" ? <BridgeState read={read} ctx={ctx} what="this boost" />
          : <BoostRequestStatus request={read.data.request} onResubmit={resend} onWithdraw={withdraw} busy={busy} />}
    </Scr>
  );
}

export function B07({ back, go, ctx }) {
  const [, , resetDraft] = useDraft(ctx);
  const [tab, setTab] = useState("review");
  const read = useBridgeRead(ctx, (api) => boostApi(api).list());
  const start = (kind) => { resetDraft(kind === "store" ? { kind: "store", target: { type: "store", public_username: ctx.user?.public_username }, source: "seller" } : {}); if (kind === "store") go("B08"); else go("B01"); };
  const all = read.status === "ok" ? read.data.requests || [] : [];
  const shown = all.filter((r) => boostGroup(r) === tab);
  const EMPTY = { review: "Nothing in review", approved: "Nothing approved yet", finished: "No finished boosts" };
  return (
    <Scr id="B07" title="My boosts" onBack={back}>
      <div className="zsp-seg3" role="tablist">{[["review", "In review"], ["approved", "Approved"], ["finished", "Finished"]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {read.status !== "ok" ? <BridgeState read={read} ctx={ctx} what="your boosts" />
        : shown.length ? <BoostRequestList requests={shown} onOpen={(c) => go("B06", { code: c })} />
          : <Empty icon="trend" title={EMPTY[tab]} sub={tab === "approved" ? "Approved boosts will be listed here. Paid promotion isn't available yet, so none are running." : "Boosts you send for review will be listed here."} />}
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => start("store")}>Boost my store</ZBtn><ZBtn icon={ZI.plus} onClick={() => start("post")}>New boost</ZBtn></div>
    </Scr>
  );
}

export function B08({ back, go, ctx, params = {} }) {
  const [d, set] = useDraft(ctx); const nm = userName(ctx.user) || "Your store";
  const paramKind = params?.kind; const paramTarget = params?.target; const paramSource = params?.source;
  useEffect(() => {
    const isStore = paramKind === "store" || paramTarget?.type === "store" || d.kind === "store";
    if (isStore) {
      const target = paramTarget || d.target || { type: "store", public_username: ctx.user?.public_username };
      const source = paramSource || d.source || "seller";
      set({ kind: "store", target, source });
    }
  }, [paramKind, paramTarget, paramSource, d.kind, d.target, d.source, ctx.user?.public_username]); // eslint-disable-line
  return (
    <Scr id="B08" title="Boost your store" onBack={back}>
      <p style={{ fontSize: 15 }}>Request a review of a proposed store promotion.</p>
      <ZPreviewBanner>{LIVE_NOTE}</ZPreviewBanner>
      <ZCard><div className="zsp-prevphoto" style={{ marginBottom: 12 }}>[Photo — your store]</div>
        <div className="zsp-post"><ZAvatar name={nm} size={44} /><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{nm}</b><div><span className="zsp-tag">Sponsored · preview</span><small className="zsp-muted">Placement unavailable</small></div></div><ZBtn full={false} onClick={() => ctx.openArea?.("shop")}>Visit Shop</ZBtn></div></ZCard>
      <h2 className="zsp-h2">Goal</h2>
      <div className="zsp-goals" role="radiogroup" style={{ gap: 10 }}>{[["visits", "Store visits", "Open your Shop"], ["followers", "Followers", "Grow on Connect"]].map(([k, t, s]) => <button key={k} type="button" role="radio" aria-checked={d.storeGoal === k} className="zsp-goal" style={{ minHeight: 0 }} onClick={() => set({ storeGoal: k })}><b>{t}</b><small>{s}</small><span className="zk-dot" /></button>)}</div>
      <ZNote kind="lock">Placement options and paid delivery are unavailable. A review request does not reserve a place or activate a promotion.</ZNote>
      <ZBtn disabled={!d.storeGoal} onClick={() => go("B02")}>Next: audience</ZBtn>
    </Scr>
  );
}

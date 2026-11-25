// Zen V2 Work — customer side: W01 Home · W02 Describe · W03 Choose · W04 Booked · W05 Quote (preview) · W06 Progress · W07 Done · W08 Issue.
// Real data: services, workers, bookings, saved, booking detail/consent/cancel/confirm/issue/review, booking chat (all /api/v8/works/*).
// Preview-only: W05 quote (no quote API), photo attachments, call-inside-HOWDI, any HPay payment execution (HOLD).
import { useEffect, useRef, useState } from "react";
import { ZSearch, ZChips, ZCard, ZRow, ZList, ZPill, ZBtn, ZLink, ZNote, ZSheet, ZInput, ZArea, ZRadio, ZTimeline, ZPhoto, ZKeyVal, ZCheck, ZPreview, ZPreviewBanner, ZSeg, ZSection, useDirtyGuard } from "../ZenKit.jsx";
import { API, Scr, useLoad, useNow, useBook, NeedBooking, Skeleton, ErrorCard, EmptyCard, SignIn, ChatSheet, LateNote, Av, ZI, when, hhmm, rupee, wname, first, errMsg, fetchBooking, postBooking, screenForBooking, STATE_TEXT } from "./work-shared.jsx";
import { RequestSheet } from "./ZenWorkRequest.jsx";
import * as B from "./bookLogic.mjs";
import { loadDraft, purgeAllWorkDrafts } from "./bookDraft.mjs";
import { LocationPicker, MOCK_AREA_PICKER } from "./LocationPicker.jsx";

const CATS = [["Plumber", ZI.tool], ["Electrician", ZI.bolt], ["Painter", ZI.edit], ["Mason", ZI.home], ["Carpenter", ZI.tool], ["Cleaning", ZI.spark], ["Tent & catering", ZI.store], ["Equipment", ZI.briefcase], ["Farm labour", ZI.users], ["Tractor & machinery", ZI.tool]];

// ------------------------------------------------------------------------------------------------------------------------------------ W01
export function W01({ go, ctx, say }) {
  const [tab, setTab] = useState("bookings"); const [q, setQ] = useState("");
  const me = useLoad(() => ctx.api(`${API}/worker/me`), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const done = useLoad(() => ctx.api(`${API}/bookings?tab=completed`).then((j) => j.items || []), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const upcoming = useLoad(() => ctx.api(`${API}/bookings?tab=upcoming`).then((j) => j.items || []), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const saved = useLoad(() => ctx.api(`${API}/saved`).then((j) => j.items || []), [ctx.user?.id, tab], { enabled: Boolean(ctx.user) && tab === "saved" });
  const isWorker = Boolean(me.data?.worker);
  const last = (done.data || []).find((b) => b.worker);
  const row = (b) => <ZRow key={b.public_key} avatar={<Av w={b.worker} size={40} />} title={`${b.service} · ${wname(b.worker)}`} sub={`${when(b.starts_at)} · ${rupee(b.amount)}`} right={<ZPill kind={b.state === "closed" ? "ok" : undefined}>{STATE_TEXT[b.state] || b.state}</ZPill>} onClick={() => go(screenForBooking(b), { code: b.public_key })} chev />;
  return (
    <Scr id="W01" kicker="WORK" title="Get it done, safely">
      <ZSearch value={q} onChange={setQ} placeholder="What do you need done?" onSubmit={(v) => go("W02", { q: String(v || "").trim() })} />
      <div className="zw-cats">{CATS.map(([n, ic]) => <button key={n} type="button" className="zw-cat" onClick={() => go("W02", { svcName: n })}><i>{ic}</i>{n}</button>)}</div>
      <ZChips items={[["bookings", "My bookings"], ["saved", "Saved"]]} value={tab} onChange={setTab} />
      {!ctx.user ? <SignIn ctx={ctx} what="Sign in to see your bookings and saved workers." /> : tab === "bookings" ? (<>
        {(done.status === "loading" || upcoming.status === "loading") && <Skeleton h={80} />}
        {(done.status === "error" || upcoming.status === "error") && <ErrorCard title="Bookings didn't load" message={done.error || upcoming.error} onRetry={() => { done.reload(); upcoming.reload(); }} />}
        {last && <ZCard><div className="zw-row2"><div className="rowf" style={{ minWidth: 0 }}><Av w={last.worker} size={44} /><div className="zk-rt"><b>Book again — {first(wname(last.worker))}</b><small>{last.service}{last.worker.rating ? ` · Verified ID · ${Number(last.worker.rating).toFixed(1)}` : " · Verified ID"}</small></div></div><button type="button" className="zw-mini" onClick={() => go("W02", { svcName: last.service })}>Book</button></div></ZCard>}
        {upcoming.status === "ready" && (upcoming.data.length ? <ZList>{upcoming.data.map(row)}</ZList> : !last && <EmptyCard title="No bookings yet" action="Describe a job" onAction={() => go("W02", {})}>Pick a service above or describe the job. Verified workers near you will show up.</EmptyCard>)}
      </>) : (<>
        {saved.status === "loading" && <Skeleton h={80} />}
        {saved.status === "error" && <ErrorCard title="Saved workers didn't load" message={saved.error} onRetry={saved.reload} />}
        {saved.status === "ready" && (saved.data.length ? <ZList>{saved.data.map((w) => <ZRow key={w.ref} avatar={<Av w={w} size={40} />} title={wname(w)} sub={`${w.service || "Worker"}${w.rating ? ` · ${Number(w.rating).toFixed(1)}` : ""}`} onClick={() => go("W03", { svcName: w.service, pick: w.ref })} chev />)}</ZList> : <EmptyCard title="No saved workers" action="Find a worker" onAction={() => go("W02", {})}>Save a worker from their profile to find them quickly.</EmptyCard>)}
      </>)}
      {me.status !== "loading" && <ZList><ZRow tile icon={ZI.shield} title={isWorker ? "Worker desk" : "Become a worker"} sub={isWorker ? "Offers, hours and earnings" : "Verified ID · set your own hours"} chev onClick={() => go(isWorker ? "W10" : "W09")} /></ZList>}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W02
export const WORK_TASK_PRESETS = {
  "Plumber": ["Leaking tap or pipe", "Blocked drain / sink", "Toilet flush repair", "Geyser pipe connection", "Water tank overflow"],
  "Electrician": ["Fan or light repair", "Switchboard / socket fix", "MCB tripped or fuse", "Wiring short check", "Inverter connection"],
  "Painter": ["Touch-up & patch work", "One room full painting", "Dampness & waterproofing", "Door & window varnish"],
  "Mason": ["Tile crack / repair", "Wall plaster repair", "Floor water slope fix", "Brickwork masonry"],
  "Carpenter": ["Door latch or lock fix", "Hinge / drawer alignment", "Custom shelf assembly", "Furniture repair"],
  "Cleaning": ["Full home deep clean", "Kitchen degreasing", "Bathroom cleaning", "Sofa / upholstery clean"],
  "Tent & catering": ["Shamiana / canopy setup", "Chairs & tables supply", "Catering utensil setup", "Lighting & sound stage"],
  "Equipment": ["Drill / tool rental", "Generator supply", "Ladder / scaffolding", "Submersible pump set"],
  "Farm labour": ["Field weeding & clearing", "Crop harvesting / picking", "Fertilizer / spray work", "Sowing & nursery prep"],
  "Tractor & machinery": ["Rotavator ploughing", "Cultivator soil prep", "Field leveling & bunding", "Threshing / haulage"],
};

const WHEN = [["now", "Now"], ["evening", "Today evening"], ["morning", "Tomorrow morning"]];
export function W02({ go, back, replace, say, params = {} }) {
  const initialArea = params.area || params.location_text || params.location || "";
  const [summary, setSummary] = useState(params.summary || params.q || ""); const [area, setArea] = useState(initialArea);
  const [whenK, setWhen] = useState(params.when || "morning"); const [price, setPrice] = useState(params.price || "fixed"); const [sheet, setSheet] = useState(false); const [draft, setDraft] = useState(initialArea);

  useEffect(() => {
    const loc = params.area || params.location_text || params.location || "";
    if (loc && !area) {
      setArea(loc);
      setDraft(loc);
    }
  }, [params.area, params.location_text, params.location]); // eslint-disable-line react-hooks/exhaustive-deps

  const svcName = params.svcName || "Plumber";
  const presets = WORK_TASK_PRESETS[svcName] || ["General repair", "Inspection & quote", "Installation work", "Emergency fix"];

  const togglePreset = (preset) => {
    setSummary((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      if (trimmed.includes(preset)) {
        const parts = trimmed.split(/[,;\n]+/).map((s) => s.trim()).filter((s) => s && s !== preset);
        return parts.join("; ");
      }
      return `${trimmed}; ${preset}`.slice(0, 600);
    });
  };

  // R3-B R8: unsaved description/area count as dirty; going forward stores them in this screen's stack entry so Back restores them.
  useDirtyGuard(summary.trim() !== String(params.summary || params.q || "").trim() || area !== (initialArea || params.area || ""));
  return (
    <Scr id="W02" title="Describe the job" onBack={back} right={<ZPill>{params.svcName || "Plumber"}</ZPill>}>{/* A1 W02: the proof always shows a category chip; "Plumber" is the default when none was picked */}
      <ZCard><div className="zw" style={{ gap: 10 }}>
        <label className="zk-fl" htmlFor="zw-prob">What's the problem?</label>
        <ZArea id="zw-prob" rows={3} maxLength={600} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Kitchen tap is leaking at the base" />
        <div className="zw-presets" style={{ marginTop: 2 }}>
          <small style={{ display: "block", color: "var(--z-muted)", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
            QUICK PRESETS · {svcName.toUpperCase()}
          </small>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {presets.map((preset) => {
              const selected = summary.includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  className={`zk-chip${selected ? " on" : ""}`}
                  style={{ fontSize: 12, padding: "4px 10px", borderRadius: 999 }}
                  onClick={() => togglePreset(preset)}
                >
                  {selected ? "✓ " : "+ "}{preset}
                </button>
              );
            })}
          </div>
        </div>
        <div className="zw-photos"><button type="button" className="zw-add" aria-label="Add photo" onClick={() => say("Preview — photo attachments aren't connected yet")}>{ZI.plus}</button></div>
      </div></ZCard>
      <ZCard><div className="zw-row2"><div className="rowf" style={{ minWidth: 0 }}><span className="zk-ric tile">{ZI.pin}</span><div className="zk-rt"><b>{area ? "Your area" : "Add your area"}</b><small>{area || "So we show workers who serve you"}</small></div></div><button type="button" className="zw-mini" onClick={() => { setDraft(area); setSheet(true); }}>{area ? "Change" : "Add"}</button></div></ZCard>
      <h2 className="zw-h">When</h2><ZChips items={WHEN} value={whenK} onChange={setWhen} />
      <h2 className="zw-h">How to price</h2><ZChips items={[["fixed", "Fixed price"], ["hourly", "Hourly"]]} value={price} onChange={setPrice} />
      <small style={{ color: "var(--z-muted)", fontSize: 12.5, marginTop: -6 }}>You always see a quote before any work starts.</small>
      <ZBtn disabled={summary.trim().length < 3} onClick={() => { replace("W02", { ...params, summary: summary.trim(), area, when: whenK, price }); go("W03", { svcName: params.svcName, q: params.svcName ? "" : summary.trim(), summary: summary.trim(), when: whenK, price, area }); }}>See workers</ZBtn>
      {summary.trim().length < 3 && <small style={{ color: "var(--z-muted)", fontSize: 12.5, textAlign: "center" }}>Describe the job in a few words to continue.</small>}
      {sheet && <ZSheet title="Your area" sub="Only the area is used to find workers. Your address is shared later, with your consent." onClose={() => setSheet(false)}><ZInput value={draft} maxLength={80} autoFocus placeholder="e.g. Nayeem Nagar, Hanamkonda" onChange={(e) => setDraft(e.target.value)} /><ZBtn onClick={() => { setArea(draft.trim()); setSheet(false); }}>Save area</ZBtn>{MOCK_AREA_PICKER && <LocationPicker initialArea={draft} onResolve={(r) => { setArea(r.areaText); setSheet(false); }} />}</ZSheet>}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W03
// Choose a worker, then "Book {name}" opens the request sheet (ZenWorkRequest.jsx) which creates the booking (POST /api/v8/works/bookings)
// and goes to W04. `params.ref` (or the older alias `params.pick`) = a worker ref/@handle from search or a deep link: that worker is loaded
// from the single-worker endpoint and preselected even when the service filter would not list them.
export function W03({ go, back, ctx, params }) {
  const preRef = params.ref || params.pick || "";
  const [sel, setSel] = useState(preRef); const [sheet, setSheet] = useState(false); const now = useNow(60000);
  const L = useLoad(async () => {
    const sv = await ctx.api(`${API}/services`).then((j) => j.items || []).catch(() => []);
    const term = B.searchTerm(params.svcName) || B.searchTerm(params.q); const code = B.serviceCodeFor(sv, term); // a problem description is never sent as a search
    return ctx.api(`${API}/workers?sort=rating${code ? `&service=${encodeURIComponent(code)}` : term ? `&q=${encodeURIComponent(term)}` : ""}`).then((j) => j.items || []);
  }, [params.svcName, params.q]);
  const P = useLoad(() => ctx.api(`${API}/workers/${encodeURIComponent(preRef)}`).then((j) => j.worker), [preRef], { enabled: Boolean(preRef) });
  const list = L.data || []; const pinned = P.data && !list.some((w) => w.ref === P.data.ref) ? P.data : null;
  const items = (pinned ? [pinned, ...list] : list).filter((w) => !w.is_me);
  const want = P.data && sel === preRef ? P.data.ref : sel;
  // An unavailable target must not silently become a different worker.
  const cur = want ? items.find((w) => w.ref === want) ?? null : items[0] ?? null;
  const refs = items.slice(0, 6).map((w) => w.ref);
  const S = useLoad(async () => { const out = {}; await Promise.all(refs.map(async (r) => { out[r] = await ctx.api(`${API}/workers/${encodeURIComponent(r)}/slots?days=7`).catch(() => null); })); return out; }, [refs.join("|")], { enabled: refs.length > 0 && L.status === "ready" });
  const nextLine = (w) => {
    if (!refs.includes(w.ref)) return "Check availability";
    if (S.status !== "ready" && S.status !== "error") return "Checking open times…";
    const r = S.data?.[w.ref]; if (!r) return "Check availability";
    const p = B.pickSlots(r, params.when, now); return p.chosen ? `${p.exact ? "Next slot" : "Next open"}: ${B.slotInline(p.chosen.ms, now)}` : "No open times this week";
  };
  const loading = L.status === "loading" || P.status === "loading";
  // WRK-DRAFT-001: after sign-in, reopen the sheet with the request the guest had prepared (draft lives in sessionStorage; see bookDraft.mjs)
  const resumed = useRef(false);
  const userId = ctx.user ? (ctx.user.public_username || ctx.user.id || "") : "";
  const prevUser = useRef(userId);
  useEffect(() => {
    if (prevUser.current !== userId) {
      if (prevUser.current) {
        purgeAllWorkDrafts();
      }
      setSheet(false);
      resumed.current = false;
      prevUser.current = userId;
    }
    if (resumed.current || !ctx.user || loading || !cur || sheet) return;
    const d = loadDraft(undefined, userId); if (!d) return; resumed.current = true;
    const w = items.find((x) => x.ref === d.ref); if (!w) return;
    setSel(w.ref); setSheet(true);
  }, [userId, loading, cur?.ref, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const wl = B.WHEN_LABEL[params.when]; const near = B.lastSegment(params.area); const svc = params.svcName || B.searchTerm(params.q) || "Any service";
  return (
    <Scr id="W03" title="Choose a worker" onBack={back} sub={[svc[0].toUpperCase() + svc.slice(1), wl, near ? `near ${near}` : ""].filter(Boolean).join(" · ")}>
      {loading && <><Skeleton h={96} /><Skeleton h={96} /></>}
      {L.status === "error" && <ErrorCard title="Workers didn't load" message={L.error} onRetry={() => { L.reload(); P.reload?.(); }} />}
      {P.status === "error" && L.status !== "error" && <ZNote kind="info">{P.code === 404 ? "That worker isn't available any more. Here are other verified workers." : `Couldn't load that worker — ${P.error}`}</ZNote>}
      {P.data?.is_me && <ZNote kind="info">That's your own worker profile — you can't book yourself. Choose someone else.</ZNote>}
      {!loading && L.status === "ready" && !items.length && <EmptyCard title="No verified workers yet" action="Change the job" onAction={back}>No verified worker matches this service right now. Verified workers appear here once HOWDI approves them.</EmptyCard>}
      {!loading && items.map((w) => { const on = cur?.ref === w.ref; const meta = [w.rating ? Number(w.rating).toFixed(1) : "New", w.experience_years ? `${w.experience_years} yrs` : `${w.jobs ?? 0} jobs`, Array.isArray(w.languages) && w.languages.length ? w.languages.join(", ") : ""].filter(Boolean).join(" · ");
        return <button key={w.ref} type="button" className={`zw-wk${on ? " on" : ""}`} aria-pressed={on} onClick={() => { setSheet(false); setSel(w.ref); }}>
          <Av w={w} size={44} /><span className="m"><b>{wname(w)} <ZPill>{ZI.shield}Verified ID</ZPill></b><small>{meta}</small><small>{nextLine(w)}</small></span>
          <span className="p">{w.price_from != null ? <><b>{rupee(w.price_from)}</b><small>Fixed visit</small></> : <small>No price set</small>}{on && <span className="zw-tick">{ZI.check}</span>}</span></button>; })}
      {!loading && items.length > 0 && <small className="zw-fine l">Visit fee is counted in the final bill. Numbers stay hidden — you talk in HOWDI.</small>}
      {!loading && items.length > 0 && params.price === "hourly" && <ZNote kind="info">Hourly pricing isn't available yet — these workers charge a fixed price per visit.</ZNote>}
      {!loading && items.length > 0 && !cur && <ZNote>Choose a worker to continue.</ZNote>}
      {!loading && cur && <ZBtn onClick={() => setSheet(true)}>Book {first(wname(cur))}</ZBtn>}
      {cur && cur.price_from == null && <small className="zw-fine">{first(wname(cur))} hasn't set a price yet, so they can't be booked.</small>}
      {sheet && cur && <RequestSheet key={userId || "guest"} ctx={ctx} worker={cur} summary={params.summary} whenKey={params.when} area={params.area} svcName={params.svcName} now={now} onClose={() => setSheet(false)} onSlotsChanged={() => S.reload(true)} onDone={(code) => { setSheet(false); go("W04", { code }); }} />}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W04
export function W04({ go, back, home, ctx, say, params }) {
  const code = params.code; const L = useBook(ctx, code, 6000); const now = useNow(60000);
  const [chat, setChat] = useState(false); const [fields, setFields] = useState(["address"]); const [busy, setBusy] = useState(false); const [resched, setResched] = useState(Boolean(params.reschedule)); // R09 "Reschedule instead" lands here with the sheet open
  const act = async (sub, body, msg) => { setBusy(true); try { await postBooking(ctx, code, sub, body); say(msg); await L.reload(true); } catch (e) { say(errMsg(e)); } setBusy(false); };
  return <NeedBooking id="W04" title="Booking confirmed" go={go} back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const nm = first(wname(b.worker)); const pin = b.job_pin?.pin; const ended = ["declined", "expired", "cancelled"].includes(b.state);
    const title = b.state === "requested" ? "Request sent" : b.state === "accepted" ? "Worker accepted" : ended ? STATE_TEXT[b.state] : "Booking confirmed";
    return (
      <Scr id="W04" title={title} onBack={back}>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <div className="zw-row2"><div className="rowf" style={{ minWidth: 0 }}><Av w={b.worker} size={44} /><div className="zk-rt"><b>{nm} · {b.service}</b><small>{B.slotLabel(Date.parse(b.starts_at), now)}</small></div></div>
            <div className="rowf"><button type="button" className="zw-rmini" aria-label="Chat" onClick={() => (b.chat_open ? setChat(true) : say("Chat opens once the booking is confirmed"))}>{ZI.msg}</button><button type="button" className="zw-rmini" aria-label="Call" onClick={() => say("Preview — calls inside HOWDI aren't connected yet")}>{ZI.phone}</button></div></div>
          <small style={{ color: "var(--z-muted)", fontSize: 12.5, borderTop: "1px solid var(--z-line)", paddingTop: 10 }}>Number hidden — calls and chat stay inside HOWDI.</small>
        </div></ZCard>
        <LateNote b={b} go={go} code={code} />
        {(() => { const rn = B.rescheduleNote(b.reschedule, nm, now); return rn ? <ZNote kind={rn.kind === "ok" ? "info" : rn.kind} data-testid="W04-resched-note">{rn.text}</ZNote> : null; })()}
        {b.state === "requested" && <ZNote kind="info">Waiting for {nm} to reply. They see the service, area, time and price — not your address or phone.</ZNote>}
        {ended && <ZNote kind="err">{b.state === "declined" ? `${nm} declined: ${b.decline_reason || "not available"}.` : b.cancel_reason || "This booking ended."}{b.payment?.state === "refunded" ? " Your payment was refunded." : ""}</ZNote>}
        {b.state === "accepted" && <ZCard><div className="zw" style={{ gap: 10 }}><b>Choose what to share with {nm}</b><small style={{ color: "var(--z-muted)" }}>Nothing private is shared until you confirm. {nm} only gets what you tick, for this booking only.</small>
          {(b.consent_fields || []).map((cf) => { const val = b.my_details?.[{ address: "location", phone: "contact" }[cf.key] || cf.key]; return <ZCheck key={cf.key} disabled={cf.required || !val} checked={fields.includes(cf.key)} onChange={(on) => setFields((x) => (on ? [...x, cf.key] : x.filter((y) => y !== cf.key)))}>{cf.label}{val ? ` — ${val}` : " — not added"}{cf.required ? " (needed for a home visit)" : ""}</ZCheck>; })}
          <ZBtn disabled={busy} onClick={() => act("consent", { fields }, "Booking confirmed")}>Share &amp; confirm booking</ZBtn></div></ZCard>}
        {!ended && b.state !== "requested" && b.state !== "accepted" && <div className="zw-pin"><small className="k">YOUR JOB PIN</small>
          <div className="d" aria-label={pin ? `Job PIN ${pin.split("").join(" ")}` : "Job PIN not shown yet"}>{(pin || "••••").split("").map((c, i) => <span key={i}>{c}</span>)}</div>
          <p>{pin ? `Share it only when ${nm} is at your door.` : `Your PIN appears here when ${nm} arrives. Share it only at your door.`}</p></div>}
        {!ended && <ZList className="zw-steps3"><ZRow tile={false} icon={<span className="zw-num">1</span>} title="Quote before work" onClick={() => go("W05", { code })} /><ZRow tile={false} icon={<span className="zw-num">2</span>} title="PIN to start" /><ZRow tile={false} icon={<span className="zw-num">3</span>} title="Pay after you confirm" /></ZList>}
        <ZBtn onClick={() => go("W06", { code })}>View booking</ZBtn>
        {!ended && <div className="zw-acts">{(b.actions || []).includes("reschedule") && <ZLink onClick={() => setResched(true)}>Reschedule</ZLink>}{(b.actions || []).includes("cancel_reschedule") && <ZLink disabled={busy} onClick={() => act("reschedule/cancel", {}, "Request withdrawn")}>Withdraw reschedule request</ZLink>}{(b.actions || []).includes("cancel") && <ZLink className="zw-danger" onClick={() => go("R09", { code })}>Cancel booking</ZLink>}</div>}
        {chat && <ChatSheet ctx={ctx} code={code} onClose={() => setChat(false)} />}
        {resched && (b.actions || []).includes("reschedule") && <RescheduleSheet ctx={ctx} code={code} booking={b} now={now} onClose={() => setResched(false)} onDone={async (m) => { setResched(false); say(m); await L.reload(true); }} />}
      </Scr>);
  }}</NeedBooking>;
}

// Ask the worker to move a confirmed booking. Only the worker's open slots are offered; nothing changes until they accept.
function RescheduleSheet({ ctx, code, booking, now, onClose, onDone }) {
  const ref = booking.worker?.ref; const S = useLoad(() => ctx.api(`${API}/workers/${encodeURIComponent(ref)}/slots?days=7`), [ref], { enabled: Boolean(ref) });
  const [pick, setPick] = useState(""); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const slots = B.openSlots(S.data, now).filter((x) => x.iso !== new Date(booking.starts_at).toISOString()).slice(0, 12);
  const send = async () => { setBusy(true); setErr(""); try { await postBooking(ctx, code, "reschedule", { starts_at: pick, reason: reason.trim() }); await onDone("Request sent. Your booking time stays the same until the worker accepts."); } catch (e) { setErr(errMsg(e)); if (e?.status === 409) S.reload(true); } setBusy(false); };
  return <ZSheet title="Ask to reschedule" sub="The worker must accept. Until then your booking stays as it is." onClose={onClose}>
    <div data-testid="W04-resched-sheet" className="zw" style={{ gap: 10 }}>
      {S.status === "loading" && <Skeleton h={80} />}
      {S.status === "error" && <ErrorCard title="Times didn't load" message={S.error} onRetry={S.reload} />}
      {S.status === "ready" && !slots.length && <ZNote kind="info">No other open times in the next 7 days.</ZNote>}
      {slots.length > 0 && <ZRadio items={slots.map((x) => [x.iso, B.slotLabel(x.ms, now)])} value={pick} onChange={setPick} />}
      <ZInput value={reason} maxLength={200} placeholder="Reason (optional)" onChange={(e) => setReason(e.target.value)} />
      {err && <ZNote kind="err">{err}</ZNote>}
      <ZBtn disabled={!pick || busy} onClick={send}>Send request</ZBtn>
    </div>
  </ZSheet>;
}

// ------------------------------------------------------------------------------------------------------------------------------------ W05 (preview)
export function W05({ back, say, ctx, params }) {
  const [chat, setChat] = useState(false); const lines = [["Tap cartridge", 220], ["Labour", 200]]; const visit = 149; const total = lines.reduce((s, l) => s + l[1], visit);
  return (
    <Scr id="W05" title="Quote to approve" sub="Sample quote · quotes from workers aren't live yet" onBack={back} right={<ZPreview />}>{/* NO quote API yet: sample lines, labelled Preview */}
      <ZPreviewBanner>Preview — workers can't send quotes in the app yet. This is a sample so you can see how a quote will look. Nothing is approved or charged.</ZPreviewBanner>
      <ZPhoto label="Photo — worn tap cartridge" ratio="16/7" />
      <ZCard><div className="zw" style={{ gap: 0 }}><ZKeyVal rows={[...lines.map(([k, v]) => [k, rupee(v)]), ["Visit fee (incl.)", rupee(visit)], ["Total", rupee(total), true]]} /></div></ZCard>
      <ZNote kind="shield" icon={ZI.shield}>Work starts only after you approve.</ZNote>
      <ZBtn onClick={() => say("Preview — quotes aren't connected yet. Nothing was approved.")}>Approve quote</ZBtn>
      <ZBtn kind="sec" onClick={() => (params.code && ctx.user ? setChat(true) : say("Preview — open a real booking to chat with the worker"))}>Ask a question</ZBtn>
      {chat && <ChatSheet ctx={ctx} code={params.code} onClose={() => setChat(false)} />}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W06
const ORDER = ["requested", "accepted", "confirmed", "en_route", "arrived", "in_progress", "completed", "closed"];
export function W06({ go, back, ctx, say, params }) {
  const code = params.code; const L = useBook(ctx, code, 6000);
  const msgs = useLoad(() => ctx.api(`${API}/bookings/${code}/messages`).then((j) => j.items || []), [code], { enabled: Boolean(code && ctx.user && L.data?.chat_open), poll: 8000 });
  return <NeedBooking id="W06" title="Job in progress" go={go} back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const i = ORDER.indexOf(b.state); const ev = (k) => (b.timeline || []).find((e) => String(e.event || "").toLowerCase().includes(k));
    const t = (k, ok) => { const e = ev(k); return e ? hhmm(e.at) : ok ? "" : "—"; };
    const pre = i < ORDER.indexOf("arrived");
    const items = [...(pre ? [{ title: "Booked", done: i >= 2, time: t("confirm", i >= 2) }, { title: "On the way", done: i >= 3, now: i === 2, time: i === 2 ? "Now" : t("en_route", i >= 3) }] : []),
      { title: "Arrived", done: i >= 4, now: i === 3, time: t("arrived", i >= 4) }, { title: "PIN shared", done: i >= 5, now: i === 4, time: i === 4 ? "Now" : t("pin", i >= 5) || t("start", i >= 5) },
      { title: "Working", done: i >= 6, now: i === 5, time: i === 5 ? "Now" : "—" }, { title: "Finishing", done: i >= 7, now: i === 6, time: i === 6 ? "Now" : i >= 7 ? t("confirm", true) : "—" }];
    const lastMsg = [...(msgs.data || [])].reverse().find((m) => !m.mine); const finished = ["completed", "closed"].includes(b.state);
    const title = b.state === "in_progress" ? "Job in progress" : b.state === "disputed" ? "Problem reported" : STATE_TEXT[b.state] || "Booking";
    return (
      <Scr id="W06" title={title} sub={`${first(wname(b.worker))} · ${b.payment?.method === "hpay" ? "Fixed price" : "Price"} ${rupee(b.amount)}${b.started_at ? ` · started ${hhmm(b.started_at)}` : ""}`} onBack={back}>
        {b.state === "disputed" && <ZNote kind="err">HOWDI support will contact you within 24 hours.{b.payment?.method === "hpay" ? " Payment stays held until it's resolved." : ""}</ZNote>}
        <LateNote b={b} go={go} code={code} />
        <ZCard className="zw-tl"><ZTimeline items={items} /></ZCard>
        {/* A1 W06: worker update card (message + photo) per the approved proof. A real chat message shows when one exists;
            while the job is running without one, a sample update is shown and labelled Preview. */}
        {(lastMsg || ["arrived", "in_progress"].includes(b.state)) && <ZCard><div className="rowf" style={{ alignItems: "flex-start" }}><Av w={b.worker} size={40} />
          <div className="zk-rt" style={{ flex: 1, minWidth: 0 }}><b>{first(wname(b.worker))}{lastMsg ? ` · ${hhmm(lastMsg.at)}` : b.started_at ? ` · ${hhmm(b.started_at)}` : ""}{!lastMsg && <> <ZPreview /></>}</b>
            <small style={{ fontSize: 15, color: "var(--z-ink)" }}>{lastMsg ? lastMsg.text : "Found the worn part — new one fitted, testing it now."}</small></div>
          {!lastMsg && <div style={{ width: 64, flex: "none" }}><ZPhoto label="Photo — new part" ratio="1/1" /></div>}</div></ZCard>}
        <ZList><ZRow icon={ZI.alert} title="Something wrong?" sub={b.payment?.method === "hpay" ? "Raise an issue — payment stays held" : "Raise an issue with HOWDI"} chev onClick={() => go("W08", { code })} /></ZList>
        <ZBtn disabled={!finished} onClick={() => go("W07", { code })}>Review finished job</ZBtn>
        {!finished && <small style={{ color: "var(--z-muted)", fontSize: 12.5, textAlign: "center" }}>Available once {first(wname(b.worker))} marks the job as done.</small>}
      </Scr>);
  }}</NeedBooking>;
}

// ------------------------------------------------------------------------------------------------------------------------------------ W07
export function W07({ go, back, home, ctx, say, params }) {
  const code = params.code; const L = useBook(ctx, code, 0); const [rating, setRating] = useState(0); const [busy, setBusy] = useState(false); const [text, setText] = useState("");
  return <NeedBooking id="W07" title="Job complete" go={go} back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const nm = first(wname(b.worker)); const hpay = b.payment?.method === "hpay"; const closed = b.state === "closed"; const waiting = b.state === "completed";
    const review = async () => { if (!rating) return; await postBooking(ctx, code, "review", { rating, text }); };
    const confirm = async () => {
      if (hpay) { say("Preview — payments aren't live yet. Nothing was charged or released."); return; }
      setBusy(true); try { await postBooking(ctx, code, "confirm", {}); if (rating) await review().catch(() => {}); say("Thanks — job closed"); await L.reload(true); } catch (e) { say(errMsg(e)); } setBusy(false);
    };
    const postReview = async () => { setBusy(true); try { await review(); say("Thanks for your review"); await L.reload(true); } catch (e) { say(errMsg(e)); } setBusy(false); };
    const stars = <div className="zw-stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= (closed && b.review ? b.review.rating : rating) ? "on" : ""} disabled={closed && Boolean(b.review)} onClick={() => setRating(n)}>{ZI.star}</button>)}</div>;
    return (
      <Scr id="W07" title="Job complete" onBack={back}>
        {!waiting && !closed && <ZNote kind="info">This job isn't marked done yet. You'll confirm here once {nm} finishes.</ZNote>}
        {/* A1 W07: before/after photo pair per the approved proof — neutral placeholders like the app's other synthetic images. */}
        <div className="zw-two"><ZPhoto label="Photo — before" ratio="4/3" /><ZPhoto label="Photo — after" ratio="4/3" /></div>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <div className="zw-row2"><div className="zk-rt"><b style={{ fontSize: 17 }}>Total</b><small>{nm} · {hpay ? "held in HPay" : "agreed price"}</small></div><b style={{ fontSize: 24, fontWeight: 800 }}>{rupee(b.amount)}</b></div>
          {/* A1 W07: HPay shows as the default option per the approved proof — DISPLAY ONLY. HPay stays HOLD; confirm() still
              follows the booking's real payment method, no payment logic changes. */}
          {/* A6: the payment method is the booking's real one; no sample balance is shown (HPay isn't connected, so no balance exists to show). */}
          <ZRadio className="zw-pay" items={[["hpay", "HPay", hpay ? null : "Not connected yet"], ["after_job", `Pay ${nm} directly after the job`]]} value={hpay ? "hpay" : "after_job"} onChange={() => say("The payment method was chosen when you booked")} />
          {hpay && <ZPreview>Preview — HPay payments not live</ZPreview>}
        </div></ZCard>
        <ZCard><div className="zw" style={{ gap: 12 }}><div className="rowf"><span style={{ color: "var(--z-cobalt)", display: "grid" }}>{ZI.shield}</span><b style={{ fontSize: 14.5 }}>30-day work guarantee included</b></div>
          <div className="zw-row2" style={{ borderTop: "1px solid var(--z-line)", paddingTop: 12 }}><b style={{ fontSize: 15 }}>Rate {nm}</b>{stars}</div></div></ZCard>
        {closed ? <>{b.review?.text && <ZNote kind="info">Your review: {b.review.text}</ZNote>}
          {b.can_review && !b.review && <ZBtn disabled={!rating || busy} onClick={postReview}>Post review</ZBtn>}
          <ZBtn kind={b.can_review && !b.review ? "sec" : "pri"} onClick={home}>Back to Work</ZBtn></>
          : <ZBtn disabled={!waiting || busy} onClick={confirm}>{hpay ? "Confirm job done & pay" : "Confirm job done"}</ZBtn>}
      </Scr>);
  }}</NeedBooking>;
}

// ------------------------------------------------------------------------------------------------------------------------------------ W08
const REASONS = [["not_done", "Not finished"], ["overcharge", "Extra charge"], ["damage", "Damage"], ["safety", "Safety concern"]];
export function W08({ go, back, replace, ctx, say, params, setDirty }) {
  const code = params.code; const L = useBook(ctx, code, 0); const [reason, setReason] = useState("overcharge"); const [details, setDetails] = useState(""); const [busy, setBusy] = useState(false);
  useDirtyGuard(details.trim().length > 0); // R3-B R8
  return <NeedBooking id="W08" title="Raise an issue" go={go} back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const submit = async () => { setBusy(true); try { await postBooking(ctx, code, "issue", { reason, details }); say("Issue raised — HOWDI support will contact you"); setDirty?.(false); back(); } catch (e) { say(errMsg(e)); setBusy(false); } };
    return (
      <Scr id="W08" title="Raise an issue" sub={`${first(wname(b.worker))} · ${b.service} · ${when(b.starts_at)}`} onBack={back}>
        <h2 className="zw-h">What went wrong?</h2><ZChips items={REASONS} value={reason} onChange={setReason} />
        <ZCard><div className="zw" style={{ gap: 10 }}><label className="zk-fl" htmlFor="zw-iss">Tell us what happened</label><ZArea id="zw-iss" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. Asked for ₹100 more than the approved quote" />
          <div className="zw-photos"><button type="button" className="zw-add" aria-label="Add photo" onClick={() => say("Preview — photo attachments aren't connected yet")}>{ZI.plus}</button></div></div></ZCard>
        {/* A1 W08: the proof shows the held-payment banner on every issue — display only, no payment logic. */}
        <ZNote kind="info" icon={ZI.lock}>Payment is held until this is resolved.</ZNote>
        <ZBtn disabled={busy} onClick={submit}>Submit</ZBtn>
      </Scr>);
  }}</NeedBooking>;
}

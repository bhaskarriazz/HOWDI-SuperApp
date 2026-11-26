// Owner: A2 account-activity. Zen V2 — Home module: ACTIVITY, HELP, ORGANISATIONS.
//   G22 Activity & receipts      (frame G22)  GET /api/v8/activity/receipts[/:key]   (backend/zen-activity-v8.cjs, read-only)
//   G23 Help & legal             (frame G23)  GET /api/support/tickets/me · GET /api/v8/legal/documents[/:slug]
//   G24 Personal & organisation  (frame G24)  GET /api/v8/org/spaces (404/501/503 ORG_NOT_READY = no organisations yet) · choice is device-local
//   G25 Activity timeline        (frame G25)  GET /api/v8/activity/timeline
//   ADR1 Addresses               NO APPROVED FRAME — Zen-consistent proposal, founder visual approval pending (legacy /api/addresses*)
//   RW01 Rewards & cashback      NO APPROVED FRAME — Zen-consistent proposal, founder visual approval pending (legacy /api/rewards/wallet/me)
// Nothing here invents data: every row is a record the signed-in person already has; empty data gets an honest empty state.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZField, ZInput, ZKeyVal, ZLink, ZList, ZNote, ZPill, ZProgress, ZRow, ZSection, ZSheet, ZToggle, money, useDirtyGuard } from "../../ZenKit.jsx";
import { Page, Head, Skel, signedIn, lsGet, lsSet, clock } from "../homeShared.jsx";
import { PrivatePdfButton } from "../../PrivatePdfButton.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../../sessionRequest.mjs";
import "./activity.css";

// ---------------------------------------------------------------- shared helpers
const CLOUD_OFF = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18" /><path d="M7.5 7.6A5.5 5.5 0 0 0 7 18h10.5a3.5 3.5 0 0 0 1.6-.4" /><path d="M10 5.3A5.5 5.5 0 0 1 17.5 9a4 4 0 0 1 3.2 3.3" /></svg>;
const rup = (n) => `${Number(n) < 0 ? "−" : ""}${money(Math.abs(Number(n) || 0))}`;
const fmtDay = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; };
const fmtDayTime = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\s(am|pm)$/i, (m) => m.toLowerCase()) : ""; };
const monthKey = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return "0-0"; const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}`; };
const monthLabel = (key) => { const [y, m] = key.split("-").map(Number); if (!y) return "Earlier"; return new Date(y, m, 1).toLocaleDateString("en-IN", y === new Date().getFullYear() ? { month: "long" } : { month: "long", year: "numeric" }); };
const human = (s) => { const t = String(s || "").toLowerCase().replace(/_/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };

// Why a read failed, in the words the screen uses: "offline" (no connection), "slow" (deadline), "error" (anything else).
const failKind = (e) => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  if (e && e.timedOut) return "slow";
  if (e && !e.status && /fetch|network|load failed/i.test(String(e.message))) return "offline";
  return "error";
};

// One GET with loading / ready / failure state; retries by itself when the connection comes back.
function useLoad(load, deps) {
  const [st, setSt] = useState({ status: "loading", data: null, error: null });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load); loadRef.current = load;
  useEffect(() => {
    let live = true;
    setSt((s) => (s.status === "ready" ? s : { status: "loading", data: null, error: null }));
    Promise.resolve().then(() => loadRef.current()).then((data) => live && setSt({ status: "ready", data, error: null }), (error) => live && setSt({ status: failKind(error), data: null, error }));
    return () => { live = false; };
  }, [...deps, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (st.status !== "offline") return undefined;
    const on = () => setTick((n) => n + 1); window.addEventListener("online", on); return () => window.removeEventListener("online", on);
  }, [st.status]);
  return [st, useCallback(() => setTick((n) => n + 1), [])];
}

// A cursor-paged GET (first page replaces, "Show more" appends).
function usePaged(ctx, path, enabled) {
  const [s, setS] = useState({ status: "loading", items: [], next: null, extra: null, more: false, moreFailed: false });
  const gen = useRef(0);
  const run = useCallback(async (cursor) => {
    const my = ++gen.current;
    setS((p) => (cursor ? { ...p, more: true, moreFailed: false } : { status: "loading", items: [], next: null, extra: null, more: false, moreFailed: false }));
    try {
      const d = await ctx.api(`${path}${path.includes("?") ? "&" : "?"}limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (my !== gen.current) return;
      setS((p) => ({ status: "ready", items: cursor ? [...p.items, ...(Array.isArray(d?.items) ? d.items : [])] : (Array.isArray(d?.items) ? d.items : []), next: d?.next_cursor || null, extra: d, more: false, moreFailed: false }));
    } catch (e) {
      if (my !== gen.current) return;
      setS((p) => (cursor ? { ...p, more: false, moreFailed: true } : { status: failKind(e), items: [], next: null, extra: null, more: false, moreFailed: false }));
    }
  }, [ctx, path]);
  useEffect(() => { if (enabled) run(null); }, [run, enabled]);
  useEffect(() => {
    if (!enabled || s.status !== "offline") return undefined;
    const on = () => run(null); window.addEventListener("online", on); return () => window.removeEventListener("online", on);
  }, [s.status, run, enabled]);
  return [s, () => run(null), () => run(s.next)];
}

function Notice({ kind, what, onRetry }) {
  if (kind === "offline") return <ZNote icon={CLOUD_OFF}><span>You're offline. {what} will load when you're back online. <ZLink className="zv-inl" onClick={onRetry}>Try again</ZLink></span></ZNote>;
  return <ZNote kind="err" icon={ZI.alert}><span>{kind === "slow" ? `${what} is taking too long to load.` : `${what} didn't load.`} <ZLink className="zv-inl" onClick={onRetry}>Try again</ZLink></span></ZNote>;
}
function Guest({ ctx, what, icon = ZI.lock }) {
  return <div className="zh-center zv-center"><div className="zh-ico-c">{icon}</div><h2>Sign in to see {what}</h2><p>It only shows what belongs to your HOWDI account.</p><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div>;
}
function SkelRows({ n = 4 }) {
  return <div className="zk-card zk-list" aria-hidden="true">{Array.from({ length: n }, (_, i) => <div key={i} className="zk-row"><Skel w={40} h={40} r={13} /><div style={{ flex: 1, display: "grid", gap: 7 }}><Skel w="62%" h={14} /><Skel w="36%" h={11} /></div><Skel w={46} h={15} /></div>)}</div>;
}

// Where a record lives in the app. Only screens that exist are opened; an unknown record type opens nothing.
const RIDE_ROUTE = { requested: "M03", accepted: "M03", in_trip: "M04", completed: "M05", cancelled: "M06", expired: "M06" };
const workScreen = (state) => (["in_progress", "disputed", "completed_issue"].includes(state) ? "W06" : ["completed", "closed"].includes(state) ? "W07" : "W04");
function openRef(ctx, go, ref) {
  if (!ref) return false;
  if (ref.kind === "order" && ref.id) ctx.openZen("shop", "SH06", { orderId: ref.id });
  else if (ref.kind === "booking" && ref.code) ctx.openZen("work", workScreen(ref.state), { code: ref.code });
  else if (ref.kind === "ride" && ref.code) ctx.openZen("move", RIDE_ROUTE[ref.state] || "M05", { code: ref.code });
  else if (ref.kind === "course") { if (ref.code) ctx.openZen("learn", "L04", { code: ref.code }); else ctx.openZen("learn", "L01"); }
  else if (ref.kind === "role") go("G07");
  else return false;
  return true;
}
const OPEN_LABEL = { order: "Open order", booking: "Open booking", ride: "Open ride", course: "Open course" };
const KIND_ICON = { order: ZI.bag, booking: ZI.tool, ride: ZI.car, course: ZI.book, refund: ZI.wallet, role: ZI.user, login: ZI.shield };
const PILLAR_ICON = { Shop: ZI.bag, Work: ZI.tool, Move: ZI.car, Learn: ZI.book, Account: ZI.user };

// ---------------------------------------------------------------- G22 Activity & receipts
const FILTERS = [["all", "All"], ["orders", "Orders"], ["bookings", "Bookings"], ["rides", "Rides"], ["payments", "Payments"], ["learning", "Learning"], ["documents", "Documents"]];
const EMPTY_COPY = { all: "Orders, bookings, rides and course payments you make show up here.", orders: "When you buy something, the order shows up here.", bookings: "Work bookings you make show up here.", rides: "Rides you take show up here.", payments: "Payments and refunds show up here once money has moved.", learning: "Courses you pay for show up here." };

function DocumentRows({ state, retry, ctx, spaceCode }) {
  if (state.status === "loading") return <div role="status" aria-label="Loading documents"><SkelRows n={2} /></div>;
  if (state.status !== "ready") return <Notice kind={state.status} what="Documents" onRetry={retry} />;
  const rows = state.data.filter(({ scope }) => spaceCode
    ? scope?.type === "ORGANIZATION" && scope.organization_ref === spaceCode
    : scope?.type === "PERSONAL");
  if (!rows.length) return <ZNote>There are no documents to show.</ZNote>;
  return <ZList>{rows.map((doc) => (
    <ZRow key={`${doc.source}:${doc.document_type}:${doc.document_ref}`} icon={ZI.doc}
      title={doc.title} sub={[doc.document_ref, doc.issuer_display, fmtDay(doc.issued_at || doc.recorded_at)].filter(Boolean).join(" · ")}
      right={doc.download?.format === "PDF"
        ? <PrivatePdfButton ctx={ctx} path={doc.download.href} filename={`HOWDI-${doc.document_type}-${doc.document_ref}.pdf`} spaceCode={spaceCode}>Download PDF</PrivatePdfButton>
        : <small>{doc.status === "REVOKED" ? "Revoked" : "PDF unavailable"}</small>}
    />
  ))}</ZList>;
}

async function readDocuments(ctx, spaceCode) {
  const result = await sessionRequests(ctx).api(
    spaceCode ? "/api/v8/org/documents/me" : "/api/global-documents/me",
    { cache: "no-store", headers: spaceCode ? { "X-HOWDI-Space": spaceCode } : {} },
  );
  if ((spaceCode && result?.space !== spaceCode) || !Array.isArray(result?.documents)) {
    throw new Error("Documents are unavailable.");
  }
  return result.documents;
}

function OrganisationDocuments({ ctx, spaceCode }) {
  const [state, retry] = useLoad(() => readDocuments(ctx, spaceCode), [spaceCode]);
  return <DocumentRows state={state} retry={retry} ctx={ctx} spaceCode={spaceCode} />;
}

function DocumentHistory({ ctx }) {
  const [personal, retryPersonal] = useLoad(() => readDocuments(ctx), []);
  const [memberships, retryMemberships] = useLoad(async () => {
    const data = await sessionRequests(ctx).api("/api/v8/org/spaces", { cache: "no-store" });
    if (!Array.isArray(data?.spaces)) throw new Error("Organisation spaces are unavailable.");
    return data.spaces.filter((space) => space?.code && space?.name);
  }, []);
  const [choice, setChoice] = useState("");
  const spaces = memberships.data || [];
  const space = spaces.find((entry) => entry.code === choice);
  return <>
    <ZSection title="Personal documents">
      <DocumentRows state={personal} retry={retryPersonal} ctx={ctx} />
    </ZSection>
    <ZSection title="Organisation documents">
      {memberships.status === "loading" && <div role="status" aria-label="Loading organisation spaces"><SkelRows n={1} /></div>}
      {["error", "slow", "offline"].includes(memberships.status) && <Notice kind={memberships.status} what="Organisation spaces" onRetry={retryMemberships} />}
      {memberships.status === "ready" && !spaces.length && <ZNote>No organisation spaces are available to this account.</ZNote>}
      {spaces.length > 0 && <ZField label="Organisation space">
        <select className="zk-input" value={space?.code || ""} onChange={(event) => setChoice(event.target.value)}>
          <option value="">Choose a space</option>
          {spaces.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
        </select>
      </ZField>}
      {space && <OrganisationDocuments key={space.code} ctx={ctx} spaceCode={space.code} />}
    </ZSection>
  </>;
}

function ReceiptSheet({ item, ctx, go, onClose, say }) {
  const [st, retry] = useLoad(() => ctx.api(`/api/v8/activity/receipts/${encodeURIComponent(item.key)}`), [item.key, ctx]);
  const r = st.data?.receipt;
  const gone = st.status === "error" && st.error?.status === 404;
  const title = item.receipt ? "Receipt" : "Details";
  const rows = r ? [
    r.number && ["Number", r.number],
    ["Date", fmtDayTime(r.placed_at || r.at)],
    ["Status", r.state_label],
    ["Payment", r.payment ? `${r.payment.method} · ${r.payment.status_label}` : null],
    r.payment?.paid_at && ["Paid on", fmtDayTime(r.payment.paid_at)],
    r.payment?.reference && ["Reference", r.payment.reference],
    r.deliver_to && ["Delivery to", r.deliver_to],
    r.route?.from && ["From", r.route.from],
    r.route?.to && ["To", r.route.to],
  ].filter((x) => x && x[1]) : [];
  return (
    <ZSheet title={title} sub={item.title} onClose={onClose}>
      <div data-testid="G22-receipt" className="zv-sheetbody">
        {st.status === "loading" && <div aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: 10 }}><Skel h={16} w="70%" /><Skel h={14} /><Skel h={14} /><Skel h={14} w="80%" /></div>}
        {gone && <ZNote>We couldn't find this record any more.</ZNote>}
        {!gone && ["error", "slow", "offline"].includes(st.status) && <Notice kind={st.status} what="This receipt" onRetry={retry} />}
        {r && <>
          <ZKeyVal rows={rows} />
          {r.lines?.length > 0 && <div className="zv-lines" role="list">{r.lines.map((l, i) => <div className="zv-line" role="listitem" key={i}><span><b>{l.qty > 1 ? `${l.qty} × ` : ""}{l.label}</b>{l.detail && <small>{l.detail}</small>}</span><b>{rup(l.amount)}</b></div>)}</div>}
          <ZKeyVal rows={[...(r.totals || []).map((t) => [t.label, rup(t.amount)]), ["Total", r.total != null ? rup(r.total) : "—", true]]} />
          {r.refunds?.length > 0 && <div className="zv-lines" role="list" aria-label="Refunds">{r.refunds.map((f, i) => <div className="zv-line" role="listitem" key={i}><span><b>Refund · {f.status}</b><small>{fmtDayTime(f.at)}{f.code ? ` · ${f.code}` : ""}</small></span><b>{rup(f.amount)}</b></div>)}</div>}
          {r.payment?.sandbox && <ZNote icon={ZI.info}>This was an HPay test payment. No real money moved.</ZNote>}
          {OPEN_LABEL[item.ref?.kind] && <ZBtn kind="sec" onClick={() => { onClose(); openRef(ctx, go, item.ref); }}>{OPEN_LABEL[item.ref.kind]}</ZBtn>}
          <div className="zv-inactive">
            <ZBtn kind="ghost" icon={ZI.download} aria-disabled="true" onClick={() => say(r.download?.reason || "Receipt files are not available yet.")}>Download receipt</ZBtn>
            <small>{r.download?.reason || "Receipt files are not available yet. This page is your record."}</small>
          </div>
        </>}
      </div>
    </ZSheet>
  );
}

export function G22(props) {
  const initial = FILTERS.some(([key]) => key === props.params?.filter) ? props.params.filter : "all";
  // Keep the navigation choice while the session hydrates. The keyed child
  // still clears every account record, receipt sheet, and Organisation selection.
  const [filter, setFilter] = useState(initial);
  return <ActivityReceipts key={moduleSessionKey(props.ctx)} {...props} filter={filter} setFilter={setFilter} />;
}

function ActivityReceipts({ go, back, ctx, say, filter, setFilter }) {
  const [open, setOpen] = useState(null);
  const signed = signedIn(ctx);
  const user = signed && filter !== "documents";
  const [s, retry, more] = usePaged(ctx, `/api/v8/activity/receipts?filter=${filter}`, user);
  const groups = useMemo(() => { const m = new Map(); for (const it of s.items) { const k = monthKey(it.at); if (!m.has(k)) m.set(k, []); m.get(k).push(it); } return [...m.entries()]; }, [s.items]);
  const stmt = s.extra?.statement;
  return (
    <Page id="G22" bare>
      <Head title="Activity & receipts" onBack={back} />
      <ZChips items={FILTERS} value={filter} onChange={(next) => { setOpen(null); setFilter(next); }} className="zv-chips" />
      {!signed && <Guest ctx={ctx} what="your activity and receipts" icon={ZI.doc} />}
      {signed && filter === "documents" && (moduleSessionReady(ctx)
        ? <DocumentHistory ctx={ctx} />
        : <ZNote>Sign in again to see your documents.</ZNote>)}
      {user && s.status === "loading" && <div role="status" aria-label="Loading your activity"><SkelRows n={5} /></div>}
      {user && ["error", "slow", "offline"].includes(s.status) && <Notice kind={s.status} what="Your activity" onRetry={retry} />}
      {user && s.status === "ready" && s.extra?.partial && <ZNote icon={ZI.info}><span>Some of your activity couldn't be loaded. <ZLink className="zv-inl" onClick={retry}>Try again</ZLink></span></ZNote>}
      {user && s.status === "ready" && !s.items.length && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.doc}</div><h2>{filter === "all" ? "No activity yet" : `No ${FILTERS.find(([k]) => k === filter)[1].toLowerCase()} yet`}</h2><p>{EMPTY_COPY[filter]}</p></div>}
      {user && s.status === "ready" && groups.map(([k, rows], gi) => (
        <ZSection key={k} title={monthLabel(k)} action={gi === 0 ? "HPay history" : undefined} onAction={() => ctx.openAccount("wallet")} className="zv-month">
          <div className="zk-card zk-list">
            {rows.map((it) => (
              <button type="button" key={it.key} className="zk-row zv-rec" onClick={() => setOpen(it)} aria-label={`${it.title}, ${it.pillar}, ${fmtDay(it.at)}${it.amount != null ? `, ${rup(it.amount)}` : ""}, ${it.receipt ? "open receipt" : it.money_label}`}>
                <span className="zk-ric tile">{KIND_ICON[it.kind] || ZI.doc}</span>
                <span className="zk-rt"><b>{it.title}</b><small>{[it.pillar, it.kind === "ride" ? it.sub : null, fmtDay(it.at)].filter(Boolean).join(" · ")}</small></span>
                <span className="zv-amt"><b>{it.amount != null ? rup(it.amount) : "—"}</b>{it.receipt ? <em>Receipt</em> : <i>{it.money_label}</i>}</span>
              </button>
            ))}
          </div>
        </ZSection>
      ))}
      {user && s.status === "ready" && s.next && <ZBtn kind="sec" disabled={s.more} onClick={more}>{s.more ? "Loading…" : "Show more"}</ZBtn>}
      {user && s.status === "ready" && s.moreFailed && <Notice kind="error" what="More activity" onRetry={more} />}
      {user && s.status === "ready" && s.items.length > 0 && (
        <button type="button" className="zk-card zk-row zv-stmt" aria-disabled="true" onClick={() => say(stmt?.reason || "A combined statement is not available yet.")}>
          <span className="zk-ric tile">{ZI.download}</span><span className="zk-rt"><b>Download all as PDF</b><small>Not available yet. Open each receipt above instead.</small></span>
        </button>
      )}
      {open && <ReceiptSheet item={open} ctx={ctx} go={go} say={say} onClose={() => setOpen(null)} />}
    </Page>
  );
}

// ---------------------------------------------------------------- G23 Help & legal
const LEGAL_ROWS = [["terms", "Terms of use"], ["privacy", "Privacy policy"], ["refunds", "Refund & returns policy"], ["payments", "Payments policy", "licensed partners"], ["community", "Community guidelines"], ["scams", "Scam awareness"]];
const TICKET_LABEL = { OPEN: "Open", IN_PROGRESS: "In review", WAITING_CUSTOMER: "Waiting for you", PENDING: "Open", NEW: "Open" };
const isClosedTicket = (t) => /resolved|closed/i.test(String(t?.status || ""));

function LegalSheet({ slug, title, ctx, onClose }) {
  const [st, retry] = useLoad(() => ctx.api(`/api/v8/legal/documents/${slug}`).catch((e) => { if (e?.status === 404) return { unpublished: true }; throw e; }), [slug, ctx]);
  const d = st.data?.document;
  return (
    <ZSheet title={title} sub={d?.updated_at ? `Updated ${fmtDay(d.updated_at)} ${new Date(d.updated_at).getFullYear()}` : undefined} onClose={onClose}>
      <div data-testid="G23-reader" className="zv-sheetbody zv-doc">
        {st.status === "loading" && <div aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: 10 }}><Skel h={16} w="60%" /><Skel h={13} /><Skel h={13} /><Skel h={13} w="85%" /></div>}
        {["error", "slow", "offline"].includes(st.status) && <Notice kind={st.status} what="This document" onRetry={retry} />}
        {st.data?.unpublished && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.doc}</div><h2>Not published yet</h2><p>This document isn't published yet. When it is, you'll read it here.</p></div>}
        {d && d.blocks.map((b, i) => b.type === "h" ? <h3 key={i}>{b.text}</h3> : b.type === "li" ? <p key={i} className="li">{b.text}</p> : <p key={i}>{b.text}</p>)}
      </div>
    </ZSheet>
  );
}
function SafetySheet({ ctx, onClose, onScams }) {
  return (
    <ZSheet title="Safety centre" sub="Get urgent help, report a problem or learn about scams." onClose={onClose}>
      <div data-testid="G23-safety" className="zv-sheetbody">
        <ZList>
          <a className="zk-row zv-tel" href="tel:112"><span className="zk-ric tile">{ZI.phone}</span><span className="zk-rt"><b>In danger? Call 112</b><small>India's emergency number</small></span><span className="zk-rch">{ZI.chev}</span></a>
          <ZRow icon={ZI.flag} title="Report a problem" sub="Tell HOWDI support what happened" chev onClick={() => { onClose(); ctx.openAccount("support"); }} />
          <ZRow icon={ZI.alert} title="Scam awareness" sub="How to spot and avoid common scams" chev onClick={onScams} />
        </ZList>
      </div>
    </ZSheet>
  );
}

export function G23({ back, ctx, params, go }) {
  const user = signedIn(ctx);
  const topic = String(params?.topic || "").toLowerCase();
  const [reader, setReader] = useState(() => (topic === "safety" ? { kind: "safety" } : LEGAL_ROWS.some(([s]) => s === topic) ? { kind: "legal", slug: topic } : null));
  const [tk, retryTk] = useLoad(() => (user ? ctx.api("/api/support/tickets/me") : null), [ctx, user]);
  const [lg] = useLoad(() => ctx.api("/api/v8/legal/documents"), [ctx]);
  const open = useMemo(() => (Array.isArray(tk.data?.tickets) ? tk.data.tickets.filter((t) => !isClosedTicket(t)) : []).sort((a, b) => Date.parse(b.updated_at || b.created_at || 0) - Date.parse(a.updated_at || a.created_at || 0)), [tk.data]);
  const top = open[0];
  const pub = new Map((lg.data?.documents || []).map((d) => [d.slug, d]));
  const officer = lg.data?.grievance_officer;
  const support = () => go?.("G15");
  const rowTitle = reader?.kind === "legal" ? LEGAL_ROWS.find(([s]) => s === reader.slug)?.[1] : "";
  return (
    <Page id="G23" bare>
      <Head title="Help & legal" onBack={back} />
      <div className="zk-card zk-list zv-grp">
        <div className="zv-lab">GET HELP</div>
        {user && tk.status === "loading" && <div className="zk-row" aria-hidden="true"><div style={{ flex: 1, display: "grid", gap: 7 }}><Skel w="55%" h={15} /><Skel w="40%" h={11} /></div><Skel w={70} h={24} r={999} /></div>}
        {user && ["error", "slow", "offline"].includes(tk.status) && <div className="zv-rownote"><Notice kind={tk.status} what="Your open issues" onRetry={retryTk} /></div>}
        {!user && <p className="zv-none">Sign in to see your open issues.</p>}
        {user && tk.status === "ready" && !top && <p className="zv-none">You have no open issues.</p>}
        {top && <button type="button" className="zk-row" onClick={support}><span className="zk-rt"><b>{top.subject || "Support request"}</b><small>{`${open.length > 1 ? `${open.length} open issues` : "Open issue"} · updated ${clock(top.updated_at || top.created_at)}`}</small></span><span className="zv-state">{TICKET_LABEL[String(top.status || "").toUpperCase()] || human(top.status) || "Open"}</span></button>}
        <ZRow title="Chat with support" chev onClick={support} />
        <ZRow title="Safety centre" chev onClick={() => setReader({ kind: "safety" })} />
      </div>
      <div className="zk-card zk-list zv-grp">
        <div className="zv-lab">LEGAL &amp; POLICIES</div>
        {LEGAL_ROWS.map(([slug, title, tag]) => {
          const d = pub.get(slug); const unpublished = d && !d.published;
          return <button type="button" className="zk-row" key={slug} onClick={() => setReader({ kind: "legal", slug })}>
            <span className="zk-rt"><b>{title}{tag && <em className="zv-tag">{tag}</em>}</b></span>
            {unpublished ? <span className="zv-soon">Not published yet</span> : <span className="zk-rch">{ZI.chev}</span>}
          </button>;
        })}
        <div className="zk-row zv-officer"><span className="zk-rt"><b>Grievance officer</b>{officer ? <small>{officer.name} · <a href={`mailto:${officer.email}`}>{officer.email}</a></small> : <small>{lg.status === "loading" ? " " : "Contact details will be published here."}</small>}</span></div>
      </div>
      <p className="zv-foot">HOWDI v8</p>
      {reader?.kind === "safety" && <SafetySheet ctx={ctx} onClose={() => setReader(null)} onScams={() => setReader({ kind: "legal", slug: "scams" })} />}
      {reader?.kind === "legal" && <LegalSheet slug={reader.slug} title={rowTitle} ctx={ctx} onClose={() => setReader(null)} />}
    </Page>
  );
}

// ---------------------------------------------------------------- G24 Personal & organisation
const SPACE_KEY = "howdi.zen.space"; // device-local choice: "personal" or { code, name, role }
const SPACE_ICON = { school: ZI.cap, store: ZI.store, business: ZI.store, shop: ZI.store };
const SPACE_SEES = { school: "Only school notices and fee status", store: "Only orders and store messages", business: "Only orders and business messages", shop: "Only orders and store messages" };
const SPACE_STATUS = { active: "", invited: "Invited", pending: "Pending", suspended: "Paused" };

export function G24({ go, back, ctx, say }) {
  const user = signedIn(ctx);
  const [sp, retry] = useLoad(async () => {
    if (!user) return null;
    try { const d = await ctx.api("/api/v8/org/spaces"); return { spaces: Array.isArray(d?.spaces) ? d.spaces.filter((x) => x && x.code && x.name) : [], none: false }; }
    catch (e) { if (e?.status === 404 || e?.status === 501 || e?.status === 503) return { spaces: [], none: true }; throw e; } // 404/501/503 ORG_NOT_READY = no organisations yet
  }, [ctx, user]);
  const [cur, setCur] = useState(() => lsGet(SPACE_KEY, "personal"));
  const spaces = sp.data?.spaces || [];
  const activeCode = cur && cur !== "personal" ? cur.code : "personal";
  // a remembered space that no longer exists falls back to Personal (never show a stale organisation)
  useEffect(() => { if (sp.status === "ready" && activeCode !== "personal" && !spaces.some((s) => s.code === activeCode)) { setCur("personal"); lsSet(SPACE_KEY, "personal"); } }, [sp.status, spaces, activeCode]);
  const choose = (s) => { const v = s ? { code: s.code, name: s.name, role: s.role } : "personal"; setCur(v); lsSet(SPACE_KEY, v); say(s ? `Showing ${s.name} on this phone.` : "Showing your personal space on this phone."); };
  return (
    <Page id="G24" bare>
      <Head title="Personal & organisation" onBack={back} />
      <div className="zv-two">
        <button type="button" className="zk-card zv-space" aria-pressed={activeCode === "personal"} onClick={() => choose(null)}>
          <ZPill className="zv-pill-on">PERSONAL</ZPill><h2>Personal space<br />(yours only)</h2>
          <ul><li>Profile</li><li>HPay wallet</li><li>Messages</li><li>Saved items</li></ul>
        </button>
        <div className="zk-card zv-space zv-space-org">
          <ZPill className="zv-pill-out">ORGANISATION</ZPill><h2>Organisation spaces<br />(shared by role)</h2>
          <ul><li>Orders you place</li><li>School notices</li><li>Fee status</li><li>Role tasks</li></ul>
        </div>
      </div>
      <ZSection title="Your organisations" action="Spaces" onAction={() => go("G08")} className="zv-orgs">
        {!user && <Guest ctx={ctx} what="your organisations" icon={ZI.users} />}
        {user && sp.status === "loading" && <SkelRows n={2} />}
        {user && ["error", "slow", "offline"].includes(sp.status) && <Notice kind={sp.status} what="Your organisations" onRetry={retry} />}
        {user && sp.status === "ready" && !spaces.length && <ZCard className="zv-orgempty"><p>You're using HOWDI as yourself. Organisations you join or create appear here.</p></ZCard>}
        {user && sp.status === "ready" && spaces.length > 0 && (
          <div className="zk-card zk-list">
            {spaces.map((s) => {
              const on = activeCode === s.code; const status = SPACE_STATUS[String(s.status || "").toLowerCase()] ?? human(s.status);
              return <button type="button" key={s.code} className="zk-row" aria-pressed={on} onClick={() => choose(s)}>
                <span className="zk-ric tile">{SPACE_ICON[String(s.kind || "").toLowerCase()] || ZI.users}</span>
                <span className="zk-rt"><b>{s.name}{s.role ? ` · ${human(s.role)}` : ""}</b><small>{SPACE_SEES[String(s.kind || "").toLowerCase()] || "Only what your role there allows"}</small></span>
                {status && <ZPill>{status}</ZPill>}{on ? <ZPill className="zv-cur">Current</ZPill> : <span className="zk-rch">{ZI.chev}</span>}
              </button>;
            })}
          </div>
        )}
      </ZSection>
      {user && spaces.length > 0 && <ZSection title="Organisation tools" className="zv-orgs"><div className="zk-card zk-list">
        <button type="button" className="zk-row" onClick={() => go("OAD001", activeCode === "personal" ? {} : { space: activeCode })}><span className="zk-ric tile">{ZI.users}</span><span className="zk-rt"><b>Organisation dashboard</b><small>Members, activity and settings</small></span><span className="zk-rch">{ZI.chev}</span></button>
        <button type="button" className="zk-row" onClick={() => go("ORG017", activeCode === "personal" ? {} : { space: activeCode })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>Audit activity</b><small>Who changed what, and when</small></span><span className="zk-rch">{ZI.chev}</span></button>
      </div></ZSection>}
      <ZSection title="More" className="zv-orgs"><div className="zk-card zk-list"><button type="button" className="zk-row" onClick={() => go("CNX00")}><span className="zk-ric tile">{ZI.users}</span><span className="zk-rt"><b>More Connect screens</b><small>Follow management, events, sports, family and more</small></span><span className="zk-rch">{ZI.chev}</span></button></div></ZSection>
      <ZNote kind="shield" className="zv-shield"><span>Organisations never see your wallet, personal messages, saved items or other roles.</span></ZNote>
      {user && spaces.length > 0 && <button type="button" className="zv-leave" aria-disabled="true" onClick={() => say("Leaving an organisation isn't available yet. Ask the organisation's owner to remove you.")}>Leave an organisation</button>}
    </Page>
  );
}

// ---------------------------------------------------------------- G25 Activity timeline
const DAY = 86400e3;
function Tl({ it, ctx, go }) {
  const icon = it.kind === "refund" ? ZI.wallet : (KIND_ICON[it.kind] || PILLAR_ICON[it.pillar] || ZI.doc);
  const act = it.action && it.ref ? it.action : null;
  const run = () => { if (!openRef(ctx, go, it.ref)) go("G22"); };
  return (
    <div className="zk-row zv-tl" data-testid="G25-row">
      <span className="zk-ric tile">{icon}</span>
      <div className="zv-tlb">
        <span className={`zv-bub${it.tone === "action" ? " solid" : ""}`}>{it.title}</span>
        <div className="zv-tls"><span>{it.pillar}{it.detail ? ` · ${it.detail}` : ""}{it.ref && <> <button type="button" className="zv-help" onClick={() => go("G23")}>Help</button></>}</span>
          {act && <button type="button" className="zv-act" onClick={run} aria-label={`${act}: ${it.title}`}>{act}<i>{ZI.chev}</i></button>}</div>
      </div>
    </div>
  );
}

export function G25({ go, back, ctx }) {
  const user = signedIn(ctx);
  const [s, retry, more] = usePaged(ctx, "/api/v8/activity/timeline", user);
  const [showDone, setShowDone] = useState(false);
  const { today, week, earlier, done } = useMemo(() => {
    const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const o = { today: [], week: [], earlier: [], done: [] };
    for (const it of s.items) {
      const t = it.atMs ?? Date.parse(it.at || ""); const age = start - t;
      if (t >= start) (it.tone === "done" ? o.done : o.today).push(it);
      else if (age <= 6 * DAY) (it.tone === "done" ? o.done : o.week).push(it);
      else o.earlier.push(it);
    }
    return o;
  }, [s.items]);
  const doneRows = done.length > 0 && <>
    <button type="button" className="zk-row zv-donebtn" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}><span className="zk-rt"><b>{done.length} done this week</b></span><span className="zk-rch" style={{ transform: showDone ? "rotate(180deg)" : "none" }}>{ZI.down}</span></button>
    {showDone && done.map((it) => <Tl key={it.key} it={it} ctx={ctx} go={go} />)}
  </>;
  const group = (label, rows, foot) => (rows.length > 0 || foot) && <section className="zv-grpwrap" aria-label={label}><h2 className="zv-glab">{label}</h2><div className="zk-card zk-list">{rows.map((it) => <Tl key={it.key} it={it} ctx={ctx} go={go} />)}{foot}</div></section>;
  return (
    <Page id="G25" bare>
      <Head title="My activity timeline" onBack={back} />
      {!user && <Guest ctx={ctx} what="your activity timeline" icon={ZI.clock} />}
      {user && s.status === "loading" && <div role="status" aria-label="Loading your timeline"><SkelRows n={4} /></div>}
      {user && ["error", "slow", "offline"].includes(s.status) && <Notice kind={s.status} what="Your timeline" onRetry={retry} />}
      {user && s.status === "ready" && s.extra?.partial && <ZNote icon={ZI.info}><span>Some of your activity couldn't be loaded. <ZLink className="zv-inl" onClick={retry}>Try again</ZLink></span></ZNote>}
      {user && s.status === "ready" && !s.items.length && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.clock}</div><h2>Nothing here yet</h2><p>When you shop, book, ride or learn, the latest on each shows up here.</p></div>}
      {user && s.status === "ready" && <>
        {group("TODAY", today)}
        {group("THIS WEEK", week, doneRows)}
        {group("EARLIER", earlier)}
        {s.next && <ZBtn kind="sec" disabled={s.more} onClick={more}>{s.more ? "Loading…" : "Show more"}</ZBtn>}
        {s.moreFailed && <Notice kind="error" what="More activity" onRetry={more} />}
      </>}
    </Page>
  );
}

// ---------------------------------------------------------------- ADR1 Addresses — NO APPROVED FRAME (Zen-consistent proposal, founder visual approval pending)
const BLANK = { label: "Home", full_name: "", phone: "", address_line1: "", address_line2: "", landmark: "", city: "", state: "", pincode: "", is_default: false };
const ADDR_TYPES = [["Home", "Home"], ["Work", "Work"], ["Other", "Other"]];
function addrProblem(a) { // the same rules the server applies (validatePostgresAddress)
  if (!a.full_name.trim()) return ["full_name", "Enter the full name."];
  if (a.phone.replace(/\D/g, "").length < 6) return ["phone", "Enter a valid mobile number."];
  if (!a.address_line1.trim()) return ["address_line1", "Enter the house, building or street."];
  if (!a.city.trim()) return ["city", "Enter the city."];
  if (!a.state.trim()) return ["state", "Enter the state."];
  if (a.pincode.replace(/\D/g, "").length < 4) return ["pincode", "Enter a valid pincode."];
  return null;
}
const writeFailure = (e) => (e?.offlineBeforeSend ? "You're offline. Nothing was saved." : e?.sent && !e?.status ? "We couldn't confirm this was saved. Check your addresses before trying again." : e?.message || "That didn't save. Please try again.");

function AddressSheet({ ctx, addr, onClose, onDone, say }) {
  const editing = Boolean(addr);
  const [f, setF] = useState(() => (addr ? { ...BLANK, ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, addr[k] ?? BLANK[k]])), label: ADDR_TYPES.some(([k]) => k === addr.label) ? addr.label : "Other" } : BLANK));
  const [errs, setErrs] = useState({}); const [busy, setBusy] = useState(""); const [fail, setFail] = useState(""); const [sure, setSure] = useState(false);
  const wasDefault = Boolean(addr?.is_default);
  const dirty = JSON.stringify(f) !== JSON.stringify(addr ? { ...BLANK, ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, addr[k] ?? BLANK[k]])), label: ADDR_TYPES.some(([k]) => k === addr.label) ? addr.label : "Other" } : BLANK);
  useDirtyGuard(dirty);
  const refs = useRef({});
  const set = (k) => (e) => { setF((p) => ({ ...p, [k]: e.target.value })); if (errs[k]) setErrs((p) => ({ ...p, [k]: undefined })); };
  const save = async () => {
    const p = addrProblem(f);
    if (p) { setErrs({ [p[0]]: p[1] }); refs.current[p[0]]?.focus(); return; }
    setBusy("save"); setFail("");
    const body = { label: f.label, address_type: f.label.toUpperCase(), full_name: f.full_name.trim(), phone: f.phone.replace(/\D/g, ""), address_line1: f.address_line1.trim(), address_line2: f.address_line2.trim(), landmark: f.landmark.trim(), city: f.city.trim(), state: f.state.trim(), pincode: f.pincode.replace(/\D/g, ""), country: "India", is_default: f.is_default };
    try {
      const d = editing ? await ctx.api(`/api/addresses/${encodeURIComponent(addr.id)}`, { method: "PUT", body }) : await ctx.api("/api/addresses", { method: "POST", body });
      if (d && d.status && d.status !== "success") throw new Error(d.message || "That didn't save.");
      say("Address saved."); onDone();
    } catch (e) { setFail(writeFailure(e)); setBusy(""); }
  };
  const del = async () => {
    setBusy("del"); setFail("");
    try { await ctx.api(`/api/addresses/${encodeURIComponent(addr.id)}`, { method: "DELETE" }); say("Address deleted."); onDone(); }
    catch (e) { if (e?.status === 404) { say("That address was already gone."); onDone(); return; } setFail(writeFailure(e)); setBusy(""); setSure(false); }
  };
  const field = (k, label, props = {}) => (
    <ZField label={label} hint={errs[k]} className={errs[k] ? "zv-bad" : ""}>
      <ZInput ref={(el) => { refs.current[k] = el; }} value={f[k]} onChange={set(k)} aria-invalid={errs[k] ? "true" : undefined} {...props} />
    </ZField>
  );
  return (
    <ZSheet title={editing ? "Edit address" : "Add an address"} sub="Used for Shop deliveries and Move pickups." onClose={onClose}>
      <div data-testid="ADR1-form" className="zv-sheetbody zv-form">
        <ZChips items={ADDR_TYPES} value={f.label} onChange={(v) => setF((p) => ({ ...p, label: v }))} />
        {field("full_name", "Full name", { autoComplete: "name", maxLength: 80 })}
        {field("phone", "Mobile number", { type: "tel", inputMode: "tel", autoComplete: "tel", maxLength: 16 })}
        {field("address_line1", "House, building, street", { autoComplete: "address-line1", maxLength: 160 })}
        {field("address_line2", "Area (optional)", { autoComplete: "address-line2", maxLength: 160 })}
        {field("landmark", "Landmark (optional)", { maxLength: 120 })}
        <div className="zv-two2">{field("city", "City", { autoComplete: "address-level2", maxLength: 60 })}{field("state", "State", { autoComplete: "address-level1", maxLength: 60 })}</div>
        {field("pincode", "Pincode", { inputMode: "numeric", autoComplete: "postal-code", maxLength: 12 })}
        <div className="zk-row zv-defrow"><span className="zk-rt"><b>Make this my default address</b><small>{wasDefault ? "This is already your default." : "Checkout and rides start from it."}</small></span><ZToggle on={f.is_default} onChange={(v) => setF((p) => ({ ...p, is_default: v }))} label="Make this my default address" disabled={wasDefault} /></div>
        {fail && <ZNote kind="err" icon={ZI.alert}>{fail}</ZNote>}
        <ZBtn disabled={Boolean(busy)} onClick={save}>{busy === "save" ? "Saving…" : "Save address"}</ZBtn>
        {editing && !sure && <button type="button" className="zv-del" onClick={() => setSure(true)} disabled={Boolean(busy)}>Delete this address</button>}
        {editing && sure && <div className="zv-sure" role="alert"><span>Delete this address? This can't be undone.</span><div><ZBtn kind="sec" full={false} onClick={() => setSure(false)} disabled={Boolean(busy)}>Keep it</ZBtn><ZBtn kind="danger" full={false} onClick={del} disabled={Boolean(busy)}>{busy === "del" ? "Deleting…" : "Yes, delete"}</ZBtn></div></div>}
      </div>
    </ZSheet>
  );
}

export function ADR1({ back, ctx, say }) {
  const user = signedIn(ctx);
  const [st, reload] = useLoad(() => (user ? ctx.api("/api/addresses/me") : null), [ctx, user]);
  const [sheet, setSheet] = useState(null); // null | "new" | address
  const list = Array.isArray(st.data?.addresses) ? st.data.addresses : [];
  const done = () => { setSheet(null); reload(); };
  return (
    <Page id="ADR1" bare>
      <Head title="Addresses" onBack={back} />
      {!user && <Guest ctx={ctx} what="your addresses" icon={ZI.pin} />}
      {user && st.status === "loading" && <div role="status" aria-label="Loading your addresses"><SkelRows n={2} /></div>}
      {user && ["error", "slow", "offline"].includes(st.status) && <Notice kind={st.status} what="Your addresses" onRetry={reload} />}
      {user && st.status === "ready" && !list.length && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.pin}</div><h2>No saved addresses yet</h2><p>Add one and it's ready the next time you shop or book a ride.</p></div>}
      {user && st.status === "ready" && list.length > 0 && (
        <div className="zk-card zk-list">
          {list.map((a) => (
            <button type="button" key={a.id} className="zk-row" onClick={() => setSheet(a)}>
              <span className="zk-ric tile">{ZI.pin}</span>
              <span className="zk-rt"><b>{a.label || "Address"}{a.is_default && <ZPill className="zv-defpill">Default</ZPill>}</b><small>{[a.full_name, [a.address_line1, a.address_line2].filter(Boolean).join(", "), `${a.city || ""} ${a.pincode || ""}`.trim()].filter(Boolean).join(" · ")}</small></span>
              <span className="zk-rch">{ZI.chev}</span>
            </button>
          ))}
        </div>
      )}
      {user && st.status === "ready" && <ZBtn icon={ZI.plus} onClick={() => setSheet("new")}>Add a new address</ZBtn>}
      {sheet && <AddressSheet ctx={ctx} addr={sheet === "new" ? null : sheet} onClose={() => setSheet(null)} onDone={done} say={say} />}
    </Page>
  );
}

// ---------------------------------------------------------------- RW01 Rewards & cashback — NO APPROVED FRAME (Zen-consistent proposal, founder visual approval pending)
const REDUCES = /redeem|spend|debit|expire|reverse/i;
export function RW01({ back, ctx }) {
  const user = signedIn(ctx);
  const [st, retry] = useLoad(() => (user ? ctx.api("/api/rewards/wallet/me") : null), [ctx, user]);
  const w = st.data?.wallet; const tier = st.data?.tier; const next = st.data?.next_tier; const acts = Array.isArray(st.data?.activity) ? st.data.activity : [];
  const lifetime = Number(w?.lifetime_points) || 0; const avail = Number(w?.available_points) || 0;
  const pct = tier && next ? Math.round(((lifetime - Number(tier.min_lifetime_points)) / Math.max(1, Number(next.min_lifetime_points) - Number(tier.min_lifetime_points))) * 100) : next ? Math.round((lifetime / Math.max(1, Number(next.min_lifetime_points))) * 100) : 100;
  return (
    <Page id="RW01" bare>
      <Head title="Rewards & cashback" onBack={back} />
      {!user && <Guest ctx={ctx} what="your rewards" icon={ZI.award} />}
      {user && st.status === "loading" && <div role="status" aria-label="Loading your rewards" style={{ display: "grid", gap: 12 }}><Skel h={118} r={20} /><SkelRows n={2} /></div>}
      {user && ["error", "slow", "offline"].includes(st.status) && <Notice kind={st.status} what="Your rewards" onRetry={retry} />}
      {user && st.status === "ready" && (st.data?.status !== "success" || !w) && <Notice kind="error" what="Your rewards" onRetry={retry} />}
      {user && st.status === "ready" && w && <>
        <div className="zk-hero zv-rw"><small className="k">REWARD POINTS</small><h2>{avail.toLocaleString("en-IN")}</h2><div className="f"><small>{lifetime.toLocaleString("en-IN")} earned in total</small></div></div>
        {(tier || next) && (
          <ZCard className="zv-tier">
            <ZRow icon={ZI.award} title={tier?.name || "Getting started"} sub={next ? `${Math.max(0, Number(next.min_lifetime_points) - lifetime).toLocaleString("en-IN")} more points to reach ${next.name}` : "You've reached the top tier."} />
            <ZProgress pct={pct} />
          </ZCard>
        )}
        <ZNote icon={ZI.info}>Cashback will appear here once HPay is connected.</ZNote>
        <ZSection title="Recent activity">
          {!acts.length && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.award}</div><h2>No rewards yet</h2><p>Points you earn from orders and activity show up here.</p></div>}
          {acts.length > 0 && <div className="zk-card zk-list">{acts.slice(0, 30).map((a, i) => { const minus = REDUCES.test(String(a.transaction_type || "")); const n = Math.abs(Number(a.points) || 0); return (
            <div className="zk-row" key={a.id ?? i}><span className="zk-ric tile">{minus ? ZI.minus : ZI.plus}</span><span className="zk-rt"><b>{a.description || human(a.transaction_type) || "Reward"}</b><small>{fmtDay(a.created_at)}</small></span><span className={`zv-pts${minus ? " neg" : ""}`}>{minus ? "−" : "+"}{n.toLocaleString("en-IN")}</span></div>); })}</div>}
        </ZSection>
      </>}
    </Page>
  );
}

export const SCREENS = { G22, G23, G24, G25, ADR1, RW01 };

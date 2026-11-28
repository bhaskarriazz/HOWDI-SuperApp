// School screens — shared pieces: which school am I in, the gate every school screen opens with, and the honest labels.
//
// A school screen can be in one of five states, and each one says plainly what is going on:
//   loading · school features not switched on here (503) · signed out · not part of any school · ready (one or several schools)
// School actions use the current Founder-authorized institution tools and the server's membership/permission checks.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZBtn, ZNote, ZChips, ZPreviewBanner } from "../ZenKit.jsx";
import { S, Empty, Loading, ErrBox } from "./shared.jsx";
import { listSchools, school as schoolClient, readSpace, writeSpace } from "./schoolApi.js";

// Neutral institutional context; older routine visual holds are superseded by the current Founder directive.
export const PROPOSAL = "Institution tools — school membership and server permissions apply.";
export const Proposal = () => <ZPreviewBanner>{PROPOSAL}</ZPreviewBanner>;

/**
 * The signed-in person's schools, the chosen one, and a client bound to it.
 * `state`: loading | signedout | unavailable | none | ready
 */
export function useSchool(ctx) {
  // Public Customer auth DTOs intentionally omit the database user id. Use the
  // host's opaque session boundary as the local selection scope instead.
  const viewerKey = typeof ctx.sessionBoundary === "string" && ctx.sessionBoundary
    ? `session:${ctx.sessionBoundary}` : null;
  const [st, setSt] = useState({ scope: null, state: "loading", schools: [], space: null, err: null });
  const [n, setN] = useState(0);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  useEffect(() => {
    let alive = true;
    if (!ctx.user || !viewerKey) { setSt({ scope: viewerKey, state: ctx.user ? "loading" : "signedout", schools: [], space: null, err: null }); return undefined; }
    setSt((s) => s.scope === viewerKey
      ? { ...s, state: "loading", err: null }
      : { scope: viewerKey, state: "loading", schools: [], space: null, err: null });
    listSchools(ctx)
      .then((schools) => {
        if (!alive) return;
        if (!schools.length) { setSt({ scope: viewerKey, state: "none", schools, space: null, err: null }); return; }
        const saved = readSpace(viewerKey);
        const space = schools.some((s) => s.code === saved) ? saved : schools[0].code;
        writeSpace(space, viewerKey);
        setSt({ scope: viewerKey, state: "ready", schools, space, err: null });
      })
      .catch((e) => {
        if (!alive) return;
        // 503 is the honest "not switched on in this environment" answer, not a failure of the screen.
        setSt({ scope: viewerKey, state: e?.status === 503 || e?.code === "ORG_NOT_READY" ? "unavailable" : "error", schools: [], space: null, err: e });
      });
    return () => { alive = false; };
  }, [ctx.user, viewerKey, n]);

  const choose = useCallback((code) => { if (!viewerKey) return; writeSpace(code, viewerKey); setSt((s) => s.scope === viewerKey ? { ...s, space: code } : s); }, [viewerKey]);
  // Never render a previous account's resolved schools during a boundary swap,
  // before React runs the new passive effect.
  const scoped = st.scope === viewerKey ? st : { scope: viewerKey, state: ctx.user ? "loading" : "signedout", schools: [], space: null, err: null };
  const api = useMemo(() => scoped.space ? schoolClient(ctx, scoped.space) : null, [ctx, scoped.space]);
  const current = scoped.schools.find((s) => s.code === scoped.space) || null;
  return { ...scoped, api, current, choose, reload: () => setN((x) => x + 1) };
}

/** One call, with loading / error / empty handled the same way on every school screen. */
export function useAsk(fn, deps, { enabled = true } = {}) {
  const [st, setSt] = useState({ loading: enabled, data: null, err: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!enabled) { setSt({ loading: false, data: null, err: null }); return undefined; }
    setSt((s) => ({ ...s, loading: true, err: null }));
    Promise.resolve().then(fn).then((d) => alive && setSt({ loading: false, data: d, err: null }))
      .catch((e) => alive && setSt({ loading: false, data: null, err: e }));
    return () => { alive = false; };
  }, [...deps, n, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  // When `enabled` turns on, the effect has not run yet on that first render: report loading rather than "no data".
  return { ...st, loading: st.loading || (enabled && st.data === null && st.err === null), reload: () => setN((x) => x + 1) };
}

/** Cursor pages from the selected school's existing student-record API. */
export function useStudentPages(api) {
  const [cursors, setCursors] = useState([null]);
  const cursor = cursors[cursors.length - 1];
  const page = useAsk(async () => ({ ...(await api.students({ cursor })), requestedCursor: cursor }), [api.space, cursor]);
  const ready = !page.loading && page.data?.requestedCursor === cursor;
  return { ...page, loading: page.loading || (!page.err && !ready), pageNumber: cursors.length,
    canPrev: !page.loading && cursors.length > 1, canNext: ready && Boolean(page.data?.next_cursor),
    previous: () => !page.loading && setCursors(c => c.length > 1 ? c.slice(0, -1) : c),
    next: () => ready && page.data?.next_cursor && setCursors(c => c[c.length - 1] === cursor ? [...c, page.data.next_cursor] : c),
  };
}

/** What the server said, in words a person can act on. */
export function reason(e) {
  const code = e?.code;
  if (code === "NOT_ALLOWED") return "Your role in this school doesn’t include this.";
  if (code === "NOT_YOUR_CLASS") return "You’re not the teacher for this class.";
  if (code === "SECOND_PERSON_REQUIRED") return "Someone else has to do this step — results always take two people.";
  if (code === "GUARDIAN_REQUIRED") return "A parent or guardian has to confirm first.";
  if (code === "NOT_A_MEMBER") return "You’re not a member of this school.";
  if (code === "SPACE_REQUIRED") return "Choose a school first.";
  if (e?.status === 503) return "School features aren’t switched on in this environment yet.";
  return e?.message || "Something went wrong. Please try again.";
}

/**
 * The frame every school screen opens with. Children are rendered only in the `ready` state, and are given
 * ({ api, space, current }) so a screen never has to think about the other four states.
 */
export function SchoolGate({ id, title, kicker, sub, right, onBack, back, go, s, ctx, wide, className, proposal, children, foot }) {
  // School workspaces have their own responsive composition. Keep the class on
  // this module boundary so the desktop correction never changes the shared
  // Zen shell, global page frame, or other pillars.
  const schoolClassName = ["zl-school-workspace", className].filter(Boolean).join(" ");
  const page = (body, extra = {}) => (
    <S id={id} title={title} kicker={kicker} sub={sub} right={right} onBack={onBack} wide={wide} className={schoolClassName} foot={foot} {...extra}>
      {proposal ? <Proposal /> : null}
      {body}
    </S>
  );
  if (s.state === "loading") return page(<Loading rows={3} />);
  if (s.state === "signedout") {
    return page(<Empty icon={ZI.lock} title="Sign in to continue" text="Your school, your classes and your children’s records are tied to your HOWDI account."
      action="Sign in" onAction={() => ctx.requireLogin?.()} />);
  }
  if (s.state === "unavailable") {
    return page(<>
      <ZNote kind="info" icon={ZI.info}>School features aren’t switched on in this environment yet. Nothing here is saved or sent.</ZNote>
      <Empty icon={ZI.cap} title="Not connected yet" text="A school has to be set up by HOWDI before these screens have anything to show." />
    </>);
  }
  if (s.state === "error") return page(<ErrBox msg={reason(s.err)} onRetry={s.reload} r={{ key: "serverError" }} />);
  if (s.state === "none") {
    return page(<Empty icon={ZI.cap} title="You’re not part of a school yet"
      text="If your school has given you a one-time code, you can join with it here. Schools are invited by HOWDI — there is nothing to sign up for."
      action="I have a code" onAction={() => (go ? go("SC05") : back?.())} />);
  }
  return page(<>
    {s.schools.length > 1 ? (
      <ZChips items={s.schools.map((x) => [x.code, x.name])} value={s.space} onChange={s.choose} scroll />
    ) : null}
    <Fragment key={`${ctx.sessionBoundary || "guest"}:${ctx.authEpoch ?? ""}:${s.space}`}>{children({ api: s.api, space: s.space, current: s.current })}</Fragment>
  </>);
}

/** A one-time code is shown once and never again — this makes that unmistakable. */
export function OneTimeCode({ code, name, onDone }) {
  const [copied, setCopied] = useState(false);
  return (
    <ZCard className="zl-file" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
      <span className="zk-rt"><b style={{ fontSize: 15 }}>{name ? `Code for ${name}` : "One-time code"}</b>
        <small>Shown once. Hand it over in person or in the app — HOWDI can’t show it again, and no password is ever issued.</small></span>
      <b style={{ fontSize: 22, letterSpacing: ".12em", fontFamily: "ui-monospace, monospace" }}>{code}</b>
      <div className="zl-two2">
        <ZBtn kind="sec" icon={ZI.doc} onClick={() => { try { navigator.clipboard?.writeText(code); setCopied(true); } catch { setCopied(false); } }}>
          {copied ? "Copied" : "Copy"}
        </ZBtn>
        {onDone ? <ZBtn onClick={onDone}>Done</ZBtn> : null}
      </div>
    </ZCard>
  );
}

export const roleLabel = (s) => (s && s.role_label) || "";

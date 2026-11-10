// Zen V2 Site Studio hub screens (Q-012-A3): WEB-001 My website, WEB-002 What kind of website?, WEB-004 Free template preview.
// Same rules as SiteStudio.jsx: server-backed through siteStudioApi.mjs, nothing in browser storage, a list is shown only for the
// account and organisation it was loaded for, and nothing is published or bought from these screens.
import { useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZList, ZRow, ZNote, ZSection, ZPill } from "../ZenKit.jsx";
import { Page, Head, Skel } from "../home/homeShared.jsx";
import { CATEGORY_LABELS, SECTION_LABELS, THEME_LABELS } from "./siteStudioView.mjs";
import * as S from "./siteStudioApi.mjs";
import { useStudioSpace, OrgPicker, SignInGate } from "./SiteStudio.jsx";

const when = (v) => { const t = Date.parse(v || ""); return Number.isFinite(t) ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };

// Catalogue of free starters for one organisation. Only data loaded for the current scope is returned.
function useCatalogue(ctx, space, user) {
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const scope = user && space ? `${user.id}|${space}` : null;
  const [tick, setTick] = useState(0);
  const [cat, setCat] = useState({ scope: null, status: "idle", entries: [], error: "" });
  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setCat({ scope, status: "loading", entries: [], error: "" });
    S.apiCatalogue(apiRef.current, space).then((item) => {
      if (live) setCat({ scope, status: "ready", entries: S.galleryEntries(item?.templates), error: "" });
    }, (e) => { if (live) setCat({ scope, status: "error", entries: [], error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = cat.scope === scope ? cat : { status: scope ? "loading" : "idle", entries: [], error: "" };
  return { ...view, retry: () => setTick((n) => n + 1) };
}

// ---------------------------------------------------------------- WEB-001 My website (the Website home for an organisation)
export const WEB001 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const space = sp.space;
  const scope = sp.user && space ? `${sp.user.id}|${space}` : null;
  const [list, setList] = useState({ scope: null, status: "idle", rows: [], error: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setList({ scope, status: "loading", rows: [], error: "" });
    S.apiListDrafts(apiRef.current, space).then((rows) => { if (live) setList({ scope, status: "ready", rows, error: "" }); },
      (e) => { if (live) setList({ scope, status: "error", rows: [], error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = list.scope === scope ? list : { status: scope ? "loading" : "idle", rows: [], error: "" };
  const cap = S.draftCapacity(view.rows.length);

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB001" title="My website" text="Sign in to see your organisation's website drafts. Drafts are kept for your account only." />;

  return (
    <Page id="WEB001" bare>
      <Head title="My website" onBack={back} pill={<ZPill>Draft</ZPill>} />
      <ZNote kind="info"><span>Your website drafts. Publishing, custom domains and visitor analytics are not available yet, so nothing here is live on the internet.</span></ZNote>
      {sp.status === "loading" || sp.status === "idle" ? <Skel h={64} /> : null}
      {sp.status === "error" && <ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>}
      {sp.status === "none" && <ZCard><p>You need an organisation before you can create a website draft.</p></ZCard>}
      {sp.status === "ready" && !space && <OrgPicker spaces={sp.spaces} go={go} to="WEB001" params={{}} />}
      {space && (
        <>
          <ZSection title={`Drafts · ${cap.used} of ${cap.limit} used`}>
            {view.status === "loading" && <Skel h={72} />}
            {view.status === "error" && <ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={() => setTick((n) => n + 1)}>Try again</ZBtn></ZCard>}
            {view.status === "ready" && (view.rows.length ? (
              // One card per draft with its actions beneath (beside the title they leave it no room at phone width). Each action opens
              // an existing screen for that draft; nothing is changed from this list.
              <div style={{ display: "grid", gap: 10 }}>{view.rows.map((d) => { const name = d.title || "Untitled draft"; const to = { code: d.code, space }; return (
                <ZCard key={d.code}>
                  <div className="zk-rt"><b>{name}</b><small>{S.draftSummaryLine(d, THEME_LABELS, when(d.updated_at))}</small></div>
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                    <ZBtn kind="sec" full={false} aria-label={`Edit ${name}`} onClick={() => go("WEB008", to)}>Edit</ZBtn>
                    <ZBtn kind="sec" full={false} aria-label={`Change the look of ${name}`} onClick={() => go("WEB007", to)}>Look</ZBtn>
                    <ZBtn kind="sec" full={false} aria-label={`Preview ${name} on devices`} onClick={() => go("WEB016", to)}>Preview</ZBtn>
                    <ZBtn kind="sec" full={false} aria-label={`Versions of ${name}`} onClick={() => go("WEB017", to)}>Versions</ZBtn>
                  </span>
                </ZCard>); })}</div>
            ) : <ZCard><p>You have no website drafts yet. Start with a question about what kind of site you need.</p></ZCard>)}
          </ZSection>
          <ZBtn disabled={cap.full || view.status !== "ready"} onClick={() => go("WEB002", { space })}>Start a new website</ZBtn>
          <ZBtn kind="sec" full={false} onClick={() => setTick((n) => n + 1)}>Refresh list</ZBtn>
          {cap.full && <p><small>Your organisation has reached the limit of {cap.limit} drafts. Drafts can't be deleted in the app yet.</small></p>}
        </>
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- WEB-002 What kind of website?
export const WEB002 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const cat = useCatalogue(ctx, sp.space, sp.user);
  const cats = useMemo(() => S.categoriesFromEntries(cat.entries), [cat.entries]);

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB002" title="What kind of website?" text="Sign in to choose a website kind for your organisation." />;

  return (
    <Page id="WEB002" bare>
      <Head title="What kind of website?" onBack={back} pill={<ZPill>Free</ZPill>} />
      <ZNote kind="info"><span>Pick the kind closest to what you do. You can change the wording and sections later. Nothing is published.</span></ZNote>
      {sp.status === "loading" || sp.status === "idle" ? <Skel h={64} /> : null}
      {sp.status === "error" && <ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>}
      {sp.status === "none" && <ZCard><p>You need an organisation before you can create a website draft.</p></ZCard>}
      {sp.status === "ready" && !sp.space && <OrgPicker spaces={sp.spaces} go={go} to="WEB002" params={{}} />}
      {sp.space && (
        <ZSection title="Kinds of website">
          {cat.status === "loading" && <Skel h={120} />}
          {cat.status === "error" && <ZCard><p role="alert">{cat.error}</p><ZBtn kind="sec" full={false} onClick={cat.retry}>Try again</ZBtn></ZCard>}
          {cat.status === "ready" && (cats.length ? (
            <ZList>{cats.map((c) => (
              <ZRow key={c.id} icon={ZI.doc} title={CATEGORY_LABELS[c.id] || c.id} sub={`${c.count} free ${c.count === 1 ? "starter" : "starters"}`}
                right={<ZBtn kind="sec" full={false} onClick={() => go("WEB003", { space: sp.space, category: c.id })}>Browse</ZBtn>} />
            ))}</ZList>
          ) : <ZCard><p>No starter templates are available right now.</p></ZCard>)}
          <ZBtn kind="sec" onClick={() => go("WEB003", { space: sp.space })}>Browse all templates</ZBtn>
        </ZSection>
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- WEB-004 Free template preview
export const WEB004 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const cat = useCatalogue(ctx, sp.space, sp.user);
  const entry = S.findEntry(cat.entries, params.template);
  const sections = useMemo(() => S.previewSections(entry), [entry]);
  const pending = useRef(null); // request key of the in-flight attempt for this template (retries are idempotent on the server)
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB004" title="Free template preview" text="Sign in to preview starter templates for your organisation." />;

  const use = async () => {
    if (busy || !entry) return;
    if (!pending.current || pending.current.templateId !== entry.id) pending.current = { templateId: entry.id, requestKey: S.newRequestKey() };
    setBusy(true); setMsg("");
    try {
      const item = await S.apiCreateDraft(apiRef.current, sp.space, { templateId: entry.id, requestKey: pending.current.requestKey });
      if (!item || typeof item.code !== "string") throw new Error("no code");
      pending.current = null;
      setBusy(false);
      go("WEB008", { code: item.code, space: sp.space });
    } catch (e) {
      setBusy(false);
      setMsg(S.messageFor(e));
    }
  };

  return (
    <Page id="WEB004" bare>
      <Head title="Free template preview" onBack={back} pill={<ZPill>Free</ZPill>} />
      {sp.status === "loading" || sp.status === "idle" ? <Skel h={64} /> : null}
      {sp.status === "error" && <ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>}
      {sp.status === "none" && <ZCard><p>You need an organisation before you can create a website draft.</p></ZCard>}
      {sp.status === "ready" && !sp.space && <OrgPicker spaces={sp.spaces} go={go} to="WEB004" params={{ template: params.template }} />}
      {sp.space && (
        cat.status === "loading" ? <Skel h={160} /> :
        cat.status === "error" ? <ZCard><p role="alert">{cat.error}</p><ZBtn kind="sec" full={false} onClick={cat.retry}>Try again</ZBtn></ZCard> :
        !entry ? <ZCard><p>That template is not in the free catalogue.</p><ZBtn kind="sec" full={false} onClick={() => go("WEB003", { space: sp.space })}>Browse templates</ZBtn></ZCard> : (
          <>
            <ZNote kind="info"><span>A free starter layout. Nothing is published, no domain is bought, and you can change the text and sections before anyone sees them.</span></ZNote>
            <ZSection title={entry.name}>
              <ZCard>
                <p><small>{CATEGORY_LABELS[entry.category] || entry.category} · {sections.length} sections</small></p>
                <div aria-label="Layout preview" style={{ display: "grid", gap: 8 }}>
                  {sections.map((s) => (
                    <div key={s.id} style={{ border: "1px dashed var(--z-line, #c9d3e6)", borderRadius: 10, padding: 10 }}>
                      <b>{s.heading}</b> <small>· {SECTION_LABELS[s.type] || s.type}</small>
                    </div>
                  ))}
                </div>
                <p><small>Starts in the Light (Zen blue) look. You can switch to Dark in the editor.</small></p>
              </ZCard>
            </ZSection>
            {msg && <ZNote kind="err" icon={ZI.alert}><span role="alert">{msg}</span></ZNote>}
            <ZBtn disabled={busy} onClick={use}>{busy ? "Starting…" : "Use this template"}</ZBtn>
            <ZBtn kind="sec" onClick={() => go("WEB003", { space: sp.space, category: entry.category })}>Back to templates</ZBtn>
          </>
        )
      )}
    </Page>
  );
};

export const HUB_SCREENS = { WEB001, WEB002, WEB004 };

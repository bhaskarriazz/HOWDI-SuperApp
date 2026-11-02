// Zen V2 Site Studio screens. WEB-003 template gallery and WEB-008 structured page editor.
// Q-012-A2: server-backed. The 15-item catalogue, draft create/read/save, version history and restore all go through siteStudioApi.mjs
// to the Organisation Website Studio routes (Codex backend 0194dcd). Nothing is written to browser storage; a draft is only ever
// shown for the exact account + organisation + draft code it was loaded for (S.studioScopeKey). Every change is validated locally by
// studio-model.mjs before it is sent, and the server re-validates it.
import { useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZRow, ZNote, ZSection, ZChips, ZPill, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head, Skel, signedIn } from "../home/homeShared.jsx";
import { getPreviewModel } from "./studio-model.mjs";
import { CATEGORY_LABELS, SECTION_LABELS, THEME_LABELS, editorRows, addSectionOptions, tryAction } from "./siteStudioView.mjs";
import * as S from "./siteStudioApi.mjs";

const CATEGORY_CHIPS = [["ALL", "All"], ...Object.entries(CATEGORY_LABELS)];

// The organisation a Studio screen works in. Only an organisation list fetched for the current account is ever used.
// `params.space` (chosen in this visit) is honoured; with exactly one organisation it is chosen automatically.
export function useStudioSpace(ctx, params) {
  const user = signedIn(ctx) ? ctx.user : null;
  const userKey = user && user.id !== undefined && user.id !== null ? String(user.id) : null;
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const [sp, setSp] = useState({ userKey: null, status: "idle", spaces: [] });
  useEffect(() => {
    if (!userKey) { setSp({ userKey: null, status: "idle", spaces: [] }); return undefined; }
    let live = true;
    setSp({ userKey, status: "loading", spaces: [] });
    apiRef.current("/api/v8/org/spaces").then((d) => {
      if (!live) return;
      const spaces = Array.isArray(d?.spaces) ? d.spaces : [];
      setSp({ userKey, status: spaces.length ? "ready" : "none", spaces });
    }, () => { if (live) setSp({ userKey, status: "error", spaces: [] }); });
    return () => { live = false; };
  }, [userKey]);
  const current = sp.userKey === userKey ? sp : { status: userKey ? "loading" : "idle", spaces: [] };
  const wanted = params && typeof params.space === "string" ? params.space : null;
  const space = wanted && current.spaces.some((s) => s.code === wanted) ? wanted : current.spaces.length === 1 ? current.spaces[0].code : null;
  return { user, status: current.status, spaces: current.spaces, space };
}

export function OrgPicker({ spaces, go, to, params }) {
  return (
    <ZCard>
      <p>Choose the organisation to work in.</p>
      <ZList>{spaces.map((s) => (
        <ZRow key={s.code} icon={ZI.users} title={s.name || "Organisation"} sub="Website drafts belong to this organisation"
          right={<ZBtn kind="sec" full={false} onClick={() => go(to, { ...params, space: s.code })}>Choose</ZBtn>} />
      ))}</ZList>
    </ZCard>
  );
}

export function SignInGate({ ctx, back, id, title, text }) {
  return (
    <Page id={id} bare>
      <Head title={title} onBack={back} pill={<ZPill>Draft</ZPill>} />
      <ZCard><p>{text}</p><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard>
    </Page>
  );
}

// ---------------------------------------------------------------- WEB-003 template gallery
export const WEB003 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const [category, setCategory] = useState(params.category && CATEGORY_LABELS[params.category] ? params.category : "ALL");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState({ scope: null, status: "idle", entries: [], error: "" });
  const [drafts, setDrafts] = useState({ scope: null, status: "idle", rows: [], error: "" });
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState("");
  const [tick, setTick] = useState(0);
  const pending = useRef({}); // templateId -> request key of the in-flight attempt, so a retry is idempotent on the server
  const space = sp.space;
  const scope = sp.user && space ? `${sp.user.id}|${space}` : null;

  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setCat({ scope, status: "loading", entries: [], error: "" });
    setDrafts({ scope, status: "loading", rows: [], error: "" });
    S.apiCatalogue(apiRef.current, space).then((item) => {
      if (live) setCat({ scope, status: "ready", entries: S.galleryEntries(item?.templates), error: "" });
    }, (e) => { if (live) setCat({ scope, status: "error", entries: [], error: S.messageFor(e) }); });
    S.apiListDrafts(apiRef.current, space).then((rows) => {
      if (live) setDrafts({ scope, status: "ready", rows, error: "" });
    }, (e) => { if (live) setDrafts({ scope, status: "error", rows: [], error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only data loaded for the current account and organisation is shown.
  const catView = cat.scope === scope ? cat : { status: scope ? "loading" : "idle", entries: [], error: "" };
  const draftView = drafts.scope === scope ? drafts : { status: scope ? "loading" : "idle", rows: [], error: "" };
  const list = useMemo(() => S.filterGallery(catView.entries, { category, query, labels: CATEGORY_LABELS }), [catView.entries, category, query]);

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB003" title="Choose a template" text="Sign in to see starter templates for your organisation. Drafts are kept for your account only." />;

  const use = async (t) => {
    if (busyId) return;
    const key = pending.current[t.id] || (pending.current[t.id] = S.newRequestKey());
    setBusyId(t.id); setMsg("");
    try {
      const item = await S.apiCreateDraft(apiRef.current, space, { templateId: t.id, requestKey: key });
      if (!item || typeof item.code !== "string") throw new Error("no code");
      delete pending.current[t.id];
      setBusyId(null);
      go("WEB008", { code: item.code, space });
    } catch (e) {
      setBusyId(null);
      setMsg(S.messageFor(e));
    }
  };

  return (
    <Page id="WEB003" bare>
      <Head title="Choose a template" onBack={back} pill={<ZPill>Free</ZPill>} />
      <ZNote kind="info"><span>These are free starter layouts. Nothing is published until you choose to, and no domain is bought.</span></ZNote>
      {msg && <ZNote kind="err" icon={ZI.alert}><span role="alert">{msg}</span></ZNote>}
      {sp.status === "loading" || sp.status === "idle" ? <Skel h={64} /> : null}
      {sp.status === "error" && <ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>}
      {sp.status === "none" && <ZCard><p>You need an organisation before you can create a website draft.</p></ZCard>}
      {sp.status === "ready" && !space && <OrgPicker spaces={sp.spaces} go={go} to="WEB003" params={{}} />}
      {space && (
        <>
          <ZSection title="Your drafts">
            {draftView.status === "loading" && <Skel h={48} />}
            {draftView.status === "error" && <ZCard><p role="alert">{draftView.error}</p><ZBtn kind="sec" full={false} onClick={() => setTick((n) => n + 1)}>Try again</ZBtn></ZCard>}
            {draftView.status === "ready" && (draftView.rows.length ? (
              <ZList>{draftView.rows.map((d) => (
                <ZRow key={d.code} icon={ZI.doc} title={d.title || "Untitled draft"} sub={`Draft · last saved ${d.updated_at ? new Date(d.updated_at).toLocaleString("en-IN", { day: "numeric", month: "short" }) : "recently"}`}
                  right={<ZBtn kind="sec" full={false} onClick={() => go("WEB008", { code: d.code, space })}>Open</ZBtn>} />
              ))}</ZList>
            ) : <p><small>No drafts yet. Choose a template below.</small></p>)}
          </ZSection>
          <ZSection title="Templates">
            <ZField label="Search templates"><ZInput value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or category" /></ZField>
            <ZChips items={CATEGORY_CHIPS} value={category} onChange={setCategory} scroll />
            {catView.status === "loading" && <Skel h={120} />}
            {catView.status === "error" && <ZCard><p role="alert">{catView.error}</p><ZBtn kind="sec" full={false} onClick={() => setTick((n) => n + 1)}>Try again</ZBtn></ZCard>}
            {catView.status === "ready" && (list.length ? (
              <ZList>{list.map((t) => (
                <ZRow key={t.id} icon={ZI.doc} title={t.name} sub={`${String(CATEGORY_LABELS[t.category] || t.category).toLowerCase()} · ${t.layout.length} sections · free`}
                  right={<span style={{ display: "flex", gap: 6 }}><ZBtn kind="sec" full={false} onClick={() => go("WEB004", { template: t.id, space })}>Preview</ZBtn><ZBtn kind="sec" full={false} disabled={busyId !== null} onClick={() => use(t)}>{busyId === t.id ? "Starting…" : "Use"}</ZBtn></span>} />
              ))}</ZList>
            ) : (
              <ZCard><p>No template matches “{query}”. Try another word or clear the category.</p>
                <ZBtn kind="sec" full={false} onClick={() => { setQuery(""); setCategory("ALL"); }}>Clear filters</ZBtn></ZCard>
            ))}
          </ZSection>
        </>
      )}
    </Page>
  );
};

// A text field that keeps the typed value locally and commits it on blur or Enter. A refused value stays visible for correction.
function DraftText({ label, value, onCommit }) {
  const [text, setText] = useState(value);
  const [msg, setMsg] = useState("");
  useEffect(() => { setText(value); setMsg(""); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    if (text === value) return;
    const r = onCommit(text);
    if (!r.ok) setMsg(r.message); else setMsg("");
  };
  return (
    <ZField label={label}>
      <ZInput value={text} maxLength={S.STUDIO_TEXT_MAX} aria-invalid={msg ? "true" : undefined}
        onChange={(e) => { setText(e.target.value); if (msg) setMsg(""); }}
        onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} />
      {msg && <small role="alert" style={{ color: "var(--z-rtext)" }}>{msg} Your text is kept so you can correct it.</small>}
    </ZField>
  );
}

const when = (v) => { const t = Date.parse(v || ""); return Number.isFinite(t) ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
const EMPTY = Object.freeze({ scope: null, status: "idle" });

// ---------------------------------------------------------------- WEB-008 structured page editor (server-backed)
export const WEB008 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const code = typeof params.code === "string" && params.code ? params.code : null;
  const scope = sp.user && sp.space && code ? S.studioScopeKey(sp.user, sp.space, code) : null;
  const [st, setSt] = useState(EMPTY);
  const [tick, setTick] = useState(0);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine !== false);
  const [addType, setAddType] = useState("text");
  const [showHistory, setShowHistory] = useState(false);
  // Never render a state that belongs to another scope: until this scope's own draft arrives, the view is "loading".
  const view = scope && st.scope === scope ? st : scope ? { scope, status: "loading" } : EMPTY;
  const dirty = view.dirty === true;
  useDirtyGuard(dirty);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setSt({ scope, status: "loading" });
    setShowHistory(false);
    S.apiLoadDraft(apiRef.current, sp.space, code).then((item) => {
      if (!live) return;
      const parsed = S.parseDraftItem(item);
      setSt(parsed
        ? { scope, status: "ready", code, revision: parsed.revision, saved: parsed.draft, draft: parsed.draft, dirty: false, busy: false, error: "", note: "", versions: null, versionsStatus: "idle", versionsError: "" }
        : { scope, status: "error", error: "This draft could not be read. Reload to try again." });
    }, (e) => { if (live) setSt({ scope, status: "error", error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const draft = view.status === "ready" ? view.draft : null;
  const rows = useMemo(() => (draft ? editorRows(draft) : []), [draft]);
  const preview = useMemo(() => { try { return draft ? getPreviewModel(draft) : null; } catch { return null; } }, [draft]);

  const edit = (command) => {
    if (view.status !== "ready") return { ok: false, message: "Wait for the draft to load." };
    const r = tryAction(view.draft, command);
    if (!r.ok) { setSt((p) => (p.scope === scope ? { ...p, error: r.message } : p)); return { ok: false, message: r.message }; }
    setSt((p) => (p.scope === scope && p.draft ? { ...p, draft: r.draft, dirty: true, error: "", note: "" } : p));
    return { ok: true };
  };

  const save = async () => {
    if (view.status !== "ready" || !view.dirty || view.busy) return;
    const sent = view.draft; const expected = view.revision; const s = scope;
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      const item = await S.apiSaveDraft(apiRef.current, sp.space, { code, expectedRevision: expected, draft: sent });
      const parsed = S.parseDraftItem({ code, revision: item?.revision, draft: item?.draft });
      if (!parsed) throw new Error("unreadable");
      setSt((p) => {
        if (p.scope !== s) return p;
        const unchanged = p.draft === sent;
        return { ...p, busy: false, revision: parsed.revision, saved: parsed.draft, draft: unchanged ? parsed.draft : p.draft, dirty: !unchanged, note: unchanged ? "Saved to your account." : "Saved. You kept editing, so the newest changes are still unsaved." };
      });
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
    }
  };

  const discard = () => setSt((p) => (p.scope === scope && p.saved ? { ...p, draft: p.saved, dirty: false, error: "", note: "Unsaved changes discarded." } : p));
  const reload = () => setTick((n) => n + 1);

  const loadVersions = async () => {
    const s = scope;
    setSt((p) => (p.scope === s ? { ...p, versionsStatus: "loading", versionsError: "" } : p));
    try {
      const rows2 = await S.apiListVersions(apiRef.current, sp.space, code);
      setSt((p) => (p.scope === s ? { ...p, versions: rows2, versionsStatus: "ready" } : p));
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, versionsStatus: "error", versionsError: S.messageFor(e) } : p));
    }
  };

  const checkpoint = async () => {
    if (view.status !== "ready" || view.dirty || view.busy) return;
    const s = scope;
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      await S.apiCheckpoint(apiRef.current, sp.space, { code });
      setSt((p) => (p.scope === s ? { ...p, busy: false, note: "Checkpoint saved to version history." } : p));
      loadVersions();
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
    }
  };

  const restore = async (number) => {
    if (view.status !== "ready" || view.dirty || view.busy) return;
    const s = scope;
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      const item = await S.apiRestore(apiRef.current, sp.space, { code, number, expectedRevision: view.revision });
      const parsed = S.parseDraftItem({ code, revision: item?.revision, draft: item?.draft });
      if (!parsed) throw new Error("unreadable");
      setSt((p) => (p.scope === s ? { ...p, busy: false, revision: parsed.revision, saved: parsed.draft, draft: parsed.draft, dirty: false, versions: null, versionsStatus: "idle",
        note: `Restored version ${number}. The draft from before the restore was kept as version ${item.backup_version}.` } : p));
      loadVersions();
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
    }
  };

  const apply = (command) => edit(command);

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB008" title="Edit your page" text="Sign in to edit a website draft. Your draft is kept for your account only." />;

  const chrome = (children) => (
    <Page id="WEB008" bare>
      <Head title="Edit your page" onBack={back} pill={<ZPill>{view.status === "ready" ? (dirty ? "Unsaved" : "Saved") : "Draft"}</ZPill>} />
      {!online && <ZNote kind="err" icon={ZI.alert}><span role="status">You're offline. Changes stay on this screen until you reconnect; nothing is sent.</span></ZNote>}
      {children}
      <ZBtn kind="sec" onClick={() => go("WEB003", { space: sp.space })}>Choose another template</ZBtn>
    </Page>
  );

  if (!code) return chrome(<ZCard><p>Choose a template to start a draft.</p></ZCard>);
  if (sp.status === "loading" || sp.status === "idle") return chrome(<Skel h={120} />);
  if (sp.status === "error") return chrome(<ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>);
  if (sp.status === "none") return chrome(<ZCard><p>You need an organisation before you can edit a website draft.</p></ZCard>);
  if (!sp.space) return chrome(<OrgPicker spaces={sp.spaces} go={go} to="WEB008" params={{ code }} />);
  if (view.status === "loading") return chrome(<Skel h={120} />);
  if (view.status === "error") return chrome(<ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={reload}>Try again</ZBtn></ZCard>);

  const busy = view.busy === true;
  const conflict = typeof view.error === "string" && /changed somewhere else/.test(view.error);
  return chrome(
    <>
      <ZNote kind="info"><span>Drafts are saved to your organisation's account. Nothing is published.</span></ZNote>
      {view.error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{view.error}</span></ZNote>}
      {view.note && <ZNote kind="info"><span role="status">{view.note}</span></ZNote>}
      {conflict && <ZBtn kind="sec" onClick={reload}>Reload latest version (discards unsaved edits)</ZBtn>}
      <ZSection title="Page">
        <ZCard>
          <DraftText label="Page title" value={draft.title} onCommit={(t) => apply({ type: "SET_TITLE", value: t })} />
          <ZField label="Look"><ZChips items={Object.entries(THEME_LABELS)} value={draft.theme} onChange={(v) => apply({ type: "SET_THEME", value: v })} /></ZField>
        </ZCard>
      </ZSection>
      <ZSection title="Sections">
        <ZList>{rows.map((r, i) => (
          <div key={r.id} className="zk-row" style={{ display: "grid", gap: 6, padding: 10 }}>
            <small>{r.typeLabel}{r.visible ? "" : " · hidden"}</small>
            <DraftText label={`Heading, ${r.typeLabel} section ${i + 1}`} value={r.heading}
              onCommit={(t) => apply({ type: "SET_SECTION_HEADING", sectionId: r.id, value: t })} />
            <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <ZBtn kind="sec" full={false} disabled={!r.canUp} onClick={() => apply({ type: "MOVE_SECTION", sectionId: r.id, toIndex: i - 1 })}>Move up</ZBtn>
              <ZBtn kind="sec" full={false} disabled={!r.canDown} onClick={() => apply({ type: "MOVE_SECTION", sectionId: r.id, toIndex: i + 1 })}>Move down</ZBtn>
              <ZBtn kind="sec" full={false} onClick={() => apply({ type: "SET_SECTION_VISIBILITY", sectionId: r.id, visible: !r.visible })}>{r.visible ? "Hide" : "Show"}</ZBtn>
              <ZBtn kind="sec" full={false} disabled={!r.canRemove} onClick={() => apply({ type: "REMOVE_SECTION", sectionId: r.id })}>Remove</ZBtn>
            </span>
          </div>
        ))}</ZList>
        <ZCard>
          <ZField label="Add a section">
            <select aria-label="Add a section" value={addType} onChange={(e) => setAddType(e.target.value)} className="zk-input">
              {addSectionOptions().map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </ZField>
          <ZBtn kind="sec" onClick={() => apply({ type: "ADD_SECTION", sectionType: addType })}>Add section</ZBtn>
        </ZCard>
      </ZSection>
      <ZSection title="Preview (visible sections only)">
        <ZCard>
          {preview && preview.sections.length ? preview.sections.map((s) => (
            <p key={s.id}><b>{s.heading}</b> <small>· {SECTION_LABELS[s.type] || s.type}</small></p>
          )) : <p>Nothing is visible. Show a section to preview it.</p>}
        </ZCard>
      </ZSection>
      <ZSection title="Save">
        <ZCard>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <ZBtn disabled={!dirty || busy || !online} onClick={save}>{busy ? "Saving…" : "Save draft"}</ZBtn>
            <ZBtn kind="sec" full={false} disabled={!dirty || busy} onClick={discard}>Discard unsaved changes</ZBtn>
            <ZBtn kind="sec" full={false} disabled={busy} onClick={reload}>Reload latest version</ZBtn>
          </span>
        </ZCard>
      </ZSection>
      <ZSection title="Version history">
        <ZCard>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <ZBtn kind="sec" full={false} disabled={dirty || busy || !online} onClick={checkpoint}>Save checkpoint</ZBtn>
            <ZBtn kind="sec" full={false} disabled={busy} onClick={() => { setShowHistory(true); loadVersions(); }}>{showHistory ? "Refresh history" : "Show history"}</ZBtn>
          </span>
          {dirty && <p><small>Save your changes before making a checkpoint or restoring a version.</small></p>}
          {showHistory && view.versionsStatus === "loading" && <Skel h={40} />}
          {showHistory && view.versionsStatus === "error" && <p role="alert">{view.versionsError}</p>}
          {showHistory && view.versionsStatus === "ready" && (view.versions && view.versions.length ? (
            <ZList>{view.versions.map((v) => (
              <ZRow key={v.number} icon={ZI.doc} title={`Version ${v.number}`} sub={`${v.note || "Checkpoint"} · ${when(v.created_at)}`}
                right={<ZBtn kind="sec" full={false} disabled={dirty || busy} onClick={() => restore(v.number)}>Restore</ZBtn>} />
            ))}</ZList>
          ) : <p><small>No checkpoints yet.</small></p>)}
        </ZCard>
      </ZSection>
    </>
  );
};

export const SITE_STUDIO_SCREENS = { WEB003, WEB008 };

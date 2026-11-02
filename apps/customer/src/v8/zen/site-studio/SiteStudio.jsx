// Q-012-A Site Studio screens. WEB-003 template gallery (free catalogue of 15) and WEB-008 structured page editor.
// Q-012-A-R1: no device storage. The draft lives in memory, bound to the signed-in account (draftScope). Guests must sign in to edit.
// Every change goes through studio-model.mjs via applyToScope()/tryAction(), so an invalid command is refused and shown in plain words.
// Text fields keep what the person typed (so a temporarily empty heading is not lost) and commit on blur or Enter.
import { useEffect, useMemo, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZRow, ZNote, ZSection, ZChips, ZPill, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head } from "../home/homeShared.jsx";
import { createStarterDraft, getPreviewModel } from "./studio-model.mjs";
import { filterTemplates, categoryChips, editorRows, addSectionOptions, applyToScope, scopedState, draftScope, THEME_LABELS, SECTION_LABELS } from "./siteStudioView.mjs";

// ---------------------------------------------------------------- WEB-003 template gallery
export const WEB003 = ({ back, go }) => {
  const [category, setCategory] = useState("ALL");
  const [query, setQuery] = useState("");
  const list = useMemo(() => filterTemplates({ category, query }), [category, query]);
  return (
    <Page id="WEB003" bare>
      <Head title="Choose a template" onBack={back} pill={<ZPill>Free</ZPill>} />
      <ZNote kind="info"><span>These are free starter layouts. Nothing is published until you choose to, and no domain is bought.</span></ZNote>
      <ZField label="Search templates"><ZInput value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or category" /></ZField>
      <ZChips items={categoryChips()} value={category} onChange={setCategory} scroll />
      {list.length ? (
        <ZList>{list.map((t) => (
          <ZRow key={t.id} icon={ZI.doc} title={t.name} sub={`${t.category.toLowerCase()} · ${t.layout.length} sections · free`}
            right={<ZBtn kind="sec" full={false} onClick={() => go("WEB008", { template: t.id })}>Use</ZBtn>} />
        ))}</ZList>
      ) : (
        <ZCard><p>No template matches “{query}”. Try another word or clear the category.</p>
          <ZBtn kind="sec" full={false} onClick={() => { setQuery(""); setCategory("ALL"); }}>Clear filters</ZBtn></ZCard>
      )}
    </Page>
  );
};

// A text field that keeps the typed value locally and commits it on blur or Enter. A refused value stays visible for correction.
function DraftText({ label, value, maxLength, onCommit }) {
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
      <ZInput value={text} maxLength={maxLength} aria-invalid={msg ? "true" : undefined}
        onChange={(e) => { setText(e.target.value); if (msg) setMsg(""); }}
        onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} />
      {msg && <small role="alert" style={{ color: "var(--z-rtext)" }}>{msg} Your text is kept so you can correct it.</small>}
    </ZField>
  );
}

// ---------------------------------------------------------------- WEB-008 structured page editor
const freshFor = (params) => () => createStarterDraft(params.template && typeof params.template === "string" ? params.template : "ST-FREE-001");

export const WEB008 = ({ back, go, params = {}, ctx = {} }) => {
  const scope = draftScope(ctx.user);
  const [state, setState] = useState({ scope: null, draft: null });
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [addType, setAddType] = useState("text");
  useDirtyGuard(dirty);

  // The state is only ever shown for the account that owns it. A different or missing account gets a fresh (or no) draft.
  const view = scopedState(state, scope, freshFor(params));
  useEffect(() => { if (view.scope !== state.scope || view.draft !== state.draft) setState(view); }, [view.scope, view.draft]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDirty(false); setNote(""); setErr(""); }, [scope]);

  const apply = (command) => {
    const r = applyToScope(view, scope, command);
    if (r.ok) { setState(r.state); setErr(""); setDirty(true); setNote(""); return { ok: true }; }
    setErr(r.message);
    return { ok: false, message: r.message };
  };
  const draft = view.draft;
  const rows = useMemo(() => (draft ? editorRows(draft) : []), [draft]);
  const preview = useMemo(() => { try { return draft ? getPreviewModel(draft) : null; } catch { return null; } }, [draft]);

  if (scope === null) {
    return (
      <Page id="WEB008" bare>
        <Head title="Edit your page" onBack={back} pill={<ZPill>Draft</ZPill>} />
        <ZCard><p>Sign in to edit a website draft. Your draft is kept for your account only.</p>
          <ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard>
      </Page>
    );
  }
  return (
    <Page id="WEB008" bare>
      <Head title="Edit your page" onBack={back} pill={<ZPill>Draft</ZPill>} />
      <ZNote kind="info"><span>Working draft for this visit. It is not yet saved to your account and is discarded when you leave this page.</span></ZNote>
      {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
      {note && <ZNote kind="info"><span>{note}</span></ZNote>}
      {dirty && <ZNote kind="info"><span>You have unsaved changes.</span></ZNote>}
      <ZSection title="Page">
        <ZCard>
          <DraftText label="Page title" value={draft.title} maxLength={100} onCommit={(t) => apply({ type: "SET_TITLE", value: t })} />
          <ZField label="Look"><ZChips items={Object.entries(THEME_LABELS)} value={draft.theme} onChange={(v) => apply({ type: "SET_THEME", value: v })} /></ZField>
        </ZCard>
      </ZSection>
      <ZSection title="Sections">
        <ZList>{rows.map((r, i) => (
          <div key={r.id} className="zk-row" style={{ display: "grid", gap: 6, padding: 10 }}>
            <small>{r.typeLabel}{r.visible ? "" : " · hidden"}</small>
            <DraftText label={`Heading, ${r.typeLabel} section ${i + 1}`} value={r.heading} maxLength={100}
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
      <ZBtn disabled={!dirty} onClick={() => { setDirty(false); setNote("Kept for this visit. Saving to your account is not connected yet."); }}>Keep changes for this visit</ZBtn>
      <ZBtn kind="sec" onClick={() => go("WEB003", {})}>Choose another template</ZBtn>
    </Page>
  );
};

export const SITE_STUDIO_SCREENS = { WEB003, WEB008 };

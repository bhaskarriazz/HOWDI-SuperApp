// Q-012-A Site Studio screens. WEB-003 template gallery (free catalogue of 15) and WEB-008 structured page editor.
// Local-only: drafts are saved on this device (localStorage, validated on read, scoped per account).
// No server draft, no publishing, no domain, no payment.
// Every change goes through studio-model.mjs via tryAction(), so an invalid command is refused and shown in plain words.
import { useEffect, useMemo, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZRow, ZNote, ZSection, ZChips, ZPill, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head } from "../home/homeShared.jsx";
import { createStarterDraft, getPreviewModel, serializeStudioDraft } from "./studio-model.mjs";
import {
  filterTemplates, categoryChips, editorRows, addSectionOptions, tryAction, reasonFor,
  readStoredDraft, writeStoredDraft, clearStoredDraft, getDraftKey, THEME_LABELS, SECTION_LABELS, DRAFT_KEY,
} from "./siteStudioView.mjs";

const store = () => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };
const validateStored = (v) => { try { return v && typeof v === "object" ? JSON.parse(serializeStudioDraft(v)) : null; } catch { return null; } };

// ---------------------------------------------------------------- WEB-003 template gallery
export const WEB003 = ({ back, go, ctx }) => {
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

// ---------------------------------------------------------------- WEB-008 structured page editor
export const WEB008 = ({ back, go, params = {}, ctx }) => {
  const accountHandle = ctx?.user?.public_username || ctx?.user?.username || params.accountHandle || "";
  const [draft, setDraft] = useState(() => {
    if (params.template) { try { return createStarterDraft(params.template); } catch { /* fall through */ } }
    return readStoredDraft(store(), validateStored, accountHandle) || createStarterDraft("ST-FREE-001");
  });
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [dirty, setDirty] = useState(false);
  const [addType, setAddType] = useState("text");
  useDirtyGuard(dirty);

  // If user account switches, isolate drafts: reset state from newly scoped storage
  useEffect(() => {
    if (!params.template) {
      const scoped = readStoredDraft(store(), validateStored, accountHandle) || createStarterDraft("ST-FREE-001");
      setDraft(scoped);
      setDirty(false);
      setErr("");
      setSaved("");
    }
  }, [accountHandle]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setSaved(""); }, [draft]);

  const apply = (command) => {
    const r = tryAction(draft, command);
    if (r.ok) { setDraft(r.draft); setErr(""); setDirty(true); } else { setErr(r.message); }
  };
  const save = () => {
    if (!draft.title.trim()) {
      setErr("Please enter a page title before saving.");
      return;
    }
    const emptyHeading = draft.sections.find(s => !s.heading.trim());
    if (emptyHeading) {
      setErr("All section headings must have text before saving.");
      return;
    }
    const ok = writeStoredDraft(store(), draft, accountHandle);
    if (ok) {
      setDirty(false);
      const who = accountHandle ? `@${accountHandle.replace(/^@/, '')}` : 'this device';
      setSaved(`Saved on this device for ${who}. Not yet on your account.`);
    } else {
      setErr("This device will not keep drafts right now. Copy your text somewhere safe before leaving.");
    }
  };
  const rows = editorRows(draft);
  const preview = useMemo(() => { try { return getPreviewModel(draft); } catch { return null; } }, [draft]);

  return (
    <Page id="WEB008" bare>
      <Head title="Edit your page" onBack={back} pill={<ZPill>Draft</ZPill>} />
      {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
      {saved && !dirty && <ZNote kind="info"><span>{saved}</span></ZNote>}
      {dirty && <ZNote kind="info"><span>You have unsaved changes.</span></ZNote>}
      <ZSection title="Page">
        <ZCard>
          <ZField label="Page title"><ZInput value={draft.title} maxLength={100} onChange={(e) => apply({ type: "SET_TITLE", value: e.target.value })} /></ZField>
          <ZField label="Look"><ZChips items={Object.entries(THEME_LABELS)} value={draft.theme} onChange={(v) => apply({ type: "SET_THEME", value: v })} /></ZField>
        </ZCard>
      </ZSection>
      <ZSection title="Sections">
        <ZList>{rows.map((r, i) => (
          <div key={r.id} className="zk-row" style={{ display: "grid", gap: 6, padding: 10 }}>
            <small>{r.typeLabel}{r.visible ? "" : " · hidden"}</small>
            <ZInput aria-label={`Heading for ${r.typeLabel} section ${i + 1}`} value={r.heading} maxLength={100}
              onChange={(e) => apply({ type: "SET_SECTION_HEADING", sectionId: r.id, value: e.target.value })} />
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
      <ZBtn disabled={!dirty} onClick={save}>Save draft on this device</ZBtn>
      <ZBtn kind="sec" onClick={() => go("WEB003", {})}>Choose another template</ZBtn>
    </Page>
  );
};

export const SITE_STUDIO_SCREENS = { WEB003, WEB008 };
export const SITE_STUDIO_KEY = DRAFT_KEY;
export { reasonFor, getDraftKey, clearStoredDraft };

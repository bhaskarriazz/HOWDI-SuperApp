// Q-012-A Site Studio: WEB-003 template gallery (15 free layouts) and WEB-008 structured editor.
// Drafts remain validated and device-local. The Organisation API is not used for vendor sites without an approved tenant/permission mapping.
import { useEffect, useMemo, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZSection, ZChips, ZPill, ZSheet, useDirtyGuard, zenActiveArea, zenPushInActive } from "../ZenKit.jsx";
import { Page, Head } from "../home/homeShared.jsx";
import { VendorGate } from "../roles/rolesShared.jsx";
import { moduleSessionReady } from "../sessionRequest.mjs";
import { CanonicalStudioRenderer, resolveCanonicalRenderer } from "../../studio/CanonicalStudioPreviewRenderers.jsx";
import { createStarterDraft, getPreviewModel, serializeStudioDraft } from "./studio-model.mjs";
import { resolveGalleryPreviewSource } from "./siteStudioGalleryVisuals.mjs";
import {
  filterTemplates, categoryChips, editorRows, addSectionOptions, tryAction, reasonFor,
  readStoredDraft, writeStoredDraft, clearStoredDraft, getDraftKey, resolveSiteStudioOwnerRef,
  THEME_LABELS, SECTION_LABELS, DRAFT_KEY,
} from "./siteStudioView.mjs";
import "./site-studio.css";

const store = () => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };
const validateStored = (v) => { try { return v && typeof v === "object" ? JSON.parse(serializeStudioDraft(v)) : null; } catch { return null; } };
const ownerRefFor = (ctx) => resolveSiteStudioOwnerRef({
  accountId: ctx?.user?.id,
  sessionReady: moduleSessionReady(ctx),
  guest: !ctx?.user && Boolean(ctx?.isLiveGuest?.()),
});
const readDraft = (ownerRef) => ownerRef ? readStoredDraft(store(), validateStored, ownerRef) : null;

function ProductStudioTemplateThumbnail({ template }) {
  const palette = template.paletteTokens;
  return <div className="site-studio-product-thumb" aria-hidden="true" style={{
    "--ss-thumb-primary": palette.primary,
    "--ss-thumb-secondary": palette.secondary,
    "--ss-thumb-surface": palette.surface,
    "--ss-thumb-accent": palette.accent,
  }}>
    <div className="site-studio-product-thumb__top"><span>{template.icon}</span><i /><i /><i /></div>
    <div className="site-studio-product-thumb__hero">
      <small>{template.archetype}</small>
      <b>{template.title}</b>
      <span>Preview layout</span>
    </div>
    <div className="site-studio-product-thumb__sections">
      {template.defaultSections.slice(1, 4).map(section => <i key={section.id}><b />{section.name}</i>)}
    </div>
  </div>;
}

function CanonicalTemplateThumbnail({ template }) {
  const draft = useMemo(() => createStarterDraft(template.id), [template.id]);
  return <div className="site-studio-canonical-thumb" aria-hidden="true">
    <div className="site-studio-canonical-thumb__scaled"><CanonicalStudioRenderer draft={draft} /></div>
  </div>;
}

function GenericTemplateThumbnail({ template }) {
  return <div className="site-studio-generic-thumb" aria-hidden="true">
    <div className="site-studio-generic-thumb__header"><span>HOWDI</span><i /><i /><i /></div>
    <div className="site-studio-generic-thumb__hero"><small>{template.category.toLowerCase()}</small><b>{template.name}</b><i /></div>
    <div className="site-studio-generic-thumb__sections">
      {template.layout.slice(1, 4).map((section, index) => <i key={`${section}-${index}`} className={`is-${section}`} />)}
    </div>
    <span className="site-studio-generic-thumb__label">Generic layout preview</span>
  </div>;
}

function TemplateThumbnail({ template }) {
  const source = resolveGalleryPreviewSource(template.id, Boolean(resolveCanonicalRenderer(template.id)));
  if (source.kind === "product-studio") return <ProductStudioTemplateThumbnail template={source.template} />;
  if (source.kind === "canonical") return <CanonicalTemplateThumbnail template={template} />;
  return <GenericTemplateThumbnail template={template} />;
}

function initialEditorDraft(params, ownerRef, storeName) {
  if (params.template) {
    try { return { draft: createStarterDraft(params.template, storeName ? { title: storeName } : {}), error: "" }; }
    catch { return { draft: null, error: "That template is not in the approved free catalogue. Choose another template." }; }
  }
  return { draft: readDraft(ownerRef) || createStarterDraft("ST-FREE-001"), error: "" };
}

// ---------------------------------------------------------------- WEB-003 template gallery
function TemplateGallery({ back, go, ctx, vendor }) {
  const [category, setCategory] = useState("ALL");
  const [query, setQuery] = useState("");
  const ownerRef = ownerRefFor(ctx);
  const list = useMemo(() => filterTemplates({ category, query }), [category, query]);
  const savedDraft = readDraft(ownerRef);
  return (
    <Page id="WEB003" bare className="site-studio-page">
      <div className="site-studio-workflow">
        <Head title="Choose a website template" onBack={back} pill={<ZPill>15 free layouts</ZPill>} />
        <ZNote kind="info"><span>Choose a layout, customize its structure, preview the draft and save it on this device. This does not publish a public website or buy a domain.</span></ZNote>
        {savedDraft && <ZCard className="site-studio-saved-draft"><div><ZPill kind="ok">Saved on this device</ZPill><h2>{savedDraft.title}</h2><p className="muted">Continue editing this private draft for {vendor.businessName || "your store"}.</p></div><ZBtn full={false} onClick={() => go("WEB008", {})}>Continue saved draft</ZBtn></ZCard>}
        {!ownerRef && <ZNote kind="lock">Your session is changing. Reopen My Store before loading or saving a website draft.</ZNote>}
        <ZField label="Search templates"><ZInput value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or category" /></ZField>
        <ZChips items={categoryChips()} value={category} onChange={setCategory} scroll />
        {list.length ? (
          <div className="site-studio-template-grid">
            {list.map((t) => {
              const source = resolveGalleryPreviewSource(t.id, Boolean(resolveCanonicalRenderer(t.id)));
              const sourceLabel = source.kind === "product-studio" ? "Product Studio · mapped" : source.kind === "canonical" ? "Dedicated preview" : "Generic preview";
              return <article key={t.id} className="site-studio-template-card" data-template-id={t.id} data-preview-source={source.kind}>
                <div className="site-studio-template-card__art"><TemplateThumbnail template={t} /></div>
                <div className="site-studio-template-card__content">
                  <div className="site-studio-template-card__meta"><ZPill>{sourceLabel}</ZPill><span>{t.category.toLowerCase()}</span></div>
                  <h2>{t.name}</h2>
                  <p>{t.layout.length} sections · free</p>
                  <ZBtn kind="sec" full={false} disabled={!ownerRef} onClick={() => go("WEB008", { template: t.id })}>Use template</ZBtn>
                </div>
              </article>;
            })}
          </div>
        ) : (
          <ZCard><p>No template matches “{query}”. Try another word or clear the category.</p>
            <ZBtn kind="sec" full={false} onClick={() => { setQuery(""); setCategory("ALL"); }}>Clear filters</ZBtn></ZCard>
        )}
      </div>
    </Page>
  );
}

export const WEB003 = ({ back, go, ctx }) => <VendorGate ctx={ctx} go={go}>{vendor => <TemplateGallery back={back} go={go} ctx={ctx} vendor={vendor} />}</VendorGate>;

function GenericSitePreview({ draft, preview }) {
  return <article className="site-studio-generic-preview" data-theme={draft.theme} aria-label="Website draft preview">
    <header><span className="site-studio-preview-brand">{draft.title || "Your store"}</span><span className="site-studio-preview-tag">Generic preview · not published</span></header>
    {preview.sections.map((section, index) => <section key={section.id} className={index === 0 ? "site-studio-preview-hero" : ""}>
      <small>{SECTION_LABELS[section.type] || section.type}</small>
      <h3>{section.heading || "Section heading"}</h3>
      <p>{section.type === "productGrid" ? "Your published Shop products can appear here after a website publishing contract is approved." : "Illustrative draft content. Edit the section structure and headings in Site Studio."}</p>
    </section>)}
    <footer>{draft.title || "Your store"} · Website draft preview</footer>
  </article>;
}

// ---------------------------------------------------------------- WEB-008 structured page editor
function SiteDraftEditor({ back, go, params = {}, ctx, vendor }) {
  const ownerRef = ownerRefFor(ctx);
  const storeName = String(vendor.businessName || "").trim();
  const editorScope = JSON.stringify([ownerRef, params.template || "saved", storeName]);
  const [editorState, setEditorState] = useState(() => ({ scope: editorScope, ...initialEditorDraft(params, ownerRef, storeName) }));
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [dirty, setDirty] = useState(false);
  const [replaceSavedDraft, setReplaceSavedDraft] = useState(false);
  const [addType, setAddType] = useState("text");
  const activeState = editorState.scope === editorScope ? editorState : { scope: editorScope, ...initialEditorDraft(params, ownerRef, storeName) };
  const draft = activeState.draft || createStarterDraft("ST-FREE-001");
  const activeDraft = activeState.draft;
  const effectiveDirty = editorState.scope === editorScope && dirty;
  useDirtyGuard(effectiveDirty);

  useEffect(() => {
    setEditorState({ scope: editorScope, ...initialEditorDraft(params, ownerRef, storeName) });
    setDirty(false);
    setErr("");
    setSaved("");
    setReplaceSavedDraft(false);
  }, [editorScope]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardedGo = (screen, nextParams = {}) => {
    const area = zenActiveArea();
    if (!area || !zenPushInActive(area, screen, nextParams)) go(screen, nextParams);
  };

  const apply = (command) => {
    if (!ownerRef || ownerRefFor(ctx) !== ownerRef || !activeDraft) {
      setErr("Your session changed. Reopen this page before editing the draft.");
      return;
    }
    const result = tryAction(activeDraft, command);
    if (result.ok) {
      setEditorState({ scope: editorScope, draft: result.draft, error: "" });
      setErr(""); setSaved(""); setDirty(true);
    } else setErr(result.message);
  };
  const persistDraft = () => {
    if (!activeDraft) return setErr(activeState.error || "Choose a template before saving.");
    if (!ownerRef || ownerRefFor(ctx) !== ownerRef) return setErr("Your session changed. Reopen My Store before saving this draft.");
    if (!activeDraft.title.trim()) return setErr("Please enter a page title before saving.");
    if (activeDraft.sections.some(section => !section.heading.trim())) return setErr("All section headings must have text before saving.");
    const ok = writeStoredDraft(store(), activeDraft, ownerRef);
    if (!ok) return setErr("This device cannot keep drafts right now. Copy your text somewhere safe before leaving.");
    if (ownerRefFor(ctx) !== ownerRef) return setErr("Your session changed. Reopen My Store before continuing.");
    setDirty(false);
    setReplaceSavedDraft(false);
    setSaved("Draft saved on this device under your signed-in account. It is not synced or public.");
  };
  const save = () => {
    if (!activeDraft) return setErr(activeState.error || "Choose a template before saving.");
    if (!ownerRef || ownerRefFor(ctx) !== ownerRef) return setErr("Your session changed. Reopen My Store before saving this draft.");
    if (!activeDraft.title.trim()) return setErr("Please enter a page title before saving.");
    if (activeDraft.sections.some(section => !section.heading.trim())) return setErr("All section headings must have text before saving.");
    // Selecting a fresh gallery template creates a candidate draft. Keep the current one until the seller explicitly approves replacing it.
    if (params.template && readDraft(ownerRef)) {
      setErr("");
      setReplaceSavedDraft(true);
      return;
    }
    persistDraft();
  };
  const rows = editorRows(draft);
  const preview = useMemo(() => { try { return getPreviewModel(draft); } catch { return null; } }, [draft]);
  const hasCanonicalPreview = Boolean(activeDraft && resolveCanonicalRenderer(activeDraft.templateId) &&
    activeDraft.title.length <= 80 && activeDraft.sections.every(section => section.heading.length <= 80));

  return (
    <Page id="WEB008" bare className="site-studio-page site-studio-page--editor">
      <div className="site-studio-workflow site-studio-workflow--editor">
        <Head title="Customize your website draft" onBack={back} pill={<ZPill>Draft only</ZPill>} />
        {activeState.error && <ZNote kind="err" icon={ZI.alert}>{activeState.error}</ZNote>}
        {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
        {saved && !effectiveDirty && <ZNote kind="info"><span>{saved}</span></ZNote>}
        {effectiveDirty && <ZNote kind="info"><span>You have unsaved changes.</span></ZNote>}
        <ZNote kind="info">This draft is separate from your Shop product inventory and the shared storefront presentation. Nothing here publishes, configures a domain, or enables checkout.</ZNote>
        {activeDraft ? <>
          <div className="site-studio-editor-layout">
            <main className="site-studio-canvas-column">
              <ZSection title="Website canvas · visible sections only">
                <ZNote kind="info">Preview copy is illustrative. It is not a published site or live checkout.</ZNote>
                {!hasCanonicalPreview && preview && <ZNote kind="lock">This generic preview shows the draft structure only. A matching visual renderer is not available for this template yet.</ZNote>}
                {preview && hasCanonicalPreview
                  ? <CanonicalStudioRenderer draft={draft} />
                  : preview ? <GenericSitePreview draft={draft} preview={preview} /> : <ZCard><p>Preview is unavailable until this draft is valid.</p></ZCard>}
              </ZSection>
            </main>
            <aside className="site-studio-controls-panel" aria-label="Website editing controls">
              <ZSection title="Page settings">
                <ZCard>
                  <ZField label="Page title"><ZInput value={draft.title} maxLength={100} onChange={(e) => apply({ type: "SET_TITLE", value: e.target.value })} /></ZField>
                  <ZField label="Look"><ZChips className="site-studio-look-picker" items={Object.entries(THEME_LABELS)} value={draft.theme} onChange={(v) => apply({ type: "SET_THEME", value: v })} /></ZField>
                </ZCard>
              </ZSection>
              <ZSection title="Sections">
                <ZList>{rows.map((row, index) => (
                  <div key={row.id} className="zk-row site-studio-section-editor">
                    <small>{row.typeLabel}{row.visible ? "" : " · hidden"}</small>
                    <ZInput aria-label={`Heading for ${row.typeLabel} section ${index + 1}`} value={row.heading} maxLength={100}
                      onChange={(e) => apply({ type: "SET_SECTION_HEADING", sectionId: row.id, value: e.target.value })} />
                    <span className="site-studio-section-actions">
                      <ZBtn kind="sec" full={false} disabled={!row.canUp} onClick={() => apply({ type: "MOVE_SECTION", sectionId: row.id, toIndex: index - 1 })}>Move up</ZBtn>
                      <ZBtn kind="sec" full={false} disabled={!row.canDown} onClick={() => apply({ type: "MOVE_SECTION", sectionId: row.id, toIndex: index + 1 })}>Move down</ZBtn>
                      <ZBtn kind="sec" full={false} onClick={() => apply({ type: "SET_SECTION_VISIBILITY", sectionId: row.id, visible: !row.visible })}>{row.visible ? "Hide" : "Show"}</ZBtn>
                      <ZBtn kind="sec" full={false} disabled={!row.canRemove} onClick={() => apply({ type: "REMOVE_SECTION", sectionId: row.id })}>Remove</ZBtn>
                    </span>
                  </div>
                ))}</ZList>
                <ZCard>
                  <ZField label="Add a section">
                    <select aria-label="Add a section" value={addType} onChange={(e) => setAddType(e.target.value)} className="zk-input">
                      {addSectionOptions().map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </ZField>
                  <ZBtn kind="sec" onClick={() => apply({ type: "ADD_SECTION", sectionType: addType })}>Add section</ZBtn>
                </ZCard>
              </ZSection>
            </aside>
          </div>
          <div className="site-studio-footer-actions">
            <ZBtn disabled={!effectiveDirty || !ownerRef} onClick={save}>Save draft on this device</ZBtn>
            <ZBtn kind="sec" onClick={() => guardedGo("WEB003", {})}>Choose another template</ZBtn>
            <ZBtn kind="sec" onClick={() => guardedGo("BZ06", {})}>Back to My Store</ZBtn>
          </div>
        </> : <ZCard><ZNote kind="err">Choose a valid free template to start a website draft.</ZNote><ZBtn onClick={() => go("WEB003", {})}>Choose a template</ZBtn></ZCard>}
      </div>
      {replaceSavedDraft && <ZSheet title="Replace saved website draft?" sub="This account already has a saved draft on this device." onClose={() => setReplaceSavedDraft(false)}>
        <ZNote kind="lock">Saving this new template will replace “{readDraft(ownerRef)?.title || "your saved website draft"}”. The saved draft will no longer be available on this device.</ZNote>
        <div className="zk-confirm">
          <ZBtn kind="sec" onClick={() => setReplaceSavedDraft(false)}>Keep saved draft</ZBtn>
          <ZBtn kind="danger" onClick={persistDraft}>Replace saved draft</ZBtn>
        </div>
      </ZSheet>}
    </Page>
  );
}

export const WEB008 = ({ back, go, params = {}, ctx }) => <VendorGate ctx={ctx} go={go}>{vendor => <SiteDraftEditor back={back} go={go} params={params} ctx={ctx} vendor={vendor} />}</VendorGate>;

export const SITE_STUDIO_SCREENS = { WEB003, WEB008 };
export const SITE_STUDIO_KEY = DRAFT_KEY;
export { reasonFor, getDraftKey, clearStoredDraft };

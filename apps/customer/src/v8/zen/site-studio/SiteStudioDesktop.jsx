// Zen V2 WBD-001 Website editor, desktop layout (Q-012-A4). Three panes: sections, canvas, inspector. Stacks on narrow screens.
// Uses the same server-backed draft as WEB-008 (studioDraftHook.jsx), so saving, conflicts, versions and account scope are identical.
import { useMemo, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZNote, ZPill, ZChips, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head, Skel } from "../home/homeShared.jsx";
import { editorRows, addSectionOptions, THEME_LABELS, SECTION_LABELS } from "./siteStudioView.mjs";
import { useStudioSpace, OrgPicker, SignInGate, DraftText } from "./SiteStudio.jsx";
import { useStudioDraft } from "./studioDraftHook.jsx";

const LAYOUT_CSS = `
.wbd1{display:grid;gap:12px;grid-template-columns:1fr}
.wbd1 > *{min-width:0}
@media (min-width:1024px){.wbd1{grid-template-columns:260px minmax(0,1fr) 300px}}
.wbd1-canvas{display:grid;gap:10px}
.wbd1-block{border:1px solid #c9d3e6;border-radius:12px;padding:12px;background:transparent;text-align:left;cursor:pointer;color:inherit;width:100%}
.wbd1-block[aria-pressed="true"]{outline:2px solid #2563eb;outline-offset:2px}
.wbd1-block.hidden{opacity:.5}
`;

export const WBD001 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const code = typeof params.code === "string" && params.code ? params.code : null;
  const d = useStudioDraft({ ctx, space: sp.space, code, user: sp.user });
  const { view, dirty, online } = d;
  useDirtyGuard(dirty);
  const [selId, setSelId] = useState(null);
  const [addType, setAddType] = useState("text");
  const draft = view.status === "ready" ? view.draft : null;
  const rows = useMemo(() => (draft ? editorRows(draft) : []), [draft]);
  const sel = rows.find((r) => r.id === selId) || rows[0] || null;
  const busy = view.busy === true;
  const apply = (command) => d.edit(command);

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WBD001" title="Website editor" text="Sign in to edit a website draft. Your draft is kept for your account only." />;

  const chrome = (children) => (
    <Page id="WBD001" bare>
      <style>{LAYOUT_CSS}</style>
      <Head title="Website editor" onBack={back} pill={<ZPill>{view.status === "ready" ? (dirty ? "Unsaved" : "Saved") : "Draft"}</ZPill>} />
      {!online && <ZNote kind="err" icon={ZI.alert}><span role="status">You're offline. Changes stay on this screen until you reconnect; nothing is sent.</span></ZNote>}
      {children}
    </Page>
  );

  if (!code) return chrome(<ZCard><p>Choose a template to start a draft.</p></ZCard>);
  if (sp.status === "loading" || sp.status === "idle" || view.status === "loading") return chrome(<Skel h={240} />);
  if (sp.status === "none" || sp.status === "error") return chrome(<ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>);
  if (!sp.space) return chrome(<OrgPicker spaces={sp.spaces} go={go} to="WBD001" params={{ code }} />);
  if (view.status === "error") return chrome(<ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={d.reload}>Try again</ZBtn></ZCard>);

  return chrome(
    <>
      <ZNote kind="info"><span>Desktop editor. It also works on a phone, with the panes stacked. Nothing is published.</span></ZNote>
      {view.error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{view.error}</span></ZNote>}
      {view.note && <ZNote kind="info"><span role="status">{view.note}</span></ZNote>}
      <span style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <ZBtn disabled={!dirty || busy || !online} onClick={d.save}>{busy ? "Saving…" : "Save draft"}</ZBtn>
        <ZBtn kind="sec" full={false} disabled={!dirty || busy} onClick={d.discard}>Discard unsaved changes</ZBtn>
        <ZBtn kind="sec" full={false} disabled={busy} onClick={d.reload}>Reload latest version</ZBtn>
      </span>
      <div className="wbd1">
        <section aria-label="Sections pane">
          <ZCard>
            <b>Sections</b>
            {rows.map((r, i) => (
              <div key={r.id} style={{ display: "grid", gap: 6, padding: "8px 0", borderBottom: "1px solid #e4e9f4" }}>
                <button type="button" aria-pressed={sel && sel.id === r.id} className="zk-link" style={{ textAlign: "left" }} onClick={() => setSelId(r.id)}>
                  {r.heading}{r.visible ? "" : " (hidden)"} <small>· {r.typeLabel}</small>
                </button>
                <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <ZBtn kind="sec" full={false} disabled={!r.canUp} onClick={() => apply({ type: "MOVE_SECTION", sectionId: r.id, toIndex: i - 1 })}>Up</ZBtn>
                  <ZBtn kind="sec" full={false} disabled={!r.canDown} onClick={() => apply({ type: "MOVE_SECTION", sectionId: r.id, toIndex: i + 1 })}>Down</ZBtn>
                  <ZBtn kind="sec" full={false} disabled={!r.canRemove} onClick={() => apply({ type: "REMOVE_SECTION", sectionId: r.id })}>Remove</ZBtn>
                </span>
              </div>
            ))}
            <ZField label="Add a section">
              <select aria-label="Add a section" value={addType} onChange={(e) => setAddType(e.target.value)} className="zk-input">
                {addSectionOptions().map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </ZField>
            <ZBtn kind="sec" onClick={() => apply({ type: "ADD_SECTION", sectionType: addType })}>Add section</ZBtn>
          </ZCard>
        </section>

        <section aria-label="Canvas">
          <ZCard>
            <div className="wbd1-canvas">
              {rows.length ? rows.map((r) => (
                <button key={r.id} type="button" aria-pressed={sel && sel.id === r.id} className={`wbd1-block${r.visible ? "" : " hidden"}`} onClick={() => setSelId(r.id)}>
                  <b>{r.heading}</b> <small>· {SECTION_LABELS[r.type] || r.type}{r.visible ? "" : " · hidden"}</small>
                </button>
              )) : <p>No sections yet.</p>}
            </div>
          </ZCard>
        </section>

        <section aria-label="Inspector">
          <ZCard>
            <DraftText label="Page title" value={draft.title} onCommit={(t) => apply({ type: "SET_TITLE", value: t })} />
            <ZField label="Look"><ZChips items={Object.entries(THEME_LABELS)} value={draft.theme} onChange={(v) => apply({ type: "SET_THEME", value: v })} /></ZField>
            {sel ? (
              <>
                <DraftText key={sel.id} label={`Heading, ${sel.typeLabel} section`} value={sel.heading}
                  onCommit={(t) => apply({ type: "SET_SECTION_HEADING", sectionId: sel.id, value: t })} />
                <ZBtn kind="sec" full={false} onClick={() => apply({ type: "SET_SECTION_VISIBILITY", sectionId: sel.id, visible: !sel.visible })}>
                  {sel.visible ? "Hide this section" : "Show this section"}
                </ZBtn>
              </>
            ) : <p>Select a section to edit it.</p>}
          </ZCard>
        </section>
      </div>
    </>
  );
};

export const DESKTOP_SCREENS = { WBD001 };

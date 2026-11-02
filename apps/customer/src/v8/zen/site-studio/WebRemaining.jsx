// Zen V2 remaining Website and Website-builder screens (Q-012-A5): WEB-009..018 and WBD-003..009.
// Website Studio drafts use the Studio contract only (the legacy /web/* mutation routes refuse Studio drafts with 409 STUDIO_EDITOR_REQUIRED).
// Anything the contract does not support is an honest unavailable state: no publishing, no domain search or purchase, no DNS, no payments,
// no analytics, no SEO fields. Screens are Zen V2 proposals pending visual review.
import { useMemo, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZList, ZRow, ZNote, ZSection, ZPill, ZChips, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head, Skel } from "../home/homeShared.jsx";
import { SECTION_LABELS, THEME_LABELS, editorRows, addSectionOptions } from "./siteStudioView.mjs";
import * as S from "./siteStudioApi.mjs";
import { useStudioSpace, OrgPicker, SignInGate, DraftText, when } from "./SiteStudio.jsx";
import { useStudioDraft } from "./studioDraftHook.jsx";
import { MiniPage } from "./SiteStudioTheme.jsx";
import { PENDING_VISUAL } from "./extModel.mjs";

const Pending = () => <ZNote kind="info"><span>{PENDING_VISUAL}</span></ZNote>;
const Off = ({ children }) => <ZBtn kind="sec" full={false} disabled>{children}</ZBtn>;
const Unavailable = ({ text }) => <ZNote kind="err" icon={ZI.alert}><span>{text}</span></ZNote>;

// Shared gate for screens that need one saved Studio draft. Returns { gate } while not ready, or { d, draft, sp } when ready.
function useDraftScreen({ ctx, params }) {
  const sp = useStudioSpace(ctx, params);
  const code = typeof params.code === "string" && params.code ? params.code : null;
  const d = useStudioDraft({ ctx, space: sp.space, code, user: sp.user });
  return { sp, code, d };
}

function DraftFrame({ id, title, ctx, go, params, back, pill = "Draft", children }) {
  const { sp, code, d } = useDraftScreen({ ctx, params });
  const view = d.view;
  useDirtyGuard(d.dirty);
  const chrome = (body) => <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>{pill}</ZPill>} /><Pending />{body}</Page>;
  if (!sp.user) return <SignInGate ctx={ctx} back={back} id={id} title={title} text="Sign in to see your organisation's website drafts. Drafts are kept for your account only." />;
  if (!code) return chrome(<ZCard><p>Choose a site draft first.</p><ZBtn kind="sec" full={false} onClick={() => go("WEB001", {})}>Open My website</ZBtn></ZCard>);
  if (sp.status === "loading" || sp.status === "idle" || view.status === "loading") return chrome(<Skel h={160} />);
  if (sp.status === "none" || sp.status === "error") return chrome(<ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>);
  if (!sp.space) return chrome(<OrgPicker spaces={sp.spaces} go={go} to={id} params={{ code }} />);
  if (view.status === "error") return chrome(<ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={d.reload}>Try again</ZBtn></ZCard>);
  const Body = children; // rendered as a component, so its hooks always run in their own fiber
  return chrome(<Body d={d} view={view} space={sp.space} code={code} go={go} />);
}

// ---------------------------------------------------------------- WEB-009 Add section (Studio)
export const WEB009 = (p) => (
  <DraftFrame id="WEB009" title="Add section" pill="Draft" {...p}>
    {function Add({ d, view, code, go, space }) {
      const draft = view.draft; const [type, setType] = useState("text"); const rows = editorRows(draft);
      const add = () => d.edit({ type: "ADD_SECTION", sectionType: type });
      return <>
        {view.error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{view.error}</span></ZNote>}
        {view.note && <ZNote kind="info"><span role="status">{view.note}</span></ZNote>}
        <ZSection title={`Sections now · ${rows.length} of 24`}>
          <ZList>{rows.map((r) => <ZRow key={r.id} icon={ZI.doc} title={r.heading} sub={`${r.typeLabel}${r.visible ? "" : " · hidden"}`} />)}</ZList>
        </ZSection>
        <ZCard>
          <ZField label="Section type"><select aria-label="Section type" className="zk-input" value={type} onChange={(e) => setType(e.target.value)}>
            {addSectionOptions().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></ZField>
          <ZBtn kind="sec" full={false} disabled={view.busy || rows.length >= 24} onClick={add}>Add section</ZBtn>
          <ZBtn disabled={!d.dirty || view.busy} onClick={d.save}>Save draft</ZBtn>
          {rows.length >= 24 && <p><small>A page can have up to 24 sections.</small></p>}
        </ZCard>
        <ZBtn kind="sec" onClick={() => go("WEB008", { code, space })}>Back to page editor</ZBtn>
      </>;
    }}
  </DraftFrame>
);

// ---------------------------------------------------------------- WEB-010 Pages & menu (Studio drafts are single-page)
export const WEB010 = (p) => (
  <DraftFrame id="WEB010" title="Pages & menu" {...p}>
    {({ view, code, go, space }) => (
      <>
        <ZSection title="Pages">
          <ZList><ZRow icon={ZI.doc} title={view.draft.title || "Home"} sub="Home · in menu" right={<small>Start page</small>} /></ZList>
        </ZSection>
        <Unavailable text="Website Studio drafts have one page. Adding pages, menu order and page removal are not available yet." />
        <ZBtn kind="sec" onClick={() => go("WEB008", { code, space })}>Edit the page</ZBtn>
      </>
    )}
  </DraftFrame>
);

// ---------------------------------------------------------------- WEB-011 Choose your domain / WEB-012 Buy a domain / WEB-013 / WEB-014
export const WEB011 = ({ back, go }) => (
  <Page id="WEB011" bare>
    <Head title="Choose your domain" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="Domain search is not available yet. No domain is searched, reserved or bought from this screen." />
    <ZField label="Domain name"><input className="zk-input" disabled aria-label="Domain name" placeholder="yourname.com" /></ZField>
    <Off>Search domains (not available yet)</Off>
    <ZBtn kind="sec" full={false} onClick={() => go("WEB013", {})}>Connect a domain I already own</ZBtn>
  </Page>
);
export const WEB012 = ({ back }) => (
  <Page id="WEB012" bare>
    <Head title="Buy a domain" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="Buying domains is not available. Nothing is charged, reserved or registered from this app." />
    <Off>Buy domain (not available yet)</Off>
  </Page>
);
export const WEB013 = ({ back, go }) => (
  <Page id="WEB013" bare>
    <Head title="Connect my own domain" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <ZCard>
      <p>Connecting a domain you already own needs ownership proof first. The steps are shown on the domain ownership screen; nothing is changed at your DNS provider from HOWDI.</p>
      <ZBtn kind="sec" full={false} onClick={() => go("EXT-0033", {})}>See ownership proof steps</ZBtn>
    </ZCard>
    <Unavailable text="Connecting a domain is not available yet. No DNS record is created or checked from this screen." />
  </Page>
);
export const WEB014 = ({ back }) => (
  <Page id="WEB014" bare>
    <Head title="Domain & SSL status" onBack={back} pill={<ZPill>Not connected</ZPill>} />
    <Pending />
    <ZCard><p><b>Domain:</b> not connected</p><p><b>Certificate (SSL):</b> not applicable: no site is published</p></ZCard>
  </Page>
);

// ---------------------------------------------------------------- WEB-015 SEO & sharing (Studio drafts have no SEO fields yet)
export const WEB015 = (p) => (
  <DraftFrame id="WEB015" title="SEO & sharing" {...p}>
    {({ view }) => (
      <>
        <Unavailable text="Search and sharing text (title, description, preview image) is not part of the Website Studio draft yet. Nothing here is saved." />
        <ZCard>
          <p><small>What would be shared, from the current draft:</small></p>
          <p><b>Title</b>: {view.draft.title}</p>
          <p><b>Sections</b>: {view.draft.sections.filter((s) => s.visible).map((s) => s.heading).join(" · ") || "none visible"}</p>
        </ZCard>
        <ZField label="Description (not saved)"><textarea className="zk-input" disabled aria-label="Description (not saved)" rows={3} /></ZField>
        <Off>Save search text (not available yet)</Off>
      </>
    )}
  </DraftFrame>
);

// ---------------------------------------------------------------- WEB-016 Preview on devices (read-only, saved draft)
export const WEB016 = (p) => (
  <DraftFrame id="WEB016" title="Preview on devices" {...p}>
    {({ view }) => {
      const headings = view.draft.sections.filter((s) => s.visible).map((s) => s.heading);
      const devices = [["Phone", 390], ["Tablet", 768], ["Desktop", 1280]];
      return <>
        <ZNote kind="info"><span>Preview of the saved draft at three widths. Unsaved edits are not shown. Nothing is published.</span></ZNote>
        {devices.map(([name, w]) => (
          <ZSection key={name} title={`${name} · ${w} px`}>
            <div style={{ width: `min(${w}px, 100%)`, maxWidth: "100%", border: "1px solid #c9d3e6", borderRadius: 12, overflow: "hidden" }}>
              <MiniPage token={view.draft.theme} title={view.draft.title} headings={headings} />
            </div>
          </ZSection>
        ))}
      </>;
    }}
  </DraftFrame>
);

// ---------------------------------------------------------------- WEB-017 Publish & versions (versions are real; publishing is not)
export const WEB017 = (p) => (
  <DraftFrame id="WEB017" title="Publish & versions" {...p}>
    {({ d, view }) => (
      <>
        <Unavailable text="Publishing is not available yet. Nothing is published, and this site is not visible to anyone outside your organisation." />
        <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <ZBtn kind="sec" full={false} disabled={view.dirty || view.busy} onClick={d.checkpoint}>Save checkpoint</ZBtn>
          <ZBtn kind="sec" full={false} onClick={() => { d.setShowHistory(true); d.loadVersions(); }}>{d.showHistory ? "Refresh versions" : "Show versions"}</ZBtn>
        </span>
        {view.dirty && <p><small>Save your changes before making a checkpoint.</small></p>}
        {view.note && <ZNote kind="info"><span role="status">{view.note}</span></ZNote>}
        {view.error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{view.error}</span></ZNote>}
        {d.showHistory && view.versionsStatus === "loading" && <Skel h={40} />}
        {d.showHistory && view.versionsStatus === "error" && <p role="alert">{view.versionsError}</p>}
        {d.showHistory && view.versionsStatus === "ready" && (view.versions && view.versions.length ? (
          <ZList>{view.versions.map((v) => (
            <ZRow key={v.number} icon={ZI.doc} title={`Version ${v.number}`} sub={`${v.note || "Checkpoint"} · ${when(v.created_at)}`}
              right={<ZBtn kind="sec" full={false} disabled={view.dirty || view.busy} onClick={() => d.restore(v.number)}>Restore</ZBtn>} />
          ))}</ZList>
        ) : <p><small>No checkpoints yet.</small></p>)}
        <Off>Publish site (not available yet)</Off>
      </>
    )}
  </DraftFrame>
);

// ---------------------------------------------------------------- WEB-018 / WBD-005 Website analytics & orders (not available)
export const WEB018 = ({ back }) => (
  <Page id="WEB018" bare>
    <Head title="Website analytics & orders" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="Visitor analytics and website orders are not available yet. No visits are counted and no orders are taken." />
  </Page>
);
export const WBD005 = ({ back }) => (
  <Page id="WBD005" bare>
    <Head title="Website analytics" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="Website analytics are not available yet. Nothing is measured or reported from this screen." />
  </Page>
);

// ---------------------------------------------------------------- WBD-003 Theme detail & licence (free looks)
export const WBD003 = ({ back, params = {}, go }) => {
  const token = typeof params.theme === "string" && THEME_LABELS[params.theme] ? params.theme : "zen-blue-light";
  return (
    <Page id="WBD003" bare>
      <Head title={THEME_LABELS[token]} onBack={back} pill={<ZPill>Free</ZPill>} />
      <Pending />
      <ZSection title="Preview"><MiniPage token={token} title="Your site" headings={["Welcome", "About us"]} /></ZSection>
      <ZCard>
        <p><b>Licence:</b> HOWDI starter draft licence (free)</p>
        <p><b>Price:</b> free. No payment is taken.</p>
        <p><small>Premium themes and their licences are not available yet.</small></p>
      </ZCard>
      <ZBtn kind="sec" full={false} onClick={() => go("WBD002", params.space ? { space: params.space } : {})}>Back to theme store</ZBtn>
    </Page>
  );
};

// ---------------------------------------------------------------- WBD-004 Domain manager (hub of the domain screens; changes nothing)
export const WBD004 = ({ back, go }) => (
  <Page id="WBD004" bare>
    <Head title="Domain manager" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="No domains are managed in the app yet. Nothing is bought, changed or verified from here." />
    <ZList>
      <ZRow icon={ZI.doc} title="Choose your domain" sub="Search is not available yet" right={<ZBtn kind="sec" full={false} onClick={() => go("WEB011", {})}>Open</ZBtn>} />
      <ZRow icon={ZI.doc} title="Connect my own domain" sub="Ownership proof steps" right={<ZBtn kind="sec" full={false} onClick={() => go("WEB013", {})}>Open</ZBtn>} />
      <ZRow icon={ZI.doc} title="Domain and certificate status" sub="Nothing connected" right={<ZBtn kind="sec" full={false} onClick={() => go("WEB014", {})}>Open</ZBtn>} />
    </ZList>
  </Page>
);

// ---------------------------------------------------------------- WBD-006 Apps & integrations (not available; app build request is a proposal)
export const WBD006 = ({ back, go }) => (
  <Page id="WBD006" bare>
    <Head title="Apps & integrations" onBack={back} pill={<ZPill>Not available</ZPill>} />
    <Pending />
    <Unavailable text="No apps or integrations can be connected yet. Nothing is installed or shared with third parties." />
    <ZBtn kind="sec" full={false} onClick={() => go("EXT-0040", {})}>About branded app requests</ZBtn>
  </Page>
);

// ---------------------------------------------------------------- WBD-007 Theme developer studio (hub of the creator proposals)
export const WBD007 = ({ back, go }) => (
  <Page id="WBD007" bare>
    <Head title="Theme developer studio" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <Pending />
    <ZNote kind="info"><span>Creator tools are proposals. Creator registration and theme submission are not connected yet.</span></ZNote>
    <ZList>{[["EXT-0019", "Creator registration"], ["EXT-0021", "Theme upload validation"], ["EXT-0022", "Schema linter"], ["EXT-0023", "Licence declaration"], ["EXT-0027", "Release notes"], ["EXT-0028", "Buyer support"]].map(([id, t]) => (
      <ZRow key={id} icon={ZI.doc} title={t} sub={id} right={<ZBtn kind="sec" full={false} onClick={() => go(id, {})}>Open</ZBtn>} />
    ))}</ZList>
  </Page>
);

// ---------------------------------------------------------------- WBD-008 / WBD-009 staff-only review screens (site owners cannot use them)
export const WBD008 = ({ back }) => (
  <Page id="WBD008" bare>
    <Head title="Theme marketplace moderation" onBack={back} pill={<ZPill>Staff only</ZPill>} />
    <Pending />
    <Unavailable text="Theme moderation is done by HOWDI staff. Site owners cannot review or approve themes here, and no review queue is shown." />
  </Page>
);
export const WBD009 = ({ back }) => (
  <Page id="WBD009" bare>
    <Head title="Domain & site abuse review" onBack={back} pill={<ZPill>Staff only</ZPill>} />
    <Pending />
    <Unavailable text="Abuse review is done by HOWDI staff. Site owners cannot see reports or take action here." />
  </Page>
);

export const WEB_REST_SCREENS = {
  WEB009, WEB010, WEB011, WEB012, WEB013, WEB014, WEB015, WEB016, WEB017, WEB018,
  WBD003, WBD004, WBD005, WBD006, WBD007, WBD008, WBD009,
};

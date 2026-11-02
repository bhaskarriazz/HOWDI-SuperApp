// Zen V2 theme screens (Q-012-A4): WEB-007 Theme customiser and WBD-002 Theme store (free looks only).
// Only the two backend tokens (zen-blue-light, zen-blue-dark) are saved. Every other option is labelled preview-only: it changes the
// preview on this screen, is never sent to the server, and is discarded when the screen closes. Premium purchase stays disabled.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZRow, ZNote, ZSection, ZChips, ZPill, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head, Skel } from "../home/homeShared.jsx";
import { THEME_LABELS } from "./siteStudioView.mjs";
import * as S from "./siteStudioApi.mjs";
import { useStudioSpace, OrgPicker, SignInGate } from "./SiteStudio.jsx";
import { useStudioDraft } from "./studioDraftHook.jsx";

// Preview colours for each saved token. They describe the preview only; the saved value is the token name.
const TOKEN_PREVIEW = Object.freeze({
  "zen-blue-light": { bg: "#ffffff", fg: "#14213d", accent: "#2563eb" },
  "zen-blue-dark": { bg: "#0f1a2e", fg: "#e6ecf8", accent: "#60a5fa" },
});
export const PREVIEW_ONLY_OPTIONS = Object.freeze({
  accent: { label: "Accent colour", kind: "color", value: "#2563eb" },
  font: { label: "Font", kind: "select", value: "system", choices: [["system", "System font"], ["serif", "Serif"], ["rounded", "Rounded"]] },
  radius: { label: "Corner style", kind: "select", value: "soft", choices: [["soft", "Soft corners"], ["sharp", "Sharp corners"]] },
});

export function MiniPage({ token, title, headings, accent, font, radius }) {
  const base = TOKEN_PREVIEW[token] || TOKEN_PREVIEW["zen-blue-light"];
  const family = font === "serif" ? "Georgia, serif" : font === "rounded" ? "ui-rounded, system-ui, sans-serif" : "system-ui, sans-serif";
  const r = radius === "sharp" ? 0 : 12;
  return (
    <div aria-label="Preview of your site" style={{ background: base.bg, color: base.fg, borderRadius: r, padding: 16, fontFamily: family, display: "grid", gap: 10 }}>
      <b style={{ fontSize: 18 }}>{title || "Untitled site"}</b>
      {headings.map((h, i) => <div key={i} style={{ borderLeft: `3px solid ${accent || base.accent}`, paddingLeft: 10 }}>{h}</div>)}
    </div>
  );
}

// ---------------------------------------------------------------- WEB-007 Theme customiser
export const WEB007 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const code = typeof params.code === "string" && params.code ? params.code : null;
  const d = useStudioDraft({ ctx, space: sp.space, code, user: sp.user });
  const { view, dirty } = d;
  useDirtyGuard(dirty);
  const [preview, setPreview] = useState({ accent: PREVIEW_ONLY_OPTIONS.accent.value, font: "system", radius: "soft" });
  const draft = view.status === "ready" ? view.draft : null;
  const busy = view.busy === true;
  const headings = draft ? draft.sections.filter((s) => s.visible).map((s) => s.heading) : [];

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WEB007" title="Theme customiser" text="Sign in to customise a website draft's look." />;

  const chrome = (children) => (
    <Page id="WEB007" bare>
      <Head title="Theme customiser" onBack={back} pill={<ZPill>{view.status === "ready" ? (dirty ? "Unsaved" : "Saved") : "Draft"}</ZPill>} />
      {children}
      <ZBtn kind="sec" onClick={() => go("WEB008", { code, space: sp.space })} disabled={!code}>Back to page editor</ZBtn>
    </Page>
  );

  if (!code) return chrome(<ZCard><p>Choose a site draft first.</p></ZCard>);
  if (sp.status === "loading" || sp.status === "idle" || view.status === "loading") return chrome(<Skel h={160} />);
  if (sp.status === "none" || sp.status === "error") return chrome(<ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>);
  if (!sp.space) return chrome(<OrgPicker spaces={sp.spaces} go={go} to="WEB007" params={{ code }} />);
  if (view.status === "error") return chrome(<ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={d.reload}>Try again</ZBtn></ZCard>);

  return chrome(
    <>
      <ZNote kind="info"><span>Saved looks: Light and Dark (Zen blue). Other options below are preview-only: they are not saved to your site.</span></ZNote>
      {view.error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{view.error}</span></ZNote>}
      {view.note && <ZNote kind="info"><span role="status">{view.note}</span></ZNote>}
      <ZSection title="Look (saved)">
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
          {Object.entries(THEME_LABELS).map(([token, label]) => (
            <button key={token} type="button" aria-pressed={draft.theme === token} onClick={() => d.edit({ type: "SET_THEME", value: token })}
              style={{ textAlign: "left", padding: 12, borderRadius: 12, border: draft.theme === token ? "2px solid var(--z-accent, #2563eb)" : "1px solid #c9d3e6", background: "transparent", cursor: "pointer", color: "inherit" }}>
              <span style={{ display: "block", height: 28, borderRadius: 6, background: TOKEN_PREVIEW[token].bg, border: "1px solid #c9d3e6", marginBottom: 8 }} />
              <b>{label}</b>
              {draft.theme === token && <small> · selected</small>}
            </button>
          ))}
        </div>
      </ZSection>
      <ZSection title="Options (preview-only, not saved)">
        <ZCard>
          <ZField label={PREVIEW_ONLY_OPTIONS.accent.label}>
            <input type="color" aria-label={PREVIEW_ONLY_OPTIONS.accent.label} value={preview.accent} onChange={(e) => setPreview((p) => ({ ...p, accent: e.target.value }))} />
          </ZField>
          <ZField label={PREVIEW_ONLY_OPTIONS.font.label}>
            <select aria-label={PREVIEW_ONLY_OPTIONS.font.label} className="zk-input" value={preview.font} onChange={(e) => setPreview((p) => ({ ...p, font: e.target.value }))}>
              {PREVIEW_ONLY_OPTIONS.font.choices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </ZField>
          <ZField label={PREVIEW_ONLY_OPTIONS.radius.label}>
            <select aria-label={PREVIEW_ONLY_OPTIONS.radius.label} className="zk-input" value={preview.radius} onChange={(e) => setPreview((p) => ({ ...p, radius: e.target.value }))}>
              {PREVIEW_ONLY_OPTIONS.radius.choices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </ZField>
          <p><small>Preview only: these options are not saved. Logo, custom fonts and brand kits are not available yet.</small></p>
          <ZBtn kind="sec" full={false} disabled>Upload logo (not available yet)</ZBtn>
        </ZCard>
      </ZSection>
      <ZSection title="Preview">
        <MiniPage token={draft.theme} title={draft.title} headings={headings} accent={preview.accent} font={preview.font} radius={preview.radius} />
      </ZSection>
      <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <ZBtn disabled={!dirty || busy} onClick={d.save}>{busy ? "Saving…" : "Save look"}</ZBtn>
        <ZBtn kind="sec" full={false} disabled={!dirty || busy} onClick={d.discard}>Discard look change</ZBtn>
      </span>
    </>
  );
};

// ---------------------------------------------------------------- WBD-002 Theme store (free looks only)
export const WBD002 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const scope = sp.user && sp.space ? `${sp.user.id}|${sp.space}` : null;
  const [cat, setCat] = useState({ scope: null, status: "idle", data: null, error: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setCat({ scope, status: "loading", data: null, error: "" });
    S.apiCatalogue(apiRef.current, sp.space).then((data) => { if (live) setCat({ scope, status: "ready", data, error: "" }); },
      (e) => { if (live) setCat({ scope, status: "error", data: null, error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = cat.scope === scope ? cat : { status: scope ? "loading" : "idle", data: null, error: "" };
  const themes = (view.data && Array.isArray(view.data.themes) ? view.data.themes : []).filter((t) => THEME_LABELS[t]);
  const premiumOff = !view.data || view.data.premium !== "available";

  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WBD002" title="Theme store" text="Sign in to browse looks for your organisation's websites." />;

  return (
    <Page id="WBD002" bare>
      <Head title="Theme store" onBack={back} pill={<ZPill>Free</ZPill>} />
      <ZNote kind="info"><span>Free looks you can use on any starter site. Nothing is bought or charged here.</span></ZNote>
      {sp.status === "loading" || sp.status === "idle" ? <Skel h={64} /> : null}
      {sp.status === "error" && <ZCard><p>We couldn't load your organisations. Try again later.</p></ZCard>}
      {sp.status === "none" && <ZCard><p>You need an organisation to browse looks for websites.</p></ZCard>}
      {sp.status === "ready" && !sp.space && <OrgPicker spaces={sp.spaces} go={go} to="WBD002" params={{}} />}
      {sp.space && (
        <>
          <ZSection title="Free looks">
            {view.status === "loading" && <Skel h={96} />}
            {view.status === "error" && <ZCard><p role="alert">{view.error}</p><ZBtn kind="sec" full={false} onClick={() => setTick((n) => n + 1)}>Try again</ZBtn></ZCard>}
            {view.status === "ready" && (themes.length ? (
              <ZList>{themes.map((t) => (
                <ZRow key={t} icon={ZI.doc} title={THEME_LABELS[t]} sub="Free · Zen V2 look"
                  right={<ZBtn kind="sec" full={false} onClick={() => go("WEB003", { space: sp.space })}>Choose a template</ZBtn>} />
              ))}</ZList>
            ) : <ZCard><p>No free looks are available right now.</p></ZCard>)}
          </ZSection>
          <ZSection title="Premium themes">
            <ZCard>
              <p>{premiumOff ? "Premium themes are not available yet. Nothing is sold, bought or charged in this app." : "Premium themes are listed by the server."}</p>
              <ZBtn kind="sec" full={false} disabled>Buy premium theme (not available)</ZBtn>
            </ZCard>
          </ZSection>
        </>
      )}
    </Page>
  );
};

export const THEME_SCREENS = { WEB007, WBD002 };

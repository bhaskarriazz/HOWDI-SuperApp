// Owner: A1 account-security (ZEN-Z). Account screens of the Home pillar, all backed by real customer routes:
//   G20 Security & recovery  → GET /api/security/sessions/me, GET /api/security/activity/me
//   G21 Audiences & data     → GET/PUT /api/privacy/preferences/me
//   ADR1 Address book        → GET /api/addresses/me, POST /api/addresses, PUT /api/addresses/:id, POST /api/addresses/:id/default, DELETE /api/addresses/:id
//   RW01 Rewards & cashback  → no customer rewards route is connected yet: preview only, nothing is earned, redeemed or saved.
// Every screen shows loading, empty, error (with retry), offline and signed-out states. Nothing is shown as saved until the server confirms it.
import { useEffect, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZPill, ZRow, ZSection, ZToggle, ZRadio, ZField, ZInput, ZChips, ZCheck, ZSheet, ZLink, ZPreviewBanner, useDirtyGuard } from "../../ZenKit.jsx";
import { Page, useApi, errText, clock, Skel } from "../homeShared.jsx";

const SignIn = ({ ctx, what }) => <ZCard><div style={{ display: "grid", gap: 10 }}><b>{what}</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>;
const RetryNote = ({ error, onRetry, what }) => <ZNote kind="err" icon={ZI.alert}>{errText(error, `${what} didn't load.`)} <ZLink onClick={onRetry}>Try again</ZLink></ZNote>;

// ---------------------------------------------------------------- G20 Security & recovery
export function G20({ ctx, go, back }) {
  const S = useApi(ctx, () => ctx.api("/api/security/sessions/me").then((j) => (Array.isArray(j?.sessions) ? j.sessions : [])));
  const A = useApi(ctx, () => ctx.api("/api/security/activity/me?limit=5").then((j) => (Array.isArray(j?.activity) ? j.activity : [])));
  if (S.status === "guest") return <Page id="G20" title="Security & recovery" sub="Devices, sign-ins and recovery" onBack={back}><SignIn ctx={ctx} what="Sign in to see your devices and sign-ins." /></Page>;
  return (
    <Page id="G20" title="Security & recovery" sub="Devices, sign-ins and recovery" onBack={back}>
      <ZSection title="Signed-in devices">
        {S.status === "loading" && S.data == null && <><Skel h={58} /><Skel h={58} /></>}
        {S.status === "error" && <RetryNote error={S.error} onRetry={S.reload} what="Your devices" />}
        {S.data != null && (S.data.length === 0
          ? <ZCard><b>No devices yet</b><small style={{ color: "var(--z-muted)" }}>Devices you sign in on will appear here.</small></ZCard>
          : <ZList>{S.data.map((d) => {
              const mobile = /mobile|phone|tablet/i.test(String(d.device_type || ""));
              const detail = [d.browser, d.os, d.location_label].filter(Boolean).join(" · ");
              return <ZRow key={d.id} icon={mobile ? ZI.phone : ZI.globe} title={d.device_name || "Device"} sub={detail || "Signed in"}
                right={d.is_current ? <ZPill>This device</ZPill> : d.is_active === false ? "Signed out" : clock(d.last_active_at)} />;
            })}</ZList>)}
        <ZNote kind="info">Signing out other devices isn't available yet. If you don't recognise a device, contact support.</ZNote>
        <ZBtn kind="sec" onClick={() => go("G15")}>Contact support</ZBtn>
      </ZSection>
      <ZSection title="Recovery">
        <ZList><ZRow icon={ZI.shield} title="Account recovery" sub="Set up how you get back into your account" chev onClick={() => go("G16")} /></ZList>
      </ZSection>
      <ZSection title="Recent security activity" action="See all" onAction={() => go("G25")}>
        {A.status === "loading" && A.data == null && <Skel h={44} />}
        {A.status === "error" && <RetryNote error={A.error} onRetry={A.reload} what="Recent activity" />}
        {A.data != null && (A.data.length === 0
          ? <ZCard><small style={{ color: "var(--z-muted)" }}>No recent security activity.</small></ZCard>
          : <ZList>{A.data.map((a) => <ZRow key={a.id} icon={ZI.clock} title={a.title || "Account activity"} sub={a.description || a.device_name || ""} right={clock(a.created_at)} />)}</ZList>)}
      </ZSection>
    </Page>
  );
}

// ---------------------------------------------------------------- G21 Audiences & data (account privacy preferences, saved to the account)
const VISIBILITY = [["PRIVATE", "Private", "Only you can see your profile details"], ["HOWDI_ONLY", "HOWDI members", "Visible to signed-in HOWDI members only"]];
const TOGGLES = [
  ["personalized_offers", "Personalised offers", "Use my activity to choose offers"],
  ["personalized_learning", "Personalised learning", "Use my learning activity to suggest courses"],
  ["analytics_enabled", "Usage analytics", "Share anonymous usage data to improve HOWDI"],
  ["marketing_email", "Marketing emails", "News and offers by email"],
  ["marketing_sms", "Marketing texts", "News and offers by text message"],
  ["activity_history_visible", "Activity history on profile", "Show my public activity on my profile"],
];
const normalizePrefs = (p = {}) => ({
  profile_visibility: ["PRIVATE", "HOWDI_ONLY"].includes(String(p.profile_visibility || "").toUpperCase()) ? String(p.profile_visibility).toUpperCase() : "PRIVATE",
  ...Object.fromEntries(TOGGLES.map(([k]) => [k, Boolean(p[k])])),
});

export function G21({ ctx, back, say }) {
  const L = useApi(ctx, () => ctx.api("/api/privacy/preferences/me").then((j) => normalizePrefs(j?.preferences || {})));
  const [form, setForm] = useState(null); const [base, setBase] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { if (L.status === "ready") { setBase(L.data); setForm(L.data); setErr(""); } }, [L.status, L.data]);
  const dirty = Boolean(form && base && JSON.stringify(form) !== JSON.stringify(base));
  useDirtyGuard(dirty);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setBusy(true); setErr("");
    try { const j = await ctx.api("/api/privacy/preferences/me", { method: "PUT", body: form }); const saved = normalizePrefs(j?.preferences || form); setBase(saved); setForm(saved); say("Privacy settings saved"); }
    catch (e) { setErr(errText(e, "Your changes weren't saved.")); }
    finally { setBusy(false); }
  };
  if (L.status === "guest") return <Page id="G21" title="Audiences & data" sub="Who sees your profile and how your data is used" onBack={back}><SignIn ctx={ctx} what="Sign in to change your privacy settings." /></Page>;
  return (
    <Page id="G21" title="Audiences & data" sub="Who sees your profile and how your data is used" onBack={back}>
      {L.status === "loading" && <><Skel h={70} /><Skel h={160} /></>}
      {L.status === "error" && <RetryNote error={L.error} onRetry={L.reload} what="Your privacy settings" />}
      {L.status === "ready" && form && <>
        <ZSection title="Who can see your profile">
          <ZRadio items={VISIBILITY} value={form.profile_visibility} onChange={(v) => set("profile_visibility", v)} />
        </ZSection>
        <ZSection title="Your data and choices">
          <ZList>{TOGGLES.map(([k, label, sub]) => <ZRow key={k} title={label} sub={sub} right={<ZToggle on={form[k]} label={label} onChange={(v) => set(k, v)} />} />)}</ZList>
        </ZSection>
        <ZNote kind="info">These settings apply to your account on every device.</ZNote>
        {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
        <div style={{ display: "grid", gap: 10 }}>
          <ZBtn disabled={!dirty || busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</ZBtn>
          {dirty && <ZBtn kind="sec" disabled={busy} onClick={() => { setForm(base); setErr(""); }}>Discard changes</ZBtn>}
        </div>
      </>}
    </Page>
  );
}

// ---------------------------------------------------------------- ADR1 Address book (saved delivery addresses on the account)
const EMPTY_ADDR = { label: "Home", full_name: "", phone: "", address_line1: "", address_line2: "", landmark: "", city: "", state: "", pincode: "", country: "India", is_default: false };
const LABELS = [["Home", "Home"], ["Work", "Work"], ["Other", "Other"]];
const digits = (s) => String(s || "").replace(/\D/g, "");
export function validateAddress(a) {
  const e = {};
  if (!String(a.full_name || "").trim()) e.full_name = "Enter the name for delivery.";
  if (digits(a.phone).length < 6) e.phone = "Enter a valid mobile number.";
  if (!String(a.address_line1 || "").trim()) e.address_line1 = "Enter the house, flat or building.";
  if (!String(a.city || "").trim()) e.city = "Enter the city.";
  if (!String(a.state || "").trim()) e.state = "Enter the state.";
  if (digits(a.pincode).length < 4) e.pincode = "Enter a valid pincode.";
  return e;
}
const fromAddress = (a) => ({ ...EMPTY_ADDR, ...Object.fromEntries(Object.keys(EMPTY_ADDR).map((k) => [k, a[k] ?? EMPTY_ADDR[k]])), phone: String(a.phone || ""), pincode: String(a.pincode || ""), is_default: Boolean(a.is_default) });
const lines = (a) => [a.address_line1, a.address_line2, a.landmark, [a.city, a.state, a.pincode].filter(Boolean).join(", ")].filter(Boolean);

export function ADR1({ ctx, back, say }) {
  const L = useApi(ctx, () => ctx.api("/api/addresses/me").then((j) => (Array.isArray(j?.addresses) ? j.addresses : [])));
  const [mode, setMode] = useState("list"); // list | form
  const [editing, setEditing] = useState(null); // address being edited, null = new
  const [form, setForm] = useState(EMPTY_ADDR); const [initial, setInitial] = useState(EMPTY_ADDR);
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [removing, setRemoving] = useState(null); const [discard, setDiscard] = useState(false);
  const dirty = mode === "form" && JSON.stringify(form) !== JSON.stringify(initial);
  useDirtyGuard(dirty);
  const list = L.data || [];
  const openNew = () => { const f = { ...EMPTY_ADDR, is_default: list.length === 0 }; setEditing(null); setForm(f); setInitial(f); setErrors({}); setErr(""); setMode("form"); };
  const openEdit = (a) => { const f = fromAddress(a); setEditing(a); setForm(f); setInitial(f); setErrors({}); setErr(""); setMode("form"); };
  const closeForm = () => { if (dirty) setDiscard(true); else setMode("list"); };
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e)); }; // a fixed field stops showing its error
  const save = async () => {
    const e = validateAddress(form); setErrors(e); setErr("");
    if (Object.keys(e).length) return;
    const body = { ...form, phone: digits(form.phone), pincode: digits(form.pincode), address_type: String(form.label || "Home").toUpperCase(), full_name: form.full_name.trim(), address_line1: form.address_line1.trim(), city: form.city.trim(), state: form.state.trim() };
    setBusy(true);
    try {
      if (editing) await ctx.api(`/api/addresses/${encodeURIComponent(editing.id)}`, { method: "PUT", body });
      else await ctx.api("/api/addresses", { method: "POST", body });
      setMode("list"); L.reload(); say("Address saved");
    } catch (x) { setErr(errText(x, "This address wasn't saved.")); }
    finally { setBusy(false); }
  };
  const makeDefault = async (a) => {
    setBusy(true); setErr("");
    try { await ctx.api(`/api/addresses/${encodeURIComponent(a.id)}/default`, { method: "POST", body: {} }); L.reload(); say("Default address updated"); }
    catch (x) { say(errText(x, "The default address wasn't changed.")); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    const a = removing; if (!a) return;
    setBusy(true);
    try { await ctx.api(`/api/addresses/${encodeURIComponent(a.id)}`, { method: "DELETE" }); setRemoving(null); L.reload(); say("Address removed"); }
    catch (x) { setRemoving(null); say(errText(x, "The address wasn't removed.")); }
    finally { setBusy(false); }
  };

  if (L.status === "guest") return <Page id="ADR1" title="Address book" sub="Delivery addresses on your account" onBack={back}><SignIn ctx={ctx} what="Sign in to manage your addresses." /></Page>;

  if (mode === "form") {
    const E = (k) => errors[k];
    return (
      <Page id="ADR1" title={editing ? "Edit address" : "New address"} sub="Delivery addresses on your account" onBack={closeForm}>
        <ZField label="Label"><ZChips items={LABELS} value={form.label} onChange={(v) => set("label", v)} /></ZField>
        <ZField label="Full name" hint={E("full_name")}><ZInput value={form.full_name} autoComplete="name" onChange={(e) => set("full_name", e.target.value)} aria-invalid={Boolean(E("full_name"))} /></ZField>
        <ZField label="Mobile number" hint={E("phone") || "Used by the delivery partner"}><ZInput inputMode="tel" value={form.phone} autoComplete="tel" onChange={(e) => set("phone", e.target.value)} aria-invalid={Boolean(E("phone"))} /></ZField>
        <ZField label="House, flat or building" hint={E("address_line1")}><ZInput value={form.address_line1} autoComplete="address-line1" onChange={(e) => set("address_line1", e.target.value)} aria-invalid={Boolean(E("address_line1"))} /></ZField>
        <ZField label="Area or street (optional)"><ZInput value={form.address_line2} autoComplete="address-line2" onChange={(e) => set("address_line2", e.target.value)} /></ZField>
        <ZField label="Landmark (optional)"><ZInput value={form.landmark} onChange={(e) => set("landmark", e.target.value)} /></ZField>
        <ZField label="City" hint={E("city")}><ZInput value={form.city} autoComplete="address-level2" onChange={(e) => set("city", e.target.value)} aria-invalid={Boolean(E("city"))} /></ZField>
        <ZField label="State" hint={E("state")}><ZInput value={form.state} autoComplete="address-level1" onChange={(e) => set("state", e.target.value)} aria-invalid={Boolean(E("state"))} /></ZField>
        <ZField label="Pincode" hint={E("pincode")}><ZInput inputMode="numeric" value={form.pincode} autoComplete="postal-code" onChange={(e) => set("pincode", e.target.value)} aria-invalid={Boolean(E("pincode"))} /></ZField>
        <ZCheck checked={form.is_default} onChange={(v) => set("is_default", v)}>Use as my default address</ZCheck>
        {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
        <div style={{ display: "grid", gap: 10 }}>
          <ZBtn disabled={busy} onClick={save}>{busy ? "Saving…" : "Save address"}</ZBtn>
          <ZBtn kind="sec" disabled={busy} onClick={closeForm}>Cancel</ZBtn>
        </div>
        {discard && <ZSheet title="Discard changes?" sub="This address hasn't been saved." onClose={() => setDiscard(false)}>
          <div className="zk-confirm"><ZBtn kind="sec" onClick={() => setDiscard(false)}>Keep editing</ZBtn><ZBtn kind="danger" onClick={() => { setDiscard(false); setMode("list"); }}>Discard changes</ZBtn></div>
        </ZSheet>}
      </Page>
    );
  }

  return (
    <Page id="ADR1" title="Address book" sub="Delivery addresses on your account" onBack={back} right={L.status === "ready" ? <ZLink onClick={openNew}>Add address</ZLink> : null}>
      {L.status === "loading" && L.data == null && <><Skel h={120} /><Skel h={120} /></>}
      {L.status === "error" && <RetryNote error={L.error} onRetry={L.reload} what="Your addresses" />}
      {L.data != null && (list.length === 0
        ? <ZCard style={{ display: "grid", gap: 10 }}><b>No saved addresses</b><small style={{ color: "var(--z-muted)" }}>Add an address to use it at checkout and for deliveries.</small><ZBtn onClick={openNew}>Add an address</ZBtn></ZCard>
        : list.map((a) => (
          <ZCard key={a.id} style={{ display: "grid", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><b>{a.label || a.address_type || "Address"}</b>{a.is_default && <ZPill>Default</ZPill>}</div>
            <span>{a.full_name}</span>
            {lines(a).map((l, i) => <small key={i} style={{ color: "var(--z-muted)" }}>{l}</small>)}
            <small style={{ color: "var(--z-muted)" }}>Phone ending {digits(a.phone).slice(-4)}</small>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 4 }}>
              <ZLink onClick={() => openEdit(a)}>Edit</ZLink>
              {!a.is_default && <ZLink onClick={() => makeDefault(a)} disabled={busy}>Set as default</ZLink>}
              <ZLink onClick={() => setRemoving(a)} style={{ color: "var(--z-rtext)" }}>Remove</ZLink>
            </div>
          </ZCard>
        )))}
      {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
      {removing && <ZSheet title="Remove this address?" sub="You can add it again later." onClose={() => setRemoving(null)}>
        <div className="zk-confirm"><ZBtn kind="sec" onClick={() => setRemoving(null)}>Keep address</ZBtn><ZBtn kind="danger" disabled={busy} onClick={remove}>Remove</ZBtn></div>
      </ZSheet>}
    </Page>
  );
}

// ---------------------------------------------------------------- RW01 Rewards & cashback (preview: no customer rewards route is connected yet)
export function RW01({ back, say }) {
  return (
    <Page id="RW01" title="Rewards & cashback" sub="Points and cashback you earn on HOWDI" onBack={back}>
      <ZPreviewBanner>Preview — rewards and cashback aren't connected yet. Nothing is earned, redeemed or saved here.</ZPreviewBanner>
      <ZCard style={{ display: "grid", gap: 6 }}><b>Balance not connected</b><small style={{ color: "var(--z-muted)" }}>Cashback you earn will show here once rewards are connected.</small></ZCard>
      <ZBtn kind="sec" onClick={() => say("Preview — redeeming rewards isn't connected yet")}>Redeem rewards</ZBtn>
    </Page>
  );
}

export const SCREENS = { G20, G21, ADR1, RW01 };

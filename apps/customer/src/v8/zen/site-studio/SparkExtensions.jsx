// Zen V2 Spark extension screens (Q-012-A4): EXT-0019..0044. Approved for implementation as Zen V2 PROPOSALS, pending visual review.
// Most of these have no backend yet. Their data is SYNTHETIC and labelled as such. Nothing is sent, saved, published, bought, charged,
// or changed in DNS. Submit buttons only prepare a local summary and say so. Payment, hosting purchase and DNS actions are disabled.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZRow, ZNote, ZSection, ZPill } from "../ZenKit.jsx";
import { Page, Head } from "../home/homeShared.jsx";
import * as X from "./extModel.mjs";

const NOT_SENT = "Prepared on this screen only. Nothing was sent or saved: no backend is connected for this yet.";
const Pending = () => <ZNote kind="info"><span>{X.PENDING_VISUAL}</span></ZNote>;
const Synthetic = () => <ZNote kind="info" icon={ZI.alert}><span>{X.SYNTHETIC_NOTE}</span></ZNote>;
const Off = ({ children }) => <ZBtn kind="sec" full={false} disabled>{children}</ZBtn>;

function ExtPage({ id, title, pill = "Proposal", back, children }) {
  return (
    <Page id={id} bare>
      <Head title={title} onBack={back} pill={<ZPill>{pill}</ZPill>} />
      <Pending />
      {children}
    </Page>
  );
}

const Checks = ({ items }) => <ZList>{items.map((it) => <ZRow key={it.k} icon={ZI.doc} title={it.k} sub={it.v} />)}</ZList>;

// ---------------------------------------------------------------- Creator marketplace (EXT-0019..0028)
export const EXT0019 = ({ back }) => {
  const [name, setName] = useState(""); const [link, setLink] = useState(""); const [errs, setErrs] = useState({}); const [msg, setMsg] = useState("");
  const submit = () => {
    const n = X.validateDisplayName(name); const l = X.validatePortfolioUrl(link);
    const e = {}; if (!n.ok) e.name = n.message; if (!l.ok) e.link = l.message;
    setErrs(e); setMsg(Object.keys(e).length ? "" : NOT_SENT);
  };
  return (
    <ExtPage id="EXT-0019" title="Creator registration" back={back}>
      <ZSection title="Your creator profile">
        <ZCard>
          <ZField label="Display name"><ZInput value={name} maxLength={60} aria-invalid={errs.name ? "true" : undefined} onChange={(e) => setName(e.target.value)} /></ZField>
          {errs.name && <small role="alert">{errs.name}</small>}
          <ZField label="Portfolio link (optional)"><ZInput value={link} maxLength={200} aria-invalid={errs.link ? "true" : undefined} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></ZField>
          {errs.link && <small role="alert">{errs.link}</small>}
          <ZBtn onClick={submit}>Check and prepare registration</ZBtn>
          {msg && <p role="status"><small>{msg}</small></p>}
        </ZCard>
      </ZSection>
    </ExtPage>
  );
};

export const EXT0020 = ({ back }) => (
  <ExtPage id="EXT-0020" title="Creator storefront and portfolio" back={back}>
    <Synthetic />
    <ZList>{[["Example Studio A", "Creator themes · synthetic"], ["Example Studio B", "Starter layouts · synthetic"], ["Example Studio C", "Portfolio looks · synthetic"]].map(([t, s]) => (
      <ZRow key={t} icon={ZI.users} title={t} sub={s} right={<Off>View (not available)</Off>} />))}</ZList>
  </ExtPage>
);

export const EXT0021 = ({ back }) => (
  <ExtPage id="EXT-0021" title="Theme upload validation details" back={back}>
    <Synthetic />
    <ZSection title="Example checks"><Checks items={[
      { k: "Package structure", v: "Example result: passed" }, { k: "Colour tokens", v: "Example result: uses approved Zen tokens only" },
      { k: "Scripts and external links", v: "Example result: none found" }, { k: "Licence file", v: "Example result: missing (fix before submitting)" }]} /></ZSection>
    <Off>Upload a theme (not available yet)</Off>
  </ExtPage>
);

export const EXT0022 = ({ back }) => (
  <ExtPage id="EXT-0022" title="Theme component schema linter" back={back}>
    <Synthetic />
    <ZSection title="Example findings"><Checks items={[
      { k: "Line 12 · warning", v: "Example: a section type is not in the approved list" },
      { k: "Line 30 · error", v: "Example: a heading is longer than 80 characters" }]} /></ZSection>
    <p><small>Linting runs when a theme is uploaded. The linter is not connected yet.</small></p>
  </ExtPage>
);

export const EXT0023 = ({ back }) => {
  const items = ["I own the rights to this design", "I accept the free-template licence (HOWDI-STARTER-DRAFT)", "I will not add scripts or external tracking"];
  const [ticked, setTicked] = useState(items.map(() => false));
  const [prepared, setPrepared] = useState(false);
  const all = ticked.every(Boolean);
  return (
    <ExtPage id="EXT-0023" title="Template licence declaration" back={back}>
      <ZCard>
        {items.map((t, i) => (
          <label key={t} style={{ display: "flex", gap: 8, padding: "6px 0" }}>
            <input type="checkbox" checked={ticked[i]} onChange={(e) => { setPrepared(false); setTicked((s) => s.map((v, j) => (j === i ? e.target.checked : v))); }} /> {t}
          </label>
        ))}
        <ZBtn disabled={!all} onClick={() => setPrepared(true)}>Prepare declaration</ZBtn>
        {prepared && <p role="status"><small>Declaration prepared on this screen. {NOT_SENT}</small></p>}
        {!prepared && <p><small>All three statements must be ticked. Declarations are not recorded yet.</small></p>}
      </ZCard>
    </ExtPage>
  );
};

export const EXT0024 = ({ back, go }) => (
  <ExtPage id="EXT-0024" title="Free template catalogue" back={back}>
    <ZCard><p>The 15 free starter templates are available now.</p><ZBtn onClick={() => go && go("WEB003", {})}>Open the free catalogue</ZBtn></ZCard>
  </ExtPage>
);

export const EXT0025 = ({ back }) => (
  <ExtPage id="EXT-0025" title="Premium theme purchase confirmation" back={back}>
    <ZNote kind="err" icon={ZI.alert}><span>Purchases are not active. Nothing is charged, and no payment is taken from this screen.</span></ZNote>
    <Off>Confirm purchase (not available)</Off>
  </ExtPage>
);

export const EXT0026 = ({ back }) => (
  <ExtPage id="EXT-0026" title="Theme royalty and sales dashboard" back={back}>
    <ZNote kind="info"><span>No sales are recorded and no payouts are made. This dashboard appears once selling is switched on.</span></ZNote>
  </ExtPage>
);

export const EXT0027 = ({ back }) => (
  <ExtPage id="EXT-0027" title="Theme version release notes" back={back}>
    <Synthetic />
    <ZSection title="Example releases"><Checks items={[
      { k: "Version 1.1 · example", v: "Example note: spacing fixes in the header" }, { k: "Version 1.0 · example", v: "Example note: first release" }]} /></ZSection>
  </ExtPage>
);

export const EXT0028 = ({ back }) => (
  <ExtPage id="EXT-0028" title="Theme buyer support desk" back={back}>
    <Synthetic />
    <ZSection title="Example tickets"><Checks items={[{ k: "Example ticket 1042 · open", v: "Example: a buyer asks how to change the heading colour" }]} /></ZSection>
    <Off>Open a support ticket (not available yet)</Off>
  </ExtPage>
);

// ---------------------------------------------------------------- Custom build and freelancers (EXT-0029..0032)
const BUDGET_SELECT = X.BUDGET_BANDS;
export const EXT0029 = ({ back }) => {
  const [f, setF] = useState({ name: "", description: "", budget: "", deadline: "" });
  const [errs, setErrs] = useState({}); const [msg, setMsg] = useState("");
  const submit = () => { const r = X.validateBuildRequest(f); setErrs(r.errors); setMsg(r.ok ? NOT_SENT : ""); };
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <ExtPage id="EXT-0029" title="Custom website project request" back={back}>
      <ZCard>
        <ZField label="Project name"><ZInput value={f.name} maxLength={80} onChange={set("name")} /></ZField>
        {errs.name && <small role="alert">{errs.name}</small>}
        <ZField label="What do you need?"><textarea className="zk-input" value={f.description} maxLength={500} onChange={set("description")} rows={4} /></ZField>
        {errs.description && <small role="alert">{errs.description}</small>}
        <ZField label="Budget band">
          <select aria-label="Budget band" className="zk-input" value={f.budget} onChange={set("budget")}>
            <option value="">Choose a band</option>{BUDGET_SELECT.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </ZField>
        {errs.budget && <small role="alert">{errs.budget}</small>}
        <ZField label="Target date (optional)"><ZInput type="date" value={f.deadline} onChange={set("deadline")} /></ZField>
        {errs.deadline && <small role="alert">{errs.deadline}</small>}
        <ZBtn onClick={submit}>Check and prepare request</ZBtn>
        {msg && <p role="status"><small>{msg}</small></p>}
      </ZCard>
    </ExtPage>
  );
};

const money = (p) => `₹${(p / 100).toLocaleString("en-IN")}`;
export const EXT0030 = ({ back }) => {
  const b = X.SAMPLE_BIDS[0];
  return (
    <ExtPage id="EXT-0030" title="Freelancer quote and bid detail" back={back}>
      <Synthetic />
      <ZCard>
        <b>{b.freelancer}</b>
        <p>Total {money(b.totalPaise)} · delivery in {b.days} days</p>
        <p><small>{b.note}</small></p>
        <Off>Accept this quote (not available yet)</Off>
      </ZCard>
    </ExtPage>
  );
};

export const EXT0031 = ({ back }) => {
  const ranked = X.rankBids(X.SAMPLE_BIDS);
  const [picked, setPicked] = useState(null);
  return (
    <ExtPage id="EXT-0031" title="Bid comparison and selection" back={back}>
      <Synthetic />
      <ZSection title="Compare">
        <ZList>{ranked.map((r) => (
          <ZRow key={r.id} icon={ZI.users} title={`${r.rank}. ${r.freelancer}${r.lowest ? " · lowest total" : ""}`} sub={`${money(r.totalPaise)} · ${r.days} days · ${r.note}`}
            right={<ZBtn kind="sec" full={false} aria-pressed={picked === r.id} onClick={() => setPicked(r.id)}>{picked === r.id ? "Selected" : "Select"}</ZBtn>} />
        ))}</ZList>
      </ZSection>
      {picked && <ZNote kind="info"><span role="status">Selection shown on this screen only. {NOT_SENT}</span></ZNote>}
    </ExtPage>
  );
};

export const EXT0032 = ({ back }) => {
  const [ms, setMs] = useState(X.SAMPLE_MILESTONES);
  const p = X.milestoneProgress(ms);
  const markNext = () => setMs((list) => list.map((m) => (p.next && m.id === p.next.id ? { ...m, status: "done" } : m)));
  return (
    <ExtPage id="EXT-0032" title="Freelancer project milestones and handoff" back={back}>
      <Synthetic />
      <ZCard>
        <p>{p.done} of {p.total} milestones done ({p.percent}%)</p>
        <p><small>Next: {p.next ? p.next.title : "All milestones done"}</small></p>
        <ZBtn kind="sec" full={false} disabled={!p.next} onClick={markNext}>Mark next milestone done (this screen only)</ZBtn>
      </ZCard>
      <ZSection title="Handoff pack"><Checks items={[{ k: "Source files", v: "Example: not yet provided" }, { k: "Credentials", v: "Example: never shared in the app" }]} /></ZSection>
    </ExtPage>
  );
};

// ---------------------------------------------------------------- Domain, custom login, publishing preparation (EXT-0033..0044)
const Steps = ({ steps }) => <ZList>{steps.map((s, i) => <ZRow key={i} icon={ZI.doc} title={s[0]} sub={s[1]} />)}</ZList>;
const ExampleWarn = () => <ZNote kind="info"><span>Example only. HOWDI does not change DNS or buy a domain from this screen.</span></ZNote>;

export const EXT0033 = ({ back }) => (
  <ExtPage id="EXT-0033" title="Domain DNS ownership proof" back={back}>
    <ExampleWarn />
    <Steps steps={[["Step 1", "Request a domain (not available yet)"], ["Step 2", "Add the verification record shown by HOWDI at your DNS provider"], ["Step 3", "Return here and check"]]} />
    <Off>Check verification (not available yet)</Off>
  </ExtPage>
);
export const EXT0034 = ({ back }) => (
  <ExtPage id="EXT-0034" title="Domain verification pending steps" back={back}>
    <Synthetic />
    <Steps steps={[["Ownership proof", "Example: pending"], ["Records", "Example: not checked"], ["Certificate", "Example: not requested"]]} />
  </ExtPage>
);
export const EXT0035 = ({ back }) => (
  <ExtPage id="EXT-0035" title="Domain connection failure recovery" back={back}>
    <Synthetic />
    <ZNote kind="err" icon={ZI.alert}><span>Example failure: the verification record was not found. Check the record name and try again.</span></ZNote>
    <Off>Retry check (not available yet)</Off>
  </ExtPage>
);
export const EXT0036 = ({ back }) => (
  <ExtPage id="EXT-0036" title="SSL renewal and failure warnings" back={back}>
    <ZNote kind="info"><span>No site is published, so there is no certificate to renew. Warnings appear here after publishing is switched on.</span></ZNote>
  </ExtPage>
);
export const EXT0037 = ({ back }) => (
  <ExtPage id="EXT-0037" title="Publish preflight and missing items" back={back}>
    <Synthetic />
    <Checks items={[{ k: "Page title", v: "Example: present" }, { k: "Visible sections", v: "Example: at least one needed" }, { k: "Domain", v: "Example: not connected" }]} />
    <Off>Publish (not available yet)</Off>
  </ExtPage>
);
export const EXT0038 = ({ back }) => (
  <ExtPage id="EXT-0038" title="Published site access permissions" back={back}>
    <Synthetic />
    <Checks items={[{ k: "Owner", v: "Can publish, edit and manage access" }, { k: "Editor", v: "Can edit drafts, cannot publish" }, { k: "Viewer", v: "Can read the preview only" }]} />
  </ExtPage>
);
export const EXT0039 = ({ back }) => {
  const [head, setHead] = useState("Sign in to your site"); const [btn, setBtn] = useState("Continue");
  return (
    <ExtPage id="EXT-0039" title="Custom login page template editor" back={back}>
      <ZNote kind="info"><span>Preview only. Changes are not saved and the login page is not live.</span></ZNote>
      <ZCard>
        <ZField label="Heading (preview only)"><ZInput value={head} maxLength={80} onChange={(e) => setHead(e.target.value)} /></ZField>
        <ZField label="Button label (preview only)"><ZInput value={btn} maxLength={40} onChange={(e) => setBtn(e.target.value)} /></ZField>
        <div aria-label="Login preview" style={{ border: "1px solid #c9d3e6", borderRadius: 12, padding: 16, display: "grid", gap: 8 }}>
          <b>{head || "Sign in"}</b><span style={{ background: "#2563eb", color: "#fff", borderRadius: 8, padding: "6px 10px", justifySelf: "start" }}>{btn || "Continue"}</span>
        </div>
      </ZCard>
    </ExtPage>
  );
};
export const EXT0040 = ({ back }) => (
  <ExtPage id="EXT-0040" title="Branded native app build request" back={back}>
    <ZNote kind="err" icon={ZI.alert}><span>Native app builds are not available yet. Nothing is built, signed or submitted from this screen.</span></ZNote>
    <Off>Request an app build (not available yet)</Off>
  </ExtPage>
);
export const EXT0041 = ({ back }) => (
  <ExtPage id="EXT-0041" title="App store listing assets review" back={back}>
    <Steps steps={[["Icon", "Not uploaded"], ["Screenshots", "Not uploaded"], ["Listing text", "Not written"]]} />
  </ExtPage>
);
export const EXT0042 = ({ back }) => {
  const [ok, setOk] = useState(false);
  return (
    <ExtPage id="EXT-0042" title="App signing and ownership consent" back={back}>
      <ZCard>
        <label style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I confirm I own the brand used in this app.</label>
        <Off>Record consent (not available yet)</Off>
        <p><small>{ok ? "Ticked on this screen only. " : ""}Consent is not recorded: signing is not available yet.</small></p>
      </ZCard>
    </ExtPage>
  );
};
export const EXT0043 = ({ back }) => (
  <ExtPage id="EXT-0043" title="Hosting plan selection and usage" back={back}>
    <ZNote kind="err" icon={ZI.alert}><span>No hosting plan can be bought here. Usage is not measured yet.</span></ZNote>
    <Checks items={[{ k: "Starter hosting", v: "Not available" }, { k: "Business hosting", v: "Not available" }]} />
  </ExtPage>
);
export const EXT0044 = ({ back }) => (
  <ExtPage id="EXT-0044" title="Website export and portability" back={back}>
    <ZNote kind="info"><span>Export is not available yet. No file is prepared or downloaded.</span></ZNote>
    <Off>Export my website (not available yet)</Off>
  </ExtPage>
);

export const EXT_SCREENS = {
  "EXT-0019": EXT0019, "EXT-0020": EXT0020, "EXT-0021": EXT0021, "EXT-0022": EXT0022, "EXT-0023": EXT0023, "EXT-0024": EXT0024,
  "EXT-0025": EXT0025, "EXT-0026": EXT0026, "EXT-0027": EXT0027, "EXT-0028": EXT0028, "EXT-0029": EXT0029, "EXT-0030": EXT0030,
  "EXT-0031": EXT0031, "EXT-0032": EXT0032, "EXT-0033": EXT0033, "EXT-0034": EXT0034, "EXT-0035": EXT0035, "EXT-0036": EXT0036,
  "EXT-0037": EXT0037, "EXT-0038": EXT0038, "EXT-0039": EXT0039, "EXT-0040": EXT0040, "EXT-0041": EXT0041, "EXT-0042": EXT0042,
  "EXT-0043": EXT0043, "EXT-0044": EXT0044,
};

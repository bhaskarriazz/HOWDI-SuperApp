// NEW PROPOSAL (no Atlas screen id) — "Connect: saved collections and knowledge settings". Everything here belongs to the signed-in member only.
// Reuses existing Connect routes (the Connect guard fixes userId to the session): GET /api/connect/post-collections · GET|POST /api/connect/knowledge/preferences ·
// POST /api/connect/knowledge/domain-follow · POST /api/connect/knowledge/mute-topic · GET /api/connect/profile-categories (the domain list).
// Not exposed: social graph, profile safety, reputation and creator revenue (they wait for approved access contracts).
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZNote, ZPill, ZChips, ZSection, ZList, ZRow } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

const C = "/api/connect";
const msg = (e) => (e && e.message) || "That didn't work. Please try again.";
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
const nice = (s) => String(s).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Body({ ctx }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState("en"); const [city, setCity] = useState(""); const [ser, setSer] = useState("yes"); const [div, setDiv] = useState("50"); const [loc, setLoc] = useState("50"); const [topic, setTopic] = useState("");
  const load = async () => {
    setErr("");
    try {
      const [p, c, k] = await Promise.all([ctx.api(`${C}/knowledge/preferences`), ctx.api(`${C}/post-collections`), ctx.api(`${C}/profile-categories`)]);
      setD({ follows: p.domain_follows || [], muted: p.muted_topics || [], collections: c.collections || [], domains: k.categories || [] });
      const x = p.preferences; if (x) { setLang(x.preferred_language || "en"); setCity(x.local_city || ""); setSer(x.serendipity_enabled ? "yes" : "no"); setDiv(String(x.diversity_level)); setLoc(String(x.local_priority)); }
    } catch (e) { setErr(msg(e)); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (path, body, done) => { setBusy(true); setErr(""); setOk(""); try { await ctx.api(`${C}${path}`, { method: "POST", body }); setOk(done); await load(); } catch (e) { setErr(msg(e)); } setBusy(false); };
  const num = (v) => Math.max(0, Math.min(100, Number(v) || 0));
  if (!d) return err ? <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote> : <ZCard><p>Loading…</p></ZCard>;
  return <>
    {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{ok && <ZNote kind="info"><span>{ok}</span></ZNote>}
    <ZSection title="Your saved collections">{d.collections.length ? <ZList>{d.collections.map((c) => <ZRow key={c.id} icon={ZI.doc} title={c.name} sub={`${c.item_count} saved post${c.item_count === 1 ? "" : "s"}`} />)}</ZList> : <ZCard><p>No collections yet. Save a post to a collection from the post itself and it appears here.</p></ZCard>}</ZSection>
    <ZSection title="What you see in your feed"><ZCard>
      <ZField label="Preferred language (e.g. en, hi)"><ZInput value={lang} maxLength={20} onChange={(e) => setLang(e.target.value)} /></ZField>
      <ZField label="Your city (optional, used to show local posts)"><ZInput value={city} maxLength={120} onChange={(e) => setCity(e.target.value)} /></ZField>
      <p>Show me things outside my usual topics</p><ZChips items={[["yes", "Yes"], ["no", "No"]]} value={ser} onChange={setSer} />
      <ZField label="Variety, 0–100"><ZInput inputMode="numeric" value={div} onChange={(e) => setDiv(e.target.value.replace(/\D/g, "").slice(0, 3))} /></ZField>
      <ZField label="Local posts first, 0–100"><ZInput inputMode="numeric" value={loc} onChange={(e) => setLoc(e.target.value.replace(/\D/g, "").slice(0, 3))} /></ZField>
      <ZBtn disabled={busy || !lang.trim()} onClick={() => act("/knowledge/preferences", { preferredLanguage: lang.trim(), localCity: city.trim(), serendipityEnabled: ser === "yes", diversityLevel: num(div), localPriority: num(loc) }, "Saved.")}>Save settings</ZBtn></ZCard></ZSection>
    <ZSection title="Topics you follow"><ZCard>{d.domains.map((x) => { const on = d.follows.includes(x); return <button key={x} type="button" className="zk-link" style={{ margin: "4px 10px 4px 0", fontWeight: on ? 700 : 400 }} disabled={busy} aria-pressed={on} onClick={() => act("/knowledge/domain-follow", { domain: x }, on ? `Stopped following ${nice(x)}.` : `Following ${nice(x)}.`)}>{on ? "✓ " : ""}{nice(x)}</button>; })}</ZCard></ZSection>
    <ZSection title="Topics you hide"><ZCard>
      {d.muted.length ? d.muted.map((t) => <p key={t}><ZPill>{t}</ZPill> <button type="button" className="zk-link" disabled={busy} onClick={() => act("/knowledge/mute-topic", { topicSlug: t }, "Unhidden.")}>Show again</button></p>) : <p>You are not hiding any topic.</p>}
      <ZField label="Hide a topic (one word or short phrase)"><ZInput value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} /></ZField>
      <ZBtn kind="sec" disabled={busy || !/[a-z0-9]/i.test(topic)} onClick={async () => { const slug = topic.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, ""); if (d.muted.includes(slug)) { setErr("Already hidden."); return; } await act("/knowledge/mute-topic", { topicSlug: slug }, "Hidden from your feed."); setTopic(""); }}>Hide topic</ZBtn></ZCard></ZSection>
  </>;
}
export const CNXKNOW1 = ({ back, ctx }) => <Page id="CNXKNOW1" bare><Head title="Collections & feed settings" onBack={back} pill={<ZPill>Proposal</ZPill>} />
  {!signedIn(ctx) ? <ZCard><p>Sign in to see your collections and settings.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <Body ctx={ctx} />}<Foot /></Page>;

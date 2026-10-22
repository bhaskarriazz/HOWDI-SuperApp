// NEW PROPOSALS — "Zen V2 proposal awaiting final visual acceptance". Studio (creator + farm) screens on /api/v8/studio/* and the existing /api/shop/wishlist.
// SHP013 Wishlist (own saved products) · ART006 Bookings and collaborations (requests, no payment) · ART007 Media library · ART010 Copyright and rights (declarations, never verified)
// AGR002 Farm profile · AGR003 Crop profile · AGR011 Agriculture schemes (information only). Nothing here publishes, sells or takes payment.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZArea, ZNote, ZPill, ZChips, ZSection, ZList, ZRow } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

const S = "/api/v8/studio";
const msg = (e) => (e && e.message) || "That didn't work. Please try again.";
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>Zen V2 proposal awaiting final visual acceptance.</p>;
export const Gate = ({ ctx, what, children }) => !signedIn(ctx) ? <ZCard><p>Sign in to {what}.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : children;
const Shell = ({ id, title, back, ctx, what, children }) => <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} /><Gate ctx={ctx} what={what}>{children}</Gate><Foot /></Page>;
export function useLoad(ctx, path, pick) {
  const [d, setD] = useState(null); const [err, setErr] = useState("");
  const load = async () => { setErr(""); try { setD(pick(await ctx.api(path))); } catch (e) { setErr(msg(e)); } };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, err, load];
}
export function useAct(ctx, load) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState("");
  const act = async (path, method, body, done) => { setBusy(true); setErr(""); setOk(""); try { const r = await ctx.api(path, { method, body }); setOk(done || ""); await load(); setBusy(false); return r; } catch (e) { setErr(msg(e)); setBusy(false); return null; } };
  return { busy, err, ok, act, note: <>{err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{ok && <ZNote kind="info"><span>{ok}</span></ZNote>}</> };
}
export const Wait = ({ d, err }) => err && !d ? <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote> : <ZCard><p>Loading…</p></ZCard>;
const dateOf = (s) => (s ? String(s).slice(0, 10) : "");

// ---------- SHP013
function WishBody({ ctx }) {
  const [d, err, load] = useLoad(ctx, "/api/shop/wishlist", (j) => j);
  const A = useAct(ctx, load);
  if (!d) return <Wait d={d} err={err} />;
  return <>{A.note}
    {d.unavailableCount > 0 && <ZNote kind="info"><span>{d.unavailableCount} saved item{d.unavailableCount === 1 ? " is" : "s are"} no longer available and not shown.</span></ZNote>}
    {d.items.length ? <ZList>{d.items.map((i) => <ZRow key={i.id} title={i.name} sub={[i.price && i.price.current != null && `₹${i.price.current}`, i.availability && (i.availability.label || i.availability.status)].filter(Boolean).join(" · ")} right={<ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`/api/shop/wishlist/${encodeURIComponent(i.id)}`, "DELETE", undefined, "Removed from your wishlist.")}>Remove</ZBtn>} />)}</ZList>
      : <ZCard><p>Nothing saved yet. Tap the heart on a product to keep it here. Only you can see this list.</p></ZCard>}</>;
}
export const SHP013 = ({ back, ctx }) => <Shell id="SHP013" title="Wishlist" back={back} ctx={ctx} what="see your wishlist"><WishBody ctx={ctx} /></Shell>;

// ---------- ART006
function ReqBody({ ctx }) {
  const [box, setBox] = useState("received");
  const [d, err, load] = useLoad(ctx, `${S}/requests?box=${box}`, (j) => j.requests);
  const [me, , loadMe] = useLoad(ctx, `${S}/artist`, (j) => j);
  const [pf, , loadPf] = useLoad(ctx, `${S}/portfolio`, (j) => j.items);
  const [who, setWho] = useState(""); const [kind, setKind] = useState("booking"); const [text, setText] = useState(""); const [on, setOn] = useState(""); const [head, setHead] = useState(""); const [pt, setPt] = useState(""); const [pk, setPk] = useState("music");
  const A = useAct(ctx, async () => { await Promise.all([load(), loadMe(), loadPf()]); });
  useEffect(() => { load(); }, [box]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (me) setHead(me.headline || ""); }, [me]);
  if (!me) return <Wait d={me} err={err} />;
  return <>{A.note}
    <ZNote kind="info"><span>No money is taken or shown here. This only passes a message; agree any price yourselves outside HOWDI.</span></ZNote>
    <ZSection title="Take requests"><ZCard>
      <p>{me.accepting_requests ? "You are open to requests from other members." : "You are not taking requests. Nobody can send you one."}{me.handle ? ` Your handle: @${me.handle}.` : " Set a public @username first."}</p>
      <ZField label="One-line headline (optional)"><ZInput value={head} maxLength={120} onChange={(e) => setHead(e.target.value)} /></ZField>
      <ZBtn disabled={A.busy || !me.handle} onClick={() => A.act(`${S}/artist`, "PUT", { accepting_requests: !me.accepting_requests, headline: head }, me.accepting_requests ? "Requests turned off." : "You are now taking requests.")}>{me.accepting_requests ? "Stop taking requests" : "Start taking requests"}</ZBtn></ZCard></ZSection>
    <ZSection title="Requests"><ZChips items={[["received", "Received"], ["sent", "Sent"]]} value={box} onChange={setBox} />
      {d ? (d.length ? <ZList>{d.map((r) => <ZRow key={r.code} title={`${r.kind === "booking" ? "Booking" : "Collaboration"} · ${r.with || "member"}`} sub={`${r.message}${r.proposed_on ? ` · ${r.proposed_on}` : ""}${r.response_note ? ` · Reply: ${r.response_note}` : ""}`}
        right={r.status !== "requested" ? <ZPill>{r.status}</ZPill> : box === "received" ? <><ZBtn disabled={A.busy} onClick={() => A.act(`${S}/requests/${r.code}/respond`, "POST", { decision: "accepted" }, "Accepted.")}>Accept</ZBtn><ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/requests/${r.code}/respond`, "POST", { decision: "declined" }, "Declined.")}>Decline</ZBtn></>
          : <ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/requests/${r.code}/withdraw`, "POST", {}, "Withdrawn.")}>Withdraw</ZBtn>} />)}</ZList> : <ZCard><p>No {box} requests.</p></ZCard>) : <ZCard><p>Loading…</p></ZCard>}</ZSection>
    <ZSection title="Ask an artist"><ZCard>
      <ZField label="Their @username"><ZInput value={who} maxLength={41} onChange={(e) => setWho(e.target.value)} /></ZField>
      <ZChips items={[["booking", "Booking"], ["collaboration", "Collaboration"]]} value={kind} onChange={setKind} />
      <ZField label="Your message"><ZArea value={text} maxLength={600} onChange={(e) => setText(e.target.value)} /></ZField>
      <ZField label="Preferred date (optional, YYYY-MM-DD)"><ZInput value={on} maxLength={10} onChange={(e) => setOn(e.target.value)} /></ZField>
      <ZBtn disabled={A.busy || who.trim().length < 2 || text.trim().length < 5} onClick={async () => { const r = await A.act(`${S}/requests`, "POST", { artist: who.trim(), kind, message: text.trim(), proposed_on: on.trim() || undefined }, "Request sent."); if (r) { setWho(""); setText(""); setOn(""); } }}>Send request</ZBtn>
      <p style={{ fontSize: 12, opacity: 0.7 }}>If they are not taking requests you will see the same message as for an unknown name.</p></ZCard></ZSection>
    <ZSection title="Your portfolio (only you can see it)">
      {pf && pf.length ? <ZList>{pf.map((p) => <ZRow key={p.code} title={p.title} sub={`${p.kind}${p.description ? " · " + p.description : ""}`} right={<ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/portfolio/${p.code}/remove`, "POST", {}, "Removed.")}>Remove</ZBtn>} />)}</ZList> : <ZCard><p>No portfolio items yet.</p></ZCard>}
      <ZCard><ZField label="Title"><ZInput value={pt} maxLength={120} onChange={(e) => setPt(e.target.value)} /></ZField>
        <ZChips items={["music", "art", "craft", "photography", "film", "writing", "dance", "other"].map((k) => [k, k])} value={pk} onChange={setPk} />
        <ZBtn kind="sec" disabled={A.busy || pt.trim().length < 2} onClick={async () => { const r = await A.act(`${S}/portfolio`, "POST", { title: pt.trim(), kind: pk }, "Added to your private portfolio."); if (r) setPt(""); }}>Add item</ZBtn>
        <p style={{ fontSize: 12, opacity: 0.7 }}>Public portfolio pages are not switched on.</p></ZCard></ZSection></>;
}
export const ART006 = ({ back, ctx }) => <Shell id="ART006" title="Bookings and collaborations" back={back} ctx={ctx} what="manage bookings and collaborations"><ReqBody ctx={ctx} /></Shell>;

// ---------- ART007 + ART010
const BASIS = [["own_work", "My own work"], ["licensed", "Licensed"], ["permission_granted", "Permission given"], ["public_domain", "Public domain"], ["unknown", "Not sure"]];
const readFile = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Could not read that file.")); r.readAsDataURL(f); });
function MediaBody({ ctx, rights }) {
  const [d, err, load] = useLoad(ctx, `${S}/media`, (j) => j.media);
  const A = useAct(ctx, load);
  const [rerr, setRerr] = useState(""); const [title, setTitle] = useState(""); const [file, setFile] = useState(null); const [open, setOpen] = useState(null); const [b, setB] = useState("own_work"); const [holder, setHolder] = useState(""); const [lic, setLic] = useState(""); const [src, setSrc] = useState("");
  if (!d) return <Wait d={d} err={err} />;
  const body = () => ({ basis: b, holder: holder.trim(), license_note: lic.trim(), source_url: src.trim() });
  const editor = (m) => <ZCard><p><b>{m.title}</b> — {m.rights.status}</p>
    <ZChips items={BASIS} value={b} onChange={setB} />
    {b !== "own_work" && b !== "unknown" && <><ZField label="Rights holder"><ZInput value={holder} maxLength={120} onChange={(e) => setHolder(e.target.value)} /></ZField>
      <ZField label="Licence or permission note"><ZInput value={lic} maxLength={300} onChange={(e) => setLic(e.target.value)} /></ZField>
      <ZField label="Source link (https://, optional)"><ZInput value={src} maxLength={300} onChange={(e) => setSrc(e.target.value)} /></ZField></>}
    <ZBtn disabled={A.busy} onClick={async () => { const r = await A.act(`${S}/media/${m.code}/rights`, "POST", body(), "Declaration saved."); if (r) setOpen(null); }}>Save declaration</ZBtn></ZCard>;
  return <>{A.note}{rerr && <ZNote kind="err" icon={ZI.alert}><span>{rerr}</span></ZNote>}
    <ZNote kind="info"><span>Files are private to you. A rights declaration is your own statement — HOWDI does not check it, and nothing is published or shared. Files with unknown rights stay private.</span></ZNote>
    {!rights && <ZSection title="Add a file"><ZCard>
      <ZField label="Title"><ZInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></ZField>
      <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/mpeg,video/mp4" onChange={(e) => setFile(e.target.files && e.target.files[0])} />
      <p style={{ fontSize: 12, opacity: 0.7 }}>JPG, PNG, WEBP, PDF, MP3 or MP4, up to 6 MB. Rights start as “unknown”; declare them under Copyright and rights.</p>
      <ZBtn disabled={A.busy || title.trim().length < 2 || !file} onClick={async () => { let u; try { u = await readFile(file); } catch (e) { setRerr(msg(e)); return; } const r = await A.act(`${S}/media`, "POST", { title: title.trim(), file: { dataUrl: u } }, "Saved privately."); if (r) { setTitle(""); setFile(null); } }}>Upload</ZBtn></ZCard></ZSection>}
    <ZSection title={rights ? "Your files and their rights" : "Your library"}>{d.length ? d.map((m) => open === m.code ? <div key={m.code}>{editor(m)}</div>
      : <ZList key={m.code}><ZRow title={m.title} sub={`${m.mime} · ${Math.ceil(m.size_bytes / 1024)} KB · ${m.rights.status}${m.rights.holder ? ` · ${m.rights.holder}` : ""}`}
        right={<><ZBtn kind="sec" disabled={A.busy} onClick={() => { setOpen(m.code); setB(m.rights.basis); setHolder(m.rights.holder || ""); setLic(m.rights.license_note || ""); setSrc(m.rights.source_url || ""); }}>Rights</ZBtn>{!rights && <ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/media/${m.code}/remove`, "POST", {}, "Deleted.")}>Delete</ZBtn>}</>} /></ZList>)
      : <ZCard><p>No files yet.</p></ZCard>}</ZSection></>;
}
export const ART007 = ({ back, ctx }) => <Shell id="ART007" title="Media library" back={back} ctx={ctx} what="use your media library"><MediaBody ctx={ctx} /></Shell>;
export const ART010 = ({ back, ctx }) => <Shell id="ART010" title="Copyright and rights" back={back} ctx={ctx} what="declare rights for your files"><MediaBody ctx={ctx} rights /></Shell>;

// ---------- AGR002 + AGR003
const FT = [["crop", "Crops"], ["horticulture", "Horticulture"], ["dairy", "Dairy"], ["poultry", "Poultry"], ["fishery", "Fishery"], ["mixed", "Mixed"], ["other", "Other"]];
const SE = [["kharif", "Kharif"], ["rabi", "Rabi"], ["zaid", "Zaid"], ["perennial", "Perennial"]];
const CS = [["planned", "Planned"], ["growing", "Growing"], ["harvested", "Harvested"], ["abandoned", "Abandoned"]];
function FarmBody({ ctx, crops }) {
  const [d, err, load] = useLoad(ctx, `${S}/farms`, (j) => j.farms);
  const A = useAct(ctx, load);
  const [f, setF] = useState({ name: "", farm_type: "crop", state: "", district: "", size_acres: "" }); const [c, setC] = useState({ crop: "", variety: "", season: "kharif", area_acres: "", sown_on: "", expected_harvest_on: "" }); const [fc, setFc] = useState("");
  if (!d) return <Wait d={d} err={err} />;
  const sel = d.find((x) => x.code === fc) || d[0];
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ""));
  return <>{A.note}
    <ZNote kind="info"><span>Private to you. Only state and district are stored — no GPS or address. Nothing is shared or sold.</span></ZNote>
    {!crops && <>
      <ZSection title="Your farms">{d.length ? <ZList>{d.map((x) => <ZRow key={x.code} title={x.name} sub={`${x.farm_type} · ${x.district}, ${x.state}${x.size_acres != null ? ` · ${x.size_acres} acres` : ""} · ${x.crops.length} crop${x.crops.length === 1 ? "" : "s"}`} right={<ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/farms/${x.code}/remove`, "POST", {}, "Farm removed.")}>Remove</ZBtn>} />)}</ZList> : <ZCard><p>No farm yet.</p></ZCard>}</ZSection>
      <ZSection title="Add a farm"><ZCard>
        <ZField label="Farm name"><ZInput value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /></ZField>
        <ZChips items={FT} value={f.farm_type} onChange={(v) => setF({ ...f, farm_type: v })} />
        <ZField label="State"><ZInput value={f.state} maxLength={60} onChange={(e) => setF({ ...f, state: e.target.value })} /></ZField>
        <ZField label="District"><ZInput value={f.district} maxLength={60} onChange={(e) => setF({ ...f, district: e.target.value })} /></ZField>
        <ZField label="Size in acres (optional)"><ZInput inputMode="decimal" value={f.size_acres} onChange={(e) => setF({ ...f, size_acres: e.target.value.replace(/[^0-9.]/g, "").slice(0, 8) })} /></ZField>
        <ZBtn disabled={A.busy || f.name.trim().length < 2 || f.state.trim().length < 2 || f.district.trim().length < 2} onClick={async () => { const r = await A.act(`${S}/farms`, "POST", clean(f), "Farm added."); if (r) setF({ name: "", farm_type: "crop", state: "", district: "", size_acres: "" }); }}>Add farm</ZBtn></ZCard></ZSection></>}
    {crops && (sel ? <>
      <ZSection title="Farm"><ZChips items={d.map((x) => [x.code, x.name])} value={sel.code} onChange={setFc} /></ZSection>
      <ZSection title="Crops">{sel.crops.length ? <ZList>{sel.crops.map((x) => <ZRow key={x.code} title={`${x.crop}${x.variety ? ` (${x.variety})` : ""}`} sub={`${x.season}${x.area_acres != null ? ` · ${x.area_acres} acres` : ""}${x.sown_on ? ` · sown ${x.sown_on}` : ""}${x.expected_harvest_on ? ` · harvest ${x.expected_harvest_on}` : ""}`}
        right={<><select aria-label="Crop status" value={x.status} disabled={A.busy} onChange={(e) => A.act(`${S}/crops/${x.code}/edit`, "POST", { status: e.target.value }, "Updated.")}>{CS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/crops/${x.code}/remove`, "POST", {}, "Crop removed.")}>Remove</ZBtn></>} />)}</ZList> : <ZCard><p>No crops on this farm yet.</p></ZCard>}</ZSection>
      <ZSection title="Add a crop"><ZCard>
        <ZField label="Crop"><ZInput value={c.crop} maxLength={60} onChange={(e) => setC({ ...c, crop: e.target.value })} /></ZField>
        <ZField label="Variety (optional)"><ZInput value={c.variety} maxLength={60} onChange={(e) => setC({ ...c, variety: e.target.value })} /></ZField>
        <ZChips items={SE} value={c.season} onChange={(v) => setC({ ...c, season: v })} />
        <ZField label="Area in acres (optional)"><ZInput inputMode="decimal" value={c.area_acres} onChange={(e) => setC({ ...c, area_acres: e.target.value.replace(/[^0-9.]/g, "").slice(0, 8) })} /></ZField>
        <ZField label="Sown on (YYYY-MM-DD, optional)"><ZInput value={c.sown_on} maxLength={10} onChange={(e) => setC({ ...c, sown_on: e.target.value })} /></ZField>
        <ZField label="Expected harvest (YYYY-MM-DD, optional)"><ZInput value={c.expected_harvest_on} maxLength={10} onChange={(e) => setC({ ...c, expected_harvest_on: e.target.value })} /></ZField>
        <ZBtn disabled={A.busy || c.crop.trim().length < 2} onClick={async () => { const r = await A.act(`${S}/farms/${sel.code}/crops`, "POST", clean(c), "Crop added."); if (r) setC({ crop: "", variety: "", season: "kharif", area_acres: "", sown_on: "", expected_harvest_on: "" }); }}>Add crop</ZBtn></ZCard></ZSection></>
      : <ZCard><p>Add a farm first (Farm profile), then list its crops here.</p></ZCard>)}</>;
}
export const AGR002 = ({ back, ctx }) => <Shell id="AGR002" title="Farm profile" back={back} ctx={ctx} what="keep a farm profile"><FarmBody ctx={ctx} /></Shell>;
export const AGR003 = ({ back, ctx }) => <Shell id="AGR003" title="Crop profile" back={back} ctx={ctx} what="keep a crop profile"><FarmBody ctx={ctx} crops /></Shell>;

// ---------- AGR011
function SchemeBody({ ctx }) {
  const [d, err] = useLoad(ctx, `${S}/schemes`, (j) => j);
  if (!d) return <Wait d={d} err={err} />;
  return <><ZNote kind="info"><span>{d.note}</span></ZNote>
    {d.schemes.length ? <ZList>{d.schemes.map((s) => <ZRow key={s.code} title={s.title} sub={`${s.summary} · ${s.authority} · reviewed ${dateOf(s.last_reviewed_on)}`} right={<a className="zk-link" href={s.source_url} target="_blank" rel="noopener noreferrer">Official source</a>} />)}</ZList>
      : <ZCard><p>No scheme information is available yet. Records appear here only once they carry an official source link and a review date.</p></ZCard>}</>;
}
export const AGR011 = ({ back, ctx }) => <Shell id="AGR011" title="Agriculture schemes" back={back} ctx={ctx} what="see scheme information"><SchemeBody ctx={ctx} /></Shell>;

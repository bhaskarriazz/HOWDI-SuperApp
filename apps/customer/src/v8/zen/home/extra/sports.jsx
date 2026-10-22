// NEW ZEN V2 PROPOSALS awaiting final visual acceptance — Sports on /api/v8/sports/*. Free only: no tickets, betting, fees, payouts or public publishing.
// Connected: SPT001 home · SPT003 match centre · SPT004 player profile · SPT005 become a player/coach (18+ confirmation) · SPT006 teams · SPT007 find players & teams · SPT008 venue discovery · SPT009 slot request ·
// SPT010 tournament discovery · SPT011 registration · SPT012 fixtures & table · SPT014 results · SPT015 academy · SPT018 venue owner · SPD001 tournament desk · SPD002 fixtures builder · SPD003 registrations · SPD004 bookings calendar.
// Not connected (they stay "not available"): SPT002 live scores, SPT013 live scoring, SPT016 fan clubs, SPT017 tickets, SPD005/SPD006 admin.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZArea, ZNote, ZPill, ZChips, ZSection, ZList, ZRow } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";
import { useLoad, useAct, Wait, Gate } from "./studio.jsx";

const S = "/api/v8/sports";
const SPORTS = ["cricket", "football", "badminton", "tennis", "basketball", "volleyball", "hockey", "kabaddi", "table_tennis", "swimming", "athletics", "yoga", "other"];
const SP = SPORTS.map((k) => [k, k.replace("_", " ")]);
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>Zen V2 proposal awaiting final visual acceptance.</p>;
const L = ({ onClick, children, off }) => <button type="button" className="zk-link" disabled={off} style={{ marginLeft: 6 }} onClick={onClick}>{children}</button>;
const Empty = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const ist = (v) => new Date(`${v}:00+05:30`).toISOString();
const fmt = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "Time to be set");
const nice = (s) => String(s || "").replace(/_/g, " ");
const NoMoney = () => <ZNote kind="info"><span>Free only. Nothing here collects fees or payments.</span></ZNote>;
const Shell = ({ id, title, back, ctx, what, children }) => <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} /><Gate ctx={ctx} what={what}>{children}</Gate><Foot /></Page>;
// Everything needs the 18+ profile; show how to get it rather than a raw error.
function NeedProfile({ ctx, go, children }) {
  const [p] = useLoad(ctx, `${S}/profile`, (j) => j);
  if (!p) return <Wait d={p} />;
  if (!p.profile || !p.profile.adult_confirmed) return <ZNote kind="info" icon={ZI.alert}><span>Sports is for adults. Set up your sports profile and confirm you are 18 or older first.{go ? <L onClick={() => go("SPT005")}>Set up now</L> : null}</span></ZNote>;
  return children;
}
const mk = (id, title, what, Body) => ({ back, go, ctx }) => <Shell id={id} title={title} back={back} ctx={ctx} what={what}><NeedProfile ctx={ctx} go={go}><Body ctx={ctx} go={go} /></NeedProfile><NoMoney /></Shell>;
const F = ({ label, v, set, max = 80, type, ph }) => <ZField label={label}><ZInput type={type} value={v} maxLength={max} placeholder={ph} onChange={(e) => set(e.target.value)} /></ZField>;
const Pick = ({ label, v, set, items }) => <ZField label={label}><select className="zk-input" value={v} onChange={(e) => set(e.target.value)}>{items.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></ZField>;

// ---------- SPT005 / SPT004 profile
function ProfileEditor({ ctx }) {
  const [d, err, load] = useLoad(ctx, `${S}/profile`, (j) => j); const A = useAct(ctx, load);
  const [f, setF] = useState(null);
  if (!d) return <Wait d={d} err={err} />;
  const cur = f || { adult: Boolean(d.profile && d.profile.adult_confirmed), player: !d.profile || d.profile.roles.includes("player"), coach: Boolean(d.profile && d.profile.roles.includes("coach")), sports: d.profile ? d.profile.sports : [], level: d.profile ? d.profile.level : "beginner", city: d.profile ? d.profile.city || "" : "", bio: d.profile ? d.profile.bio || "" : "", disc: Boolean(d.profile && d.profile.discoverable) };
  const up = (k, v) => setF({ ...cur, [k]: v }); const tog = (s) => up("sports", cur.sports.includes(s) ? cur.sports.filter((x) => x !== s) : [...cur.sports, s].slice(0, 6));
  return <>{A.note}
    {!d.handle && <ZNote kind="err" icon={ZI.alert}><span>Set your public @username in your Connect profile first.</span></ZNote>}
    <ZCard>
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={cur.adult} disabled={Boolean(d.profile && d.profile.adult_confirmed)} onChange={(e) => up("adult", e.target.checked)} /> I confirm I am 18 or older. Sports features are for adults only.</label>
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={cur.player} onChange={(e) => up("player", e.target.checked)} /> I play</label>
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={cur.coach} onChange={(e) => up("coach", e.target.checked)} /> I coach</label>
      <p>Sports (up to 6)</p><ZChips items={SP} value={cur.sports} onChange={tog} multi scroll />
      <Pick label="Level" v={cur.level} set={(v) => up("level", v)} items={["beginner", "intermediate", "advanced", "competitive"].map((k) => [k, k])} />
      <F label="City" v={cur.city} set={(v) => up("city", v)} max={60} />
      <ZField label="About you (optional)"><ZArea value={cur.bio} maxLength={300} onChange={(e) => up("bio", e.target.value)} /></ZField>
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={cur.disc} onChange={(e) => up("disc", e.target.checked)} /> Let other signed-in members find me in "Find players" (off by default)</label>
      <ZBtn disabled={A.busy || !cur.adult || !d.handle} onClick={() => A.act(`${S}/profile`, "PUT", { adult_confirmed: cur.adult, roles: [cur.player && "player", cur.coach && "coach"].filter(Boolean), sports: cur.sports, level: cur.level, city: cur.city, bio: cur.bio, discoverable: cur.disc }, "Saved.")}>Save profile</ZBtn></ZCard></>;
}
export const SPT005 = ({ back, ctx }) => <Shell id="SPT005" title="Become a player / coach" back={back} ctx={ctx} what="set up your sports profile"><ProfileEditor ctx={ctx} /></Shell>;
function ProfileView({ ctx, go }) {
  const [d] = useLoad(ctx, `${S}/profile`, (j) => j); const [t] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const [m] = useLoad(ctx, `${S}/matches`, (j) => j.matches);
  if (!d || !t || !m) return <Wait d={null} />; const p = d.profile;
  const played = m.filter((x) => x.result_state === "confirmed").length;
  return <><ZCard><b>{d.handle ? "@" + d.handle : "You"}</b><p>{p.roles.map(nice).join(" · ") || "Member"} · {p.level}{p.city ? ` · ${p.city}` : ""}</p><p>{p.sports.map(nice).join(", ") || "No sports chosen yet"}</p>{p.bio && <p>{p.bio}</p>}<p>{p.discoverable ? "Other members can find you." : "Hidden from search."}</p><ZBtn kind="sec" onClick={() => go("SPT005")}>Edit profile</ZBtn></ZCard>
    <ZSection title="Record"><ZCard><p>{t.filter((x) => x.my_status === "active").length} team(s) · {played} match(es) with a confirmed result</p></ZCard></ZSection></>;
}
export const SPT004 = mk("SPT004", "Player profile", "see your player profile", ProfileView);

// ---------- SPT006 teams
function Teams({ ctx }) {
  const [d, err, load] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const A = useAct(ctx, load);
  const [n, setN] = useState(""); const [sp, setSp] = useState("football"); const [c, setC] = useState(""); const [look, setLook] = useState(false); const [h, setH] = useState({});
  if (!d) return <Wait d={d} err={err} />;
  return <>{A.note}
    <ZSection title="Your teams">{d.length ? d.map((t) => <ZCard key={t.code}><b>{t.name}</b> <ZPill>{nice(t.sport)}</ZPill>
      <p>{t.my_status === "invited" ? "You are invited." : t.my_status === "requested" ? "Your request is waiting." : `You are ${t.my_role}.`} {t.code}</p>
      {t.my_status === "active" && <p>{t.members.map((x) => `${x.handle || "member"} (${x.role})`).join(", ")}</p>}
      {t.my_status === "invited" && <><ZBtn disabled={A.busy} onClick={() => A.act(`${S}/teams/${t.code}/respond`, "POST", { accept: true }, "You joined.")}>Accept</ZBtn><ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/teams/${t.code}/respond`, "POST", { accept: false }, "Declined.")}>Decline</ZBtn></>}
      {t.my_role === "captain" && <>{(t.pending || []).map((x, i) => <p key={i}>{x.handle} — {x.status} {x.status === "requested" && <><L onClick={() => A.act(`${S}/teams/${t.code}/decide`, "POST", { handle: x.handle, decision: "accept" }, "Added.")}>Accept</L><L onClick={() => A.act(`${S}/teams/${t.code}/decide`, "POST", { handle: x.handle, decision: "decline" }, "Declined.")}>Decline</L></>}</p>)}
        <ZField label="Invite by @username"><ZInput value={h[t.code] || ""} maxLength={41} onChange={(e) => setH({ ...h, [t.code]: e.target.value })} /></ZField>
        <ZBtn kind="sec" disabled={A.busy || !(h[t.code] || "").trim()} onClick={async () => { const r = await A.act(`${S}/teams/${t.code}/invite`, "POST", { handle: h[t.code] }, "Invitation sent."); if (r) setH({ ...h, [t.code]: "" }); }}>Invite</ZBtn></>}
      {t.my_status === "active" && <ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/teams/${t.code}/leave`, "POST", {}, "You left the team.")}>Leave team</ZBtn>}</ZCard>) : <Empty t="You are not in a team yet." />}</ZSection>
    <ZSection title="Create a team"><ZCard><F label="Team name" v={n} set={setN} max={60} /><Pick label="Sport" v={sp} set={setSp} items={SP} /><F label="City (optional)" v={c} set={setC} max={60} />
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={look} onChange={(e) => setLook(e.target.checked)} /> We are looking for players (shows in Find)</label>
      <ZBtn disabled={A.busy || n.trim().length < 2} onClick={async () => { const r = await A.act(`${S}/teams`, "POST", { name: n, sport: sp, city: c, looking_for_players: look, discoverable: look }, "Team created."); if (r) { setN(""); setC(""); } }}>Create team</ZBtn></ZCard></ZSection></>;
}
export const SPT006 = mk("SPT006", "Team create & manage", "manage your teams", Teams);

// ---------- SPT007 find
function Find({ ctx, kind0 = "teams" }) {
  const [kind, setKind] = useState(kind0); const [sp, setSp] = useState(""); const [city, setCity] = useState("");
  const [d, err, load] = useLoad(ctx, `${S}/find?kind=${kind}&sport=${sp}&city=${encodeURIComponent(city.trim())}`, (j) => j); const A = useAct(ctx, load);
  const rows = d ? d[kind] || [] : null;
  return <>{A.note}<ZChips items={[["teams", "Teams"], ["players", "Players"]]} value={kind} onChange={(v) => { setKind(v); }} />
    <ZCard><Pick label="Sport" v={sp} set={setSp} items={[["", "Any sport"], ...SP]} /><F label="City (optional)" v={city} set={setCity} max={60} /><ZBtn kind="sec" onClick={load}>Search</ZBtn></ZCard>
    {!rows ? <Wait d={d} err={err} /> : rows.length ? <ZList>{rows.map((r) => kind === "teams"
      ? <ZRow key={r.code} icon={ZI.users} title={r.name} sub={`${nice(r.sport)}${r.city ? " · " + r.city : ""}${r.looking_for_players ? " · looking for players" : ""}`} right={r.looking_for_players ? <ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/teams/${r.code}/request`, "POST", {}, "Request sent to the captain.")}>Ask to join</ZBtn> : null} />
      : <ZRow key={r.handle} icon={ZI.users} title={r.handle} sub={`${r.roles.map(nice).join(" · ")} · ${r.sports.map(nice).join(", ")} · ${r.level}${r.city ? " · " + r.city : ""}`} />)}</ZList> : <Empty t="Nobody matches yet. Only members who chose to be found, and teams that opted in, appear here." />}</>;
}
export const SPT007 = mk("SPT007", "Find players & teams", "search players and teams", (p) => <Find {...p} />);

// ---------- venues: SPT008 discovery, SPT009 slot request
function VenueBook({ ctx, code, onDone }) {
  const [day, setDay] = useState(""); const [a, err, load] = useLoad(ctx, `${S}/venues/${code}/availability?day=${day || new Date(Date.now() + 5.5 * 3600000 + 86400000).toISOString().slice(0, 10)}`, (j) => j); const A = useAct(ctx, load); const [v] = useLoad(ctx, `${S}/venues/${code}`, (j) => j.venue);
  const [t] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const [team, setTeam] = useState(""); const [note, setNote] = useState("");
  return <ZCard><b>{v ? v.name : code}</b>{v && <p>{v.city} · {v.sports.map(nice).join(", ")} · {v.open}–{v.close}</p>}
    <F label="Day (YYYY-MM-DD)" v={day} set={setDay} max={10} /><ZBtn kind="sec" onClick={load}>Show slots</ZBtn>
    {a && (a.open ? <><ZChips items={a.slots.map((s) => [s.start, `${s.start}${s.available ? "" : " (taken)"}`])} value="" onChange={() => {}} scroll />
      {t && t.filter((x) => x.my_role === "captain" || x.my_status === "active").length > 0 && <Pick label="For team (optional)" v={team} set={setTeam} items={[["", "Just me"], ...t.filter((x) => x.my_status === "active").map((x) => [x.code, x.name])]} />}
      <F label="Note to the owner (optional)" v={note} set={setNote} max={160} />
      {a.slots.filter((s) => s.available).map((s) => <ZBtn key={s.start} kind="sec" disabled={A.busy} onClick={async () => { const r = await A.act(`${S}/venues/${code}/book`, "POST", { day: a.day, start: s.start, team: team || undefined, note }, `Requested ${s.start}. It is confirmed only when the owner agrees.`); if (r && onDone) onDone(); }}>Request {s.start}</ZBtn>)}</> : <p>Closed that day.</p>)}
    {err && !a && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{A.note}<p style={{ fontSize: 12, opacity: 0.7 }}>A slot is a request until the owner confirms. No payment is taken in HOWDI.</p></ZCard>;
}
function Venues({ ctx }) {
  const [sp, setSp] = useState(""); const [city, setCity] = useState(""); const [open, setOpen] = useState(null);
  const [d, err, load] = useLoad(ctx, `${S}/find?kind=venues&sport=${sp}&city=${encodeURIComponent(city.trim())}`, (j) => j.venues); const [b] = useLoad(ctx, `${S}/bookings`, (j) => j.bookings);
  return <><ZCard><Pick label="Sport" v={sp} set={setSp} items={[["", "Any sport"], ...SP]} /><F label="City (optional)" v={city} set={setCity} max={60} /><ZBtn kind="sec" onClick={load}>Search</ZBtn></ZCard>
    {!d ? <Wait d={d} err={err} /> : d.length ? <ZList>{d.map((v) => <ZRow key={v.code} icon={ZI.pin || ZI.store} title={v.name} sub={`${v.city} · ${v.sports.map(nice).join(", ")}`} right={<ZBtn kind="sec" onClick={() => setOpen(open === v.code ? null : v.code)}>Slots</ZBtn>} />)}</ZList> : <Empty t="No listed venues match. Venues appear only when their owners choose to list them." />}
    {open && <VenueBook ctx={ctx} code={open} />}
    <ZSection title="Your slot requests">{b && b.length ? <ZList>{b.map((x) => <ZRow key={x.code} icon={ZI.calendar} title={`${x.venue} · ${x.day} ${x.start}`} sub={nice(x.status)} right={["requested", "confirmed"].includes(x.status) ? <L onClick={async () => { await ctxPost(ctx, `${S}/bookings/${x.code}/cancel`); load(); }}>Cancel</L> : null} />)}</ZList> : <Empty t="No requests yet." />}</ZSection></>;
}
const ctxPost = (ctx, path, body) => ctx.api(path, { method: "POST", body: body || {} });
export const SPT008 = mk("SPT008", "Turf & venue discovery", "find venues", Venues);
function SlotByCode({ ctx }) { const [c, setC] = useState(""); const [go, setGo] = useState(""); return <><ZCard><F label="Venue code (e.g. VEN-ABC234)" v={c} set={(v) => setC(v.toUpperCase())} max={10} /><ZBtn disabled={!/^VEN-[A-Z2-7]{6}$/.test(c)} onClick={() => setGo(c)}>Open venue</ZBtn></ZCard>{go && <VenueBook key={go} ctx={ctx} code={go} />}</>; }
export const SPT009 = mk("SPT009", "Slot booking", "request a slot", SlotByCode);

// ---------- SPT018 venue owner + SPD004 calendar
const DAYS = [[0, "Sun"], [1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"]];
function OwnerVenues({ ctx }) {
  const [d, err, load] = useLoad(ctx, `${S}/venues`, (j) => j.venues); const A = useAct(ctx, load); const [open, setOpen] = useState(null);
  const [f, setF] = useState({ name: "", city: "", address: "", sport: "football", open: "06:00", close: "22:00", slot: "60", days: [0, 1, 2, 3, 4, 5, 6], disc: false });
  if (!d) return <Wait d={d} err={err} />;
  return <>{A.note}<ZSection title="Your venues">{d.length ? d.map((v) => <ZCard key={v.code}><b>{v.name}</b> <ZPill>{v.code}</ZPill><p>{v.city} · {v.sports.map(nice).join(", ")} · {v.open}–{v.close} · {v.slot_minutes} min slots · {v.discoverable ? "listed to members" : "not listed (code only)"}</p>
    <ZBtn kind="sec" onClick={() => setOpen(open === v.code ? null : v.code)}>Requests</ZBtn><ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/venues/${v.code}/edit`, "POST", { discoverable: !v.discoverable }, v.discoverable ? "No longer listed." : "Listed to signed-in members.")}>{v.discoverable ? "Unlist" : "List to members"}</ZBtn>
    {open === v.code && <VenueRequests ctx={ctx} code={v.code} />}</ZCard>) : <Empty t="You have no venue yet." />}</ZSection>
    <ZSection title="Add a venue"><ZCard><F label="Name" v={f.name} set={(v) => setF({ ...f, name: v })} /><F label="City" v={f.city} set={(v) => setF({ ...f, city: v })} max={60} /><F label="Address (shown only to you)" v={f.address} set={(v) => setF({ ...f, address: v })} max={160} />
      <Pick label="Sport" v={f.sport} set={(v) => setF({ ...f, sport: v })} items={SP} /><F label="Opens (HH:MM)" v={f.open} set={(v) => setF({ ...f, open: v })} max={5} /><F label="Closes (HH:MM)" v={f.close} set={(v) => setF({ ...f, close: v })} max={5} />
      <Pick label="Slot length" v={f.slot} set={(v) => setF({ ...f, slot: v })} items={[["30", "30 min"], ["60", "60 min"], ["90", "90 min"], ["120", "120 min"]]} />
      <ZChips items={DAYS.map(([k, l]) => [String(k), l])} value={f.days.map(String)} multi onChange={(k) => setF({ ...f, days: f.days.includes(Number(k)) ? f.days.filter((x) => x !== Number(k)) : [...f.days, Number(k)] })} />
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={f.disc} onChange={(e) => setF({ ...f, disc: e.target.checked })} /> List to signed-in members</label>
      <ZBtn disabled={A.busy || f.name.trim().length < 2 || f.city.trim().length < 2} onClick={() => A.act(`${S}/venues`, "POST", { name: f.name, city: f.city, address: f.address, sports: [f.sport], open: f.open, close: f.close, slot_minutes: Number(f.slot), days: f.days, discoverable: f.disc }, "Venue added.")}>Add venue</ZBtn></ZCard></ZSection></>;
}
function VenueRequests({ ctx, code }) {
  const [d, , load] = useLoad(ctx, `${S}/venues/${code}/bookings`, (j) => j.bookings); const A = useAct(ctx, load);
  return <>{A.note}{!d ? <Wait d={d} /> : d.length ? <ZList>{d.map((b) => <ZRow key={b.code} icon={ZI.calendar} title={`${b.day} ${b.start}–${b.end}`} sub={`${b.by || "member"} · ${nice(b.status)}${b.note ? " · " + b.note : ""}`}
    right={b.status === "requested" ? <span><L off={A.busy} onClick={() => A.act(`${S}/bookings/${b.code}/decide`, "POST", { decision: "confirm" }, "Confirmed.")}>Confirm</L><L off={A.busy} onClick={() => A.act(`${S}/bookings/${b.code}/decide`, "POST", { decision: "decline" }, "Declined.")}>Decline</L></span> : b.status === "confirmed" ? <L onClick={() => A.act(`${S}/bookings/${b.code}/cancel`, "POST", {}, "Cancelled.")}>Cancel</L> : null} />)}</ZList> : <Empty t="No requests yet." />}</>;
}
export const SPT018 = mk("SPT018", "Venue owner dashboard", "manage your venues", OwnerVenues);
function Calendar({ ctx }) {
  const [d, err] = useLoad(ctx, `${S}/venues`, (j) => j.venues);
  if (!d) return <Wait d={d} err={err} />;
  return d.length ? d.map((v) => <ZSection key={v.code} title={v.name}><VenueRequests ctx={ctx} code={v.code} /></ZSection>) : <Empty t="You have no venue yet. Add one under Venue owner dashboard." />;
}
export const SPD004 = mk("SPD004", "Venue bookings calendar", "see venue bookings", Calendar);

// ---------- tournaments
function Standings({ x }) {
  return <><ZCard><b>{x.tournament.name}</b> <ZPill>{x.tournament.status}</ZPill><p>{nice(x.tournament.sport)} · up to {x.tournament.max_teams} teams · {x.tournament.points}</p></ZCard>
    <ZSection title="Points table">{x.standings.length ? <ZCard>{x.standings.map((r) => <p key={r.team}>{r.position}. {r.team} — P{r.played} W{r.won} D{r.drawn} L{r.lost} · GD {r.gd} · <b>{r.points} pts</b></p>)}<p style={{ fontSize: 12, opacity: 0.7 }}>{x.standings_note}</p></ZCard> : <Empty t="No teams approved yet." />}</ZSection>
    <ZSection title="Fixtures">{x.fixtures.length ? <ZList>{x.fixtures.map((m) => <ZRow key={m.code} icon={ZI.calendar} title={`${m.home.name} v ${m.away.name}`} sub={`${m.round ? "Round " + m.round + " · " : ""}${fmt(m.scheduled_at)}${m.result_state === "confirmed" ? ` · ${m.home_score}–${m.away_score}` : m.result_state === "proposed" ? ` · ${m.home_score}–${m.away_score} (waiting for confirmation)` : m.result_state === "disputed" ? " · result disputed" : ""}`} />)}</ZList> : <Empty t="No fixtures yet." />}</ZSection></>;
}
function TourneyView({ ctx, code }) { const [d, err] = useLoad(ctx, `${S}/tournaments/${code}`, (j) => j); return d ? <Standings x={d} /> : <Wait d={d} err={err} />; }
function Discover({ ctx }) {
  const [sp, setSp] = useState(""); const [city, setCity] = useState(""); const [open, setOpen] = useState(null);
  const [d, err, load] = useLoad(ctx, `${S}/find?kind=tournaments&sport=${sp}&city=${encodeURIComponent(city.trim())}`, (j) => j.tournaments);
  return <><ZCard><Pick label="Sport" v={sp} set={setSp} items={[["", "Any sport"], ...SP]} /><F label="City (optional)" v={city} set={setCity} max={60} /><ZBtn kind="sec" onClick={load}>Search</ZBtn></ZCard>
    {!d ? <Wait d={d} err={err} /> : d.length ? <ZList>{d.map((t) => <ZRow key={t.code} icon={ZI.calendar} title={t.name} sub={`${nice(t.sport)}${t.city ? " · " + t.city : ""} · ${nice(t.status)} · ${t.code}`} right={<ZBtn kind="sec" onClick={() => setOpen(open === t.code ? null : t.code)}>View</ZBtn>} />)}</ZList> : <Empty t="No open tournaments. Organisers choose whether to list theirs." />}
    {open && <TourneyView key={open} ctx={ctx} code={open} />}</>;
}
export const SPT010 = mk("SPT010", "Tournament discovery", "find tournaments", Discover);
function Register({ ctx }) {
  const [t] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const [m, , load] = useLoad(ctx, `${S}/tournaments`, (j) => j.tournaments); const A = useAct(ctx, load); const [code, setCode] = useState(""); const [team, setTeam] = useState("");
  if (!t) return <Wait d={t} />; const caps = t.filter((x) => x.my_role === "captain");
  return <>{A.note}{!caps.length ? <ZNote kind="info"><span>Only a team captain can register a team. Create a team first.</span></ZNote> : <ZCard><F label="Tournament code (e.g. TRN-ABC234)" v={code} set={(v) => setCode(v.toUpperCase())} max={10} /><Pick label="Your team" v={team || caps[0].code} set={setTeam} items={caps.map((x) => [x.code, `${x.name} (${nice(x.sport)})`])} />
    <ZBtn disabled={A.busy || !/^TRN-[A-Z2-7]{6}$/.test(code)} onClick={() => A.act(`${S}/tournaments/${code}/register`, "POST", { team: team || caps[0].code }, "Registration sent. The organiser approves it.")}>Register team</ZBtn><p style={{ fontSize: 12, opacity: 0.7 }}>No entry fee is collected here.</p></ZCard>}
    <ZSection title="Tournaments you are in">{m && m.length ? <ZList>{m.map((x) => <ZRow key={x.code} icon={ZI.calendar} title={x.name} sub={`${nice(x.status)} · ${x.code}`} right={!x.mine && caps.length ? <L onClick={() => A.act(`${S}/tournaments/${x.code}/withdraw`, "POST", { team: (team || caps[0].code) }, "Withdrawn.")}>Withdraw {team ? "" : caps[0].name}</L> : null} />)}</ZList> : <Empty t="Nothing yet." />}</ZSection></>;
}
export const SPT011 = mk("SPT011", "Tournament registration", "register a team", Register);
function Fixtures({ ctx }) {
  const [m] = useLoad(ctx, `${S}/tournaments`, (j) => j.tournaments); const [sel, setSel] = useState(""); const [code, setCode] = useState("");
  if (!m) return <Wait d={m} />; const cur = sel || (m[0] && m[0].code) || "";
  return <>{m.length > 0 && <ZChips items={m.map((x) => [x.code, x.name])} value={cur} onChange={setSel} scroll />}{cur ? <TourneyView key={cur} ctx={ctx} code={cur} /> : <Empty t="You are not in a tournament yet." />}
    <ZCard><F label="Or open a tournament by code" v={code} set={(v) => setCode(v.toUpperCase())} max={10} />{/^TRN-[A-Z2-7]{6}$/.test(code) && <TourneyView key={code} ctx={ctx} code={code} />}</ZCard></>;
}
export const SPT012 = mk("SPT012", "Fixtures & points table", "see fixtures and the table", Fixtures);

// ---------- matches: SPT003 centre, SPT014 results
function Matches({ ctx, results }) {
  const [d, err, load] = useLoad(ctx, `${S}/matches`, (j) => j.matches); const [t] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const A = useAct(ctx, load);
  const [sc, setSc] = useState({}); const [h, setH] = useState(""); const [a, setA] = useState(""); const [when, setWhen] = useState(""); const [v, setV] = useState("");
  if (!d || !t) return <Wait d={d} err={err} />; const caps = t.filter((x) => x.my_role === "captain");
  const list = results ? d.filter((x) => x.status === "completed" || x.result_state !== "none") : d.filter((x) => x.status !== "completed" || x.result_state === "none");
  const s = (c, k) => (sc[c] || {})[k] || ""; const setS = (c, k, val) => setSc({ ...sc, [c]: { ...(sc[c] || {}), [k]: val.replace(/\D/g, "").slice(0, 3) } });
  return <>{A.note}{list.length ? list.map((m) => <ZCard key={m.code}><b>{m.home.name} v {m.away.name}</b> <ZPill>{m.tournament ? "Tournament" : "Friendly"}</ZPill><p>{fmt(m.scheduled_at)}{m.venue ? " · " + m.venue : ""} · {m.status === "cancelled" ? "cancelled" : m.result_state === "confirmed" ? `Final ${m.home_score}–${m.away_score}` : m.result_state === "proposed" ? `Proposed ${m.home_score}–${m.away_score} (the other side must confirm)` : m.result_state === "disputed" ? `Disputed (${m.home_score}–${m.away_score})` : "Not played yet"}</p>
      {m.result_state === "proposed" && <><ZBtn disabled={A.busy} onClick={() => A.act(`${S}/matches/${m.code}/confirm`, "POST", {}, "Result confirmed.")}>Confirm</ZBtn><ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/matches/${m.code}/dispute`, "POST", {}, "Marked as disputed.")}>Dispute</ZBtn></>}
      {["none", "disputed"].includes(m.result_state) && m.status !== "cancelled" && <><div style={{ display: "flex", gap: 8 }}><ZInput inputMode="numeric" aria-label={`${m.home.name} score`} placeholder={m.home.name} value={s(m.code, "h")} onChange={(e) => setS(m.code, "h", e.target.value)} /><ZInput inputMode="numeric" aria-label={`${m.away.name} score`} placeholder={m.away.name} value={s(m.code, "a")} onChange={(e) => setS(m.code, "a", e.target.value)} /></div>
        <ZBtn kind="sec" disabled={A.busy || s(m.code, "h") === "" || s(m.code, "a") === ""} onClick={() => A.act(`${S}/matches/${m.code}/result`, "POST", { home_score: Number(s(m.code, "h")), away_score: Number(s(m.code, "a")) }, "Result sent.")}>Send result</ZBtn></>}</ZCard>) : <Empty t={results ? "No results yet." : "No matches yet."} />}
    {!results && <ZSection title="Schedule a friendly">{caps.length ? <ZCard><Pick label="Your team (home)" v={h || caps[0].code} set={setH} items={caps.map((x) => [x.code, x.name])} /><F label="Opponent team code (e.g. TEM-ABC234)" v={a} set={(x) => setA(x.toUpperCase())} max={10} /><F label="When (India time)" v={when} set={setWhen} type="datetime-local" max={20} /><F label="Where (optional)" v={v} set={setV} max={120} />
      <ZBtn disabled={A.busy || !/^TEM-[A-Z2-7]{6}$/.test(a)} onClick={async () => { const r = await A.act(`${S}/matches`, "POST", { home: h || caps[0].code, away: a, scheduled_at: when ? ist(when) : undefined, venue: v }, "Match scheduled."); if (r) setA(""); }}>Schedule</ZBtn></ZCard> : <Empty t="Only a team captain can schedule a match." />}</ZSection>}
    <ZNote kind="info"><span>Live scores, live scoring and highlights are not available. A result counts only after the other side (or the organiser) confirms it.</span></ZNote></>;
}
export const SPT003 = mk("SPT003", "Match centre", "see your matches", (p) => <Matches {...p} />);
export const SPT014 = mk("SPT014", "Match result", "see results", (p) => <Matches {...p} results />);

// ---------- SPD001 desk, SPD002 builder, SPD003 registrations
function Desk({ ctx, mode }) {
  const [d, err, load] = useLoad(ctx, `${S}/tournaments`, (j) => j.tournaments.filter((t) => t.mine)); const A = useAct(ctx, load); const [sel, setSel] = useState("");
  const [f, setF] = useState({ name: "", sport: "football", city: "", n: "8", start: "", disc: false }); const [first, setFirst] = useState(""); const [gap, setGap] = useState("7");
  if (!d) return <Wait d={d} err={err} />; const cur = sel || (d[0] && d[0].code) || ""; const t = d.find((x) => x.code === cur);
  const NEXT = { draft: [["registration", "Open registration"], ["cancelled", "Cancel"]], registration: [["running", "Start"], ["cancelled", "Cancel"]], running: [["completed", "Complete"], ["cancelled", "Cancel"]] };
  return <>{A.note}{d.length > 0 && <ZChips items={d.map((x) => [x.code, x.name])} value={cur} onChange={setSel} scroll />}
    {t && mode === "desk" && <ZCard><b>{t.name}</b> <ZPill>{t.status}</ZPill><p>{t.code} · {nice(t.sport)} · up to {t.max_teams} teams</p>{(NEXT[t.status] || []).map(([to, l]) => <ZBtn key={to} kind={to === "cancelled" ? "sec" : undefined} disabled={A.busy} onClick={() => A.act(`${S}/tournaments/${t.code}/status`, "POST", { to }, "Updated.")}>{l}</ZBtn>)}</ZCard>}
    {t && mode === "regs" && <Regs ctx={ctx} code={t.code} />}
    {t && mode === "builder" && <>{t.status === "running" ? <ZCard><F label="First round date (YYYY-MM-DD)" v={first} set={setFirst} max={10} /><F label="Days between rounds" v={gap} set={setGap} max={2} /><ZBtn disabled={A.busy || first.length !== 10} onClick={() => A.act(`${S}/tournaments/${t.code}/fixtures`, "POST", { first_round_on: first, round_days: Number(gap) }, "Fixtures built (every team plays every other team once).")}>Build round-robin fixtures</ZBtn></ZCard> : <ZNote kind="info"><span>Start the tournament in the Tournament desk before building fixtures.</span></ZNote>}
      <OrgMatches ctx={ctx} code={t.code} /></>}
    {mode === "desk" && <ZSection title="Create a tournament"><ZCard><F label="Name" v={f.name} set={(v) => setF({ ...f, name: v })} /><Pick label="Sport" v={f.sport} set={(v) => setF({ ...f, sport: v })} items={SP} /><F label="City (optional)" v={f.city} set={(v) => setF({ ...f, city: v })} max={60} /><F label="Maximum teams (2–32)" v={f.n} set={(v) => setF({ ...f, n: v.replace(/\D/g, "") })} max={2} /><F label="Starts on (YYYY-MM-DD, optional)" v={f.start} set={(v) => setF({ ...f, start: v })} max={10} />
      <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={f.disc} onChange={(e) => setF({ ...f, disc: e.target.checked })} /> List it for signed-in members to find</label>
      <ZBtn disabled={A.busy || f.name.trim().length < 3} onClick={() => A.act(`${S}/tournaments`, "POST", { name: f.name, sport: f.sport, city: f.city, max_teams: Number(f.n), starts_on: f.start || undefined, discoverable: f.disc }, "Tournament created as a draft.")}>Create</ZBtn></ZCard></ZSection>}
    {mode !== "desk" && !d.length && <Empty t="You are not running a tournament. Create one in the Tournament desk." />}</>;
}
function Regs({ ctx, code }) {
  const [x, , load] = useLoad(ctx, `${S}/tournaments/${code}`, (j) => j); const A = useAct(ctx, load);
  if (!x) return <Wait d={x} />;
  return <>{A.note}{x.teams.length ? <ZList>{x.teams.map((t) => <ZRow key={t.code} icon={ZI.users} title={t.name} sub={`${nice(t.status)} · ${t.code}`} right={t.status === "requested" ? <span><L off={A.busy} onClick={() => A.act(`${S}/tournaments/${code}/decide`, "POST", { team: t.code, decision: "approve" }, "Approved.")}>Approve</L><L off={A.busy} onClick={() => A.act(`${S}/tournaments/${code}/decide`, "POST", { team: t.code, decision: "reject" }, "Rejected.")}>Reject</L></span> : null} />)}</ZList> : <Empty t="No teams have registered yet." />}
    <ZNote kind="info"><span>Entry fees and payments are not available. Registration is free and approved by you.</span></ZNote></>;
}
function OrgMatches({ ctx, code }) {
  const [x, , load] = useLoad(ctx, `${S}/tournaments/${code}`, (j) => j); const A = useAct(ctx, load); const [sc, setSc] = useState({});
  if (!x) return <Wait d={x} />;
  return <>{A.note}{x.fixtures.length ? <ZList>{x.fixtures.map((m) => { const v = sc[m.code] || {}; return <ZRow key={m.code} icon={ZI.calendar} title={`R${m.round || "-"} ${m.home.name} v ${m.away.name}`} sub={m.result_state === "confirmed" ? `Final ${m.home_score}–${m.away_score}` : m.result_state === "proposed" ? `Proposed ${m.home_score}–${m.away_score}` : fmt(m.scheduled_at)}
    right={m.result_state !== "confirmed" && m.status !== "cancelled" ? <span><input aria-label="Home score" style={{ width: 36 }} value={v.h || ""} onChange={(e) => setSc({ ...sc, [m.code]: { ...v, h: e.target.value.replace(/\D/g, "").slice(0, 3) } })} /> – <input aria-label="Away score" style={{ width: 36 }} value={v.a || ""} onChange={(e) => setSc({ ...sc, [m.code]: { ...v, a: e.target.value.replace(/\D/g, "").slice(0, 3) } })} />
      <L off={A.busy || v.h == null || v.h === "" || v.a == null || v.a === ""} onClick={() => A.act(`${S}/matches/${m.code}/result`, "POST", { home_score: Number(v.h), away_score: Number(v.a) }, "Result recorded.")}>Record</L></span> : null} />; })}</ZList> : null}</>;
}
export const SPD001 = mk("SPD001", "Tournament desk", "run a tournament", (p) => <Desk {...p} mode="desk" />);
export const SPD002 = mk("SPD002", "Fixtures builder", "build fixtures", (p) => <Desk {...p} mode="builder" />);
export const SPD003 = mk("SPD003", "Registrations", "approve registrations", (p) => <Desk {...p} mode="regs" />);

// ---------- SPT015 academy
function Academy({ ctx }) {
  const [mine, , lm] = useLoad(ctx, `${S}/academies`, (j) => j.academies); const [my, , ly] = useLoad(ctx, `${S}/sessions/mine`, (j) => j.sessions); const [sp, setSp] = useState(""); const [city, setCity] = useState("");
  const [fd, err, lf] = useLoad(ctx, `${S}/find?kind=academies&sport=${sp}&city=${encodeURIComponent(city.trim())}`, (j) => j.academies); const [open, setOpen] = useState(null);
  const A = useAct(ctx, async () => { await Promise.all([lm(), ly()]); }); const [f, setF] = useState({ name: "", sport: "football", city: "", about: "", disc: false });
  return <>{A.note}
    <ZSection title="Your bookings">{my && my.length ? <ZList>{my.map((s) => <ZRow key={s.code} icon={ZI.calendar} title={`${s.title} · ${s.academy}`} sub={`${fmt(s.starts_at)} · ${nice(s.my_status)}${s.status === "cancelled" ? " · session cancelled" : ""}`} right={["booked", "waitlisted"].includes(s.my_status) ? <L onClick={() => A.act(`${S}/sessions/${s.code}/leave`, "POST", {}, "Booking cancelled.")}>Cancel</L> : null} />)}</ZList> : <Empty t="No sessions booked." />}</ZSection>
    <ZSection title="Find an academy"><ZCard><Pick label="Sport" v={sp} set={setSp} items={[["", "Any sport"], ...SP]} /><F label="City (optional)" v={city} set={setCity} max={60} /><ZBtn kind="sec" onClick={lf}>Search</ZBtn></ZCard>
      {!fd ? <Wait d={fd} err={err} /> : fd.length ? <ZList>{fd.map((a) => <ZRow key={a.code} icon={ZI.users} title={a.name} sub={`${nice(a.sport)} · ${a.city} · not verified by HOWDI`} right={<ZBtn kind="sec" onClick={() => setOpen(open === a.code ? null : a.code)}>Sessions</ZBtn>} />)}</ZList> : <Empty t="No listed academies match." />}
      {open && <Sessions key={open} ctx={ctx} code={open} onChange={ly} />}</ZSection>
    <ZSection title="Your academy (coaches)">{mine && mine.map((a) => <div key={a.code}><ZCard><b>{a.name}</b> <ZPill>{a.code}</ZPill><p>{a.verification_note}</p></ZCard><Sessions ctx={ctx} code={a.code} coach onChange={ly} /></div>)}
      <ZCard><F label="Academy name" v={f.name} set={(v) => setF({ ...f, name: v })} /><Pick label="Sport" v={f.sport} set={(v) => setF({ ...f, sport: v })} items={SP} /><F label="City" v={f.city} set={(v) => setF({ ...f, city: v })} max={60} /><ZField label="About (optional)"><ZArea value={f.about} maxLength={300} onChange={(e) => setF({ ...f, about: e.target.value })} /></ZField>
        <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={f.disc} onChange={(e) => setF({ ...f, disc: e.target.checked })} /> List to signed-in members</label>
        <ZBtn disabled={A.busy || f.name.trim().length < 3 || f.city.trim().length < 2} onClick={() => A.act(`${S}/academies`, "POST", { name: f.name, sport: f.sport, city: f.city, about: f.about, discoverable: f.disc }, "Academy created. It is not verified by HOWDI.")}>Create academy</ZBtn></ZCard></ZSection></>;
}
function Sessions({ ctx, code, coach, onChange }) {
  const [d, , load] = useLoad(ctx, `${S}/academies/${code}/sessions`, (j) => j.sessions); const A = useAct(ctx, async () => { await load(); if (onChange) onChange(); }); const [f, setF] = useState({ t: "", s: "", e: "", c: "20", l: "" });
  return <>{A.note}{!d ? <Wait d={d} /> : d.length ? <ZList>{d.map((s) => <ZRow key={s.code} icon={ZI.calendar} title={s.title} sub={`${fmt(s.starts_at)} · ${s.booked}/${s.capacity} booked${s.waitlisted ? ` · ${s.waitlisted} waiting` : ""}${s.location ? " · " + s.location : ""}${s.status === "cancelled" ? " · cancelled" : ""}`}
    right={coach ? (s.status === "scheduled" ? <L onClick={() => A.act(`${S}/sessions/${s.code}/cancel`, "POST", {}, "Session cancelled; people were told.")}>Cancel</L> : null) : s.status === "scheduled" && !s.my_status ? <ZBtn kind="sec" disabled={A.busy} onClick={() => A.act(`${S}/sessions/${s.code}/join`, "POST", {}, "Booked (or on the waiting list). Free.")}>Book</ZBtn> : s.my_status ? <ZPill>{nice(s.my_status)}</ZPill> : null} />)}</ZList> : <Empty t="No upcoming sessions." />}
    {coach && <ZCard><b>Add a session</b><F label="Title" v={f.t} set={(v) => setF({ ...f, t: v })} max={100} /><F label="Starts (India time)" v={f.s} set={(v) => setF({ ...f, s: v })} type="datetime-local" max={20} /><F label="Ends (India time)" v={f.e} set={(v) => setF({ ...f, e: v })} type="datetime-local" max={20} /><F label="Places" v={f.c} set={(v) => setF({ ...f, c: v.replace(/\D/g, "") })} max={3} /><F label="Where (optional)" v={f.l} set={(v) => setF({ ...f, l: v })} max={120} />
      <ZBtn disabled={A.busy || f.t.trim().length < 3 || !f.s || !f.e} onClick={() => A.act(`${S}/academies/${code}/sessions`, "POST", { title: f.t, starts_at: ist(f.s), ends_at: ist(f.e), capacity: Number(f.c), location: f.l }, "Session added.")}>Add session</ZBtn></ZCard>}</>;
}
export const SPT015 = mk("SPT015", "Academy & coaching", "see academies and sessions", Academy);

// ---------- SPT001 home
function Home({ ctx, go }) {
  const [t] = useLoad(ctx, `${S}/teams`, (j) => j.teams); const [m] = useLoad(ctx, `${S}/matches`, (j) => j.matches); const [b] = useLoad(ctx, `${S}/bookings`, (j) => j.bookings);
  const next = m ? m.filter((x) => x.status === "scheduled" && x.scheduled_at && new Date(x.scheduled_at) > new Date()).sort((x, y) => new Date(x.scheduled_at) - new Date(y.scheduled_at))[0] : null;
  const inv = t ? t.filter((x) => x.my_status === "invited").length : 0; const pend = m ? m.filter((x) => x.result_state === "proposed").length : 0;
  const R = (id, ti, sub) => <ZRow key={id} icon={ZI.users} title={ti} sub={sub} chev onClick={() => go(id)} />;
  return <>{(inv > 0 || pend > 0) && <ZNote kind="info"><span>{inv ? `${inv} team invitation${inv === 1 ? "" : "s"}. ` : ""}{pend ? `${pend} result${pend === 1 ? "" : "s"} waiting for your confirmation.` : ""}</span></ZNote>}
    <ZCard>{next ? <p><b>Next match:</b> {next.home.name} v {next.away.name} · {fmt(next.scheduled_at)}</p> : <p>No match is scheduled.</p>}<p>{t ? t.filter((x) => x.my_status === "active").length : 0} team(s) · {b ? b.filter((x) => x.status === "confirmed").length : 0} confirmed slot(s)</p></ZCard>
    <ZList>{R("SPT006", "Teams", "Create, invite, manage")}{R("SPT007", "Find players & teams", "Only members who opted in")}{R("SPT003", "Match centre", "Fixtures and results")}{R("SPT010", "Tournaments", "Discover, register, follow the table")}{R("SPT008", "Venues", "Find a turf and request a slot")}{R("SPT015", "Academy", "Coaching sessions")}{R("SPT004", "My profile", "Sports profile")}</ZList>
    <ZNote kind="info"><span>Live scores, fan clubs and match tickets are not available.</span></ZNote></>;
}
export const SPT001 = mk("SPT001", "Sports home", "use Sports", Home);

export const SPORTS_SCREENS = { SPT001, SPT003, SPT004, SPT005, SPT006, SPT007, SPT008, SPT009, SPT010, SPT011, SPT012, SPT014, SPT015, SPT018, SPD001, SPD002, SPD003, SPD004 };

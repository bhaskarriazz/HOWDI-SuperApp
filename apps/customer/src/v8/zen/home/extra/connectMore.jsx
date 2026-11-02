// Zen V2 — Home module: CONNECT PROPOSALS (CON/EVT/SPT/SPD/CIV/FAM/LIF, 71 Atlas entries). NEW ZEN V2 PROPOSALS composed from the Atlas titles;
// awaiting final visual acceptance. CON011 Follow management is live (GET /api/connect/connections/mine?type=..., the server applies
// privacy, blocking and visibility). Every other screen is a truthful "not available yet" state: nothing is created, booked, paid,
// posted, deactivated or deleted, and no children's, family or account records are collected. CNX00 is the hub.
import { useEffect, useState } from "react";
import { ZI, ZCard, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Page, Head, Skel, signedIn } from "../homeShared.jsx";
import { CONNECT_EVENTS } from "./connectEvents.jsx";
import { SPORTS_SCREENS } from "./sports.jsx";

const G = {
  CON: [
  ["CON011", "Follow management"]
],
  EVT: [
  ["EVT001", "Event discovery"],
  ["EVT002", "Event creation"],
  ["EVT003", "Event detail"],
  ["EVT004", "Ticket booking"],
  ["EVT005", "Invitation management"],
  ["EVT006", "Guest check-in"],
  ["EVT007", "Event organizer dashboard"],
  ["EVT008", "Cancellation and refunds"],
  ["EVT009", "Seat map selection"],
  ["EVT010", "My tickets & QR pass"],
  ["EVT011", "Waitlist"],
  ["EVT012", "Event live stream"],
  ["EVT013", "Event community chat"],
  ["EVT014", "Stall & vendor booking"],
  ["EVT015", "Sponsorship packages"],
  ["EVT016", "Gate staff scanner"],
  ["EVT017", "Organiser payouts"],
  ["EVT018", "Event reviews & photos"]
],
  SPT: [
  ["SPT001", "Sports home"],
  ["SPT002", "Live scores"],
  ["SPT003", "Match centre"],
  ["SPT004", "Player profile"],
  ["SPT005", "Become a player / coach"],
  ["SPT006", "Team create & manage"],
  ["SPT007", "Find players & teams"],
  ["SPT008", "Turf & venue discovery"],
  ["SPT009", "Slot booking"],
  ["SPT010", "Tournament discovery"],
  ["SPT011", "Tournament registration"],
  ["SPT012", "Fixtures & points table"],
  ["SPT013", "Live scoring (scorer)"],
  ["SPT014", "Match result & highlights"],
  ["SPT015", "Academy & coaching"],
  ["SPT016", "Fan club & community"],
  ["SPT017", "Match tickets"],
  ["SPT018", "Venue owner dashboard"]
],
  SPD: [
  ["SPD001", "Tournament desk"],
  ["SPD002", "Fixtures builder"],
  ["SPD003", "Registrations & payments"],
  ["SPD004", "Venue bookings calendar"],
  ["SPD005", "Sports operations (admin)"],
  ["SPD006", "Venue & academy verification (admin)"]
],
  CIV: [
  ["CIV006", "Community poll"],
  ["CIV007", "Volunteer opportunity"],
  ["CIV008", "Public event"],
  ["CIV009", "Emergency resources"],
  ["CIV010", "Civic moderation"]
],
  FAM: [
  ["FAM002", "Add a child"],
  ["FAM003", "Child profile"],
  ["FAM004", "Guardian permissions"],
  ["FAM005", "Add second guardian"],
  ["FAM006", "Transfer primary guardian"],
  ["FAM007", "Learner device session"],
  ["FAM008", "Coming-of-age claim"]
],
  LIF: [
  ["LIF003", "Role availability"],
  ["LIF004", "Store open, closed & holiday"],
  ["LIF005", "Account lifecycle"],
  ["LIF006", "Minor to adult lifecycle"],
  ["LIF007", "Dormant account reactivation"],
  ["LIF008", "Take a break / deactivate"],
  ["LIF009", "Delete account"],
  ["LIF010", "Deletion grace period"],
  ["LIF011", "Legacy contact"],
  ["LIF012", "Report a death"],
  ["LIF013", "Memorialised profile"],
  ["LIF014", "Role lifecycle"],
  ["LIF015", "Organisation lifecycle"],
  ["LIF016", "Listing & content lifecycle"],
  ["LIF017", "Life events & milestones"],
  ["LIF018", "Employee lifecycle"]
]
};
const TITLE = {"CON": "Connections", "EVT": "Events", "SPT": "Sports", "SPD": "Sports desk", "CIV": "Community", "FAM": "Family", "LIF": "Account and life moments"};
const WHY = {CON: "", EVT: "Events aren't available in the app yet. No events, tickets, passes, invitations, stalls or payouts exist, and no money moves in HOWDI.", SPT: "This part of Sports isn't available yet — live scores, live scoring, fan clubs and match tickets have no data source or approved contract. Nothing is sold, booked or paid.", SPD: "This sports operations tool isn't available yet — platform-wide operations and venue or academy verification need an approved admin contract. Nothing is paid or published.", CIV: "This community tool isn't available in the app yet. No polls, volunteer posts, public events or emergency listings exist, and nothing is posted or moderated here.", FAM: "Family accounts aren't available in the app yet. No child profiles or guardian links are created, and no children's information is collected or shown.", LIF: "This account and life-moment step isn't available in the app yet. Nothing about your account, content or contacts is changed, deactivated, deleted or memorialised here."};
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;

const pend = (id, title, why) => function P({ back, ctx }) {
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <ZNote kind="info" icon={ZI.alert}><span>{why}</span></ZNote><Foot /></Page>;
};

const TABS = [["followers", "Followers"], ["following", "Following"], ["requests", "Requests"], ["mutuals", "Mutuals"]];
export function CON011({ back, ctx }) {
  const user = signedIn(ctx); const [tab, setTab] = useState("followers"); const [st, setSt] = useState({ status: "loading", people: [] }); const [n, setN] = useState(0); const [msg, setMsg] = useState(null);
  useEffect(() => {
    if (!user) return undefined; let live = true; setSt({ status: "loading", people: [] });
    ctx.api(`/api/connect/connections/mine?type=${tab}`).then((d) => live && setSt({ status: "ready", people: Array.isArray(d?.people) ? d.people : [] }), (e) => live && setSt({ status: "error", people: [], code: e?.status }));
    return () => { live = false; };
  }, [ctx, user, tab, n]);
  // Everyone is addressed by public @username; the server applies privacy, blocking and who may be followed. Nothing is shown as done unless the server said so.
  const act = async (u, kind) => {
    setMsg(null); const base = `/api/connect/profile/username/${encodeURIComponent(u)}`;
    try {
      if (kind === "accept" || kind === "decline") { await ctx.api(`${base}/respond-follow-request`, { method: "PATCH", body: { accept: kind === "accept" } }); setMsg({ ok: true, t: kind === "accept" ? "Request accepted." : "Request declined." }); }
      else { const r = await ctx.api(`${base}/follow`, { method: "POST" }); setMsg({ ok: true, t: r?.requested ? "Request sent. They decide." : r?.following ? "Following." : "Unfollowed." }); }
      setN((x) => x + 1);
    } catch (e) { setMsg({ ok: false, t: (e && e.message) || "That didn't work. Try again." }); }
  };
  const Btn = ({ u, kind, children }) => <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => act(u, kind)}>{children}</button>;
  const right = (p) => {
    const u = p.public_username; if (!u) return null;
    if (tab === "requests") return <span><Btn u={u} kind="accept">Accept</Btn><Btn u={u} kind="decline">Decline</Btn></span>;
    if (p.viewer_following) return <Btn u={u} kind="follow">Unfollow</Btn>;
    if (p.request_pending) return <Btn u={u} kind="follow">Cancel request</Btn>;
    return tab === "mutuals" ? null : <Btn u={u} kind="follow">{p.follows_viewer ? "Follow back" : "Follow"}</Btn>;
  };
  return <Page id="CON011" bare><Head title="Follow management" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user ? <div className="zh-center"><div className="zh-ico-c">{ZI.lock}</div><h2>Sign in to see your network</h2><button type="button" className="zk-btn" onClick={() => ctx.requireLogin()}>Sign in</button></div> : <>
      <div className="zh-chips" role="group" aria-label="Network">{TABS.map(([k, l]) => <button key={k} type="button" className={`zh-chip${tab === k ? " on" : ""}`} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {st.status === "loading" && <div className="zk-card zk-list" aria-hidden="true"><div className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="55%" /></div></div>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>{st.code === 403 ? "This list is private." : "Your network didn't load. Try another tab or come back later."}</span></ZNote>}
      {st.status === "ready" && (st.people.length ? <ZList>{st.people.map((p, i) => <ZRow key={(p.public_username || "") + i} icon={ZI.users} title={p.full_name || p.public_username} sub={[p.public_username ? "@" + p.public_username : "", p.headline || p.profession_title].filter(Boolean).join(" · ")} right={right(p)} />)}</ZList> : <ZCard><p>Nobody here yet.</p></ZCard>)}
      {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</>}
    <Foot /></Page>;
}

export const SCREENS = { CON011 };
for (const [grp, list] of Object.entries(G)) for (const [id, t] of list) if (!SCREENS[id]) SCREENS[id] = pend(id, t, WHY[grp]);
Object.assign(SCREENS, CONNECT_EVENTS, SPORTS_SCREENS); // EVT001–003/005–007 and CIV006/007/010 are live (org-events.cjs, org-community.cjs)

export function CNX00({ back, go }) {
  return <Page id="CNX00" bare><Head title="More Connect screens" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <ZNote kind="info"><span>New Zen V2 proposals, awaiting final visual acceptance. Follow management is live; the rest say plainly that they aren't available yet.</span></ZNote>
    <ZList><ZRow icon={ZI.doc} title="More screens" sub="Welcome, system states, Spark assistants, Shop, Teach, Move" chev onClick={() => go("CNX01")} /></ZList>
    {Object.entries(G).map(([grp, list]) => <ZSection key={grp} title={TITLE[grp]}><ZList>{list.map(([id, t]) => <ZRow key={id} icon={ZI.users} title={t} sub={id === "CON011" || id in CONNECT_EVENTS || id in SPORTS_SCREENS ? "Live" : "Not available yet"} chev onClick={() => go(id)} />)}</ZList></ZSection>)}
  </Page>;
}
SCREENS.CNX00 = CNX00;

import React, { useCallback, useEffect, useState } from "react";
import { useRoute, href, PageHead, IconSearch, Denied, Unavailable } from "./core.jsx";
import { call, setToken, hasToken, setOnExpired, holds, adminSessionBoundary, signOutStaff } from "./live.js";
import SignIn from "./SignIn.jsx";
import ShopReviews from './screens/ShopReviews.jsx';
import {scopedAdminClient} from './shop-learn/scoped-client.mjs';
const createShopLearnClient = () => scopedAdminClient({call,boundary:adminSessionBoundary});
import Dashboard from "./screens/Dashboard.jsx";
import Campaigns from "./screens/Campaigns.jsx";
import RoleVerification from "./screens/RoleVerification.jsx";
import Disputes from "./screens/Disputes.jsx";
import BoostApprovals from "./screens/BoostApprovals.jsx";
import Subscriptions from "./screens/Subscriptions.jsx";
import SmartViewSafety from "./screens/SmartViewSafety.jsx";
import OrgReview from "./screens/OrgReview.jsx";
import ReviewerIdentities from "./screens/ReviewerIdentities.jsx";
import UsersAccounts from "./screens/UsersAccounts.jsx";
import MoreAdmin, { MORE } from "./screens/MoreAdmin.jsx";
import ConnectSafety from "./screens/ConnectSafety.jsx";
import AuditSecurity from "./screens/AuditSecurity.jsx";
import LearningIncidents from "./screens/LearningIncidents.jsx";
import LearningOverview from "./screens/LearningOverview.jsx";
import LearningContentReview from "./screens/LearningContentReview.jsx";
import SupportQueue from "./screens/SupportQueue.jsx";
import MoveOversight from "./screens/MoveOversight.jsx";
import WorksOversight from "./screens/WorksOversight.jsx";
import Cases from "./screens/Cases.jsx";
import HpayFinanceReadOnly from "./screens/HpayFinanceReadOnly.jsx";

// Sidebar exactly as the approved boards. `need` = the server permission the screen's data call requires (platform scope).
const SCREENS = {
  "x/users": { label: "Users & Identity", need: "users.read.masked", C: UsersAccounts, search: "Search users" },
  "x/hpay": { label: "HPay/Finance", need: "finance.read", C: HpayFinanceReadOnly, search: "Search finance record" },
  "x/shop": {label:"Shop",need:"shop.moderate",C:ShopReviews,search:"Search reviews"},
  "": { label: "Overview", C: Dashboard, search: "Search case, order or trip ID" },
  boost: { label: "Boost approvals", need: "boost.read", C: BoostApprovals, search: "Search campaign, owner or case ID" },
  campaigns: { label: "Campaigns", need: "boost.read", C: Campaigns, search: "Search campaign, owner or case ID" },
  subscriptions: { label: "Subscriptions", need: "subscriptions.read", C: Subscriptions, search: "Search plan or feature" },
  disputes: { label: "Disputes", need: "finance.read", C: Disputes, search: "Search case, order or trip ID" },
  roles: { label: "Role verification", need: "roles.review", C: RoleVerification, search: "Search applicant or application ID" },
  orgs: { label: "Organisation review", need: ["verification.review", "audit.read"], C: OrgReview, search: "Search organisation or application code" },
  reviewers: { label: "Reviewer identities", need: "staff.grant", C: ReviewerIdentities, search: "Search staff code" },
  safety: { label: "SmartView safety", need: "safety.read", C: SmartViewSafety, search: "Search domain or report ID" },
  "x/connect": { label: "Connect Safety", need: "moderation.read", C: ConnectSafety, search: "Search report code" },
  "x/learning-incidents": { label: "Learning incidents", need: "support.case.read", C: LearningIncidents, search: "Search incident" },
  "x/learn": { label: "Learn & Earn", need: "learn.read", C: LearningOverview, search: "Learn overview" },
  "x/learn-review": { label: "Learning content review", need: "learn.read", C: LearningContentReview, search: "Search content review" },
  "x/support": { label: "Support queue", need: "support.case.read", C: SupportQueue, search: "Search support queue" },
  "x/support-cases": { label: "Support cases", need: "support.case.read", C: Cases, search: "Search case reference" },
  "x/move": { label: "Move oversight", need: "rides.read", C: MoveOversight, search: "Move oversight" },
  "x/works": { label: "Works oversight", need: "works.read", C: WorksOversight, search: "Works oversight" },
  "x/audit": { label: "Audit & Security", need: ["audit.read", "learn.read"], C: AuditSecurity, search: "Search audit events" },
  ...Object.fromEntries(MORE.map(([r, label]) => [r, { label, ...(r === "feature-controls" || r === "provider-capabilities" || r === "notification-activity" ? { need: "platform.config.read" } : r === "runtime-incidents" ? { need: "audit.read" } : {}), C: MoreAdmin, search: "Search" }]))
};
const nav = (route, label, extra = {}) => ({ route, label, ...extra });
const NAV_MAIN = [
  nav("", "Overview"),
  nav("x/users", "Users & Identity"), nav("x/connect", "Connect Safety"), nav("x/shop", "Shop"), nav("x/works", "Works"),
  nav("x/learn", "Learn & Earn"), nav("x/learn-review", "Learning content review"), nav("x/learning-incidents", "Learning incidents"), nav("x/move", "Move"), nav("x/hpay", "HPay/Finance"),
  nav("x/support", "Support"), nav("x/content", "Content Control"), nav("x/audit", "Audit & Security"), nav("x/settings", "Settings")
];
const NAV_NEW = [
  nav("x/support-cases", "Support cases"),
  nav("boost", "Boost approvals"), nav("campaigns", "Campaigns"), nav("subscriptions", "Subscriptions"),
  nav("disputes", "Disputes"), nav("roles", "Role verification"), nav("orgs", "Organisation review"), nav("reviewers", "Reviewer identities"), nav("safety", "SmartView safety"),
  ...MORE.map(([r, label]) => nav(r, label))
];
const NOT_RELEASE = Object.fromEntries(NAV_MAIN.filter((n) => n.route.startsWith("x/")).map((n) => [n.route, n]));

export default function App() {
  const route = useRoute();
  const [authed, setAuthed] = useState(hasToken());
  const [me, setMe] = useState(null);       // { staff_code, role, display_name }
  const [grants, setGrants] = useState(null); // null = not loaded yet
  const [accessError, setAccessError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [expired, setExpired] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => { setOnExpired(() => { setToken(null); setAuthed(false); setMe(null); setGrants(null); setAccessError(""); setExpired(true); }); }, []);
  useEffect(() => { document.documentElement.setAttribute("data-theme", route.params.theme === "dark" ? "dark" : "light"); }, [route.params.theme]);
  useEffect(() => { setMenuOpen(false); setUserMenu(false); setSearch(""); }, [route.path, authed]);

  const load = useCallback(async () => {
    const origin = adminSessionBoundary();
    if (origin == null) return;
    setAccessError("");
    const [m, w] = await Promise.all([call("/api/admin/staff/me"), call("/api/admin/authz/whoami")]);
    if (origin !== adminSessionBoundary()) return;
    if (!m.ok || m.data?.identity?.type !== "staff" || !w.ok || !Array.isArray(w.data?.grants)) {
      setMe(null);
      setGrants(null);
      setAccessError(m.message || w.message || "The Admin service could not confirm your staff identity and permissions.");
      return;
    }
    setMe(m.data.identity);
    setGrants(w.data.grants);
  }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const signOut = async () => { const pending = signOutStaff(); setToken(null); setAuthed(false); setMe(null); setGrants(null); setAccessError(""); setUserMenu(false); await pending; };

  if (route.path === "activate" || !authed) {
    return <SignIn expired={expired} onSignedIn={(t) => { setToken(t); setExpired(false); setAuthed(true); window.location.hash = "#/"; }} route={route} />;
  }

  const entry = SCREENS[route.path];
  const stub = !entry && NOT_RELEASE[route.path];
  const isJourney = route.path.startsWith("disputes/");
  const base = isJourney ? "disputes" : route.path;
  const cur = SCREENS[base] || (stub ? { label: stub.label, search: "Search" } : SCREENS[""]);
  const curRoute = SCREENS[base] || stub ? base : "";
  const Screen = (SCREENS[base] || SCREENS[""]).C;
  const need = (SCREENS[base] || {}).need;
  const loaded = grants !== null;
  const allowed = !need || (loaded && (Array.isArray(need) ? need.some((a) => holds(grants, a)) : holds(grants, need)));
  const scopedSearch = allowed && (base === "x/connect" || base === "x/audit" || base === "x/learning-incidents" || base === "x/support");
  function onSearchKey(event) {
    if (event.key !== "Enter" || base !== "x/connect") return;
    const report = search.trim().toUpperCase();
    if (!/^MOD-\d{1,15}$/.test(report)) return;
    window.location.hash = href(base, { ...(route.params.theme === "dark" ? { theme: "dark" } : {}), report });
  }
  const roleLabel = me ? String(me.role || "").replace("_", " ") : "";

  const link = (n) => (
    <a key={n.route} className={"navlink" + (curRoute === n.route ? " active" : "")} aria-current={curRoute === n.route ? "page" : undefined} href={href(n.route)}>
      <span>{n.label}</span>{n.hold && <span className="holdtag" title="Money operations are disabled">HOLD</span>}
    </a>
  );

  return (
    <div className="shell">
      <nav className={"sidebar" + (menuOpen ? " open" : "")} aria-label="Admin navigation">
        <div className="wordmark"><b>HOWDI</b><span>Admin</span></div>
        {NAV_MAIN.map(link)}
        <div className="navgroup">NEW</div>
        {NAV_NEW.map(link)}
      </nav>
      {menuOpen && <button className="scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="iconbtn hamburger" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
          <div className="search"><IconSearch /><input key={`${base}:${scopedSearch}`} aria-label={cur.search} placeholder={cur.search} {...(scopedSearch ? { value: search, onChange: (event) => setSearch(event.target.value), onKeyDown: onSearchKey } : {})} /></div>
          <span className="previewpill" data-testid="money-pill" title="Moving money is disabled platform-wide">Money operations off</span>
          <div className="identity">
            <button className="userchip" aria-haspopup="true" aria-expanded={userMenu} aria-label={"Account menu: " + (me ? me.display_name + ", " + roleLabel : "loading")} onClick={() => setUserMenu((v) => !v)}>
              <span className="utext">{me ? me.display_name + " · " + roleLabel : "…"}</span>
              <span className="avatar" aria-hidden="true">{me ? String(me.display_name || "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase() : "…"}</span>
            </button>
            {userMenu && (
              <div className="usermenu" role="group" aria-label="Account menu">
                {me && <p className="mnote">{me.staff_code}</p>}
                <button className="btn sm" onClick={() => { const dark = route.params.theme === "dark"; window.location.hash = href(route.path, dark ? {} : { theme: "dark" }).slice(1); }}>
                  {route.params.theme === "dark" ? "Light theme" : "Dark theme"}
                </button>
                <button className="btn sm" onClick={signOut}>Sign out</button>
              </div>
            )}
          </div>
        </header>
        <main className="content" id="screen">
          {accessError ? <><Unavailable what="Staff access" detail={accessError} /><button type="button" className="btn" onClick={load}>Retry</button></>
            : stub ? <NotInRelease item={stub} />
            : !loaded ? <div className="card stategrid" role="status"><div><div className="spinner" style={{ margin: "0 auto" }} /><div className="statetitle">Checking your access…</div></div></div>
              : !allowed ? <><PageHead kicker={"ADMIN · " + cur.label.toUpperCase()} title={cur.label} /><Denied need={need} /></>
                : <Screen createClient={createShopLearnClient} params={route.params} route={route.path} what={(SCREENS[base] || {}).what} grants={grants} me={me} search={scopedSearch ? search : undefined} />}
        </main>
      </div>
    </div>
  );
}

function NotInRelease({ item }) {
  return (
    <>
      <PageHead kicker="ADMIN CONSOLE" title={item.label} />
      <div className="card stategrid" data-testid="not-in-release">
        <div>
          <span className="chip neutral">{item.hold ? "HOLD" : "Not part of this release"}</span>
          <div className="statetitle">{item.hold ? "HPay/Finance is on HOLD" : "Not part of this release"}</div>
          <div className="statebody">{item.hold ? "Money operations are disabled. Nothing in HPay/Finance can be changed from here." : item.label + " is outside this release."}</div>
        </div>
      </div>
    </>
  );
}

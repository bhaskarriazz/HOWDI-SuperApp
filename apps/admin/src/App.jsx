import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRoute, href, PageHead, IconSearch, Denied, Loading, Unavailable } from "./core.jsx";
import { call, setToken, hasToken, setOnExpired, setOnStepUpRequired, holds, holdsAny, adminSessionBoundary, signOutStaff } from "./live.js";
import SignIn from "./SignIn.jsx";
import StaffStepUp from "./StaffStepUp.jsx";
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
import FinanceControlStudio from "./screens/FinanceControlStudio.jsx";

// Sidebar exactly as the approved boards. `need` = the server permission the screen's data call requires (platform scope).
const SCREENS = {
  "x/users": { label: "Users & Identity", need: "users.read.masked", C: UsersAccounts, search: "Search users" },
  "x/hpay": { label: "HPay/Finance", need: "finance.read", C: HpayFinanceReadOnly, search: "Search finance record" },
  "finance-pricing": { label: "Finance & Commercial", need: "finance.pricing.read", C: FinanceControlStudio },
  "x/shop": {label:"Shop",need:"shop.moderate",C:ShopReviews,search:"Search reviews"},
  "": { label: "Overview", C: Dashboard, search: "Search case, order or trip ID" },
  boost: { label: "Boost approvals", need: "boost.read", C: BoostApprovals, search: "Search boost requests", searchable: true },
  campaigns: { label: "Campaigns", need: "boost.read", C: Campaigns, search: "Search campaigns", searchable: true },
  subscriptions: { label: "Subscriptions", need: "subscriptions.read", C: Subscriptions, search: "Search plan or feature" },
  disputes: { label: "Disputes", need: "finance.read", C: Disputes, search: "Search case, order or trip ID" },
  roles: { label: "Role verification", need: "roles.review", C: RoleVerification, search: "Search applicant or application ID" },
  orgs: { label: "Organisation review", need: ["verification.review", "audit.read"], C: OrgReview, search: "Search organisation or application code" },
  reviewers: { label: "Reviewer identities", need: "staff.grant", C: ReviewerIdentities, search: "Search staff code" },
  safety: { label: "SmartView safety", need: "safety.read", C: SmartViewSafety, search: "Search domain or report ID" },
  "x/connect": { label: "Connect Safety", need: "moderation.read", C: ConnectSafety, search: "Search report code", searchable: true },
  "x/learning-incidents": { label: "Learning incidents", need: "support.case.read", C: LearningIncidents, search: "Search incident", searchable: true },
  "x/learn": { label: "Learn & Earn", need: "learn.read", C: LearningOverview, search: "Learn overview" },
  "x/learn-review": { label: "Learning content review", need: "learn.read", C: LearningContentReview, search: "Search content review" },
  "x/support": { label: "Support queue", need: "support.case.read", C: SupportQueue, search: "Search support queue", searchable: true },
  "x/support-cases": { label: "Support cases", need: "support.case.read", C: Cases, search: "Search loaded case IDs or references", searchable: true },
  "x/move": { label: "Move oversight", need: "rides.read", C: MoveOversight, search: "Move oversight" },
  "x/works": { label: "Works oversight", need: "works.read", C: WorksOversight, search: "Works oversight" },
  "x/audit": { label: "Audit & Security", need: ["audit.read", "learn.read"], C: AuditSecurity, search: "Search audit events", searchable: true },
  ...Object.fromEntries(MORE.map(([r, label]) => [r, { label, C: MoreAdmin }])),
  "staff-roles": { label: "Staff admin roles", need: "staff.read", scoped: true, C: MoreAdmin },
  "view-as": { label: "Support view-as session", need: "support.access.read", C: MoreAdmin },
  "feature-controls": { label: "Feature controls", need: "platform.config.read", C: MoreAdmin },
  "provider-capabilities": { label: "Provider capabilities", need: "platform.config.read", C: MoreAdmin },
  lifecycle: { label: "Account lifecycle", need: "users.read.masked", C: MoreAdmin, search: "Search account lifecycle", searchable: true },
};
const nav = (route, label, extra = {}) => ({ route, label, ...extra });
const NAV_MAIN = [
  nav("", "Overview"),
  nav("x/users", "Users & Identity"), nav("x/connect", "Connect Safety"), nav("x/shop", "Shop"), nav("x/works", "Works"),
  nav("x/learn", "Learn & Earn"), nav("x/learn-review", "Learning content review"), nav("x/learning-incidents", "Learning incidents"), nav("x/move", "Move"), nav("x/hpay", "HPay/Finance"),
  nav("x/support", "Support"), nav("x/content", "Content Control"), nav("x/audit", "Audit & Security"), nav("x/settings", "Settings")
];
const NAV_NEW = [
  nav("finance-pricing", "Finance & Commercial"),
  nav("x/support-cases", "Support cases"),
  nav("boost", "Boost approvals"), nav("campaigns", "Campaigns"), nav("subscriptions", "Subscriptions"),
  nav("disputes", "Disputes"), nav("roles", "Role verification"), nav("orgs", "Organisation review"), nav("reviewers", "Reviewer identities"), nav("safety", "SmartView safety"),
  ...MORE.map(([r, label]) => nav(r, label))
];
const NOT_RELEASE = Object.fromEntries(NAV_MAIN.filter((n) => n.route.startsWith("x/")).map((n) => [n.route, n]));
const menuQuery = "(max-width: 768px)";

function hasScreenAccess(screen, grants) {
  if (!screen?.need) return true;
  if (grants === null) return false;
  const has = screen.scoped ? holdsAny : holds;
  return [].concat(screen.need).some((action) => has(grants, action));
}

export default function App() {
  const route = useRoute();
  const [authed, setAuthed] = useState(hasToken());
  const [me, setMe] = useState(null);       // { staff_code, role, display_name }
  const [grants, setGrants] = useState(null); // null = not loaded yet
  const [accessFailure, setAccessFailure] = useState(null);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia(menuQuery).matches);
  const [userMenu, setUserMenu] = useState(false);
  const [expired, setExpired] = useState(false);
  const [search, setSearch] = useState("");
  const [stepUp, setStepUp] = useState(false);
  const navRef = useRef(null);
  const menuButton = useRef(null);
  const menuWasOpen = useRef(false);

  useEffect(() => {
    setOnExpired(() => {
      setToken(null); setAuthed(false); setMe(null); setGrants(null); setAccessFailure(null);
      setCheckingAccess(false); setStepUp(false); setExpired(true);
    });
    setOnStepUpRequired(() => setStepUp(true));
    return () => { setOnExpired(() => {}); setOnStepUpRequired(() => {}); };
  }, []);
  useEffect(() => { document.documentElement.setAttribute("data-theme", route.params.theme === "dark" ? "dark" : "light"); }, [route.params.theme]);
  useEffect(() => { setMenuOpen(false); setUserMenu(false); setSearch(""); setStepUp(false); }, [route.path, authed]);
  useEffect(() => {
    const query = window.matchMedia(menuQuery);
    const update = () => { setNarrow(query.matches); if (!query.matches) setMenuOpen(false); };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (menuOpen && narrow) {
      (navRef.current?.querySelector('[aria-current="page"]') || navRef.current)?.focus();
      menuWasOpen.current = true;
    } else if (menuWasOpen.current) {
      menuWasOpen.current = false;
      if (narrow) menuButton.current?.focus();
    }
  }, [menuOpen, narrow]);

  const load = useCallback(async () => {
    const origin = adminSessionBoundary();
    if (origin == null) return;
    setCheckingAccess(true);
    setAccessFailure(null);
    const [m, w] = await Promise.all([call("/api/admin/staff/me"), call("/api/admin/authz/whoami")]);
    if (origin !== adminSessionBoundary()) return;
    setCheckingAccess(false);
    if (!m.ok || m.data?.identity?.type !== "staff" || !w.ok || !Array.isArray(w.data?.grants)) {
      setMe(null);
      setGrants(null);
      setAccessFailure({
        denied: m.kind === "denied" || w.kind === "denied",
        message: m.message || w.message || "The Admin service could not confirm your staff identity and permissions.",
      });
      return;
    }
    setMe(m.data.identity);
    setGrants(w.data.grants);
  }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const signOut = () => {
    void signOutStaff();
    setAuthed(false); setMe(null); setGrants(null); setAccessFailure(null);
    setCheckingAccess(false); setUserMenu(false); setStepUp(false);
  };

  if (route.path === "activate" || !authed) {
    return <SignIn key={route.path === "activate" ? "activate" : "sign-in"} expired={expired} onSignedIn={(t) => { setToken(t); setExpired(false); setAuthed(true); }} route={route} />;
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
  const allowed = hasScreenAccess(SCREENS[base], grants);
  const scopedSearch = loaded && allowed && cur.searchable;
  function onSearchKey(event) {
    if (event.key !== "Enter" || base !== "x/connect") return;
    const report = search.trim().toUpperCase();
    if (!/^MOD-\d{1,15}$/.test(report)) return;
    window.location.hash = href(base, { ...(route.params.theme === "dark" ? { theme: "dark" } : {}), report });
  }
  const roleLabel = me ? String(me.role || "").replace(/_/g, " ") : "";
  const mainLinks = NAV_MAIN.filter((item) => hasScreenAccess(SCREENS[item.route], grants));
  const extraLinks = NAV_NEW.filter((item) => hasScreenAccess(SCREENS[item.route], grants));
  const overlayOpen = narrow && menuOpen;

  function onNavigationKey(event) {
    if (!overlayOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setMenuOpen(false);
    } else if (event.key === "Tab") {
      const links = navRef.current?.querySelectorAll("a[href]");
      const first = links?.[0], last = links?.[links.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === navRef.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    }
  }

  const link = (n) => (
    <a key={n.route} className={"navlink" + (curRoute === n.route ? " active" : "")} aria-current={curRoute === n.route ? "page" : undefined} href={href(n.route)} onClick={() => setMenuOpen(false)}>
      <span>{n.label}</span>{n.hold && <span className="holdtag" title="Money operations are disabled">HOLD</span>}
    </a>
  );

  return (
    <div className="shell">
      <nav id="admin-navigation" ref={navRef} tabIndex={-1} inert={narrow && !menuOpen} className={"sidebar" + (overlayOpen ? " open" : "")} aria-label="Admin navigation" onKeyDown={onNavigationKey}>
        <div className="wordmark"><b>HOWDI</b><span>Admin</span></div>
        {mainLinks.map(link)}
        {extraLinks.length > 0 && <div className="navgroup">NEW</div>}
        {extraLinks.map(link)}
      </nav>
      {overlayOpen && <button type="button" className="scrim" tabIndex={-1} aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <div className="main" inert={overlayOpen}>
        <header className="topbar">
          <button ref={menuButton} type="button" className="iconbtn hamburger" aria-label="Open navigation menu" aria-controls="admin-navigation" aria-expanded={overlayOpen} onClick={() => setMenuOpen(true)}>☰</button>
          <div className="search"><IconSearch /><input key={base} type="search" maxLength={100} aria-label={scopedSearch ? cur.search : "Search unavailable on this page"} placeholder={scopedSearch ? cur.search : "Search unavailable on this page"} disabled={!scopedSearch} value={scopedSearch ? search : ""} onChange={(event) => setSearch(event.target.value)} onKeyDown={onSearchKey} /></div>
          <span className="previewpill" data-testid="money-pill" title="Moving money is disabled platform-wide">Money operations off</span>
          <div className="identity">
            <button className="userchip" aria-haspopup="true" aria-expanded={userMenu} aria-label={"Account menu: " + (me ? me.display_name + ", " + roleLabel : "loading")} onClick={() => setUserMenu((v) => !v)}>
              <span className="utext">{me ? me.display_name + " · " + roleLabel : "…"}</span>
              <span className="avatar" aria-hidden="true">{me ? String(me.display_name || "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase() : "…"}</span>
            </button>
            {userMenu && (
              <div className="usermenu" role="group" aria-label="Account menu">
                {me && <p className="mnote">{me.staff_code}</p>}
                <button className="btn sm" onClick={() => { window.location.hash = href(route.path, { ...route.params, theme: route.params.theme === "dark" ? "light" : "dark" }); }}>
                  {route.params.theme === "dark" ? "Light theme" : "Dark theme"}
                </button>
                <button className="btn sm" onClick={signOut}>Sign out</button>
              </div>
            )}
          </div>
        </header>
        <main className="content" id="screen">
          {stepUp && loaded && <StaffStepUp key={route.path} onClose={() => setStepUp(false)} />}
          {accessFailure ? <>{accessFailure.denied ? <Denied why="The Admin service refused staff access." /> : <Unavailable what="Staff access" detail={accessFailure.message} />}<button type="button" className="btn" onClick={load}>Retry</button></>
            : checkingAccess || !loaded ? <Loading what="staff access" />
              : stub ? <NotInRelease item={stub} />
                : !allowed ? <><PageHead kicker={"ADMIN · " + cur.label.toUpperCase()} title={cur.label} /><Denied need={need} why={SCREENS[base]?.scoped ? "This needs staff.read for your staff scope." : undefined} /></>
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

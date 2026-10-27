import React, { useCallback, useEffect, useState } from "react";
import { useRoute, href, PageHead, IconSearch, Denied } from "./core.jsx";
import { call, setToken, hasToken, setOnExpired, holds } from "./live.js";
import SignIn from "./SignIn.jsx";
import Dashboard from "./screens/Dashboard.jsx";
import UsersAccounts from "./screens/UsersAccounts.jsx";
import OrgReview from "./screens/OrgReview.jsx";
import Cases from "./screens/Cases.jsx";
import AuditActivity from "./screens/AuditActivity.jsx";
import { ConnectOps, LearnOps, MoveOps, ShopOps, WorkOps } from "./screens/Operations.jsx";

// Sidebar exactly as the approved boards. `need` = the server permission the screen's data call requires (platform scope).
const SCREENS = {
  "": { label: "Overview", C: Dashboard, search: "Search case, order or trip ID" },
  users: { label: "Users & Accounts", need: "users.read.masked", C: UsersAccounts, search: "Search name" },
  orgs: { label: "Organisation review", need: ["verification.review", "audit.read"], C: OrgReview, search: "Search organisation or application code" },
  cases: { label: "Cases & Support", need: "support.case.read", C: Cases, search: "Search case" },
  audit: { label: "Audit & Security", need: "audit.read", C: AuditActivity, search: "Search security activity" },
  connect: { label: "Connect moderation", need: "content.moderate", C: ConnectOps, search: "Search report code" },
  work: { label: "Work operations", need: ["works.read", "works.manage"], C: WorkOps, search: "Search worker application" },
  shop: { label: "Shop operations", need: ["vendors.review", "catalog.read", "catalog.write", "orders.read", "support.case.read"], C: ShopOps, search: "Search vendor, product or order" },
  learn: { label: "Learn oversight", need: "roles.review", C: LearnOps, search: "Search school, teacher or institute" },
  move: { label: "Move oversight", need: "rides.read", C: MoveOps, search: "Search driver or request" },
};
const nav = (route, label, extra = {}) => ({ route, label, ...extra });
const NAV_MAIN = [nav("", "Overview"), nav("users", "Users & Accounts"), nav("orgs", "Organisation review"), nav("cases", "Cases & Support"), nav("audit", "Audit & Security"), nav("connect", "Connect"), nav("work", "Work"), nav("shop", "Shop"), nav("learn", "Learn"), nav("move", "Move"), nav("x/hpay", "HPay/Finance", { hold: true })];
const NOT_RELEASE = Object.fromEntries([nav("x/hpay", "HPay/Finance", { hold: true })].map((n) => [n.route, n]));

export default function App() {
  const route = useRoute();
  const [authed, setAuthed] = useState(hasToken());
  const [me, setMe] = useState(null);       // { staff_code, role, display_name }
  const [grants, setGrants] = useState(null); // null = not loaded yet
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => { setOnExpired(() => { setToken(null); setAuthed(false); setMe(null); setGrants(null); setExpired(true); }); }, []);
  useEffect(() => { document.documentElement.setAttribute("data-theme", route.params.theme === "dark" ? "dark" : "light"); }, [route.params.theme]);
  useEffect(() => { setMenuOpen(false); setUserMenu(false); }, [route.path]);

  const load = useCallback(async () => {
    const [m, w] = await Promise.all([call("/api/admin/staff/me"), call("/api/admin/authz/whoami")]);
    if (m.ok && m.data.identity && m.data.identity.type === "staff") setMe(m.data.identity);
    setGrants(w.ok ? w.data.grants || [] : []);
  }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const signOut = async () => { await call("/api/admin/staff/logout", { method: "POST" }); setToken(null); setAuthed(false); setMe(null); setGrants(null); setUserMenu(false); };

  if (route.path === "activate" || !authed) {
    return <SignIn expired={expired} onSignedIn={(t) => { setToken(t); setExpired(false); setAuthed(true); window.location.hash = "#/"; }} route={route} />;
  }

  const stub = NOT_RELEASE[route.path];
  const isJourney = route.path.startsWith("disputes/");
  const base = isJourney ? "disputes" : route.path;
  const cur = SCREENS[base] || (stub ? { label: stub.label, search: "Search" } : SCREENS[""]);
  const curRoute = SCREENS[base] || stub ? base : "";
  const Screen = (SCREENS[base] || SCREENS[""]).C;
  const need = (SCREENS[base] || {}).need;
  const loaded = grants !== null;
  const allowed = !need || (loaded && (Array.isArray(need) ? need.some((a) => holds(grants, a)) : holds(grants, need)));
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
      </nav>
      {menuOpen && <button className="scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="iconbtn hamburger" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
          <div className="search"><IconSearch /><input aria-label={cur.search} placeholder={cur.search} /></div>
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
          {stub ? <NotInRelease item={stub} />
            : !loaded ? <div className="card stategrid" role="status"><div><div className="spinner" style={{ margin: "0 auto" }} /><div className="statetitle">Checking your access…</div></div></div>
              : !allowed ? <><PageHead kicker={"ADMIN · " + cur.label.toUpperCase()} title={cur.label} /><Denied need={need} /></>
                : <Screen params={route.params} route={route.path} what={(SCREENS[base] || {}).what} grants={grants} me={me} />}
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

// G05 Profile · G06 My HOWDI · G07 Roles · G08 Spaces · G09 Role activate — Zen V2.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZPill, ZRow, ZSection, ZSteps, ZTabs, ZAvatar, ZPhoto, ZPreviewBanner, ZLink, ZSheet } from "../ZenKit.jsx";
import { Page, Head, firstName, signedIn, safeImg, Skel } from "./homeShared.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import { classifyHowdiApplication, classifyHowdiRole, formatHowdiRoleDate, groupHowdiRoleEntries, howdiApplicationStatusLabel, howdiRoleStatusLabel, howdiRoleApplicationReference, howdiVerifiedNextAction, normalizeHowdiRoleStatusPayload } from "./myHowdiRoles.mjs";
import MyTimePanel from "../account/MyTimePanel.jsx";
import PrivateSocialActivity from "../../connect/PrivateSocialActivity.jsx";
import { useAccountStorageScope } from "../../account/accountStorageScope.mjs";

// ---------------------------------------------------------------- G05 Profile
export function G05({ ctx, back, say }) {
  const identity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "guest";
  const scope = JSON.stringify([moduleSessionKey(ctx), identity]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  return <G05Profile key={scope} ctx={scoped} back={back} say={say} isCurrent={isCurrent} />;
}

function G05Profile({ ctx, back, say, isCurrent }) {
  const [st, setSt] = useState({ status: "loading", p: null, posts: [] });
  const [tab, setTab] = useState("posts"); const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!isCurrent()) { setSt({ status: signedIn(ctx) ? "session" : "guest", p: null, posts: [] }); return undefined; }
    if (!signedIn(ctx)) { setSt({ status: "guest", p: null, posts: [] }); return undefined; }
    let live = true; setSt({ status: "loading", p: null, posts: [] });
    // Own profile = the public profile route for the account's @username (same route ProfileV2 uses: GET /api/connect/public-profile/username/:u; there is no GET /profile/me).
    const handle = String(ctx.user?.public_username || "").replace(/^@/, "");
    Promise.allSettled([handle ? ctx.api(`/api/connect/public-profile/username/${encodeURIComponent(handle)}`) : Promise.reject(new Error("no-handle")), ctx.api("/api/connect/profile-content")]).then(([a, b]) => {
      if (!live || !isCurrent()) return;
      if (a.status === "rejected" && b.status === "rejected") return setSt({ status: "error", p: null, posts: [] });
      const pr = a.status === "fulfilled" ? (a.value?.profile || a.value?.user || a.value) : null;
      setSt({ status: "ready", p: pr, posts: b.status === "fulfilled" && Array.isArray(b.value?.posts) ? b.value.posts : [] });
    });
    return () => { live = false; };
  }, [ctx, isCurrent, tick]);
  const current = isCurrent();
  const visibleSt = current ? st : { status: signedIn(ctx) ? "session" : "guest", p: null, posts: [] };
  const p = visibleSt.p || {};
  const name = p.display_name || p.full_name || p.name || ctx.user?.full_name || ctx.user?.name || "You";
  const handle = p.public_username || p.username || ctx.user?.public_username || "";
  const bio = p.bio || p.headline || p.about || "";
  const num = (...k) => { for (const x of k) if (Number.isFinite(Number(p[x])) && p[x] !== null && p[x] !== "") return Number(p[x]); return null; };
  const posts = num("posts_count", "post_count") ?? (visibleSt.posts.length || null); const fol = num("followers_count", "follower_count"); const fng = num("following_count");
  // A1 G05: the proof always shows the posts/followers/following row; a count the profile doesn't carry shows "—" rather than hiding the row.
  const stats = [[posts ?? 0, "posts"], [fol ?? "—", "followers"], [fng ?? "—", "following"]];
  const share = async () => {
    if (!handle) return say("Set a username first to share your profile.");
    const url = `${window.location.origin}/@${handle}`;
    try { if (navigator.share) { await navigator.share({ title: name, url }); return; } await navigator.clipboard.writeText(url); say("Profile link copied"); } catch { /* cancelled */ }
  };
  return (
    <Page id="G05" bare>
      <Head title="Profile" onBack={back} />
      {visibleSt.status === "guest" && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see your profile</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {visibleSt.status === "session" && <ZNote kind="err" icon={ZI.alert}>Your sign-in changed. Go back and sign in again before opening your profile.</ZNote>}
      {visibleSt.status === "error" && <ZNote kind="err" icon={ZI.alert}>Your profile didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {visibleSt.status === "loading" && <div className="rowf" style={{ gap: 16 }}><Skel w={90} h={90} r={45} /><div style={{ flex: 1, display: "grid", gap: 8 }}><Skel w="50%" h={20} /><Skel w="40%" /></div></div>}
      {visibleSt.status === "ready" && <>
        <div className="zh-pbadge"><ZAvatar name={name} size={90} src={safeImg(p.avatar_url || p.profile_image_url, ctx.apiBase)} /><div><h2 style={{ fontSize: 22, fontWeight: 800 }}>{name}</h2><small style={{ color: "var(--z-muted)", fontSize: 14 }}>{[handle && `@${handle}`, p.city || p.location].filter(Boolean).join(" · ")}</small></div></div>
        {/* A1 G05: bio line per the proof; when the profile has no bio, a muted prompt to add one (no invented text). */}
        <p style={{ fontSize: 15, lineHeight: 1.45, color: bio ? undefined : "var(--z-muted)" }}>{bio || "Add a short bio from Edit profile."}</p>
        <div className="zh-pstats">{stats.map(([n, l], i) => <span key={l}>{i > 0 && " · "}<b style={{ color: "var(--z-ink)" }}>{n}</b> {l}</span>)}</div>
        <div className="zh-two"><ZBtn kind="sec" className="" onClick={() => { if (ctx.openProfileEditor) ctx.openProfileEditor(); else ctx.openArea("connect", "profile"); }} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }}>Edit profile</ZBtn><ZBtn kind="sec" icon={ZI.share} onClick={share} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }}>Share</ZBtn></div>
        <div className="zh-tabs3"><ZTabs items={[["posts", "Posts"], ["vibe", "Vibe"], ["tagged", "Tagged"]]} value={tab} onChange={setTab} /></div>
        {tab === "posts" && (visibleSt.posts.length ? <div className="zh-grid3">{visibleSt.posts.slice(0, 12).map((x, i) => (
          <button type="button" key={x.id ?? i} style={{ all: "unset", cursor: "pointer" }} onClick={() => ctx.openArea("connect", "profile")}><ZPhoto src={safeImg(x.image_url || x.media_url || x.media?.[0]?.url, ctx.apiBase)} label={String(x.title || x.article_title || x.content || x.text || "Post").slice(0, 24)}>{(x.pinned || x.is_featured) && <span className="pin">Pinned</span>}</ZPhoto></button>))}</div>
          : <div className="zh-center"><div className="zh-ico-c">{ZI.photo}</div><h2>No posts yet</h2><p>Share your first post from Connect.</p><ZBtn onClick={() => ctx.openArea("connect")}>Open Connect</ZBtn></div>)}
        {tab !== "posts" && <div className="zh-center"><div className="zh-ico-c">{tab === "vibe" ? ZI.play : ZI.users}</div><h2>Nothing here yet</h2><p>{tab === "vibe" ? "Your Vibe clips will appear here." : "Posts you're tagged in will appear here."}</p></div>}
      </>}
    </Page>
  );
}

// ---------------------------------------------------------------- G06 My HOWDI
export function G06({ ctx, go, back }) {
  const roleState = useMyRoles(ctx);
  const roleEntries = Object.entries(ROLE_LINKS).map(([id, link]) => ({ id, link, role: roleState.byCode[link.code] || null }));
  const roleGroups = groupHowdiRoleEntries(roleEntries);
  const expandedApplications = roleState.applications.filter((application) => {
    const activeRole = roleState.byCode[application.role];
    return !(activeRole?.activeGrant && application.activated === true);
  });
  const legacyApplications = [...roleGroups.changesRequired, ...roleGroups.inReview, ...roleGroups.approvedPendingActivation, ...roleGroups.rejected, ...roleGroups.inactive]
    .filter(({ role }) => !role?.application)
    .map(({ link, role }) => ({ role: link.code, legacyRole: role, status: role.status === "PENDING" ? role.onboardingState === "VERIFICATION" ? "approved" : role.onboardingState === "CHANGES_REQUIRED" ? "needs_information" : "under_review" : String(role.status || "unknown").toLowerCase(), publicReference: role.applicationReference || null, reviewerReason: role.reason || null, requestedAt: role.requestedAt || null, decidedAt: role.decidedAt || null }));
  const roleApplications = [...expandedApplications, ...legacyApplications];
  const unavailableApplicationSources = applicationSourceWarnings(roleState.applicationSources, roleState.sourcesProvided);
  const roleName = (id) => ROLES.find((role) => role[0] === id)?.[1] || id;
  const rawHandle = ctx?.user?.public_username ? String(ctx.user.public_username).replace(/^@/, "") : "";
  const publicIdentity = rawHandle ? `@${rawHandle}` : (firstName(ctx) || "You");
  const name = firstName(ctx) || "You";
  const [so, setSo] = useState({ open: false, busy: false, err: "" });
  const closeSo = () => setSo({ open: false, busy: false, err: "" });
  const doSignOut = async () => {
    setSo((s) => ({ ...s, busy: true, err: "" }));
    try {
      const ok = await ctx.signOut();
      if (!ok) {
        try {
          localStorage.removeItem("howdiSessionToken");
          localStorage.removeItem("howdiUser");
          localStorage.removeItem("howdiFcmToken");
        } catch {}
        window.location.reload();
      }
    } catch {
      try {
        localStorage.removeItem("howdiSessionToken");
        localStorage.removeItem("howdiUser");
        localStorage.removeItem("howdiFcmToken");
      } catch {}
      window.location.reload();
    }
  };
  return (
    <Page id="G06" bare>
      <Head title="My HOWDI" onBack={back} />
      <button type="button" className="zh-mh" onClick={() => go("G05")}><ZAvatar name={name} size={48} /><span style={{ flex: 1 }}><span className="n">{publicIdentity}<em>Personal space</em></span><small>One identity. Many opportunities.</small></span><span style={{ display: "grid" }}>{ZI.chev}</span></button>

      {/* 1. Identity & Spaces */}
      <ZList>
        <ZRow icon={ZI.user} title="Profile & roles" sub="Your profile and the roles you add" onClick={() => go("G05")} right={<span role="link" tabIndex={0} className="zh-minibtn" onClick={(e) => { e.stopPropagation(); go("G07"); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); go("G07"); } }}>Roles</span>} />
        <ZRow icon={ZI.book} title="Personal vs organisation" sub="What your school or store can see" chev onClick={() => go("G08")} />
      </ZList>

      <ZCard data-testid="G06-capabilities">
        <ZSection title="Active public capabilities" action="View roles" onAction={() => go("G07")}>
          {roleState.status === "loading" && <p className="zv-none">Checking your approved capabilities…</p>}
          {roleState.status === "error" && <ZNote kind="err">Couldn't load role status. <ZLink onClick={roleState.reload}>Try again</ZLink></ZNote>}
          {roleState.status === "unauthorized" && <ZNote kind="err">Your session is no longer authorized. Sign in again to view capabilities.</ZNote>}
          {roleState.status === "session" && <ZNote kind="err">Your sign-in changed. Reopen My HOWDI to refresh your capabilities.</ZNote>}
          {roleState.status === "guest" && <ZNote>Sign in to see capabilities linked to your account.</ZNote>}
          {roleState.status === "ready" && (roleGroups.activePublic.length
            ? <ZList>{roleGroups.activePublic.map(({ id }) => <ZRow key={id} title={roleName(id)} sub="Active capability · public badge enabled" chev onClick={() => go("G07")} />)}</ZList>
            : roleState.riderStatus === "error"
              ? <ZNote kind="err">Rider capability status is unavailable right now.</ZNote>
              : <p className="zv-none">No active public capabilities are linked to this account yet.</p>)}
          {roleState.status === "ready" && roleGroups.activePublic.length > 0 && roleState.riderStatus === "error" && <ZNote kind="err">Rider capability status is unavailable right now.</ZNote>}
        </ZSection>
        {roleState.status === "ready" && (roleGroups.activePrivate.length > 0 || roleGroups.activeVisibilityUnknown.length > 0) && <ZSection title="Other active role access" action="View roles" onAction={() => go("G07")}>
          <ZList>{[...roleGroups.activePrivate, ...roleGroups.activeVisibilityUnknown].map(({ id, role }) => <ZRow key={id} title={roleName(id)} sub={role.publicBadge === false ? "Active · no public badge" : "Active · public badge setting not provided"} chev onClick={() => go("G07")} />)}</ZList>
        </ZSection>}
        {roleState.status === "ready" && roleState.memberships.length > 0 && <ZSection title="Organisation memberships" action="View roles" onAction={() => go("G07")}>
          <ZList>{roleState.memberships.map((membership, index) => <ZRow key={`${membership.publicOrganisationCode || "organisation"}-${index}`} title={membership.publicOrganisationCode || membership.kind || "Organisation"} sub={[membership.roleLabel || membership.role, membership.kind, membership.active ? "Active membership" : "Membership inactive"].filter(Boolean).join(" · ")} />)}</ZList>
        </ZSection>}
        <ZSection title="Role applications" action={roleApplications.length ? `${roleApplications.length} recorded` : "View roles"} onAction={() => go("G07")}>
          {roleState.status === "loading" && <p className="zv-none">Checking application statuses…</p>}
          {roleState.status === "error" && <ZNote kind="err">Application status is unavailable until role status can be loaded.</ZNote>}
          {roleState.status === "unauthorized" && <ZNote kind="err">Your session is no longer authorized. Sign in again to view application statuses.</ZNote>}
          {roleState.status === "ready" && (roleApplications.length
            ? <><ZList>{roleApplications.map((application, index) => <ZRow key={`${application.role}-${application.publicReference || application.requestedAt || index}`} title={roleTitleForCode(application.role)} sub={`${howdiApplicationStatusLabel(application)}${application.publicReference ? ` · Reference ${application.publicReference}` : ""}`} chev onClick={() => go("G07")} />)}</ZList>{roleState.riderStatus === "error" && !roleState.sourcesProvided && <ZNote kind="err">Rider application status is unavailable right now.</ZNote>}</>
            : roleState.riderStatus === "error"
              ? <ZNote kind="err">Rider application status is unavailable right now.</ZNote>
              : unavailableApplicationSources.length
                ? <ZNote kind="warn">Some application history is unavailable in this runtime. It is not being reported as empty.</ZNote>
              : <p className="zv-none">No role applications need review right now.</p>)}
          {roleState.status === "ready" && unavailableApplicationSources.map((item) => <ZNote key={item.key} kind="warn">{item.label} application history is unavailable ({item.status.replaceAll("_", " ")}). This does not mean no application exists.</ZNote>)}
        </ZSection>
      </ZCard>

      {/* 2. Membership & Plans (HOWDI Plus / Subscriptions) */}
      <ZList>
        <ZRow icon={ZI.spark} title="Membership / Plans" sub="Current plan and subscription details" chev onClick={() => ctx.openZen?.("spark", "P04")} />
      </ZList>

      {/* 2. Activity & Content */}
      <ZList>
        <ZRow icon={ZI.doc} title="Activity & receipts" sub="Orders, rides, bookings" onClick={() => go("G22", { filter: "Orders" })} right={<span role="link" tabIndex={0} className="zh-minibtn" onClick={(e) => { e.stopPropagation(); go("G25"); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); go("G25"); } }}>Timeline</span>} />
        <ZRow icon={ZI.clock} title="My Time" sub="Screen time & active wellness" chev onClick={() => go("G26")} />
        <ZRow icon={ZI.spark} title="Your Activity" sub="Private posts and saves" chev onClick={() => go("G27")} />
        <ZRow icon={ZI.flag} title="Saved items" sub="Posts, products, lessons, drafts" chev onClick={() => go("G14")} />
      </ZList>

      {/* 3. Security & Privacy */}
      <ZList>
        <ZRow icon={ZI.shield} title="Account security & recovery" sub="Sign-in, devices, trusted contacts" chev onClick={() => go("G20")} />
        <ZRow icon={ZI.lock} title="Privacy, audiences & data" sub="Sharing audiences · your data" chev onClick={() => go("G21")} />
        <ZRow icon={ZI.hand} title="Blocked and muted" sub="People you've blocked or muted" chev onClick={() => go("X07")} />
      </ZList>

      {/* 4. Preferences & Support */}
      <ZList>
        <ZRow icon={ZI.eye} title="Appearance & display" sub="Theme, text size, accessibility" chev onClick={() => go("G12")} />
        <ZRow icon={ZI.bell} title="Notifications" sub="What we send and when" chev onClick={() => go("XA01")} />
        <ZRow icon={ZI.msg} title="Speak your language" sub="Language and translation" chev onClick={() => go("X22")} />
        <ZRow icon={ZI.info} title="Help, support & legal" sub="Answers, a real person, terms" chev onClick={() => go("G15")} />
        <ZRow icon={ZI.spark} title="About HOWDI" sub="Version, legal, welcome animation" chev onClick={() => go("X09")} />
        <ZRow icon={ZI.doc} title="Data & storage" sub="Device storage and network use" chev onClick={() => go("XA02")} />
      </ZList>

      {/* 5. Clean Sign Out */}
      <ZList>
        <ZRow icon={ZI.lock} title="Sign out of this device" sub="You'll need to sign in again here" onClick={() => setSo({ open: true, busy: false, err: "" })} />
      </ZList>
      {so.open && (
        <ZSheet title="Sign out of this device?" sub="You'll need to sign in again on this device." onClose={() => !so.busy && closeSo()}>
          <div className="zv-sheetbody" data-testid="G06-signout-confirm">
            {so.err && <ZNote kind="err">{so.err}</ZNote>}
            <ZBtn onClick={doSignOut} disabled={so.busy}>{so.busy ? "Signing out…" : "Sign out"}</ZBtn>
            <ZBtn kind="sec" onClick={closeSo} disabled={so.busy}>Cancel</ZBtn>
          </div>
        </ZSheet>
      )}
    </Page>
  );
}

// G28 is an explicit bridge for legacy global-account destinations that must not silently open My HOWDI Overview.
// The destination modules remain the owners of their business logic.
const ACCOUNT_DESTINATIONS = {
  connect: { title: "Connect", body: "Connect is part of your HOWDI account. Continue to the current Connect experience.", action: "Open Connect", area: "connect", sub: "home" },
  communities: { title: "Communities", body: "Communities now live in Connect. Open the existing community experience to continue.", action: "Open Communities", area: "connect", sub: "communities" },
  requests: { title: "Requests", body: "Open Connect Messages to review the available request controls. Some request types may still be unavailable.", action: "Open Messages", area: "connect", sub: "messages" },
  classic: { title: "Classic account page unavailable", body: "This older account page is no longer available. Your current account options remain in My HOWDI.", action: null },
  fallback: { title: "Page unavailable", body: "We couldn't find that account page. No destination was opened.", action: null },
};
export function G28({ back, ctx, params }) {
  const target = String(params?.target || "").trim().toLowerCase();
  const item = ACCOUNT_DESTINATIONS[target] || ACCOUNT_DESTINATIONS.fallback;
  return (
    <Page id="G28" bare>
      <Head title={item.title} onBack={back} />
      <ZNote icon={ZI.info}>{item.body}</ZNote>
      {item.action && <ZBtn onClick={() => ctx.openArea(item.area, item.sub)}>{item.action}</ZBtn>}
      <ZBtn kind="sec" onClick={back}>Back to My HOWDI</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- G07 Roles
export const ROLES = [
  ["creator", "Creator", "Posts, Vibe, earnings"], ["seller", "Seller / Business", "Sell on HOWDI Shop"], ["worker", "Worker", "Take jobs nearby"], ["rider", "Rider", "Move partner"],
  ["teacher", "Teacher / Mentor", "Teach and grade"], ["student", "Student / Campus", "Classes and exams"], ["guardian", "Guardian", "Follow your child"], ["school", "School / Institute", "Run your school"],
  ["startup", "Startup", "Build and hire"], ["workplace", "Workplace / HR", "Your team space"], ["kisan", "Kisan", "Mandi and machinery"], ["filmy", "Filmy", "Casting and portfolio"], ["civic", "Civic volunteer", "Report and fix locally"],
];
// R3 N5/N6 — roles come from the server (GET /api/my-howdi/roles; rider from the rides application). The client never decides that a
// role is active: only a server status of ACTIVE (rider: application state "approved") opens a role home. Everything else goes to G09.
export const ROLE_LINKS = {
  seller: { code: "VENDOR", home: (ctx) => ctx.openZen?.("roles", "BZ02"), apply: (ctx) => ctx.openZen?.("roles", "BZ01"), applyLabel: "Continue application" },
  worker: { code: "WORKER", home: (ctx) => ctx.openZen?.("work", "W10"), apply: (ctx) => ctx.openZen?.("work", "W09"), applyLabel: "Continue application" },
  rider: { code: "RIDER", home: (ctx) => ctx.openZen?.("move", "M10"), apply: (ctx) => ctx.openZen?.("move", "M09"), applyLabel: "Continue application" },
  teacher: { code: "TEACHER", home: (ctx) => ctx.openZen?.("learn", "LNT01", { tab: "courses" }), apply: (ctx) => ctx.openArea?.("learn", "apply/teacher"), applyLabel: "Apply to teach" },
  creator: { code: "CREATOR", home: (ctx) => ctx.openArea?.("connect", "creator-v2"), activate: true, applyLabel: "Turn on Creator" },
  student: { code: "LEARNER", home: (ctx) => ctx.openZen?.("learn", "L01") || ctx.openArea?.("learn"), activate: true, applyLabel: "Turn on Student" },
  kisan: { code: "KISAN", home: (ctx) => ctx.openArea?.("works"), activate: false, applyLabel: "Apply for Kisan" },
  guardian: { code: "GUARDIAN", home: (ctx) => ctx.openArea?.("connect"), activate: true, applyLabel: "Turn on Guardian" },
  school: { code: "SCHOOL", home: (ctx) => ctx.openArea?.("learn"), activate: false, applyLabel: "Apply for School" },
  startup: { code: "STARTUP", home: (ctx) => ctx.openArea?.("works"), activate: false, applyLabel: "Apply for Startup" },
  workplace: { code: "WORKPLACE", home: (ctx) => ctx.openArea?.("works"), activate: false, applyLabel: "Apply for Workplace" },
  filmy: { code: "FILMY", home: (ctx) => ctx.openArea?.("connect"), activate: true, applyLabel: "Turn on Filmy" },
  civic: { code: "CIVIC", home: (ctx) => ctx.openArea?.("connect"), activate: true, applyLabel: "Turn on Civic" },
};

const ROLE_TITLES_BY_CODE = Object.fromEntries(ROLES.map(([id, title]) => [ROLE_LINKS[id]?.code, title]).filter(([code]) => Boolean(code)));
ROLE_TITLES_BY_CODE.ORGANISATION = "Organisation";
ROLE_TITLES_BY_CODE.INSTITUTE = "School / Institute";
ROLE_TITLES_BY_CODE.SCHOOL = "School / Institute";
ROLE_TITLES_BY_CODE.STARTUP = "Startup";
export function roleTitleForCode(code) { return ROLE_TITLES_BY_CODE[String(code || "").toUpperCase()] || String(code || "Role").replaceAll("_", " "); }

const APPLICATION_SOURCE_TITLES = Object.freeze({
  rider: "Rider", learn: "Learn", organisation: "Organisation", vendor: "Seller / Vendor", worker: "Worker", teacher: "Teacher",
});
export function applicationSourceWarnings(sources, sourcesProvided) {
  if (!sourcesProvided || !sources || typeof sources !== "object") return [];
  return Object.entries(sources).filter(([, status]) => status !== "available").map(([key, status]) => ({
    key, status: String(status || "unknown"), label: APPLICATION_SOURCE_TITLES[key] || key,
  }));
}

const RIDER_APPLICATION_STATUSES = Object.freeze({
  draft: "draft", new: "pending_review", submitted: "pending_review", pending: "pending_review", in_review: "under_review", under_review: "under_review",
  info_requested: "needs_information", changes_required: "needs_information", correction_requested: "needs_information", approved: "approved", active: "active",
  rejected: "rejected", suspended: "suspended", restricted: "suspended", revoked: "revoked", expired: "expired", withdrawn: "withdrawn",
});

export function useMyRoles(ctx) {
  const identity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "guest";
  const scope = JSON.stringify([moduleSessionKey(ctx), identity]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const empty = { scope: null, status: "loading", riderStatus: "loading", byCode: {}, applications: [], memberships: [], applicationSources: {}, sourcesProvided: false };
  const [st, setSt] = useState(empty); const [n, setN] = useState(0);
  useEffect(() => {
    if (!isCurrent()) { setSt({ ...empty, scope, status: signedIn(ctx) ? "session" : "guest", riderStatus: signedIn(ctx) ? "session" : "guest" }); return undefined; }
    if (!signedIn(ctx)) { setSt({ ...empty, scope, status: "guest", riderStatus: "guest" }); return undefined; }
    let live = true;
    setSt({ ...empty, scope, status: "loading", riderStatus: "loading" });
    Promise.allSettled([accountCtx.api("/api/my-howdi/roles"), accountCtx.api("/api/v8/rides")]).then(([r, m]) => {
      if (!live || !isCurrent()) return;
      const normalized = r.status === "fulfilled" ? normalizeHowdiRoleStatusPayload(r.value) : null;
      if (!normalized) {
        const unauthorized = (r.status === "rejected" && Number(r.reason?.status || r.reason?.response?.status) === 401)
          || (r.status === "fulfilled" && Number(r.value?.statusCode || r.value?.httpStatus || 0) === 401);
        setSt({ ...empty, scope, status: unauthorized ? "unauthorized" : "error", riderStatus: m.status === "fulfilled" ? "ready" : "error" });
        return;
      }
      const byCode = { ...normalized.byCode };
      let applications = [...normalized.applications];
      // Legacy Rider app data is kept as application status only. "approved" from this endpoint
      // is not a role grant and must never enable the Rider workspace.
      if (m.status === "fulfilled" && !applications.some((app) => app.role === "RIDER")) {
        const riderApps = Array.isArray(m.value?.applications) ? m.value.applications : [];
        for (const raw of riderApps) {
          const sourceState = String(raw?.state || raw?.status || "").trim().toLowerCase();
          const appStatus = RIDER_APPLICATION_STATUSES[sourceState] || "unknown";
          const app = {
            role: "RIDER", status: appStatus, sourceStatus: sourceState || null,
            publicReference: typeof raw?.publicReference === "string" ? raw.publicReference : null,
            requestedAt: raw?.requestedAt || raw?.createdAt || null, updatedAt: raw?.updatedAt || null, decidedAt: raw?.decidedAt || null,
            reviewerReason: null, correctionRequired: appStatus === "needs_information", approved: appStatus === "approved" || appStatus === "active",
            activated: raw?.activated === true, resubmissionEligible: raw?.resubmissionEligible === true, nextAction: null,
          };
          applications.push(app);
          if (byCode.RIDER) {
            if (!byCode.RIDER.application) byCode.RIDER = { ...byCode.RIDER, application: app, applicationExpanded: true };
          } else byCode.RIDER = { code: "RIDER", status: appStatus === "approved" ? "APPROVED" : appStatus === "active" ? "UNKNOWN" : appStatus === "needs_information" ? "NEEDS_INFORMATION" : appStatus === "rejected" ? "REJECTED" : appStatus === "under_review" || appStatus === "pending_review" ? "PENDING" : appStatus === "suspended" ? "SUSPENDED" : appStatus === "expired" ? "EXPIRED" : "UNKNOWN", activeGrant: false, application: app, applicationExpanded: true, reason: "", publicBadge: null };
        }
      }
      // Top-level applications may be the only application record for a role. Attach the
      // summary without upgrading the role grant; application approval alone never activates it.
      for (const application of applications) {
        if (!application.role || byCode[application.role]?.application) continue;
        const status = application.status === "needs_information" ? "NEEDS_INFORMATION" : application.status === "rejected" ? "REJECTED" : ["under_review", "pending_review"].includes(application.status) ? "PENDING" : application.status === "approved" ? "APPROVED" : ["suspended", "expired", "revoked", "withdrawn"].includes(application.status) ? application.status.toUpperCase() : application.status === "draft" ? "DRAFT" : "UNKNOWN";
        byCode[application.role] = { ...(byCode[application.role] || {}), code: application.role, status: byCode[application.role]?.status || status, activeGrant: byCode[application.role]?.activeGrant === true, application, applicationExpanded: true, reason: application.reviewerReason || byCode[application.role]?.reason || "", publicBadge: byCode[application.role]?.publicBadge ?? null, requestedAt: application.requestedAt || byCode[application.role]?.requestedAt || null, decidedAt: application.decidedAt || byCode[application.role]?.decidedAt || null, applicationReference: application.publicReference || byCode[application.role]?.applicationReference || null };
      }
      setSt({ scope, status: "ready", riderStatus: m.status === "fulfilled" ? "ready" : "error", byCode, applications, memberships: normalized.memberships, applicationSources: normalized.applicationSources, sourcesProvided: normalized.sourcesProvided });
    });
    return () => { live = false; };
  }, [accountCtx, isCurrent, n, scope]);
  const current = isCurrent();
  const visible = current && st.scope === scope ? st : { ...empty, scope, status: !current && signedIn(ctx) ? "session" : signedIn(ctx) ? "loading" : "guest", riderStatus: !current && signedIn(ctx) ? "session" : signedIn(ctx) ? "loading" : "guest" };
  return { ...visible, scope, api: accountCtx.api, isCurrent, reload: () => setN((x) => x + 1) };
}
export function G07({ back, go, ctx }) {
  const R = useMyRoles(ctx);
  const entries = Object.entries(ROLE_LINKS).map(([id, link]) => ({ id, link, role: R.byCode[link.code] || null }));
  const groups = groupHowdiRoleEntries(entries);
  const activeEntries = [...groups.activePublic, ...groups.activePrivate, ...groups.activeVisibilityUnknown];
  const legacyApplicationEntries = [...groups.changesRequired, ...groups.inReview, ...groups.approvedPendingActivation, ...groups.rejected, ...groups.inactive].filter((entry) => !entry.role?.application);
  const legacyInactiveEntries = groups.inactive.filter((entry) => !entry.role?.application);
  const legacyUnknownEntries = groups.unknown.filter((entry) => !entry.role?.application);
  const applicationEntries = [
    ...R.applications.filter((application) => !(application.activated === true && R.byCode[application.role]?.activeGrant === true)).map((application, index) => ({
      id: String(application.role || "role") + "-" + String(application.publicReference || application.requestedAt || index),
      roleCode: application.role,
      application,
      role: R.byCode[application.role] || null,
      linkId: Object.entries(ROLE_LINKS).find(([, link]) => link.code === application.role)?.[0] || null,
    })),
    ...legacyApplicationEntries.map((entry) => ({ ...entry, roleCode: entry.link.code, linkId: entry.id, application: null })),
  ];
  const storedEntries = [...activeEntries, ...applicationEntries, ...legacyInactiveEntries, ...legacyUnknownEntries];
  const sourceWarnings = applicationSourceWarnings(R.applicationSources, R.sourcesProvided);
  const open = (id) => { if (R.status !== "ready" || !R.isCurrent() || !id) return; const l = ROLE_LINKS[id]; if (l && R.byCode[l.code]?.activeGrant === true) l.home(ctx); else if (l) go("G09", { role: id }); };
  const openApplication = (entry) => {
    if (entry.linkId) { open(entry.linkId); return; }
    if (R.status !== "ready" || !R.isCurrent()) return;
    const action = howdiVerifiedNextAction(entry.application);
    if (!action) return;
    if (action.code === "open_workspace" && R.byCode[entry.roleCode]?.activeGrant !== true) return;
    ctx.openArea?.(action.destination.area, action.destination.view);
  };
  const roleLabel = (id) => ROLES.find((r) => r[0] === id)?.[1] || id;
  const roleSummary = (entry) => {
    const role = entry.role || {};
    const bits = [];
    if (role.description) bits.push(role.description);
    if (role.reason) bits.push("Reason: " + role.reason);
    const requested = formatHowdiRoleDate(role.requestedAt);
    const decided = formatHowdiRoleDate(role.decidedAt);
    const reference = howdiRoleApplicationReference(role);
    if (reference) bits.push(`Reference ${reference}`);
    if (requested) bits.push(`Requested ${requested}`);
    if (decided) bits.push(`Decision ${decided}`);
    if (!bits.length) bits.push("Open the existing role flow for details.");
    return bits.join(" · ");
  };
  const roleRows = (list) => list.length ? <ZList>{list.map((entry) => <ZRow
    key={entry.id}
    title={roleLabel(entry.id)}
    sub={roleSummary(entry)}
    right={<ZPill kind={classifyHowdiRole(entry.role) === "rejected" || classifyHowdiRole(entry.role) === "inactive" ? "warn" : ""}>{howdiRoleStatusLabel(entry.role)}</ZPill>}
    chev
    onClick={() => open(entry.id)}
  />)}</ZList> : <p className="zv-none">Nothing to show here yet.</p>;
  const applicationRows = applicationEntries.length ? <ZList>{applicationEntries.map((entry) => {
    const applicationRole = entry.role || {};
    const displayRole = entry.application ? { ...applicationRole, application: entry.application, reason: entry.application.reviewerReason || applicationRole.reason, requestedAt: entry.application.requestedAt, decidedAt: entry.application.decidedAt } : applicationRole;
    const status = entry.application ? classifyHowdiApplication(entry.application) : classifyHowdiRole(entry.role);
    const label = roleTitleForCode(entry.roleCode);
    return <ZRow
      key={entry.id}
      title={label}
      sub={roleSummary({ ...entry, role: displayRole })}
      right={<ZPill kind={["rejected", "inactive", "unknown", "activation-unconfirmed"].includes(status) ? "warn" : ""}>{entry.application ? howdiApplicationStatusLabel(entry.application) : howdiRoleStatusLabel(entry.role)}</ZPill>}
      chev={Boolean(entry.linkId || howdiVerifiedNextAction(entry.application))}
      onClick={() => openApplication(entry)}
    />;
  })}</ZList> : null;
  return (
    <Page id="G07" bare>
      <Head title="My roles" onBack={back} />
      <ZCard pad={false}><div className="zh-strip"><div><b>Customer</b><ZPill>Always on</ZPill></div><div><b>Additional roles</b><small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>{R.status === "ready" ? `${storedEntries.length} with a recorded status` : "Statuses load from your signed-in account"}</small></div></div></ZCard>
      <ZNote icon={ZI.info}>Roles change what you see. Your dock and account stay the same.</ZNote>
      {R.status === "error" && <ZNote kind="err">Couldn't load your role status. Role choices are paused until it loads. <ZLink onClick={R.reload}>Try again</ZLink></ZNote>}
      {R.status === "unauthorized" && <ZNote kind="err">Your session is no longer authorized to view roles. Sign in again to continue.</ZNote>}
      {R.status === "loading" && <ZNote icon={ZI.clock}>Loading your role status…</ZNote>}
      {R.status === "session" && <ZNote kind="err">Your sign-in changed. Go back and sign in again to view your roles.</ZNote>}
      {R.status === "guest" && <ZNote kind="err">Sign in to view and manage your roles.</ZNote>}
      {R.status === "ready" && <>
        <ZSection title="Active public capabilities">{roleRows(groups.activePublic)}</ZSection>
        {(groups.activePrivate.length > 0 || groups.activeVisibilityUnknown.length > 0) && <ZSection title="Other active role access">
          {roleRows([...groups.activePrivate, ...groups.activeVisibilityUnknown])}
          {groups.activeVisibilityUnknown.length > 0 && <ZNote>Public badge availability is not returned for every role source.</ZNote>}
        </ZSection>}
        <ZSection title="Role applications">
          {applicationRows || (sourceWarnings.length
            ? <ZNote kind="warn">No application records are available to display, and one or more sources are unavailable. This is not an empty application history.</ZNote>
            : <p className="zv-none">No role applications are recorded for this account.</p>)}
          {sourceWarnings.map((item) => <ZNote key={item.key} kind="warn">{item.label} application history is unavailable ({item.status.replaceAll("_", " ")}). This does not mean no application exists.</ZNote>)}
        </ZSection>
        {R.memberships.length > 0 && <ZSection title="Organisation memberships">
          <ZList>{R.memberships.map((membership, index) => <ZRow key={String(membership.publicOrganisationCode || "organisation") + "-" + index} title={membership.publicOrganisationCode || membership.kind || "Organisation"} sub={[membership.roleLabel || membership.role, membership.kind, membership.active ? "Active membership" : "Membership inactive"].filter(Boolean).join(" · ")} />)}</ZList>
        </ZSection>}
        {legacyInactiveEntries.length > 0 && <ZSection title="Inactive role access">{roleRows(legacyInactiveEntries)}</ZSection>}
        {legacyUnknownEntries.length > 0 && <ZSection title="Unclassified role status">{roleRows(legacyUnknownEntries)}</ZSection>}
        <ZSection title="Explore roles"><div className="zh-rolegrid">{groups.available.map(({ id }) => { const [roleId, title, description] = ROLES.find((r) => r[0] === id) || [id, id, ""]; return <ZCard key={id} onClick={() => open(id)} data-role={id} data-role-status="AVAILABLE"><b>{title}</b><small>{description}</small></ZCard>; })}</div></ZSection>
      </>}
      <ZBtn kind="sec" disabled={["loading", "guest", "session"].includes(R.status)} onClick={R.reload}>{R.status === "loading" ? "Checking role status…" : R.status === "error" ? "Retry role status" : "Refresh role status"}</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- G08 Spaces
export function G08({ back, go, ctx }) {
  return (
    <Page id="G08" bare>
      <Head title="My Spaces" onBack={back} />
      <p style={{ color: "var(--z-muted)", fontSize: 14.5, marginTop: -6 }}>Switch where you are. Your account stays the same.</p>
      <ZList>
        <ZRow icon={ZI.home} title="Personal" sub="Your Home, friends and orders" right={<span style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--z-cobalt)", color: "#fff", display: "grid", placeItems: "center" }}>{ZI.check}</span>} />
        <ZRow icon={ZI.briefcase} title={<span style={{ color: "var(--z-muted)" }}>Workplace</span>} sub="Planned" right={<ZPill kind="">Coming later</ZPill>} className="" />
      </ZList>
      <ZNote kind="shield">Spaces only show what you really belong to. A new space opens when a role is approved.</ZNote>
      <ZBtn kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => go("G07")}>Add a role</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- G09 Role activate
const GET = {
  kisan: [["Mandi prices", "Jangaon and nearby", ZI.trend], ["Machinery booking", "Tractors, sprayers", ZI.car], ["Voice lessons", "In Telugu, free", ZI.mic], ["FPO circles", "Farmers near you", ZI.users]],
  generic: [["Role home", "A space made for this role", ZI.home], ["Tools", "What you need to get started", ZI.tool], ["Learning", "Short guides, free", ZI.book], ["Community", "People with the same role", ZI.users]],
};
const PROOF = { kisan: ["Show that you farm", "Upload a proof — farmer ID, FPO membership or land record."] };
// Only these public roles have a direct activation contract. Verified roles use
// their existing onboarding route; planned roles must not create role records.
const DIRECT_ACTIVATION_CODES = new Set(["CREATOR", "LEARNER"]);
export function G09({ back, params, say, ctx }) {
  const id = params?.role || "kisan";
  const role = ROLES.find((r) => r[0] === id) || ROLES[10];
  const roleTitle = role[1].split(" / ")[0];
  const [title, body] = PROOF[id] || [`Show that you're a ${roleTitle.toLowerCase()}`, "Continue to the secure application to provide the details needed to verify your role."];
  const link = ROLE_LINKS[id];
  const R = useMyRoles(ctx);
  const mine = link ? R.byCode[link.code] : null;
  const mineState = classifyHowdiRole(mine);
  const application = mine?.application || null;
  const nextAction = howdiVerifiedNextAction(application);
  const expandedApplication = Boolean(mine?.applicationExpanded || application);
  const canActivate = Boolean(link?.activate && DIRECT_ACTIVATION_CODES.has(link.code) && !expandedApplication);
  const hasApplicationRoute = typeof link?.apply === "function";
  const canContinueApplication = expandedApplication
    ? Boolean(nextAction && nextAction.code !== "open_workspace")
    : hasApplicationRoute && ["available", "changes-required", "rejected"].includes(mineState);
  const isConnected = canActivate || hasApplicationRoute;
  const [busyScope, setBusyScope] = useState(null);
  const [message, setMessage] = useState(null);
  const busy = Object.is(busyScope, R.scope);
  const msg = Object.is(message?.scope, R.scope) ? message.value : "";

  const continueApplication = () => {
    if (R.status !== "ready" || !R.isCurrent()) return;
    if (expandedApplication) {
      if (!nextAction || nextAction.code === "open_workspace") return;
      ctx.openArea?.(nextAction.destination.area, nextAction.destination.view);
      return;
    }
    link?.apply?.(ctx);
  };

  const activate = async () => {
    if (!canActivate || R.status !== "ready" || !R.isCurrent() || busy) return;
    const scope = R.scope;
    setBusyScope(scope);
    setMessage(null);
    try {
      const d = await R.api(`/api/my-howdi/roles/${link.code}/activate`, { method: "POST" });
      if (!R.isCurrent() || !Object.is(R.scope, scope)) return;
      if (d?.status && d.status !== "success") throw new Error(d.message || "Couldn't turn this role on right now.");
      setMessage({ scope, value: d?.message || `${roleTitle} activated successfully!` });
      if (say) say(d?.message || `${roleTitle} role is now active.`);
      R.reload();
    } catch (e) {
      if (!R.isCurrent() || !Object.is(R.scope, scope)) return;
      const requiredRole = String(e?.body?.role || "").toUpperCase();
      const onboarding = e?.status === 409 && e?.body?.status === "onboarding_required"
        ? Object.values(ROLE_LINKS).find((candidate) => candidate.code === requiredRole && typeof candidate.apply === "function")
        : null;
      if (onboarding) {
        setMessage({ scope, value: e.message || "Continue in the role application to complete verification." });
        onboarding.apply(ctx);
      } else {
        setMessage({ scope, value: e.message || "Couldn't turn this role on right now." });
      }
    } finally {
      if (R.isCurrent() && Object.is(R.scope, scope)) setBusyScope(null);
    }
  };

  return (
    <Page id="G09" bare>
      <Head title={`Activate ${roleTitle}`} onBack={back} />
      {!isConnected && <ZPreviewBanner>Preview — role activation and applications aren't connected yet. Nothing was uploaded or submitted.</ZPreviewBanner>}
      <ZSteps check tone="current-accent" steps={["Account", "Role", "Verification", "What you'll get", "Your role home"]} current={mineState === "active" ? 4 : ["in-review", "approved-pending-activation", "changes-required"].includes(mineState) ? 2 : 1} />
      {mine?.activeGrant === true && <ZNote kind="shield">This role is active on your account.</ZNote>}
      {mineState === "in-review" && <ZNote icon={ZI.clock}>Your application is in review. HOWDI turns the role on only after the required checks finish.</ZNote>}
      {mineState === "approved-pending-activation" && <ZNote icon={ZI.clock}>Your application is approved, but this role is not active yet. Continue only through its existing verification workflow.</ZNote>}
      {mineState === "changes-required" && <ZNote kind="warn">The reviewer requested changes{mine?.reason ? `: ${mine.reason}` : ". Continue in the existing application flow to review them."}</ZNote>}
      {mineState === "rejected" && <ZNote kind="err">Not approved{mine?.reason ? `: ${mine.reason}` : "."}{canContinueApplication ? " You can review the existing application flow." : " No resubmission route is connected here."}</ZNote>}
      {mineState === "inactive" && <ZNote kind="err">This role is {String(mine?.status || "inactive").toLowerCase().replaceAll("_", " ")} and cannot be opened from this screen.</ZNote>}
      {R.status === "error" && <ZNote kind="err">Couldn't load your role status. <ZLink onClick={R.reload}>Try again</ZLink></ZNote>}
      {R.status === "unauthorized" && <ZNote kind="err">Your session is no longer authorized to view this role. Sign in again to continue.</ZNote>}
      {R.status === "loading" && <ZNote icon={ZI.clock}>Checking your role status…</ZNote>}
      {R.status === "session" && <ZNote kind="err">Your sign-in changed. Go back and sign in again before continuing.</ZNote>}
      {R.status === "guest" && <ZNote kind="err">Sign in before continuing with a role.</ZNote>}
      {msg && <ZNote>{msg}</ZNote>}

      {canContinueApplication && (
        <ZCard><div style={{ display: "grid", gap: 10 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800 }}>{title}</h2>
          <p style={{ fontSize: 15, lineHeight: 1.4 }}>{body}</p>
          <div className="zh-upl" role="note">
            <span className="zk-ric tile">{ZI.doc}</span>
            <span className="zk-rt"><b>Documents are added in your application</b><small>Nothing is uploaded from this screen</small></span>
          </div>
        </div></ZCard>
      )}

      <section className="zk-sec">
        <div className="zh-sec2">
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>What you'll get</h2>
          <small style={{ color: "var(--z-muted)", fontWeight: 700 }}>{mine?.activeGrant === true ? "Included" : isConnected ? "After review" : "Planned"}</small>
        </div>
        <div className="zh-two">
          {(GET[id] || GET.generic).map(([t, s, ic]) => <ZCard key={t} className="zh-bn">{ic}<b>{t}</b><small>{s}</small></ZCard>)}
        </div>
      </section>

      {mine?.activeGrant === true ? (
        <ZBtn onClick={() => (link.home ? link.home(ctx) : back())}>Open your role home</ZBtn>
      ) : canContinueApplication ? (
        <ZBtn disabled={R.status !== "ready" || !R.isCurrent()} onClick={continueApplication}>
          {nextAction?.code === "provide_corrections" ? "Provide corrections" : nextAction?.code === "resubmit_application" ? "Resubmit application" : nextAction?.code === "complete_verification" ? "Continue verification" : nextAction?.code === "await_review" ? "View application" : expandedApplication ? "Continue application" : mineState === "changes-required" ? "Continue to requested changes" : mineState === "rejected" ? "Review application" : link?.applyLabel}
        </ZBtn>
      ) : ["in-review", "approved-pending-activation"].includes(mineState) ? (
        <ZBtn disabled>{mineState === "in-review" ? "Application in review" : "Verification pending"}</ZBtn>
      ) : mineState === "inactive" || mineState === "unknown" ? (
        <ZBtn disabled>Role action unavailable</ZBtn>
      ) : canActivate ? (
        <ZBtn disabled={busy || R.status !== "ready" || !R.isCurrent()} onClick={activate}>{busy ? "Turning on…" : link.applyLabel || "Turn on role"}</ZBtn>
      ) : canContinueApplication ? (
        <ZBtn disabled>Application action unavailable</ZBtn>
      ) : (
        <ZBtn disabled>Coming later</ZBtn>
      )}
      <small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>
        {canActivate && mineState === "available" ? "Instant activation is available through the existing role service." : hasApplicationRoute ? "HOWDI reviews the application before the role turns on." : "Role activation isn't connected yet. Nothing was submitted."}
      </small>
    </Page>
  );
}

// ---------------------------------------------------------------- G26 My Time
export function G26({ ctx, back }) {
  const { scope, loading, sessionEpoch, isCurrentSession } = useAccountStorageScope(ctx);
  return (
    <Page id="G26">
      <Head title="My Time" onBack={back} />
      <div style={{ padding: "8px 0" }}>
        {loading ? (
          <p role="status" style={{ padding: 16 }}>Loading My Time…</p>
        ) : (
          <MyTimePanel
            accountKey={scope}
            sessionEpoch={sessionEpoch}
            isCurrentSession={isCurrentSession}
          />
        )}
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- G27 Your Activity
export function G27({ ctx, back, go }) {
  const { scope, loading, sessionEpoch, isCurrentSession } = useAccountStorageScope(ctx);
  return (
    <Page id="G27">
      <Head title="Your Activity" onBack={back} />
      <div style={{ padding: "8px 0" }}>
        {loading ? (
          <p role="status" style={{ padding: 16 }}>Loading your activity…</p>
        ) : (
          <PrivateSocialActivity
            accountKey={scope}
            sessionEpoch={sessionEpoch}
            isCurrentSession={isCurrentSession}
            api={ctx?.api}
            onOpen={(target) => {
              if (target?.screen) go(target.screen, target.params);
              else if (target?.postId) ctx.openArea?.("connect", "home");
            }}
          />
        )}
      </div>
    </Page>
  );
}

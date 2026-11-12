// G05 Profile · G06 My HOWDI · G07 Roles · G08 Spaces · G09 Role activate — Zen V2.
import { useEffect, useRef, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZPill, ZRow, ZSection, ZSteps, ZTabs, ZAvatar, ZPhoto, ZPreviewBanner, ZLink, ZSheet, ZField, ZInput } from "../ZenKit.jsx";
import { Page, Head, firstName, signedIn, safeImg, Skel } from "./homeShared.jsx";

// ---------------------------------------------------------------- G05 Profile
export function G05({ ctx, back, say }) {
  const [st, setSt] = useState({ status: "loading", p: null, posts: [] });
  const [tab, setTab] = useState("posts"); const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(() => Boolean(ctx.entryParams?.editHandle));
  const [formName, setFormName] = useState("");
  const [formHandle, setFormHandle] = useState("");
  const [formBio, setFormBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (!signedIn(ctx)) { setSt({ status: "guest", p: null, posts: [] }); return undefined; }
    let live = true; setSt((s) => ({ ...s, status: "loading" }));
    // Own profile = the public profile route for the account's @username (same route ProfileV2 uses: GET /api/connect/public-profile/username/:u; there is no GET /profile/me).
    const handle = String(ctx.user?.public_username || "").replace(/^@/, "");
    Promise.allSettled([handle ? ctx.api(`/api/connect/public-profile/username/${encodeURIComponent(handle)}`) : Promise.reject(new Error("no-handle")), ctx.api("/api/connect/profile-content")]).then(([a, b]) => {
      if (!live) return;
      if (a.status === "rejected" && b.status === "rejected") return setSt({ status: "error", p: null, posts: [] });
      const pr = a.status === "fulfilled" ? (a.value?.profile || a.value?.user || a.value) : null;
      setSt({ status: "ready", p: pr, posts: b.status === "fulfilled" && Array.isArray(b.value?.posts) ? b.value.posts : [] });
    });
    return () => { live = false; };
  }, [ctx, tick]);
  const p = st.p || {};
  const name = p.display_name || p.full_name || p.name || ctx.user?.full_name || ctx.user?.name || "You";
  const handle = p.public_username || p.username || ctx.user?.public_username || "";
  const bio = p.bio || p.headline || p.about || "";
  const num = (...k) => { for (const x of k) if (Number.isFinite(Number(p[x])) && p[x] !== null && p[x] !== "") return Number(p[x]); return null; };
  const posts = num("posts_count", "post_count") ?? (st.posts.length || null); const fol = num("followers_count", "follower_count"); const fng = num("following_count");
  // A1 G05: the proof always shows the posts/followers/following row; a count the profile doesn't carry shows "—" rather than hiding the row.
  const stats = [[posts ?? 0, "posts"], [fol ?? "—", "followers"], [fng ?? "—", "following"]];
  const share = async () => {
    if (!handle) return say("Set a username first to share your profile.");
    const url = `${window.location.origin}/@${handle}`;
    try { if (navigator.share) { await navigator.share({ title: name, url }); return; } await navigator.clipboard.writeText(url); say("Profile link copied"); } catch { /* cancelled */ }
  };

  const openEditor = () => {
    setFormName(name);
    setFormHandle(handle ? `@${handle.replace(/^@+/, "")}` : "");
    setFormBio(bio);
    setSaveErr("");
    setSaveSuccess(false);
    setEditing(true);
  };

  const saveProfile = async () => {
    setSaveErr("");
    const trimmedName = String(formName || "").trim();
    if (!trimmedName) {
      setSaveErr("Full name is required.");
      return;
    }
    const cleanHandle = String(formHandle || "").trim().toLowerCase().replace(/^@+/, "");
    if (cleanHandle && !/^[a-z0-9._]{3,30}$/.test(cleanHandle)) {
      setSaveErr("Public username must be 3–30 characters using letters, numbers, dot or underscore.");
      return;
    }

    setSaving(true);
    try {
      const putRes = await ctx.api("/api/profile/me", {
        method: "PUT",
        body: {
          full_name: trimmedName,
          public_username: cleanHandle || null,
          headline: formBio.trim(),
          about: formBio.trim(),
        }
      });
      if (putRes?.status === "error") {
        throw new Error(putRes.message || "Failed to update profile.");
      }

      if (cleanHandle) {
        await ctx.api("/api/connect/social-profile", {
          method: "PATCH",
          body: { publicUsername: cleanHandle }
        }).catch(() => {});
      }

      try {
        const u = JSON.parse(localStorage.getItem("howdiUser") || "{}");
        const updated = {
          ...u,
          name: trimmedName,
          full_name: trimmedName,
          public_username: cleanHandle || u.public_username,
          username: cleanHandle || u.username,
        };
        localStorage.setItem("howdiUser", JSON.stringify(updated));
      } catch { /* storage unavailable */ }

      if (ctx.user) {
        ctx.user.full_name = trimmedName;
        ctx.user.name = trimmedName;
        if (cleanHandle) {
          ctx.user.public_username = cleanHandle;
          ctx.user.username = cleanHandle;
        }
      }

      setSaveSuccess(true);
      say?.("Profile updated successfully. ✓");
      setTick((n) => n + 1);
      setTimeout(() => {
        setEditing(false);
        setSaveSuccess(false);
        if (ctx.entryParams?.returnTo === "move" || ctx.entryParams?.returnTo === "ride") {
          back?.();
        }
      }, 500);
    } catch (e) {
      setSaveErr(e?.message || "Unable to save profile. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page id="G05" bare>
      <Head title="Profile" onBack={back} />
      {st.status === "guest" && <ZCard><div style={{ display: "grid", gap: 10 }}><b>Sign in to see your profile</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>}
      {st.status === "error" && <ZNote kind="err" icon={ZI.alert}>Your profile didn't load. <ZLink onClick={() => setTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {st.status === "loading" && <div className="rowf" style={{ gap: 16 }}><Skel w={90} h={90} r={45} /><div style={{ flex: 1, display: "grid", gap: 8 }}><Skel w="50%" h={20} /><Skel w="40%" /></div></div>}
      {st.status === "ready" && <>
        {(ctx.entryParams?.returnTo === "move" || ctx.entryParams?.returnTo === "ride") && (
          <div style={{ marginBottom: 12 }}>
            <ZBtn kind="sec" onClick={back} style={{ fontSize: 13, gap: 6 }}>
              {ZI.chev ? <span style={{ transform: "rotate(180deg)", display: "inline-block" }}>{ZI.chev}</span> : "←"} Return to Ride
            </ZBtn>
          </div>
        )}
        <div className="zh-pbadge"><ZAvatar name={name} size={90} src={safeImg(p.avatar_url || p.profile_image_url, ctx.apiBase)} /><div><h2 style={{ fontSize: 22, fontWeight: 800 }}>{name}</h2><small style={{ color: "var(--z-muted)", fontSize: 14 }}>{[handle && `@${handle}`, p.city || p.location].filter(Boolean).join(" · ")}</small></div></div>
        {/* A1 G05: bio line per the proof; when the profile has no bio, a muted prompt to add one (no invented text). */}
        <p style={{ fontSize: 15, lineHeight: 1.45, color: bio ? undefined : "var(--z-muted)" }}>{bio || "Add a short bio from Edit profile."}</p>
        <div className="zh-pstats">{stats.map(([n, l], i) => <span key={l}>{i > 0 && " · "}<b style={{ color: "var(--z-ink)" }}>{n}</b> {l}</span>)}</div>
        <div className="zh-two"><ZBtn kind="sec" className="" onClick={openEditor} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }}>Edit profile</ZBtn><ZBtn kind="sec" icon={ZI.share} onClick={share} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }}>Share</ZBtn></div>
        <div className="zh-tabs3"><ZTabs items={[["posts", "Posts"], ["vibe", "Vibe"], ["tagged", "Tagged"]]} value={tab} onChange={setTab} /></div>
        {tab === "posts" && (st.posts.length ? <div className="zh-grid3">{st.posts.slice(0, 12).map((x, i) => (
          <button type="button" key={x.id ?? i} style={{ all: "unset", cursor: "pointer" }} onClick={() => ctx.openArea("connect", "profile")}><ZPhoto src={safeImg(x.image_url || x.media_url || x.media?.[0]?.url, ctx.apiBase)} label={String(x.title || x.article_title || x.content || x.text || "Post").slice(0, 24)}>{(x.pinned || x.is_featured) && <span className="pin">Pinned</span>}</ZPhoto></button>))}</div>
          : <div className="zh-center"><div className="zh-ico-c">{ZI.photo}</div><h2>No posts yet</h2><p>Share your first post from Connect.</p><ZBtn onClick={() => ctx.openArea("connect")}>Open Connect</ZBtn></div>)}
        {tab !== "posts" && <div className="zh-center"><div className="zh-ico-c">{tab === "vibe" ? ZI.play : ZI.users}</div><h2>Nothing here yet</h2><p>{tab === "vibe" ? "Your Vibe clips will appear here." : "Posts you're tagged in will appear here."}</p></div>}
      </>}

      {editing && (
        <ZSheet title="Edit Profile" sub="Update your public name, @username and bio." onClose={() => !saving && setEditing(false)}>
          <div className="zv-sheetbody" data-testid="G05-edit-profile-sheet" style={{ display: "grid", gap: 14 }}>
            {saveErr && <ZNote kind="err">{saveErr}</ZNote>}
            {saveSuccess && <ZNote kind="ok">Profile saved successfully! ✓</ZNote>}
            <ZField label="Full Name">
              <ZInput
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Your full name"
                disabled={saving}
                autoComplete="name"
              />
            </ZField>
            <ZField label="Public @username" hint="Used for Move rides, driver communications and your public profile.">
              <ZInput
                value={formHandle}
                onChange={(e) => setFormHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, ""))}
                placeholder="@yourhandle"
                disabled={saving}
                autoComplete="username"
              />
            </ZField>
            <ZField label="Bio / Headline" hint="A short line about you.">
              <ZInput
                value={formBio}
                onChange={(e) => setFormBio(e.target.value)}
                placeholder="Add a short bio"
                maxLength={120}
                disabled={saving}
              />
            </ZField>
            <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
              <ZBtn onClick={saveProfile} disabled={saving}>
                {saving ? "Saving profile…" : "Save profile"}
              </ZBtn>
              <ZBtn kind="sec" onClick={() => setEditing(false)} disabled={saving}>Cancel</ZBtn>
            </div>
          </div>
        </ZSheet>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- G06 My HOWDI
export function G06({ ctx, go, back }) {
  const name = firstName(ctx) || "You";
  const [so, setSo] = useState({ open: false, busy: false, err: "" });
  const closeSo = () => setSo({ open: false, busy: false, err: "" });
  const doSignOut = async () => {
    setSo((s) => ({ ...s, busy: true, err: "" }));
    const ok = await ctx.signOut();
    // On success the app reloads to the sign-in page; only a failure needs a message here.
    if (!ok) setSo({ open: true, busy: false, err: "Sign out could not be completed. Check your connection and try again." });
  };
  return (
    <Page id="G06" bare>
      <Head title="My HOWDI" onBack={back} />
      <button type="button" className="zh-mh" onClick={() => go("G05")}><ZAvatar name={name} size={48} /><span style={{ flex: 1 }}><span className="n">{name}<em>Personal space</em></span><small>One identity. Many opportunities.</small></span><span style={{ display: "grid" }}>{ZI.chev}</span></button>
      <ZList>
        <ZRow icon={ZI.user} title="Profile & roles" sub="Your profile and the roles you add" onClick={() => go("G05")} right={<span role="link" tabIndex={0} className="zh-minibtn" onClick={(e) => { e.stopPropagation(); go("G07"); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); go("G07"); } }}>Roles</span>} />
        <ZRow icon={ZI.shield} title="Account security & recovery" sub="Sign-in, devices, trusted contacts" chev onClick={() => ctx.openAccount("security")} />
        <ZRow icon={ZI.lock} title="Privacy, audiences & data" sub="Sharing audiences · your data" chev onClick={() => go("G13")} />
        <ZRow icon={ZI.book} title="Personal vs organisation" sub="What your school or store can see" chev onClick={() => go("G08")} />
      </ZList>
      <ZList>
        <ZRow icon={ZI.doc} title="Activity & receipts" sub="Orders, rides, bookings" onClick={() => ctx.openAccount("orders")} right={<span className="zh-minibtn">Timeline</span>} />
        <ZRow icon={ZI.flag} title="Saved" sub="Posts, products, lessons, drafts" chev onClick={() => go("G14")} />
        <ZRow icon={ZI.info} title="Help, support & legal" sub="Answers, a real person, terms" chev onClick={() => go("G15")} />
      </ZList>
      <ZList><ZRow icon={ZI.eye} title="Appearance" sub="Theme, text size, accessibility" chev onClick={() => go("G12")} /></ZList>
      <ZList><ZRow icon={ZI.lock} title="Sign out of this device" sub="You'll need to sign in again here" onClick={() => setSo({ open: true, busy: false, err: "" })} /></ZList>
      {so.open && (
        <ZSheet title="Sign out of this device?" sub="You'll need to sign in again on this device." onClose={() => !so.busy && closeSo()}>
          <div className="zv-sheetbody" data-testid="G06-signout-confirm">
            {so.err && <ZNote kind="err">{so.err}</ZNote>}
            <ZBtn onClick={doSignOut} disabled={so.busy}>{so.busy ? "Signing out…" : "Sign out"}</ZBtn>
            <ZBtn kind="sec" onClick={closeSo} disabled={so.busy}>Cancel</ZBtn>
          </div>
        </ZSheet>
      )}
      <ZList>
        <ZRow icon={ZI.bell} title="Notifications" sub="What we send and when" chev onClick={() => go("XA01")} />
        <ZRow icon={ZI.cloud || ZI.doc} title="Data & storage" sub="Auto-download, data saver, upload quality" chev onClick={() => go("XA02")} />
        <ZRow icon={ZI.eye} title="Accessibility" sub="Text, contrast, motion, touch" chev onClick={() => go("X06")} />
        <ZRow icon={ZI.hand} title="Blocked and muted" sub="People you've blocked or muted" chev onClick={() => go("X07")} />
        <ZRow icon={ZI.msg} title="Speak your language" sub="Language and translation" chev onClick={() => go("X22")} />
      </ZList>
      <ZList>
        <ZRow icon={ZI.spark} title="Today for you" sub="One useful card a day" chev onClick={() => go("X21")} />
        <ZRow icon={ZI.star} title="Skill passport" sub="Skills you can do" chev onClick={() => go("X20")} />
        <ZRow icon={ZI.bag} title="Your first sale" sub="Four small steps" chev onClick={() => go("X23")} />
        <ZRow icon={ZI.clock} title="Life moments" sub="Suggestions for what's going on" chev onClick={() => go("X24")} />
        <ZRow icon={ZI.shield} title="Trust badge" sub="How trust is earned" chev onClick={() => go("X25")} />
        <ZRow icon={ZI.doc} title="Your week" sub="Days you opened HOWDI" chev onClick={() => go("X26")} />
      </ZList>
      <ZList>
        <ZRow icon={ZI.lock} title="Change number" sub="The number you log in with" chev onClick={() => go("XA04")} />
        <ZRow icon={ZI.send} title="Change email" sub="Receipts and account notices" chev onClick={() => go("X05")} />
        <ZRow icon={ZI.trash} title="Pause or delete account" sub="Take a break or leave" chev onClick={() => go("X08")} />
        <ZRow icon={ZI.info} title="About HOWDI" sub="Version, legal, welcome animation" chev onClick={() => go("X09")} />
      </ZList>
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
  teacher: { code: "TEACHER", home: (ctx) => ctx.openZen?.("work", "T01"), apply: (ctx) => ctx.openArea?.("learn", "apply/teacher"), applyLabel: "Apply to teach" },
  creator: { code: "CREATOR", home: (ctx) => ctx.openArea?.("connect", "creator-v2"), activate: true, applyLabel: "Turn on Creator" },
};
export function useMyRoles(ctx) {
  const [st, setSt] = useState({ status: "loading", byCode: {} }); const [n, setN] = useState(0);
  useEffect(() => {
    if (!signedIn(ctx)) { setSt({ status: "guest", byCode: {} }); return undefined; }
    let live = true;
    Promise.allSettled([ctx.api("/api/my-howdi/roles"), ctx.api("/api/v8/rides")]).then(([r, m]) => {
      if (!live) return;
      const byCode = {};
      if (r.status === "fulfilled") for (const x of r.value?.roles || []) byCode[String(x.code).toUpperCase()] = { status: String(x.status || "AVAILABLE").toUpperCase(), reason: x.rejectionReason || "" };
      if (m.status === "fulfilled") { const a = (m.value?.applications || [])[0]; if (a) byCode.RIDER = { status: a.state === "approved" ? "ACTIVE" : ["submitted", "in_review", "under_review"].includes(a.state) ? "PENDING" : a.state === "rejected" ? "REJECTED" : "AVAILABLE", reason: a.note || "" }; }
      setSt({ status: r.status === "fulfilled" ? "ready" : "error", byCode });
    });
    return () => { live = false; };
  }, [ctx, n]);
  return { ...st, reload: () => setN((x) => x + 1) };
}
const STATUS_LABEL = { ACTIVE: "Active", PENDING: "In review", REJECTED: "Not approved", SUSPENDED: "Paused" };
export function G07({ back, go, ctx }) {
  const R = useMyRoles(ctx);
  const added = Object.entries(ROLE_LINKS).map(([id, l]) => [id, R.byCode[l.code]]).filter(([, x]) => x && x.status !== "AVAILABLE");
  const open = (id) => { const l = ROLE_LINKS[id]; if (l && R.byCode[l.code]?.status === "ACTIVE") l.home(ctx); else go("G09", { role: id }); };
  return (
    <Page id="G07" bare>
      <Head title="My roles" onBack={back} />
      <ZCard pad={false}><div className="zh-strip"><div><b>Customer</b><ZPill>Always on</ZPill></div><div><b>More roles</b>{added.length
        ? <small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>{added.map(([id, x]) => `${ROLES.find((r) => r[0] === id)?.[1].split(" / ")[0]} · ${STATUS_LABEL[x.status] || x.status}`).join("  ·  ")}</small>
        : <small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>Added roles show here once approved</small>}</div></div></ZCard>
      <ZNote icon={ZI.info}>Roles change what you see. Your dock and account stay the same.</ZNote>
      <ZSection title="Add a role"><div className="zh-rolegrid">{ROLES.map(([id, t, s], i) => <ZCard key={id} className={i === ROLES.length - 1 ? "wide" : ""} onClick={() => open(id)} data-role={id} data-role-status={R.byCode[ROLE_LINKS[id]?.code]?.status || "PREVIEW"}><b>{t}</b><small>{s}</small></ZCard>)}</div></ZSection>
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
export function G09({ back, params, say, ctx }) {
  const id = params?.role || "kisan"; const role = ROLES.find((r) => r[0] === id) || ROLES[10];
  const [title, body] = PROOF[id] || [`Show that you're a ${role[1].split(" / ")[0].toLowerCase()}`, "Upload a proof so our review team can verify your role."];
  const [file, setFile] = useState(""); const ref = useRef(null);
  const link = ROLE_LINKS[id]; const R = useMyRoles(ctx); const mine = link ? R.byCode[link.code] : null; const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  // Creator is an INSTANT role on the server: the existing activation call decides; the screen only reports what the server returned.
  const activate = async () => { setBusy(true); setMsg(""); try { const d = await ctx.api(`/api/my-howdi/roles/${link.code}/activate`, { method: "POST" }); setMsg(d?.message || ""); R.reload(); } catch (e) { setMsg(e.message || "Couldn't turn this role on right now."); } finally { setBusy(false); } };
  if (link) return (
    <Page id="G09" bare>
      <Head title={`Activate ${role[1].split(" / ")[0]}`} onBack={back} />
      <ZSteps check tone="current-accent" steps={["Account", "Role", "Verification", "What you'll get", "Your role home"]} current={mine?.status === "PENDING" ? 2 : 1} />
      {mine?.status === "ACTIVE" && <ZNote kind="shield">This role is active on your account.</ZNote>}
      {mine?.status === "PENDING" && <ZNote icon={ZI.clock}>Your application is in review. HOWDI turns the role on after review — nothing more to do right now.</ZNote>}
      {mine?.status === "REJECTED" && <ZNote kind="err">Not approved{mine.reason ? `: ${mine.reason}` : "."} You can update your application.</ZNote>}
      {R.status === "error" && <ZNote kind="err">Couldn't load your role status. <ZLink onClick={R.reload}>Try again</ZLink></ZNote>}
      {msg && <ZNote>{msg}</ZNote>}
      <section className="zk-sec"><div className="zh-sec2"><h2 style={{ fontSize: 17, fontWeight: 800 }}>What you'll get</h2><small style={{ color: "var(--z-muted)", fontWeight: 700 }}>After review</small></div><div className="zh-two">{(GET[id] || GET.generic).map(([t, s, ic]) => <ZCard key={t} className="zh-bn">{ic}<b>{t}</b><small>{s}</small></ZCard>)}</div></section>
      {mine?.status === "ACTIVE"
        ? <ZBtn onClick={() => link.home(ctx)}>Open your role home</ZBtn>
        : link.activate ? <ZBtn disabled={busy || R.status === "loading"} onClick={activate}>{busy ? "Turning on…" : link.applyLabel}</ZBtn>
          : <ZBtn disabled={R.status === "loading"} onClick={() => link.apply(ctx)}>{link.applyLabel}</ZBtn>}
      <small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>Your application is reviewed by HOWDI before the role turns on.</small>
    </Page>
  );
  return (
    <Page id="G09" bare>
      <Head title={`Activate ${role[1].split(" / ")[0]}`} onBack={back} />
      <ZPreviewBanner>Preview — role activation isn't connected yet. Nothing is uploaded or submitted.</ZPreviewBanner>
      <ZSteps check tone="current-accent" steps={["Account", "Role", "Verification", "What you'll get", "Your role home"]} current={2} />
      <ZCard><div style={{ display: "grid", gap: 10 }}><h2 style={{ fontSize: 19, fontWeight: 800 }}>{title}</h2><p style={{ fontSize: 15, lineHeight: 1.4 }}>{body}</p>
        <div className="zh-upl"><span className="zk-ric tile">{ZI.share}</span><span className="zk-rt"><b>{file || "Photo or PDF"}</b><small>{file ? "Chosen on this device — not uploaded" : "Only the review team sees it"}</small></span>
          <button type="button" className="zh-addbtn" onClick={() => ref.current?.click()}>{file ? "Change" : "Add"}</button>
          <input ref={ref} type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0]?.name || "")} /></div></div></ZCard>
      <section className="zk-sec"><div className="zh-sec2"><h2 style={{ fontSize: 17, fontWeight: 800 }}>What you'll get</h2><small style={{ color: "var(--z-muted)", fontWeight: 700 }}>After review</small></div><div className="zh-two">{(GET[id] || GET.generic).map(([t, s, ic]) => <ZCard key={t} className="zh-bn">{ic}<b>{t}</b><small>{s}</small></ZCard>)}</div></section>
      <ZBtn onClick={() => say("Preview — not connected yet")}>Submit for review</ZBtn>
    </Page>
  );
}

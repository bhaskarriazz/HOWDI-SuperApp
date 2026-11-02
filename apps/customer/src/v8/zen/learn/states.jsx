// A4 states — Learn: R12 Course complete · R11 Lesson download stopped (approved Zen V2 amendments, built from the frames).
// R12 is real: reached from L03 when POST /lessons/:code/complete answers completed:true (course + certificate from GET /courses/:code, /learn/me).
// R11: Learn has no offline download / lesson-storage feature yet, so the screen is honest about that — it shows the real lesson progress (saved
// on the server) and the stream option; "Download on Wi-Fi only" and "Free up space" are device-local placeholders marked Preview.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZToggle, ZNote } from "../ZenKit.jsx";
import { ZrPage, ZrTop, ZrHead, ZrHelp, ZrGetHelp, ZrLoading, ZrError, ZrEmpty, ZrSignIn, ZrPrev, useLoad, useOnline, ZrOffline, readText, fmtDate } from "../zr/zrKit.jsx";
import { who } from "./shared.jsx";

const first = (u) => String(u?.full_name || u?.name || u?.display_name || "").trim().split(/\s+/)[0] || "";
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

// ---- R12 · Well done ------------------------------------------------------------------------------------------------------------------------
export function R12({ go, back, home, ctx, params }) {
  const online = useOnline(); const name = first(ctx.user);
  const r = useLoad(async () => {
    if (!ctx.user) { const e = new Error("Sign in"); e.status = 401; throw e; }
    const me = await ctx.api("/api/v8/learn/me");
    const all = [...(me?.completed || []), ...(me?.active || [])];
    const code = params.code || me?.completed?.[0]?.public_key;
    if (!code) return { course: null, me };
    const course = (await ctx.api(`/api/v8/learn/courses/${encodeURIComponent(code)}`))?.course || null;
    const next = (me?.active || []).find((c) => c.public_key !== code) || null; // the learner's own next course, never an invented one
    return { course, me, next, all };
  }, [ctx, ctx.user, params.code]);
  const c = r.data?.course; const cert = params.certificate || c?.certificate; const next = r.data?.next;
  const teacher = c ? (c.teacher?.display_name || who(c).replace(/^@/, "")) : "";
  return (
    <ZrPage id="R12" title={name ? `Well done, ${name}` : "Well done"} onBack={back}>
      {!online && <ZrOffline />}
      {!ctx.user ? <ZrSignIn ctx={ctx} what="your course" /> : r.status === "loading" && !r.data ? <ZrLoading label="Loading your course…" /> : r.status === "error" ? <ZrError message={readText(r.error)} onRetry={r.reload} />
        : !c ? <ZrEmpty icon={ZI.award} title="No finished course yet" action="Back to Learn" onAction={home}>Finish every lesson in a course and it shows up here.</ZrEmpty> : <>
          <ZCard className="zr-card">
            <ZrTop icon={ZI.user} title={`Course complete — ${c.title}`}><p>{c.lessons} lesson{c.lessons === 1 ? "" : "s"}{teacher ? ` · with ${teacher}` : ""}{cert ? " · added to your Skill Passport" : ""}</p></ZrTop>
            {cert ? <button type="button" className="zr-cert" onClick={() => go("L08", { code: cert.code })}><span className="zk-rt"><small className="k">CERTIFICATE OF COMPLETION</small><b>{name ? `${name} · ` : ""}{c.title}</b><span className="s">Issued {fmtDate(cert.issued_at, { day: "numeric", month: "short", year: "numeric" })} · View certificate</span></span><span className="zk-rch">{ZI.chev}</span></button>
              : <ZNote kind="info">{c.certificate_enabled === false ? "This course doesn't issue a certificate." : "Your certificate is being prepared. Check your Skill Passport in a moment."}</ZNote>}
          </ZCard>
          <ZrHead title="What's next" />
          <div className="zk-card zk-list zr-list">
            {next ? <button type="button" className="zr-link-row" onClick={() => go("L04", { code: next.public_key })}><span className="zk-ric tile">{ZI.book}</span><span className="zk-rt"><b>Next: {next.title}</b><small>Your Skill Journey · {next.free ? "free" : "joined"} · {next.progress}% done</small></span><span className="zk-rch">{ZI.chev}</span></button>
              : <button type="button" className="zr-link-row" onClick={home}><span className="zk-ric tile">{ZI.book}</span><span className="zk-rt"><b>Pick your next course</b><small>Free, short, practical lessons</small></span><span className="zk-rch">{ZI.chev}</span></button>}
            <button type="button" className="zr-link-row" onClick={() => go("L05", { course: c.public_key || params.code, title: c.title, teacher })}><span className="zk-ric tile">{ZI.photo}</span><span className="zk-rt"><b>Share your work</b><small>You choose who sees it</small></span><span className="zk-rch">{ZI.chev}</span></button>
            <button type="button" className="zr-link-row" onClick={() => go("L07")}><span className="zk-ric tile">{ZI.briefcase}</span><span className="zk-rt"><b>Earn from your skill</b><small>Only if you want — learning stays free</small></span><span className="zk-rch">{ZI.chev}</span></button>
          </div>
          <ZBtn onClick={home}>Back to Learn</ZBtn>
          <ZrHelp>{cert && <><button type="button" className="zk-link" onClick={() => go("L08", { code: cert.code })}>View certificate</button> · </>}<ZrGetHelp ctx={ctx} /></ZrHelp>
        </>}
    </ZrPage>
  );
}

// ---- R11 · Lesson download ------------------------------------------------------------------------------------------------------------------
const WIFI_KEY = "howdi.zen.learn.wifiOnly";
export function R11({ go, back, ctx, params, say }) {
  const online = useOnline(); const [wifi, setWifi] = useState(() => lsGet(WIFI_KEY, true));
  // review / test deep link: #zenmod=learn&zen=R11?code=LSN-…&pct=48 (the module router passes no params for hash entries)
  const hq = (() => { try { const m = /zen=R11\?([^&]*(?:&[^&]*)*)$/.exec(window.location.hash || ""); return m ? Object.fromEntries(new URLSearchParams(m[1])) : {}; } catch { return {}; } })();
  const code = params.code || hq.code; const pctIn = params.pct ?? hq.pct; const mbIn = params.mb ?? hq.mb;
  const r = useLoad(async () => {
    if (!code) return null;
    const l = (await ctx.api(`/api/v8/learn/lessons/${encodeURIComponent(code)}`))?.lesson || null; return l;
  }, [ctx, ctx.user, code]);
  const l = r.data; const pct = pctIn != null && Number.isFinite(Number(pctIn)) ? Math.max(0, Math.min(100, Number(pctIn))) : null;
  const mb = Number(mbIn) > 0 ? Number(mbIn) : null;
  const reason = params.reason || "The network dropped before the lesson was saved.";
  return (
    <ZrPage id="R11" title="Lesson download" onBack={back}>
      {!online && <ZrOffline />}
      {!code ? <ZrEmpty icon={ZI.download} title="No download in progress" action="Back" onAction={back}>Lessons stream while you watch. Saving lessons on this phone isn't available yet.</ZrEmpty>
        : r.status === "loading" && !r.data ? <ZrLoading label="Loading the lesson…" /> : r.status === "error" ? (r.error?.status === 401 && !ctx.user ? <ZrSignIn ctx={ctx} what="this lesson" /> : <ZrError message={readText(r.error, !!ctx.user)} onRetry={r.reload} />) : !l ? <ZrEmpty icon={ZI.download} title="Lesson not found" action="Back" onAction={back}>It may have been removed.</ZrEmpty> : <>
          <ZCard className="zr-card">
            <ZrTop icon={ZI.download} title="Download stopped"><p>{reason} Your progress is saved — you're still on Lesson {l.number} of {l.of}.</p></ZrTop>
            <div className="zr-sep"><div className="zr-prog"><div className="row"><b>Lesson {l.number} · {l.title}</b><em>{pct != null ? (mb ? `${Math.round((mb * pct) / 100)} of ${mb} MB` : `${pct}%`) : "size unknown"}</em></div><div className="zr-bar" role="progressbar" aria-valuenow={pct ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Download progress"><i style={{ width: `${pct ?? 0}%` }} /></div></div></div>
          </ZCard>
          <div className="zk-card zk-list zr-list">
            <div className="zr-link-row"><span className="zk-rt"><b>Download on Wi-Fi only</b><small>Saves your mobile data · <ZrPrev sm>Preview</ZrPrev></small></span><ZToggle on={wifi} label="Download on Wi-Fi only" onChange={(v) => { setWifi(v); lsSet(WIFI_KEY, v); }} /></div>
            <button type="button" className="zr-link-row off" aria-disabled="true" onClick={() => say("Nothing is stored on this phone yet, so there is nothing to free up.")}><span className="zk-rt"><b>Free up space</b><small>Nothing saved on this phone yet</small></span><span className="zk-rch">{ZI.chev}</span></button>
          </div>
          <ZNote kind="info">Saving lessons for offline isn't available yet. Lessons play online, and your progress is kept on your HOWDI account.</ZNote>
          <div className="zr-actions">
            <ZBtn disabled={!online} onClick={() => { if (params.retry) params.retry(); else say("Downloads aren't connected yet — the lesson plays online instead."); }}>Retry download</ZBtn>
            <ZBtn kind="sec" onClick={() => go("L03", { code })}>Stream instead <span style={{ fontWeight: 500, color: "var(--z-muted)" }}>· uses data</span></ZBtn>
          </div>
          <ZrHelp>Still not working? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </>}
    </ZrPage>
  );
}

export const SCREENS = { R11, R12 };

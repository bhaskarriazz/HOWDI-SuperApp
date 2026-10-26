// SP01–SP06 (Zen V2): Spark home, Ask, Voice, Snap, Review plan ("Moments"), What Spark uses.
// Real: first name (ctx.user), product lookups in Ask (GET /api/search, same endpoint as Ask HOWDI/global search), "Download my data" (GET /api/v8/me/export).
// Preview only (no Spark assistant / voice / vision / life-moments / privacy-preference APIs exist): sample plan, voice, snap, review, toggles.
import { useEffect, useRef, useState } from "react";
import { ZI, ZRow, ZList, ZCard, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZToggle, ZPage } from "../ZenKit.jsx";
import { Scr, firstName, inr, PREVIEW_MSG } from "./common.jsx";
import { SparkChat } from "./SparkChat.jsx";

export function SP01({ go, ctx, say, back, depth }) {
  const [q, setQ] = useState(""); const name = firstName(ctx.user);
  const ask = (t) => { const v = String(t ?? q).trim(); if (v) go("SP02", { q: v }); };
  return (
    <Scr id="SP01" kicker="SPARK · YOUR PERSONAL AI" title={name ? `What can I do for you, ${name}?` : "What can I do for you?"} rootBack={depth === 1 && ctx.hasExit ? back : undefined}>
      <form className="zsp-ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <label><span>Ask anything</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Plan, explain, find or learn…" aria-label="Ask anything" /></label>
        <button type="button" className="zsp-sq" aria-label="Voice" onClick={() => go("SP03")}>{ZI.mic}</button>
        <button type="button" className="zsp-sq" aria-label="Snap a photo" onClick={() => go("SP04")}>{ZI.camera}</button>
      </form>
      <ZChips items={["Plan a birthday", "Explain this bill", "Find a plumber", "Learn a stitch"]} onChange={ask} />
      <section className="zsp-education-entry" aria-label="Education questions">
        <div><b>Learning with Spark</b><small>Choose a study or teaching question.</small></div>
        <button type="button" onClick={() => go("SP02", { mode: "student_doubt" })}><span aria-hidden="true">{ZI.book}</span><b>Ask a study doubt</b></button>
        <button type="button" onClick={() => go("SP02", { mode: "teacher_doubt" })}><span aria-hidden="true">{ZI.users}</span><b>Help a learner</b></button>
      </section>
      <section className="zk-sec">
        <div className="zk-sec-h"><h2>Coming up</h2><span className="rowf"><ZPreview /><button className="zk-link" onClick={() => go("SP05")}>Life moments</button></span></div>
        <ZList>
          <ZRow icon={ZI.heart} title="Ravi's birthday" sub="Tomorrow · a plan is ready to review" chev onClick={() => go("SP05")} />
          <ZRow icon={ZI.book} title="Arjun's science test" sub="Friday · 15-minute revision together" chev onClick={() => say("Preview — revision plans aren't connected yet")} />
        </ZList>
        <small className="zsp-muted">Sample moments — Spark doesn't read your contacts or calendar yet.</small>
      </section>
      <ZRow className="zk-card" icon={ZI.globe} title="Open SmartView" sub="Search the web inside HOWDI" chev onClick={() => say("SmartView isn't available here yet.")} />{/* R3-B R1: no blank navigation — SmartView is not in this build */}
      <ZLink onClick={() => go("SP06")} className="zsp-uses"><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>{ZI.shield}What Spark uses — you're in control</span></ZLink>
    </Scr>
  );
}

export function SP02({ back, go, params, ctx, gatewayAdapter = null }) {
  return (
    <Scr id="SP02" title="Ask Spark" onBack={back} foot={null}>
      <SparkChat ctx={ctx} params={params} go={go} gatewayAdapter={gatewayAdapter} />
    </Scr>
  );
}

export function SP03({ back, replace, prevId }) {
  const [permission, setPermission] = useState("idle");
  const [permissionMessage, setPermissionMessage] = useState("");
  const streamRef = useRef(null);
  useEffect(() => () => { streamRef.current?.getTracks?.().forEach((track) => track.stop()); }, []);
  const checkMicrophone = async () => {
    if (!navigator.mediaDevices?.getUserMedia || (window.isSecureContext === false && location.hostname !== "localhost")) {
      setPermission("unavailable"); setPermissionMessage("This browser or page cannot request microphone access."); return;
    }
    setPermission("checking"); setPermissionMessage("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setPermission("granted"); setPermissionMessage("Permission is available. Spark voice recognition is not connected; audio was stopped immediately and was not recorded or sent.");
    } catch (error) {
      const denied = ["NotAllowedError", "SecurityError"].includes(error?.name);
      setPermission(denied ? "denied" : "unavailable");
      setPermissionMessage(denied ? "Microphone permission was denied. Change the browser permission to try again." : "No usable microphone was available. No audio was recorded or sent.");
    }
  };
  return (
    <div data-testid="SP03" className="zsp">
      <ZPage bare title="Spark voice">
        <div className="zsp-voice">
          <div className="zsp-vhead"><button className="zk-ib" aria-label="Close" onClick={back}>{ZI.x}</button><span className="zsp-kick">SPARK VOICE</span><ZPreview /></div>
          <div className="zsp-rings" aria-hidden="true"><i /><i /><i /><i /><b>{ZI.mic}</b></div>
          <h2 className="zsp-voice-title">Voice conversation isn’t connected</h2>
          <p className="zsp-muted">A microphone permission check happens only after you tap. Spark will not record or send audio from this screen.</p>
          <ZBtn onClick={checkMicrophone} disabled={permission === "checking"}>{permission === "checking" ? "Checking permission…" : permission === "granted" ? "Check permission again" : "Check microphone permission"}</ZBtn>
          {permissionMessage ? <p className={permission === "denied" || permission === "unavailable" ? "zsp-permission-error" : "zsp-permission-status"} role={permission === "denied" || permission === "unavailable" ? "alert" : "status"}>{permissionMessage}</p> : null}
          <ZPreviewBanner>Speech recognition and spoken replies are unavailable. No recording is active.</ZPreviewBanner>
          <div className="zsp-vfoot"><ZBtn kind="sec" onClick={back}>End</ZBtn><ZBtn icon={ZI.edit} onClick={() => (prevId === "SP02" ? back() : replace("SP02", {}))}>Keyboard</ZBtn></div>
        </div>
      </ZPage>
    </div>
  );
}

export function SP04({ back, go, say }) {
  const [te, setTe] = useState(false);
  return (
    <Scr id="SP04" title="Your morning snap" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Photo understanding isn't connected yet. This is a sample snap — no photo is read or stored.</ZPreviewBanner>
      <div className="zsp-snap">[Photo — sunrise over a tulsi plant]<div className="chips"><span>Sunrise</span><span>Tulsi plant</span><span>Calm</span></div></div>
      <div className="zsp-quote">
        <div className="top"><small>YOUR QUOTE</small><div className="lang"><button className={!te ? "on" : ""} onClick={() => setTe(false)}>English</button><button className={te ? "on" : ""} onClick={() => setTe(true)}>తెలుగు</button></div></div>
        <h2>{te ? "“నెమ్మదైన ఉదయాలు బలమైన వేర్లను పెంచుతాయి.”" : "“Slow mornings grow the strongest roots.”"}</h2>
        <p>Spark · from what it sees in your photo</p>
      </div>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Send to someone</ZBtn><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Save to my day</ZBtn></div>
      <ZBtn onClick={() => say("Preview — stickers from Spark aren't connected yet")}>Make a sticker</ZBtn>
      <ZNote kind="lock">Your photo stays on your account; nothing is posted unless you share it.</ZNote>
    </Scr>
  );
}

export function SP05({ back, say }) {
  return (
    <Scr id="SP05" title="Review plan" onBack={back}>
      <ZPreviewBanner>Sample plan — Spark doesn't create plans yet. Nothing will be ordered, sent or paid.</ZPreviewBanner>
      <div className="zk-card" style={{ background: "var(--z-soft)", display: "flex", gap: 12, alignItems: "center" }}>
        <span className="zk-ric" style={{ background: "var(--z-card)" }}>{ZI.heart}</span>
        <div><span className="zsp-kick">LIFE MOMENT</span><b style={{ display: "block", fontSize: 17 }}>Ravi's birthday — tomorrow</b><small className="zsp-muted">Sample moment</small></div>
      </div>
      <ZCard>
        {[["Crochet keychain by Lakshmi", "Shop · delivered tomorrow noon", "₹249"], ["Cake + decor", "Work · tomorrow, 6 pm", "₹600"]].map(([t, s, p]) =>
          <div className="zsp-line" key={t}><span className="t"><b>{t}</b><small>{s}</small></span><em>{p}</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>)}
        <div className="zsp-line" style={{ borderBottom: 0, paddingBottom: 0 }}><span className="t"><b>Midnight wish</b><small>Message to Ravi · 12:00 am</small></span><em>Free</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>
        <p style={{ background: "var(--z-soft)", borderRadius: 14, padding: "12px 14px", fontSize: 14, lineHeight: 1.45, marginTop: 8 }}>"Happy birthday, Ravi! Every stitch of this year should carry a good memory."</p>
      </ZCard>
      <ZCard>
        <div className="zsp-head2"><span className="t" style={{ display: "flex", flexDirection: "column" }}><b>Pay ₹849 with HPay</b><small className="zsp-muted">HPay payments aren't live</small></span><span className="zsp-pill-amt">HPay</span></div>
        <div style={{ marginTop: 10 }}><ZPreview>Preview — payments not live</ZPreview></div>
      </ZCard>
      <b style={{ fontSize: 13.5 }}>Nothing happens until you tap Confirm.</b>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={back}>Change something</ZBtn><ZBtn onClick={() => say("Preview — nothing was ordered, sent or paid")}>Confirm plan</ZBtn></div>
    </Scr>
  );
}

const USES = [
  ["Birthdays from contacts on HOWDI", "Only people already on HOWDI", true], ["What friends choose to share", "Interests they made visible to you", true],
  ["Your purchases", "Orders on HOWDI Shop and Work", true], ["Your searches", "Off — Spark won't learn from them", false],
  ["Location for nearby help", "Area only, never shared", true],
];
export function SP06({ back, ctx, say }) {
  const [on, setOn] = useState(USES.map((u) => u[2]));
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    setBusy(true);
    try {
      const d = await ctx.api("/api/v8/me/export");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" })); a.download = "howdi-my-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    } catch (e) { say(e.message || "Couldn't prepare your data"); } finally { setBusy(false); }
  };
  return (
    <Scr id="SP06" title="What Spark uses" onBack={back}>
      <ZPreviewBanner>Preview — these choices aren't saved yet because Spark doesn't learn from your data yet.</ZPreviewBanner>
      <ZList>
        {USES.map(([t, s], i) => <ZRow key={t} tile={false} title={t} sub={s} right={<ZToggle on={on[i]} label={t} onChange={(v) => setOn((a) => a.map((x, j) => (j === i ? v : x)))} />} />)}
        <ZRow tile={false} title="Photos — only when you snap" sub="Needed to answer a snap" right={<span style={{ display: "inline-flex", gap: 8, alignItems: "center", color: "var(--z-muted)" }}>{ZI.lock}<ZToggle on label="Photos — only when you snap" disabled /></span>} />
      </ZList>
      <ZNote kind="shield"><b>Spark never posts, sends or pays on its own.</b></ZNote>
      <div className="zsp-btnrow"><ZBtn kind="sec" disabled={busy} onClick={download}>{busy ? "Preparing…" : "Download my data"}</ZBtn><ZBtn kind="danger" className="zsp-clear" onClick={() => say("Preview — Spark doesn't store a memory yet, so there is nothing to clear")}>Clear Spark memory</ZBtn></div>
    </Scr>
  );
}

// Zen V2 — Home module: the last Atlas proposals (shared onboarding/system/account, Spark assistants, Shop, Teach, Move). NEW ZEN V2 PROPOSALS composed
// from the Atlas titles; awaiting final visual acceptance. INT001-004 are the welcome screens (plain product copy, no data); SYS003-009 are the
// system-state screens (what a person sees when a request times out, a session ends, access is denied, a page is missing, or HOWDI is updating)
// with honest actions; everything else is a truthful "not available yet" state. Spark makes no provider call; Shop makes no payment; nothing is
// created, booked, paid, published or sent from here. RSP-* entries are responsive variants of screens that already exist and are not rebuilt.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Page, Head } from "../homeShared.jsx";
import { TEACH } from "./learnTeach.jsx";
import { SPARK_ASSISTANTS } from "./sparkAssistants.jsx";
import { RID008 } from "./moveRatings.jsx";
import { SUPACC1 } from "./supportAccess.jsx";
import { BOOKHOS1 } from "./guestBooking.jsx";
import { CNXKNOW1 } from "./connectPrefs.jsx";
import { SHP013, ART006, ART007, ART010, AGR002, AGR003, AGR011 } from "./studio.jsx";

const G = {
  "Start and welcome": [
  ["INT001", "Logo reveal"],
  ["INT002", "Onboarding 1 · One identity"],
  ["INT003", "Onboarding 2 · Discover"],
  ["INT004", "Onboarding 3 · Create, Earn, Learn, Grow"]
],
  "System states": [
  ["SYS003", "Request timed out"],
  ["SYS004", "Session expired"],
  ["SYS005", "Update required"],
  ["SYS006", "Soft update"],
  ["SYS007", "Maintenance"],
  ["SYS008", "Access denied"],
  ["SYS009", "Not found"]
],
  "Account setup": [
  ["GID009", "Username selection"],
  ["GID012", "Location consent"]
],
  "Spark assistants": [
  ["SPK010", "Business assistant"],
  ["SPK011", "Agriculture assistant"],
  ["SPK012", "Career assistant"],
  ["SPK013", "Event planning assistant"],
  ["SPK014", "Media and entertainment assistant"]
],
  "Shop": [
  ["SHP013", "Wishlist"],
  ["SHP014", "Promotions and coupons"],
  ["SHP016", "Customer support"],
  ["ART006", "Bookings and collaborations"],
  ["ART007", "Media library"],
  ["ART010", "Copyright and rights"],
  ["ART011", "Live event promotion"],
  ["FIL005", "Trailer and media"],
  ["FIL007", "Film event listing"],
  ["AGR002", "Farm profile"],
  ["AGR003", "Crop profile"],
  ["AGR011", "Agriculture schemes discovery"]
],
  "Teach": [
  ["TCH004", "Course builder"],
  ["TCH005", "Lesson editor"],
  ["TCH006", "Quiz builder"],
  ["TCH007", "Batch & schedule"],
  ["TCH012", "Doubts inbox"],
  ["TCHWK1", "Learner work"]
],
  "Move": [
  ["RID008", "Ratings"]
],
  "Connect": [
  ["CNXKNOW1", "Collections & feed settings"]
],
  "Hospitality": [
  ["BOOKHOS1", "Book a room or table"]
],
  "Privacy": [
  ["SUPACC1", "Support access"]
]
};
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;

const WHY = {
  "Account setup": "This step isn't available in the app yet. Nothing is saved, and no location or username is collected here.",
  "Spark assistants": "This assistant isn't switched on. Spark makes no calls to any paid provider from here, and nothing you type is sent.",
  Shop: "This isn't available in the app yet. Nothing is listed, sold, booked or paid, and no money moves in HOWDI.",
  Teach: "Teaching tools of this kind aren't available in the app yet. No course, lesson, quiz or batch is created, and nothing is published to learners.",
  Move: "Ratings aren't available for trips yet. Nothing is submitted, and no rating changes anyone's standing.",
};
const pend = (id, title, grp) => function P({ back }) {
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} /><ZNote kind="info" icon={ZI.alert}><span>{WHY[grp]}</span></ZNote><Foot /></Page>;
};

const WELCOME = {
  INT001: ["HOWDI", "One app for the things you do every day."],
  INT002: ["One identity", "One HOWDI account for shopping, learning, work, rides and more. Your details stay yours."],
  INT003: ["Discover", "Find shops, workers, courses and rides near you, in one place."],
  INT004: ["Create, Earn, Learn, Grow", "Share what you make, earn from what you know, and keep learning."],
};
const wel = (id, title) => function W({ back, go, ctx }) {
  const [h, p] = WELCOME[id]; const next = { INT001: "INT002", INT002: "INT003", INT003: "INT004" }[id];
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <ZCard><div className="zk-rt" style={{ gap: 8 }}><h2 style={{ margin: 0 }}>{h}</h2><p style={{ margin: 0 }}>{p}</p></div></ZCard>
    {next ? <ZBtn onClick={() => go(next)}>Next</ZBtn> : <ZBtn onClick={() => (ctx.user ? back() : ctx.requireLogin())}>{ctx.user ? "Done" : "Sign in or join"}</ZBtn>}<Foot /></Page>;
};

const STATE = {
  SYS003: ["This is taking too long", "The request timed out. Your connection may be slow. Nothing was lost.", "Try again"],
  SYS004: ["Your session ended", "For your safety you were signed out. Sign in again to continue where you were.", "Sign in"],
  SYS005: ["Update required", "This version of HOWDI is too old to continue. Update the app to keep using it.", "Back"],
  SYS006: ["An update is available", "A newer version of HOWDI is ready. You can keep using this one for now.", "Back"],
  SYS007: ["HOWDI is being updated", "We are doing maintenance. Please come back in a little while. Your information is safe.", "Back"],
  SYS008: ["You can't open this", "Your account doesn't have access to this. If you think it should, contact support.", "Back"],
  SYS009: ["We can't find that", "This page may have moved or no longer exists.", "Back"],
};
const sys = (id, title) => function S({ back, ctx }) {
  const [h, p, a] = STATE[id];
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <div className="zh-center"><div className="zh-ico-c">{ZI.alert}</div><h2>{h}</h2><p>{p}</p>
      <ZBtn full={false} onClick={() => (id === "SYS004" ? ctx.requireLogin() : back())}>{a}</ZBtn></div>
    <p style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>This screen shows how this situation will look; it isn't triggered by a live problem.</p><Foot /></Page>;
};

export const SCREENS = {};
for (const [grp, list] of Object.entries(G)) for (const [id, t] of list) SCREENS[id] = id.startsWith("INT") ? wel(id, t) : id.startsWith("SYS") ? sys(id, t) : pend(id, t, grp);

Object.assign(SCREENS, TEACH, SPARK_ASSISTANTS, { RID008, SUPACC1, BOOKHOS1, CNXKNOW1, SHP013, ART006, ART007, ART010, AGR002, AGR003, AGR011 }); // SPK010–014: test-mode assistants on the Spark gateway (mock provider only)
//  // TCH004–007 and TCH012 are live (backend/learn-teach-v8.cjs); the rest of Teach stays a truthful "not available" state

export function CNX01({ back, go }) {
  return <Page id="CNX01" bare><Head title="More screens" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    <ZNote kind="info"><span>New Zen V2 proposals, awaiting final visual acceptance. Welcome and system-state screens are previews of how they look; the rest say plainly that they aren't available yet.</span></ZNote>
    {Object.entries(G).map(([grp, list]) => <ZSection key={grp} title={grp}><ZList>{list.map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} chev onClick={() => go(id)} />)}</ZList></ZSection>)}
  </Page>;
}
SCREENS.CNX01 = CNX01;

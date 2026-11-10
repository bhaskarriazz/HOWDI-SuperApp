// Q-012-A2 browser harness. An in-memory stand-in for the Organisation Website Studio routes that mirrors the Codex contract
// (0194dcd): { space, item } / { space, rows } envelopes, 409 DRAFT_CONFLICT, 409 LIMIT, idempotent create, append-only versions.
// It is a test double only: nothing is sent to a real server and nothing is stored in the browser.
import { createRoot } from "react-dom/client";
import { useMemo, useRef, useState } from "react";
import "../../../src/v8/zen/zen-kit.css";
import { WEB003, WEB008 } from "../../../src/v8/zen/site-studio/SiteStudio.jsx";
import { HUB_SCREENS } from "../../../src/v8/zen/site-studio/SiteStudioHub.jsx";
import { THEME_SCREENS } from "../../../src/v8/zen/site-studio/SiteStudioTheme.jsx";
import { DESKTOP_SCREENS } from "../../../src/v8/zen/site-studio/SiteStudioDesktop.jsx";
import { EXT_SCREENS } from "../../../src/v8/zen/site-studio/SparkExtensions.jsx";
import { WEB_REST_SCREENS } from "../../../src/v8/zen/site-studio/WebRemaining.jsx";
import { WORK } from "../../../src/v8/zen/home/extra/orgWork.jsx";
const ALL_SCREENS = { ...HUB_SCREENS, ...THEME_SCREENS, ...DESKTOP_SCREENS, ...EXT_SCREENS, ...WEB_REST_SCREENS, ...WORK };
import { FREE_TEMPLATE_CATALOG } from "../../../src/v8/zen/site-studio/studio-model.mjs";

const HEADINGS = { hero: "Welcome", text: "About us", gallery: "Gallery", productGrid: "Explore products", faq: "Frequently asked questions", contact: "Contact", footer: "More information" };
const MEMBER_SPACES = { 101: ["S-A"], 202: ["S-B"], 303: ["S-A"], 404: ["S-A"] };
// Website capabilities per test account (web.view / web.edit), used by the theme-submission double only. 303 can view, 404 holds neither.
const WEB_CAPS = { 101: ["web.view", "web.edit"], 202: ["web.view", "web.edit"], 303: ["web.view"], 404: [] };
const TEMPLATES = FREE_TEMPLATE_CATALOG.map((t) => ({ template_id: t.id, name: t.name, category: t.category, kind: "business", layout: [...t.layout], price_paise: 0, licence: "HOWDI-STARTER-DRAFT" }));
const db = { seq: 0, drafts: {}, keys: {}, versions: {} };
window.__studioDb = db;
const valid = (t) => typeof t === "string" && t.length >= 1 && t.length <= 80 && !/[<>\u0000-\u001f\u007f]/.test(t);
const fail = (status, code, message) => Object.assign(new Error(message), { status, code, body: { error: message, code } });
const view = (d) => ({ code: d.code, status: "draft", revision: d.revision, draft: d.draft });
const summary = (d) => ({ code: d.code, title: d.draft.title, template_id: d.template, theme: d.draft.theme, revision: d.revision, updated_at: d.updated_at });
const starter = (template, title) => ({ schemaVersion: 1, templateId: template.template_id, title, theme: "zen-blue-light",
  sections: template.layout.map((type, i) => ({ id: `sec-${i + 1}`, type, heading: HEADINGS[type], visible: true })), nextSectionId: template.layout.length + 1 });

// ---- Theme submissions double (Codex 9d60474): caller-owned, tenant-scoped, append-only; text metadata only. Written from the backend source,
// independently of themeSubmissionApi.mjs. window.__themes lets a runner switch the routes off (not integrated), fail or delay the next call.
const themes = { rows: [], withdrawals: [], posts: [], seq: 0, off: false, failNext: null, dropAfterSend: false, delayList: 0 };
window.__themes = themes;
const THEME_CATS = ["CREATOR", "RETAIL", "SERVICES", "EDUCATION", "STARTUP", "FARM", "HOSPITALITY", "COMMUNITY"];
const sText = (v, max) => { if (typeof v !== "string") throw fail(400, "INVALID_DRAFT", "Check text."); const c = v.normalize("NFC").trim(); if (!c || c.length > max || /[\u0000-\u001f\u007f<>]/u.test(c)) throw fail(400, "INVALID_DRAFT", "Check text."); return c; };
function themePayload(b) {
  const allowed = ["name", "category", "summary", "licenseBasis", "rightsHolder", "rightsDeclaration", "sourceReference", "requestKey", "code"];
  const extra = Object.keys(b).filter((k) => !allowed.includes(k)); if (extra.length) { themes.unsupported = extra; throw fail(400, "INVALID_INPUT", "The submission contains unsupported fields."); }
  const name = sText(b.name, 80);
  if (!THEME_CATS.includes(b.category)) throw fail(400, "INVALID_INPUT", "Choose a theme category.");
  const summary = sText(b.summary, 1000); if (summary.length < 20) throw fail(400, "INVALID_INPUT", "Add a short description of the theme.");
  if (!["original", "licensed"].includes(b.licenseBasis)) throw fail(400, "INVALID_INPUT", "Choose an ownership or licence declaration.");
  if (b.rightsDeclaration !== true) throw fail(400, "RIGHTS_DECLARATION_REQUIRED", "Confirm that you have the rights to submit these design materials.");
  const rightsHolder = b.rightsHolder == null || b.rightsHolder === "" ? "" : sText(b.rightsHolder, 120);
  const sourceReference = b.sourceReference == null || b.sourceReference === "" ? "" : sText(b.sourceReference, 300);
  if (b.licenseBasis === "licensed" && (!rightsHolder || !sourceReference)) throw fail(400, "RIGHTS_DETAILS_REQUIRED", "A licensed submission needs a rights holder and source reference.");
  if (sourceReference) { let u; try { u = new URL(sourceReference); } catch { throw fail(400, "INVALID_INPUT", "Use a valid HTTPS source reference."); } if (u.protocol !== "https:" || u.username || u.password || !u.hostname || u.hostname === "localhost") throw fail(400, "INVALID_INPUT", "Use a valid HTTPS source reference."); }
  if (b.requestKey == null || b.requestKey === "") throw fail(400, "IDEMPOTENCY_KEY_REQUIRED", "A save request key is required.");
  if (typeof b.requestKey !== "string" || !/^[A-Za-z0-9._:-]{8,80}$/.test(b.requestKey)) throw fail(400, "INVALID_IDEMPOTENCY_KEY", "Check the save request key.");
  const payload = { name, category: b.category, summary, licenseBasis: b.licenseBasis, rightsHolder, sourceReference };
  return { payload, hash: JSON.stringify(payload), requestKey: b.requestKey };
}
const themeCode = () => { themes.seq += 1; return "THM-" + themes.seq.toString(16).toUpperCase().padStart(20, "0"); };
const themeDto = (r) => ({ code: r.code, series: r.series, revision: r.revision, name: r.name, category: r.category, summary: r.summary,
  rights: { basis: r.licenseBasis, holder: r.rightsHolder || null, source_reference: r.sourceReference || null, declared_by_submitter: true, verified_by_howdi: false },
  review_state: "pending_review", price_paise: 0, payment: "not_available", withdrawn: themes.withdrawals.some((w) => w.space === r.space && w.series === r.series), created_at: r.created_at });
async function themeRoutes({ method, p, url, body, space, user }) {
  if (themes.off) throw fail(404, undefined, "Not found");
  if (themes.failNext) { const f = themes.failNext; themes.failNext = null; throw fail(f.status, f.code, f.message || "failed"); }
  const caps = WEB_CAPS[user.id] || []; const need = (c) => { if (!caps.includes(c)) throw fail(403, "NOT_ALLOWED", "Your role cannot do this."); };
  const mineRows = () => themes.rows.filter((r) => r.space === space && r.user === user.id);
  const code = (v) => { const c = String(v || "").trim().toUpperCase(); if (!/^THM-[A-F0-9]{20}$/.test(c)) throw fail(400, "INVALID_INPUT", "Check the theme submission code."); return c; };
  if (method === "GET" && p.endsWith("/theme-submissions")) { need("web.view"); if (themes.delayList) { const ms = themes.delayList; themes.delayList = 0; await new Promise((r) => setTimeout(r, ms)); } return { space, rows: mineRows().slice().reverse().map(themeDto) }; }
  if (method === "GET" && p.endsWith("/theme-submission/versions")) { need("web.view"); const c = code(url.searchParams.get("code")); const parent = mineRows().find((r) => r.code === c); if (!parent) throw fail(404, "NOT_FOUND", "That theme submission was not found."); return { space, rows: mineRows().filter((r) => r.series === parent.series).sort((a, b) => b.revision - a.revision).map(themeDto) }; }
  if (method !== "POST") throw fail(404, "NOT_FOUND", "Not found");
  themes.posts.push({ path: p, body: JSON.parse(JSON.stringify(body)), user: user.id, space });
  const done = (out) => { if (themes.dropAfterSend) { themes.dropAfterSend = false; throw Object.assign(new Error("connection dropped"), { sent: true }); } return out; };
  if (p.endsWith("/theme-submissions")) {
    need("web.edit"); const { payload, hash, requestKey } = themePayload(body);
    const same = themes.rows.find((r) => r.space === space && r.user === user.id && r.requestKey === requestKey);
    if (same) { if (same.hash !== hash) throw fail(409, "IDEMPOTENCY_KEY_REUSED", "Use a new request key for changed submission details."); return { space, item: { submission: themeDto(same), idempotent: true } }; }
    const c = themeCode(); const row = { ...payload, code: c, series: c, revision: 1, space, user: user.id, requestKey, hash, created_at: new Date().toISOString() }; themes.rows.push(row);
    return done({ space, item: { submission: themeDto(row), idempotent: false } });
  }
  if (p.endsWith("/theme-submissions/revise")) {
    need("web.edit"); const { payload, hash, requestKey } = themePayload(body); const c = code(body.code);
    const parent = mineRows().find((r) => r.code === c); if (!parent) throw fail(404, "NOT_FOUND", "That theme submission was not found.");
    const old = themes.rows.find((r) => r.space === space && r.user === user.id && r.requestKey === requestKey);
    if (old) { if (old.hash !== hash || old.series !== parent.series) throw fail(409, "IDEMPOTENCY_KEY_REUSED", "Use a new request key for changed submission details."); return { space, item: { submission: themeDto(old), idempotent: true } }; }
    const latest = themes.rows.filter((r) => r.space === space && r.series === parent.series).sort((a, b) => b.revision - a.revision)[0];
    if (latest.code !== parent.code) throw fail(409, "REVISION_CONFLICT", "Start the revision from the latest submission.");
    if (themes.withdrawals.some((w) => w.space === space && w.series === parent.series)) throw fail(409, "SUBMISSION_WITHDRAWN", "A withdrawn submission cannot be revised.");
    const row = { ...payload, code: themeCode(), series: parent.series, revision: latest.revision + 1, space, user: user.id, requestKey, hash, created_at: new Date().toISOString() }; themes.rows.push(row);
    return done({ space, item: { submission: themeDto(row), idempotent: false } });
  }
  if (p.endsWith("/theme-submissions/withdraw")) {
    need("web.edit"); const c = code(body.code); const row = mineRows().find((r) => r.code === c); if (!row) throw fail(404, "NOT_FOUND", "That theme submission was not found.");
    if (themes.withdrawals.some((w) => w.space === space && w.series === row.series)) throw fail(409, "ALREADY_WITHDRAWN", "This theme submission has already been withdrawn.");
    themes.withdrawals.push({ space, series: row.series, code: c, user: user.id }); return { space, item: { code: c, status: "withdrawn" } };
  }
  throw fail(404, "NOT_FOUND", "Not found");
}

function serverApi(getUser) {
  return async (path, opts = {}) => {
    window.__apiCalls = (window.__apiCalls || 0) + 1;
    const user = getUser();
    if (!user) throw fail(401, "AUTH_REQUIRED", "Sign in");
    const method = String(opts.method || "GET").toUpperCase();
    const space = opts.headers && opts.headers["X-HOWDI-Space"];
    const url = new URL(path, "http://h"); const p = url.pathname; const body = opts.body || {};
    const mine = MEMBER_SPACES[user.id] || [];
    if (p === "/api/v8/org/spaces") return { spaces: mine.map((code) => ({ code, name: `Organisation ${code}` })) };
    if (p === "/api/v8/org/branches") { if (!mine.includes(space)) throw fail(403, "NOT_ALLOWED", "Your role cannot do this."); return { space, branches: [{ code: "MAIN", name: "Main shop", status: "active" }] }; }
    if (!p.startsWith("/api/v8/org/web/studio/")) throw fail(404, "NOT_FOUND", "Not found");
    if (p.includes("/studio/theme-submission")) { if (!mine.includes(space)) throw fail(403, "NOT_A_MEMBER", "You are not a member of this Space."); return themeRoutes({ method, p, url, body, space, user }); }
    if (!mine.includes(space)) throw fail(403, "NOT_ALLOWED", "Your role cannot do this.");
    const own = (code) => { const d = db.drafts[code]; return d && d.space === space ? d : null; };
    const get = (code) => { const d = own(String(code || "")); if (!d) throw fail(404, "NOT_FOUND", "There is no site with that code."); return d; };
    // Q-012-A7: the catalogue and draft list need web.view (studioCatalogue / listStudioDrafts). window.__store lets a runner fail, delay or
    // switch off the catalogue, fail the draft list, or change what the server offers.
    const store = window.__store || (window.__store = { off: false, failNext: null, delay: 0, draftsFail: false, themes: null });
    if (method === "GET" && (p.endsWith("/catalogue") || p.endsWith("/drafts")) && !(WEB_CAPS[user.id] || []).includes("web.view")) throw fail(403, "NOT_ALLOWED", "Your role cannot do this.");
    if (method === "GET" && p.endsWith("/catalogue")) {
      if (store.off) throw fail(404, undefined, "Not found");
      if (store.failNext) { const f = store.failNext; store.failNext = null; throw fail(f.status, f.code, f.message || "failed"); }
      if (store.delay) { const ms = store.delay; store.delay = 0; await new Promise((r) => setTimeout(r, ms)); }
      const themes = store.themes || (space === "S-B" ? ["zen-blue-light", "zen-green-2027"] : ["zen-blue-light", "zen-blue-dark"]);
      return { space, item: { templates: TEMPLATES, themes, premium: "not_available", publishing: "not_available" } };
    }
    if (method === "GET" && p.endsWith("/drafts") && store.draftsFail) throw fail(503, "UNAVAILABLE", "unavailable");
    if (method === "GET" && p.endsWith("/drafts")) return { space, rows: Object.values(db.drafts).filter((d) => d.space === space).map(summary) };
    if (method === "GET" && p.endsWith("/draft")) return { space, item: view(get(url.searchParams.get("code"))) };
    if (method === "GET" && p.endsWith("/versions")) { const d = get(url.searchParams.get("code")); return { space, rows: (db.versions[d.code] || []).slice().reverse().map(({ number, note, created_at }) => ({ number, note, created_at })) }; }
    if (method === "POST" && p.endsWith("/studio/drafts")) {
      const key = `${space}|${body.requestKey}`;
      if (db.keys[key]) return { space, item: view(db.drafts[db.keys[key]]) };
      const template = TEMPLATES.find((t) => t.template_id === body.templateId);
      if (!template) throw fail(404, "TEMPLATE_NOT_FOUND", "That starter template is not available.");
      const title = body.title === undefined ? template.name : body.title;
      if (!valid(title)) throw fail(400, "INVALID_DRAFT", "Check title.");
      if (Object.values(db.drafts).filter((d) => d.space === space).length >= 5) throw fail(409, "LIMIT", "An organisation can hold 5 site drafts.");
      db.seq += 1; const code = `S${db.seq}`;
      db.drafts[code] = { code, space, template: template.template_id, revision: 1, updated_at: new Date().toISOString(), draft: starter(template, title) };
      db.keys[key] = code; db.versions[code] = [];
      return { space, item: view(db.drafts[code]) };
    }
    if (method === "POST" && p.endsWith("/drafts/save")) {
      const d = get(body.code);
      if (body.expectedRevision !== d.revision) throw fail(409, "DRAFT_CONFLICT", "This draft changed elsewhere. Reload before saving.");
      if (!body.draft || !valid(body.draft.title) || body.draft.sections.some((s) => !valid(s.heading))) throw fail(400, "INVALID_DRAFT", "Check title.");
      d.draft = { ...body.draft }; d.revision += 1; d.updated_at = new Date().toISOString();
      return { space, item: view(d) };
    }
    if (method === "POST" && p.endsWith("/studio/versions")) {
      const d = get(body.code); const number = (db.versions[d.code] || []).length + 1;
      db.versions[d.code].push({ number, note: body.note || "Studio draft checkpoint", created_at: new Date().toISOString(), draft: JSON.parse(JSON.stringify(d.draft)) });
      return { space, item: { code: d.code, number, note: body.note || "Studio draft checkpoint" } };
    }
    if (method === "POST" && p.endsWith("/versions/restore")) {
      const d = get(body.code);
      if (body.expectedRevision !== d.revision) throw fail(409, "DRAFT_CONFLICT", "This draft changed elsewhere. Reload before restoring.");
      const v = (db.versions[d.code] || []).find((x) => x.number === body.number);
      if (!v) throw fail(404, "VERSION_NOT_FOUND", "There is no Studio version with that number.");
      const backup = (db.versions[d.code].length) + 1;
      db.versions[d.code].push({ number: backup, note: `Before restoring Studio version ${body.number}`, created_at: new Date().toISOString(), draft: JSON.parse(JSON.stringify(d.draft)) });
      d.draft = JSON.parse(JSON.stringify(v.draft)); d.revision += 1;
      return { space, item: { code: d.code, restored: body.number, backup_version: backup, revision: d.revision, draft: d.draft } };
    }
    throw fail(404, "NOT_FOUND", "Not found");
  };
}

function App() {
  const [user, setUser] = useState({ id: 101 });
  const userRef = useRef(user); userRef.current = user;
  const api = useMemo(() => serverApi(() => userRef.current), []);
  const [nav, setNav] = useState({ id: "WEB003", params: {} });
  const ctx = { user, api, requireLogin: () => {} };
  const go = (id, params = {}) => setNav({ id, params });
  window.__go = go;
  const back = () => setNav({ id: "WEB003", params: {} });
  const elsewhere = () => {
    const d = Object.values(db.drafts).find((x) => x.space === "S-A");
    if (!d) return;
    d.revision += 1; d.draft = { ...d.draft, title: "Changed elsewhere" };
  };
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: 8, position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 10000, background: "#fff" }}>
        <button id="to-a" onClick={() => setUser({ id: 101 })}>Account A</button>
        <button id="to-b" onClick={() => setUser({ id: 202 })}>Account B</button>
        <button id="to-c" onClick={() => setUser({ id: 303 })}>Account C (view only)</button>
        <button id="to-d" onClick={() => setUser({ id: 404 })}>Account D (no website role)</button>
        <button id="out" onClick={() => setUser(null)}>Sign out</button>
        <button id="goto-gallery" onClick={() => go("WEB003", {})}>Gallery</button>
        <button id="elsewhere" onClick={elsewhere}>Edit elsewhere</button>
        <button id="goto-web001" onClick={() => go("WEB001", {})}>My website</button>
        <button id="goto-web002" onClick={() => go("WEB002", {})}>Start a website</button>
      </div>
      <div className="zk" data-testid="studio" style={{ paddingBottom: 140 }}>
        {nav.id === "WEB003" ? <WEB003 back={back} go={go} params={nav.params} ctx={ctx} />
          : nav.id === "WEB008" ? <WEB008 back={back} go={go} params={nav.params} ctx={ctx} />
          : (() => { const H = ALL_SCREENS[nav.id]; return H ? <H back={back} go={go} params={nav.params} ctx={ctx} /> : null; })()}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);

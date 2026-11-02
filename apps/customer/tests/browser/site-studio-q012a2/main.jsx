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
const MEMBER_SPACES = { 101: ["S-A"], 202: ["S-B"] };
const TEMPLATES = FREE_TEMPLATE_CATALOG.map((t) => ({ template_id: t.id, name: t.name, category: t.category, kind: "business", layout: [...t.layout], price_paise: 0, licence: "HOWDI-STARTER-DRAFT" }));
const db = { seq: 0, drafts: {}, keys: {}, versions: {} };
window.__studioDb = db;
const valid = (t) => typeof t === "string" && t.length >= 1 && t.length <= 80 && !/[<>\u0000-\u001f\u007f]/.test(t);
const fail = (status, code, message) => Object.assign(new Error(message), { status, code, body: { error: message, code } });
const view = (d) => ({ code: d.code, status: "draft", revision: d.revision, draft: d.draft });
const summary = (d) => ({ code: d.code, title: d.draft.title, template_id: d.template, theme: d.draft.theme, revision: d.revision, updated_at: d.updated_at });
const starter = (template, title) => ({ schemaVersion: 1, templateId: template.template_id, title, theme: "zen-blue-light",
  sections: template.layout.map((type, i) => ({ id: `sec-${i + 1}`, type, heading: HEADINGS[type], visible: true })), nextSectionId: template.layout.length + 1 });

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
    if (!mine.includes(space)) throw fail(403, "NOT_ALLOWED", "Your role cannot do this.");
    const own = (code) => { const d = db.drafts[code]; return d && d.space === space ? d : null; };
    const get = (code) => { const d = own(String(code || "")); if (!d) throw fail(404, "NOT_FOUND", "There is no site with that code."); return d; };
    if (method === "GET" && p.endsWith("/catalogue")) return { space, item: { templates: TEMPLATES, themes: ["zen-blue-light", "zen-blue-dark"], premium: "not_available", publishing: "not_available" } };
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

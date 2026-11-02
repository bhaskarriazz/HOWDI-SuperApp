# Q-012A shared-file review packet (for Claude Main)

Branch `claude/q012a-site-studio`. Review only. No integration, merge or deployment is requested or authorised.

## 1. `org.jsx` — account-switch correction, commit `4c30036`

Why: the organisation list and the chosen organisation code were kept across account switches, so one account could send another account's organisation code (found by the CRM check: account 303 sent S-B). Verified by the cross-account check in `business-os-q012a/run.mjs` (fails before, passes after).

Scope of change: the `useSpace` hook only. No other export, no markup, no route.

```diff
@@ -44,16 +44,22 @@ export function useGet(path, space, deps) {
 // Which organisation: the one chosen on G24 (device-local), else the only one, else a picker.
 function useSpace(ctx, params) {
   const user = signedIn(ctx);
-  const [sp, setSp] = useState({ status: user ? "loading" : "idle", spaces: [] });
+  // The organisation list and the chosen code belong to one account. Switching accounts drops both until the new account's list arrives,
+  // so a previous account's organisation code is never sent with the new account's requests.
+  const userKey = user && ctx.user && ctx.user.id != null ? String(ctx.user.id) : null;
+  const [sp, setSp] = useState({ userKey: null, status: user ? "loading" : "idle", spaces: [] });
   const [code, setCode] = useState(params?.space || null);
   useEffect(() => {
-    if (!user) return undefined; let live = true;
-    ctx.api("/api/v8/org/spaces").then((d) => { if (!live) return; const spaces = Array.isArray(d?.spaces) ? d.spaces : []; setSp({ status: "ready", spaces }); setCode((c) => c || (() => { const g = lsGet("howdi.zen.space", "personal"); const pick = g && g !== "personal" && spaces.some((s) => s.code === g.code) ? g.code : spaces.length === 1 ? spaces[0].code : null; return pick; })()); },
-      (e) => live && setSp({ status: e?.status === 404 || e?.status === 501 || e?.status === 503 ? "none" : "error", spaces: [] }));
+    if (!user) { setSp({ userKey: null, status: "idle", spaces: [] }); setCode(null); return undefined; }
+    let live = true;
+    setSp({ userKey, status: "loading", spaces: [] }); setCode(params?.space || null);
+    ctx.api("/api/v8/org/spaces").then((d) => { if (!live) return; const spaces = Array.isArray(d?.spaces) ? d.spaces : []; setSp({ userKey, status: "ready", spaces }); setCode((c) => (c && spaces.some((s) => s.code === c) ? c : (() => { const g = lsGet("howdi.zen.space", "personal"); const pick = g && g !== "personal" && spaces.some((s) => s.code === g.code) ? g.code : spaces.length === 1 ? spaces[0].code : null; return pick; })())); },
+      (e) => live && setSp({ userKey, status: e?.status === 404 || e?.status === 501 || e?.status === 503 ? "none" : "error", spaces: [] }));
     return () => { live = false; };
-  }, [ctx, user]);
-  const space = sp.spaces.find((s) => s.code === code) || null;
-  return { user, sp, space, code, setCode };
+  }, [ctx, user, userKey]); // eslint-disable-line react-hooks/exhaustive-deps
+  const current = sp.userKey === userKey ? sp : { status: user ? "loading" : "idle", spaces: [] };
+  const space = current.spaces.find((s) => s.code === code) || null;
+  return { user, sp: current, space, code, setCode };
 }
 
 export function Frame({ id, title, ctx, params, back, children }) {
```

## 2. `orgWork.jsx` — STR-001 Branches, commit `e5d7f62`

Why: STR-001 reuses the existing Branches body and branch contract (same as ORG-006). Adds one frame entry and one LIVE id. No change to the Branches body.

```diff
@@ -11,7 +11,7 @@ import { useState } from "react";
 import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
 import { Frame, Read, useGet, send, say, human, when } from "./org.jsx";
 
-export const LIVE = new Set(["ORG006", "OAD003", "ORG007", "HRM009", "HRM011", "EMP002", "EMP003", "EMP004", "EMP005"]);
+export const LIVE = new Set(["ORG006", "OAD003", "STR001", "ORG007", "HRM009", "HRM011", "EMP002", "EMP003", "EMP004", "EMP005"]);
 const day = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; };
 const time = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : ""; };
 
@@ -92,7 +92,7 @@ function Status({ space, ctx }) {
 }
 
 export const WORK = {
-  ORG006: frame("ORG006", "Branch setup", Branches), OAD003: frame("OAD003", "Branch manager", Branches), ORG007: frame("ORG007", "Department setup", Departments),
+  ORG006: frame("ORG006", "Branch setup", Branches), OAD003: frame("OAD003", "Branch manager", Branches), STR001: frame("STR001", "Branches", Branches), ORG007: frame("ORG007", "Department setup", Departments),
   HRM009: frame("HRM009", "Employee directory", Employees), HRM011: frame("HRM011", "Attendance and leave", Review),
   EMP002: frame("EMP002", "Punch in / out", Punch), EMP003: frame("EMP003", "My attendance", MyAttendance), EMP004: frame("EMP004", "Apply leave", Apply), EMP005: frame("EMP005", "Leave status", Status),
 };
```

## 3. Not changed by Q-012A (confirmed)

`App.jsx`, `ZenHost.jsx`, `ZenKit.jsx`, `howdi-shell-v2.css`, global routes, Q-012E Help/Trust files.

## 4. Evidence (contract double only)

CRM `run.mjs` 52/52; Store/POS `run-store-pos.mjs` 41/41; Studio runners 47/47, 24/24, 25/25; unit 35/35. No PostgreSQL, RLS or authenticated HTTP evidence.

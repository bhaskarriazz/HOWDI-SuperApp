# HOWDI Q-006 — Product Studio Follow-up Observations & Technical Debt Log

**Queue:** Q-006 / Q-006-E1-R4  
**Date:** 02 November 2026  
**Status:** RECORDED — POST-ACCEPTANCE ADVISORIES ONLY  
**Accepted Checkpoint:** `496941f8086d69ebe802adabee2845d048cbec94` (Parent: `5a552bec49dfcb869c15e0d42bf9b242be8f3222`)  
**Scope Boundary:** All items below are non-blocking follow-up observations. Candidate commit `496941f` remains frozen and unamended.

---

## 1. Existing React Render-Phase Warning

### Diagnostic Finding
During browser test execution of **PS-VIS-03 Visual Storefront Customizer**, the browser console captures the following React diagnostic notice:
```text
Cannot update a component (`ProductStudioRoot`) while rendering a different component (`StudioStoreCustomizer`). 
To locate the bad setState() call inside `StudioStoreCustomizer`, follow the stack trace as described in https://react.dev/link/setstate-in-render
```

### Root Cause
In `apps/customer/src/v8/studio/StudioStoreCustomizer.jsx`, parent toast dispatch callbacks (`onShowToast`) are invoked inside state updater closures:
```javascript
const toggleSection = (idx) => {
  setSections((prev) => {
    const next = [...prev];
    next[idx] = { ...next[idx], on: !next[idx].on };
    const statusText = next[idx].on ? 'VISIBLE' : 'HIDDEN';
    onShowToast && onShowToast({ ... }); // <-- Triggers parent state update during child state reduction
    return next;
  });
};
```
Similarly, in `moveSection`, `onShowToast` is called directly within the `setSections` callback. In React concurrent and batching lifecycles, invoking a parent state setter (`ProductStudioRoot.setToast`) inside another component's state reducer triggers this render-phase update warning.

### Resolution Recommendation (Post-Q-006)
Decouple side-effect notifications from the state updater function by moving `onShowToast` calls outside the `setSections` callback:
```javascript
const toggleSection = (idx) => {
  const current = sections[idx];
  const nextOn = !current.on;
  setSections(prev => prev.map((s, i) => i === idx ? { ...s, on: nextOn } : s));
  onShowToast && onShowToast({
    title: 'Section Toggled',
    desc: `${current.name} is now ${nextOn ? 'VISIBLE' : 'HIDDEN'} in local AST canvas.`
  });
};
```

---

## 2. Large Production Chunk Warning

### Diagnostic Finding
When executing the production build (`npm run build` in `apps/customer`), Vite outputs the following bundle warning:
```text
dist/assets/main-C00PxGEd.css         1,327.81 kB │ gzip: 216.04 kB
dist/assets/main-B8n7Pma2.js          1,726.45 kB │ gzip: 394.82 kB
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rolldownOptions.output.codeSplitting to improve chunking
```

### Root Cause
The customer application's root entrypoint imports extensive V8 customer, shop, work, and connect modules directly, resulting in a single monolithic bundle chunk exceeding 1.7 MB uncompressed (394 kB gzip).

### Resolution Recommendation (Post-Q-006)
When Product Studio is eventually authorized for integration under Q-007, it should be mounted using React dynamic lazy loading (`React.lazy(() => import('./v8/studio/index.jsx'))`) and Vite code-splitting chunks (`vendor-react`, `vendor-ui`, `studio-bundle`) to prevent inflating initial customer bundle landing payloads.

---

## 3. Two High-Severity Dependency Advisories

### Diagnostic Finding
An audit of workspace and runtime dependencies reveals two high-severity advisories:

1. **`source-map-js` (Versions 1.0.0 – 1.2.1)**
   - **Advisory ID:** [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)
   - **Severity:** High
   - **Impact:** Event-loop denial of service (DoS) vulnerability through maliciously indexed source-map section offsets during compilation/source mapping.
   - **Remediation:** Update `source-map-js` via package lock refresh.

2. **`vite` (Versions 8.2.0 – 8.2.2)**
   - **Advisories:** [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw)
   - **Severity:** High
   - **Impact:** Dev-server editor CLI command execution flaw on Windows, cross-origin script execution via custom dev-server middleware, and file existence check bypasses.
   - **Remediation:** Bump Vite to patched upstream version in `apps/customer/package.json` in a coordinated dependency upgrade pass.

---

## 4. Non-Blocking Whitespace & Line-Ending Normalization

### Diagnostic Finding
During git staging in Windows environments, Git emitted warnings regarding line ending conversions:
```text
warning: in the working copy of 'apps/customer/src/v8/studio/studio.css', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'apps/customer/tests/product-studio-react.browser.mjs', LF will be replaced by CRLF the next time Git touches it
```

### Root Cause
Repository files have mixed line endings (LF in UNIX/CI environments, CRLF when edited or checked out in Windows default configurations).

### Resolution Recommendation (Post-Q-006)
Establish an explicit `.gitattributes` configuration rule:
```gitattributes
*.js text eol=lf
*.jsx text eol=lf
*.css text eol=lf
*.mjs text eol=lf
*.json text eol=lf
*.md text eol=lf
```
This ensures uniform LF preservation across all collaborator workstations without generating spurious line-ending diffs.

---

## 5. Dark-Mode Visual Approval Limitations & Token-Mapping Observations

### Diagnostic Finding
While the Product Studio presentation layer includes functional dark mode support (`.studio-container.dark`) and automated theme-switch tests pass cleanly in the browser runner, the following design authority constraints exist:

1. **Light-Mode Authority Only in Visual Baseline:**
   - The recovered founder-approved proof baseline (`HOWDI-PS-VISUAL-GALLERY-V1.1.html`) specifies explicit visual designs, palettes, and compositions for light mode.
   - Formal founder visual proof assets for dark mode (PS-VIS-01 through PS-VIS-12 in dark theme) have not yet been signed off or cataloged in the HOWDI Spark Master Tracker (Visual Approval Ledger).
2. **Token-Mapping Fallbacks:**
   - In `apps/customer/src/v8/studio/studio.css`, certain dark-mode classes utilize synthetic CSS variable fallbacks (`#1c1917`, `#451a03`, `#172554`, `#44403c`) rather than global semantic tokens defined in the master Zen theme palette.
   - When dark mode proof visuals are formally designed and approved by the founder, these rules should be harmonized with the golden Zen design token ledger.

---

## Governance Summary

| Item | Priority | Blocking for Q-006? | Target Milestone |
| :--- | :---: | :---: | :---: |
| React Render-Phase Warning | P3 | No | Pre-Q-007 Router Mount |
| Large Production Chunk Warning | P3 | No | Q-007 Bundle Optimization |
| Dependency Advisories (`source-map-js`, `vite`) | P2 | No | Coordinated Security Patching |
| Whitespace / Line Ending (.gitattributes) | P4 | No | Repository Maintenance |
| Dark-Mode Visual Approvals & Token Alignment | P3 | No | Future Founder Visual Approval Pass |

*Candidate commit `496941f` remains frozen. No production mounting or payment enablement permitted. Q-007 integration on HOLD.*

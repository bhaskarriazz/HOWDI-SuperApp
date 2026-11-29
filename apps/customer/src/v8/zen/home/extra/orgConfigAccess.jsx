// Capability gate for the Organisation Setup Studio (CFG-001..010). The only server contract used here is the existing read
// GET /api/v8/org/capabilities -> { space, bundles, effective_capabilities }; the server re-checks membership and role on the
// X-HOWDI-Space selector. Setup is a settings screen, so it needs the settings capability (structure.manage), not mere membership.
// Every decision comes from configGateFor, so a late or mismatched answer can never unlock a screen for another organisation.
import { ZI, ZLink, ZNote } from "../../ZenKit.jsx";
import { useGet } from "./org.jsx";
import { CONFIG_CAPABILITY, configCanManage, configGateFor } from "./orgConfigState.mjs";

export { CONFIG_CAPABILITY, configCanManage };

export const configCapsOf = (data, spaceCode) => (data && typeof data.space === "string" && data.space === spaceCode ? data.effective_capabilities : null);

export function ConfigAccess({ space, ctx, children }) {
  const [st, retry] = useGet("/api/v8/org/capabilities", space.code, { ctx });
  const gate = configGateFor({ status: st.status, data: st.data, error: st.error, spaceCode: space.code });
  if (gate.state === "loading") return <ZNote kind="info"><span>Checking what your role in {space.name} allows…</span></ZNote>;
  if (gate.state === "denied") return <ZNote kind="shield" icon={ZI.lock}><span>Your role in {space.name} doesn't include organisation setup. An owner or admin there can make these changes.</span></ZNote>;
  if (gate.state === "stale") return <ZNote kind="err" icon={ZI.alert}><span>We couldn't confirm your permissions for {space.name} yet. <ZLink onClick={retry}>Check again</ZLink></span></ZNote>;
  if (gate.state === "error") return <ZNote kind="err" icon={ZI.alert}><span>We couldn't check your permissions for {space.name}. <ZLink onClick={retry}>Try again</ZLink></span></ZNote>;
  return children;
}

// Capability gate for the Organisation Setup Studio (CFG-001..010). The only server contract used here is the existing read
// GET /api/v8/org/capabilities -> { space, bundles, effective_capabilities }; the server re-checks membership and role on the
// X-HOWDI-Space selector. Setup is a settings screen, so it needs the settings capability (structure.manage), not mere membership.
import { ZI, ZLink, ZNote } from "../../ZenKit.jsx";
import { useGet } from "./org.jsx";

export const CONFIG_CAPABILITY = "structure.manage";
export const configCanManage = (capabilities) => Array.isArray(capabilities) && capabilities.includes(CONFIG_CAPABILITY);

export const configCapsOf = (data, spaceCode) => (data && typeof data.space === "string" && data.space === spaceCode ? data.effective_capabilities : null);

export function ConfigAccess({ space, ctx, children }) {
  const [st, retry] = useGet("/api/v8/org/capabilities", space.code, { ctx });
  if (st.status === "idle" || st.status === "loading") return <ZNote kind="info"><span>Checking what your role in {space.name} allows…</span></ZNote>;
  if (st.status === "error") {
    const denied = st.error?.status === 401 || st.error?.status === 403;
    return <ZNote kind="err" icon={ZI.alert}><span>{denied ? `Your role in ${space.name} doesn't include organisation setup.` : `We couldn't check your permissions for ${space.name}.`}{!denied && <> <ZLink onClick={retry}>Try again</ZLink></>}</span></ZNote>;
  }
  const capabilities = configCapsOf(st.data, space.code);
  if (!capabilities) return <ZNote kind="err" icon={ZI.alert}><span>We couldn't confirm your permissions for {space.name}. <ZLink onClick={retry}>Try again</ZLink></span></ZNote>;
  if (!configCanManage(capabilities)) return <ZNote kind="shield" icon={ZI.lock}><span>Your role in {space.name} doesn't include organisation setup. An owner or admin there can make these changes.</span></ZNote>;
  return children;
}

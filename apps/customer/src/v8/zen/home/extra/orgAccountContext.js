// The account scope a rendered organisation screen belongs to. Frame publishes it so form drafts and action messages
// inside the screen are stamped with the account that typed them and are never shown to the next account.
import { createContext } from "react";

export const ORG_ACCOUNT_UNTRACKED = "untracked";
export const UNTRACKED_ORG_SCOPE = Object.freeze({ key: ORG_ACCOUNT_UNTRACKED, org: null, ctx: null, currentOrg: () => null });
export const OrgAccountScope = createContext(UNTRACKED_ORG_SCOPE);

// What Frame publishes for the screen it renders: the key private state is stamped with (account boundary + selected
// organisation), the organisation that key belongs to, the screen's context and a live getter for the organisation the
// picker has selected right now.
export function orgAccountScopeValue(ctx, org, currentOrgOf, key) {
  return { key, org: org || null, ctx, currentOrg: currentOrgOf };
}

// The state key for a published scope; the untracked default keys nothing.
export function orgScopeKeyOf(value) {
  return value && typeof value === "object" && value.key ? value.key : ORG_ACCOUNT_UNTRACKED;
}

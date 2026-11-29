// The account scope a rendered organisation screen belongs to. Frame publishes it so form drafts and action messages
// inside the screen are stamped with the account that typed them and are never shown to the next account.
import { createContext } from "react";

export const ORG_ACCOUNT_UNTRACKED = "untracked";
export const OrgAccountScope = createContext(ORG_ACCOUNT_UNTRACKED);

// Zen V2 — Home module: screens added by the ZEN-Z program (one file per owner, so patches never collide).
//   account.jsx   G20 Security & recovery, G21 Audiences & data                       (owner: A1 account-security)
//   activity.jsx  G22 Activity & receipts, G23 Help & legal, G24 Personal & organisation, G25 Activity timeline (owner: A2 account-activity)
//   quick.jsx     Q01-Q04 Quick Start, SM01 Share a moment                              (owner: A3 quickstart)
//   org.jsx       OAD002, ORG009-011, ORG017, OAD006 Organisation OS screens (proposals)
//   states.jsx    R01 Connect upload failed, R02 Connect published                       (owner: A4 states)
import { SCREENS as ACCOUNT } from "./account.jsx";
import { SCREENS as ACTIVITY } from "./activity.jsx";
import { SCREENS as QUICK } from "./quick.jsx";
import { SCREENS as STATES } from "./states.jsx";
import { SCREENS as ORG } from "./org.jsx";
import { SCREENS as CONNECTMORE } from "./connectMore.jsx";
import { SCREENS as RESTMORE } from "./restMore.jsx";
import { SCREENS as ORGSETUP } from "./orgSetup.jsx";
export const ZEN_HOME_EXTRA = { ...ACCOUNT, ...ACTIVITY, ...QUICK, ...STATES, ...ORG, ...ORGSETUP, ...CONNECTMORE, ...RESTMORE };

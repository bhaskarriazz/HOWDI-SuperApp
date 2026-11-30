// HOWDI Zen v2 — ROLES module: Business OS (BZ01–BZ12, BZD1–BZD2), Civic (CV01–CV03), Filmy (F01–F04), Kisan (K01–K04), Startup (ST01–ST02).
import { ZenModule } from "../ZenKit.jsx";
import { BZ01, BZ02, BZ03, BZ04, BZ05, BZ06 } from "./ZenBizA.jsx";
import { BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZD1, BZD2 } from "./ZenBizB.jsx";
import { CV01, CV02, CV03 } from "./ZenCivic.jsx";
import { F01, F02, F03, F04 } from "./ZenFilmy.jsx";
import { K01, K02, K03, K04 } from "./ZenKisan.jsx";
import { ST01, ST02 } from "./ZenStartup.jsx";
import { SITE_STUDIO_SCREENS } from "../site-studio/SiteStudio.jsx";

const screens = { BZ01, BZ02, BZ03, BZ04, BZ05, BZ06, BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZD1, BZD2, ...SITE_STUDIO_SCREENS, CV01, CV02, CV03, F01, F02, F03, F04, K01, K02, K03, K04, ST01, ST02 };
export default function ZenRoles({ ctx }) {
  return <ZenModule area="roles" initial="BZ01" ctx={ctx} screens={screens} />;
}

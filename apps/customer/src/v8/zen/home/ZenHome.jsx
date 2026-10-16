// Zen V2 — HOME / GLOBAL module (G01, G03–G19). Area "home".
import { ZenModule } from "../ZenKit.jsx";
import { G01, G03, G04 } from "./HomeMain.jsx";
import { G05, G06, G07, G08, G09 } from "./HomeAccount.jsx";
import { G10, G11, G12, G13, G14, G15, G16 } from "./HomeSettings.jsx";
import { G17, G18, G19 } from "./HomeStates.jsx";
import { X01, X02, X03, X04, X05, X06, X07, X08, X09, X10, X11 } from "./HomeMore.jsx";
import { X20, X21, X22, X23, X24, X25, X26, X30 } from "./HomeGrow.jsx";
import { ZEN_HOME_EXTRA } from "./extra/index.js";
import { useEffect } from "react";
import { applyPrefs, recordActiveDay } from "../../../howdiNewPrefs.js";

const SCREENS = { G01, G03, G04, G05, G06, G07, G08, G09, G10, G11, G12, G13, G14, G15, G16, G17, G18, G19, X01, X02, X03, X04, X05, X06, X07, X08, X09, X10, X11, X20, X21, X22, X23, X24, X25, X26, X30, ...ZEN_HOME_EXTRA };
export default function ZenHome({ ctx }) {
  // Re-apply device-local accessibility/language prefs and note today as an active day (counts only, device-local).
  useEffect(() => { applyPrefs(); recordActiveDay(); }, []);
  return <ZenModule area="home" initial="G01" ctx={ctx} screens={SCREENS} />;
}

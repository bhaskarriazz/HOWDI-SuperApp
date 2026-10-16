// HOWDI Zen V2 — LEARN + CAMPUS module (L01–L09, CA01–CA09, CAD1, plus CAHUB entry for the preview campus/school screens).
import { ZenModule } from "../ZenKit.jsx";
import { L01, L02, L03, L04, L05, L06, L07, L08 } from "./LearnScreens.jsx";
import { CAHUB, L09, CA01, CA02, CA03 } from "./CampusScreens.jsx";
import { CA04, CA05, CA06, CA07, CA08, CA09, CAD1 } from "./SchoolScreens.jsx";
import { SCREENS as STATES } from "./states.jsx";

const screens = { L01, L02, L03, L04, L05, L06, L07, L08, L09, CAHUB, CA01, CA02, CA03, CA04, CA05, CA06, CA07, CA08, CA09, CAD1, ...STATES };
export default function ZenLearn({ ctx }) {
  return <ZenModule area="learn" initial="L01" ctx={ctx} screens={screens} />;
}

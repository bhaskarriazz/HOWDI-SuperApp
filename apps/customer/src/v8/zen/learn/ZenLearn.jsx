// HOWDI Zen V2 — LEARN + CAMPUS + SCHOOL module (L01–L09, CA01–CA09, CAD1, the School OS tools SC01–SC05, and the CAHUB entry).
import { ZenModule } from "../ZenKit.jsx";
import { L01, L02, L03, L04, L05, L06, L07, L08 } from "./LearnScreens.jsx";
import { CAHUB, L09 } from "./CampusScreens.jsx";
import { CA01, CA02, CA03, CA04, CA05, CA06, CA07, CA08, CA09, CAD1 } from "./SchoolScreens.jsx";
import { COL01, COL02, COL03, COL04 } from "./CollegeScreens.jsx";
import { SC01, SC02, SC03, SC04, SC05 } from "./SchoolTools.jsx";
import { SCREENS as STATES } from "./states.jsx";
import { SCREENS as MORE } from "./SchoolMore.jsx";
import { LNX01 } from "./CourseTools.jsx";

const screens = { L01, L02, L03, L04, L05, L06, L07, L08, L09, CAHUB, CA01, CA02, CA03, CA04, CA05, CA06, CA07, CA08, CA09, CAD1,
  COL01, COL02, COL03, COL04,
  SC01, SC02, SC03, SC04, SC05, ...STATES, ...MORE, LNX01 };
export default function ZenLearn({ ctx }) {
  return <ZenModule area="learn" initial="L01" ctx={ctx} screens={screens} />;
}

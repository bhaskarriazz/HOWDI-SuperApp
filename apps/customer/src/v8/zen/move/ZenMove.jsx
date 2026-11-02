// HOWDI Zen V2 — MOVE (M01–M12). Wraps the Zen router with shared Move state (config, rides, booking draft).
import { ZenModule } from "../ZenKit.jsx";
import { MoveProvider } from "./moveCore.jsx";
import { M01, M02, M07, M08 } from "./RiderScreens.jsx";
import { M03, M04, M05, M06 } from "./TripScreens.jsx";
import { M09, M10 } from "./PartnerScreens.jsx";
import { M11, M12 } from "./PartnerTrip.jsx";
import { SCREENS as STATES } from "./states.jsx";

const screens = { M01, M02, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12, ...STATES };
export default function ZenMove({ ctx }) {
  return <MoveProvider ctx={ctx}><ZenModule area="move" initial="M01" ctx={ctx} screens={screens} /></MoveProvider>;
}

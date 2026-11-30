// HOWDI Zen V2 — MOVE (M01–M18 + AG08/AG09 + METRO01 + GOODS01 + CROP01 + MACH01 + AMB01 + TRACK01).
// Complete Move scope restoration (Passenger Rides, Metro, Send Items, Goods, Crop Transport, Machine Transport,
// Ambulance/108, Scheduled Transport, Active Services Tracking).
import { ZenModule } from "../ZenKit.jsx";
import { MoveProvider } from "./moveCore.jsx";
import { M01, M02, M07, M08, WALK01 } from "./RiderScreens.jsx";
import { M03, M04, M05, M06 } from "./TripScreens.jsx";
import { M09, M10 } from "./PartnerScreens.jsx";
import { M11, M12 } from "./PartnerTrip.jsx";
import { METRO01, M13 } from "./MetroMobilityScreen.jsx";
import { GOODS01, M14 } from "./GoodsTransportScreen.jsx";
import { CROP01, AG08, M15 } from "./CropTransportScreen.jsx";
import { MACH01, AG09, M16 } from "./MachineTransportScreen.jsx";
import { AMB01, M17 } from "./AmbulanceScreen.jsx";
import { TRACK01, M18 } from "./ActiveTrackingScreen.jsx";
import { SCREENS as STATES } from "./states.jsx";

const screens = {
  M01, M02, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12,
  METRO01, M13,
  GOODS01, M14,
  CROP01, AG08, M15,
  MACH01, AG09, M16,
  AMB01, M17,
  TRACK01, M18,
  WALK01,
  ...STATES,
};

export default function ZenMove({ ctx, initial = "M01" }) {
  return <MoveProvider ctx={ctx}><ZenModule area="move" initial={initial} ctx={ctx} screens={screens} /></MoveProvider>;
}

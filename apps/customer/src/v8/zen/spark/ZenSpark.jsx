// Zen V2 module "spark": SPARK (SP01–SP06), BOOST (B01–B08), HOWDI+ (P01–P06), HPAY preview-only (H01–H12, founder HOLD).
// Deep links: #zenmod=spark&zen=B01 / P01 / H01 … (Boost, Plus and HPay are entered from other surfaces via ctx.openArea or deep link).
import { ZenModule } from "../ZenKit.jsx";
import { SP01, SP02, SP03, SP04, SP05, SP06 } from "./SparkScreens.jsx";
import { B01, B02, B03, B04, B05, B06, B07, B08 } from "./BoostScreens.jsx";
import { P01, P02, P03, P04, P05, P06 } from "./PlusScreens.jsx";
import { SCREENS as STATES } from "./states.jsx";
import { SCREENS as SMARTVIEW } from "./smartview/index.js";
import { SP07 } from "./SparkNews.jsx";
import { SP08 } from "./SparkKnowledge.jsx";
import { SP09 } from "./SparkWeatherKisan.jsx";
import { SP10 } from "./SparkUtilities.jsx";
import { SP11 } from "./SparkShopStudio.jsx";
import { H01, H02, H03, H04, H05, H06, H07, H08, H09, H10, H11, H12 } from "./HPayScreens.jsx";

const SCREENS = { SP01, SP02, SP03, SP04, SP05, SP06, SP07, SP08, SP09, SP10, SP11, B01, B02, B03, B04, B05, B06, B07, B08, P01, P02, P03, P04, P05, P06, H01, H02, H03, H04, H05, H06, H07, H08, H09, H10, H11, H12, ...STATES, ...SMARTVIEW };
export default function ZenSpark({ ctx }) {
  return <ZenModule area="spark" initial="SP01" ctx={ctx} screens={SCREENS} />;
}

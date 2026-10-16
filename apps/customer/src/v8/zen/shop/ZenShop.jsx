// HOWDI Shop — Zen V2 (SH01–SH10). Orchestrates the screens; see ShopBrowse / ShopBag / ShopOrders / ShopStore.
import { ZenModule } from "../ZenKit.jsx";
import { SH01, SH02, SH03 } from "./ShopBrowse.jsx";
import { SH04, SH05 } from "./ShopBag.jsx";
import { SH06, SH07, SH08 } from "./ShopOrders.jsx";
import { SH09, SH10 } from "./ShopStore.jsx";
import { SCREENS as STATES } from "./states.jsx";

export default function ZenShop({ ctx }) {
  return <ZenModule area="shop" initial="SH01" ctx={ctx} screens={{ SH01, SH02, SH03, SH04, SH05, SH06, SH07, SH08, SH09, SH10, ...STATES }} />;
}

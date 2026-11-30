import { useEffect } from "react";
import {BZ13,BZ14} from './SellerSettings.jsx';
// HOWDI Shop — Zen V2 (SH01–SH12). Orchestrates the screens; see ShopBrowse / ShopBag / ShopOrders / ShopStore.
import SessionModule from "../SessionModule.jsx";
import { BZ01, BZ02, BZ03, BZ04, BZ05, BZ06 } from "../roles/ZenBizA.jsx";
import { BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZD1, BZD2 } from "../roles/ZenBizB.jsx";
import { SH13 } from "./ShopWishlist.jsx";
import { SH01, SH02, SH03 } from "./ShopBrowse.jsx";
import { SH04, SH05 } from "./ShopBag.jsx";
import { SH06, SH07, SH08 } from "./ShopOrders.jsx";
import { SH09, SH10 } from "./ShopStore.jsx";
import { SH11, SH12 } from "./ShopGrocery.jsx";
import { SCREENS as STATES } from "./states.jsx";
import { syncPersistentCart } from "./sessionBag.mjs";
import { SITE_STUDIO_SCREENS } from "../site-studio/SiteStudio.jsx";

const READ_ONLY_POSTS = Object.freeze(["/api/shop/cart/validate"]);
const SCREENS = { BZ13, BZ14, SH01, SH02, SH03, SH04, SH05, SH06, SH07, SH08, SH09, SH10, SH11, SH12, SH13, BZ01, BZ02, BZ03, BZ04, BZ05, BZ06, BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZD1, BZD2, ...SITE_STUDIO_SCREENS, ...STATES };
export default function ZenShop({ ctx }) {
  useEffect(() => {
    syncPersistentCart(ctx).catch(() => { /* session changes and unavailable persistence are retryable */ });
  }, [ctx]);
  return <SessionModule title="Shop" area="shop" initial="SH01" ctx={ctx} readOnlyPosts={READ_ONLY_POSTS} screens={SCREENS} />;
}

// Test-only mounted host. Keep ADR1 and ZenModule in one Vite module graph so their real context matches.
import { ZenModule } from "../../src/v8/zen/ZenKit.jsx";
import { ADR1 } from "../../src/v8/zen/home/extra/activity.jsx";

const SCREENS = { ADR1 };
export default function ADR1Host({ ctx }) {
  return <ZenModule area="home" initial="ADR1" ctx={ctx} screens={SCREENS} />;
}

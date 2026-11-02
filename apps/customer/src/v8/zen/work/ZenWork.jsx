// HOWDI Zen v2 — WORK (+ Teach, Workplace). Screens: W01–W12, WP01, T01–T04 (project/W*.dc.html, WP01, T*; founder-approved).
// Reuses the /api/v8/works/* endpoints of the older Works module (V8Works / WorkerDesk / BecomeWorker) and /api/v8/learn/teach*.
import { ZenModule } from "../ZenKit.jsx";
import { W01, W02, W03, W04, W05, W06, W07, W08, WBK } from "./ZenWorkBook.jsx";
import { TA01 } from "./ZenWorkApply.jsx";
import { W09, W10, W11, W12 } from "./ZenWorkWorker.jsx";
import { WP01, T01, T02, T03, T04 } from "./ZenWorkTeach.jsx";
import { SCREENS as STATES } from "./states.jsx";

const SCREENS = { W01, W02, W03, W04, W05, W06, W07, W08, WBK, W09, W10, W11, W12, WP01, T01, T02, T03, T04, TA01, ...STATES };
export default function ZenWork({ ctx }) { return <ZenModule area="work" initial="W01" ctx={ctx} screens={SCREENS} />; }

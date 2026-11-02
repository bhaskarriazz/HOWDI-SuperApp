// Zen V2 — Home module: ORGANISATION SETUP (CFG-001..010), SALES (CRM-001..016), HUMAN RESOURCES (HRM-001..014), EMPLOYEE WORKSPACE (EMP-001..012),
// POINT OF SALE (POS-001..014) and STORE OPERATIONS (STR-001..010). NEW ZEN V2 PROPOSALS composed from the Atlas titles;
// awaiting final visual acceptance. No backend exists for any of these areas yet (no configuration, lead, customer, quotation, order or
// target records), so every screen is a truthful "not available yet" state inside the organisation frame. CFG001 and CRM001 are the hubs.
// Nothing here creates, imports, saves or sends anything, and no sample records, figures or invoices are shown.
import { ZI, ZCard, ZNote } from "../../ZenKit.jsx";
import { Frame } from "./org.jsx";
import { WORK, LIVE as LIVE_HR } from "./orgWork.jsx";
import { STORE_WORK, LIVE as LIVE_STORE } from "./orgStore.jsx";
import { SALES_WORK, LIVE as LIVE_SALES } from "./orgSales.jsx";
import { HOSPITALITY_WORK, LIVE as LIVE_HOT } from "./orgHospitality.jsx";
import { BATCH15_WORK, LIVE as LIVE_B15 } from "./orgBatch15.jsx";
import { BATCH16_WORK, LIVE as LIVE_B16 } from "./orgBatch16.jsx";
import { OPS_WORK, LIVE as LIVE_OPS } from "./orgOps.jsx";
const LIVE = new Set([...LIVE_HR, ...LIVE_STORE, ...LIVE_SALES, ...LIVE_HOT, ...LIVE_B15, ...LIVE_B16, ...LIVE_OPS]);

const CFG = [
  ["CFG001", "Setup Studio"],
  ["CFG002", "Template picker"],
  ["CFG003", "Module catalogue"],
  ["CFG004", "Custom fields"],
  ["CFG005", "Form builder"],
  ["CFG006", "Pipeline stages"],
  ["CFG007", "Automation builder"],
  ["CFG008", "Preview & test"],
  ["CFG009", "Publish configuration"],
  ["CFG010", "Plans & entitlements"]
];
const CRM = [
  ["CRM001", "Sales workspace"],
  ["CRM002", "Lead capture"],
  ["CRM003", "Lead import"],
  ["CRM004", "Lead assignment"],
  ["CRM005", "Lead pipeline"],
  ["CRM006", "Customer profile"],
  ["CRM007", "Call activity"],
  ["CRM008", "Visit planning"],
  ["CRM009", "Product demonstration"],
  ["CRM010", "Quotation creation"],
  ["CRM011", "Sales order"],
  ["CRM012", "Follow-up scheduler"],
  ["CRM013", "Territory dashboard"],
  ["CRM014", "Sales targets"],
  ["CRM015", "Commission dashboard"],
  ["CRM016", "Sales reporting"]
];

const HRM = [
  ["HRM001", "HR dashboard"],
  ["HRM002", "Job requisition"],
  ["HRM003", "Career listings"],
  ["HRM004", "Candidate application"],
  ["HRM005", "Applicant tracking"],
  ["HRM006", "Interview scheduling"],
  ["HRM007", "Offer management"],
  ["HRM008", "Employee onboarding"],
  ["HRM009", "Employee directory"],
  ["HRM010", "Shift roster"],
  ["HRM011", "Attendance and leave"],
  ["HRM012", "Payroll summary"],
  ["HRM013", "Performance review"],
  ["HRM014", "Exit and final settlement"]
];
const EMP = [
  ["EMP001", "Employee home"],
  ["EMP002", "Punch in / out"],
  ["EMP003", "My attendance"],
  ["EMP004", "Apply leave"],
  ["EMP005", "Leave status"],
  ["EMP006", "My shifts"],
  ["EMP007", "My tasks"],
  ["EMP008", "Expense claim"],
  ["EMP009", "My payslips"],
  ["EMP010", "Payslip detail"],
  ["EMP011", "Policies & acknowledgements"],
  ["EMP012", "My documents"]
];
const POS = [
  ["POS001", "Counter select"],
  ["POS002", "Cashier PIN sign-in"],
  ["POS003", "Open shift"],
  ["POS004", "New sale · scan"],
  ["POS005", "Item search / qty"],
  ["POS006", "Discount approval"],
  ["POS007", "Payment method"],
  ["POS008", "Receipt"],
  ["POS009", "Returns / exchange"],
  ["POS010", "Void with approval"],
  ["POS011", "Hold bill"],
  ["POS012", "Offline queue"],
  ["POS013", "Close shift & cash count"],
  ["POS014", "Daily summary"]
];
const STR = [
  ["STR001", "Branches"],
  ["STR002", "Stock by location"],
  ["STR003", "Stock inward"],
  ["STR004", "Suppliers"],
  ["STR005", "Stock transfer"],
  ["STR006", "Adjustment / damage"],
  ["STR007", "Low stock & reorder"],
  ["STR008", "Batch & expiry"],
  ["STR009", "Barcode labels"],
  ["STR010", "Movement ledger"],
  ["STRPO1", "Purchase orders"]
];
const WHY_HRM = "Human-resources tools aren't available in the app yet. No employee, candidate, attendance, leave, payroll or review records exist for this organisation, and none are shown.";
const WHY_EMP = "The employee workspace isn't available in the app yet. No attendance, leave, shifts, tasks, claims, payslips or documents exist for you here, and none are shown.";
const WHY_POS = "Point of sale isn't available in the app yet. No sales, receipts, payments or shifts exist for this organisation, and no counter can be opened.";
const WHY_STR = "Store operations aren't available in the app yet. No stock, suppliers or movements exist for this organisation, and none are shown.";
const GRO = [
  ["GRO002", "Local store selection"],
  ["GRO003", "Grocery categories"],
  ["GRO004", "Weight and unit selection"],
  ["GRO005", "Fresh produce detail"],
  ["GRO006", "Repeat basket"],
  ["GRO007", "Delivery slot"],
  ["GRO008", "Substitution preferences"],
  ["GRO009", "Picking and packing"],
  ["GRO010", "Delivery or pickup confirmation"],
  ["GRORET1", "Return requests"]
];
const HOT = [
  ["HOT001", "Hospitality discovery"],
  ["HOT002", "Hotel property detail"],
  ["HOT003", "Room availability"],
  ["HOT004", "Room reservation"],
  ["HOT005", "Guest check-in"],
  ["HOT006", "Guest check-out"],
  ["HOT007", "Hotel bill and invoice"],
  ["HOT008", "Restaurant discovery"],
  ["HOT009", "Menu and table booking"],
  ["HOT010", "Dine-in ordering"],
  ["HOT011", "Takeaway ordering"],
  ["HOT012", "Restaurant bill"],
  ["HOT013", "Kitchen order dashboard"],
  ["HOT014", "Hospitality operator dashboard"],
  ["HOTHK1", "Housekeeping"],
  ["HOTRS1", "Room service"]
];
const MED = [
  ["MED001", "Pharmacy discovery"],
  ["MED002", "Medicine catalog"],
  ["MED003", "Medicine detail"],
  ["MED004", "Prescription upload"],
  ["MED005", "Prescription validation"],
  ["MED006", "Pharmacist review"],
  ["MED007", "Medicine cart"],
  ["MED008", "Delivery or store pickup"],
  ["MED009", "Order status"],
  ["MED010", "Offline counter sale"],
  ["MED011", "Pharmacy stock and expiry"],
  ["MED012", "Returns and safety escalation"]
];
const WEB = [
  ["WEB002", "What kind of website?"],
  ["WEB004", "Free template preview"],
  ["WEB005", "Premium theme detail"],
  ["WEB006", "Buy premium theme"],
  ["WEB009", "Add section"],
  ["WEB010", "Pages & menu"],
  ["WEB015", "SEO & sharing"],
  ["WEB016", "Preview on devices"],
  ["WEB017", "Publish & versions"],
  ["WEB018", "Website analytics & orders"]
];
const WBD = [
  ["WBD002", "Theme store"],
  ["WBD003", "Theme detail & licence"],
  ["WBD005", "Website analytics"],
  ["WBD006", "Apps & integrations"],
  ["WBD007", "Theme developer studio"],
  ["WBD008", "Theme marketplace moderation"],
  ["WBD009", "Domain & site abuse review"]
];
const WHY_GRO = "Grocery tools aren't available in the app yet. No stores, baskets, delivery slots or orders exist for this organisation, and none are shown.";
const WHY_HOT = "Hospitality tools aren't available in the app yet. No properties, rooms, reservations, tables, orders or bills exist for this organisation, and none are shown.";
const WHY_MED = "Pharmacy tools aren't available in the app yet. No medicines, prescriptions, patient records, orders or sales exist, and nothing can be dispensed or sold here.";
const WHY_WEB = "Website tools for organisations aren't available in the app yet. No website, domain or theme exists for this organisation, nothing can be published, and no domain is changed.";
const WHY_WBD = "Website builder tools aren't available in the app yet. No site, theme, domain or integration exists for this organisation, and nothing can be published or changed.";
const WHY_CFG = "Setup of this kind isn't available in the app yet. Nothing has been configured or published for this organisation.";
const WHY_CRM = "Sales tools aren't available in the app yet. No leads, customers, quotations, orders or figures exist for this organisation, and none are shown.";

function Hub({ id, title, list, why, go, space }) {
  return <>
    <ZCard><div className="zk-rt"><b>{title}</b><small>{space.name}</small></div></ZCard>
    <div className="zk-card zk-list" data-testid={`${id}-list`}>{list.map(([sid, t]) => (
      <button key={sid} type="button" className="zk-row" onClick={() => go(sid, { space: space.code })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>{t}</b><small>{LIVE.has(sid) ? "Live" : "Not available yet"}</small></span><span className="zk-rch">{ZI.chev}</span></button>))}</div>
    <ZNote kind="info" icon={ZI.alert}><span>{why}</span></ZNote>
  </>;
}
const make = (id, title, list, why) => function Screen({ back, go, ctx, params }) {
  return <Frame id={id} title={title} ctx={ctx} params={params} back={back}>{(space) => (list
    ? <Hub id={id} title={title} list={list} why={why} go={go} space={space} />
    : <><ZCard><div className="zk-rt"><b>{title}</b><small>{space.name}</small></div></ZCard><ZNote kind="info" icon={ZI.alert}><span>{why}</span></ZNote></>)}</Frame>;
};

export const SCREENS = {};
for (const [id, t] of CFG) SCREENS[id] = make(id, t, id === "CFG001" ? CFG.slice(1) : null, WHY_CFG);
for (const [id, t] of CRM) SCREENS[id] = make(id, t, id === "CRM001" ? CRM.slice(1) : null, WHY_CRM);
for (const [id, t] of HRM) SCREENS[id] = make(id, t, id === "HRM001" ? HRM.slice(1) : null, WHY_HRM);
for (const [id, t] of EMP) SCREENS[id] = make(id, t, id === "EMP001" ? EMP.slice(1) : null, WHY_EMP);
for (const [id, t] of POS) SCREENS[id] = make(id, t, id === "POS001" ? POS.slice(1) : null, WHY_POS);
for (const [id, t] of STR) SCREENS[id] = make(id, t, id === "STR001" ? STR.slice(1) : null, WHY_STR);
for (const [id, t] of GRO) SCREENS[id] = make(id, t, id === GRO[0][0] ? GRO.slice(1) : null, WHY_GRO);
for (const [id, t] of HOT) SCREENS[id] = make(id, t, id === HOT[0][0] ? HOT.slice(1) : null, WHY_HOT);
for (const [id, t] of MED) SCREENS[id] = make(id, t, id === MED[0][0] ? MED.slice(1) : null, WHY_MED);
for (const [id, t] of WEB) SCREENS[id] = make(id, t, id === WEB[0][0] ? WEB.slice(1) : null, WHY_WEB);
for (const [id, t] of WBD) SCREENS[id] = make(id, t, id === WBD[0][0] ? WBD.slice(1) : null, WHY_WBD);
Object.assign(SCREENS, WORK, STORE_WORK, SALES_WORK, HOSPITALITY_WORK, BATCH15_WORK, BATCH16_WORK, OPS_WORK);
export const HUB_IDS = [GRO[0][0], HOT[0][0], MED[0][0], WEB[0][0], WBD[0][0]];
export const CFG_IDS = CFG.map((x) => x[0]); export const CRM_IDS = CRM.map((x) => x[0]);

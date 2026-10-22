// Zen V2 — Home module: ORGANISATION SETUP (CFG-001..010) and SALES (CRM-001..016). NEW ZEN V2 PROPOSALS composed from the Atlas titles;
// awaiting final visual acceptance. No backend exists for any of these areas yet (no configuration, lead, customer, quotation, order or
// target records), so every screen is a truthful "not available yet" state inside the organisation frame. CFG001 and CRM001 are the hubs.
// Nothing here creates, imports, saves or sends anything, and no sample records, figures or invoices are shown.
import { ZI, ZCard, ZNote } from "../../ZenKit.jsx";
import { Frame } from "./org.jsx";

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

const WHY_CFG = "Setup of this kind isn't available in the app yet. Nothing has been configured or published for this organisation.";
const WHY_CRM = "Sales tools aren't available in the app yet. No leads, customers, quotations, orders or figures exist for this organisation, and none are shown.";

function Hub({ id, title, list, why, go, space }) {
  return <>
    <ZCard><div className="zk-rt"><b>{title}</b><small>{space.name}</small></div></ZCard>
    <div className="zk-card zk-list" data-testid={`${id}-list`}>{list.map(([sid, t]) => (
      <button key={sid} type="button" className="zk-row" onClick={() => go(sid, { space: space.code })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>{t}</b><small>Not available yet</small></span><span className="zk-rch">{ZI.chev}</span></button>))}</div>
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
export const CFG_IDS = CFG.map((x) => x[0]); export const CRM_IDS = CRM.map((x) => x[0]);

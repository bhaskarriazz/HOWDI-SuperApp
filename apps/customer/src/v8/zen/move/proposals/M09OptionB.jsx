// FOUNDER VISUAL APPROVAL PENDING — PROPOSAL ONLY. NOT the approved M09, NOT registered in ZenMove.jsx, NOT reachable in the app.
// Option B from the founder review: the same M09 document list with two more rows (Permit, Safety document) so the screen matches the six
// document kinds the server already requires (identity, licence, registration, permit, insurance, safety). Every other element, label, style
// and backend rule is unchanged. The "Safety document" label is a placeholder until Codex Main confirms its canonical meaning (PR #53 comment).
// Static: no network, no state machine, no upload. `have` lists the document kinds shown as "On file".
import { ZPage, ZI, ZSteps, ZChips, ZSection, ZList, ZRow, ZNote, ZBtn, ZToggle } from "../../ZenKit.jsx";
import "../zen-move.css";

export const OPTION_B_DOCS = [["Driving licence", "licence"], ["RC (registration)", "registration"], ["Permit", "permit"], ["Insurance", "insurance"], ["Photo", "identity"], ["Safety document", "safety"], ["Bank for payouts", null]];
export const REQUIRED = OPTION_B_DOCS.filter(([, k]) => k).map(([, k]) => k);

export function M09OptionB({ have = [], status = "draft" }) {
  const submitted = status === "submitted"; const done = REQUIRED.filter((k) => have.includes(k)).length;
  const stat = (k) => (!k ? ["Not available yet", false] : have.includes(k) ? [submitted ? "In review" : "On file", true] : ["", false]);
  return <ZPage title="Become a Move partner" onBack={() => {}} className="zmv"><div data-testid="M09-optionB" className="zmv-body">
    <div className="zf-prop" role="note" data-proposal="M09-optionB" style={{ border: "1.5px dashed var(--z-cobalt)", background: "var(--z-soft)", borderRadius: 14, padding: "10px 12px", fontSize: 12.5, lineHeight: 1.35 }}><b style={{ letterSpacing: ".08em", fontSize: 12 }}>FOUNDER VISUAL APPROVAL PENDING</b><br />Proposal for M09 · adds Permit and Safety document rows · not the approved screen · nothing is saved or sent</div>
    <ZSteps steps={["Documents", "Vehicle", "Training", "Go live"]} current={0} />
    <ZChips value="Auto" onChange={() => {}} items={["Auto", "Cab"]} />
    <ZSection title="Your documents" action={`${done} of ${REQUIRED.length} done`}>
      <ZList>{OPTION_B_DOCS.map(([label, k]) => { const [s, ok] = stat(k); return <ZRow key={label} tile={false} icon={<span className={`zmv-chk${ok ? "" : " off"}`}>{ok ? ZI.check : ZI.clock}</span>} title={label}
        right={s ? <span className="zmv-state">{s}</span> : <button type="button" className="zk-btn sec" style={{ minHeight: 34, padding: "6px 16px", fontSize: 13 }} disabled={submitted}>Add</button>} />; })}</ZList></ZSection>
    <ZNote kind="info">Status: {status} · Bengaluru preview.</ZNote>
    <div className="zmv-ws2"><span><b>Women Special partner</b><small>Women drivers take women riders. Not open in this pilot.</small></span><ZToggle on={false} disabled label="Women Special partner" /></div>
    <ZBtn disabled={submitted}>{submitted ? "Continue" : have.length ? "Submit for verification" : "Continue"}</ZBtn>
  </div></ZPage>;
}

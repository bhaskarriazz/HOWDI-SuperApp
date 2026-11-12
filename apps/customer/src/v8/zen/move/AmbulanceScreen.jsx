// HOWDI Zen V2 — MOVE: AMB01 (M17) Emergency 108 Callout & Scheduled Medical Patient Transfer
// Regulatory foundation: backend/org/org-domains.cjs (commit 333326c).
// Founder mandatory safety invariant:
// "When HOWDI cannot fulfil an emergency request, the product shows the public emergency number (108)
// and never implies guaranteed availability. Clinical/dispatch gates closed (strictly NO live mock dispatch)."
import { useState } from "react";
import { ZI, ZCard, ZRow, ZBtn, ZChips, ZField, ZInput, ZRadio, ZNote, ZCheck, ZToggle, ZPreviewBanner } from "../ZenKit.jsx";
import { Screen, useMove, PREVIEW_MSG } from "./moveCore.jsx";

const TRANSFER_CATEGORIES = [
  ["basic", "Patient Transfer Vehicle (BLS)", "Wheelchair / seated non-critical patient transport"],
  ["stretcher", "Stretcher Transport Vehicle", "Supine non-emergency transit with trained medical driver"],
  ["oxygen", "Oxygen-Supported Transit", "Stable patient requiring supplemental low-flow oxygen"],
  ["inter_hospital", "Inter-Hospital Scheduled Transfer", "Planned transfer between hospitals with medical discharge summary"],
];

const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => {
  const d = new Date(Date.now() + 7200e3); // 2 hours ahead
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export function AMB01({ go, back, say }) {
  const { draft } = useMove();
  const [kind, setKind] = useState("basic");
  const [from, setFrom] = useState(draft.pickup || "");
  const [to, setTo] = useState("");
  const [patientNote, setPatientNote] = useState("");
  const [attendants, setAttendants] = useState("1");
  const [medicallyStable, setMedicallyStable] = useState(false);
  const [when, setWhen] = useState(whenDefault);

  const handleRequest = () => {
    if (!medicallyStable) {
      say("Confirm medical stability before booking non-emergency patient transfer.");
      return;
    }
    if (!from.trim()) {
      say("Enter a pickup hospital or residence address.");
      return;
    }
    if (!to.trim()) {
      say("Enter a destination hospital or clinic.");
      return;
    }
    const catLabel = TRANSFER_CATEGORIES.find((c) => c[0] === kind)?.[1] || "Patient Transfer";
    go("TRACK01", {
      serviceType: "medical",
      title: `Medical Transfer · ${catLabel.split(" ")[0]}`,
      vehicle: catLabel,
      from,
      to,
      notes: patientNote,
      scheduled: when,
    });
  };

  return (
    <Screen id="AMB01" kicker="MOVE · MEDICAL MOBILITY" title="Medical & Ambulance" onBack={back} needsData={false}>
      {() => (
        <>
          {/* Critical Emergency 108 Notice — Gated Safety Boundary */}
          <ZCard pad={false}>
            <div className="zmv-emergency-banner">
              <div className="zmv-emb-head">
                <span className="zmv-emb-alert">{ZI.alert}</span>
                <div className="zmv-emb-title">
                  <b>EMERGENCY MEDICAL RESPONSE (108)</b>
                  <small>For life-threatening medical emergencies, call the state ambulance service immediately.</small>
                </div>
              </div>
              <p className="zmv-emb-desc">
                In acute emergencies (cardiac arrest, stroke, severe trauma, unconsciousness, severe breathing distress),
                call <b>108</b> immediately. HOWDI emergency dispatch is strictly gated and never implies guaranteed live response.
              </p>
              <a href="tel:108" className="zk-btn zmv-emb-btn" role="button">
                {ZI.phone} Call 108 Emergency Immediately
              </a>
            </div>
          </ZCard>

          <div className="zmv-section-head">
            <span className="zmv-h3">Non-Emergency Patient Transfer</span>
            <small className="muted">Scheduled hospital and clinic transit</small>
          </div>

          <ZPreviewBanner>
            Preview — Scheduled medical transit for stable patients. Critical ICU and neonatal life-support dispatches are not active in this preview.
          </ZPreviewBanner>

          <ZField label="Service category">
            <ZRadio items={TRANSFER_CATEGORIES} value={kind} onChange={setKind} />
          </ZField>

          <ZCard pad={false}>
            <div style={{ padding: "12px 14px" }}>
              <ZField label="Pick up location">
                <ZInput
                  value={from}
                  maxLength={100}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="Hospital ward, clinic or home address"
                />
              </ZField>
            </div>
            <div style={{ borderTop: "1px solid var(--z-line)", padding: "12px 14px" }}>
              <ZField label="Destination">
                <ZInput
                  value={to}
                  maxLength={100}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="Destination hospital, diagnostic lab, rehab or residence"
                />
              </ZField>
            </div>
          </ZCard>

          <ZField label="Patient mobility & medical condition notes">
            <ZInput
              value={patientNote}
              onChange={(e) => setPatientNote(e.target.value)}
              placeholder="e.g. Wheelchair required, post-orthopedic surgery, dialysis return"
              maxLength={120}
            />
          </ZField>

          <ZField label="Accompanying family attendants">
            <ZChips
              items={[
                ["1", "1 Attendant"],
                ["2", "2 Attendants"],
              ]}
              value={attendants}
              onChange={setAttendants}
            />
          </ZField>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: 0 }}>
              <span className="zf-ic">{ZI.calendar}</span>
              <span className="zk-rt"><b>Scheduled pickup time</b></span>
              <input
                type="datetime-local"
                className="zk-input"
                style={{ width: "auto" }}
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                aria-label="Medical transfer scheduled time"
              />
            </div>
          </ZCard>

          <ZCheck
            on={medicallyStable}
            onChange={setMedicallyStable}
            label="I confirm the patient is clinically stable and certified for non-emergency road transit by their attending physician."
          />

          <ZNote icon={ZI.shield}>
            Regulated ambulance providers operate with verified vehicle permits and certified emergency medical staff. Critical ICU/ALS dispatches remain with hospital care units.
          </ZNote>

          <ZBtn disabled={!medicallyStable} onClick={handleRequest}>
            Request Scheduled Medical Transfer
          </ZBtn>
        </>
      )}
    </Screen>
  );
}

export const M17 = AMB01;

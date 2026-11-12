import { usePreviewRequest } from "./previewRequests.jsx";
// HOWDI Zen V2 — MOVE: CROP01 (AG08 / M15) Farmer & Kisan Crop Transport
// Ported from approved AG08 foundation (claude-temp/agri-field-k03:366c119).
// Work owns machinery hiring and labour; Move owns produce and crop transportation (FD-A1).
import { useState } from "react";
import { ZI, ZCard, ZRow, ZBtn, ZChips, ZField, ZInput, ZRadio, ZNote, ZToggle, ZPreviewBanner } from "../ZenKit.jsx";
import { RI, rupee } from "../roles/rolesShared.jsx";
import { Screen, useMove, PREVIEW_MSG } from "./moveCore.jsx";

const CROPS = [
  ["Paddy", "Paddy (Dhan)"],
  ["Cotton", "Cotton (Kapas)"],
  ["Chilli", "Mirchi / Chilli"],
  ["Maize", "Maize (Makka)"],
  ["Wheat", "Wheat (Gehun)"],
  ["Pulses", "Pulses / Dal"],
  ["Vegetables", "Vegetables"],
  ["Fruits", "Fruits"],
  ["Groundnut", "Groundnut"],
  ["Turmeric", "Turmeric"],
  ["Sugarcane", "Sugarcane"],
];

const VEHICLES = [
  ["van", "Pickup van", "Up to 1.5 tonne · Village & farm road accessible"],
  ["mini", "Mini truck", "Up to 4 tonne · Ideal for Mandi produce loads"],
  ["truck", "Heavy truck", "Capacity set by owner · Bulk harvest transit"],
];

const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => {
  const d = new Date(Date.now() + 86400e3);
  d.setHours(7, 0, 0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T07:00`;
};

export function CROP01({ go, back, say, ctx }) {
  const requestPreview = usePreviewRequest(go, say);
  const { draft } = useMove();
  const [crop, setCrop] = useState("Paddy");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("quintal");
  const [from, setFrom] = useState(draft.pickup || "");
  const [to, setTo] = useState("");
  const [veh, setVeh] = useState("van");
  const [isScheduled, setIsScheduled] = useState(false);
  const [when, setWhen] = useState(whenDefault);

  const handleRequest = () => {
    if (!from.trim()) {
      say("Enter a village or field pickup location.");
      return;
    }
    if (!to.trim()) {
      say("Enter a Mandi or storage destination.");
      return;
    }
    requestPreview({
      serviceType: "crop",
      payload: { crop, quantity: Number(qty || 10), unit, vehicle_type: veh },
      title: `Crop Transport · ${crop}`,
      vehicle: veh === "van" ? "Pickup Van (1.5t)" : veh === "mini" ? "Mini Truck (4t)" : "Heavy Truck",
      crop,
      quantity: `${qty || "10"} ${unit}`,
      from,
      to,
      scheduled: isScheduled ? when : null,
    });
  };

  return (
    <Screen id="CROP01" kicker="MOVE · KISAN TRANSPORT" title="Send Crops & Produce" onBack={back} needsData={false}>
      {() => (
        <>
          <ZPreviewBanner>Preview — Farm crop transport to Mandi or storage. Rates and driver assignments are sample preview estimates.</ZPreviewBanner>

          {/* Work Pillar Handoff Card */}
          <ZCard pad={false}>
            <div className="zmv-work-bridge">
              <span className="zmv-bridge-ic">{RI.tractor}</span>
              <div className="zmv-bridge-tx">
                <b>Looking to hire a tractor or field workers?</b>
                <small>Tractor ploughing, harvesters and farm labour teams are booked on <b>Work</b>.</small>
              </div>
              <button
                type="button"
                className="zk-btn sec zmv-btn-sm"
                onClick={() => (ctx?.openArea ? ctx.openArea("work") : say("Navigating to Work pillar..."))}
              >
                Open Work →
              </button>
            </div>
          </ZCard>

          <ZField label="Crop / Produce">
            <ZChips scroll items={CROPS} value={crop} onChange={setCrop} />
          </ZField>

          <ZField label="Quantity">
            <div className="zf-two" style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 10 }}>
              <ZInput
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder="e.g. 25"
                maxLength={8}
              />
              <ZChips
                items={[
                  ["quintal", "Quintal"],
                  ["bags", "Bags"],
                  ["tonnes", "Tonnes"],
                ]}
                value={unit}
                onChange={setUnit}
              />
            </div>
          </ZField>

          <ZCard pad={false}>
            <div style={{ padding: "12px 14px" }}>
              <ZField label="Pick up from (Village or Field)">
                <ZInput
                  value={from}
                  maxLength={100}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="Village name, survey number or field landmark"
                />
              </ZField>
            </div>
            <div style={{ borderTop: "1px solid var(--z-line)", padding: "12px 14px" }}>
              <ZField label="Take to (Mandi, Storage or Buyer)">
                <ZInput
                  value={to}
                  maxLength={100}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="Mandi name, APMC yard, cold store or buyer"
                />
              </ZField>
            </div>
          </ZCard>

          <ZField label="Vehicle type">
            <ZRadio items={VEHICLES} value={veh} onChange={setVeh} />
          </ZField>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: 0 }}>
              <span className="zk-rt">
                <b>Cold chain transport</b>
                <small>Refrigerated transport for perishables — Not available in this pilot</small>
              </span>
              <ZToggle on={false} disabled label="Cold chain" />
            </div>
          </ZCard>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: isScheduled ? "1px solid var(--z-line)" : 0 }}>
              <span className="zk-rt">
                <b>Schedule for harvest day</b>
                <small>{isScheduled ? "Advance harvest booking" : "Immediate transport"}</small>
              </span>
              <ZToggle on={isScheduled} onChange={setIsScheduled} label="Schedule harvest pickup" />
            </div>
            {isScheduled && (
              <div className="zk-row" style={{ borderBottom: 0 }}>
                <span className="zf-ic">{ZI.calendar}</span>
                <span className="zk-rt"><b>Loading time</b></span>
                <input
                  type="datetime-local"
                  className="zk-input"
                  style={{ width: "auto" }}
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                  aria-label="Harvest pickup date and time"
                />
              </div>
            )}
          </ZCard>

          <ZNote icon={ZI.shield}>
            On arrival at the Mandi or storage facility, the receiver verifies weight slips and confirms delivery on the trip receipt.
          </ZNote>

          <ZBtn onClick={handleRequest}>
            Request Produce Transport
          </ZBtn>
        </>
      )}
    </Screen>
  );
}

export const AG08 = CROP01;
export const M15 = CROP01;

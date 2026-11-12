import { usePreviewRequest } from "./previewRequests.jsx";
// HOWDI Zen V2 — MOVE: GOODS01 (M14) Goods & Freight Transportation
import { useState } from "react";
import { ZI, ZCard, ZRow, ZBtn, ZChips, ZField, ZInput, ZRadio, ZNote, ZPreviewBanner, ZToggle } from "../ZenKit.jsx";
import { RI, rupee } from "../roles/rolesShared.jsx";
import { Screen, useMove, PREVIEW_MSG, rup } from "./moveCore.jsx";

const GOODS_VEHICLES = [
  { id: "mini", name: "Mini Truck (Tata Ace)", cap: "Up to 750 kg", deck: "5.5 ft", baseRate: 450, perKm: 18, desc: "Appliances, single room shifting, furniture" },
  { id: "pickup", name: "Pickup Van (Bolero Maxi)", cap: "Up to 1.5 tonne", deck: "8 ft", baseRate: 850, perKm: 24, desc: "Commercial cargo, hardware, wholesale boxes" },
  { id: "canter", name: "Canter / 407", cap: "Up to 3.5 tonne", deck: "14 ft", baseRate: 1600, perKm: 34, desc: "Full house shifting, heavy machinery, bulk pallets" },
];

const GOODS_CATEGORIES = [
  ["furniture", "Furniture"],
  ["electronics", "Electronics"],
  ["retail", "Retail Boxes"],
  ["hardware", "Hardware & Pipes"],
  ["household", "Home Shifting"],
  ["industrial", "Industrial Goods"],
  ["other", "Other Cargo"],
];

const HELPER_OPTIONS = [
  ["none", "Driver only", "Driver drives only; loading done by sender/receiver"],
  ["one", "1 Helper (+ ₹300)", "Assists with lifting and moving items"],
  ["two", "2 Helpers (+ ₹600)", "Full heavy item loading and unloading team"],
];

const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => {
  const d = new Date(Date.now() + 3600e3);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export function GOODS01({ go, back, say }) {
  const requestPreview = usePreviewRequest(go, say);
  const { config, draft } = useMove();
  const [veh, setVeh] = useState("mini");
  const [cat, setCat] = useState("furniture");
  const [from, setFrom] = useState(draft.pickup || `Current location · ${config?.zone || "Bengaluru"}`);
  const [to, setTo] = useState("");
  const [helper, setHelper] = useState("none");
  const [hasLift, setHasLift] = useState(true);
  const [isScheduled, setIsScheduled] = useState(false);
  const [when, setWhen] = useState(whenDefault);

  const selectedVeh = GOODS_VEHICLES.find((v) => v.id === veh) || GOODS_VEHICLES[0];
  const helperCost = helper === "one" ? 300 : helper === "two" ? 600 : 0;
  const estimatedFare = selectedVeh.baseRate + helperCost;

  const handleRequest = () => {
    if (!to.trim() || to.trim().length < 4) {
      say("Enter a delivery address of at least 4 characters.");
      return;
    }
    requestPreview({
      serviceType: "goods",
      payload: { vehicle_type: veh, helper_count: helper === "two" ? 2 : helper === "one" ? 1 : 0, has_lift: hasLift },
      title: `Freight · ${selectedVeh.name}`,
      vehicle: selectedVeh.name,
      from,
      to,
      fare: estimatedFare,
      scheduled: isScheduled ? when : null,
    });
  };

  return (
    <Screen id="GOODS01" kicker="MOVE · GOODS & FREIGHT" title="Move Goods & Freight" onBack={back} needsData={false}>
      {() => (
        <>
          <ZPreviewBanner>Preview — Intra-city goods and freight transport. Rates, vehicles and loading helpers are sample preview estimates.</ZPreviewBanner>

          <ZCard pad={false}>
            <div style={{ padding: "12px 14px" }}>
              <ZField label="Pickup address">
                <ZInput value={from} onChange={(e) => setFrom(e.target.value)} placeholder="From address or warehouse" maxLength={120} />
              </ZField>
            </div>
            <div style={{ borderTop: "1px solid var(--z-line)", padding: "12px 14px" }}>
              <ZField label="Delivery destination">
                <ZInput value={to} onChange={(e) => setTo(e.target.value)} placeholder="Drop address or recipient shop" maxLength={120} />
              </ZField>
            </div>
          </ZCard>

          <div className="zmv-section-head">
            <span className="zmv-h3">Select Vehicle</span>
            <small className="muted">Match load size & capacity</small>
          </div>

          <div className="zmv-vl">
            {GOODS_VEHICLES.map((v) => {
              const on = veh === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`zmv-vo${on ? " on" : ""}`}
                  onClick={() => setVeh(v.id)}
                >
                  <span className="ic">{RI.truck}</span>
                  <span className="tx">
                    <b>{v.name}</b>
                    <small>{v.cap} · {v.deck} deck · {v.desc}</small>
                  </span>
                  <span className="pr">₹ {v.baseRate}</span>
                </button>
              );
            })}
          </div>

          <ZField label="Category of goods">
            <ZChips scroll items={GOODS_CATEGORIES} value={cat} onChange={setCat} />
          </ZField>

          <ZField label="Loading & unloading assistance">
            <ZRadio items={HELPER_OPTIONS} value={helper} onChange={setHelper} />
          </ZField>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: 0 }}>
              <span className="zk-rt">
                <b>Service elevator / Lift access</b>
                <small>{hasLift ? "Elevator available at both ends" : "Stairs only — may require extra handling time"}</small>
              </span>
              <ZToggle on={hasLift} onChange={setHasLift} label="Elevator available" />
            </div>
          </ZCard>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: isScheduled ? "1px solid var(--z-line)" : 0 }}>
              <span className="zk-rt">
                <b>Schedule for later</b>
                <small>{isScheduled ? "Advance booking" : "Immediate dispatch"}</small>
              </span>
              <ZToggle on={isScheduled} onChange={setIsScheduled} label="Schedule for later" />
            </div>
            {isScheduled && (
              <div className="zk-row" style={{ borderBottom: 0 }}>
                <span className="zf-ic">{ZI.calendar}</span>
                <span className="zk-rt"><b>Pickup time</b></span>
                <input
                  type="datetime-local"
                  className="zk-input"
                  style={{ width: "auto" }}
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                  aria-label="Scheduled pickup time"
                />
              </div>
            )}
          </ZCard>

          <ZNote icon={ZI.shield}>
            Drivers carry verified commercial freight licences. Goods in transit are recorded with start and delivery photos.
          </ZNote>

          <ZBtn onClick={handleRequest}>
            Request {selectedVeh.name.split(" ")[0]} · ₹ {estimatedFare}
          </ZBtn>
        </>
      )}
    </Screen>
  );
}

export const M14 = GOODS01;

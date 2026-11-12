// HOWDI Zen V2 — MOVE: TRACK01 (M18) Unified Active Service & Delivery Tracking
import { useState } from "react";
import { ZI, ZCard, ZRow, ZBtn, ZSteps, ZNote, ZPill, ZPreviewBanner } from "../ZenKit.jsx";
import { RI } from "../roles/rolesShared.jsx";
import { Screen, RouteMap, PinBoxes, useMove, SAFETY_MSG, rup } from "./moveCore.jsx";

const SERVICE_LABELS = {
  ride: "Passenger Ride",
  parcel: "Send Items / Courier",
  goods: "Goods & Freight",
  crop: "Crop & Produce Transport",
  machinery: "Machinery Flatbed Carrier",
  medical: "Medical Patient Transfer",
};

export function TRACK01({ go, back, say, params }) {
  const { draft } = useMove();
  const [step, setStep] = useState(2); // 0: Requested, 1: Assigned, 2: On the way, 3: In transit, 4: Completed
  const [sosSheet, setSosSheet] = useState(false);

  const serviceType = params?.serviceType || "ride";
  const title = params?.title || SERVICE_LABELS[serviceType] || "Active Service";
  const from = params?.from || draft.pickup || "Pickup point";
  const to = params?.to || draft.destination || "Destination";
  const vehicle = params?.vehicle || "Assigned partner";
  const pin = params?.pin || "4821";

  const steps = ["Requested", "Assigned", "On way", "In transit", "Complete"];

  return (
    <Screen id="TRACK01" kicker="MOVE · ACTIVE SERVICE" title={title} onBack={back} needsData={false}>
      {() => (
        <>
          <ZPreviewBanner>Preview — Active service tracking demo. Driver positions and status updates are simulated preview events.</ZPreviewBanner>

          <ZCard pad={false}>
            <div className="zmv-active-status-bar">
              <span className="zmv-service-pill">{SERVICE_LABELS[serviceType] || "Active transport"}</span>
              <ZPill tone="green">SIMULATED PREVIEW</ZPill>
            </div>
            <div style={{ padding: "10px 14px 14px" }}>
              <ZSteps steps={steps} current={step} />
            </div>
          </ZCard>

          <RouteMap from={from} to={to} dotted pill="In progress · Preview" />

          {/* Verification PIN card */}
          <ZCard className="zmv-pincard">
            <span className="zmv-kick">SAMPLE PIN — NOT VALID FOR PICKUP</span>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <div>
                <b style={{ fontSize: 16 }}>Start PIN</b>
                <small className="muted" style={{ display: "block" }}>Demonstration only. No pickup is arranged.</small>
              </div>
              <PinBoxes value={pin} />
            </div>
          </ZCard>

          {/* Partner & Vehicle details */}
          <ZCard pad={false}>
            <div className="zmv-vl" style={{ padding: "12px 14px" }}>
              <div className="zmv-who">
                <span className="ic" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--z-tile)", display: "grid", placeItems: "center" }}>
                  {serviceType === "crop" || serviceType === "machinery" ? RI.tractor : serviceType === "goods" ? RI.truck : ZI.car}
                </span>
                <div className="n">
                  <b>{vehicle}</b>
                  <small>Sample partner and vehicle — no driver is assigned</small>
                </div>
              </div>
              {params?.scheduled && (
                <div style={{ marginTop: 10, fontSize: 13, color: "var(--z-ink2)" }}>
                  {ZI.clock} <b>Scheduled for:</b> {new Date(params.scheduled).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </div>
              )}
            </div>
            <div style={{ borderTop: "1px solid var(--z-line)", padding: "10px 14px" }}>
              <ZRow tile={false} icon={ZI.pin} title={from} sub="Pickup location" />
              <ZRow tile={false} icon={ZI.nav} title={to} sub="Destination" />
            </div>
          </ZCard>

          {/* Safety and contact actions */}
          <div className="zmv-safe">
            <button type="button" className="sos" onClick={() => say(SAFETY_MSG)}>
              {ZI.shield}
              <span>Emergency SOS</span>
            </button>
            <button type="button" onClick={() => say("Share trip — simulated link copied")}>
              {ZI.share}
              <span>Share Status</span>
            </button>
            <button type="button" onClick={() => say("Call driver — preview dialer not connected")}>
              {ZI.phone}
              <span>Call Partner</span>
            </button>
          </div>

          <ZBtn kind="sec" onClick={() => { say("Simulating status advance..."); setStep((s) => Math.min(4, s + 1)); }}>
            Simulate Next Status Step ({steps[Math.min(4, step + 1)]})
          </ZBtn>

          <ZBtn kind="ghost" onClick={back}>
            Return to Move Home
          </ZBtn>
        </>
      )}
    </Screen>
  );
}

export const M18 = TRACK01;

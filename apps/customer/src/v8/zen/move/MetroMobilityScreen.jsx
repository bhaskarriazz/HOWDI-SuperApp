// HOWDI Zen V2 — MOVE: METRO01 (M13) Metro Mobility & Multimodal Transit
import { useState } from "react";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips, ZInput, ZSearch, ZNote, ZPill, ZPreviewBanner } from "../ZenKit.jsx";
import { Screen, useMove, PREVIEW_MSG } from "./moveCore.jsx";

const METRO_LINES = [
  { id: "purple", name: "Purple Line", route: "Whitefield ↔ Challaghatta", freq: "Every 4 mins", status: "Normal service", color: "#6A1B9A", next: "2 mins" },
  { id: "green", name: "Green Line", route: "Nagasandra ↔ Silk Institute", freq: "Every 5 mins", status: "Normal service", color: "#2E7D32", next: "4 mins" },
  { id: "yellow", name: "Yellow Line", route: "RV Road ↔ Bommasandra", freq: "Every 7 mins", status: "Testing / Pilot", color: "#F57F17", next: "6 mins" },
  { id: "blue", name: "Blue Line (Airport)", route: "Central Silk Board ↔ KIAL", freq: "Under construction", status: "Phase 2B", color: "#1565C0", next: "—" },
];

const STATIONS = [
  { name: "Majestic (Nadaprabhu Kempegowda)", lines: ["purple", "green"], interchange: true, dist: "1.8 km" },
  { name: "MG Road", lines: ["purple"], interchange: false, dist: "3.2 km" },
  { name: "Indiranagar", lines: ["purple"], interchange: false, dist: "5.1 km" },
  { name: "Baiyappanahalli", lines: ["purple"], interchange: false, dist: "7.4 km" },
  { name: "Yeshwanthpur", lines: ["green"], interchange: false, dist: "4.8 km" },
  { name: "Jayanagar", lines: ["green"], interchange: false, dist: "6.0 km" },
  { name: "Whitefield (Kadugodi)", lines: ["purple"], interchange: false, dist: "18.2 km" },
  { name: "Silk Board", lines: ["yellow", "blue"], interchange: true, dist: "9.5 km" },
];

export function METRO01({ go, back, say }) {
  const { draft, setDraft } = useMove();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("stations");
  const [selectedStation, setSelectedStation] = useState(null);

  const filtered = STATIONS.filter((s) => !q.trim() || s.name.toLowerCase().includes(q.toLowerCase().trim()));

  const connectToStation = (station) => {
    setDraft({ destination: `${station.name} Metro Station` });
    go("M02");
  };

  return (
    <Screen id="METRO01" kicker="MOVE · METRO & TRANSIT" title="Metro Mobility" onBack={back} needsData={false}>
      {() => (
        <>
          <ZPreviewBanner>Sample Metro routes, timetables and departures. No live transit feed is connected. Tickets and smart card integration are unavailable.</ZPreviewBanner>

          <ZCard pad={false}>
            <div className="zmv-multimodal-banner">
              <span className="zmv-multimodal-ic">{ZI.nav}</span>
              <div className="zmv-multimodal-tx">
                <b>Multimodal First/Last Mile</b>
                <small>Book an Auto or Bike directly to or from your nearest Metro station for seamless end-to-end travel.</small>
              </div>
            </div>
          </ZCard>

          <ZChips
            value={tab}
            onChange={setTab}
            items={[
              ["stations", "Stations & First-Mile"],
              ["lines", "Metro Lines & Frequency"],
              ["ticket", "Smart Card & QR Ticket"],
            ]}
          />

          {tab === "stations" && (
            <>
              <ZSearch value={q} onChange={setQ} placeholder="Search metro station or landmark" />

              <div className="zmv-section-head">
                <span className="zmv-h3">Nearby Stations</span>
                <small className="muted">{filtered.length} found</small>
              </div>

              <ZList>
                {filtered.map((s) => (
                  <ZRow
                    key={s.name}
                    icon={
                      <span className="zmv-metro-badge" style={{ background: s.interchange ? "#4A148C" : "#1A237E" }}>
                        M
                      </span>
                    }
                    title={<button type="button" style={{ background: "none", border: 0, padding: 0, color: "inherit", font: "inherit", textAlign: "inherit", cursor: "pointer" }} onClick={() => setSelectedStation(s)}>{s.name}</button>}
                    sub={`${s.lines.map((l) => METRO_LINES.find((x) => x.id === l)?.name || l).join(" · ")}${s.interchange ? " (Interchange)" : ""} · ${s.dist}`}
                    right={
                      <button
                        type="button"
                        className="zk-btn sec zmv-btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          connectToStation(s);
                        }}
                      >
                        Auto to Station
                      </button>
                    }
                    chev
                  />
                ))}
              </ZList>

              {selectedStation && (
                <ZCard>
                  <div className="zmv-station-detail">
                    <div className="zmv-who">
                      <span className="zmv-metro-badge big">M</span>
                      <div className="n">
                        <b>{selectedStation.name}</b>
                        <small>Sample distance: {selectedStation.dist}</small>
                      </div>
                    </div>
                    <div className="zmv-btn-row">
                      <ZBtn kind="sec" onClick={() => connectToStation(selectedStation)}>
                        Book Auto to {selectedStation.name.split(" ")[0]}
                      </ZBtn>
                      <ZBtn full={false} kind="ghost" onClick={() => setSelectedStation(null)}>
                        Dismiss
                      </ZBtn>
                    </div>
                  </div>
                </ZCard>
              )}
            </>
          )}

          {tab === "lines" && (
            <div className="zmv-lines-list">
              {METRO_LINES.map((l) => (
                <ZCard key={l.id} pad={false}>
                  <div className="zmv-line-card" style={{ borderLeft: `6px solid ${l.color}` }}>
                    <div className="zmv-line-h">
                      <span className="zmv-line-title" style={{ color: l.color }}>{l.name}</span>
                      <ZPill tone={l.status.includes("Normal") ? "green" : "ink"}>Sample: {l.status}</ZPill>
                    </div>
                    <div className="zmv-line-route">{l.route}</div>
                    <div className="zmv-line-meta">
                      <span>Sample frequency: <b>{l.freq}</b></span>
                      {l.next !== "—" && <span>Sample next train: <b>{l.next}</b></span>}
                    </div>
                  </div>
                </ZCard>
              ))}
              <ZNote icon={ZI.clock}>Operating hours: 05:00 AM – 11:30 PM on all operational lines. First & last train times vary slightly by terminal.</ZNote>
            </div>
          )}

          {tab === "ticket" && (
            <>
              <ZCard pad={false}>
                <div className="zmv-smartcard">
                  <div className="zmv-sc-top">
                    <span className="zmv-sc-logo">HOWDI TRANSIT PASS</span>
                    <span className="zmv-sc-chip" />
                  </div>
                  <div className="zmv-sc-mid">
                    <span className="zmv-sc-lbl">Stored Value Balance</span>
                    <b className="zmv-sc-bal">₹ 240.00</b>
                  </div>
                  <div className="zmv-sc-bot">
                    <span>Card No: •••• 8842</span>
                    <span>NCMC Compatible</span>
                  </div>
                </div>
              </ZCard>

              <div className="zmv-btn-row">
                <ZBtn kind="sec" onClick={() => say("Top up — preview, payment gateway not integrated")}>
                  Recharge Transit Card
                </ZBtn>
                <ZBtn onClick={() => say("QR Ticket — preview, mobile ticketing server not connected")}>
                  Generate Single Journey QR
                </ZBtn>
              </div>

              <ZNote icon={ZI.shield}>
                HOWDI Transit supports National Common Mobility Card (NCMC) standards and AFC QR ticketing across Indian metro systems.
              </ZNote>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

export const M13 = METRO01;

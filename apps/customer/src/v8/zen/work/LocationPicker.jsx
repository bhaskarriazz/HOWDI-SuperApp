// MAPPLS-FE-01 — reusable location picker for the Work booking sheet (React 19).
// MOCK ONLY: no GPS prompt is made, no Mappls call, no map tiles. "Use my location" runs a simulated outcome.
// What leaves this component is `onResolve({ areaText, source })` — the general area only. Accuracy stays local and is
// shown for information; coordinates are never produced here.
import { useEffect, useReducer, useRef, useState } from "react";
import * as L from "./locationLogic.mjs";
import { MOCK_AREAS, MOCK_LABEL, SCENARIOS, simulateLocation, areaById } from "./mockLocationProvider.mjs";

const MESSAGES = {
  [L.STATES.DENIED]: "Location access was declined. Choose an area below or type it.",
  [L.STATES.UNAVAILABLE]: "Location isn't available right now. Choose an area below or type it.",
  [L.STATES.TIMEOUT]: "Finding your location took too long. Choose an area below or type it.",
};

// Mock picker is shown only in builds made with VITE_WORK_MOCK_LOCATION=1 (test/preview builds). Default production builds hide it.
export const MOCK_AREA_PICKER = import.meta.env.VITE_WORK_MOCK_LOCATION === "1";

export function LocationPicker({ onResolve, initialArea = "", mockScenario = "granted" }) {
  const [state, dispatch] = useReducer(L.reduce, L.STATES.IDLE);
  const [suggested, setSuggested] = useState(null); // { areaId, accuracyM } — display only, never returned upward
  const [selected, setSelected] = useState("");
  const [manual, setManual] = useState(initialArea);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const scenario = SCENARIOS.includes(mockScenario) ? mockScenario : "granted";

  const useMyLocation = async () => {
    dispatch({ type: L.EVENTS.ASK });
    const r = await simulateLocation(scenario);
    if (!alive.current) return;
    dispatch({ type: L.EVENTS.RESULT, status: r.status });
    if (r.status === "granted") {
      setSuggested({ areaId: r.areaId, accuracyM: r.accuracyM }); // suggestion only: the person confirms by choosing the area
    }
  };

  const chooseArea = (id) => {
    setSelected(id);
    setError("");
    const a = areaById(id);
    const out = a && L.resolvedArea(a.area, "mock");
    if (out) onResolve(out);
  };

  const useManual = () => {
    const out = L.resolvedArea(manual, "manual");
    if (!out) { setError(L.validateArea(manual).reason); return; }
    setError("");
    setSelected("");
    onResolve(out);
  };

  const showManual = state === L.STATES.MANUAL;
  const sugg = suggested && areaById(suggested.areaId);
  const approx = suggested && L.isApproximate(suggested.accuracyM);

  return (
    <div className="zw-locpick" data-testid="location-picker" aria-live="polite">
      <p className="zw-locpick-mock" role="note">{MOCK_LABEL}</p>

      {state !== L.STATES.GRANTED && (
        <button type="button" className="zw-mini" onClick={useMyLocation} disabled={state === L.STATES.REQUESTING}>
          {state === L.STATES.REQUESTING ? "Finding your area…" : "Use my location (mock)"}
        </button>
      )}

      {state === L.STATES.GRANTED && sugg && (
        <p className="zw-locpick-note">
          {approx ? "Approximate location. Please confirm your area below." : "Area found from your location."}
        </p>
      )}

      {MESSAGES[state] && <p className="zw-locpick-note" role="status">{MESSAGES[state]}</p>}

      <fieldset className="zw-locpick-list">
        <legend>Choose your area</legend>
        {MOCK_AREAS.map((a) => (
          <label key={a.id} className="zw-locpick-opt">
            <input type="radio" name="zw-area" value={a.id} checked={selected === a.id} onChange={() => chooseArea(a.id)} />
            <span>{a.label}: {a.area}</span>
            {suggested?.areaId === a.id && <small> (suggested)</small>}
          </label>
        ))}
      </fieldset>

      <div className="zw-locpick-manual">
        {!showManual && <button type="button" className="zw-mini" onClick={() => dispatch({ type: L.EVENTS.MANUAL })}>Type my area instead</button>}
        {showManual && (
          <>
            <label className="zk-fl" htmlFor="zw-locpick-text">Your area</label>
            <input id="zw-locpick-text" type="text" maxLength={80} value={manual} placeholder="e.g. Sample Nagar, Sample City"
              autoComplete="off" onChange={(e) => setManual(e.target.value)} />
            <button type="button" className="zw-mini" onClick={useManual}>Use this area</button>
          </>
        )}
        {error && <p className="zw-locpick-note" role="alert">{error}</p>}
      </div>
    </div>
  );
}

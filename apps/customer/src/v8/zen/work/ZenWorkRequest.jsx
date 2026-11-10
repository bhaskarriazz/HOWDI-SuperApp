// Zen Work — the request sheet that W03 "Book {name}" opens. It creates the booking through the existing works backend
// (POST /api/v8/works/bookings, the same route the older V8 booking page used) and returns the new booking code to W03.
// NO APPROVED FRAME — Zen-consistent proposal, founder visual approval pending. The frames (W02/W03) collect the service, the problem,
// the area, "when" and the price; the backend also needs one concrete open time and the exact address, so those are collected here.
// The exact address is private: the worker only sees it after they accept and the person chooses to share it (W04 consent step).
// Payment: always "pay after the job" — nothing is charged by the app (HPay / the payment gateway is not connected yet).
import { useEffect, useRef, useState } from "react";
import { saveDraft, loadDraft, clearDraft } from "./bookDraft.mjs";
import { ZSheet, ZChips, ZField, ZInput, ZArea, ZBtn, ZNote, ZKeyVal } from "../ZenKit.jsx";
import { LocationPicker, MOCK_AREA_PICKER } from "./LocationPicker.jsx";
import { API, useLoad, rupee, first, wname } from "./work-shared.jsx";
import * as B from "./bookLogic.mjs";

export function RequestSheet({ ctx, worker, summary: summaryIn, whenKey, area: areaIn, svcName, now, onClose, onDone, onSlotsChanged }) {
  const nm = first(wname(worker));
  const userId = ctx.user ? (ctx.user.public_username || ctx.user.id || "") : ""; // UI change-detection + sheet key only; NOT draft ownership
  const restored = useRef(loadDraft(worker.ref, ctx)).current; // WRK-DRAFT-001/003: ownership is the host ctx origin, not a mutable handle
  const sessionGenRef = useRef(0);
  const prevUser = useRef(userId);
  useEffect(() => {
    if (prevUser.current !== userId) {
      sessionGenRef.current += 1;
      // WRK-DRAFT-003: no blanket purge — the credential-free adapter clears a draft only when its live owner no longer matches.
      setAddress("");
      setPick("");
      setExtra({ landmark: "", pincode: "" });
      setProblem(null);
      prevUser.current = userId;
    }
  }, [userId]);
  const [service, setService] = useState(() => restored?.service || B.pickServiceCode(worker, svcName));
  const [slot, setSlot] = useState(restored?.slot || "");
  // Draft restore brings back only service, slot and area (policy). Problem, address, landmark and pincode are always typed again.
  const [summary, setSummary] = useState(summaryIn || ""); const [area, setArea] = useState(areaIn || restored?.area || "");
  const [address, setAddress] = useState(""); const [pick, setPick] = useState(""); // pick = id of the saved address in use ("" = typed by hand)
  const [extra, setExtra] = useState({ landmark: "", pincode: "" });
  const [problem, setProblem] = useState(null); const [sending, setSending] = useState(false);
  const key = useRef(B.newKey()); // one key per opened sheet: pressing Send again after an unconfirmed attempt can never create a second booking
  const inflight = useRef(false);
  const sl = useLoad(() => ctx.api(`${API}/workers/${encodeURIComponent(worker.ref)}/slots?days=7`), [worker.ref]);
  const ad = useLoad(async () => {
    const activeGen = ++sessionGenRef.current;
    const reqUser = userId;
    if (!ctx.user) {
      setPick("");
      setAddress("");
      setExtra({ landmark: "", pincode: "" });
      return [];
    }
    const list = await ctx.api("/api/addresses/me").then((j) => (Array.isArray(j?.addresses) ? j.addresses : [])).catch(() => []); // best effort: typing by hand always works
    
    // W4-R2: Session/generation validation before committing private address state.
    // If account switched or session generation bumped while request was in-flight, discard immediately!
    const curUser = ctx.user ? (ctx.user.public_username || ctx.user.id || "") : "";
    if (activeGen !== sessionGenRef.current || reqUser !== curUser || !ctx.user) {
      return [];
    }

    const home = B.pickHome(list);
    if (home) {
      setPick(String(home.id));
      setAddress(B.addressText(home));
      setArea((a) => a || B.areaFromAddress(home));
      setExtra({ landmark: home.landmark || "", pincode: /^\d{6}$/.test(String(home.pincode || "")) ? String(home.pincode) : "" });
    } else {
      setPick("");
      setAddress("");
      setExtra({ landmark: "", pincode: "" });
    }
    return list;
  }, [userId], { enabled: Boolean(ctx.user) });
  const saved = ad.data || [];
  const picked = B.pickSlots(sl.data, whenKey, now);
  const shown = (picked.exact ? picked.inWindow : picked.all).slice(0, 8);
  const slotIso = shown.some((s) => s.iso === slot) ? slot : shown[0]?.iso || ""; // the earliest open time is pre-selected
  const services = Array.isArray(worker.services) ? worker.services : [];
  const price = worker.price_from;
  const issue = B.requestProblem({ area, summary, address, startsAt: slotIso, service });
  // Inline messages appear only after a send attempt has been refused, and clear as soon as the field is fixed.
  const areaErr = problem && String(area || "").trim().length < 3 ? "Add your area, for example “Nayeem Nagar, Hanamkonda”." : "";

  const useSaved = (id) => {
    if (id === "new") { setPick(""); setAddress(""); setExtra({ landmark: "", pincode: "" }); return; }
    const a = saved.find((x) => String(x.id) === id); if (!a) return;
    setPick(id); setAddress(B.addressText(a)); setArea(B.areaFromAddress(a) || area); setExtra({ landmark: a.landmark || "", pincode: /^\d{6}$/.test(String(a.pincode || "")) ? String(a.pincode) : "" });
  };
  const send = async () => {
    if (sending || inflight.current) return;
    if (issue) { setProblem({ kind: "other", text: issue }); return; }
    if (!ctx.user) { // guests prepare the request freely; sign-in is needed only to send it
      saveDraft(worker.ref, { service, area, slot: slotIso }, ctx); // policy: only service, time and general area are kept
      setAddress("");
      setPick("");
      setExtra({ landmark: "", pincode: "" });
      setProblem({ kind: "info", text: "Sign in to send your request. We keep your service, time and area for this session. After you sign in, type your exact address and the problem again." }); ctx.requireLogin?.(); return;
    }
    setSending(true); setProblem(null); inflight.current = true;
    try {
      const j = await ctx.api(`${API}/bookings`, { method: "POST", body: B.buildBookingBody({ worker, service, startsAt: slotIso, area, summary, address, landmark: extra.landmark, pincode: extra.pincode, key: key.current }) });
      const code = j?.booking?.public_key;
      if (!code) { setProblem({ kind: "unconfirmed", text: "The server didn't return a booking code, so we can't tell if it was saved. Check your bookings in Work before trying again." }); setSending(false); inflight.current = false; return; }
      clearDraft(); onDone(code);
    } catch (e) {
      const p = B.bookingError(e, nm); setProblem(p); setSending(false); inflight.current = false;
      if (p.kind === "slot") { setSlot(""); await sl.reload(true); onSlotsChanged?.(); }
      if (p.kind === "signin") ctx.requireLogin?.();
    }
  };

  return (
    <ZSheet title={`Request ${nm}`} sub={`${nm} sees the service, area, time and price — not your address or phone.`} onClose={() => { if (!sending) { clearDraft(); onClose(); } }}>
      <div className="zw zw-req" data-testid="W03-request">
        <ZKeyVal rows={[["Worker", wname(worker)], ...(services.length === 1 ? [["Service", services[0].name]] : []), ...(summaryIn ? [["Problem", summaryIn.length > 70 ? `${summaryIn.slice(0, 69)}…` : summaryIn]] : []), ["Price", price != null ? `${rupee(price)} · fixed visit` : "Not set"], ["Payment", "After the job"]]} />
        {services.length > 1 && <ZField label="Service"><ZChips items={services.map((s) => [s.code, s.name])} value={service} onChange={setService} /></ZField>}
        {!summaryIn && <ZField label="What's the problem?"><ZArea rows={2} maxLength={600} value={summary} aria-required="true" aria-invalid={Boolean(problem) && summary.trim().length < 3} placeholder="e.g. Kitchen tap is leaking at the base" onChange={(e) => setSummary(e.target.value)} /></ZField>}
        <div className="zw" style={{ gap: 8 }}>
          <span className="zk-fl" id="zw-req-time">Pick a time</span>
          {sl.status === "loading" && <div className="zk-card" style={{ height: 44, opacity: 0.55 }} aria-busy="true" />}
          {sl.status === "error" && <><ZNote kind="err">Open times didn't load — {sl.error}</ZNote><ZBtn kind="sec" onClick={sl.reload}>Try again</ZBtn></>}
          {sl.status === "ready" && !shown.length && <ZNote kind="err">{nm} has no open times in the next 7 days. Go back and choose another worker.</ZNote>}
          {sl.status === "ready" && shown.length > 0 && <>
            {!picked.exact && whenKey && whenKey !== "now" && <ZNote kind="info">No open time in “{B.WHEN_LABEL[whenKey]}”. These are the next open times.</ZNote>}
            <div role="group" aria-labelledby="zw-req-time"><ZChips items={shown.map((s) => [s.iso, B.slotLabel(s.ms, now)])} value={slotIso} onChange={setSlot} /></div></>}
        </div>
        <ZField label="Your area" hint="Shown to the worker before they accept."><ZInput value={area} maxLength={80} placeholder="e.g. Nayeem Nagar, Hanamkonda" autoComplete="off" aria-required="true" aria-invalid={Boolean(areaErr)} aria-describedby={areaErr ? "zw-req-area-err" : undefined} onChange={(e) => setArea(e.target.value)} />{areaErr && <p id="zw-req-area-err" className="zw-field-err" role="alert">{areaErr}</p>}</ZField>
        {MOCK_AREA_PICKER && <details className="zw-req-areapick"><summary>Choose your area from a list</summary><LocationPicker initialArea={area} onResolve={(r) => setArea(r.areaText)} /></details>}
        <div className="zw" style={{ gap: 8 }}>
          {saved.length > 0 && <ZChips items={[...saved.map((a) => [String(a.id), a.label || "Saved address"]), ["new", "Another address"]]} value={pick || "new"} onChange={useSaved} />}
          <ZField label="Exact address" hint="Private. Only shared after you confirm the worker."><ZArea rows={2} maxLength={300} value={address} placeholder="House / flat number, street, landmark" autoComplete="street-address" aria-required="true" onChange={(e) => { setAddress(e.target.value); setPick(""); }} /></ZField>
        </div>
        <ZNote kind="lock">Your exact address stays private. {nm} only sees it after they accept and you choose to share it.</ZNote>
        <ZNote kind="info">You pay {nm} after the job. Card and HPay payments aren't connected yet, so nothing is charged in the app.</ZNote>
        {problem && <ZNote kind={problem.kind === "unconfirmed" || problem.kind === "info" ? "info" : "err"}>{problem.text}</ZNote>}
        <ZBtn disabled={sending || sl.status === "loading" || price == null} onClick={send}>{sending ? "Sending…" : `Send request to ${nm}`}</ZBtn>
        <small className="zw-fine">Nothing is booked until {nm} accepts. You can cancel for free before they arrive.</small>
      </div>
    </ZSheet>
  );
}

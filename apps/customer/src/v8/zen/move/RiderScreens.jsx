import { usePreviewRequest } from "./previewRequests.jsx";
import WalkingWellnessPanel from "./WalkingWellnessPanel.jsx";
import { useAccountStorageScope } from "../../account/accountStorageScope.mjs";
// MOVE rider screens: M01 Home · M02 Choose · M07 Send items · M08 Unavailable
import { useEffect, useRef, useState } from "react";
import { ZI, ZSeg, ZSearch, ZList, ZRow, ZCard, ZBtn, ZLink, ZNote, ZSheet, ZRadio, ZInput, ZField, ZChips, ZToggle, ZPreviewBanner, ZPill, useZen } from "../ZenKit.jsx";
import { RI } from "../roles/rolesShared.jsx";
import { groupCustomerRides, recentDestinations, savedAddressText } from "../../move/rideHome.mjs";
import { mapAddressesToPlaces } from "../../move/movePlaces.mjs";
import { moveActivityDestination } from "./moveActivity.mjs";
import { Screen, RouteMap, MoveMap, useMove, BASE, rup, shortPlace, PREVIEW_MSG, SAFETY_MSG, VEH_ICON, VEH_SUB, payLabel, isValidScheduleWindow } from "./moveCore.jsx";

const approvedApp = (data) => (data?.applications || []).find((a) => a.state === "approved");

const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => {
  const d = new Date(Date.now() + 3600e3);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export function M01({ go, say, ctx }) {
  const { config, data, activity, draft, setDraft } = useMove();
  const [dest, setDest] = useState("");
  const [sheet, setSheet] = useState(false);
  const [schedSheet, setSchedSheet] = useState(false);
  const [schedTime, setSchedTime] = useState(whenDefault);
  const [pk, setPk] = useState(draft.pickup);
  const [places, setPlaces] = useState({ items: [], loading: true, error: "" });

  const userId = ctx.user ? (ctx.user.public_username || ctx.user.id || "") : "";
  useEffect(() => {
    let off = false;
    if (!userId) {
      setPlaces({ items: [], loading: false, error: "" });
      return undefined;
    }
    setPlaces({ items: [], loading: true, error: "" });
    ctx.api("/api/addresses/me")
      .then((j) => !off && setPlaces({ items: mapAddressesToPlaces(j), loading: false, error: "" }))
      .catch((e) => !off && setPlaces({ items: [], loading: false, error: e?.message || "Saved addresses could not be loaded." }));
    return () => { off = true; };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const zone = config?.zone || "your area";
  const pickup = draft.pickup || `Current location · ${zone}`;
  const first = String(ctx.user?.name || ctx.user?.username || "").trim().split(/\s+/)[0];
  const choose = (addr) => {
    const a = String(addr || "").trim();
    if (a.length < 4) {
      say("Enter a destination of at least 4 characters.");
      return;
    }
    setDraft({ destination: a });
    go("M02");
  };
  const find = (re) => places.items.find((p) => re.test(p.name));
  const quick = [["Home", ZI.home, find(/home/i)], ["Work", ZI.briefcase, find(/work|office/i)]];
  const other = places.items.find((p) => !/home|work|office/i.test(p.name));
  if (other) quick.push([other.name, ZI.pin, other]);
  const groups = groupCustomerRides(data?.rides || []);
  const recents = recentDestinations(data?.rides || []);
  const women = (config?.modes || []).find((m) => m.name === "Women Special");
  const noService = config && !(config.modes || []).some((m) => m.enabled);
  const app = approvedApp(data);
  const rideSummary = activity?.rides?.status === "ready" ? activity.rides.items.find((item) => item.side === "customer") : null;
  const cur = rideSummary
    ? (groups.current.find((ride) => ride.code === rideSummary.code) || {
        code: rideSummary.code,
        state: rideSummary.state,
        quote: { vehicle_class: rideSummary.vehicle_class || "Ride" },
        title: rideSummary.title || "Active ride"
      })
    : activity?.rides?.status === "ready" ? null : groups.current[0];
  const openCurrentRide = () => {
    const destination = rideSummary && moveActivityDestination(rideSummary);
    if (destination) go(destination.screen, destination.params);
    else if (cur) go(cur?.state === "in_trip" ? "M04" : "M03", { code: cur.code });
  };

  return (
    <Screen
      id="M01"
      kicker={`MOVE · ${zone.toUpperCase()}`}
      title={first ? `Hi ${first}` : "Hi there"}
      right={
        <button
          type="button"
          className="zk-btn sec zmv-btn-sm"
          style={{ minHeight: 34, padding: "6px 12px", fontSize: 13, gap: 5 }}
          onClick={() => setSchedSheet(true)}
        >
          {ZI.clock} {draft.scheduled_at ? "Scheduled" : "Schedule"}
        </button>
      }
    >
      {() => (
        <>
          {ctx.user && !ctx.user.public_username && (
            <ZCard className="zmv-handle-banner" style={{ borderLeft: "4px solid var(--z-pri, #1f5af6)", marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <b style={{ display: "block", fontSize: 15, color: "var(--z-ink)" }}>Choose your public @username</b>
                  <span style={{ fontSize: 13, color: "var(--z-muted)" }}>Rides and deliveries use your public @username for safety and privacy.</span>
                </div>
                <ZBtn kind="pri" full={false} onClick={() => {
                  if (ctx.openAccount) ctx.openAccount("profile", { editHandle: true, returnTo: "move" });
                }}>Set @username</ZBtn>
              </div>
            </ZCard>
          )}

          {noService && (
            <ZCard className="zmv-empty">
              <h2>Rides aren’t open for booking right now</h2>
              <p>
                {config?.isDemo
                  ? "Move is in preview demo mode. Live matching and booking are unavailable on this host."
                  : `No vehicle class is enabled in ${zone} at the moment.`}
              </p>
              <ZBtn kind="sec" full={false} onClick={() => go("M08")}>
                See availability
              </ZBtn>
            </ZCard>
          )}

          {/* Active Services Card */}
          {cur && (
            <ZCard onClick={openCurrentRide}>
              <div className="zmv-ttl">
                <span className="zk-ric tile">{ZI.car}</span>
                <span className="zk-rt">
                  <b>{rideSummary || groups.current.length <= 1 ? "Current ride" : `${groups.current.length} current rides`}</b>
                  <small>{rideSummary?.vehicle_class || cur.quote?.vehicle_class} · {String(cur.state).replace("_", " ")} · View</small>
                </span>
                <span className="zk-rch">{ZI.chev}</span>
              </div>
            </ZCard>
          )}

          {draft.scheduled_at && (
            <ZCard pad={false}>
              <div className="zmv-sched-bar">
                <span className="zf-ic">{ZI.calendar}</span>
                <div style={{ flex: 1 }}>
                  <b>Scheduled Pickup:</b> {new Date(draft.scheduled_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </div>
                <button
                  type="button"
                  className="zk-btn ghost zmv-btn-sm"
                  onClick={() => setDraft({ scheduled_at: null })}
                >
                  Clear
                </button>
              </div>
            </ZCard>
          )}

          {/* Complete Services Hub Grid */}
          <div className="zmv-services-hub">
            <button type="button" className="zmv-hub-btn active" onClick={(event) => {
              event.currentTarget.closest('[data-testid="M01"]')?.querySelector(".zmv-ride-destination input")?.focus();
            }}>
              <span className="ic">{ZI.car}</span>
              <span className="tx"><b>Ride</b><small>Auto & Cab</small></span>
            </button>
            <button type="button" className="zmv-hub-btn" onClick={() => go("METRO01")}>
              <span className="ic" style={{ background: "#4A148C", color: "#fff" }}>M</span>
              <span className="tx"><b>Metro</b><small>Transit lines</small></span>
            </button>
            <button type="button" className="zmv-hub-btn" onClick={() => go("M07")}>
              <span className="ic">{ZI.send}</span>
              <span className="tx"><b>Send</b><small>Courier & food</small></span>
            </button>
            <button type="button" className="zmv-hub-btn" onClick={() => go("GOODS01")}>
              <span className="ic">{RI.truck}</span>
              <span className="tx"><b>Goods</b><small>Freight & cargo</small></span>
            </button>
            <button type="button" className="zmv-hub-btn" onClick={() => go("CROP01")}>
              <span className="ic">{RI.tractor}</span>
              <span className="tx"><b>Crops</b><small>Farm to Mandi</small></span>
            </button>
            <button type="button" className="zmv-hub-btn" onClick={() => go("MACH01")}>
              <span className="ic">{RI.tractor}</span>
              <span className="tx"><b>Machinery</b><small>Flatbed carrier</small></span>
            </button>
            <button type="button" className="zmv-hub-btn zmv-emb-hub" onClick={() => go("AMB01")}>
              <span className="ic" style={{ color: "var(--z-red)" }}>{ZI.alert}</span>
              <span className="tx"><b style={{ color: "var(--z-red)" }}>108 & Med</b><small>Patient transit</small></span>
            </button>
          </div>

          {/* Work Agricultural Machinery / Labour Handoff Banner */}
          <ZCard pad={false}>
            <div className="zmv-work-bridge">
              <span className="zmv-bridge-ic">{RI.tractor}</span>
              <div className="zmv-bridge-tx">
                <b>Need to hire a tractor or field workers?</b>
                <small>Hiring machinery to plough or harvest your fields is managed under <b>Work</b>.</small>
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

          {/* Primary Map Preview */}
          <MoveMap label="Map preview">
            <i className="zmv-dot" style={{ left: "50%", top: "50%" }} />
            <button
              type="button"
              className="zmv-mappill"
              style={{ left: 12, bottom: 12 }}
              onClick={() => {
                setPk(draft.pickup);
                setSheet(true);
              }}
              aria-label="Change pickup"
            >
              <i />
              {pickup}
            </button>
          </MoveMap>

          <ZSearch className="zmv-ride-destination" value={dest} onChange={setDest} onSubmit={choose} placeholder="Where to?" />

          <div className="zmv-quick">
            {quick.map(([label, ic, p]) => (
              <button key={label} type="button" onClick={() => (p ? choose(savedAddressText(p)) : ctx.openAccount?.("addresses"))}>
                {ic}
                {label}
              </button>
            ))}
          </div>

          {places.error && <ZNote kind="err">{places.error}</ZNote>}

          {recents.length ? (
            <ZList>
              {recents.map((r) => (
                <ZRow
                  key={r.address}
                  icon={ZI.clock}
                  title={shortPlace(r.address, 40)}
                  sub={r.address.includes(",") ? r.address.split(",").slice(1).join(",").trim() : undefined}
                  chev
                  onClick={() => choose(r.address)}
                />
              ))}
            </ZList>
          ) : (
            <ZNote>Your recent destinations will appear here after your first ride.</ZNote>
          )}

          <div className="zmv-ws">
            <span className="t">{ZI.shield}</span>
            <span>
              <b>Women Special</b>
              <small>{women?.enabled ? "Women drivers, women riders." : "Not available in this pilot yet."}</small>
            </span>
          </div>

          <ZList>
            <ZRow
              icon={ZI.clock}
              title="Walking & wellness"
              sub="Manual minutes & steps · device-only log"
              chev
              onClick={() => go("WALK01")}
            />
          </ZList>

          <ZLink onClick={() => go(app ? "M10" : "M09")}>Drive with HOWDI {ZI.chev}</ZLink>

          {/* Pickup Sheet */}
          {sheet && (
            <ZSheet
              title="Pickup point"
              sub="Pickup is a meeting-point text — live GPS isn’t connected in Preview."
              onClose={() => setSheet(false)}
            >
              <ZField label="Pickup meeting point">
                <ZInput
                  value={pk}
                  onChange={(e) => setPk(e.target.value)}
                  placeholder={`Current location · ${zone}`}
                  maxLength={120}
                />
              </ZField>
              <ZBtn
                onClick={() => {
                  setDraft({ pickup: pk.trim() });
                  setSheet(false);
                }}
              >
                Save pickup
              </ZBtn>
            </ZSheet>
          )}

          {/* Schedule Sheet */}
          {schedSheet && (
            <ZSheet
              title="Schedule a ride"
              sub="Book a ride 30 minutes to 7 days in advance."
              onClose={() => setSchedSheet(false)}
            >
              <ZField label="Pickup date and time">
                <input
                  type="datetime-local"
                  className="zk-input"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  aria-label="Schedule pickup time"
                />
              </ZField>
              <ZNote icon={ZI.clock}>
                Scheduling records a synthetic preview time only. No driver matching or real dispatch is arranged.
              </ZNote>
              <div className="zmv-btn-row">
                <ZBtn
                  onClick={() => {
                    setDraft({ scheduled_at: schedTime });
                    setSchedSheet(false);
                    say(`Scheduled for ${new Date(schedTime).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}`);
                  }}
                >
                  Set Scheduled Time
                </ZBtn>
                <ZBtn
                  kind="ghost"
                  onClick={() => {
                    setDraft({ scheduled_at: null });
                    setSchedSheet(false);
                  }}
                >
                  Leave Now (Instant)
                </ZBtn>
              </div>
            </ZSheet>
          )}
        </>
      )}
    </Screen>
  );
}

export function M02({ go, replace, back, ctx, say }) {
  const requestPreview = usePreviewRequest(go, say);
  const [testVehicle, setTestVehicle] = useState("Auto");
  const { config, draft, setDraft, act, refresh } = useMove();
  const [quotes, setQuotes] = useState({}); const [loading, setLoading] = useState(true); const [payOpen, setPayOpen] = useState(false);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [nonce, setNonce] = useState(0);
  const pickup = draft.pickup || `Current location · ${config?.zone || "your area"}`;
  const dest = draft.destination;
  const modes = (config?.modes || []).filter((m) => m.enabled);

  useEffect(() => {
    if (!dest) { replace("M01"); return undefined; }
    let off = false; setLoading(true); setErr("");
    Promise.all(modes.map(async (m) => {
      const q = await act("/quote", {
        mode: draft.scheduled_at ? "scheduled" : "instant",
        scheduled_at: draft.scheduled_at || undefined,
        zone: config.zone,
        pickup,
        destination: dest,
        vehicle_class: m.name,
        accessibility: "none",
        payment: draft.payment || "hpay_test",
      });
      return [m.name, q.ok ? { quote: q.json } : { error: q.error }];
    })).then((rows) => {
      if (off) return;
      setQuotes(Object.fromEntries(rows)); setLoading(false);
    });
    return () => { off = true; };
  }, [dest, pickup, config?.zone, draft.payment, draft.scheduled_at, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = quotes[draft.vehicle] || {};
  const q = sel.quote;
  const book = async () => {
    if (!q?.code) return;
    setBusy(true); setErr("");
    const b = await act("/bookings", {
      quote_code: q.code,
      request_key: crypto.randomUUID(),
      scheduled_at: draft.scheduled_at || undefined,
    });
    setBusy(false);
    if (!b.ok) { setErr(b.error); setNonce((n) => n + 1); return; }
    await refresh(true);
    replace("M03", { code: b.json?.ride?.code });
  };

  if (!modes.length && config?.preview) return <Screen id="M02" title="Synthetic Ride Test" onBack={back}>{() => <>
    <ZPreviewBanner>Internal synthetic workflow only. No real matching, driver, dispatch or payment is arranged. Bike and Women Special operational safety gates remain closed.</ZPreviewBanner>
    <RouteMap from={pickup} to={dest} dotted pill="Synthetic preview" />
    <ZRadio value={testVehicle} onChange={setTestVehicle} items={["Auto", "Cab", "Bike", "Women Special"].map(v => [v, v, "Synthetic records only; unavailable for real dispatch"])} />
    {draft.scheduled_at && <ZNote>Scheduled test: {new Date(draft.scheduled_at).toLocaleString()}</ZNote>}
    <ZBtn disabled={!dest} onClick={() => requestPreview({ serviceType:"ride", from:pickup, to:dest, scheduled:draft.scheduled_at, payload:{vehicle_class:testVehicle} })}>Create synthetic ride request</ZBtn>
  </>}</Screen>;
  return <Screen id="M02" title="Choose a ride" onBack={back}>{() => <>
    <RouteMap from={pickup} to={dest} dotted pill={draft.scheduled_at ? "Scheduled · Fixed fare" : "Fixed fare · Preview"} />

    {draft.scheduled_at && (
      <ZCard pad={false}>
        <div className="zmv-sched-bar">
          <span className="zf-ic">{ZI.calendar}</span>
          <div style={{ flex: 1 }}>
            <b>Scheduled Pickup:</b> {new Date(draft.scheduled_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
          </div>
          <button
            type="button"
            className="zk-btn ghost zmv-btn-sm"
            onClick={() => setDraft({ scheduled_at: null })}
          >
            Switch to Instant
          </button>
        </div>
      </ZCard>
    )}

    <ZCard pad={false}><div className="zmv-vl">{modes.map((m) => {
      const row = quotes[m.name]; const on = draft.vehicle === m.name;
      return <button key={m.name} type="button" className={`zmv-vo${on ? " on" : ""}`} disabled={row?.error} onClick={() => setDraft({ vehicle: m.name })}>
        <span className="ic">{VEH_ICON[m.name] || ZI.car}</span>
        <span className="tx"><b>{m.name}</b><small>{VEH_SUB[m.name] || m.detail || ""}</small></span>
        <span className="pr">{row?.quote ? rup(row.quote.fare?.total) : row?.error ? "Unavailable" : "…"}</span></button>;
    })}</div></ZCard>
    <div className="zmv-fixrow"><span>{ZI.shield}Fixed fare — no surge or meter</span>
      <button type="button" className="zmv-paychip" onClick={() => setPayOpen(true)}>{payLabel(draft.payment)} {ZI.chev}</button></div>
    {sel?.error && <ZNote kind="err">{sel.error}</ZNote>}{err && <ZNote kind="err">{err}</ZNote>}
    {q && <p className="zmv-fine">{q.cancellation} Quote expires {new Date(q.expires_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}.</p>}
    <ZBtn disabled={!q || busy || loading} onClick={book}>{busy ? "Booking…" : q ? `Book ${draft.vehicle} · ${rup(q.fare?.total)}` : loading ? "Checking fares…" : "No fare available"}</ZBtn>
    {payOpen && <ZSheet title="Payment" sub="Payment is checked again with the server for this fare." onClose={() => setPayOpen(false)}>
      <ZRadio value={draft.payment} onChange={(v) => { setDraft({ payment: v }); setPayOpen(false); }} items={[["hpay_test", "HPay Test", "Preview — no real charge, nothing is debited"], ["cash", "Cash", "Pay the driver at the end · test collection"]]} />
      <ZNote kind="lock">HPay is preview-only: no wallet debit or real payment happens. Selected: {payLabel(draft.payment)}.</ZNote></ZSheet>}
  </>}</Screen>;
}

export function M07({ go, back, say, ctx }) {
  const requestPreview = usePreviewRequest(go, say);
  const { config, draft } = useMove();
  const [to, setTo] = useState("");
  const [kind, setKind] = useState("parcel");
  const [rcv, setRcv] = useState("");
  const [phone, setPhone] = useState("");
  const [isScheduled, setIsScheduled] = useState(false);
  const [when, setWhen] = useState(whenDefault);

  const pickup = draft.pickup || `Current location${config?.zone ? ` · ${config.zone}` : ""}`;

  const handleBook = () => {
    if (!to.trim() || to.trim().length < 4) {
      say("Enter a delivery destination of at least 4 characters.");
      return;
    }
    requestPreview({
      serviceType: "parcel",
      payload: { package_kind: kind },
      title: `Courier · ${kind === "docs" ? "Documents" : kind === "food" ? "Food" : "Parcel (up to 10kg)"}`,
      vehicle: "Bike Courier",
      from: pickup,
      to,
      recipient: rcv || "Receiver",
      phone: phone || "Verified phone",
      pin: "3914",
      scheduled: isScheduled ? when : null,
    });
  };

  return <Screen id="M07" kicker="MOVE · COURIER" title="Send Items" onBack={back} needsData={false}>{() => <>
    <ZPreviewBanner>Preview — Send items parcel logistics. Deliveries and vehicle tracking are preview simulations.</ZPreviewBanner>
    <ZCard pad={false}>
      <ZRow tile={false} icon={<i className="zmv-dot" style={{ position: "static", transform: "none" }} />} title={pickup} sub="From (Pickup)" />
      <div style={{ borderTop: "1px solid var(--z-line)", padding: "10px 14px 12px" }}>
        <ZField label="To (Drop address)"><ZInput value={to} onChange={(e) => setTo(e.target.value)} placeholder="Drop address, apartment or landmark" maxLength={120} /></ZField>
      </div>
    </ZCard>
    <h2 className="zmv-h3">What are you sending?</h2>
    <ZChips value={kind} onChange={setKind} items={[["docs", "Documents"], ["food", "Food"], ["parcel", "Parcel up to 10 kg"]]} />
    <ZCard>
      <ZField label="Receiver name" hint="Receiver receives delivery PIN. Real phone numbers are masked.">
        <ZInput value={rcv} onChange={(e) => setRcv(e.target.value)} placeholder="Receiver’s name" maxLength={60} />
      </ZField>
      <div style={{ marginTop: 10 }}>
        <ZField label="Receiver mobile number (optional)">
          <ZInput inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile" />
        </ZField>
      </div>
    </ZCard>

    <ZCard pad={false}>
      <div className="zk-row" style={{ borderBottom: isScheduled ? "1px solid var(--z-line)" : 0 }}>
        <span className="zk-rt">
          <b>Schedule delivery</b>
          <small>{isScheduled ? "Advance courier booking" : "Instant pickup & delivery"}</small>
        </span>
        <ZToggle on={isScheduled} onChange={setIsScheduled} label="Schedule delivery" />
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
            aria-label="Courier pickup time"
          />
        </div>
      )}
    </ZCard>

    <div className="zmv-fixrow">
      <span>{ZI.lock}Fixed fare · Bike courier (₹ 65)</span>
      <span className="pr" style={{ fontWeight: 800 }}>₹ 65</span>
    </div>

    <ZBtn onClick={handleBook}>Request Courier · ₹ 65</ZBtn>
    <ZLink onClick={() => go("M08")}>Why isn’t live booking open? {ZI.chev}</ZLink>
  </>}</Screen>;
}

export function M08({ back, say, ctx }) {
  const { config } = useMove(); const z = useZen();
  const zone = config?.zone || "your area";
  return <Screen id="M08" kicker="MOVE" title="Rides & Send items" needsData={false}>{() => <>
    <ZPill className="zmv-zonepill">{ZI.pin} {zone}</ZPill>
    <ZCard><MoveMap label="Map preview"><span className="zmv-mappill" style={{ left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 64, height: 64, borderRadius: "50%", justifyContent: "center", color: "var(--z-cobalt)" }}>{ZI.clock}</span></MoveMap>
      <div style={{ textAlign: "center", padding: "14px 4px 4px" }}><h2 className="zmv-h3" style={{ fontSize: 21 }}>Move is coming to {zone} soon</h2><p className="zmv-fine" style={{ fontSize: 14, marginTop: 8 }}>Rides and Send items are not open in your area yet. We’ll tell you the day they start.</p></div></ZCard>
    <ZBtn icon={ZI.bell} onClick={() => say(PREVIEW_MSG + " — alerts can’t be saved yet")}>Notify me</ZBtn>
    <ZLink style={{ textAlign: "center" }} onClick={() => ctx.openArea?.("work")}>Use Work for local transport help {ZI.chev}</ZLink>
    {z.depth > 1 && <ZLink onClick={back}>Back</ZLink>}
  </>}</Screen>;
}

export function WALK01({ go, back, ctx }) {
  const { scope, loading, sessionEpoch, isCurrentSession } = useAccountStorageScope(ctx);
  return (
    <Screen id="WALK01" kicker="MOVE" title="Walking & wellness" onBack={back} needsData={false}>
      {() => (
        <div style={{ padding: "8px 0" }}>
          {loading ? (
            <p role="status" style={{ padding: 16 }}>Loading walking log…</p>
          ) : (
            <WalkingWellnessPanel
              accountKey={scope}
              sessionEpoch={sessionEpoch}
              isCurrentSession={isCurrentSession}
            />
          )}
        </div>
      )}
    </Screen>
  );
}

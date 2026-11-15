// Kisan K01–K04. K01 reads the person's own Kisan profile (language, area). No mandi, machinery or voice-lesson service exists yet:
// K01 says so plainly; K02–K04 remain SAMPLE previews in Preview-labelled cards, and bookings / listings / playback never claim success.
import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS } from "../../../howdiNewPrefs.js";
import { useLifecycle } from "../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../lifecycle/LifecycleStatus.jsx";
import { S, PreviewTag, ZPreviewBanner, PREVIEW_MSG, SecH, RoleChip, userName, RI, rupee } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips, ZSeg, ZField, ZInput, ZNote, ZProgress, ZSheet } from "../ZenKit.jsx";
import { settleIfCurrent } from "../../connect/connect-request-gate.mjs";

export { settleIfCurrent };

export function getKisanScope(ctx) {
  if (!ctx) return "anon:signed_out:0";
  const user = ctx.user;
  const username = user?.username || user?.public_username || user?.handle || (user ? String(user.id || user.user_id || "user") : "anon");
  const epoch = ctx.authEpoch ?? 0;
  const boundary = ctx.sessionBoundary || ctx.authPhase || (ctx.user ? "authed" : "signed_out");
  return `${username}:${boundary}:${epoch}`;
}

const MANDI = {
  Cotton: [["Sample mandi A", "Your mandi · 4 km", 7150, 50], ["Sample mandi B", "46 km", 7210, -30], ["Sample mandi C", "62 km", 7080, 20]],
  Paddy: [["Sample mandi A", "Your mandi · 4 km", 2203, 12], ["Sample mandi B", "46 km", 2190, -8], ["Sample mandi C", "62 km", 2215, 5]],
  Maize: [["Sample mandi A", "Your mandi · 4 km", 2090, 10], ["Sample mandi B", "46 km", 2110, 15], ["Sample mandi C", "62 km", 2075, -5]],
  Chilli: [["Sample mandi A", "Your mandi · 4 km", 16800, 200], ["Sample mandi B", "46 km", 17100, -150], ["Sample mandi C", "62 km", 16650, 90]],
};

// Kisan Home reads the person's own Kisan profile (language, area) on the shared lifecycle: loading, slow, offline,
// server error, session ended and Try again all use the approved messages. No mandi, crop-calendar, machinery or voice
// service exists yet, so those cards say so plainly instead of showing sample figures. Sub-screens K02–K04 stay labelled previews.
export function useKisanProfile(ctx) {
  const currentScope = getKisanScope(ctx);
  const scopeRef = useRef(currentScope);
  scopeRef.current = currentScope;

  const [profileScope, setProfileScope] = useState(currentScope);
  const [fencedProfile, setFencedProfile] = useState(null);

  const activeAbortRef = useRef(null);
  const life = useLifecycle({ kind: "read", method: "GET", signedIn: Boolean(ctx?.user) });

  // 1. Synchronous state reset on account/session scope change (switching Account A -> B or logout)
  if (currentScope !== profileScope) {
    setProfileScope(currentScope);
    setFencedProfile(null);
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }

  const load = useCallback(() => {
    const reqScope = scopeRef.current;
    if (!ctx?.user) {
      setFencedProfile(null);
      return Promise.resolve({ ok: false, status: 0, json: {} });
    }
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    const ctl = new AbortController();
    activeAbortRef.current = ctl;

    return life.run(async (signal) => {
      const onAbort = () => ctl.abort();
      signal?.addEventListener?.("abort", onAbort);
      try {
        const fetchPromise = fetch(`${ctx.apiBase || ""}/api/kisan/profile`, {
          headers: ctx.headers ? ctx.headers() : {},
          signal: ctl.signal,
        }).then(async (r) => {
          const json = await r.json().catch(() => ({}));
          return { ok: r.ok, status: r.status, json, scope: reqScope };
        });

        // Request-start vs settlement fencing: stale in-flight response never settles if scope changed
        const gated = settleIfCurrent(reqScope, () => scopeRef.current, fetchPromise);
        const res = await gated;
        if (scopeRef.current === reqScope && res?.ok) {
          setFencedProfile(res.json?.profile || null);
        }
        return res;
      } catch (e) {
        return { ok: false, status: 0, aborted: e?.name === "AbortError" || ctl.signal.aborted, json: {} };
      } finally {
        signal?.removeEventListener?.("abort", onAbort);
      }
    });
  }, [ctx, life]);

  // Load when scope changes (if user is authenticated)
  useEffect(() => {
    if (ctx?.user) {
      load();
    } else {
      setFencedProfile(null);
    }
    return () => {
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, [currentScope]); // eslint-disable-line react-hooks/exhaustive-deps

  // Synchronous profile derivation: strict scope match required
  const profile = (currentScope === profileScope) ? fencedProfile : null;
  const statusKey = life.phase === "failed" ? life.key : (life.phase === "loading" && life.stage === "slow" ? "slow" : null);

  return { life, profile, statusKey, reload: load, scope: currentScope };
}

const langName = (code) => (LANGS.find((l) => l[0] === code) || [])[1] || "";

export function KisanPrefSheet({ profile, ctx, onClose, onSaved }) {
  const currentScope = getKisanScope(ctx);
  const scopeRef = useRef(currentScope);
  scopeRef.current = currentScope;

  const [sheetScope, setSheetScope] = useState(currentScope);
  const [loc, setLoc] = useState(() => profile?.location_text || "");
  const [langCode, setLangCode] = useState(() => profile?.language_code || "te");
  const [crops, setCrops] = useState(["Cotton", "Chilli"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const putAbortRef = useRef(null);

  // Synchronous reset on account switch or logout while sheet is mounted
  if (currentScope !== sheetScope) {
    setSheetScope(currentScope);
    setLoc(profile?.location_text || "");
    setLangCode(profile?.language_code || "te");
    setBusy(false);
    setErr(null);
    putAbortRef.current?.abort();
    putAbortRef.current = null;
  }

  useEffect(() => {
    return () => {
      putAbortRef.current?.abort();
      putAbortRef.current = null;
    };
  }, []);

  const toggleCrop = (c) => {
    setCrops((prev) => (prev.includes(c) ? (prev.length > 1 ? prev.filter((x) => x !== c) : prev) : [...prev, c]));
  };

  const handleSave = async () => {
    const reqScope = getKisanScope(ctx);
    if (!ctx?.user) {
      setErr("Sign in to save farm preferences.");
      return;
    }
    const cleanLoc = loc.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
    if (!cleanLoc) {
      setErr("Enter your village or mandi area (up to 120 characters).");
      return;
    }
    setBusy(true);
    setErr(null);
    putAbortRef.current?.abort();
    const ctl = new AbortController();
    putAbortRef.current = ctl;

    try {
      const headers = { "Content-Type": "application/json", ...(ctx.headers ? ctx.headers() : {}) };
      const putPromise = fetch(`${ctx.apiBase || ""}/api/kisan/profile`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ location_text: cleanLoc, language_code: langCode }),
        signal: ctl.signal,
      });

      // Request-start vs settlement fencing on PUT
      const gated = settleIfCurrent(reqScope, () => getKisanScope(scopeRef.current), putPromise);
      const r = await gated;
      if (getKisanScope(scopeRef.current) !== reqScope) return;
      const json = await r.json().catch(() => ({}));
      if (getKisanScope(scopeRef.current) !== reqScope) return;
      if (!r.ok || json.status === "error") {
        setErr(json.message || "Failed to save profile.");
        setBusy(false);
        return;
      }
      onSaved?.();
    } catch (e) {
      if (getKisanScope(scopeRef.current) !== reqScope || e?.name === "AbortError" || ctl.signal.aborted) return;
      setErr(e?.message || "Could not reach Kisan service.");
      setBusy(false);
    }
  };

  return (
    <ZSheet title="Farm & Crop Setup" sub="Village and crops guide mandi prices and booking suggestions (AGR-001)" onClose={onClose}>
      {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
      <ZField label="Village or Mandi Area" hint="Used for booking farm labour and tractor transport. Max 120 characters.">
        <ZInput
          value={loc}
          onChange={(e) => setLoc(e.target.value)}
          maxLength={120}
          placeholder="e.g. Narsampet, Warangal"
          disabled={busy}
        />
      </ZField>
      <ZField label="Preferred Language">
        <ZSeg items={LANGS.slice(0, 5).map(([c, n]) => [c, n])} value={langCode} onChange={setLangCode} />
      </ZField>
      <ZField label="Primary Crops" hint="Select the staple crops you cultivate">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
          {Object.keys(MANDI).map((c) => {
            const on = crops.includes(c);
            return (
              <button
                key={c}
                type="button"
                className={`zk-chip${on ? " on" : ""}`}
                style={{ fontSize: 13, padding: "5px 12px", borderRadius: 999 }}
                onClick={() => toggleCrop(c)}
                disabled={busy}
              >
                {on ? "✓ " : "+ "}{c}
              </button>
            );
          })}
        </div>
      </ZField>
      <div style={{ marginTop: 14 }}>
        <ZBtn disabled={busy || !loc.trim()} onClick={handleSave}>
          {busy ? "Saving…" : "Save Farm Preferences"}
        </ZBtn>
      </div>
    </ZSheet>
  );
}

export function K01({ go, say, ctx }) {
  const nm = userName(ctx).split(/\s+/)[0];
  const { life, profile, statusKey, reload, scope } = useKisanProfile(ctx);
  const [prefOpen, setPrefOpen] = useState(false);
  const lang = langName(profile?.language_code);
  const area = profile?.location_text || "";
  const currentAccount = ctx?.user?.username || ctx?.user?.public_username || ctx?.user?.handle || "";
  return <S id="K01" title={nm ? `Namaskaram, ${nm}` : "Namaskaram"} sub={area || undefined}>
    <RoleChip icon={ZI.nav} label="Kisan role" ctx={ctx} say={say} />
    {statusKey && <LifecycleStatus state={statusKey} variant="card" method="GET" onRetry={life.retry} />}
    <ZPreviewBanner>Mandi prices, crop calendar and bookings aren't connected yet. Your language and area come from your profile.</ZPreviewBanner>
    <button type="button" className="zk-btn pri full" style={{ minHeight: 56 }} onClick={() => say("Voice — preview, not connected yet")}>{ZI.mic}{lang ? `Speak in ${lang}` : "Speak"}</button>
    <ZCard>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="kick">FARM & CROP SETUP</span>
        <button type="button" className="zk-link" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => setPrefOpen(true)}>
          {area ? "Edit preferences" : "Set up"}
        </button>
      </div>
      <b style={{ fontSize: 17, display: "block", margin: "6px 0 2px" }}>
        {area ? `Farming in ${area}` : "Add your village or area"}
      </b>
      <small className="muted">
        {lang ? `Language: ${lang} · Tap to update village and crop preferences` : "Tap to set your village area and primary crops"}
      </small>
    </ZCard>
    <ZCard><div style={{ display: "flex", justifyContent: "space-between" }}><span className="kick">CROP CALENDAR</span><PreviewTag>Not connected</PreviewTag></div>
      <b style={{ fontSize: 18, display: "block", margin: "6px 0 4px" }}>No crop calendar yet</b>
      <small className="muted">{area ? `Crop stages for ${area} will show here once the calendar is connected.` : "Crop stages will show here once the calendar is connected."}</small></ZCard>
    <ZCard onClick={() => go("K02")}><div style={{ display: "flex", justifyContent: "space-between" }}><span className="kick">MANDI TODAY</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><PreviewTag>Not connected</PreviewTag><span className="zk-link">Sample prices</span></span></div>
      <b style={{ fontSize: 18, display: "block", margin: "6px 0 4px" }}>Live prices aren't available</b>
      <small className="muted">Mandi prices will show here once a price source is connected.</small></ZCard>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Book quickly</h2>
    <div className="quick3">{[["Tractor", RI.tractor], ["Labour", ZI.users], ["Transport", RI.truck]].map(([t, ic]) => <button key={t} onClick={() => go("K03", { tab: t, area: area || profile?.location_text, scope, account: currentAccount })}>{ic}{t}</button>)}</div>
    <ZList><ZRow icon={RI.headph} title="Voice lessons" sub={lang ? `${lang} · preview, not connected yet` : "Preview, not connected yet"} chev onClick={() => go("K04")} /><ZRow icon={ZI.users} title="Your FPO circle" sub="Farmer groups in Connect" chev onClick={() => ctx.openArea?.("connect")} /></ZList>
    {prefOpen && (
      <KisanPrefSheet
        profile={profile}
        ctx={ctx}
        onClose={() => setPrefOpen(false)}
        onSaved={() => {
          reload?.();
          setPrefOpen(false);
        }}
      />
    )}
  </S>;
}

export function K02({ back, say }) {
  const [crop, setCrop] = useState("Cotton"); const [qty, setQty] = useState("18"); const [price, setPrice] = useState("7200");
  return <S id="K02" title="Mandi prices" sub="Per quintal · sample prices" onBack={back}>
    <ZPreviewBanner>Live mandi prices aren't connected yet — these are sample numbers.</ZPreviewBanner>
    <ZChips scroll items={Object.keys(MANDI)} value={crop} onChange={setCrop} />
    <ZCard pad={false}>{MANDI[crop].map(([n, s, p, d]) => <div className="mandi-row" key={n}><span className="zk-rt"><b>{n}</b><small>{s}</small></span><span className="px"><b>{rupee(p)}</b><small className={d >= 0 ? "up-t" : "dn-t"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}</small></span></div>)}</ZCard>
    <ZCard><div className="zk-sec-h"><b style={{ fontSize: 18 }}>Sell my produce</b><small className="muted">Preview of your listing</small></div>
      <div className="sell-grid" style={{ marginTop: 12 }}><ZField label="Crop"><ZInput value={crop} readOnly /></ZField><ZField label="Quantity (quintals)"><ZInput value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" /></ZField>
        <ZField label="Expected price (₹/q)"><ZInput value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" /></ZField>
        <ZField label="Photos"><div style={{ display: "flex", gap: 8 }}><span className="zk-photo" style={{ width: 56, aspectRatio: "1", fontSize: 11 }}>[Photo]</span><button type="button" className="addtile" style={{ width: 56, height: 56, borderRadius: 14 }} onClick={() => say("Photo upload — preview, not connected yet")} aria-label="Add photo">{ZI.plus}</button></div></ZField></div>
      <div style={{ marginTop: 14 }}><ZBtn onClick={() => say("Listing — preview, not connected yet")}>List my {crop.toLowerCase()}</ZBtn></div></ZCard>
    <ZList><ZRow icon={ZI.msg} title="Buyers interested" sub="Chat in HOWDI · numbers stay hidden" chev onClick={() => say("Buyer chat — preview, not connected yet")} /></ZList>
  </S>;
}

const FARM = {
  Tractor: { unit: "hr", items: [["Sample tractor A", "Rotavator · sample owner", 900, "2.1 km"], ["Sample tractor B", "Cultivator · sample owner", 850, "3.4 km"], ["Sample tractor C", "Plough · sample owner", 1000, "5.0 km"]] },
  Labour: { unit: "day", items: [["Field team (4)", "Picking and weeding · sample", 1600, "1.8 km"], ["Spray crew (2)", "Pesticide spraying · sample", 1200, "2.9 km"]] },
  Transport: { unit: "trip", items: [["Pickup van", "Up to 1.5 tonne · sample", 1800, "3.0 km"], ["Mini truck", "Up to 4 tonne · sample", 3200, "4.2 km"]] },
};
const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T07:00`; };
const whenLabel = (v) => { const d = new Date(v); if (!v || isNaN(d)) return "Pick a time"; const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); const h24 = d.getHours(), m = d.getMinutes(), h = h24 % 12 || 12; return `${day} · ${h}${m ? ":" + pad2(m) : ""} ${h24 >= 12 ? "pm" : "am"}`; };
export function K03({ back, say, params, ctx }) {
  const { profile, scope: currentScope } = useKisanProfile(ctx);
  const currentAccount = ctx?.user?.username || ctx?.user?.public_username || ctx?.user?.handle || "";
  const isMatchingHandoff = params?.scope
    ? params.scope === currentScope
    : (!params?.account || params.account === currentAccount);
  const area = (isMatchingHandoff && params?.area && ctx?.user) ? params.area : (profile?.location_text || "");
  const [tab, setTab] = useState(FARM[params?.tab] ? params.tab : "Tractor"); const f = FARM[tab]; const [sel, setSel] = useState(0); const [n, setN] = useState(3); const [when, setWhen] = useState(whenDefault);
  const it = f.items[sel] || f.items[0]; const est = it[2] * n;

  const navWork = (sub, svcName, q) => {
    if (ctx?.openZen) return ctx.openZen("work", "W02", { svcName, q, area });
    if (ctx?.openArea) return ctx.openArea("work", sub, { area });
    say(`Opening Work ${sub}...`);
  };
  const navMove = (sub, screen) => {
    if (ctx?.openZen) return ctx.openZen("move", screen, { from: area, area });
    if (ctx?.openArea) return ctx.openArea("move", sub, { area });
    say(`Opening Move ${sub}...`);
  };

  return <S id="K03" title="Book for the field" sub="Near your field · sample listings" onBack={back}>
    <ZPreviewBanner>Machinery booking isn't connected yet — owners and rates are samples.</ZPreviewBanner>
    <ZSeg items={Object.keys(FARM).map((k) => [k, k])} value={tab} onChange={(k) => { setTab(k); setSel(0); }} />
    {f.items.map((x, i) => <button key={x[0]} type="button" className="zk-card" aria-pressed={sel === i} onClick={() => setSel(i)} style={{ display: "flex", alignItems: "center", gap: 12, borderColor: sel === i ? "var(--z-cobalt)" : undefined, borderWidth: sel === i ? 2 : 1 }}><span className="zk-ric tile">{RI.tractor}</span><span className="zk-rt"><b>{x[0]}</b><small>{x[1]}</small></span><span style={{ textAlign: "right" }}><b style={{ display: "block", fontSize: 16 }}>{rupee(x[2])}/{f.unit}</b><small className="muted">{x[3]}</small></span></button>)}
    <ZCard pad={false}><div className="zk-row"><span style={{ color: "var(--z-muted)", display: "grid" }}>{ZI.calendar}</span><span className="zk-rt"><b>Date</b></span><label className="k3-chip">{whenLabel(when)}<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" /></label></div>
      <div className="zk-row" style={{ borderBottom: 0 }}><span style={{ color: "var(--z-muted)", display: "grid" }}>{ZI.clock}</span><span className="zk-rt"><b>{f.unit === "hr" ? "Hours" : f.unit === "day" ? "Days" : "Trips"}</b></span><span className="stepper"><button aria-label="Less" onClick={() => setN(Math.max(1, n - 1))}>{ZI.minus}</button><b>{n}</b><button aria-label="More" onClick={() => setN(n + 1)}>{ZI.plus}</button></span></div></ZCard>
    <ZNote icon={ZI.shield}><span><b style={{ display: "block", color: "var(--z-ink)", fontSize: 14 }}>Pay after work — verified owners</b>Estimate {rupee(est)} for {n} {f.unit === "hr" ? "hrs" : f.unit === "day" ? "days" : "trips"}. You confirm the final amount before paying.</span></ZNote>
    {tab === "Transport" && (
      <div style={{ marginTop: 8, marginBottom: 8, display: "flex", flexDirection: "column", gap: 8 }}>
        <ZBtn kind="sec" onClick={() => navMove("crops", "CROP01")}>
          Open Full Move Crop Transport →
        </ZBtn>
        <ZBtn kind="sec" onClick={() => navMove("machinery", "MACH01")}>
          Transport Machinery on Move →
        </ZBtn>
      </div>
    )}
    {tab === "Tractor" && (
      <div style={{ marginTop: 8, marginBottom: 8 }}>
        <ZBtn kind="sec" onClick={() => navWork("tractor", "Tractor & machinery hire", "tractor")}>
          Hire verified tractor & machinery on Work →
        </ZBtn>
      </div>
    )}
    {tab === "Labour" && (
      <div style={{ marginTop: 8, marginBottom: 8 }}>
        <ZBtn kind="sec" onClick={() => navWork("farm-labour", "Farm labour", "farm labour")}>
          Book verified farm workers on Work →
        </ZBtn>
      </div>
    )}
    <ZBtn onClick={() => {
      if (tab === "Transport") return navMove("crops", "CROP01");
      if (tab === "Tractor") return navWork("tractor", "Tractor & machinery hire", "tractor");
      if (tab === "Labour") return navWork("farm-labour", "Farm labour", "farm labour");
      say("Booking — preview, not connected yet");
    }}>
      {tab === "Transport" ? "Request transport on Move" : tab === "Tractor" ? "Hire tractor on Work" : tab === "Labour" ? "Book labour on Work" : `Book ${tab.toLowerCase()}`}
    </ZBtn>
  </S>;
}

export function K04({ back, say, ctx }) {
  const [play, setPlay] = useState(false); const [rate, setRate] = useState(1);
  return <S id="K04" title="Voice lesson" onBack={back}>
    <ZPreviewBanner>Voice lessons aren't connected yet — this is a sample player; no audio plays.</ZPreviewBanner>
    <div className="player"><span className="k">COTTON · TELUGU AUDIO</span><h2>Pink bollworm — early signs</h2><small>Sample lesson · 6 min</small>
      <div className="bar"><i style={{ width: "33%" }} /></div><div className="times"><span>2:10</span><span>6:45</span></div>
      <div className="ctl"><button className="play" aria-label={play ? "Pause" : "Play"} onClick={() => { setPlay(!play); say("Sample player — no audio yet"); }}>{play ? "❚❚" : ZI.play}</button><button aria-label="Replay 10 seconds" onClick={() => say("Sample player — no audio yet")}>{RI.replay}</button><button aria-label="Speed" onClick={() => setRate(rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1)}>{rate}x</button></div></div>
    <SecH t="Transcript" right={<small className="muted">English · from Telugu</small>} />
    <ZCard pad={false}><div className="transcript">{[["1:42", "Look inside the green bolls, not only the flowers."], ["2:05", "Rosette flowers — petals twisted shut — are the first sign.", 1], ["2:31", "Set one pheromone trap per acre this week."]].map(([t, x, on]) => <div key={t} className={`ln${on ? " on" : ""}`}><em>{t}</em><span>{x}</span></div>)}</div></ZCard>
    <ZBtn icon={ZI.mic} onClick={() => say("Ask an expert — preview, not connected yet")}>Ask an expert</ZBtn>
    <ZRow className="zk-card" icon={RI.headph} title={<><span className="kick" style={{ display: "block" }}>RELATED · NEXT</span>Neem oil spray — right mix</>} sub="4 min · then Pheromone traps, 5 min" chev onClick={() => say("Next lesson — preview, not connected yet")} />
  </S>;
}

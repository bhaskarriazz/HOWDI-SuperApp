// H01–H12 (Zen V2 HPay, approved frames) — the payment gateway is not integrated yet, so every money action is preview-only and inactive. No payment, transfer, top-up, payout, PIN, KYC or dispute is executed or stored.
// Real, read-only: GET /api/hpay/me (balance + recent transactions) for H01 / H07 / H10. Everything else is a labelled preview with sample figures inside Preview cards.
import { useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZSheet, ZArea, ZInput, ZAvatar, ZPage } from "../ZenKit.jsx";
import { Scr, Loading, ErrorBox, Empty, SignIn, Sample, useHpay, inr, inr2, dShort, monthKey, PREVIEW_MSG, firstName } from "./common.jsx";

const HOLD = "The payment gateway isn't connected yet, so money can't move. Nothing is sent, charged or saved.";
const Tx = ({ t }) => <ZRow avatar={String(t.title || "H").trim().slice(0, 1).toUpperCase()} title={t.title} sub={`${t.dir === "in" ? "Received" : t.dir === "out" ? "Paid" : "Activity"}${t.at ? ` · ${dShort(t.at)}` : ""}`}
  right={t.dir === "in" ? <span className="zsp-pill-amt">+{inr(t.amount)}</span> : <span className="zsp-amt">{t.dir === "out" ? "−" : ""}{inr(t.amount)}</span>} />;

export function H01({ back, go, say, ctx }) {
  const h = useHpay(ctx); const [hide, setHide] = useState(false); const nm = firstName(ctx.user);
  const acts = [["scan", "Scan", ZI.qr, () => go("H02"), true], ["send", "Send", ZI.send, () => go("H03")], ["req", "Request", ZI.download, () => say(PREVIEW_MSG)], ["add", "Add money", ZI.plus, () => say(PREVIEW_MSG)]];
  return (
    <Scr id="H01" title="HPay" onBack={back} right={<button className="zk-ib" style={{ border: 0, background: "none" }} aria-label="HPay security" onClick={() => go("H12")}>{ZI.shield}</button>}>
      <ZPreviewBanner>{HOLD}</ZPreviewBanner>
      {!ctx.user ? <SignIn ctx={ctx} what="your HPay wallet" /> : h.loading ? <Loading label="Loading your wallet…" /> : h.error ? <ErrorBox message={h.error} onRetry={h.reload} /> : <>
        <div className="zsp-bal"><div className="top"><small className="k">HPAY BALANCE</small><button aria-label={hide ? "Show balance" : "Hide balance"} onClick={() => setHide((v) => !v)}>{ZI.eye}</button></div>
          <div className="a">{h.balance == null ? "—" : hide ? "₹ ••••" : inr(h.balance)}</div><div className="s">{[nm, h.account?.hpay_id].filter(Boolean).join(" · ") || "Your HPay wallet"}</div></div>
        <div className="zsp-quick">{acts.map(([k, l, ic, fn, pri]) => <button key={k} className={pri ? "pri" : ""} onClick={fn}><i>{ic}</i>{l}</button>)}</div>
        <div className="zsp-btnrow"><button className="zsp-tilebtn" onClick={() => go("H09")}><span><small>Earnings</small><b>—</b></span>{ZI.chev}</button><button className="zsp-tilebtn" onClick={() => go("H08")}><span><small>Refunds in progress</small><b>—</b></span>{ZI.chev}</button></div>
        <div className="zk-sec-h"><h2 className="zsp-h2">Recent activity</h2><ZLink onClick={() => go("H07")}>See all</ZLink></div>
        {h.txs.length ? <ZList>{h.txs.slice(0, 4).map((t) => <Tx key={t.id} t={t} />)}</ZList> : <Empty icon="wallet" title="No activity yet" sub="Your HPay payments and rewards will appear here." />}
      </>}
      <ZNote kind="lock">Payments by licensed partners</ZNote>
    </Scr>
  );
}

export function H02({ back, go, say }) {
  return (
    <div data-testid="H02" className="zsp"><ZPage bare dark title="Scan">
      <div className="zsp-scan">
        <div className="zsp-head2" style={{ position: "relative" }}><button className="zk-ib" style={{ background: "none", border: 0, color: "#fff" }} aria-label="Close" onClick={back}>{ZI.x}</button><b style={{ position: "absolute", left: 0, right: 0, textAlign: "center", pointerEvents: "none" }}>HPay</b><span /></div>
        <ZPreview>Preview — camera not used</ZPreview>
        <h1>Scan any UPI or HOWDI QR</h1><p>Hold steady — we'll show the name before you pay.</p>
        <div className="frame" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /><i className="d" /><u /></div>
        <div className="tools"><button onClick={() => say(PREVIEW_MSG)}><i>{ZI.bolt}</i>Torch</button><button onClick={() => say(PREVIEW_MSG)}><i>{ZI.photo}</i>Upload</button></div>
        <ZNote>Scanning isn't live — no camera access is requested and no payment can be made.</ZNote>
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}><ZBtn kind="sec" icon={ZI.qr} onClick={() => say(PREVIEW_MSG)}>Show my QR</ZBtn><ZLink onClick={() => go("H03")} style={{ color: "#B6C4E6", textAlign: "center" }}>Or send money by name</ZLink><small style={{ textAlign: "center", color: "#B6C4E6" }}>Payments by licensed partners</small></div>
      </div></ZPage></div>
  );
}

export function H03({ back, go, ctx }) {
  const h = useHpay(ctx); const [amt, setAmt] = useState(500); const [note, setNote] = useState("Advance for custom blanket");
  return (
    <Scr id="H03" title="Send money" onBack={back}>
      <ZPreviewBanner>{HOLD} The recipient below is a sample.</ZPreviewBanner>
      <ZCard><div className="zsp-post"><ZAvatar name="L" size={44} /><div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>Lakshmi · Lakshmi's Stitches</b><small className="zsp-muted" style={{ display: "block" }}>Sample recipient · Hanamkonda</small></div><ZPreview /></div></ZCard>
      <ZCard className="zsp-amtbox"><span className="zsp-kick">AMOUNT</span><div className="big">{inr(amt)}</div>
        <ZChips items={[[200, "₹200"], [500, "₹500"], [1000, "₹1,000"], [2000, "₹2,000"]]} value={amt} onChange={setAmt} /></ZCard>
      <label className="zk-field"><span className="zk-fl">Note</span><ZInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} /></label>
      <ZRow className="zk-card" icon={ZI.card} title="HPay balance" sub="Pay from" right={<span style={{ color: "var(--z-ok)", fontWeight: 800 }}>{h.balance == null ? "—" : inr(h.balance)}</span>} />
      <ZBtn onClick={() => go("H04", { amt, note })}>Continue</ZBtn>
    </Scr>
  );
}

export function H04({ back, go, say, params }) {
  const amt = params.amt || 500; const note = params.note || "—"; const [pin, setPin] = useState("");
  const key = (d) => setPin((p) => (p.length < 4 ? p + d : p));
  return (
    <Scr id="H04" title="Confirm payment" onBack={back}>
      <ZPreview>Preview — payments not live</ZPreview>
      <ZCard><div className="zsp-post"><ZAvatar name="L" size={44} /><div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>Lakshmi's Stitches</b><small className="zsp-muted" style={{ display: "block" }}>Sample recipient</small></div><b style={{ fontSize: 24 }}>{inr(amt)}</b></div>
        <div className="zk-kv" style={{ borderTop: "1px solid var(--z-line)", marginTop: 12, paddingTop: 12 }}><div><span>Note</span><b>{note}</b></div><div><span>From</span><b>HPay balance</b></div></div></ZCard>
      <ZNote kind="shield">Check the name and amount — you confirm what matters.</ZNote>
      <b className="zsp-center" style={{ fontSize: 14 }}>Enter your 4-digit HPay PIN</b>
      <div className="zsp-pin" aria-label={`${pin.length} of 4 digits entered`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? "on" : ""} />)}</div>
      <p className="zsp-muted zsp-center">Preview keypad — don't enter your real PIN.</p>
      <div className="zsp-keys">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} onClick={() => key(String(n))}>{n}</button>)}
        <button className="plain" onClick={() => go("H12")}>Forgot PIN</button><button onClick={() => key("0")}>0</button><button aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))}>{ZI.back}</button></div>
      <ZBtn icon={ZI.lock} disabled={pin.length < 4} onClick={() => say("Preview — no money was sent")}>{`Pay ${inr(amt)}`}</ZBtn>
      <div className="zsp-btnrow"><ZLink onClick={() => go("H05", { amt, note })}>See sample: success</ZLink><ZLink onClick={() => go("H06", { amt })}>See sample: failed</ZLink></div>
    </Scr>
  );
}

export function H05({ go, home, say, params }) {
  const amt = params.amt || 500; const note = params.note || "Advance for custom blanket";
  return (
    <Scr id="H05" title="Payment sent" bare>
      <div style={{ height: 8 }} /><div className="zsp-ok">{ZI.check}</div>
      <div className="zsp-center"><h1 style={{ fontSize: 26, fontWeight: 800 }}>{inr(amt)} sent to Lakshmi</h1><p className="zsp-muted" style={{ marginTop: 6, fontSize: 14 }}>Lakshmi's Stitches · sample</p></div>
      <div className="zsp-center"><ZPreview>Preview — payments not live</ZPreview></div>
      <ZPreviewBanner>Sample result — no money was sent. This is how a confirmation will look.</ZPreviewBanner>
      <ZCard><div className="zk-kv" style={{ gap: 14 }}><div><span>Reference ID</span><b>Sample only</b></div><div><span>Note</span><b>{note}</b></div><div><span>From</span><b>HPay balance</b></div></div></ZCard>
      <div className="zsp-btnrow"><ZBtn kind="sec" icon={ZI.share} onClick={() => say(PREVIEW_MSG)}>Share receipt</ZBtn><ZBtn kind="sec" icon={ZI.msg} onClick={() => say(PREVIEW_MSG)}>Message Lakshmi</ZBtn></div>
      <ZBtn onClick={() => home()}>Done</ZBtn>
    </Scr>
  );
}

export function H06({ back, go, say, params }) {
  const amt = params.amt || 500;
  return (
    <Scr id="H06" title="Payment status" onBack={back}>
      <ZPreviewBanner>Sample failure — no payment was attempted.</ZPreviewBanner>
      <ZCard><div className="zsp-post"><span className="zk-ric tile">{ZI.info}</span><div><b style={{ fontSize: 17 }}>Payment didn't go through</b><div style={{ fontSize: 14, marginTop: 2 }}>{inr(amt)} to Lakshmi's Stitches</div><small className="zsp-muted">Reason: Bank server busy</small></div></div><div style={{ marginTop: 10 }}><ZPreview>Preview — payments not live</ZPreview></div></ZCard>
      <h2 className="zsp-h2">Your money</h2>
      <ZCard><ol className="zk-tl" style={{ margin: 0 }}>{[["Bank held " + inr(amt), "Sample time", true], ["Return started automatically", "Nothing for you to do", true], [inr(amt) + " will be back in 2 hours", "We'll notify you", false]].map(([t, s, d], i) => <li key={i} className={d ? "done" : ""}><i>{d ? ZI.check : null}</i><span><b>{t}</b><small>{s}</small></span></li>)}</ol></ZCard>
      <ZBtn onClick={back}>Try again</ZBtn>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => go("H03")}>Pay another way</ZBtn><ZBtn kind="sec" onClick={() => go("H10")}>Get help</ZBtn></div>
    </Scr>
  );
}

const FILTERS = [["all", "All"], ["out", "Paid"], ["in", "Received"], ["refund", "Refunds"], ["reward", "Rewards"]];
export function H07({ back, go, say, ctx }) {
  const h = useHpay(ctx); const [f, setF] = useState("all");
  const list = h.txs.filter((t) => f === "all" || (f === "refund" ? /refund/i.test(t.kind + t.title) : f === "reward" ? /reward|cashback/i.test(t.kind + t.title) : t.dir === f));
  const groups = []; list.forEach((t) => { const k = monthKey(t.at); const g = groups.find((x) => x[0] === k); g ? g[1].push(t) : groups.push([k, [t]]); });
  return (
    <Scr id="H07" title="History" onBack={back} right={<ZLink onClick={() => say("Preview — statements aren't available yet")}>⤓ Download statement</ZLink>}>
      <ZChips scroll items={FILTERS} value={f} onChange={setF} />
      {!ctx.user ? <SignIn ctx={ctx} what="your history" /> : h.loading ? <Loading /> : h.error ? <ErrorBox message={h.error} onRetry={h.reload} />
        : !groups.length ? <Empty icon="clock" title="Nothing here yet" sub={f === "all" ? "Your HPay activity will appear here." : "No activity for this filter."} />
        : groups.map(([k, items]) => <div key={k} style={{ display: "contents" }}><div className="zsp-ledger-g">{k}</div><ZList>{items.map((t) => <Tx key={t.id} t={t} />)}</ZList></div>)}
      <ZRow className="zk-card" title="Something wrong?" sub={<span style={{ color: "var(--z-cobalt)", fontWeight: 700 }}>Raise an issue</span>} chev onClick={() => go("H10")} />
    </Scr>
  );
}

export function H08({ back, go }) {
  return (
    <Scr id="H08" title="Refunds" onBack={back}>
      <ZPreviewBanner>Refund tracking for HPay isn't connected yet.</ZPreviewBanner>
      <Empty icon="refresh" title="No refunds in progress" sub="Refunds you're owed will be tracked here." />
      <Sample label="Sample refund tracker">
        <ZCard><div className="zsp-post"><span className="zsp-ph">[Photo]</span><div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>Sample item</b><small className="zsp-muted" style={{ display: "block" }}>Sample shop · Returned</small></div><span className="zsp-pill-amt">₹—</span></div>
          <ol className="zk-tl" style={{ margin: "14px 0 0", borderTop: "1px solid var(--z-line)", paddingTop: 14 }}>{[["Requested", "Sample date", 1], ["Approved by seller", "Sample date", 1], ["Refund to HPay · in progress", "Expected soon", 0, 1], ["Done", "", 0]].map(([t, s, d, n], i) => <li key={i} className={d ? "done" : n ? "now" : ""}><i>{d ? ZI.check : null}</i><span><b style={n ? { color: "var(--z-cobalt)" } : null}>{t}</b>{s && <small>{s}</small>}</span></li>)}</ol></ZCard>
      </Sample>
      <button className="zk-link" style={{ textAlign: "left", fontSize: 14 }} onClick={() => go("H10")}>Refund taking too long? Get help ›</button>
    </Scr>
  );
}

export function H09({ back, say }) {
  return (
    <Scr id="H09" title="Earnings" onBack={back}>
      <ZPreviewBanner>Earnings and payouts aren't available yet because the payment gateway isn't connected.</ZPreviewBanner>
      <Empty icon="trend" title="No earnings to show" sub="Sales, custom orders and class income will be summed here." />
      <Sample label="Sample earnings">
        <div className="zsp-teal"><small>THIS MONTH SO FAR · SAMPLE</small><b>₹—</b><span>From sample orders and classes</span></div>
        <ZList>{[["Shop sales", "Sample orders", ZI.bag], ["Custom orders", "Incl. advances", ZI.tool], ["Classes", "Sample class", ZI.book]].map(([t, s, ic]) => <ZRow key={t} icon={ic} title={t} sub={s} right="₹—" />)}</ZList>
        <ZCard><ZRow tile className="zsp-bare" icon={ZI.store} title="Next payout" sub="To your bank account" /></ZCard>
      </Sample>
      <ZBtn onClick={() => say("Preview — payouts aren't live yet. Nothing was requested.")}>Request payout</ZBtn>
    </Scr>
  );
}

const WHAT = ["Not received", "Charged twice", "Wrong amount", "Fraud"];
export function H10({ back, say, ctx }) {
  const h = useHpay(ctx); const [what, setWhat] = useState(WHAT[0]); const [det, setDet] = useState(""); const [sel, setSel] = useState(null); const [pick, setPick] = useState(false);
  const tx = sel || h.txs[0];
  return (
    <Scr id="H10" title="Raise an issue" onBack={back}>
      <ZPreviewBanner>Disputes can't be submitted yet because the payment gateway isn't connected. Nothing is sent.</ZPreviewBanner>
      <b style={{ fontSize: 13.5 }}>Transaction</b>
      {h.loading ? <Loading /> : tx ? <div className="zk-card" style={{ borderColor: "var(--z-cobalt)", borderWidth: 1.5 }}><div className="zsp-post"><ZAvatar name={tx.title} size={44} /><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 15.5 }}>{tx.title} · {inr(tx.amount)}</b><small className="zsp-muted" style={{ display: "block" }}>{tx.dir === "in" ? "Received" : "Paid"}{tx.at ? ` · ${dShort(tx.at)}` : ""}{tx.ref ? ` · ${tx.ref}` : ""}</small></div><ZLink onClick={() => setPick(true)}>Change</ZLink></div></div>
        : <div className="zk-card zsp-muted">{ctx.user ? "No HPay transactions to report yet." : "Sign in to choose a transaction."}</div>}
      <b style={{ fontSize: 13.5 }}>What went wrong?</b>
      <ZChips items={WHAT} value={what} onChange={setWhat} />
      <label className="zk-field"><span className="zk-fl">Details</span><ZArea value={det} onChange={(e) => setDet(e.target.value)} placeholder="Tell us what happened" /></label>
      <button className="zsp-file" onClick={() => say(PREVIEW_MSG)}>{ZI.share}Add screenshot or receipt</button>
      <ZNote kind="lock">Amount is held while we check. We'll update you within 3 working days.</ZNote>
      <ZBtn onClick={() => say("Preview — issues can't be submitted yet. Nothing was sent.")}>Submit</ZBtn>
      {pick && <ZSheet title="Choose a transaction" onClose={() => setPick(false)}>{h.txs.length ? <ZList>{h.txs.slice(0, 20).map((t) => <ZRow key={t.id} avatar={String(t.title).slice(0, 1).toUpperCase()} title={t.title} sub={t.at ? dShort(t.at) : ""} right={inr(t.amount)} onClick={() => { setSel(t); setPick(false); }} />)}</ZList> : <Empty icon="clock" title="No transactions" />}</ZSheet>}
    </Scr>
  );
}

export function H11({ back, say }) {
  return (
    <Scr id="H11" title="Verify for HPay" onBack={back}>
      <ZPreviewBanner>Verification isn't connected yet. No document is uploaded or stored.</ZPreviewBanner>
      <div className="zk-steps">{["1 · PAN / ID", "2 · Selfie", "3 · Done"].map((s, i) => <div key={s} className={i === 0 ? "cur" : ""}><i />{s}</div>)}</div>
      <ZCard><b style={{ fontSize: 18 }}>Add your PAN card</b><small className="zsp-muted" style={{ display: "block", margin: "2px 0 12px" }}>Front side, all four corners visible</small>
        <div className="zsp-prevphoto" style={{ aspectRatio: "16/9.5" }}>[Photo — front of PAN card]</div>
        <div className="zsp-btnrow" style={{ marginTop: 12 }}><ZBtn kind="sec" icon={ZI.camera} onClick={() => say(PREVIEW_MSG)}>Take photo</ZBtn><ZBtn kind="sec" icon={ZI.share} onClick={() => say(PREVIEW_MSG)}>Upload</ZBtn></div></ZCard>
      <h2 className="zsp-h2">Why we ask</h2>
      <p style={{ fontSize: 14.5, lineHeight: 1.5 }}>To hold money or get paid, our licensed payment partner must confirm who you are. It's a one-time check.</p>
      <ZNote kind="shield"><b>Your documents go only to our licensed partner.</b></ZNote>
      <ZBtn onClick={() => say("Preview — verification can't continue yet")}>Continue</ZBtn>
    </Scr>
  );
}

export function H12({ back, go, say }) {
  return (
    <Scr id="H12" title="HPay security" onBack={back}>
      <ZPreviewBanner>Preview — PIN, device and lock controls aren't connected yet.</ZPreviewBanner>
      <ZNote kind="shield"><b>Never share your PIN</b> — HOWDI will never ask for it.</ZNote>
      <ZList>
        <ZRow icon={ZI.lock} title="Change PIN" chev onClick={() => say(PREVIEW_MSG)} />
        <ZRow icon={ZI.info} title="Forgot PIN" chev onClick={() => say(PREVIEW_MSG)} />
        <ZRow icon={ZI.user} title="Verification" right={<span style={{ color: "var(--z-cobalt)", fontWeight: 700 }}>Finish</span>} onClick={() => go("H11")} />
      </ZList>
      <h2 className="zsp-h2">Trusted devices</h2>
      <Sample open label="Sample devices">
        <ZList>{[["Phone · sample", "This phone", ZI.phone], ["Laptop · sample", "Last used earlier", ZI.doc]].map(([t, s, ic]) => <ZRow key={t} icon={ic} title={t} sub={s} right={<ZBtn kind="sec" full={false} style={{ minHeight: 38, padding: "6px 14px", fontSize: 13 }} onClick={() => say(PREVIEW_MSG)}>Remove</ZBtn>} />)}</ZList>
      </Sample>
      <ZBtn kind="danger" icon={ZI.lock} className="zsp-clear" onClick={() => say("Preview — HPay can't be locked yet, nothing is active to lock")}>Lock HPay now</ZBtn>
    </Scr>
  );
}

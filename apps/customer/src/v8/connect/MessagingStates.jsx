// DEV-ONLY display-state sheet (never in a production build — main.jsx mounts it only when import.meta.env.DEV and ?zen-states=messaging).
// Shows approved Messaging V2 states that have NO backend yet, with clearly synthetic data, so their look can be verified:
//   MSG-A02 message requests (no request model) · MSG-C02 HPay request lifecycle in the Zen C12 card style (HPay is on HOLD).
// Every action button here is disabled. Nothing is sent, accepted or paid.
import "./messages-v2.css";

const HP = { pending: ["Pending", "Lakshmi requested ₹500 advance", "For name stitching · you confirm first", [["Decline", 0], ["Review & pay", 1]]],
  paid: ["Paid", "You paid ₹500 advance", "Paid 9:26 am · receipt in HPay", [["View receipt", 0]]],
  declined: ["Declined", "You declined ₹500 advance", "Declined 9:40 am", [["Ask again", 0]]],
  cancelled: ["Cancelled", "Lakshmi cancelled the request", "Cancelled 10:02 am", [["Send again", 0]]],
  expired: ["Expired", "Request expired", "Not paid within 24 hours", [["Ask again", 0]]],
  failed: ["Failed", "Payment didn't go through", "No money left your account", [["Try again", 1]]] };

function HpayCard({ state }) {
  const [label, title, sub, acts] = HP[state];
  return (
    <div className={`mv2-hpay ${state}`} data-state={state}>
      <span className="top"><span className="pill">HPay request</span><span className="st">{label}</span><b>₹500</b></span>
      <span className="g"><b>{title}</b><small>{sub}</small></span>
      <span className="acts">{acts.map(([l, pri]) => <button key={l} type="button" disabled className={pri ? "pri" : ""}>{l}</button>)}</span>
    </div>
  );
}

export default function MessagingStates() {
  return (
    <div className="mv2 states" style={{ background: "var(--v8-bg, #f3f6fc)", minHeight: "100vh" }}><div className="mv2-in" style={{ maxWidth: 560 }}>
      <div className="mv2-note info" role="note"><b>Synthetic display states</b> — no backend yet. Buttons are disabled; nothing is sent or paid. HPay is on HOLD.</div>
      <section className="mv2-sec" aria-label="MSG-A02 message requests">
        <h2 className="mv2-h2">MSG-A02 · Message requests</h2>
        <div className="mv2-card mv2-reqs">
          {[["RK", "Ravi Kumar (synthetic)", "Hi, I saw your post about the plumbing work…"], ["ST", "Sunita T (synthetic)", "Is the tailoring class still open?"]].map(([i, n, m]) =>
            <div key={n} className="req"><span className="mv2-ava">{i}</span><span className="g"><b>{n}</b><small>{m}</small></span>
              <span className="acts"><button disabled className="pri">Accept</button><button disabled>Decline</button><button disabled>Block</button></span></div>)}
        </div>
        <p className="mv2-foot">A request can be read before it is accepted. Accepting is what lets the sender message again — declining never tells them.</p>
      </section>
      <section className="mv2-sec" aria-label="MSG-C02 HPay request lifecycle">
        <h2 className="mv2-h2">MSG-C02 · HPay request — six states (C12 card style)</h2>
        <div className="mv2-hpaygrid">{Object.keys(HP).map((k) => <HpayCard key={k} state={k} />)}</div>
      </section>
    </div></div>
  );
}

// HPay · Wallet & benefits (approved gallery slide 6 "My HOWDI", panel 5 "Wallet & benefits" + panel 3 "Recent
// transactions"). Presentational only: every value comes from the App's existing HPay / account loaders
// (GET /api/hpay/me, the account wallet/rewards/cashback/subscription payloads), and every action opens an existing HPay or
// My HOWDI view. Money movement (add, send, withdraw) is offered only when the server reports a connected payment
// provider; otherwise the buttons stay visible but disabled with the reason — nothing is simulated.
// Public identity only (HPay ID / @username); no internal ids are rendered.
import HowdiIcon from "./HowdiIcon.jsx";
import "./HowdiWalletV8.css";

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function HowdiWalletV8({
  loading, error, hpayId, accountStatus, providerConnected, balance, rewardPoints, cashbackEarned, planLabel, planRenews,
  transactions = [], requestsCount = 0, onAction, onOpenView, onOpenAccount, onRetry, onOpenClassic,
}) {
  const status = String(accountStatus || "").toUpperCase();
  const statusLabel = status === "ACTIVE" ? "Active" : status ? status.charAt(0) + status.slice(1).toLowerCase() : "Not set up";
  const recent = transactions.slice(0, 4);
  return (
    <div className="hw8" data-howdi-wallet-v8>
      <header className="hw8-head">
        <div><h2>Wallet &amp; benefits</h2><p>{hpayId ? <>HPay ID <b>{hpayId}</b></> : "Your HOWDI HPay wallet"}</p></div>
      </header>
      {error ? <div className="hw8-alert" role="alert"><b>HPay didn’t load</b><span>{error}</span><button type="button" onClick={onRetry}>Retry</button></div> : null}

      <section className="hw8-card" aria-label="HPay wallet">
        <div className="hw8-card-top"><span>HPay Wallet</span><span className="hw8-mark"><HowdiIcon name="wallet" size={16} /> HPay</span></div>
        <strong className="hw8-balance" aria-live="polite">{loading ? "…" : inr(balance)}</strong>
        <small>Available balance</small>
      </section>
      <div className="hw8-actions">
        <button type="button" className="hw8-primary" disabled={!providerConnected} onClick={() => onAction("self")}>Add Money</button>
        <button type="button" disabled={!providerConnected} onClick={() => onAction("pay")}>Send</button>
        <button type="button" disabled={!providerConnected} onClick={() => onAction("bank")}>Withdraw</button>
      </div>
      {!providerConnected ? <p className="hw8-note" role="note"><HowdiIcon name="alert" size={14} /> Adding, sending and withdrawing money need a payment provider, which isn’t connected yet. No money moves in HOWDI until it is. Payment requests still work.</p> : null}

      <ul className="hw8-list">
        <li><button type="button" onClick={() => onOpenAccount("rewards")}><span className="hw8-ico"><HowdiIcon name="star" size={18} /></span><span><b>Rewards history</b><small>Points you’ve earned</small></span><em>{Number(rewardPoints || 0).toLocaleString("en-IN")} pts</em><HowdiIcon name="chev" size={16} /></button></li>
        <li><button type="button" onClick={() => onOpenAccount("cashback")}><span className="hw8-ico"><HowdiIcon name="heart" size={18} /></span><span><b>Cashback history</b><small>Cashback on HOWDI purchases</small></span><em>{inr(cashbackEarned)} earned</em><HowdiIcon name="chev" size={16} /></button></li>
        <li><button type="button" onClick={() => onOpenAccount("subscription")}><span className="hw8-ico"><HowdiIcon name="star" size={18} /></span><span><b>Subscription</b><small>{planLabel}{planRenews ? ` · Renews ${planRenews}` : ""}</small></span><em className="hw8-link">Manage</em><HowdiIcon name="chev" size={16} /></button></li>
        <li><button type="button" onClick={() => onOpenView("settings")}><span className={`hw8-ico ${status === "ACTIVE" ? "ok" : ""}`}><HowdiIcon name="check" size={18} /></span><span><b>HPay status</b><small>{statusLabel}{hpayId ? " · account & bank" : ""}</small></span><HowdiIcon name="chev" size={16} /></button></li>
        <li><button type="button" onClick={() => onOpenView("requests")}><span className="hw8-ico"><HowdiIcon name="refresh" size={18} /></span><span><b>Payment requests</b><small>Ask someone to pay you · no money moves until they pay</small></span><em>{requestsCount}</em><HowdiIcon name="chev" size={16} /></button></li>
      </ul>
      <button type="button" className="hw8-request" onClick={() => onAction("request")}>Request money</button>

      <section className="hw8-tx" aria-label="Recent transactions">
        <div className="hw8-tx-head"><h3>Recent transactions</h3><button type="button" onClick={() => onOpenView("transactions")}>See all</button></div>
        {loading ? <p className="hw8-muted" role="status">Loading HPay activity…</p>
          : !recent.length ? <p className="hw8-muted">No HPay transactions yet. Your activity appears here once money moves through HPay.</p>
            : <ul>{recent.map((t, i) => <li key={`${t.reference || t.title}-${i}`}><span className={`hw8-dir ${t.type}`}><HowdiIcon name={t.type === "credit" ? "trend" : "refresh"} size={16} /></span><span><b>{t.title}</b><small>{t.date}</small></span><b className={t.type === "credit" ? "hw8-in" : ""}>{t.type === "credit" ? "+" : t.type === "debit" ? "−" : ""}{inr(t.amount)}</b></li>)}</ul>}
      </section>
      {onOpenClassic ? <button type="button" className="hw8-classic" onClick={onOpenClassic}>Classic HPay overview (Pay / Scan, Pay to Bank)</button> : null}
    </div>
  );
}

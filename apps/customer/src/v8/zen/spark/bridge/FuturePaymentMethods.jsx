import React from "react";

const METHODS = ["UPI", "Cards", "Net banking"];

// Informational only: these are possible customer-facing method categories, not connected choices.
export function FuturePaymentMethods({ purpose }) {
  return (
    <section className="q011-payment-presentation" aria-labelledby={`q011-payment-title-${purpose}`}>
      <div className="q011-payment-heading">
        <div>
          <h2 id={`q011-payment-title-${purpose}`}>Payment methods</h2>
          <p>Future options · not available in this build</p>
        </div>
        <span className="q011-payment-state">Unavailable</span>
      </div>
      <ul className="q011-method-list" aria-label="Possible payment method categories">
        {METHODS.map((method) => <li key={method}>{method}</li>)}
      </ul>
      <p className="q011-payment-copy">Examples only. The methods actually offered depend on an approved quote, eligibility and provider support. No method can be selected here.</p>
      <p className="q011-payment-copy"><b>Provider boundary:</b> Razorpay and Cashfree are possible payment adapters, not customer payment methods. HPay is not the default payment route.</p>
      {purpose === "boost" ? <p className="q011-payment-copy">This Boost review request does not select a gateway or collect payment. Organisation-owned collections remain with each organisation’s own separately approved merchant account.</p> : null}
      {purpose === "membership" ? <p className="q011-payment-copy">Recurring membership consent needs its own approved provider and backend contract. Organisation-owned collections are configured separately by each organisation.</p> : null}
    </section>
  );
}

export function PaymentFlowStatusPreview() {
  return (
    <section className="q011-flow-preview" aria-labelledby="q011-flow-preview-title">
      <h2 id="q011-flow-preview-title">How checkout will work when enabled</h2>
      <ol>
        <li><b>Verified quote</b><span>The server confirms price and eligibility for this account.</span></li>
        <li><b>Available payment method</b><span>Only methods supported by the approved provider are offered.</span></li>
        <li><b>Confirmed result and receipt</b><span>Pending, success, failure or refund status appears only after a verified provider/server response.</span></li>
      </ol>
      <p>Checkout, payment status and receipts are not connected. No transaction has been started.</p>
    </section>
  );
}

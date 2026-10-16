// My HOWDI account workspace (Step 5 · V8__28 / tracker V8-MYHOWDI-20260926, gallery slide 6).
// Presentational only: every number and row comes from the App's existing account loaders, and every action opens an
// existing My HOWDI tab through onOpen(tab). The board's left text rail and Home dock item are superseded by D1/D2
// (top navigation, logo = Home); only the in-page account sections column is carried over.
// Public identity is the @username only — no internal ids are rendered here.
import HowdiIcon from "./HowdiIcon.jsx";
import "./HowdiMyHowdi.css";

export const MY_HOWDI_SECTIONS = [
  ["My account", [["overview", "Dashboard"], ["roles", "My roles"], ["addresses", "Address"], ["payments", "Payments"]]],
  ["Shopping", [["shopping-cart", "Cart"], ["wishlist", "Wishlist"], ["orders", "My orders"]]],
  ["Wallet & benefits", [["wallet", "Wallet"], ["rewards", "Rewards history"], ["cashback", "Cashback history"], ["subscription", "Subscription"]]],
  ["Account control", [["settings", "Settings"], ["security", "Privacy & security"], ["support", "Help & support"]]],
];

export function HowdiMyHowdiNav({ tab, onOpen }) {
  return (
    <nav className="howdi-mh-nav" aria-label="My HOWDI sections" data-howdi-myhowdi-nav>
      {MY_HOWDI_SECTIONS.map(([group, items]) => (
        <div key={group} className="howdi-mh-nav-group">
          <h3>{group}</h3>
          {items.map(([key, label]) => (
            <button type="button" key={key} className={tab === key ? "is-active" : ""} aria-current={tab === key ? "page" : undefined} onClick={() => onOpen(key)}>{label}</button>
          ))}
        </div>
      ))}
    </nav>
  );
}

const KIND_ICON = { works: "works", order: "box", learn: "learn" };

// Subscription plan codes from the server ("HOWDI_MEMBER", "free") shown as names ("HOWDI Member", "Free").
export const formatPlanLabel = (code) => String(code || "free").split(/[_\s]+/).filter(Boolean)
  .map((w) => (w.toUpperCase() === "HOWDI" ? "HOWDI" : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(" ");

// Slide-6 phone panel header: back chevron · centred title · optional right action ("Add"). Replaces the legacy
// "My HOWDI — All sections" disclosure and the green section bar. The frozen global header and dock are untouched.
export function HowdiMyHowdiPanelHeader({ title, onBack, action }) {
  return (
    <div className="howdi-mh-panel-head" data-howdi-mh-panel-head>
      <button type="button" className="howdi-mh-panel-back" onClick={onBack} aria-label="Back to My HOWDI"><HowdiIcon name="chev" size={20} /></button>
      <h2>{title}</h2>
      {action ? <button type="button" className="howdi-mh-panel-action" onClick={action.onClick}>{action.label}</button> : <span aria-hidden="true" />}
    </div>
  );
}

export default function HowdiMyHowdiDashboard({
  displayName, handle, roleBadges = [], walletBalance = 0, planLabel = "Free", completion = [], continueItems = [],
  recentOrder = null, onOpen, onEditProfile, onOpenContinue, onOpenOrder, onCopyHandle, copyNotice,
  avatarUrl = "", verified = false, premium = false, headline = "", publicLink = "", onBack,
}) {
  const done = completion.filter((c) => c.done).length;
  const pct = completion.length ? Math.round((done / completion.length) * 100) : 0;
  const booking = continueItems.find((i) => i.kind === "works") || null;
  const learning = continueItems.find((i) => i.kind === "learn") || null;
  const initial = String(displayName || "H").trim().slice(0, 1).toUpperCase();
  const pills = [premium ? "Premium" : null, verified ? "Verified" : null, ...roleBadges].filter(Boolean);
  return (
    <div className="howdi-mh" data-howdi-myhowdi>
      <header className="howdi-mh-title">
        {onBack ? <button type="button" className="howdi-mh-panel-back" onClick={onBack} aria-label="Close My HOWDI"><HowdiIcon name="chev" size={20} /></button> : null}
        <h1>My HOWDI</h1>
        <p>Manage your account, shopping, payments and more, all in one place.</p>
      </header>

      <div className="howdi-mh-grid">
        <section className="howdi-mh-card howdi-mh-profile" aria-label="Profile">
          <div className="howdi-mh-avatar" aria-hidden="true">{avatarUrl ? <img src={avatarUrl} alt="" /> : initial}</div>
          <div className="howdi-mh-who">
            <h2>{displayName}{verified ? <span className="howdi-mh-tick" role="img" aria-label="Verified"><HowdiIcon name="check" size={12} stroke={3} /></span> : null}</h2>
            <span className="howdi-mh-handle">@{handle}</span>
            {headline ? <span className="howdi-mh-headline">{headline}</span> : null}
            {pills.length ? <div className="howdi-mh-badges">{pills.map((b) => <span key={b} className={b === "Verified" ? "is-verified" : ""}>{b === "Verified" ? <HowdiIcon name="check" size={11} stroke={3} /> : null}{b}</span>)}</div> : null}
          </div>
          <button type="button" className="howdi-mh-btn" onClick={onEditProfile}>Edit profile</button>
          <button type="button" className="howdi-mh-profile-open" onClick={onEditProfile} aria-label="Edit profile"><HowdiIcon name="chev" size={18} /></button>
          <div className="howdi-mh-share">
            <b>Share your public profile</b>
            <div className="howdi-mh-share-row"><span>{publicLink || `@${handle}`}</span><button type="button" aria-label="Copy your public profile link" onClick={onCopyHandle}><HowdiIcon name="article" size={16} /></button></div>
            <small>{copyNotice || "This is your public handle. Your personal information stays private."}</small>
          </div>
        </section>

        <section className="howdi-mh-card howdi-mh-quick" aria-label="Quick access">
          <h3><span className="howdi-mh-lbl-desk">Quick access</span><span className="howdi-mh-lbl-phone">Account overview</span></h3>
          <div className="howdi-mh-quick-row">
            <button type="button" onClick={() => onOpen("wallet")}><span className="howdi-mh-qi"><HowdiIcon name="wallet" size={22} /></span><b>Wallet</b><strong>₹{Number(walletBalance || 0).toLocaleString("en-IN")}</strong><small>Available balance</small></button>
            <button type="button" onClick={() => onOpen("subscription")}><span className="howdi-mh-qi"><HowdiIcon name="star" size={22} /></span><b>Subscription</b><strong>{planLabel}</strong><small>Manage plan</small></button>
            <button type="button" onClick={() => onOpen("support")}><span className="howdi-mh-qi"><HowdiIcon name="comment" size={22} /></span><b>Support</b><strong>Get help</strong><small>Visit help centre</small></button>
          </div>
        </section>

        <section className="howdi-mh-card howdi-mh-completion" aria-label="Account completion">
          <h3>Account completion</h3>
          <small>{done} of {completion.length} completed</small>
          <div className="howdi-mh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
          <ul>
            {completion.map((c) => (
              <li key={c.key} className={`${c.done ? "is-done" : ""}${c.unavailable ? " is-unavailable" : ""}`}>
                <button type="button" onClick={() => onOpen(c.tab)}><span aria-hidden="true">{c.done ? <HowdiIcon name="check" size={14} stroke={2.4} /> : null}</span>{c.label}{c.unavailable ? <em>Not available yet</em> : null}</button>
              </li>
            ))}
          </ul>
        </section>

        {/* Phone (slide 6 panel 1): Quick links — each row only when real data exists. */}
        <section className="howdi-mh-card howdi-mh-links" aria-label="Quick links">
          <h3>Quick links</h3>
          {booking || recentOrder || learning ? (
            <ul>
              {booking ? <li><button type="button" className="howdi-mh-row" onClick={() => onOpenContinue(booking)}><span className="howdi-mh-ri"><HowdiIcon name="works" size={18} /></span><span className="howdi-mh-rt"><b>Upcoming booking</b><small>{booking.title} · {booking.status}</small></span><HowdiIcon name="chev" size={18} className="howdi-mh-chev" /></button></li> : null}
              {recentOrder ? <li><button type="button" className="howdi-mh-row" onClick={onOpenOrder}><span className="howdi-mh-ri"><HowdiIcon name="box" size={18} /></span><span className="howdi-mh-rt"><b>Recent order</b><small>{recentOrder.status}{recentOrder.when ? ` · ${recentOrder.when}` : ""}</small></span><HowdiIcon name="chev" size={18} className="howdi-mh-chev" /></button></li> : null}
              {learning ? <li><button type="button" className="howdi-mh-row" onClick={() => onOpenContinue(learning)}><span className="howdi-mh-ri"><HowdiIcon name="learn" size={18} /></span><span className="howdi-mh-rt"><b>Continue learning</b><small>{learning.title}{learning.status ? ` · ${learning.status}` : ""}</small></span><HowdiIcon name="chev" size={18} className="howdi-mh-chev" /></button></li> : null}
            </ul>
          ) : <p className="howdi-mh-empty">No bookings, orders or courses in progress yet.</p>}
        </section>

        <section className="howdi-mh-card howdi-mh-booking" aria-label="Upcoming booking">
          <h3>Upcoming booking</h3>
          {booking ? (
            <button type="button" className="howdi-mh-row" onClick={() => onOpenContinue(booking)}>
              <span className="howdi-mh-ri"><HowdiIcon name={KIND_ICON[booking.kind]} size={22} /></span>
              <span className="howdi-mh-rt"><b>{booking.title}</b><small>{booking.status}</small></span>
              <span className="howdi-mh-link">View details</span>
            </button>
          ) : <p className="howdi-mh-empty">No upcoming bookings or classes.</p>}
        </section>

        <section className="howdi-mh-card howdi-mh-order" aria-label="Recent order">
          <h3>Recent order</h3>
          {recentOrder ? (
            <button type="button" className="howdi-mh-row" onClick={onOpenOrder}>
              <span className="howdi-mh-ri"><HowdiIcon name="box" size={22} /></span>
              <span className="howdi-mh-rt"><b>{recentOrder.title}</b><small>{recentOrder.when}</small></span>
              <span className={`howdi-mh-status s-${recentOrder.tone}`}>{recentOrder.status}</span>
            </button>
          ) : <p className="howdi-mh-empty">No orders yet.</p>}
        </section>

        <section className="howdi-mh-card howdi-mh-privacy" aria-label="Notifications and privacy">
          <button type="button" className="howdi-mh-row" onClick={() => onOpen("security")}>
            <span className="howdi-mh-ri"><HowdiIcon name="bell" size={22} /></span>
            <span className="howdi-mh-rt"><b>Notifications &amp; privacy</b><small>Choose what you want to be notified about and control who can see your content.</small></span>
            <HowdiIcon name="chev" size={18} className="howdi-mh-chev" />
          </button>
          <button type="button" className="howdi-mh-text-link" onClick={() => onOpen("settings")}>Manage preferences</button>
        </section>
      </div>
    </div>
  );
}

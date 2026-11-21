import { useMemo, useState } from "react";
import { ZBtn, ZCard, ZField, ZInput, ZArea, ZNote } from "../ZenKit.jsx";
import { answerFaq, FAQS, findFaqs, HELP_CONTENT_VERSION, HELP_SOURCE, HELP_TOPICS } from "./helpContent.mjs";
import "./help-company.css";

const pillars = ["Connect", "Shop", "Spark", "Move", "Work", "Learn"];
const Screen = ({ id, title, intro, back, go, children }) => <main className="hc-page" data-testid={id}>
  <div className="hc-wrap">
    <header className="hc-head"><div className="hc-brand"><span aria-hidden="true">H</span><div><b>HOWDI</b><small>One identity. Many possibilities.</small></div></div>
      <nav aria-label="Help navigation"><button type="button" className="hc-nav" onClick={() => go("CW2-HELP")}>Help</button><button type="button" className="hc-nav" onClick={() => go("CW2-FAQ")}>FAQ</button><button type="button" className="hc-nav" onClick={() => go("CW2-CONTACT")}>Contact</button></nav>
    </header>
    <div className="hc-titlebar">{back && <button className="hc-back" type="button" onClick={back} aria-label="Go back">←</button>}<div><p className="hc-kicker">HOWDI · HELP & COMPANY</p><h1>{title}</h1><p>{intro}</p></div></div>
    {children}
    <footer className="hc-foot"><span>Guided public information. No private support case is created here.</span><nav aria-label="Company pages"><button type="button" onClick={() => go("CW2-ABOUT")}>About</button><button type="button" onClick={() => go("CW2-CAREERS")}>Careers</button><button type="button" onClick={() => go("CW2-PRIV")}>Privacy draft</button></nav></footer>
  </div>
</main>;

function Tile({ title, text, action, onClick }) { return <button type="button" className="hc-tile" onClick={onClick}><span><b>{title}</b><small>{text}</small></span><em aria-hidden="true">{action || "Open →"}</em></button>; }
function FaqCard({ faq, go }) { return <article className="hc-faq"><p className="hc-tag">{faq.topic}</p><h3>{faq.q}</h3><p>{faq.a}</p><small>Source: {faq.source}</small>{go && <button type="button" className="hc-inline" onClick={() => go("CW2-FAQ", { id: faq.id })}>Open FAQ</button>}</article>; }

export function EXT0115({ go, back }) {
  const [query, setQuery] = useState("");
  return <Screen id="CW2-HELP" title="How can we help?" intro="Find an approved product answer or choose the right help page." back={back} go={go}>
    <section className="hc-card"><label className="hc-search-label" htmlFor="help-search">Search help topics and questions</label><div className="hc-search"><input id="help-search" className="zk-input" value={query} placeholder="Try account, payments, school…" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go("CW2-FAQ", { q: query })} /><button type="button" onClick={() => go("CW2-FAQ", { q: query })}>Search</button></div></section>
    <section className="hc-grid" aria-label="Help topics"><Tile title="Browse FAQs" text="Reviewed answers with source notes." onClick={() => go("CW2-FAQ")} /><Tile title="Guided Help Assistant" text="Search the FAQ corpus; no live AI or message memory." onClick={() => go("CW2-CHAT")} /><Tile title="Contact HOWDI" text="Contact service details are awaiting verification." onClick={() => go("CW2-CONTACT")} /></section>
    <section className="hc-section"><div className="hc-section-title"><div><p className="hc-kicker">START HERE</p><h2>Featured answers</h2></div><button className="hc-inline" type="button" onClick={() => go("CW2-FAQ")}>All FAQs</button></div><div className="hc-grid">{FAQS.slice(0, 3).map((faq) => <FaqCard key={faq.id} faq={faq} go={go} />)}</div></section>
    <ZNote kind="info">Support for a Shop order, seller account or school record belongs in that product’s support flow. The company contact page does not create those cases.</ZNote>
  </Screen>;
}

export function EXT0116({ go, back, params = {} }) {
  const [query, setQuery] = useState(params.q || ""); const [topic, setTopic] = useState("All topics"); const [helpful, setHelpful] = useState({});
  const rows = useMemo(() => findFaqs({ query, topic }), [query, topic]);
  const detail = params.id ? FAQS.find((f) => f.id === params.id) : null;
  return <Screen id="CW2-FAQ" title="Frequently asked questions" intro="Answers from the reviewed HOWDI help corpus. Each answer shows its source." back={back} go={go}>
    {detail ? <><button type="button" className="hc-inline" onClick={back}>← All FAQs</button><FaqCard faq={detail} /><div className="hc-feedback"><span aria-live="polite">{helpful[detail.id] ? "Thanks. This response is not stored or sent." : "Was this helpful?"}</span><button type="button" aria-pressed={helpful[detail.id] === "yes"} onClick={() => setHelpful({ ...helpful, [detail.id]: "yes" })}>Yes</button><button type="button" aria-pressed={helpful[detail.id] === "no"} onClick={() => setHelpful({ ...helpful, [detail.id]: "no" })}>No</button></div></>
      : <><section className="hc-card hc-controls"><label htmlFor="faq-query">Search questions</label><ZInput id="faq-query" value={query} maxLength={120} placeholder="Search by a word or phrase" onChange={(e) => setQuery(e.target.value)} /><label htmlFor="faq-topic">Topic</label><select id="faq-topic" className="zk-input" value={topic} onChange={(e) => setTopic(e.target.value)}><option>All topics</option>{HELP_TOPICS.map((t) => <option key={t}>{t}</option>)}</select><small>Corpus {HELP_CONTENT_VERSION} · {HELP_SOURCE}</small></section>
        {!rows.length ? <div className="hc-card" role="status"><h2>No reviewed answer found</h2><p>Try another phrase or contact HOWDI. We do not invent an answer when the corpus has no match.</p><ZBtn kind="sec" onClick={() => go("CW2-CONTACT")}>Contact options</ZBtn></div> : <div className="hc-faq-list">{rows.map((faq) => <article className="hc-faq" key={faq.id}><p className="hc-tag">{faq.topic}</p><h2>{faq.q}</h2><p>{faq.a}</p><small>Source: {faq.source} · Corpus {HELP_CONTENT_VERSION}</small><div className="hc-feedback" role="group" aria-label={`Was “${faq.q}” helpful?`}><span aria-live="polite">{helpful[faq.id] ? "Thanks for your feedback. This response is not stored or sent." : "Was this helpful?"}</span><button type="button" aria-pressed={helpful[faq.id] === "yes"} onClick={() => setHelpful({ ...helpful, [faq.id]: "yes" })}>Yes</button><button type="button" aria-pressed={helpful[faq.id] === "no"} onClick={() => setHelpful({ ...helpful, [faq.id]: "no" })}>No</button></div></article>)}</div>}</>}
    <ZNote kind="info">These answers are general product guidance, not legal advice or account-specific support.</ZNote>
  </Screen>;
}

export function EXT0117({ go, back }) {
  const [question, setQuestion] = useState(""); const [answer, setAnswer] = useState(null); const [vote, setVote] = useState("");
  const ask = (e) => { e?.preventDefault(); const next = answerFaq(question); setAnswer(next); setVote(""); };
  return <Screen id="CW2-CHAT" title="HOWDI Help Assistant" intro="Guided answers from a fixed FAQ list. This is not a live AI model." back={back} go={go}>
    <div className="hc-chat-card"><ZNote kind="info">Your question stays on this screen only. Do not enter an OTP, password, HPay PIN, card number or sensitive personal information. No provider or server receives it.</ZNote>
      <div className="hc-prompts" aria-label="Suggested questions">{["What is HOWDI?", "Can I pay in HOWDI?", "Is this a live AI?", "How do I contact HOWDI?"] .map((q) => <button key={q} type="button" onClick={() => { setQuestion(q); setAnswer(answerFaq(q)); setVote(""); }}>{q}</button>)}</div>
      <form onSubmit={ask}><label htmlFor="guided-question">Ask about HOWDI</label><div className="hc-search"><ZInput id="guided-question" value={question} maxLength={240} placeholder="Ask a general product question" onChange={(e) => { setQuestion(e.target.value); setAnswer(null); }} /><button type="submit" disabled={!question.trim()}>Find answer</button></div></form>
      {answer ? <article className="hc-answer" aria-live="polite"><p className="hc-tag">{answer.topic} · reviewed answer</p><h2>{answer.q}</h2><p>{answer.a}</p><small>Source: {answer.source} · Corpus {HELP_CONTENT_VERSION}</small><div className="hc-feedback"><span aria-live="polite">{vote ? "Thanks. Feedback is temporary and not sent." : "Did this answer help?"}</span><button type="button" onClick={() => setVote("yes")}>Yes</button><button type="button" onClick={() => setVote("no")}>No</button></div></article>
        : question.trim() && <div className="hc-answer" role="status"><h2>No reviewed answer found</h2><p>Try a suggested question, browse the FAQ, or use the Contact page. The assistant does not generate or guess answers.</p><button className="hc-inline" type="button" onClick={() => go("CW2-FAQ", { q: question })}>Search all FAQs</button></div>}
      <p className="hc-contact-line">Still need help? <button type="button" className="hc-inline" onClick={() => go("CW2-CONTACT")}>Open contact options</button></p>
    </div>
  </Screen>;
}

export function EXT0118({ go, back }) {
  const topics = ["Legal entity and controller identity", "Data collected and purpose for each feature", "Recipients, vendors and international transfers", "Children and guardian consent", "Cookies, device data and location", "Automated decisions and profiling", "Retention schedule and deletion behaviour", "Access, correction and other user rights", "Privacy contact or grievance officer", "Policy version, effective date and consent records"];
  return <Screen id="CW2-PRIV" title="Privacy information · draft" intro="Prepared for review. This is not HOWDI’s published Privacy Policy." back={back} go={go}>
    <div className="hc-draft-banner" role="status"><b>DRAFT — legal and founder approval required</b><span>No effective date, retention period, legal entity, privacy contact or final deletion promise is approved here.</span></div>
    <nav className="hc-toc" aria-label="Draft contents"><b>Open review items</b>{topics.map((x, i) => <a key={x} href={`#hc-privacy-${i + 1}`}>{x}</a>)}</nav>
    <section className="hc-card"><p>This draft intentionally records questions for review instead of asserting unverified data practices. The repository’s retention framework says retention classes remain unapproved and no final deletion or anonymisation job exists.</p></section>
    {topics.map((x, i) => <section className="hc-card hc-policy-section" id={`hc-privacy-${i + 1}`} key={x}><h2>{x}</h2><p>Pending verified product, legal and founder input. No policy commitment is made by this placeholder.</p></section>)}
    <p className="hc-source-note">Content basis: Q-012-E and <code>docs/handover/review/account-lifecycle/RETENTION-POLICY-FRAMEWORK.md</code>.</p>
  </Screen>;
}

export function EXT0119({ go, back }) {
  return <Screen id="CW2-ABOUT" title="About HOWDI" intro="One identity. Many possibilities." back={back} go={go}>
    <section className="hc-card hc-about"><p>HOWDI is an app concept organised around one identity and six distinct pillars. The design brings community, everyday services and learning into one product framework.</p><h2>Six app pillars</h2><div className="hc-pillars">{pillars.map((p) => <div key={p}><b>{p}</b><small>{p === "Spark" ? "AI experiences" : p === "Learn" ? "Learning" : `${p} experiences`}</small></div>)}</div><p className="hc-subtle">The product scope does not verify incorporation, funding, offices, team biographies, user counts, vendor activity, public launch or service availability. This page makes no claims about them.</p></section>
    <section className="hc-grid"><Tile title="Help Center" text="Find reviewed product answers." onClick={() => go("CW2-HELP")} /><Tile title="Privacy draft" text="Read open legal and product review topics." onClick={() => go("CW2-PRIV")} /></section>
  </Screen>;
}

export function EXT0120({ go, back }) {
  return <Screen id="CW2-CAREERS" title="Careers at HOWDI" intro="Work on a community-focused product vision." back={back} go={go}>
    <section className="hc-card"><p>HOWDI’s product scope is organised around one identity and six app pillars: Connect, Shop, Spark, Move, Work and Learn. We do not publish unverified role descriptions or hiring promises.</p><div className="hc-openings"><span aria-hidden="true">—</span><h2>No verified openings published</h2><p>There are no authorised corporate job listings available on this page right now.</p></div><ZNote kind="info">This page does not collect CVs or expressions of interest. No hiring inbox or careers feed is connected.</ZNote></section>
  </Screen>;
}

export function EXT0121({ go, back }) {
  const [topic, setTopic] = useState(""); const [message, setMessage] = useState(""); const [trap, setTrap] = useState(""); const [attempted, setAttempted] = useState(false); const [status, setStatus] = useState("");
  const valid = topic && message.trim().length >= 10 && message.length <= 2000 && !trap;
  const submit = (e) => { e.preventDefault(); setAttempted(true); setStatus(""); if (trap) { setStatus("This form was blocked. Nothing was sent."); return; } if (!valid) { setStatus("Choose a topic and enter a message of at least 10 characters."); return; } setStatus("Contact service is not connected. Your message was not sent or stored."); };
  return <Screen id="CW2-CONTACT" title="Contact HOWDI" intro="Public contact details are awaiting founder verification." back={back} go={go}>
    <section className="hc-card"><div className="hc-draft-banner"><b>No verified public contact channel</b><span>Email, phone, registered address and service hours have not been supplied for publication.</span></div>
      <form className="hc-form" onSubmit={submit} noValidate>
        <label className="hc-trap" aria-hidden="true">Leave this field empty<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
        <label htmlFor="contact-topic">Topic</label><select id="contact-topic" className="zk-input" value={topic} aria-invalid={attempted && !topic} onChange={(e) => setTopic(e.target.value)}><option value="">Choose a topic</option><option value="general">General company question</option><option value="privacy">Privacy page feedback</option><option value="careers">Careers page feedback</option></select>
        <label htmlFor="contact-message">Message</label><ZArea id="contact-message" rows={5} value={message} maxLength={2000} aria-invalid={attempted && message.trim().length < 10} aria-describedby="contact-limit" placeholder="Do not include passwords, OTPs, payment details or sensitive personal information." onChange={(e) => setMessage(e.target.value)} />
        <small id="contact-limit">10–2,000 characters. Text remains only in this open page and is not transmitted or saved.</small>
        <p className="hc-consent">Submitting performs local validation only. It will not send or store the message because no approved contact backend is connected.</p>
        <ZBtn type="submit" kind="sec">Check message</ZBtn>
        {status && <p className="hc-status" role="status">{status}</p>}
      </form>
    </section>
    <section className="hc-grid"><Tile title="Guided Help" text="Look for an answer without sending your question." onClick={() => go("CW2-CHAT")} /><Tile title="Help Center" text="Browse product topics and FAQs." onClick={() => go("CW2-HELP")} /></section>
  </Screen>;
}

// Route-owner handoff only. Shared Customer routing intentionally does not import or mount these screens.
export const HELP_COMPANY_SCREENS = { EXT0115, EXT0116, EXT0117, EXT0118, EXT0119, EXT0120, EXT0121 };

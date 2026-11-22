// Versioned, deterministic FAQ corpus. Answers are limited to facts in the approved Q-012-E scope.
export const HELP_CONTENT_VERSION = "2026-11-22.1";
export const HELP_SOURCE = "Q-012-E approved product scope (GitHub issue #72, reviewed 2026-11-22)";

export const HELP_TOPICS = ["Getting started", "Account & OTP", "Privacy & safety", "Connect", "Shop", "Spark", "Move", "Work", "Learn", "Organisations & vendors", "Payments", "Reporting & contact"];

export const FAQS = [
  { id: "pillars", topic: "Getting started", q: "What is HOWDI?", a: "HOWDI is designed around one identity and six app pillars: Connect, Shop, Spark, Move, Work and Learn. The HOWDI logo opens Home; Spark stays in the centre of the app dock.", source: "Q-012-E approved brand and product scope" },
  { id: "identity", topic: "Account & OTP", q: "Do I need a separate account for each pillar?", a: "The approved product model uses one HOWDI identity across the app pillars. Sign-in and account access depend on the account controls shown in the app.", source: "Q-012-E approved brand and product scope" },
  { id: "otp-secret", topic: "Account & OTP", q: "Should I share my OTP or password with support?", a: "No. Never enter or send an OTP, password, HPay PIN, or full card number in this guided help assistant or a public contact form.", source: "Q-012-E chatbot safety contract" },
  { id: "privacy-draft", topic: "Privacy & safety", q: "Is this Privacy page the final policy?", a: "No. The page is a draft awaiting legal and founder approval. It does not publish binding terms or promise a retention period, deletion outcome, or data-sharing rule.", source: "Q-012-E policy approval gate; RETENTION-POLICY-FRAMEWORK.md" },
  { id: "shop-payment", topic: "Shop", q: "Can I pay for an order in HOWDI right now?", a: "Payments remain disabled for this approved preview scope. Do not treat an order or payment screen as a completed charge unless an authorised live flow confirms it.", source: "Q-012-E payments guidance; founder frozen requirement MONEY_DISABLED=true" },
  { id: "spark", topic: "Spark", q: "Is this help assistant the Spark AI assistant?", a: "No. This is a guided assistant that selects answers from HOWDI's reviewed FAQ text. It is not a live AI model and does not send your question to a provider.", source: "Q-012-E chatbot content contract" },
  { id: "learn", topic: "Learn", q: "Are Learn certificates the same as school report cards?", a: "No. Learn completion certificates describe HOWDI Learn course records. School report cards and institution-issued documents are separate records managed by the school or institute.", source: "Q-012-E FAQ scope; approved CW2 domain assignment" },
  { id: "org", topic: "Organisations & vendors", q: "Does this page provide Shop or seller support?", a: "No. Corporate Help is separate from Shop order support, seller support and school complaints. Use the support option shown in the relevant product when available.", source: "Q-012-E screen separation rules" },
  { id: "careers", topic: "Reporting & contact", q: "Where can I see current jobs at HOWDI?", a: "No verified corporate openings are published on this page. It does not collect CVs or expressions of interest.", source: "Q-012-E careers content contract" },
  { id: "contact", topic: "Reporting & contact", q: "Did my contact form message reach HOWDI?", a: "The public contact service is not connected here. A message entered on this screen is not sent or stored; the page must say so clearly.", source: "Q-012-E contact backend gate" },
  { id: "refund", topic: "Payments", q: "Can this assistant confirm a refund?", a: "No. It cannot inspect an order or confirm a refund. Check the relevant order screen for its actual status, or use the product's support option where available.", source: "Q-012-E no unsupported policy claims" },
];

export function findFaqs({ query = "", topic = "All topics" } = {}) {
  const q = String(query).trim().toLocaleLowerCase();
  return FAQS.filter((f) => (topic === "All topics" || f.topic === topic)
    && (!q || `${f.q} ${f.a} ${f.topic}`.toLocaleLowerCase().includes(q)));
}

export function answerFaq(query) {
  const text = String(query || "").trim();
  if (!text) return null;
  const ignored = new Set(["a", "an", "and", "are", "can", "do", "does", "for", "from", "how", "i", "in", "is", "it", "me", "my", "no", "of", "on", "or", "the", "this", "to", "we", "what", "when", "where", "which", "who", "why", "with", "you", "your", "question", "answer", "reviewed"]);
  const ranked = FAQS.map((faq) => {
    const words = new Set((text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((word) => word.length > 2 && !ignored.has(word)));
    const haystack = `${faq.q} ${faq.a} ${faq.topic}`.toLocaleLowerCase();
    const score = [...words].filter((word) => haystack.includes(word)).length;
    return { faq, score };
  }).sort((a, b) => b.score - a.score);
  return ranked[0]?.score ? ranked[0].faq : null;
}

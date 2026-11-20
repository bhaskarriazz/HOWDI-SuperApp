// Spark chat client logic (pure). Talks to the authenticated Spark Gateway (/api/v8/spark/*).
export const BASE = "/api/v8/spark";

export function sparkProviderMode(status) {
  if (!status || typeof status !== "object") return "loading";
  if (status.available === false) return "unavailable";
  if (status.available !== true) return "unconfirmed";
  if (status.real_ai === true && status.mock === false) return "real";
  if (status.real_ai === false && status.mock === true) return "mock";
  return "unconfirmed";
}

// Canonical 6 frozen pillars of HOWDI
export const CANONICAL_PILLARS = [
  { id: "connect", name: "Connect", desc: "Social, stories, vibes and community", icon: "users" },
  { id: "shop", name: "Shop", desc: "Storefront, groceries, local products and cart", icon: "cart" },
  { id: "spark", name: "Spark", desc: "Personal AI assistant, knowledge and doubts", icon: "spark" },
  { id: "move", name: "Move", desc: "Rides, autos, cabs and local transport", icon: "car" },
  { id: "work", name: "Work", desc: "Local tasks, household help, services and gigs", icon: "briefcase" },
  { id: "learn", name: "Learn", desc: "Courses, certifications, lessons and skills", icon: "book" },
];

// Incremental SSE parser: feed text, get complete events and the unparsed rest.
export function parseSSE(buf) {
  const events = []; let rest = String(buf);
  for (let i; (i = rest.indexOf("\n\n")) >= 0;) {
    const blk = rest.slice(0, i); rest = rest.slice(i + 2);
    const name = (blk.match(/^event: (.*)$/m) || [])[1]; const raw = (blk.match(/^data: (.*)$/m) || [])[1];
    if (!name) continue; let data = null; try { data = JSON.parse(raw); } catch { data = null; }
    events.push({ name, data });
  }
  return { events, rest };
}

export const errorText = (code, status) => ({
  QUOTA_EXHAUSTED: "You’ve used today’s Spark messages. Try again tomorrow.",
  PROVIDER_UNAVAILABLE: "Real AI isn’t enabled yet, so Spark can’t answer. Nothing was sent or charged.",
  PROVIDER_FAILED: "Spark couldn’t finish this answer. What arrived is kept — you can ask again.",
  BUSY: "Spark is still answering your last message.",
  TEXT_TOO_LONG: "That message is too long. Keep it under 2,000 characters.",
  TEXT_REQUIRED: "Type a message first.",
  CONVERSATION_FULL: "This chat is full. Start a new one.",
  SIGN_IN_REQUIRED: "Sign in to use Spark.",
})[code] || (status === 401 ? "Sign in to use Spark." : status === 429 ? "Too many requests. Wait a moment." : "Spark didn’t respond. Nothing was lost — try again.");

// Sends one message and streams the answer. onEvent receives {name,data}. Resolves when the stream ends; rejects with {code,status}.
export async function streamMessage({ apiBase, headers, fetchImpl, code, text, signal, onEvent }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  const r = await f(`${apiBase}${BASE}/conversations/${code}/messages`, { method: "POST", signal, headers: { "Content-Type": "application/json", ...(headers || {}) }, body: JSON.stringify({ text, stream: true }) });
  if (!/event-stream/.test(r.headers.get("content-type") || "")) { let j = null; try { j = await r.json(); } catch { j = null; } throw Object.assign(new Error(j?.message || "Request failed"), { code: j?.code, status: r.status }); }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); const p = parseSSE(buf); buf = p.rest; p.events.forEach(onEvent); }
}

// Cancel an active message generation on the server
export async function cancelStream({ apiBase = "", headers = {}, fetchImpl, code }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  try {
    const r = await f(`${apiBase}${BASE}/conversations/${code}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(headers || {}) },
      body: JSON.stringify({}),
    });
    return r.json().catch(() => ({ cancelled: false }));
  } catch {
    return { cancelled: false };
  }
}

// Fetch available domain assistants
export async function getAssistants({ apiBase = "", headers = {}, fetchImpl }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  try {
    const r = await f(`${apiBase}${BASE}/assistants`, {
      headers: { ...(headers || {}) },
    });
    return r.json().catch(() => ({ assistants: [] }));
  } catch {
    return { assistants: [] };
  }
}

// Classifies natural language text into one of the 6 canonical pillars
export function classifyPillarIntent(text = "") {
  const s = String(text).toLowerCase();

  // 1. Move (rides, cab, auto, transport, commute)
  if (/\b(ride|cab|auto|taxi|driver|transport|pickup|drop|travel|commute|route|fare|rickshaw|scooter|bike\s*ride)\b/.test(s)) {
    return {
      pillar: "move",
      title: "Book with Move",
      description: "Fast rides with upfront fixed fares",
      action: "Open Move",
      confidence: 0.95,
      route: "M01",
    };
  }

  // 2. Work (plumber, electrician, cleaner, cook, painter, technician, household help)
  if (/\b(plumber|electrician|carpenter|painter|maid|cook|cleaner|repair|technician|worker|household|hire|gig|gardener|appliance|mechanic)\b/.test(s)) {
    return {
      pillar: "work",
      title: "Hire on Work",
      description: "Verified local service professionals",
      action: "Open Work",
      confidence: 0.95,
      route: "W01",
    };
  }

  // 3. Shop (buy, order, cart, store, price, purchase, organic, grocery)
  if (/\b(buy|order|shop|store|product|price|purchase|cart|grocer|vegetable|fruit|cotton|handicraft|organic|snack|spice|delivery)\b/.test(s)) {
    return {
      pillar: "shop",
      title: "Shop on HOWDI",
      description: "Direct from verified local makers & vendors",
      action: "Open Shop",
      confidence: 0.9,
      route: "S01",
    };
  }

  // 4. Learn (learn, course, class, lesson, study, cert, tutor, teacher)
  if (/\b(learn|course|class|lesson|study|certificate|tutorial|teacher|tutor|skill|english|math|science|exam|education|academy)\b/.test(s)) {
    return {
      pillar: "learn",
      title: "Learn on HOWDI",
      description: "Practical courses, skill badges and certifications",
      action: "Open Learn",
      confidence: 0.9,
      route: "L01",
    };
  }

  // 5. Connect (vibe, story, post, chat, message, friend, community, creator)
  if (/\b(vibe|story|stories|post|message|friend|community|group|creator|article|chat|social|follow|feed)\b/.test(s)) {
    return {
      pillar: "connect",
      title: "Connect & Vibes",
      description: "Share vibes, stories and connect with friends",
      action: "Open Connect",
      confidence: 0.85,
      route: "C01",
    };
  }

  // 6. Spark (default central AI assistant)
  return {
    pillar: "spark",
    title: "Ask Spark",
    description: "Spark AI text assistance and structured discovery",
    action: "Continue chat",
    confidence: 0.8,
    route: "SP02",
  };
}

// Parses structured discovery actions from content
export function parseStructuredActions(content = "") {
  if (!content) return [];
  const actions = [];

  // 1. Explicit tags: [action:pillar|title|desc]
  const tagRegex = /\[(?:action|recommend|discovery):\s*([a-z]+)\s*\|\s*([^|\]]+)(?:\|\s*([^\]]+))?\]/gi;
  let match;
  while ((match = tagRegex.exec(content)) !== null) {
    const pillar = match[1].toLowerCase();
    if (["connect", "shop", "spark", "move", "work", "learn"].includes(pillar)) {
      actions.push({
        pillar,
        title: match[2].trim(),
        description: match[3]?.trim() || `Explore in ${pillar.toUpperCase()}`,
        action: `Open ${pillar.charAt(0).toUpperCase() + pillar.slice(1)}`
      });
    }
  }

  // 2. Keyword fallback for relevant non-spark intent
  if (actions.length === 0) {
    const intent = classifyPillarIntent(content);
    if (intent && intent.pillar !== "spark" && intent.confidence >= 0.85) {
      actions.push(intent);
    }
  }

  return actions;
}

// Route text message to domain assistant or canonical pillar
export async function routeMessage({ apiBase = "", headers = {}, fetchImpl, text }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  try {
    const r = await f(`${apiBase}${BASE}/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(headers || {}) },
      body: JSON.stringify({ text }),
    });
    return await r.json().catch(() => ({ assistant: classifyPillarIntent(text).pillar }));
  } catch {
    return { assistant: classifyPillarIntent(text).pillar };
  }
}

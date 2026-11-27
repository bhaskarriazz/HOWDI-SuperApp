import { moduleSessionReady } from "../sessionRequest.mjs";
import { classifyPillarIntent } from "./sparkChat.mjs";

export const SPARK_DESTINATIONS = {
  connect: { title: "Explore stories and media", destination: "HOWDI Connect", icon: "msg", description: "Open Connect to browse its stories, videos, music, news and communities. Availability depends on Connect.", area: "connect" },
  shop: { title: "Find a product", destination: "HOWDI Shop", icon: "bag", description: "Search the existing Shop catalogue. Shop owns product availability, prices and checkout.", area: "shop", screen: "SH02" },
  work: { title: "Find a service", destination: "HOWDI Work", icon: "tool", description: "Explore jobs, workers and services in Work. Hiring requires Work’s own review and confirmation.", area: "work", screen: "W01" },
  learn: { title: "Find a class", destination: "HOWDI Learn", icon: "cap", description: "Explore existing classes, teachers and skills. Any unavailable feature remains labelled in Learn.", area: "learn", screen: "L01" },
  ride: { title: "Prepare a ride", destination: "HOWDI Move", icon: "car", description: "Open Move to review availability and safety. Your ride has not been requested.", area: "move", screen: "M01" },
  kisan: { title: "Open farm tools", destination: "Kisan", icon: "spark", description: "Open the existing Kisan role experience. Live weather and mandi prices are unavailable in Spark.", area: "roles", screen: "K01" },
};

export function isCurrent(origin, live) {
  try {
    const snapshot = origin.callerOrigin;
    const boundary = snapshot ? snapshot.boundary : origin.sessionBoundary;
    const epoch = snapshot ? snapshot.epoch : origin.authEpoch;
    return boundary === live.sessionBoundary && epoch === live.authEpoch && moduleSessionReady(origin);
  } catch {
    return false;
  }
}

export function sparkIntent(text) {
  const query = String(text ?? "").normalize("NFKC").toLowerCase();
  if (/\bplaza\b/.test(query) && !/\b(?:shopping plaza|pizza)\b/.test(query)) {
    return { kind: "clarify", text: "Did you mean a shopping plaza, pizza, or another place?" };
  }
  if (/\b(?:shopping plaza|nearby places?|places? near me|find (?:a|the) place|weather|forecast)\b/.test(query) &&
      !/\b(?:mandi|kisan|farm(?:ing|er|ers)?)\b/.test(query)) {
    return { kind: "unavailable", text: "Spark has no connected source for live places or weather. Try another question." };
  }
  if (/\b(?:mandi|agmarknet|kisan|farm(?:ing|er|ers)?|agriculture|crop prices?)\b/.test(query)) return { kind: "route", key: "kisan" };
  if (/\b(?:music|songs?|videos?|news|podcasts?|live streams?|stories|vibes?|articles?|entertainment)\b/.test(query)) return { kind: "route", key: "connect" };
  if (/\b(?:pizza|products?|vendors?|groceries|shopping)\b/.test(query)) return { kind: "route", key: "shop" };
  if (/\b(?:jobs?|workers?|services?|employment|open roles)\b/.test(query)) return { kind: "route", key: "work" };
  if (/\b(?:schools?|students?|courses?|teachers?|lessons?|classes|education|study)\b/.test(query)) return { kind: "route", key: "learn" };
  if (/\b(?:rides?|taxis?|cabs?|rickshaws?|transport)\b/.test(query)) return { kind: "route", key: "ride" };
  const { pillar } = classifyPillarIntent(query);
  return pillar === "spark" ? { kind: "chat" } : { kind: "route", key: pillar === "move" ? "ride" : pillar };
}

export function openSparkDestination(origin, destination, query) {
  if (destination.area === "roles" && !origin.user) return origin.requireLogin?.();
  if (destination.area === "connect" && typeof origin.openArea === "function") return origin.openArea("connect", "home");
  if (typeof origin.openZen === "function") {
    return origin.openZen(destination.area, destination.screen, destination.area === "shop" ? { q: query } : {});
  }
  if (typeof origin.openArea === "function") return origin.openArea(destination.area);
  throw new Error("This feature couldn’t open. Try again.");
}

export function recognitionTranscript(results) {
  const parts = Array.from(results || [], (item) => String(item[0]?.transcript || "").trim());
  return parts.filter(Boolean).join(" ").slice(0, 2000);
}

export function recognitionFailure(code) {
  if (code === "not-allowed" || code === "service-not-allowed" || code === "NotAllowedError" || code === "SecurityError") {
    return { phase: "denied", caption: "Microphone access was blocked. You can still type your request." };
  }
  if (code === "no-speech") return { phase: "error", caption: "No speech was detected. Try again or type your request." };
  return { phase: "error", caption: "Voice input couldn’t finish. Try again or type your request." };
}

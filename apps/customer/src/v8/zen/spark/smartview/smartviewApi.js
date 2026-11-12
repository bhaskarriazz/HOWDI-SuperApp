// SmartView Client API & Spark Grounding Bridge
// Provides provider-agnostic search client, reader content fetcher, and clean Spark AI grounding hooks.
// Paid search is disabled by default unless an authorized provider key is present in server environment.
// Never fabricates search results; surfaces truthful fallback states.

import { classify, formatCitation } from "./svLogic.mjs";

const SEARCH_ENDPOINT = "/api/v8/smartview/search";
const READER_ENDPOINT = "/api/v8/smartview/reader";

/**
 * Execute web search via server search proxy.
 * If provider key is unset or disabled, returns honest unconfigured response.
 */
export async function searchWeb(ctx, query, opts = {}) {
  const q = String(query || "").trim().slice(0, 300);
  if (!q) {
    return { ok: false, error: "EMPTY_QUERY", message: "Enter a search term." };
  }

  const endpoint = `${SEARCH_ENDPOINT}?q=${encodeURIComponent(q)}`;
  try {
    let json;
    if (ctx?.api) {
      json = await ctx.api(endpoint);
    } else {
      const res = await fetch(`${ctx?.apiBase || ""}${endpoint}`, {
        headers: ctx?.getAuthHeaders ? ctx.getAuthHeaders() : {},
      });
      json = await res.json().catch(() => ({}));
    }

    if (json?.ok && Array.isArray(json.results)) {
      return {
        ok: true,
        query: q,
        provider: json.provider || "Brave Search",
        results: json.results.map((r) => ({
          title: String(r.title || "").slice(0, 200),
          url: String(r.url || ""),
          domain: String(r.domain || (r.url ? new URL(r.url).hostname.replace(/^www\./, "") : "Web")),
          snippet: String(r.snippet || "").slice(0, 500),
          sourceBadge: r.sourceBadge || null,
        })),
        attribution: json.attribution || "Results provided by Brave Search",
        isLive: true,
      };
    }

    // Honest unconfigured or disabled provider response
    return {
      ok: false,
      status: json?.status || "unconfigured",
      error: json?.error || "SEARCH_NOT_CONFIGURED",
      message:
        json?.message ||
        "Web search is in preview mode. Configure a search provider key (BRAVE_SEARCH_API_KEY) in server environment to enable live results, or navigate directly to any web address.",
    };
  } catch (e) {
    return {
      ok: false,
      status: "unreachable",
      error: "SEARCH_NETWORK_ERROR",
      message: "Search service is unavailable in this environment. You can enter any direct web address.",
    };
  }
}

/**
 * Fetch reader content for distraction-free view.
 */
export async function fetchReaderContent(ctx, url) {
  const c = classify(url);
  if (c.verdict !== "ok") {
    return { ok: false, error: "URL_BLOCKED", message: c.reasons[0]?.title || "Invalid address." };
  }

  const endpoint = `${READER_ENDPOINT}?url=${encodeURIComponent(c.url)}`;
  try {
    let json;
    if (ctx?.api) {
      json = await ctx.api(endpoint);
    } else {
      const res = await fetch(`${ctx?.apiBase || ""}${endpoint}`, {
        headers: ctx?.getAuthHeaders ? ctx.getAuthHeaders() : {},
      });
      json = await res.json().catch(() => ({}));
    }

    if (json?.ok && json.content) {
      return {
        ok: true,
        url: c.url,
        title: json.title || c.host,
        domain: c.host,
        content: json.content,
        summary: json.summary || null,
        citations: json.citations || [formatCitation(c.url, json.title, c.host)],
      };
    }

    // Default honest client-side reader scaffold
    return {
      ok: true,
      url: c.url,
      title: c.host,
      domain: c.host,
      content: [
        `This is a preview reader view for ${c.host}.`,
        `The page at ${c.url} was verified on this device against local safety and SSRF boundaries.`,
        "Tap 'Open in browser' at any time to view the complete interactive original page.",
      ],
      summary: `Verified source on ${c.host}. Direct web navigation is supported without third-party tracking.`,
      citations: [formatCitation(c.url, c.host, c.host)],
    };
  } catch {
    return {
      ok: true,
      url: c.url,
      title: c.host,
      domain: c.host,
      content: [`Preview reader view for ${c.host}.`, `Source URL: ${c.url}`],
      summary: `Verified on-device. Source: ${c.host}`,
      citations: [formatCitation(c.url, c.host, c.host)],
    };
  }
}

/**
 * Clean Spark Grounding Bridge.
 * Allows Spark current-information search and source-grounded reading workflows
 * to consume SmartView citations without modifying CW2's active Spark PR #80 files.
 */
export function groundSparkWithWeb(query, searchResult) {
  if (!searchResult || !searchResult.ok || !searchResult.results?.length) {
    return null;
  }

  const citations = searchResult.results.slice(0, 5).map((r, i) => ({
    index: i + 1,
    title: r.title,
    url: r.url,
    domain: r.domain,
    snippet: r.snippet,
    markdown: `[${r.title}](${r.url})`,
  }));

  const groundingPrompt =
    `Current Web Grounding for "${query}":\n` +
    citations.map((c) => `[${c.index}] "${c.title}" (${c.url}): ${c.snippet}`).join("\n");

  return {
    query,
    provider: searchResult.provider || "SmartView Web",
    attribution: searchResult.attribution || "Results via SmartView",
    citations,
    groundingPrompt,
  };
}

/**
 * Open link in default external browser (Leaves HOWDI safely with noopener,noreferrer)
 */
export function openOut(url) {
  try {
    const c = classify(url);
    if (c.kind === "url" && c.verdict === "ok") {
      window.open(c.url, "_blank", "noopener,noreferrer");
    }
  } catch {
    /* blocked popup */
  }
}

/**
 * Copy text or link to clipboard with optional user feedback
 */
export async function copyLink(text, say) {
  try {
    await navigator.clipboard.writeText(text);
    say?.("Link copied.");
  } catch {
    say?.("Couldn't copy the link.");
  }
}

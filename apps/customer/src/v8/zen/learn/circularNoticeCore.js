// Headless document operations only. The caller must obtain the active scope
// and institution from the authenticated host; these checks are not authorization.
const FIELDS = {
  title: 120,
  body: 4000,
  audience: 10,
  issueDate: 10,
  refNumber: 120,
  signatory: 160,
};
const AUDIENCES = new Set(["school", "staff", "guardians"]);

function scopeOf(scope) {
  if (!scope || typeof scope.sessionBoundary !== "string" || !scope.sessionBoundary.trim()
    || typeof scope.spaceCode !== "string" || !scope.spaceCode.trim()) {
    throw new Error("An active session and school are required.");
  }
  return { sessionBoundary: scope.sessionBoundary, spaceCode: scope.spaceCode };
}

function draftOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid notice draft.");
  const draft = {};
  for (const [field, max] of Object.entries(FIELDS)) {
    const text = value[field] ?? "";
    if (typeof text !== "string" || text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
      throw new Error(`Invalid ${field}.`);
    }
    draft[field] = text;
  }
  if (draft.audience && !AUDIENCES.has(draft.audience)) throw new Error("Invalid audience.");
  if (draft.issueDate) {
    const date = new Date(`${draft.issueDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.issueDate) || !Number.isFinite(date.getTime())
      || date.toISOString().slice(0, 10) !== draft.issueDate) throw new Error("Invalid issue date.");
  }
  return draft;
}

export function serializeCircularDraft(scope, draft) {
  return JSON.stringify({ version: 1, scope: scopeOf(scope), draft: draftOf(draft) });
}

export function deserializeCircularDraft(scope, serialized) {
  const expected = scopeOf(scope);
  if (typeof serialized !== "string" || serialized.length > 20000) throw new Error("Invalid saved notice draft.");
  let saved;
  try { saved = JSON.parse(serialized); } catch { throw new Error("Invalid saved notice draft."); }
  if (!saved || saved.version !== 1 || !saved.scope
    || saved.scope.sessionBoundary !== expected.sessionBoundary || saved.scope.spaceCode !== expected.spaceCode) {
    throw new Error("Notice draft belongs to a different session or school.");
  }
  return draftOf(saved.draft);
}

function documentOf(scope, institution, serializedDraft) {
  scopeOf(scope);
  if (!institution || institution.spaceCode !== scope.spaceCode || typeof institution.name !== "string"
    || !institution.name.trim() || institution.name.length > 160
    || (institution.affiliation != null && (typeof institution.affiliation !== "string" || institution.affiliation.length > 160))) {
    throw new Error("The active institution does not match the school.");
  }
  const data = deserializeCircularDraft(scope, serializedDraft);
  if (data.title.trim().length < 2 || !data.body.trim() || !data.audience || !data.issueDate
    || !data.refNumber.trim() || !data.signatory.trim()) {
    throw new Error("Complete the notice title, body, audience, date, reference and signatory.");
  }
  return {
    institution: { name: institution.name.trim(), affiliation: (institution.affiliation || "").trim() },
    draft: data,
  };
}

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);
const audienceLabel = (value) => ({ school: "Whole school", staff: "Staff", guardians: "Guardians" })[value];

// A standalone, inert document. It can be opened locally and printed by the host.
export function renderCircularDocument(scope, institution, serializedDraft) {
  const { institution: org, draft: d } = documentOf(scope, institution, serializedDraft);
  const e = escapeHtml;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${e(d.title)}</title><style>
@page { size: A4; margin: 18mm; }
body { color: #000; background: #fff; font: 12pt/1.5 sans-serif; overflow-wrap: anywhere; }
header { border-bottom: 1px solid; padding-bottom: 1em; }
h1 { font-size: 18pt; } h2 { font-size: 15pt; }
p { white-space: pre-wrap; } section, footer { margin-top: 1.5em; }
footer { break-inside: avoid; } @media print { body { margin: 0; } }
</style></head><body><header><h1>${e(org.name)}</h1>${org.affiliation ? `<p>${e(org.affiliation)}</p>` : ""}</header>
<main><h2>${e(d.title)}</h2><p>Reference: ${e(d.refNumber)}\nIssue date: ${e(d.issueDate)}\nAudience: ${e(audienceLabel(d.audience))}</p>
<section><p>${e(d.body)}</p></section><footer><p>Authorized signatory: ${e(d.signatory)}</p></footer></main></body></html>`;
}

export function exportCircularDocument(scope, institution, serializedDraft) {
  return new Blob([renderCircularDocument(scope, institution, serializedDraft)], { type: "text/html;charset=utf-8" });
}

function linesFor(ctx, text, width) {
  const lines = [];
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    const characters = segmenter ? Array.from(segmenter.segment(paragraph), (item) => item.segment) : Array.from(paragraph);
    for (const char of characters) {
      const next = line + char;
      if (line && ctx.measureText(next).width > width) { lines.push(line); line = char; }
      else line = next;
      if (ctx.measureText(line).width > width) throw new Error("A character is too wide to render.");
    }
    lines.push(line);
  }
  return lines;
}

// The fixed 4:5 image must fit without clipping; long notices can use the document export instead.
export async function exportCircularWebP(scope, institution, serializedDraft, createCanvas = () => document.createElement("canvas")) {
  const { institution: org, draft: d } = documentOf(scope, institution, serializedDraft);
  const canvas = createCanvas();
  canvas.width = 1080; canvas.height = 1350;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.toBlob !== "function") throw new Error("WebP export is not supported.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000"; ctx.textBaseline = "top";
    let y = 70;
    const draw = (text, font, lineHeight, gap = 0) => {
      ctx.font = font;
      const lines = linesFor(ctx, text, 940);
      if (y + lines.length * lineHeight > 1280) throw new Error("Notice is too long for an image; use the document export.");
      for (const line of lines) { ctx.fillText(line, 70, y); y += lineHeight; }
      y += gap;
    };
    draw(org.name, "bold 42px sans-serif", 52, 8);
    if (org.affiliation) draw(org.affiliation, "28px sans-serif", 38, 8);
    draw(d.title, "bold 38px sans-serif", 48, 20);
    draw(`Reference: ${d.refNumber}\nIssue date: ${d.issueDate}\nAudience: ${audienceLabel(d.audience)}`, "26px sans-serif", 36, 24);
    draw(d.body, "30px sans-serif", 42, 30);
    draw(`Authorized signatory: ${d.signatory}`, "28px sans-serif", 38);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob || blob.type !== "image/webp" || !blob.size) throw new Error("WebP export failed or is unsupported.");
    return blob;
  } finally {
    canvas.width = 0; canvas.height = 0;
  }
}

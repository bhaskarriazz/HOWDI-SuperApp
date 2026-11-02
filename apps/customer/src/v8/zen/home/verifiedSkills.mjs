// X20 — verified skills from GET /api/v8/me/skills/verified (HOWDI Learn records only). Pure view model.
// Only two kinds exist: "credential" (an active HOWDI Learn certificate) and "teacher" (practice/project a teacher approved).
// Anything else is dropped. A self-added skill is NEVER promoted to verified here — not even when the names are identical.
import { prettyDay } from "./weekView.mjs";
const CHIP = { credential: "Verified credential", teacher: "Teacher-verified" };
const day = (iso) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(iso || "")); return m ? prettyDay(m[1]) : ""; };
export function fromServer(d) {
  if (!d || !Array.isArray(d.verified)) return null;
  return d.verified.filter((v) => v && typeof v.skill === "string" && v.skill.trim() && CHIP[v.kind]).map((v) => {
    const when = day(v.verified_at);
    const sub = v.kind === "credential"
      ? [v.basis || "HOWDI Learn certificate", v.issued_by ? `issued by ${v.issued_by}` : "", when].filter(Boolean).join(" · ")
      : [v.basis || "Reviewed by a teacher", v.level || "", v.count > 1 ? `${v.count} reviewed` : "", when].filter(Boolean).join(" · ");
    return { key: `${v.kind}:${v.skill}:${v.basis || ""}`, name: v.skill.trim(), chip: CHIP[v.kind], sub };
  });
}
export const bannerText = (verifiedLoaded) => verifiedLoaded
  ? 'Skills marked Verified come from HOWDI Learn records. Skills you add yourself are saved on this device and marked "Self-added" so nobody mistakes them for checked skills.'
  : 'Verification isn\'t connected yet. Skills here are added by you, saved on this device, and marked "Self-added" so nobody mistakes them for checked skills.';

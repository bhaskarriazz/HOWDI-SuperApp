// Build-only private-preview presentation gate. The backend independently enforces
// referral unavailability; this flag grants no authority and is inert on production hosts.
export function previewReferralsDisabled(env = {}, location = {}) {
  return env.VITE_HOWDI_PREVIEW_REFERRALS_DISABLED === "1" &&
    ["beta.howdi.in", "localhost", "127.0.0.1"].includes(location.hostname);
}

export function signupReferralCode(search, disabled) {
  return disabled ? "" : new URLSearchParams(search).get("ref") || "";
}

export const PREVIEW_REFERRALS_DISABLED = previewReferralsDisabled(
  import.meta.env,
  typeof window === "undefined" ? {} : window.location,
);

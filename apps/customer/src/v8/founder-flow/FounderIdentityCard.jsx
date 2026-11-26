import { useEffect, useState } from "react";
import HowdiRibbonMark from "../../components/HowdiRibbonMark.jsx";
import "./founder-onboarding-steps.css";

const handleOf = (value) => {
  const handle = String(value || "").trim().replace(/^@/, "");
  return /^[a-z0-9._-]{1,30}$/i.test(handle) ? handle : "";
};

function publicAvatarUrl(value, apiBase) {
  const url = String(value || "").trim();
  if (/^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i.test(url)) return url;
  if (!/^https?:\/\//i.test(url) && !/^\/(?![\/\\])/.test(url)) return "";
  try {
    const target = new URL(url, apiBase || window.location.origin);
    if (target.username || target.password || !["https:", "http:"].includes(target.protocol)) return "";
    return target.href;
  } catch { return ""; }
}

export function useNativeRoleIdentity({ user, apiBase, sessionToken, isCurrent }) {
  const handle = handleOf(user?.public_username);
  const [avatar, setAvatar] = useState(null);
  useEffect(() => {
    if (!handle || !sessionToken || !isCurrent()) return;
    const request = new AbortController();
    const base = String(apiBase || "").replace(/\/$/, "");
    fetch(`${base}/api/connect/public-profile/username/${encodeURIComponent(handle)}`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
      cache: "no-store",
      signal: request.signal,
    }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      const profile = data?.profile;
      if (!request.signal.aborted && isCurrent() && handleOf(profile?.public_username).toLowerCase() === handle.toLowerCase()) {
        setAvatar({ handle, url: publicAvatarUrl(profile.avatar_url || profile.profile_image || profile.avatar_data, apiBase) });
      }
    }).catch(() => { /* The current account's initial remains available. */ });
    return () => request.abort();
  }, [apiBase, handle, sessionToken]); // The caller's session fence is captured with this request.
  if (!isCurrent()) return null;
  return {
    name: user?.full_name || user?.name || "",
    public_username: handle,
    avatar: avatar?.handle === handle ? avatar.url : "",
  };
}

export default function FounderIdentityCard({ user, styleKey = "blue", finish = "horizon", variant = "founder", children, testId }) {
  const [failedAvatar, setFailedAvatar] = useState("");
  const name = user?.full_name || user?.name || "";
  const handle = handleOf(user?.public_username);
  const avatar = user?.avatar || "";
  const native = variant !== "founder";
  const strip = variant === "strip";
  const heading = name || handle || "HOWDI member";
  return (
    <div className={`hos-pass-card theme-${styleKey} finish-${finish}${native ? " nr4-identity-card" : ""}${strip ? " nr4-card-strip" : ""}`} data-testid={testId}>
      {!strip && <div className="hos-pass-top">
        <span className="hos-card-logo"><HowdiRibbonMark size={native ? 25 : 34} label="" /></span>
        <strong>{native ? "HOWDI Identity Card" : "HOWDI"}</strong>
        {!native && <span className="hos-pass-badge">Member</span>}
      </div>}
      <div className={native ? "hos-pass-identity nr4-identity-person" : "hos-pass-identity"}>
        {native && <span className="nr4-avatar" aria-hidden="true">
          {avatar && avatar !== failedAvatar
            ? <img src={avatar} alt="" referrerPolicy="no-referrer" onError={() => setFailedAvatar(avatar)} />
            : heading.charAt(0).toUpperCase()}
        </span>}
        {native ? <div className="nr4-identity-copy">
          <strong>{heading}</strong>
          <p className="hos-pass-handle">{handle ? `@${handle}` : "Public username setup pending"}</p>
        </div> : <>
          <h2>{name}</h2>
          <p className="hos-pass-handle">{handle ? `@${handle}` : "Public username setup pending"}</p>
        </>}
      </div>
      {children}
    </div>
  );
}

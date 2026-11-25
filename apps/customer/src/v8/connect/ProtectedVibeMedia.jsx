import React, { useEffect, useRef, useState } from "react";
import { validateVibeMediaUrl, fetchVibeMediaBlob } from "./vibeMediaClient.mjs";

/**
 * ProtectedVibeMedia: Render video with authenticated byte fetch for /media/vibes/ URLs.
 * Handles:
 * - Bearer authorization
 * - Session epoch boundary & cleanup
 * - Instant revokeObjectURL on unmount or session switch
 */
export default function ProtectedVibeMedia({
  src,
  token,
  sessionEpoch,
  isCurrentSession,
  poster,
  controls = false,
  muted = true,
  autoPlay = false,
  loop = true,
  playsInline = true,
  className = "",
  style,
  onLoadedMetadata,
  onTimeUpdate,
  onClick,
  videoRef
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const localRef = useRef(null);
  const ref = videoRef || localRef;

  const isProtected = Boolean(src && validateVibeMediaUrl(src));

  useEffect(() => {
    if (!isProtected) {
      setBlobUrl(null);
      setError(null);
      return;
    }

    if (!token) {
      setError("Sign in required to play private media");
      return;
    }

    const controller = new AbortController();
    let currentObjectUrl = null;
    setLoading(true);
    setError(null);

    fetchVibeMediaBlob({
      url: src,
      token,
      signal: controller.signal
    })
      .then((blob) => {
        if (controller.signal.aborted) return;
        if (typeof isCurrentSession === "function" && !isCurrentSession()) return;
        currentObjectUrl = URL.createObjectURL(blob);
        setBlobUrl(currentObjectUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoading(false);
        setError("Media currently unavailable");
      });

    return () => {
      controller.abort();
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
      }
      if (ref.current) {
        try {
          ref.current.pause?.();
          ref.current.removeAttribute?.("src");
          ref.current.load?.();
        } catch {}
      }
    };
  }, [src, token, sessionEpoch, isProtected]);

  if (isProtected && error) {
    return (
      <div className={`vf2-media-unavailable ${className}`} style={{ display: "grid", placeItems: "center", background: "#0b1226", color: "#8da2bc", minHeight: 200, ...style }}>
        <small>{error}</small>
      </div>
    );
  }

  if (isProtected && loading && !blobUrl) {
    return (
      <div className={`vf2-media-loading ${className}`} style={{ display: "grid", placeItems: "center", background: "#0b1226", color: "#8da2bc", minHeight: 200, ...style }}>
        <small>Loading media…</small>
      </div>
    );
  }

  const effectiveSrc = isProtected ? blobUrl : src;

  return (
    <video
      ref={ref}
      src={effectiveSrc || undefined}
      poster={poster}
      controls={controls}
      muted={muted}
      autoPlay={autoPlay}
      loop={loop}
      playsInline={playsInline}
      className={className}
      style={style}
      onLoadedMetadata={onLoadedMetadata}
      onTimeUpdate={onTimeUpdate}
      onClick={onClick}
    />
  );
}

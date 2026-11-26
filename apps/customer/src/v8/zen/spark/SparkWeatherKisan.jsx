// Spark Weather & Kisan uses the existing owner-scoped Kisan profile read only.
// Forecasts and market data remain unavailable until approved providers/contracts exist.
import { LifecycleStatus } from "../../lifecycle/LifecycleStatus.jsx";
import { useKisanProfile } from "../roles/ZenKisan.jsx";
import { ZPage } from "../ZenKit.jsx";
import { SparkSectionNav } from "./SparkNews.jsx";
import "./spark-kisan.css";

function openKisanProfile(ctx) {
  if (typeof ctx?.openZen === "function") return ctx.openZen("roles", "K01");
  return ctx?.openArea?.("roles");
}

export function SP09({ ctx, go, back }) {
  const { life, profile, statusKey, reload } = useKisanProfile(ctx);
  const signedIn = Boolean(ctx?.user);
  const loading = signedIn && life.phase === "loading";
  const hasProfile = Boolean(profile && (profile.location_text || profile.language_code));

  return <div className="spark-kisan-screen">
    <ZPage title="Weather & Kisan" kicker="SPARK · UTILITIES" sub="Farm information stays within your existing HOWDI account." onBack={back} className="spark-kisan-page">
      <SparkSectionNav active="utilities" go={go} />
      <header className="spark-kisan-lead">
        <span className="spark-kisan-mark" aria-hidden="true">✳</span>
        <div><span className="spark-kisan-overline">FARM DESK</span><h2>Local context, when connected.</h2><p>We use only the area already saved to your Kisan profile. Spark does not request device location.</p></div>
      </header>
      <section className="spark-kisan-profile" aria-labelledby="spark-kisan-profile-title">
        <div className="spark-kisan-section-head"><div><span className="spark-kisan-label">YOUR PROFILE</span><h3 id="spark-kisan-profile-title">Kisan preferences</h3></div><button type="button" className="spark-kisan-manage" onClick={() => signedIn ? openKisanProfile(ctx) : ctx?.requireLogin?.()}>{signedIn ? "Manage profile" : "Sign in"}</button></div>
        {!signedIn && <p className="spark-kisan-state" role="status">Sign in to view your own Kisan area and language preferences.</p>}
        {loading && <p className="spark-kisan-state" role="status">Loading your Kisan profile…</p>}
        {statusKey && <LifecycleStatus state={statusKey} method="GET" variant="inline" onRetry={reload} />}
        {signedIn && life.phase === "done" && hasProfile && <div className="spark-kisan-values"><div><small>Saved area</small><b>{profile.location_text || "Not set"}</b></div><div><small>Preferred language</small><b>{profile.language_code || "Not set"}</b></div></div>}
        {signedIn && life.phase === "done" && !hasProfile && <p className="spark-kisan-state" role="status">Your Kisan profile has no area or language details yet. Use Manage profile to review it.</p>}
      </section>
      <div className="spark-kisan-data-grid">
        <article className="spark-kisan-data-card" role="status"><span className="spark-kisan-data-icon" aria-hidden="true">☀</span><div><span className="spark-kisan-label">WEATHER</span><h3>Forecast unavailable</h3><p>An eligible weather provider is not connected or rights-reviewed in this build. No forecast is estimated or shown.</p></div><span className="spark-kisan-status">Not connected</span></article>
        <article className="spark-kisan-data-card" role="status"><span className="spark-kisan-data-icon" aria-hidden="true">⌂</span><div><span className="spark-kisan-label">MANDI & CROPS</span><h3>Market data unavailable</h3><p>AGMARKNET or another approved source has not been integrated here. Prices and crop advice are not displayed.</p></div><span className="spark-kisan-status">Not connected</span></article>
      </div>
      <p className="spark-kisan-note">This screen reads only the existing Kisan profile API. It does not collect GPS, infer crops, book services or save new farm data.</p>
    </ZPage>
  </div>;
}

export default SP09;

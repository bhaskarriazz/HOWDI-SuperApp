// HOWDI Dismissible First-Run Orientation Model.
// Provides localized Telugu/English guidance for new Khammam beta participants.
// Invariant (R01): Uses only canonical 6-pillar dock navigation (shop, works, connect).
// Invariant (R02): Persists dismissal permanently across sessions (howdi_home_welcome_dismissed).
// Invariant (R03): No synthetic or unapproved routes.

export const DEFAULT_DISMISSAL_STORAGE_KEY = "howdi_home_welcome_dismissed";

export function isOrientationDismissed(storageKey = DEFAULT_DISMISSAL_STORAGE_KEY) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    return window.localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

export function dismissOrientation(storageKey = DEFAULT_DISMISSAL_STORAGE_KEY) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(storageKey, "1");
      return true;
    }
  } catch {
    // Ignore storage quota or security errors
  }
  return false;
}

export function resolveOrientationPillars(locality = "Khammam", lang = "en") {
  const isTelugu = lang === "te";
  const loc = locality || "Khammam";

  return [
    {
      key: "shop",
      icon: "shop",
      pillar: "shop",
      title: isTelugu ? "స్థానిక దుకాణాలు" : "Local Shops",
      subtitle: isTelugu
        ? `${loc} తాజా స్వీట్లు, నిత్యావసరాలు & చేతిపనులు`
        : `Explore ${loc} sweets, groceries & crafts`,
      chipLabel: isTelugu ? "షాపులు చూడండి" : "Explore Shops",
    },
    {
      key: "works",
      icon: "works",
      pillar: "works",
      title: isTelugu ? "గృహ మరమ్మతులు & సర్వీసులు" : "Home Repairs & Services",
      subtitle: isTelugu
        ? "ధృవీకరించబడిన ఎలక్ట్రీషియన్లు, ప్లంబర్లు & టెక్నీషియన్లు"
        : "Verified electricians, plumbers & technicians",
      chipLabel: isTelugu ? "సర్వీస్ పొందండి" : "Find Repairman",
    },
    {
      key: "connect",
      icon: "connect",
      pillar: "connect",
      title: isTelugu ? "కమ్యూనిటీ అప్‌డేట్స్" : "Community Feed",
      subtitle: isTelugu
        ? `${loc} సమాచారం, పోస్ట్‌లు & నోటీసులు`
        : `Connect with ${loc} neighbors, updates & news`,
      chipLabel: isTelugu ? "కనెక్ట్ అవ్వండి" : "Join Feed",
    },
  ];
}

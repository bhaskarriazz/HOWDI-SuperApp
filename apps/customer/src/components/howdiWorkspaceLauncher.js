// HOWDI Role-Aware Workspace Launcher Model.
// Reconciles active session roles with verified operational workspaces.
// Invariant (R01): School/Organisation administrative tools are NOT inferred from role labels.
// Invariant (R02): CUSTOMER is the permanent base role.
// Invariant (R03): No synthetic or unapproved workspaces are exposed.

export const KNOWN_OPERATIONAL_ROLES = Object.freeze(["VENDOR", "WORKER", "TEACHER", "CREATOR"]);

export function normalizeRoleCode(raw) {
  if (!raw) return "";
  if (typeof raw === "object") {
    raw = raw.code || raw.name || raw.role || "";
  }
  const clean = String(raw).trim().toUpperCase();
  if (clean === "VENDOR" || clean === "SELLER") return "VENDOR";
  if (clean === "WORKER" || clean === "HELPER") return "WORKER";
  if (clean === "TEACHER" || clean === "INSTRUCTOR" || clean === "TUTOR") return "TEACHER";
  if (clean === "CREATOR" || clean === "INFLUENCER") return "CREATOR";
  if (clean === "CUSTOMER") return "CUSTOMER";
  // Non-operational or unverified roles are not mapped to operational workspaces
  return clean;
}

export function extractOperationalRoles(rolesList = []) {
  const set = new Set();
  if (!Array.isArray(rolesList)) return [];
  for (const r of rolesList) {
    // The authenticated My HOWDI endpoint returns server-derived role records
    // with an effective status. A label alone or a pending application is not
    // authority to expose an operational workspace.
    if (!r || typeof r !== "object" || String(r.status || "").toUpperCase() !== "ACTIVE") continue;
    const code = normalizeRoleCode(r.code);
    if (KNOWN_OPERATIONAL_ROLES.includes(code)) {
      set.add(code);
    }
  }
  return KNOWN_OPERATIONAL_ROLES.filter((code) => set.has(code));
}

export const WORKSPACE_DEFINITIONS = Object.freeze({
  VENDOR: {
    key: "vendor-workspace",
    role: "VENDOR",
    icon: "shop",
    badgeLabel: "Vendor",
    title: {
      en: "Vendor Workspace",
      te: "వెండర్ వర్క్‌స్పేస్",
    },
    subtitle: {
      en: "Manage products, inventory & customer orders",
      te: "ఉత్పత్తులు, ఇన్వెంటరీ & ఆర్డర్లు నిర్వహించండి",
    },
    action: {
      en: "Open Storefront",
      te: "స్టోర్‌ఫ్రంట్ తెరవండి",
    },
    target: { pillar: "shop", view: "vendor" },
  },
  WORKER: {
    key: "worker-workspace",
    role: "WORKER",
    icon: "works",
    badgeLabel: "Worker",
    title: {
      en: "Works Console",
      te: "వర్క్స్ కన్సోల్",
    },
    subtitle: {
      en: "Manage service listings, rate cards & client leads",
      te: "సర్వీస్ వివరాలు, రేట్లు & లీడ్స్ నిర్వహించండి",
    },
    action: {
      en: "View Leads",
      te: "లీడ్స్ చూడండి",
    },
    target: { pillar: "works", view: "console" },
  },
  TEACHER: {
    key: "teacher-workspace",
    role: "TEACHER",
    icon: "learn",
    badgeLabel: "Teacher",
    title: {
      en: "Teacher Desk",
      te: "టీచర్ డెస్క్",
    },
    subtitle: {
      en: "Curate courses, lessons & track learner progress",
      te: "కోర్సులు, పాఠాలు & విద్యార్థుల పురోగతి",
    },
    action: {
      en: "Open Desk",
      te: "డెస్క్ తెరవండి",
    },
    target: { pillar: "learn", view: "teach" },
  },
  CREATOR: {
    key: "creator-workspace",
    role: "CREATOR",
    icon: "camera",
    badgeLabel: "Creator",
    title: {
      en: "Creator Studio",
      te: "క్రియేటర్ స్టూడియో",
    },
    subtitle: {
      en: "Author vibes, articles & tag shoppable products",
      te: "వైబ్స్, ఆర్టికల్స్ & ప్రోడక్ట్ ట్యాగింగ్",
    },
    action: {
      en: "Open Studio",
      te: "స్టూడియో తెరవండి",
    },
    target: { pillar: "connect", view: "creator" },
  },
});

export function resolveWorkspaceItems(rolesList = [], lang = "en") {
  const l = lang === "te" ? "te" : "en";
  const activeRoles = extractOperationalRoles(rolesList);
  return activeRoles.map((roleCode) => {
    const def = WORKSPACE_DEFINITIONS[roleCode];
    return {
      key: def.key,
      role: def.role,
      icon: def.icon,
      badgeLabel: def.badgeLabel,
      title: def.title[l] || def.title.en,
      subtitle: def.subtitle[l] || def.subtitle.en,
      action: def.action[l] || def.action.en,
      target: def.target,
    };
  });
}

// PUT /api/connect/profile/me replaces the whole profile row (fields left out are reset — Codex gap C10), so every save must
// send the complete current profile. This maps the own-profile DTO (K5E_PROFILE_OWN_COLUMNS, snake_case) back to the PUT body.
const ENUM = (v, ok, dflt) => (ok.includes(String(v || "").toUpperCase()) ? String(v).toUpperCase() : dflt);
export function profileToBody(p = {}, patch = {}) {
  return {
    headline: p.headline || "", about: p.about || "", privateProfile: Boolean(p.private_profile), activityVisible: p.activity_visible !== false,
    storyAudience: p.story_audience || "EVERYONE", messageMode: p.message_mode || "EVERYONE",
    profileType: ENUM(p.profile_type, ["PERSONAL", "PROFESSIONAL", "CREATOR", "INSTITUTION", "STUDENT", "ORGANIZATION"], "PERSONAL"),
    professionalCategory: ENUM(p.professional_category, ["GENERAL", "EDUCATION", "STUDENT", "INSTITUTE", "SERVICE_JOB", "BUSINESS", "CREATOR", "TECHNOLOGY", "AI", "QUANTUM_COMPUTING", "PUBLIC_AFFAIRS", "POLITICS", "HEALTH", "ARTS", "MUSIC", "COMEDY", "TRAVEL", "SPORTS", "SCIENCE", "FINANCE", "SOCIAL_IMPACT"], "GENERAL"),
    professionTitle: p.profession_title || "", organizationName: p.organization_name || "", educationFocus: p.education_focus || "",
    expertise: p.expertise || "", interests: p.interests || "", statusMessage: p.status_message || "",
    availabilityStatus: ENUM(p.availability_status, ["AVAILABLE", "BUSY", "DO_NOT_DISTURB", "AWAY", "OPEN_TO_WORK", "HIRING", "OPEN_TO_COLLAB"], "AVAILABLE"),
    discoverable: p.discoverable !== false, contactPermission: ENUM(p.contact_permission, ["EVERYONE", "FOLLOWERS", "FOLLOWING", "NO_ONE"], "EVERYONE"),
    creatorMode: Boolean(p.creator_mode), professionalMode: Boolean(p.professional_mode), portfolioUrl: p.portfolio_url || "",
    socialLinks: p.social_links && typeof p.social_links === "object" ? p.social_links : {},
    studentLevel: p.student_level || "", institutionType: p.institution_type || "", serviceArea: p.service_area || "", serviceRateText: p.service_rate_text || "",
    visitorVisibility: ENUM(p.visitor_visibility, ["EVERYONE", "FOLLOWERS", "NO_ONE"], "EVERYONE"),
    followerListVisibility: ENUM(p.follower_list_visibility, ["EVERYONE", "FOLLOWERS", "ONLY_ME"], "EVERYONE"),
    mentionPermission: ENUM(p.mention_permission, ["EVERYONE", "FOLLOWERS", "NO_ONE"], "EVERYONE"),
    tagPermission: ENUM(p.tag_permission, ["EVERYONE", "FOLLOWERS", "NO_ONE"], "FOLLOWERS"),
    ...patch,
  };
}

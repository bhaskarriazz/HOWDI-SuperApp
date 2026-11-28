// Select a School after-login destination only from the authenticated org/spaces DTO.
// This is navigation convenience; each School screen/API still enforces its own permissions.
const SCHOOL_ADMIN_ROLES = new Set(["owner", "principal", "school_admin"]);

export function schoolPostLoginScreen(spaces) {
  if (!Array.isArray(spaces)) return null;

  const schools = spaces.filter((space) =>
    space && space.kind === "school" && typeof space.code === "string" && space.code.trim() && typeof space.role === "string",
  );
  const schoolCodes = new Set(schools.map((space) => space.code.trim()));

  // Multiple school memberships need an explicit school choice; never pick one by list order.
  if (schoolCodes.size !== 1) return null;
  const memberships = schools.filter((space) => space.code.trim() === [...schoolCodes][0]);

  // Multiple role rows in one school are also ambiguous. Keep the canonical Home in that case.
  if (memberships.length !== 1) return null;

  const role = memberships[0].role.trim().toLowerCase();
  if (SCHOOL_ADMIN_ROLES.has(role)) return "CA04";
  if (role === "student") return "CA08";
  return null;
}

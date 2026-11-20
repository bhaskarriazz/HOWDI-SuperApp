// CW2 → Gemini Home continuation contract. These targets use the existing
// Learn course screen and the public course code supplied by the Home API.
const COURSE_CODE = /^CRS-[0-9A-F]{12}$/;

export function homeCourseDestination(course) {
  const code = String(course?.public_key || "");
  const route = String(course?.route || "");
  if (!COURSE_CODE.test(code) || route !== `/learn/courses/${code}`) return null;
  return Object.freeze({ area: "learn", screen: "L04", params: Object.freeze({ code }), route });
}

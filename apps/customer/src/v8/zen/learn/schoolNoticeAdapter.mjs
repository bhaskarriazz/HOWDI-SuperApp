export const SCHOOL_NOTICE_AUDIENCES = Object.freeze(["school", "section", "staff", "guardians"]);

function invalid(message) {
  return Object.assign(new Error(message), { code: "INVALID_INPUT", status: 400 });
}

export function schoolNoticePayload(form, publish = true) {
  if (!form || typeof form !== "object" || Array.isArray(form)) {
    throw invalid("Enter the notice details.");
  }

  const audience = form.audience || "school";
  const title = form.title;
  const body = form.body == null ? "" : form.body;
  if (!SCHOOL_NOTICE_AUDIENCES.includes(audience)) {
    throw invalid("Choose a supported notice audience.");
  }
  if (typeof title !== "string" || title.trim().length < 2 || title.length > 120) {
    throw invalid("The title must be between 2 and 120 characters.");
  }
  if (typeof body !== "string" || body.length > 4000) {
    throw invalid("Notice details must be 4,000 characters or fewer.");
  }
  if (publish !== true && publish !== false) {
    throw invalid("Choose whether to save a draft or publish the notice.");
  }

  const payload = { audience, title, body, publish };
  if (audience === "section") {
    if (typeof form.class !== "string" || !form.class.trim()
      || typeof form.section !== "string" || !form.section.trim()) {
      throw invalid("Choose a class and section for this notice.");
    }
    payload.class = form.class;
    payload.section = form.section;
  }
  return payload;
}

/**
 * Mounting contract: pass the `api` supplied by SchoolGate, which is already bound
 * to the selected school. Keep loading, success, empty and error presentation in
 * the approved host screen; API authorization and tenant checks remain server-side.
 */
export function submitSchoolNotice(api, form, publish = true) {
  if (!api || typeof api.createNotice !== "function") {
    throw new TypeError("A tenant-bound school API client is required.");
  }
  return api.createNotice(schoolNoticePayload(form, publish));
}

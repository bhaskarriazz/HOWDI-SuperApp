export const OCCASION_TYPES = {
  birthday: "Birthday", anniversary: "Anniversary", graduation: "Graduation",
  certification: "Certification", milestone: "Personal milestone",
};

export const OCCASION_AUDIENCES = {
  only_me: "Only me", close_friends: "My close friends", mutual: "Mutual followers",
  followers: "People who follow me", following: "People I follow", public: "Eligible signed-in members",
};

const REF = /^oc_[A-Za-z0-9_-]{22}$/;
const OWNER_PATH = "/api/v8/me/important-dates";

export function newOccasion() {
  return {
    type: "birthday", label: "", recurrence: "annual", month: "", day: "", year: "",
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    audience: "only_me", share_consent: false,
  };
}

function timeZone(value) {
  if (typeof value !== "string" || value.length > 100
      || !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(value)) {
    throw new Error("Enter a valid IANA time zone, such as Asia/Kolkata.");
  }
  try { return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone; }
  catch { throw new Error("Enter a valid IANA time zone, such as Asia/Kolkata."); }
}

export function occasionWrite(form, { sharingReady = false } = {}) {
  const { type, recurrence, audience } = form;
  if (!Object.hasOwn(OCCASION_TYPES, type)) throw new Error("Choose an occasion type.");
  if (!Object.hasOwn(OCCASION_AUDIENCES, audience)) throw new Error("Choose an audience.");
  if (!["annual", "once"].includes(recurrence) || (type === "birthday" && recurrence !== "annual")) {
    throw new Error("Birthdays repeat annually. Choose annual or one-time for other occasions.");
  }
  if (recurrence === "annual" && form.year != null && form.year !== "") {
    throw new Error("Annual occasions use month and day only.");
  }

  const month = Number(form.month), day = Number(form.day);
  const year = recurrence === "once" ? Number(form.year) : null;
  const calendarYear = year ?? 2000;
  if (![calendarYear, month, day].every(Number.isInteger) || calendarYear < 1900 || calendarYear > 9999
      || month < 1 || month > 12 || day < 1 || day > 31
      || new Date(Date.UTC(calendarYear, month - 1, day)).getUTCMonth() !== month - 1) {
    throw new Error("Enter a valid calendar date.");
  }

  const label = type === "milestone" ? (form.label || "").trim() || null : null;
  if (label && ([...label].length > 80 || /[\p{Cc}\p{Cf}]/u.test(label))) {
    throw new Error("Use up to 80 characters without control characters.");
  }
  const shared = audience !== "only_me";
  if (shared && form.share_consent !== true) throw new Error("Confirm that you want to share this occasion.");
  if (shared && !sharingReady) throw new Error("Sharing is unavailable for this account.");
  if (shared && label) throw new Error("Custom milestone text can only be used for a private occasion.");

  const fields = { type, label, recurrence, month, day, time_zone: timeZone(form.time_zone.trim()),
    audience, share_consent: shared, wishes_enabled: false, reminders_enabled: false };
  return year === null ? fields : { ...fields, year };
}

function ownedOccasion(item) {
  if (!item || typeof item.ref !== "string" || !REF.test(item.ref)) return null;
  try {
    // Existing labels and preferences can be read without enabling dispatch
    // or allowing this editor to change those preferences.
    const fields = occasionWrite({ ...item, label: item.audience === "only_me" ? item.label : "" }, { sharingReady: true });
    return {
      ...fields, ref: item.ref, label: item.type === "milestone" && typeof item.label === "string" ? item.label.slice(0, 160) : fields.label,
      wishes_enabled: item.wishes_enabled === true, reminders_enabled: item.reminders_enabled === true,
      year: fields.year ?? null,
    };
  } catch { return null; }
}

async function readJson(response, expectedStatus) {
  if (response?.status !== expectedStatus) throw Object.assign(new Error("Occasion request failed."), { status: response?.status });
  try { return await response.json(); } catch { throw new Error("The service did not return a confirmed result."); }
}

export async function loadOccasions(request, signal) {
  const data = await readJson(await request(OWNER_PATH, { method: "GET", cache: "no-store", signal }), 200);
  const records = Array.isArray(data?.items) ? data.items.map(ownedOccasion) : null;
  if (!records || records.some((record) => !record) || new Set(records.map(({ ref }) => ref)).size !== records.length) {
    throw new Error("The service did not return a valid occasion list.");
  }
  return records;
}

export function strongVersion(value) {
  return typeof value === "string" && /^"[!\x23-\x7e]+"$/.test(value) ? value : null;
}

export function prepareOccasionSave({ fields, ref, version, operationKey }) {
  const editing = ref != null;
  if (editing && (!REF.test(ref) || !strongVersion(version))) throw new Error("Reload this occasion before editing.");
  if (typeof operationKey !== "string" || !operationKey) throw new Error("A save operation key is required.");
  const path = editing ? `${OWNER_PATH}/${ref}` : OWNER_PATH;
  const headers = { "Content-Type": "application/json", "Idempotency-Key": operationKey };
  if (editing) headers["If-Match"] = version;
  const body = JSON.stringify(fields);
  return async (request, signal) => {
    const response = await request(path, { method: editing ? "PUT" : "POST", headers, body, cache: "no-store", signal });
    const data = await readJson(response, editing ? 200 : 201);
    const record = ownedOccasion(data?.occasion);
    if (!record || (editing && record.ref !== ref)
        || Object.entries(JSON.parse(body)).some(([key, value]) => record[key] !== value)
        || record.wishes_enabled || record.reminders_enabled) {
      throw new Error("The service did not confirm the requested date and preferences.");
    }
    return { record, version: strongVersion(response.headers?.get("etag")) };
  };
}

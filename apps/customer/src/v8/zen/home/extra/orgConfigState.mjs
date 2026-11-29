export const CONFIG_MODULES = Object.freeze(["School", "Learn", "Shop", "Grocery", "Seller", "Work", "Move", "Kisan", "Sports", "Events"]);
export const CONFIG_TEMPLATES = Object.freeze(["blank", "guided"]);
export const CONFIG_BASE_FORM = Object.freeze(["Name", "Contact"]);
export const CONFIG_MAX = Object.freeze({ modules: 10, fields: 20, form: 32, stages: 12, label: 40 });

const EMPTY = Object.freeze({
  template: "blank",
  modules: Object.freeze([]),
  fields: Object.freeze([]),
  form: Object.freeze(["Name", "Contact"]),
  stages: Object.freeze(["New", "In progress", "Complete"]),
  automation: false
});

// A tenant reference is the organisation's public code. Shape only: the server owns membership, this file only refuses to carry a
// draft across codes (or from anything that is not a code-shaped string).
const TENANT_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/;
const isTenantCode = (value) => typeof value === "string" && TENANT_CODE.test(value);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const plainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const label = (value) => {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text && text.length <= CONFIG_MAX.label && !CONTROL.test(text) ? text : "";
};
const unique = (list) => list.filter((item, i) => list.indexOf(item) === i);

export const emptyConfigDraft = () => ({ ...EMPTY, modules: [], fields: [], form: [...EMPTY.form], stages: [...EMPTY.stages] });

// Every draft that leaves this module is rebuilt from the whitelist below: unknown keys are dropped, every collection is bounded,
// de-duplicated and checked against its catalogue.
export function normalizeConfigDraft(draft) {
  const base = emptyConfigDraft();
  if (!plainObject(draft)) return base;
  const template = CONFIG_TEMPLATES.includes(draft.template) ? draft.template : base.template;
  const modules = Array.isArray(draft.modules)
    ? CONFIG_MODULES.filter((name) => draft.modules.includes(name))
    : base.modules;
  const fields = Array.isArray(draft.fields)
    ? unique(draft.fields.map(label).filter(Boolean)).slice(0, CONFIG_MAX.fields)
    : base.fields;
  const allowedForm = [...CONFIG_BASE_FORM, ...fields];
  const form = Array.isArray(draft.form)
    ? unique(draft.form.filter((name) => typeof name === "string" && allowedForm.includes(name))).slice(0, CONFIG_MAX.form)
    : base.form;
  const stages = Array.isArray(draft.stages)
    ? unique(draft.stages.map(label).filter(Boolean)).slice(0, CONFIG_MAX.stages)
    : base.stages;
  return {
    template,
    modules: modules.slice(0, CONFIG_MAX.modules),
    fields,
    form,
    stages: stages.length ? stages : [...EMPTY.stages],
    automation: draft.automation === true
  };
}

export const copyConfigDraft = (draft) => normalizeConfigDraft(draft);

// Tenant isolation: carry nothing unless both codes are code-shaped and identical.
export function configDraftForTenant(draft, draftTenant, selectedTenant) {
  return isTenantCode(draftTenant) && isTenantCode(selectedTenant) && draftTenant === selectedTenant ? copyConfigDraft(draft) : emptyConfigDraft();
}

// Navigation over the ordered step ids owned by the screen: never a step pointing at itself, never out of range.
export function configNav(order, id) {
  const ids = Array.isArray(order) ? order : [];
  const index = ids.indexOf(id);
  if (index < 1) return null;
  return {
    step: index,
    total: ids.length - 1,
    previous: index - 1 >= 1 ? ids[index - 1] : null,
    next: index + 1 < ids.length ? ids[index + 1] : null
  };
}

// What still keeps this preview from being a complete description. Publish itself stays blocked until a real API exists.
export function configIssues(draft) {
  const plan = normalizeConfigDraft(draft);
  const issues = [];
  if (!plan.modules.length) issues.push({ code: "modules", message: "Choose at least one module so the preview describes something." });
  if (!plan.form.length) issues.push({ code: "form", message: "Choose at least one sample form field." });
  return issues;
}

// A description of what the automation idea would do. Nothing here is scheduled, sent or stored.
export function automationPreview(draft) {
  const plan = normalizeConfigDraft(draft);
  if (!plan.automation) return [];
  const targets = plan.modules.length ? plan.modules.slice(0, 3) : ["record"];
  return targets.map((module) => ({
    key: `reminder:${module}`,
    when: plan.modules.length ? `When someone adds a ${module} record` : "When a new record is added",
    then: "Show a follow-up reminder idea to your team"
  }));
}

export function setConfigTemplate(draft, template) {
  const next = copyConfigDraft(draft);
  if (template === "guided") return { ...next, template, modules: next.modules.length ? next.modules : ["Shop", "Grocery", "Seller"] };
  return { ...next, template: "blank", modules: [] };
}

export function toggleConfigChoice(draft, collection, value) {
  if (!new Set(["modules", "form"]).has(collection)) return copyConfigDraft(draft);
  const next = copyConfigDraft(draft);
  next[collection] = next[collection].includes(value) ? next[collection].filter((item) => item !== value) : [...next[collection], value];
  return normalizeConfigDraft(next);
}

export function addConfigLabel(draft, collection, value) {
  if (!new Set(["fields", "stages"]).has(collection)) return copyConfigDraft(draft);
  const text = label(value);
  const next = copyConfigDraft(draft);
  if (!text || next[collection].includes(text)) return next;
  next[collection] = [...next[collection], text];
  return normalizeConfigDraft(next);
}

export function removeConfigItem(draft, collection, value) {
  if (!new Set(["fields", "stages"]).has(collection)) return copyConfigDraft(draft);
  const next = copyConfigDraft(draft);
  if (collection === "stages" && next.stages.length <= 1) return next;
  next[collection] = next[collection].filter((item) => item !== value);
  return next;
}

export function setConfigAutomation(draft, enabled) {
  return normalizeConfigDraft({ ...copyConfigDraft(draft), automation: Boolean(enabled) });
}

// Capability gate for the Studio, kept pure so every state is checkable without a browser. The Studio unlocks only when the
// answer is 2xx, names the selected organisation and lists structure.manage; every other outcome fails closed.
export const CONFIG_CAPABILITY = "structure.manage";
export const configCanManage = (capabilities) => Array.isArray(capabilities) && capabilities.includes(CONFIG_CAPABILITY);

export function configGateFor({ status, data, error, spaceCode }) {
  const denied = Boolean(error && (error.status === 401 || error.status === 403));
  if (status === "error") return { state: denied ? "denied" : "error", denied, retryable: !denied };
  if (status !== "ready") return { state: "loading", denied: false, retryable: false };
  const space = data && typeof data.space === "string" ? data.space : null;
  if (!space || space !== spaceCode) return { state: "stale", denied: false, retryable: true };
  const capabilities = data && Array.isArray(data.effective_capabilities) ? data.effective_capabilities : null;
  if (!capabilities) return { state: "stale", denied: false, retryable: true };
  if (!capabilities.includes(CONFIG_CAPABILITY)) return { state: "denied", denied: true, retryable: false };
  return { state: "ready", denied: false, retryable: false, capabilities };
}

// Organisation A/B switching: the preview belongs to one organisation, so moving to another clears it rather than porting it,
// and the screen says why it was cleared. Returning to the same organisation keeps the draft it was handed.
export function configSwitchDraft(draft, fromCode, toCode) {
  if (!isTenantCode(toCode)) return { draft: emptyConfigDraft(), cleared: Boolean(draft) };
  if (!isTenantCode(fromCode) || toCode === fromCode) return { draft: copyConfigDraft(draft), cleared: false };
  return { draft: emptyConfigDraft(), cleared: true };
}

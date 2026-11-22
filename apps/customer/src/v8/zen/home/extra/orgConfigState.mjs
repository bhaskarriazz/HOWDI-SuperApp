export const CONFIG_MODULES = Object.freeze(["School", "Learn", "Shop", "Grocery", "Seller", "Work", "Move", "Kisan", "Sports", "Events"]);

const EMPTY = Object.freeze({
  template: "blank",
  modules: Object.freeze([]),
  fields: Object.freeze([]),
  form: Object.freeze(["Name", "Contact"]),
  stages: Object.freeze(["New", "In progress", "Complete"]),
  automation: false
});

export const emptyConfigDraft = () => ({ ...EMPTY, modules: [], fields: [], form: [...EMPTY.form], stages: [...EMPTY.stages] });
export const copyConfigDraft = (draft) => {
  const base = emptyConfigDraft();
  return { ...base, ...(draft || {}), modules: [...(draft?.modules || base.modules)], fields: [...(draft?.fields || base.fields)], form: [...(draft?.form || base.form)], stages: [...(draft?.stages || base.stages)] };
};

export function configDraftForTenant(draft, draftTenant, selectedTenant) {
  return draftTenant && selectedTenant && draftTenant === selectedTenant ? copyConfigDraft(draft) : emptyConfigDraft();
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
  return next;
}

export function addConfigLabel(draft, collection, value) {
  if (!new Set(["fields", "stages"]).has(collection)) return copyConfigDraft(draft);
  const label = String(value || "").trim();
  const next = copyConfigDraft(draft);
  if (!label || label.length > 40 || next[collection].includes(label)) return next;
  next[collection] = [...next[collection], label];
  return next;
}

export function removeConfigItem(draft, collection, value) {
  if (!new Set(["fields", "stages"]).has(collection)) return copyConfigDraft(draft);
  const next = copyConfigDraft(draft);
  if (collection === "stages" && next.stages.length <= 1) return next;
  next[collection] = next[collection].filter((item) => item !== value);
  return next;
}

export function setConfigAutomation(draft, enabled) {
  return { ...copyConfigDraft(draft), automation: Boolean(enabled) };
}

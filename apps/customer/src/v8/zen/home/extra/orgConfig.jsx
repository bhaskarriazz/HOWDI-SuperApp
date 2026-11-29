import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZLink, ZNote, ZSection } from "../../ZenKit.jsx";
import { Frame } from "./org.jsx";
import { ConfigAccess } from "./orgConfigAccess.jsx";
import { addConfigLabel, automationPreview, configDraftForTenant, configIssues, configNav, configSwitchDraft, CONFIG_MODULES, removeConfigItem, setConfigAutomation, setConfigTemplate, toggleConfigChoice } from "./orgConfigState.mjs";

const FLOW = [
  ["CFG001", "Setup Studio"], ["CFG002", "Template picker"], ["CFG003", "Module catalogue"],
  ["CFG004", "Custom fields"], ["CFG005", "Form builder"], ["CFG006", "Pipeline stages"],
  ["CFG007", "Automation builder"], ["CFG008", "Preview & test"], ["CFG009", "Publish configuration"],
  ["CFG010", "Plans & entitlements"]
];
const ORDER = FLOW.map(([id]) => id);
const titleOf = (id) => FLOW.find(([key]) => key === id)?.[1] || "Setup Studio";
const validField = (label) => label.trim().length > 0 && label.trim().length <= 40;
const fieldError = (value, taken) => {
  const text = value.trim();
  if (!text) return "";
  if (!validField(text)) return "Use 1 to 40 characters.";
  if (taken.includes(text)) return `"${text}" is already in this preview.`;
  return "";
};

function StepButton({ go, space, draft, id, children, disabled }) {
  if (!id) return null;
  return <ZBtn type="button" disabled={disabled} onClick={() => go(id, { space: space.code, draftSpace: space.code, draft })}>{children}</ZBtn>;
}

// Every step keeps the same two ways out: the previous/next step, and back to the Studio, which now keeps the draft it was handed.
function StepHead({ id, space, go, draft }) {
  const nav = configNav(ORDER, id);
  if (!nav) return null;
  return <>
    <ZNote kind="info"><span>Step {nav.step} of {nav.total} · local preview only</span></ZNote>
    <ZLink onClick={() => go("CFG001", { space: space.code, draftSpace: space.code, draft })}>Back to Setup Studio</ZLink>
  </>;
}

function Studio({ space, go, params }) {
  const carried = configDraftForTenant(params?.draft, params?.draftSpace, space.code);
  const resuming = Boolean(params?.draft && params?.draftSpace === space.code);
  const switched = Boolean(params?.draft && params?.draftSpace && params?.draftSpace !== space.code);
  return <>
    <ZNote kind="shield"><span>Build a private preview of organisation settings. Nothing is saved or provisioned.</span></ZNote>
    <ZCard><div style={{ display: "grid", gap: 8 }}><b>Configuration preview</b><p style={{ margin: 0 }}>Choose a starting point, review modules and shape sample forms. This plan exists only while you move through these screens.</p><StepButton go={go} space={space} draft={carried} id="CFG002">{resuming ? "Continue this preview" : "Start setup preview"}</StepButton></div></ZCard>
    {resuming && <ZNote kind="info"><span>Your preview is still here. Nothing has been saved.</span></ZNote>}
    {switched && <ZNote kind="shield" icon={ZI.lock}><span>You switched to {space.name}, so the preview built for another organisation was cleared. Each organisation starts its own setup.</span></ZNote>}
    <ZSection title="Setup steps"><div className="zk-card zk-list">{FLOW.slice(1).map(([id, title], i) => <button key={id} type="button" className="zk-row" onClick={() => go(id, { space: space.code, draftSpace: space.code, draft: carried })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>{title}</b><small>Step {i + 1} · local preview</small></span><span className="zk-rch">{ZI.chev}</span></button>)}</div></ZSection>
  </>;
}

function ConfigBody({ id, space, go, params }) {
  const [draft, setDraft] = useState(() => configDraftForTenant(params?.draft, params?.draftSpace, space.code));
  useEffect(() => {
    setDraft((d) => configSwitchDraft(d, params?.draftSpace, space.code).draft);
  }, [space.code, params?.draftSpace]);
  const switched = Boolean(params?.draftSpace && params?.draftSpace !== space.code);
  const [fieldName, setFieldName] = useState("");
  const [stageName, setStageName] = useState("");
  const nav = configNav(ORDER, id);
  const next = nav?.next;
  const previous = nav?.previous;
  const stepProps = { go, space, draft };
  const modules = (draft.modules || []);
  const issues = configIssues(draft);
  const automations = automationPreview(draft);
  const toggleModule = (name) => setDraft((d) => toggleConfigChoice(d, "modules", name));
  const toggleForm = (name) => setDraft((d) => toggleConfigChoice(d, "form", name));
  const addField = () => { const label = fieldName.trim(); if (!validField(label) || draft.fields.includes(label)) return; setDraft((d) => addConfigLabel(d, "fields", label)); setFieldName(""); };
  const addStage = () => { const label = stageName.trim(); if (!validField(label) || draft.stages.includes(label)) return; setDraft((d) => addConfigLabel(d, "stages", label)); setStageName(""); };
  const card = (content) => <ZCard><div style={{ display: "grid", gap: 12 }}>{content}</div></ZCard>;
  const problems = (list) => list.length ? <ZNote kind="err" icon={ZI.alert}><span>{list.length === 1 ? "One check is still open" : `${list.length} checks are still open`}: {list.map((issue) => issue.message).join(" ")}</span></ZNote> : null;
  const inlineErr = (message) => message ? <span role="alert" style={{ fontSize: 13 }}>{message}</span> : null;
  let content;
  if (id === "CFG002") content = <>{card(<><b>Choose a starting point</b><label className="zk-row"><input type="radio" name="template" checked={draft.template === "blank"} onChange={() => setDraft((d) => setConfigTemplate(d, "blank"))} /><span className="zk-rt"><b>Blank preview</b><small>Start with no configured modules</small></span></label><label className="zk-row"><input type="radio" name="template" checked={draft.template === "guided"} onChange={() => setDraft((d) => setConfigTemplate(d, "guided"))} /><span className="zk-rt"><b>Guided preview</b><small>Suggest Shop, Grocery and Seller; edit them next</small></span></label><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG003") content = <>{card(<><b>Select modules for this preview</b><p style={{ margin: 0 }}>Selections describe your plan only. They do not enable services or create records.</p>{CONFIG_MODULES.map((name) => <label key={name} className="zk-row"><input type="checkbox" checked={modules.includes(name)} onChange={() => toggleModule(name)} /><span className="zk-rt"><b>{name}</b><small>Preview selection</small></span></label>)}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG004") content = <>{card(<><b>Add optional fields</b><ZField label="Field label"><ZInput value={fieldName} maxLength={40} onChange={(e) => setFieldName(e.target.value)} placeholder="e.g. Preferred language" /></ZField>{inlineErr(fieldError(fieldName, draft.fields))}<ZBtn type="button" disabled={!validField(fieldName) || draft.fields.includes(fieldName.trim())} onClick={addField}>Add field to preview</ZBtn>{draft.fields.length ? <div className="zk-list">{draft.fields.map((f) => <div className="zk-row" key={f}><span className="zk-rt"><b>{f}</b><small>Local preview field</small></span><button type="button" className="zk-link" onClick={() => setDraft((d) => removeConfigItem(d, "fields", f))}>Remove</button></div>)}</div> : <p>No custom fields in this preview.</p>}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG005") content = <>{card(<><b>Choose fields for a sample form</b>{["Name", "Contact", ...draft.fields].map((name) => <label key={name} className="zk-row"><input type="checkbox" checked={draft.form.includes(name)} onChange={() => toggleForm(name)} /><span className="zk-rt"><b>{name}</b><small>Preview only · no form is published</small></span></label>)}{problems(issues.filter((issue) => issue.code === "form"))}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG006") content = <>{card(<><b>Edit preview stages</b><p style={{ margin: 0 }}>These labels are not connected to leads, orders or other records.</p><div className="zk-list">{draft.stages.map((name, i) => <div key={`${name}-${i}`} className="zk-row"><span className="zk-rt"><b>{i + 1}. {name}</b></span><button type="button" className="zk-link" disabled={draft.stages.length <= 1} onClick={() => setDraft((d) => removeConfigItem(d, "stages", name))}>Remove</button></div>)}</div><ZField label="New stage"><ZInput value={stageName} maxLength={40} onChange={(e) => setStageName(e.target.value)} /></ZField>{inlineErr(fieldError(stageName, draft.stages))}<ZBtn type="button" disabled={!validField(stageName) || draft.stages.includes(stageName.trim())} onClick={addStage}>Add stage</ZBtn><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG007") content = <>{card(<><b>Automation preview</b><p style={{ margin: 0 }}>Automation execution is not connected. This toggle only changes the local preview.</p><label className="zk-row"><input type="checkbox" checked={draft.automation} onChange={(e) => setDraft((d) => setConfigAutomation(d, e.target.checked))} /><span className="zk-rt"><b>Show a follow-up reminder idea</b><small>{draft.automation ? "Included in preview" : "Not included"}</small></span></label>{automations.length ? <div className="zk-list">{automations.map((item, i) => <div className="zk-row" key={item.key}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>Idea {i + 1} · {item.when}</b><small>{item.then} · preview wording only</small></span></div>)}</div> : <p style={{ margin: 0 }}>No automation idea in this preview.</p>}<ZNote kind="info"><span>No messages, reminders or background jobs will run. This wording is not sent, scheduled or stored anywhere.</span></ZNote><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG008") content = <><ZNote kind="shield"><span>This summary is generated from your current navigation draft. It has not been saved.</span></ZNote>{card(<><b>Configuration preview for {space.name}</b><div className="zk-row"><span>Starting point</span><b>{draft.template === "guided" ? "Guided" : "Blank"}</b></div><div className="zk-row"><span>Modules selected</span><b>{modules.length ? modules.join(", ") : "None"}</b></div><div className="zk-row"><span>Custom fields</span><b>{draft.fields.length ? draft.fields.join(", ") : "None"}</b></div><div className="zk-row"><span>Form fields</span><b>{draft.form.length ? draft.form.join(", ") : "None"}</b></div><div className="zk-row"><span>Pipeline stages</span><b>{draft.stages.join(" → ")}</b></div><div className="zk-row"><span>Automation</span><b>{draft.automation ? `${automations.length} reminder idea${automations.length === 1 ? "" : "s"} shown` : "Off"}</b></div>{problems(issues)}<StepButton {...stepProps} id={next}>Review publish status</StepButton><StepButton {...stepProps} id="CFG010">View plans</StepButton><StepButton {...stepProps} id={previous}>Edit automation</StepButton></>)}</>;
  else if (id === "CFG009") content = <>{card(<><b>Publish configuration</b><ZNote kind="err" icon={ZI.lock}><span>Publishing is unavailable. No configuration API or organisation write permission is connected to this screen.</span></ZNote><p style={{ margin: 0 }}>Your preview remains in navigation state. Nothing has been saved, activated, or applied to members.</p>{problems(issues)}<ZBtn type="button" disabled>Publish configuration</ZBtn><StepButton {...stepProps} id="CFG008">Return to preview</StepButton></>)}</>;
  else content = <><ZSection title="Plan codes">{card(<><b>Plans shown for reference</b><p style={{ margin: 0 }}>Plan names are identifiers only; current price, entitlement and organisation availability must come from the billing service.</p>{["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"].map((plan) => <div className="zk-row" key={plan}><span className="zk-rt"><b>{plan}</b><small>Details unavailable · no purchase or activation</small></span></div>)}<StepButton {...stepProps} id="CFG008">Return to configuration preview</StepButton></>)}</ZSection><ZNote kind="info"><span>This preview does not read or change the organisation's current plan.</span></ZNote></>;
  return <><StepHead id={id} space={space} go={go} draft={draft} />{switched && <ZNote kind="shield" icon={ZI.lock}><span>You switched to {space.name}, so the preview from another organisation was cleared. Nothing from it follows you here.</span></ZNote>}{content}</>;
}

export function CFGScreen({ id, back, go, ctx, params }) {
  const title = titleOf(id);
  return <Frame id={id} title={title} ctx={ctx} params={params} back={back} proposal="Local preview" footer="Preview only · not saved or provisioned">{(space) => <ConfigAccess space={space} ctx={ctx}>{id === "CFG001" ? <Studio space={space} go={go} params={params} /> : <ConfigBody id={id} space={space} go={go} params={params} />}</ConfigAccess>}</Frame>;
}

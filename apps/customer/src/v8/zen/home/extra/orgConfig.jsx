import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZNote, ZSection } from "../../ZenKit.jsx";
import { Frame } from "./org.jsx";

const FLOW = [
  ["CFG001", "Setup Studio"], ["CFG002", "Template picker"], ["CFG003", "Module catalogue"],
  ["CFG004", "Custom fields"], ["CFG005", "Form builder"], ["CFG006", "Pipeline stages"],
  ["CFG007", "Automation builder"], ["CFG008", "Preview & test"], ["CFG009", "Publish configuration"],
  ["CFG010", "Plans & entitlements"]
];
const MODULES = ["School", "Learn", "Shop", "Grocery", "Seller", "Work", "Move", "Kisan", "Sports", "Events"];
const EMPTY = { template: "blank", modules: [], fields: [], form: ["Name", "Contact"], stages: ["New", "In progress", "Complete"], automation: false };
const copyDraft = (d) => ({ ...EMPTY, ...(d || {}), modules: [...(d?.modules || EMPTY.modules)], fields: [...(d?.fields || EMPTY.fields)], form: [...(d?.form || EMPTY.form)], stages: [...(d?.stages || EMPTY.stages)] });
const validField = (label) => label.trim().length > 0 && label.trim().length <= 40;
const titleOf = (id) => FLOW.find(([key]) => key === id)?.[1] || "Setup Studio";

function StepButton({ go, space, draft, id, children, disabled }) {
  return <ZBtn type="button" disabled={disabled} onClick={() => go(id, { space: space.code, draft })}>{children}</ZBtn>;
}

function Studio({ space, go }) {
  return <>
    <ZNote kind="shield"><span>Build a private preview of organisation settings. Nothing is saved or provisioned.</span></ZNote>
    <ZCard><div style={{ display: "grid", gap: 8 }}><b>Configuration preview</b><p style={{ margin: 0 }}>Choose a starting point, review modules and shape sample forms. This plan exists only while you move through these screens.</p><StepButton go={go} space={space} draft={EMPTY} id="CFG002">Start setup preview</StepButton></div></ZCard>
    <ZSection title="Setup steps"><div className="zk-card zk-list">{FLOW.slice(1).map(([id, title], i) => <button key={id} type="button" className="zk-row" onClick={() => go(id, { space: space.code, draft: EMPTY })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>{title}</b><small>Step {i + 1} · local preview</small></span><span className="zk-rch">{ZI.chev}</span></button>)}</div></ZSection>
  </>;
}

function ConfigBody({ id, space, go, params }) {
  const [draft, setDraft] = useState(() => copyDraft(params?.draft));
  const [fieldName, setFieldName] = useState("");
  const [stageName, setStageName] = useState("");
  const next = FLOW[Math.min(FLOW.findIndex(([key]) => key === id) + 1, FLOW.length - 1)][0];
  const previous = FLOW[Math.max(FLOW.findIndex(([key]) => key === id) - 1, 0)][0];
  const stepProps = { go, space, draft };
  const modules = (draft.modules || []);
  const toggleModule = (name) => setDraft((d) => ({ ...d, modules: d.modules.includes(name) ? d.modules.filter((x) => x !== name) : [...d.modules, name] }));
  const toggleForm = (name) => setDraft((d) => ({ ...d, form: d.form.includes(name) ? d.form.filter((x) => x !== name) : [...d.form, name] }));
  const addField = () => { const label = fieldName.trim(); if (!validField(label) || draft.fields.includes(label)) return; setDraft((d) => ({ ...d, fields: [...d.fields, label] })); setFieldName(""); };
  const addStage = () => { const label = stageName.trim(); if (!validField(label) || draft.stages.includes(label)) return; setDraft((d) => ({ ...d, stages: [...d.stages, label] })); setStageName(""); };
  const card = (content) => <ZCard><div style={{ display: "grid", gap: 12 }}>{content}</div></ZCard>;
  let content;
  if (id === "CFG002") content = <>{card(<><b>Choose a starting point</b><label className="zk-row"><input type="radio" name="template" checked={draft.template === "blank"} onChange={() => setDraft((d) => ({ ...d, template: "blank", modules: [] }))} /><span className="zk-rt"><b>Blank preview</b><small>Start with no configured modules</small></span></label><label className="zk-row"><input type="radio" name="template" checked={draft.template === "guided"} onChange={() => setDraft((d) => ({ ...d, template: "guided", modules: d.modules.length ? d.modules : ["Shop", "Grocery", "Seller"] }))} /><span className="zk-rt"><b>Guided preview</b><small>Suggest Shop, Grocery and Seller; edit them next</small></span></label><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG003") content = <>{card(<><b>Select modules for this preview</b><p style={{ margin: 0 }}>Selections describe your plan only. They do not enable services or create records.</p>{MODULES.map((name) => <label key={name} className="zk-row"><input type="checkbox" checked={modules.includes(name)} onChange={() => toggleModule(name)} /><span className="zk-rt"><b>{name}</b><small>Preview selection</small></span></label>)}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG004") content = <>{card(<><b>Add optional fields</b><ZField label="Field label"><ZInput value={fieldName} maxLength={40} onChange={(e) => setFieldName(e.target.value)} placeholder="e.g. Preferred language" /></ZField><ZBtn type="button" disabled={!validField(fieldName) || draft.fields.includes(fieldName.trim())} onClick={addField}>Add field to preview</ZBtn>{draft.fields.length ? <div className="zk-list">{draft.fields.map((f) => <div className="zk-row" key={f}><span className="zk-rt"><b>{f}</b><small>Local preview field</small></span><button type="button" className="zk-link" onClick={() => setDraft((d) => ({ ...d, fields: d.fields.filter((x) => x !== f) }))}>Remove</button></div>)}</div> : <p>No custom fields in this preview.</p>}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG005") content = <>{card(<><b>Choose fields for a sample form</b>{["Name", "Contact", ...draft.fields].map((name) => <label key={name} className="zk-row"><input type="checkbox" checked={draft.form.includes(name)} onChange={() => toggleForm(name)} /><span className="zk-rt"><b>{name}</b><small>Preview only · no form is published</small></span></label>)}<StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG006") content = <>{card(<><b>Edit preview stages</b><p style={{ margin: 0 }}>These labels are not connected to leads, orders or other records.</p><div className="zk-list">{draft.stages.map((name, i) => <div key={`${name}-${i}`} className="zk-row"><span className="zk-rt"><b>{i + 1}. {name}</b></span><button type="button" className="zk-link" disabled={draft.stages.length <= 1} onClick={() => setDraft((d) => ({ ...d, stages: d.stages.filter((_, n) => n !== i) }))}>Remove</button></div>)}</div><ZField label="New stage"><ZInput value={stageName} maxLength={40} onChange={(e) => setStageName(e.target.value)} /></ZField><ZBtn type="button" disabled={!validField(stageName) || draft.stages.includes(stageName.trim())} onClick={addStage}>Add stage</ZBtn><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG007") content = <>{card(<><b>Automation preview</b><p style={{ margin: 0 }}>Automation execution is not connected. This toggle only changes the local preview.</p><label className="zk-row"><input type="checkbox" checked={draft.automation} onChange={(e) => setDraft((d) => ({ ...d, automation: e.target.checked }))} /><span className="zk-rt"><b>Show a follow-up reminder idea</b><small>{draft.automation ? "Included in preview" : "Not included"}</small></span></label><ZNote kind="info"><span>No messages, reminders or background jobs will run.</span></ZNote><StepButton {...stepProps} id={next}>Continue</StepButton></>)}</>;
  else if (id === "CFG008") content = <><ZNote kind="shield"><span>This summary is generated from your current navigation draft. It has not been saved.</span></ZNote>{card(<><b>Configuration preview for {space.name}</b><div className="zk-row"><span>Starting point</span><b>{draft.template === "guided" ? "Guided" : "Blank"}</b></div><div className="zk-row"><span>Modules selected</span><b>{modules.length ? modules.join(", ") : "None"}</b></div><div className="zk-row"><span>Custom fields</span><b>{draft.fields.length ? draft.fields.join(", ") : "None"}</b></div><div className="zk-row"><span>Form fields</span><b>{draft.form.length ? draft.form.join(", ") : "None"}</b></div><div className="zk-row"><span>Pipeline stages</span><b>{draft.stages.join(" → ")}</b></div><div className="zk-row"><span>Automation</span><b>{draft.automation ? "Reminder idea shown" : "Off"}</b></div><StepButton {...stepProps} id={next}>Review publish status</StepButton><StepButton {...stepProps} id="CFG010">View plans</StepButton><StepButton {...stepProps} id={previous}>Edit automation</StepButton></>)}</>;
  else if (id === "CFG009") content = <>{card(<><b>Publish configuration</b><ZNote kind="err" icon={ZI.lock}><span>Publishing is unavailable. No configuration API or organisation write permission is connected to this screen.</span></ZNote><p style={{ margin: 0 }}>Your preview remains in navigation state. Nothing has been saved, activated, or applied to members.</p><ZBtn type="button" disabled>Publish configuration</ZBtn><StepButton {...stepProps} id="CFG008">Return to preview</StepButton></>)}</>;
  else content = <><ZSection title="Plan codes">{card(<><b>Plans shown for reference</b><p style={{ margin: 0 }}>Plan names are identifiers only; current price, entitlement and organisation availability must come from the billing service.</p>{["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"].map((plan) => <div className="zk-row" key={plan}><span className="zk-rt"><b>{plan}</b><small>Details unavailable · no purchase or activation</small></span></div>)}<StepButton {...stepProps} id="CFG008">Return to configuration preview</StepButton></>)}</ZSection><ZNote kind="info"><span>This preview does not read or change the organisation's current plan.</span></ZNote></>;
  return <>{id !== "CFG008" && id !== "CFG009" && id !== "CFG010" && <ZNote kind="info"><span>Step {FLOW.findIndex(([key]) => key === id) + 1} of 9 · local preview only</span></ZNote>}{content}</>;
}

export function CFGScreen({ id, back, go, ctx, params }) {
  const title = titleOf(id);
  return <Frame id={id} title={title} ctx={ctx} params={params} back={back} proposal="Local preview" footer="Preview only · not saved or provisioned">{(space) => id === "CFG001" ? <Studio space={space} go={go} /> : <ConfigBody id={id} space={space} go={go} params={params} />}</Frame>;
}

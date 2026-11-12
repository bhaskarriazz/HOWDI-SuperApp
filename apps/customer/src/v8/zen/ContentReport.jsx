// Shop/Learn reuse the existing moderated-content intake; no parallel report store or invented API.
import {useState} from 'react';
import {REPORT_REASONS} from '../connect/common.jsx';
import {ZBtn,ZLink,ZNote,ZSheet,ZArea} from './ZenKit.jsx';
export default function ContentReport({ctx,entityType,entityId,label}) {
 const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[details,setDetails]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState('');
 const send=async()=>{
  if(busy||done||!reason||!['COURSE','PRODUCT'].includes(entityType)||!entityId)return;
  setBusy(true);setError('');
  try{await ctx.api('/api/connect/trust-moderation/report',{method:'POST',body:{entityType,entityId:String(entityId),reason:reason.toUpperCase().replace(/-/g,"_"),details}});setDone(true);}
  catch(e){setError(e?.message||'Unable to confirm your report. Try again.');}finally{setBusy(false);}
 };
 return <>
  <ZLink style={{minHeight:44}} onClick={()=>{if(!ctx.user)return ctx.requireLogin?.();setReason('');setDetails('');setDone(false);setError('');setOpen(true);}}>Report {label}</ZLink>
  {open&&<ZSheet title={done?'Report received':`Report ${label}`} onClose={()=>!busy&&setOpen(false)}>
   {done?<><ZNote kind="info">Your report was received for review. This does not automatically remove the content.</ZNote><ZBtn onClick={()=>setOpen(false)}>Done</ZBtn></>:<>
    <p>Your report is private. Choose the closest reason.</p>
    <fieldset disabled={busy}><legend>Reason</legend>{REPORT_REASONS.map(([value,text])=><label key={value} style={{display:'flex',alignItems:'center',gap:8,padding:8,minHeight:44,boxSizing:'border-box'}}><input type="radio" name={`report-${entityType}-${entityId}`} checked={reason===value} onChange={()=>setReason(value)}/>{text}</label>)}</fieldset>
    <label>Add details (optional)<ZArea aria-label="Report details" disabled={busy} maxLength={1000} value={details} onChange={e=>setDetails(e.target.value)}/></label>
    {error&&<ZNote kind="err">{error}</ZNote>}
    <ZBtn disabled={busy||!reason} onClick={send}>{busy?'Sending…':'Submit report'}</ZBtn>
   </>}
  </ZSheet>}
 </>;
}

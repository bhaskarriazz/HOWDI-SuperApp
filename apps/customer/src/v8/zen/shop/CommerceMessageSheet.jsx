import {useState} from "react";
import {ZSheet,ZArea,ZBtn,ZNote} from "../ZenKit.jsx";
import {commerceHandle,sendCommerceMessage,openCommerceMessages} from "./commerceHandoffs.mjs";

export default function CommerceMessageSheet({ctx,username,subject="",onClose}) {
  const handle=commerceHandle(username);
  const [text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[sent,setSent]=useState(null);
  const send=async()=>{
    if(busy)return;
    if(!ctx.user)return ctx.requireLogin?.();
    setBusy(true);setError("");
    try{setSent(await sendCommerceMessage(ctx,handle,text,subject));setText("");}
    catch(e){setError(e.message || "Your message could not be confirmed. Check your conversation before sending again.");}
    finally{setBusy(false);}
  };
  return <ZSheet title={handle?`Message @${handle}`:"Message"} onClose={busy?()=>{}:onClose}>
    {!handle?<ZNote>This account has not made a messaging handle available.</ZNote>:sent?<><ZNote kind="ok">Message sent to @{handle}. Their reply will appear in Connect messages.</ZNote><ZBtn onClick={()=>openCommerceMessages(ctx,sent)}>Open messages</ZBtn><ZBtn kind="sec" onClick={onClose}>Done</ZBtn></>:<>
      {subject&&<p>{subject}</p>}<ZArea aria-label="Message" value={text} maxLength={1000} disabled={busy} onChange={e=>setText(e.target.value)} placeholder="Write your message"/>
      {error&&<ZNote kind="err">{error}</ZNote>}<ZBtn disabled={busy || !text.trim()} onClick={send}>{busy?"Sending…":"Send message"}</ZBtn><ZBtn kind="sec" disabled={busy} onClick={onClose}>Cancel</ZBtn>
    </>}
  </ZSheet>;
}

// Integration surface for Gemini's canonical Connect + tray. Exported here
// so the message host can consume the selector without adding a second inbox.
export { default as CommerceCardPicker } from "./CommerceCardPicker.jsx";

// Reuses the delivered Teacher Workspace. All data and actions go through the live module boundary.
import "../../learn/learn.css";
import { useState } from "react";
import { TeacherWorkspace, TeacherCourseDetail } from "../../learn/TeacherWorkspace.jsx";
import { ZNote, ZRow, ZList } from "../ZenKit.jsx";
import { S, useLoad, Loading, SignIn, ErrBox } from "./shared.jsx";
const T = "/api/v8/learn/teach";
export function LNT01({ ctx, go, back, params = {} }) {
  const r = useLoad(() => ctx.api(T), [ctx]);
  const [key, refresh] = useState(0);
  const inbox = useLoad(async () => {
    if (!r.data || !ctx.user) return {doubts:[],batches:[],work:[]};
    const [doubts, batches] = await Promise.all([ctx.api(`${T}/doubts`), ctx.api(`${T}/batches`)]);
    const work = await Promise.all((r.data?.items || []).map(c => ctx.api(`${T}/courses/${encodeURIComponent(c.public_key)}/work`)));
    const threads = await Promise.all((doubts.doubts || []).map(async d => ({...d,...(await ctx.api(`${T}/doubts/${encodeURIComponent(d.public_key)}`)).doubt})));
    return { doubts: threads, batches: batches.batches || [], work: work.flatMap(x => x.work || []) };
  }, [ctx, r.data, key]);
  const reload = async () => { refresh(k => k + 1); r.reload(); };
  const result = async fn => { try { await fn(); await reload(); return {ok:true}; } catch(e) { return {ok:false,message:e?.message || "Unable to confirm this change."}; } };
  const nav = path => {
    const m=String(path).match(/^teach\/(CRS-[0-9A-F]{12})$/);
    if(m)go("LNT02",{code:m[1]});
    else if(path==="apply/teacher")ctx.openZen?.("work","TA01",{kind:"teacher"});
  };
  return <S id="LNT01" className="v8l zl-school-workspace" title="Teacher workspace" onBack={back}>
    {!ctx.user ? <SignIn ctx={ctx} /> : <TeacherWorkspace data={r.data} loading={r.loading} error={r.err}
      user={ctx.user} initialTab={params.tab} onNavigate={nav} inbox={{...inbox.data,work:inbox.data?.work?.map(w=>({...w,note:w.note || w.learner_note,feedback:w.feedback || w.teacher_feedback})),doubts:inbox.data?.doubts}}
      inboxLoading={inbox.loading} inboxError={inbox.err} onReloadInbox={reload}
      onCreateCourse={body => result(()=>ctx.api(`${T}/courses`,{method:"POST",body}))}
      onPublishToggle={(code,publish)=>result(()=>ctx.api(`${T}/courses/${encodeURIComponent(code)}/${publish?"publish":"unpublish"}`,{method:"POST",body:{}}))}
      onReviewWork={body=>ctx.api(`${T}/work/review`,{method:"POST",body})}
      onReplyDoubt={(code,text)=>ctx.api(`${T}/doubts/${encodeURIComponent(code)}/reply`,{method:"POST",body:{body:text}})} />}
    {ctx.user && <ZList>{[["TCH004","Course builder"],["TCH005","Lesson editor"],["TCH006","Quiz builder"],["TCH007","Batch scheduling"],["TCH012","Learner questions"],["TCHWK1","Practice review"]].map(([id,title])=><ZRow key={id} title={title} chev onClick={()=>go(id)}/>)}</ZList>}
    <ZNote kind="info">Only an approved Teacher can verify practice for the Skill Passport. Paid enrolment requires the configured test-payment entitlement service. This workspace does not activate payouts or live video.</ZNote>
  </S>;
}
export function LNT02({ctx,params,go,back}) {
  const r=useLoad(()=>params.code&&ctx.user ? ctx.api(`${T}/courses/${encodeURIComponent(params.code)}`) : null,[ctx,params.code]);
  const [error,setError]=useState("");
  return <S id="LNT02" className="v8l zl-school-workspace" title="Your course" onBack={back}>
    {!ctx.user ? <SignIn ctx={ctx}/> : r.loading ? <Loading/> : r.err ? <ErrBox r={r} onRetry={r.reload}/> : <>
    {error&&<ZNote kind="err">{error}</ZNote>}
    <TeacherCourseDetail data={r.data} onNavigate={()=>go("LNT01")} onPublishToggle={async(code,publish)=>{
      setError("");try {await ctx.api(`${T}/courses/${encodeURIComponent(code)}/${publish?"publish":"unpublish"}`,{method:"POST",body:{}});r.reload();}catch(e){setError(e.message);}
    }}/></>}
  </S>;
}

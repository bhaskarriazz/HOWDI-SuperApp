import {useMemo,useRef} from 'react';
import {ZPage,ZNote,ZBtn} from '../zen/ZenKit.jsx';
import {moduleSessionKey,moduleSessionReady,sessionRequests} from '../zen/sessionRequest.mjs';
// A scoped screen inside Spark's existing router. Do not create a second router
// or replace its Back stack. Old entry callbacks are discarded at a new boundary.
export default function MusicBoundary({ctx,params={},component:Screen,title='Free Music',...props}) {
 const scope=moduleSessionKey(ctx),origin=useRef(scope),bound=useMemo(()=>sessionRequests(ctx),[ctx]);
 if(!moduleSessionReady(ctx))return <ZPage title={title}><ZNote>{ctx.authPhase==='hydrating'?'Restoring your session…':'Your session changed. Reopen Music or sign in again.'}</ZNote>{ctx.authPhase!=='hydrating'&&<ZBtn onClick={()=>ctx.requireLogin?.()}>Sign in</ZBtn>}</ZPage>;
 return <Screen key={scope} ctx={bound} params={origin.current===scope?params:{}} {...props}/>;
}

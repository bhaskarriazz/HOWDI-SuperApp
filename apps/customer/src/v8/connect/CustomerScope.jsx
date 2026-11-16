import React, {useCallback,useEffect,useRef,useState} from 'react';
import {captureCustomerScope,customerScopeKey,customerRequests} from './customerScope.mjs';
// Only the Main-owned host supplies sessionScope. Missing/unknown authority fails closed.
export function withCustomerScope(Screen) {
  return function Scoped(props) { return <ScopeInstance key={customerScopeKey(props.sessionScope)} Screen={Screen} props={props}/>; };
}
function ScopeInstance({Screen,props}) {
  const [origin]=useState(()=>captureCustomerScope(props.sessionScope));
  const [live,setLive]=useState(()=>origin.isCurrent());
  useEffect(()=>{const timer=setInterval(()=>{if(!origin.isCurrent())setLive(false)},100);return()=>clearInterval(timer)},[origin]);
  if(!live || !origin.isCurrent())return <section className="zk zk-card" role="status"><p>This screen is unavailable for the current session. Reopen it after signing in.</p>{(props.onClose||props.onBack||props.onOpenShop)&&<button type="button" className="zk-btn sec" onClick={props.onClose||props.onBack||props.onOpenShop}>Back</button>}{origin.phase==='signed_out'&&props.onRequireLogin&&<button type="button" className="zk-btn pri" onClick={props.onRequireLogin}>Sign in</button>}</section>;
  return <Screen {...props} sessionScope={origin}/>;
}
export function useCustomerApi(scope,send) {
  const sender=useRef(send);sender.current=send;
  const transport=useRef(null);
  const create=()=>customerRequests(scope,(...args)=>sender.current(...args));
  if(!transport.current)transport.current=create();
  useEffect(()=>{if(transport.current.closed)transport.current=create();return()=>transport.current.dispose()},[]);
  return useCallback((...args)=>transport.current.request(...args),[]);
}

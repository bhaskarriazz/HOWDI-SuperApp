import {useEffect,useState,useCallback} from 'react';
// Each effect lifetime gets its own client, including React StrictMode remounts.
export function useScopedQueue(path, createClient) {
  const [client,setClient]=useState(null),[n,refresh]=useState(0),[state,setState]=useState({kind:'loading'});
  useEffect(()=>{const c=createClient?.();setClient(c || null);if(!c)return undefined;
    setState({kind:'loading'});void c.call(path).then(r=>{if(c.current())setState(r.ok?{kind:'ok',data:r.data}:{...r,kind:r.kind || 'error'});});
    return ()=>c.dispose();
  },[path,createClient,n]);
  return {...state,client,reload:useCallback(()=>refresh(x=>x+1),[])};
}

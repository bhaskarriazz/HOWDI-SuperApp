// Actual ZenMove host; browser test supplies synthetic API/coordinate fixtures.
import React from 'react';
import { createRoot } from 'react-dom/client';
import ZenHost from '../../src/v8/zen/ZenHost.jsx';
createRoot(document.getElementById('root')).render(<ZenHost name="move" apiBase="/move-contract"
  user={{id:101,public_username:'synthetic_move',full_name:'Synthetic Move'}}
  sessionBoundary="synthetic-move-boundary" authEpoch={1} authPhase="signed_in"
  getAuthHeaders={()=>({Authorization:'Bearer synthetic-move-only'})}
  isCurrentBoundary={b=>b==='synthetic-move-boundary'} openArea={()=>{}} />);

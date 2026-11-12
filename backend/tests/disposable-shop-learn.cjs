'use strict';
// Destructive fixtures may only use an explicitly named CW2 loopback preview database.
module.exports=function requireFixture(...urls) {
 let identity;
 for(const value of urls) {
  let u;try{u=new URL(value);}catch{throw Error('Explicit disposable fixture URL required');}
  if(!['postgres:','postgresql:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||!/^\/cw2_[a-z0-9_]+_preview$/.test(u.pathname))throw Error('Only a CW2 loopback *_preview fixture is permitted');
  const next=`${u.hostname}:${u.port||5432}${u.pathname}`;
  if(identity && next!==identity)throw Error('Fixture owner and runtime must identify the same database');identity=next;
 }
 if(!identity)throw Error('Explicit disposable fixture URL required');
};

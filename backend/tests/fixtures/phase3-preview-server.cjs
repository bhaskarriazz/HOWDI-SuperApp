'use strict';
// Test harness ONLY. Synthetic bearer tokens are not a HOWDI authentication implementation.
const http = require('node:http');
const { createCustomerBridge } = require('../../customer-bridge.cjs');
const sr02 = require('../../security-sr02.cjs');
const gates = require('../../v8-customer-gate.cjs');
async function startPhase3Fixture(pool) {
  const env={NODE_ENV:'test',MONEY_DISABLED:'true',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_SANDBOX_CHECKOUT:'1',HOWDI_MOVE_MAPS:'1',HOWDI_MOVE_OSRM:'1'};
  const requests=[]; const providerCalls=[];
  const sendJSON=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  const bridge=createCustomerBridge({pool,env,sendJSON,
    getBody:async req=>{let b='';for await(const c of req)b+=c;return JSON.parse(b||'{}');},
    getSessionUserFromRequest:async req=>{const m=/^Bearer phase3-test-(\d{4,8})$/.exec(req.headers.authorization||'');return m?{id:Number(m[1]),is_active:true,account_status:'ACTIVE'}:null;},
    fetchImpl:async target=>{
      providerCalls.push(target);
      const points=target.match(/driving\/([^?]+)/)[1].split(';').map(s=>s.split(',').map(Number));
      const midway=[(points[0][0]+points[1][0])/2,points[0][1]];
      return Response.json({code:'Ok',routes:[{distance:3500,duration:600,geometry:{type:'LineString',coordinates:[points[0],midway,points[1]]},legs:[{steps:[
        {name:'Synthetic Main Road',distance:2000,duration:300,maneuver:{type:'depart',location:points[0]}},
        {name:'Synthetic Market Road',distance:1500,duration:300,maneuver:{type:'turn',modifier:'left',location:midway}},
        {distance:0,duration:0,maneuver:{type:'arrive',location:points[1]}},
      ]}]}]});
    },
  });
  await bridge.initializePreviews();
  const server=http.createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,'http://local'); requests.push({method:req.method,path:u.pathname});
      const held=gates.legacyOrderWrite(req.method,u.pathname,req.headers)||gates.commerceWrite(req.method,u.pathname,req.headers);
      const financial=sr02.financialWriteDecision(req.method,u.pathname,req.headers);
      if(held||financial)return sendJSON(res,held?.refuse[0]||financial.status,{code:held?.refuse[1]||financial.body.code});
      if(await bridge.handle(req,res,u))return;
      // Existing unrelated address book is deliberately empty in this fixture.
      if(req.method==='GET'&&u.pathname==='/api/addresses/me')return sendJSON(res,200,{addresses:[]});
      sendJSON(res,404,{code:'FIXTURE_NOT_FOUND'});
    }catch{if(!res.headersSent)sendJSON(res,500,{code:'FIXTURE_ERROR'});else res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {base:`http://127.0.0.1:${server.address().port}`,requests,providerCalls,env,close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
module.exports={startPhase3Fixture};

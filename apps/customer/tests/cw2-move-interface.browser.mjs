// M01–M12 interface compatibility check. Real ZenHost/ZenMove; no production auth, routes or tiles.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const server=await createServer({root,configFile:false,plugins:[react()],server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
const base=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const results=[];
const code='HR-AAAAAAAAAAAAAAAA';
try{
  for(const screen of Array.from({length:12},(_,i)=>`M${String(i+1).padStart(2,'0')}`)){
    const page=await browser.newPage({viewport:{width:390,height:1000}});page.setDefaultTimeout(10000);
    const errors=[],routeCalls=[];page.on('pageerror',e=>errors.push(e.message));
    const driver=['M10','M11','M12'].includes(screen);
    const ride={code,side:driver?'driver':'customer',state:screen==='M04'?'in_trip':['M05','M12'].includes(screen)?'completed':screen==='M06'?'requested':'accepted',
      matching:'waiting_for_acceptance',pickup:'17.24,80.15',destination:'17.26,80.17',driver:'synthetic_driver',customer:'synthetic_customer',driver_consent:true,customer_consent:true,payment_state:'pending',payout_state:'held',
      quote:{mode:'instant',vehicle_class:'Auto',zone:'Synthetic preview',scheduled_at:new Date().toISOString(),payment:'hpay_test',fare:{total:4500}},completed_at:new Date().toISOString()};
    await page.route('**/move-contract/**',async r=>{
      const p=new URL(r.request().url()).pathname.replace('/move-contract','');
      let data={};
      if(p==='/api/v8/rides/config')data={zone:'Synthetic preview',preview:true,production_gate:'CLOSED',classes:['Auto'],modes:[{name:'Auto',enabled:true}]};
      else if(p==='/api/v8/rides')data={rides:[ride],applications:[],offers:[],notices:[]};
      else if(p==='/api/addresses/me')data={addresses:[]};
      else if(p==='/api/v8/rides/quote')data={code:'RQ-SYNTHETIC',...ride.quote,pickup:ride.pickup,destination:ride.destination};
      else if(p==='/api/v8/move/maps/config')data={enabled:true,routing_enabled:true,center:[80.1514,17.2473],live_gps:false};
      else if(p==='/api/v8/move/maps/route'){
        const b=r.request().postDataJSON();routeCalls.push(b);
        data={route:{planned_route:true,live_gps:false,distance_m:3500,duration_s:600,geometry:[b.from,b.to],steps:[{type:'depart',name:'Synthetic road',location:b.from,distance_m:3500},{type:'arrive',location:b.to,distance_m:0}]}};
      }
      return r.fulfill({contentType:'application/json',body:JSON.stringify({status:'success',...data})});
    });
    await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8efff"/></svg>'}));
    await page.goto(`${base}/tests/fixtures/cw2-move-interface.html#zen=${screen==='M02'?'M01':screen}`);
    if(screen==='M02'){
      await page.getByRole('button',{name:'Change pickup',exact:true}).click();
      await page.getByPlaceholder('Current location · Synthetic preview',{exact:true}).fill('17.24,80.15');
      await page.getByRole('button',{name:'Save pickup',exact:true}).click();
      await page.getByPlaceholder('Where to?',{exact:true}).fill('17.26,80.17');
      await page.getByPlaceholder('Where to?',{exact:true}).press('Enter');
    }
    await page.getByTestId(screen).waitFor();
    let geographic='not used by this screen';
    if(screen==='M08') { assert.equal(await page.getByTestId('Move-geographic-map').count(),0); geographic='unavailable status illustration preserved; not a coordinate consumer'; }
    if(['M01','M02','M03','M04','M11'].includes(screen)){
      await page.getByTestId('Move-geographic-map').waitFor();
      if(['M02','M03','M04'].includes(screen)){
        await page.getByRole('button',{name:'Load map & directions',exact:true}).click();await page.getByTestId('Move-directions').waitFor();
        assert.deepEqual(routeCalls[0],{from:[80.15,17.24],to:[80.17,17.26],share_coordinates:true});
        geographic='explicit latitude,longitude strings -> correct [longitude,latitude] request';
      }else{
        await page.getByRole('button',{name:'Load map',exact:true}).click();
        await page.getByText('Address text is not geocoded.',{exact:false}).waitFor();
        assert.equal(routeCalls.length,0);geographic='missing endpoint fails closed; area map only';
      }
    }
    assert.deepEqual(errors,[]);results.push({screen,mounted:true,geographic});console.log(`${screen} PASS: ${geographic}`);await page.close();
  }
  if(process.env.CW2_INTERFACE_RESULT){await fs.mkdir(path.dirname(process.env.CW2_INTERFACE_RESULT),{recursive:true});await fs.writeFile(process.env.CW2_INTERFACE_RESULT,JSON.stringify(results,null,2));}
}finally{await browser.close();await server.close();}

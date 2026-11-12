'use strict';
// Test-only loopback harness for the actual read-only public-info route adapter.
// No database, customer authentication substitute, production bootstrap or deployment.
const http=require('node:http');const {createPublicInfo}=require('../../public-info/index.cjs');const port=Number(process.env.PUBLIC_INFO_LOCAL_PORT||5243);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid loopback test port');
const route=createPublicInfo({sendJSON:(res,status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));}});
http.createServer(async(req,res)=>{if(!await route.handle(req,res,new URL(req.url,'http://127.0.0.1')))res.writeHead(404).end();}).listen(port,'127.0.0.1');

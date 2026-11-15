"use strict"; const assert=require("node:assert/strict"); const {createCustomerAuthRoutes}=require("../customer-auth-routes.cjs");
const out=[]; const sendJSON=(res,s,b)=>{out.push({s,b});return true}; const getBody=async()=>({email:"bad"});
const h=createCustomerAuthRoutes({pool:{},sendJSON,getBody,createSession:async()=>{},smtp:null,config:{}});
(async()=>{assert.equal(await h({method:"GET",url:"/api/auth/google/start"},{},"/api/auth/google/start"),true);assert.equal(out.at(-1).b.code,"GOOGLE_OAUTH_UNAVAILABLE");assert.equal(await h({method:"POST",url:"/api/auth/email/verify-request"},{},"/api/auth/email/verify-request"),true);assert.equal(out.at(-1).b.code,"INVALID_EMAIL");console.log("customer-auth-routes: 2/2 PASS")})().catch(e=>{console.error(e);process.exitCode=1});

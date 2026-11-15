"use strict";
const assert=require("node:assert/strict"); const a=require("../customer-auth-providers.cjs");
const p=a.createPkce(); assert.equal(p.verifier.length>20,true); assert.notEqual(p.verifier,p.challenge);
const t=a.issueEmailToken(1000); const row={tokenHash:t.hash,expiresAt:t.expiresAt,usedAt:null}; assert.equal(a.verifyEmailToken(row,t.token,1000),true); assert.equal(a.verifyEmailToken({...row,usedAt:new Date(1001).toISOString()},t.token,1000),false); assert.equal(a.verifyEmailToken(row,t.token,Date.parse(t.expiresAt)+1),false);
const c=a.googleConfig({}); assert.equal(c.clientId,""); assert.equal(c.clientSecretTarget,"HOWDI-BETA-GOOGLE-OAUTH-CLIENT-SECRET"); assert.equal(c.redirectUri,"https://beta.howdi.in/api/auth/google/callback"); console.log("customer-auth-providers: 7/7 PASS");

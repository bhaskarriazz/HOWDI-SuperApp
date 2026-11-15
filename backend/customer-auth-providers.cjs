"use strict";
const crypto = require("node:crypto");

function base64url(buf) { return Buffer.from(buf).toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function createPkce() { const verifier=base64url(crypto.randomBytes(32)); const challenge=base64url(crypto.createHash("sha256").update(verifier).digest()); return {verifier,challenge}; }
function createGoogleState() { return base64url(crypto.randomBytes(32)); }
function hashEmailToken(token) { return crypto.createHash("sha256").update(String(token),"utf8").digest("hex"); }
function issueEmailToken(now=Date.now()) { const token=base64url(crypto.randomBytes(32)); return {token,hash:hashEmailToken(token),expiresAt:new Date(now+15*60*1000).toISOString()}; }
function verifyEmailToken(row, token, now=Date.now()) { return Boolean(row && row.usedAt==null && Date.parse(row.expiresAt)>now && crypto.timingSafeEqual(Buffer.from(row.tokenHash,"hex"),Buffer.from(hashEmailToken(token),"hex"))); }
function googleConfig(env=process.env) { return {clientId:env.HOWDI_GOOGLE_OAUTH_CLIENT_ID||"",clientSecretTarget:env.HOWDI_GOOGLE_OAUTH_CLIENT_SECRET_TARGET||"HOWDI-BETA-GOOGLE-OAUTH-CLIENT-SECRET",redirectUri:env.HOWDI_GOOGLE_OAUTH_REDIRECT_URI||"https://beta.howdi.in/api/auth/google/callback"}; }
module.exports={base64url,createPkce,createGoogleState,issueEmailToken,verifyEmailToken,hashEmailToken,googleConfig};

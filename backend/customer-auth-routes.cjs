"use strict";
const crypto=require("node:crypto");
const {createPkce,createGoogleState,issueEmailToken,verifyEmailToken,googleConfig}=require("./customer-auth-providers.cjs");
const pending=new Map();
const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function safeCode(v){return /^[A-Z0-9_]{1,40}$/.test(String(v||""))?String(v):"AUTH_PROVIDER_ERROR";}
function createCustomerAuthRoutes({pool,sendJSON,getBody,createSession,smtp,config=process.env}){
  const cfg=googleConfig(config);
  return async function handle(req,res,pathname){
    if(req.method==="GET"&&pathname==="/api/auth/google/start"){
      if(!cfg.clientId)return sendJSON(res,503,{status:"error",code:"GOOGLE_OAUTH_UNAVAILABLE",message:"Google sign-in is not configured."});
      const pkce=createPkce(),state=createGoogleState(),nonce=createGoogleState(); pending.set(state,{pkce,nonce,createdAt:Date.now()});
      const u=new URL("https://accounts.google.com/o/oauth2/v2/auth"); u.searchParams.set("client_id",cfg.clientId);u.searchParams.set("redirect_uri",cfg.redirectUri);u.searchParams.set("response_type","code");u.searchParams.set("scope","openid email profile");u.searchParams.set("state",state);u.searchParams.set("nonce",nonce);u.searchParams.set("code_challenge",pkce.challenge);u.searchParams.set("code_challenge_method","S256");res.writeHead(302,{Location:u.toString(),"Cache-Control":"no-store"});res.end();return true;
    }
    if(req.method==="GET"&&pathname==="/api/auth/google/callback"){
      const q=new URL(req.url,"http://localhost").searchParams,state=q.get("state"),code=q.get("code"),p=state&&pending.get(state);if(!p||Date.now()-p.createdAt>10*60e3||!code){pending.delete(state);return sendJSON(res,400,{status:"error",code:"GOOGLE_OAUTH_INVALID"});}pending.delete(state);if(!cfg.clientId||!config.HOWDI_GOOGLE_OAUTH_CLIENT_SECRET)return sendJSON(res,503,{status:"error",code:"GOOGLE_OAUTH_UNAVAILABLE"});return sendJSON(res,501,{status:"error",code:"GOOGLE_OIDC_WIRING_REQUIRED"});
    }
    if(req.method==="POST"&&pathname==="/api/auth/email/verify-request"){
      const b=await getBody(req),address=String(b.email||"").trim().toLowerCase();if(!email.test(address))return sendJSON(res,400,{status:"error",code:"INVALID_EMAIL"});return sendJSON(res,503,{status:"error",code:"EMAIL_VERIFICATION_SCHEMA_REQUIRED"});
    }
    if(req.method==="POST"&&pathname==="/api/auth/email/verify")return sendJSON(res,503,{status:"error",code:"EMAIL_VERIFICATION_SCHEMA_REQUIRED"});
    return false;
  };
}
module.exports={createCustomerAuthRoutes};

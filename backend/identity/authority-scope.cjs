'use strict';
const SCOPES=Object.freeze({PERSONAL:'PERSONAL/RELATIONSHIP',ORGANIZATION:'ORGANIZATION',PLATFORM:'PLATFORM/SYSTEM'});
function authorizeScope({scope,actorId,ownerId,membershipActive=false,permission=false,platformAuthorized=false}){
  if(scope===SCOPES.PERSONAL)return actorId!=null&&ownerId!=null&&String(actorId)===String(ownerId);
  if(scope===SCOPES.ORGANIZATION)return membershipActive===true&&permission===true;
  if(scope===SCOPES.PLATFORM)return platformAuthorized===true;
  return false;
}
module.exports={SCOPES,authorizeScope};

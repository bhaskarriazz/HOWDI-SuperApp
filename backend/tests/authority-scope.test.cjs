'use strict';
const assert=require('node:assert/strict');const {SCOPES,authorizeScope}=require('../identity/authority-scope.cjs');
assert.equal(authorizeScope({scope:SCOPES.PERSONAL,actorId:1,ownerId:1}),true);
assert.equal(authorizeScope({scope:SCOPES.PERSONAL,actorId:1,ownerId:2}),false);
assert.equal(authorizeScope({scope:SCOPES.ORGANIZATION,membershipActive:true,permission:true}),true);
assert.equal(authorizeScope({scope:SCOPES.ORGANIZATION,membershipActive:false,permission:true}),false);
assert.equal(authorizeScope({scope:SCOPES.PLATFORM,platformAuthorized:true}),true);
assert.equal(authorizeScope({scope:'UNRESOLVED',platformAuthorized:true}),false);
console.log(JSON.stringify({ok:true,scopes:3,denyByDefault:true}));

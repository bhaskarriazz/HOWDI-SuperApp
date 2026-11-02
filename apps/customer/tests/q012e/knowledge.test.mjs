import test from 'node:test';
import assert from 'node:assert/strict';
import {ARTICLES,TOPICS,articleHref,searchArticles,answerQuestion,containsSensitive,validateInquiry} from '../../src/v8/zen/public/knowledge.mjs';
import {PRIVACY_DRAFT} from '../../src/v8/zen/public/privacyDraft.mjs';
test('all ten required support topics have guidance and unique article anchors',()=>{
 assert.deepEqual(new Set(ARTICLES.map(a=>a.category)),new Set(TOPICS));
 assert.equal(new Set(ARTICLES.map(a=>a.id)).size,ARTICLES.length);
 for(const a of ARTICLES){assert.ok(a.sources.length);for(const id of a.related)assert.ok(ARTICLES.some(other=>other.id===id));}
});
test('keyword search combines topic and all meaningful terms',()=>{
 assert.equal(searchArticles('worker registration','Work')[0].id,'worker');
 assert.equal(searchArticles('WORKER registration','Shop').length,0);
 assert.equal(searchArticles('nonsenseunmatchedword').length,0);
 assert.equal(searchArticles('create account')[0].id,'account');
});
test('punctuation, Unicode normalisation and script text stay inert',()=>{
 assert.equal(searchArticles('ＯＴＰ')[0].id,'otp');
 assert.equal(searchArticles('<script>alert(1)</script>').length,0);
 assert.equal(articleHref('a b'),'/faq#a%20b');
});
test('assistant is deterministic, source-linked and refuses unknown claims',()=>{
 assert.deepEqual(answerQuestion('worker registration'),answerQuestion('worker registration'));
 assert.equal(answerQuestion('worker registration').articles[0].id,'worker');
 assert.equal(answerQuestion('worker registration').text,ARTICLES.find(a=>a.id==='worker').answer);
 assert.equal(answerQuestion('guaranteed salary amount').kind,'fallback');
 assert.equal(answerQuestion('the').kind,'fallback');
 assert.equal(answerQuestion('what is').kind,'fallback');
});
test('potential private codes and explicit secrets are refused before transcript',()=>{
 for(const secret of ['OTP 1234','१२३४','password: privateword','pin is abcd','card 1234 5678 9012','me@example.test']){
  assert.equal(containsSensitive(secret),true,secret);assert.equal(answerQuestion(secret).kind,'private');
 }
});
test('safe help questions about credentials remain searchable',()=>{
 for(const q of ['OTP','OTP not arriving','password reset','How do I keep my PIN safe?'])assert.equal(containsSensitive(q),false,q);
 assert.equal(answerQuestion('OTP').kind,'matched');
});
const valid={category:'Account',name:'Demo User',email:'demo@example.test',message:'I need help with my profile.',acknowledged:true};
test('valid inquiry passes only local validation',()=>assert.deepEqual(validateInquiry(valid),{}));
test('inquiry requires every field and a real category',()=>{
 assert.deepEqual(Object.keys(validateInquiry({})).sort(),['acknowledged','category','email','message','name']);
 assert.ok(validateInquiry({...valid,category:'Invented'}).category);
});
test('inquiry rejects invalid and oversized content',()=>{
 assert.ok(validateInquiry({...valid,name:' '.repeat(3)}).name);
 assert.ok(validateInquiry({...valid,name:'a'.repeat(81)}).name);
 assert.ok(validateInquiry({...valid,email:'invalid@'}).email);
 assert.ok(validateInquiry({...valid,message:'short'}).message);
 assert.ok(validateInquiry({...valid,message:'a'.repeat(2001)}).message);
 assert.ok(validateInquiry({...valid,message:'My OTP is 123456'}).message);
});
test('privacy draft covers required topics without fixed retention or effective date',()=>{
 for(const id of ['collection','use','security','permissions','sharing','children','controls','retention','deletion','contact'])assert.ok(PRIVACY_DRAFT.some(s=>s.id===id));
 assert.match(PRIVACY_DRAFT[0].body,/not an effective or published/);
 assert.match(PRIVACY_DRAFT.find(s=>s.id==='retention').body,/No fixed retention period/);
 assert.match(PRIVACY_DRAFT.find(s=>s.id==='deletion').body,/cannot submit or complete/);
});

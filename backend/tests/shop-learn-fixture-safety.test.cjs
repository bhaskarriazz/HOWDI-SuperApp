const test=require('node:test'),assert=require('node:assert/strict'),guard=require('./disposable-shop-learn.cjs');
test('fixtures refuse absent, remote, non-preview and mismatched runtime targets',()=>{
 for(const args of [[],['invalid'],['postgresql://fixture@db.example.test/cw2_test_preview'],['postgresql://fixture@127.0.0.1/production'],['postgresql://owner@127.0.0.1/cw2_a_preview','postgresql://runtime@127.0.0.1/cw2_b_preview']])assert.throws(()=>guard(...args));
 assert.doesNotThrow(()=>guard('postgresql://owner@127.0.0.1:55436/cw2_a_preview','postgresql://runtime@127.0.0.1:55436/cw2_a_preview'));
});

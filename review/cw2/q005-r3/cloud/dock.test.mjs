import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const source=process.env.CW2_DOCK_SOURCE || resolve(import.meta.dirname,'../../../../apps/customer/src/components/howdiDockItems.js');
const {readDockItems,DEFAULT_DOCK_ITEMS}=await import(pathToFileURL(source));
const items=(keys)=>keys.map(key=>({key,label:key}));
const defaults=['connect','shop','spark','move','work','learn'];
const invalid=[
 ['missing',undefined],['null',null],['invalid JSON','{'],['object',{}],['short array',[]],
 ['long array',items([...defaults,'profile'])],
 ['missing Spark',items(['connect','shop','messages','move','work','learn'])],
 ['misplaced Spark',items(['spark','shop','connect','move','work','learn'])],
 ['two Sparks',items(['connect','shop','spark','spark','work','learn'])],
 ['duplicate Connect hides Shop',items(['connect','connect','spark','move','work','learn'])],
 ['duplicate optional destination',items(['messages','shop','spark','messages','work','learn'])],
 ['unknown destination',items(['connect','shop','spark','unknown','work','learn'])],
 ['null entry',[null,...items(defaults).slice(1)]],
 ['missing key',[{},...items(defaults).slice(1)]],
 ['prototype key constructor',items(['connect','shop','spark','constructor','work','learn'])],
 ['prototype key __proto__',items(['connect','shop','spark','__proto__','work','learn'])],
 ['prototype key toString',items(['connect','shop','spark','toString','work','learn'])],
 ['non-string key',[{key:123},...items(defaults).slice(1)]],
 ['sparse array',Object.assign(new Array(6),{1:{key:'shop'},2:{key:'spark'},3:{key:'move'},4:{key:'work'},5:{key:'learn'}})],
];
for(const [name,input] of invalid)test(`reject ${name}`,()=>assert.deepEqual(readDockItems(input),DEFAULT_DOCK_ITEMS));
test('default pillars survive JSON round trip',()=>assert.deepEqual(readDockItems(JSON.stringify(DEFAULT_DOCK_ITEMS)),DEFAULT_DOCK_ITEMS));
test('valid personalized order and labels survive unchanged',()=>{
 const saved=items(['learn','shop','spark','connect','work','move']);saved[0].label='My classes';saved[1].label='My shops';saved[2].label='Spark';
 assert.deepEqual(readDockItems(JSON.stringify(saved)),saved);
});
test('valid unique optional destinations remain allowed',()=>{
 const saved=items(['messages','hpay','spark','profile','vibe','shop']);saved[2].label='Spark';
 assert.deepEqual(readDockItems(saved),saved);
});
test('labels remain bounded and Spark cannot be renamed',()=>{
 const saved=items(defaults);saved[0].label='A'.repeat(30);saved[2].label='Other';
 const result=readDockItems(saved);assert.equal(result[0].label,'A'.repeat(14));assert.equal(result[2].label,'Spark');
});
test('reading does not mutate valid saved entries',()=>{
 const saved=items(defaults),before=structuredClone(saved);readDockItems(saved);assert.deepEqual(saved,before);
});

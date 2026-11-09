import test from 'node:test';
import assert from 'node:assert/strict';
import { FREE_TEMPLATE_CATALOG, createStarterDraft, applyStudioAction, getPreviewModel, serializeStudioDraft } from './studio-model.mjs';

const start = () => createStarterDraft('ST-FREE-001');
const action = (draft, command) => applyStudioAction(draft, command);

test('all fifteen catalog entries are distinct, free, and usable', () => {
  assert.equal(FREE_TEMPLATE_CATALOG.length, 15);
  assert.equal(new Set(FREE_TEMPLATE_CATALOG.map(x => x.id)).size, 15);
  assert.ok(FREE_TEMPLATE_CATALOG.every(x => x.pricePaise === 0 && x.layout.length >= 4));
  assert.ok(new Set(FREE_TEMPLATE_CATALOG.map(x => x.category)).size >= 6);
});
test('each catalog item creates a valid structured draft', () => {
  for (const template of FREE_TEMPLATE_CATALOG) {
    const draft = createStarterDraft(template.id);
    assert.equal(draft.title, template.name);
    assert.equal(draft.sections.length, template.layout.length);
    assert.equal(getPreviewModel(draft).sections.length, template.layout.length);
    assert.equal(JSON.parse(serializeStudioDraft(draft)).schemaVersion, 1);
  }
});
test('title/theme editing leaves source immutable', () => {
  const a = start();
  const b = action(a, {type:'SET_TITLE',value:'Khammam Store'});
  const c = action(b, {type:'SET_THEME',value:'zen-blue-dark'});
  assert.equal(a.title,'Creator Portfolio');
  assert.equal(c.title,'Khammam Store');
  assert.equal(c.theme,'zen-blue-dark');
  assert.ok(Object.isFrozen(a.sections[0]));
});
test('section add, edit, reorder, hide, remove and visible-only preview work', () => {
  let draft = action(start(), {type:'ADD_SECTION',sectionType:'faq'});
  const id = draft.sections.at(-1).id;
  draft = action(draft, {type:'SET_SECTION_HEADING',sectionId:id,value:'Questions'});
  draft = action(draft, {type:'MOVE_SECTION',sectionId:id,toIndex:0});
  assert.equal(draft.sections[0].heading,'Questions');
  draft = action(draft,{type:'SET_SECTION_VISIBILITY',sectionId:id,visible:false});
  assert.equal(getPreviewModel(draft).sections.length,draft.sections.length-1);
  draft = action(draft,{type:'REMOVE_SECTION',sectionId:id});
  assert.equal(draft.sections.find(s=>s.id===id),undefined);
});
test('rejects executable payloads and arbitrary commands', () => {
  const draft=start();
  const invalid=[
    {type:'SET_TITLE',value:'<script>alert(1)</script>'},
    {type:'SET_SECTION_HEADING',sectionId:'sec-1',value:'<img src=x>'},
    {type:'ADD_SECTION',sectionType:'html'},
    {type:'SET_THEME',value:'url(javascript:evil)'},
    {type:'EVAL',code:'doSomething()'},
    {type:'SET_TITLE',value:'Fine',dangerous:true},
    {type:'MOVE_SECTION',sectionId:'sec-1',toIndex:999},
    {type:'SET_SECTION_VISIBILITY',sectionId:'sec-1',visible:'true'}
  ];
  for (const command of invalid) assert.throws(()=>action(draft,command));
  assert.throws(()=>createStarterDraft('untrusted'));
});
test('rejects forged document and section fields, duplicated IDs', () => {
  const draft=start();
  assert.throws(()=>serializeStudioDraft({...draft,ownerId:'someone-else'}));
  assert.throws(()=>getPreviewModel({...draft,sections:[{...draft.sections[0],html:'<script>'}]}));
  assert.throws(()=>getPreviewModel({...draft,sections:[draft.sections[0],draft.sections[0]]}));
  assert.throws(()=>action(draft,Object.assign(Object.create(null),{type:'ADD_SECTION',sectionType:'hero'})));
});
test('24-section limit and minimum one section are enforced', () => {
  let draft=start();
  while(draft.sections.length<24) draft=action(draft,{type:'ADD_SECTION',sectionType:'text'});
  assert.throws(()=>action(draft,{type:'ADD_SECTION',sectionType:'text'}));
  for(const section of draft.sections.slice(1)) {
    draft=action(draft,{type:'REMOVE_SECTION',sectionId:section.id});
  }
  assert.equal(draft.sections.length,1);
  assert.throws(()=>action(draft,{type:'REMOVE_SECTION',sectionId:draft.sections[0].id}));
});
test('preview omits hidden sections and unsupported executable fields', () => {
  const draft=action(start(),{type:'SET_SECTION_VISIBILITY',sectionId:'sec-1',visible:false});
  const preview=getPreviewModel(draft);
  assert.equal(preview.sections.find(x=>x.id==='sec-1'),undefined);
  assert.ok(preview.sections.every(x=>!Reflect.ownKeys(x).some(k=>['html','script','css'].includes(k))));
});

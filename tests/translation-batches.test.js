import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DOMParser} from '../test-runtime/linkedom.mjs';

const X=new Function('DOMParser',fs.readFileSync(new URL('../src/extras.js',import.meta.url),'utf8')+';return SideExtras;')(DOMParser);
const counter={text:async s=>Array.from(s).length};
const paragraph=n=>'x'.repeat(n-1)+'.';

async function planFor(source,budget=9872,mode='story'){
 const plan=X.translationPlan(source,mode);
 const groups=await X.batches(plan.items,{counter,budget,source});
 const assembled=new Map(),seen=new Set();
 for(const group of groups){
  const marked=X.markedSource(group);
  assert.ok(await counter.text(marked)<=budget);
  const response=X.readTranslation(marked,group);
  assert.deepEqual(response.missing,[]);
  for(const item of group){
   const id=item.sourceId??item.id;
   assert(!seen.has(String(item.id)));
   seen.add(String(item.id));
   assert.ok(item.text.trim());
   assembled.set(id,(assembled.get(id)||'')+response.map.get(item.id));
  }
 }
 assert.equal(plan.finish(assembled),source);
 return groups;
}

test('3k is a source target, not a per-paragraph surcharge or a fixed request count',async()=>{
 for(const length of [500,2000,3000])assert.equal((await planFor(paragraph(length))).length,1);
 const tiny=Array(250).fill('Leaves.').join('\n\n');
 assert.equal((await planFor(tiny)).length,1);
 for(const [n,expected] of [[20,1],[45,2],[60,2],[80,3],[90,3],[120,4]]){
  const groups=await planFor(Array(n).fill(paragraph(98)).join('\n\n'));
  assert.equal(groups.length,expected);
  assert.ok(groups.flat().every(i=>i.sourceId===undefined));
  const counts=groups.map(g=>g.length);
  assert(Math.max(...counts)-Math.min(...counts)<=1);
 }
});

test('normal paragraphs stay intact even when the middle one is much longer',async()=>{
 const text=['A small island.', 'The harbour was quiet. '.repeat(120), 'One last walk. '.repeat(26)].join('\n\n');
 const groups=await planFor(text);
 assert.equal(groups.length,2);
 assert.equal(groups.flat().length,3);
});

test('one long paragraph breaks between sentences, preserving quotes, numbers and spacing',async()=>{
 for(const sentence of ['Dr. Lane measured 3.14 meters.  ','“Is it time?” she asked. ', '“아직이야!”   ', '鳥が鳴いた。']){
  const source=sentence.repeat(Math.ceil(8300/sentence.length));
  const groups=await planFor(source);
  assert.equal(groups.length,3);
  for(const g of groups)assert.ok(g.at(-1).text.endsWith(sentence));
 }
});

test('one sentence survives the soft target, hard cuts prefer clauses, words and graphemes',async()=>{
 const text='quiet '.repeat(700)+'lake';
 assert.equal((await planFor(text)).length,1);
 const words=await planFor(text,400);
 assert(words.length>1);
 for(const group of words.slice(0,-1))assert.ok(group.at(-1).text.endsWith(' '));
 const clauses=await planFor('clouds and rain, '.repeat(40)+'wind',140);
 for(const g of clauses.slice(0,-1))assert.ok(g.at(-1).text.endsWith(', '));
 const glyph='👩🏽‍🚀';
 const glyphs=await planFor(glyph.repeat(125),130);
 for(const g of glyphs)assert.equal(g.at(-1).text.replaceAll(glyph,''),'');
});

test('HTML keeps markup and entities intact, with paragraph breaks preferred over inline spans',async()=>{
 const block='<p>'+paragraph(365)+' <em>rose &amp; leaf</em> '+paragraph(365)+'</p>';
 const groups=await planFor('<html><body>'+block.repeat(11)+'</body></html>',9872,'visual');
 assert.equal(groups.length,3);
 for(const g of groups)assert.equal(g.length%3,0);
});

test('the host tokenizer controls chunking without a call per paragraph',async()=>{
 const plan=X.translationPlan(Array(100).fill(paragraph(160)).join('\n\n'),'story');
 let calls=0;
 const groups=await X.batches(plan.items,{counter:{text:async s=>{calls++;return Math.ceil(s.length/9);}},budget:9872});
 assert.equal(groups.length,1);
 assert(calls<=2);
 const cancel=new AbortController();
 await assert.rejects(X.batches(plan.items,{counter:{text:async()=>{cancel.abort();return 500;}},budget:9872,signal:cancel.signal}),{name:'AbortError'});
});

test('counts the glossary actually selected for each chunk, even on long single sentences',async()=>{
 const items=X.translationPlan([paragraph(100),paragraph(120)].join('\n\n'),'story').items;
 const budgetFor=async group=>group.length===1?500:80;
 const groups=await X.batches(items,{counter,budget:500,budgetFor});
 assert.deepEqual(groups,items.map(item=>[item]));
 for(const size of [50,3900]){
  const single=X.translationPlan(paragraph(size),'story').items;
  await assert.rejects(X.batches(single,{counter,budget:6000,budgetFor:async()=>20}),/용어집/);
 }
});

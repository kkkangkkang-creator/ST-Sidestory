import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createSTHost} from '../src/st-host.js';
const source=['replacement','facet','core'].map(name=>fs.readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')).join('\n');
const C=new Function(source+';return SideCore;')();
test('ST places the QR at the end of its own history slot with no change to preset, live chat or post-history order',async()=>{
 const handlers=new Map(),chat=[{name:'A',mes:'DIALOGUE'}];
 const preset={openai_max_context:4096,openai_max_tokens:512},snapshot=structuredClone({chat,preset});
 const c={mainApi:'openai',chat,chatCompletionSettings:preset,eventTypes:{CHAT_COMPLETION_PROMPT_READY:'ready',WORLD_INFO_ACTIVATED:'active'},
  eventSource:{on:(k,f)=>handlers.set(k,f),removeListener:k=>handlers.delete(k)},name1:'U',name2:'A',
  generateQuietPrompt:async a=>{
   assert.equal(a.quietPrompt,'');assert.equal(a.responseLength,undefined);
   const local=structuredClone(c.chat);await globalThis.sideStoryGenerateInterceptor(local,4096,()=>{},'quiet');
   const rows=local.map(m=>({role:m.is_user?'user':'assistant',content:m.mes}));
   handlers.get('active')([{world:'Book',comment:'World'}]);
   await handlers.get('ready')({chat:[{role:'system',content:'PRE'},...rows,{role:'system',content:'POST'}]});return 'DONE';
  }};
 const h=createSTHost({context:()=>c});
 let info,summaryCalls=0;
 const history={input:'MY QR',manual:'MANUAL',summary:'SAVED',append:[{role:'assistant',content:'[Article 1]\nBODY'}],recaps:['RECAP'],summarize(){summaryCalls++;}};
 const payload={history,useSillyTavernContext:true,onPromptReady:i=>info=i};
 await h.generate(payload);
 assert.deepEqual(info.messages.map(m=>m.content),['PRE','DIALOGUE','[Chat summary]\nSAVED','[Article 1]\nBODY','[Summary]\nMANUAL','MY QR','POST']);
 assert.equal(info.messages[info.history.inputIndex].role,'user');assert.equal(summaryCalls,0);
 assert.deepEqual(info.books,[{name:'Book',entries:['World']}]);assert.deepEqual({chat,preset},snapshot);
 await h.generate({...payload,history:{...history,exclude:true}});
 assert(!info.messages.some(m=>m.content==='DIALOGUE'));assert.equal(handlers.size,0);h.cleanup();
});
test('regenerating a regenerated continuation never advances to the next part',()=>{
 const rows=[{id:'1',action:'new'},{id:'2',action:'continue',parentId:'1'},{id:'3',action:'regenerate',parentId:'2'},{id:'4',action:'regenerate',parentId:'3'}];
 assert.equal(C.generationSource(rows,rows[3]).id,'2');
 const chain=[{content:'KEY'}];
 assert.equal(C.scanText({loreKeywordScan:true,loreScanDepth:1},'request',[{mes:'other'}],chain),'request\nKEY');
});
test('zero means request only, hidden dialogue does not shift the anchor, all selected books survive',()=>{
 const opts=C.settings({loreScanDepth:0,loreIds:Array.from({length:18},(_,i)=>String(i))});
 assert.equal(opts.loreIds.length,18);
 const chat=[{mes:'hidden',is_system:true},{mes:'KEY'},{mes:'future'}];
 for(const chain of [null,[{content:'KEY'}]])assert.equal(C.scanText(opts,'task',chat,chain),'task');
 assert.equal(C.scanText({...opts,loreScanDepth:3,historyCutoff:1},'task',chat,null),'task\nKEY');
 assert.equal(C.scanText({...opts,loreScanDepth:3,referenceMode:'summary'},'task',chat,null),'task');
});
test('partial translation progress and regeneration survive backup',()=>{
 const partial={total:2,missing:[1]},record={id:'1',title:'T',content:'text',mode:'story',action:'regenerate',baseAction:'continue',translationView:{content:'partial',partial},translationRecovery:{source:'text',chunks:[[],[]],completed:[0],responses:['done',null]}};
 const [copy]=C.backup({kind:'st-sidestory-backup',version:2,records:[record]});
 assert.deepEqual(copy.translationView.partial,partial);assert.equal(copy.baseAction,'continue');assert.deepEqual(copy.translationRecovery.completed,[0]);
});
test('start, live and side-only keep preset order, snapshots and article history separate',async()=>{
 const handlers=new Map(),chat=[{name:'A',mes:'START',send_date:1},{name:'A',mes:'LATER',send_date:2}];
 const c={mainApi:'openai',chat,extensionPrompts:{'1_memory':{value:'UPDATED MEMORY'}},
  eventTypes:{CHAT_COMPLETION_PROMPT_READY:'ready'},eventSource:{on:(k,f)=>handlers.set(k,f),removeListener:k=>handlers.delete(k)},
  generateQuietPrompt:async()=>{
   const copy=structuredClone(chat);await globalThis.sideStoryGenerateInterceptor(copy,4096,()=>{},'quiet');
   const rows=copy.map(m=>({role:m.is_user?'user':'assistant',content:m.mes}));
   await handlers.get('ready')({chat:[{role:'system',content:'BEFORE\nUPDATED MEMORY'},...rows,{role:'system',content:'AFTER'}]});return 'DONE';
  }};
 const host=createSTHost({context:()=>c}),anchor={index:0,sendDate:'1',name:'A'};
 const send=async history=>{
  let info;await host.generate({useSillyTavernContext:true,onPromptReady:i=>info=i,forceExtensions:['1_memory'],
   history:{input:'WRITE',append:[{role:'assistant',content:'[Article 1]\nFIRST'}],recaps:['PREV'],...history}});
  assert.deepEqual(info.sources.article.length,1);
  return info.messages.map(m=>m.content).join('|');
 };
 assert.equal(await send({anchor,strictAnchor:true,memories:[{key:'1_memory',text:'OLD MEMORY'}],summary:'OLD'}),'BEFORE\n|START|[Chat summary]\nOLD MEMORY|[Article 1]\nFIRST|WRITE|AFTER');
 assert.equal(await send({summary:'UPDATED MEMORY'}),'BEFORE\nUPDATED MEMORY|START|LATER|[Article 1]\nFIRST|WRITE|AFTER');
 assert.equal(await send({exclude:true,memories:[]}),'BEFORE\n|[Article 1]\nFIRST|WRITE|AFTER');
 assert.equal(await send({anchor:{...anchor,sendDate:'lost'},strictAnchor:true,memories:[]}),'BEFORE\n|[Article 1]\nFIRST|WRITE|AFTER');
 assert.equal(chat.length,2);assert.equal(c.extensionPrompts['1_memory'].value,'UPDATED MEMORY');host.cleanup();
});
test('original settings preserve selected instructions, auxiliary turns and canon after restore',()=>{
 const s=C.settings({mode:'story',instructionPresets:[{id:'p',name:'saved',mode:'story',prompt:'SAVED PROMPT',auxDialogue:{enabled:true,assistant:'ONE',user:'TWO'}}],activeInstructionPresetIds:{story:'p'},lengthPreset:'long'});
 const record={id:'r',title:'story',mode:'story',content:'body',settings:C.recordSettings(s),canonMode:'live',origin:{summary:'INITIAL',manual:'NOTE',memories:[]}};
 const [r]=C.backup({kind:'st-sidestory-backup',version:2,records:[record]});
 const saved=C.replaySettings(r);assert.equal(saved.lengthPreset,'long');assert.equal(saved.prompts.story,'SAVED PROMPT');
 assert.equal(C.auxiliaryTurns(saved)[1].content,'TWO');assert.equal(C.canonMode(r),'live');assert.deepEqual(r.origin,record.origin);
});
test('quick requests carry writing options across rooms without carrying the source room',()=>{
 const q={id:'one',name:'첫인상',request:'{{char}} / {{USER}}',preset:'p',mode:'story',lengthPreset:'long',language:'中文',tone:'dry',notes:'A',pcControl:false,manualSummary:'PRIVATE',loreIds:['other']};
 const s=C.settings({mode:'analysis',request:'DRAFT',manualSummary:'LOCAL',loreIds:['here'],quickRequests:[q,q,{},null],instructionPresets:[{id:'p',mode:'story',name:'P',prompt:'P TEXT'}]});
 const copy=C.settings(JSON.parse(JSON.stringify(s)));assert.equal(copy.quickRequests.length,1);
 const [clean]=copy.quickRequests;assert(!('manualSummary' in clean));assert(!('loreIds' in clean));
 const options=C.withQuickRequest(copy,clean);
 assert.equal(copy.mode,'analysis');assert.equal(copy.request,'DRAFT');
 assert.equal(options.language,'中文');assert.equal(options.notes,'A');assert.equal(options.pcControl,false);
 assert.equal(options.prompts.story,'P TEXT');assert.equal(options.manualSummary,'LOCAL');assert.deepEqual(options.loreIds,['here']);
 assert.equal(C.expandNames(options.request,{char:'$&',user:'U'}),'$& / U');
 assert(!('quickRequests' in C.recordSettings(options)));
 assert.throws(()=>C.withQuickRequest(C.settings(),clean),/프리셋/);
});

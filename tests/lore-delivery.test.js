import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML,DOMParser} from '../test-runtime/linkedom.mjs';
import {createSTHost} from '../src/st-host.js';
async function openWorkspace(profile,settings={},remote=null,history=null){
 const group=false;
 const {window,document}=parseHTML('<html><body><div id="extensionsMenu"></div></body></html>');
 window.innerWidth=390;window.innerHeight=800;window.matchMedia=()=>({matches:false});
 const cache=new Map(),storage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 Object.assign(globalThis,{window,document,DOMParser,sessionStorage:storage,localStorage:storage});
 const records=new Map();
 const db={close(){},transaction(){let count=0;const tx={};function req(fn){count++;const r={};setTimeout(()=>{r.result=fn();r.onsuccess?.();count--;setTimeout(()=>{if(!count)tx.oncomplete?.();},0);},0);return r;}tx.objectStore=()=>({getAll:()=>req(()=>[...records.values()]),put:v=>req(()=>records.set(v.id,structuredClone(v))),delete:id=>req(()=>records.delete(id))});return tx;}};
 globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result=db;r.onsuccess?.();},0);return r;}};
 const events=new Map();
 const c={chatId:'current',characterId:0,groupId:group?7:null,groups:[{id:7,members:['a.png']}],characters:[{avatar:'a.png',name:'A',data:{name:'동명',description:'CARD_SENTINEL',extensions:{world:'Book'}}},{avatar:'b.png',name:'동명',data:{name:'동명',description:'OTHER_CARD_SENTINEL'}}],chat:[{name:'A',mes:'DIALOGUE_SENTINEL',is_user:false}],chatMetadata:{},powerUserSettings:{personas:{'u.png':'U'},persona_descriptions:{'u.png':{description:'PERSONA_SENTINEL'}}},name1:'U',mainApi:'openai',extensionSettings:{st_sidestory:{mode:'story'}},saveSettingsDebounced(){},generateQuietPrompt:async()=>{const rows=[];await globalThis.sideStoryGenerateInterceptor(rows,100,()=>{},'quiet');return 'OK'}, eventTypes:{CHAT_CHANGED:'chat',CHAT_RENAMED:'rename',WORLDINFO_ENTRIES_LOADED:'lore'},getTokenCountAsync:async text=>{return Math.ceil(text.length/3);},getTokenizerModel:()=> 'test-model',eventSource:{on(k,f){events.set(k,f);},removeListener(k){events.delete(k);}}};
 if(history)c.chat=history.map(mes=>({name:"A",mes,is_user:false}));
 globalThis.SillyTavern={getContext:()=>c};
 const entries=[
  {constant:true}, {key:['harbor']}, {key:['{{unused}}']}, {key:[]},
  {key:['  ']}, {key:['harbor'],selective:true,keysecondary:['not-there']},
  {key:['har'],matchWholeWords:true}, {key:['other']}
 ].map((e,i)=>({...e,uid:i,comment:'Item '+i,content:'WORLD_ROW_'+i}));
 const world={world_names:['Book'],selected_world_info:[],loadWorldInfo:async()=>({entries})};
 if(remote){
  c.getCurrentChatId=()=>c.chatId;
  c.extensionSettings.stRemote={rooms:{[JSON.stringify(['a.png','current'])]:remote}};
  world.world_names.push('AU_BOOK');
  world.selected_world_info.push('AU_BOOK');
  world.loadWorldInfo=async name=>name==='AU_BOOK'?{entries:[{uid:0,constant:true,content:'AU_ONLY',comment:'AU constant'}]}:{entries};
 }
 let sent,finish;
 const receive=rows=>{sent=structuredClone(rows);return new Promise(resolve=>finish=resolve);};
 c.chatMetadata.summary='SUMMARY_SENTINEL';
 c.extensionSettings.connectionManager={profiles:[{id:'p',name:'Extra',api:'openai'}]};
 Object.assign(c.extensionSettings.st_sidestory,{connectionId:profile?'p':'st-current'},settings);
 c.chatCompletionSettings={openai_max_context:32000,openai_max_tokens:4096};
 c.ConnectionManagerRequestService={isProfileSupported:()=>true,sendRequest:async(id,rows)=>receive(rows)};
 c.eventTypes.CHAT_COMPLETION_PROMPT_READY='ready';
 c.generateQuietPrompt=async args=>{
  assert.equal(args.responseLength,undefined);
  const history=structuredClone(c.chat);
  await globalThis.sideStoryGenerateInterceptor(history,100,()=>{},'quiet');
  const rows=history.map(m=>({role:m.is_user?'user':'assistant',content:m.mes}));
  await events.get('ready')({chat:rows});return receive(rows);
 };
 const h=createSTHost({context:()=>c,world});
 const code=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8').split('await (async function(stHost){\n')[1].split('\n})(hostAdapter);')[0];
 await new Function('stHost','return (async()=>{'+code+'})()')(h);
 const root=document.querySelector('#st-sidestory-root').shadowRoot,$=s=>root.querySelector(s);
 const click=selector=>{assert($(selector),'missing '+selector);$(selector).dispatchEvent(new window.Event('click',{bubbles:true}));};
 const idle=()=>!$('.busy-pill')&&!$('#stop-reader')&&!$('#stop');
 const openWand=async()=>{document.querySelector('#side-story-wand').dispatchEvent(new window.Event('click',{bubbles:true}));await wait(()=>$('.nav-new'));};
 const openCompose=async()=>{click('.nav-new');await wait(()=>$('#generate')&&!$('#generate').disabled);};
 const wait=async fn=>{for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error('timeout: '+($('#notice')?.textContent||''));};
 await openWand();await openCompose();
 return {window,h,records,$,click,wait,idle,openCompose,get sent(){return sent;},finish:text=>finish(text)};
}
for(const profile of [true,false])test('lore candidates, preview and captured request agree: '+(profile?'connection profile':'ST current'),async()=>{
 const workspace=await openWorkspace(profile);
 const {window,h,records,$,click,wait,idle,finish}=workspace;
 $('#request').value='harbor visit';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#open-references');click('[data-sheet=lore]');click('[data-lore-mode=selected]');await wait(()=>$('[data-lore-entry]'));
 click('#preview-lore');await wait(()=>$('#lore-preview').textContent.includes('후보 8개 중 2개 포함'));
 assert.match($('#lore-preview').textContent,/일치한 키워드 “harbor”/);
 click('.sheet-head [data-sheet=references]');click('#close-references-done');click('#generate');await wait(()=>workspace.sent);
 const prompt=JSON.stringify(workspace.sent);
 for(let i=0;i<8;i++)assert.equal(prompt.includes('WORLD_ROW_'+i),i<2);
 assert(!prompt.includes('reasons'));assert(!prompt.includes('loreAudit'));
 click('[data-page=settings]');click('[data-settings-tab=requests]');
 const report=()=>$('.delivery')?.textContent||'';
 assert.match(report(),/후보 8개 중 2개 포함/);assert.match(report(),/출력 · 생성 중/);
 if(profile){
  for(const key of ['CARD_SENTINEL','PERSONA_SENTINEL','DIALOGUE_SENTINEL','SUMMARY_SENTINEL','harbor visit','별도 연결 프로필'])assert(report().includes(key),key);
  assert(!report().includes('확인 불가'));
 }
 finish('OK');await wait(()=>records.size===1&&idle());
 click('[data-sheet=more]');click('[data-sheet=delivery]');
 assert.match(report(),/후보 8개 중 2개 포함/);assert.match(report(),/출력 · 약/);
 assert.match(report(),/일치한 키워드 “harbor”/);
 assert(!report().includes('WORLD_ROW_2'));assert(report().includes('WORLD_ROW_1'));
 h.cleanup();
});

for(const profile of [false,true])test('input cap and token controls follow the generation connection: '+(profile?'profile':'ST current'),async t=>{
 const workspace=await openWorkspace(profile,{inputMaxTokens:1000,maxTokens:777,contextBudget:1200,recapTokens:2300,digestTokens:410});
 const {window,h,$,click,wait,openCompose,finish,records,idle}=workspace;
 t.after(()=>h.cleanup());
 function checkSettings(local){
  click('[data-page=settings]');
  const title=local?'토큰 한도 · 아티클 요약':'아티클 요약';
  const row=$('[data-settings-tab=generation]');
  assert(row.textContent.startsWith(title));
  if(!local)assert.doesNotMatch(row.textContent,/최대 출력|참고/);
  click('[data-settings-tab=generation]');
  assert.equal($('.settings.sub .bar-title').textContent,title);
  assert.equal($('[data-setting=contextBudget]'),null);
  assert.doesNotMatch($('.settings.sub').textContent,/참고 자료 한도/);
  for(const [key,value] of Object.entries({inputMaxTokens:1000,maxTokens:777,recapTokens:2300,digestTokens:410})){
   const input=$('[data-setting="'+key+'"]');
   if(local||['recapTokens','digestTokens'].includes(key))assert.equal(input?.value,String(value),key);
   else assert(!input,key);
  }
  click('[data-settings-tab=""]');
 }
 checkSettings(profile);
 await openCompose();
 if(!profile){
  click('[data-mode=facet]');checkSettings(true);
  click('.nav-new');click('[data-mode=story]');checkSettings(false);
  await openCompose();
 }
 const long='LONG_INPUT_'+'x'.repeat(4500);
 $('#request').value=long;$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#generate');
 if(profile){
  await wait(()=>workspace.sent||$('#notice')?.textContent.includes('전체 입력이 한도를 넘어요'));
  assert.equal(workspace.sent,undefined);
  assert.equal(records.size,0);
 }else{
  await wait(()=>workspace.sent);
  assert(JSON.stringify(workspace.sent).includes(long));
  finish('OK');await wait(()=>records.size===1&&idle());
  click('[data-page=settings]');click('[data-settings-tab=requests]');
  assert($('.request-diagnostics').textContent.includes('ST 프리셋 · '+(4096).toLocaleString()+' 토큰'));
 }
});

for(const profile of [false,true])test('Remote mute beats a linked constant book and individual selection: '+(profile?'profile':'ST current'),async t=>{
 const room={excluded:['AU_BOOK'],entries:{[JSON.stringify(['Book',0])]:{disable:true}}};
 const snapshot=structuredClone(room);
 globalThis.remoteReleaseCard=()=>{};
 t.after(()=>{delete globalThis.remoteReleaseCard;});
 const workspace=await openWorkspace(profile,{},room);
 const {window,h,$,click,wait,finish,records,idle}=workspace;
 t.after(()=>h.cleanup());
 $('#request').value='harbor visit';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#open-references');click('[data-sheet=lore]');click('[data-lore-mode=selected]');
 click('[data-reference-book="Book"]');await wait(()=>$('[data-lore-entry]'));
 click('[data-lore-bulk=all]');
 assert($('[data-lore-entry][value="0"]').hasAttribute('disabled'));
 assert($('[data-reference-book="AU_BOOK"]').textContent.includes('Remote 꺼짐'));
 const preview=async pattern=>{
  click('#preview-lore');
  await wait(()=>pattern.test($('#lore-preview').textContent));
  return $('#lore-preview').textContent;
 };
 const muted=/AU_BOOK · Remote에서 책 꺼짐 · 0개 포함/;
 const text=await preview(muted);
 assert.match(text,/Remote에서 끈 1개 제외/);
 assert.match(text,/일치한 키워드 “harbor”/);
 assert.doesNotMatch(text,/AU constant|Item 0/);
 room.excluded=[];
 assert.match(await preview(/AU constant/),/AU_BOOK · 후보 1개 중 1개 포함/);
 room.excluded=['AU_BOOK'];
 if(profile)click('[data-lore-mode=always]');
 await preview(muted);
 click('.sheet-head [data-sheet=references]');click('#close-references-done');click('#generate');
 await wait(()=>workspace.sent);
 const prompt=JSON.stringify(workspace.sent);
 assert.doesNotMatch(prompt,/AU_ONLY|AU_BOOK|WORLD_ROW_0|Remote에서/);
 assert.match(prompt,/WORLD_ROW_1/);
 assert.equal(prompt.includes('WORLD_ROW_2'),profile);
 finish('OK');await wait(()=>records.size===1&&idle());
 click('[data-sheet=more]');click('[data-sheet=delivery]');
 assert.match($('.delivery').textContent,muted);
 assert.deepEqual(room,snapshot);
});

for(const limit of [64000,16000])test('profile trims only at the complete input limit of '+limit,async t=>{
 // The fixture tokenizer counts three characters per token. These two turns alone exceed 24k.
 const oldest='OLD_FIRST_'+'x'.repeat(54000),recent='KEEP_LAST_'+'y'.repeat(24000);
 const workspace=await openWorkspace(true,{contextBudget:1000,inputMaxTokens:limit,scope:'all'},null,[oldest,recent]);
 const {window,h,$,click,wait,finish,records,idle}=workspace;
 t.after(()=>h.cleanup());
 globalThis.SillyTavern.getContext().extensionPrompts={memoria_ledger:{value:'KEEP_LEDGER'}};
 $('#request').value='KEEP_REQUEST';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#generate');await wait(()=>workspace.sent);
 const body=workspace.sent.find(r=>r.role==='user').content;
 assert.equal(body.includes(oldest),limit===64000);
 for(const part of [recent,'KEEP_LEDGER','CARD_SENTINEL','PERSONA_SENTINEL','SUMMARY_SENTINEL','KEEP_REQUEST'])assert(body.includes(part),part.slice(0,25));
 const count=workspace.sent.reduce((n,m)=>n+Math.ceil(m.content.length/3)+8,3);
 assert(count<=limit);
 if(limit===64000)assert(count>24000);
 finish('OK');await wait(()=>records.size===1&&idle());
 assert.equal([...records.values()][0].inputTokens,count);
 click('[data-sheet=more]');click('[data-sheet=delivery]');
 assert($('.delivery').textContent.includes('본편 대화 · '+(limit===64000?2:1)+'개'));
});

test('connection profile sends registered summaries once and reports the fitted request',async t=>{
 const w=await openWorkspace(true,{mode:'analysis'});
 const {window,h,$,click,wait,finish,records,idle}=w;
 t.after(()=>h.cleanup());
 const c=globalThis.SillyTavern.getContext();
 c.chat.unshift({is_user:true,is_system:true,mes:'HIDDEN_TURN'});
 c.substituteParams=text=>text.replaceAll('{{char}}','TEST_ACTOR');
 c.extensionPrompts={
  memoria_ledger:{value:'LEDGER_{{char}}'},memoria_archive:{value:'ARCHIVE_01'},
  long_memory_main:{value:'LEDGER_{{char}}'},long_memory_anchor:{value:'ANCHOR_01'},
  long_memory_recall:{value:'RECALL_01'},qvink_memory_1:{value:'Q_MEMORY'},
  '1_memory':{value:'SUMMARY_SENTINEL'},'2_floating_prompt':{value:'DO_NOT_FORWARD'}
 };
 $('#request').value='Compare two routes';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#generate');await wait(()=>w.sent);
 const prompt=JSON.stringify(w.sent);
 for(const key of ['LEDGER_TEST_ACTOR','ARCHIVE_01','ANCHOR_01','RECALL_01','Q_MEMORY','SUMMARY_SENTINEL','DIALOGUE_SENTINEL'])
  assert.equal(prompt.split(key).length-1,1,key);
 assert.doesNotMatch(prompt,/DO_NOT_FORWARD|HIDDEN_TURN/);
 c.extensionPrompts.memoria_ledger.value='NEW_TEXT';
 click('[data-page=settings]');click('[data-settings-tab=requests]');
 const report=$('.delivery').textContent;
 assert.match(report,/요약 확장 · 5개/);assert.match(report,/LEDGER_TEST_ACTOR/);assert.doesNotMatch(report,/NEW_TEXT/);
 finish('OK');await wait(()=>records.size===1&&idle());
 assert([...records.values()][0].origin.memories.some(m=>m.text==='LEDGER_TEST_ACTOR'));
});

for(const enabled of [true,false])test('profile summary switch with only extension memory, enabled='+enabled,async t=>{
 const w=await openWorkspace(true);
 const {window,h,$,click,wait,finish,records,idle}=w;
 t.after(()=>h.cleanup());
 const c=globalThis.SillyTavern.getContext();
 if(enabled)c.chatMetadata.summary='';
 c.extensionPrompts={memoria_archive:{value:'REGISTERED_ONLY'}};
 $('#request').value='Describe the skyline';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#open-references');
 const sw=$('[data-setting=includeSummary]');
 assert.match($('.sheet').textContent,/현재 등록된 요약 확장 1개/);
 sw.checked=enabled;sw.dispatchEvent(new window.Event('input',{bubbles:true}));
 if(enabled)click('[data-reference-mode=summary]');
 else{
  $('#reference-summary').value='MANUAL_ONLY';
  $('#reference-summary').dispatchEvent(new window.Event('input',{bubbles:true}));
 }
 click('#close-references-done');click('#generate');await wait(()=>w.sent);
 const prompt=JSON.stringify(w.sent);
 assert.equal(prompt.includes('REGISTERED_ONLY'),enabled);
 assert.equal(prompt.includes('DIALOGUE_SENTINEL'),!enabled);
 assert.equal(prompt.includes('MANUAL_ONLY'),!enabled);
 assert(!prompt.includes('SUMMARY_SENTINEL'));
 finish('OK');await wait(()=>records.size===1&&idle());
});

test('run an analysis QR with the memory registered at click time in the current room',async t=>{
 const quickRequests=[{mode:'analysis',id:'q1',name:'Test',request:'QR_TASK'}];
 const w=await openWorkspace(true,{quickRequests});
 const {h,$,click,wait,finish,records,idle}=w;
 t.after(()=>h.cleanup());
 const c=globalThis.SillyTavern.getContext();
 c.extensionPrompts={memoria_ledger:{value:'EARLY_VERSION'}};
 click('[data-sheet=quick]');
 c.extensionPrompts.memoria_ledger.value='FRESH_VERSION';
 click('[data-qr=run]');await wait(()=>w.sent);
 const prompt=JSON.stringify(w.sent);
 assert.match(prompt,/FRESH_VERSION/);assert.match(prompt,/QR_TASK/);
 assert.doesNotMatch(prompt,/EARLY_VERSION/);
 finish('OK');await wait(()=>records.size===1&&idle());
 click('[data-sheet=more]');click('[data-sheet=delivery]');
 assert.match($('.delivery').textContent,/memoria_ledger/);
});

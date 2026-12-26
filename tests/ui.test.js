import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML,DOMParser} from '../test-runtime/linkedom.mjs';
import {createSTHost} from '../src/st-host.js';
test('full UI with ST adapter: initialize, select references, generate, archive, settings and cleanup', async()=>{
 const {window,document}=parseHTML('<html><body><div id="extensionsMenu"></div></body></html>');
 window.innerWidth=1200;window.innerHeight=800;window.matchMedia=()=>({matches:false});
 const cache=new Map(),storage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 Object.assign(globalThis,{window,document,DOMParser,sessionStorage:storage,localStorage:storage});
 const records=new Map();
 const db={close(){},transaction(){let count=0;const tx={};function req(fn){count++;const r={};setTimeout(()=>{r.result=fn();r.onsuccess?.();count--;setTimeout(()=>{if(!count)tx.oncomplete?.();},0);},0);return r;}tx.objectStore=()=>({getAll:()=>req(()=>[...records.values()]),put:v=>req(()=>records.set(v.id,structuredClone(v))),delete:id=>req(()=>records.delete(id))});return tx;}};
 globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result=db;r.onsuccess?.();},0);return r;}};
 const calls=[],events=new Map();let saved=false,tokenCalls=0,finishGeneration;
 const c={chatId:'current',characterId:0,groupId:null,characters:[{avatar:'a.png',name:'A',data:{name:'동명',description:'CARD_SENTINEL',extensions:{world:'Book'}}},{avatar:'b.png',name:'동명',data:{name:'동명',description:'OTHER_CARD_SENTINEL'}}],chat:[{name:'A',mes:'DIALOGUE_SENTINEL',is_user:false}],chatMetadata:{},powerUserSettings:{personas:{'u.png':'U'},persona_descriptions:{'u.png':{description:'PERSONA_SENTINEL'}}},name1:'U',mainApi:'openai',extensionSettings:{st_sidestory:{mode:'story'}},saveSettingsDebounced(){saved=true;},generateQuietPrompt:async p=>{const rows={globalLore:[{content:'AUTOMATIC'}],characterLore:[],chatLore:[],personaLore:[]};events.get('lore')?.(rows);assert.equal(rows.globalLore.length,0);const hist=c.chat.filter(m=>!m.is_system).map(m=>({...m}));await globalThis.sideStoryGenerateInterceptor?.(hist,0,()=>{},'quiet');assert.equal(p.quietPrompt,'');p.input=hist.pop().mes;p.history=hist.map(m=>m.mes);calls.push(p);return new Promise(resolve=>finishGeneration=resolve);},generateRaw:async()=>{throw new Error('Generation must use the ST context path');},eventTypes:{CHAT_CHANGED:'chat',WORLDINFO_ENTRIES_LOADED:'lore'},getTokenCountAsync:async text=>{tokenCalls++;return Math.ceil(text.length/3);},getTokenizerModel:()=> 'test-model',eventSource:{on(k,f){events.set(k,f);},removeListener(k){events.delete(k);}}};
 globalThis.SillyTavern={getContext:()=>c};
 const world={world_names:['Book'],selected_world_info:[],loadWorldInfo:async()=>({entries:{0:{uid:0,constant:true,comment:'Place',content:'WORLD_SENTINEL',disable:false},1:{uid:1,comment:'Excluded',content:'EXCLUDED_WORLD',disable:false}}})};
 const h=createSTHost({context:()=>c,world});
 const code=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8').split('await (async function(stHost){\n')[1].split('\n})(hostAdapter);')[0];
 await new Function('stHost','return (async()=>{'+code+'})()')(h);
 const root=document.querySelector('#st-sidestory-root').shadowRoot,$=s=>root.querySelector(s);
 const click=selector=>{assert($(selector),'missing '+selector);$(selector).dispatchEvent(new window.Event('click',{bubbles:true}));};
 const idle=()=>!$('.busy-pill')&&!$('#stop-reader')&&!$('#stop');
 const openWand=async()=>{document.querySelector('#side-story-wand').dispatchEvent(new window.Event('click',{bubbles:true}));await wait(()=>$('.nav-new'));};
 const openCompose=async()=>{click('.nav-new');await wait(()=>$('#generate')&&!$('#generate').disabled);};
 const wait=async fn=>{for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error('timeout: '+($('#notice')?.textContent||''));};
 await openWand();await openCompose();assert.equal($('#launcher'),null);click('#open-references');assert.equal($('#chat'),null);assert.equal($('[data-pick=characterIds]'),null);assert($('.sheet').textContent.includes('a.png'));click('#close-references-done');assert.equal($('.sheet'),null);
 click('#open-references');click('[data-sheet=lore]');click('[data-lore-mode=selected]');await wait(()=>$('[data-lore-entry]'));
 click('[data-lore-bulk=none]');assert.equal($('[data-lore-entry]').hasAttribute('checked'),false);
 const pick=$('[data-lore-entry][value="0"]');pick.checked=true;pick.dispatchEvent(new window.Event('change',{bubbles:true}));click('.sheet-head [data-sheet=references]');click('#close-references-done');
 $('#request').value='카페 외전';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));click('#generate');await wait(()=>finishGeneration);click('[data-page=archive]');finishGeneration('<thinking>장면 계획 메모</thinking>\n두 사람은 카페에서 만났다.');await wait(()=>records.size===1&&idle());assert.equal([...records.values()][0].content,'두 사람은 카페에서 만났다.');assert($('#continue'));assert.equal(root.querySelectorAll('.nav [data-page]').length,2);assert($('.part-tools [data-sheet=rewrite]'));
 assert(calls[0].input.endsWith('카페 외전'));assert(calls[0].history.join(' ').includes('WORLD_SENTINEL'));assert(!calls[0].history.join(' ').includes('EXCLUDED_WORLD'));assert(!events.has('lore'));assert(!calls[0].history.join(' ').includes('CARD_SENTINEL'));assert(!calls[0].history.join(' ').includes('OTHER_CARD_SENTINEL'));assert(tokenCalls>0);assert.equal([...records.values()][0].tokenizer.source,'sillytavern');assert.equal(c.chat.length,1);assert.equal([...records.values()][0].status,'complete');
 let finishTranslation;c.generateRaw=async p=>new Promise(resolve=>finishTranslation=()=>resolve(p.prompt[1].content.match(/⟦[^⟧]+⟧/g).map(m=>m+'\nTranslated passage').join('\n\n')));
 click('#translate');await wait(()=>finishTranslation);click('[data-page=archive]');finishTranslation();await wait(()=>[...records.values()][0]?.translationView&&$('#translate'));assert($('#translate').classList.contains('active'));assert.equal([...records.values()][0].translationView.content,'Translated passage');
 // Received malformed JSON is durable and can be edited without another model request.
 let recoveryCalls=0;c.generateRaw=async()=>{recoveryCalls++;return '{"items":[{"id":0,"text":"번역문"自我"}]}';};
 click('[data-sheet=more]');click('#retranslate');assert.equal($('.sheet'),null);await wait(()=>records.values().next().value.translationRecovery?.error&&idle());
 assert($('.translation-recovery'));assert.equal(records.values().next().value.translationView.content,'Translated passage');
 const malformed=records.values().next().value.translationRecovery.responses[0];assert(malformed.includes('自我'));
 $('#translation-recovery-text').value=JSON.stringify({items:[{id:0,text:'복구된 번역'}]});click('#translation-recovery-apply');
 await wait(()=>records.values().next().value.translationView.content==='복구된 번역'&&idle());assert.equal(recoveryCalls,1);assert(!records.values().next().value.translationRecovery);assert(!$('.translation-recovery'));
 click('[data-page=archive]');assert($('.app').textContent.includes('카페 외전'));
 click('[data-page=settings]');click('[data-settings-tab=connections]');assert($('.app').textContent.includes('현재 실리태번 연결'));
 assert(document.querySelector('#side-story-wand'));
 c.characterId=1;c.chat=[{name:'동명',mes:'SECOND_CHAT',is_user:false}];events.get('chat')();await openWand();await openCompose();click('#open-references');assert($('.st-current-cards').textContent.includes('b.png'));click('#close-references-done');assert.equal($('#request').value,'');click('[data-page=archive]');assert(!$('.app').textContent.includes('카페 외전'));click('[data-archive-scope=all]');assert($('.app').textContent.includes('카페 외전'));click('[data-archive-scope=current]');assert(!$('.app').textContent.includes('카페 외전'));assert.equal(records.size,1);
 // A slow tokenizer must save an edit to its original chat without reopening it in the new chat.
 c.characterId=0;events.get('chat')();await openWand();await openCompose();click('[data-page=archive]');click('[data-open]');click('[data-sheet=more]');click('#edit');
 $('#edit-source').value='EDITED_ORIGINAL_CHAT';let finishCount;c.getTokenCountAsync=()=>new Promise(resolve=>finishCount=resolve);click('#save-edit');await wait(()=>finishCount);
 c.characterId=1;events.get('chat')();finishCount(7);await wait(()=>records.size===2);
 const edited=[...records.values()].find(r=>r.content==='EDITED_ORIGINAL_CHAT');assert(edited);assert.equal(edited.chatId,[...records.values()][0].chatId);
 await openWand();await openCompose();assert(!$('.app').textContent.includes('EDITED_ORIGINAL_CHAT'));click('[data-page=archive]');assert.equal($('[data-open]'),null);
 // Branch twice from the same story and verify persistence, grouping, navigation and filtering.
 c.getTokenCountAsync=async text=>Math.ceil(text.length/3);c.characterId=0;events.get('chat')();
 await openWand();await openCompose();
 click('[data-page=archive]');click('[data-archive-scope=all]');const original=[...records.values()].find(r=>!r.parentId);
 click('[data-open="'+original.id+'"]');$('#followup').value='스토리 다음';finishGeneration=null;click('#continue');await wait(()=>finishGeneration);finishGeneration('NEXT_STORY');await wait(()=>records.size===3&&idle());
 const story=[...records.values()].find(r=>r.content==='NEXT_STORY');assert(story.seriesId);assert.equal(records.get(original.id).seriesId,story.seriesId);assert($('.read [data-open]'));
 const continued=calls.at(-1).input;assert(!continued.includes('두 사람은 카페에서 만났다.'));assert(continued.includes('Continue with part 2'));assert(!calls.at(-1).history.includes('SECOND_CHAT'),'never substitute unrelated messages for a lost anchor');assert.equal(calls.at(-1).history[0],'[Article 1]\n두 사람은 카페에서 만났다.');assert(continued.endsWith('스토리 다음'));assert.equal(story.instruction,'스토리 다음');assert.equal(story.anchor.sendDate,'');assert.equal(story.canon,'include');
 // Regenerating a continuation re-runs the continuation against the same previous part.
 finishGeneration=null;click('[data-sheet=rewrite]');click('[data-rewrite-mode=fresh]');click('#rewrite');await wait(()=>finishGeneration);const regen=calls.at(-1).input;
 assert(regen.includes('Continue with part 2'));assert(regen.endsWith('스토리 다음'));assert(regen.includes('fresh attempt'));
 finishGeneration('REGEN_STORY\n\n<recap>다시 쓴 요약</recap>');await wait(()=>records.size===4&&idle());
 const regenerated=[...records.values()].find(r=>r.content==='REGEN_STORY');assert.equal(regenerated.recap,'다시 쓴 요약');assert.equal(regenerated.baseAction,'continue');assert.equal(regenerated.parentId,story.id);assert.equal(regenerated.seriesId,story.seriesId);
 click('.read [data-open="'+original.id+'"]');$('#followup').value='HTML 다음';click('[data-sheet=continue-options]');click('[data-continuation-mode=visual]');assert.equal($('#followup').value,'HTML 다음');finishGeneration=null;click('#continue');await wait(()=>finishGeneration);assert(calls.at(-1).input.includes('HTML format'));assert(calls.at(-1).input.endsWith('HTML 다음'));finishGeneration('<!doctype html><html><head><title>HTML branch</title></head><body>HTML_NEXT</body></html>');await wait(()=>records.size===5&&idle());
 const html=[...records.values()].find(r=>r.mode==='visual');assert.equal(html.seriesId,story.seriesId);assert.equal(html.parentId,original.id);assert.equal(story.parentId,original.id);
 click('[data-page=archive]');assert.equal(root.querySelectorAll('.series-entry').length,1);assert.equal(root.querySelectorAll('.entry').length,2);assert.equal(root.querySelectorAll('[data-archive-scope]').length,3);
 click('[data-open="'+html.id+'"]');click('[data-sheet=more]');click('#favorite');await wait(()=>records.get(html.id).favorite&&$('#notice')?.textContent.includes('즐겨찾기에 추가'));click('.nav [data-page=archive]');
 $('#fav-only').checked=true;$('#fav-only').dispatchEvent(new window.Event('change',{bubbles:true}));assert.equal(root.querySelectorAll('.series-entry').length,1);assert.equal(root.querySelectorAll('.series-entry [data-open]').length,1);
 $('#fav-only').checked=false;$('#fav-only').dispatchEvent(new window.Event('change',{bubbles:true}));click('#archive-delete-mode');assert.equal(root.querySelectorAll('[data-archive-select]').length,5);click('#archive-delete-mode');
 click('[data-page=settings]');click('[data-settings-tab=prompts]');click('[data-prompt-tab=story]');
 assert($('[data-aux=enabled]').disabled);click('#instruction-preset-clone');await wait(()=>$('#side-dialog-input'));
 $('#side-dialog-input').value='보조 대화 테스트';click('#side-dialog-confirm');await wait(()=>!$('[data-aux=enabled]').disabled);
 const auxInput=(key,value)=>{const el=$('[data-aux='+key+']');if(key==='enabled')el.checked=value;else el.value=value;el.dispatchEvent(new window.Event('input',{bubbles:true}));};
 auxInput('assistant','What atmosphere?');auxInput('user','A calm scene.');auxInput('enabled',true);assert(!$('#prompt-savebar').hidden);click('#instruction-preset-save');
 await wait(()=>c.extensionSettings.st_sidestory.instructionPresets?.some(p=>p.auxDialogue?.enabled));
 const preset=c.extensionSettings.st_sidestory.instructionPresets.find(p=>p.name==='보조 대화 테스트');assert.deepEqual(preset.auxDialogue,{enabled:true,assistant:'What atmosphere?',user:'A calm scene.'});
 auxInput('user','UNSAVED');click('#prompt-revert');assert.equal($('[data-aux=user]').value,'A calm scene.');
 auxInput('enabled',false);click('#instruction-preset-save');await wait(()=>!c.extensionSettings.st_sidestory.instructionPresets.find(p=>p.id===preset.id).auxDialogue.enabled);
 assert.equal(c.extensionSettings.st_sidestory.instructionPresets.find(p=>p.id===preset.id).auxDialogue.user,'A calm scene.');
 // A QR can run while a different unsent draft is on screen. It must not overwrite that draft.
 window.innerWidth=360;window.innerHeight=740;
 await openCompose();click('[data-mode=story]');
 const type=(selector,value)=>{const t=$(selector);assert(t,selector);t.value=value;t.dispatchEvent(new window.Event('input',{bubbles:true}));};
 type('#request','UNSENT');
 click('[data-sheet=quick]');click('[data-qr=new]');type('#qr-name','Test QR');type('#qr-request','{{char}} and {{user}}');click('[data-qr=save]');
 assert($('.qr-item').textContent.includes('Test QR'));click('[data-qr=edit]');type('#qr-name','Renamed');click('[data-qr=save]');
 assert($('.qr-item').textContent.includes('Renamed'));
 c.name2='Alice';c.name1='Pat';c.chatMetadata.summary='TIME ONE';
 c.eventTypes.CHAT_COMPLETION_PROMPT_READY='ready';
 c.generateQuietPrompt=async()=>{
  const copy=structuredClone(c.chat);await globalThis.sideStoryGenerateInterceptor(copy,0,()=>{},'quiet');
  const rows=copy.map(m=>({role:m.is_user?'user':'assistant',content:m.mes}));
  await events.get('ready')({chat:rows});calls.push(rows.map(m=>m.content).join('\n'));return 'QR OUTPUT';
 };
 const sendAndWait=async selector=>{const n=records.size;click(selector);await wait(()=>records.size===n+1&&idle());return calls.at(-1);};
 const called=await sendAndWait('[data-qr=run]');assert(called.includes('Alice and Pat'));assert(!called.includes('UNSENT'));
 click('[data-sheet=more]');click('[data-sheet=delivery]');assert($('.delivery').textContent.includes('QR OUTPUT'));assert($('.delivery').textContent.includes('Alice and Pat'));click('.sheet-head [data-sheet-close]');
 c.chat.push({name:'A',mes:'FUTURE',send_date:5});c.chatMetadata.summary='TIME TWO';
 const start=await sendAndWait('#continue');assert(start.includes('TIME ONE'));assert(!start.includes('FUTURE'));assert(!start.includes('TIME TWO'));
 const selectCanon=mode=>{click('[data-sheet=references]');click('[data-canon='+mode+']');click('#close-references-done');};
 selectCanon('live');const live=await sendAndWait('#continue');assert(live.includes('TIME TWO'));assert(live.includes('FUTURE'));
 selectCanon('only');const only=await sendAndWait('#continue');assert(!only.includes('TIME TWO'));assert(!only.includes('FUTURE'));assert(only.includes('[Article 3]'));
 selectCanon('start');const back=await sendAndWait('#continue');assert(back.includes('TIME ONE'));assert(!back.includes('TIME TWO'));
 // The active note is used once and never becomes a permanent part of the saved instruction.
 click('[data-sheet=more]');click('[data-sheet=notes]');type('#note-series','SHARED_NOTE');type('#note-branch','BRANCH_NOTE');
 $('#note-series-enabled').checked=true;$('#note-branch-enabled').checked=true;click('[data-note-save]');await wait(()=>!$('.sheet'));
 const noted=await sendAndWait('#continue');assert.equal(noted.split('SHARED_NOTE').length,2);assert(noted.includes('BRANCH_NOTE'));
 assert(![...records.values()].at(-1).settings.notes.includes('SHARED_NOTE'));
 click('[data-sheet=more]');click('[data-sheet=notes]');$('#note-branch-enabled').checked=false;click('[data-note-save]');await wait(()=>!$('.sheet'));
 click('[data-sheet=rewrite]');click('[data-rewrite-mode=fresh]');const replayed=await sendAndWait('#rewrite');assert(replayed.includes('SHARED_NOTE'));assert(!replayed.includes('BRANCH_NOTE'));
 $('#reader').scrollTop=245;$('#reader').dispatchEvent(new window.Event('scroll'));click('[data-page=archive]');
 const resumed=$('[data-resume]').dataset.resume;assert.equal(resumed,[...records.values()].at(-1).id);
 click('[data-resume]');assert.equal($('#reader').scrollTop,245);
 click('[data-sheet=more]');click('[data-unread]');assert.notEqual($('[data-resume]')?.dataset.resume,resumed);
 click('[data-sheet=library-filter]');
 const filter=(key,val)=>{const t=$('[data-library-filter='+key+']');for(const o of t.querySelectorAll('option')){if(o.getAttribute('value')===val)o.setAttribute('selected','');else o.removeAttribute('selected');}t.dispatchEvent(new window.Event('change',{bubbles:true}));};
 filter('read','no');filter('type','series');assert($('.entries [data-open="'+resumed+'"]'));assert(!$('[data-resume]'));
 filter('translated','yes');assert(!$('.entries [data-open="'+resumed+'"]'));
 click('[data-reset-library]');click('.sheet-head [data-sheet-close]');assert($('[data-resume]'));
 await openCompose();assert.equal($('#request').value,'UNSENT');click('.qr-scroll [data-qr=load]');assert.equal($('#request').value,'{{char}} and {{user}}');
 // Batch generation is sequential. Adding RP messages while it runs must not
 // move the cutoff, and one failed request must not prevent later articles.
 click('[data-sheet=batch]');
 type('#batch-text','TASK ONE');click('[data-batch=add]');
 type('#batch-text','TASK TWO');click('[data-batch=add]');
 click('[data-batch=qr]');
 assert($('[data-batch=start]').textContent.includes('3개'));
 const countBefore=records.size,issued=[];let inFlight=0;
 c.generateQuietPrompt=async()=>{
  assert.equal(inFlight++,0);
  try{
   const copy=structuredClone(c.chat);await globalThis.sideStoryGenerateInterceptor(copy,0,()=>{},'quiet');
   const rows=copy.map(m=>({role:m.is_user?'user':'assistant',content:m.mes}));
   await events.get('ready')({chat:rows});issued.push(rows.map(m=>m.content).join('\n'));
   if(issued.length===1){c.chat.push({name:'A',mes:'AFTER BATCH START',send_date:6});c.chatMetadata.summary='TIME THREE';}
   if(issued.length===2)throw Error('mock error');
   return 'BATCH ARTICLE '+issued.length;
  }finally{inFlight--;}
 };
 click('[data-batch=start]');await wait(()=>$('[data-batch=retry]')&&issued.length===3);
 assert.equal(records.size,countBefore+2);assert(issued[0].includes('TASK ONE'));assert(issued[1].includes('TASK TWO'));assert(issued[2].includes('Alice and Pat'));
 for(const prompt of issued){assert(!prompt.includes('BATCH ARTICLE'));assert(!prompt.includes('AFTER BATCH START'));assert(prompt.includes('TIME TWO'));assert(!prompt.includes('TIME THREE'));assert(!prompt.includes('SHARED_NOTE'));}
 for(const row of [...records.values()].slice(-2)){assert.equal(row.seriesId,null);assert.equal(row.parentId,null);assert.equal(row.anchor.sendDate,'5');assert(!row.translationView);}
 click('[data-batch=retry]');click('[data-batch=start]');await wait(()=>issued.length===4&&$('[data-batch=clear]'));
 assert(issued[3].includes('TASK TWO'));assert(issued[3].includes('TIME THREE'));
 click('[data-batch=clear]');click('[data-batch=qr]');click('[data-batch=qr]');
 let release,starts=0;c.generateQuietPrompt=()=>{starts++;return new Promise(r=>release=r);};
 click('[data-batch=start]');await wait(()=>release);click('[data-batch=stop]');await wait(()=>$('[data-batch=retry]'));
 release('should not be saved');await new Promise(r=>setTimeout(r,20));assert.equal(starts,1);assert.equal(records.size,countBefore+3);
 click('.sheet-head [data-sheet-close]');
 click('[data-sheet=quick]');click('[data-qr=edit]');click('[data-qr=delete]');click('#side-dialog-confirm');await wait(()=>!$('.qr-item')&&!$('.qr-scroll'));
 h.cleanup();await new Promise(r=>setTimeout(r,5));assert(saved);assert.equal(document.querySelector('#st-sidestory-root'),null);assert.equal(document.querySelector('#side-story-wand'),null);
});


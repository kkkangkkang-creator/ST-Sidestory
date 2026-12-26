import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML,DOMParser} from '../test-runtime/linkedom.mjs';
import {createSTHost} from '../src/st-host.js';

test('a long series folds old summaries into a cached synopsis; summaries can be edited and rebuilt',async()=>{
 const {window,document}=parseHTML('<html><body><div id="extensionsMenu"></div></body></html>');
 window.innerWidth=400;window.innerHeight=800;window.matchMedia=()=>({matches:false});
 const cache=new Map(),storage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 Object.assign(globalThis,{window,document,DOMParser,sessionStorage:storage,localStorage:storage});
 const records=new Map();
 const db={close(){},transaction(){let count=0;const tx={};function req(fn){count++;const r={};setTimeout(()=>{r.result=fn();r.onsuccess?.();count--;setTimeout(()=>{if(!count)tx.oncomplete?.();},0);},0);return r;}tx.objectStore=()=>({getAll:()=>req(()=>[...records.values()]),put:v=>req(()=>records.set(v.id,structuredClone(v))),delete:id=>req(()=>records.delete(id))});return tx;}};
 globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result=db;r.onsuccess?.();},0);return r;}};
 const events=new Map(),raw=[];let finishGeneration,n=0;
 const recap=k=>`Recap ${k}: `+'the harbour plot thickens as letters arrive and old debts surface again. '.repeat(4);
 const c={chatId:'current',characterId:0,groupId:null,characters:[{avatar:'a.png',name:'A',data:{name:'A',description:''}}],chat:[{name:'A',mes:'HELLO',is_user:false}],chatMetadata:{},powerUserSettings:{personas:{'u.png':'U'},persona_descriptions:{}},name1:'U',mainApi:'openai',
  extensionSettings:{st_sidestory:{mode:'story',recapTokens:350,digestTokens:150}},saveSettingsDebounced(){},
  generateQuietPrompt:async()=>{
   const rows=structuredClone(c.chat);await globalThis.sideStoryGenerateInterceptor(rows,0,()=>{},'quiet');
   // Simulate a full context, with only the last part and request retained.
   await events.get('ready')({chat:rows.slice(-2).map(m=>({role:m.is_user?'user':'assistant',content:m.mes}))});
   return new Promise(resolve=>finishGeneration=resolve);
  },getTokenCountAsync:async t=>Math.ceil(t.length/3),getTokenizerModel:()=>'m',eventTypes:{CHAT_COMPLETION_PROMPT_READY:'ready',CHAT_CHANGED:'chat',WORLDINFO_ENTRIES_LOADED:'lore'},eventSource:{on(k,f){events.set(k,f);},removeListener(k){events.delete(k);}},
  generateRaw:async p=>{raw.push(p.prompt[1].content);return /two to four plain sentences/.test(p.prompt[0].content)?'REGENERATED RECAP':`SYNOPSIS v${raw.length}`;}};
 c.extensionSettings.st_sidestory.summaryConnectionId='summarizer';
 c.extensionSettings.connectionManager={profiles:[{id:'summarizer'}]};
 c.ConnectionManagerRequestService={isProfileSupported:()=>true,sendRequest:(_,prompt)=>c.generateRaw({prompt})};
 globalThis.SillyTavern={getContext:()=>c};
 const h=createSTHost({context:()=>c,world:{world_names:[],selected_world_info:[],loadWorldInfo:async()=>({entries:{}})}});
 const code=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8').split('await (async function(stHost){\n')[1].split('\n})(hostAdapter);')[0];
 await new Function('stHost','return (async()=>{'+code+'})()')(h);
 const root=document.querySelector('#st-sidestory-root').shadowRoot,$=s=>root.querySelector(s);
 const click=selector=>{assert($(selector),'missing '+selector);$(selector).dispatchEvent(new window.Event('click',{bubbles:true}));};
 const wait=async fn=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error('timeout: '+($('#notice')?.textContent||''));};
 const idle=()=>!$('.busy-pill:not(.ready)')&&!$('#stop-reader')&&!$('#stop');
 const reply=()=>{n++;finishGeneration(`Part ${n} text.\n\n<recap>${recap(n)}</recap>`);};
 const more=async()=>{finishGeneration=null;$('#followup').value='next';click('#continue');await wait(()=>finishGeneration);reply();await wait(()=>records.size===n&&idle());};
 document.querySelector('#side-story-wand').dispatchEvent(new window.Event('click',{bubbles:true}));await wait(()=>$('.nav-new'));
 click('.nav-new');await wait(()=>$('#generate')&&!$('#generate').disabled);$('#request').value='start';$('#request').dispatchEvent(new window.Event('input',{bubbles:true}));
 click('#generate');await wait(()=>finishGeneration);reply();await wait(()=>records.size===1&&idle());
 const first=[...records.values()][0];
 await more();await more();assert.equal(raw.length,0,'short series: no synopsis call');
 await more();await more();await more();
 // Five earlier summaries (~1,600 chars) outgrow the 1,000-char budget: the oldest fold into a synopsis.
 assert.equal(raw.length,1);assert(raw[0].includes('Part 1: Recap 1')&&!raw[0].includes('<synopsis_so_far>'));
 const digest=records.get(first.id).seriesDigest;assert.equal(digest.text,'SYNOPSIS v1');assert(digest.covers.length>=1&&digest.covers[0]===first.id);
 const covered=digest.covers.length;
 await more();
 // One more part pushed out: only the new summaries are folded in, starting from the saved synopsis.
 assert.equal(raw.length,2);assert(raw[1].startsWith('<synopsis_so_far>\nSYNOPSIS v1'));assert(!raw[1].includes('Part 1: '));assert(records.get(first.id).seriesDigest.covers.length>covered);
 // The synopsis can be read and edited from the series sheet.
 click('[data-sheet=more]');click('[data-sheet=series]');assert($('#digest-text'));$('#digest-text').value='EDITED SYNOPSIS';click('#digest-save');await wait(()=>records.get(first.id).seriesDigest.text==='EDITED SYNOPSIS');
 click('[data-sheet-close=x]');
 // Per-article hidden summary: edit, then rebuild through the summary connection.
 click('[data-sheet=more]');click('[data-sheet=recap-edit]');assert.match($('#recap-text').value,/^Recap 7/);
 $('#recap-text').value='MY OWN RECAP';$('#recap-text').dispatchEvent(new window.Event('input',{bubbles:true}));click('#recap-save');
 const last=[...records.values()].sort((a,b)=>b.createdAt-a.createdAt)[0];await wait(()=>records.get(last.id).recap==='MY OWN RECAP'&&$('#notice')?.textContent.includes('요약을 저장'));
 click('[data-sheet=more]');click('[data-sheet=recap-edit]');click('#recap-regen');await wait(()=>$('#recap-text')?.value==='REGENERATED RECAP');
 assert(raw.at(-1).includes('Part 7 text.'));assert.equal(records.get(last.id).recap,'MY OWN RECAP','not saved until confirmed');
 click('#recap-save');await wait(()=>records.get(last.id).recap==='REGENERATED RECAP');
 h.cleanup();await new Promise(r=>setTimeout(r,5));
});

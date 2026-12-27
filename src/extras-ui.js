let requestCache=[];
const REQUEST_CACHE_KEY='st-sidestory-requests-v1';
try{const cached=JSON.parse(sessionStorage.getItem(REQUEST_CACHE_KEY)||'[]');if(Array.isArray(cached))requestCache=cached.slice(-5);}catch{}
function cacheSave(){try{sessionStorage.setItem(REQUEST_CACHE_KEY,JSON.stringify(requestCache));}catch{try{sessionStorage.removeItem(REQUEST_CACHE_KEY);}catch{}}}
function cacheRequest(payload,kind){const item={id:H.uuid(),time:new Date().toISOString(),chatId,kind,useSillyTavernContext:payload.useSillyTavernContext===true,status:'전송 중',lore:payload.lore?.map(b=>({name:b.name,entries:b.entries.map(e=>e.name)})),messages:structuredClone(payload.messages)};requestCache.push(item);while(requestCache.length>5||(requestCache.length>1&&JSON.stringify(requestCache).length>2000000))requestCache.shift();cacheSave();return item;}
async function importLinked(){if(!chatId||chatId!==activeChat())throw new Error('현재 채팅에서 다시 열어 주세요.');const chat=await get('/chats/'+encodeURIComponent(chatId));s.loreIds=H.parseArray(chat.metadata?.activeLorebookIds);s.loreEntries={};persist();render();loadLoreEntries({force:true});}
function viewerControls(visual=false){const input=(key,label,min,max,step=1)=>field(label,`<input type="number" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}">`);const fonts=[['original','원본'],['pretendard','프리텐다드'],['system','시스템'],['sans','고딕'],['serif','명조'],['mono','고정폭']];return `${visual?`<label class="check"><input type="checkbox" data-setting="visualScripts" ${s.visualScripts?'checked':''}>격리된 HTML 상호작용 실행 (JS)</label><p class="hint">끄면 정적 화면만 표시해요. JS 화면의 번역 전환은 처음부터 다시 열려요. PNG 저장은 현재 화면 상태를 캡처해요.</p><label class="check"><input type="checkbox" data-setting="visualOverride" ${s.visualOverride?'checked':''}>HTML 읽기 설정 덮어쓰기</label>`:''}<div class="viewer-controls">${input(visual?'visualSize':'viewerSize','크기',10,28)}${field('글꼴',select(visual?'visualFont':'viewerFont',fonts))}${visual?'':input('viewerWidth','장평 (%)',75,125)}${input(visual?'visualSpacing':'viewerSpacing','자간 (px)',-2,6,.1)}${input(visual?'visualLine':'viewerLine','행높이',1,3,.05)}</div>${visual?'<p class="hint">기본은 HTML 원본 스타일을 유지해요. 덮어쓰기를 켜야 위 설정이 적용돼요.</p>':''}`;}
function translationLinkSettings(){
 const ready=typeof globalThis.stLlmTranslationGuide==='function';
 const filtering=typeof globalThis.stFilteringForTranslation==='function';
 const choices=[['linkCharacter','캐릭터 지침'],['linkChat','채팅 지침'],['linkVoices','말투 카드 · 상대별 예외'],['linkCommon','공통 용어집'],['linkLocal','캐릭터 용어집'],['linkFilter','ST-Filtering']];
 const status=ready?'LLM Translator · 개인화 연결됨':'개인화 번역기 1.9.0 이상을 켜 줘.';
 const fields=choices.map(([key,label])=>`<label class="check"><input type="checkbox" data-setting="${key}" ${s[key]?'checked':''}>${label}</label>`).join('');
 return `<div class="story-link">
  ${switchRow('linkTranslator','개인화 번역기 연동',s.linkTranslator?status:'외전 전용 설정만 사용해.')}
  ${s.linkTranslator?`<details><summary>연동 항목 <span data-link-count>${choices.filter(([key])=>s[key]).length} / 6</span></summary>
   <div class="story-link-options">${fields}</div>
   <p class="hint">원래 설정에서 켜 둔 항목만 번역용 API로 보내. 내용이 겹치면 외전 전용 규칙을 우선해.${filtering?'':' 필터링은 ST-Filtering 1.3.0 이상이 필요해.'}</p>
  </details>`:''}
 </div>`;
}
function translationSettings(){const builtin=s.activeTranslationPresetId===C.BUILTIN_TRANSLATION_ID;return `${field('번역할 언어',`<input data-setting="translationLanguage" value="${E(s.translationLanguage)}" placeholder="한국어, English…">`)}${field('번역용 API 연결',select('translationConnectionId',[['','생성용 연결과 동일'],...connections.map(c=>[c.id,c.name+' · '+(c.model||c.provider)])]))}${translationLinkSettings()}${translationFlowFields()}${field('번역 최대 출력 · 토큰',`<input type="number" data-setting="translationMaxTokens" min="512" max="200000" value="${s.translationMaxTokens}">`)}<p class="hint">약 3,000토큰씩 문단 끝에서 나눠. 긴 문단은 문장 끝을 우선하고, 한도가 작으면 더 잘게 나눠. HTML은 글자만 번역하고 태그 · 스타일 · 코드는 그대로 둬요.</p><span class="label">번역 지침</span><div class="group picker"><label class="picker-main"><small>쓰는 프리셋</small><select id="translation-preset-select" aria-label="번역 프리셋"><option value="${C.BUILTIN_TRANSLATION_ID}" ${builtin?'selected':''}>기본 · 내장</option>${s.translationPresets.map(p=>opt(p.id,p.name,s.activeTranslationPresetId)).join('')}</select></label><button class="icon-btn" data-sheet="translation-menu" aria-label="복제 · 이름 · 지우기" title="복제 · 이름 · 지우기">${smallIcon('more')}</button></div>${builtin?`<div class="notice-box"><span>내장 지침은 잠겨 있어요. 복제하면 이름 표기 · 말투 같은 걸 고칠 수 있어요.</span><button id="translation-preset-clone" class="btn small primary">복제</button></div>`:''}<textarea id="translation-prompt-editor" class="editor-area short" spellcheck="false" ${builtin?'readonly':''} aria-label="번역 지침">${E(builtin?SideExtras.TRANSLATE:translationPresetText())}</textarea>${builtin?'':`<div class="inline-save"><p id="translation-preset-status" class="hint grow">${translationPresetDirty()?'저장하지 않은 변경 사항이 있어요.':'저장된 지침을 쓰고 있어요.'}</p><button id="translation-preset-cancel" class="btn small quiet">되돌리기</button><button id="translation-preset-save" class="btn small primary">저장</button></div>`}<p class="hint">구간 번호와 출력 형식은 원래 구조를 지키도록 자동으로 붙여.</p>`;}
function usageLabel(r){const input=Number(r.inputTokens),output=Number(r.outputTokens),label=r.tokenizer?.label||'이전 기록 · 글자 수 추정';return `${Number.isFinite(input)?'입력 '+input.toLocaleString()+' · ':''}출력 ${(Number.isFinite(output)?output:SideExtras.tokens(r.content)).toLocaleString()} 토큰 · ${label}`;}
async function sendGeneration(payload,options,kind,onText=()=>{},counter=stHost.tokenCounter(payload.connectionId)){
 const own=payload.abortSignal||controller.signal;delete payload.abortSignal;
 const count=await counter.messages(payload.messages);if(own.aborted)throw new DOMException("중단됨","AbortError");if(!payload.useSillyTavernContext&&count>options.inputMaxTokens)throw new Error(kind.startsWith('번역')?`번역 입력 약 ${count.toLocaleString()} 추정 토큰이 최대 ${options.inputMaxTokens.toLocaleString()} 토큰을 넘었어요. 입력 한도를 높여 주세요.`:`과거 대화를 자동으로 제외한 뒤에도 전체 입력 약 ${count.toLocaleString()} 추정 토큰이 최대 ${options.inputMaxTokens.toLocaleString()} 토큰을 넘었어요. 고정 자료나 입력 한도를 확인해 주세요.`);
 if(payload.messages.some(m=>m.content.length>490000))throw new Error('단일 메시지가 서버 전송 한도를 넘었어요. 자료를 나눠 주세요.');
 const entry=cacheRequest(payload,kind);entry.recordId=payload.recordId;
 entry.loreAudit=payload.loreAudit;
 entry.connectionName=connections.find(c=>c.id===payload.connectionId)?.name||'';
 if(!payload.nested&&options.streaming&&stHost.streamingSupported?.()){payload.stream=true;payload.onStream=t=>{entry.diagnostics.receivedCharacters=t.length;onText(t);};}
 entry.diagnostics={tokenizer:counter.info(),inputTokens:count,requestedMaxTokens:payload.parameters?.maxTokens,reasoningEffort:payload.parameters?.reasoningEffort??null,connectionId:payload.connectionId,model:connections.find(c=>c.id===payload.connectionId)?.model||'',responseComplete:false};
 payload.onPromptReady=info=>{if(info?.messages)entry.finalPrompt=info.messages;if(info?.books){entry.autoLore=true;entry.lore=info.books;}if(info?.history)entry.historyReport=info.history;if(info?.meta)entry.connectionMeta=info.meta;if(info?.extensions)entry.extensionReport=info.extensions;entry.sources=info?.sources;payload.onHistory?.(info?.history||null,info?.memories);cacheSave();};
 try{const text=await stHost.generate(payload,own);onText(text);
 if(payload.recordId){
  entry.output=text;
  try{
   // One count for the whole prompt instead of a tokenizer round trip per message.
   if(entry.finalPrompt)entry.diagnostics.finalTokens=await counter.text(entry.finalPrompt.map(reportText).join('\n'))+8*entry.finalPrompt.length+3;
   entry.diagnostics.outputTokens=await counter.text(text);
   entry.diagnostics.tokenizer=counter.info();
  }catch{ /* Keep the received result even if the diagnostic count failed. */ }
 }
 entry.diagnostics.responseComplete=true;entry.diagnostics.receivedCharacters=text.length;entry.responseShape={chars:text.length,tags:SideExtras.structureTags(text),recap:/<recap>/i.test(text),startsWithTag:(text.trim().match(/^<([a-zA-Z_][\w-]*)/)||[])[1]||''};entry.status='완료';entry.diagnostics.htmlClosed=/<\/body\s*>\s*<\/html\s*>\s*$/i.test(text.trim().replace(/\s*```$/,''));cacheSave();return text;}catch(e){entry.status=e.name==='AbortError'?'중단':'실패';entry.error=e.message;cacheSave();throw e;}
}
/* ---------- translation progress per chunk */
let trJob=null,snapshot=null,trTimer=null;
/** Re-renders now and keeps a one-second clock running while a translation job is visible. */
function trTick(start){if(start===false){if(trTimer){clearInterval(trTimer);trTimer=null;}return;}if(start&&!trTimer)trTimer=setInterval(()=>{if(!alive||!trJob){clearInterval(trTimer);trTimer=null;return;}if(current?.id===trJob.recordId)render();},1000);if(alive)render();}
function retryChunk(i){const job=trJob?.chunks?.[i];if(!job||job.status!=='running'||!job.controller||!trJob.retryable)return;job.retry=true;job.controller.abort();}
function trProgressView(){
 if(!trJob||current?.id!==trJob.recordId||trJob.chunks.length<2)return '';
 const now=Date.now(),took=trJob.chunks.filter(c=>c.status==='done').map(c=>c.endedAt-c.startedAt),slowest=took.length?Math.max(...took):0,othersDone=trJob.chunks.filter(c=>c.status!=='running').length===trJob.chunks.length-1;
 const time=ms=>{const sec=Math.max(0,Math.round(ms/1000));return sec>=60?`${Math.floor(sec/60)}분 ${sec%60}초`:`${sec}초`;};
 const rows=trJob.chunks.map((c,i)=>{const running=c.status==='running',slow=running&&othersDone&&slowest>0&&now-c.startedAt>Math.max(30000,slowest*2);
  const label=c.status==='done'?`완료 · ${time(c.endedAt-c.startedAt)}`:running?`번역 중 · ${time(now-c.startedAt)}${slow?' · 오래 걸려요':''}`:c.status==='failed'?'실패':'대기';
  return `<li class="tr-chunk ${c.status}${slow?' slow':''}"><span class="tr-dot" aria-hidden="true"></span><span class="grow">${i+1}구간 · ${label}</span>${running&&trJob.retryable?`<button class="text-btn" data-tr-retry="${i}">다시 보내기</button>`:''}</li>`;}).join('');
 return `<div class="tr-progress"><p class="hint">구간별 번역 · 오래 걸리는 구간만 다시 보낼 수 있어요${trJob.retryable?'':' (한 구간씩 보낼 때는 전체 중단만 돼요)'}</p><ol>${rows}</ol></div>`;}
async function translateCurrent(resume=false){
 if(busy||!current)return;if(!chatId||chatId!==activeChat()||current.chatId!==chatId)throw new Error('현재 채팅의 아티클만 번역할 수 있어요.');const target=chatId,original=current,viewIdAtStart=current.id,viewEpochAtStart=viewEpoch,options=C.settings(resume?current.translationRecovery?.options:s),language=options.translationLanguage.trim();if(!language)throw new Error('설정에서 번역할 언어를 입력해 주세요.');
 const plan=SideExtras.translationPlan(original.content,original.mode);if(!plan.items.length)throw new Error('번역할 텍스트가 없어요.');
 // Read one immutable guide before any awaits. Never look up another
 // chat's settings halfway through a parallel job or a retry.
 const guide=s.linkTranslator&&typeof globalThis.stLlmTranslationGuide==='function'
  ?globalThis.stLlmTranslationGuide({character:s.linkCharacter,chat:s.linkChat,voices:s.linkVoices,common:s.linkCommon,local:s.linkLocal}):null;
 const rules=rulesFor(ownerOf(original.chatId));
 const prompts=new WeakMap();
 const instructionFor=items=>{
  if(prompts.has(items))return prompts.get(items);
  const personal=guide?.(items.map(x=>x.text).join('\n\n'))||'';
  const prompt=[C.translationPrompt(options,SideExtras.TRANSLATE),personal,
   rules&&personal?'For conflicting terminology or dialogue preferences, the following story-specific rules take precedence.':'',
   rules?'Story-specific rules from the user. Follow them; write names and terms exactly as listed here:\n'+rules:'',options.translationFlow==='smooth'?'If <previous_translation> is given, it is the end of your translation of the text right before these segments: keep names, speech levels and voice consistent with it, and do not translate, repeat or continue it.':'',original.mode!=='visual'?'Preserve existing Markdown formatting and HTML tags/styles in the source text. Do not translate tag names or attributes.':'',SideExtras.TRANSLATE_LINES,'Translate to: '+language].filter(Boolean).join('\n');
  prompts.set(items,prompt);
  return prompt;
 };
 const recovery=resume?structuredClone(original.translationRecovery):{source:original.content,options:C.recordSettings(options),chunks:null,responses:[],edits:{},failed:0,error:''};
 if(!recovery||recovery.source!==original.content)throw new Error('원문이 달라져 이전 번역을 복구할 수 없어요.');
 const translated=new Map();let input=0,output=0,chunks=recovery.chunks||[];
 const omitted=new Set(recovery.omitted||[]);
 let sourceItems=plan.items;
 if(!chunks.length&&guide&&s.linkFilter&&typeof globalThis.stFilteringForTranslation==='function'){
  sourceItems=[];
  for(const item of plan.items){
   const text=globalThis.stFilteringForTranslation(item.text);
   if(typeof text!=='string')throw new Error('번역 필터 결과를 확인해 줘.');
   if(!text.trim()){omitted.add(item.id);continue;}
   sourceItems.push({...item,text});
  }
  if(!sourceItems.length){say('필터 적용 후 번역할 내용이 없어.');return;}
  recovery.omitted=[...omitted];
 }
 busy=true;busyTask='translation';editing=false;page='create';mobilePane='result';controller=new AbortController();const signal=controller.signal;runId='';render();
 try{let cid=options.translationConnectionId||options.connectionId||original.settings?.connectionId;if(!cid&&original.chatId)cid=(await get('/chats/'+encodeURIComponent(original.chatId),controller.signal)).connectionId;cid=cid||connections.find(c=>H.truth(c.isDefault))?.id;if(!cid)throw new Error('번역에 사용할 AI 연결을 선택해 주세요.');const counter=stHost.tokenCounter(cid);
 const profile=cid!=='st-current'||(options.streaming&&stHost.streamingSupported?.()),smooth=options.translationFlow==='smooth',width=!smooth&&profile?Math.max(1,Math.min(4,Number(options.translationParallel)||3)):1;
 if(!chunks.length){
  const budgetFor=async items=>Math.floor(Math.min(options.inputMaxTokens-await counter.text(instructionFor(items))-256,options.translationMaxTokens-256)/2);
  const budget=await budgetFor([]);
  chunks=await SideExtras.batches(sourceItems,{counter,budget,budgetFor:guide?budgetFor:null,signal,source:original.content});
  checkTask(target,signal);
  recovery.chunks=chunks;
 }
 const concurrent=Math.min(width,chunks.length);
 const ask=async(items,label,context='',abortSignal)=>{
  const body=SideExtras.markedSource(items);
  const messages=[{role:'system',content:instructionFor(items)},{role:'user',content:body}];
  // A previous translation is optional. Keep the entire source even with
  // a small input limit or an unusually token-dense previous response.
  while(context){
   const candidate=`<previous_translation>\n${context}\n</previous_translation>\n\n`+body;
   if(candidate.length<=490000&&await counter.messages([messages[0],{role:'user',content:candidate}])<=options.inputMaxTokens){
    messages[1].content=candidate;break;
   }
   context=context.length>128?Array.from(context).slice(Math.ceil(context.length/2)).join(''):'';
  }
  input+=await counter.messages(messages);
  for(let attempt=0;;attempt++){runId=H.uuid();try{const text=await sendGeneration({connectionId:cid,messages,parameters:{maxTokens:options.translationMaxTokens},streaming:false,runId,abortSignal},options,label,()=>{},counter);output+=await counter.text(text);return text;}
  catch(e){if(e.partialText&&e.name!=='AbortError'&&/⟦/.test(e.partialText)){output+=await counter.text(e.partialText);return e.partialText;}if(attempt||e.name==='AbortError'||!/429|rate.?limit|too many|quota|overload|50[234]|ECONNRESET|hang up|fetch failed|network|끊겼어요|멈췄어요/i.test(String(e.message)))throw e;await new Promise(r=>setTimeout(r,4000));}}};
 const keep=()=>save({...records.find(r=>r.id===original.id)||original,translationRecovery:recovery});
 const done=new Array(chunks.length);let finished=0;
 const retryable=concurrent>1;
 trJob={recordId:original.id,retryable,chunks:chunks.map(()=>({status:'waiting',startedAt:0,endedAt:0,controller:null,retry:false}))};trTick(true);
 snapshot=()=>{if(!done.some(Boolean))return null;const map=assemble();try{return {content:plan.finish(new Map(plan.items.map(x=>[x.id,map.get(x.id)??x.text]))),missing:chunks.map((_,i)=>i).filter(i=>!done[i])};}catch{return null;}};
 const assemble=()=>{const map=new Map([...omitted].map(id=>[id,'']));chunks.forEach((chunk,i)=>{if(done[i])for(const item of chunk){const id=item.sourceId??item.id;map.set(id,(map.get(id)||'')+done[i].get(item.id));}});return map;};
 const tail=i=>{const prev=done[i-1];if(!prev)return '';let out='';for(const item of [...chunks[i-1]].reverse()){const t=String(prev.get(item.id)||'').trim();if(!t)continue;out=t+(out?'\n\n'+out:'');if(out.length>1200)break;}return out.slice(-1500);};
 const preview=()=>{if(finished>=chunks.length)return;try{const map=assemble();translationPreview={id:original.id,content:plan.finish(new Map(plan.items.map(x=>[x.id,map.get(x.id)??x.text])))};if(current?.id===original.id)translationShown=true;if(alive)render();}catch{translationPreview=null;}};
 const progress=()=>say(`번역 중 · ${finished}/${chunks.length}${concurrent>1?` · 최대 ${concurrent}개씩 동시에`:''}${chunks.length>1?' · 받은 부분부터 번역으로 보여 줘요.':''}`);
 const runChunk=async i=>{
  if(controller.signal.aborted)throw new DOMException('중단됨','AbortError');
  const label='번역 '+(i+1)+'/'+chunks.length;
  const job=trJob.chunks[i];job.status='running';job.startedAt=Date.now();trTick();
  let result=recovery.edits[i]??recovery.responses[i];
  // "다시 보내기" aborts only this chunk's request; it is then sent again while the other chunks carry on.
  while(result===undefined){const cc=new AbortController(),link=()=>cc.abort();controller.signal.addEventListener('abort',link,{once:true});job.controller=cc;
   try{result=await ask(chunks[i],label,smooth?tail(i):'',cc.signal);recovery.responses[i]=result;}
   catch(e){if(e.name==='AbortError'&&job.retry&&!controller.signal.aborted){job.retry=false;job.startedAt=Date.now();trTick();continue;}throw e;}
   finally{controller.signal.removeEventListener('abort',link);job.controller=null;}}
  await keep();
  let read=SideExtras.readTranslation(result,chunks[i]);
  // A reply cut off by the output limit loses its tail: ask again for the missing segments and the last, possibly cut, one.
  for(let retry=0;read.missing.length&&retry<2;retry++){const want=new Set(read.missing.map(String));if(read.last!=null)want.add(String(read.last));const items=chunks[i].filter(x=>want.has(String(x.id)));const extra=await ask(items,`${label} · 빠진 ${items.length}개`);const slot=recovery.edits[i]!==undefined?recovery.edits:recovery.responses;result=slot[i]=result+'\n\n'+extra;await keep();read=SideExtras.readTranslation(result,chunks[i]);}
  if(read.missing.length)throw new Error(`${chunks.length>1?`${i+1}번째 구간에서 `:''}번역 항목 ${read.missing.length}개를 받지 못했어요. 받은 응답은 번역 복구에서 확인해 주세요.`);
  done[i]=read.map;finished++;job.status='done';job.endedAt=Date.now();recovery.completed=[...new Set([...(recovery.completed||[]),i])];trTick();progress();preview();
 };
 progress();
 if(concurrent===1){for(let i=0;i<chunks.length;i++){recovery.failed=i;try{await runChunk(i);}catch(e){trJob.chunks[i].status='failed';throw e;}}}
 else{let next=0,firstError=null;const failedAt=[];const worker=async()=>{while(next<chunks.length&&!controller.signal.aborted){const i=next++;try{await runChunk(i);}catch(e){trJob.chunks[i].status='failed';trTick();failedAt.push(i);if(!firstError||e.name==='AbortError')firstError=e;}}};
  await Promise.all(Array.from({length:concurrent},worker));if(firstError){recovery.failed=Math.min(...failedAt);throw firstError;}}
 for(const [id,text] of assemble())translated.set(id,text);
 checkTask(target,signal);translationPreview=null;const content=plan.finish(translated);if(original.mode==='visual')C.visual(content);const record={...records.find(r=>r.id===original.id)||original,translationRecovery:undefined,translationView:{content,language,batches:chunks.length,inputTokens:input,outputTokens:output,tokenizer:counter.info(),createdAt:Date.now()}};await save(record);if(showCompletedResult(record,true,target,signal))say('번역 완료 · 번역 화면으로 이동했어요.');
 }catch(e){
  if(!recovery.chunks?.length){
   if(e.name!=='AbortError')say(e.message,true);
   return;
  }
  recovery.error=e.message;const entry=requestCache.at(-1);if(entry?.chatId===target&&entry.kind?.startsWith('번역')&&entry.diagnostics?.responseComplete){entry.status='번역 적용 실패';entry.error=e.message;cacheSave();}const base=records.find(r=>r.id===original.id)||original,part=snapshot?.(),failedRecord={...base,translationRecovery:recovery,...(part&&(!base.translationView||base.translationView.partial)?{translationView:{content:part.content,language,partial:{missing:part.missing,total:chunks.length},createdAt:Date.now()}}:{})};try{await save(failedRecord);}catch(storageError){say('번역 복구 저장 실패: '+storageError.message,true);}if(viewEpoch===viewEpochAtStart&&current?.id===viewIdAtStart){current=failedRecord;if(failedRecord.translationView?.partial)translationShown=true;}const left=part?part.missing.length:chunks.length;say(e.name==='AbortError'?`번역을 중단했어요.${part?` 끝난 구간은 남겨 두었어요 · ${left}구간 남음`:''}`:`${e.message}${part?` · 끝난 구간은 남겨 두었어요`:''}`,true);}finally{snapshot=null;trJob=null;trTick(false);if(translationPreview){translationPreview=null;if(!current?.translationView)translationShown=false;}busy=false;busyTask='';controller=null;runId='';if(alive)render();}
}


function translationRecoveryPanel(){
 const r=current?.translationRecovery;if(!r||trJob?.recordId===current.id)return '';const i=r.failed||0,raw=r.responses[i]||'',draft=r.edits?.[i]??raw,total=r.chunks?.length||0,left=Array.isArray(r.completed)?Math.max(0,total-r.completed.length):null;
 const banner=`<div class="tr-banner"><div class="grow"><b>번역이 끝나지 않았어요</b><small>${left!=null&&total>1?`${total}구간 중 ${left}구간이 아직 번역되지 않았어요. `:''}${current.translationView?.partial?'끝난 구간은 번역으로, 나머지는 원문으로 보여요.':'끝난 구간은 저장해 두었어요.'}</small></div><button id="tr-resume" class="btn small primary" ${busy?'disabled':''}>남은 구간 번역</button></div>`;
 return banner+`<details class="translation-recovery"><summary>자세히 · 받은 응답 직접 고치기 (${i+1}/${total||1}구간)</summary><p class="hint">${E(r.error||'수신한 응답을 보관했어요.')}</p><p class="hint">각 구간은 ⟦번호⟧ 줄로 시작해요. 아래 수정본을 고친 뒤 적용하세요. 이미 받은 구간은 다시 요청하지 않고, 아직 받지 못한 구간만 이어서 번역해요.</p><button id="translation-response-download">받은 응답 원본 저장</button><label class="field"><span>응답 수정본</span><textarea id="translation-recovery-text" rows="8" spellcheck="false">${E(draft)}</textarea></label><div class="row"><button id="translation-recovery-save" ${busy?'disabled':''}>수정본 보관</button><button id="translation-recovery-apply" ${busy?'disabled':''}>수정본 적용 · 계속</button></div></details>`;
}
async function keepTranslationRecovery(){if(busy||!current?.translationRecovery)return false;const r=structuredClone(current.translationRecovery);r.edits[r.failed]=$('translation-recovery-text')?.value??r.edits[r.failed]??r.responses[r.failed]??'';if(!r.responses[r.failed]&&!r.edits[r.failed])delete r.edits[r.failed];const next={...current,translationRecovery:r};await save(next);if(current?.id===next.id)current=next;return true;}
/** Fast: chunks go out together when the translation uses a connection profile. Smooth: one after another, each told how the previous one ended. */
function translationFlowFields(){const cid=s.translationConnectionId||s.connectionId||'st-current',profile=cid!=='st-current'||(s.streaming&&stHost.streamingSupported?.()),smooth=s.translationFlow==='smooth';
 return `${field('번역 방식',`<div class="seg"><button data-translation-flow="fast" aria-pressed="${!smooth}">빠르게</button><button data-translation-flow="smooth" aria-pressed="${smooth}">매끄럽게</button></div>`)}${smooth?'':field('동시에 보낼 구간',`<select data-setting="translationParallel" aria-label="동시에 보낼 구간">${[1,2,3,4].map(n=>`<option value="${n}" ${Number(s.translationParallel)===n?'selected':''}>${n}개${n===1?' (한 구간씩)':''}</option>`).join('')}</select>`)}<p class="hint">${smooth?'구간을 차례로 보내고, 앞 구간 번역의 끝부분을 함께 보내 말투와 문체가 이어지게 해요. 대신 가장 오래 걸려요.':profile?'짧은 글은 한 번에 보내. 설정한 개수는 긴 글을 나눴을 때 동시에 보내는 최대 요청 수야.':'번역용 연결이 ‘현재 실리태번 연결’이면 한 구간씩 보내요. 동시에 보내려면 설정 → 생성의 ‘스트리밍으로 받기’를 켜거나, 위의 번역용 API 연결에서 연결 프로필을 따로 골라 주세요.'}</p>`;}

async function collectLore(options,chat,signal){
 const metadata=H.parseObject(chat.metadata),overrides=H.parseObject(metadata.entryStateOverrides);
 const excluded=new Set(metadata.remoteExcluded||[]);
 const always=options.loreKeywordScan===false;
 const scan=typeof options.loreScan==='string'?options.loreScan:'';
 const books=await Promise.all(options.loreIds.map(async lid=>{
  const selected=options.loreEntries[lid],name=lorebooks.find(l=>l.id===lid)?.name||lid;
  if(excluded.has(lid))return {audit:{name,remoteOff:true,reasons:[]}};
  const rows=await get('/lorebooks/'+encodeURIComponent(lid)+'/entries',signal);
  const candidates=rows.filter(e=>selected?selected.includes(e.id):(overrides[e.id]?.enabled??H.truth(e.enabled)));
  const entries=[],reasons=[];
  let remoteSkipped=0;
  for(const e of candidates){
   if(e.remoteOff){remoteSkipped++;continue;}
   const match=always?{kind:'always'}:C.loreMatch(e,scan);
   if(!match)continue;
   const title=e.comment||e.name||'';
   entries.push({name:title,content:e.content});
   reasons.push({name:title,...match});
  }
  return {book:{name,entries},audit:{name,selected:candidates.length,reasons,remoteSkipped}};
 }));
 // Audit data stays out of both the prompt and saved generation settings.
 options.loreAudit={always,books:books.map(b=>b.audit)};
 return books.map(b=>b.book).filter(Boolean);
}
/* Generation orchestration shared by every work mode. */
function checkTask(target,signal){
 if(!alive||signal?.aborted||target!==activeChat())throw new DOMException('중단됨','AbortError');
}
let readyRecordId=null,liveTimer=null;
/** Streamed text so far, shown in the writing box (throttled). */
function showLive(text){if(!pending)return;pending.live=text;if(liveTimer)return;liveTimer=setTimeout(()=>{liveTimer=null;if(alive&&busy)render();},250);}
function showCompletedResult(record,translation,target,signal){
 // A page/tab change should reveal the result; a chat change or cancellation must not.
 if(!alive||signal?.aborted||target!==activeChat())return false;
 if(!translation&&pending?.browsing){readyRecordId=record.id;return false;}
 closeFeature();
 s.requestDrafts[s.mode]=s.request;s.mode=record.mode;s.request=s.requestDrafts[s.mode]||'';
 current=record;if(record.mode==='facet')s.facetWorkspace=record.facetPhase==='plan'?'identity':'au';continuationMode=null;continuationKnobs=null;page='create';mobilePane='result';viewEpoch++;
 translationShown=translation;translationDraft=null;raw=false;editing=false;
 return true;
}
async function collect(options,target,signal,{inspect=false,approvedFacetPlan=false}={}){
 checkTask(target,signal);
 if(!target)throw new Error('현재 열린 채팅에서 다시 시작해 주세요.');
 const chat=await get('/chats/'+encodeURIComponent(target),signal);
 if(options.originOverride)chat.metadata={...H.parseObject(chat.metadata),summary:options.originOverride.summary};
 const cid=options.connectionId||chat.connectionId||connections.find(c=>H.truth(c.isDefault))?.id;
 if(!cid)throw new Error('실리태번의 API 연결을 설정해 주세요.');
 const counter=stHost.tokenCounter(cid);
 // Approved Facet plans already contain everything required for writing or revising.
 // Do not re-fetch cards, chat messages, personas or lore just to render an approved design.
 if(approvedFacetPlan){checkTask(target,signal);return {cid,chat,counter};}
 // ST assembles its own context. Avoid loading/tokenizing an unused second copy.
 if(!inspect&&usesSTContext(options,cid)){
  const lore=options.loreMode==='selected'?await collectLore(options,chat,signal):null;
  checkTask(target,signal);return {cid,chat,counter,lore};
 }
 const [messages,cards,players,lore]=await Promise.all([
  options.referenceMode!=='summary'?get('/chats/'+encodeURIComponent(target)+'/messages',signal):[],
  Promise.all((chat.characterIds||[]).map(id=>get('/characters/'+encodeURIComponent(id),signal))),
  chat.personaId?Promise.all([get('/characters/personas/'+encodeURIComponent(chat.personaId),signal)]):[],
  collectLore(options,chat,signal)
 ]);
 checkTask(target,signal);
 // A frozen series must never pick up memories from a later point in the chat.
 const memories=cid!=='st-current'&&options.mode!=='facet'&&options.includeSummary
  ?(options.originOverride?.memories??stHost.profileMemories?.()??[]):[];
 const ctx=await H.context({chat,cards,personas:players,messages,lore,memories},options);
 checkTask(target,signal);
 return {cid,chat,ctx,counter,lore,memories};
}
async function collectFacetOriginalProfiles(options,chat,signal){
 const f=SideFacet.clean(options.facet);
 if(options.mode!=='facet'||f.degree!=='preserve')return [];
 const kinds=f.target==='both'?['character','user']:[f.target];
 // When preserving the original relationship, the counterpart sheet may provide facts
 // even if the user asks to generate just one final profile.
 if(f.relation==='original'){
  if((options.characterIds?.[0]||chat.characterIds?.[0])&&!kinds.includes('character'))kinds.push('character');
  if((options.personaIds?.[0]||chat.personaId)&&!kinds.includes('user'))kinds.push('user');
 }
 return Promise.all(kinds.map(async kind=>{
  const id=kind==='character'?String(options.characterIds?.[0]||chat.characterIds?.[0]||''):
   String(options.personaIds?.[0]||'').replace(/^persona:/,'')||String(chat.personaId||'');
  if(!id)throw new Error((kind==='user'?'페르소나':'캐릭터')+' 원본을 찾지 못했어요. 원본 기반 재구성을 진행할 수 없어요.');
  const card=await get(kind==='character'?'/characters/'+encodeURIComponent(id):'/characters/personas/'+encodeURIComponent(id),signal);
  const data=card?.data&&typeof card.data==='object'?card.data:card||{};
  const profile={kind,name:String(data.name||data.ch_name||card?.name||'').slice(0,180)};
  for(const key of ['description','personality','scenario','mes_example']){
   const v=data[key]??card?.[key];
   if(typeof v==='string'&&v.trim())profile[key]=v.trim();
  }
  if(!['description','personality','scenario','mes_example'].some(k=>profile[k]))
   throw new Error((kind==='user'?'페르소나':'캐릭터')+' 원본 시트가 비어 있어요. 원본 기반 재구성을 위해 시트를 확인해 주세요.');
  return profile;
 }));
}

// The default chat connection resolves to st-current. AU builds its own request even there.
function usesSTContext(options=s,cid=options.connectionId){
 return (!cid||cid==='st-current')&&options.mode!=='facet';
}

async function collectFacetRelationshipEvidence(options,chat,target,signal,counter){
 const f=SideFacet.clean(options.facet);
 if(options.mode!=='facet'||f.degree!=='preserve'||f.relation!=='original')return null;
 const budget=Math.max(800,Math.min(11000,Math.floor((options.inputMaxTokens||64000)*0.38)));
 const metadata=H.parseObject(chat.metadata),summary=[];
 const evidence={chat:String(chat.name||'').slice(0,160),summary,dialogue:[]};
 const candidates=[metadata.summary,chat.summary,options.manualSummary].filter(v=>typeof v==='string'&&v.trim());
 // Chat summaries supply long-term context even when specific early dialogue is no longer in the selection.
 for(const value of [...new Set(candidates.map(v=>v.trim()))]){
  let excerpt=value.slice(0,18000);
  while(excerpt.length>200&&await counter.text(JSON.stringify({...evidence,summary:[...summary,excerpt]}))>budget*0.55)excerpt=excerpt.slice(0,Math.floor(excerpt.length*.78));
  if(await counter.text(JSON.stringify({...evidence,summary:[...summary,excerpt]}))<=budget*0.6)summary.push(excerpt);
 }
 let messages=[];
 try {
  const got=await get('/chats/'+encodeURIComponent(target)+'/messages',signal);
  messages=Array.isArray(got)?got:Array.isArray(got?.messages)?got.messages:[];
 }catch(error){
  if(signal?.aborted||error?.name==='AbortError')throw error;
  return summary.length?evidence:null;
 }
 checkTask(target,signal);
 let eligible=messages.filter(m=>m&&m.role!=='system'&&!H.truth(H.parseObject(m.extra).hiddenFromAI)&&!H.truth(H.parseObject(m.extra).hiddenFromUser));
 let boundary=-1;eligible.forEach((m,i)=>{if(H.truth(H.parseObject(m.extra).isConversationStart))boundary=i;});
 if(boundary>=0)eligible=eligible.slice(boundary);
 // Reserve room for the beginning of the relationship as well as recent progression.
 const first=eligible.slice(0,Math.min(16,eligible.length));
 const tail=eligible.slice(Math.max(first.length,eligible.length-105));
 const convert=m=>({speaker:m.role==='user'?'PC':String(characters.find(x=>x.id===m.characterId)?.name||m.role||'캐릭터').slice(0,100),text:String(m.content||'').trim().slice(0,1800)});
 const selected=[];
 for(const m of first){
  const entry=convert(m);if(!entry.text)continue;
  if(await counter.text(JSON.stringify({...evidence,dialogue:[...selected,entry]}))>budget*0.45)break;
  selected.push(entry);
 }
 // Include recent exchanges, trimming the oldest first when the budget is full.
 const recent=[];
 for(let i=tail.length-1;i>=0;i--){
  const entry=convert(tail[i]);if(!entry.text)continue;
  if(await counter.text(JSON.stringify({...evidence,dialogue:[...selected,entry,...recent]}))>budget)continue;
  recent.unshift(entry);
 }
 evidence.dialogue=[...selected,...recent];
 return summary.length||evidence.dialogue.length?evidence:null;
}

async function generate(action='new',quick=null,job=null){
 if(busy)return;
 if(action==='facet-approve'){const source=current;await saveFacetIdentity();if(current?.id!==source?.id)return;}
 if(!chatId||chatId!==activeChat()){say('현재 채팅에서 요술봉 메뉴로 다시 열어 주세요.',true);return;}
 const extract=action==='facet-extract',target=chatId,previous=action==='new'||extract?null:current;
 if(action!=='new'&&!extract&&!previous)return;
 const viewIdAtStart=current?.id||null,viewEpochAtStart=viewEpoch,before=current;
 const replay=['regenerate','revise'].includes(action)&&previous?.mode!=='facet'&&rewriteSettings==='saved'&&previous?.settings;
 const options=quick||(replay?C.replaySettings(previous):referenceOptions());if(extract){options.mode='facet';options.facet.target=s.facetIdentityTarget;options.facet.relation=s.facetIdentityRelation;}
 if(previous)options.mode=action==='continue'&&(continuationMode in C.MODES)?continuationMode:previous.mode;
 if(action==='continue'){const knobs=continueKnobValues(options.mode);if(knobs)for(const k of CONTINUE_KNOBS[options.mode==='think'?'speak':options.mode])options[k]=knobs[k];}
 if(action==='continue'&&(previous?.mode==='facet'||options.mode==='facet')){say('다면은 이어쓰기를 지원하지 않아요. 수정 요청을 사용해 주세요.');return;}
 if(previous?.mode==='facet')options.facet=SideFacet.clean(previous.settings?.facet);
 if(options.mode==='facet'&&!extract&&!options.facet.prompt.trim()){say('다면 프롬프트를 먼저 작성해 주세요.');return;}
 if(options.mode==='facet'&&!extract&&options.facet.relation==='custom'&&!options.facet.relationInput.trim()){say('새 관계 조건을 입력해 주세요.');return;}
 delete options.summaryByChat;
 // Regular modes: a regenerate re-runs the record's own action (continue/revise) against the same parent.
 const regular=options.mode!=='facet'&&!extract&&!['facet-replan','facet-approve'].includes(action);
 let baseAction=action,parent=null,source=previous;
 if(regular&&action==='regenerate'){
  // Follow replacement versions back to the action and its original parent.
  source=C.generationSource(records,previous);
  baseAction=source.action==='regenerate'?(source.baseAction||'new'):['continue','revise'].includes(source.action)?source.action:'new';
  parent=source.parentId?records.find(r=>r.id===source.parentId):null;
  if(baseAction!=='new'&&!parent)baseAction='new';
 }
 const legacyInstruction=r=>r?.instruction??(r?.action==='continue'?r.title:r?.request);
 let task=extract?'원본 핵심정보 추출':action==='new'?(options.mode==='facet'?options.facet.au.trim():options.request.trim()):regular&&action==='regenerate'?(legacyInstruction(previous?.action==='regenerate'?previous:source)||legacyInstruction(source)||'')+(rewriteNote.trim()?'\n\n추가로 반영할 점: '+rewriteNote.trim():''):['regenerate','facet-replan','facet-approve'].includes(action)?previous.request:
  followupText(action)||(action==='continue'?'앞의 결과를 바탕으로 다음 내용을 이어서 작성해줘.':'요청한 내용을 유지하면서 완전한 결과로 다시 만들어줘.');
 if(!task){say('보고 싶은 내용을 한 줄 적어 주세요.');$('request')?.focus();return;}
 if(previous&&previous.chatId!==target){say('다른 채팅에서 만든 아티클은 이 채팅에서 이어 쓸 수 없어요.',true);return;}
 if(options.mode==='think'){say('이전 생각하기 기록은 읽기와 저장만 지원해요.');return;}
 if(action==='new'&&options.mode!=='facet'){const history=quick?{...quick,inputHistory:s.inputHistory}:s;
  C.rememberInput(history,task,{chatId:target,characterIds:s.characterIds});s.inputHistory=history.inputHistory;persist();}
 if(regular){
  const ctx=SillyTavern.getContext(),names={char:ctx.name2||characters.find(c=>c.id===options.characterIds[0])?.data?.name,user:ctx.name1||userName()};
  task=C.expandNames(task,names);
  for(const key of ['tone','notes'])options[key]=C.expandNames(options[key],names);
 }
 let selectedIdentity=null;
 if(options.mode==='facet'&&action==='new'){
  try{selectedIdentity=facetSourcePlan(options.facet.target,options.facet.relation);}
  catch(e){s.facetIdentityTarget=options.facet.target;switchFacetWorkspace('identity');say(e.message,true);return;}
 }
 // Series canon: which RP history a part may see. New pieces start from the chat as it is now.
 const canonMode=!previous?'start':replay?C.canonMode(previous):selectedCanon();
 const canon=canonMode==='only'?'exclude':'include';
 const anchor=job?job.run.anchor:!previous?(stHost.currentAnchor?.()||null):(previous.anchor||null);
 const frozen=!!job||!!(regular&&previous&&canonMode==='start');
 const origin=job?{summary:job.run.summary,manual:job.run.manual,memories:job.run.memories}:regular&&previous?C.cleanOrigin(previous.origin)||{manual:previous.settings?.manualSummary||'',summary:'',memories:[]}:null;
 const cut=frozen?stHost.resolveAnchor?.(anchor):null;
 const missing=frozen&&(!Number.isInteger(cut)||cut<0);
 if(job&&missing&&anchor)throw Error('일괄 생성 시작 시점의 본편 메시지가 사라졌어요.');
 const priorChain=!regular?null:action==='continue'||action==='revise'?C.seriesChain(records,previous):action==='regenerate'&&baseAction!=='new'?C.seriesChain(records,parent):null;
 if(regular){
  if(frozen||canonMode==='only'){
   options.originOverride=frozen?origin:{summary:'',manual:'',memories:[]};
   options.manualSummary=options.originOverride.manual;
  }
  if(canonMode==='live')options.manualSummary=s.summaryByChat[target]||'';
  if(canonMode==='only')options.referenceMode='both';
  options.historyExclude=canonMode==='only'||missing||options.referenceMode==='summary';
  if(frozen&&!missing)options.historyCutoff=cut;
 }
 // Directly chosen lore: constant entries always, keyword entries only when the request or the last few messages mention them.
 const manualLore=options.loreMode==='selected'||!usesSTContext(options);
 if(manualLore)options.loreScan=C.scanText(options,task,SillyTavern.getContext().chat||[],priorChain);
 busy=true;busyTask='generation';if(!job){editing=false;page='create';mobilePane='result';}
 controller=new AbortController();const signal=controller.signal;runId=H.uuid();let partial='';
 const record={
  id:action==='facet-replan'?previous.id:H.uuid(),mode:options.mode,
  title:action==='continue'?task.slice(0,160):(action==='revise'?'수정본 · ':'')+(action==='facet-approve'?task:previous?.title||task).slice(0,160),
  action:action==='facet-replan'?'regenerate':action==='facet-approve'?'new':action,seriesId:previous?.seriesId||(action==='continue'?'series-'+H.uuid():null),seriesTitle:previous?.seriesTitle||(action==='continue'?previous.title:null),
  request:previous?.request||task,chatId:target,chatName:previous?.chatName||'',
  characterIds:[...(options.characterIds||[])],characterNames:(options.characterIds||[]).map(id=>characters.find(c=>c.id===id)?.name||id),
  instruction:extract?undefined:task,canonMode:regular?canonMode:undefined,canon:regular?canon:undefined,anchor:regular?anchor||undefined:undefined,baseAction:regular&&action==='regenerate'?baseAction:undefined,
  content:'',status:'partial',createdAt:Date.now(),favorite:false,settings:C.recordSettings(options),
  parentId:action==='facet-replan'?previous?.parentId||null:previous?.id||null,folderId:previous?.folderId||null,tags:C.cleanTags(previous?.tags)
 };
 render();
 try{
  if(['facet-replan','facet-approve'].includes(action)&&(!previous||previous.mode!=='facet'||(action==='facet-approve'&&previous.facetPhase!=='plan')))throw new Error('확인할 추출 정보가 없어요. 먼저 인물 정보를 추출해 주세요.');
  const useApprovedFacetPlan=options.mode==='facet'&&(!!selectedIdentity||!!previous?.facetPlan&&!['new','facet-replan','facet-extract'].includes(action));
  const bundle=await collect(options,target,signal,{approvedFacetPlan:useApprovedFacetPlan});
  checkTask(target,signal);record.chatName=bundle.chat.name||'';
  if(regular){
   record.seriesNote=previous?.seriesNote||null;
   if(previous&&action!=='continue')record.branchNote=C.cleanNote(previous.branchNote);
   const note=SideSeries.notes(records,previous);
   if(note){
    const ctx=SillyTavern.getContext();
    const text=C.expandNames(note,{char:ctx.name2,user:ctx.name1});
    // Only the request uses the live note. Never freeze it in reusable settings.
    options.notes=[options.notes,text].filter(Boolean).join('\n\n');
   }
   record.origin=C.cleanOrigin(origin)||C.cleanOrigin({summary:bundle.chat.metadata?.summary,manual:options.manualSummary});
   if(!previous&&bundle.memories){
    record.origin.memories=bundle.memories;
    if(job&&job.run.memories===undefined)job.run.memories=bundle.memories;
   }
   if(bundle.cid==='st-current')record.settings.stPreset=options.stPreset||stHost.currentPresetName?.()||'';
  }
  if(options.mode==='facet'&&!useApprovedFacetPlan){
   const selected=SideFacet.clean(options.facet).target,refs=JSON.parse(bundle.ctx.text);
   if(selected!=='user'&&!(refs.characters||[]).length)throw new Error('AU 대상으로 사용할 캐릭터 카드가 없어요. 현재 채팅에서 캐릭터를 확인해 주세요.');
   if(selected!=='character'&&!(refs.players||[]).length)throw new Error('AU 대상으로 사용할 유저 페르소나가 없어요. 현재 채팅에서 페르소나를 선택해 주세요.');
  }
  const useSTContext=usesSTContext(options,bundle.cid),prior=regular?priorChain:action==='regenerate'?null:previous;
  let messages,native;
  if(options.mode==='facet'){
   const facet=SideFacet.clean(options.facet);
   const previousPlan=previous?.mode==='facet'&&previous.facetPlan?previous.facetPlan:null;
   let plan,planningInput=0,planText='';
   if(selectedIdentity){plan=selectedIdentity;}else if(previousPlan&&action!=='new'&&action!=='facet-replan'&&!extract){
    plan=SideFacet.parsePlan(JSON.stringify(previousPlan),facet.target);
   }else{
    busyTask='facet-plan';if(alive)render();say('1/2 · 원본에서 인물 정보만 추출하고 있어요.');
    const review=action==='facet-replan'?{previousPlan,feedback:String(previous?.facetReviewDraft||'').trim()}:undefined;
    const planRows=SideFacet.planMessages(options,bundle.ctx,task,review);
    const planFit=await fitTokenBudget(planRows,options.inputMaxTokens,bundle.counter);
    if(planFit.tokens>options.inputMaxTokens)throw new Error('인물 추출 참고 자료가 입력 한도를 넘어요. 참고 범위나 고정 자료를 줄여 주세요.');
    planningInput=planFit.tokens;checkTask(target,signal);
    // Thinking counts toward output caps; a small safety margin prevents truncation.
    // The plan prompt requests concise JSON, and failures NEVER trigger a billable automatic retry.
    const planMaxTokens=8500;
    planText=await sendGeneration({connectionId:bundle.cid,messages:planFit.messages,parameters:{maxTokens:planMaxTokens},streaming:false,runId:runId+'-au-plan',useSillyTavernContext:false},options,'다면 · 인물 추출',()=>{},bundle.counter);
    checkTask(target,signal);planText=C.stripReasoning(planText,options.reasoningBlocks);
    try{plan=SideIdentity.parse(SideFacet.readPlanJSON(planText),facet.target,facet.relation);}
    catch(error){throw new Error(error.message+' 자동 재호출은 비용 때문에 하지 않았어요. 필요할 때 직접 다시 생성해 주세요.');}
   }
   record.facetPlan=plan;
   if(extract||action==='facet-replan'){
    record.facetPhase='plan';record.content=SideIdentity.markdown(plan);record.status='complete';record.facetReviewDraft='';record.title=('인물 추출 · '+(plan.subjects||[]).map(p=>p.name).join(' · ')).slice(0,180);
    record.outputTokens=await bundle.counter.text(planText);
    record.inputTokens=planningInput;record.tokenizer=bundle.counter.info();checkTask(target,signal);
    await saveGenerated(record,previous);
    facetIdentityDrafts.delete(record.id);facetIdentityEditors.delete(record.id);
    if(showCompletedResult(record,false,target,signal))say('핵심정보를 저장했어요. 수정한 뒤 AU 생성에서 재사용할 수 있어요.');
    return;
   }
   record.facetPhase='written';
   busyTask='facet-write';if(alive)render();say('2/2 · 승인한 정보로 새로운 AU 프로필을 작성하고 있어요.');
   const sourceProfiles=facet.degree==='preserve'?await collectFacetOriginalProfiles(options,bundle.chat,signal):null;
   // Approved identity extraction stays profile-only. Relationship history is read only
   // for source-focused AU writing when the original relationship was requested.
   const relationshipEvidence=await collectFacetRelationshipEvidence(options,bundle.chat,target,signal,bundle.counter);
   checkTask(target,signal);
   const writeRows=SideFacet.writeMessages(options,plan,task,prior,action,sourceProfiles,relationshipEvidence);
   const fitted=await fitTokenBudget(writeRows,options.inputMaxTokens,bundle.counter);
   if(fitted.tokens>options.inputMaxTokens)throw new Error('승인한 정보와 이전 결과가 입력 한도를 넘어요. 입력 한도를 높이거나 이전 내용을 줄여 주세요.');
   record.inputTokens=planningInput+fitted.tokens;
   messages=fitted.messages;
  }else if(useSTContext){
   // ST fits the complete history with the active preset. These rows are only the new input.
   native=C.nativeTurns(options,task,prior,baseAction,{regen:action==='regenerate'});
   messages=[{role:'user',content:native.final},...C.auxiliaryTurns(options,options.mode)];
  }else{
   const taskMessages=C.messages(options,bundle.ctx,task,prior,baseAction,{regen:action==='regenerate'});
   taskMessages.push(...C.auxiliaryTurns(options,options.mode));
   const fitted=await fitTokenBudget(taskMessages,options.inputMaxTokens,bundle.counter);
   if(fitted.dropped)bundle.ctx.warnings.push('전체 입력 한도에 맞춰 오래된 본편 대화 '+fitted.dropped.toLocaleString()+'개를 제외했어요.');
   bundle.ctx.stats.messages-=fitted.dropped;
   if(fitted.tokens>options.inputMaxTokens)throw new Error('과거 대화를 제외해도 전체 입력이 한도를 넘어요. 입력 한도를 높이거나 고정 자료를 줄여 주세요.');
   record.inputTokens=fitted.tokens;
   messages=fitted.messages;
  }
  if(!job&&options.mode!=='facet')say(useSTContext?(options.loreMode==='selected'?'실리태번 현재 프롬프트 · 직접 선택한 로어북 엔트리 사용':'실리태번 현재 프롬프트 · 캐릭터/월드인포/채팅 컨텍스트 사용'):describe(bundle.ctx,record.inputTokens,bundle.counter.info()));
  record.tokenizer=bundle.counter.info();checkTask(target,signal);
  const conv=native;
  const history=useSTContext?{
   limit:options.scope==='all'?null:Number(options.scope),anchor:frozen?anchor:null,strictAnchor:!!frozen,memories:options.originOverride?.memories,canonMode,exclude:options.historyExclude===true,
   input:messages[0].content,append:conv.turns,manual:options.manualSummary,summary:bundle.chat.metadata?.summary,
   lore:bundle.lore,recaps:conv.recaps,recapBudget:options.recapTokens,
   async summarize(n){
    checkTask(target,signal);
    const recaps=conv.recaps.slice(0,n),parts=conv.parts.slice(0,n);
    const counts=await Promise.all(recaps.map(t=>bundle.counter.text(t)));
    const digest=await seriesSynopsis({parts,recaps},options,bundle.cid,counts,true);
    checkTask(target,signal);return digest;
   }
  }:undefined;
  let historyReport=null;
  const payload={connectionId:bundle.cid,messages,parameters:useSTContext?{}:{maxTokens:options.maxTokens},
   runId,useSillyTavernContext:useSTContext,selectedLoreOnly:useSTContext&&options.loreMode==='selected',
   lore:bundle.lore,loreAudit:options.loreAudit,history,auxiliaryTurns:regular?C.auxiliaryTurns(options,options.mode):[],
   forceExtensions:useSTContext?[...(options.forceExtensions||[])]:undefined,presetName:useSTContext?options.stPreset||'':undefined,
   recordId:record.id,
   onHistory:(r,memories)=>{historyReport=r;if(regular&&!previous&&memories){
    record.origin.memories=memories;
    if(job&&job.run.memories===undefined)job.run.memories=structuredClone(memories);
   }}};
  record.content=await sendGeneration(payload,options,options.mode==='facet'?'다면 · AU 프로필 작성':action,t=>{partial=t;showLive(t);},bundle.counter);
  record.content=C.stripReasoning(record.content,options.reasoningBlocks);
  if(C.RECAP_MODES.has(record.mode)){const split=C.splitRecap(record.content);record.content=split.content;if(split.recap)record.recap=split.recap;}
  record.outputTokens=await bundle.counter.text(record.content);checkTask(target,signal);
  record.tokenizer=bundle.counter.info();
  if(!record.content.trim())throw new Error('AI가 빈 결과를 반환했어요.');
  let partialVisual=false;
  if(record.mode==='visual'){const v=C.visual(record.content);record.title=v.title||record.title;partialVisual=v.partial;}
  record.status=partialVisual?'partial':'complete';await saveGenerated(record,previous);
  if(job)return record;
  const anchorLost=missing||historyReport?.anchor==='missing';
  if(showCompletedResult(record,false,target,signal))say(anchorLost?'기준 메시지가 없어 본편 대화를 제외하고 완성했어요.':partialVisual?'HTML이 출력 중간에서 끝났어요. 받은 범위까지 자동 복구해 표시하고 저장했어요.':'완성했어요. 아티클 화면으로 이동했어요.');
 }catch(e){
  record.content=record.content||partial;
  if(record.content)record.content=C.stripReasoning(record.content,options.reasoningBlocks);
  if(C.RECAP_MODES.has(record.mode)&&record.content){const split=C.splitRecap(record.content);record.content=split.content;if(split.recap)record.recap=split.recap;}
  const keepView=!job&&viewEpoch===viewEpochAtStart&&(current?.id||null)===viewIdAtStart;
  if(record.content){
   if(keepView)current=record;
   try{await saveGenerated(record,previous);if(job)job.row.recordId=record.id;}catch(saveError){if(job)throw saveError;say('저장 실패: '+saveError.message+' · 원문을 파일로 내보내 주세요.\n'+(e.message||'생성 실패'),true);return;}
  }else if(keepView)current=before;
  if(job)throw e;
  say(e.name==='AbortError'?'결과 수신을 중단했어요. API 처리는 서버에서 계속될 수 있어요.':e.message,true);
 }finally{
  const keepView=viewEpoch===viewEpochAtStart&&((current?.id||null)===viewIdAtStart||current?.id===record.id);
  busy=false;busyTask='';controller=null;runId='';
  if(!job&&keepView)raw=false;
  if(alive&&!job)render();
 }
}

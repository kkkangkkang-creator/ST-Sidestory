/* Shared composer controls for the original workspace and inner-life workspace. */
const workResults=new Map();
function isInner(mode=s.mode){return ['speak','write'].includes(mode);}
function switchWorkMode(mode){
 if(!C.MODES[mode])return;
 continuationMode=null;continuationKnobs=null;
 s.requestDrafts[s.mode]=s.request;
 if(current?.chatId===chatId)workResults.set(current.mode,current);
 s.mode=mode;s.request=s.requestDrafts[mode]||'';
 const cached=workResults.get(mode);current=cached?records.find(r=>r.id===cached.id&&r.chatId===chatId)||null:null;if(mode==='facet'&&!facetWorkspaceMatches(current,s.facetWorkspace))current=records.filter(r=>r.chatId===chatId&&facetWorkspaceMatches(r,s.facetWorkspace)).sort((a,b)=>b.createdAt-a.createdAt)[0]||null;
 page='create';viewEpoch++;mobilePane='compose';raw=false;editing=false;translationDraft=null;translationShown=!!current?.translationView&&current.mode!=='facet';
 persist();render();
}
function userName(){const p=personas.find(p=>s.personaIds?.includes(p.id)||s.personaIds?.includes('persona:'+p.id));return p?H.character(p).name:'{{user}}';}
function knobSelect(label,key,items){return `<label class="knob" title="${label}"><span>${label}</span><select data-setting="${key}" aria-label="${label}">${items.map(x=>opt(x[0],x[1],s[key])).join('')}</select></label>`;}
function innerKnobs(){
 const honesty=[['character','캐릭터답게'],['honest','솔직하게']];
 if(s.mode==='speak')return knobSelect('묻는 사람','speakAsker',[['user',userName()],['outsider','이야기 속 제3자'],['author','작가']])+knobSelect('말하는 방식','innerHonesty',honesty);
 if(s.mode==='write')return knobSelect('쓰는 방식','writeHonesty',honesty);
 return '';
}
function innerOptions(){return '';}
function inputHistoryMatchesCurrent(r){return C.matchesCharacter(r,s.characterIds,chatId);}



/* Personal QR buttons. Loading is explicit, running uses an isolated options object. */
let qrDraft=null;
function qrStrip(){
 const items=s.quickRequests.map(q=>`<button class="chip" data-qr="load" data-qr-id="${E(q.id)}" title="${E(q.request)}">${E(q.name)}</button>`).join('');
 return `<div class="qr-strip"><button class="chip" data-sheet="batch">일괄 생성${batchRows.length?' '+batchRows.length:''}</button><button class="chip" data-sheet="quick">내 QR${items?'':' ＋'}</button>${items?`<div class="qr-scroll">${items}</div>`:''}</div>`;
}
function qrManager(){
 const rows=s.quickRequests.map((q,i)=>{
  const id=E(q.id);
  return `<div class="qr-item" data-key="qr-${id}">
   <button class="qr-load" data-qr="load" data-qr-id="${id}"><b>${E(q.name)}</b><small>${E(kindLabel(q.mode))} · ${E(lengthLabel(q.lengthPreset))} · ${E(q.language)}</small><span>${E(q.request)}</span></button>
   <div class="qr-actions"><button class="btn small quiet" data-qr="up" data-qr-id="${id}" aria-label="위로 이동" ${i?'':'disabled'}>${smallIcon('up')}</button>
   <button class="btn small quiet" data-qr="edit" data-qr-id="${id}">편집</button>
   <button class="btn small primary" data-qr="run" data-qr-id="${id}" ${busy||loading?'disabled':''}>바로 실행</button></div></div>`;
 }).join('');
 return ['내 QR',`<p class="hint">이름을 누르면 작성창에 불러와요. 바로 실행은 작성 중인 내용을 유지하고 현재 채팅에서 생성해요.</p>
 <div class="stack">${rows||'<p class="hint">자주 쓰는 요청에 이름을 붙여 두면 다른 채팅에서도 쓸 수 있어요.</p>'}</div>`,
 '<button class="btn primary wide" data-qr="new">＋ 지금 설정으로 QR 만들기</button>'];
}
function qrEditor(){
 const q=qrDraft;
 if(!q)return null;
 const pick=(key,label,choices)=>field(label,`<select data-qr-field="${key}">${choices.map(([v,n])=>opt(v,n,q[key])).join('')}</select>`);
 const check=(key,label)=>`<label class="row switch">${label}<input class="toggle" type="checkbox" data-qr-field="${key}" ${q[key]?'checked':''}></label>`;
 const presets=[[C.BUILTIN_INSTRUCTION_ID,'기본 · 내장'],...s.instructionPresets.filter(p=>p.mode===q.mode).map(p=>[p.id,p.name])];
 if(!presets.some(([id])=>id===q.preset))presets.push([q.preset,'삭제된 프리셋 · 다시 선택']);
 const languages=LANGUAGES.some(([k])=>k===q.language)?LANGUAGES:[...LANGUAGES,[q.language,q.language]];
 return [q.id?'QR 편집':'QR 만들기',`<div class="stack qr-editor">
 ${field('버튼 이름',`<input id="qr-name" data-qr-field="name" maxlength="60" value="${E(q.name)}" placeholder="예) 첫인상">`)}
 ${field('요청',`<textarea id="qr-request" data-qr-field="request" rows="4">${E(q.request)}</textarea>`)}
 <p class="hint">{{char}}와 {{user}}는 실행할 채팅의 이름으로 바뀌어요.</p>
 <div class="qr-grid">${pick('mode','형식',COMPOSE_MODES.filter(m=>m!=='facet').map(m=>[m,kindLabel(m)]))}${pick('lengthPreset','분량',LENGTHS)}
 ${pick('language','언어',languages)}${C.TIMELINE_MODES.has(q.mode)?pick('timeline','시점',Object.entries(C.TIMELINE_LABELS)):''}</div>
 ${pick('preset','형식별 지침 프리셋',presets)}
 ${q.mode==='speak'?pick('speakAsker','질문자',Object.entries(C.ASKER_LABELS))+check('showInnerThoughts','속마음 함께 보기'):''}
 ${isInner(q.mode)?pick(q.mode==='write'?'writeHonesty':'innerHonesty','표현',[['character','캐릭터답게'],['honest','솔직하게']]):''}
 <details><summary>추가 조건</summary><div class="stack">${check('pcControl','PC 행동 허용')}
 ${field('분위기',`<textarea rows="2" data-qr-field="tone">${E(q.tone)}</textarea>`)}
 ${field('추가 요구',`<textarea rows="3" data-qr-field="notes">${E(q.notes)}</textarea>`)}</div></details>
 ${q.id?'<button class="btn quiet danger" data-qr="delete">이 QR 지우기</button>':''}</div>`,
 '<button class="btn primary wide" data-qr="save">저장</button>'];
}
function qrInputField(t){
 const k=t.dataset.qrField;
 if(!qrDraft||!Object.hasOwn(qrDraft,k)||k==='id')return;
 qrDraft[k]=t.type==='checkbox'?t.checked:t.value;
 if(k==='mode'){qrDraft.preset=s.activeInstructionPresetIds[t.value]||C.BUILTIN_INSTRUCTION_ID;paintSheet();}
}
async function qrAction(action,id){
 const index=s.quickRequests.findIndex(q=>q.id===id),q=s.quickRequests[index];
 if(action==='new'||action==='edit'){
  qrDraft=action==='edit'?structuredClone(q):C.quickRequest({...s,id:'',name:'',preset:s.activeInstructionPresetIds[s.mode]});
  openSheet('quick-edit','quick');return;
 }
 if(action==='save'&&qrDraft){
  const next=C.quickRequest(qrDraft);
  if(!next?.name||!next.request){say('이름과 요청을 모두 적어 주세요.');$(next?.name?'qr-request':'qr-name')?.focus();return;}
  if(next.preset!==C.BUILTIN_INSTRUCTION_ID&&!s.instructionPresets.some(p=>p.id===next.preset&&p.mode===next.mode)){say('사용할 형식별 지침 프리셋을 다시 골라 주세요.',true);return;}
  if(next.id)s.quickRequests=s.quickRequests.map(x=>x.id===next.id?next:x);
  else s.quickRequests.push({...next,id:H.uuid()});
 }else if(action==='delete'&&qrDraft?.id){
  const selected=qrDraft;
  if(!await askConfirm('QR 삭제',selected.name+' 버튼을 지울까요?',true))return;
  s.quickRequests=s.quickRequests.filter(x=>x.id!==selected.id);
 }else if(action==='up'&&index>0){
  s.quickRequests.splice(index,1);s.quickRequests.splice(index-1,0,q);
 }else if(q&&action==='load'){
  const next=C.withQuickRequest(s,q);
  next.requestDrafts[s.mode]=s.request;next.requestDrafts[q.mode]=q.request;
  sheet=sheetBack='';s=next;promptDrafts[q.mode]=s.prompts[q.mode];switchWorkMode(q.mode);
  $('request')?.focus({preventScroll:true});return;
 }else if(q&&action==='run'&&!busy&&!loading){
  const options=C.withQuickRequest(referenceOptions(),q);
  await run('new',options);return;
 }else return;
 qrDraft=null;persist();sheet='quick';sheetBack='';render();
}

// One queue per open chat. A batch never sets the current article or follows a
// parent. Its results stay independent and unread until the reader opens one.
let batchRows=[],batchRun=null,batchDraft=null;
const batchLabels={queued:'대기',running:'생성 중',done:'완료',failed:'실패',partial:'미완료',stopped:'중단'};
function batchProgress(){
 const run=batchRun;
 return run?'일괄 생성 '+run.index+' / '+run.total:'일괄 생성';
}
function batchSheet(){
 const waiting=batchRows.filter(x=>x.state==='queued').length;
 const finished=batchRows.filter(x=>x.state==='done').length;
 const draft=batchDraft||{mode:s.mode,request:s.request};
 const card=(row,i)=>{
  const link=row.recordId&&records.some(r=>r.id===row.recordId);
  const retry=['failed','stopped','partial'].includes(row.state);
  return `<li class="batch-item" data-key="task-${row.id}">
   <span class="batch-state">${i+1} · ${E(kindLabel(row.q.mode))} · ${batchLabels[row.state]}</span>
   <span class="batch-title">${E(row.q.name||row.q.request)}</span>
   ${row.error?`<small class="inline-error">${E(row.error)}</small>`:''}
   <div class="batch-actions">
   ${link?`<button class="btn small quiet" data-open="${E(row.recordId)}">결과 보기</button>`:''}
   ${!batchRun&&retry?`<button class="btn small quiet" data-batch="retry" data-index="${i}">다시 대기</button>`:''}
   ${!batchRun||row.state==='queued'?`<button class="btn small quiet" data-batch="remove" data-index="${i}">${batchRun?'건너뛰기':'목록에서 빼기'}</button>`:''}
   </div></li>`;
 };
 const entry=batchRun?'':`<div class="stack batch-form">
  <div class="batch-actions">
   <select id="batch-mode" aria-label="요청 형식">${COMPOSE_MODES.filter(k=>k!=='facet').map(k=>opt(k,kindLabel(k),draft.mode)).join('')}</select>
   <button data-batch="add" class="btn small quiet">＋ 대기열에 추가</button>
  </div>
  <textarea id="batch-text" rows="3" placeholder="이번 요청을 적어 주세요.">${E(draft.request)}</textarea>
  ${s.quickRequests.length?`<details><summary>내 QR에서 추가</summary><div class="chips">${s.quickRequests.map((q,i)=>`<button class="chip" data-batch="qr" data-index="${i}">${E(q.name)}</button>`).join('')}</div></details>`:''}
  <p class="hint">실행할 때의 본편을 기준으로 하나씩 생성해요. 요청마다 독립된 아티클로 저장하며 실패해도 다음 요청으로 넘어가요. 채팅을 바꾸면 대기열이 비워져요.</p></div>`;
 return [batchRun?batchProgress():'일괄 생성',`${entry}<div class="batch-actions"><b>전체 ${batchRows.length}개 · 완료 ${finished}개</b>
  ${batchRows.length&&!batchRun?'<button class="text-btn" data-batch="clear">목록 비우기</button>':''}</div>
  <ol class="batch-list">${batchRows.map(card).join('')}</ol>`,batchRun?
  '<button class="btn wide danger" data-batch="stop">전체 중단</button>':
  `<button class="btn primary wide" data-batch="start" ${busy||loading||!waiting?'disabled':''}>대기 중인 ${waiting}개 생성</button>`,'tall'];
}
function clearBatch(){
 if(batchRun)batchRun.cancelled=true;
 batchRows=[];batchDraft=null;
}
async function batchAction(action,index){
 if(action==='stop'){await stop();return;}
 if(action==='start'){await generateBatch();return;}
 if(batchRun&&!(action==='remove'&&batchRows[index]?.state==='queued'))return;
 if(action==='add'||action==='qr'){
  const mode=$('batch-mode')?.value||batchDraft?.mode||s.mode;
  const q=action==='qr'?s.quickRequests[index]:C.quickRequest({...s,mode,request:$('batch-text')?.value,preset:s.activeInstructionPresetIds[mode]});
  if(!q?.request){$('batch-text')?.focus();say('추가할 요청을 적어 주세요.');return;}
  batchRows.push({id:H.uuid(),q:structuredClone(q),state:'queued'});
  if(action==='add')batchDraft={mode,request:''};
 }else if(action==='retry'&&batchRows[index]){
  Object.assign(batchRows[index],{state:'queued',error:''});
 }else if(action==='remove'&&batchRows[index]){
  batchRows.splice(index,1);
  if(batchRun)batchRun.total--;
 }else if(action==='clear'){
  if(batchRows.some(x=>x.state==='queued')&&!await askConfirm('대기열 비우기','등록한 요청을 목록에서 뺄까요? 저장한 아티클은 남아요.','비우기'))return;
  batchRows=[];
 }
 render();
}
async function generateBatch(){
 if(busy||batchRun||loading||!chatId||chatId!==activeChat())return;
 const jobs=batchRows.filter(row=>row.state==='queued');
 if(!jobs.length)return;
 const base=referenceOptions(),anchor=stHost.currentAnchor(),chat=stHost.currentChat();
 const run=batchRun={target:chatId,total:jobs.length,index:0,cancelled:false,anchor,
  summary:chat.metadata?.summary||'',manual:base.manualSummary,memories:undefined};
 try{
  for(const row of jobs){
   if(!alive||run.cancelled||activeChat()!==run.target||chatId!==run.target)break;
   if(!batchRows.includes(row))continue;
   run.index++;row.state='running';row.error='';row.recordId=null;
   try{
    const opts=C.withQuickRequest(base,row.q);
    const result=await generate('new',opts,{run,row});
    if(!result)throw Error('요청을 시작하지 못했어요.');
    row.recordId=result.id;
    row.state=result.status==='partial'?'partial':'done';
   }catch(e){
    row.state=run.cancelled||e.name==='AbortError'?'stopped':'failed';
    row.error=row.state==='failed'?String(e.message||'생성 실패'):'';
   }
  }
 }finally{
  if(batchRun===run)batchRun=null;
  if(alive&&chatId===run.target&&activeChat()===run.target){
   render();
   const done=jobs.filter(r=>r.state==='done').length,failed=jobs.filter(r=>['failed','partial'].includes(r.state)).length;
   say((run.cancelled?'일괄 생성 중단':'일괄 생성 종료')+' · 완료 '+done+'개 · 실패 또는 미완료 '+failed+'개');
  }
 }
}

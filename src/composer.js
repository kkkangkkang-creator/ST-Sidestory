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
 return `<div class="qr-strip"><button class="chip" data-sheet="quick">내 QR${items?'':' ＋'}</button>${items?`<div class="qr-scroll">${items}</div>`:''}</div>`;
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

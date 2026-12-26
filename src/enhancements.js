let translationShown=false,translationDraft=null,translationPreview=null;
const loreEntryCache=Object.create(null),loreEntryErrors=Object.create(null);
function generationConnection(){return field('생성용 API 연결',select('connectionId',[['','채팅 연결 / 기본 연결'],...connections.map(c=>[c.id,c.name+' · '+(c.model||c.provider)])]));}
function pickList(key,items){return `<div class="pick-list">${items.map(([id,name])=>`<label><input type="checkbox" data-pick="${key}" value="${E(id)}" ${s[key].includes(id)?'checked':''}><span>${E(name)}</span></label>`).join('')||'<span class="hint">없음</span>'}</div>`;}
let loreQuery='',loreFilter='all',loreEpoch=0;
function manualLoreMode(){return !usesSTContext()||s.loreMode==='selected';}
function loreLabel(){return !manualLoreMode()?'ST 설정 따르기':(s.loreKeywordScan?'키워드 자동':'항상 포함')+' · '+s.loreIds.length+'권';}
function chosenIds(id){
 const entries=loreEntryCache[id]||[];
 return new Set(s.loreEntries[id]??entries.filter(e=>H.truth(e.enabled)).map(e=>e.id));
}
function entryList(id){
 const chosen=chosenIds(id),words=loreQuery.trim().toLowerCase();
 const entries=(loreEntryCache[id]||[]).filter(e=>{
  const kind=e.remoteOff||!e.enabled?'off':e.constant?'constant':'keyword';
  return (loreFilter==='all'||loreFilter===kind||(loreFilter==='checked'&&!e.remoteOff&&chosen.has(e.id)))&&[e.name,e.key,e.keysecondary].join(' ').toLowerCase().includes(words);
 });
 return entries.map(e=>{
  const primary=C.loreKeys(e.key??e.keys),secondary=C.loreKeys(e.keysecondary??e.secondary_keys);
  const keys=primary.length?primary.join(', ')+(e.selective&&secondary.length?' · 보조 '+secondary.join(', '):''):'';
  return `<div class="lore-line"><label><input type="checkbox" data-lore-entry="${E(id)}" value="${E(e.id)}" ${e.remoteOff?'disabled':chosen.has(e.id)?'checked':''}><span>${E(e.name)}<small>${e.remoteOff?'Remote에서 꺼짐 · ':!e.enabled?'ST 꺼짐 · ':''}${e.constant?'상시':keys?'키워드 · '+E(keys):'기본 키워드 없음 · 자동 활성화 제외'}</small></span></label><details data-key="entry-${E(id)}-${E(e.id)}"><summary>내용</summary><p>${E(e.content)}</p></details></div>`;
 }).join('')||'<p class="hint pad">조건에 맞는 엔트리가 없어요.</p>';
}
function loreEntriesView(id){
 if(loreEntryErrors[id])return `<p class="inline-error">${E(loreEntryErrors[id])}</p>`;
 if(!loreEntryCache[id])return '<p class="hint">불러오는 중…</p>';
 const bulk=(v,t)=>`<button data-lore-bulk="${v}" data-lore-book="${E(id)}">${t}</button>`;
 return `<div class="lore-entry-actions">${bulk('reset','ST 활성 상태')}${bulk('all','모두 선택')}${bulk('none','모두 해제')}</div>
 <p class="hint">이 책 전체에 적용해요. ‘모두 선택’은 ST에서 꺼 둔 항목도 포함해요.${loreEntryCache[id].some(e=>e.remoteOff)?' Remote에서 끈 항목은 제외해요.':''}</p>
 <div class="lore-search"><input id="lore-search" type="search" aria-label="엔트리 검색" placeholder="제목이나 키워드 검색" value="${E(loreQuery)}"><select id="lore-filter" aria-label="활성 방식">${[['all','전체'],['constant','상시'],['keyword','키워드'],['off','꺼짐'],['checked','선택됨']].map(([k,v])=>opt(k,v,loreFilter)).join('')}</select></div>
 <div class="lore-list" id="lore-list">${entryList(id)}</div>`;
}
async function loadLoreEntries({force=false}={}){
 const epoch=++loreEpoch;
 if(force)for(const k of Object.keys(loreEntryCache))delete loreEntryCache[k];
 if(sheet!=='lore'||!manualLoreMode())return;
 const excluded=new Set(stHost.remoteExcludedBooks());
 await Promise.all(s.loreIds.map(async id=>{
  if(excluded.has(id)||loreEntryCache[id])return;
  try{const rows=await get('/lorebooks/'+encodeURIComponent(id)+'/entries');if(epoch===loreEpoch){loreEntryCache[id]=rows;delete loreEntryErrors[id];}}
  catch(e){if(epoch===loreEpoch)loreEntryErrors[id]=e.message;}
 }));
 if(epoch===loreEpoch&&alive&&sheet==='lore')paintSheet();
}
async function previewLore(){
 const el=$('lore-preview'),o=referenceOptions();if(!el)return;
 const continuing=mobilePane==='result'&&current?.chatId===chatId&&current.mode!=='facet';
 const rawTask=continuing?(followupText('continue')||'앞의 결과를 바탕으로 다음 내용을 이어서 작성해줘.'):o.request.trim();
 const ctx=SillyTavern.getContext(),task=C.expandNames(rawTask,{char:ctx.name2||characters.find(c=>c.id===o.characterIds[0])?.data?.name,user:ctx.name1||userName()});
 o.loreScan=C.scanText(o,task,ctx.chat||[],continuing?C.seriesChain(records,current):null);
 el.textContent='확인 중…';
 const books=await collectLore(o,stHost.currentChat());
 const n=books.reduce((v,b)=>v+b.entries.length,0);
 const tokens=n?await stHost.tokenCounter(o.connectionId).text(JSON.stringify(books.filter(b=>b.entries.length))):0;
 if(el!==$('lore-preview'))return;
 el.innerHTML=`<b>${continuing?'이어쓰기':'새로 쓰기'} 예상 · ${n}개 · 약 ${tokens.toLocaleString()}토큰</b>${loreAuditDetails(o.loreAudit)}`;
}
function diagnosticsView(){return `<div class="stack"><p>${E(notice||'준비됐어요.')}</p><details id="error-log" ${error?'open':''}><summary>최근 오류 상세</summary><button id="copy-error">복사</button><pre id="error-text">${E(error||'오류가 없어요.')}</pre></details></div>`;}
function displayRecord(){if(current&&translationShown&&translationPreview?.id===current.id)return {...current,content:translationPreview.content,translation:true};return current&&translationShown&&current.translationView?{...current,...current.translationView,translation:true}:current;}
function switchTranslation(show){translationDraft=null;translationShown=!!show&&!!current?.translationView;editing=false;raw=false;render();}
function cancelTranslationEdit(){translationDraft=null;editing=false;render();}
function editTranslation(){if(!current?.translationView)return;disposeReading();translationShown=true;raw=false;const plan=SideExtras.translationPlan(current.translationView.content,current.mode),originalPlan=SideExtras.translationPlan(current.content,current.mode),originalById=new Map(originalPlan.items.map(i=>[i.id,i.text]));translationDraft={plan,values:new Map(plan.items.map(i=>[i.id,i.text])),base:new Map(plan.items.map(i=>[i.id,i.text])),sources:new Map(plan.items.map((i,index)=>[i.id,originalById.get(i.id)??originalPlan.items[index]?.text??'']))};editing=true;sheet='';render();root.querySelectorAll('.tr-input').forEach(fitTranslationInput);}
async function saveTranslationEdit(){if(!translationDraft||!current?.translationView)return;const original=current,epoch=viewEpoch;const content=translationDraft.plan.finish(translationDraft.values);if(current.mode==='visual')C.visual(content);const next={...current,translationView:{...current.translationView,content,editedAt:Date.now()}};await save(next);if(!alive||viewEpoch!==epoch||current?.id!==original.id)return;current=next;translationDraft=null;editing=false;translationShown=true;render();say('번역 수정을 저장했어요.');}
let savingImage=false;
async function saveImage(){
 if(savingImage)return;
 const result=$('result');if(!current||!result)throw new Error('저장할 출력 화면이 없어요.');
 if(editing)throw new Error('편집을 저장하거나 닫은 뒤 PNG로 저장해 주세요.');
 const name=(current.title||'Side-Story').replace(/[\\/:*?"<>|]/g,'_').slice(0,70),frame=result.querySelector('iframe');
 const rawSpeak=current.mode==='speak'&&raw?result.textContent:null,rawItems=rawSpeak!==null?C.speakBlocks(displayRecord().content):[];
 const innerNodes=[...result.querySelectorAll('.speak-inner')].map(el=>({el,open:el.open,style:el.getAttribute('style')}));
 const button=$('save-image');savingImage=true;if(button)button.disabled=true;
 try{await flushReading();if(rawItems.length)result.textContent=rawItems.map((item,i)=>speakItemMarkdown({...item,inner:pngIncludeInner?item.inner:''},i,rawItems.length)).join('\n\n');for(const {el} of innerNodes){el.open=pngIncludeInner;if(!pngIncludeInner)el.style.setProperty('display','none','important');}const blob=await SideHTML.png(frame||result);download(name+'.png',blob,'image/png');say('현재 출력 화면을 PNG로 저장했어요.');}
 finally{if(rawSpeak!==null)result.textContent=rawSpeak;for(const {el,open,style} of innerNodes){el.open=open;if(style===null)el.removeAttribute('style');else el.setAttribute('style',style);}savingImage=false;if(button)button.disabled=false;}
}

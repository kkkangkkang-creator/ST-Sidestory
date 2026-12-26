let readingSurface=null,readingErrors=[],readingPending=false,readingFrame=null,readingEpoch=0;
const temporaryByRecord=new Map();let temporaryTimer=null;
let featurePanel='',rulesDraft=null,featureFocus=null,selectedExcerpt=null;
const frameFlushRequests=new Map();let frameFlushSequence=0;
function temporaryState(id=current?.id,create=false){if(!id)return {enabled:false,rules:[]};if(create&&!temporaryByRecord.has(id))temporaryByRecord.set(id,{enabled:false,rules:[]});return temporaryByRecord.get(id)||{enabled:false,rules:[]};}
function clearTemporary(){clearTimeout(temporaryTimer);temporaryTimer=null;temporaryByRecord.clear();}
function updateTemporary(){const id=current?.id;clearTimeout(temporaryTimer);temporaryTimer=setTimeout(()=>{temporaryTimer=null;if(opened&&current?.id===id)refreshReading().catch(e=>say(e.message,true));},120);}
function activeReplacementRules(useRules=s.replacementsEnabled,useTemporary=temporaryState().enabled,recordId=current?.id){return [...(useRules?s.replacementRules:[]),...(useTemporary?temporaryState(recordId).rules:[])];}
function readingBadge(){const node=$('reading-status');if(node){node.textContent=raw&&current?.mode==='visual'?'원문 소스 보기 · 치환 미적용':readingPending?'표시 처리 중…':readingErrors.length?'치환 오류 · 설정 확인':activeReplacementRules().some(r=>r.enabled&&r.find)?'표시용 치환 적용 중 · 원본 보존':'';node.classList.toggle('error',!!readingErrors.length);node.title=readingErrors.join('\n');}}
function clearSelection(){selectedExcerpt=null;$('excerpt-selection')?.remove();}
function disposeReading(){readingEpoch++;readingSurface?.dispose();readingSurface=null;readingFrame=null;readingPending=false;readingErrors=[];clearSelection();}
function showExcerptSelection(value,frame=null){
 if(!value?.text?.trim()||featurePanel||editing||page!=='create'){if(!featurePanel)clearSelection();return;}
 selectedExcerpt={...value,id:current?.id,translation:translationShown};let b=$('excerpt-selection');if(!b){b=document.createElement('button');b.id='excerpt-selection';b.textContent='발췌';b.className='excerpt-selection';b.dataset.keep='';b.addEventListener('pointerdown',e=>e.preventDefault());ui.append(b);}
 const hostRect=host.getBoundingClientRect(),frameRect=frame?.getBoundingClientRect();const x=value.rect.x+(frameRect?.x||0)-hostRect.x,y=value.rect.bottom+(frameRect?.y||0)-hostRect.y;
 b.style.left=Math.max(8,Math.min(hostRect.width-80,x))+'px';b.style.top=Math.max(8,Math.min(hostRect.height-45,y+6))+'px';
}
function attachReading(){
 if(!current||editing||!$('result'))return;
 const el=$('result'),epoch=readingEpoch;readingFrame=el.querySelector('iframe');
 if(readingFrame){readingPending=true;readingBadge();return;}
 if(typeof document.createTreeWalker!=='function')return;
 readingSurface=installReadingSurface(el,values=>SideReplace.run(values,raw&&current.mode==='visual'?[]:activeReplacementRules()),v=>showExcerptSelection(v),(status,errors)=>{if(epoch!==readingEpoch)return;readingPending=status==='pending';if(status!=='pending')readingErrors=errors||[];readingBadge();});
}
async function refreshReading(){clearSelection();if(readingSurface)await readingSurface.refresh();else if(readingFrame)await flushReading(false);readingBadge();}
async function flushReading(requireValid=true){
 if(readingSurface)await readingSurface.flush();
 else if(readingFrame){const frame=readingFrame,id=++frameFlushSequence;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{frameFlushRequests.delete(id);reject(Error('화면 준비가 지연되고 있어요. 잠시 후 다시 저장해 주세요.'));},5000);frameFlushRequests.set(id,{resolve,reject,timer,frame});frame.contentWindow?.postMessage({channel:'st-sidestory-reading-v1',type:'flush',id},'*');});}
 if(requireValid&&readingErrors.length)throw Error(readingErrors.join('\n'));
}
function onReadingMessage(e){
 const frame=readingFrame,d=e.data;if(!frame||e.source!==frame.contentWindow||d?.channel!=='st-sidestory-reading-v1')return;
 if(d.type==='transform'){
  if(!Array.isArray(d.values)||d.values.length>50000||d.values.some(v=>typeof v!=='string')||d.values.reduce((a,v)=>a+v.length,0)>2000000)return;
  SideReplace.run(d.values,activeReplacementRules()).then(result=>{if(frame===readingFrame)frame.contentWindow?.postMessage({channel:d.channel,type:'transformed',id:d.id,result},'*');},error=>{if(frame===readingFrame)frame.contentWindow?.postMessage({channel:d.channel,type:'transformed',id:d.id,error:error.message},'*');});
 }else if(d.type==='selection'){const v=d.value;if(v&&typeof v.raw==='string'&&typeof v.text==='string'&&v.raw.length<=100000&&v.rect&&[v.rect.x,v.rect.bottom].every(Number.isFinite))showExcerptSelection(v,frame);else if(!v)showExcerptSelection(null);}
 else if(d.type==='status'){readingPending=d.status==='pending';if(!readingPending)readingErrors=Array.isArray(d.errors)?d.errors.map(String).slice(0,80):[];readingBadge();}
 else if(d.type==='flushed'){const p=frameFlushRequests.get(d.id);if(p&&p.frame===frame){clearTimeout(p.timer);frameFlushRequests.delete(d.id);p.resolve();}}
}
function featureShell(title,body,footer){return `<div class="feature-overlay"><section class="feature-dialog ${featurePanel==='excerpt'?'excerpt-dialog':''}" role="dialog" aria-modal="true" aria-label="${E(title)}"><header><h2>${E(title)}</h2><button id="feature-close" aria-label="닫기">×</button></header><div class="feature-body">${body}</div><footer>${footer}</footer></section></div>`;}
function openFeature(kind){featureFocus=root.activeElement;featurePanel=kind;if(kind==='rules')rulesDraft={rules:structuredClone(s.replacementRules),enabled:s.replacementsEnabled};paintFeature();root.querySelector('.feature-dialog button')?.focus();}
function closeFeature(){clearTimeout(excerptTimer);excerptTimer=null;featurePanel='';$('feature-layer')?.remove();excerptEpoch++;featureFocus?.focus?.();}
function paintFeature(){let layer=$('feature-layer');if(!featurePanel){layer?.remove();return;}if(!layer){layer=document.createElement('div');layer.id='feature-layer';layer.dataset.keep='';ui.append(layer);}layer.innerHTML=featurePanel==='rules'?replacementPanel():featurePanel==='temporary'?temporaryPanel():excerptPanel();if(featurePanel==='excerpt')updateExcerptPreview();}
function replacementPanel(){
 const rows=(key)=>rulesDraft[key].map((r,i)=>`<article class="replacement-row" data-rule-row="${key}-${i}"><div class="replacement-row-head"><label class="check"><input type="checkbox" data-rule-key="${key}" data-rule-index="${i}" data-rule-field="enabled" ${r.enabled?'checked':''}>사용</label><input aria-label="규칙 이름" data-rule-key="${key}" data-rule-index="${i}" data-rule-field="name" value="${E(r.name)}" maxlength="80"><button data-rule-move="${key}:${i}:-1" aria-label="위로">${smallIcon('prev')}</button><button data-rule-move="${key}:${i}:1" aria-label="아래로">${smallIcon('next')}</button><button data-rule-delete="${key}:${i}" aria-label="규칙 삭제">${smallIcon('trash')}</button></div><div class="replacement-pair"><label>찾을 내용<input data-rule-key="${key}" data-rule-index="${i}" data-rule-field="find" value="${E(r.find)}" maxlength="2000"></label><label>바꿀 내용<input data-rule-key="${key}" data-rule-index="${i}" data-rule-field="replace" value="${E(r.replace)}" maxlength="4000"></label></div>${key==='rules'?`<div class="replacement-options"><label class="check"><input type="checkbox" data-rule-key="${key}" data-rule-index="${i}" data-rule-field="regex" ${r.regex?'checked':''}>정규식</label><label>플래그<input aria-label="정규식 플래그" data-rule-key="${key}" data-rule-index="${i}" data-rule-field="flags" value="${E(r.flags)}" maxlength="8"></label><span class="hint">g: 전체 · i: 대소문자 무시 · $1: 캡처 그룹</span></div>`:''}</article>`).join('');
 return featureShell('정규식 · 화면 치환',`<p class="hint">원문·번역문에 동일하게 적용해요. 보관함 원본과 AI 요청은 바뀌지 않아요. HTML은 텍스트만 바꾸며 태그·스타일·스크립트는 유지해요.</p><section><div class="replacement-title"><h3>저장할 규칙</h3><label class="check"><input id="rules-enabled" type="checkbox" ${rulesDraft.enabled?'checked':''}>전체 적용</label><button data-rule-add="rules">${smallIcon('plus')} 추가</button></div>${rows('rules')}</section><details><summary>치환 미리보기</summary><textarea id="replacement-sample" rows="2" placeholder="확인할 문장을 입력하세요"></textarea><button id="replacement-test">미리보기</button><pre id="replacement-preview"></pre></details><p id="replacement-error" class="inline-error" role="status"></p>`,`<button id="feature-close-bottom">닫기</button><button id="replacement-apply" class="primary">저장·적용</button>`);
}
async function handleReadingAction(b){const d=b.dataset;if(d.tempDelete!==undefined){temporaryState().rules.splice(Number(d.tempDelete),1);paintFeature();updateTemporary();return true;}
 if(d.ruleAdd){if(rulesDraft[d.ruleAdd].length>=80)throw Error('규칙은 최대 80개까지 추가할 수 있어요.');rulesDraft[d.ruleAdd].push({id:H.uuid(),name:'치환 '+(rulesDraft[d.ruleAdd].length+1),find:'',replace:'',enabled:true,regex:false,flags:'g'});paintFeature();return true;}
 if(d.ruleDelete){const [k,i]=d.ruleDelete.split(':');rulesDraft[k].splice(Number(i),1);paintFeature();return true;}
 if(d.ruleMove){const [k,i,delta]=d.ruleMove.split(':'),a=Number(i),z=a+Number(delta);if(z>=0&&z<rulesDraft[k].length)[rulesDraft[k][a],rulesDraft[k][z]]=[rulesDraft[k][z],rulesDraft[k][a]];paintFeature();return true;}
 switch(b.id){
 case 'open-temporary':if(current){temporaryState(current.id,true);openFeature('temporary');}return true;
 case 'open-replacements-tools':case 'open-replacements':openFeature('rules');return true;
 case 'temporary-add':{const state=temporaryState(current?.id,true);if(state.rules.length>=80)throw Error('항목은 80개까지 추가할 수 있어요.');state.rules.push({id:H.uuid(),name:'임시 치환',find:'',replace:'',regex:false,flags:'g',enabled:true});paintFeature();return true;}
 case 'feature-close':case 'feature-close-bottom':closeFeature();return true;
 case 'replacement-test':{try{const r=await SideReplace.run([$('replacement-sample').value],(rulesDraft.enabled?rulesDraft.rules:[]));if($('replacement-preview'))$('replacement-preview').textContent=r.items[0].text;if($('replacement-error'))$('replacement-error').textContent=r.errors.join('\n');}catch(e){if($('replacement-error'))$('replacement-error').textContent=e.message;}return true;}
 case 'replacement-apply':{const validation=await SideReplace.run([''],(rulesDraft.enabled?rulesDraft.rules:[]));if(validation.errors.length){$('replacement-error').textContent=validation.errors.join('\n');return true;}s.replacementRules=SideReplace.clean(rulesDraft.rules);s.replacementsEnabled=rulesDraft.enabled;persist();await refreshReading();if($('replacement-error'))$('replacement-error').textContent=readingErrors.join('\n');if(!readingErrors.length){closeFeature();say('화면 치환을 적용했어요. 원본은 그대로예요.');}return true;}
 case 'excerpt-tools':case 'excerpt-selection':case 'excerpt-open':await openExcerpt();return true;
 case 'excerpt-save':await saveExcerpt();return true;
 case 'excerpt-break':insertExcerptBreak();return true;
 case 'excerpt-clear-breaks':excerpt.text=excerpt.text.replace(/^\s*\[\[PAGE\]\]\s*$/gm,'\n');excerpt.page=0;paintFeature();return true;
 case 'excerpt-prev':excerpt.page=Math.max(0,excerpt.page-1);updateExcerptPreview();return true;
 case 'excerpt-next':excerpt.page=Math.min(excerpt.pages-1,excerpt.page+1);updateExcerptPreview();return true;
 case 'excerpt-upload':$('excerpt-image-input').click();return true;
 case 'excerpt-background-delete':await deleteExcerptBackground();return true;
 }
 if(d.excerptRatio){excerpt.ratio=d.excerptRatio;excerpt.page=0;paintFeature();return true;}
 if(d.excerptBackground){excerpt.background=d.excerptBackground;if(excerptThemes[d.excerptBackground])excerpt.color=excerptThemes[d.excerptBackground].ink;paintFeature();return true;}return false;
}
function readingInput(t){if(t.dataset.ruleField&&rulesDraft){const row=rulesDraft[t.dataset.ruleKey]?.[Number(t.dataset.ruleIndex)];if(row)row[t.dataset.ruleField]=t.type==='checkbox'?t.checked:t.value;}
 if(t.id==='rules-enabled')rulesDraft.enabled=t.checked;if(t.id==='temporary-enabled'){temporaryState(current?.id,true).enabled=t.checked;updateTemporary();}
 if(t.dataset.tempField){const row=temporaryState().rules[Number(t.dataset.tempIndex)];if(row){row[t.dataset.tempField]=t.value;updateTemporary();}}
 if(t.dataset.excerpt){const k=t.dataset.excerpt,value=t.type==='checkbox'?t.checked:t.type==='range'?Number(t.value):t.value;if(excerpt[k]===value)return;excerpt[k]=value;excerpt.page=0;excerpt.readyEpoch=0;excerptEpoch++;if($('excerpt-save'))$('excerpt-save').disabled=true;clearTimeout(excerptTimer);excerptTimer=setTimeout(updateExcerptPreview,120);}
}
function featureKeydown(e){if(!featurePanel)return false;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFeature();return true;}if(e.key==='Tab'){const els=[...root.querySelectorAll('.feature-dialog button,.feature-dialog input,.feature-dialog select,.feature-dialog textarea,.feature-dialog summary')].filter(x=>!x.disabled&&x.getClientRects().length),a=els[0],b=els.at(-1);if(!root.querySelector('.feature-dialog').contains(root.activeElement)){e.preventDefault();a?.focus();}else if(e.shiftKey&&root.activeElement===a){e.preventDefault();b?.focus();}else if(!e.shiftKey&&root.activeElement===b){e.preventDefault();a?.focus();}}return true;}

function temporaryPanel(){const state=temporaryState();return featureShell('임시 치환',`<div class="temporary-controls"><label class="check"><input id="temporary-enabled" type="checkbox" role="switch" ${state.enabled?'checked':''}>ON / OFF</label><button id="temporary-add" aria-label="항목 추가">${smallIcon('plus')}</button></div>${state.rules.length?'<div class="temporary-labels"><span>찾을 내용</span><span>바꿀 내용</span></div>':''}<div class="temporary-list">${state.rules.map((r,i)=>`<div class="temporary-pair"><input aria-label="찾을 내용" data-temp-index="${i}" data-temp-field="find" value="${E(r.find)}" maxlength="2000"><span aria-hidden="true">→</span><input aria-label="바꿀 내용" data-temp-index="${i}" data-temp-field="replace" value="${E(r.replace)}" maxlength="4000"><button data-temp-delete="${i}" aria-label="항목 삭제">${smallIcon('trash')}</button></div>`).join('')}</div>`,`<button id="feature-close-bottom">닫기</button>`);}

/* ---------- find & replace: rewrites the stored original or translation in place (no new version) */
let findState={target:'original',find:'',replace:'',caseSensitive:false,whole:false};
function findPattern(){const f=findState.find;if(!f)return null;const esc=f.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp(findState.whole?`(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])`:esc,'gu'+(findState.caseSensitive?'':'i'));}
function findTarget(r){return findState.target==='translation'&&r?.translationView?'translation':'original';}
/** Replaces only outside tags when the text carries HTML, so markup and attributes stay intact. */
function replaceText(text,re,to){let count=0;const run=t=>t.replace(re,()=>{count++;return to;});return {text:/<\/?[A-Za-z][^>]*>/.test(text)?text.replace(/(^|>)([^<]*)/g,(m,a,t)=>a+run(t)):run(text),count};}
function findCountText(){const re=findPattern();if(!re||!current)return '찾을 말을 입력하세요.';const tr=findTarget(current)==='translation',n=replaceText(tr?current.translationView.content:current.content,re,'').count;return n?`${n}군데 찾았어요.${!tr&&current.translationView?' 원문만 바뀌고 번역은 그대로예요.':''}`:'찾는 말이 없어요.';}
function findReplaceBody(){const tr=!!current?.translationView,target=findTarget(current);
 return `<div class="stack">${tr?`<div class="row"><span class="grow">바꿀 글</span><div class="seg"><button data-fr-target="original" aria-pressed="${target==='original'}">원문</button><button data-fr-target="translation" aria-pressed="${target==='translation'}">번역문</button></div></div>`:''}${field('찾을 말',`<input id="fr-find" value="${E(findState.find)}" maxlength="2000" autocomplete="off">`)}${field('바꿀 말',`<input id="fr-replace" value="${E(findState.replace)}" maxlength="2000" autocomplete="off">`)}<label class="row switch"><span class="grow">대소문자 구분</span><input id="fr-case" type="checkbox" class="toggle" ${findState.caseSensitive?'checked':''}></label><label class="row switch"><span class="grow">단어 단위로만<small>He를 찾을 때 The는 건너뛰어요</small></span><input id="fr-whole" type="checkbox" class="toggle" ${findState.whole?'checked':''}></label><p id="fr-count" class="hint" role="status">${E(findCountText())}</p></div>`;}
function findReplaceInput(t){if(t.id==='fr-find')findState.find=t.value;else if(t.id==='fr-replace')findState.replace=t.value;else if(t.id==='fr-case')findState.caseSensitive=t.checked;else if(t.id==='fr-whole')findState.whole=t.checked;else return;const el=$('fr-count');if(el)el.textContent=findCountText();}
async function applyFindReplace(){if(!current||busy)return;const re=findPattern();if(!re){say('찾을 말을 입력해 주세요.');return;}const r=records.find(x=>x.id===current.id)||current,tr=findTarget(r)==='translation',res=replaceText(tr?r.translationView.content:r.content,re,findState.replace);if(!res.count){say('찾는 말이 없어요.');return;}
 const next=tr?{...r,translationView:{...r.translationView,content:res.text}}:{...r,content:res.text};await save(next);current=next;render();say(`${res.count}군데 바꿨어요.`);}

/* ---------- per-character translation rules: a free page added under the translation instructions */
let trRulesOwner='',trRulesDraft='';
function ownerOf(chatKey){try{const v=JSON.parse(chatKey||'');return typeof v?.[0]==='string'?v[0]:'';}catch{return '';}}
function rulesOwnerLabel(owner){if(owner.startsWith('character:')){const id=owner.slice(10);const c=characters.find(x=>x.id===id);return c?.name||c?.data?.name||id;}const r=records.find(x=>ownerOf(x.chatId)===owner&&x.characterNames?.length);return r?r.characterNames.join(', '):'그룹 채팅';}
function rulesFor(owner){return String(s.translationRules?.[owner]||'').trim();}
function rulesPreview(owner){const first=rulesFor(owner).split('\n').find(Boolean);return first?first.slice(0,60):'비어 있음';}
function rulesBody(){return `<div class="stack"><p class="hint">${E(rulesOwnerLabel(trRulesOwner))}의 아티클을 번역할 때 번역 지침 아래에 붙어요. 고유명사 표기, 인물 사이의 말투(반말 · 존댓말), 세계관 용어처럼 번역에서 지켜야 할 것을 자유롭게 적어요.</p><textarea id="rules-text" rows="12" maxlength="8000" placeholder="${E('Jane = 제인\nJohn = 존\n\n제인 → 존: 존댓말\n존 → 제인: 반말')}">${E(trRulesDraft)}</textarea></div>`;}
function openRules(owner){if(!owner){say('이 아티클의 캐릭터를 찾지 못했어요.',true);return;}const from=sheet==='more'?'more':'';trRulesOwner=owner;trRulesDraft=s.translationRules?.[owner]||'';sheet='translation-rules';sheetBack=from;render();}
function saveRules(){const text=String($('rules-text')?.value??trRulesDraft).trim().slice(0,8000),next={...(s.translationRules||{})};if(text)next[trRulesOwner]=text;else delete next[trRulesOwner];s.translationRules=next;persist();say(text?'번역 추가 규칙을 저장했어요.':'번역 추가 규칙을 비웠어요.');}
function rulesSettingsBlock(){const active=ownerOf(activeChat()),owners=[...new Set([active,...Object.keys(s.translationRules||{})])].filter(Boolean);
 return `<span class="label">캐릭터별 추가 규칙</span><div class="group">${owners.length?owners.map(o=>`<button class="row" data-tr-rules="${E(o)}"><span class="grow">${E(rulesOwnerLabel(o))}${o===active?' · 지금 채팅':''}<small>${E(rulesPreview(o))}</small></span>${smallIcon('next')}</button>`).join(''):'<p class="hint pad">채팅을 열면 그 캐릭터의 규칙을 적을 수 있어요.</p>'}</div><p class="hint">번역 지침 아래에 붙는 캐릭터별 메모예요. 아티클 화면의 더보기 → 번역 추가 규칙에서도 바로 고칠 수 있어요.</p>`;}

/* ---------- summary-extension check: what memory extensions have registered with ST, and whether the last request carried it */
function usesSTConnection(){return !s.connectionId||s.connectionId==='st-current';}
function lastStoryRequest(){return [...requestCache].reverse().find(r=>r.chatId===chatId&&r.useSillyTavernContext&&!String(r.kind||'').startsWith('번역'))||null;}
function memoryCheckSummary(){const live=(stHost.extensionPrompts?.()||[]).filter(p=>p.memory),last=lastStoryRequest()?.extensionReport?.filter(x=>x.memory)||[];
 if(!live.length&&!last.length)return '등록된 요약 확장 없음';const missing=last.filter(x=>!x.included).length;return `${[...new Set(live.map(p=>p.label.split(' · ')[0]))].join(' · ')||'요약 확장'}${last.length?missing?` · 마지막 생성 ${missing}개 빠짐`:' · 마지막 생성 모두 들어감':''}`;}
function memoryCheckBody(){
 const live=stHost.extensionPrompts?.()||[],req=lastStoryRequest(),report=new Map((req?.extensionReport||[]).map(x=>[x.key,x])),force=new Set(s.forceExtensions||[]);
 const status=x=>!x?'<span class="badge">아직 확인 전</span>':x.forced?'<span class="badge on">직접 넣음</span>':x.included?'<span class="badge on">✓ 들어감</span>':'<span class="badge off">✗ 빠짐</span>';
 const row=p=>{const first=p.text.split('\n').map(x=>x.trim()).find(Boolean)||'';return `<div class="ext-row"><div class="grow"><b>${E(p.label)}</b><small>${E(p.key)} · ${p.text.length.toLocaleString()}자${first?' · '+E(first.slice(0,60)):''}</small></div>${status(report.get(p.key))}<label class="ext-force" title="ST가 넣지 않았을 때 Side Story 요청 앞에 붙여요"><input type="checkbox" class="toggle" data-force-ext="${E(p.key)}" ${force.has(p.key)?'checked':''}><span>직접 넣기</span></label></div>`;};
 const memory=live.filter(p=>p.memory),other=live.filter(p=>!p.memory),h=req?.historyReport;
 const last=req?`<div class="group pad"><p class="hint"><b>마지막 생성</b> · ${E(new Date(req.time).toLocaleString())}</p>${h?`<p class="hint">${E(historyReportText(h))}</p>`:''}${req.extensionReport?.length?'':'<p class="hint">이 요청에서는 확장 프롬프트를 확인하지 못했어요. 0.19.0 이전 요청이거나 텍스트 완성 연결이에요.</p>'}</div>`:'<p class="hint">이 채팅에서 아직 Side Story로 생성하지 않았어요. 생성한 뒤 다시 열면 실제로 들어갔는지 보여 줘요.</p>';
 return `<div class="stack"><p class="hint">요약 확장은 실리태번에 요약 내용을 등록해 두고, 실리태번이 프롬프트를 만들 때 끼워 넣어요. 아래는 지금 등록된 내용과, 마지막 생성 때 실제로 들어갔는지예요.</p>${last}<span class="label">요약 확장</span><div class="group">${memory.length?memory.map(row).join(''):'<p class="hint pad">지금 등록된 요약 확장 내용이 없어요. 요약 확장이 켜져 있다면 본편에서 한 번 대화를 주고받은 뒤 다시 확인해 보세요.</p>'}</div>${other.length?`<details><summary class="label">그 밖의 확장 프롬프트 ${other.length}개</summary><div class="group">${other.map(row).join('')}</div></details>`:''}<p class="hint"><b>직접 넣기</b>를 켜면, 실리태번이 그 내용을 넣지 않았을 때만 Side Story 요청 바로 앞에 붙여요. 이미 들어갔으면 두 번 넣지 않아요.</p></div>`;}
// Reading progress is local to this browser. Keep small marks separate from
// IndexedDB article writes so scrolling cannot overwrite edits or translations.
const readMarks=new Map();
const markKey=id=>'st-sidestory:read:'+id;
let trackedReader=null;
function readMark(id){
 if(!readMarks.has(id)){
  let data;
  try{data=JSON.parse(localStorage.getItem(markKey(id)));}catch{}
  readMarks.set(id,Number.isFinite(data?.time)?data:null);
 }
 return readMarks.get(id);
}
function saveMark(id,mark){
 readMarks.set(id,mark);
 try{if(mark)localStorage.setItem(markKey(id),JSON.stringify(mark));else localStorage.removeItem(markKey(id));}catch{}
}
function untrackReader(){
 const t=trackedReader;if(!t)return;
 t.el.removeEventListener('scroll',t.scroll);
 clearTimeout(t.timer);
 if(t.dirty)saveMark(t.id,t.mark);
 trackedReader=null;
}
function restoreScroll(){
 const t=trackedReader;
 if(!t||t.restored)return;
 const part=t.el.querySelector('.part.current');
 const start=part?.getBoundingClientRect?t.el.scrollTop+part.getBoundingClientRect().top-t.el.getBoundingClientRect().top-8:0;
 const desired=Math.max(0,Number(t.mark[t.key]??start)||0);
 t.el.scrollTop=desired;
 if(!desired||Math.abs(t.el.scrollTop-desired)<2)t.restored=true;
 else t.clamped=t.el.scrollTop;
}
function trackReader(){
 const el=opened&&current&&$('result')&&$('reader'),key=translationShown?'translation':'original';
 if(el&&trackedReader?.el===el&&trackedReader.id===current.id&&trackedReader.key===key)return;
 untrackReader();
 if(!el)return;
 const id=current.id,mark={...readMark(id),time:Date.now(),view:key};
 saveMark(id,mark);
 const t=trackedReader={id,el,key,mark,restored:false,dirty:false};
 t.scroll=()=>{
  if(t!==trackedReader||!t.restored&&el.scrollTop===t.clamped)return;
  t.restored=true;t.mark[key]=el.scrollTop;t.dirty=true;
  clearTimeout(t.timer);t.timer=setTimeout(()=>{saveMark(id,mark);t.dirty=false;},180);
 };
 restoreScroll();el.addEventListener('scroll',t.scroll,{passive:true});
}
function markUnread(){
 if(!current)return;
 untrackReader();saveMark(current.id,null);sheet=sheetBack='';page='archive';render();
}

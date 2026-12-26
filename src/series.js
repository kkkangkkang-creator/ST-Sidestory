const SideSeries=(()=>{
 function branchNote(rows,r,skipSelf=false){
  if(!r)return null;
  const byId=new Map(rows.map(x=>[x.id,x])),seen=new Set();
  let skip=skipSelf;
  for(let x=r;x&&!seen.has(x.id)&&x.seriesId===r.seriesId&&x.chatId===r.chatId;x=byId.get(x.parentId)){
   if(!skip&&x.branchNote)return x;
   // Rewrites point at a version of the same part, not the previous part.
   skip=['regenerate','revise','edit'].includes(x.action);
   seen.add(x.id);
  }
  return null;
 }
 function notes(rows,r){
  return [r?.seriesNote,branchNote(rows,r)?.branchNote].filter(n=>n?.enabled&&n.text).map(n=>n.text).join('\n\n');
 }
 function groups(rows){const map=new Map();for(const r of rows){const key=r.seriesId?'series:'+r.seriesId:'record:'+r.id;if(!map.has(key))map.set(key,[]);map.get(key).push(r);}return [...map.values()];}
 function ordered(rows){const ids=new Set(rows.map(r=>r.id)),children=new Map(),seen=new Set(),out=[];for(const r of [...rows].sort((a,b)=>a.createdAt-b.createdAt)){const key=ids.has(r.parentId)?r.parentId:null;if(!children.has(key))children.set(key,[]);children.get(key).push(r);}function walk(r,depth){if(seen.has(r.id))return;seen.add(r.id);out.push({record:r,depth});for(const child of children.get(r.id)||[])walk(child,depth+1);}for(const r of children.get(null)||[])walk(r,0);for(const r of rows)walk(r,0);return out;}
 /** Survivors of a delete, re-linked so a series stays one line: a deleted part's oldest surviving version takes its place,
  * everything else that hung off a deleted record moves up to its nearest surviving ancestor, and a series left with a
  * single article stops being a series. Returns only the records that changed. */
 function relink(rows,ids){
  const gone=new Set(ids),REPL=new Set(['revise','regenerate','edit']),byId=new Map(rows.map(r=>[r.id,{...r}])),stand=new Map(),changed=new Set();
  for(const x of rows.filter(r=>gone.has(r.id)&&!REPL.has(r.action)).sort((a,b)=>a.createdAt-b.createdAt)){
   const v=[...byId.values()].filter(r=>!gone.has(r.id)&&r.parentId===x.id&&REPL.has(r.action)).sort((a,b)=>a.createdAt-b.createdAt)[0];
   if(!v)continue;if(!v.branchNote&&x.branchNote)v.branchNote=x.branchNote;v.action=x.action;v.baseAction=x.baseAction;v.parentId=x.parentId||null;if(!v.anchor&&x.anchor)v.anchor=x.anchor;if(!v.canon&&x.canon)v.canon=x.canon;stand.set(x.id,v.id);changed.add(v.id);
  }
  const resolve=id=>{for(let g=0;g<500&&id&&gone.has(id);g++)id=stand.get(id)??byId.get(id)?.parentId??null;return id||null;};
  for(const r of byId.values()){if(gone.has(r.id))continue;const p=resolve(r.parentId);
   if(gone.has(r.parentId)&&!r.branchNote){
    const prev=branchNote(rows,r,true);
    if(prev&&gone.has(prev.id)){r.branchNote=prev.branchNote;changed.add(r.id);}
   }
   if(p!==(r.parentId||null)){r.parentId=p;changed.add(r.id);}}
  const members=new Map();for(const r of byId.values())if(!gone.has(r.id)&&r.seriesId)members.set(r.seriesId,[...(members.get(r.seriesId)||[]),r]);
  for(const rest of members.values())if(rest.length===1&&[...gone].some(id=>rows.find(x=>x.id===id)?.seriesId===rest[0].seriesId)){rest[0].seriesId=null;rest[0].seriesTitle=null;changed.add(rest[0].id);}
  return [...changed].map(id=>byId.get(id));
 }
 return {groups,ordered,relink,branchNote,notes};
})();
let seriesSelection=null,continuationMode=null,continuationKnobs=null,pngIncludeInner=false,rewriteMode='revise',rewriteNote='';
function seriesMembers(record){return record?.seriesId?records.filter(r=>r.seriesId===record.seriesId):[];}
function seriesList(rows,{actions=false,picking=false}={}){const byId=new Map(records.map(r=>[r.id,r])),kids=new Map();for(const r of rows)if(r.parentId)kids.set(r.parentId,(kids.get(r.parentId)||0)+1);
 const relation=r=>!r.parentId?'시작':!byId.has(r.parentId)?'원본 삭제됨':kids.get(r.parentId)>1?'갈래':r.action==='continue'?'이어짐':'파생됨';
 return `<div class="series-list">${SideSeries.ordered(rows).map(({record:r,depth})=>{const on=current?.id===r.id,meta=[C.MODE_LABELS[r.mode],relation(r),readMark(r.id)?'':'읽지 않음',r.status==='partial'?'미완료':''].filter(Boolean).join(' · ');return `<div class="series-row${on?' on':''}"><span class="series-no" aria-hidden="true">${depth+1}</span><button ${picking?`data-series-toggle="${E(r.id)}" aria-pressed="${seriesSelection.has(r.id)}"`:`data-open="${E(r.id)}" aria-current="${on?'true':'false'}"`} aria-label="${depth+1}편 ${E(r.title)}"><b>${E(r.title)}</b><small>${E(meta)}</small></button>${picking?`<span class="series-check${seriesSelection.has(r.id)?' on':''}" aria-hidden="true">${seriesSelection.has(r.id)?icon('check'):''}</span>`:''}${actions?`<div class="card-icons"><button data-rename-record="${E(r.id)}" aria-label="제목 바꾸기">${smallIcon('edit')}</button><button data-fav="${E(r.id)}" aria-label="즐겨찾기" aria-pressed="${!!r.favorite}">${smallIcon('star',!!r.favorite)}</button><button data-organize="${E(r.id)}" aria-label="폴더 · 태그">${smallIcon('tag')}</button><button data-delete="${E(r.id)}" aria-label="삭제" ${busy?'disabled':''}>${smallIcon('trash')}</button></div>`:''}</div>`;}).join('')}</div>`;}
async function saveGenerated(record,previous){
 const source=previous&&records.find(r=>r.id===previous.id);
 if(record.action==='continue'&&source&&!source.seriesId){const rootRecord={...source,seriesId:record.seriesId,seriesTitle:record.seriesTitle};await dbOp('batch',[rootRecord,record]);records=[...records.filter(r=>r.id!==source.id&&r.id!==record.id),rootRecord,record];}
 else await save(record);
}
/** Deletes articles and re-links what is left (see SideSeries.relink). Keeps the reader on the same series when it can. */
async function deleteRecords(ids){
 ids=[...new Set(ids)].filter(id=>records.some(r=>r.id===id));if(!ids.length)return 0;
 const removed=new Set(ids),series=current&&removed.has(current.id)?current.seriesId:null,stay=series?records.filter(r=>r.seriesId===series&&!removed.has(r.id)).map(r=>r.id):[],updates=SideSeries.relink(records,ids);
 await dbOp('deleteMany',ids);if(updates.length)await dbOp('batch',updates);
 const changed=new Map(updates.map(r=>[r.id,r]));records=records.filter(r=>!removed.has(r.id)).map(r=>changed.get(r.id)||r);
 if(removed.has(trackedReader?.id))untrackReader();
 for(const id of ids){temporaryByRecord.delete(id);saveMark(id,null);}for(const [mode,r] of workResults)if(removed.has(r.id))workResults.delete(mode);if(removed.has(archiveEditId))archiveEditId=null;for(const id of ids)archiveSelection.delete(id);
 if(current&&removed.has(current.id)){const left=records.filter(r=>stay.includes(r.id)).sort((a,b)=>b.createdAt-a.createdAt)[0];current=left?latestVersion(left):null;if(!current&&page==='create')page='stories';}
 else if(current)current=changed.get(current.id)||current;
 return ids.length;
}
async function deleteSeriesSelection(){if(busy||!seriesSelection?.size||!current)return;const members=seriesMembers(current),order=new Map(SideSeries.ordered(members).map(({record,depth})=>[record.id,depth+1])),ids=[...seriesSelection].filter(id=>order.has(id)),left=members.length-ids.length;
 if(!ids.length)return;const names=[...new Set(ids.map(id=>order.get(id)))].sort((a,b)=>a-b).map(n=>n+'편').join(' · ');
 const note=left<=0?'시리즈의 모든 아티클이 지워져요.':left===1?'남은 아티클 하나는 시리즈에서 풀려 보통 아티클이 돼요.':'남은 아티클은 앞뒤로 다시 이어 붙여요. 지운 아티클의 다음 아티클이 그 앞 아티클에 바로 이어져요.';
 if(!await askConfirm('아티클 삭제',`${names} (${ids.length}개)를 지울까요? 아티클에 붙은 번역도 함께 지워져요. ${note}`,true)){sheet='series';render();return;}
 const n=await deleteRecords(ids);seriesSelection=null;sheet=current?.seriesId?'series':'';render();say(`아티클 ${n}개를 지웠어요.`);}
async function renameRecord(id){const r=records.find(x=>x.id===id);if(!r)return;const name=await askText(r.seriesId?'이 아티클 제목':'제목 바꾸기','제목',r.title||'','저장');const title=String(name||'').trim().slice(0,300);if(!title||title===r.title)return;const next={...(records.find(x=>x.id===id)||r),title};await save(next);if(current?.id===id)current=next;render();}
/** Parts from the first one up to the given part, on the line being read (other branches are left out). */
function partsUpTo(record){const line=partLine(record),at=line.findIndex(r=>r.id===record?.id);return at<0?[record]:line.slice(0,at+1);}
async function createResultChat(fromStart=false){if(busy||!current)return;const record=current,parts=fromStart?partsUpTo(record):[record];busy=true;try{const name=await stHost.createChatFromRecord(record,parts);say('새 채팅을 만들었어요: '+name);globalThis.toastr?.success(parts.length>1?`1편부터 ${parts.length}편까지 아티클을 메시지로 넣어 새 채팅을 만들었어요.`:'아티클을 첫 메시지로 새 채팅을 만들었어요.','Side Story');}finally{busy=false;if(alive)render();}}
async function appendResultToChat(fromStart=false){if(busy||!current)return;const record=current,parts=fromStart?partsUpTo(record):[record];if(!await askConfirm('현재 채팅에 추가',`${parts.length>1?`1편부터 ${parts.length}편까지 `:''}아티클 ${parts.length}개를 캐릭터 메시지로 지금 채팅 맨 끝에 붙여요. 일반 메시지라 이후 대화에서 AI가 기억해요.`))return;busy=true;try{const n=await stHost.appendToCurrentChat(record,parts);say(`채팅에 메시지 ${n}개를 추가했어요.`);globalThis.toastr?.success(`채팅에 메시지 ${n}개를 추가했어요.`,'Side Story');}finally{busy=false;if(alive)render();}}
/* Per-continuation voice options. They start from the part being continued and never touch the composer's own settings. */
const CONTINUE_KNOBS={speak:['speakAsker','innerHonesty','showInnerThoughts'],write:['writeHonesty']};
function continueKnobValues(mode){const keys=CONTINUE_KNOBS[mode==='think'?'speak':mode];if(!keys)return null;const from=current?.settings||{},out={};for(const k of keys)out[k]=continuationKnobs?.[k]??from[k]??s[k];return C.settings({...s,...out});}
function continueKnobs(mode){const v=continueKnobValues(mode);if(!v)return '';const honesty=[['character','캐릭터답게'],['honest','솔직하게']];
 const sel=(label,key,items)=>`<label class="knob" title="${label}"><span>${label}</span><select data-continue-knob="${key}" aria-label="${label}">${items.map(x=>opt(x[0],x[1],v[key])).join('')}</select></label>`;
 if(mode==='write')return `<span class="label">쓰는 방식</span><div class="knobs grid-1">${sel('쓰는 방식','writeHonesty',honesty)}</div>`;
 return `<span class="label">말하기 옵션</span><div class="knobs grid-2">${sel('묻는 사람','speakAsker',[['user',userName()],['outsider','이야기 속 제3자'],['author','작가']])}${sel('말하는 방식','innerHonesty',honesty)}</div><label class="row switch"><span class="grow">속마음 함께 보기<small>답변마다 접어 둔 속마음을 함께 만들어요</small></span><input type="checkbox" class="toggle" data-continue-knob="showInnerThoughts" ${v.showInnerThoughts?'checked':''}></label>`;}
function setContinueKnob(t){const key=t.dataset.continueKnob;continuationKnobs={...(continuationKnobs||{}),[key]:t.type==='checkbox'?t.checked:t.value};}


/* ---------- series synopsis: when the summaries of earlier parts outgrow the budget, the oldest fold into one running synopsis */
const SYNOPSIS_BATCH=60;
function synopsisSystem(o){return `You condense the summaries of earlier parts of an ongoing side story into one running synopsis the writer will rely on. Keep the key events in order, how relationships and situations changed, promises, secrets and unresolved threads, and names exactly as written. Drop scene detail and wording. Write in ${o.language||'the language of the summaries'}, about ${o.digestTokens} tokens, as plain prose paragraphs without headings or lists. Return only the synopsis.`;}
async function summarizeWith(o,cid,system,user,label,maxTokens,nested=false){const counter=stHost.tokenCounter(cid);const text=await sendGeneration({connectionId:cid,messages:[{role:'system',content:system},{role:'user',content:user}],parameters:{maxTokens},nested,streaming:false,runId:H.uuid()},o,label,()=>{},counter);return C.stripReasoning(String(text||''),o.reasoningBlocks).trim();}
/** Returns {upTo,text} when older parts are folded into a synopsis, building or extending the cached one as needed. */
async function seriesSynopsis(conv,o,fallbackCid,counts,nested=false){
 const parts=conv?.parts||[],recaps=conv?.recaps||[];if(parts.length<3)return null;
 const cost=i=>Number(counts?.[i])||Math.ceil(recaps[i].length/2);
 if(recaps.reduce((n,_,i)=>n+cost(i),0)<=o.recapTokens)return null;
 // The newest summaries stay one per part (about 60% of the budget); everything older goes into the synopsis.
 let room=Math.floor(o.recapTokens*0.6),upTo=parts.length;for(let i=parts.length-1;i>=0;i--){if(cost(i)>room)break;room-=cost(i);upTo=i;}
 if(upTo<1)return null;
 const ids=parts.slice(0,upTo).map(r=>r.id),root=records.find(r=>r.id===parts[0].id)||parts[0],cached=root.seriesDigest;
 const fingerprints=recaps.slice(0,upTo).map(t=>textHash(t));
 const prefix=cached?.text&&cached.covers.length<=ids.length&&cached.covers.every((x,i)=>x===ids[i]&&cached.fingerprints?.[i]===fingerprints[i])?cached.covers.length:0;
 if(prefix===ids.length)return {upTo,text:cached.text};
 const cid=o.summaryConnectionId||fallbackCid||'st-current';let text=prefix?cached.text:'';
 try{
  for(let i=prefix;i<upTo;i+=SYNOPSIS_BATCH){
   const end=Math.min(upTo,i+SYNOPSIS_BATCH);say(`이전 아티클 줄거리 정리 중 · ${end}/${upTo}편`);
   const list=recaps.slice(i,end).map((t,k)=>`Part ${i+k+1}: ${t.replace(/\s*\n\s*/g,' ')}`).join('\n');
   text=await summarizeWith(o,cid,synopsisSystem(o),`${text?`<synopsis_so_far>\n${text}\n</synopsis_so_far>\n\n`:''}<part_summaries>\n${list}\n</part_summaries>\n\nReturn the updated synopsis covering parts 1–${end}.`,'이전 아티클 줄거리 정리',o.digestTokens*2+600,nested);
   if(!text)throw new Error('줄거리 정리 응답이 비어 있어요.');
  }
 }catch(e){if(e.name==='AbortError')throw e;say('이전 아티클 줄거리를 정리하지 못해 편별 요약으로 보내요: '+e.message,true);return prefix?{upTo:prefix,text:cached.text}:null;}
 if(controller?.signal.aborted)throw new DOMException('중단됨','AbortError');
 const next={...(records.find(r=>r.id===root.id)||root),seriesDigest:{covers:ids,fingerprints,text,createdAt:Date.now()}};await save(next);if(current?.id===next.id)current=next;
 return {upTo,text};
}
function seriesRoot(record){const line=record?.seriesId?SideSeries.ordered(seriesMembers(record)):[];return line[0]?.record||null;}

/* ---------- hidden summary of one article, and the series synopsis: view, edit, rebuild */
let recapDraft=null;
function recapBody(){const r=current;if(!r)return '';const auto=C.RECAP_MODES.has(r.mode);
 return `<div class="stack"><p class="hint">이어 쓸 때 이 아티클이 컨텍스트에 다 들어가지 못하면 대신 쓰는 요약이에요. 화면에는 보이지 않아요.${auto?'':' 이 형식은 요약을 자동으로 받지 않아서, 비워 두면 글의 앞뒤 일부를 대신 넣어요.'}</p><textarea id="recap-text" rows="8" maxlength="4000" placeholder="무슨 일이 있었고 끝에서 어디까지 왔는지 두세 문장으로">${E(recapDraft??r.recap??'')}</textarea><button id="recap-regen" class="btn quiet" ${busy?'disabled':''}>${icon('refresh')}<span>요약 다시 만들기</span></button><p class="hint">다시 만들기는 설정 → API 연결의 요약용 연결을 써요.</p></div>`;}
async function saveRecap(){if(!current)return;const text=String($('recap-text')?.value??recapDraft??'').trim().slice(0,4000),next={...(records.find(r=>r.id===current.id)||current),recap:text||undefined};await save(next);current=next;recapDraft=null;render();say(text?'요약을 저장했어요.':'요약을 비웠어요.');}
async function regenerateRecap(){if(busy||!current)return;const r=current,o=C.settings(s);busy=true;busyTask='summary';controller=new AbortController();render();
 try{say('요약을 다시 만드는 중…');const text=await summarizeWith(o,o.summaryConnectionId||o.connectionId||'st-current',`Summarize this part of a side story in two to four plain sentences: what happened and where things stand at the end. Write in ${o.language||'the language of the text'}. Return only the summary.`,C.plainText(r).slice(0,200000),'아티클 요약',600);
  if(!text)throw new Error('요약 응답이 비어 있어요.');recapDraft=text.slice(0,4000);if(current?.id===r.id){sheet='recap-edit';}say('새 요약을 받았어요. 확인한 뒤 저장해 주세요.');}
 catch(e){say(e.name==='AbortError'?'요약 만들기를 중단했어요.':e.message,true);}finally{busy=false;busyTask='';controller=null;if(alive)render();}}
function synopsisBox(){const root=seriesRoot(current),d=root?.seriesDigest;
 if(!d?.text)return `<p class="hint">전문이 빠진 아티클의 요약이 ${Number(s.recapTokens).toLocaleString()}토큰을 넘으면, 오래된 편부터 "지금까지의 줄거리"로 정리해 여기에 보여 줘요.</p>`;
 return `<details class="synopsis"><summary>지금까지의 줄거리 · 1~${d.covers.length}편</summary><textarea id="digest-text" rows="10" maxlength="40000">${E(d.text)}</textarea><div class="row"><button id="digest-save" class="btn small quiet">고친 내용 저장</button><button id="digest-clear" class="btn small quiet">지우고 다음에 새로 만들기</button></div></details>`;}
async function saveDigest(clear=false){const root=seriesRoot(current);if(!root?.seriesDigest)return;const base=records.find(r=>r.id===root.id)||root,next=clear?{...base,seriesDigest:undefined}:{...base,seriesDigest:{...base.seriesDigest,text:String($('digest-text')?.value||'').trim().slice(0,40000)}};
 if(!clear&&!next.seriesDigest.text)return;await save(next);if(current?.id===next.id)current=next;render();say(clear?'줄거리를 지웠어요. 다음 이어쓰기 때 새로 만들어요.':'줄거리를 저장했어요.');}

// A local note follows continuations. A new version copies the local note once
// so subsequent edits to the original cannot redirect its sibling's storyline.
function noteEditor(){
 const r=current,branch=SideSeries.branchNote(records,r,true),source=branch?.branchNote;
 const editor=(key,label,note,hint)=>`<section class="stack">
  <label class="row switch"><span class="grow">${label}<small>${E(hint)}</small></span>
  <input type="checkbox" class="toggle" id="note-${key}-enabled" ${note?.enabled===false?'':'checked'} aria-label="${label} 사용"></label>
  <textarea id="note-${key}" rows="4" aria-label="${label}" placeholder="계속 유지할 설정이나 전개 방향을 적어 주세요.">${E(note?.text||'')}</textarea></section>`;
 return ['시리즈 작가 노트',`<div class="stack">
  ${editor('series','시리즈 전체',r.seriesNote,'이 시리즈의 모든 갈래에 공통으로 적용해요.')}
  ${editor('branch','이 아티클부터',r.branchNote,'이 버전과 여기서 이어지는 갈래에만 더해요.')}
  ${source?`<details><summary>앞에서 이어받은 갈래 노트 · ${source.enabled?'사용 중':'꺼짐'}</summary><p class="note-source">${E(source.text)}</p></details><p class="hint">이곳에 적으면 앞의 갈래 노트를 대신해요. 비우고 켜면 다시 이어받고, 끄면 이곳부터 제외해요.</p>`:''}
  <p class="hint">이어쓰기와 다시 쓰기에 적용해요. 본편 채팅이나 다른 시리즈에는 들어가지 않아요.</p></div>`,
  `<button class="btn primary wide" data-note-save="1" ${busy?'disabled':''}>저장</button>`];
}
async function saveNotes(){
 if(!current||busy||sheet!=='notes')return;
 const r=current,read=key=>C.cleanNote({text:$('note-'+key).value,enabled:$('note-'+key+'-enabled').checked});
 const seriesNote=read('series'),branchNote=read('branch');
 const rows=r.seriesId?seriesMembers(r):[r];
 await saveMany(rows.map(row=>({...row,seriesNote,...(row.id===r.id?{branchNote}:{})})));
 if(current?.id===r.id){sheet=sheetBack='';render();say('작가 노트를 저장했어요.');}
}
// Include every version once. Link it to the exact record it came from.
function seriesDocument(rows,format){
 const order=SideSeries.ordered(rows).map(x=>x.record),numbers=new Map(order.map((r,i)=>[r.id,i+1]));
 const md=format==='md',title=order[0]?.seriesTitle||'Side Story';
 const sections=[(md?'# ':'')+title];
 for(const r of order){
  const parent=numbers.get(r.parentId);
  const relation=parent?'#'+parent+'에서 '+({continue:'이어쓰기',regenerate:'새로 쓰기',revise:'고쳐 쓰기',edit:'직접 편집'}[r.action]||'파생'):'시작';
  const text=C.plainText(r);
  sections.push((md?'## ':'')+'#'+numbers.get(r.id)+' · '+r.title+'\n\n'+relation+' · '+kindLabel(r.mode)+'\n\n'+text);
 }
 return sections.join(md?'\n\n---\n\n':'\n\n──────────\n\n')+'\n';
}
function exportSeries(format){
 if(!current?.seriesId||!['txt','md'].includes(format))return;
 const filename=(current.seriesTitle||'Side Story').replace(/[\\/:*?"<>|]/g,'_').slice(0,70);
 const doc=seriesDocument(seriesMembers(current),format);
 download(filename+'.'+format,(format==='txt'?'\uFEFF':'')+doc,format==='txt'?'text/plain;charset=utf-8':'text/markdown;charset=utf-8');
}

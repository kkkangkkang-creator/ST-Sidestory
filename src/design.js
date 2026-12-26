let settingsTab='',promptTab='story',referenceBook='';
function currentCardView(){return characters.map(c=>`<span class="st-current-card">${c.avatar?`<img src="${E(SillyTavern.getContext().getThumbnailUrl?.('avatar',c.avatar)||'') }" alt="" loading="lazy">`:''}<span><b>${E(H.character(c).name)}</b><small>${E(c.id)}</small></span></span>`).join('');}
/** One titled block inside a settings page. */
function settingsSection(title,body,note=''){return `<section class="settings-block">${title?`<h2 class="label">${title}</h2>`:''}${note?`<p class="hint">${note}</p>`:''}<div class="stack">${body}</div></section>`;}
function tokenFields(){
 if(usesSTContext())return '<p class="hint">컨텍스트와 최대 출력은 실리태번 RP 프리셋을 따라요.</p>';
 const source=s.mode==='facet'?'다면은 현재 실리태번 연결에서도 Side Story가 직접 요청을 만들어요.':'별도 연결에서는 Side Story가 참고 자료와 요청을 합쳐요.';
 return `<span class="label">토큰 한도</span><p class="hint">${source}</p>
 ${field('참고 자료 한도 · 토큰',`<input data-setting="contextBudget" type="number" min="1000" max="1000000" value="${s.contextBudget}">`)}
 ${field('전체 입력 최대 · 추정 토큰',`<input data-setting="inputMaxTokens" type="number" min="1000" max="1000000" value="${s.inputMaxTokens}">`)}
 ${field('최대 출력 · 토큰',`<input data-setting="maxTokens" type="number" min="512" max="200000" value="${s.maxTokens}">`)}`;
}
function generationSettings(){
 const heading=usesSTContext()?'':'<span class="label">아티클 요약</span>';
 return settingsSection('',tokenFields()+heading+`
 ${field('편별 요약 한도 · 토큰',`<input type="number" data-setting="recapTokens" min="300" max="100000" step="100" value="${s.recapTokens}">`)}
 ${field('지금까지의 줄거리 길이 · 토큰',`<input type="number" data-setting="digestTokens" min="100" max="8000" step="50" value="${s.digestTokens}">`)}
 <p class="hint">이어 쓸 때 본문이 다 들어가지 않는 이전 편은 요약으로 넣어요. 편별 요약의 합이 한도를 넘으면 요약용 연결로 오래된 편을 ‘지금까지의 줄거리’로 묶어요. 저장한 줄거리에는 새로 밀려난 편만 추가해요.</p>`);
}
function settingsContent(){switch(settingsTab){
case 'connections':return settingsSection('','<button id="refresh" class="btn small quiet">연결 목록 새로고침</button>'+generationConnection()+field('요약용 API 연결',select('summaryConnectionId',[['','생성용 연결과 동일'],...connections.map(c=>[c.id,c.name+' · '+(c.model||c.provider)])]))+field('번역용 API 연결',select('translationConnectionId',[['','생성용 연결과 동일'],...connections.map(c=>[c.id,c.name+' · '+(c.model||c.provider)])])),'현재 ST 연결에서는 본편 프리셋의 Chat History에 대화와 아티클을 넣어요. 작성 지시와 요청은 그 안의 마지막 유저 입력이 돼요. 본편 채팅에는 저장하지 않아요. 별도 연결 프로필은 Side Story가 참고 자료를 직접 조립해요.');
case 'generation':return generationSettings();
case 'translation':return settingsSection('',translationSettings().replace('<h2>번역</h2>','')+rulesSettingsBlock(),'원문은 그대로 두고, 같은 아티클 안에서 번역으로 바꿔 볼 수 있어요.');
case 'reasoning':return settingsSection('',`<div class="group">${s.reasoningBlocks.map((b,i)=>`<label class="row switch"><span class="grow"><code>&lt;${E(b.name)}&gt;</code>${b.builtin?'<small>기본 블록 · 끌 수만 있어요</small>':''}</span>${b.builtin?'':`<button data-reasoning-delete="${i}" class="icon-btn" title="목록에서 빼기" aria-label="&lt;${E(b.name)}&gt; 빼기">${smallIcon('trash')}</button>`}<input type="checkbox" class="toggle" data-reasoning-toggle="${i}" ${b.enabled?'checked':''} aria-label="&lt;${E(b.name)}&gt; 지우기"></label>`).join('')}</div><div class="add-row"><input id="reasoning-name" placeholder="블록 이름 (예: cot, analysis)" autocomplete="off" spellcheck="false"><button id="reasoning-add" class="btn small primary">추가</button></div>`,'프리셋이 본문 앞뒤에 쓰게 하는 추론 블록을 저장하기 전에 지워요. 태그 이름만 적으면 &lt;이름&gt;…&lt;/이름&gt;을 통째로 지우고, 지운 내용은 아티클 · 이어쓰기 · 번역 어디에도 남지 않아요.');
case 'reading':return settingsSection('분석 · 스토리 · 말하기 · 쓰기',`<div class="stack">${viewerControls()}</div>`,'글의 모양만 바뀌고 저장된 원문은 그대로예요.')+settingsSection('HTML',`<div class="stack">${viewerControls(true)}</div>`,'기본은 HTML 자체의 스타일을 따라요.');
case 'data':return settingsSection('백업',`<p class="hint">아티클은 이 브라우저에만 저장돼요. 기기를 옮기거나 브라우저 데이터를 지우기 전에 백업해 주세요.</p><div class="btn-row"><button id="backup" class="btn small quiet">${smallIcon('download')}<span>백업 내보내기</span></button><button id="restore" class="btn small quiet" ${busy?'disabled':''}>백업 가져오기</button></div><input id="import-file" type="file" accept=".json" hidden><div class="group">${`<label class="row switch"><span class="grow">생성 설정도 함께 복원<small>끄면 아티클과 폴더만 가져와요</small></span><input id="restore-settings" type="checkbox" class="toggle"></label>`}</div>`,'브라우저 데이터를 지우기 전에 백업해 주세요. 요청 캐시와 API 키는 백업에 들어가지 않아요.')+settingsSection('요청 캐시','<button id="clear-requests" class="btn small quiet">요청 캐시 지우기</button>','보관함의 아티클은 지우지 않아요.');
}return '';}

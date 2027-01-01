/** SillyTavern adapter. Chat creation is an explicit user action. */
export function createSTHost({context = () => globalThis.SillyTavern.getContext(), world = {}, state = {}, services = {}, personasApi = {}, openaiApi = {}, sseApi = {}, fetcher = globalThis.fetch} = {}) {
    let running = null;
    const cleanups = [];
    const get = () => context();
    const abortError = () => new DOMException('중단됨', 'AbortError');
    const check = signal => { if (signal?.aborted) throw abortError(); };
    function currentChatId() {
        const c = get();
        const id = c.getCurrentChatId?.() ?? c.chatId;
        if (id == null || id === '') return '';
        const owner = c.groupId != null ? 'group:' + c.groupId : 'character:' + (c.characters?.[c.characterId]?.avatar || c.characterId || '');
        return JSON.stringify([owner, String(id)]);
    }
    function card(row) { return {...row, id: String(row.avatar), data: row.data || row}; }
    function cards() { return (get().characters || []).filter(x => x.avatar).map(card); }
    function players() {
        const c=get(), p=c.powerUserSettings || {};
        const rows=Object.entries(p.personas || {}).map(([id,name])=>({id,name,data:{name,description:p.persona_descriptions?.[id]?.description || ''}}));
        if (!rows.length && (c.name1 || p.persona_description)) rows.push({id:'current',name:c.name1||'사용자',data:{name:c.name1||'사용자',description:p.persona_description||''}});
        return rows;
    }
    function currentPersona() {
        const c=get(),p=c.powerUserSettings||{};
        const id=state.user_avatar || c.userAvatar || c.chatMetadata?.persona;
        if(players().some(x=>x.id===id))return id;
        const matches=players().filter(x=>x.name===c.name1);return matches.length===1?matches[0].id:'';
    }
    function linked() {
        const c=get(), group=c.groups?.find(x=>String(x.id)===String(c.groupId));
        if(c.groupId!=null) return (group?.members||[]).filter(id=>cards().some(x=>x.id===id));
        const row=c.characters?.[c.characterId];return row?.avatar?[row.avatar]:[];
    }
    function books() {
        const names=get().getWorldInfoNames?.() ?? world.world_names;
        if(!Array.isArray(names)) throw new Error('월드인포 목록을 불러오지 못했어요. 실리태번 버전과 월드인포 모듈을 확인해 주세요.');
        const c=get(), p=c.powerUserSettings||{}, connected=new Set([
            ...(world.selected_world_info || []),c.chatMetadata?.world_info,p.persona_description_lorebook,
            ...linked().map(id=>cards().find(x=>x.id===id)?.data?.extensions?.world),
            ...linked().flatMap(id=>world.world_info?.charLore?.find(x=>x.name===id.replace(/\.[^.]+$/, ''))?.extraBooks||[]),
        ].filter(Boolean));
        return names.map(name=>({id:name,name,enabled:true,isGlobal:connected.has(name)}));
    }
    // Remote 0.7.x applies room exclusions at WORLDINFO_ENTRIES_LOADED.
    // Direct book reads skip that event. Ignore saved rooms when Remote is unloaded.
    function remoteRoom() {
        if(typeof globalThis.remoteReleaseCard!=='function')return;
        const c=get(), id=c.getCurrentChatId?.()??c.chatId;
        const owner=c.groupId!=null?'group:'+c.groupId:c.characters?.[c.characterId]?.avatar;
        if(id&&owner)return c.extensionSettings?.stRemote?.rooms?.[JSON.stringify([owner,id])];
    }
    function remoteExcludedBooks() {
        const names=remoteRoom()?.excluded;
        return Array.isArray(names)?names:[];
    }
    function currentChat() {
        const c=get();let summary=typeof c.chatMetadata?.summary==='string'?c.chatMetadata.summary:'';
        if(!summary) for(let i=(c.chat?.length||0)-1;i>=0;i--) { if(typeof c.chat[i]?.extra?.memory==='string' && !c.chat[i].is_system) {summary=c.chat[i].extra.memory;break;} }
        let lore=[];try{lore=books().filter(x=>x.isGlobal).map(x=>x.id);}catch{}
        return {id:currentChatId(),name:String(c.getCurrentChatId?.()??c.chatId??'현재 채팅'),mode:'roleplay',connectionId:'st-current',characterIds:linked(),personaId:currentPersona(),metadata:{summary,activeLorebookIds:lore,remoteExcluded:[...remoteExcludedBooks()]}};
    }
    function messages() {
        // ids are indexes in the full ST chat so series anchors can address them.
        return (get().chat||[]).map((m,i)=>[m,i]).filter(([m])=>!m.is_system).map(([m,i])=>({id:String(i),role:m.is_user?'user':m.name||'assistant',content:String(m.mes||''),characterId:m.original_avatar||'',extra:{hiddenFromAI:!!m.extra?.hiddenFromAI,hiddenFromUser:!!m.extra?.hiddenFromUser}}));
    }
    /** The latest message visible to the model: the canon point a new side story starts from. */
    function currentAnchor() {
        const chat=get().chat||[];
        for(let i=chat.length-1;i>=0;i--)if(!chat[i]?.is_system)return {index:i,sendDate:String(chat[i].send_date??''),name:String(chat[i].name??'')};
        return null;
    }
    /** Finds an anchor again after edits/deletions shifted indexes. -1 when it no longer exists. */
    function resolveAnchor(anchor) {
        if(!anchor||!Number.isInteger(anchor.index))return -1;
        const chat=get().chat||[],same=m=>m&&String(m.send_date??'')===anchor.sendDate&&String(m.name??'')===anchor.name;
        if(same(chat[anchor.index]))return anchor.index;
        if(anchor.sendDate)for(let i=chat.length-1;i>=0;i--)if(same(chat[i]))return i;
        return -1;
    }
    // ---- RP preset for Side Story generations (current API's preset manager) ----
    function presetManager() { try { return get().getPresetManager?.() || null; } catch { return null; } }
    function presetNames() { const pm = presetManager(); try { return pm ? [...new Set(pm.getAllPresets().filter(Boolean))] : []; } catch { return []; } }
    function currentPresetName() { try { return presetManager()?.getSelectedPresetName() || ''; } catch { return ''; } }
    /**
     * Runs fn with the named preset active, then restores the previous one even on failure or abort.
     * Main-chat sending is disabled meanwhile so an RP turn never goes out with the Side Story preset.
     */
    async function withPreset(name, fn) {
        if (!name) return fn();
        const pm = presetManager(), c = get();
        if (!pm) throw new Error('실리태번 프리셋 관리자를 찾지 못했어요. "현재 프리셋 따르기"로 바꿔 주세요.');
        if (pm.getSelectedPresetName() === name) return fn();
        const value = pm.findPreset(name);
        if (value === undefined || value === null) throw new Error(`프리셋 "${name}"을 찾지 못했어요. 이름이 바뀌었거나 다른 API의 프리셋일 수 있어요.`);
        const previous = pm.getSelectedPreset();
        c.deactivateSendButtons?.();
        try {
            await pm.selectPreset(value);
            return await fn();
        } finally {
            try { await pm.selectPreset(previous); } catch (e) { console.warn('[Side Story] could not restore preset', e); }
            c.activateSendButtons?.();
        }
    }
    // ---- Side Story turn shaping inside ST's own prompt assembly ----
    let pending=null;
    const INTERCEPTOR='sideStoryGenerateInterceptor';
    /**
     * generate_interceptor: trims ST's chat copy before the preset assembles history.
     * plan = {limit:number|null, anchor:{index,sendDate,name}|null, exclude:boolean, append:[{role,content}]}
     * append: earlier Side Story parts, added after the (trimmed) RP history as real chat messages.
     */
    function interceptHistory(chat,type) {
        const plan=pending?.history;
        if(!plan||type!=='quiet'||!Array.isArray(chat))return;
        const report={before:chat.length,anchor:null};
        if(plan.canonMode)report.canonMode=plan.canonMode;
        let keep=chat.map((_,k)=>k);
        if(plan.exclude)keep=[];
        else {
            if(plan.anchor){
                const all=get().chat||[],visible=[];
                all.forEach((m,i)=>{if(!m?.is_system||Array.isArray(m?.extra?.tool_invocations))visible.push(i);});
                const cut=resolveAnchor(plan.anchor);
                report.anchor=cut>=0&&visible.length===chat.length?'applied':'missing';
                if(report.anchor==='applied')keep=keep.filter(k=>visible[k]<=cut);
                else if(plan.strictAnchor)keep=[];
            }
            if(Number.isInteger(plan.limit)&&plan.limit>=0)keep=keep.slice(Math.max(0,keep.length-plan.limit));
        }
        const set=new Set(keep);
        for(let k=chat.length-1;k>=0;k--)if(!set.has(k))chat.splice(k,1);
        report.after=chat.length;
        if(plan.input){
            const c=get(),expand=t=>typeof c.substituteParams==='function'?c.substituteParams(t):t;
            const add=(user,mes)=>chat.push({name:String(user?c.name1||'User':c.name2||'Assistant'),is_user:user,is_system:false,mes,send_date:new Date().toISOString(),extra:{sideStory:true}});
            // Only the copy ST hands its interceptors is touched. Keep the real chat and preset untouched.
            pending.historyTurns=chat.map(m=>({content:String(m.mes||'')}));
            for(const row of plan.append||[])add(false,row.content);
            report.appended=plan.append?.length||0;
            const refs=[];
            if(plan.manual?.trim())refs.push('[Summary]\n'+plan.manual.trim());
            const entries=(plan.lore||[]).filter(b=>b.entries.length);
            if(entries.length)refs.push('<world_info>\n'+JSON.stringify(entries)+'\n</world_info>');
            if(refs.length){pending.loreText=expand(refs.join('\n\n'));add(false,pending.loreText);}
            pending.input=expand(plan.input);
            add(true,pending.input);
            for(const row of pending.auxiliaryTurns)add(row.role==='user',expand(row.content));
            pending.historyReport=report;
            return;
        }
        if(Array.isArray(plan.append)&&plan.append.length){
            const c=get(),date=new Date().toISOString();
            for(const m of plan.append){
                const user=m.role==='user';
                chat.push({name:user?String(c.name1||'User'):String(m.name||c.name2||'Assistant'),is_user:user,is_system:false,send_date:date,mes:String(m.content??''),extra:{sideStory:true}});
            }
            report.appended=plan.append.length;
        }
        pending.historyReport=report;
        // Kept so the history can be put back if another prompt rewriter drops it (see shapePrompt).
        const names=new Set(chat.map(m=>m?.name).filter(Boolean)),prefix=names.size>2;
        pending.historyTurns=chat.map(m=>({role:m?.is_user?'user':'assistant',content:(prefix&&m?.name?m.name+': ':'')+String(m?.mes??'')})).filter(m=>m.content.trim());
    }
    const textOf=m=>typeof m?.content==='string'?m.content:Array.isArray(m?.content)?m.content.map(p=>p?.text||'').join(''):'';
    /**
     * CHAT_COMPLETION_PROMPT_READY: the quiet prompt arrives as a system message (possibly squashed into the
     * preset's post-history text). Split it out and make it the final user turn, as if the user sent it.
     */
    /** Lines of plain dialogue from the last turns, used to tell whether the history reached the prompt at all. */
    function historyProbes(turns){
        const out=[];
        for(const m of turns.slice(-3)){
            const lines=String(m.content).replace(/^[^:\n]{1,60}:\s*/,'').split('\n').map(x=>x.trim()).filter(x=>x.length>=12&&!/[<>\[\]{}|]/.test(x)).sort((a,b)=>b.length-a.length);
            if(lines[0])out.push(lines[0].slice(0,40));
        }
        return out;
    }
    function restoreHistory(chat){
        const turns=pending?.historyTurns;
        if(!Array.isArray(turns)||!turns.length)return;
        const probes=historyProbes(turns);
        if(!probes.length||chat.some(m=>probes.some(p=>textOf(m).includes(p))))return;
        let at=chat.length;for(let i=chat.length-1;i>=0;i--)if(textOf(chat[i]).includes(pending.marker)){at=i;break;}
        chat.splice(at,0,...turns.map(m=>({role:m.role,content:m.content})));
        pending.meta={...pending.meta,historyRestored:turns.length};
    }
    // Memory/summary extensions register their text with ST (setExtensionPrompt); ST adds it to every prompt it builds.
    const EXTENSION_LABELS=[[/^long_memory_main$/,'코끼리를 생각하지마 · 장기기억'],[/^long_memory_anchor$/,'코끼리를 생각하지마 · 앵커'],[/^long_memory_recall$/,'코끼리를 생각하지마 · 회상'],[/^memoria_ledger$/,'Memoria · 장부'],[/^memoria_archive$/,'Memoria · 고정 장부'],[/^1_memory$/,'내장 요약 (Summarize)'],[/^qvink_memory/,'Qvink Memory'],[/^2_floating_prompt$/,'작가 노트'],[/^DEPTH_PROMPT/,'캐릭터 깊이 프롬프트'],[/^3_vectors/,'벡터 검색'],[/^customDepthWI/,'월드인포 (깊이)']];
    function extensionPrompts(){
        const raw=get().extensionPrompts||{};
        return Object.entries(raw).filter(([,p])=>typeof p?.value==='string'&&p.value.trim()).map(([key,p])=>({key,label:(EXTENSION_LABELS.find(([re])=>re.test(key))||[])[1]||key,text:p.value,memory:/^(long_memory|memoria|1_memory|qvink_memory)/.test(key)}));
    }
    // Separate profiles bypass ST's prompt assembly. Read only registered memory
    // prompts and expand macros at capture time, never when replaying a snapshot.
    function profileMemories() {
        const c=get();
        return extensionPrompts().filter(p=>p.memory).map(({key,text})=>({
            key, text:typeof c.substituteParams==='function'?c.substituteParams(text):text
        })).filter(m=>typeof m.text==='string'&&m.text.trim());
    }
    /** A few distinctive lines of a text, used to tell whether it reached the final prompt (macros and markup make exact matching unreliable). */
    function probesOf(text){return String(text).split('\n').map(x=>x.trim()).filter(x=>x.length>=12&&!/[<>{}\[\]|]/.test(x)).sort((a,b)=>b.length-a.length).slice(0,3).map(x=>x.slice(0,40));}
    function reported(text,full){const probes=probesOf(text);return probes.length?probes.some(p=>full.includes(p)):full.includes(String(text).trim().slice(0,40));}
    /** Checks what reached the final prompt, and adds the extension texts the user asked to force in when ST left them out. */
    function auditPrompt(chat){
        const full=()=>chat.map(textOf).join('\n'),c=get(),force=new Set(pending.forceExtensions||[]);
        const report=[];
        for(const p of extensionPrompts()){
            let included=reported(p.text,full()),forced=false;
            if(!included&&force.has(p.key)){
                let at=-1;for(let i=chat.length-1;i>=0;i--)if(textOf(chat[i]).includes(pending.marker)){at=i;break;}
                if(at>=0&&typeof chat[at].content==='string'){const text=typeof c.substituteParams==='function'?c.substituteParams(p.text):p.text;chat[at]={...chat[at],content:`<memory source="${p.label.replace(/"/g,'')}">\n${text.trim()}\n</memory>\n\n`+chat[at].content};included=forced=true;}
            }
            report.push({key:p.key,label:p.label,memory:p.memory,length:p.text.length,included,forced});
        }
        pending.extensionReport=report;
        coverDroppedParts(chat);
        const turns=pending.historyTurns;
        if(Array.isArray(turns)&&pending.historyReport){const text=full(),bare=t=>String(t.content).replace(/^[^:\n]{1,60}:\s*/,''),checked=turns.filter(t=>probesOf(bare(t)).length);if(checked.length)pending.historyReport={...pending.historyReport,checked:checked.length,found:checked.filter(t=>reported(bare(t),text)).length};}
    }
    /** Earlier Side Story parts ride in the chat history; ST drops the oldest when the context is full. Those get their summary in the request instead. */
    function coverDroppedParts(chat){
        const plan=pending.history,parts=(plan?.append||[]).filter(m=>m.role==='assistant');
        if(!parts.length||!pending.historyReport)return;
        const text=chat.map(textOf).join('\n'),dropped=[];
        parts.forEach((m,i)=>{const probes=probesOf(m.content);if(!(probes.length?probes.every(x=>text.includes(x)):text.includes(String(m.content).trim().slice(0,40))))dropped.push(i);});
        pending.historyReport={...pending.historyReport,parts:{total:parts.length,full:parts.length-dropped.length,summarized:dropped.length}};
        if(!dropped.length)return;
        let at=-1;for(let i=chat.length-1;i>=0;i--)if(textOf(chat[i]).includes(pending.marker)){at=i;break;}
        if(at<0||typeof chat[at].content!=='string')return;
        const recaps=plan.recaps||[],lines=[],digest=plan.digest,upTo=digest?.text?Number(digest.upTo)||0:0;let room=Number(plan.recapBudget)||3000,skipped=0;const costs=plan.recapTokens||[];
        // Newest first, so the parts nearest the request keep their summary if room runs out.
        for(const i of [...dropped].reverse()){if(i<upTo)continue;let t=String(recaps[i]||'').trim().replace(/\s*\n\s*/g,' ')||'(no summary)';if(t.length>700)t=t.slice(0,700)+'…';const cost=Number(costs[i])||Math.ceil(t.length/2);if(cost>room){skipped++;continue;}room-=cost;lines.unshift(`${i+1}. ${t}`);}
        if(skipped)lines.unshift(`(${skipped} earlier part${skipped>1?'s':''} omitted)`);
        if(upTo&&dropped.some(i=>i<upTo))lines.unshift(`Parts 1–${upTo}, story so far: ${String(digest.text).trim()}`);
        chat[at]={...chat[at],content:`OOC: Side Story so far — earlier parts that did not fit in the chat history, summarized:\n${lines.join('\n')}\n\n`+chat[at].content};
    }
    // ST has already placed preset blocks and trimmed the history. Never relocate the user
    // input past the post-history instructions or reinsert trimmed dialogue.
    // Only touch recognized memory blocks in ST's assembled copy. Never update
    // extensionPrompts, chat metadata or the active preset to switch timelines.
    function isolateMemories(chat,p,extensions){
        if(!Array.isArray(p.history.memories))return;
        const values=extensions.filter(e=>e.memory).map(e=>e.text).sort((a,b)=>b.length-a.length);
        const live=currentChat().metadata.summary;
        const dialogue=new Set(p.historyTurns.map(t=>t.content));
        for(let i=chat.length-1;i>=0;i--){
            const row=chat[i];
            if(typeof row.content!=='string'||row.content.includes(p.input)||row.content.startsWith('[Article ')||dialogue.has(row.content))continue;
            let content=row.content;
            if(row.role==='system'&&live&&content.trim()===live.trim())content='';
            for(const value of values){
                if(content.trim()===value.trim())content='';
                else if(row.role==='system'){
                    const trimmed=value.trim();
                    if(trimmed.length>=8)content=content.replaceAll(value,'');
                    else content=content.split('\n').filter(line=>line.trim()!==trimmed).join('\n');
                }
            }
            if(content!==row.content){
                if(content.trim())chat[i]={...row,content};
                else chat.splice(i,1);
            }
        }
    }
    // Exact spans in the captured prompt. Keep offsets instead of additional
    // copies of cards, dialogue and private memory in the request cache.
    function inspectSources(p,chat){
        const rows=chat.map(textOf),plan=p.history,groups={};
        const find=(key,values)=>{
            const spans=[];
            for(const value of new Set(values)){
                if(!value||typeof value!=='string'||!value.trim())continue;
                const i=rows.findIndex(t=>t.includes(value));
                if(i<0)continue;
                spans.push([i,rows[i].indexOf(value),value.length]);
            }
            groups[key]=spans;
        };
        const ids=linked();
        find('card',cards().filter(x=>ids.includes(x.id)).flatMap(x=>['description','personality','scenario','mes_example'].map(k=>x.data[k])));
        find('persona',players().filter(x=>x.id===currentPersona()).map(x=>x.data.description));
        find('lore',plan.lore?.flatMap(b=>b.entries.map(e=>JSON.stringify(e)))||p.loreContents||[]);
        find('dialogue',p.historyTurns.map(t=>t.content));
        find('summary',[plan.manual,plan.summary,...(p.memories||[]).map(m=>m.text)]);
        find('article',(plan.append||[]).map(t=>t.content));
        find('recap',rows.filter(t=>t.startsWith('[Article summaries]')));
        find('input',[p.input]);
        return groups;
    }
    async function auditHistory(data,signal){
        const p=pending,plan=p.history,chat=data.chat,c=get();
        if(!p.input||!p.historyReport)throw Error('ST가 채팅 기록을 구성하지 못했어요. 확장을 새로고침해 주세요.');
        const extensions=extensionPrompts().map(e=>({...e,text:c.substituteParams?c.substituteParams(e.text):e.text}));
        isolateMemories(chat,p,extensions);
        const contains=(m,value)=>textOf(m).replace(/\r/g,'').includes(value.replace(/\r/g,''));
        const at=chat.findLastIndex(m=>m.role==='user'&&contains(m,p.input));
        if(at<0)throw Error('요청이 채팅 기록에서 빠졌어요. 프리셋의 Chat History와 컨텍스트 한도를 확인해 주세요.');
        const before=chat.slice(0,at),report=p.historyReport;
        if(p.loreText&&!before.some(m=>contains(m,p.loreText)))throw Error('선택한 월드인포 또는 요약이 컨텍스트에 들어가지 않아요. 항목을 줄여 주세요.');
        if(plan.append?.length&&!before.some(m=>textOf(m).includes('[Article '+plan.append.length+']\n')))throw Error('바로 앞 아티클이 빠졌어요. 입력 한도를 늘리거나 참고 자료를 줄여 주세요.');
        const full=chat.map(textOf).join('\n'),force=new Set(p.forceExtensions);
        const refs=[];
        const push=(label,t)=>{
            const value=String(t||'').trim();
            if(!value||full.includes(value)||refs.some(r=>r.content.includes(value)))return false;
            refs.push({role:'assistant',content:'['+label+']\n'+value});return true;
        };
        p.memories=plan.memories||[];
        p.extensionReport=extensions.map(x=>{
            const text=x.text;
            if(x.memory&&Array.isArray(plan.memories)){
                const saved=plan.memories.find(m=>m.key===x.key);
                return {key:x.key,label:x.label,memory:true,length:saved?.text.length||0,included:!!saved,forced:false};
            }
            const found=reported(text,full);
            const forced=!found&&force.has(x.key)&&push(x.label,text);
            if(x.memory&&(found||forced))p.memories.push({key:x.key,text});
            return {key:x.key,label:x.label,memory:x.memory,length:x.text.length,included:found||forced,forced};
        });
        for(const m of plan.memories||[])push('Chat summary',m.text);
        if(plan.summary&&!reported(plan.summary,full))push('Chat summary',plan.summary);
        const parts=plan.append||[],retained=parts.map((m,i)=>before.findIndex(r=>r.role==='assistant'&&textOf(r).includes('[Article '+(i+1)+']\n')));
        let lost=retained.findIndex(i=>i>=0);
        if(lost<0)lost=parts.length;
        const counter=tokenCounter('st-current');
        const max=Number(c.chatCompletionSettings?.openai_max_context),out=Number(c.chatCompletionSettings?.openai_max_tokens)||0;
        let room=Number.isFinite(max)&&max>out&&(lost||refs.length)?max-out-await counter.messages(chat)-32:Infinity;
        if(refs.length)room-=await counter.messages(refs);
        // When ST has packed the context, trade only old articles for recaps.
        // Leave the latest article and every preset row in place.
        const remove=[];
        const target=lost?Math.min(plan.recapBudget||3000,(await counter.text(plan.recaps.slice(0,lost).join('\n')))+24):0;
        while(room<target&&lost<parts.length-1&&retained[lost]>=0){
            const idx=retained[lost++];
            remove.push(idx);room+=await counter.text(textOf(chat[idx]));retained[lost-1]=-1;
        }
        if(room<0&&refs.length)throw Error('요약이 들어갈 자리가 부족해요. 컨텍스트 한도나 직접 넣기 설정을 확인해 주세요.');
        let budget=Math.min(room-16,plan.recapBudget||3000);
        if(lost&&budget>0){
            const digest=await plan.summarize?.(lost);
            check(signal);
            const lines=[];let covered=0;
            if(digest?.text){
                const line='1–'+digest.upTo+'. '+digest.text;
                const cost=await counter.text(line)+2;
                if(cost<=budget){lines.push(line);budget-=cost;covered=digest.upTo;}
            }
            const recent=[];
            for(let i=lost-1;i>=covered;i--){
                const line=(i+1)+'. '+plan.recaps[i],cost=await counter.text(line)+2;
                if(cost>budget)continue;
                recent.unshift(line);budget-=cost;
            }
            report.summarized=covered+recent.length;
            if(lines.length||recent.length)refs.push({role:'assistant',content:'[Article summaries]\n'+lines.concat(recent).join('\n')});
        }
        if(parts.length)report.parts={total:parts.length,full:retained.filter(i=>i>=0).length,summarized:report.summarized||0,omitted:Math.max(0,lost-(report.summarized||0))};
        const checked=p.historyTurns.filter(m=>probesOf(m.content).length);
        report.checked=checked.length;report.found=checked.filter(m=>reported(m.content,full)).length;
        for(const i of remove.sort((a,b)=>b-a))chat.splice(i,1);
        const historyStart=(retained.find(i=>i>=0)??at)-remove.length;
        if(refs.length)chat.splice(historyStart,0,...refs);
        report.inputIndex=at+refs.length-remove.length;
        p.finalPrompt=structuredClone(chat);
        try{p.sources=inspectSources(p,chat);}catch{ /* diagnostics must not break generation */ }
    }
    function shapePrompt(data) {
        if(!pending||data?.dryRun||!Array.isArray(data?.chat))return;
        for(let i=data.chat.length-1;i>=0;i--)if(pending.auxInserted?.has(data.chat[i]))data.chat.splice(i,1);
        try{shapeTurn(data);for(const row of pending.auxiliaryTurns||[]){const copy={...row};data.chat.push(copy);pending.auxInserted.add(copy);}}finally{if(Array.isArray(data.chat)){restoreHistory(data.chat);try{auditPrompt(data.chat);}catch(e){console.warn('[Side Story] prompt check failed',e);}pending.finalPrompt=structuredClone(data.chat);}}
    }
    function shapeTurn(data) {
        const chat=data.chat,marker=pending.marker;
        let index=-1;for(let i=chat.length-1;i>=0;i--)if(textOf(chat[i]).includes(marker)){index=i;break;}
        // Another PROMPT_READY listener may rebuild the prompt and drop the quiet prompt; put the request back as the last user turn.
        if(index<0){if(pending.turn){chat.push({role:'user',content:pending.turn});pending.meta={...pending.meta,reinserted:true};}pending.finalPrompt=structuredClone(chat);return;}
        const message=chat[index];
        if(typeof message.content==='string'){
            const at=message.content.indexOf(marker),before=message.content.slice(0,at).trim(),turn=message.content.slice(at);
            chat.splice(index,1);
            if(before)chat.splice(index,0,{...message,content:before});
            chat.push({role:'user',content:turn});
        } else {
            chat.splice(index,1);chat.push({...message,role:'user'});
        }
        pending.finalPrompt=structuredClone(chat);
    }
    globalThis[INTERCEPTOR]=async(chat,contextSize,abort,type)=>{try{interceptHistory(chat,type);}catch(e){if(pending?.history?.input){pending.failure=e;abort?.(true);}console.warn('[Side Story] history interceptor failed',e);}};
    cleanups.push(()=>{if(globalThis[INTERCEPTOR])delete globalThis[INTERCEPTOR];});
    async function entries(name, signal) {
        check(signal);
        let data;
        const load=get().loadWorldInfo || world.loadWorldInfo;
        if(typeof load==='function') data=await load(name);
        else {
            const r=await fetcher('/api/worldinfo/get',{method:'POST',headers:get().getRequestHeaders(),body:JSON.stringify({name}),signal});
            if(!r.ok)throw new Error('월드인포 읽기 실패: '+r.status); data=await r.json();
        }
        check(signal);
        if(!data?.entries)throw new Error('월드인포를 찾을 수 없어요: '+name);
        const overrides=remoteRoom()?.entries;
        return Object.entries(data.entries).map(([key,e])=>{
            const uid=e.uid??key;
            const remoteOff=overrides?.[JSON.stringify([name,uid])]?.disable===true;
            return {...e,id:String(uid),name:e.comment||String(uid),constant:e.constant===true||e.constant==='true',
                enabled:!e.disable,content:String(e.content||''),remoteOff};
        });
    }
    const connectionService = () => get().ConnectionManagerRequestService || services.ConnectionManagerRequestService;
    function profiles() {
        const c=get();if(c.extensionSettings?.disabledExtensions?.includes('connection-manager'))return [];
        const rows=c.extensionSettings?.connectionManager?.profiles||[], service=connectionService();
        return rows.filter(p=>{try{return p?.id && (service?.isProfileSupported ? service.isProfileSupported(p) : ['openai','textgenerationwebui'].includes(c.CONNECT_API_MAP?.[p.api]?.selected));}catch{return false;}});
    }
    function connections() {
        const c=get(),active=c.extensionSettings?.connectionManager?.selectedProfile;
        const list=profiles();
        return [{id:'st-current',name:'현재 실리태번 연결'+(list.find(p=>p.id===active)?.name?' · '+list.find(p=>p.id===active).name:''),model:c.getChatCompletionModel?.()||c.mainApi||'',isDefault:true},...list.map(p=>({id:p.id,name:p.name||p.id,model:p.model||p.api||'',provider:p.api}))];
    }
    function tokenCounter(connectionId) {
        const c=get(), cache=new Map();let fallback=false;
        const model=c.getTokenizerModel?.()||c.mainApi||'현재 모델';
        const profile=connectionId && connectionId!=='st-current';
        const same=!profile || c.extensionSettings?.connectionManager?.selectedProfile===connectionId;
        const estimate=text=>{let a=0,b=0;for(const ch of text){if(ch.codePointAt(0)<128)a++;else b++;}return Math.ceil(a/3.5+b*1.5);};
        async function text(value){
            const str=typeof value==='string'?value:JSON.stringify(value??'');if(!str)return 0;
            if(cache.has(str))return cache.get(str);
            let n;try {if(typeof c.getTokenCountAsync!=='function')throw new Error('No tokenizer');n=await c.getTokenCountAsync(str);if(!Number.isFinite(n)||n<=0)throw new Error('Invalid count');}catch {fallback=true;n=estimate(str);}
            if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(str,n);return n;
        }
        return {text,async messages(rows){let n=3;for(const m of rows)n+=await text(m.content)+8;return n;},info(){return {source:fallback?'estimate':'sillytavern',model,profileMatched:same,label:fallback?'글자 수 추정 (토크나이저 사용 불가)':`ST 토크나이저 · ${model}${same?'':' · 현재 연결 기준, 선택 프로필과 다름'}`};}};
    }
    async function request(path, body, signal) {
        check(signal);const [route]=path.split('?');
        if(route==='/chats')return currentChatId()?[currentChat()]:[];
        if(route==='/connections')return connections();
        if(route==='/characters') {
            const target=currentChatId(), ids=linked(), c=get();
            const hydrate=c.unshallowCharacter || state.unshallowCharacter;
            if(typeof hydrate==='function')for(const id of ids){const index=c.characters.findIndex(x=>x.avatar===id);if(c.characters[index]?.shallow)await hydrate(index);check(signal);}
            if(target!==currentChatId())throw abortError();
            return cards().filter(x=>ids.includes(x.id));
        }
        if(route==='/characters/personas/list')return players().filter(x=>x.id===currentPersona());
        if(route==='/lorebooks')return books();
        if(route==='/prompts')return [];
        let match=route.match(/^\/chats\/([^/]+)(\/messages)?$/);
        if(match) {
            if(decodeURIComponent(match[1])!==currentChatId())throw new Error('참고 채팅이 바뀌었어요. 해당 채팅을 열고 새로고침해 주세요.');
            return match[2]?messages():currentChat();
        }
        match=route.match(/^\/characters\/(personas\/)?([^/]+)$/);
        if(match){const row=(match[1]?players():cards()).find(x=>x.id===decodeURIComponent(match[2]));if(!row)throw new Error('선택한 카드를 찾지 못했어요. 참고 자료를 다시 선택해 주세요.');return structuredClone(row);}
        match=route.match(/^\/lorebooks\/([^/]+)\/entries$/);
        if(match)return entries(decodeURIComponent(match[1]),signal);
        throw new Error('실리태번 이식판에서 지원하지 않는 요청: '+route);
    }
    async function avatarFile(url) {
        const response=await fetcher(url,{method:'GET',cache:'no-store'});
        if(!response.ok)throw new Error('원본 이미지 읽기 실패: '+response.status);
        const blob=await response.blob();
        if(!blob?.size||!String(blob.type||'').startsWith('image/'))throw new Error('유효한 이미지 파일이 아니에요.');
        const extension=blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png';
        return new File([blob],'avatar.'+extension,{type:blob.type});
    }
    async function createCharacterFromProfile({name,description,sourceAvatar=''}) {
        if(!String(name||'').trim()||!String(description||'').trim())throw new Error('캐릭터 이름과 프로필이 필요해요.');
        const c=get(),data={ch_name:String(name).trim().slice(0,120),description:String(description),personality:'',scenario:'',first_mes:'',mes_example:''};
        let image=null;
        if(sourceAvatar){try{image=await avatarFile('characters/'+encodeURIComponent(sourceAvatar));}catch(e){console.warn('[Side Story] 원본 캐릭터 이미지 복사 실패, 기본 이미지 사용:',e);}}
        let headers,body;
        if(image){const form=new FormData();for(const [k,v]of Object.entries(data))form.append(k,v);form.append('avatar',image);headers=c.getRequestHeaders({omitContentType:true});body=form;}
        else{headers=c.getRequestHeaders();body=JSON.stringify(data);}
        const response=await fetcher('/api/characters/create',{method:'POST',headers,body});
        if(!response.ok)throw new Error('새 캐릭터 저장 실패: '+response.status);
        const avatar=await response.text();
        try{await c.getCharacters?.();}catch{}
        return avatar;
    }
    async function createPersonaFromProfile({name,description,sourceAvatar=''}) {
        if(!String(name||'').trim()||!String(description||'').trim())throw new Error('페르소나 이름과 프로필이 필요해요.');
        if(typeof personasApi.initPersona!=='function')throw new Error('실리태번 페르소나 모듈을 불러올 수 없어요. 최신 실리태번에서 다시 시도해 주세요.');
        const c=get();
        let image;
        if(sourceAvatar){try{image=await avatarFile('User Avatars/'+encodeURIComponent(sourceAvatar));}catch(e){console.warn('[Side Story] 원본 페르소나 이미지 복사 실패, 기본 이미지 사용:',e);}}
        if(!image)image=await avatarFile(state.default_user_avatar||'img/user-default.png');
        const form=new FormData();form.append('avatar',image);
        const id='side-story-'+(c.uuidv4?.()||globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))+'.png';
        form.append('overwrite_name',id);
        const response=await fetcher('/api/avatars/upload',{method:'POST',headers:c.getRequestHeaders({omitContentType:true}),body:form});
        if(!response.ok)throw new Error('페르소나 이미지 저장 실패: '+response.status);
        const result=await response.json(),avatarId=result?.path;
        if(!avatarId||avatarId!==id)throw new Error('새 페르소나 이미지 저장 결과를 확인할 수 없어요.');
        await personasApi.initPersona(avatarId,String(name).trim().slice(0,120),String(description),'');
        try{await personasApi.getUserAvatars?.(true,avatarId);}catch(e){console.warn('[Side Story] 페르소나 목록 새로고침 실패:',e);}
        return avatarId;
    }
    async function createChatFromRecord(record, parts) {
        const list=(Array.isArray(parts)&&parts.length?parts:[record]).filter(Boolean);
        const c=get(),origin=currentChatId();
        if(running||(typeof state.isGenerating==='function'&&state.isGenerating())||c.isSendPress||(typeof c.isGenerating==='function'?c.isGenerating():c.isGenerating))throw new Error('생성이 끝난 뒤 새 채팅을 만들어 주세요.');
        if(!record||list.some(r=>!r?.content?.trim()))throw new Error('새 채팅에 넣을 아티클이 없어요.');
        let owner='';try{const parsed=JSON.parse(record.chatId);if(typeof parsed?.[0]==='string')owner=parsed[0];}catch{}
        const avatar=owner.startsWith('character:')?owner.slice(10):record.characterIds?.length===1?record.characterIds[0]:'';
        const index=(c.characters||[]).findIndex(row=>row.avatar===avatar),character=c.characters?.[index];
        if(!character)throw new Error('원본 캐릭터를 찾지 못했어요. 새 채팅은 캐릭터가 하나인 아티클에서 지원해요.');
        if(typeof c.openCharacterChat!=='function'||typeof c.selectCharacterById!=='function'||typeof c.getRequestHeaders!=='function')throw new Error('새 채팅 API를 지원하는 ST 버전이 필요해요.');
        const uuid=()=>c.uuidv4?.()||globalThis.crypto.randomUUID?.()||Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
        const name='Side Story - '+String((list.length>1&&record.seriesTitle)||record.title||'새 아티클').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60)+' - '+uuid();
        const messages=list.map(r=>({name:character.name,is_user:false,is_system:false,send_date:new Date().toISOString(),mes:r.content,extra:{sideStoryRecordId:r.id}}));
        const response=await fetcher('/api/chats/save',{method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify({ch_name:character.name,avatar_url:character.avatar,file_name:name,force:false,chat:[{user_name:'unused',character_name:'unused',chat_metadata:{integrity:uuid()}},...messages]})});
        if(!response.ok)throw new Error('새 채팅 저장 실패: '+response.status);
        const saved=await response.json();if(saved?.ok!==true)throw new Error('새 채팅 저장을 확인하지 못했어요.');
        if(origin!==currentChatId())throw new Error('새 채팅은 저장했지만 현재 채팅이 바뀌어 열지 않았어요. '+character.name+'의 채팅 목록에서 '+name+'을 열어 주세요.');
        await c.saveChat?.();
        if(origin!==currentChatId())throw new Error('채팅이 바뀌었어요. 저장된 새 채팅은 캐릭터 채팅 목록에서 열어 주세요: '+name);
        await c.selectCharacterById(index,{switchMenu:false});
        const selected=get();if(selected.groupId!=null||selected.characters?.[selected.characterId]?.avatar!==avatar)throw new Error('캐릭터 전환이 끝나지 않았어요. 저장된 새 채팅을 채팅 목록에서 열어 주세요: '+name);
        await selected.openCharacterChat(name);
        return name;
    }
    async function appendToCurrentChat(record, parts) {
        const c=get(),list=(Array.isArray(parts)&&parts.length?parts:[record]).filter(Boolean);
        if(running||(typeof state.isGenerating==='function'&&state.isGenerating())||c.isSendPress||(typeof c.isGenerating==='function'?c.isGenerating():c.isGenerating))throw new Error('생성이 끝난 뒤 채팅에 추가해 주세요.');
        if(!record||list.some(r=>!r?.content?.trim()))throw new Error('채팅에 넣을 아티클이 없어요.');
        if(record.chatId!==currentChatId())throw new Error('이 아티클을 만든 채팅에서만 추가할 수 있어요.');
        if(!Array.isArray(c.chat)||typeof c.addOneMessage!=='function'||typeof c.saveChat!=='function')throw new Error('메시지 추가 API를 지원하는 ST 버전이 필요해요.');
        // Group chats: speak as the character the result was written for when that member is present.
        const own=c.characters?.[c.characterId],picked=c.groupId!=null?(c.characters||[]).find(row=>row.avatar===record.characterIds?.[0]):own;
        const name=picked?.name||c.name2||record.characterNames?.[0]||'';
        if(!name)throw new Error('메시지를 붙일 캐릭터를 찾지 못했어요.');
        for(const r of list){
            const message={name,is_user:false,is_system:false,send_date:new Date().toISOString(),mes:r.content,extra:{sideStoryRecordId:r.id}};
            if(c.groupId!=null&&picked?.avatar)message.original_avatar=picked.avatar;
            c.chat.push(message);
            c.addOneMessage(message,{scroll:true});
        }
        await c.saveChat();
        return list.length;
    }
    /* ---------- streaming: ST builds the request exactly as it would (preset, sampling, post-processing); we send it with stream on */
    // Seconds of silence, after a reply has started, that count as a dropped stream (overridable for testing).
    const streamIdleSeconds=()=>Number(globalThis.sideStoryStreamIdleSeconds)>0?Number(globalThis.sideStoryStreamIdleSeconds):60;
    function streamingSupported(){const c=get();return String(c.mainApi||'')==='openai'&&typeof openaiApi.createGenerationParameters==='function'&&typeof openaiApi.getStreamingReply==='function'&&typeof openaiApi.getChatCompletionModel==='function'&&!!openaiApi.oai_settings&&typeof sseApi.getEventSourceStream==='function';}
    /** Sends chat messages with the current chat-completion settings as a stream. On a break the error carries partialText. */
    async function streamChat(messages,signal,onText,maxTokens){
        const c=get(),settings=Number(maxTokens)>0?{...openaiApi.oai_settings,openai_max_tokens:Number(maxTokens)}:openaiApi.oai_settings;
        const {generate_data}=await openaiApi.createGenerationParameters(settings,openaiApi.getChatCompletionModel(settings),'quiet',messages);
        generate_data.stream=true;
        if(c.eventTypes?.CHAT_COMPLETION_SETTINGS_READY)await c.eventSource?.emit?.(c.eventTypes.CHAT_COMPLETION_SETTINGS_READY,generate_data);
        let text='';
        try{
            const response=await fetcher('/api/backends/chat-completions/generate',{method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify(generate_data),signal});
            if(!response.ok){let detail='';try{detail=(await response.text()).slice(0,300);}catch{}throw new Error(`스트리밍 요청 실패: ${response.status}${detail?' · '+detail:''}`);}
            const events=sseApi.getEventSourceStream();response.body.pipeThrough(events);const reader=events.readable.getReader(),state={reasoning:'',images:[],signature:'',toolSignatures:{}};
            // ST's server does not close its stream when the API connection drops, so a silence after the reply has started counts as a break.
            let started=false,finished=false,stalled=false;
            const read=()=>{if(!started)return reader.read();const timer=setTimeout(()=>{stalled=true;reader.cancel().catch(()=>{});},streamIdleSeconds()*1000);return reader.read().finally(()=>clearTimeout(timer));};
            for(;;){
                const {done,value}=await read();if(done)break;started=true;
                const raw=value?.data;if(raw==='[DONE]'){finished=true;break;}if(!raw)continue;
                const parsed=JSON.parse(raw);
                if(parsed?.error)throw new Error(String(parsed.error.message||parsed.error.type||parsed.error));
                if(parsed?.choices?.[0]?.finish_reason||parsed?.candidates?.[0]?.finishReason||parsed?.type==='message_stop'||parsed?.delta?.stop_reason||parsed?.type==='message-end')finished=true;
                const piece=openaiApi.getStreamingReply(parsed,state);if(piece){text+=piece;onText?.(text);}
            }
            if(stalled)throw new Error(`응답이 ${streamIdleSeconds()}초 동안 멈췄어요`);
            if(!finished)throw new Error('응답이 끝 표시 없이 끊겼어요');
            return text;
        }catch(e){const err=e instanceof Error?e:new Error(String(e));if(err.name!=='AbortError'&&!/중단|abort/i.test(err.message))err.message=(text?'스트리밍이 중간에 끊겼어요: ':'')+err.message;err.partialText=text;throw err;}
    }
    async function generate(payload, signal) {
        check(signal);
        const c=get(),viaProfile=(payload.connectionId||'st-current')!=='st-current'||(payload.stream===true&&!payload.useSillyTavernContext&&streamingSupported());
        // This job is intentionally run inside the final history audit. Do not re-enter
        // generateQuietPrompt or change ST's temporary output limit.
        if(payload.nested&&pending?.auditing){
            if(viaProfile){
                const service=connectionService(),id=payload.connectionId;
                if(!profiles().some(x=>x.id===id)||!service?.sendRequest)throw Error('요약용 연결을 찾지 못했어요.');
                const result=await service.sendRequest(id,structuredClone(payload.messages),payload.parameters.maxTokens,{stream:false,signal,extractData:true,includePreset:true,includeInstruct:true});
                check(signal);return typeof result==='string'?result:result?.content||'';
            }
            if(streamingSupported())return streamChat(payload.messages,signal,null,payload.parameters.maxTokens);
            throw Error('이 ST 버전에서는 줄거리에 별도 요약용 연결이 필요해요.');
        }
        if(running&&!viaProfile)throw new Error('이전 API 요청이 종료될 때까지 잠시 기다려 주세요.');
        if((typeof state.isGenerating==='function' && state.isGenerating()) || (typeof c.isGenerating==='function'?c.isGenerating():c.isGenerating) || c.isSendPress)throw new Error('본편 생성이 끝난 뒤 다시 시도해 주세요.');
        const id=payload.connectionId||'st-current',service=connectionService();
        let send;
        if(id!=='st-current') {
            if(!profiles().some(p=>p.id===id))throw new Error('선택한 연결 프로필을 찾을 수 없어요. 설정에서 다시 선택해 주세요.');
            if(typeof service?.sendRequest!=='function')throw new Error('연결 프로필 요청 API를 지원하지 않는 실리태번 버전이에요.');
            send=()=>service.sendRequest(id,structuredClone(payload.messages),payload.parameters?.maxTokens,{stream:false,signal,extractData:true,includePreset:true,includeInstruct:true});
        } else {
            if(payload.useSillyTavernContext) {
                if(typeof c.generateQuietPrompt!=='function')throw new Error('현재 실리태번 프롬프트를 사용하려면 generateQuietPrompt를 지원하는 실리태번 버전이 필요해요.');
                const qr=!!payload.history?.input;
                const quietPrompt=qr?'':String(payload.quietPrompt||payload.messages?.map(m=>m.content).filter(Boolean).join('\n\n')||'');
                send=async()=>{
                    const readyEvent=c.eventTypes?.CHAT_COMPLETION_PROMPT_READY,events=c.eventSource;
                    const ready=data=>{
                        if(qr){
                            if(!pending||data?.dryRun||!Array.isArray(data?.chat)||pending.auditing||pending.finalPrompt)return;
                            const job=pending;job.auditing=true;
                            return auditHistory(data,signal).catch(e=>{
                                job.failure=e;
                                (state.stopGeneration||c.stopGeneration)?.();
                            }).finally(()=>{job.auditing=false;});
                        }
                        try{shapePrompt(data);}catch(e){console.warn('[Side Story] prompt shaping failed',e);}};
                    const shaping=payload.asUserTurn!==false&&readyEvent&&typeof events?.on==='function';
                    const cc=c.chatCompletionSettings||{};
                    // Connection facts only (no prompt text): used by the content-free structure report.
                    const meta={api:String(c.mainApi||''),source:String(cc.chat_completion_source||''),model:String(c.getChatCompletionModel?.()||''),squash:cc.squash_system_messages===true,postProcessing:String(cc.custom_prompt_post_processing||''),prefillChars:String(cc.assistant_prefill||'').length,presetMaxTokens:Number(cc.openai_max_tokens)||null,requestedMaxTokens:payload.parameters?.maxTokens??null,promptReadyEvent:!!readyEvent};
                    const marker=payload.marker||'<SIDESTORY>',at=quietPrompt.indexOf(marker);
                    if(payload.auxiliaryTurns?.length&&(!shaping||(c.mainApi&&c.mainApi!=='openai')))throw Error('보조 대화는 프롬프트 편집 이벤트를 지원하는 채팅 완성 API에서 사용할 수 있어요.');
                    pending={forceExtensions:payload.forceExtensions||[],auxiliaryTurns:payload.auxiliaryTurns||[],auxInserted:new WeakSet(),marker,turn:at>=0?quietPrompt.slice(at):'',history:payload.history||null,meta};
                    // Run after other extensions' PROMPT_READY handlers so the request stays the final user turn.
                    if(shaping){if(typeof events.makeLast==='function')events.makeLast(readyEvent,ready);else events.on(readyEvent,ready);}
                    try{return await withPreset(payload.presetName||'',quietRun);}
                    finally{
                        if(shaping)events.removeListener?.(readyEvent,ready);
                        payload.onPromptReady?.({messages:pending.finalPrompt||null,history:pending.historyReport||null,meta:pending.meta,extensions:pending.extensionReport||null,books:pending.books,memories:pending.memories,sources:pending.sources});
                        pending=null;
                    }
                };
                const quietRun=async()=>{
                    // Only the local scan arrays are changed; stored books and entry objects stay untouched.
                    const event=c.eventTypes?.WORLDINFO_ENTRIES_LOADED,events=c.eventSource;
                    const activated=c.eventTypes?.WORLD_INFO_ACTIVATED;
                    const capture=rows=>{
                        const books=new Map();
                        for(const row of rows||[]){
                            const name=String(row.world||'ST');
                            if(!books.has(name))books.set(name,[]);
                            books.get(name).push(String(row.comment||row.uid||'제목 없음'));
                        }
                        if(pending)pending.loreContents=(rows||[]).map(row=>row.content);
                        if(pending)pending.books=[...books].map(([name,entries])=>({name,entries}));
                    };
                    const observe=qr&&!payload.selectedLoreOnly&&activated&&events?.on&&events?.removeListener;
                    if(observe){pending.books=[];events.on(activated,capture);}
                    const filter=rows=>{for(const key of ['globalLore','characterLore','chatLore','personaLore'])if(Array.isArray(rows[key]))rows[key].splice(0);};
                    if(payload.selectedLoreOnly&&(!event||typeof events?.on!=='function'||typeof events?.removeListener!=='function'))throw new Error('엔트리 직접 선택은 WORLDINFO_ENTRIES_LOADED를 지원하는 ST 버전이 필요해요. ST를 업데이트하거나 ST 설정 따르기를 선택해 주세요.');
                    if(payload.selectedLoreOnly)events.on(event,filter);
                    // Text-completion instruct templates label the quiet turn with quietName: present it as the user.
                    const quietName=payload.asUserTurn!==false?(c.name1||undefined):undefined;
                    // ST reserves the response length out of the context size. A Side Story asks for a longer reply than the
                    // RP preset, so without this the preset's own prompts would eat the budget and ST would silently drop
                    // the persona, the chat history and the request. Widen the context by exactly the extra reply length.
                    const live=get().chatCompletionSettings,requested=Number(payload.parameters?.maxTokens)||0;
                    const ctx=Number(live?.openai_max_context),own=Number(live?.openai_max_tokens)||0,extra=String(get().mainApi||'')==='openai'&&Number.isFinite(ctx)&&ctx>0?Math.max(0,requested-own):0;
                    if(pending)pending.meta={...pending.meta,preset:currentPresetName(),presetMaxTokens:own||null,contextSize:Number.isFinite(ctx)?ctx:null,contextWidened:extra};
                    if(extra)live.openai_max_context=ctx+extra;
                    // Streaming: once ST has the final request, send that same request as a stream and stop ST's own copy before it leaves.
                    const afterType=c.eventTypes?.GENERATE_AFTER_DATA,stopST=state.stopGeneration||c.stopGeneration;let streamed=null;
                    const streaming=payload.stream===true&&streamingSupported()&&afterType&&typeof stopST==='function'&&typeof events?.on==='function';
                    const afterData=async(data,dryRun)=>{if(dryRun||streamed||pending?.auditing||pending?.failure||!Array.isArray(data?.prompt))return;streamed={text:'',error:null};try{streamed.text=await streamChat(data.prompt,signal,payload.onStream);}catch(e){streamed.error=e;}finally{try{stopST();}catch{}}};
                    if(streaming)events.on(afterType,afterData);
                    if(pending)pending.meta={...pending.meta,streaming};
                    try{const out=await c.generateQuietPrompt({quietPrompt,quietToLoud:false,responseLength:payload.parameters?.maxTokens,removeReasoning:true,...(quietName?{quietName}:{})});if(pending?.failure)throw pending.failure;if(streamed){if(streamed.error)throw streamed.error;return streamed.text;}return out;}
                    catch(e){if(pending?.failure)throw pending.failure;if(streamed){if(streamed.error)throw streamed.error;return streamed.text;}throw e;}
                    finally{if(observe)events.removeListener(activated,capture);if(streaming)events.removeListener?.(afterType,afterData);if(extra&&live.openai_max_context===ctx+extra)live.openai_max_context=ctx;if(payload.selectedLoreOnly)events.removeListener(event,filter);}
                };
            } else {
                if(!(payload.stream===true&&streamingSupported())&&typeof c.generateRaw!=='function')throw new Error('generateRaw를 지원하는 실리태번 버전이 필요해요.');
                send=payload.stream===true&&streamingSupported()?async()=>{const eventData={chat:structuredClone(payload.messages),dryRun:false};if(c.eventTypes?.CHAT_COMPLETION_PROMPT_READY)await c.eventSource?.emit?.(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,eventData);return streamChat(eventData.chat,signal,payload.onStream,payload.parameters?.maxTokens);}
                    :()=>c.generateRaw({prompt:structuredClone(payload.messages),responseLength:payload.parameters?.maxTokens,trimNames:false});
            }
        }
        const job=Promise.resolve().then(()=>{check(signal);return send();});
        if(!viaProfile){running=job;job.then(()=>{if(running===job)running=null;},()=>{if(running===job)running=null;});}
        let handler;
        try {
            const cancelled=new Promise((_,reject)=>{handler=()=>reject(abortError());signal?.addEventListener('abort',handler,{once:true});if(signal?.aborted)handler();});
            const result=await Promise.race([job,cancelled]);check(signal);const text=typeof result==='string'?result:result?.content;
            if(typeof text!=='string')throw new Error('실리태번에서 텍스트 결과를 받지 못했어요.');return text;
        } finally {signal?.removeEventListener('abort',handler);}
    }
    return {
        request,generate,streamingSupported,extensionPrompts,profileMemories,presetNames,currentPresetName,currentAnchor,resolveAnchor,createChatFromRecord,appendToCurrentChat,createCharacterFromProfile,createPersonaFromProfile,currentChatId,currentChat,remoteExcludedBooks,linked,currentPersona,tokenCounter,connections,
        storage:{async get(){return {sideStory:get().extensionSettings?.st_sidestory||{}};},async patch(value){const c=get();if(!c.extensionSettings||typeof c.saveSettingsDebounced!=='function')throw new Error('실리태번 설정 저장 API를 찾지 못했어요.');c.extensionSettings.st_sidestory=structuredClone(value.sideStory);c.saveSettingsDebounced();}},
        setTimeout:globalThis.setTimeout.bind(globalThis),clearTimeout:globalThis.clearTimeout.bind(globalThis),
        onCleanup(fn){cleanups.push(fn);},cleanup(){for(const fn of cleanups.splice(0))fn();}
    };
}

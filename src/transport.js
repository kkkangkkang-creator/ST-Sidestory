/* Host transport, prompt-context shaping, and safe rendering helpers. */
const HostCore=(()=>{
  const parse = (value, fallback={}) => { if (typeof value !== 'string') return value ?? fallback; try { return JSON.parse(value); } catch { return fallback; } };
  const parseObject = (value, fallback={}) => { const parsed=parse(value,fallback); return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:fallback; };
  const parseArray = (value, fallback=[]) => { const parsed=parse(value,fallback); return Array.isArray(parsed)?parsed:fallback; };
  const truth = x => x === true || x === 'true';
  const esc = value => String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uuid = () => globalThis.crypto?.randomUUID?.() || `b-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  function character(row) {
    const d=parseObject(row?.data,parseObject(row)); const ext=parseObject(d.extensions);
    return {name:d.name||row?.name||'이름 없음',description:d.description||'',personality:d.personality||'',scenario:d.scenario||'',backstory:d.backstory||ext.backstory||'',appearance:d.appearance||ext.appearance||'',exampleDialogue:d.mes_example||d.exampleDialogue||''};
  }
  async function context({chat,cards=[],personas=[],messages=[],lore=[],memories=[]}, s) {
    const meta=parseObject(chat.metadata), warnings=[];
    let eligible=messages.filter(m=>!truth(parseObject(m.extra).hiddenFromAI)&&!truth(parseObject(m.extra).hiddenFromUser)&&m.role!=='system');
    let boundary=-1; eligible.forEach((m,i)=>{if(truth(parseObject(m.extra).isConversationStart))boundary=i;});
    if(boundary>=0) eligible=eligible.slice(boundary);
    // Series parts stay on the canon point their series started from.
    if(Number.isInteger(s.historyCutoff)&&s.historyCutoff>=0)eligible=eligible.filter(m=>!/^\d+$/.test(String(m.id))||Number(m.id)<=s.historyCutoff);
    if(s.referenceMode==='summary'||s.historyExclude)eligible=[];
    if(s.scope!=='all'){const n=Math.max(0,Number(s.scope)||0);eligible=n?eligible.slice(-n):[];}
    const names=Object.fromEntries(cards.map(c=>[c.id,character(c).name]));
    const base={characters:cards.map(character),players:personas.map(character),summary:s.includeSummary?(meta.summary||''):'',providedSummary:s.manualSummary||'',world:lore,notes:s.notes||''};
    // Keep registered memory separate from dialogue so trimming old turns cannot discard it.
    const seen=new Set([base.summary,base.providedSummary].map(t=>String(t).trim()).filter(Boolean));
    for(const {key,text} of s.includeSummary?memories:[]){
      const value=text.trim();
      if(!value||seen.has(value))continue;
      seen.add(value);
      (base.extensionSummaries??=[]).push({source:key,text:value});
    }
    // Apply the token limit once the full request includes its instructions and articles.
    const dialogue=eligible.map(m=>({speaker:m.role==='user'?'PC':(names[m.characterId]||m.role),text:String(m.content||'')}));
    if(!dialogue.length&&!seen.size)warnings.push('참고할 대화·요약이 없어요. 제공된 설정만 사용해요.');
    if(s.referenceMode==='summary'&&!seen.size)throw new Error('요약 중심으로 생성하려면 직접 요약을 넣거나 저장된 채팅 요약을 포함해 주세요.');
    return {text:JSON.stringify({...base,dialogue}),stats:{messages:dialogue.length,lore:lore.length},warnings};
  }

  function markdown(text) {
    const inline=s=>esc(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<em>$2</em>').replace(/(^|[^_])_([^_\n]+)_(?!_)/g,'$1<em>$2</em>');
    const lines=text.split('\n'),out=[];let code=false,chunk=[];
    for(let i=0;i<lines.length;i++) {const l=lines[i];if(/^```/.test(l)){if(code){out.push('<pre><code>'+esc(chunk.join('\n'))+'</code></pre>');chunk=[];}code=!code;continue;}if(code){chunk.push(l);continue;}
      if(i+1<lines.length&&l.includes('|')&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])) {const cells=x=>x.trim().replace(/^\||\|$/g,'').split('|');out.push('<div class="table-wrap"><table><thead><tr>'+cells(l).map(c=>'<th>'+inline(c)+'</th>').join('')+'</tr></thead><tbody>');i+=2;while(i<lines.length&&lines[i].includes('|')){out.push('<tr>'+cells(lines[i]).map(c=>'<td>'+inline(c)+'</td>').join('')+'</tr>');i++;}i--;out.push('</tbody></table></div>');continue;}
      const h=l.match(/^(#{1,6})\s+(.+)/);if(h)out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);else if(/^\s*(?:-{3,}|\*{3,})\s*$/.test(l))out.push('<hr>');else if(/^\s*[-*]\s/.test(l))out.push('<p class="bullet">• '+inline(l.replace(/^\s*[-*]\s/,''))+'</p>');else if(l.trim())out.push('<p>'+inline(l)+'</p>');
    }if(chunk.length)out.push('<pre>'+esc(chunk.join('\n'))+'</pre>');return out.join('\n');
  }

return {parse,parseObject,parseArray,truth,esc,uuid,character,context,markdown};
})();
if(typeof module!=="undefined")module.exports=HostCore;

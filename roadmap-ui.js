import {learningPaths,degreePath,RESOURCES,progressKey,statusLabels,roadmapSummary,weeklyTasks} from './roadmap-catalog.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,attrs='',cls='rm-button')=>`<button type="button" class="${cls}" ${attrs}>${label}</button>`;
const key='cm_learning_guest_v1';
export function installRoadmapUI(bridge){
  let paths=[...learningPaths,...Object.values(window.defaultRoadmaps||{}).map(degreePath).filter(Boolean)];
  let accountId,loadVersion=0,progress={},settings={active_roadmap:'',weekly_minutes:300,focus:{}},loadError='',loading=false;
  let category='course',filter='all',query='',activeId='',view=matchMedia('(max-width:650px)').matches?'list':'map',semester='all',zoom=1,topic='',saving=false,settingsSaving=false,full=false,opener=null,rootNode=null;
  const root=()=>document.getElementById('learningRoadmaps');
  const active=()=>paths.find(p=>p.id===activeId);
  const state=node=>progress[progressKey(activeId,node.id)]?.status||'not_started';
  const focus=()=>settings.focus?.[activeId]||[];
  const saveLocal=()=>{try{localStorage.setItem(key,JSON.stringify({progress,settings}));return true;}catch{return false;}};
  async function api(url,method='GET',body){const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify({...body,student_id:accountId}):undefined});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not load your roadmap.');return d;}
  function urlState(){const p=new URLSearchParams(location.hash.slice(1));return {path:p.get('learn'),node:p.get('topic')};}
  function setURL(id='',node='',push=false){const hash=id?`#learn=${encodeURIComponent(id)}${node?`&topic=${encodeURIComponent(node)}`:''}`:'';history[push?'pushState':'replaceState']({},'',location.pathname+location.search+hash);}
  function resetDialog(){const d=document.getElementById('rmTopicDialog');if(d){d.close();d.remove();}topic='';}
  function mergeLegacy(){const legacy=bridge.legacyProgress();for(const p of paths.filter(p=>p.degreeId))for(const node of p.nodes){const k=progressKey(p.id,node.id);if(legacy[node.id])progress[k]={...progress[k],status:'completed'};else if(Object.hasOwn(legacy,node.id)&&progress[k]?.status==='completed')progress[k]={...progress[k],status:'not_started'};}}
  async function sync(force=false){
    const id=bridge.student()?.id||null;
    if(accountId===id&&!force)return;
    accountId=id;const version=++loadVersion;progress={};settings={active_roadmap:'',weekly_minutes:bridge.profile()?.weekly_minutes||300,focus:{}};loadError='';resetDialog();saving=false;settingsSaving=false;
    if(!id){try{const guest=JSON.parse(localStorage.getItem(key)||'{}');progress=guest.progress||{};settings={...settings,...guest.settings};}catch{}mergeLegacy();loading=false;render();renderHome();const u=urlState();if(root()&&u.node&&active())showTopic(u.node);return;}
    loading=true;render();renderHome();
    try{const data=await api('/api/student/learning');if(version!==loadVersion||id!==bridge.student()?.id)return;progress=data.progress;settings=data.settings;}
    catch(error){if(version!==loadVersion)return;loadError=error.message;}
    finally{if(version===loadVersion){loading=false;render();renderHome();const u=urlState();if(root()&&u.node&&active())showTopic(u.node);}}
  }
  function page(){return '<section id="learningRoadmaps" class="rm-root" aria-label="Interactive learning roadmaps"></section>';}
  function gate(){return loading?'<p class="rm-notice" role="status">Loading your saved progress…</p>':loadError?`<p class="rm-notice rm-error" role="alert">${esc(loadError)} ${button('Retry','data-rm="retry"')}</p>`:!accountId?`<p class="rm-notice">Explore freely. Progress is saved in this browser. ${button('Sign in to sync','data-rm="signin"','rm-link')}</p>`:'';}
  function render(){
    const r=root();if(!r)return;
    const map=active(),focused=document.activeElement,previousViewport=document.getElementById('rmViewport');
    const scroll=previousViewport?{left:previousViewport.scrollLeft,top:previousViewport.scrollTop}:null;
    const focusSelector=r.contains(focused)?(focused.id?`#${CSS.escape(focused.id)}`:focused.dataset.rmNode?`[data-rm-node="${CSS.escape(focused.dataset.rmNode)}"]`:focused.dataset.rm?`[data-rm="${CSS.escape(focused.dataset.rm)}"]`:null):null;
    r.innerHTML=map?renderMap(map):renderLibrary();
    r.classList.toggle('rm-fullscreen',full&&!!map);
    document.body.classList.toggle('rm-full-open',full&&!!map);
    const legacy=document.getElementById('rmLegacy');if(legacy)legacy.hidden=!!map||category!=='course';
    if(map&&view==='map'){fitCanvas(false);const vp=document.getElementById('rmViewport');if(scroll&&vp){vp.scrollLeft=scroll.left;vp.scrollTop=scroll.top;}}
    if(focusSelector)r.querySelector(focusSelector)?.focus({preventScroll:true});
  }
  function renderLibrary(){
    const visible=paths.filter(p=>p.category===category&&(filter==='all'||p.kind===filter)&&`${p.title} ${p.description} ${p.kind}`.toLowerCase().includes(query.toLowerCase()));
    const recommended=bridge.profile()?.goal==='ai-data'?'ai-ml':bridge.profile()?.goal==='placements'?'dsa':bridge.profile()?.goal==='product-builder'?'frontend':bridge.profile()?.degree_id?'degree-'+bridge.profile().degree_id:'';
    const selected=paths.find(p=>p.id===(settings.active_roadmap||recommended)),next=selected&&roadmapSummary(selected,progress).next;
    const kinds=[...new Set(paths.filter(p=>p.category===category).map(p=>p.kind))];
    return `<header class="rm-hero"><div><p class="rm-kicker">THE MIRCHI LEARNING LAB</p><h1>Find your path.<br><em>Build your future.</em></h1><p>A clear route from “where do I start?” to something you can show. Pick a path, explore the map, and learn one useful thing at a time.</p></div><aside class="rm-hero-note"><span>SMALL STEPS. REAL SKILLS.</span><strong>${paths.length}</strong><p>guided paths · your pace</p><div class="rm-mini-path" aria-hidden="true"><i>Learn</i><b>│</b><i>Practice</i><b>│</b><i>Build</i></div></aside></header>
    ${gate()}${selected?`<div class="rm-resume"><div><span class="rm-kicker">${settings.active_roadmap?'YOUR CURRENT PATH':'SUGGESTED FROM YOUR PROFILE'}</span><h2>${esc(selected.title)}</h2><p>${next?`Next: ${esc(next.title)}`:'Review completed and skipped topics.'}</p></div>${button('Continue learning',`data-rm-open="${selected.id}"`,'rm-button rm-primary')}</div>`:''}
    <div class="rm-library-tools"><div class="rm-segments" aria-label="Roadmap category">${['course','competitive'].map(c=>button(c==='course'?'Course':'Competitive',`data-rm-category="${c}" aria-pressed="${category===c}"`)).join('')}</div><label class="rm-search">Search roadmaps<input id="rmSearch" type="search" placeholder="Try frontend, ICPC, or your degree" value="${esc(query)}"></label><label>Type<select id="rmFilter"><option value="all">All paths</option>${kinds.map(k=>`<option ${filter===k?'selected':''}>${esc(k)}</option>`).join('')}</select></label></div>
    <p class="rm-result-count" role="status">${visible.length} ${category==='course'?'course':'competitive'} ${visible.length===1?'path':'paths'}${category==='competitive'?' · Coding contests and open-source programs have separate preparation paths.':''}</p>
    <div class="rm-library">${visible.length?visible.map(p=>{const s=roadmapSummary(p,progress),touched=p.nodes.some(n=>progress[progressKey(p.id,n.id)]);return `<article class="rm-card"><div class="rm-card-top"><span class="rm-tag">${esc(p.kind)}</span><span>${esc(p.difficulty)}</span></div><h2><button type="button" data-rm-open="${p.id}">${esc(p.title)}</button></h2><p>${esc(p.description)}</p><div class="rm-card-meta">${p.nodes.length} topics · ${p.nodes.filter(n=>n.optional).length} optional</div>${touched?`<progress value="${s.done}" max="${s.total}" aria-label="${esc(p.title)} completion"></progress><small>${s.done}/${s.total} core topics complete${s.skipped?` · ${s.skipped} skipped`:''}</small>`:''}${button(touched?'Continue path':'Explore path',`data-rm-open="${p.id}"`,'rm-button rm-card-action')}</article>`;}).join(''):`<div class="rm-empty"><h2>No matching paths</h2><p>Try a broader search or clear the filters.</p>${button('Clear filters','data-rm="clear"')}</div>`}</div>
    ${category==='competitive'?`<section class="rm-directory"><h2>Find your next arena</h2><p>Use the organizers’ sites for current dates, eligibility, and registration. These are official destinations, not a claim that applications are open.</p><h3>Coding contests & innovation</h3><div>${['cf','atcoder','lc','icpc','sih'].map(key=>`<article><a href="${RESOURCES[key][1]}" target="_blank" rel="noopener noreferrer">${esc(RESOURCES[key][0])}</a><button type="button" class="rm-link" data-ws-contest="${esc(RESOURCES[key][0])}">Add a date to my calendar</button></article>`).join('')}</div><h3>Open-source programs</h3><div>${['gsoc','outreachy','lfx'].map(key=>`<article><a href="${RESOURCES[key][1]}" target="_blank" rel="noopener noreferrer">${esc(RESOURCES[key][0])}</a><button type="button" class="rm-link" data-ws-contest="${esc(RESOURCES[key][0])}">Add a date to my calendar</button></article>`).join('')}</div></section>`:''}
    <p class="rm-footnote">Original Code Mirchi learning guides. Effort estimates are suggestions, not deadlines. Your university syllabus and official program rules take priority.</p>`;
  }
  function nodesVisible(map){return map.nodes.filter(n=>semester==='all'||String(n.semester)===semester);}
  function renderMap(map){
    const s=roadmapSummary(map,progress),nodes=nodesVisible(map),weekly=weeklyTasks(map,progress,settings.weekly_minutes,focus());
    return `<div class="rm-map-breadcrumb">${button('All roadmaps','data-rm="library"','rm-link')}<span>/ ${esc(map.kind)}</span>${button(full?'Exit fullscreen':'Fullscreen','data-rm="fullscreen"','rm-link')}</div>
    <header class="rm-map-heading"><div><p class="rm-kicker">${esc(map.category==='course'?'COURSE':'COMPETITIVE')} / ${esc(map.kind)}</p><h1>${esc(map.title)}</h1><p>${esc(map.description)}</p><details><summary>Before you start</summary><p>${esc(map.prerequisites)}</p></details></div><div class="rm-progress-summary"><strong>${s.percent}<small>%</small></strong><span>${s.done} of ${s.total} core topics complete</span><progress value="${s.done}" max="${s.total}" aria-label="Core roadmap completion"></progress><small>${s.skipped?s.skipped+' skipped · ':''}Optional topics don’t affect the total.</small></div></header>
    ${gate()}<div class="rm-next-strip"><div><span class="rm-kicker">${s.next?'YOUR NEXT STEP':'PATH REVIEW'}</span><strong>${s.next?esc(s.next.title):s.skipped?'Review skipped topics when you’re ready.':'You’ve completed the core path. Keep building!'}</strong></div>${s.next?button('Continue learning',`data-rm-node="${s.next.id}"`,'rm-button rm-primary'):''}${button(settings.active_roadmap===map.id?'Current path':'Make this my path','data-rm="activate"'+(settingsSaving?' disabled':''))}</div>
    <div class="rm-workbench"><div class="rm-map-column"><div class="rm-map-tools"><div class="rm-segments" aria-label="Roadmap presentation">${['map','list'].map(v=>button(v==='map'?'Map view':'List view',`data-rm-view="${v}" aria-pressed="${view===v}"`)).join('')}</div>${map.degreeId?`<label>Semester<select id="rmSemester"><option value="all">All semesters</option>${[...new Set(map.nodes.map(n=>n.semester))].map(n=>`<option value="${n}" ${semester===String(n)?'selected':''}>Semester ${n}</option>`).join('')}</select></label>`:''}${view==='map'?`<div class="rm-zoom">${button('−','data-rm="zoom-out" aria-label="Zoom out"')}<span id="rmZoomLabel">${Math.round(zoom*100)}%</span>${button('+','data-rm="zoom-in" aria-label="Zoom in"')}${button('Fit','data-rm="fit" aria-label="Fit roadmap to width"')}${button('Reset','data-rm="reset" aria-label="Reset zoom and position"')}</div>`:''}</div>
    <div class="rm-legend"><span>□ Not started</span><span>◐ Learning</span><span>✓ Completed</span><span>– Skipped</span><span>Dashed line: optional</span></div>
    ${view==='map'?renderCanvas(map,nodes,s.next):renderList(map,nodes,s.next)}<p class="rm-map-help">${view==='map'?'Scroll to explore. Drag empty space to pan. Use Tab to focus a topic and Enter to open it.':'Topics follow the suggested learning order. Select any topic to explore its resources.'} Prerequisites are guidance; you can adjust your route.</p></div>
    <aside class="rm-week"><p class="rm-kicker">KEEP IT MANAGEABLE</p><h2>Your weekly focus</h2><label>Time this week<select id="rmBudget" ${loading||loadError||settingsSaving?'disabled':''}>${[30,60,120,180,300,600,900,1200,...(![30,60,120,180,300,600,900,1200].includes(settings.weekly_minutes)?[settings.weekly_minutes]:[])].sort((a,b)=>a-b).map(m=>`<option value="${m}" ${settings.weekly_minutes===m?'selected':''}>${m<60?m+' minutes':(m/60)+(m===60?' hour':' hours')}</option>`).join('')}</select></label><p>A suggested study block, not a promise to finish a topic. Pin up to three topics from their detail panels.</p><ol>${weekly.map(n=>`<li>${button(esc(n.title),`data-rm-node="${n.id}"`,'rm-link')}<small>${n.allocated} min this week${focus().includes(n.id)?' · pinned':''}</small>${focus().includes(n.id)?button('Unpin',`data-rm-unpin="${n.id}"`,'rm-link'):''}</li>`).join('')}</ol>${!weekly.length?'<p>No remaining suggested topics. Review skipped topics or pick another path.</p>':''}<div class="rm-week-note">Learn a little. Build something.<br>Come back with questions.</div><small>Curriculum updated 19 Nov 2026 · v${map.version}</small></aside></div>`;
  }
  function positions(nodes){let row=0;return nodes.map((n,i)=>{const optional=n.optional;const pos={node:n,x:optional?650:305,y:optional?Math.max(24,(row-1)*152+24):row*152+24,w:optional?260:300,h:112};if(!optional)row++;return pos;});}
  function nodeButton(n,next,style=''){const status=state(n);return `<button type="button" class="rm-node rm-${status} ${n.optional?'rm-optional':''} ${next?.id===n.id?'rm-current':''}" data-rm-node="${esc(n.id)}" ${style?`style="${style}"`:''} aria-label="${esc(n.title)}, ${statusLabels[status]}${next?.id===n.id?', suggested next topic':''}"><span class="rm-node-meta">${esc(n.group|| (n.optional?'OPTIONAL BRANCH':'CORE TOPIC'))}${next?.id===n.id?' · YOU ARE HERE':''}</span><strong>${esc(n.title)}</strong><span class="rm-node-status">${{not_started:'□',learning:'◐',completed:'✓',skipped:'–'}[status]} ${statusLabels[status]}</span></button>`;}
  function renderCanvas(map,nodes,next){const ps=positions(nodes),height=Math.max(230,...ps.map(p=>p.y+p.h+45));return `<div class="rm-viewport" id="rmViewport" tabindex="0" aria-label="Scrollable roadmap map"><div class="rm-canvas-space" id="rmCanvasSpace" style="width:${960*zoom}px;height:${height*zoom}px"><div class="rm-canvas" id="rmCanvas" data-height="${height}" style="width:960px;height:${height}px;transform:scale(${zoom})"><svg class="rm-edges" width="960" height="${height}" aria-hidden="true">${ps.flatMap(p=>p.node.prerequisites.map(id=>{const from=ps.find(q=>q.node.id===id);if(!from)return '';return p.node.optional?`<path class="rm-edge-optional" d="M ${from.x+from.w} ${from.y+56} H ${p.x}"/>`:`<path d="M ${from.x+from.w/2} ${from.y+from.h} V ${p.y}"/>`;})).join('')}</svg>${ps.map(p=>nodeButton(p.node,next,`left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px`)).join('')}</div></div></div>`;}
  function renderList(map,nodes,next){return `<ol class="rm-list">${nodes.map(n=>`<li>${nodeButton(n,next)}<p>${esc(n.description)}</p><span>${n.minutes} min suggested practice · ${n.optional?'Optional':'Core'}</span></li>`).join('')}</ol>`;}
  function fitCanvas(fit=true){const vp=document.getElementById('rmViewport'),canvas=document.getElementById('rmCanvas'),space=document.getElementById('rmCanvasSpace');if(!vp||!canvas)return;if(fit)zoom=Math.max(.85,Math.min(1,vp.clientWidth/960));canvas.style.transform=`scale(${zoom})`;space.style.width=`${960*zoom}px`;space.style.height=`${Number(canvas.dataset.height)*zoom}px`;const label=document.getElementById('rmZoomLabel');if(label)label.textContent=Math.round(zoom*100)+'%';}
  function openPath(id,push=true){resetDialog();const map=paths.find(p=>p.id===id);if(!map)return;activeId=id;category=map.category;semester='all';zoom=1;setURL(id,'',push);render();fitCanvas();root()?.scrollIntoView({block:'start',behavior:'instant'});root()?.querySelector('h1')?.setAttribute('tabindex','-1');root()?.querySelector('h1')?.focus({preventScroll:true});}
  function showTopic(id,trigger=null){
    const map=active(),node=map?.nodes.find(n=>n.id===id);if(!node)return;
    opener=trigger||document.activeElement;resetDialog();topic=id;setURL(map.id,id);
    const dialog=document.createElement('dialog');dialog.id='rmTopicDialog';dialog.className='rm-topic open';dialog.setAttribute('aria-labelledby','rmTopicTitle');
    const prerequisites=node.prerequisites.map(id=>map.nodes.find(n=>n.id===id)).filter(Boolean),pinned=focus().includes(id);
    dialog.innerHTML=`<div class="rm-topic-top"><span class="rm-kicker">${esc(map.title)}</span>${button('×','data-rm="close-topic" aria-label="Close topic"','rm-close')}</div><h2 id="rmTopicTitle">${esc(node.title)}</h2><span class="rm-tag">${node.optional?'Optional branch':'Core topic'} · ${node.minutes} min suggested practice</span><p>${esc(node.description)}</p>
    ${prerequisites.length?`<h3>Suggested prerequisites</h3><div class="rm-prerequisites">${prerequisites.map(n=>button(`${esc(n.title)} · ${statusLabels[state(n)]}`,`data-rm-node="${n.id}"`,'rm-link')).join('')}</div>`:'<p class="rm-muted">Start here. This topic has no prerequisites on this path.</p>'}
    <h3>Learn from the source</h3><ul class="rm-resource-list">${node.resources.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}<span>Free resource · ${r.reviewed_at?'Link reviewed '+esc(r.reviewed_at):'Check current official guidance'} · opens a new tab</span></a></li>`).join('')}</ul>
    <div class="rm-practice"><span class="rm-kicker">PUT IT INTO PRACTICE</span><h3>Your exercise</h3><p>${esc(node.exercise)}</p><h3>You’re ready when…</h3><p>${esc(node.criteria)}</p></div>
    <label class="rm-status-label">Your progress<select id="rmTopicStatus" ${loading||loadError||saving?'disabled':''}>${Object.entries(statusLabels).map(([v,l])=>`<option value="${v}" ${state(node)===v?'selected':''}>${l}</option>`).join('')}</select></label><p id="rmSaveMessage" class="rm-muted" role="status">${loadError?esc(loadError):accountId?'Changes sync to your account.':'Saved in this browser. Account progress is kept separately.'}</p>
    ${button(pinned?'Unpin from this week':'Pin for this week',`data-rm="pin" ${settingsSaving||loading||loadError?'disabled':''}`)}
    <details class="rm-report"><summary>Report a problem with this topic</summary><form id="rmReportForm"><label>Reason<select name="reason"><option>Broken resource</option><option>Outdated guidance</option><option>Unclear explanation</option><option>Other</option></select></label><label>Details (optional)<textarea name="details" maxlength="500" rows="3" placeholder="Which resource or explanation needs attention?"></textarea></label><button type="submit" class="rm-button">Send for review</button><p role="status" id="rmReportMessage"></p></form></details>`;
    document.body.append(dialog);dialog.showModal();dialog.querySelector('button')?.focus();
    dialog.addEventListener('cancel',e=>{e.preventDefault();closeTopic();});
  }
  function closeTopic(){const previousTopic=topic;resetDialog();setURL(activeId);if(opener?.isConnected)opener.focus();else (root()?.querySelector(`[data-rm-node="${CSS.escape(previousTopic)}"]`)||root()?.querySelector('[data-rm="library"]'))?.focus();}
  async function saveStatus(status){
    const map=active(),node=map?.nodes.find(n=>n.id===topic);if(!node||saving||loading||loadError)return;
    const id=accountId,version=loadVersion; saving=true;const select=document.getElementById('rmTopicStatus'),message=document.getElementById('rmSaveMessage');if(select)select.disabled=true;if(message)message.textContent='Saving…';
    try{
      if(id)await api(`/api/student/learning/${encodeURIComponent(map.id)}/nodes/${encodeURIComponent(node.id)}`,'PUT',{status});
      if(version!==loadVersion||id!==accountId)return;
      const k=progressKey(map.id,node.id),old=progress[k];progress[k]={status,updated_at:new Date().toISOString()};
      if(!id&&!saveLocal()){if(old)progress[k]=old;else delete progress[k];throw new Error('Browser storage is unavailable. Sign in to save progress.');}
      if(node.legacyTaskId)bridge.updateLegacy(map.degreeId,node.id,status==='completed');
      render();renderHome();if(message?.isConnected)message.textContent=id?'Saved to your account.':'Saved in this browser.';
      if(status==='completed')bridge.trackUsage('task_completed','roadmap');
    }catch(error){if(message?.isConnected)message.textContent=error.message;if(select)select.value=state(node);}
    finally{if(version===loadVersion){saving=false;const currentSelect=document.getElementById('rmTopicStatus');if(currentSelect)currentSelect.disabled=false;}}
  }
  async function saveSettings(next){
    if(settingsSaving||loading||loadError)return false;const id=accountId,version=loadVersion;settingsSaving=true;
    try{if(id)await api('/api/student/learning-settings','PUT',next);if(version!==loadVersion)return false;const old=settings;settings=next;if(!id&&!saveLocal()){settings=old;throw new Error('Browser storage is unavailable.');}render();renderHome();return true;}
    catch(error){bridge.toast(error.message);return false;}finally{if(version===loadVersion){settingsSaving=false;render();}}
  }
  async function pin(id){const items=focus().filter(nodeId=>nodeId===id||!['completed','skipped'].includes(progress[progressKey(activeId,nodeId)]?.status));if(!items.includes(id)&&items.length===3){bridge.toast('Keep your week manageable: unpin a topic before adding another.');return;}
    const next={...settings,active_roadmap:activeId,focus:{...settings.focus,[activeId]:items.includes(id)?items.filter(x=>x!==id):[...items,id]}};
    if(await saveSettings(next)){if(topic)showTopic(topic,opener);else render();}
  }
  function renderHome(){
    let box=document.getElementById('rmHome');const target=document.getElementById('wsHome');if(!target){box?.remove();return;}if(!accountId){box?.remove();return;}
    if(!box){box=document.createElement('section');box.id='rmHome';box.className='rm-home';target.after(box);}
    const map=paths.find(p=>p.id===settings.active_roadmap);if(!map){box.innerHTML=`<h2>Choose your learning path</h2><p>Explore career, degree, contest, and open-source roadmaps.</p><a class="rm-button" href="/degree-roadmaps" data-nav="/degree-roadmaps">Explore roadmaps</a>`;return;}
    const s=roadmapSummary(map,progress),week=weeklyTasks(map,progress,settings.weekly_minutes,settings.focus[map.id]||[]),started=paths.filter(p=>p.id===map.id||p.nodes.some(n=>progress[progressKey(p.id,n.id)]));
    box.innerHTML=`<div><p class="rm-kicker">CONTINUE YOUR LEARNING PATH</p><h2>${esc(map.title)}</h2><p>${s.next?'Next: '+esc(s.next.title):'Review your completed and skipped topics.'}</p><a class="rm-button rm-primary" href="/degree-roadmaps#learn=${map.id}" data-rm-home="${map.id}">Continue learning</a></div><div class="rm-home-week"><h3>This week · ${settings.weekly_minutes} min</h3><ul>${week.map(n=>`<li>${esc(n.title)} <small>${n.allocated} min</small></li>`).join('')}</ul></div><div class="rm-home-graph"><h3>Progress by path</h3>${started.map(p=>{const v=roadmapSummary(p,progress);return `<div><span>${esc(p.title)}</span><progress value="${v.done}" max="${v.total}" aria-label="${esc(p.title)} ${v.percent}% complete"></progress><strong>${v.percent}%</strong></div>`;}).join('')}<small>Completed core topics; skipped and optional topics do not count as completed.</small></div>`;
  }
  function hydrate(){
    const r=root();if(r!==rootNode){rootNode=r;resetDialog();full=false;document.body.classList.remove('rm-full-open');if(r){const state=urlState();activeId=paths.some(p=>p.id===state.path)?state.path:'';category=active()?.category||'course';semester='all';render();fitCanvas();if(state.node)showTopic(state.node);} }
    sync();renderHome();
  }
  document.addEventListener('click',async e=>{
    const t=e.target.closest?.('[data-rm],[data-rm-open],[data-rm-category],[data-rm-view],[data-rm-node],[data-rm-unpin],[data-rm-home]');if(!t)return;
    if(t.dataset.rmHome){e.preventDefault();bridge.navigate('/degree-roadmaps');history.replaceState({},'','/degree-roadmaps#learn='+t.dataset.rmHome);activeId=t.dataset.rmHome;return;}
    if(t.dataset.rmOpen){openPath(t.dataset.rmOpen);return;}
    if(t.dataset.rmNode){showTopic(t.dataset.rmNode,t);return;}
    if(t.dataset.rmUnpin){await pin(t.dataset.rmUnpin);return;}
    if(t.dataset.rmCategory){category=t.dataset.rmCategory;filter='all';render();root()?.querySelector(`[data-rm-category="${category}"]`)?.focus();return;}
    if(t.dataset.rmView){view=t.dataset.rmView;render();fitCanvas();root()?.querySelector(`[data-rm-view="${view}"]`)?.focus();return;}
    switch(t.dataset.rm){
      case 'retry':sync(true);break;
      case 'signin':bridge.signin();break;
      case 'library':resetDialog();activeId='';full=false;setURL('','',true);render();root()?.querySelector('h1')?.setAttribute('tabindex','-1');root()?.querySelector('h1')?.focus();break;
      case 'clear':query='';filter='all';render();document.getElementById('rmSearch')?.focus();break;
      case 'close-topic':closeTopic();break;
      case 'pin':await pin(topic);break;
      case 'activate':if(await saveSettings({...settings,active_roadmap:activeId})){render();bridge.toast('This is now your current learning path.');}break;
      case 'fullscreen':full=!full;render();fitCanvas();root()?.querySelector('[data-rm="fullscreen"]')?.focus();break;
      case 'zoom-in':zoom=Math.min(1.6,zoom+.15);fitCanvas(false);break;
      case 'zoom-out':zoom=Math.max(.3,zoom-.15);fitCanvas(false);break;
      case 'fit':fitCanvas();break;
      case 'reset':zoom=1;fitCanvas(false);document.getElementById('rmViewport')?.scrollTo(0,0);break;
    }
  });
  document.addEventListener('input',e=>{if(e.target.id!=='rmSearch')return;const pos=e.target.selectionStart;query=e.target.value;render();const field=document.getElementById('rmSearch');field?.focus();try{field?.setSelectionRange(pos,pos);}catch{}});
  document.addEventListener('change',async e=>{
    if(e.target.id==='rmFilter'){filter=e.target.value;render();document.getElementById('rmFilter')?.focus();}
    if(e.target.id==='rmSemester'){semester=e.target.value;render();fitCanvas();document.getElementById('rmSemester')?.focus();}
    if(e.target.id==='rmTopicStatus')await saveStatus(e.target.value);
    if(e.target.id==='rmBudget'){await saveSettings({...settings,active_roadmap:activeId,weekly_minutes:Number(e.target.value)});render();document.getElementById('rmBudget')?.focus();}
  });
  document.addEventListener('submit',async e=>{if(e.target.id!=='rmReportForm')return;e.preventDefault();const message=document.getElementById('rmReportMessage');if(!accountId){message.textContent='Sign in from My account to send a report. Your text stays here.';return;}const b=e.target.querySelector('button');b.disabled=true;try{await api('/api/student/roadmap-reports','POST',{roadmap_id:activeId,node_id:topic,...Object.fromEntries(new FormData(e.target))});message.textContent='Sent to the administrator review queue. Thank you.';}catch(error){message.textContent=error.message;b.disabled=false;}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&full&&!topic){full=false;render();root()?.querySelector('[data-rm="fullscreen"]')?.focus();}});
  let drag=null;
  document.addEventListener('pointerdown',e=>{const vp=e.target.closest?.('#rmViewport');if(!vp||e.target.closest('button')||e.pointerType==='touch')return;drag={vp,x:e.clientX,y:e.clientY,left:vp.scrollLeft,top:vp.scrollTop};vp.setPointerCapture(e.pointerId);});
  document.addEventListener('pointermove',e=>{if(drag){drag.vp.scrollLeft=drag.left+drag.x-e.clientX;drag.vp.scrollTop=drag.top+drag.y-e.clientY;}});
  document.addEventListener('pointerup',()=>drag=null);document.addEventListener('pointercancel',()=>drag=null);
  function locationChanged(){if(!root())return;const s=urlState();if(s.path&&paths.some(p=>p.id===s.path)){activeId=s.path;render();fitCanvas();if(s.node)showTopic(s.node);else resetDialog();}else{activeId='';resetDialog();render();}}
  window.addEventListener('popstate',locationChanged);window.addEventListener('hashchange',locationChanged);
  // Read the server's degree curriculum so the map and existing semester checklist share IDs.
  fetch('/api/learning-paths').then(r=>{if(!r.ok)throw new Error();return r.json();}).then(data=>{paths=data.paths;mergeLegacy();render();renderHome();}).catch(()=>{});
  return {page,hydrate,sync,legacyChanged:()=>{if(!loading){mergeLegacy();render();renderHome();}},summary:()=>{const p=paths.find(p=>p.id===settings.active_roadmap);return p?{path:p,...roadmapSummary(p,progress)}:null;}};
}

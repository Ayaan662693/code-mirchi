// Student workspace and account hub. All private data is loaded from account-scoped APIs.
export function installWorkspaceUI(bridge) {
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const $=id=>document.getElementById(id);
  const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const dateLabel=date=>new Date(date+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
  const field=(label,name,type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" ${extra}></label>`;
  const button=(text,attrs='')=>`<button class="button" type="button" ${attrs}>${text}</button>`;
  const gate=()=>`<div class="ws-empty"><h2>Your own space to grow.</h2><p>Sign in to see your saved deadlines, finished projects, and personal drafts.</p>${button('My account / Sign in','data-action="open-account"')}</div>`;
  let providers=null,admin=false,calendar=[],completed=[],drafts={resume_text:'',portfolio_fields:{}},loadedFor=null,loadPromise=null,calendarMonth=today().slice(0,7),calendarFilter='all',pendingImport=null,phoneRetryAt=0;
  let lastAccountId=null,requestVersion=0,saveTimer,dirtyDraft=false;
  const authReturn=new URLSearchParams(location.search);
  let pendingGoogleLink=authReturn.get('auth_error')==='existing_account',accountNotice='';
  if(pendingGoogleLink)accountNotice='Google confirmed your identity, but this email already has a Code Mirchi account. Sign in below with your Code Mirchi password (not your Google password), then connect Google to keep your saved progress.';
  const api=async(url,options={})=>{const r=await fetch(url,{...options,headers:{'Content-Type':'application/json',...options.headers}});const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not complete this request.');return data;};
  const post=(url,body={},method='POST')=>api(url,{method,body:JSON.stringify(body)});
  const showError=(form,message)=>{let el=form.querySelector('[data-form-message]');if(!el){el=document.createElement('p');el.dataset.formMessage='';el.setAttribute('role','alert');form.append(el);}el.textContent=message;};
  const notice=msg=>bridge.toast(msg);
  const accountLabel=()=>{const s=bridge.student();return s?.email&&!s.email.endsWith('.invalid')?s.email:s?.display_name||'Student account';};
  const accountHTML=()=>`<div class="student-setup-dialog account-dialog ws-account">
    <button class="setup-close" type="button" data-action="close-account" aria-label="Close account dialog">×</button>
    <div class="ws-account-brand"><span aria-hidden="true">🌶️</span><span>YOUR CODE MIRCHI ACCOUNT</span></div>
    <h2 id="accountModalTitle">Your next chapter.</h2><p id="accountModalDescription">One account for your skills, deadlines, and next big move.</p>
    <p id="wsAccountNotice" class="ws-account-notice" role="status" hidden></p>
    <div class="ws-auth-tabs" role="tablist" aria-label="Sign-in method">
      ${[['email','Email'],['google','Google'],['phone','Phone'],['admin','Admin']].map(([id,name])=>`<button type="button" role="tab" id="authTab-${id}" aria-controls="authPanel-${id}" aria-selected="${id==='email'}" tabindex="${id==='email'?0:-1}" data-auth-tab="${id}">${name}</button>`).join('')}
    </div>
    <div id="authPanel-email" role="tabpanel" aria-labelledby="authTab-email">
      <div id="wsSignedIn" hidden><div class="ws-session"><span class="ws-status-dot"></span><strong id="wsAccountLabel"></strong><p>Your work is saved to this account.</p></div><div class="ws-actions">${button('Privacy & account settings','id="accountSettingsBtn"')}${button('Sign out','id="accountLogoutBtn"')}</div></div>
      <div id="wsEmailEntry"><div class="account-mode-switch" role="group" aria-label="Account action"><button type="button" class="active" data-account-mode="login">Sign in</button><button type="button" data-account-mode="register">Create account</button></div>
      <form id="accountForm"><div id="accountNameField" hidden><label for="accountName">Your name</label><input id="accountName" name="name" maxlength="60" autocomplete="name"></div><label for="accountEmail">Email address</label><input id="accountEmail" name="email" type="email" maxlength="254" autocomplete="username" required placeholder="you@example.com"><label for="accountPassword">Password</label><div class="ws-password"><input id="accountPassword" name="password" type="password" minlength="10" maxlength="200" autocomplete="current-password" required aria-describedby="wsPasswordHelp"><button type="button" data-show-password="accountPassword" aria-label="Show password" aria-pressed="false">Show</button></div><p id="wsPasswordHelp" class="ws-help">Use at least 10 characters. Password managers and paste are welcome.</p><p data-form-message role="alert"></p><button class="button setup-submit" id="accountSubmitBtn" type="submit">Sign in →</button></form></div>
    </div>
    <div id="authPanel-google" role="tabpanel" aria-labelledby="authTab-google" hidden><div class="ws-provider-icon" aria-hidden="true">G</div><h3>Continue with Google</h3><p>Use your Google account. Code Mirchi only requests your name, email, and identity—not access to your inbox.</p><a class="button" id="wsGoogleStart" href="/api/auth/google/start">Continue with Google ↗</a><p id="wsGoogleStatus" class="ws-help" role="status"></p></div>
    <div id="authPanel-phone" role="tabpanel" aria-labelledby="authTab-phone" hidden><h3>A code. And you’re in.</h3><p>Use a phone number you own. We’ll text a one-time verification code.</p><p id="wsPhoneStatus" class="ws-help" role="status"></p><form id="wsPhoneStart">${field('Your name (for a new account)','name','text','maxlength="60" autocomplete="name"')}${field('Phone number with country code','phone','tel','required autocomplete="tel" placeholder="+919876543210" pattern="\\+[1-9][0-9]{7,14}"')}<p class="ws-help">SMS verification is handled by Twilio. Standard message rates may apply.</p><button class="button" type="submit">Send verification code</button><p data-form-message role="alert"></p></form><form id="wsPhoneCheck" hidden>${field('Six-digit verification code','code','text','required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"')}<button class="button" type="submit">Verify & continue →</button><p data-form-message role="alert"></p></form></div>
    <div id="authPanel-admin" role="tabpanel" aria-labelledby="authTab-admin" hidden><h3>Administrator access</h3><p>For the Code Mirchi team. Student sign-ins never grant administrator access.</p><form id="wsAdminLogin">${field('Administrator access key','key','password','required autocomplete="off" maxlength="512"')}<button class="button" type="submit">Open admin dashboard →</button><p data-form-message role="alert"></p></form><div id="wsAdminSession" hidden><p>You’re signed in as an administrator.</p><div class="ws-actions">${button('Open dashboard','data-ws="admin-open"')}${button('Sign out of admin','data-ws="admin-logout"')}</div></div></div>
    <p class="account-privacy-note">Your student data stays private. Manage visibility, export your data, or delete your account in settings.</p>
  </div>`;
  $('accountModal').innerHTML=accountHTML();
  async function openAccount(tab=pendingGoogleLink&&bridge.student()?'google':'email') {
    const modal=$('accountModal');modal.classList.add('open');bridge.syncDialog(modal);selectAuthTab(tab);$('accountModalTitle').textContent=bridge.student()?'My account.':'Your next chapter.';
    $('wsSignedIn').hidden=!bridge.student();$('wsEmailEntry').hidden=Boolean(bridge.student());$('wsAccountLabel').textContent=accountLabel();
    document.querySelectorAll('#accountForm [data-form-message]').forEach(el=>el.textContent='');
    $('wsAccountNotice').textContent=accountNotice;$('wsAccountNotice').hidden=!accountNotice;
    if(pendingGoogleLink&&!bridge.student()){bridge.setAccountMode('login');$('accountModalTitle').textContent='Connect your existing account.';}
    (tab==='email'&&bridge.student()?$('accountSettingsBtn'):$('authTab-'+tab)).focus();
    try{const [p,a]=await Promise.all([api('/api/auth/providers'),api('/api/auth/admin/me')]);providers=p;admin=a.authenticated;renderProviders();}catch{['wsGoogleStatus','wsPhoneStatus'].forEach(id=>$(id).textContent='Could not check availability. Please try again.');}
  }
  function selectAuthTab(tab){
    for(const id of ['email','google','phone','admin']){$('authPanel-'+id).hidden=id!==tab;$('authTab-'+id).setAttribute('aria-selected',String(id===tab));$('authTab-'+id).tabIndex=id===tab?0:-1;}
  }
  async function afterEmailLogin(){
    if(!pendingGoogleLink)return false;
    accountNotice='You’re signed in to Code Mirchi. Choose Connect Google below and select the same Google account. After connecting it, you can use Google to sign in next time.';
    await openAccount('google');return true;
  }
  function renderProviders(){
    if(!providers)return;
    const signed=Boolean(bridge.student()),g=$('wsGoogleStart');g.href='/api/auth/google/start'+(signed?'?link=1':'');g.textContent=signed?'Connect Google ↗':'Continue with Google ↗';g.hidden=!providers.google;
    $('wsGoogleStatus').textContent=providers.google?(signed?'Connect Google to this account so you keep the same saved progress.':'Already have an email account? Sign in with email first, then connect Google here.'):'Google sign-in is being set up. Email sign-in is available now.';
    $('wsPhoneStatus').textContent=providers.phone?(signed?'This number will be connected to your current account.':'Already have an account? Sign in first to connect your number and keep your existing progress.'):'Phone sign-in is being set up. Email sign-in is available now.';
    $('wsPhoneStart').hidden=!providers.phone;$('wsPhoneCheck').hidden=true;
    $('wsAdminLogin').hidden=admin;$('wsAdminSession').hidden=!admin;
  }
  function page(route){
    if(route==='/calendar')return `<section class="ws-page"><p class="eyebrow">YOUR TIME, IN ONE PLACE</p><h1>The Mirchi calendar.</h1><p>Saved opportunities, hackathon dates, contests, and your own next steps.</p><div id="wsCalendarRoot" aria-live="polite"><p>Loading your calendar…</p></div></section>`;
    if(route==='/my-projects')return `<section class="ws-page"><p class="eyebrow">BUILD IT. SHOW IT.</p><h1>Your work deserves a spotlight.</h1><p>Save what you actually built, then carry it into your resume and portfolio.</p><div id="wsProjectsRoot" aria-live="polite"><p>Loading your projects…</p></div></section>`;
    if(route==='/admin')return `<section class="ws-page"><p class="eyebrow">CODE MIRCHI · ADMINISTRATION</p><h1>Keep the community growing.</h1><div id="wsAdminRoot" aria-live="polite"><p>Checking administrator access…</p></div></section>`;
    return '';
  }
  async function load(force=false){
    const s=bridge.student();if(!s){calendar=[];completed=[];drafts={resume_text:'',portfolio_fields:{}};loadedFor=null;render();return;}
    if(!force&&loadedFor===s.id){render();return;}
    if(loadPromise&&!force)return loadPromise;
    const version=++requestVersion,id=s.id;
    loadPromise=Promise.all([api('/api/student/calendar'),api('/api/student/completed-projects'),api('/api/student/work-drafts')]).then(([c,p,w])=>{if(bridge.student()?.id!==id||version!==requestVersion)return;calendar=c.items;completed=p.projects;drafts=w;loadedFor=id;render();}).catch(error=>{if(version!==requestVersion)return;for(const root of ['wsCalendarRoot','wsProjectsRoot'])if($(root))$(root).innerHTML=`<div class="ws-empty"><p>${esc(error.message)}</p>${button('Try again','data-ws="refresh"')}</div>`;}).finally(()=>{if(version===requestVersion)loadPromise=null;});
    return loadPromise;
  }
  function sync(){
    const id=bridge.student()?.id||null;
    document.body.classList.toggle('ws-authenticated',Boolean(id));
    if(lastAccountId!==id){lastAccountId=id;requestVersion++;loadedFor=null;loadPromise=null;calendar=[];completed=[];drafts={resume_text:'',portfolio_fields:{}};dirtyDraft=false;clearTimeout(saveTimer);pendingImport=null;const section=$('atsHubSection');if(section){delete section.dataset.draftsLoaded;section.querySelectorAll('input[id^=pf],input[id^=proj],textarea[id^=pf],#resumeTextarea').forEach(el=>el.value='');$('wsProjectImport')?.remove();bridge.renderPortfolio();}load();}
    renderHome();
  }
  function hydrate(){
    sync();
    if($('wsCalendarRoot')||$('wsProjectsRoot')||document.querySelector('#top')||$('atsHubSection'))load();
    if($('wsAdminRoot')&&!$('wsAdminRoot').dataset.loaded){$('wsAdminRoot').dataset.loaded='1';loadAdmin();}
    for(const card of document.querySelectorAll('.competitive-card'))if(!card.querySelector('[data-ws-contest]')){const title=card.querySelector('h3')?.textContent;if(title){const b=document.createElement('button');b.type='button';b.className='ws-text-button';b.dataset.wsContest=title;b.textContent='Add a date to my calendar →';card.append(b);}}
    renderProjectImport();
    applyDrafts();
  }
  function render(){sync();renderCalendar();renderCompleted();renderProjectImport();applyDrafts();}
  function renderHome(){
    const main=$('top');if(!main)return;
    let box=$('wsHome');if(!box){box=document.createElement('section');box.id='wsHome';box.className='ws-home';const story=main.querySelector('.mirchi-story');if(story)story.after(box);else main.prepend(box);}
    box.hidden=!bridge.student();if(!bridge.student())return;
    const s=bridge.student(),roadmap=bridge.roadmap(),upcoming=calendar.filter(x=>x.date>=today()),first=upcoming[0];
    const tasks=(roadmap?.active_semester?.tasks||[]).filter(t=>!t.completed),budget=Math.max(1,Math.min(5,Math.floor((bridge.profile()?.weekly_minutes||300)/120)));
    box.innerHTML=`<div class="ws-welcome"><div><p class="eyebrow">A LITTLE PROGRESS, EVERY DAY</p><h1>Let’s get cooking, ${esc(s.display_name.split(' ')[0])}.</h1><p>Your next steps are ready. Pick one and make it count.</p></div><a class="button button-light" href="/calendar" data-nav="/calendar">My calendar ↗</a></div><div class="ws-summary-grid"><a href="/degree-roadmaps" data-nav="/degree-roadmaps" class="ws-summary-card"><span>CONTINUE YOUR ROADMAP ↗</span><h2>${esc(roadmap?.degree?.name||'Your degree plan')}</h2><p>${esc(tasks[0]?.text||'Review your plan and choose the next semester.')}</p><strong>${roadmap?.overall_stats?.progress_percent||0}% complete · Semester ${bridge.profile()?.semester||1}</strong></a><a href="/calendar" data-nav="/calendar" class="ws-summary-card"><span>NEXT SAVED DATE ↗</span><h2>${first?esc(dateLabel(first.date)):'Room to plan.'}</h2><p>${first?esc(first.title):'Save an opportunity or add a deadline to your calendar.'}</p><strong>${upcoming.length} upcoming dates</strong></a><a href="/my-projects" data-nav="/my-projects" class="ws-summary-card"><span>THIS WEEK’S FOCUS ↗</span><h2>${Math.min(tasks.length,budget)} roadmap steps</h2><p>${bridge.trackers().filter(x=>x.status!=='Completed').length} personal tasks in progress. ${completed.length} finished projects ready to showcase.</p><strong>Turn your work into your next opportunity →</strong></a></div>`;
  }
  function renderCalendar(){
    const root=$('wsCalendarRoot');if(!root)return;if(!bridge.student()){root.innerHTML=gate();return;}
    const visible=calendar.filter(x=>x.date.startsWith(calendarMonth)&&(calendarFilter==='all'||x.category===calendarFilter));
    const [year,month]=calendarMonth.split('-').map(Number),first=new Date(year,month-1,1),days=new Date(year,month,0).getDate();
    root.innerHTML=`<div class="ws-toolbar"><div class="ws-actions">${button('←','data-ws="month-prev" aria-label="Previous month"')}<label class="ws-month-label">Month<input id="wsCalendarMonth" type="month" value="${calendarMonth}"></label>${button('→','data-ws="month-next" aria-label="Next month"')}${button('Today','data-ws="month-today"')}</div><label>Show<select id="wsCalendarFilter">${['all','personal','contest','hackathon','application','project','interview','resume'].map(x=>`<option value="${x}" ${calendarFilter===x?'selected':''}>${x==='all'?'All dates':x[0].toUpperCase()+x.slice(1)}</option>`).join('')}</select></label><a class="button button-light" href="/api/student/calendar.ics" download>Export calendar (.ics) ↓</a></div><p class="ws-help">All dates are all-day. Saved hackathons show their start date; applications show published deadlines. Listings without exact dates are omitted. Calendar export is a snapshot, not a live subscription.</p><div class="ws-calendar" aria-label="Calendar for ${calendarMonth}">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<span class="ws-weekday">${x}</span>`).join('')}${Array.from({length:first.getDay()},()=>'<div class="ws-day ws-day-empty" aria-hidden="true"></div>').join('')}${Array.from({length:days},(_,i)=>{const date=`${calendarMonth}-${String(i+1).padStart(2,'0')}`,items=visible.filter(x=>x.date===date);return `<div class="ws-day ${date===today()?'ws-today':''}"><time datetime="${date}">${i+1}</time>${items.slice(0,2).map(x=>`<span title="${esc(x.title)}">${esc(x.title)}</span>`).join('')}${items.length>2?`<small>+${items.length-2} more</small>`:''}</div>`;}).join('')}</div><h2 class="ws-subhead">${new Date(year,month-1,1).toLocaleDateString(undefined,{month:'long',year:'numeric'})} agenda</h2><div class="ws-agenda">${visible.length?visible.map(x=>`<article class="ws-agenda-item"><div class="ws-date">${esc(dateLabel(x.date))}</div><div><span class="ws-chip">${esc(x.category)} · ${esc(x.source)}</span><h3>${esc(x.title)}</h3><p>${esc(x.notes||'')}${x.reminder_days>=0?` · Reminder in exported calendar: ${x.reminder_days} day(s) before.`:''}</p></div><div class="ws-actions">${x.url&&/^https:\/\//.test(x.url)?`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Official page ↗</a>`:''}<a href="/api/student/calendar.ics?id=${encodeURIComponent(x.id)}" download>Export</a>${x.source==='personal'?button('Remove',`data-ws-calendar-delete="${esc(x.id)}"`):''}</div></article>`).join(''):'<div class="ws-empty">No dates this month. Add one below or save an opportunity.</div>'}</div><details class="ws-card" id="wsCalendarAdd"><summary>Add a deadline or contest date</summary><form id="wsCalendarForm" class="ws-form">${field('Title','title','text','required maxlength="140"')}${field('Date','date','date','required')}<label>Category<select name="category">${['personal','contest','hackathon','application','project','interview','resume'].map(x=>`<option value="${x}">${x}</option>`).join('')}</select></label>${field('Official link (optional)','url','url','placeholder="https://…" maxlength="1000"')}<label>Reminder when imported into your calendar<select name="reminder_days"><option value="-1">No reminder</option><option value="0">On the day</option><option value="1">1 day before</option><option value="3">3 days before</option><option value="7">1 week before</option></select></label><label>Notes<textarea name="notes" maxlength="1000" rows="2"></textarea></label><p class="ws-help">Import the .ics file into Google Calendar, Apple Calendar, or Outlook. Reminder behavior depends on that calendar’s settings. Code Mirchi does not send reminder SMS or emails.</p><button class="button" type="submit">Save date →</button><p data-form-message role="alert"></p></form></details>`;
  }
  function projectEditor(p={}){return `<form id="wsProjectForm" class="ws-form"><input type="hidden" name="id" value="${esc(p.id||'')}"><input type="hidden" name="tracker_id" value="${esc(p.tracker_id||'')}">${field('Project title','title','text',`required maxlength="140" value="${esc(p.title||'')}"`)}<label>What did you build?<textarea name="description" rows="3" maxlength="1500" required>${esc(p.description||'')}</textarea></label>${field('Skills / tech stack','skills','text',`maxlength="400" placeholder="React, Python, PostgreSQL" value="${esc(p.skills||'')}"`)}${field('GitHub repository (optional)','github_url','url',`placeholder="https://github.com/…" value="${esc(p.github_url||'')}"`)}${field('Live demo (optional)','demo_url','url',`placeholder="https://…" value="${esc(p.demo_url||'')}"`)}<label>Outcome or measured impact (optional)<textarea name="impact" rows="2" maxlength="500" placeholder="Only include outcomes you can explain and support.">${esc(p.impact||'')}</textarea></label>${field('Completion date','completed_date','date',`required value="${esc(p.completed_date||today())}"`)}<button class="button" type="submit">Save completed project →</button><p data-form-message role="alert"></p></form>`;}
  function renderCompleted(){
    const root=$('wsProjectsRoot');if(!root)return;if(!bridge.student()){root.innerHTML=gate();return;}
    root.innerHTML=`<div class="ws-actions"><a href="/project-vault" data-nav="/project-vault" class="button button-light">Find a project idea ↗</a><a href="/resume-builder" data-nav="/resume-builder">Open resume lab ↗</a><a href="/portfolio-builder" data-nav="/portfolio-builder">Open portfolio studio ↗</a></div><div class="ws-project-grid">${completed.length?completed.map(p=>`<article class="ws-card"><span class="ws-chip">Completed ${esc(dateLabel(p.completed_date))}</span><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><p><strong>${esc(p.skills)}</strong></p>${p.impact?`<p>${esc(p.impact)}</p>`:''}<div class="ws-actions">${button('Add to resume',`data-ws-import="${esc(p.id)}" data-destination="resume"`)}${button('Add to portfolio',`data-ws-import="${esc(p.id)}" data-destination="portfolio"`)}${button('Edit',`data-ws-edit-project="${esc(p.id)}"`)}</div></article>`).join(''):'<div class="ws-empty"><h2>Your first finished project goes here.</h2><p>Add the work you’ve completed, including your own projects outside the project vault.</p></div>'}</div><details class="ws-card" id="wsProjectEditor"><summary>Record a completed project</summary><div id="wsProjectEditorBody">${projectEditor()}</div></details>`;
  }
  function renderProjectImport(){
    const section=$('atsHubSection');if(!section||!bridge.student())return;
    let box=$('wsProjectImport');if(!box){box=document.createElement('section');box.id='wsProjectImport';box.className='ws-card ws-import';section.prepend(box);}
    if(box.dataset.version===JSON.stringify([completed.map(p=>p.id+p.updated_at),pendingImport]))return;
    box.dataset.version=JSON.stringify([completed.map(p=>p.id+p.updated_at),pendingImport]);
    box.innerHTML=`<div><span class="eyebrow">YOUR PROJECTS → YOUR NEXT OPPORTUNITY</span><h2>Bring your own work.</h2><p>Import a finished project using your saved description and evidence. Review it before sharing.</p></div>${completed.length?`<label>Completed project<select id="wsImportProject">${completed.map(p=>`<option value="${esc(p.id)}" ${pendingImport?.id===p.id?'selected':''}>${esc(p.title)}</option>`).join('')}</select></label><div class="ws-actions">${button('Append to resume','data-ws="import-resume"')}<label>Portfolio position<select id="wsImportSlot"><option value="1">Project 1</option><option value="2">Project 2</option></select></label>${button('Use in portfolio','data-ws="import-portfolio"')}</div><p class="ws-help">Appending keeps your resume text. Portfolio import replaces only the project position you select.</p>`:'<p>Record a finished project to import it here.</p>'}<div class="ws-actions"><a href="/my-projects" data-nav="/my-projects">Manage my projects ↗</a>${button('Save resume & portfolio draft','data-ws="save-drafts"')}</div><p id="wsDraftStatus" role="status">Private drafts are saved to your account when you choose Save.</p>`;
  }
  function applyDrafts(){
    const section=$('atsHubSection');if(!section||!bridge.student()||loadedFor!==bridge.student().id||section.dataset.draftsLoaded===bridge.student().id)return;
    section.dataset.draftsLoaded=bridge.student().id;
    // Clear demo persona only for the account's first draft; never claim sample work as their own.
    const inputs=section.querySelectorAll('[id^="pf"], [id^="proj"]');
    for(const input of inputs)if(input.matches('input,textarea'))input.value=drafts.portfolio_fields[input.id]??'';
    if(!Object.keys(drafts.portfolio_fields).length){if($('pfName'))$('pfName').value=bridge.student().display_name;if($('pfEmail'))$('pfEmail').value=bridge.student().email?.endsWith('.invalid')?'':bridge.student().email||'';}
    if($('resumeTextarea'))$('resumeTextarea').value=drafts.resume_text||'';
    bridge.renderPortfolio();
    if(pendingImport?.destination==='resume')importProject(pendingImport.id,'resume').catch(error=>notice(error.message));
    if(pendingImport?.destination==='portfolio'){pendingImport=null;$('wsProjectImport')?.scrollIntoView({block:'start',behavior:'smooth'});}
  }
  function collectDrafts(){const fields={};for(const el of document.querySelectorAll('#atsHubSection input[id^="pf"],#atsHubSection textarea[id^="pf"],#atsHubSection input[id^="proj"]'))fields[el.id]=el.value;return {resume_text:$('resumeTextarea')?.value??drafts.resume_text,portfolio_fields:fields};}
  async function saveDrafts(){if(!bridge.student()||!$('atsHubSection'))return;const data=collectDrafts();try{await post('/api/student/work-drafts',data,'PUT');drafts=data;dirtyDraft=false;if($('wsDraftStatus'))$('wsDraftStatus').textContent='Draft saved to your account.';}catch(error){if($('wsDraftStatus'))$('wsDraftStatus').textContent=error.message;throw error;}}
  async function importProject(id,destination){
    const p=completed.find(x=>x.id===id);if(!p)return;
    if(!$('atsHubSection')){pendingImport={id,destination};bridge.navigate(destination==='resume'?'/resume-builder':'/portfolio-builder');return;}
    pendingImport=null;
    if(destination==='resume'){
      const block=[p.title,p.skills&&`Technologies: ${p.skills}`,p.description,p.impact&&`Outcome: ${p.impact}`,p.github_url&&`GitHub: ${p.github_url}`,p.demo_url&&`Demo: ${p.demo_url}`].filter(Boolean).join('\n');
      const ta=$('resumeTextarea');if(!ta.value.includes(block)){ta.value=[ta.value.trim(),block].filter(Boolean).join('\n\n');}
      bridge.scanner();ta.dispatchEvent(new Event('input',{bubbles:true}));ta.focus();
    }else{
      const slot=$('wsImportSlot')?.value||'1';for(const [prefix,value] of Object.entries({Title:p.title,Stack:p.skills,Desc:p.description,Live:p.demo_url,Repo:p.github_url,Metric:p.impact}))if($('proj'+prefix+slot))$('proj'+prefix+slot).value=value;
      bridge.portfolioTab();bridge.renderPortfolio();
    }
    dirtyDraft=true;await saveDrafts();notice('Project added to your private draft. Review it before sharing.');
  }
  async function loadAdmin(){
    const root=$('wsAdminRoot');if(!root)return;
    try{
      const [o,l,s,u]=await Promise.all([api('/api/admin/overview'),api('/api/admin/listing-reports'),api('/api/admin/student-safety-reports'),api('/api/admin/usage-summary')]);
      if(!$('wsAdminRoot'))return;admin=true;
      root.innerHTML=`<div class="ws-toolbar"><p>Authenticated administrator · session expires after 4 hours</p><div class="ws-actions">${button('Refresh','data-ws="admin-refresh"')}${button('Sign out of admin','data-ws="admin-logout"')}</div></div><div class="ws-summary-grid">${[['Students',o.students],['Open listing reports',o.open_listing_reports],['Open safety reports',o.open_safety_reports],['Completed projects',o.completed_projects]].map(([label,n])=>`<div class="ws-summary-card"><span>${label}</span><h2>${n}</h2></div>`).join('')}</div><div class="ws-card"><h2>Sign-in services</h2><p>Google: ${o.providers.google?'Configured':'Setup required'} · Phone / Twilio: ${o.providers.phone?'Configured':'Setup required'}</p><p>Configuration status does not confirm successful delivery. Test each provider after setup.</p></div><h2 class="ws-subhead">Reports to review</h2>${[['listing',l.reports],['safety',s.reports]].map(([kind,rows])=>`<h3>${kind==='listing'?'Listing accuracy':'Student safety'}</h3>${rows.length?rows.map(r=>`<article class="ws-card"><span class="ws-chip">${esc(r.listing_kind||'Student safety')}</span><h3>${esc(r.reason)}</h3><p>${esc(r.details||'No extra details provided.')}</p><p class="ws-help">Reference: ${esc(r.listing_id||r.reported_name||r.squad_id||r.id)}</p><form class="ws-report-form ws-form" data-kind="${kind}" data-id="${esc(r.id)}"><label>Review outcome<select name="status"><option value="reviewed">Reviewed</option><option value="actioned">Action taken</option><option value="dismissed">Dismissed</option></select></label>${kind==='listing'?'<label>Reviewer note<textarea name="reviewer_note" maxlength="500" rows="2"></textarea></label>':''}<button class="button" type="submit">Save review</button><p data-form-message role="alert"></p></form></article>`).join(''):'<p class="ws-empty">No open reports.</p>'}`).join('')}<h2 class="ws-subhead">Listing verification</h2><p>Open the official page and check dates and eligibility before recording a review. This updates the review date; it does not automatically validate a listing.</p><div class="ws-admin-listings">${o.listings.map(x=>`<details class="ws-card"><summary>${esc(x.title)}</summary><p>${esc(x.kind)} · Last reviewed: ${esc(x.last_verified_at||'Never')} · Date: ${esc(x.deadline||'Not published')}</p>${/^https:\/\//.test(x.source_url)?`<a href="${esc(x.source_url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>`:''}<form class="ws-verify-form ws-form" data-kind="${x.kind}" data-id="${esc(x.id)}">${field('Official source reviewed','verification_source_url','url',`required value="${esc(x.source_url||'')}"`)}<label>What did you verify?<textarea name="verification_note" required maxlength="500" rows="2"></textarea></label><label class="ws-checkbox"><input type="checkbox" required> I checked the official source, dates, and eligibility.</label><button class="button" type="submit">Record verification</button><p data-form-message role="status"></p></form></details>`).join('')}</div><h2 class="ws-subhead">Opt-in usage · last 30 days</h2><p>Aggregate counts only. No student identities are attached.</p><div class="ws-card">${u.summary.length?u.summary.map(x=>`<p><strong>${esc(x.area)}</strong> · ${esc(x.event_name)}: ${x.total}</p>`).join(''):'<p>No opted-in activity recorded yet.</p>'}</div>`;
    }catch(error){admin=false;root.innerHTML=`<div class="ws-empty"><h2>Administrator sign-in required.</h2><p>${esc(error.message)}</p>${button('Sign in as administrator','data-ws="admin-signin"')}</div>`;}
  }
  document.addEventListener('click',async event=>{
    const target=event.target.closest('button,a');if(!target)return;
    try{
      if(target.id==='accountSettingsBtn'){api('/api/auth/methods').then(methods=>{const input=$('deleteAccountPassword');input.required=methods.password;input.hidden=!methods.password;const label=document.querySelector('label[for=deleteAccountPassword]');if(label)label.textContent=methods.password?'Confirm your password':'For Google/phone accounts, sign in again within five minutes before deleting.';}).catch(()=>{});}
      if(target.dataset.authTab){selectAuthTab(target.dataset.authTab);return;}
      if(target.dataset.showPassword){const input=$(target.dataset.showPassword);input.type=input.type==='password'?'text':'password';target.textContent=input.type==='password'?'Show':'Hide';target.setAttribute('aria-label',input.type==='password'?'Show password':'Hide password');target.setAttribute('aria-pressed',String(input.type==='text'));return;}
      if(target.dataset.wsCalendarDelete){target.disabled=true;await api('/api/student/calendar/'+encodeURIComponent(target.dataset.wsCalendarDelete),{method:'DELETE'});await load(true);notice('Date removed.');return;}
      if(target.dataset.wsEditProject){const p=completed.find(x=>x.id===target.dataset.wsEditProject);$('wsProjectEditorBody').innerHTML=projectEditor(p);$('wsProjectEditor').open=true;$('wsProjectEditor').scrollIntoView({block:'start',behavior:'smooth'});return;}
      if(target.dataset.wsImport){await importProject(target.dataset.wsImport,target.dataset.destination);return;}
      if(target.dataset.wsComplete){const t=bridge.trackers().find(x=>x.id===target.dataset.wsComplete);sessionStorage.setItem('cm_project_prefill',JSON.stringify({tracker_id:t.id,title:t.title,description:t.notes}));bridge.navigate('/my-projects');return;}
      if(target.dataset.wsContest){if(!bridge.student()){openAccount();return;}sessionStorage.setItem('cm_calendar_prefill',target.dataset.wsContest);bridge.navigate('/calendar');return;}
      if(!target.dataset.ws)return;
      switch(target.dataset.ws){
        case 'refresh':await load(true);break;
        case 'admin-signin':openAccount('admin');break;
        case 'admin-open':bridge.closeAccount();bridge.navigate('/admin');break;
        case 'admin-refresh':await loadAdmin();break;
        case 'admin-logout':await post('/api/auth/admin/logout');admin=false;renderProviders();if($('wsAdminRoot'))await loadAdmin();notice('Signed out of administrator access.');break;
        case 'month-prev':case 'month-next':{const [y,m]=calendarMonth.split('-').map(Number),date=new Date(y,m-1+(target.dataset.ws==='month-prev'?-1:1),1);calendarMonth=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;renderCalendar();break;}
        case 'month-today':calendarMonth=today().slice(0,7);renderCalendar();break;
        case 'save-drafts':await saveDrafts();break;
        case 'import-resume':await importProject($('wsImportProject').value,'resume');break;
        case 'import-portfolio':await importProject($('wsImportProject').value,'portfolio');break;
      }
    }catch(error){notice(error.message);target.disabled=false;}
  });
  document.addEventListener('submit',async event=>{
    const form=event.target;if(!form.matches('#wsPhoneStart,#wsPhoneCheck,#wsAdminLogin,#wsCalendarForm,#wsProjectForm,.ws-report-form,.ws-verify-form'))return;
    event.preventDefault();const submit=form.querySelector('[type="submit"]');submit.disabled=true;showError(form,'');const data=Object.fromEntries(new FormData(form));
    try{
      if(form.id==='wsPhoneStart'){
        if(Date.now()<phoneRetryAt)throw new Error('Please wait a minute before requesting another code.');
        await post('/api/auth/phone/start',{...data,link:Boolean(bridge.student())});phoneRetryAt=Date.now()+60000;$('wsPhoneCheck').hidden=false;showError(form,'Code sent. Check your SMS messages.');$('wsPhoneCheck').elements.code.focus();
      }else if(form.id==='wsPhoneCheck'){
        await post('/api/auth/phone/check',data);form.reset();await bridge.reloadAccount();bridge.closeAccount();sync();notice('Phone verified. Your account is ready.');
      }else if(form.id==='wsAdminLogin'){
        await post('/api/auth/admin/login',data);form.reset();admin=true;bridge.closeAccount();bridge.navigate('/admin');if($('wsAdminRoot'))await loadAdmin();
      }else if(form.id==='wsCalendarForm'){
        await post('/api/student/calendar',data);calendarMonth=data.date.slice(0,7);await load(true);notice('Date saved to your calendar.');
      }else if(form.id==='wsProjectForm'){
        await post('/api/student/completed-projects',data);await bridge.reloadTracker();await load(true);notice('Project saved. It’s ready for your resume and portfolio.');
      }else if(form.matches('.ws-report-form')){
        await post(`/api/admin/${form.dataset.kind==='listing'?'listing-reports':'student-safety-reports'}/${encodeURIComponent(form.dataset.id)}`,data,'PATCH');await loadAdmin();notice('Review saved.');
      }else if(form.matches('.ws-verify-form')){
        await post(`/api/admin/listings/${form.dataset.kind}/${encodeURIComponent(form.dataset.id)}/verify`,data);showError(form,'Verification recorded.');
      }
    }catch(error){showError(form,error.message);}finally{submit.disabled=false;}
  });
  document.addEventListener('change',async event=>{
    if(event.target.id==='wsCalendarMonth'&&/^\d{4}-\d{2}$/.test(event.target.value)){calendarMonth=event.target.value;renderCalendar();}
    if(event.target.id==='wsCalendarFilter'){calendarFilter=event.target.value;renderCalendar();}
    if(event.target.dataset.wsTrackerStatus){try{await post('/api/student/tracker/'+encodeURIComponent(event.target.dataset.wsTrackerStatus),{status:event.target.value},'PATCH');await bridge.reloadTracker();await load(true);}catch(error){notice(error.message);await bridge.reloadTracker();}}
  });
  document.addEventListener('keydown',event=>{
    if(event.target.matches('[data-auth-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const tabs=['email','google','phone','admin'],current=tabs.indexOf(event.target.dataset.authTab),index=event.key==='Home'?0:event.key==='End'?3:(current+(event.key==='ArrowRight'?1:3))%4;selectAuthTab(tabs[index]);$('authTab-'+tabs[index]).focus();}
    if(event.key==='Escape'&&$('accountModal').classList.contains('open'))bridge.closeAccount();
  });
  document.addEventListener('input',event=>{if(bridge.student()&&event.target.closest('#atsHubSection')&&event.target.matches('#resumeTextarea,[id^="pf"],[id^="proj"]')){dirtyDraft=true;if($('wsDraftStatus'))$('wsDraftStatus').textContent='Unsaved changes. Choose Save draft before leaving.';}});
  window.addEventListener('beforeunload',e=>{if(dirtyDraft){e.preventDefault();e.returnValue='';}});
  function applyPrefills(){
    if($('wsCalendarForm')&&sessionStorage.getItem('cm_calendar_prefill')){const title=sessionStorage.getItem('cm_calendar_prefill');sessionStorage.removeItem('cm_calendar_prefill');$('wsCalendarAdd').open=true;$('wsCalendarForm').elements.title.value=title;$('wsCalendarForm').elements.category.value='contest';}
    if($('wsProjectEditorBody')&&sessionStorage.getItem('cm_project_prefill')){try{const p=JSON.parse(sessionStorage.getItem('cm_project_prefill'));sessionStorage.removeItem('cm_project_prefill');$('wsProjectEditorBody').innerHTML=projectEditor(p);$('wsProjectEditor').open=true;}catch{sessionStorage.removeItem('cm_project_prefill');}}
  }
  const originalRender=render;render=()=>{originalRender();applyPrefills();};
  async function handleAuthReturn(){
    if(!authReturn.has('auth_error')&&!authReturn.has('auth_success'))return;
    const errors={google_unavailable:'Google sign-in is not configured yet. Use email to continue.',signin_first:'Sign in to your account first, then connect this method.',expired:'Your sign-in request expired. Please try again.',cancelled:'Google sign-in was cancelled.',existing_account:'This email already has an account. Sign in with your password first, then connect Google.',already_linked:'That sign-in method is already linked to another account.',google_failed:'Google sign-in could not be completed. Please try again.'};
    if(authReturn.has('auth_error')){
      accountNotice=accountNotice||errors[authReturn.get('auth_error')]||'Sign-in could not be completed. Please try again.';
      await openAccount();
    }else if(bridge.student()){
      pendingGoogleLink=false;accountNotice='Google is connected. You’re signed in and your progress is saved to this account.';
      await openAccount('google');notice('Signed in with Google.');
    }else{
      accountNotice='Google returned successfully, but Code Mirchi could not restore your session. Please try signing in again and allow cookies for this site.';
      await openAccount('google');
    }
    const clean=new URL(location.href);clean.searchParams.delete('auth_error');clean.searchParams.delete('auth_success');history.replaceState({},'',clean.pathname+clean.search+clean.hash);
  }
  return {openAccount,afterEmailLogin,handleAuthReturn,page,hydrate,sync,refresh:()=>load(true),dirty:()=>dirtyDraft};
}

// One product image, four scroll-linked chapters. No scroll interception or animation library.
const chapters = [
  { label: 'The spark', kicker: 'YOUR NEXT CHAPTER STARTS HERE', title: 'A little spice.<br>A lot of <em>potential.</em>', body: 'From your first line of code to your first big break. Make something of your college years.', links: [['/degree-roadmaps','Find my roadmap'],['/project-vault','Explore projects']], note: 'Grown with curiosity. Built with ambition.' },
  { label: 'Learn', kicker: '01 / FIND YOUR DIRECTION', title: 'Find your<br><em>own flavour.</em>', body: 'A clear path for your degree. A weekly plan at your pace. Less wondering where to start, more getting somewhere.', links: [['/degree-roadmaps','Course & competitive paths'],['/resource-shelf','Your resource shelf']], note: 'Five degree paths. One that feels like you.' },
  { label: 'Build', kicker: '02 / PUT YOUR SKILLS TO WORK', title: 'Turn up<br><em>the heat.</em>', body: 'Make the project. Find your people. Take on a challenge. Turn what you know into something you can show.', links: [['/project-vault','Pick your next project'],['/team-finder','Find your squad'],['/find-a-hackathon','Explore hackathons']], note: 'Small experiments. Real things. Your name on them.' },
  { label: 'Get hired', kicker: '03 / MAKE YOUR NEXT MOVE', title: 'Bring something<br><em>to the table.</em>', body: 'Put your work in the spotlight. Sharpen your resume, build your portfolio, and find your next opportunity.', links: [['/internships','Explore opportunities'],['/resume-builder','Open resume lab'],['/portfolio-builder','Build your portfolio']], note: 'Your next opportunity starts with what you build.' },
];

export function renderMirchiStory() {
  return `<section class="mirchi-story" aria-label="Your Code Mirchi journey">
    <div class="mirchi-stage">
      <header class="mirchi-story-header"><span class="mirchi-edition">CODE MIRCHI <b>VOL. 02</b></span><div class="mirchi-header-actions"><button type="button" class="mirchi-skip" data-mirchi-replay>Replay intro ↺</button><button type="button" class="mirchi-skip" data-mirchi-skip>My dashboard ↘</button></div></header>
      <nav class="mirchi-chapters-nav" aria-label="Explore your journey">${chapters.map((c,i)=>`<button type="button" data-mirchi-chapter="${i}" aria-controls="mirchi-chapter-${i}" aria-pressed="${i===0}"><span>0${i+1}</span>${c.label}</button>`).join('')}</nav>
      <div class="mirchi-stage-type" aria-hidden="true">STAY SPICY.</div>
      <div class="mirchi-product" aria-hidden="true"><div class="mirchi-orbit"></div><div class="mirchi-product-shadow"></div><img class="mirchi-real-pepper" src="/assets/mirchi-realistic.png" width="887" height="1774" alt="" fetchpriority="high" decoding="async"><span class="mirchi-product-label">100% ambition <span>↗</span></span></div>
      <div class="mirchi-chapters">${chapters.map((c,i)=>`<section class="mirchi-chapter ${i%2?'mirchi-chapter-right':''}" id="mirchi-chapter-${i}" aria-labelledby="mirchi-title-${i}"><p class="mirchi-kicker">${c.kicker}</p><${i?'h2':'h1'} id="mirchi-title-${i}">${c.title}</${i?'h2':'h1'}><p class="mirchi-description">${c.body}</p><div class="mirchi-chapter-links">${c.links.map(([url,label],n)=>`<a href="${url}" data-nav="${url}" class="mirchi-feature-link"><span class="mirchi-link-number">0${n+1}</span><span>${label}</span><span aria-hidden="true">↗</span></a>`).join('')}</div><p class="mirchi-chapter-note">${c.note}</p></section>`).join('')}</div>
      <footer class="mirchi-story-footer"><span><span class="mirchi-scroll-arrow" aria-hidden="true">↓</span> SCROLL TO TURN UP THE HEAT</span><span class="mirchi-chapter-count" aria-hidden="true">01 / 04</span></footer>
      <div class="mirchi-scroll-meter" aria-hidden="true"><span></span></div>
    </div>
  </section>`;
}

let currentRoot=null,dispose=()=>{};
let closeIntro=()=>{};
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>n*n*(3-2*n);
const mix=(a,b,t)=>a+(b-a)*t;
const poses=[{x:76,y:51,r:20,s:1},{x:23,y:54,r:-25,s:.96},{x:76,y:52,r:38,s:.94},{x:25,y:51,r:-14,s:1}];
const colors=[[250,242,226],[225,235,196],[65,42,30],[249,213,171]];

export function hydrateMirchiScroll(){
  const root=document.querySelector('.mirchi-story');
  if(root===currentRoot)return;
  closeIntro();dispose();currentRoot=root;if(!root)return;
  const stage=root.querySelector('.mirchi-stage'),panels=[...root.querySelectorAll('.mirchi-chapter')],buttons=[...root.querySelectorAll('[data-mirchi-chapter]')];
  const product=root.querySelector('.mirchi-product'),image=root.querySelector('.mirchi-real-pepper'),meter=root.querySelector('.mirchi-scroll-meter span');
  const media=matchMedia('(prefers-reduced-motion: reduce)'),short=matchMedia('(max-height: 620px)'),mobile=matchMedia('(max-width: 700px)');
  const controller=new AbortController(),options={signal:controller.signal};
  let raf=0,active=-1,px=0,py=0,visible=true,animated=false;
  function draw(){
    raf=0;if(!root.isConnected||!animated)return;
    const rect=root.getBoundingClientRect(),range=Math.max(1,root.offsetHeight-stage.offsetHeight);
    const stickyTop=parseFloat(getComputedStyle(stage).top)||16;
    const progress=clamp((stickyTop-rect.top)/range),value=progress*3,index=Math.min(2,Math.floor(value)),t=smooth(value-index),a=poses[index],b=poses[index+1];
    const isMobile=mobile.matches;
    product.style.left=(isMobile?mix(62,68,progress):mix(a.x,b.x,t))+'%';
    product.style.top=isMobile?'190px':mix(a.y,b.y,t)+'%';
    image.style.transform=`translate(-50%,-50%) perspective(900px) rotateX(${-py*4}deg) rotateY(${px*7}deg) rotate(${mix(a.r,b.r,t)+(isMobile?0:px*2)}deg) scale(${mix(a.s,b.s,t)})`;
    root.style.setProperty('--mirchi-bg',`rgb(${colors[index].map((n,k)=>Math.round(mix(n,colors[index+1][k],t))).join(',')})`);
    const dark=clamp(1-Math.abs(value-2));root.style.setProperty('--mirchi-fg',`rgb(${[36,23,18].map((n,k)=>Math.round(mix(n,[255,248,237][k],smooth(dark)))).join(',')})`);
    root.style.setProperty('--mirchi-accent',dark>.55?'#e5f2b0':'#b93621');
    meter.style.transform=`scaleX(${progress})`;
    panels.forEach((panel,i)=>{const distance=value-i;panel.style.opacity=String(clamp(1-Math.abs(distance)*2));panel.style.transform=`translateY(${Math.max(-32,Math.min(32,-distance*55))}px)`;});
    const next=Math.round(value);
    if(next!==active){
      const previous=panels[active];active=next;
      if(previous?.contains(document.activeElement))buttons[active].focus({preventScroll:true});
      panels.forEach((panel,i)=>{panel.inert=i!==active;panel.setAttribute('aria-hidden',String(i!==active));panel.classList.toggle('is-current',i===active);});
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===active)));
      root.querySelector('.mirchi-chapter-count').textContent=`0${active+1} / 04`;
    }
  }
  function schedule(){if(!raf&&visible)raf=requestAnimationFrame(draw);}
  function configure(){
    animated=!media.matches&&!short.matches;root.classList.toggle('is-animated',animated);active=-1;
    if(!animated){panels.forEach(p=>{p.inert=false;p.removeAttribute('aria-hidden');p.removeAttribute('style');});product.removeAttribute('style');image.removeAttribute('style');root.style.removeProperty('--mirchi-bg');root.style.removeProperty('--mirchi-fg');root.style.removeProperty('--mirchi-accent');}
    else schedule();
  }
  function go(index){
    if(!animated){panels[index].scrollIntoView({behavior:'auto',block:'center'});return;}
    const top=scrollY+root.getBoundingClientRect().top-(parseFloat(getComputedStyle(stage).top)||16)+(root.offsetHeight-stage.offsetHeight)*index/3;
    window.scrollTo({top,behavior:'smooth'});
  }
  root.addEventListener('click',event=>{const button=event.target.closest('[data-mirchi-chapter]');if(button)go(Number(button.dataset.mirchiChapter));if(event.target.closest('[data-mirchi-replay]'))openMirchiIntro(root,media);if(event.target.closest('[data-mirchi-skip]')){const dashboard=document.getElementById('wsHome')?.hidden===false?document.getElementById('wsHome'):document.querySelector('.student-journey');dashboard?.scrollIntoView({behavior:media.matches?'auto':'smooth',block:'start'});}},options);
  root.addEventListener('keydown',event=>{const button=event.target.closest('[data-mirchi-chapter]');if(!button||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;event.preventDefault();const i=Number(button.dataset.mirchiChapter),next=event.key==='Home'?0:event.key==='End'?3:(i+(event.key==='ArrowRight'?1:3))%4;buttons[next].focus({preventScroll:true});go(next);},options);
  stage.addEventListener('pointermove',event=>{if(event.pointerType!=='mouse'||mobile.matches)return;const r=stage.getBoundingClientRect();px=(event.clientX-r.left)/r.width-.5;py=(event.clientY-r.top)/r.height-.5;schedule();},options);
  stage.addEventListener('pointerleave',()=>{px=py=0;schedule();},options);
  window.addEventListener('scroll',schedule,{...options,passive:true});window.addEventListener('resize',schedule,options);
  media.addEventListener('change',configure,options);short.addEventListener('change',configure,options);mobile.addEventListener('change',schedule,options);
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;root.classList.toggle('is-in-view',visible);if(visible)schedule();});observer.observe(root);
  const resize=new ResizeObserver(schedule);resize.observe(stage);resize.observe(root);
  configure();
  let seen=false;try{seen=sessionStorage.getItem('cm_intro_seen_v1')==='1';}catch{}
  if(!seen&&!/[?&]auth_(error|success)=/.test(location.search))openMirchiIntro(root,media);
  dispose=()=>{controller.abort();observer.disconnect();resize.disconnect();cancelAnimationFrame(raf);};
}

function openMirchiIntro(root,media){
  closeIntro();
  const overlay=document.createElement('div');overlay.className='mirchi-film open';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Welcome to Code Mirchi');
  overlay.innerHTML=`<div class="mirchi-film-grain" aria-hidden="true"></div><div class="mirchi-film-top"><span>CODE MIRCHI / VOL. 02</span><button class="mirchi-film-skip" type="button">Skip intro ↗</button></div><div class="mirchi-film-logo" aria-hidden="true"><img class="mirchi-film-logo-frame" src="/assets/mirchi-intro-frame.svg" alt=""><img class="mirchi-film-logo-mark" src="/assets/mirchi-intro-mark.svg" alt=""><span class="mirchi-film-wordmark">CODE <b>MIRCHI.</b></span></div><div class="mirchi-film-enter" aria-hidden="true"><img src="/assets/mirchi-realistic.png" alt="" width="887" height="1774"></div><div class="mirchi-film-bottom"><span>MADE FOR YOUR NEXT CHAPTER.</span><span>STAY CURIOUS. STAY SPICY.</span></div>`;
  const app=document.getElementById('app-root'),wasInert=app?.inert||false;
  const previousFocus=document.activeElement;
  if(app)app.inert=true;
  document.documentElement.classList.add('mirchi-intro-open');document.body.append(overlay);
  document.documentElement.classList.remove('mirchi-booting');
  window.scrollTo({top:0,behavior:'instant'});
  const enter=overlay.querySelector('.mirchi-film-enter'),skip=overlay.querySelector('.mirchi-film-skip'),hero=root.querySelector('.mirchi-real-pepper');
  let closed=false,entering=false,readyTimer=0,flight=null;
  function finish(){
    if(closed)return;closed=true;clearTimeout(readyTimer);flight?.remove();overlay.remove();hero.style.removeProperty('visibility');
    document.documentElement.classList.remove('mirchi-intro-open');if(app)app.inert=wasInert;
    try{sessionStorage.setItem('cm_intro_seen_v1','1');}catch{}
    if(previousFocus?.isConnected&&previousFocus!==document.body)previousFocus.focus({preventScroll:true});else root.querySelector('[data-mirchi-chapter]')?.focus({preventScroll:true});
  }
  async function reveal(instant=false){
    if(entering)return;entering=true;clearTimeout(readyTimer);skip.disabled=true;
    document.documentElement.classList.remove('mirchi-intro-open');
    window.scrollTo({top:0,behavior:'instant'});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(instant||media.matches){finish();return;}
    const source=enter.getBoundingClientRect(),destination=root.querySelector('.mirchi-product').getBoundingClientRect();
    flight=document.createElement('img');flight.src=hero.currentSrc||hero.src;flight.alt='';flight.className='mirchi-film-flight';
    const height=enter.querySelector('img').offsetHeight,width=height*887/1774;
    const sx=source.left+source.width/2,sy=source.top+height/2;
    const dx=destination.left+destination.width/2,dy=destination.top+destination.height/2;
    Object.assign(flight.style,{width:width+'px',height:height+'px',left:sx+'px',top:sy+'px'});
    document.body.append(flight);hero.style.visibility='hidden';enter.style.visibility='hidden';overlay.classList.add('is-opening');
    const animation=flight.animate([{transform:'translate(-50%,-50%) rotate(20deg)'},{transform:`translate(calc(-50% + ${(dx-sx)*.65}px),calc(-50% + ${(dy-sy)*.6-24}px)) rotate(8deg) scale(${1+(hero.offsetHeight/height-1)*.6})`,offset:.65},{transform:`translate(calc(-50% + ${dx-sx}px),calc(-50% + ${dy-sy}px)) rotate(20deg) scale(${hero.offsetHeight/height})`}],{duration:1100,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
    await animation.finished.catch(()=>{});finish();
  }
  skip.addEventListener('click',()=>reveal(true));
  enter.addEventListener('animationend',()=>overlay.classList.add('is-docked'),{once:true});
  overlay.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();reveal(true);}
    if(event.key==='Tab'){event.preventDefault();if(!skip.disabled)skip.focus();}
  });
  skip.focus({preventScroll:true});
  // Hold the completed logo for a beat, then open the site without a click.
  readyTimer=setTimeout(()=>reveal(),media.matches?1200:3900);
  closeIntro=finish;
}

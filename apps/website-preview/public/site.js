'use strict';

// Website shell, local onboarding and inquiry controls.
(function () {
function showEmailDraft(form, status, { subject, body }) {
  let draft = form.querySelector('.email-draft');
  if (!draft) {
    draft = document.createElement('div');
    draft.className = form.id === 'website-interest-form' ? 'email-draft wide' : 'email-draft early-feedback';
    const label = document.createElement('label');
    label.textContent = 'Request to copy into your email app';
    const text = document.createElement('textarea');
    text.readOnly = true;
    label.append(text);
    const mail = document.createElement('a');
    mail.href = 'mailto:support@howdi.in';
    mail.textContent = 'Open your email app';
    draft.append(label, mail);
    status.after(draft);
    function resetDraft() {
      if (draft.hidden) return;
      draft.hidden = true;
      text.value = '';
      status.textContent = '';
    }
    form.addEventListener('input', resetDraft);
    form.addEventListener('change', resetDraft);
    form.addEventListener('reset', resetDraft);
  }
  draft.hidden = false;
  const text = draft.querySelector('textarea');
  text.value = ['Subject: ' + subject, '', body].join('\n');
  status.textContent = 'Draft ready to copy. Paste it into your email app, then send it to submit your inquiry.';
  text.focus();
  text.select();
}

(function(){
      const year=document.getElementById('year');
      if(year)year.textContent=new Date().getFullYear();

      const motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
      const hero=document.querySelector('.hero');
      let heroVisible=false;
      let startedMotion=false;
      const motionAllowed=()=>startedMotion&&heroVisible&&!document.hidden&&!motionPreference.matches;

      // Synchronized Lifecycle Engine across Hero Orbital + Question Box + Pillar Grid
      const stages=[
        {pill:'01 · CONNECT',question:'find my people?',status:'Connect → Meet & share'},
        {pill:'02 · SHOP',question:'grow my local shop?',status:'Shop → Discover & sell'},
        {pill:'03 · SPARK',question:'spark a new idea?',status:'Spark → AI discovery'},
        {pill:'04 · MOVE',question:'get moving smoothly?',status:'Move → Rides & delivery'},
        {pill:'05 · WORK',question:'turn skills into work?',status:'Work → Skills & livelihoods'},
        {pill:'06 · LEARN',question:'learn something real?',status:'Learn → Growth & mastery'}
      ];

      const qTarget=document.getElementById('howdi-question');
      const pillTarget=document.getElementById('active-pillar-pill');
      const statusTarget=document.getElementById('lifecycle-status-text');
      const captionTarget=document.getElementById('lifecycle-caption');
      const satellites=document.querySelectorAll('.satellite');
      const spokes=document.querySelectorAll('.spoke-line');
      const stepBtns=document.querySelectorAll('.cycle-step');
      const pillarCards=document.querySelectorAll('.pillar-card');

      let activeIdx=0;
      let typeTimer=null;
      let cycleTimer=null;

      function typeText(text){
        if(!qTarget)return;
        if(typeTimer)clearInterval(typeTimer);
        if(!motionAllowed()){qTarget.textContent=text;return;}
        let i=0;
        qTarget.textContent='';
        typeTimer=setInterval(()=>{
          i++;
          qTarget.textContent=text.slice(0,i);
          if(i>=text.length)clearInterval(typeTimer);
        },36);
      }

      function setLifecycleStage(idx,fromUser){
        activeIdx=idx;
        const s=stages[idx];
        if(pillTarget)pillTarget.textContent=s.pill;
        if(statusTarget)statusTarget.textContent=s.status;
        if(captionTarget){
          captionTarget.setAttribute('data-stage-idx',String(idx));
          if(motionAllowed())captionTarget.classList.add('is-pulsing');
        }
        typeText(s.question);

        satellites.forEach((el,i)=>el.classList.toggle('is-active',i===idx));
        spokes.forEach((el,i)=>el.classList.toggle('active',i===idx));
        stepBtns.forEach((el,i)=>el.classList.toggle('active',i===idx));
        pillarCards.forEach((el,i)=>el.classList.toggle('is-highlighted',i===idx));

        if(fromUser)syncCycle();
      }

      function syncCycle(){
        clearInterval(cycleTimer);
        if(motionAllowed()){
          cycleTimer=setInterval(()=>setLifecycleStage((activeIdx+1)%stages.length,false),3600);
        }else{
          clearInterval(typeTimer);
          if(qTarget)qTarget.textContent=stages[activeIdx].question;
        }
      }
      const sections=[...document.querySelectorAll("main > section")];
      document.documentElement.classList.add("motion-managed");
      if("IntersectionObserver" in window){
        const visibleSections=new Set();
        const revealObserver=new IntersectionObserver(entries=>{
          for(const entry of entries){
            if(entry.isIntersecting){
              entry.target.classList.add("visible");
              revealObserver.unobserve(entry.target);
            }
          }
        },{threshold:.08,rootMargin:"0px 0px -24px 0px"});
        const observedReveals=new WeakSet();
        const updateMotion=()=>{
          for(const section of sections){
            const visible=visibleSections.has(section);
            section.classList.toggle("motion-visible",visible&&!document.hidden&&!motionPreference.matches);
            if(visible&&!observedReveals.has(section)&&!motionPreference.matches){
              observedReveals.add(section);
              section.querySelectorAll(".reveal").forEach(el=>revealObserver.observe(el));
            }
          }
          heroVisible=visibleSections.has(hero);
          syncCycle();
        };
        const motionObserver=new IntersectionObserver(entries=>{
          for(const entry of entries){
            if(entry.isIntersecting)visibleSections.add(entry.target);
            else visibleSections.delete(entry.target);
          }
          updateMotion();
        });
        const beginMotion=()=>{
          if(startedMotion)return;
          startedMotion=true;
          sections.forEach(section=>motionObserver.observe(section));
        };
        window.addEventListener("pointerdown",beginMotion,{once:true,passive:true});
        window.addEventListener("keydown",beginMotion,{once:true});
        window.addEventListener("scroll",beginMotion,{once:true,passive:true});
        document.addEventListener("visibilitychange",updateMotion);
        motionPreference.addEventListener("change",updateMotion);
      }
      captionTarget?.addEventListener("animationend",event=>{
        if(event.target===captionTarget)captionTarget.classList.remove("is-pulsing");
      });

      satellites.forEach(sat=>{
        const idx=Number(sat.dataset.idx);
        sat.addEventListener('mouseenter',()=>setLifecycleStage(idx,true));
        sat.addEventListener('click',()=>setLifecycleStage(idx,true));
      });

      stepBtns.forEach(btn=>{
        const idx=Number(btn.dataset.step);
        btn.addEventListener('click',()=>setLifecycleStage(idx,true));
      });

      // 3D Cursor Tilt on Hero Orbital Stage
      const heroVisual=document.querySelector('.hero-visual');
      const orbital=document.getElementById('orbital-stage');
      if(heroVisual && orbital){
        heroVisual.addEventListener('mousemove',e=>{
          if(!motionAllowed()||window.innerWidth<=850)return;
          const r=heroVisual.getBoundingClientRect();
          const nx=(e.clientX-r.left)/r.width - .5;
          const ny=(e.clientY-r.top)/r.height - .5;
          orbital.style.transform=`rotateY(${(nx*12).toFixed(2)}deg) rotateX(${(-ny*12).toFixed(2)}deg)`;
        });
        heroVisual.addEventListener('mouseleave',()=>{
          orbital.style.transform='rotateY(0deg) rotateX(0deg)';
        });
      }

      // Cursor Spotlight on Pillar Cards
      pillarCards.forEach(card=>{
        card.addEventListener('mousemove',e=>{
          const r=card.getBoundingClientRect();
          card.style.setProperty('--mx',(e.clientX-r.left)+'px');
          card.style.setProperty('--my',(e.clientY-r.top)+'px');
        });
      });

      // Keep measurements out of paint frames in browsers without scroll timelines.
      const progress=document.getElementById('scroll-progress');
      if(progress&&!window.CSS?.supports('animation-timeline: scroll(root block)')){
        const root=document.documentElement;
        let frame=0;
        let scrollTop=0;
        let scrollRange=1;

        function updateScroll(){
          frame=0;
          progress.style.transform='scaleX('+Math.min(1,scrollTop/scrollRange)+')';
        }

        function captureScroll(){
          scrollTop=Math.max(0,window.scrollY);
          if(!frame)frame=requestAnimationFrame(updateScroll);
        }

        function refreshGeometry(){
          scrollRange=Math.max(1,root.scrollHeight-root.clientHeight);
          captureScroll();
        }

        window.addEventListener('scroll',captureScroll,{passive:true});
        window.addEventListener('resize',refreshGeometry,{passive:true});
        window.addEventListener('pageshow',refreshGeometry);
        if('ResizeObserver' in window){
          // Includes images, font metrics, expanded disclosures and demo panel changes.
          const resizeObserver=new ResizeObserver(refreshGeometry);
          resizeObserver.observe(root);
          resizeObserver.observe(document.body);
        }
      }
    })();

/* HOWDI static showcase extensions: no network requests or local storage */
(function(){
  'use strict';
  const tabs=Array.from(document.querySelectorAll('[data-onb-step]'));
  const panes=Array.from(document.querySelectorAll('[data-onb-pane]'));
  function showOnboarding(i, focus){
    tabs.forEach((tab,n)=>{const on=n===i;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;});
    panes.forEach((pane,n)=>{const on=n===i;pane.hidden=!on;pane.classList.toggle('active',on);});
    if(focus&&tabs[i])tabs[i].focus();
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>showOnboarding(i,false));
    tab.addEventListener('keydown',(event)=>{
      if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();
      let next=i;
      if(event.key==='Home')next=0;
      else if(event.key==='End')next=tabs.length-1;
      else if(['ArrowRight','ArrowDown'].includes(event.key))next=(i+1)%tabs.length;
      else next=(i+tabs.length-1)%tabs.length;
      showOnboarding(next,true);
    });
  });
  document.querySelectorAll('[data-onb-next]').forEach((btn,i)=>btn.addEventListener('click',()=>showOnboarding((i+1)%tabs.length,false)));
  document.querySelectorAll('[data-interest]').forEach(btn=>btn.addEventListener('click',()=>{
    const on=btn.getAttribute('aria-pressed')!=='true';btn.setAttribute('aria-pressed',String(on));btn.classList.toggle('sel',on);
  }));
  document.addEventListener('click',event=>{
    const btn=event.target.closest('.pass-tone');if(!btn)return;
    const pass=document.getElementById('pass-flip');
    document.querySelectorAll('.pass-tone').forEach(x=>x.setAttribute('aria-pressed',String(x===btn)));
    if(pass)pass.dataset.theme=btn.dataset.theme;
  });
  const studio={
    shop:{brand:'AURA GOODS.',eyebrow:'A NEW WAY TO SHOP',headline:'Good things.<br>Made for you.',desc:'A beautiful storefront for everyday discoveries and independent brands.',button:'Explore collection ↗',art:'✦',strip:['✧ Curated discovery','✦ Your brand story','◎ Designed to grow']},
    service:{brand:'LOCAL PRO.',eyebrow:'YOUR SKILLS. YOUR STAGE.',headline:'Great work.<br>Closer to you.',desc:'A crisp services website for local professionals and trusted teams.',button:'Explore services ↗',art:'⌘',strip:['◎ Service menu','✦ About your team','↗ Client inquiries']},
    portfolio:{brand:'MAYA STUDIO.',eyebrow:'WORK WITH A STORY',headline:'Ideas worth<br>remembering.',desc:'A stylish portfolio space for creators, designers and makers.',button:'See selected work ↗',art:'✳',strip:['✧ Your projects','◎ Creative profile','✦ Contact showcase']},
    school:{brand:'BRIGHT FUTURES.',eyebrow:'A PLACE TO GROW',headline:'Learning<br>starts here.',desc:'A welcoming digital front door for schools, colleges and institutes.',button:'Explore programs ↗',art:'✎',strip:['◎ Programs','✦ Community','↗ Get in touch']}
  };
  document.addEventListener('click',event=>{
    const btn=event.target.closest('[data-studio]');if(!btn)return;
    const site=document.getElementById('site-preview');
    const key=btn.dataset.studio;const content=studio[key];if(!site||!content)return;
    document.querySelectorAll('[data-studio]').forEach(x=>x.setAttribute('aria-pressed',String(x===btn)));
    site.dataset.theme=key;
    document.getElementById('studio-brand').textContent=content.brand;
    document.getElementById('studio-eyebrow').textContent=content.eyebrow;
    document.getElementById('studio-headline').innerHTML=content.headline; // fixed, authored strings only
    document.getElementById('studio-desc').textContent=content.desc;
    document.getElementById('studio-button').textContent=content.button;
    document.getElementById('studio-art').textContent=content.art;
    document.getElementById('studio-strip').replaceChildren(...content.strip.map(s=>{const el=document.createElement('span');el.textContent=s;return el;}));
    window.dispatchEvent(new CustomEvent('howdi:studio-template',{detail:{key,content}}));
  });
  const form=document.getElementById('website-interest-form');
  if(form){
    document.getElementById('brief-submit-btn').disabled=false;
    form.addEventListener('submit',(event)=>{
    event.preventDefault();
    if(!form.reportValidity())return;
    const kind=document.getElementById('brief-type').value;
    const help=document.getElementById('brief-help').value;
    const message=document.getElementById('brief-message').value.trim();
    if(!message){
      document.getElementById('brief-feedback').textContent='Enter a short description before preparing the inquiry.';
      document.getElementById('brief-message').focus();
      return;
    }
    const subject='HOWDI Website Interest - '+kind;
    const body='Hello HOWDI team,\n\nWebsite type: '+kind+'\nHelp requested: '+help+'\n\nMy idea:\n'+message+'\n\nPlease share information about future availability.\n\nSent from the HOWDI coming-soon showcase.';
    showEmailDraft(form,document.getElementById('brief-feedback'),{subject,body});
  });}
  const toggle=document.querySelector('.menu-toggle');
  const mobile=document.getElementById('mobile-nav');
  if(toggle&&mobile){
    toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Close menu':'Open menu');mobile.classList.toggle('open',open);mobile.hidden=!open;});
    mobile.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Open menu');mobile.classList.remove('open');mobile.hidden=true;}));
  }
})();

/* Static onboarding request flow — prepares a draft for the user to copy and send. */
(function(){
  'use strict';
  const form=document.getElementById('howdi-interest-form');
  if(!form)return;
  const selection=document.getElementById('join-role');
  const feedback=document.getElementById('join-feedback');
  const cards=Array.from(document.querySelectorAll('[data-join-role]'));
  function synchronizeRole(value){
    cards.forEach(btn=>{
      const selected=btn.dataset.joinRole===value;
      btn.classList.toggle('is-selected',selected);
      btn.setAttribute('aria-pressed',String(selected));
    });
    const label=document.getElementById('early-selected-role');
    if(label)label.textContent=value ? value+' · Interest selected' : 'Choose your role';
  }
  cards.forEach(btn=>btn.addEventListener('click',()=>{
    selection.value=btn.dataset.joinRole;
    selection.dispatchEvent(new Event('change',{bubbles:true}));
    feedback.textContent='Selected: '+selection.value+'. Complete the short form below.';
    const target=document.getElementById('join-form-card');
    if(target)target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  }));
  selection.addEventListener('change',()=>synchronizeRole(selection.value));
  function application(){
    const role=selection.value;
    const name=document.getElementById('join-name').value.trim();
    const email=document.getElementById('join-email').value.trim();
    const city=document.getElementById('join-city').value.trim();
    const phone=document.getElementById('join-phone').value.trim();
    const affiliation=document.getElementById('join-org').value.trim();
    const message=document.getElementById('join-message').value.trim();
    const subject='HOWDI Early Onboarding Request | '+role;
    const body=[
      'Hello HOWDI Support Team,',
      '',
      'I would like to request early onboarding / beta access.',
      '',
      'Interested role: '+role,
      'Name: '+name,
      'Email: '+email,
      'Location: '+city,
      'Phone / WhatsApp: '+(phone||'Not provided'),
      'Business / school / channel / skill: '+(affiliation||'Not provided'),
      '',
      'About my interest:',
      message||'Please share information about the upcoming onboarding process.',
      '',
      'I agree to share these details with HOWDI support for onboarding follow-up.',
      '',
      'Prepared from the HOWDI.in early onboarding webpage.'
    ].join('\n');
    return {subject,body};
  }
  function isValid(){
    if(!form.reportValidity()){
      feedback.textContent='Please complete the required fields and consent checkbox first.';
      return false;
    }
    return true;
  }
  const apiUrl=(form.dataset.apiUrl||'').trim();
  const siteKey=(form.dataset.turnstileSitekey||'').trim();
  const serverEnabled=Boolean(apiUrl && siteKey && window.location.protocol!=='file:');
  const sender=document.getElementById('join-send');
  const copy=document.getElementById('join-copy');
  sender.disabled=false;
  copy.disabled=false;
  if(serverEnabled){
    sender.textContent='Send onboarding request ↗';
    document.getElementById('join-consent-text').textContent='I agree to share the information I entered with HOWDI support for early onboarding follow-up. My request is sent securely for review; access is not guaranteed.';
    document.getElementById('join-hint').textContent='Requests are sent to HOWDI support through the configured website service. If sending fails, use Copy request instead to email support@howdi.in yourself.';
    const widget=document.createElement('div');
    widget.className='cf-turnstile';
    widget.dataset.sitekey=siteKey;
    widget.dataset.action='early_onboarding';
    widget.style.gridColumn='1 / -1';
    form.querySelector('.early-agree').before(widget);
    const js=document.createElement('script');
    js.src='https://challenges.cloudflare.com/turnstile/v0/api.js';
    js.async=true;js.defer=true;
    document.head.appendChild(js);
  }
  form.addEventListener('submit',async function(event){
    event.preventDefault();
    if(!isValid())return;
    const item=application();
    if(!serverEnabled){
      showEmailDraft(form,feedback,item);
      return;
    }
    const token=form.querySelector('[name="cf-turnstile-response"]')?.value||'';
    if(!token){feedback.textContent='Please complete the security verification to send the request.';return;}
    sender.disabled=true;
    feedback.textContent='Submitting your request securely...';
    const controller=new AbortController();
    const stop=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(apiUrl,{
        method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',signal:controller.signal,
        body:JSON.stringify({
          role:selection.value,
          name:document.getElementById('join-name').value.trim(),
          email:document.getElementById('join-email').value.trim(),
          location:document.getElementById('join-city').value.trim(),
          phone:document.getElementById('join-phone').value.trim(),
          affiliation:document.getElementById('join-org').value.trim(),
          message:document.getElementById('join-message').value.trim(),
          consent:true,turnstileToken:token
        })
      });
      const result=await response.json().catch(()=>null);
      if(!response.ok || result?.ok!==true)throw Error('Submission not confirmed');
      form.reset();synchronizeRole('');
      feedback.textContent='Your request was accepted for delivery to HOWDI support. Our team can review it for upcoming onboarding opportunities.';
    }catch(_){
      feedback.textContent='We could not confirm that your request was sent. Please try later or use Copy request instead and email support@howdi.in.';
    }finally{
      clearTimeout(stop);sender.disabled=false;
      if(window.turnstile&&typeof window.turnstile.reset==='function')window.turnstile.reset();
    }
  });
  copy.addEventListener('click',async function(){
    if(!isValid())return;
    const request=application();
    const value='To: support@howdi.in\nSubject: '+request.subject+'\n\n'+request.body;
    try{
      if(!navigator.clipboard || !navigator.clipboard.writeText)throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(value);
      feedback.textContent='Request copied. Email it to support@howdi.in to complete your application.';
    }catch(_){
      showEmailDraft(form,feedback,request);
    }
  });
})();

/* Reactive HOWDI welcome snowman, flock birds & personalized onboarding walkthrough. */
(function(){
 const root=document.getElementById('howdi-beta-flow');if(!root)return;
 const explore=document.getElementById('beta-flock-explore');
 const panel=document.getElementById('beta-flow-account');
 const choices=Array.from(root.querySelectorAll('[data-flock]'));
 const title=document.getElementById('beta-flock-title');
 const desc=document.getElementById('beta-flock-desc');
 const sugg=document.getElementById('beta-suggestions');
 const ask=document.getElementById('beta-ask-prompt');
 const feedback=document.getElementById('beta-ask-feedback');
 const sceneArt=document.getElementById('beta-scene-art');
 const sceneNote=document.getElementById('beta-scene-note');
 const headerPill=document.getElementById('beta-flow-status-pill');
 const footerMood=document.getElementById('beta-footer-mood');
 const bubbleL1=document.getElementById('beta-bubble-l1');
 const bubbleL2=document.getElementById('beta-bubble-l2');
 const scarf=document.getElementById('beta-snowman-scarf');
 const scarfTail=document.getElementById('beta-snowman-scarf-tail');
 const hat=document.getElementById('beta-snowman-hat');
 const badgeBg=document.getElementById('beta-snowman-badge-bg');
 const badgeTxt=document.getElementById('beta-snowman-badge-txt');
 const b1=document.getElementById('beta-bird-1-body'),w1=document.getElementById('beta-bird-1-wing');
 const b2=document.getElementById('beta-bird-2-body'),w2=document.getElementById('beta-bird-2-wing');
 const b3=document.getElementById('beta-bird-3-body'),w3=document.getElementById('beta-bird-3-wing');
 const bird1G=document.getElementById('beta-bird-1'),bird2G=document.getElementById('beta-bird-2'),bird3G=document.getElementById('beta-bird-3');
 const skyTop=document.getElementById('beta-sky-top'),skyBot=document.getElementById('beta-sky-bot');

 const handleBox=document.getElementById('beta-handle-step-box');
 const handleInp=document.getElementById('beta-onb-handle');
 const personaBox=document.getElementById('beta-persona-box');
 const personaCard=document.getElementById('beta-personalized-card');
 const personaBtns=Array.from(root.querySelectorAll('[data-persona]'));

 const SCENES={
  connect:{mood:'connect',l1:"Hey, you're",l2:'back!',scarf:'#0a69c3',tail:'#0677d4',hat:'#153e68',badge:'#e8f3ff',sym:'♡',sky1:'#ceefff',sky2:'#f1fbff',birds:['#0c7fd1','#ffc24e','#8a6ad9','#d7abff','#15a6e7','#57c6ed'],note:'HOWDI welcome • Connect flock',foot:'Flock active · Connect · Discover people & communities'},
  shop:{mood:'shop',l1:'Shop crafts,',l2:'go local!',scarf:'#0f766e',tail:'#0d9488',hat:'#134e4a',badge:'#ecfdf5',sym:'▣',sky1:'#d4f5ee',sky2:'#f3fcfa',birds:['#0d9488','#99f6e4','#0284c7','#7dd3fc','#f59e0b','#fde68a'],note:'HOWDI welcome • Shop flock',foot:'Flock active · Shop · Explore local storefronts & makers'},
  spark:{mood:'spark',l1:'Ask Spark',l2:'anytime!',scarf:'#2563eb',tail:'#1d4ed8',hat:'#1e3a8a',badge:'#eff6ff',sym:'✦',sky1:'#dbeafe',sky2:'#f5f8ff',birds:['#2563eb','#93c5fd','#06b6d4','#a5f3fc','#7c3aed','#ddd6fe'],note:'HOWDI welcome • Spark guide',foot:'Flock active · Spark · Intelligent morning-to-night guide'},
  move:{mood:'move',l1:'Safe rides',l2:'ahead!',scarf:'#d97706',tail:'#f59e0b',hat:'#78350f',badge:'#fffbeb',sym:'➤',sky1:'#e0f2fe',sky2:'#fffaf0',birds:['#0284c7','#bae6fd','#f59e0b','#fde68a','#0ea5e9','#7dd3fc'],note:'HOWDI welcome • Move flock',foot:'Flock active · Move · Connected local rides & parcel drops'},
  work:{mood:'work',l1:'Find fair',l2:'work now!',scarf:'#4f46e5',tail:'#6366f1',hat:'#312e81',badge:'#eef2ff',sym:'⌘',sky1:'#e0e7ff',sky2:'#f8fafc',birds:['#4f46e5','#c7d2fe','#0ea5e9','#bae6fd','#14b8a6','#99f6e4'],note:'HOWDI welcome • Work flock',foot:'Flock active · Work · Skilled trades & trusted local services'},
  learn:{mood:'learn',l1:'Learn daily,',l2:'grow fast!',scarf:'#16a34a',tail:'#22c55e',hat:'#14532d',badge:'#f0fdf4',sym:'★',sky1:'#dcfce7',sky2:'#f4fcf6',birds:['#16a34a','#bbf7d0','#0284c7','#bae6fd','#8b5cf6','#ddd6fe'],note:'HOWDI welcome • Learn flock',foot:'Flock active · Learn · Practical skills & School OS'},
  creator:{mood:'creator',l1:'Create &',l2:'shine!',scarf:'#7c3aed',tail:'#8b5cf6',hat:'#4c1d95',badge:'#f5f3ff',sym:'✳',sky1:'#ede9fe',sky2:'#f8fafc',birds:['#7c3aed','#ddd6fe','#ec4899','#fbcfe8','#0ea5e9','#bae6fd'],note:'Personalized · Content Creator',foot:'Setup active · Content Creator · Vibe clips, audience & Shop links'},
  student:{mood:'student',l1:'Learn,',l2:'shine bright!',scarf:'#0284c7',tail:'#0ea5e9',hat:'#0c4a6e',badge:'#e0f2fe',sym:'🎓',sky1:'#dbeafe',sky2:'#f0f9ff',birds:['#0284c7','#bae6fd','#22c55e','#bbf7d0','#6366f1','#c7d2fe'],note:'Personalized · Student path',foot:'Setup active · Student · Courses, Skill Passport & School OS'},
  kisan:{mood:'kisan',l1:'Jai Kisan!',l2:'Grow smart!',scarf:'#15803d',tail:'#16a34a',hat:'#14532d',badge:'#dcfce7',sym:'🌱',sky1:'#dcfce7',sky2:'#fefce8',birds:['#15803d','#bbf7d0','#ca8a04','#fef08a','#0d9488','#99f6e4'],note:'Personalized · Kisan doorway',foot:'Setup active · Kisan · Farm advisories & direct harvest Shop'},
  filmy:{mood:'filmy',l1:'Lights,',l2:'action!',scarf:'#be185d',tail:'#db2777',hat:'#831843',badge:'#fdf2f8',sym:'🎬',sky1:'#fce7f3',sky2:'#eff6ff',birds:['#db2777','#fbcfe8','#7c3aed','#ddd6fe','#f59e0b','#fde68a'],note:'Personalized · Filmy & Arts',foot:'Setup active · Filmy · Cinema, short stories & creator Vibe'},
  civics:{mood:'civics',l1:'Trusted',l2:'neighbors!',scarf:'#0369a1',tail:'#0284c7',hat:'#0c4a6e',badge:'#e0f2fe',sym:'🏛',sky1:'#e0f2fe',sky2:'#f8fafc',birds:['#0369a1','#bae6fd','#0d9488','#99f6e4','#2563eb','#bfdbfe'],note:'Personalized · Civics circle',foot:'Setup active · Civics · Neighborhood circles & community events'},
  rider:{mood:'rider',l1:'Rolling',l2:'safely!',scarf:'#ea580c',tail:'#f97316',hat:'#7c2d12',badge:'#fff7ed',sym:'🛵',sky1:'#ffedd5',sky2:'#f8fafc',birds:['#ea580c','#fed7aa','#0284c7','#bae6fd','#16a34a','#bbf7d0'],note:'Personalized · Rider path',foot:'Setup active · Rider · Connected pickups & parcel routes'},
  workers:{mood:'workers',l1:'Skilled',l2:'& ready!',scarf:'#4338ca',tail:'#4f46e5',hat:'#312e81',badge:'#eef2ff',sym:'⚒',sky1:'#e0e7ff',sky2:'#f8fafc',birds:['#4338ca','#c7d2fe','#0f766e','#99f6e4','#2563eb','#bfdbfe'],note:'Personalized · Workers desk',foot:'Setup active · Workers · Upfront scope & local jobs'},
  customer:{mood:'connect',l1:'Welcome,',l2:'neighbor!',scarf:'#155eef',tail:'#3b82f6',hat:'#1e3a8a',badge:'#eff6ff',sym:'◎',sky1:'#dbeafe',sky2:'#f8fafc',birds:['#155eef','#bfdbfe','#0ea5e9','#bae6fd','#8b5cf6','#ddd6fe'],note:'Personalized · Customer path',foot:'Setup active · Customer · Connect, Shop & neighborhood discovery'},
  teacher:{mood:'learn',l1:'Inspire',l2:'learners!',scarf:'#0f766e',tail:'#14b8a6',hat:'#134e4a',badge:'#f0fdfa',sym:'✎',sky1:'#ccfbf1',sky2:'#f8fafc',birds:['#0f766e','#99f6e4','#0284c7','#bae6fd','#16a34a','#bbf7d0'],note:'Personalized · Teacher desk',foot:'Setup active · Teacher · Structured lessons & mentor spaces'},
  school:{mood:'student',l1:'Campus',l2:'connected!',scarf:'#0284c7',tail:'#38bdf8',hat:'#0c4a6e',badge:'#e0f2fe',sym:'🏫',sky1:'#e0f2fe',sky2:'#f8fafc',birds:['#0284c7','#bae6fd','#16a34a','#bbf7d0','#f59e0b','#fde68a'],note:'Personalized · School OS',foot:'Setup active · School · Age-safe spaces & verified classes'},
  institute:{mood:'student',l1:'Future',l2:'skills!',scarf:'#4f46e5',tail:'#6366f1',hat:'#312e81',badge:'#eef2ff',sym:'🏛',sky1:'#e0e7ff',sky2:'#f8fafc',birds:['#4f46e5','#c7d2fe','#0ea5e9','#bae6fd','#10b981','#a7f3d0'],note:'Personalized · Institute hub',foot:'Setup active · Institute · Skill cohorts & credentials'},
  organisation:{mood:'civics',l1:'Teamwork',l2:'first!',scarf:'#1d4ed8',tail:'#2563eb',hat:'#1e3a8a',badge:'#eff6ff',sym:'▤',sky1:'#dbeafe',sky2:'#f8fafc',birds:['#1d4ed8','#bfdbfe','#0d9488','#99f6e4','#6366f1','#c7d2fe'],note:'Personalized · Organisation',foot:'Setup active · Organisation · Trusted Spaces & member roles'},
  medical:{mood:'civics',l1:'Care',l2:'closer!',scarf:'#0d9488',tail:'#14b8a6',hat:'#115e59',badge:'#f0fdfa',sym:'✚',sky1:'#ccfbf1',sky2:'#f8fafc',birds:['#0d9488','#99f6e4','#0284c7','#bae6fd','#2563eb','#bfdbfe'],note:'Personalized · Care & clinics',foot:'Setup active · Medical · Community clinic updates & verified info'}
 };

 function applyScene(key,customHandle){
  const s=SCENES[key]||SCENES.connect;
  if(sceneArt)sceneArt.setAttribute('data-mood',s.mood);
  if(bubbleL1)bubbleL1.textContent=customHandle?'Hi @'+customHandle.replace(/^@+/,'')+'!':s.l1;
  if(bubbleL2)bubbleL2.textContent=customHandle?'Welcome!':s.l2;
  if(scarf)scarf.setAttribute('stroke',s.scarf);
  if(scarfTail)scarfTail.setAttribute('fill',s.tail);
  if(hat)hat.setAttribute('stroke',s.hat);
  if(badgeBg){badgeBg.setAttribute('fill',s.badge);badgeBg.setAttribute('stroke',s.scarf);}
  if(badgeTxt){badgeTxt.textContent=s.sym;badgeTxt.setAttribute('fill',s.hat);}
  if(skyTop)skyTop.setAttribute('stop-color',s.sky1);
  if(skyBot)skyBot.setAttribute('stop-color',s.sky2);
  if(b1)b1.setAttribute('fill',s.birds[0]);if(w1)w1.setAttribute('fill',s.birds[1]);
  if(b2)b2.setAttribute('fill',s.birds[2]);if(w2)w2.setAttribute('fill',s.birds[3]);
  if(b3)b3.setAttribute('fill',s.birds[4]);if(w3)w3.setAttribute('fill',s.birds[5]);
  if(bird1G&&bird2G&&bird3G){
   const n=Math.max(0,Object.keys(SCENES).indexOf(key))%3;
   bird1G.style.opacity=n===0?'1':'0.88';
   bird2G.style.opacity=n===1?'1':'0.88';
   bird3G.style.opacity=n===2?'1':'0.88';
  }
  if(sceneNote)sceneNote.textContent=s.note;
  if(headerPill)headerPill.textContent=s.note;
  if(footerMood)footerMood.textContent=s.foot;
 }

 const flows={
  signup:[
   ['Preview account setup','See how a sample public identity connects across the HOWDI pillars.', '✦'],
   ['Try a sample public @handle','Your public @handle is how people find you while personal details stay private.', '@'],
   ['Personalize your HOWDI','Pick your interests & roles—Content Creator, Student, Kisan, Filmy, Civics, Rider, Workers, or Learn.', '✳'],
   ['Personalized Home preview','Here is how your snowman, flock and starter Spaces personalize around your selections.', '✓']
  ],
  login:[
   ['Preview sign-in','Explore how returning to a personalized Home could look. This does not sign you in.', '✦'],
   ['Try a sample public @handle','Your chosen @handle carries your identity safely across communities and Shop.', '@'],
   ['Tune your daily focus','Switch or highlight Content Creator, Student, Kisan, Filmy, Civics, Rider, Workers, or Learn anytime.', '✳'],
   ['Returning Home preview','See how the sample flock and Space shortcuts adapt to your choices.', '✓']
  ]
 };

 let mode='signup',step=0,selectedPersonas=['creator'],activePillarKey='connect';
 const pillarKeys=['connect','shop','spark','move','work','learn'];

  const currentHandle=()=>{
   const raw=handleInp?.value.trim().replace(/^@+/,'').toLowerCase();
   return /^[a-z0-9_.]{1,24}$/.test(raw||'')?raw:'asha_verma';
  };
  const publishPersona=()=>{
   const labels=selectedPersonas.map(id=>personaBtns.find(button=>button.dataset.persona===id)?.textContent.trim()||id);
   window.dispatchEvent(new CustomEvent('howdi:persona-change',{detail:{persona:selectedPersonas[0],labels,handle:currentHandle()}}));
  };
  function renderPersonalizedSummary(){
  if(!personaCard)return;
  const raw=currentHandle();
  const labels=selectedPersonas.map(k=>{
   const btn=personaBtns.find(b=>b.dataset.persona===k);
   return btn?btn.textContent.trim():k;
  });
  personaCard.innerHTML='';
  const head=document.createElement('strong');
  head.textContent='@'+raw+' · Personalized HOWDI Preview';
  const sub=document.createElement('span');
  sub.textContent='Focused Spaces: '+(labels.length?labels.join(' · '):'Explore All HOWDI Pillars');
  const tip=document.createElement('span');
  tip.textContent='Snowman crest & welcoming flock customized for your morning kickoff.';
  personaCard.append(head,sub,tip);
 }

 const render=()=>{
  const a=flows[mode][step];
  document.getElementById('beta-account-title').textContent=a[0];
  document.getElementById('beta-account-desc').textContent=a[1];
  const sym=document.getElementById('beta-account-symbol');if(sym)sym.textContent=a[2];
  root.querySelectorAll('.beta-account-steps span').forEach((e,i)=>e.classList.toggle('is-current',i<=step));
  document.getElementById('beta-account-next').textContent=step===3?'Start again ↻':'Next step →';
  document.getElementById('beta-account-prev').textContent=step===0?'← Welcome':'← Back';
  if(handleBox)handleBox.hidden=(step!==1);
  if(personaBox)personaBox.hidden=(step!==2);
  if(personaCard){personaCard.hidden=(step!==3);if(step===3)renderPersonalizedSummary();}
  if(step===1){applyScene(selectedPersonas[0]||activePillarKey,handleInp?handleInp.value:'asha_verma');}
  else if(step>=2){applyScene(selectedPersonas[0]||activePillarKey,null);}
  else{applyScene(activePillarKey,null);}
 };

 const showWelcome=()=>{panel.hidden=true;explore.hidden=false;applyScene(activePillarKey,null);};
 root.querySelectorAll('[data-beta-screen]').forEach(btn=>btn.addEventListener('click',()=>{
  mode=btn.dataset.betaScreen;step=0;panel.hidden=false;explore.hidden=true;render();
 }));
 document.getElementById('beta-flow-restart').addEventListener('click',showWelcome);
 document.getElementById('beta-account-prev').addEventListener('click',()=>{if(step===0)showWelcome();else{step--;render()}});
 document.getElementById('beta-account-next').addEventListener('click',()=>{step=step===3?0:step+1;render();if(step>=2)publishPersona();});

 if(handleInp){
  handleInp.addEventListener('input',()=>{if(step===1)applyScene(selectedPersonas[0]||activePillarKey,handleInp.value);});
 }

 personaBtns.forEach(pb=>{
  const k=pb.dataset.persona;
  pb.classList.toggle('is-selected',selectedPersonas.includes(k));
  pb.setAttribute('aria-pressed',String(selectedPersonas.includes(k)));
  pb.addEventListener('click',()=>{
   const i=selectedPersonas.indexOf(k);
   if(i>=0&&selectedPersonas.length>1)selectedPersonas.splice(i,1);
   else if(i<0)selectedPersonas=[k,...selectedPersonas];
   personaBtns.forEach(b=>{
    const on=selectedPersonas.includes(b.dataset.persona);
    b.classList.toggle('is-selected',on);
    b.setAttribute('aria-pressed',String(on));
   });
   applyScene(k,null);
   publishPersona();
  });
 });
 const personaMoreBtn=document.getElementById('beta-persona-more-btn');
 if(personaMoreBtn&&personaBox){
  personaMoreBtn.addEventListener('click',()=>{
   const expanded=personaBox.classList.toggle('show-all');
   personaMoreBtn.setAttribute('aria-expanded',String(expanded));
   personaMoreBtn.textContent=expanded?'Show core roles ↑':'+ 6 more roles (Customer, Teacher, School, Medical...)';
  });
 }

 const items=[
  ['Meet the HOWDI flock.','Choose a pillar to meet its bird and explore HOWDI.',['Find communities','Share a story','Connect with creators']],
  ['Discover HOWDI Shop.','Find shops, local sellers, and everyday products.',['Explore local vendors','Discover products','Find a shop']],
  ['Ask HOWDI Spark.','Find the next step with the HOWDI guide.',['Find an electrician','Ask HOWDI','Explore services']],
  ['Move with HOWDI.','Explore mobility and delivery experiences as they become available.',['Explore rides','Find riders','Discover Move']],
  ['Find skills and opportunities.','Discover workers, services, and work opportunities.',['Find a worker','Offer services','Explore work']],
  ['Learn and grow.','Discover classes, skills, teachers, and learning communities.',['Find a teacher','Learn a skill','Explore learning']]
 ];
 const select=i=>{
  const a=items[i];
  activePillarKey=pillarKeys[i]||'connect';
  choices.forEach((el,j)=>{el.classList.toggle('is-selected',i===j);el.setAttribute('aria-pressed',String(i===j))});
  title.textContent=a[0];desc.textContent=a[1];
  sugg.replaceChildren(...a[2].map(label=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>{ask.value=label;feedback.textContent='Preview query: '+label+' · Open the real HOWDI beta for actual actions.';});return b}));
  applyScene(activePillarKey,null);
 };
 choices.forEach(btn=>btn.addEventListener('click',()=>select(Number(btn.dataset.flock))));
 document.getElementById('beta-ask-go').addEventListener('click',()=>{feedback.textContent=(ask.value.trim()?'Preview question: '+ask.value.trim():'Enter a question to preview')+' · Spark guide preview.';});
 ask.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('beta-ask-go').click()}});
 select(0);
})();
})();

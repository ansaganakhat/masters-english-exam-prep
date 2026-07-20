import { CONFIG } from './config.js';

const app = document.getElementById('app');
let supabase = null;
let timerHandle = null;

const state = {
  session: null,
  profile: null,
  route: 'dashboard',
  cache: new Map(),
  quiz: null,
  theme: localStorage.getItem('me-theme') || 'light',
};

document.documentElement.dataset.theme = state.theme;

const ICONS = {
  dashboard:'▦', lessons:'▤', formulas:'ƒx', quiz:'✓', mock:'⏱', vocab:'Aa',
  reading:'▣', listening:'◖', mistakes:'!', progress:'↗', users:'♟', content:'⚙', settings:'◉'
};

const PAGE_TITLES = {
  dashboard:'Басты бет', lessons:'Грамматика сабақтары', formulas:'Формула карталары',
  quiz:'Тақырыптық тест', mock:'Пробный 18', vocab:'Vocabulary', reading:'Reading',
  listening:'Listening', mistakes:'Қате дәптері', progress:'Прогресс',
  'admin-users':'Пайдаланушылар', 'admin-content':'Контент басқару', settings:'Баптаулар'
};

const CONTENT_STATS = {lessons:53, grammar_questions:128, vocabulary:114, reading_questions:48, listening_questions:48};

function esc(value='') {
  return String(value ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
}
function nl(value=''){ return esc(value).replace(/\n/g,'<br>'); }
function clamp(n,min,max){ return Math.min(max,Math.max(min,n)); }
function pct(n,t){ return t ? Math.round(n*100/t) : 0; }
function fmtDate(v){ return v ? new Intl.DateTimeFormat('kk-KZ',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(v)) : '—'; }
function fmtTime(sec){ sec=Math.max(0,Math.floor(sec||0)); return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`; }
function shuffle(arr){ const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
function initials(name='Student'){ return name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase(); }
function currentUser(){ return state.session?.user; }
function isAdmin(){ return state.profile?.role === 'admin'; }
function publishedFilter(query){ return isAdmin() ? query : query.eq('status','Published'); }

function toast(message,type=''){
  let wrap=document.querySelector('.toast-wrap');
  if(!wrap){wrap=document.createElement('div');wrap.className='toast-wrap';document.body.appendChild(wrap);}
  const el=document.createElement('div');el.className=`toast ${type}`;el.textContent=message;wrap.appendChild(el);
  setTimeout(()=>el.remove(),3600);
}
function setLoading(text='Жүктелуде...'){
  const view=document.getElementById('view');
  if(view) view.innerHTML=`<div class="grid grid-3"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div><p class="muted center">${esc(text)}</p>`;
}
function modal(title,body){
  const old=document.querySelector('.modal-backdrop'); if(old) old.remove();
  const el=document.createElement('div');el.className='modal-backdrop';
  el.innerHTML=`<div class="modal"><div class="modal-head"><div><h2 style="margin:0">${esc(title)}</h2></div><button class="modal-close" aria-label="Жабу">×</button></div><div class="modal-body">${body}</div></div>`;
  document.body.appendChild(el); el.querySelector('.modal-close').onclick=()=>el.remove(); el.onclick=e=>{if(e.target===el)el.remove();}; return el;
}
function pageHead(title,subtitle='',actions=''){
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div>${actions}</div></div>`;
}
function emptyState(icon,title,text){return `<div class="card empty"><div class="empty-icon">${icon}</div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;}

function getSupabaseKey(){ return CONFIG.SUPABASE_PUBLISHABLE_KEY || CONFIG.SUPABASE_ANON_KEY || ''; }
function configReady(){ return /^https:\/\/.+\.supabase\.co$/.test(CONFIG.SUPABASE_URL) && getSupabaseKey().length > 30; }

async function boot(){
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./service-worker.js').catch(()=>{}); }
  if(!configReady()){ renderSetup(); return; }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.106.2/+esm');
  const recoveryFromUrl = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
  supabase=createClient(CONFIG.SUPABASE_URL,getSupabaseKey(),{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data}=await supabase.auth.getSession();
  state.session=data.session;
  let recoveryMode=recoveryFromUrl;
  supabase.auth.onAuthStateChange((event,session)=>{
    state.session=session;
    if(event==='PASSWORD_RECOVERY') recoveryMode=true;
    setTimeout(()=>recoveryMode&&session?renderPasswordRecovery(()=>{recoveryMode=false;}):session?enterApp():renderAuth(),0);
  });
  recoveryMode&&state.session ? renderPasswordRecovery(()=>{recoveryMode=false;}) : state.session ? await enterApp() : renderAuth();
}

function renderSetup(){
  app.innerHTML=`<div class="setup-page"><div class="setup-card card">
    <div class="brand" style="padding:0 0 16px"><div class="brand-mark">ME</div><div><div class="brand-name">${esc(CONFIG.APP_NAME)}</div><div class="brand-sub">Secure learning platform</div></div></div>
    <h1>Supabase баптауы қажет</h1>
    <p class="muted">Сайт коды дайын. Жеке кабинет, админ рөлі және жабық контент жұмыс істеуі үшін тегін Supabase жобасының URL және anon key мәндерін енгізу керек.</p>
    <div class="steps">
      <div class="step"><div><b>Supabase жобасын ашыңыз</b><div class="muted">Жаңа Free project жасаңыз.</div></div></div>
      <div class="step"><div><b>SQL Editor-де schema.sql орындаңыз</b><div class="muted">Одан кейін жеке берілген Private Seed SQL файлын орындаңыз.</div></div></div>
      <div class="step"><div><b>js/config.js файлын толтырыңыз</b><div class="code">SUPABASE_URL: "https://PROJECT.supabase.co"\nSUPABASE_PUBLISHABLE_KEY: "sb_publishable_..."</div></div></div>
      <div class="step"><div><b>Бірінші болып тіркеліңіз</b><div class="muted">Алғашқы аккаунт автоматты түрде Admin және Approved болады.</div></div></div>
    </div>
    <div class="alert alert-info"><b>Автор:</b> ${esc(CONFIG.AUTHOR)}</div>
  </div></div>`;
}

function authHero(){return `<section class="auth-hero"><div class="brand-mark">ME</div><h1>Master's English<br>Exam Prep</h1><p>Грамматика, vocabulary, reading және listening бойынша жеке прогресс пен қауіпсіз рөлдік қолжетімділігі бар толық дайындық платформасы.</p><div class="auth-bullets"><div><span>✓</span>53 сабақ және 128 grammar question</div><div><span>✓</span>5 толық 18-сұрақтық пробный</div><div><span>✓</span>Жеке кабинет, қате дәптері және mastery</div><div><span>✓</span>Admin approval арқылы жабық қолжетімділік</div></div></section>`;}
function renderAuth(mode='login',message=''){
  clearInterval(timerHandle);
  app.innerHTML=`<div class="auth-page">${authHero()}<section class="auth-panel"><div class="auth-card">
    <div class="brand" style="padding-left:0"><div class="brand-mark">ME</div><div><div class="brand-name">${esc(CONFIG.APP_NAME)}</div><div class="brand-sub">Автор: ${esc(CONFIG.AUTHOR)}</div></div></div>
    <h2>Қош келдіңіз</h2><p class="muted">Аккаунтыңыз арқылы жеке дайындық кабинетіне кіріңіз.</p>
    <div class="auth-tabs"><button class="auth-tab ${mode==='login'?'active':''}" data-mode="login">Кіру</button><button class="auth-tab ${mode==='register'?'active':''}" data-mode="register">Тіркелу</button></div>
    ${message?`<div class="alert alert-info">${esc(message)}</div>`:''}
    <form id="auth-form">
      ${mode==='register'?`<div class="form-group"><label>Толық аты-жөніңіз</label><input class="input" name="full_name" required minlength="2" placeholder="Аты-жөніңіз"></div>`:''}
      <div class="form-group"><label>Email</label><input class="input" type="email" name="email" required autocomplete="email" placeholder="name@example.com"></div>
      <div class="form-group"><label>Құпиясөз</label><input class="input" type="password" name="password" required minlength="6" autocomplete="${mode==='login'?'current-password':'new-password'}" placeholder="Кемінде 6 таңба"></div>
      <button class="btn btn-primary btn-block" type="submit">${mode==='login'?'Кіру':'Аккаунт ашу'}</button>
      <div id="auth-error"></div>
    </form>
    ${mode==='login'?`<button id="reset-password" class="btn btn-secondary btn-block" style="margin-top:10px">Құпиясөзді қалпына келтіру</button>`:''}
  </div></section></div>`;
  document.querySelectorAll('.auth-tab').forEach(b=>b.onclick=()=>renderAuth(b.dataset.mode));
  document.getElementById('auth-form').onsubmit=e=>handleAuth(e,mode);
  const reset=document.getElementById('reset-password'); if(reset) reset.onclick=resetPassword;
}
async function handleAuth(e,mode){
  e.preventDefault(); const f=new FormData(e.currentTarget); const btn=e.currentTarget.querySelector('button[type=submit]'); btn.disabled=true;
  const email=f.get('email').trim(), password=f.get('password'); let error;
  if(mode==='register'){
    ({error}=await supabase.auth.signUp({email,password,options:{data:{full_name:f.get('full_name').trim()},emailRedirectTo:location.href.split('#')[0]}}));
    if(!error){renderAuth('login','Тіркелу аяқталды. Email растауы қосулы болса, поштаңызды тексеріңіз. Алғашқы аккаунт автоматты түрде админ болады.');return;}
  } else ({error}=await supabase.auth.signInWithPassword({email,password}));
  btn.disabled=false; if(error) document.getElementById('auth-error').innerHTML=`<div class="alert alert-danger">${esc(error.message)}</div>`;
}
async function resetPassword(){
  const email=document.querySelector('input[name=email]').value.trim(); if(!email){toast('Алдымен email енгізіңіз','error');return;}
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.href.split('#')[0]});
  error?toast(error.message,'error'):toast('Қалпына келтіру хаты жіберілді','success');
}

function renderPasswordRecovery(onDone=()=>{}){
  app.innerHTML=`<div class="setup-page"><div class="setup-card card">
    <div class="brand" style="padding:0 0 16px"><div class="brand-mark">ME</div><div><div class="brand-name">${esc(CONFIG.APP_NAME)}</div><div class="brand-sub">Қауіпсіз аккаунт қалпына келтіру</div></div></div>
    <h1>Жаңа құпиясөз орнатыңыз</h1>
    <p class="muted">Жаңа құпиясөз кемінде 8 таңбадан тұрсын.</p>
    <form id="recovery-form">
      <div class="form-group"><label>Жаңа құпиясөз</label><input class="input" type="password" name="password" required minlength="8" autocomplete="new-password"></div>
      <div class="form-group"><label>Қайта енгізіңіз</label><input class="input" type="password" name="confirm" required minlength="8" autocomplete="new-password"></div>
      <button class="btn btn-primary btn-block" type="submit">Құпиясөзді жаңарту</button>
      <div id="recovery-error"></div>
    </form>
  </div></div>`;
  document.getElementById('recovery-form').onsubmit=async e=>{
    e.preventDefault(); const f=new FormData(e.currentTarget),password=String(f.get('password')),confirm=String(f.get('confirm'));
    const out=document.getElementById('recovery-error'),btn=e.currentTarget.querySelector('button');
    if(password!==confirm){out.innerHTML='<div class="alert alert-danger">Құпиясөздер сәйкес емес.</div>';return;}
    btn.disabled=true; const {error}=await supabase.auth.updateUser({password}); btn.disabled=false;
    if(error){out.innerHTML=`<div class="alert alert-danger">${esc(error.message)}</div>`;return;}
    history.replaceState(null,'',location.pathname); onDone(); toast('Құпиясөз сәтті жаңартылды','success'); await enterApp();
  };
}

async function enterApp(){
  if(!state.session){renderAuth();return;}
  let profile=null,error=null;
  for(let i=0;i<4;i++){
    ({data:profile,error}=await supabase.from('profiles').select('*').eq('id',currentUser().id).maybeSingle());
    if(profile)break; await new Promise(r=>setTimeout(r,350));
  }
  if(error||!profile){app.innerHTML=`<div class="pending-page"><div class="pending-card card"><h2>Профиль жүктелмеді</h2><p>${esc(error?.message||'Profile trigger әлі орындалмады.')}</p><button class="btn btn-primary" onclick="location.reload()">Қайта жүктеу</button></div></div>`;return;}
  state.profile=profile;
  await supabase.from('profiles').update({last_seen_at:new Date().toISOString()}).eq('id',profile.id);
  if(!profile.approved){renderPending();return;}
  renderShell();
  const route=(location.hash.replace('#','')||'dashboard').split('?')[0]; navigate(route,false);
}
function renderPending(){
  app.innerHTML=`<div class="pending-page"><div class="pending-card card center"><div class="boot-logo" style="margin:auto">⏳</div><h1>Админ мақұлдауын күтіңіз</h1><p class="muted">Аккаунт сәтті құрылды, бірақ оқу материалдары жабық. Админ сізді мақұлдағаннан кейін толық жеке кабинет ашылады.</p><div class="alert alert-info"><b>${esc(state.profile.full_name)}</b><br>${esc(state.profile.email)}</div><div style="display:flex;gap:10px;justify-content:center"><button id="pending-refresh" class="btn btn-primary">Статусты тексеру</button><button id="pending-logout" class="btn btn-secondary">Шығу</button></div></div></div>`;
  document.getElementById('pending-refresh').onclick=enterApp;document.getElementById('pending-logout').onclick=()=>supabase.auth.signOut();
}

function navButton(route,label,icon){return `<button class="nav-link" data-route="${route}"><span class="nav-icon">${icon}</span><span>${label}</span></button>`;}
function renderShell(){
  const admin=isAdmin();
  app.innerHTML=`<div class="app-shell">
    <aside class="sidebar" id="sidebar"><div class="brand"><div class="brand-mark">ME</div><div><div class="brand-name">Master English</div><div class="brand-sub">Exam preparation</div></div></div>
      <nav class="nav">
        <div class="nav-section">Оқу</div>${navButton('dashboard','Басты бет',ICONS.dashboard)}${navButton('lessons','Сабақтар',ICONS.lessons)}${navButton('formulas','Формулалар',ICONS.formulas)}${navButton('quiz','Тақырыптық тест',ICONS.quiz)}${navButton('mock','Пробный 18',ICONS.mock)}
        <div class="nav-section">Дағды</div>${navButton('vocab','Vocabulary',ICONS.vocab)}${navButton('reading','Reading',ICONS.reading)}${navButton('listening','Listening',ICONS.listening)}
        <div class="nav-section">Нәтиже</div>${navButton('mistakes','Қате дәптері',ICONS.mistakes)}${navButton('progress','Прогресс',ICONS.progress)}
        ${admin?`<div class="nav-section">Admin</div>${navButton('admin-users','Пайдаланушылар',ICONS.users)}${navButton('admin-content','Контент',ICONS.content)}`:''}
        <div class="nav-section">Жүйе</div>${navButton('settings','Баптаулар',ICONS.settings)}
      </nav><div class="sidebar-footer">Автор: ${esc(CONFIG.AUTHOR)}<br>v${esc(CONFIG.VERSION)}</div>
    </aside>
    <header class="topbar"><div class="topbar-left"><button id="menu-btn" class="icon-btn menu-btn">☰</button><div class="page-title" id="top-title">Басты бет</div></div><div class="topbar-right"><button id="theme-btn" class="icon-btn">${state.theme==='dark'?'☀':'☾'}</button><div class="user-chip"><div class="avatar">${esc(initials(state.profile.full_name))}</div><div class="user-text"><div class="user-name">${esc(state.profile.full_name)}</div><div class="user-role">${isAdmin()?'Administrator':'Student'}</div></div></div><button id="logout-btn" class="icon-btn" title="Шығу">↪</button></div></header>
    <main class="main"><div id="view"></div></main><div class="toast-wrap"></div></div>`;
  document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>navigate(b.dataset.route));
  document.getElementById('logout-btn').onclick=()=>supabase.auth.signOut();
  document.getElementById('theme-btn').onclick=toggleTheme;
  document.getElementById('menu-btn').onclick=()=>document.getElementById('sidebar').classList.toggle('open');
  window.addEventListener('hashchange',()=>navigate((location.hash.replace('#','')||'dashboard').split('?')[0],false));
}
function toggleTheme(){state.theme=state.theme==='dark'?'light':'dark';localStorage.setItem('me-theme',state.theme);document.documentElement.dataset.theme=state.theme;const b=document.getElementById('theme-btn');if(b)b.textContent=state.theme==='dark'?'☀':'☾';}
function navigate(route,push=true){
  if(timerHandle){clearInterval(timerHandle);timerHandle=null;}
  const allowed=['dashboard','lessons','formulas','quiz','mock','vocab','reading','listening','mistakes','progress','settings'];
  if(isAdmin())allowed.push('admin-users','admin-content'); if(!allowed.includes(route))route='dashboard';
  state.route=route;if(push&&location.hash!==`#${route}`)location.hash=route;
  document.querySelectorAll('.nav-link').forEach(x=>x.classList.toggle('active',x.dataset.route===route));
  document.getElementById('sidebar')?.classList.remove('open'); const t=PAGE_TITLES[route]||'Master English';document.getElementById('top-title').textContent=t;
  const map={dashboard:renderDashboard,lessons:renderLessons,formulas:renderFormulas,quiz:renderQuizSetup,mock:renderMockSetup,vocab:renderVocabulary,reading:renderReading,listening:renderListening,mistakes:renderMistakes,progress:renderProgress,'admin-users':renderAdminUsers,'admin-content':renderAdminContent,settings:renderSettings};
  map[route]();
}

async function selectAll(table,{columns='*',order=null,ascending=true,filters=[],cache=true}={}){
  const key=JSON.stringify({table,columns,order,ascending,filters,admin:isAdmin()}); if(cache&&state.cache.has(key))return state.cache.get(key);
  let q=supabase.from(table).select(columns); for(const [op,col,val] of filters){q=q[op](col,val);} if(order)q=q.order(order,{ascending});
  const {data,error}=await q; if(error)throw error; if(cache)state.cache.set(key,data||[]); return data||[];
}
async function countTable(table){const {count,error}=await supabase.from(table).select('*',{count:'exact',head:true});return error?0:count;}

async function renderDashboard(){
  setLoading('Жеке статистика есептелуде...');
  try{
    const [attempts,progress,lessons,mistakes,counts]=await Promise.all([
      selectAll('attempts',{order:'completed_at',ascending:false,filters:[['eq','user_id',currentUser().id]],cache:false}),
      selectAll('progress',{filters:[['eq','user_id',currentUser().id]],cache:false}),
      selectAll('lessons',{order:'sort_order',filters:isAdmin()?[]:[['eq','status','Published']]}),
      selectAll('mistakes',{filters:[['eq','user_id',currentUser().id],['eq','resolved',false]],cache:false}),
      Promise.all(['lessons','grammar_questions','vocabulary','reading_questions','listening_questions'].map(countTable))
    ]);
    const avg=attempts.length?Math.round(attempts.reduce((s,a)=>s+Number(a.percentage),0)/attempts.length):0;
    const best=attempts.length?Math.max(...attempts.map(a=>Number(a.percentage))):0;
    const completed=new Set(progress.filter(p=>p.content_type==='lesson'&&p.completed).map(p=>p.content_id));
    const next=lessons.find(l=>!completed.has(l.lesson_id))||lessons[0];
    const mastered=progress.filter(p=>p.mastery).length;
    const recent=attempts.slice(0,5);
    const topicRows=progress.filter(p=>p.content_type==='topic').sort((a,b)=>b.best_percent-a.best_percent).slice(0,7);
    document.getElementById('view').innerHTML=`${pageHead(`Сәлем, ${state.profile.full_name.split(' ')[0]}!`,'Бүгінгі мақсат: бір сабақ + бір тест + қате талдау.')}
      <div class="card hero-card"><div><span class="chip" style="background:rgba(255,255,255,.12);color:#fff;border:0">Магистратура • English</span><h2>${next?esc(next.title_kk):'Дайындықты бастаңыз'}</h2><p>${next?esc(next.usage_kk):'Алғашқы тақырыптық тестті өтіп, бастапқы деңгейіңізді анықтаңыз.'}</p><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px"><button class="btn btn-primary" id="continue-btn">${next?'Сабақты жалғастыру':'Тестті бастау'} →</button><button class="btn btn-secondary" id="mock-now">Пробный 18</button></div></div><div class="hero-graphic"><div class="score-ring" style="--p:${clamp(avg,0,100)}%"><div class="score-ring-content"><strong>${avg}%</strong><span>Орташа нәтиже</span></div></div></div></div>
      <div class="grid grid-4" style="margin-top:18px">
        ${statCard('◎',attempts.length,'Тапсырылған тест','Барлық әрекет')}${statCard('★',`${best}%`,'Ең жақсы нәтиже','Mastery: 80%+')}${statCard('!',mistakes.length,'Белсенді қате','Қайта тексеру керек')}${statCard('✓',mastered,'Меңгерілген бөлім','Екі рет 80%+ мақсаты')}
      </div>
      <div class="grid grid-2" style="margin-top:18px"><div class="card"><div class="section-title" style="margin-top:0"><h2>Соңғы нәтижелер</h2><button class="btn btn-sm btn-secondary" data-go="progress">Барлығы</button></div>${recent.length?`<div class="list">${recent.map(a=>`<div class="list-item"><div class="item-main"><div class="item-title">${esc(moduleLabel(a.module))}</div><div class="item-meta"><span>${fmtDate(a.completed_at)}</span><span>${esc(a.mode||'Practice')}</span></div></div><span class="chip ${a.percentage>=80?'chip-success':a.percentage>=60?'chip-warning':'chip-danger'}">${a.score}/${a.total} • ${Math.round(a.percentage)}%</span></div>`).join('')}</div>`:emptyState('◌','Нәтиже жоқ','Бірінші тестті бастаңыз.')}</div>
      <div class="card"><div class="section-title" style="margin-top:0"><h2>Тақырыптық прогресс</h2><span class="chip">${topicRows.length} тақырып</span></div>${topicRows.length?topicRows.map(p=>progressRow(p.title||p.content_id,Number(p.best_percent))).join(''):emptyState('↗','Прогресс жоқ','Тест нәтижелері осы жерде көрінеді.')}</div></div>
      <div class="section-title"><h2>Контент базасы</h2><span class="muted">Specification aligned</span></div><div class="grid grid-5 grid-4">${statCard('▤',counts[0]||CONTENT_STATS.lessons,'Grammar lessons','A1–B2')}${statCard('✓',counts[1]||CONTENT_STATS.grammar_questions,'Grammar MCQ','32 coverage topic')}${statCard('Aa',counts[2]||CONTENT_STATS.vocabulary,'Vocabulary','19 theme')}${statCard('▣',(counts[3]||48)+(counts[4]||48),'Reading + Listening','96 questions')}</div>`;
    document.getElementById('continue-btn').onclick=()=>next?openLesson(next.lesson_id):navigate('quiz');
    document.getElementById('mock-now').onclick=()=>navigate('mock');document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
function statCard(icon,value,label,foot){return `<div class="card stat-card"><div class="kpi-icon">${icon}</div><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div><div class="stat-foot">${esc(foot)}</div></div>`;}
function progressRow(label,value){return `<div class="progress-row"><div class="progress-label">${esc(label)}</div><div class="progress-track"><div class="progress-bar" style="width:${clamp(value,0,100)}%"></div></div><div class="progress-num">${Math.round(value)}%</div></div>`;}
function moduleLabel(m){return ({grammar:'Grammar quiz',mock:'Пробный 18',vocabulary:'Vocabulary quiz',reading:'Reading',listening:'Listening',mistakes:'Mistake retry'})[m]||m;}
function errorCard(e){return `${pageHead('Қате','Деректі жүктеу мүмкін болмады')}<div class="alert alert-danger"><b>${esc(e.message||e)}</b><br><span class="muted">Supabase schema, RLS және config мәндерін тексеріңіз.</span></div>`;}

async function renderLessons(){
  setLoading(); try{const [lessons,coverage,progress]=await Promise.all([selectAll('lessons',{order:'sort_order',filters:isAdmin()?[]:[['eq','status','Published']]}),selectAll('coverage_map'),selectAll('progress',{filters:[['eq','user_id',currentUser().id],['eq','content_type','lesson']],cache:false})]);
    const completed=new Set(progress.filter(p=>p.completed).map(p=>p.content_id)); const domains=[...new Set(coverage.map(c=>c.domain))];
    document.getElementById('view').innerHTML=`${pageHead('Грамматика сабақтары','53 тақырып: қазақша түсіндірме, формула, мысал және жиі қате.')}
      <div class="filters"><input id="lesson-search" class="input" placeholder="Тақырыпты іздеу..."><select id="lesson-level" class="select"><option value="">Барлық деңгей</option>${['A1','A2','B1','B2'].map(x=>`<option>${x}</option>`).join('')}</select><select id="lesson-domain" class="select"><option value="">Барлық бөлім</option>${domains.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div id="lesson-grid" class="grid grid-3"></div>`;
    const render=()=>{const s=document.getElementById('lesson-search').value.toLowerCase(),lv=document.getElementById('lesson-level').value,dm=document.getElementById('lesson-domain').value;const specIds=new Set(coverage.filter(c=>!dm||c.domain===dm).map(c=>c.spec_id));const rows=lessons.filter(l=>(!s||`${l.title_en} ${l.title_kk} ${l.formula}`.toLowerCase().includes(s))&&(!lv||l.level===lv)&&(!dm||specIds.has(l.spec_id)));document.getElementById('lesson-grid').innerHTML=rows.map(l=>`<article class="card lesson-card"><div class="lesson-top"><span class="chip chip-primary">${esc(l.level)} • ${esc(l.lesson_id)}</span>${completed.has(l.lesson_id)?'<span class="chip chip-success">✓ Өтілді</span>':''}</div><div><h3>${esc(l.title_kk)}</h3><p>${esc(l.title_en)}</p></div><div class="formula">${esc(l.formula||'—')}</div><p>${esc(l.usage_kk||'')}</p><button class="btn btn-primary" data-lesson="${l.lesson_id}">Сабақты ашу</button></article>`).join('')||emptyState('▤','Тақырып табылмады','Фильтрді өзгертіңіз.');document.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>openLesson(b.dataset.lesson));};
    ['lesson-search','lesson-level','lesson-domain'].forEach(id=>document.getElementById(id).oninput=render);render();
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function openLesson(id){
  try{const lesson=(await selectAll('lessons',{filters:[['eq','lesson_id',id]],cache:false}))[0];if(!lesson)return;const body=`<div class="lesson-top"><span class="chip chip-primary">${esc(lesson.level)} • ${esc(lesson.lesson_id)}</span><span class="chip">${esc(lesson.spec_id)}</span></div><h3>${esc(lesson.title_en)}</h3><p>${esc(lesson.usage_kk)}</p><h4>Формула</h4><div class="code">${esc(lesson.formula||'—')}</div><h4>Signal words</h4><p>${esc(lesson.signal_words||'—')}</p><div class="example-box"><b>Example:</b> ${esc(lesson.example_en)}<br><span class="muted">${esc(lesson.example_kk)}</span></div><div class="error-box"><b>Жиі қате:</b> ${esc(lesson.common_error)}<br><b>Дұрысы:</b> ${esc(lesson.correction)}</div><div class="alert alert-info"><b>Есте сақтау:</b> ${esc(lesson.memory_tip)}</div><button class="btn btn-success" id="mark-lesson">✓ Өтілді деп белгілеу</button>`;const m=modal(lesson.title_kk,body);m.querySelector('#mark-lesson').onclick=async()=>{await markLesson(lesson);m.remove();toast('Сабақ прогреске сақталды','success');};}catch(e){toast(e.message,'error');}
}
async function markLesson(l){
  const row={user_id:currentUser().id,content_type:'lesson',content_id:l.lesson_id,title:l.title_kk,attempts:1,correct_count:1,total_count:1,best_percent:100,mastery:true,completed:true,last_review:new Date().toISOString(),next_review:new Date(Date.now()+7*864e5).toISOString(),updated_at:new Date().toISOString()};
  const {error}=await supabase.from('progress').upsert(row,{onConflict:'user_id,content_type,content_id'});if(error)throw error;
}

async function renderFormulas(){
  setLoading();try{const cards=await selectAll('formula_cards',{order:'sort_order'});document.getElementById('view').innerHTML=`${pageHead('Формула карталары','Алдымен формуланы еске түсіріңіз, кейін картаны аударыңыз.')}<div class="filters"><input id="formula-search" class="input" placeholder="Формула немесе тақырып..."><select id="formula-level" class="select"><option value="">Барлық деңгей</option>${['A1','A2','B1','B2'].map(x=>`<option>${x}</option>`).join('')}</select></div><div id="formula-grid" class="formula-grid"></div>`;
    const render=()=>{const s=document.getElementById('formula-search').value.toLowerCase(),lv=document.getElementById('formula-level').value;const rows=cards.filter(c=>(!s||`${c.title_kk} ${c.title_en} ${c.formula}`.toLowerCase().includes(s))&&(!lv||c.level===lv));document.getElementById('formula-grid').innerHTML=rows.map(c=>`<div class="flashcard" data-flash><div class="flash-inner"><div class="flash-face"><div class="lesson-top"><span class="chip chip-primary">${esc(c.level)}</span><span class="chip">${esc(c.lesson_id)}</span></div><h3>${esc(c.title_kk)}</h3><p class="muted">${esc(c.title_en)}</p><div style="margin:auto;text-align:center"><div class="muted">Формуланы ойша айтыңыз</div><div style="font-size:45px;margin:12px">?</div></div><div class="flash-hint">Картаны басып, жауапты ашыңыз →</div></div><div class="flash-face flash-back"><div class="lesson-top"><span class="chip chip-primary">${esc(c.level)}</span><span class="chip">${esc(c.signals||'')}</span></div><div class="flash-formula">${esc(c.formula)}</div><div class="example-box">${esc(c.example_en)}<br><span class="muted">${esc(c.example_kk)}</span></div><div class="error-box"><s>${esc(c.common_error)}</s><br><b>${esc(c.correction)}</b></div><div class="flash-hint">${esc(c.memory_tip)}</div></div></div></div>`).join('');document.querySelectorAll('[data-flash]').forEach(x=>x.onclick=()=>x.classList.toggle('flipped'));};document.getElementById('formula-search').oninput=render;document.getElementById('formula-level').onchange=render;render();
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}

function normalizeQuestion(r,module){return {id:r.question_id,topic:r.topic||r.theme_en||r.question_type||module,level:r.level||'',question:r.question,options:{A:r.option_a,B:r.option_b,C:r.option_c,D:r.option_d},correct:r.correct_option,correctText:r.correct_text,explanation:r.explanation_kk,timeSec:r.time_sec||60,module};}
async function renderQuizSetup(){
  setLoading();try{const rows=await selectAll('grammar_questions',{order:'question_id',filters:isAdmin()?[]:[['eq','status','Published']]});const topics=[...new Set(rows.map(x=>x.topic))];document.getElementById('view').innerHTML=`${pageHead('Тақырыптық тест','Тақырып, деңгей және сұрақ санын таңдаңыз.')}
    <div class="grid grid-2"><div class="card"><h2>Quiz параметрлері</h2><div class="form-group"><label>Тақырып</label><select class="select" id="quiz-topic"><option value="">Аралас — барлық тақырып</option>${topics.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></div><div class="form-group"><label>Деңгей</label><select class="select" id="quiz-level"><option value="">Барлығы</option>${['A1','A2','B1','B2'].map(x=>`<option>${x}</option>`).join('')}</select></div><div class="form-group"><label>Сұрақ саны</label><select class="select" id="quiz-count">${[10,20,30,50].map(x=>`<option ${x===20?'selected':''}>${x}</option>`).join('')}</select></div><label style="display:flex;gap:10px;align-items:center;margin:15px 0"><input type="checkbox" id="instant" checked> Әр жауаптан кейін түсіндірме көрсету</label><button id="start-quiz" class="btn btn-primary btn-block">Тестті бастау →</button></div>
    <div class="card"><h2>Сұрақтар банкі</h2><div class="grid grid-2">${statCard('✓',rows.length,'Grammar MCQ','4 жауап, 1 дұрыс')}${statCard('▦',topics.length,'Coverage topics','Specification aligned')}</div><div class="alert alert-info"><b>Mastery:</b> бір тақырыптан қатарынан екі рет кемінде 80% нәтиже алуға ұмтылыңыз.</div></div></div>`;
    document.getElementById('start-quiz').onclick=()=>{const t=document.getElementById('quiz-topic').value,l=document.getElementById('quiz-level').value,c=Number(document.getElementById('quiz-count').value),instant=document.getElementById('instant').checked;let pool=rows.filter(r=>(!t||r.topic===t)&&(!l||r.level===l));if(!pool.length){toast('Бұл фильтр бойынша сұрақ жоқ','error');return;}const qs=shuffle(pool).slice(0,Math.min(c,pool.length)).map(r=>normalizeQuestion(r,'grammar'));startQuiz(qs,{module:'grammar',mode:t||l||'Mixed topics',instant,totalSec:qs.reduce((s,q)=>s+q.timeSec,0)});};
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function renderMockSetup(){
  setLoading();try{const rows=await selectAll('grammar_mocks',{order:'question_order'});const sets=[...new Set(rows.map(r=>r.set_id))];document.getElementById('view').innerHTML=`${pageHead('Пробный 18','Нақты режим: 18 сұрақ, 18 минут, түсіндірме тест соңында.')}
    <div class="grid grid-3">${sets.map((s,i)=>{const q=rows.filter(r=>r.set_id===s);return `<div class="card"><span class="chip chip-primary">Set ${i+1}</span><h2>${esc(s)} • Grammar Mock</h2><p class="muted">18 аралас сұрақ • A1–B2 • мақсат 13–15/18</p><div class="progress-track" style="margin:20px 0"><div class="progress-bar" style="width:${65+i*5}%"></div></div><button class="btn btn-primary btn-block" data-mock="${s}">Пробныйды бастау</button></div>`;}).join('')}</div><div class="alert alert-warning" style="margin-top:18px"><b>Ереже:</b> уақыт аяқталса, тест автоматты түрде тоқтайды. Қате сұрақтар «Қате дәптеріне» сақталады.</div>`;
    document.querySelectorAll('[data-mock]').forEach(b=>b.onclick=()=>{const qs=rows.filter(r=>r.set_id===b.dataset.mock).sort((a,b)=>a.question_order-b.question_order).map(r=>normalizeQuestion(r,'mock'));startQuiz(qs,{module:'mock',mode:b.dataset.mock,instant:false,totalSec:CONFIG.DEFAULT_MOCK_MINUTES*60});});
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}

function startQuiz(questions,opts={}){
  state.quiz={questions,index:0,answers:[],startedAt:Date.now(),remaining:opts.totalSec||0,opts,selected:null,answered:false};renderQuizQuestion();
  if(state.quiz.remaining>0){timerHandle=setInterval(()=>{if(!state.quiz)return;state.quiz.remaining--;const el=document.getElementById('quiz-timer');if(el){el.textContent=fmtTime(state.quiz.remaining);el.classList.toggle('danger',state.quiz.remaining<=60);}if(state.quiz.remaining<=0){clearInterval(timerHandle);finishQuiz(true);}},1000);}
}
function renderQuizQuestion(){
  const qz=state.quiz,q=qz.questions[qz.index],root=document.getElementById('view');if(!q)return finishQuiz();
  const context=qz.opts.contextHtml?`<div class="card"><div class="text-reader">${qz.opts.contextHtml}</div></div>`:'';
  root.innerHTML=`${pageHead(moduleLabel(qz.opts.module),qz.opts.mode||'Practice')}
    <div class="${context?'split-practice':'quiz-shell'}">${context}<div><div class="quiz-header"><div class="quiz-status"><span class="chip chip-primary">${qz.index+1} / ${qz.questions.length}</span><span class="chip">${esc(q.topic||'Mixed')}</span></div>${qz.remaining?`<div id="quiz-timer" class="timer">${fmtTime(qz.remaining)}</div>`:''}</div><div class="progress-track" style="margin-bottom:16px"><div class="progress-bar" style="width:${((qz.index)/qz.questions.length)*100}%"></div></div><div class="card question-card"><div class="question-number">Question ${qz.index+1}</div><div class="question-text">${esc(q.question)}</div><div class="options">${Object.entries(q.options).map(([k,v])=>`<button class="option" data-option="${k}"><span class="option-letter">${k}</span><span>${esc(v)}</span></button>`).join('')}</div><div id="explanation"></div><div class="quiz-actions"><button id="quit-quiz" class="btn btn-secondary">Тоқтату</button><button id="next-question" class="btn btn-primary" disabled>${qz.index===qz.questions.length-1?'Аяқтау':'Келесі →'}</button></div></div></div></div>`;
  document.querySelectorAll('[data-option]').forEach(b=>b.onclick=()=>selectAnswer(b.dataset.option));document.getElementById('next-question').onclick=nextQuestion;document.getElementById('quit-quiz').onclick=()=>{if(confirm('Тестті тоқтатасыз ба?'))navigate(qz.opts.module==='mock'?'mock':qz.opts.module==='vocabulary'?'vocab':qz.opts.module);};
}
function selectAnswer(option){
  const qz=state.quiz;if(qz.answered)return;qz.selected=option;document.querySelectorAll('.option').forEach(b=>b.classList.toggle('selected',b.dataset.option===option));document.getElementById('next-question').disabled=false;
  if(qz.opts.instant){qz.answered=true;const q=qz.questions[qz.index],correct=option===q.correct;document.querySelectorAll('.option').forEach(b=>{if(b.dataset.option===q.correct)b.classList.add('correct');else if(b.dataset.option===option&&!correct)b.classList.add('wrong');});document.getElementById('explanation').innerHTML=`<div class="explanation"><strong>${correct?'Дұрыс!':'Дұрыс жауап: '+q.correct+' — '+esc(q.correctText)}</strong><br>${esc(q.explanation||'')}</div>`;}
}
function nextQuestion(){
  const qz=state.quiz,q=qz.questions[qz.index];if(!qz.selected)return;const selected=qz.selected; qz.answers.push({...q,selected,selectedText:q.options[selected],isCorrect:selected===q.correct});qz.index++;qz.selected=null;qz.answered=false;if(qz.index>=qz.questions.length)finishQuiz();else renderQuizQuestion();
}
async function finishQuiz(timedOut=false){
  const qz=state.quiz;if(!qz)return;if(qz.selected&&qz.answers.length<qz.questions.length){const q=qz.questions[qz.index];qz.answers.push({...q,selected:qz.selected,selectedText:q.options[qz.selected],isCorrect:qz.selected===q.correct});}
  for(let i=qz.answers.length;i<qz.questions.length;i++){const q=qz.questions[i];qz.answers.push({...q,selected:null,selectedText:'Жауап берілмеді',isCorrect:false});}
  clearInterval(timerHandle);timerHandle=null;const score=qz.answers.filter(a=>a.isCorrect).length,total=qz.questions.length,percentage=pct(score,total),duration=Math.round((Date.now()-qz.startedAt)/1000),answers=qz.answers,opts=qz.opts;state.quiz=null;
  document.getElementById('view').innerHTML=`${pageHead('Нәтиже',`${moduleLabel(opts.module)} • ${esc(opts.mode||'Practice')}`)}<div class="quiz-shell"><div class="card center"><span class="chip ${percentage>=80?'chip-success':percentage>=60?'chip-warning':'chip-danger'}">${percentage>=80?'Mastery деңгейі':'Қайталау қажет'}</span><div class="result-score">${score}/${total}</div><h2>${percentage}%</h2><p class="muted">${timedOut?'Уақыт аяқталды. ':''}${percentage>=80?'Өте жақсы нәтиже!':'Қателерді талдап, қайта тапсырыңыз.'}</p><div class="result-grid"><div class="result-cell"><strong>${score}</strong>Дұрыс</div><div class="result-cell"><strong>${total-score}</strong>Қате</div><div class="result-cell"><strong>${fmtTime(duration)}</strong>Уақыт</div></div><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn btn-primary" id="retry-quiz">Қайта тапсыру</button><button class="btn btn-secondary" id="result-home">Басты бет</button></div></div><div class="section-title"><h2>Жауаптарды талдау</h2><span class="chip">${total} сұрақ</span></div>${answers.map((a,i)=>`<div class="review-item ${a.isCorrect?'correct':'wrong'}"><b>${i+1}. ${esc(a.question)}</b><div class="item-meta"><span>Сіздің жауабыңыз: ${esc(a.selected||'—')} — ${esc(a.selectedText||'')}</span><span>Дұрыс: ${esc(a.correct)} — ${esc(a.correctText)}</span></div><p class="muted" style="margin-bottom:0">${esc(a.explanation||'')}</p></div>`).join('')}</div>`;
  document.getElementById('retry-quiz').onclick=()=>startQuiz(shuffle(qz?.questions||answers.map(a=>({id:a.id,topic:a.topic,level:a.level,question:a.question,options:a.options,correct:a.correct,correctText:a.correctText,explanation:a.explanation,timeSec:a.timeSec,module:a.module}))),opts);
  document.getElementById('result-home').onclick=()=>navigate('dashboard');
  saveAttempt({module:opts.module,mode:opts.mode,score,total,duration,answers,metadata:{timedOut}}).then(()=>toast('Нәтиже жеке кабинетке сақталды','success')).catch(e=>toast('Сақтау қатесі: '+e.message,'error'));
}

async function saveAttempt({module,mode,score,total,duration,answers,metadata}){
  const userId=currentUser().id;const {data:attempt,error}=await supabase.from('attempts').insert({user_id:userId,module,mode,score,total,duration_sec:duration,metadata}).select('id').single();if(error)throw error;
  const answerRows=answers.map(a=>({attempt_id:attempt.id,user_id:userId,module,question_id:a.id,topic:a.topic,selected_option:a.selected,correct_option:a.correct,is_correct:a.isCorrect,question_text:a.question,selected_text:a.selectedText,correct_text:a.correctText,explanation_kk:a.explanation}));
  const {error:ae}=await supabase.from('attempt_answers').insert(answerRows);if(ae)throw ae;
  const grouped={};for(const a of answers){const key=a.topic||mode||module;(grouped[key]??=[]).push(a);}
  for(const [topic,arr] of Object.entries(grouped)){
    const {data:old}=await supabase.from('progress').select('*').eq('user_id',userId).eq('content_type','topic').eq('content_id',topic).maybeSingle();const correct=arr.filter(a=>a.isCorrect).length,percent=pct(correct,arr.length),attempts=(old?.attempts||0)+1,totalCount=(old?.total_count||0)+arr.length,correctCount=(old?.correct_count||0)+correct,best=Math.max(Number(old?.best_percent||0),percent);const row={user_id:userId,content_type:'topic',content_id:topic,title:topic,attempts,correct_count:correctCount,total_count:totalCount,best_percent:best,mastery:best>=CONFIG.MASTERY_THRESHOLD,completed:best>=CONFIG.MASTERY_THRESHOLD,last_review:new Date().toISOString(),next_review:new Date(Date.now()+(best>=80?7:1)*864e5).toISOString(),updated_at:new Date().toISOString()};await supabase.from('progress').upsert(row,{onConflict:'user_id,content_type,content_id'});
  }
  const wrong=answers.filter(a=>!a.isCorrect),right=answers.filter(a=>a.isCorrect);for(const a of wrong){const mistakeModule=module==='mistakes'?(a.sourceModule||'grammar'):module;const {data:old}=await supabase.from('mistakes').select('wrong_count').eq('user_id',userId).eq('module',mistakeModule).eq('question_id',a.id).maybeSingle();await supabase.from('mistakes').upsert({user_id:userId,module:mistakeModule,question_id:a.id,topic:a.topic,question_text:a.question,selected_option:a.selected,selected_text:a.selectedText,correct_option:a.correct,correct_text:a.correctText,explanation_kk:a.explanation,wrong_count:(old?.wrong_count||0)+1,resolved:false,last_wrong_at:new Date().toISOString(),next_review:new Date(Date.now()+864e5).toISOString()},{onConflict:'user_id,module,question_id'});}for(const a of right){const mistakeModule=module==='mistakes'?(a.sourceModule||'grammar'):module;await supabase.from('mistakes').update({resolved:true}).eq('user_id',userId).eq('module',mistakeModule).eq('question_id',a.id);}
  state.cache.clear();
}

async function renderVocabulary(){
  setLoading();try{const [themes,words]=await Promise.all([selectAll('themes',{order:'theme_id'}),selectAll('vocabulary',{order:'vocab_id',filters:isAdmin()?[]:[['eq','status','Published']]})]);document.getElementById('view').innerHTML=`${pageHead('Vocabulary','19 тақырып бойынша сөз, анықтама, collocation және quiz.')}
    <div class="filters"><input id="vocab-search" class="input" placeholder="Сөз немесе аударма..."><select id="vocab-theme" class="select"><option value="">Барлық тақырып</option>${themes.map(t=>`<option value="${t.theme_id}">${esc(t.theme_en)}</option>`).join('')}</select><button id="vocab-quiz-all" class="btn btn-primary">Аралас quiz</button></div><div id="vocab-grid" class="grid grid-3"></div>`;
    const render=()=>{const s=document.getElementById('vocab-search').value.toLowerCase(),th=document.getElementById('vocab-theme').value;const rows=words.filter(w=>(!s||`${w.word_phrase} ${w.translation_kk} ${w.definition_en}`.toLowerCase().includes(s))&&(!th||w.theme_id===th));document.getElementById('vocab-grid').innerHTML=rows.map(w=>`<div class="card lesson-card"><div class="lesson-top"><span class="chip chip-primary">${esc(w.theme_id)} • ${esc(w.level)}</span><button class="btn btn-sm btn-secondary speak-word" data-word="${esc(w.word_phrase)}">🔊</button></div><h2 style="margin:0">${esc(w.word_phrase)}</h2><div style="font-size:18px;color:var(--primary);font-weight:800">${esc(w.translation_kk)}</div><p>${esc(w.definition_en)}</p><div class="example-box"><b>${esc(w.collocation)}</b><br>${esc(w.example_en)}</div></div>`).join('')||emptyState('Aa','Сөз табылмады','Фильтрді өзгертіңіз.');document.querySelectorAll('.speak-word').forEach(b=>b.onclick=e=>{e.stopPropagation();speak(b.dataset.word);});};document.getElementById('vocab-search').oninput=render;document.getElementById('vocab-theme').onchange=render;document.getElementById('vocab-quiz-all').onclick=()=>startVocabQuiz(document.getElementById('vocab-theme').value);render();
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function startVocabQuiz(themeId=''){const rows=await selectAll('vocab_questions',{order:'question_id',filters:[...(isAdmin()?[]:[['eq','status','Published']]),...(themeId?[['eq','theme_id',themeId]]:[])] ,cache:false});const qs=shuffle(rows).slice(0,Math.min(20,rows.length)).map(r=>normalizeQuestion(r,'vocabulary'));if(!qs.length){toast('Quiz сұрақтары табылмады','error');return;}startQuiz(qs,{module:'vocabulary',mode:themeId||'Mixed vocabulary',instant:true,totalSec:qs.reduce((s,q)=>s+q.timeSec,0)});}
function speak(text){if(!('speechSynthesis'in window)){toast('Бұл браузер TTS қолдамайды','error');return;}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='en-US';u.rate=.9;speechSynthesis.speak(u);}

async function renderReading(){
  setLoading();try{const texts=await selectAll('reading_texts',{order:'text_id',filters:isAdmin()?[]:[['eq','status','Published']]});document.getElementById('view').innerHTML=`${pageHead('Reading practice','Мәтінді оқып, evidence негізінде сұрақтарға жауап беріңіз.')}<div class="grid grid-2">${texts.map(t=>`<div class="card lesson-card"><div class="lesson-top"><span class="chip chip-primary">${esc(t.level)} • ${esc(t.genre)}</span><span class="chip">${esc(t.text_id)}</span></div><h2>${esc(t.title)}</h2><p>${esc(t.body.slice(0,260))}...</p><button class="btn btn-primary" data-reading="${t.text_id}">Мәтінді бастау</button></div>`).join('')}</div>`;document.querySelectorAll('[data-reading]').forEach(b=>b.onclick=()=>startReading(b.dataset.reading));
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function startReading(id){try{const [text,qs]=await Promise.all([selectAll('reading_texts',{filters:[['eq','text_id',id]],cache:false}).then(x=>x[0]),selectAll('reading_questions',{order:'question_order',filters:[['eq','text_id',id],...(isAdmin()?[]:[['eq','status','Published']])],cache:false})]);startQuiz(qs.map(r=>normalizeQuestion(r,'reading')),{module:'reading',mode:text.title,instant:false,totalSec:qs.reduce((s,q)=>s+q.time_sec,0),contextHtml:nl(text.body)});}catch(e){toast(e.message,'error');}}

async function renderListening(){
  setLoading();try{const scripts=await selectAll('listening_scripts',{order:'script_id',filters:isAdmin()?[]:[['eq','status','Published']]});document.getElementById('view').innerHTML=`${pageHead('Listening practice','Түпнұсқа scripts браузердің ағылшын TTS дауысы арқылы екі рет оқылады.')}<div class="grid grid-2">${scripts.map(s=>`<div class="card lesson-card"><div class="lesson-top"><span class="chip chip-primary">${esc(s.level)} • ${esc(s.text_type)}</span><span class="chip">${esc(s.script_id)}</span></div><h2>${esc(s.title)}</h2><p class="muted">Listening script • 2 plays • 8 questions</p><button class="btn btn-primary" data-listening="${s.script_id}">Тыңдалымды бастау</button></div>`).join('')}</div>`;document.querySelectorAll('[data-listening]').forEach(b=>b.onclick=()=>openListening(b.dataset.listening));
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function openListening(id){try{const script=(await selectAll('listening_scripts',{filters:[['eq','script_id',id]],cache:false}))[0];let plays=0;const m=modal(script.title,`<div class="audio-panel"><span class="chip chip-primary">${esc(script.level)} • ${esc(script.text_type)}</span><div class="audio-wave">▂▅▇▃▆▂</div><h3>Audio practice</h3><p class="muted">Мәтінді ең көбі 2 рет тыңдаңыз. Сұрақтарды бастамас бұрын негізгі ой мен детальдарды есте сақтаңыз.</p><div class="audio-meta"><span class="chip" id="play-count">0 / 2 plays</span></div><div style="display:flex;gap:10px;justify-content:center;margin-top:20px"><button class="btn btn-primary" id="play-audio">▶ Тыңдау</button><button class="btn btn-success" id="start-listening-q">Сұрақтарға өту</button></div></div><div class="script-hidden" style="margin-top:18px">${nl(script.script)}</div>`);m.querySelector('#play-audio').onclick=()=>{if(plays>=2){toast('Екі рет тыңдау лимиті аяқталды','error');return;}plays++;m.querySelector('#play-count').textContent=`${plays} / 2 plays`;speakLong(script.script);};m.querySelector('#start-listening-q').onclick=async()=>{speechSynthesis.cancel();m.remove();const rows=await selectAll('listening_questions',{order:'question_order',filters:[['eq','script_id',id],...(isAdmin()?[]:[['eq','status','Published']])],cache:false});startQuiz(rows.map(r=>normalizeQuestion(r,'listening')),{module:'listening',mode:script.title,instant:false,totalSec:rows.reduce((s,q)=>s+q.time_sec,0)});};}catch(e){toast(e.message,'error');}}
function speakLong(text){if(!('speechSynthesis'in window)){toast('Браузер TTS қолдамайды','error');return;}speechSynthesis.cancel();const chunks=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text];let i=0;const next=()=>{if(i>=chunks.length)return;const u=new SpeechSynthesisUtterance(chunks[i++].trim());u.lang='en-US';u.rate=.88;u.onend=next;speechSynthesis.speak(u);};next();}

async function renderMistakes(){
  setLoading();try{const rows=await selectAll('mistakes',{order:'last_wrong_at',ascending:false,filters:[['eq','user_id',currentUser().id],['eq','resolved',false]],cache:false});document.getElementById('view').innerHTML=`${pageHead('Қате дәптері','Қате → ереже → дұрыс жауап → қайта тексеру.',rows.length?'<button id="retry-all" class="btn btn-primary">Қателерді қайта тапсыру</button>':'')}${rows.length?`<div class="list">${rows.map(r=>`<div class="card"><div class="lesson-top"><span class="chip chip-danger">${esc(moduleLabel(r.module))}</span><span class="chip">${esc(r.topic||'')}</span></div><h3>${esc(r.question_text)}</h3><div class="grid grid-2"><div class="error-box"><b>Сіздің жауабыңыз:</b><br>${esc(r.selected_option||'—')} — ${esc(r.selected_text||'')}</div><div class="example-box"><b>Дұрыс жауап:</b><br>${esc(r.correct_option||'—')} — ${esc(r.correct_text||'')}</div></div><p class="muted">${esc(r.explanation_kk||'')}</p><div class="item-meta"><span>Қате саны: ${r.wrong_count}</span><span>Қайта қарау: ${fmtDate(r.next_review)}</span></div></div>`).join('')}</div>`:emptyState('✓','Қате дәптері бос','Тамаша! Белсенді қате сұрақ жоқ.')}`;if(rows.length)document.getElementById('retry-all').onclick=()=>retryMistakes(rows);
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function retryMistakes(rows){
  try{const byModule=Object.groupBy?Object.groupBy(rows,r=>r.module):rows.reduce((a,r)=>((a[r.module]??=[]).push(r),a),{});let questions=[];for(const [module,items] of Object.entries(byModule)){const ids=items.map(x=>x.question_id);let table=module==='vocabulary'?'vocab_questions':module==='reading'?'reading_questions':module==='listening'?'listening_questions':'grammar_questions';const {data,error}=await supabase.from(table).select('*').in('question_id',ids);if(error)throw error;questions.push(...(data||[]).map(r=>({...normalizeQuestion(r,'mistakes'),sourceModule:module})));}if(!questions.length){toast('Сұрақтарды жүктеу мүмкін болмады','error');return;}startQuiz(shuffle(questions),{module:'mistakes',mode:'Mistake review',instant:true,totalSec:questions.reduce((s,q)=>s+q.timeSec,0)});}catch(e){toast(e.message,'error');}
}

async function renderProgress(){
  setLoading();try{const [attempts,progress]=await Promise.all([selectAll('attempts',{order:'completed_at',ascending:false,filters:[['eq','user_id',currentUser().id]],cache:false}),selectAll('progress',{filters:[['eq','user_id',currentUser().id]],cache:false})]);const topics=progress.filter(p=>p.content_type==='topic').sort((a,b)=>b.best_percent-a.best_percent);const moduleAgg={};for(const a of attempts){const x=moduleAgg[a.module]??={scores:[],count:0};x.scores.push(Number(a.percentage));x.count++;moduleAgg[a.module]=x;}document.getElementById('view').innerHTML=`${pageHead('Прогресс аналитикасы','Accuracy, mastery және соңғы әрекеттеріңіз.')}
    <div class="grid grid-4">${statCard('◎',attempts.length,'Attempts','Барлық тест')}${statCard('★',attempts.length?`${Math.max(...attempts.map(a=>Math.round(a.percentage)))}%`:'0%','Best score','Жеке рекорд')}${statCard('✓',topics.filter(t=>t.mastery).length,'Mastered topics','80% немесе жоғары')}${statCard('▤',progress.filter(p=>p.content_type==='lesson'&&p.completed).length,'Lessons complete','53 сабақтың ішінен')}</div>
    <div class="grid grid-2" style="margin-top:18px"><div class="card"><h2>Модульдер бойынша</h2>${Object.keys(moduleAgg).length?Object.entries(moduleAgg).map(([m,v])=>progressRow(moduleLabel(m),v.scores.reduce((s,x)=>s+x,0)/v.scores.length)).join(''):emptyState('↗','Дерек жоқ','Тест тапсырыңыз.')}</div><div class="card"><h2>Тақырыптар бойынша</h2>${topics.length?topics.map(t=>progressRow(t.title||t.content_id,Number(t.best_percent))).join(''):emptyState('▦','Дерек жоқ','Тақырыптық тест тапсырыңыз.')}</div></div>
    <div class="section-title"><h2>Әрекеттер тарихы</h2><span class="chip">${attempts.length}</span></div>${attempts.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Күні</th><th>Модуль</th><th>Режим</th><th>Нәтиже</th><th>Уақыт</th></tr></thead><tbody>${attempts.map(a=>`<tr><td>${fmtDate(a.completed_at)}</td><td>${esc(moduleLabel(a.module))}</td><td>${esc(a.mode||'—')}</td><td><span class="chip ${a.percentage>=80?'chip-success':a.percentage>=60?'chip-warning':'chip-danger'}">${a.score}/${a.total} • ${Math.round(a.percentage)}%</span></td><td>${fmtTime(a.duration_sec)}</td></tr>`).join('')}</tbody></table></div>`:emptyState('◌','Тарих бос','Алғашқы тесттен кейін нәтижелер көрінеді.')}`;
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}

async function renderAdminUsers(){
  if(!isAdmin())return navigate('dashboard');setLoading();try{const users=await selectAll('profiles',{order:'created_at',ascending:false,cache:false});document.getElementById('view').innerHTML=`${pageHead('Пайдаланушылар','Тіркелген аккаунттарды мақұлдау және рөлдерін басқару.')}<div class="grid grid-3" style="margin-bottom:18px">${statCard('♟',users.length,'Барлық қолданушы','Accounts')}${statCard('✓',users.filter(u=>u.approved).length,'Мақұлданған','Active access')}${statCard('⏳',users.filter(u=>!u.approved).length,'Күтуде','Admin review')}</div><div class="table-wrap"><table class="table"><thead><tr><th>Қолданушы</th><th>Email</th><th>Рөл</th><th>Мақұлдау</th><th>Тіркелді</th></tr></thead><tbody>${users.map(u=>`<tr><td><b>${esc(u.full_name)}</b>${u.id===currentUser().id?'<br><span class="chip chip-primary">Сіз</span>':''}</td><td>${esc(u.email)}</td><td><select class="select btn-sm role-select" data-user="${u.id}" ${u.id===currentUser().id?'disabled':''}><option value="student" ${u.role==='student'?'selected':''}>Student</option><option value="admin" ${u.role==='admin'?'selected':''}>Admin</option></select></td><td><label class="switch"><input type="checkbox" class="approve-switch" data-user="${u.id}" ${u.approved?'checked':''} ${u.id===currentUser().id?'disabled':''}><span class="slider"></span></label></td><td>${fmtDate(u.created_at)}</td></tr>`).join('')}</tbody></table></div>`;document.querySelectorAll('.approve-switch').forEach(x=>x.onchange=()=>updateUser(x.dataset.user,{approved:x.checked}));document.querySelectorAll('.role-select').forEach(x=>x.onchange=()=>updateUser(x.dataset.user,{role:x.value}));
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function updateUser(id,patch){const {error}=await supabase.from('profiles').update(patch).eq('id',id);if(error){toast(error.message,'error');renderAdminUsers();}else toast('Пайдаланушы жаңартылды','success');}

async function renderAdminContent(){
  if(!isAdmin())return navigate('dashboard');setLoading();try{const tables=[['lessons','Сабақтар','lesson_id','title_kk'],['grammar_questions','Grammar questions','question_id','question'],['vocabulary','Vocabulary','vocab_id','word_phrase'],['reading_texts','Reading texts','text_id','title'],['listening_scripts','Listening scripts','script_id','title']];const counts=await Promise.all(tables.map(t=>countTable(t[0])));document.getElementById('view').innerHTML=`${pageHead('Контент басқару','Published/Draft күйін өзгерту және материалдарды бақылау.')}<div class="grid grid-4">${tables.slice(0,4).map((t,i)=>statCard(ICONS.content,counts[i],t[1],'Database records')).join('')}</div><div class="tabs" style="margin-top:24px">${tables.map((t,i)=>`<button class="tab ${i===0?'active':''}" data-content-tab="${t[0]}">${t[1]}</button>`).join('')}</div><div id="admin-content-table"></div>`;
    const load=async table=>{const cfg=tables.find(t=>t[0]===table);document.getElementById('admin-content-table').innerHTML='<div class="skeleton"></div>';const rows=await selectAll(table,{order:cfg[2],cache:false});document.getElementById('admin-content-table').innerHTML=`<div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>Атауы/мәтін</th><th>Status</th></tr></thead><tbody>${rows.slice(0,200).map(r=>`<tr><td><b>${esc(r[cfg[2]])}</b></td><td>${esc(String(r[cfg[3]]||'').slice(0,120))}</td><td><select class="select btn-sm content-status" data-table="${table}" data-idcol="${cfg[2]}" data-id="${esc(r[cfg[2]])}"><option ${r.status==='Published'?'selected':''}>Published</option><option ${r.status==='Draft'?'selected':''}>Draft</option><option ${r.status==='Archived'?'selected':''}>Archived</option></select></td></tr>`).join('')}</tbody></table></div>`;document.querySelectorAll('.content-status').forEach(s=>s.onchange=()=>updateContentStatus(s));};document.querySelectorAll('[data-content-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-content-tab]').forEach(x=>x.classList.remove('active'));b.classList.add('active');load(b.dataset.contentTab);});load('lessons');
  }catch(e){document.getElementById('view').innerHTML=errorCard(e);}
}
async function updateContentStatus(el){const {error}=await supabase.from(el.dataset.table).update({status:el.value,updated_at:new Date().toISOString()}).eq(el.dataset.idcol,el.dataset.id);if(error)toast(error.message,'error');else{state.cache.clear();toast('Контент күйі жаңартылды','success');}}

async function renderSettings(){
  document.getElementById('view').innerHTML=`${pageHead('Баптаулар','Профиль, интерфейс және деректер экспорты.')}
    <div class="grid grid-2"><div class="card"><h2>Жеке профиль</h2><div class="form-group"><label>Аты-жөні</label><input id="profile-name" class="input" value="${esc(state.profile.full_name)}"></div><div class="form-group"><label>Email</label><input class="input" value="${esc(state.profile.email)}" disabled></div><div class="form-group"><label>Рөл</label><input class="input" value="${isAdmin()?'Administrator':'Student'}" disabled></div><button id="save-profile" class="btn btn-primary">Сақтау</button></div>
    <div class="card"><h2>Интерфейс</h2><p class="muted">Ағымдағы режим: <b>${state.theme==='dark'?'Қараңғы':'Жарық'}</b></p><button id="settings-theme" class="btn btn-secondary">Түсті режимді ауыстыру</button><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h3>Прогресті экспорттау</h3><p class="muted">Attempts, progress және mistakes JSON файлына сақталады.</p><button id="export-progress" class="btn btn-secondary">JSON экспорт</button></div></div>
    <div class="card" style="margin-top:18px"><h2>Платформа туралы</h2><div class="grid grid-2"><div><p><b>${esc(CONFIG.APP_NAME)}</b></p><p class="muted">Магистратура ағылшын емтиханына арналған specification-aligned жеке дайындық жүйесі.</p></div><div><p><b>Автор және әкімші</b></p><p>${esc(CONFIG.AUTHOR)}</p><span class="chip chip-primary">Version ${esc(CONFIG.VERSION)}</span></div></div></div>`;
  document.getElementById('settings-theme').onclick=toggleTheme;document.getElementById('save-profile').onclick=async()=>{const name=document.getElementById('profile-name').value.trim();if(name.length<2)return toast('Аты-жөні тым қысқа','error');const {error}=await supabase.from('profiles').update({full_name:name}).eq('id',currentUser().id);if(error)toast(error.message,'error');else{state.profile.full_name=name;toast('Профиль сақталды','success');renderShell();navigate('settings',false);}};document.getElementById('export-progress').onclick=exportProgress;
}
async function exportProgress(){try{const [attempts,progress,mistakes]=await Promise.all(['attempts','progress','mistakes'].map(t=>selectAll(t,{filters:[['eq','user_id',currentUser().id]],cache:false})));const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),profile:{full_name:state.profile.full_name,email:state.profile.email},attempts,progress,mistakes},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='master-english-progress.json';a.click();URL.revokeObjectURL(a.href);}catch(e){toast(e.message,'error');}}

boot().catch(e=>{app.innerHTML=`<div class="setup-page"><div class="card"><h2>Қосылу қатесі</h2><div class="alert alert-danger">${esc(e.message)}</div></div></div>`;});

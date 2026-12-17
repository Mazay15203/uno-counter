'use strict';
const app=document.getElementById('app');
const colors=['#f6cb51','#74dcb2','#81b6ff','#ff8680','#c8a9ff','#ffad72'];
const KEY='uno-score-v1';
const GUIDE_KEY='uno-guide-seen-v1';
const fresh=()=>({version:1,started:false,count:4,players:['Игрок 1','Игрок 2','Игрок 3','Игрок 4','Игрок 5','Игрок 6'],mode:'classic',limit:500,rounds:[],draft:[],winner:-1,roster:[],archive:[],pendingArchives:[]});
let state=fresh(), editing=-1, toastTimer, localAvailable=false, syncStatus='saved',manageRoster=false;
const validSaved=s=>s?.version===1&&Array.isArray(s.players)&&s.players.length===6&&Array.isArray(s.rounds)&&Number.isInteger(s.count)&&s.count>=3&&s.count<=6;
const rosterKey=n=>String(n).trim().toLocaleLowerCase('ru').replace(/ё/g,'е');
const customName=n=>typeof n==='string'&&n.trim()&&!/^игрок\s+[1-6]$/i.test(n.trim());
function uniqueNames(names){const seen=new Set();return names.filter(customName).map(n=>n.trim().slice(0,24)).filter(n=>{const key=rosterKey(n);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,200);}
function rememberPlayers(){state.roster=uniqueNames([...state.roster,...state.players.slice(0,state.count)]);}
function mergeArchives(local,remote){
  const merged=new Map();
  for(const a of [...(local||[]),...(remote||[])])if(a&&typeof a.id==='string'&&Array.isArray(a.players)&&Array.isArray(a.rounds))merged.set(a.id,a);
  return [...merged.values()].sort((a,b)=>b.archivedAt-a.archivedAt);
}
const restore=s=>{state={...fresh(),...s};state.roster=uniqueNames(Array.isArray(s.roster)?s.roster:s.players);state.archive=mergeArchives(Array.isArray(s.archive)?s.archive:[],[]);state.pendingArchives=Array.isArray(s.pendingArchives)?s.pendingArchives.filter(id=>state.archive.some(a=>a.id===id)):[];editing=Number.isInteger(state.editing)&&state.editing>=0&&state.editing<state.rounds.length?state.editing:-1;};
try{const saved=JSON.parse(localStorage.getItem(KEY));if(validSaved(saved)){restore(saved);localAvailable=true;}}catch{}
const syncLabel=()=>syncStatus==='saved'?'Игра сохранена на телефоне':'Не удалось сохранить игру — сделайте резервную копию.';
const syncFooter=()=>'<div class="footer" role="status" id="sync-status">'+syncLabel()+'</div><div class="footer"><button class="quiet" data-action="backup">Резервная копия / перенос</button></div>';
function setSync(status){syncStatus=status;const el=document.getElementById('sync-status');if(el)el.textContent=syncLabel();}
function saveLocal(){try{state.pendingArchives=[];localStorage.setItem(KEY,JSON.stringify(state));localAvailable=true;setSync('saved');return true;}catch{localAvailable=false;setSync('failed');return false;}}
function initialize(){saveLocal();render();}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const people=()=>state.players.slice(0,state.count);
const safeName=i=>esc(people()[i]);
const dot=i=>'<span class="dot" style="background:'+colors[i]+'">'+esc((people()[i]||'?').trim().slice(0,1).toUpperCase()||i+1)+'</span>';
function persist(){state.editing=editing;state.savedAt=Math.max(Date.now(),(state.savedAt||0)+1);saveLocal();}
function notify(message){let t=document.getElementById('toast');t.textContent=message;t.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('visible'),2300)}
function totals(){return people().map((_,i)=>state.rounds.reduce((sum,r)=>sum+(r.points[i]||0),0))}
function league(){return totals().map((score,i)=>({i,score})).sort((a,b)=>state.mode==='classic'?b.score-a.score:a.score-b.score)}
function archiveCurrentGame(){
  if(!state.started||!state.rounds.length)return false;
  const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
  const record={id,archivedAt:Date.now(),players:people().slice(),mode:state.mode,limit:state.limit,rounds:JSON.parse(JSON.stringify(state.rounds))};
  state.archive=mergeArchives(state.archive,[record]);state.pendingArchives.push(id);return true;
}
function hasDraft(){return state.winner>=0||state.draft.some(v=>v!=null&&String(v).trim()!=='');}
function closeGame(startNew){
  const hasRounds=state.rounds.length>0;
  let prompt=startNew?'Начать новую игру?':'Обнулить счёт и оставить тех же игроков?';
  if(hasRounds)prompt+=' Текущая партия и все записанные раунды сохранятся в архиве.';
  if(hasDraft())prompt+=' Незаконченный раунд не будет записан.';
  if(!confirm(prompt))return;
  const saved=archiveCurrentGame();rememberPlayers();
  if(startNew)state.started=false;
  state.rounds=[];clearDraft();persist();render();window.scrollTo(0,0);
  notify(saved?(startNew?'Партия добавлена в архив':'Партия в архиве. Счёт сброшен.'):startNew?'Новая игра':'Счёт сброшен');
}
const dateLabel=stamp=>new Date(stamp).toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
function archiveLeague(record){
  const scores=record.players.map((name,i)=>({name,i,score:record.rounds.reduce((sum,r)=>sum+(r.points[i]||0),0)}));
  return scores.sort((a,b)=>record.mode==='classic'?b.score-a.score:a.score-b.score);
}
function archiveItem(record){
  const ranking=archiveLeague(record),leaders=ranking.filter(p=>p.score===ranking[0].score);
  const complete=record.limit>0&&ranking.some(p=>p.score>=record.limit);
  const meta=(record.mode==='classic'?'Классический счёт':'Штрафные очки')+' · '+record.rounds.length+' раундов';
  const pending=state.pendingArchives.includes(record.id)?'<span class="archive-pending" data-archive-pending="'+esc(record.id)+'">Ожидает синхронизации</span>':'';
  return '<details class="archive-item"><summary><div class="archive-summary"><span class="archive-date">'+esc(dateLabel(record.archivedAt))+'</span><span class="archive-leader">'+(complete?'🏆 '+(leaders.length>1?'Победители: ':''):(leaders.length>1?'Лидеры: ':'Лидер: '))+esc(leaders.map(p=>p.name).join(', '))+'</span><span class="small">'+esc(meta)+'</span>'+pending+'</div><span class="archive-score">'+ranking[0].score+'</span></summary><div class="archive-body"><h3>Итоговый счёт</h3>'+ranking.map(p=>'<div class="archive-player"><span>'+esc(p.name)+'</span><b>'+p.score+'</b></div>').join('')+'<h3>История раундов</h3>'+record.rounds.map((r,i)=>'<div class="archive-round"><b>Раунд '+(i+1)+'</b><div class="history-scores">'+record.players.map((name,j)=>'<span class="chip '+(r.winner===j?'win':'')+'">'+esc(name)+': <b>'+r.points[j]+'</b>'+(record.mode==='classic'&&r.raw[j]?' <span class="small">('+r.raw[j]+' на руках)</span>':'')+'</span>').join('')+'</div></div>').join('')+'</div></details>';
}
let archiveLimit=20;
const archiveDialog=document.getElementById('archive-dialog');
function renderArchive(){
  document.getElementById('archive-count').textContent=state.archive.length+'';
  document.getElementById('archive-list').innerHTML=state.archive.length?state.archive.slice(0,archiveLimit).map(archiveItem).join(''):'<p class="empty">Сохранённых партий пока нет. При новой игре текущая партия появится здесь.</p>';
  const more=document.getElementById('archive-more');more.hidden=state.archive.length<=archiveLimit;
}
function openArchive(){archiveLimit=20;renderArchive();archiveDialog.showModal();}
document.getElementById('archive-close').addEventListener('click',()=>archiveDialog.close());
document.getElementById('archive-more').addEventListener('click',()=>{archiveLimit+=20;renderArchive();});
function header(){return '<header><div class="brand"><div class="mark" aria-hidden="true"><span></span></div><div><h1>UNO — счёт игры</h1><p class="sub">'+(state.started?state.count+(state.count<=4?' игрока · ':' игроков · ')+(state.mode==='classic'?'Классический счёт':'Штрафные очки'):'Удобный счёт для вашей компании')+'</p></div></div>'+(state.started?'<div class="header-actions"><button class="quiet" data-action="new">Новая игра</button><button class="quiet danger" data-action="reset">Сбросить счёт</button></div>':'')+'</header><div class="top-nav"><button class="secondary archive-nav" data-action="archive"><span>Архив игр</span><span class="archive-nav-count">'+state.archive.length+'</span></button><button class="secondary guide-nav" data-action="guide" aria-label="Как пользоваться"><span aria-hidden="true">?</span> Помощь</button></div>'}
function rosterPanel(){
  if(!state.roster.length)return '<p class="small roster-hint">Имена будут сохранены после начала игры.</p>';
  const selected=new Set(people().filter(customName).map(rosterKey));
  const body=manageRoster?'<div class="roster-manage">'+state.roster.map((n,i)=>'<div class="roster-row"><b>'+esc(n)+'</b><button class="secondary" data-rename-player="'+i+'">Изменить</button><button class="quiet danger" data-delete-player="'+i+'">Удалить</button></div>').join('')+'<p class="small">Сохранённые игры не изменятся.</p></div>':'<div class="roster-list">'+state.roster.map((n,i)=>{const active=selected.has(rosterKey(n));return '<button type="button" class="roster-chip '+(active?'active':'')+'" data-roster="'+i+'" aria-pressed="'+active+'">'+(active?'✓ ':'+ ')+esc(n)+'</button>';}).join('')+'</div><p class="small">Нажмите на имя, чтобы выбрать или убрать игрока.</p>';
  return '<div class="roster-section"><div class="section-head roster-head"><h2>Сохранённые игроки</h2><button class="secondary" data-action="manage-roster">'+(manageRoster?'Готово':'Управлять')+'</button></div>'+body+'</div>';
}
function deleteSavedPlayer(i){
 const name=state.roster[i];if(!name||!confirm('Удалить «'+name+'» из списка? Сохранённые игры не изменятся.'))return;
 const key=rosterKey(name);state.roster=state.roster.filter(n=>rosterKey(n)!==key);
 if(!state.started)state.players=state.players.map((n,j)=>rosterKey(n)===key?'Игрок '+(j+1):n);
 persist();setup();notify('Игрок удалён из списка');
}
function renameSavedPlayer(i){
 const name=state.roster[i];if(!name)return;
 const input=prompt('Исправить имя игрока',name);if(input===null)return;
 const next=input.trim().slice(0,24);if(!customName(next)){notify('Введите имя игрока.');return;}
 const key=rosterKey(name),newKey=rosterKey(next);if(next===name)return;
 const duplicate=state.roster.some((n,j)=>j!==i&&rosterKey(n)===newKey);
 if(duplicate&&!confirm('Такое имя уже есть. Объединить записи?'))return;
 state.roster=uniqueNames(state.roster.map((n,j)=>j===i?next:n));
 const already=state.players.some(n=>rosterKey(n)===newKey&&rosterKey(n)!==key);
 if(!state.started)state.players=state.players.map((n,j)=>rosterKey(n)===key?(already?'Игрок '+(j+1):next):n);
 persist();setup();notify('Имя исправлено');
}
function refreshRosterSelection(){
  const selected=new Set(people().filter(customName).map(rosterKey));
  for(const button of app.querySelectorAll('[data-roster]')){
    const name=state.roster[Number(button.dataset.roster)],active=selected.has(rosterKey(name));
    button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));button.textContent=(active?'✓ ':'+ ')+name;
  }
  const count=app.querySelector('.roster-head .small');if(count)count.textContent=selected.size+' / '+state.count;
}
function toggleRoster(i){
  const n=state.roster[i];if(!n)return;
  const slots=people(),at=slots.findIndex(x=>rosterKey(x)===rosterKey(n));
  if(at>=0)state.players[at]='';
  else{const free=slots.findIndex(x=>!customName(x));if(free<0){notify('Уберите одного игрока, чтобы выбрать другого.');return;}state.players[free]=n;}
  persist();setup();
}
function setup(){app.innerHTML=header()+'<section class="panel"><h2 class="setup-title">Начнём игру</h2><p class="small">Выберите число игроков, затем имена из списка или введите новые.</p><div class="seg">'+[3,4,5,6].map(n=>'<button data-count="'+n+'" aria-pressed="'+(state.count===n)+'" class="'+(state.count===n?'active':'')+'">'+n+'</button>').join('')+'</div>'+rosterPanel()+'<div class="names">'+people().map((n,i)=>'<label class="name-row">'+dot(i)+'<input aria-label="Имя игрока '+(i+1)+'" maxlength="24" data-name="'+i+'" value="'+esc(n)+'" placeholder="Игрок '+(i+1)+'"></label>').join('')+'</div></section><section class="panel"><h2>Как считаем?</h2><label class="mode"><input type="radio" name="mode" value="classic" '+(state.mode==='classic'?'checked':'')+'><div><b>Классический UNO</b><span>Победитель раунда получает сумму очков карт остальных. Больше очков — лучше.</span></div></label><label class="mode"><input type="radio" name="mode" value="penalty" '+(state.mode==='penalty'?'checked':'')+'><div><b>Штрафные очки</b><span>Каждому записываются его оставшиеся карты. Меньше очков — лучше.</span></div></label><label class="target"><span class="small">'+(state.mode==='classic'?'Цель игры (0 — без лимита)':'Порог окончания (0 — без лимита)')+'</span><input class="limit-input" type="number" min="0" max="99999" inputmode="numeric" id="limit" value="'+state.limit+'"></label></section><button class="primary" data-action="start">Начать игру</button>'+syncFooter();}
function leaderText(l){if(!state.rounds.length)return 'Все начинают с нуля';const same=l.filter(x=>x.score===l[0].score);return same.map(x=>people()[x.i]).join(', ')}
function game(){const l=league(), t=totals(), finished=state.limit>0&&t.some(x=>x>=state.limit), roundNumber=editing>=0?editing+1:state.rounds.length+1;
app.innerHTML=header()+(finished?'<div class="banner">🏆 '+esc(leaderText(l))+' — '+(l.filter(x=>x.score===l[0].score).length>1?'первые места':'лидер игры')+'! Достигнут порог '+state.limit+' очков.</div>':'')+'<section class="panel"><div class="section-head"><h2>Общий счёт</h2><span class="small">Раундов: '+state.rounds.length+'</span></div><div class="leader"><div aria-hidden="true" style="font-size:25px">🏆</div><div style="min-width:0"><small>'+(!state.rounds.length?'Старт игры':(l.filter(x=>x.score===l[0].score).length>1?'Лидеры':'Лидер'))+'</small><div class="lead-name">'+esc(leaderText(l))+'</div></div><div class="big">'+l[0].score+'<span>очков</span></div></div>'+l.map((p,j)=>'<div class="player">'+dot(p.i)+'<div><div class="player-name">'+safeName(p.i)+'</div><div class="pos">'+(l.findIndex(x=>x.score===p.score)+1)+' место</div></div><div class="points">'+p.score+'</div></div>').join('')+'</section><section class="panel scrolltop" id="round"><div class="section-head"><h2>'+(editing>=0?'Изменить раунд ':'Раунд ')+roundNumber+'</h2>'+(editing>=0?'<button class="quiet" data-action="cancel">Отмена</button>':'')+'</div><p class="small">'+(state.mode==='classic'?'Выберите победителя и введите очки карт остальных игроков.':'Введите очки оставшихся карт каждого игрока. Пустое поле = 0.')+'</p><button class="secondary voice-all" data-action="voice"><span aria-hidden="true">🎙</span> Ввести очки голосом</button><div id="rows">'+people().map((_,i)=>scoreRow(i)).join('')+'</div><div class="round-total"><span>'+(state.mode==='classic'?'Победитель получит':'Сумма за раунд')+'</span><b id="round-total">0</b></div><div class="error" id="error" role="alert"></div><button class="primary" data-action="save">'+(editing>=0?'Сохранить изменения':'Записать раунд')+'</button><div class="actions"><button class="quiet" data-action="clear">Очистить ввод</button><button class="quiet" data-action="undo" '+(!state.rounds.length||editing>=0?'disabled':'')+'>Отменить последний</button></div><p class="help">Карты с цифрами — по номиналу. Пропуск хода, разворот и +2 — 20 очков; выбор цвета и +4 — 50.</p></section><section class="panel"><div class="section-head"><h2>История раундов</h2><span class="small">'+state.rounds.length+'</span></div><div class="history">'+(state.rounds.length?state.rounds.map((r,i)=>({r,i})).reverse().map(({r,i})=>historyItem(r,i)).join(''):'<p class="empty">Пока нет записанных раундов</p>')+'</div></section>'+syncFooter();
updateRoundTotal();}
function scoreRow(i){const classic=state.mode==='classic',w=classic&&state.winner===i;return '<div class="score-row '+(w?'is-winner':'')+'">'+dot(i)+'<div><div class="player-name">'+safeName(i)+'</div>'+(classic?'<button class="win-btn '+(w?'selected':'')+'" data-win="'+i+'" aria-pressed="'+w+'">'+(w?'✓ Победитель':'Победил')+'</button>':'')+(!w?'<div class="quick"><button data-add="'+i+'" data-value="20">+20</button><button data-add="'+i+'" data-value="50">+50</button></div>':'')+'</div><div class="score-entry"><input class="score-input" type="number" inputmode="numeric" min="0" max="99999" step="1" aria-label="Очки: '+safeName(i)+'" data-score="'+i+'" value="'+(w?'0':esc(state.draft[i]??''))+'" placeholder="0" '+(w?'disabled':'')+'>'+(!w?'<button class="mic-small" data-mic="'+i+'" aria-label="Ввести очки голосом: '+safeName(i)+'">🎙</button>':'')+'</div></div>'}
function historyItem(r,i){return '<article class="history-item"><div class="history-title"><b>Раунд '+(i+1)+'</b><button class="quiet" data-edit="'+i+'">Изменить</button></div><div class="history-scores">'+people().map((_,j)=>'<span class="chip '+(r.winner===j?'win':'')+'">'+safeName(j)+': <b>'+r.points[j]+'</b></span>').join('')+'</div></article>'}
function updateRoundTotal(){const el=document.getElementById('round-total');if(!el)return;let sum=people().reduce((s,_,i)=>s+((state.mode==='classic'&&state.winner===i)?0:(Number(state.draft[i])||0)),0);el.textContent=state.mode==='classic'&&state.winner>=0?people()[state.winner]+': '+sum:sum;}
function render(){state.started?game():setup()}
function clearDraft(){state.draft=Array(state.count).fill('');state.winner=-1;editing=-1}
function error(msg){let el=document.getElementById('error');el.textContent=msg;el.classList.add('visible')}
app.addEventListener('input',e=>{const el=e.target;if(el.matches('[data-name]')){state.players[Number(el.dataset.name)]=el.value;refreshRosterSelection();persist()}else if(el.matches('[data-score]')){state.draft[Number(el.dataset.score)]=el.value;persist();updateRoundTotal();document.getElementById('error')?.classList.remove('visible')}else if(el.id==='limit'){state.limit=el.value===''?0:Math.min(99999,Math.max(0,Math.floor(Number(el.value)||0)));persist()}});
app.addEventListener('change',e=>{if(e.target.name==='mode'){state.mode=e.target.value;persist();setup()}});
app.addEventListener('focusin',e=>{if(e.target.matches('[data-score]'))e.target.select()});
app.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;const d=b.dataset;
if(d.count){state.count=Number(d.count);persist();setup();return}
if(d.roster!==undefined){toggleRoster(Number(d.roster));return}
if(d.renamePlayer!==undefined){renameSavedPlayer(Number(d.renamePlayer));return}
if(d.deletePlayer!==undefined){deleteSavedPlayer(Number(d.deletePlayer));return}
if(d.win!==undefined){const i=Number(d.win);state.winner=state.winner===i?-1:i;persist();game();return}
if(d.add!==undefined){const i=Number(d.add);state.draft[i]=String(Math.min(99999,(Number(state.draft[i])||0)+Number(d.value)));persist();const input=app.querySelector('[data-score="'+i+'"]');input.value=state.draft[i];updateRoundTotal();return}
if(d.mic!==undefined){openVoice(Number(d.mic));return}
if(d.edit!==undefined){const i=Number(d.edit);if(editing>=0&&!confirm('Отменить предыдущие изменения?'))return;editing=i;state.draft=state.rounds[i].raw.map(String);state.winner=state.rounds[i].winner;persist();game();document.getElementById('round').scrollIntoView({behavior:'smooth'});return}
switch(d.action){case'manage-roster':manageRoster=!manageRoster;setup();break;
case'guide':openGuide();break;
case'backup':openBackup();break;
case'voice':openVoice(-1);break;
case'archive':openArchive();break;
case'reset':closeGame(false);break;
case'start':state.players=state.players.map((n,i)=>n.trim()||'Игрок '+(i+1));if(new Set(people().map(rosterKey)).size!==state.count){notify('У каждого игрока должно быть своё имя.');return;}rememberPlayers();state.started=true;state.rounds=[];clearDraft();persist();render();window.scrollTo(0,0);break;
case'save':{if(state.mode==='classic'&&state.winner<0){error('Сначала выберите победителя раунда.');return}const raw=people().map((_,i)=>state.mode==='classic'&&i===state.winner?0:Number(state.draft[i]||0));if(raw.some(n=>!Number.isInteger(n)||n<0||n>99999)){error('Введите целые очки от 0 до 99 999.');return}const winner=state.mode==='classic'?state.winner:-1,points=state.mode==='classic'?raw.map((_,i)=>i===winner?raw.reduce((a,b)=>a+b,0):0):raw.slice();const r={raw,points,winner};if(editing>=0)state.rounds[editing]=r;else state.rounds.push(r);clearDraft();persist();game();window.scrollTo({top:0,behavior:'smooth'});notify('Раунд записан');break}
case'clear':state.draft=Array(state.count).fill('');state.winner=-1;persist();game();break;
case'cancel':clearDraft();persist();game();break;
case'undo':if(state.rounds.length&&confirm('Удалить последний раунд?')){state.rounds.pop();clearDraft();persist();game();notify('Последний раунд удалён')}break;
case'new':closeGame(true);break;
}}
);
const normalizeSpeech=s=>String(s).toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9\s-]/gi,' ').replace(/-/g,' ').replace(/\s+/g,' ').trim();
const numberWords={ноль:0,нуль:0,один:1,одна:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19,двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90,сто:100,двести:200,триста:300,четыреста:400,пятьсот:500,шестьсот:600,семьсот:700,восемьсот:800,девятьсот:900};
const filler=new Set(['у','мне','ему','ей','очко','очка','очков','балл','балла','баллов','набрал','набрала','получил','получила','осталось','осталось','карт','да','и','плюс','для','по','счет','очки','будет','это','всего','минус']);
function parseNumber(text){
  if(/[-−]\s*\d|(?:^|\s)минус(?:\s|$)/i.test(text))return null;
  let tokens=normalizeSpeech(text).split(' ').filter(x=>x&&!filler.has(x));
  if(!tokens.length)return null;
  if(tokens.length===1&&/^\d+$/.test(tokens[0])){let n=Number(tokens[0]);return n<=99999?n:null;}
  let total=0,group=0,prev=1000,thousand=false;
  for(const word of tokens){
    if(['тысяча','тысячи','тысяч'].includes(word)){if(thousand||group>99)return null;total+=(group||1)*1000;group=0;prev=1000;thousand=true;continue;}
    const v=numberWords[word];if(v===undefined)return null;
    if(v===0){if(tokens.length!==1)return null;return 0;}
    const rank=v>=100?100:v>=20?20:v>=10?10:1;
    if(rank>=prev||(prev===10&&rank===1))return null;
    group+=v;prev=rank;
  }
  return total+group<=99999?total+group:null;
}
// JS word boundaries are ASCII-only: match Russian commands with spaces instead.
const winnerPattern=/(?:^| )(?:победил|победила|победитель|выиграл|выиграла)(?= |$)/u;
function parseVoice(text,target=-1){
  if(!text.trim())return {error:'Скажите или введите очки.'};
  if(/[-−]\s*\d|(?:^|\s)минус(?:\s|$)/i.test(text))return {error:'Очки должны быть неотрицательными.'};
  if(target>=0){
    const number=parseNumber(text);
    return number===null?{error:'Не удалось распознать число. Например: «тридцать пять».'}:{scores:[[target,number]],winner:-1};
  }
  const normalized=normalizeSpeech(text);
  const names=people().map((n,i)=>({name:normalizeSpeech(n),i})).filter(x=>x.name);
  if(new Set(names.map(x=>x.name)).size!==names.length)return {error:'Имена совпадают. Вводите очки отдельно для каждого игрока.'};
  const escaped=names.sort((a,b)=>b.name.length-a.name.length).map(x=>x.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  if(!escaped.length)return {error:'Укажите имена игроков.'};
  const pattern=new RegExp('(?:^| )('+escaped.join('|')+')(?= |$)','gu');
  const matches=[...normalized.matchAll(pattern)];
  if(!matches.length)return {error:'Не нашёл имён игроков. Назовите имя и количество очков.'};
  const scores=[],seen=new Set();let winner=-1;
  for(let j=0;j<matches.length;j++){
    const m=matches[j],i=names.find(x=>x.name===m[1]).i;
    if(seen.has(i))return {error:'Имя повторяется. Назовите каждого игрока один раз.'};seen.add(i);
    const head=j===0?normalized.slice(0,m.index).trim():'';
    let part=normalized.slice(m.index+m[0].length,matches[j+1]?.index??normalized.length).trim();
    const won=winnerPattern.test(part)||(j===0&&winnerPattern.test(head));
    if(won){if(state.mode!=='classic')return {error:'В режиме штрафных очков просто назовите 0 для победителя.'};if(winner>=0)return {error:'Победитель должен быть один.'};winner=i;part=part.replace(winnerPattern,' ').trim();if(!part||parseNumber(part)===0)continue;return {error:'Победителю не нужно вводить очки оставшихся карт.'};}
    const number=parseNumber(part);
    if(number===null)return {error:'Не распознаны очки: '+people()[i]+'. Исправьте текст или вводите отдельно.'};
    scores.push([i,number]);
  }
  return {scores,winner};
}
let nativeVoicePending=false;
let voiceTarget=-1,recognition=null,voiceGeneration=0,voiceWanted=false,voiceRestartTimer,voiceStopTimer,voiceStopAction=null,voiceFastEnds=0;
const voiceDialog=document.getElementById('voice-dialog');
const voiceInput=document.getElementById('voice-text');
const voiceHint=document.getElementById('voice-hint');
const voiceStatus=document.getElementById('voice-status');
const voiceListen=document.getElementById('voice-listen');
const voiceApply=document.getElementById('voice-apply');
const joinSpeech=(a,b)=>[a.trim(),b.trim()].filter(Boolean).join(' ');
function idleVoice(message){
  voiceListen.textContent=voiceInput.value.trim()?'🎙 Продолжить':'🎙 Говорить';
  voiceListen.disabled=false;voiceApply.disabled=false;
  if(message!==undefined)voiceStatus.textContent=message;
}
function stopVoice(){
  nativeVoicePending=false;
  voiceWanted=false;voiceGeneration++;voiceStopAction=null;clearTimeout(voiceRestartTimer);clearTimeout(voiceStopTimer);
  const active=recognition;recognition=null;if(active){try{active.abort();}catch{}}
  idleVoice();
}
function finishVoice(apply=false){
  voiceWanted=false;clearTimeout(voiceRestartTimer);
  const done=()=>{idleVoice('Проверьте текст. Можно продолжить диктовку.');if(apply)applyVoice();};
  if(!recognition){done();return;}
  if(voiceStopAction)return;
  voiceStopAction=done;
  voiceListen.disabled=true;voiceApply.disabled=true;voiceStatus.textContent='Завершаю распознавание…';
  // Graceful stop allows the browser to deliver the last words before saving.
  const active=recognition;
  voiceStopTimer=setTimeout(()=>{if(recognition===active){stopVoice();done();}},1800);
  try{active.stop();}catch{stopVoice();done();}
}
function openVoice(i){
  stopVoice();voiceTarget=i;voiceInput.value='';voiceStatus.textContent='';idleVoice();
  document.getElementById('voice-title').textContent=i>=0?'Очки: '+people()[i]:'Очки голосом';
  voiceHint.textContent=i>=0?'Например: «тридцать пять».':people().map((n,j)=>n+(j===0&&state.mode==='classic'?' победил':' '+(20+j*10))).join(', ')+'.';
  voiceDialog.showModal();
  startVoice();
}
function startVoice(){
  if(voiceWanted||recognition){finishVoice();return;}
  if(window.UnoNative?.recognizeSpeech){
    if(nativeVoicePending)return;
    nativeVoicePending=true;const id=++voiceGeneration;
    voiceListen.disabled=true;voiceStatus.textContent='Слушаю…';
    try{window.UnoNative.recognizeSpeech(id);}catch{nativeVoicePending=false;idleVoice('Используйте микрофон клавиатуры.');}
    return;
  }
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech){idleVoice('Браузер не поддерживает распознавание. Нажмите на поле и используйте микрофон клавиатуры или откройте сайт в Chrome.');return;}
  voiceWanted=true;voiceFastEnds=0;listenSession( Speech );
}
function listenSession(Speech){
  if(!voiceWanted||!voiceDialog.open)return;
  const generation=++voiceGeneration;
  const base=voiceInput.value.trim();
  const started=Date.now();let hadSpeech=false,problem='';
  try{
    const r=new Speech();recognition=r;r.lang='ru-RU';r.continuous=true;r.interimResults=true;r.maxAlternatives=1;
    voiceListen.textContent='■ Готово';voiceListen.disabled=false;voiceStatus.textContent='Включаю микрофон…';
    r.onstart=()=>{if(generation===voiceGeneration&&!voiceStopAction)voiceStatus.textContent='Слушаю… Делайте паузы и говорите дальше.';};
    r.onresult=e=>{
      if(generation!==voiceGeneration)return;
      // The result list includes older finalized segments and the current interim segment.
      // Rebuild this session from the whole list instead of appending the same words twice.
      const parts=[];
      for(let j=0;j<e.results.length;j++){const t=e.results[j][0]?.transcript?.trim();if(t)parts.push(t);}
      if(parts.length){hadSpeech=true;voiceFastEnds=0;voiceInput.value=joinSpeech(base,parts.join(' '));}
      if(!voiceStopAction)voiceStatus.textContent='Слушаю… Нажмите «Готово», когда закончите.';
    };
    r.onerror=e=>{
      if(generation!==voiceGeneration)return;
      problem=e.error;
      if(voiceStopAction)return;
      if(['not-allowed','service-not-allowed','audio-capture','language-not-supported','bad-grammar','aborted'].includes(problem)){
        voiceWanted=false;
        idleVoice(problem==='not-allowed'||problem==='service-not-allowed'?'Разрешите доступ к микрофону или используйте микрофон клавиатуры.':'Микрофон недоступен. Можно продолжить с клавиатуры.');
      }else if(problem==='network')voiceStatus.textContent='Переподключаю распознавание…';
      else voiceStatus.textContent='Пауза. Продолжаю слушать…';
    };
    r.onend=()=>{
      if(generation!==voiceGeneration)return;
      recognition=null;clearTimeout(voiceStopTimer);
      if(voiceStopAction){const done=voiceStopAction;voiceStopAction=null;done();return;}
      if(!voiceWanted){if(!problem)idleVoice('Запись завершена. Проверьте текст.');return;}
      // Android may end the session despite continuous mode. Keep the last displayed
      // (even interim) phrase and automatically begin a new session.
      if(problem==='network'||(!hadSpeech&&Date.now()-started<1800))voiceFastEnds++;
      else if(hadSpeech)voiceFastEnds=0;
      if(voiceFastEnds>=4){voiceWanted=false;idleVoice('Браузер остановил микрофон. Текст сохранён — нажмите «Продолжить».');return;}
      voiceStatus.textContent='Пауза. Продолжаю слушать…';
      voiceRestartTimer=setTimeout(()=>listenSession(Speech),problem==='network'?900:260);
    };
    r.start();
  }catch{stopVoice();idleVoice('Не удалось включить микрофон. Можно продолжить с клавиатуры.');}
}
window.onNativeSpeech=(id,text,message)=>{
 if(id!==voiceGeneration||!nativeVoicePending||!voiceDialog.open)return;
 nativeVoicePending=false;
 if(text)voiceInput.value=joinSpeech(voiceInput.value,text);
 idleVoice(message||'Проверьте текст или продолжите диктовку.');
};
voiceListen.addEventListener('click',startVoice);
voiceInput.addEventListener('input',()=>{if(voiceWanted||recognition){stopVoice();idleVoice('Текст изменён. Нажмите «Продолжить», чтобы диктовать дальше.');}});
document.getElementById('voice-cancel').addEventListener('click',()=>{stopVoice();voiceDialog.close();});
voiceDialog.addEventListener('close',stopVoice);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&voiceDialog.open&&voiceWanted)finishVoice();});
voiceApply.addEventListener('click',()=>{if(voiceWanted||recognition)finishVoice(true);else applyVoice();});
function applyVoice(){
  stopVoice();
  const result=parseVoice(voiceInput.value,voiceTarget);
  if(result.error){voiceStatus.textContent=result.error;return;}
  const effectiveWinner=result.winner>=0?result.winner:state.winner;
  if(state.mode==='classic'&&result.scores.some(([i,n])=>i===effectiveWinner&&n!==0)){voiceStatus.textContent='У победителя не может быть оставшихся очков. Проверьте ввод.';return;}
  if(result.winner>=0){state.winner=result.winner;state.draft[result.winner]='0';}
  for(const [i,n] of result.scores)state.draft[i]=String(n);
  persist();voiceDialog.close();game();notify('Очки внесены. Проверьте и запишите раунд.');
}
const backupDialog=document.getElementById('backup-dialog');
const backupInput=document.getElementById('backup-text');
const backupStatus=document.getElementById('backup-status');
function openBackup(){backupInput.value=JSON.stringify({...state,pendingArchives:[],editing});backupStatus.textContent='';backupDialog.showModal();}
function validateBackup(x){
 const isPoints=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(v=>Number.isSafeInteger(v)&&v>=0&&v<=600000);
 const isRounds=(a,n)=>Array.isArray(a)&&a.length<=10000&&a.every(r=>r&&isPoints(r.raw,n)&&isPoints(r.points,n)&&Number.isInteger(r.winner)&&r.winner>=-1&&r.winner<n);
 const validMode=m=>['classic','penalty'].includes(m);
 const validNames=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(v=>typeof v==='string'&&v.length<=24);
 const limit=n=>Number.isInteger(n)&&n>=0&&n<=99999;
 return x&&validSaved(x)&&validNames(x.players,6)&&typeof x.started==='boolean'&&validMode(x.mode)&&limit(x.limit)&&
 isRounds(x.rounds,x.count)&&Array.isArray(x.draft)&&x.draft.length<=6&&x.draft.every(v=>v==null||typeof v==='string'&&v.length<=12)&&
 Number.isInteger(x.winner)&&x.winner>=-1&&x.winner<x.count&&Array.isArray(x.roster)&&x.roster.length<=200&&x.roster.every(v=>typeof v==='string'&&v.length<=24)&&
 Array.isArray(x.archive)&&x.archive.length<=10000&&x.archive.every(a=>a&&typeof a.id==='string'&&Number.isFinite(a.archivedAt)&&a.players?.length>=3&&a.players.length<=6&&validNames(a.players,a.players.length)&&validMode(a.mode)&&limit(a.limit)&&isRounds(a.rounds,a.players.length)&&a.rounds.length>0);
}
function importBackup(text){
 if(typeof text!=='string'||text.length>4000000)throw Error('Копия слишком большая.');
 const parsed=JSON.parse(text),x=parsed.state?{...parsed.state,archive:parsed.archives||[]}:parsed;
 if(!validateBackup(x))throw Error('Неверный формат резервной копии.');
 if(!confirm('Заменить текущую игру и архив содержимым резервной копии?'))return false;
 restore(x);state.pendingArchives=[];persist();render();return true;
}
document.getElementById('backup-close').addEventListener('click',()=>backupDialog.close());
document.getElementById('backup-copy').addEventListener('click',async()=>{
 const data=JSON.stringify({...state,pendingArchives:[],editing});backupInput.value=data;
 try{if(window.UnoNative?.copyBackup)window.UnoNative.copyBackup(data);else await navigator.clipboard.writeText(data);backupStatus.textContent='Копия скопирована. Сохраните её в надёжном месте.';}catch{backupInput.select();backupStatus.textContent='Выделите и скопируйте текст вручную.';}
});
document.getElementById('backup-restore').addEventListener('click',()=>{try{if(importBackup(backupInput.value)){backupDialog.close();notify('Резервная копия восстановлена.');}}catch(e){backupStatus.textContent=e.message;}}); 
const guideDialog=document.getElementById('guide-dialog');
function openGuide(){if(!guideDialog.open)guideDialog.showModal();}
function showGuideOnce(){try{if(localStorage.getItem(GUIDE_KEY)==='1')return;}catch{}openGuide();}
function dismissGuide(){guideDialog.close();}
document.getElementById('guide-close').addEventListener('click',dismissGuide);
document.getElementById('guide-done').addEventListener('click',dismissGuide);
guideDialog.addEventListener('close',()=>{try{localStorage.setItem(GUIDE_KEY,'1');}catch{}});
initialize();
showGuideOnce();

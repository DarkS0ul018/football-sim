// ===== ОБЩИЕ ФУНКЦИИ ИНТЕРФЕЙСА =====

const $ = id => document.getElementById(id);

const screens = {
    home: $('screen-home'),
    quick: $('screen-quick'),
    setup: $('screen-setup'),
    teamSelect: $('screen-team-select'),
    picker: $('screen-picker'),
    teamsList: $('screen-teams-list'),
    dashboard: $('screen-dashboard'),
    tactics: $('screen-tactics'),
    editor: $('screen-editor'),
    transfers: $('screen-transfers'),
    match: $('screen-match'),
    series: $('screen-series'),
    results: $('screen-results')
};

// Не задерживаем переходы таймерами. Прерывание анимации сразу
// оставляет новый экран доступным, в том числе при двойном нажатии.
const screenAnimations=new WeakMap();
function animateSection(element,celebrate=false) {
    if(!element?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    screenAnimations.get(element)?.cancel();
    const motion=element.animate([
        {opacity:.55,transform:celebrate?'translateY(14px) scale(.98)':'translateY(9px)'},
        {opacity:1,transform:'none'}
    ],{duration:celebrate?420:235,easing:'cubic-bezier(.2,.8,.25,1)'});
    screenAnimations.set(element,motion);
}

function showScreen(name) {
    if (name !== 'match' && screens.match.classList.contains('active')) leaveMatchScreen();
    Object.values(screens).forEach(s => s && s.classList.remove('active'));
    if (screens[name]) screens[name].classList.add('active');
    if(name!=='match') animateSection(screens[name]);
    if(name==='results') animateSection(screens.results.querySelector('.champion-box-v2'),true);
    // Лига чемпионов — своё «звёздное» оформление на экранах турнира
    const tournamentScreen = !['home', 'quick', 'setup', 'editor', 'series', 'picker'].includes(name);
    const cupTheme = tournamentScreen && typeof state !== 'undefined' && state.settings && state.settings.ucl
        ? (EURO_CUPS[state.settings.euroCup || 'ucl'] || EURO_CUPS.ucl).theme : null;
    ['theme-ucl', 'theme-uel', 'theme-uecl'].forEach(c => document.body.classList.toggle(c, c === cupTheme));
    if (typeof applyPrefs === 'function') applyPrefs();
    if (typeof renderMobileNav === 'function') renderMobileNav();
    window.scrollTo(0, 0);
    if (name === 'home') window.dispatchEvent(new Event('football-home'));
}

// Модальное окно в верхнем слое работает и поверх кабинета тренера,
// и в полноэкранном матче. Закрытие через кнопку «Назад» тоже завершает ожидание.
function gameDialog(kind,markup) {
    const el=document.createElement('dialog');
    el.className='game-panel '+kind;
    el.innerHTML=markup;
    el.addEventListener('keydown',e=>e.stopPropagation());
    el.addEventListener('click',e=>{
        if(e.target!==el||kind==='game-wait')return;
        const r=el.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)el.close();
    });
    el.addEventListener('close',()=>el.remove(),{once:true});
    (document.fullscreenElement||document.body).append(el);
    return el;
}

function askConfirm(text,{ok='Да',cancel='Отмена',danger=false}={}) {
    if(document.querySelector('dialog.game-confirm[open]'))return Promise.resolve(false);
    return new Promise(resolve=>{
        const el=gameDialog('game-confirm','<p id="confirm-question"></p><div class="confirm-actions"><button type="button" class="btn-secondary" data-r="0"></button><button type="button" data-r="1"></button></div>');
        el.setAttribute('aria-labelledby','confirm-question');
        el.querySelector('p').textContent=text;
        const [no,yes]=el.querySelectorAll('button');
        no.textContent=cancel;
        yes.textContent=ok;
        yes.className=danger?'btn-danger':'btn-primary';
        (danger?no:yes).autofocus=true;
        el.addEventListener('close',()=>resolve(el.returnValue==='1'),{once:true});
        no.onclick=()=>el.close('0');
        yes.onclick=()=>el.close('1');
        el.showModal();
    });
}

// Оставляем исходный select для форм, клавиатуры и обработчиков игры.
// Для длинных списков добавляем поиск и прокрутку к текущему выбору.
function chooseGameOption(select) {
    if(document.querySelector('dialog.game-choice[open]'))return;
    const source=[...select.options];
    const el=gameDialog('game-choice','<header><strong></strong><button type="button" aria-label="Закрыть">×</button></header><input type="search" placeholder="Поиск по списку" aria-label="Поиск по списку"><div class="choice-list"></div><p hidden>Совпадений нет</p>');
    const title=select.getAttribute('aria-label')||select.title||
        [...(select.labels?.[0]?.childNodes||[])].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join(' ').trim().slice(0,55)||'Выберите вариант';
    el.setAttribute('aria-label',title);
    el.querySelector('strong').textContent=title;
    el.querySelector('header button').onclick=()=>el.close();
    const search=el.querySelector('input'), list=el.querySelector('.choice-list');
    const fragment=document.createDocumentFragment(),rows=[];
    const fold=t=>t.toLocaleLowerCase('ru').replaceAll('ё','е');
    for(const o of source){
        const group=o.closest('optgroup');
        if(o.hidden||group?.hidden)continue;
        const b=document.createElement('button');
        b.type='button';
        b.disabled=o.disabled||!!group?.disabled;
        b.textContent=(group?group.label+' · ':'')+o.label;
        b.setAttribute('aria-pressed',String(o.selected));
        b.dataset.choice=o.index;
        fragment.append(b);
        rows.push({b,key:fold(b.textContent)});
    }
    list.append(fragment);
    search.hidden=rows.length<10;
    search.oninput=()=>{
        let count=0;
        const term=fold(search.value.trim());
        for(const {b,key} of rows){
            b.hidden=!key.includes(term);
            if(!b.hidden)count++;
        }
        el.querySelector('p').hidden=!!count;
        list.scrollTop=0;
    };
    list.onclick=e=>{
        const b=e.target.closest('button');
        if(!b||b.disabled)return;
        const o=source[Number(b.dataset.choice)];
        if(!select.isConnected||select.matches(':disabled')||!o||select.options[o.index]!==o)return el.close();
        const changed=!o.selected;
        el.close();
        if(!changed)return;
        select.selectedIndex=o.index;
        select.dispatchEvent(new Event('input',{bubbles:true}));
        select.dispatchEvent(new Event('change',{bubbles:true}));
    };
    el.addEventListener('keydown',e=>{
        if(e.key==='Enter'&&e.target===search){
            e.preventDefault();list.querySelector('button:not([hidden]):enabled')?.click();return;
        }
        if(!['ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();
        const choices=rows.filter(({b})=>!b.hidden&&!b.disabled);
        const i=choices.findIndex(({b})=>b===e.target);
        choices[(i<0?(e.key==='ArrowDown'?0:choices.length-1):(i+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length)]?.b.focus();
    });
    const current=list.querySelector('[aria-pressed=true]:enabled')||list.querySelector('button:enabled');
    if(current)current.autofocus=true;
    el.showModal();
    if(current)list.scrollTop=current.offsetTop-(list.clientHeight-current.offsetHeight)/2;
}

if(typeof HTMLDialogElement!=='undefined'&&HTMLDialogElement.prototype.showModal){
    const picker=e=>e.target instanceof HTMLSelectElement && e.target.size<=1 &&
        !e.target.multiple && !e.target.matches(':disabled') && e.target.options.length;
    document.addEventListener('mousedown',e=>{
        if(e.button===0&&picker(e)){e.preventDefault();e.target.focus({preventScroll:true});}
    },true);
    function open(e){
        if(!picker(e)||e.defaultPrevented)return;
        e.preventDefault();e.stopPropagation();
        chooseGameOption(e.target);
    }
    document.addEventListener('click',open,true);
    document.addEventListener('keydown',e=>{
        if(!e.repeat&&(e.key===' '||e.key==='Enter'||e.key==='F4'||e.altKey&&e.key==='ArrowDown'))open(e);
    },true);
}

// Игра рассчитывает один и тот же календарь в быстром и обычном режимах.
// Между пакетами возвращаем управление браузеру, чтобы он мог отрисовать кадр.
let gameTaskActive=false;
async function withGameProgress(title,work) {
    if(gameTaskActive)return;
    const dlg=gameDialog('game-wait','<strong></strong><progress></progress><span role="status"></span>');
    dlg.setAttribute('aria-label',title);
    dlg.querySelector('strong').textContent=title;
    const bar=dlg.querySelector('progress'),label=dlg.querySelector('span');
    dlg.oncancel=e=>e.preventDefault();
    gameTaskActive=true;
    const resume=()=>new Promise(resolve=>setTimeout(resolve,0));
    let last=0;
    async function update(text,current,total){
        if(performance.now()-last<12&&(!total||current!==total))return;
        if(total>0){bar.max=total;bar.value=current;}
        label.textContent=text;
        await resume();
        last=performance.now();
    }
    try{
        dlg.showModal();
        await update('Подготовка…',0,0);
        return await work(update);
    }finally{
        gameTaskActive=false;
        dlg.close();
    }
}

async function calculateGames(schedule,title) {
    return withGameProgress(title,async update=>{
        let count=0;
        for(let next=schedule.next();;next=schedule.next()){
            if(next.done)return next.value;
            const m=next.value;
            autoSimulateMatch(m);
            count++;
            await update('Матч '+count+' · '+m.team1.name+' — '+m.team2.name);
        }
    });
}

async function finishOnScreen(){
    if(gameTaskActive)return;
    const champion=await calculateGames(tournamentSchedule(),'Досчитываем турнир');
    if(champion)showResults(champion);
    else renderDashboard();
}

async function playOnScreen(filter){
    if(gameTaskActive)return;
    await calculateGames(remainingSchedule(filter),filter?'Результаты тура':'Результаты этапа');
    renderDashboard();
    animateSection($('content-area'));
    animateSection($('dashboard-matchday'));
}

// Короткое сообщение вместо alert()
function notify(text) {
    document.querySelector('.notify-toast')?.remove();
    const el = document.createElement('div');
    el.className = 'notify-toast';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('hide'), 2600);
    setTimeout(() => el.remove(), 3000);
}

function setText(id, text) {
    const el = $(id);
    if (el) el.innerText = text;
}

function setVisible(ids, visible, display = 'flex') {
    ids.forEach(id => { const el = $(id); if (el) el.style.display = visible ? display : 'none'; });
}

const USER_ROW_STYLE = 'background:rgba(233,69,96,0.2)';
const P2_ROW_STYLE = 'background:rgba(76,201,240,0.18)';
function userRowStyle(teamId) {
    const i = humanTeams().findIndex(t => t.id === teamId);
    if (i < 0) return '';
    return isDuo() && i === 1 ? P2_ROW_STYLE : USER_ROW_STYLE; // «Вдвоём»: у Игрока 2 свой цвет
}

// Эмблема + название (HTML — вставлять через innerHTML)
function teamLabel(team) {
    return `${crestHtml(team)} <span class="team-label-name">${team.name}</span>`;
}

function setHtml(id, html) {
    const el = $(id);
    if (el) el.innerHTML = html;
}

// ===== КОНФЕТТИ =====
const confettiCanvas = $('confetti-canvas');
const confettiCtx = confettiCanvas ? confettiCanvas.getContext('2d') : null;
let confettiParticles = [];
let confettiRunning = false;

function resizeConfetti() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
}
resizeConfetti();
window.addEventListener('resize', resizeConfetti);

function createConfetti(x, y) {
    const colors = window.confettiColors || ['#4cc9f0', '#4361ee', '#e94560', '#ffd700', '#00ff88'];
    for (let i = 0; i < 50; i++) {
        confettiParticles.push({
            x, y,
            vx: (Math.random() - 0.5) * 10,
            vy: (Math.random() - 0.5) * 10 - 5,
            color: colors[Math.floor(Math.random() * colors.length)],
            size: Math.random() * 8 + 4,
            life: 100
        });
    }
    // Анимация крутится только пока есть частицы
    if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(updateConfetti); }
}

function updateConfetti() {
    if (!confettiCtx) return;
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    confettiParticles.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.life--;
        confettiCtx.fillStyle = p.color;
        confettiCtx.beginPath();
        confettiCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        confettiCtx.fill();
    });
    confettiParticles = confettiParticles.filter(p => p.life > 0);
    if (confettiParticles.length) requestAnimationFrame(updateConfetti);
    else { confettiRunning = false; confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height); }
}

// ===== ТАБЛИЦА БОМБАРДИРОВ (общая для дашборда и результатов) =====
// Для средней оценки — только игроки, сыгравшие хотя бы половину матчей лидера по числу игр
function ratingQualifies(p) {
    const most = Math.max(1, ...Object.values(playerStats).map(x => x.rated || 0));
    return (p.rated || 0) >= Math.max(1, Math.ceil(most / 2));
}

const STAT_TYPES = {
    goals:   { header: 'Голы',     value: p => p.goals,             cell: p => p.goals },
    assists: { header: 'Передачи',  value: p => p.assists,           cell: p => p.assists },
    total:   { header: 'Гол + пас', value: p => p.goals + p.assists, cell: p => `${p.goals} + ${p.assists}` },
    rating:  { header: 'Оценка',    value: p => (ratingQualifies(p) ? avgRating(p) || 0 : 0),
               cell: p => `${avgRating(p).toFixed(2)}${p.motm ? ` <span class="st-motm" title="Лучший игрок матча">⭐${p.motm}</span>` : ''}` },
    cards:   { header: 'Карточки',  value: p => (p.yellowCards || 0) + (p.redCards || 0) * 3,
               cell: p => [p.yellowCards ? `🟨${p.yellowCards}` : '', p.redCards ? `🟥${p.redCards}` : ''].filter(Boolean).join(' ') }
};

// Возвращает true, если в таблице есть строки
// Списки игроков: первые 10, остальное — по кнопке «Развернуть» (и обратно «Свернуть»)
const LIST_TOP = 10;
const expandedLists = new Set();

function renderScorersTable(tbodyId, headerId, statType = 'goals') {
    const list = $(tbodyId);
    if (!list) return false;
    const type = STAT_TYPES[statType] || STAT_TYPES.goals;
    setText(headerId, type.header);

    const players = ['goals', 'assists', 'total'].includes(statType)
        ? allTimeLeaders({ players: playerStats }, statType, 50)
        : Object.values(playerStats).filter(p => type.value(p) > 0)
        .sort((a, b) => type.value(b) - type.value(a) || (b.goals + b.assists) - (a.goals + a.assists))
        .slice(0, 50);

    if (!players.length) {
        list.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:20px;">Нет данных</td></tr>';
        // таблица скрывается целиком, только если в турнире ещё нет ни одного гола
        return statType !== 'goals' && Object.values(playerStats).some(p => p.goals > 0);
    }
    const open = expandedLists.has(tbodyId);
    const rows = players.map((p, i) => {
        const team = getTeamById(p.teamId);
        const hidden = !open && i >= LIST_TOP ? ' style="display:none"' : '';
        return `<tr class="player-row${i >= LIST_TOP ? ' more-row' : ''}" data-player="${p.id}"${hidden || (userRowStyle(p.teamId) ? ` style="${userRowStyle(p.teamId)}"` : '')} title="Карточка игрока">
            <td>${i + 1}. ${p.name} #${p.number}</td>
            <td>${team ? teamLabel(team) : ''}</td>
            <td><b>${type.cell(p)}</b></td>
            <td>${p.matches}</td>
        </tr>`;
    }).join('');
    const extra = players.length - LIST_TOP;
    const toggle = extra > 0 ? `<tr class="more-toggle"><td colspan="4"><button type="button" class="btn-more" data-list="${tbodyId}">${open ? 'Свернуть ▴' : `Развернуть ещё ${extra} ▾`}</button></td></tr>` : '';
    list.innerHTML = rows + toggle;
    const btn = list.querySelector('.btn-more');
    if (btn) btn.onclick = e => {
        e.stopPropagation();
        if (expandedLists.has(tbodyId)) expandedLists.delete(tbodyId); else expandedLists.add(tbodyId);
        renderScorersTable(tbodyId, headerId, statType);
    };
    return true;
}

// ===== КАРТОЧКА ИГРОКА: статистика за турнир и все его матчи =====
const POS_LABEL = { GK: 'Вратарь', DEF: 'Защитник', MID: 'Полузащитник', FWD: 'Нападающий' };

function pcRatingClass(r) {
    return r >= 8 ? 'rt-top' : (r >= 7 ? 'rt-good' : (r >= 6 ? 'rt-mid' : 'rt-low'));
}

// Навыки игрока полосками; ★ — сильная сторона
function skillsHtml(p) {
    if (!p || !p.name || typeof playerSkills !== 'function') return '';
    const sk = playerSkills(p);
    const keys = Object.keys(SKILL_PROFILE[sk.pos]);
    const color = v => v >= 85 ? '#4ade80' : v >= 75 ? 'var(--accent)' : v >= 62 ? '#f5c84b' : '#f87171';
    return `<h4>Навыки</h4><div class="pc-skills">${keys.map(k => `<div class="pc-skill ${k === sk.best ? 'best' : ''} ${k === sk.worst ? 'worst' : ''}">
        <span>${SKILL_LABELS[k]}</span><b>${sk[k]}</b><i style="--v:${sk[k]}%;--c:${color(sk[k])}"></i></div>`).join('')}</div>`;
}

// Сильная сторона игрока коротко: «СКР 88»
function bestSkillTag(p) {
    if (!p || !p.name || typeof playerSkills !== 'function') return '';
    const sk = playerSkills(p);
    return `<span class="tp-skill" title="${SKILL_LABELS[sk.best]}">${SKILL_SHORT[sk.best]} ${sk[sk.best]}</span>`;
}

// В карточке и на тактической доске используются одни и те же параметры движка.
function traitSummary(p, compact = false) {
    const profile = playerTraits(p);
    const pos = p.natPos || p.position;
    const foot = `Рабочая нога · <b>${FOOT_NAMES[profile.foot]}</b>${profile.estimated ? ' <small>(оценка)</small>' : ''}`;
    const traits = pos === 'GK' ? [] : Object.keys(TRAIT_NAMES)
        .filter(key => key !== 'overlap' || pos === 'DEF')
        .sort((a, b) => profile[b] - profile[a]);
    if (compact) {
        const tags = traits.slice(0, 2).map(key => `<span>${TRAIT_NAMES[key]} <b>${profile[key]}</b></span>`);
        return `<div class="coach-traits"><span>${foot}</span>${tags.join('')}</div>`;
    }
    const rows = traits.map(key => `<div class="pc-skill"><span>${TRAIT_NAMES[key]}</span><b>${profile[key]}</b>
        <i style="--v:${profile[key]}%;--c:var(--accent)"></i></div>`).join('');
    return `<div class="pc-traits"><h4>Стиль игры</h4><div>${foot}</div>
        ${rows ? '<div class="pc-skills">' + rows + '</div><small>Игровая оценка от 1 до 99. Чем выше число, тем чаще игрок выбирает это действие.</small>' : ''}
    </div>`;
}

function openPlayerCard(statId) {
    const p = playerStats[statId];
    if (!p) return;
    const team = getTeamById(p.teamId);
    const squadP = p.archived ? null : state.squads?.[team?.id]?.players?.[p.number];
    const player = team ? registeredPlayer(team.name, p.name) : null;
    const age = p.age ?? (team ? knownAge(team.name, p.name) : null);
    const detail = p.positionDetail === undefined ? player?.position : p.positionDetail;
    const profile = { ...p, natPos: p.position, positionDetail: detail, playerId: p.playerId || player?.id };
    const position = PLAYER_POSITIONS[detail]?.[1] || POS_LABEL[p.position] || p.position;
    const avg = avgRating(p);
    const log = p.log || [];
    const status = [];
    if (squadP && isInjured(squadP)) status.push(`🚑 ${absenceText(squadP)}`);
    else if (squadP && squadP.suspended) status.push(`🚫 ${absenceText(squadP)}`);
    else if (squadP && squadP.yellowAcc) status.push('🟨 ещё одна жёлтая — пропуск матча');

    const tile = (val, label, cls = '') => `<div class="pc-tile ${cls}"><b>${val}</b><span>${label}</span></div>`;
    const chances = p.chances ? `<h4>Моменты за турнир</h4>
        <div class="pc-tiles">
            ${tile(p.chances.shots, 'ударов')}${tile(p.chances.onTarget, 'в створ')}${tile(p.chances.created, 'передач под удар')}
            ${tile(p.chances.xg.toFixed(2), 'xG')}${tile(p.chances.xa.toFixed(2), 'xA')}${tile(p.chances.games, 'матчей учтено')}
        </div>` : '';
    const rows = log.slice().reverse().map(e => `<tr>
        <td class="pc-stage">${e.cup ? '🏆 ' : ''}${escapeHtml(e.st)}</td>
        <td>${e.home ? '' : '<span class="muted">в гостях · </span>'}${escapeHtml(e.opp)}</td>
        <td><span class="pc-res pc-${e.res}">${e.sc}</span></td>
        <td>${'⚽'.repeat(Math.min(e.g, 5))}${'👟'.repeat(Math.min(e.a, 5))}${e.y ? '🟨' : ''}${e.r ? '🟥' : ''}${e.motm ? '⭐' : ''}</td>
        <td><span class="pc-rt ${pcRatingClass(e.rt)}">${e.rt.toFixed(1)}</span></td>
    </tr>`).join('');

    document.querySelector('.player-card-overlay')?.remove();
    const el = document.createElement('div');
    el.className = 'confirm-overlay player-card-overlay';
    el.innerHTML = `<div class="confirm-box player-card" role="dialog" aria-modal="true">
        <button type="button" class="pc-close" title="Закрыть">✕</button>
        <div class="pc-head">
            ${team ? crestHtml(team, 'lg') : ''}
            <div>
                <div class="pc-name">${escapeHtml(p.name)} <span class="muted">${p.number == null ? '' : '#' + escapeHtml(String(p.number))}</span></div>
                <div class="muted">${position}${age ? ` · ${age} лет` : ''}${team ? ` · ${escapeHtml(team.name)}` : ''} · рейтинг ${p.rating}</div>
                ${status.length ? `<div class="pc-status">${status.join(' · ')}</div>` : ''}
            </div>
        </div>
        <div class="pc-tiles">
            ${tile(p.matches, 'матчей')}
            ${tile(p.goals, 'голов')}
            ${tile(p.assists, 'передач')}
            ${tile(avg ? avg.toFixed(2) : '—', 'ср. оценка', avg ? pcRatingClass(avg) : '')}
            ${tile(p.motm || 0, 'лучший в матче')}
            ${tile(`${p.yellowCards || 0}/${p.redCards || 0}`, 'жёлт./красн.')}
        </div>
        ${chances}
        ${traitSummary(profile)}
        ${playerDimensionsHtml(profile)}
        ${skillsHtml(profile)}
        ${log.length ? `<h4>Матчи</h4><div class="pc-log"><table class="stats-table"><tbody>${rows}</tbody></table></div>`
            : '<p class="muted">Ещё не выходил на поле в этом турнире.</p>'}
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('.pc-close')) el.remove(); });
}

// Клик по строке любой таблицы игроков открывает карточку
document.addEventListener('click', e => {
    const row = e.target.closest('tr.player-row[data-player]');
    if (row) openPlayerCard(row.dataset.player);
});

function getActiveStatTab(container) {
    return container.querySelector('.stats-tab.active')?.dataset.tab || 'goals';
}

function renderTopScorers() {
    const section = $('top-scorers-section');
    const has = renderScorersTable('top-scorers-list', 'stat-header', getActiveStatTab(section));
    section.style.display = has ? 'block' : 'none';
}

function renderFullScorers() {
    renderScorersTable('full-scorers-list', 'stat-header-results', getActiveStatTab($('screen-results')));
}

function initStatTabs() {
    document.querySelectorAll('.stats-tabs').forEach(group => {
        group.querySelectorAll('.stats-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                group.querySelectorAll('.stats-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const compact=group.closest('#top-scorers-section');
                if(compact)renderTopScorers();
                else renderFullScorers();
                animateSection(compact||$('full-scorers-list'));
            });
        });
    });
}

// Подпись голевой передачи: после углового и штрафного — «подача»
function assistLabel(setPiece) {
    return { 'угловой': 'подача с углового', 'штрафной': 'подача со штрафного', 'навес': 'навес' }[setPiece] || 'пас';
}

// Один шаг назад для клавиатуры, браузера и Android WebView.
function gameBack(){
    const visible=b=>b&&!b.disabled&&b.getClientRects().length;
    const click=selector=>{
        const target=[...document.querySelectorAll(selector)].reverse().find(visible);
        if(!target)return false;
        target.click();return true;
    };
    const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
    if(dialog?.matches('.game-wait,[aria-busy="true"]'))return true;
    if(dialog?.classList.contains('game-panel')){
        dialog.close('0');return true;
    }
    if(typeof matchReplay!=='undefined'&&matchReplay){closeMatchReplay();return true;}
    if(click('.report-overlay .report-close,.goal-replay-overlay [data-replay="close"]'))return true;
    const top=[...document.querySelectorAll('.confirm-overlay')].at(-1);
    if(top&&(!dialog||dialog.contains(top))){
        const b=top.querySelector('.pc-close,[data-r="0"],[data-done],.calendar-close,.chron-close,.set-done');
        if(b)b.click();else top.click();
        if(top.isConnected)top.remove();
        return true;
    }
    if(dialog&&dialog.id!=='entry-screen'){
        if(dialog.id==='world-dialog'&&click('#world-dialog [data-world="close"]'))return true;
        if(dialog.dispatchEvent(new Event('cancel',{cancelable:true}))&&dialog.open)dialog.close();
        return true;
    }
    if(click('#btn-manage-resume'))return true;
    if(typeof isFieldFullscreen==='function'&&isFieldFullscreen()){exitFieldFullscreen();return true;}
    const current=document.querySelector('.screen.active');
    const back={'screen-setup':'#btn-setup-home','screen-editor':'#btn-editor-back','screen-picker':'#btn-picker-back',
        'screen-team-select':'#btn-back-setup','screen-teams-list':'#btn-back-teams','screen-dashboard':'#btn-to-menu',
        'screen-match':'.btn-back','screen-tactics':'#btn-tactics-back','screen-series':'#btn-series-home'};
    if(current&&back[current.id]&&click('#'+current.id+' '+back[current.id]))return true;
    if(current&&current.id!=='screen-home'&&!dialog){goHome();return true;}
    window.InstalledGame?.quit();return true;
}
window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)gameBack();
},true);
if(location.protocol.startsWith('http')&&!window.FootballDevice&&location.hostname!=='footballsim.example'){
    const protect=()=>{try{if(!history.state?.gameBack)history.pushState({gameBack:true},'');}catch{}};
    protect();
    window.addEventListener('popstate',()=>{protect();gameBack();});
}

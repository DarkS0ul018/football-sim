// ===== ЭКРАН МАТЧА: поле, живая симуляция, быстрый результат, пенальти =====
// Вся логика игры — в MatchSimulation (js/core/engine.js). Здесь только показ.

let matchClockRunning = false;
let nextMatchBeat = 0;
const pendingTimers = new Set();
let currentMatchSpeed = 1;
let currentSim = null; // симуляция игры, показанной на экране
let matchInProgress = false;
let restartSlotId = null;
let simStep = null;
let isPaused = false;
let replayPaused = false;
let interludeOn = false;
let celebrating = false;
let cancelInterlude = null;

function syncMatchClock() {
    matchClockRunning = !!simStep && !isPaused && !replayPaused && !interludeOn &&
        !celebrating && !pitch.restart && !document.hidden;
}

// Единственный источник времени для живого матча — цикл поля. Таймеры
// заставок не запускают симуляцию между двумя кадрами или во время паузы.
function nextLiveAction() {
    if (!matchClockRunning || pitch.path.length || performance.now()<nextMatchBeat) return;
    simStep();
}

function setMatchSpeed(value, persist = false) {
    currentMatchSpeed = matchSpeedValue(value);
    const label=matchSpeedLabel(currentMatchSpeed);
    $('match-speed').value = MATCH_SPEEDS.indexOf(currentMatchSpeed);
    setText('touch-speed', label);
    setText('speed-value', label);
    $('match-speed').setAttribute('aria-valuetext', label);
    $('football-field').style.setProperty('--run-beat', (320/Math.min(currentMatchSpeed,3))+'ms');
    document.querySelectorAll('[data-speed-step]').forEach(button => {
        button.disabled = Number(button.dataset.speedStep) < 0 ? currentMatchSpeed === 1 : currentMatchSpeed === 10;
    });
    if (persist) setPref('speed', currentMatchSpeed);
    if (simStep) pitch.requestedMs=playInterval();
}

function getMatchInterval() {
    // Миллисекунды на секунду движения. Время на табло сжато.
    return prefs.hlMode ? HL_FAST_MS : normalMatchInterval();
}

function normalMatchInterval() {
    return 1000 / currentMatchSpeed;
}

// ----- Режим «Хайлайты»: спокойная игра пролетает, опасный момент — в темпе выбранной скорости -----
const HL_FAST_MS = 100;
function playInterval() {
    return pitch.hotPlay ? normalMatchInterval() : getMatchInterval();
}

function renderHlToggle() {
    const b = $('btn-hl-mode');
    if (!b) return;
    b.classList.toggle('active', !!prefs.hlMode);
    b.setAttribute('aria-pressed', String(!!prefs.hlMode));
}

function toggleHlMode() {
    setPref('hlMode', !prefs.hlMode);
    if (simStep) pitch.requestedMs=playInterval();
    renderHlToggle();
}

function later(fn, ms) {
    const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        fn();
    }, ms);
    pendingTimers.add(timer);
    return timer;
}

function stopMatchTimers() {
    simStep = null;
    nextMatchBeat = 0;
    syncMatchClock();
    pendingTimers.forEach(clearTimeout);
    pendingTimers.clear();
    cancelInterlude?.();
    cancelPitchWalkout();
    pitch.restart = null;
    for (const id of ['touch-squad','btn-manage-match','btn-fs-manage']) $(id).disabled = false;
    isPaused = false;
    replayPaused = false;
    interludeOn = false;
    celebrating = false;
    $('btn-manage-match').style.display = 'none';
    $('btn-fs-manage').hidden = true;
    if ($('btn-pause-match')) $('btn-pause-match').style.display = 'none';
    if ($('interlude')) $('interlude').style.display = 'none';
    pitch.livePenalty = false;
    $('football-field').classList.remove('match-paused');
    stopCrowd();
}

function leaveMatchScreen() {
    stopMatchTimers();
    closeMatchReplay(false);
    clearPitchTimers();
    stopPitchLoop();
    pitch.sim = null;
    pitch.clockSim = null;
    pitch.fanMatch = null;
    resetCommentary();
    hideMatchPreview();
    hideGoalTicker();
    document.querySelectorAll('.match-intro').forEach(el => el.remove());
    analystCard?.remove();
    analystCard = null;
    exitFieldFullscreen();
    setMatchInProgress(false);
    currentSim = null;
}

let confirmingMatchExit = false;
async function confirmMatchExit() {
    if (!matchInProgress) return true;
    if (!isPaused || replayPaused || interludeOn || $('manage-overlay').style.display === 'flex') {
        notify('Поставьте матч на паузу, чтобы выйти. Во время заставки дождитесь её окончания.');
        return false;
    }
    if (state.settings.quickMatch) {
        return await askConfirm(state.activeMatch?.world?'Выйти без сохранения матча? В календаре его можно будет начать заново.':'Завершить быстрый матч без сохранения?', {ok:'Выйти',cancel:'Остаться',danger:true});
    }
    if (!restartSlotId) {
        notify('Не удалось сохранить турнир перед матчем. Доиграйте матч, чтобы не потерять прогресс.');
        return false;
    }
    if (confirmingMatchExit) return false;
    confirmingMatchExit = true;
    try {
        const leave = await askConfirm('Выйти из матча? При продолжении турнира этот матч начнётся заново.', { ok: 'Выйти из матча', cancel: 'Остаться', danger: true });
        if (!leave) return false;
        if (!loadGame(restartSlotId)) {
            notify('Не удалось открыть сохранение перед матчем.');
            return false;
        }
        leaveMatchScreen();
        return true;
    } finally { confirmingMatchExit = false; }
}

// Стороны команд людей в матче: в карьере — одна, в дерби «Вдвоём» — обе
function humanSides(m) {
    return ['team1', 'team2'].filter(s => isHuman(s === 'team1' ? m.team1 : m.team2));
}

let manageSide = null; // чьей командой управляем в панели паузы (дерби — переключается)

function userSide(m) {
    const sides = humanSides(m);
    if (!sides.length) return null;
    return sides.includes(manageSide) ? manageSide : sides[0];
}

// ----- Пауза на время повтора гола -----
// Возвращает true, если матч шёл и мы его остановили (тогда после повтора продолжаем)
function pauseForReplay() {
    if (!simStep || replayPaused) return false;
    replayPaused = true;
    setMatchInProgress(matchInProgress);
    syncMatchClock();
    stopCrowd();
    return true;
}

function resumeAfterReplay() {
    pitch.lastTs = 0;
    replayPaused = false;
    setMatchInProgress(matchInProgress);
    syncMatchClock();
    if (matchClockRunning) startCrowd();
}

// ----- Пауза и управление по ходу матча -----
let manageOut = null, manageIn = null;

function openManagePanel() {
    if (!simStep || !currentSim || pitch.restart || currentSim.isOver || !userSide(currentSim.match) || interludeOn || replayPaused) return;
    isPaused = true;
    syncMatchClock();
    setPauseLabel(true);
    stopCrowd();
    manageOut = manageIn = null;
    renderManagePanel();
    $('manage-overlay').style.display = 'flex';
    $('manage-scroll').scrollTop=0;
}

function renderManagePanel() {
    const sim = currentSim;
    const side = userSide(sim.match);
    const s = sim.sides[side];
    // Дерби «Вдвоём»: переключатель — чьей командой управляем
    const sides = humanSides(sim.match);
    const sw = $('manage-side');
    sw.style.display = sides.length > 1 ? 'flex' : 'none';
    sw.innerHTML = sides.map(sd => {
        const t = sim.sides[sd].team;
        return `<button type="button" class="manage-side-btn p${humanIndex(t) + 1} ${sd === side ? 'active' : ''}" data-side="${sd}">${humanLabel(t)}: ${escapeHtml(t.name)}</button>`;
    }).join('');
    sw.querySelectorAll('button').forEach(b => b.onclick = () => { manageSide = b.dataset.side; manageOut = manageIn = null; renderManagePanel(); });
    $('manage-scroll').classList.toggle('small-team',!!sim.format.rolling);
    const rest=$('futsal-timeout');
    rest.hidden=!sim.format.futsal||sim.phase!=='regular';
    if(!rest.hidden){
        rest.disabled=sim.breaks[side]!=='ready';
        rest.textContent={ready:'Запросить тайм-аут',pending:'Тайм-аут при нашем вводе',used:'Тайм-аут использован'}[sim.breaks[side]];
        rest.onclick=()=>{sim.requestTimeout(side);renderManagePanel();};
    }
    setText('manage-minute', `${sim.minute}' · ${sim.score.t1}:${sim.score.t2}`+(sim.format.futsal?' · Фолы '+sim.halfFouls.team1+' : '+sim.halfFouls.team2:''));
    renderStyleButtons('manage-style', s.style, style => {
        sim.newEvents = [];
        sim.setStyle(side, style);
        getSquad(s.team).style = style;
        sim.newEvents.forEach(ev => showSimEvent(sim.match, ev));
        renderLineups(sim);
        renderManagePanel();
    });
    renderChoiceButtons('manage-line', LINES, s.line, line => {
        sim.newEvents = [];
        sim.setLine(side, line);
        sim.newEvents.forEach(ev => showSimEvent(sim.match, ev));
        renderManagePanel();
    });
    const fsel = $('manage-formation');
    fsel.innerHTML = Object.keys(gameFormat().shapes).map(f => `<option value="${f}" ${f === s.formation ? 'selected' : ''}>${f}</option>`).join('');
    fsel.onchange = () => {
        sim.newEvents = [];
        sim.reshape(side, fsel.value, 'Новая схема');
        sim.newEvents.forEach(ev => showSimEvent(sim.match, ev));
        renderPlayers(sim);
        renderLineups(sim);
        manageOut = manageIn = null;
        renderManagePanel();
    };
    setText('manage-title', s.team.name + (s.onPitch.length === sim.format.size ? '' : ' · ' + sim.shapeLabel(side)));
    const left = sim.format.rolling ? Infinity : MAX_SUBS - s.subsUsed;
    setText('manage-subs-left', sim.format.rolling ? `Обратные замены · ${s.subsUsed}` : `замен ${left} из ${MAX_SUBS}`);
    const local = v => side === 'team2' ? 100 - v : v;
    const slot = p => [p.position, local(p.baseX), local(p.baseY)];
    const lineup = [...s.onPitch].sort((a, b) => local(a.baseX) - local(b.baseX));
    const slots = lineup.map(slot);
    const positions = coachPositions(slots);
    const out = lineup.find(p => p.number === manageOut);
    const swap = lineup.find(p => p.number === manageIn);
    const reserve = s.bench.find(p => p.number === manageIn);
    const pitch = $('manage-out');
    const kit = getTeamColors(s.team);
    pitch.style.setProperty('--coach-kit', kit.primary);
    pitch.style.setProperty('--coach-trim', kit.secondary);
    pitch.style.setProperty('--coach-number', kit.text);
    pitch.innerHTML = lineup.map((p, i) => {
        const { x, y, cols } = positions[i];
        const [pos, depth, width] = slots[i];
        const wing = width <= 25 ? 'Л' : width >= 75 ? 'П' : '';
        const label = pos === 'GK' ? 'ВР' : pos === 'DEF' ? (wing || 'Ц') + 'З'
            : pos === 'FWD' ? (wing ? wing + 'В' : 'ЦН')
            : wing ? wing + 'П' : depth <= 32 ? 'ОП' : depth >= 43 ? 'АП' : 'ЦП';
        const title = escapeHtml(`${p.name} · ${label} · силы ${Math.round(p.fitness)}%`);
        return `<button type="button" data-num="${p.number}" data-pos="${pos}" aria-pressed="${p === out || p === swap}"
            style="left:${x}%;top:${y}%;width:${Math.min(31, 94 / cols)}%" title="${title}" aria-label="${title}">
            <b>${p.number}</b><span>${escapeHtml(shortName(p.name))}</span>
            <small>${label} · ${Math.round(effectiveRating(p, pos, width))}${p.yellow ? ' 🟨' : ''}</small>
            <i style="width:${p.fitness * .65}%;background:${fitnessColor(p.fitness)}"></i></button>`;
    }).join('');
    pitch.querySelectorAll('button').forEach(el => el.onclick = () => {
        const n = Number(el.dataset.num);
        if (!out || out.number === n || out.position === 'GK' || el.dataset.pos === 'GK' || reserve) {
            manageOut = out?.number === n ? null : n;
            manageIn = null;
        } else manageIn = manageIn === n ? null : n;
        renderManagePanel();
    });
    const bench = s.bench.filter(p => sim.format.rolling || !s.appeared.has(p.number));
    if (out) bench.sort((a,b) => compareLineupCandidates(a,b,slot(out)));
    const natural = { GK: 'ВР', DEF: 'ЗАЩ', MID: 'ПЗ', FWD: 'НАП' };
    $('manage-in').innerHTML = bench.map(p => {
        const rating = out && sim.canSubstitute(side, out, p) ? effectiveRating(p, out.position, out.baseY) : effectiveRating(p, p.natPos);
        return `<button type="button" data-num="${p.number}" aria-pressed="${p === reserve}" ${sim.canSubstitute(side, out, p) ? '' : 'disabled'}>
            <small>${natural[p.natPos]}</small><span>${escapeHtml(p.name)}</span><small>${Math.round(p.fitness)}%</small><b>${Math.round(rating)}</b></button>`;
    }).join('') || 'Скамейка пуста';
    $('manage-in').querySelectorAll('button').forEach(el => el.onclick = () => {
        const n = Number(el.dataset.num);
        manageIn = manageIn === n ? null : n;
        renderManagePanel();
    });
    setText('manage-used', s.subbedOff.length ? 'Заменены · ' + s.subbedOff.map(p => shortName(p.name)).join(', ') : '');
    setText('manage-choice', !out ? 'Выберите игрока на поле'
        : swap ? `${out.name} ⇄ ${swap.name}`
        : reserve ? `${out.name} → ${reserve.name}`
        : out.name + ' · ' + Math.round(out.fitness) + '% · ' + (out.position === 'GK' ? (bench.some(p => sim.canSubstitute(side, out, p)) ? 'Выберите запасного вратаря' : 'Замена недоступна')
            : left ? 'Выберите запасного или второго на поле' : 'Выберите второго на поле'));
    setText('btn-manage-sub', swap ? 'Поменять местами' : 'Заменить');
    $('btn-manage-sub').disabled = !swap && !sim.canSubstitute(side, out, reserve);
    $('manage-autosubs').checked = s.autoSubs;
}

function doManualSub() {
    const sim = currentSim;
    const side = userSide(sim.match);
    sim.newEvents = [];
    if (sim.swapPositions(side, manageOut, manageIn) || sim.manualSubstitute(side, manageOut, manageIn)) {
        sim.newEvents.forEach(ev => showSimEvent(sim.match, ev));
        renderPlayers(sim);
        renderLineups(sim);
        renderSubstitutions(sim);
    }
    manageOut = manageIn = null;
    renderManagePanel();
}

function resumeMatch() {
    $('manage-overlay').style.display = 'none';
    isPaused = false;
    setPauseLabel(false);
    syncMatchClock();
    if (matchClockRunning) startCrowd();
}

// Пока матч идёт, уйти с экрана нельзя (иначе он доигрывался бы в фоне)
function setMatchInProgress(inProgress) {
    matchInProgress = inProgress;
    const touch = $('touch-match');
    touch.hidden = !inProgress || !simStep || interludeOn || replayPaused;
    setText('touch-pause', isPaused ? '▶ Играть' : 'Ⅱ Пауза');
    $('touch-squad').hidden = !currentSim || !userSide(currentSim.match);
    const back = document.querySelector('#screen-match .btn-back');
    back.disabled = inProgress && (!isPaused || interludeOn || replayPaused);
    $('btn-pause-match').disabled = !!(interludeOn || replayPaused);
    const replayDisabled = !canPlayLiveReplay();
    screens.match.querySelectorAll('.broadcast-clip-button').forEach(button => { button.disabled = replayDisabled; });
    renderBroadcastPhase();
}

const BROADCAST_PHASES = {
    restart: 'Розыгрыш с центра', preview: 'До матча', walkout: 'Выход команд', live: 'В эфире', paused: 'Пауза', replay: 'Повтор',
    break: 'Перерыв', extra: 'Доп. время', 'leg-break': 'Между матчами', penalties: 'Пенальти', finished: 'Матч окончен'
};
let broadcastPhase = 'preview';

function setBroadcastPhase(phase) {
    broadcastPhase = phase;
    renderBroadcastPhase();
}

function renderBroadcastPhase() {
    const phase = replayPaused ? 'replay' : (matchInProgress && isPaused ? 'paused' : broadcastPhase);
    const status = $('match-status');
    if (status.dataset.phase === phase) return;
    status.dataset.phase = phase;
    status.textContent = BROADCAST_PHASES[phase];
}

// ----- Лента событий -----
const EVENT_ICONS = {
    'goal': '⚽', 'shot': '🧤', 'shot-off': '💨', 'corner': '🚩', 'block': '🧱', 'foul': '⚠️', 'moment': '🎬',
    'delivery': '🚩', 'clearance': '🥾', 'throw-in': '↪️', 'goal-kick': '🥾',
    'card-yellow': '🟨', 'card-red': '🟥', 'substitution': '🔄', 'injury': '🚑',
    'half': '⏱️', 'weather': '🌤️', 'freekick': '🎯', 'penalty-awarded': '⚪', 'tactic': '📋', 'penalties': '🎲', 'penalty-goal': '✅', 'penalty-miss': '❌', 'finish': '🏁', 'comment': '🎙️', 'stoppage': '⏱️', 'offside': '🚩', 'counterpress': '🔄', 'var': '📺', 'post': '🥅'
};
const BROADCAST_KEY_EVENTS = new Set([
    'goal', 'half', 'finish', 'card-yellow', 'card-red', 'injury', 'substitution',
    'penalties', 'penalty-awarded', 'penalty-goal', 'penalty-miss', 'var', 'moment'
]);
const BROADCAST_MOMENT_EVENTS = new Set(['half', 'finish', 'card-red', 'injury', 'penalty-awarded', 'penalty-goal', 'penalty-miss', 'var']);
const BROADCAST_MOMENT_LIMIT = 12;

function setBroadcastMoments(open) {
    $('broadcast-moments').hidden = !open;
    $('btn-broadcast-moments').setAttribute('aria-expanded', String(open));
}

function addBroadcastMoment(match, order, time, type, text, clip, leg) {
    if (!clip && !BROADCAST_MOMENT_EVENTS.has(type)) return;
    const list = $('broadcast-moments-list');
    const row = document.createElement('li');
    row.dataset.order = order;
    row.innerHTML = `<span class="broadcast-moment-time">${escapeHtml(time)}${match.legs === 2 ? `<small>${leg}-й матч</small>` : ''}</span>
        <div>${escapeHtml(text)}${clip ? '<button type="button" class="broadcast-clip-button">▶ Повтор</button>' : ''}</div>`;
    if (clip) {
        const button = row.querySelector('button');
        button.disabled = !canPlayLiveReplay();
        button.setAttribute('aria-label', `Повтор · ${time} · ${clip.player || clip.label}`);
        button.onclick = () => openMatchReplay([clip]);
    }
    let before = list.firstElementChild;
    while (before && Number(before.dataset.order) > order) before = before.nextElementSibling;
    list.insertBefore(row, before);
    if (list.children.length > BROADCAST_MOMENT_LIMIT) {
        const oldest = list.lastElementChild;
        if (oldest.contains(document.activeElement)) $('btn-collapse-moments').focus({ preventScroll: true });
        oldest.remove();
    }
    $('broadcast-moments-empty').hidden = true;
}

function addMatchEvent(match, minute, type, text, team = null, extraCls = '', clip = null, eventLeg = null) {
    const list = $('events-list');
    const el = document.createElement('article');
    el.className = `event-item ${type} ${extraCls}`.trim();
    el.setAttribute('role', 'listitem');
    if (BROADCAST_KEY_EVENTS.has(type) || clip) el.dataset.key = '';
    if (clip) el.dataset.clip = '';
    const timeLabel = typeof minute === 'number' ? `${minute}′` : (minute || '—').replaceAll("'", '′');
    const emblem = team ? crestHtml(team, 'xs') : (EVENT_ICONS[type] || '•');
    const icon = team && EVENT_ICONS[type] && type !== 'comment' ? `<span aria-hidden="true">${EVENT_ICONS[type]}</span> ` : '';
    el.innerHTML = `<span class="event-time">${escapeHtml(timeLabel)}</span><span class="event-team">${emblem}</span>
        <div class="event-text">${icon}${escapeHtml(text)}${clip ? '<button type="button" class="broadcast-clip-button">▶ Повтор</button>' : ''}</div>`;
    if (clip) {
        const button = el.querySelector('button');
        button.disabled = !canPlayLiveReplay();
        button.onclick = () => openMatchReplay([clip]);
    }
    const time = timeLabel.match(/^(\d+)(?:\+(\d+))?/);
    const eventMinute = time ? Number(time[1]) + Number(time[2] || 0) / 100 : currentSim?.minute || 0;
    const leg = eventLeg ?? clip?.leg ?? (match.legs === 2 ? currentSim?.leg || 1 : 1);
    const order = leg * 200 + eventMinute;
    el.dataset.order = order;
    let before = list.firstElementChild;
    while (before && Number(before.dataset.order) > order) before = before.nextElementSibling;
    list.insertBefore(el, before);
    if (list.children.length > 220) {
        let oldest = list.lastElementChild;
        while (oldest?.hasAttribute('data-clip')) oldest = oldest.previousElementSibling;
        (oldest || list.lastElementChild).remove();
    }
    updateMatchFeedEmpty();
    addBroadcastMoment(match, order, timeLabel, type, text, clip, leg);
}

function updateMatchFeedEmpty() {
    const list = $('events-list');
    const filter = list.dataset.filter;
    const hasEvents = filter === 'all' ? !!list.firstElementChild
        : !!list.querySelector(filter === 'clips' ? '[data-clip]' : '[data-key]');
    const empty = $('broadcast-feed-empty');
    empty.hidden = hasEvents;
    if (!hasEvents) empty.textContent = filter === 'clips' ? 'Пока нет эпизодов для повтора.' : 'События появятся по ходу матча.';
}

function setMatchFeed(filter) {
    const list = $('events-list');
    list.dataset.filter = filter;
    list.scrollTop = 0;
    $('broadcast-filters').querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.feed === filter));
    });
    updateMatchFeedEmpty();
}

function showSimEvent(m, ev, prefix = '', leg = null) {
    const clip = ev.type === 'goal' ? replayForGoal(ev) : null;
    addMatchEvent(m, ev.plus ? `${ev.minute}+${ev.plus}'` : ev.minute, ev.type, prefix + ev.text, ev.team, '', clip, leg);
}

// ----- Поле: см. js/ui/pitch.js -----


// ----- Составы -----
function renderLineups(sim) {
    const marks = ratingsMap(sim); // оценки за матч (после стартового свистка)
    let side;
    const row = (p, cls = '') => {
        const cards = p.yellow ? ' 🟨' : '';
        const mr = cls === 'bench' ? undefined : marks.get(`${side}:${p.number}`);
        const badge = mr !== undefined ? `<span class="lp-mr ${ratingClass(mr)}" title="Оценка за матч">${mr.toFixed(1)}</span>` : '';
        return `<div class="lineup-player ${cls}"><span class="lp-num">${p.number}</span><span class="lp-pos">${p.position}</span><span class="lp-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}${cards}</span>${lineupForm(p)}<span class="lp-rating">${p.rating}</span>${badge}</div>`;
    };
    $('lineups').innerHTML = ['team1', 'team2'].map(sd => {
        side = sd;
        const s = sim.sides[side];
        const color = side === 'team1' ? 'var(--accent-primary)' : 'var(--highlight)';
        const home = sim.homeSide === side ? ' 🏠' : '';
        const tactic = `<div class="lineup-tactic">${sim.shapeLabel(sd)} · ${STYLES[s.style].label} · ${LINES[s.line].label} линия${isRealistic() ? ' · ' + s.pattern.title : ''}${s.plan ? ' · ' + s.plan : ''}</div>`;
        const off = [...s.sentOff.map(p => row({ ...p, name: p.name + ' 🟥' }, 'off')), ...s.subbedOff.filter(p=>!s.bench.some(q=>q.number===p.number)).map(p => row({ ...p, name: p.name + (s.injured && s.injured.has(p.number) ? ' 🚑' : ' ↩') }, 'off'))];
        return `<div>
            <div class="lineup-team-name" style="color:${color}">${teamLabel(s.team)}${home}</div>
            ${tactic}
            ${s.onPitch.map(p => row(p)).join('')}
            ${off.length ? `<div class="lineup-subtitle">Ушли с поля</div>${off.join('')}` : ''}
            <div class="lineup-subtitle">Запасные (замен ${s.subsUsed}/${gameFormat().rolling?'∞':MAX_SUBS})</div>
            ${s.bench.map(p => row(p, 'bench')).join('')}
            ${(s.absent || []).length ? `<div class="lineup-subtitle">Не сыграют</div>${s.absent.map(a => `<div class="lineup-player absent" title="${escapeHtml(a.reason)}"><span class="lp-num">${a.number}</span><span class="lp-pos">${a.injured ? '🚑' : '🚫'}</span><span class="lp-name">${escapeHtml(a.name)}</span><span class="lp-why">${escapeHtml(a.reason)}</span></div>`).join('')}` : ''}
        </div>`;
    }).join('');
}

// ----- Статистика и табло -----
function updateStatsDisplay(sim) {
    const s = sim.stats;
    const p1 = Math.max(0, Math.min(100, s.possession.team1));
    const air = $('air-stats');
    const accumulated=sim.format?.futsal && sim.halfFouls;
    setText('offside-stat-label',accumulated?'Фолы за тайм':'Офсайды');
    if (air) {
        const metrics = [['Владение', p1 + '%', (100 - p1) + '%'], ['Удары', s.shots.team1, s.shots.team2],
            ['В створ', s.shotsOnTarget.team1, s.shotsOnTarget.team2], ['Угловые', s.corners.team1, s.corners.team2]];
        if(accumulated)metrics[0]=['Фолы за тайм',accumulated.team1,accumulated.team2];
        if (!air.childElementCount) {
            for (const [label] of metrics) {
                const item = document.createElement('span');
                item.append(document.createElement('b'), document.createTextNode(label), document.createElement('b'));
                air.append(item);
            }
        }
        metrics.forEach(([label,left,right],i) => {
            const item = air.children[i];
            if(item.childNodes[1].nodeValue!==label)item.childNodes[1].nodeValue=label;
            if(!i){
                item.firstChild.classList.toggle('foul-limit',!!accumulated&&left>=5);
                item.lastChild.classList.toggle('foul-limit',!!accumulated&&right>=5);
            }
            if (item.firstChild.textContent !== String(left)) item.firstChild.textContent = left;
            if (item.lastChild.textContent !== String(right)) item.lastChild.textContent = right;
            const a = parseFloat(left), b = parseFloat(right);
            const share = (a + b ? 100 * a / (a + b) : 50).toFixed(1) + '%';
            if (item.style.getPropertyValue('--share') !== share) item.style.setProperty('--share', share);
        });
    }
    $('possession-bar-1').style.width = p1 + '%';
    $('possession-bar-2').style.width = (100 - p1) + '%';
    setText('possession-1', p1 + '%');
    setText('possession-2', (100 - p1) + '%');
    [['shots', 'shots'], ['shots-on-target', 'shotsOnTarget'], ['corners', 'corners'], ['fouls', 'fouls'], ['offsides', 'offsides'], ['traps', 'traps']].forEach(([id, key]) => {
        const pair=key==='offsides' && accumulated || s[key];
        setText(`${id}-1`,pair.team1);
        setText(`${id}-2`,pair.team2);
        if(key==='offsides')for(const [i,n] of [[1,pair.team1],[2,pair.team2]])
            $('offsides-'+i)?.classList.toggle('foul-limit',!!accumulated&&n>=5);
    });
    for (const [id, side] of [[1, 'team1'], [2, 'team2']]) {
        setText('feints-' + id, (s.feintsWon?.[side] ?? 0) + '/' + (s.feints?.[side] ?? 0));
        setText('quick-passes-' + id, (s.quickCompleted?.[side] ?? 0) + '/' + (s.quickPasses?.[side] ?? 0));
        setText('press-exits-' + id, (s.pressExits?.[side] ?? 0) + '/' + (s.pressTests?.[side] ?? 0));
        setText('second-balls-' + id, s.secondBalls?.[side] ?? 0);
        setText('recoveries-' + id, s.recoveries[side] + '/' + s.counterpresses[side]);
    }
    setText('yellow-1', `🟨 ${s.yellowCards.team1}`);
    setText('red-1', `🟥 ${s.redCards.team1}`);
    setText('yellow-2', `🟨 ${s.yellowCards.team2}`);
    setText('red-2', `🟥 ${s.redCards.team2}`);
}

// Табло: счёт текущей игры. В паре из двух матчей во 2-й игре счёт начинается с 0:0,
// а под табло — счёт 1-го матча и сумма двух игр (обновляется с каждым голом).
function updateScoreboard(m) {
    const leg = m.legs === 2 ? (currentSim && currentSim.match === m ? currentSim.leg : m.currentLeg) : 1;
    const score = m.legs === 2 ? (leg === 1 ? m.leg1 : m.leg2) : m.aggregateScore;
    setText('score-1', score.t1);
    setText('score-2', score.t2);
    const info = $('sb-legs');
    const parts = [];
    if(m.world?.first){
        const [a,b]=m.world.first;
        parts.push(`<span>По сумме <b>${a+score.t1}:${b+score.t2}</b></span>`);
    }
    if (m.legs === 2 && leg === 2) {
        const agg = m.aggregateScore;
        parts.push(`<span>1-й матч <b>${m.leg1.t1}:${m.leg1.t2}</b></span>`, `<span>Общий счёт <b>${agg.t1}:${agg.t2}</b></span>`);
    }
    if (m.penalties.kicks.length) parts.push(`<span>Пенальти <b>${m.penalties.t1}:${m.penalties.t2}</b></span>`);
    info.innerHTML = parts.join('');
    info.hidden = !parts.length;
}

function renderSubstitutions(sim) {
    const s1 = sim.stats.substitutions.team1, s2 = sim.stats.substitutions.team2;
    $('substitutions-panel').style.display = (s1.length || s2.length) ? 'block' : 'none';
    const column = (team, subs, color) => `<div><strong style="color:${color};margin-bottom:10px;display:block">${team.name}</strong>${subs.map(s =>
        `<div class="sub-slot used"><span class="sub-player">${s.out} → ${s.in}</span><span class="sub-time">${s.minute}'</span></div>`).join('')}</div>`;
    $('substitution-slots').innerHTML = column(sim.match.team1, s1, 'var(--accent-primary)') + column(sim.match.team2, s2, 'var(--highlight)');
}

function celebrateGoal(side, withSound = true) {
    if (withSound) playSound('goal');
    const el = $(side === 'team1' ? 'score-1' : 'score-2');
    el.classList.add('broadcast-scored');
    later(() => el.classList.remove('broadcast-scored'), 800);
}

function legLabel(m, leg) {
    if (m.legs !== 2) return m.isFinal ? 'Финал · нейтральное поле' : m.roundName;
    const home = leg === 2 ? m.team2 : m.team1;
    return `${m.roundName} · ${leg}-й матч · дома: ${home.name}`;
}

// Готовит экран к новой игре (первая игра матча или второй матч пары)
function prepareLeg(m, leg) {
    currentSim = new MatchSimulation(m, leg);
    highlights.sims.push(currentSim);
    setText("match-stage-info", `${legLabel(m, leg)} · ${currentSim.format.futsal?'В зале':WEATHER[currentSim.weather].icon}${currentSim.derby ? " · 🔥 " + currentSim.derby : ""}`);
    $('football-field').dataset.weather = currentSim.weather; // дождь, снег, ветер — поверх поля
    renderField(currentSim);
    renderLineups(currentSim);
    renderSubstitutions(currentSim);
    updateStatsDisplay(currentSim);
    resetShotMap();
    if ($('passmap-box')) $('passmap-box').style.display = 'none'; // сеть передач — после финального свистка
    const wx = WEATHER[currentSim.weather];
    addMatchEvent(m, '', 'weather', currentSim.format.futsal?'🏟️ '+currentSim.format.ground+' · паркет':`${wx.icon} Погода${m.legs === 2 ? ` (${leg}-й матч)` : ''}: ${wx.label}`, null);
    setText('stats-title', 'Статистика');
    return currentSim;
}

// ----- Открытие матча -----
function matchCompetitionIdentity(match) {
    if(match?.world)return {id:match.world.id,name:FootballWorld.title(match.world.id)+' · '+match.world.stage};
    if(match?.stage==='friendly')return {id:'custom',name:gameFormat().rolling?state.settings.title:'Быстрый матч'};
    // У параллельного кубка карьеры собственное оформление, даже если его открыли из лиги.
    if (match?.cup) return { id: 'custom', name: 'Кубок лиги' };
    const identity = tournamentIdentity();
    return { ...identity, name: HISTORY_COMPETITIONS[identity.id] || identity.name };
}

function openMatchScreen(match) {
    leaveMatchScreen();
    state.activeMatch = match;
    $('match-summary').hidden = true;
    const { id, name } = matchCompetitionIdentity(match);
    const screen = $('screen-match');
    const quick=match.stage==='friendly';
    screen.querySelector('.btn-back').textContent=match.world?'← В футбольный мир':quick?'← К выбору команд':'← К турниру';
    $('btn-close-match').querySelector('.btn-text').textContent=match.world?'В футбольный мир':quick?'В меню':'К турниру';
    screen.dataset.brand = id;
    screen.querySelectorAll('[data-broadcast-mark]').forEach(mark => { mark.innerHTML = homeCompetitionMark(id); });
    setText('broadcast-competition', name);
    $('events-list').innerHTML = '';
    $('broadcast-moments-list').replaceChildren();
    $('broadcast-moments-empty').hidden = false;
    setBroadcastMoments(false);
    setMatchFeed('key');
    resetCommentary();
    resetHighlights();
    manageSide = null;

    const tagOf = t => isDuo() && isHuman(t) ? ` <span class="duo-tag p${humanIndex(t) + 1}">${humanLabel(t)}</span>` : '';
    setHtml('match-team-1', escapeHtml(match.team1.name) + tagOf(match.team1));
    setHtml('match-team-2', escapeHtml(match.team2.name) + tagOf(match.team2));
    const codes = [match.team1, match.team2].map(t => {
        const words = t.name.toUpperCase().match(/[\p{L}\p{N}]+/gu) || [];
        return words.length > 1 ? words[0].slice(0,2) + words.at(-1)[0] : words.join('');
    });
    let letters = 3;
    while (letters < 5 && codes[0].slice(0, letters) === codes[1].slice(0, letters)) letters++;
    codes.forEach((code,i) => {
        const team = $('match-team-' + (i + 1));
        team.dataset.short = code.slice(0,letters);
        team.title = team.textContent;
    });
    $('score-1').classList.remove('broadcast-scored');
    $('score-2').classList.remove('broadcast-scored');
    updateScoreboard(match);
    setText('match-time', '00′');
    setBroadcastPhase('preview');

    prepareLeg(match, match.legs === 2 ? match.currentLeg : 1);
    setMatchInProgress(false);
    $('match-actions').hidden = true;

    setVisible(['btn-sim-match', 'btn-instant-match'], true);
    setVisible(['btn-next-match', 'btn-close-match', 'btn-share-match'], false);
    const tactics = $('match-tactics-links');
    tactics.hidden = hasHumans();
    tactics.replaceChildren();
    if (!tactics.hidden) for (const team of [match.team1, match.team2]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-secondary';
        button.textContent = `Тактика · ${team.name}`;
        button.onclick = () => openTactics(match, team);
        tactics.append(button);
    }
    window.confettiColors = null;
    openStadiumShot(match,currentSim);
    renderMatchPreview(match, currentSim);
    showScreen('match');
}

function beginMatch(runner) {
    if (matchInProgress) return;
    restartSlotId = saveGame() ? currentSlotId : null;
    $('btn-press')?.remove(); $('btn-locker')?.remove();
    $('match-tactics-links').hidden = true;
    // Сохраняем пустую арену до кадра, в котором запустится выход из тоннеля.
    if(runner===instantResult)hideMatchPreview();
    setVisible(['btn-sim-match', 'btn-instant-match'], false);
    setMatchInProgress(true);
    runner(state.activeMatch);
}

// ----- Живая симуляция -----
function startSimulation(m) {
    hideMatchPreview();
    let sim = currentSim;
    pitch.livePenalty = true; // пенальти — крупным планом (см. showPenaltyMoment)
    achCount('live');
    function kickOff() {
        setBroadcastPhase('live');
        commentKickoff(m, sim);
        if (sim.derby) later(() => showPitchBanner(`🔥 ${sim.derby}`), 600);
        startCenterRestart(sim, sim.firstKick);
    }

    // Следующее решение принимается после контакта с мячом.
    let shotMapSim = null;
    let lastRenderedShotCount = 0;
    const SHOT_ENDS = ['goal', 'save', 'off', 'post', 'wall', 'blocked', 'penalty-goal', 'penalty-miss'];

    function step() {
        sim.readField(pitch.ball,pitch.possession,pitch.holder,pitch.ticks);
        if (shotMapSim !== sim) { shotMapSim = sim; lastRenderedShotCount = 0; }
        const previousMinute = sim.minute;
        const events = sim.step();
        let lineupChanged = false;
        const isShot = sim.play && sim.play.end && SHOT_ENDS.includes(sim.play.end.type);
        pitch.hotPlay = isShot || events.some(e => ['goal','card-red','card-yellow','penalty-miss','half'].includes(e.type));
        const ms = playInterval();
        const span = isShot ? 2 : 1;
        // Перемотка предыдущей передачи не должна проглотить сам удар.
        if (prefs.hlMode && pitch.hotPlay && pitch.requestedMs===HL_FAST_MS && ms>HL_FAST_MS) {
            pitch.rate=currentMatchSpeed;
            pitch.budget=0;
        }
        pitch.requestedMs=ms;

        events.forEach(ev => {
            if (ev.lineupChanged) lineupChanged = true;
            if (ev.type === 'stoppage') later(() => showAddedBoard(ev.added), 80);
            if (ev.type === 'injury') later(() => showInjuryStop(ev), ms * 0.4);
            if (ev.type === 'weather' && ev.weather) {
                applyLiveWeather(ev.weather);
                setText('match-stage-info', `${legLabel(m, sim.leg)} · ${WEATHER[ev.weather].icon}${sim.derby ? ' · 🔥 ' + sim.derby : ''}`);
                showPitchBanner(`${WEATHER[ev.weather].icon} ПОГОДА МЕНЯЕТСЯ`);
            }
            if (ev.type === 'substitution') later(() => showSubBoard(ev), 50);
        });
        if (lineupChanged) { renderPlayers(sim); renderSubstitutions(sim); updateLivePlayerChances(sim); }
        if (sim.minute!==previousMinute && !sim.isOver && sim.minute % 3 === 0) offerAnalystHint(sim);
        if (sim.minute !== previousMinute && !sim.isOver && !sim.plus && [15, 30, 60, 75].includes(sim.minute)) later(() => showStatsPlate(sim), ms * 0.3); // плашка статистики
        const detailPeriod = ms < 250 ? 15 : 5;
        const detail=sim.minute!==previousMinute && sim.minute % detailPeriod===0;
        if (!sim.isOver && detail) renderPassMap(sim);
        if (lineupChanged || detail || events.some(e => e.type === 'card-yellow' || e.type === 'tactic' || e.type === 'card-red')) renderLineups(sim);

        const plan = animateMinute(sim, events, ms) || {};
        nextMatchBeat = plan.cues ? 0 : performance.now()+ms;
        if (plan.cues && sim.play?.end?.type === 'foul') plan.cues.foul = () => {
            if (ms >= 250) playSound('whistle-short');
            for (const ev of events) {
                if (ev.type === 'card-red' || ev.type === 'card-yellow') {
                    showCardAnim(ev);
                    crowdBoo(ev.type === 'card-red' ? 1.5 : .7);
                }
                if (ev.type === 'var' && ev.outcome === 'no-pen') showVarCheck('ФОЛ ЗА ШТРАФНОЙ');
            }
        };
        // Трибуны поднимаются, пока мяч летит к воротам (кроме пенальти — там свой показ)
        if (isShot && plan.finishAt != null && plan.finishAt > 600 && !events.some(e => /пенальти/.test(e.text || '') || e.type === 'penalty-miss'))
            later(() => crowdRise(Math.min(1.6, plan.finishAt / 1000 * 0.45)), plan.finishAt * 0.5);
        // Голы ждут завершения анимации. Таймер относится к матчу, а не к кадру поля.
        const goalDelay = plan.goalAt != null ? plan.goalAt + 60 : ms * span * 0.85; // +60 мс: табло меняется, когда мяч уже в сетке
        if (!plan.cues && events.some(ev => ev.type === 'goal')) nextMatchBeat = performance.now() + goalDelay + 32;
        // Пенальти: сначала постановка на поле, затем удар крупным планом; гол — после удара
        const penEv = events.find(e => e.type === 'penalty-miss' || (e.type === 'goal' && e.shotType === 'penalty'));
        const hasPenalty = !!penEv?.player;
        const brk = !sim.isOver && events.find(e => e.type === 'half' && (/^Перерыв/.test(e.text) || /дополнительное время/.test(e.text)));
        events.forEach(ev => {
            if (ev.type === 'goal' && ev !== penEv) {
                const goal = () => { showSimEvent(m, ev); updateScoreboard(m); celebrateGoal(ev.side); renderLineups(sim); };
                if (plan.cues) plan.cues.finish = goal;
                else later(goal,goalDelay);
            }
        });
        if (hasPenalty) {
            holdMatch();
            const penSim = sim;
            const showKick = () => {
                if (simStep !== step) return;
                const direction = penSim.play.out ? (penSim.play.out.at.y < 50 ? 'left' : 'right') : null;
                const onStrike = (dir,view) => { if (simStep === step) playPenaltyFlight(penSim,dir,plan.cues || {},view); };
                showPenaltyMoment(m, penSim, { side: penEv.side, taker: penEv.player.name, scored: penEv.type === 'goal', outcome: penEv.outcome, direction, onStrike }, () => {
                    if (simStep !== step) return;
                    if (!penSim.isOver && !brk) releaseMatch();
                    showSimEvent(m, penEv);
                    if (penEv.type === "goal") { updateScoreboard(m); celebrateGoal(penEv.side, false); renderLineups(penSim); onGoalAnimation(penSim, penEv); }
                    if (penSim.isOver) finishLeg(penSim, 300);
                    else if (brk) showBreak(brk, penSim);
                });
            };
            if (plan.cues) plan.cues.penalty = showKick;
            else later(showKick,ms);
        }
        // Перерыв и доп. время — заставка со счётом и статистикой
        if (brk && !hasPenalty) {
            holdMatch();
            if (plan.cues) plan.cues.complete=()=>showBreak(brk,sim);
            else later(() => showBreak(brk, sim), Math.max(ms * span * .9, goalDelay + 100));
        }
        commentMinute(m, sim, events, plan, ms, span); // остальное в ленте — словами комментатора
        crowdIntensity(sim);
        crowdAtmosphere(sim);
        setText('match-time', (sim.minuteLabel ? sim.minuteLabel() : sim.minute) + '′');
        if (sim.phase === 'extra') setBroadcastPhase('extra');
        if (ms >= 250 || sim.minute % 3 === 0 || events.some(e => ['goal', 'penalty-miss', 'corner', 'foul', 'freekick', 'card-yellow', 'card-red'].includes(e.type)) || sim.isOver)
            updateStatsDisplay(sim);
        // На высокой скорости обновляем карту периодически, итог появится после свистка.
        if (sim.shotLog.length !== lastRenderedShotCount && (ms >= 250 || sim.minute % detailPeriod === 0 || sim.isOver)) {
            lastRenderedShotCount = sim.shotLog.length;
            const mapSim = sim;
            later(() => { if (currentSim === mapSim) renderShotMap(mapSim); }, plan.finishAt != null ? plan.finishAt + 40 : 0);
        }

        if (!sim.isOver || hasPenalty) return;
        if (plan.cues) {
            holdMatch();
            plan.cues.complete=()=>finishLeg(sim,plan.goalAt!=null ? 350 : 150);
        } else finishLeg(sim,Math.max(ms*.85,goalDelay+100));
    }

    function showBreak(event, playedSim) {
        if (pitch.path.length) return later(() => showBreak(event, playedSim), 16);
        setBroadcastPhase('break');
        playSound('whistle-long');
        showInterlude(/^Перерыв/.test(event.text) ? halftimeHtml(m, playedSim) : extraTimeHtml(m, playedSim), 6000, () => {
            setBroadcastPhase(playedSim.phase === 'extra' ? 'extra' : 'live');
            startCenterRestart(playedSim, playedSim.periodKick);
        });
    }

    function finishLeg(lastSim, delay) {
        holdMatch();
        later(() => {
            if (pitch.path.length) return finishLeg(lastSim, 16);
            updateScoreboard(m);
            playSound('whistle-end');
            stopCrowd();
            if (m.legs === 2 && lastSim.leg === 1) {
                addMatchEvent(m, lastSim.format.regulation, 'half', `Конец 1-го матча: ${m.leg1.t1}:${m.leg1.t2}`, null);
                setBroadcastPhase('leg-break');
                showInterlude(legBreakHtml(m, lastSim), 7000, () => {
                    sim = prepareLeg(m, 2);
                    cm.trailed = { team1: false, team2: false };
                    updateScoreboard(m);
                    setText('match-time', '00′');
                    setBroadcastPhase('walkout');
                    playPitchWalkout(sim, kickOff);
                });
                return;
            }
            commentFinal(m, lastSim);
            concludeMatch(m, lastSim, true);
        }, delay);
    }

    simStep = step;
    isPaused = false;
    if (userSide(m)) {
        $('btn-manage-match').style.display = 'flex';
        $('btn-fs-manage').hidden = false;
        $('match-actions').hidden = false;
    }
    $('btn-pause-match').style.display = 'flex';
    setPauseLabel(false);
    holdMatch();
    setBroadcastPhase('walkout');
    startCrowd();
    playPitchWalkout(sim, () => {
        if (m.isFinal) showFinalCeremony(m, sim, kickOff);
        else kickOff();
    });
}

// ----- Быстрый результат: тот же движок, но без показа по минутам -----
function instantResult(m) {
    const legs = [];
    let sim = currentSim;
    while (true) {
        sim.runToEnd();
        legs.push(sim);
        if (m.legs === 2 && sim.leg === 1) { sim = new MatchSimulation(m, 2); highlights.sims.push(sim); }
        else break;
    }
    currentSim = sim;

    buildHighlightsFromSims(legs); // голы для обзора: атаки восстанавливаются по данным движка
    legs.forEach(s => {
        const prefix = m.legs === 2 ? `[${s.leg}-й матч] ` : '';
        s.events.forEach(e => showSimEvent(m, e, prefix, s.leg));
        if (m.legs === 2) addMatchEvent(m, s.minuteLabel() + '′', 'half',
            `${s.leg}-й матч: ${m.team1.name} ${s.score.t1}:${s.score.t2} ${m.team2.name}`, null, '', null, s.leg);
    });

    renderPlayers(sim);
    renderLineups(sim);
    renderSubstitutions(sim);
    updateStatsDisplay(sim);
    updateScoreboard(m);
    setText('match-stage-info', legLabel(m, sim.leg));
    setText('match-time', (m.extraTime?gameFormat().fullTime:gameFormat().regulation)+'′');
    later(() => concludeMatch(m, sim), 600);
}

// После основного (и дополнительного) времени: либо пенальти, либо сразу итог.
// Серия всегда показывается наглядно (js/ui/shootout.js); в карьере за свою команду углы выбирает игрок.
function concludeMatch(m, sim, live = false) {
    if (!needsShootout(m)) { finishMatch(m, winnerByScore(m)); return; }
    addMatchEvent(m, '', 'penalties', 'Серия пенальти!', null);
    setBroadcastPhase('penalties');
    const done = result => { applyShootout(m, result); finishMatch(m, result.winner); };
    playShootout(m, sim, humanSides(m).length > 1 ? 'both' : userSide(m), done);
}

// ----- Завершение матча -----
let lastFinishedMatch = null;

async function finishMatch(m, winner) {
    stopMatchTimers();
    closeMatchReplay(false);
    analystCard?.remove();
    analystCard = null;
    completeMatch(m, winner);

    const agg = m.aggregateScore;
    const prefix = m.isFinal ? '🏆 ФИНАЛ | ' : (m.legs === 2 ? `(${m.leg1.t1}:${m.leg1.t2}, ${m.leg2.t1}:${m.leg2.t2}) | ` : '');
    const et = m.extraTime ? ' (д.в.)' : '';
    const pen = m.penalties.kicks.length ? ` (пен. ${m.penalties.t1}:${m.penalties.t2})` : '';
    const outcome = qualificationOutcome(m, winner);
    const text = m.world?.carry!=null&&winner
        ? `${agg.t1}:${agg.t2}${et}${pen} · По сумме двух встреч побеждает ${winner.name}`
        : winner
        ? `${prefix}${winner.name} победил ${agg.t1}:${agg.t2}${et}${pen}${outcome ? ' · ' + winner.name + ' ' + outcome : ''}`
        : `${prefix}Ничья ${agg.t1}:${agg.t2}${m.stage === 'group' ? ' (по 1 очку)' : ''}`;
    addMatchEvent(m, 'FT', 'finish', text, null);
    if (currentSim && currentSim.match === m) {
        // Пара из двух матчей — итоги за обе игры
        const view = m.legs === 2 ? (combinedView(highlights.sims.filter(s => s.match === m)) || currentSim) : currentSim;
        updateStatsDisplay(view);
        renderSubstitutions(view);
        renderLineups(view);
        renderShotMap(view);
        renderPassMap(view);
        showManOfTheMatch(m, view);
        setText('stats-title', view.combined ? 'Статистика · сумма двух матчей' : 'Статистика');
    }
    updateScoreboard(m);
    buildHighlightsFromSims(highlights.sims); // страховка: незаписанные голы восстанавливаются
    archiveMatchHighlights(m);
    showHighlightsButton();
    if (!m.cup) humanTeams().filter(t => m.involves(t) && isEliminated(t)).forEach(t =>
        addMatchEvent(m, '', 'finish', isDuo() ? `😔 «${t.name}» (${humanLabel(t)}) выбывает из турнира` : '😔 Ваша команда выбыла из турнира', null));

    setBroadcastPhase('finished');
    setMatchInProgress(false);
    renderMatchOutcome(m);
    $('match-actions').hidden = false;
    setVisible(['btn-close-match', 'btn-share-match'], true);
    lastFinishedMatch = m;
    if(m.stage==='friendly'){
        const again=$('btn-next-match');
        again.style.display='flex';
        if(m.world)return WorldCentre.finish(m,again);
        again.title='Сыграть этими же командами ещё раз';
        again.innerHTML='<span class="btn-text">Реванш</span>';
        again.onclick=launchFriendly;
        return;
    }

    // В карьере остальные матчи этого тура (в плей-офф — раунда) досчитываются автоматически
    if (isCareer() && m.cup) {
        playCupAI();     // остальные матчи раунда кубка
        advanceCup();    // жеребьёвка следующего раунда (или кубок разыгран)
        cupMatchOutcome(m, winner);
    } else if (hasHumans()) {
        const md = m.matchday ?? Infinity;
        const other=om=>!isUserMatch(om)&&(om.matchday??0)<=md;
        if(state.matches.some(om=>!om.isFinished&&other(om)))
            await calculateGames(remainingSchedule(other),'Остальные матчи тура');
    }
    if (state.cup) catchUpCup();
    saveGame();

    const btn = $('btn-next-match');
    const cupNext = state.cup ? userCupMatch() : null;
    const nextMatch = cupNext || state.matches.find(x => !x.isFinished && (!hasHumans() || isUserMatch(x)));
    btn.style.display = 'flex';
    if (cupNext) {
        btn.innerHTML = `<span class="btn-icon">🏆</span><span class="btn-text">${cupNext.roundName}</span>`;
        btn.onclick = () => openMatch(cupNext);
    } else if (hasHumans() && state.userTeamEliminated) {
        btn.innerHTML = '<span class="btn-icon">🤖</span><span class="btn-text">Досимулировать турнир</span>';
        btn.onclick = finishOnScreen;
    } else if (nextMatch) {
        // Следующий матч — сразу, хоть в группе, хоть в плей-офф
        const who = isDuo() ? humanTeams().filter(t => nextMatch.involves(t)).map(humanLabel).join(' и ') : '';
        btn.innerHTML = `<span class="btn-icon">➡️</span><span class="btn-text">Следующий матч${who ? ' · ' + who : ''}</span>`;
        btn.title = `${nextMatch.team1.name} — ${nextMatch.team2.name} · ${nextMatch.roundName}`;
        btn.onclick = () => openMatch(nextMatch);
    } else {
        // Этап доигран: дальше — жеребьёвка следующего этапа (её видно в сетке) или итоги турнира
        const toPlayoff = (state.settings.mode === 'league' && isLeagueWithPlayoff()) || state.settings.mode === 'groups';
        btn.innerHTML = state.settings.stageOnly ? '<span class="btn-text">Итоги этапа →</span>'
            : isTournamentDecider() ? '<span class="btn-icon">🏆</span><span class="btn-text">Итоги турнира</span>'
            : `<span class="btn-icon">➡️</span><span class="btn-text">${toPlayoff ? 'К плей-офф' : 'Следующий раунд'}</span>`;
        btn.onclick = goToNextStage;
    }
    afterMatchExtras(m, winner); // достижения и пресс-конференция (awards.js)
}

function initMatchScreen() {
    $('touch-pause').onclick = togglePause;
    $('touch-squad').onclick = openManagePanel;
    $('touch-full').onclick = toggleFieldFullscreen;
    $('live-player-chances').addEventListener('toggle', e => {
        if (e.currentTarget.open && chanceView) updateLivePlayerChances(chanceView);
    });
    $('btn-sim-match').onclick = () => beginMatch(startSimulation);
    $('btn-instant-match').onclick = () => beginMatch(instantResult);
    $('btn-close-match').onclick = () => state.activeMatch?.world?WorldCentre.back():state.settings.quickMatch?goHome():openDashboard();
    $('btn-share-match').onclick = () => shareMatch(lastFinishedMatch);
    $('btn-share-tournament').onclick = shareTournament;
    document.querySelector('#screen-match .btn-back').onclick = async () => {
        if (await confirmMatchExit()) state.activeMatch?.world?WorldCentre.back():state.settings.quickMatch?openFriendly():openDashboard();
    };
    $('btn-fs-manage').onclick = $('btn-manage-match').onclick = openManagePanel;
    $('btn-pause-match').onclick = togglePause;
    $('btn-highlights').onclick = () => openMatchReplay(highlights.goals);
    $('btn-broadcast-moments').onclick = () => {
        const open = $('broadcast-moments').hidden;
        if (matchMedia('(orientation:portrait)').matches) setPref('portraitMoments',open);
        setBroadcastMoments(open);
    };
    $('btn-collapse-moments').onclick = () => {
        if (matchMedia('(orientation:portrait)').matches) setPref('portraitMoments',false);
        setBroadcastMoments(false);
        $('btn-broadcast-moments').focus();
    };
    document.addEventListener('keydown', e => { if (e.code === 'Space' && simStep && screens.match.classList.contains('active') && !e.target.closest('input, textarea, select, button')) { e.preventDefault(); togglePause(); } });
    $('btn-manage-sub').onclick = doManualSub;
    $('btn-manage-resume').onclick = resumeMatch;
    $('manage-autosubs').onchange = e => { if (currentSim) currentSim.sides[userSide(currentSim.match)].autoSubs = e.target.checked; };

    if ($('btn-hl-mode')) { $('btn-hl-mode').onclick = toggleHlMode; renderHlToggle(); }
    const speed = $('match-speed');
    speed.max = MATCH_SPEEDS.length-1;
    speed.addEventListener('input', () => setMatchSpeed(MATCH_SPEEDS[speed.value]));
    speed.addEventListener('change', () => setMatchSpeed(MATCH_SPEEDS[speed.value], true));
    setMatchSpeed(prefs.speed);
    document.querySelectorAll('[data-speed-step]').forEach(button => {
        button.onclick = () => setMatchSpeed(MATCH_SPEEDS[MATCH_SPEEDS.indexOf(currentMatchSpeed) + Number(button.dataset.speedStep)], true);
    });
    $('broadcast-filters').addEventListener('click', event => {
        const button = event.target.closest('[data-feed]');
        if (button) setMatchFeed(button.dataset.feed);
    });
    document.addEventListener('visibilitychange', () => {
        pitch.lastTs = 0;
        if (!simStep) return;
        syncMatchClock();
        if (!matchClockRunning) stopCrowd(); else startCrowd();
    });
}

// ----- Кнопка паузы: остановить и продолжить живой матч одним нажатием -----
function setPauseLabel(paused) {
    $('football-field').classList.toggle('match-paused',paused);
    const b = $('btn-pause-match');
    b.innerHTML = paused ? '<span aria-hidden="true">▶</span><span class="btn-text">Продолжить</span>' : '<span aria-hidden="true">⏸</span><span class="btn-text">Пауза</span>';
    setMatchInProgress(matchInProgress);
}

function togglePause() {
    if (!simStep) return;
    if (interludeOn || replayPaused || $('manage-overlay').style.display === 'flex') return;
    isPaused = !isPaused;
    pitch.lastTs = 0;
    syncMatchClock();
    if (!matchClockRunning) stopCrowd(); else startCrowd();
    setPauseLabel(isPaused);
}

// ===== Паузы-заставки внутри живого матча: перерыв, доп. время, между матчами пары, пенальти =====
function holdMatch() {
    interludeOn = true;
    setMatchInProgress(matchInProgress);
    syncMatchClock();
}

function releaseMatch() {
    interludeOn = false;
    $('interlude').style.display = 'none';
    setMatchInProgress(matchInProgress);
    syncMatchClock();
    if (matchClockRunning) startCrowd();
}

// Заставка поверх поля; продолжение — кнопкой или само через autoMs (быстрее на высокой скорости)
function showInterlude(html, autoMs, onDone, onClose) {
    cancelInterlude?.();
    const el = $('interlude');
    const wait = Math.round(autoMs * Math.max(0.35, Math.min(1, getMatchInterval() / 800)));
    el.innerHTML = `<div class="il-card">${html}<button type="button" class="btn-primary il-go">▶ Продолжить <small class="il-timer"></small></button></div>`;
    el.style.display = 'flex';
    let left = Math.ceil(wait / 1000), done = false;
    const tick = setInterval(() => { left--; const t = el.querySelector('.il-timer'); if (t) t.textContent = left > 0 ? `(${left})` : ''; }, 1000);
    cancelInterlude = () => {
        done = true;
        clearInterval(tick);
        clearTimeout(auto);
        cancelInterlude = null;
        el.style.display = 'none';
        onClose?.();
    };
    const finish = () => { if (!done) { cancelInterlude(); onDone(); } };
    const auto = setTimeout(finish, wait);
    el.querySelector('.il-timer').textContent = `(${left})`;
    el.querySelector('.il-go').onclick = finish;
}

function goalsListHtml(sim) {
    const goals = sim.events.filter(e => e.type === 'goal');
    if (!goals.length) return '<div class="il-goals muted">Без голов</div>';
    const row = side => goals.filter(g => g.side === side).map(g => `<div>⚽ ${escapeHtml(shortName(g.player ? g.player.name : ''))} ${g.minute}'</div>`).join('');
    return `<div class="il-goals"><div>${row('team1')}</div><div class="right">${row('team2')}</div></div>`;
}

function statsLineHtml(sim) {
    const s = sim.stats;
    const line = (label, a, b) => `<div class="il-stat"><b>${a}</b><span>${label}</span><b>${b}</b></div>`;
    return `<div class="il-stats">${line('Владение', s.possession.team1 + '%', s.possession.team2 + '%')}${line('Удары (в створ)', `${s.shots.team1} (${s.shotsOnTarget.team1})`, `${s.shots.team2} (${s.shotsOnTarget.team2})`)}${line('xG', s.xg.team1.toFixed(2), s.xg.team2.toFixed(2))}</div>`;
}

function scoreHeadHtml(m, t1, t2, note = '') {
    return `<div class="il-score">${crestHtml(m.team1, 'lg')}<div><b>${t1} : ${t2}</b>${note ? `<small>${note}</small>` : ''}</div>${crestHtml(m.team2, 'lg')}</div>
        <div class="il-names"><span>${escapeHtml(m.team1.name)}</span><span>${escapeHtml(m.team2.name)}</span></div>`;
}

function halftimeHtml(m, sim) {
    return `<div class="il-kicker">Перерыв</div>${scoreHeadHtml(m, sim.score.t1, sim.score.t2, sim.phase === 'extra' ? sim.minute+' мин' : '1-й тайм')}${goalsListHtml(sim)}${statsLineHtml(sim)}${halftimeMapsHtml(sim)}`;
}

function extraTimeHtml(m, sim) {
    return `<div class="il-kicker">Дополнительное время</div>${scoreHeadHtml(m, m.aggregateScore.t1, m.aggregateScore.t2, 'ничья после '+sim.format.regulation+' мин')}
        <div class="il-text">Два тайма по ${sim.format.extraHalf} минут.${sim.format.futsal?' Фолы второго тайма сохраняются. Тайм-аутов нет.':''} Если ничья сохранится — серия пенальти.</div>`;
}

function legBreakHtml(m, sim) {
    const home2 = m.team2;
    return `<div class="il-kicker">1-й матч завершён</div>${scoreHeadHtml(m, m.leg1.t1, m.leg1.t2, 'первая игра')}${goalsListHtml(sim)}
        <div class="il-text">Ответный матч — на поле «${escapeHtml(home2.name)}». По сумме двух игр: ${m.leg1.t1}:${m.leg1.t2}.</div>`;
}

// Празднование гола: живой матч ждёт, пока игроки радуются (пауза пользователя и заставки важнее)
function startCenterRestart(sim, side, celebrate = 0) {
    const buttons = ['touch-squad','btn-manage-match','btn-fs-manage'].map($);
    buttons.forEach(b => b.disabled = true);
    pitch.msPerMinute = getMatchInterval();
    pitch.restart = { side, celebrate, elapsed: 0, done() {
        buttons.forEach(b => b.disabled = false);
        if (!simStep || currentSim !== sim) return;
        setBroadcastPhase(sim.phase === 'extra' ? 'extra' : 'live');
        nextMatchBeat = 0;
        releaseMatch();
    }};
    setBroadcastPhase('restart');
    syncMatchClock();
}

function holdForCelebration(ms) {
    if (!simStep || interludeOn || celebrating) return;
    celebrating = true;
    syncMatchClock();
    later(() => {
        celebrating = false;
        syncMatchClock();
        if (matchClockRunning) startCrowd();
    }, ms);
}

// ----- Аналитик на скамейке: подсказка по ходу матча -----
// Карточка над полем: «Применить» меняет тактику; если совет точный — 15 минут команда играет заметно лучше.
let analystCard = null;
function offerAnalystHint(sim) {
    const side = userSide(sim.match);
    if (analystCard && (!analystCard.isConnected || analystCard._sim !== sim)) { analystCard.remove(); analystCard = null; }
    if (!side || analystCard) return;
    const s = sim.sides[side];
    if (s.lastHintMinute != null && sim.minute - s.lastHintMinute < 10) return;
    const hint = sim.analystHint(side);
    if (!hint) return;
    s.lastHintMinute = sim.minute;
    const host = $('field-hud') || $('football-field');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'analyst-card';
    el.innerHTML = `<div class="an-head">📊 Аналитик <span class="muted">${sim.minute}'</span></div>
        <div class="an-text">${escapeHtml(hint.text)}</div>
        <div class="an-actions"><button type="button" class="an-apply">Применить</button><button type="button" class="an-skip">Не сейчас</button></div>`;
    host.appendChild(el);
    analystCard = el;
    el._sim = sim;
    const close = () => { if (analystCard === el) analystCard = null; el.remove(); };
    const timer = later(() => { sim.dismissHint(side, hint); close(); }, Math.max(9000, getMatchInterval() * 8));
    el.querySelector('.an-apply').onclick = () => {
        clearTimeout(timer);
        pendingTimers.delete(timer);
        if (currentSim !== sim || sim.isOver) { close(); return; }
        sim.newEvents = [];
        sim.applyAdvice(side, hint);
        achCount('hints');
        if (hint.apply.style) getSquad(s.team).style = hint.apply.style;
        sim.newEvents.forEach(ev => showSimEvent(sim.match, ev));
        renderLineups(sim);
        el.querySelector('.an-text').textContent = '✓ Команда перестроилась — 15 минут ждём эффекта.';
        el.querySelector('.an-actions').remove();
        el.classList.add('applied');
        later(close, 2600);
    };
    el.querySelector('.an-skip').onclick = () => { clearTimeout(timer); pendingTimers.delete(timer); sim.dismissHint(side, hint); close(); };
}

// ----- Поле на весь экран: настоящий полноэкранный режим, а где его нет (iPhone) — растягиваем поле поверх страницы -----
function fieldBox() { return $('match-broadcast'); }
function nativeFullscreenElement() { return document.fullscreenElement || document.webkitFullscreenElement; }
function isFieldFullscreen() {
    const box = fieldBox();
    return !!box && (nativeFullscreenElement() === box || box.classList.contains('pseudo-fs'));
}

let fullscreenRequest = 0;
let fullscreenPending = false;

function enterFieldFullscreen() {
    const box = fieldBox();
    if (!box || fullscreenPending || !screens.match.classList.contains('active')) return;
    const request = ++fullscreenRequest;
    const pseudo = () => {
        if (request !== fullscreenRequest) return;
        fullscreenPending = false;
        if (!screens.match.classList.contains('active')) return;
        box.classList.add('pseudo-fs');
        updateFullscreenControls();
    };
    if (window.InstalledGame?.platform || (!box.requestFullscreen && !box.webkitRequestFullscreen)) { pseudo(); return; }
    fullscreenPending = true;
    try {
        const result = box.requestFullscreen ? box.requestFullscreen({ navigationUI: 'hide' }) : box.webkitRequestFullscreen();
        if (result?.then) result.then(() => {
            if (request !== fullscreenRequest) { if (nativeFullscreenElement() === box) exitFieldFullscreen(); return; }
            fullscreenPending = false;
            updateFullscreenControls();
        }, pseudo);
        else later(() => { if (request === fullscreenRequest && fullscreenPending) pseudo(); }, 500);
    } catch (error) { pseudo(); }
}

function exitFieldFullscreen() {
    const box = fieldBox();
    fullscreenRequest++;
    fullscreenPending = false;
    box?.classList.remove('pseudo-fs');
    if (nativeFullscreenElement() === box) {
        if (document.exitFullscreen) document.exitFullscreen().catch(updateFullscreenControls);
        else document.webkitExitFullscreen?.();
    }
    updateFullscreenControls();
}

function toggleFieldFullscreen() { isFieldFullscreen() ? exitFieldFullscreen() : enterFieldFullscreen(); }

function updateFullscreenControls() {
    const on = isFieldFullscreen();
    const box = fieldBox();
    if (on && !box.classList.contains('fs-on') && matchMedia('(orientation:portrait) and (min-height:720px)').matches) {
        setBroadcastMoments(prefs.portraitMoments !== false);
    }
    box?.classList.toggle('fs-on', on);
    const moments = $('broadcast-moments');
    if (on && moments.parentElement !== $('broadcast-frame')) $('broadcast-frame').append(moments);
    if (!on && moments.parentElement !== $('field-viewport')) $('field-viewport').append(moments);
    const panel = $('manage-overlay');
    if (on && panel.parentElement !== box) box.append(panel);
    if (!on && panel.parentElement === box) document.body.append(panel);
    document.body.classList.toggle('fs-lock', box?.classList.contains('pseudo-fs') || false);
    $('btn-broadcast-moments').hidden = !on;
    $('btn-air-stats').hidden = !on;
    $('air-stats').hidden = prefs.airStats === false;
    $('btn-air-stats').setAttribute('aria-pressed',String(prefs.airStats !== false));
    if (window.InstalledGame?.platform) InstalledGame.syncDisplay();
    if (!on) setBroadcastMoments(false);
    const label = on ? 'Выйти из полноэкранного режима' : 'На весь экран';
    for (const button of [$('btn-fullscreen'), $('btn-replay-fullscreen')].filter(Boolean)) {
        button.textContent = on ? '⤢' : '⛶';
        button.title = `${label} (F)`;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-pressed', String(on));
    }
}

(function initFieldFullscreen() {
    $('btn-air-stats')?.addEventListener('click', () => {
        setPref('airStats', prefs.airStats === false);
        updateFullscreenControls();
    });
    $('btn-fullscreen')?.addEventListener('click', toggleFieldFullscreen);
    const changed = () => {
        if (nativeFullscreenElement() === fieldBox()) fullscreenPending = false;
        updateFullscreenControls();
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    document.addEventListener('keydown', e => {
        if (/^[fа]$/i.test(e.key) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey
            && !e.target.closest?.('input, textarea, select, [contenteditable]') && screens.match.classList.contains('active')) {
            e.preventDefault();
            toggleFieldFullscreen();
        }
        if (e.key === 'Escape' && !e.defaultPrevented && fieldBox()?.classList.contains('pseudo-fs')) exitFieldFullscreen();
    });
})();

// ----- Церемония финала после выхода команд -----
function finalCeremonyHtml(m, sim) {
    const side = sd => {
        const s = sim.sides[sd];
        const cap = s.onPitch.find(p => p.number === s.captain);
        return `<div class="fc-team ${sd}">
            <div class="fc-crest">${crestHtml(s.team, 'lg')}</div>
            <b>${escapeHtml(s.team.name)}</b>
            <div class="fc-xi">${s.onPitch.map((p, i) => `<span style="--d:${0.15 * i + 0.4}s">${p.number} ${escapeHtml(p.name.split(' ').slice(-1)[0])}${p.number === s.captain ? ' ©' : ''}</span>`).join('')}</div>
            ${cap ? `<small class="muted">капитан — ${escapeHtml(cap.name)}</small>` : ''}
        </div>`;
    };
    const cupTitle = (typeof formatLabel === 'function' ? formatLabel(state.settings).split(',')[0] : '') || 'Финал';
    return `<div class="il-kicker">Финал · церемония</div>
        <div class="fc-trophy">🏆</div>
        <div class="fc-title">${escapeHtml(String(cupTitle).replace(/^[^А-Яа-яA-Za-z]+/, ''))}</div>
        <div class="fc-teams">${side('team1')}<div class="fc-vs">VS</div>${side('team2')}</div>`;
}

function showFinalCeremony(m, sim, onDone) {
    if (!simStep) return;
    stopCrowd();
    const stopAnthem = playAnthem();
    showInterlude(finalCeremonyHtml(m, sim), 6500, onDone, () => stopAnthem?.());
}

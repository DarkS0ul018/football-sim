// ===== ЭКРАНЫ ПОДГОТОВКИ: настройки, выбор команды, список участников =====

let careerTeamsPool = []; // команды, показанные на экране выбора (в карьере турнир играется именно ими)
let pickedTeamName = null;

function readSettings() {
    return {
        count: parseInt($('team-count').value),
        mode: $('tournament-mode').value,
        teamType: $('team-type').value,
        gameMode: $('game-mode').value,
        simMode: $('sim-mode').value,
        groupLegs: parseInt($('group-legs').value),
        playoffLegs: parseInt($('playoff-legs').value),
        playoffSize: parseInt($('playoff-size').value),
        teamPick: $('team-pick').value
    };
}

function validateSettings() {
    const { count, mode, teamType, playoffSize } = readSettings();
    const warning = $('warning-msg');
    const startBtn = $('btn-start');
    const maxTeams = getTeamsData(teamType).names.length;
    $('playoff-size-group').style.display = mode === 'leaguePlayoff' ? 'block' : 'none';

    let error = null;
    if (mode === 'leaguePlayoff' && count >= 8 && playoffSize > count / 2) {
        error = `⚠️ В плей-офф может выйти не больше половины участников (${count / 2})`;
    }
    if (mode === 'leaguePlayoff' && count < 8) error = '⚠️ Для чемпионата с плей-офф нужно минимум 8 команд';
    if (error) {
        warning.style.display = 'block';
        warning.innerText = error;
        startBtn.disabled = true;
        startBtn.style.opacity = '0.5';
        return false;
    }
    const isPowerOfTwo = count >= 2 && (count & (count - 1)) === 0;
    if (count > maxTeams) error = `⚠️ Максимум ${maxTeams} команд для этого типа`;
    else if (mode === 'knockout' && !isPowerOfTwo) error = '⚠️ Сразу плей-офф: нужно 4, 8, 16 или 32 команды';
    else if (mode === 'groups' && !getGroupFormat(count)) error = '⚠️ Для групп: 8, 12, 16, 24 или 32 команды';
    else if (mode === 'league' && (count < 4 || count % 2)) error = '⚠️ Для лиги нужно чётное число команд';

    warning.style.display = error ? 'block' : 'none';
    warning.innerText = error || '';
    startBtn.disabled = !!error;
    startBtn.style.opacity = error ? '0.5' : '1';
    return !error;
}

// ----- Продолжение сохранённого турнира (последнее из «Моих сохранений») -----
function latestSlot() {
    return readSlotIndex()[0] || null;
}

function renderResumeCard() {
    const card = $('resume-card');
    const s = latestSlot();
    if (!s) { card.style.display = 'none'; return; }
    setText('resume-title', s.title);
    setText('resume-details', s.details);
    card.style.display = 'block';
}

// Открыть слот: идущий турнир — к сетке, серия между турнирами — к её экрану
function resumeTournament(id) {
    const slotId = typeof id === 'string' ? id : (latestSlot() || {}).id;
    if (!slotId) return;
    if (loadGame(slotId)) { openDashboard(); return; }
    const slot = readSlot(slotId);
    if (slot && !slot.tournament && SERIES_TYPES[slot.series?.type]) { currentSlotId = slotId; openSeries(); return; }
    notify('Не удалось открыть сохранение. Его можно выгрузить из настроек.');
}

async function discardSave(id) {
    const slotId = typeof id === 'string' ? id : (latestSlot() || {}).id;
    if (!slotId) return;
    const s = readSlotIndex().find(x => x.id === slotId);
    if (!(await askConfirm(`Удалить «${s ? s.title : 'сохранение'}»? Продолжить будет нельзя.`, { ok: 'Удалить', danger: true }))) return false;
    if (!deleteSlot(slotId)) return false;
    renderResumeCard();
    renderMobileNav();
    return true;
}

// ----- Старт -----
async function onStartClick() {
    if (!validateSettings()) return;
    const settings = readSettings();
    startNewSlot(); // новый турнир — новое сохранение, прежние остаются в «Моих сохранениях»
    // Участники: случайно или на выбор
    if (settings.teamPick === 'manual') {
        openParticipantPicker(settings, pool => proceedWithPool(settings, pool));
    } else {
        // Сборные, в карьере и вдвоём: выбрать можно любую сборную турнира, лишние соперники отсеются после выбора
        const nationPick = isNationCupType(settings.teamType) && settings.gameMode !== 'simulator';
        proceedWithPool(settings, pickRandomTeams(settings.teamType, nationPick ? getTeamsData(settings.teamType).names.length : settings.count));
    }
}

// Дальше: в карьере — выбор своей команды из участников, иначе — сразу турнир
function proceedWithPool(settings, pool) {
    if (settings.gameMode === 'career' || settings.gameMode === 'duo') showTeamSelect(settings, pool);
    else startTournament(settings, pool, null);
}

function startTournament(settings, teamsPool, userTeamName) {
    try { createTournament(settings, teamsPool, userTeamName); }
    catch (error) {
        if (!(error instanceof TournamentFormatError)) throw error;
        notify(error.message);
        return false;
    }
    saveGame();
    renderTeamsList();
    showScreen('teamsList');
    return true;
}

// ----- Выбор команды в карьере -----
// «Вдвоём»: команды выбирают по очереди — firstPick — команда Игрока 1 (на втором шаге)
function showTeamSelect(settings, pool, firstPick = null) {
    careerTeamsPool = [...(pool || pickRandomTeams(settings.teamType, settings.count))].sort((a, b) => b.rating - a.rating);
    pickedTeamName = null;
    const duo = settings.gameMode === 'duo';
    const step = duo ? (firstPick ? 2 : 1) : 0;
    const head = document.querySelector('#screen-team-select .screen-header');
    head.querySelector('.kicker').textContent = duo ? 'Вдвоём' : 'Карьера';
    head.querySelector('h1').innerHTML = duo ? `<span class="duo-tag p${step}">Игрок ${step}</span> выбирает команду` : 'Выберите команду';
    head.querySelector('.subtitle').textContent = duo
        ? (step === 1 ? 'Каждый управляет своей командой: состав, тактика, решения по ходу матча. Ходите по очереди на одном устройстве.'
                      : `Игрок 1 играет за «${firstPick}». Теперь выбор Игрока 2.`)
        : 'Вы будете управлять только ею: состав, тактика, решения по ходу матча.';

    const list = $('team-select-list');
    list.innerHTML = '';
    careerTeamsPool.forEach(teamData => {
        const card = document.createElement('div');
        const taken = firstPick === teamData.name;
        card.className = `team-select-card ${taken ? 'taken' : ''}`;
        card.innerHTML = `<span class="team-emoji">${crestHtml(teamData, 'lg')}</span><h3>${teamData.name}</h3><div class="rating">Рейтинг: ${teamData.rating}</div>${taken ? '<div class="duo-tag p1">Игрок 1</div>' : ''}`;
        if (taken) { list.appendChild(card); return; }
        card.onclick = () => {
            list.querySelectorAll('.team-select-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            pickedTeamName = teamData.name;
        };
        list.appendChild(card);
    });

    const btn = document.createElement('button');
    btn.className = 'btn-primary btn-glow';
    btn.style.marginTop = '20px';
    btn.innerHTML = '<span class="btn-icon">✅</span><span class="btn-text">Далее →</span>';
    btn.onclick = () => {
        if (!pickedTeamName) { notify('⚠️ Выберите команду'); return; }
        if (step === 1) { showTeamSelect(settings, careerTeamsPool, pickedTeamName); return; }
        const picks = step === 2 ? [firstPick, pickedTeamName] : [pickedTeamName];
        startTournament(settings, trimPool(careerTeamsPool, picks, settings.count), step === 2 ? picks : pickedTeamName);
    };
    list.appendChild(btn);
    showScreen('teamSelect');
}

// ----- Список участников -----
function renderTeamsList() {
    renderEuroPots($('entry-euro-pots'));
    const container = $('teams-list-container');
    const sorted = [...state.teams].sort((a, b) => b.rating - a.rating);
    container.innerHTML = sorted.map((team, index) => {
        const ratingClass = team.rating >= 90 ? 'rating-high' : (team.rating < 80 ? 'rating-low' : 'rating-medium');
        const isUser = isHuman(team);
        return `
            <div class="team-list-item ${isUser ? 'user-team' : ''}" data-team-id="${team.id}">
                <span class="team-num">${index + 1}.</span>
                <div class="team-info">
                    <span class="team-emoji">${crestHtml(team)}</span>
                    <span class="team-name">${team.name}${isUser ? (isDuo() ? ` <span class="duo-tag p${humanIndex(team) + 1}">${humanLabel(team)}</span>` : ' ⚽') : ''}</span>
                </div>
                <span class="team-rating ${ratingClass}">${team.rating}</span>
                <span class="team-badge">${getRatingBadge(team.rating)}</span>
            </div>`;
    }).join('');
}

// ----- Зал славы -----
function renderHall() {
    const hall = readHall();
    const card = $('hall-card');
    setText('hall-count', `· турниров: ${hall.tournaments.length}`);
    const crest = (t) => t ? `${crestHtml(t)} ${t.name}` : '—';
    const titles = Object.entries(hall.titles).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const r = hall.records;
    const tab = hallTab;
    const row = (left, right) => `<div class="hall-row"><span>${left}</span><b>${right}</b></div>`;
    const people = (by, label) => {
        const list = allTimeLeaders(hall, by);
        return list.length ? list.map((p, i) => row(`${i + 1}. ${escapeHtml(p.name)} <small class="muted">${escapeHtml(p.team)} · ${p.matches} матч.</small>`,
            by === 'total' ? `${p.goals + p.assists}` : `${p[by]}`)).join('') : `<div class="muted">Пока нет данных — сыграйте турнир.</div>`;
    };
    const top5 = (list, unit) => (list || []).length ? list.map((x, i) => row(`${i + 1}. ${escapeHtml(x.text)} <small class="muted">${escapeHtml(x.where || '')}</small>`, `${x.value} ${unit}`)).join('')
        : '<div class="muted">Пока нет</div>';
    const historyKinds = [
        ['all', 'Все'], ['ucl', 'Лига чемпионов'], ['uel', 'Лига Европы'], ['uecl', 'Лига конференций'],
        ['euro', 'ЧЕ'], ['worldcup', 'ЧМ'], ['copa', 'Кубок Америки'], ['clubwc', 'Клубный ЧМ'],
        ['rpl', 'РПЛ'], ['fnl', 'Первая лига'], ['ruscup', 'Кубок России'],
        ['superru', 'Суперкубок России'], ['superuefa', 'Суперкубок УЕФА'],
        ...Object.keys(TOP5_LEAGUES).map(id => [id, HISTORY_COMPETITIONS[id]])
    ];
    const recent = hall.tournaments.filter(t => hallHistoryFilter === 'all' || historyCompetition(t) === hallHistoryFilter);
    const tabs = { titles: '🏆 Титулы', scorers: '⚽ Бомбардиры', assists: '👟 Ассистенты', matches: '📈 Рекорды', recent: '📜 История турниров' };
    const body = {
        titles: `<h4>Больше всего титулов</h4>${titles.map(([name, n], i) => row(`${i + 1}. ${crest({ name, emoji: (hall.emojis || {})[name] || '' })}`, n)).join('')}
            ${titles.length ? '' : '<div class="muted">Титулы появятся после первого завершённого турнира.</div>'}
            ${Object.keys(hall.byCompetition || {}).length ? `<h4>По турнирам</h4>${Object.entries(hall.byCompetition).map(([comp, teams]) => {
                const best = Object.entries(teams).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${escapeHtml(n)} ${c}`).join(', ');
                return row(escapeHtml(comp), best);
            }).join('')}` : ''}`,
        scorers: `<h4>Бомбардиры всех турниров</h4>${people('goals')}`,
        assists: `<h4>Ассистенты всех турниров</h4>${people('assists')}<h4>Гол + пас</h4>${people('total')}`,
        matches: `<h4>Крупнейшие победы</h4>${top5(hall.bigWins, 'мяча')}
            <h4>Самые результативные матчи</h4>${top5(hall.highScoring, 'гол.')}
            <h4>Больше всего голов за турнир</h4>${top5(hall.bestSeasons, 'гол.')}
            ${!hall.bigWins && r.biggestWin ? `<h4>Ранее</h4>${row('Крупнейшая победа', r.biggestWin.text)}${r.mostGoals ? row('Самый результативный матч', r.mostGoals.text) : ''}${r.topScorer ? row('Бомбардир турнира', r.topScorer.text) : ''}` : ''}`,
        recent: `<div class="hall-history-filters">${historyKinds.map(([k, label]) => `<button type="button" class="hall-filter ${hallHistoryFilter === k ? 'active' : ''}" data-history-filter="${k}">${label}</button>`).join('')}</div>
            ${recent.length ? `<div class="hall-list">${recent.map(t => `
                <div class="hall-row">
                    <span class="muted">${escapeHtml(t.date || '')} · ${escapeHtml(t.format || '')}</span>
                    <span>🥇 ${crest(t.champion)}${t.runnerUp ? ` <span class="muted">· 🥈 ${escapeHtml(t.runnerUp.name)}</span>` : ''}
                    ${t.bronze ? ` <span class="muted">· 🥉 ${escapeHtml(t.bronze.name)}</span>` : ''}</span>
                </div>`).join('')}</div>` : '<div class="muted">В этом разделе пока нет завершённых турниров.</div>'}`
    };
    $('hall-content').innerHTML = `
        <div class="stats-tabs hall-tabs">${Object.entries(tabs).map(([k, l]) => `<button type="button" class="stats-tab ${k === tab ? 'active' : ''}" data-hall="${k}">${l}</button>`).join('')}</div>
        <div class="hall-body">${body[tab]}</div>
        ${hall.tournaments.length ? '<button id="btn-clear-hall" class="btn-secondary hall-clear">🗑️ Очистить зал славы</button>' : ''}`;
    $('hall-content').querySelectorAll('[data-hall]').forEach(b => b.onclick = () => renderHallTab(b.dataset.hall));
    $('hall-content').querySelectorAll('[data-history-filter]').forEach(b => b.onclick = () => {
        hallHistoryFilter = b.dataset.historyFilter;
        renderHall();
    });
    $('btn-clear-hall')?.addEventListener('click', async () => {
        if (!(await askConfirm('Очистить зал славы и историю карьеры?', { ok: 'Очистить', danger: true }))) return;
        clearHall();
        clearCareer();
        renderHall();
    });
}

let hallTab = 'titles';
let hallHistoryFilter = 'all';
function renderHallTab(tab) {
    hallTab = tab;
    renderHall();
}

function initSetupScreens() {
    renderHall();
    ['team-count', 'tournament-mode', 'team-type', 'playoff-size'].forEach(id => $(id).addEventListener('change', validateSettings));
    validateSettings();
    renderResumeCard();

    $('btn-start').addEventListener('click', onStartClick);
    $('btn-resume').addEventListener('click', resumeTournament);
    $('btn-discard-save').addEventListener('click', discardSave);
    $('btn-back-setup').addEventListener('click', () => showScreen(readSettings().teamPick === 'manual' ? 'picker' : 'setup'));
    $('btn-back-teams').addEventListener('click', () => {
        // Турнир ещё не начат — возвращаемся к настройкам без сохранения
        clearSave();
        renderResumeCard();
        if (hasHumans()) showScreen('teamSelect');
        else showScreen(readSettings().teamPick === 'manual' ? 'picker' : 'setup');
    });
    $('btn-start-tournament').addEventListener('click', openDashboard);
}

// ----- Турниры сборных: настоящий формат и без карьеры с трансферами -----
function onTeamTypeChange() {
    const type = $('team-type').value;
    const cup = typeof NATION_CUPS !== 'undefined' ? NATION_CUPS[type] : null;
    const hint = $('team-type-hint');
    const career = $('game-mode').querySelector('option[value="career"]');
    if (cup) {
        // Участников могли поменять в редакторе: берём настоящий размер турнира или ближайший возможный
        const pool = cup.names.length;
        let count = pool >= cup.count ? cup.count : [48, 32, 24, 16, 12, 8].find(n => n <= pool);
        let mode = cup.mode;
        if (!count) { count = pool >= 4 ? 4 : pool; mode = 'knockout'; }
        $('team-count').value = String(count);
        $('tournament-mode').value = mode;
        const fmt = mode === 'groups' ? getGroupFormat(count) : null;
        const extra = pool > count ? ` В списке ${pool} сборных — сыграют ${count}: случайные или «Выбрать самому».` : '';
        hint.textContent = (fmt
            ? `${cup.icon} ${cup.title}: ${count} сборных, ${fmt.groups} групп по 4 → плей-офф` +
              (fmt.thirds ? ` (2 лучших из группы + ${fmt.thirds} лучших третьих)` : ' (по 2 лучших из группы)')
            : `${cup.icon} ${cup.title}: ${count} сборных, сразу плей-офф`) + '.' + extra + ' Формат можно поменять.';
        hint.style.display = 'block';
        career.disabled = false;
        career.textContent = 'Карьера — за одну сборную';
    } else {
        hint.style.display = 'none';
        career.disabled = false;
        career.textContent = 'Карьера — одна команда';
    }
    validateSettings();
}
$('team-type').addEventListener('change', onTeamTypeChange);
onTeamTypeChange();

// Турнир сборных (ЧМ, ЧЕ, Кубок Америки)?
function isNationCupType(type) {
    return typeof NATION_CUPS !== 'undefined' && !!NATION_CUPS[type];
}

// Участников больше, чем мест: выбранные команды остаются, остальные — случайные
function trimPool(pool, keepNames, count) {
    if (pool.length <= count) return pool;
    const keep = pool.filter(t => keepNames.includes(t.name));
    const others = pool.filter(t => !keepNames.includes(t.name)).sort(() => Math.random() - 0.5);
    return [...keep, ...others.slice(0, count - keep.length)];
}

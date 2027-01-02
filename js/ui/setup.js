// ===== ЭКРАНЫ ПОДГОТОВКИ: настройки, выбор команды, список участников =====

let careerTeamsPool = []; // команды, показанные на экране выбора (в карьере турнир играется именно ими)
let pickedTeamName = null;

// Состав поля не зависит от числа участников турнирной сетки.
let tournamentSize=11;
function setTournamentSize(size){
    if(!Object.hasOwn(MATCH_FORMATS,size))return;
    tournamentSize=Number(size);
    const fmt=MATCH_FORMATS[size],root=$('tournament-sizes');
    if(!root.childElementCount){
        root.innerHTML=[11,8,7,5].map(n=>{
            const f=MATCH_FORMATS[n],shape=f.layouts?.[0]||'4-3-3';
            const players=f.shapes[shape].map(([pos,x,y],i)=>
                '<i style="--x:'+Math.min(91,x*1.38)+'%;--y:'+y+'%;--n:'+i+'" class="'+(pos==='GK'?'keeper':'')+'"></i>').join('');
            return '<button type="button" data-format="'+n+'"><span class="size-pitch" aria-hidden="true">'+players+
                '</span><span><b>'+n+' × '+n+'</b><small>'+f.label+'</small></span></button>';
        }).join('');
    }
    for(const btn of root.children)btn.setAttribute('aria-pressed',String(+btn.dataset.format===tournamentSize));
    const details=['2 × '+fmt.half+' мин',fmt.len+' × '+fmt.wid+' м',fmt.rolling?'Обратные замены без лимита':'До 5 замен',
        fmt.rolling?'Без офсайда':'С офсайдом',fmt.kickIn?'Аут ногой':'Аут руками','Пенальти с '+fmt.mark+' м'];
    setText('size-details',details.join(' · '));
    setText('size-extra','При ничьей в решающей игре — 2 × '+fmt.extraHalf+' мин, затем пенальти.');
    $('size-futsal').hidden=!fmt.futsal;
    $('size-options').dataset.format=size;
}
function readSettings() {
    return {
        ...(tournamentSize===11?{}:{formatSize:tournamentSize}),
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
    $('size-extra').hidden=mode==='league';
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
    else if (mode === 'groups' && !getGroupFormat(count)) error = '⚠️ Для групп: 8, 12, 16, 24, 32 или 48 команд';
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
    function renderChoices() {
        const choices = filteredTeams('career', careerTeamsPool);
        list.innerHTML = choices.map(t => {
            const taken = firstPick === t.name;
            return `<button type="button" class="team-select-card ${taken ? 'taken' : ''} ${pickedTeamName === t.name ? 'selected' : ''}"
                data-name="${escapeHtml(t.name)}" ${taken ? 'disabled' : ''}>
                <span class="team-emoji">${crestHtml(t, 'lg')}</span><h3>${escapeHtml(t.name)}</h3>
                <span class="picker-meta">${escapeHtml(t.country)}</span><div class="rating">Рейтинг: ${t.rating}</div>
                ${taken ? '<div class="duo-tag p1">Игрок 1</div>' : ''}</button>`;
        }).join('') || '<div class="muted">Ничего не найдено</div>';
        list.querySelectorAll('.team-select-card:not(:disabled)').forEach(card => card.onclick = () => {
            list.querySelector('.selected')?.classList.remove('selected');
            card.classList.add('selected');
            pickedTeamName = card.dataset.name;
            btn.textContent = pickedTeamName + ' · Далее →';
        });
        list.appendChild(btn);
    }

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
    initTeamFilters('career', careerTeamsPool, renderChoices);
    renderChoices();
    showScreen('teamSelect');
}

// ----- Список участников -----
function renderTeamsList() {
    setText('entrants-format',state.settings.smallTournament?state.settings.title+' · '+state.teams.length+' команд':'Команды отсортированы по рейтингу.');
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
function hallLeaders(by, title) {
    return `<section class="hall-list" data-leaders="${by}">
        <h4>${title} <small role="status"></small></h4>
        <div class="hall-table"></div>
        <button class="btn-secondary" type="button" hidden>Показать ещё</button>
    </section>`;
}

function bindHallLeaders(root, data) {
    const input = root.querySelector('[data-hall-search]');
    if (!input) return;
    const normalize = s => s.toLocaleLowerCase('ru').replaceAll('ё', 'е');
    const cols = [['matches', 'И', 'Матчи'], ['goals', 'Г', 'Голы'], ['assists', 'П', 'Передачи'], ['total', 'Г+П', 'Гол + пас']];
    const page = 25;
    for (const section of root.querySelectorAll('[data-leaders]')) {
        const by = section.dataset.leaders;
        const cells = (tag, render) => cols.map(([key, short, label]) =>
            `<${tag} class="${by === key ? 'hall-sort' : ''}" title="${label}">${render(key, short)}</${tag}>`).join('');
        const value = (p, key) => {
            const n = key === 'total' ? p.goals + p.assists : p[key];
            if (p.incomplete && key !== 'goals') {
                if (!p.matches && key !== 'total') return '—';
                return '≥' + n;
            }
            return n;
        };
        const rows = allTimeLeaders(data, by, Infinity, true).map((p, index) => ({
            p, rank: index + 1, search: normalize(p.name + ' ' + (p.team || ''))
        }));
        const more = section.querySelector('button');
        const panel = section.querySelector('.hall-table');
        let matches, limit;
        function draw() {
            const count = Math.min(matches.length, limit);
            section.querySelector('small').textContent = count + ' из ' + matches.length;
            more.hidden = limit >= matches.length;
            panel.innerHTML = count ? `<table class="hall-leaders" aria-label="${section.querySelector('h4').firstChild.textContent.trim()}">
                <thead><tr><th>Игрок</th>${cells('th', (_, short) => short)}</tr></thead>
                <tbody>${matches.slice(0, count).map(({p, rank}) => `<tr>
                    <th scope="row"><span class="hall-person"><span>${rank}</span><span>${escapeHtml(p.name)}
                    <small>${escapeHtml(p.team || '')}</small></span></span></th>
                    ${cells('td', key => value(p, key))}</tr>`).join('')}</tbody></table>`
                : `<p class="archive-empty">${rows.length ? 'Игрок не найден.' : 'Нет сохранённых данных для этой таблицы.'}</p>`;
        }
        function search() {
            const query = normalize(input.value.trim());
            matches = query ? rows.filter(row => row.search.includes(query)) : rows;
            limit = page;
            draw();
        }
        more.onclick = () => { limit += page; draw(); };
        input.addEventListener('input', search);
        search();
    }
}

function hallRanking(data, tab, emojis = {}) {
    const row = (left, right) => `<div class="hall-row"><span>${left}</span><b>${right}</b></div>`;
    const list = (items, unit) => items?.length ? items.map((x, i) =>
        row(`${i + 1}. ${escapeHtml(x.text)} <small class="muted">${escapeHtml(x.where || '')}</small>`, `${Number(x.value)} ${unit}`)).join('')
        : '<p class="archive-empty">Нет записей по этим фильтрам.</p>';
    if (tab === 'titles') {
        const titles = Object.entries(data.titles || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"));
        const groups = Object.entries(data.byCompetition || {});
        return `<h4>Больше всего титулов</h4>${titles.map(([name, n], i) => row(`${i + 1}. ${archiveTeamLabel({ name, emoji: emojis[name] || '' })}`, Number(n))).join('')}
            ${titles.length ? '' : '<p class="archive-empty">Титулы появятся после первого завершённого турнира.</p>'}
            ${groups.length ? '<h4>По турнирам</h4>' + groups.map(([comp, teams]) => {
                const best = Object.entries(teams).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${escapeHtml(name)} ${Number(n)}`).join(', ');
                return row(escapeHtml(comp), best);
            }).join('') : ''}`;
    }
    const notes = [];
    if (data.earlier) notes.push(`Включены более ранние розыгрыши — ${data.earlier}.`);
    if (data.old.length && ['scorers', 'assists'].includes(tab)) {
        const info = data.recovery;
        if (info.totals) notes.push(`Учтены старые итоги игроков (${info.totals}). В старом архиве сохранялось до 400 имён.`);
        if (info.museum) notes.push('Учтены записи из музея клуба.');
        if (info.partial) notes.push('Для части игроков сохранились только голы лидеров. Прочерк означает отсутствие данных, ≥ — известный минимум.');
        if (info.ambiguous) notes.push('Суммы, которые нельзя разделить по выбранным сезонам или турнирам, исключены.');
        if (!info.totals && !info.museum && !info.partial) notes.push('В старых розыгрышах нет отдельных записей игроков.');
    }
    const partial = notes.length ? `<p class="archive-note">${notes.join(' ')}</p>` : '';
    if (tab === 'scorers' || tab === 'assists') {
        return partial + '<input class="hall-search" data-hall-search type="search" placeholder="Игрок или команда" aria-label="Поиск по игроку или команде">'
            + (tab === 'scorers' ? hallLeaders('goals', 'Бомбардиры')
                : hallLeaders('assists', 'Ассистенты') + hallLeaders('total', 'Гол + пас'));
    }
    const r = data.records || {};
    return `${partial}<h4>Крупнейшие победы</h4>${list(data.bigWins, 'разн.')}
        <h4>Самые результативные матчи</h4>${list(data.highScoring, 'гол.')}
        <h4>Больше всего голов за турнир</h4>${list(data.bestSeasons, 'гол.')}
        ${!data.bigWins?.length && r.biggestWin ? '<h4>Ранее</h4>' + row('Крупнейшая победа', escapeHtml(r.biggestWin.text))
            + (r.mostGoals ? row('Самый результативный матч', escapeHtml(r.mostGoals.text)) : '')
            + (r.topScorer ? row('Бомбардир турнира', escapeHtml(r.topScorer.text)) : '') : ''}`;
}

function renderHall() {
    const hall = readHall();
    setText('hall-count', `· турниров: ${hall.tournaments.length}`);
    const tabs = { recent: 'История турниров', titles: 'Титулы', scorers: 'Бомбардиры', assists: 'Ассистенты', matches: 'Рекорды' };
    const { shown, filters } = filterArchive(hall.tournaments.map(archiveRecord), hallHistoryFilters, hall.retired);
    const id = hallHistoryFilters.tournament;
    const selected = id && (shown[0] || { title: hall.retired[id].title, brand: HISTORY_COMPETITIONS[id] ? id : 'custom' });
    const heading = selected ? `<div class="archive-entry hall-scope" data-brand="${selected.brand}">
        <span class="competition-mark" aria-hidden="true">${homeCompetitionMark(selected.brand)}</span>
        <b>${escapeHtml(selected.title)} · ${hallHistoryFilters.season ? escapeHtml(selected.season.label) : 'Все сезоны'}</b></div>` : '';
    const ranking = hallTab !== 'recent' && archiveTotals(hall, shown, hallHistoryFilters);
    const body = ranking ? hallRanking(ranking, hallTab, hall.emojis) :
        shown.length ? `<div class="archive-list">${shown.map(record => `
            <details class="archive-entry" data-brand="${record.brand}">
                <summary>${archiveRecordHeading(record)}
                    <span class="archive-winner">${record.entry.champion ? archiveTeamLabel(record.entry.champion) : '—'}</span>
                </summary>
                ${archiveRecordDetails(record, hall.playerIndex)}
            </details>`).join('')}</div>` : '<p class="archive-empty">Завершённых турниров по этим фильтрам пока нет.</p>';
    const root = $('hall-content');
    root.innerHTML = `<div class="stats-tabs hall-tabs">${Object.entries(tabs).map(([k, l]) =>
        `<button type="button" class="stats-tab ${k === hallTab ? 'active' : ''}" aria-pressed="${k === hallTab}" data-hall="${k}">${l}</button>`).join('')}</div>
        ${filters}<div class="hall-body">${hallTab === 'recent' ? '' : heading}${body}</div>
        ${hall.tournaments.length ? '<button id="btn-clear-hall" class="btn-secondary hall-clear">🗑️ Очистить зал славы</button>' : ''}`;
    root.querySelectorAll('[data-hall]').forEach(b => b.onclick = () => {
        renderHallTab(b.dataset.hall);
        root.querySelector('[data-hall].active')?.focus({ preventScroll: true });
    });
    bindArchiveFilters(root, hallHistoryFilters, renderHall);
    if (ranking) bindHallLeaders(root, ranking);
    $('btn-clear-hall')?.addEventListener('click', async () => {
        if (!(await askConfirm('Очистить зал славы и историю карьеры?', { ok: 'Очистить', danger: true }))) return;
        clearHall();
        clearCareer();
        renderHall();
    });
}

let hallTab = 'recent';
const hallHistoryFilters = { tournament: '', season: '' };
function renderHallTab(tab) {
    hallTab = tab;
    renderHall();
}

function initSetupScreens() {
    setTournamentSize(11);
    $('tournament-sizes').onclick=e=>{
        const el=e.target.closest('button[data-format]');
        if(el)setTournamentSize(+el.dataset.format);
    };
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
    $('btn-start-tournament-bottom').addEventListener('click', openDashboard);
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

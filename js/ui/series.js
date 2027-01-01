// ===== ЭКРАН СЕРИИ =====
// Старт серии с главной, экран «что дальше», карточка итогов этапа на экране результатов.

function seriesTeamEmoji(name) {
    let i = worldTeams.names.indexOf(name);
    if (i !== -1) return worldTeams.emojis[i];
    i = russianTeams.names.indexOf(name);
    return i !== -1 ? russianTeams.emojis[i] : '';
}

// ----- Старт с главной -----
function checkNationalPool(type) {
    // В сериях размер сетки задан регламентом, скрытую команду нельзя молча заменить другой.
    if(['nations','unl'].includes(type)&&(NATION_CUPS.unl.names.length!==54||nationsSlots().includes(''))){
        editNationsGroups(type);
        return false;
    }
    const needs=type==='worlds'||type==='nations'?Object.values(CONFEDS).flat():
        type==='euros'?CONFEDS.UEFA:type==='unl'?nationsSlots():[];
    const missing=needs.filter(n=>!NATIONS[shownNameOf(n)]);
    if(missing.length) {
        notify('Для отбора верните скрытые сборные в настройках. Отсутствуют ' + missing.slice(0,4).join(', '));
        return false;
    }
    if(['nations','copa'].includes(type) && copaParticipants({}).length<NATION_CUPS.copa.count){
        notify('Для Кубка Америки верните в настройках 16 сборных турнира.');
        return false;
    }
    return true;
}
function openSeriesStart(type) {
    if(!checkNationalPool(type))return;
    const t = SERIES_TYPES[type];
    const national=['nations','copa','worlds','euros','unl'].includes(type);
    const text = {
        rpl: '16 клубов РПЛ и 18 клубов Первой лиги. Отбор худших мест Первой лиги в Кубок России, стыки, подъём и Суперкубок каждый сезон.',
        euro: 'Формат Лиги чемпионов: 36 клубов. 28 лучших остаются, 8 мест — через отборочные стыки, где играет и тройка РПЛ.',
        ...HOME_SERIES_SUBS,
        nations: HOME_SERIES_SUBS.nations, worlds:HOME_SERIES_SUBS.worlds, euros:HOME_SERIES_SUBS.euros, unl:HOME_SERIES_SUBS.unl,
        copa: 'Отдельный цикл Кубка Америки с собственной историей; новый турнир каждые четыре года.',
        eng: 'Сезонная таблица английских клубов из базы игры · два круга.',
        esp: 'Сезонная таблица испанских клубов из базы игры · два круга.',
        ita: 'Сезонная таблица итальянских клубов из базы игры · два круга.',
        ger: 'Сезонная таблица немецких клубов из базы игры · два круга.',
        fra: 'Сезонная таблица французских клубов из базы игры · два круга.'
    }[type];
    openHomeSheet(`${t.icon} ${t.title}`, [
        ...(type==='unl'||type==='nations'?[nationsOption(type)]:[]),
        { icon: '📺', title: 'Смотреть серию', text, run: () => beginSeries(type, 'simulator', null) },
        { icon: national ? '🎽' : '👔', title: national ? 'Играть за сборную' : 'Играть за клуб',
          text: 'Вы ведёте свою команду через все этапы', run: () => pickSeriesTeam(type) }
    ]);
}

function seriesTeamPool(type) {
    if (type === 'rpl') return [...getTeamsData('russia').names, ...getTeamsData('fnl').names];
    if (type === 'euro') return [...getTeamsData('world').names, ...getTeamsData('russia').names];
    if (CLUB_LEAGUES[type]) return CLUB_LEAGUES[type].teams.map(shownNameOf);
    if (type==='unl') return nationsGroups().flat();
    if (type==='euros') return confedMembers('UEFA');
    if (type === 'copa') return [...NATION_CUPS.copa.names];
    return Object.keys(CONFEDS).flatMap(confedMembers);
}

// Выбор своей команды для серии сезонов
function pickSeriesTeam(type) {
    const national=['nations','copa','worlds','euros','unl'].includes(type);
    const teams = seriesTeamPool(type).map(name => ({ name, rating: ratingOf(name) }));
    document.querySelector('.home-sheet-overlay')?.remove();
    const el = document.createElement('div');
    el.className = 'confirm-overlay home-sheet-overlay';
    el.innerHTML = `<div class="confirm-box home-sheet series-pick" role="dialog" aria-modal="true">
        <button type="button" class="pc-close" title="Закрыть">✕</button>
        <h3>Выберите команду</h3>
        <div id="series-filters" class="team-filters"></div>
        <div class="series-pick-list"></div>
    </div>`;
    document.body.appendChild(el);
    const list = el.querySelector('.series-pick-list');
    const render = () => {
        list.innerHTML = filteredTeams('series', teams).map(({ name, rating, country }) => {
            const region = type === 'rpl' ? (isFnlClub(name) ? 'Первая лига' : 'РПЛ')
                : national ? CONFED_NAMES[confedOf(name)] : country;
            return `<button type="button" class="series-pick-item" data-name="${escapeHtml(name)}">
                ${crestHtml({ name, emoji: seriesTeamEmoji(name) }, 'sm')}<span>${escapeHtml(name)}</span>
                <small class="muted">${escapeHtml(region)}</small><b>${rating}</b></button>`;
        }).join('') || '<div class="muted">Ничего не найдено</div>';
        list.scrollTop = 0;
    };
    initTeamFilters('series', teams, render);
    render();
    el.addEventListener('click', e => {
        if (e.target === el || e.target.closest('.pc-close')) { el.remove(); return; }
        const b = e.target.closest('.series-pick-item');
        if (!b) return;
        el.remove();
        beginSeries(type, 'career', b.dataset.name);
    });
}

function beginSeries(type, gameMode, userTeam) {
    const s = createSeries(type, gameMode, userTeam);
    ensureUserInEuro(s);
    if (writeSeries(s)) openSeries();
}

// ----- Экран серии -----
function openSeries() {
    const s = readSeries();
    if (!s) { goHome(); return; }
    if(!checkNationalPool(s.type)){goHome();return;}
    const t = SERIES_TYPES[s.type];
    setText('series-kicker', `${t.icon} Серия`);
    setText('series-title', t.title);
    setText('series-subtitle', s.userTeam ? `Ваша команда: ${s.userTeam}` : 'Вы смотрите серию');
    $('btn-series-career').hidden = !s.userTeam;
    $('btn-series-career').onclick = () => openClubCareer({ name: s.userTeam, emoji: seriesTeamEmoji(s.userTeam) }, false, s.id);
    setText('series-next-label', seriesStageLabel(s));
    const st = seriesStage(s);
    if(s.calendar && !s.path && st.settings.roundPath) {
        s.path=st.settings.roundPath;
        if(!writeSeries(s))return;
    }
    setText('series-next-hint', st.user ? `«${st.user}» играет на этом этапе — ваши матчи вживую` :
        (s.userTeam ? `«${s.userTeam}» на этом этапе не играет — можно смотреть матчи других сборных` : `${st.names.length} команд`));

    $('watch-region')?.remove();
    if(s.calendar && s.cycle==='wc' && !s.userTeam && s.phase==='qual' && !s.path?.stage){
        const label=document.createElement('label');
        label.id='watch-region';
        label.innerHTML='Показать отбор в регионе <select>'+Object.entries(CONFED_NAMES).map(([id,name])=>
            '<option value="'+id+'" '+(id===worldRegion(s)?'selected':'')+'>'+name+'</option>').join('')+'</select><small>Остальные конфедерации играют автоматически.</small>';
        label.querySelector('select').onchange=e=>{
            s.region=e.target.value;
            s.path=null;
            if(writeSeries(s))openSeries();
        };
        $('series-next-hint').after(label);
    }
    const last = $('series-last');
    if (s.last) {
        last.style.display = '';
        last.innerHTML = `<h3>${escapeHtml(s.last.title)}</h3>${seriesLinesHtml(s.last.lines)}`;
    } else last.style.display = 'none';

    // Таблицы прошлого этапа (РПЛ и Первая лига, группы отбора)
    const tables = [];
    if (s.last && s.last.tables) Object.entries(s.last.tables).forEach(([name, list]) => tables.push(seriesListHtml(name, list, s)));
    $('series-tables').innerHTML = tables.join('');

    // Текущий состав лиг / участники
    const now = [];
    if (s.path?.bye?.length) now.push(seriesListHtml('Начинают со следующего этапа',s.path.bye,s,true));
    if (s.type === 'rpl') {
        now.push(seriesListHtml('РПЛ сейчас', byRating(s.rpl), s, true));
        now.push(seriesListHtml('Первая лига сейчас', byRating(s.fnl), s, true));
        if (s.phase === 'cupQual' || s.phase === 'cup') now.push(seriesListHtml(s.phase === 'cupQual' ? 'Отбор Кубка России' : 'Участники Кубка России', byRating(seriesStage(s).names), s, true));
    } else if (s.type === 'euro') {
        now.push(seriesListHtml(s.phase === 'qual' ? 'Уже в турнире' : 'Участники', byRating(s.phase === 'qual' ? s.direct : s.main), s, true));
        if (s.phase === 'qual') now.push(seriesListHtml('Отбор', byRating(s.qual), s, true));
    } else if (s.pending && s.pending.qualified && s.phase === 'final') {
        now.push(seriesListHtml('Участники турнира', byRating(s.pending.qualified), s, true));
    }
    $('series-tables').innerHTML += now.join('');

    $('series-history').innerHTML = s.history.length
        ? s.history.map(h => `<div class="sh-item"><b>${escapeHtml(h.title)}</b>${h.lines.map(l => `<div>${escapeHtml(l)}</div>`).join('')}</div>`).join('')
        : '<div class="muted">Пока пусто — сыграйте первый этап.</div>';
    showScreen('series');
}

function seriesLinesHtml(lines) {
    return `<div class="series-lines">${lines.map(l => `<div><span>${l.icon}</span> ${escapeHtml(l.text)}</div>`).join('')}</div>`;
}

function seriesListHtml(title, list, s, compact = false) {
    return `<div class="card series-table"><h4>${escapeHtml(title)}</h4><ol>${list.map(n => `<li class="${n === s.userTeam ? 'mine' : ''}">
        ${crestHtml({ name: n, emoji: seriesTeamEmoji(n) }, 'sm')} ${escapeHtml(n)}${compact ? ` <small class="muted">${ratingOf(n)}</small>` : ''}</li>`).join('')}</ol></div>`;
}

function startSeriesStage() {
    const s = readSeries();
    if (!s) return;
    currentSlotId = s.id;
    const st = seriesStage(s);
    const pool = st.names.map(n => ({ name: n, emoji: seriesTeamEmoji(n) || '⚽', rating: ratingOf(n) }));
    if (!startTournament(st.settings, pool, st.user)) return;
    if (s.type === 'euro' && s.phase === 'main') {
        applyUclSeasonStats(s);
        saveGame(); // сохраняем общий зачёт сразу, чтобы он пережил перезапуск до первого матча
    }
}

// ----- Итоги этапа на экране результатов -----
function renderSeriesResult() {
    const card = $('series-result-card');
    const head = document.querySelector('#screen-results .champion-box-v2 h2');
    if (head) head.textContent = state.settings.stageOnly ? 'Этап завершён' : (state.settings.ucl ? (EURO_CUPS[state.settings.euroCup || 'ucl'] || EURO_CUPS.ucl).winner : 'Чемпион турнира');
    document.querySelector('#screen-results .champion-box-v2').style.display = state.settings.stageOnly ? 'none' : '';
    if (!state.settings.seriesId) { card.style.display = 'none'; return true; }
    const s = readSeries(state.settings.seriesId);
    if (!s) { card.style.display = 'none'; return false; }
    if (!state.seriesProcessed && s.phase === state.settings.seriesPhase) {
        seriesFinishStage(s);
        if (!writeSeries(s, { stageFinished: true })) {
            card.innerHTML = '<p>Итоги этапа пока не сохранены. Освободите место в хранилище и повторите попытку.</p><button type="button" class="btn-primary">Повторить сохранение</button>';
            card.style.display = '';
            card.querySelector('button').onclick = () => {
                if (renderSeriesResult() && !state.settings.stageOnly) recordTournamentInHall(state.champion);
            };
            return false;
        }
        state.seriesProcessed = true;
    }
    card.innerHTML = `<div class="hr-label">${SERIES_TYPES[s.type].icon} ${SERIES_TYPES[s.type].title}</div>
        <h3>${escapeHtml(s.last ? s.last.title : '')}</h3>
        ${s.last ? seriesLinesHtml(s.last.lines) : ''}
        <button type="button" class="btn-primary" id="btn-series-continue"><span class="btn-text">▶ Дальше: ${escapeHtml(seriesStageLabel(s))}</span></button>`;
    card.style.display = '';
    $('btn-series-continue').onclick = openSeries;
    return true;
}

function initSeriesScreen() {
    $('btn-series-home').onclick = goHome;
    $('btn-series-play').onclick = startSeriesStage;
}

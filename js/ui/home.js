// ===== ГЛАВНОЕ МЕНЮ =====
// Плитки турниров (в один клик) и режимов. Подробные настройки — экран «Свой турнир» (setup).

const HOME_CUPS = [
    { id: 'ucl', icon: '★', title: 'Лига чемпионов', type: 'world', euroCup: 'ucl',
      sub: '36 клубов · 8 туров и плей-офф' },
    { id: 'uel', icon: '🟠', title: 'Лига Европы', type: 'mixed', euroCup: 'uel',
      sub: '36 клубов · 8 туров и плей-офф' },
    { id: 'uecl', icon: '🟢', title: 'Лига конференций', type: 'mixed', euroCup: 'uecl',
      sub: '36 клубов · 6 туров и плей-офф' },
    { id: 'ruscup', icon: '🏆', title: 'Кубок России', type: 'rusall', rusCup: true,
      sub: 'Клубы РПЛ и Первой лиги · матчи на вылет' },
    { id: 'unl', icon: '🏳️', title: 'Лига наций УЕФА', type: 'unl', nations: true },
    { id: 'worldcup', icon: '🌍', title: 'Чемпионат мира', type: 'worldcup', nations: true },
    { id: 'euro', icon: '⭐', title: 'Чемпионат Европы', type: 'euro', nations: true },
    { id: 'copa', icon: '🌎', title: 'Кубок Америки', type: 'copa', nations: true },
    { id: 'clubs', icon: '🏆', title: 'Еврокубок', type: 'world', sub: '32 европейских клуба · группы и плей-офф в два матча',
      settings: { mode: 'groups', count: 32, groupLegs: 2, playoffLegs: 2 } },
    { id: 'clubwc', icon: '🌐', title: 'Клубный чемпионат мира', type: 'clubwc', sub: '32 клуба со всех континентов · группы и плей-офф',
      settings: { mode: 'groups', count: 32, groupLegs: 1, playoffLegs: 1 } },
    { id: 'rpl', icon: '🏟️', title: 'Российская Премьер-лига', type: 'russia', sub: '16 клубов · два круга',
      settings: { mode: 'league', count: 16, groupLegs: 2, playoffLegs: 1 } },
    { id: 'superru', icon: '🥇', title: 'Суперкубок России', type: 'russia', superCup: 'ru', sub: 'Чемпион РПЛ против обладателя кубка того же сезона. При дубле играет второе место РПЛ' },
    { id: 'superuefa', icon: '🌟', title: 'Суперкубок УЕФА', type: 'world', superCup: 'uefa', sub: 'Один матч: победитель Лиги чемпионов против победителя Лиги Европы' },
    { id: 'leaguecup', icon: '🏅', title: 'Кубок Лиги', type: 'russia', titled: true, sub: '16 клубов РПЛ · группы по 4 команды и плей-офф в два матча',
      settings: { mode: 'groups', count: 16, groupLegs: 1, playoffLegs: 2 } },
    { id: 'legends', icon: '🏛️', title: 'Турнир легенд', type: 'legends', sub: '16 легендарных составов · группы и плей-офф',
      settings: { mode: 'groups', count: 16, groupLegs: 1, playoffLegs: 1 } },
    { id: 'mixed', icon: '⚔️', title: 'Россия против Европы', type: 'mixed', sub: '16 клубов РПЛ и Европы · группы и плей-офф',
      settings: { mode: 'groups', count: 16, groupLegs: 1, playoffLegs: 2 } }
];

const HOME_MODES = {
    simulator: { icon: '📺', title: 'Смотреть турнир', text: 'Все матчи — вы зритель: вживую или быстрым результатом' },
    career: { icon: '👔', title: 'Играть за команду', text: 'Выбираете клуб: состав, тактика, решения по ходу матча' },
    duo: { icon: '👥', title: 'Вдвоём', text: 'Две команды на одном устройстве — по очереди' }
};

const HOME_SERIES_SUBS = {
    ...Object.fromEntries(Object.entries(ADDED_LEAGUES).map(([id,l])=>[id,l.teams.length+' клубов · таблица и два круга'])),
    rpl: 'Переходы между лигами, отбор Первой лиги в Кубок России и Суперкубок каждый сезон',
    euro: 'Лига чемпионов по сезонам: квалификация и основной этап в общей статистике',
    nations: 'Лига наций → Евро → Кубок Америки → Лига наций → ЧМ',
    worlds: '211 сборных · 6 конфедераций · 48 мест в финальном турнире',
    euros: 'Отбор в Европе · стыки · 24 сборные в финальном турнире',
    unl: 'Лиги A–D · повышение и вылет · финал четырёх',
    copa: 'Отдельный турнир каждые четыре года со своей историей и статистикой',
    eng: `${TOP5_LEAGUES.eng.teams.length} клубов · таблица и два круга`,
    esp: `${TOP5_LEAGUES.esp.teams.length} клубов · таблица и два круга`,
    ita: `${TOP5_LEAGUES.ita.teams.length} клубов · таблица и два круга`,
    ger: `${TOP5_LEAGUES.ger.teams.length} клубов · таблица и два круга`,
    fra: `${TOP5_LEAGUES.fra.teams.length} клубов · таблица и два круга`
};

const HOME_CUP_GROUPS = { europe: 'Еврокубки', nations: 'Сборные', russia: 'Россия', other: 'Другие турниры' };
const HOME_SEASON_GROUPS = [
    { title: 'Национальные лиги', ids: ['eng', 'esp', 'ita', 'ger', 'fra', 'rpl'] },
    { title: 'Другие чемпионаты Европы', ids: Object.keys(ADDED_LEAGUES) },
    { title: 'Еврокубки', ids: ['euro'] },
    { title: 'Сборные', ids: ['nations','worlds','euros','unl','copa'] }
];
const HOME_COMPETITION_MARKS = new Set(['unl', 'ucl', 'uel', 'uecl', 'superuefa', 'worldcup', 'euro', 'copa', 'clubwc',
    'rpl', 'fnl', 'ruscup', 'superru', 'eng', 'esp', 'ita', 'ger', 'fra']);

function homeCupSubtitle(c) {
    if (!c.nations) return c.sub;
    if (c.id==='unl') return '54 сборные · 4 лиги · финал четырёх';
    const { count } = NATION_CUPS[c.type];
    return `${count} ${[24, 32].includes(count) ? 'сборные' : 'сборных'} · группы и плей-офф`;
}

function homeCompetitionMark(id) {
    return HOME_COMPETITION_MARKS.has(id) ? `<img src="assets/competitions/${id}.${['fnl','unl'].includes(id) ? 'svg' : 'png'}" alt="" decoding="async" width="72" height="72">`
        : icon(id === 'nations' ? 'flag' : 'trophy', 24);
}

function cupCategory(c) {
    if (c.nations) return 'nations';
    if (c.euroCup || ['clubs', 'superuefa'].includes(c.id)) return 'europe';
    if (c.type === 'russia' || c.rusCup) return 'russia';
    return 'other';
}

function filterHomeCups() {
    const category = $('home-cup-filters').querySelector('[aria-pressed="true"]').dataset.category;
    $('home-cups').querySelectorAll('[data-cup-group]').forEach(group => {
        group.hidden = category !== 'all' && group.dataset.cupGroup !== category;
    });
}

function showHomeSection(id, jump = false) {
    for (const button of $('home-section-nav').querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.homeSection === id));
    }
    for (const panel of $('screen-home').querySelectorAll('[data-home-panel]')) {
        panel.hidden = panel.dataset.homePanel !== id;
        if (!panel.hidden && jump) {
            const heading = panel.querySelector('h2');
            animateSection(panel);
            heading.focus({ preventScroll: true });
            heading.scrollIntoView({ block: 'start' });
        }
    }
}

function initEntryScreen() {
    const key = 'footballSimPro.entered';
    try { if (sessionStorage.getItem(key)) return; } catch { /* заставка доступна и без хранилища */ }
    const screen = $('entry-screen');
    if (!screen.showModal) return;
    const button = $('btn-enter-game');
    function enter() {
        if (screen.classList.contains('entering')) return;
        screen.classList.add('entering');
        button.disabled = true;
        try { sessionStorage.setItem(key, '1'); } catch { /* продолжение не зависит от хранилища */ }
        let fallback;
        const finish = event => {
            if (event && event.target !== screen) return;
            screen.removeEventListener('animationend', finish);
            clearTimeout(fallback);
            if (!screen.open) return;
            screen.close();
            document.body.classList.remove('entry-open');
            $('home-title').focus({ preventScroll: true });
        };
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
        else {
            screen.addEventListener('animationend', finish);
            fallback = setTimeout(finish, 1100);
        }
    }
    button.onclick = enter;
    screen.addEventListener('cancel', event => { event.preventDefault(); enter(); });
    screen.showModal();
    document.body.classList.add('entry-open');
}

function homeCompetitionCard(kind, id, brand, title, caption, featured = false) {
    const key=kind+'-'+id;
    const active=Array.isArray(prefs.favorites) && prefs.favorites.includes(key);
    return `<div class="competition-choice${featured?' hero-choice':''}">
        <button type="button" class="competition-card${featured ? ' competition-featured' : ''}" data-${kind}="${id}" data-brand="${brand}">
        <span class="competition-mark" aria-hidden="true">${homeCompetitionMark(brand)}</span>
        <span class="competition-copy"><b>${title}</b><small>${caption}</small></span>
    </button>
    <button class="favorite-toggle" type="button" data-favorite="${key}" aria-label="В избранное · ${escapeHtml(title)}"
        title="${active?'Убрать из избранного':'В избранное'}" aria-pressed="${active}">${icon('star',19)}</button></div>`;
}

function renderFavorites() {
    const list=$('favorite-list');
    list.replaceChildren();
    const marked=new Set(Array.isArray(prefs.favorites)?prefs.favorites:[]);
    let total=0;
    for (const [source,label] of [['home-cups','Турниры'],['home-series','Сезоны']]) {
        const grid=document.createElement('div');
        grid.className='competition-grid';
        for(const toggle of $(source).querySelectorAll('[data-favorite]')) {
            const active=marked.has(toggle.dataset.favorite);
            toggle.setAttribute('aria-pressed',String(active));
            toggle.title=active?'Убрать из избранного':'В избранное';
            if (active) {
                grid.append(toggle.parentElement.cloneNode(true));
                total++;
            }
        }
        if(!grid.childElementCount) continue;
        const group=document.createElement('section');
        group.className='competition-group';
        const title=document.createElement('h3');
        title.textContent=label;
        group.append(title,grid);
        list.append(group);
    }
    $('favorite-count').hidden=!total;
    $('favorite-count').textContent=String(total);
    $('favorites-empty').hidden=!!total;
}

function fixtureHtml(fixture) {
    const { home, away, competition, title, round, neutral } = fixture;
    const side = team => `<span class="matchday-club">${crestHtml(team, 'lg')}<b>${escapeHtml(team.name)}</b></span>`;
    const venue = neutral ? 'Нейтральное поле' : NATIONS[home.name] ? 'Домашнее поле · ' + home.name : stadiumOf(home.name).name;
    return `<div class="matchday-league"><span class="competition-mark">${homeCompetitionMark(competition)}</span>
        ${escapeHtml(HISTORY_COMPETITIONS[competition] || title)} · ${escapeHtml(round || 'Следующий матч')}</div>
        <div class="matchday-pair">${side(home)}<i>VS</i>${side(away)}</div>
        <div class="matchday-venue">${escapeHtml(venue)}</div>`;
}

function renderHome() {
    const slots=readSlotIndex();
    // У последней серии может идти межсезонье. Привязываем все действия
    // к одному слоту, даже если его матч взят из более раннего сохранения.
    const last=slots.find(s=>s.fixture) || slots[0];
    const older=slots.filter(s=>s!==last);
    const career=slots.find(s=>s.career ?? (s.fixture?.managed && readSlot(s.id)?.tournament?.settings?.gameMode==='career'));
    $('btn-my-career').hidden=!career;
    $('btn-new-career').hidden=!!career;
    $('btn-my-career').onclick=career?()=>{
        resumeTournament(career.id);
        if (screens.dashboard.classList.contains('active') && isCareer() && state.userTeam) openClubCareer(state.userTeam,true);
    }:null;
    $('btn-home-resume').onclick=()=>resumeTournament(last?.id);
    $('btn-home-next').onclick=()=>quickNextMatch(last?.id);
    $('btn-home-discard').onclick=async()=>{ if (last && await discardSave(last.id)) renderHome(); };
    $('home-hero').classList.toggle('has-resume', !!last);
    $('home-resume').hidden = !last;
    const fixture = last?.fixture;
    $('home-fixture').hidden = !fixture;
    $('home-fixture').innerHTML = fixture ? fixtureHtml(fixture) : '';
    $('home-hero').classList.toggle('has-fixture', !!fixture);
    setText('home-title', fixture ? 'Ближайший матч' : 'Сезонный центр');
    $('btn-home-next').innerHTML=icon(fixture?.managed?'briefcase':'play',18)+(fixture?.managed?'Штаб тренера':'К матчу');
    $('btn-home-resume').textContent=fixture?'Обзор турнира':'Продолжить';
    $('btn-home-next').hidden = !fixture;
    if (last) {
        setText('home-resume-label', last.series ? 'Продолжить сезон' : 'Продолжить турнир');
        setText('home-resume-title', last.title);
        setText('home-resume-details', last.details);
    }
    const when = t => {
        const d = new Date(t);
        return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    };
    const savesOpen = $('home-saves').querySelector('details')?.open;
    $('home-saves').innerHTML = older.length ? `<details class="season-saves"${savesOpen ? ' open' : ''}>
        <summary>Другие сохранения <span>${older.length}</span></summary>
        <div class="home-saves">${older.map(s => `<div class="hs-save" data-slot="${escapeHtml(s.id)}">
            <span class="hss-text"><b>${escapeHtml(s.title)}</b><small class="muted">${escapeHtml(s.details || '')} · ${when(s.savedAt)}</small></span>
            <button type="button" class="btn-primary hss-go" data-act="go" aria-label="Продолжить: ${escapeHtml(s.title)}">▶</button>
            <button type="button" class="btn-secondary hss-del" data-act="del" aria-label="Удалить: ${escapeHtml(s.title)}">🗑️</button>
        </div>`).join('')}</div></details>` : '';

    $('home-cups').innerHTML = Object.entries(HOME_CUP_GROUPS).map(([id, title]) =>
        `<section class="competition-group" data-cup-group="${id}"><h3>${title}</h3>
            <div class="competition-grid">${HOME_CUPS.filter(c => cupCategory(c) === id)
                .map(c => homeCompetitionCard('cup', c.id, c.id, c.title, homeCupSubtitle(c), !!c.euroCup)).join('')}</div>
        </section>`).join('');
    filterHomeCups();

    $('home-series').innerHTML = HOME_SEASON_GROUPS.map(({ title, ids }) =>
        `<section class="competition-group"><h3>${title}</h3><div class="competition-grid">
            ${ids.map(id => homeCompetitionCard('series', id, ({euro:'ucl',worlds:'worldcup',euros:'euro'})[id] || id,
                SERIES_TYPES[id].title, HOME_SERIES_SUBS[id])).join('')}
        </div></section>`).join('');

    renderFavorites();
    const modes = [
        { id: 'career', icon: 'briefcase', title: 'Новая карьера', sub: 'Управлять клубом или сборной' },
        { id: 'duo', icon: 'users', title: 'Вдвоём', sub: 'Две команды на одном устройстве' },
        { id: 'custom', icon: 'sliders', title: 'Свой турнир', sub: 'Лиги и кубки · 11×11, 8×8, 7×7, 5×5' },
        { id: 'editor', icon: 'edit', title: 'Редактор команд', sub: 'Составы, рейтинги и эмблемы' },
        { id: 'settings', icon: 'gear', title: 'Настройки', sub: 'Тема, звук и резервные копии' },
        { id: 'exit', icon: 'exit', title: 'Выход из игры', sub: 'Завершить сеанс' }
    ];
    $('home-modes').innerHTML = modes.map(m => `<button type="button" class="season-tool" data-mode="${m.id}">
        <span class="season-tool-icon">${icon(m.icon, 20)}</span>
        <span class="season-tool-copy"><b>${m.title}</b><small>${m.sub}</small></span>
        <span class="season-tool-arrow" aria-hidden="true">›</span>
    </button>`).join('');

    // Зал славы — на главной
    const hall = $('hall-card');
    if (hall && hall.parentElement !== $('home-hall-slot')) $('home-hall-slot').appendChild(hall);
    renderHall();
}

// ----- Окно «Как играем?» -----
function openHomeSheet(title, items, brand = '') {
    document.querySelector('.home-sheet-overlay')?.remove();
    const el = document.createElement('div');
    el.className = 'confirm-overlay home-sheet-overlay';
    el.innerHTML = `<div class="confirm-box home-sheet" role="dialog" aria-modal="true">
        <button type="button" class="pc-close" title="Закрыть">✕</button>
        <h3>${brand ? `<span class="sheet-competition-mark" data-brand="${brand}" aria-hidden="true">${homeCompetitionMark(brand)}</span>` : ''}${title}</h3>
        <div class="hs-list">${items.map((it, i) => `<button type="button" class="hs-item ${it.minor ? 'hs-minor' : ''}" data-i="${i}">
            <span class="hs-icon">${it.icon}</span>
            <span class="hs-text"><b>${it.title}</b>${it.text ? `<small>${it.text}</small>` : ''}</span>
        </button>`).join('')}</div>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
        if (e.target === el || e.target.closest('.pc-close')) { el.remove(); return; }
        const b = e.target.closest('.hs-item');
        if (!b) return;
        el.remove();
        items[Number(b.dataset.i)].run();
    });
}

function setSelect(id, value) {
    const s = $(id);
    if (!s || value === undefined) return;
    s.value = String(value);
}

// Заполняет экран «Свой турнир» под выбранный турнир
function applyHomePreset(cup, gameMode) {
    setTournamentSize(11);
    setSelect('team-type', cup.type);
    onTeamTypeChange();                     // для сборных сам ставит настоящий формат
    const s = cup.settings || { groupLegs: 1, playoffLegs: 1 };
    setSelect('tournament-mode', s.mode);
    setSelect('team-count', s.count);
    setSelect('group-legs', s.groupLegs);
    setSelect('playoff-legs', s.playoffLegs);
    setSelect('team-pick', 'random');
    setSelect('game-mode', gameMode);
    validateSettings();
}

function startHomePreset(cup, gameMode) {
    try { localStorage.setItem('footballSimPro.lastTile', cup.id); } catch (e) { /* ignore */ }
    if (cup.id==='unl') {
        if (!checkNationalPool('unl')) return;
        startNewSlot();
        const settings={...leagueOfNationsSettings(),gameMode};
        const pool=settings.presetGroups.flat().map(name=>({name,rating:ratingOf(name),emoji:''}));
        proceedWithPool(settings,pool);
        return;
    }
    if (cup.euroCup) { openEuroDrawSheet(cup, gameMode); return; }
    if (cup.rusCup) { startRussianCup(gameMode); return; }
    if (cup.superCup) { startSuperCup(cup, gameMode); return; }
    if (cup.titled) { applyHomePreset(cup, gameMode); const settings = { ...readSettings(), title: cup.title }; startNewSlot(); proceedWithPool(settings, pickRandomTeams(settings.teamType, settings.count)); return; }
    applyHomePreset(cup, gameMode);
    onStartClick();
}

function openCupSheet(cup) {
    const modes = ['simulator', 'career', 'duo'];
    openHomeSheet(cup.title, [
        ...(cup.id==='unl'?[nationsOption()]:[]),
        ...modes.map(m => ({ ...HOME_MODES[m], ...(cup.nations && m === 'career' ? { title: 'Играть за сборную', text: 'Выберите сборную: состав, тактика, решения по ходу матча' } : {}), run: () => startHomePreset(cup, m) })),
        ...(cup.nations ? [{icon:'📅',title:'По сезонам',text:'Отдельная серия турнира',run:()=>openSeriesStart(({worldcup:'worlds',euro:'euros'})[cup.id]||cup.id)},
          {icon:'🌍',title:'Все турниры сборных',text:HOME_SERIES_SUBS.nations,run:()=>openSeriesStart('nations')}] : []),
        ...(cup.id==='unl' || cup.euroCup || cup.rusCup || cup.superCup ? [] : [{ icon: '⚙️', title: 'Настроить подробно', text: 'Формат, участники, число матчей', minor: true,
          run: () => { applyHomePreset(cup, 'simulator'); showScreen('setup'); } }])
    ], cup.id);
}

function openModeSheet(gameMode) {
    const list = HOME_CUPS;
    openHomeSheet(gameMode === 'career' ? '👔 Где начнём карьеру?' : '👥 Во что играем вдвоём?',
        list.map(c => ({ icon: c.icon, title: c.title, text: homeCupSubtitle(c), run: () => startHomePreset(c, gameMode) })));
}

function goHome() {
    renderHome();
    showScreen('home');
}

function openHomeHistory() {
    if (!screens.home.classList.contains('active')) goHome();
    showHomeSection('archive');
    renderHallTab('recent');
    const hall = $('hall-card');
    hall.open = true;
    hall.querySelector('summary').focus({ preventScroll: true });
    hall.scrollIntoView({ block: 'start' });
}

function initHome() {
    initFriendly();
    const compact=matchMedia('(max-width:825px)');
    const layout=()=>{ $('home-shortcuts').open=!compact.matches; };
    layout();
    compact.addEventListener('change',layout);
    const marks={tournaments:'trophy',series:'calendar',favorites:'star',archive:'chart'};
    for(const button of $('home-section-nav').querySelectorAll('button')) {
        button.insertAdjacentHTML('afterbegin',icon(marks[button.dataset.homeSection],18));
    }
    $('btn-my-career').insertAdjacentHTML('afterbegin',icon('briefcase',18));
    $('btn-new-career').insertAdjacentHTML('afterbegin',icon('briefcase',18));
    $('home-cup-filters').addEventListener('click', e => {
        const tab = e.target.closest('button');
        if (!tab) return;
        $('home-cup-filters').querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === tab)));
        filterHomeCups();
    });
    $('screen-home').addEventListener('click', e => {
        const toggle=e.target.closest('[data-favorite]');
        if(toggle) {
            const key=toggle.dataset.favorite;
            const marked=new Set(Array.isArray(prefs.favorites)?prefs.favorites:[]);
            const list=$('favorite-list');
            const index=[...list.querySelectorAll('[data-favorite]')].indexOf(toggle);
            if (marked.has(key)) marked.delete(key); else marked.add(key);
            setPref('favorites',[...marked]);
            renderFavorites();
            if(index>=0) {
                const buttons=list.querySelectorAll('[data-favorite]');
                (buttons[Math.min(index,buttons.length-1)] || $('home-favorites-title')).focus({preventScroll:true});
            }
            return;
        }
        const t = e.target.closest('[data-cup]');
        if (t) openCupSheet(HOME_CUPS.find(c => c.id === t.dataset.cup));
        const series=e.target.closest('[data-series]');
        if (series) openSeriesStart(series.dataset.series);
    });
    $('home-modes').addEventListener('click', e => {
        const t = e.target.closest('[data-mode]');
        if (!t) return;
        const m = t.dataset.mode;
        if (m === 'career' || m === 'duo') openModeSheet(m);
        else if (m === 'custom') showScreen('setup');
        else if (m === 'editor') { editor.returnTo = 'home'; openEditor(); }
        else if (m === 'settings') openSettings();
        else if (m === 'exit') InstalledGame.quit();
    });
    $('screen-home').addEventListener('click', e => {
        const b = e.target.closest('[data-home-section]');
        if (b) showHomeSection(b.dataset.homeSection, b.hasAttribute('data-home-jump'));
    });
    $('btn-new-career').onclick = () => openModeSheet('career');
    $('home-saves').addEventListener('click', async e => {
        const b = e.target.closest('[data-act]'), row = e.target.closest('[data-slot]');
        if (!b || !row) return;
        if (b.dataset.act === 'go') resumeTournament(row.dataset.slot);
        else if (await discardSave(row.dataset.slot)) renderHome();
    });
    $('btn-setup-home').onclick = goHome;
    renderHome();
}

function teamEmojiOf(name) {
    let i = worldTeams.names.indexOf(name);
    if (i !== -1) return worldTeams.emojis[i];
    i = russianTeams.names.indexOf(name);
    return i !== -1 ? russianTeams.emojis[i] : '⚽';
}

function poolOf(names) {
    return names.map(name => ({ name, emoji: teamEmojiOf(name), rating: teamRatings[name] ?? 75 }));
}

// Еврокубки в формате Лиги чемпионов: формат задан — без экрана настроек
function openEuroDrawSheet(cup, gameMode) {
    openHomeSheet(`${cup.title} · жеребьёвка`, [
        { icon: '🎲', title: 'Текущая', text: 'Привычный состав игры, корзины по рейтингу и прежние правила.', run: () => startEuroCup(cup.euroCup, gameMode, 'classic') },
        { icon: '🏟️', title: `Реалистичная · ${EURO_DRAW_SEASON}`, text: 'Официальные участники и корзины, квоты и ограничения по ассоциациям.', run: () => startEuroCup(cup.euroCup, gameMode, 'realistic') },
        { icon: '←', title: 'Назад к режимам', minor: true, run: () => openCupSheet(cup) }
    ], cup.id);
}

function startEuroCup(id, gameMode, euroDraw = 'classic') {
    const names = euroCupParticipants(id, euroDraw);
    const realistic = euroDraw === 'realistic';
    const settings = { count: UCL_TEAMS, mode: 'ucl', teamType: realistic || id === 'ucl' ? 'world' : 'mixed', gameMode, simMode: 'realistic',
        groupLegs: 1, playoffLegs: 2, playoffSize: 8, teamPick: 'random', euroCup: id, euroDraw, title: EURO_CUPS[id].title };
    const pool = realistic ? names.map(name => ({ name, emoji: teamEmojiOf(name),
        rating: teamRatings[name] ?? EURO_SEASON_CLUBS.get(originalTeamName(name)).rating })) : poolOf(names);
    startNewSlot();
    proceedWithPool(settings, pool);
}

// Кубок России: 16 клубов РПЛ + 16 сильнейших клубов Первой лиги, один матч, хозяин — клуб из лиги ниже
function startRussianCup(gameMode) {
    const fnl = [...getTeamsData('fnl').names].sort((a, b) => (teamRatings[b] ?? 60) - (teamRatings[a] ?? 60)).slice(0, 16);
    const settings = { count: 32, mode: 'knockout', teamType: 'rusall', gameMode, simMode: 'realistic',
        groupLegs: 1, playoffLegs: 1, playoffSize: 8, teamPick: 'random', lowerHosts: true, title: '🏆 Кубок России' };
    startNewSlot();
    proceedWithPool(settings, poolOf([...getTeamsData('russia').names, ...fnl]));
}

// «Следующий матч» прямо из меню: открываем сохранённый турнир и сразу матч (в карьере — свой, иначе — ближайший)
function quickNextMatch(slotId) {
    resumeTournament(slotId);
    if (!screens.dashboard.classList.contains('active')) return; // серия между турнирами — экран серии
    const next = nextScheduledMatch();
    if (next) openMatch(next);
    else notify('Этап доигран — продолжите с экрана турнира');
}

// ----- Суперкубок: один матч двух победителей (из вашей истории турниров, иначе — два сильнейших) -----
function superCupPair(kind) {
    const history = readHall().tournaments.filter(entry => entry.champion);
    const entries = id => history.filter(entry => historyCompetition(entry) === id);
    const different = (a, b) => a && b && competitionTeamKey(a) !== competitionTeamKey(b);
    if (kind === 'ru') {
        const cups = entries('ruscup');
        for (const league of entries('rpl')) {
            const season = entry => entry.seasonNumber || Number(entry.format?.match(/сезон\s+(\d+)/iu)?.[1]) || null;
            const cup = cups.find(entry => (entry.seriesId || league.seriesId
                ? entry.seriesId === league.seriesId : true) && season(entry) === season(league));
            if (!cup) continue;
            const a = league.champion.name;
            const b = different(a, cup.champion.name) ? cup.champion.name : league.runnerUp?.name;
            if (different(a, b)) return [a, b];
        }
        for (const { id } of readSlotIndex()) {
            const series = readSeries(id);
            if (series?.type === 'rpl' && different(...(series.superPair || []))) return series.superPair;
        }
        return null;
    }
    const ranked = byRating(getTeamsData('world').names);
    const a = entries('ucl')[0]?.champion.name || ranked[0];
    const winner = entries('uel')[0]?.champion.name;
    return [a, different(a, winner) ? winner : ranked.find(name => different(a, name))];
}

function startSuperCup(cup, gameMode) {
    const pair = superCupPair(cup.superCup);
    if (!pair) { notify('Суперкубок появится после завершения РПЛ и Кубка России одного сезона.'); return; }
    const [a, b] = pair.map(shownNameOf);
    const settings = { mode: 'knockout', count: 2, teamType: cup.type, gameMode, simMode: 'realistic', groupLegs: 1, playoffLegs: 1,
        teamPick: 'random', presetPairs: [[a, b]], pairsTitle: 'Финал', title: cup.title };
    const pool = poolOf([a, b]);
    startNewSlot();
    if (gameMode === 'simulator') { startTournament(settings, pool, null); return; }
    // Карьера и «вдвоём»: выбор команды из двух финалистов
    if (gameMode === 'duo') { startTournament({ ...settings, gameMode: 'duo' }, pool, [a, b]); return; }
    openHomeSheet(`${cup.icon} ${cup.title}: за кого играете?`, pool.map(p => ({ icon: '⚽', title: p.name, text: `рейтинг ${p.rating}`, run: () => startTournament(settings, pool, p.name) })));
}

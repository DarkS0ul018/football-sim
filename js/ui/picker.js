// ===== ВЫБОР УЧАСТНИКОВ ТУРНИРА ВРУЧНУЮ =====
// Открывается, если в настройках «Участники: выбрать вручную».
// Нужно отметить ровно столько клубов, сколько участников в турнире.

const ASSOCIATION_LABELS = {
    ENG: 'Англия', GER: 'Германия', ESP: 'Испания', FRA: 'Франция', ITA: 'Италия',
    RUS: 'Россия', POR: 'Португалия', BEL: 'Бельгия', NED: 'Нидерланды', NOR: 'Норвегия',
    TUR: 'Турция', UKR: 'Украина', CZE: 'Чехия', SVK: 'Словакия', GRE: 'Греция',
    AUT: 'Австрия', AZE: 'Азербайджан', HUN: 'Венгрия', CRO: 'Хорватия', SCO: 'Шотландия',
    POL: 'Польша', SVN: 'Словения', CYP: 'Кипр', ISR: 'Израиль', BUL: 'Болгария',
    ARM: 'Армения', DEN: 'Дания', SRB: 'Сербия', SUI: 'Швейцария', FIN: 'Финляндия',
    GIB: 'Гибралтар', BIH: 'Босния и Герцеговина', KAZ: 'Казахстан', ROU: 'Румыния',
    LVA: 'Латвия', AND: 'Андорра', LTU: 'Литва', SWE: 'Швеция', GEO: 'Грузия', ALB: 'Албания'
};

function clubCountry(name) {
    if (getTeamOrigin(name) === 'national') return 'Сборные';
    const club = originalTeamName(name).replace(/ \d{4}$/, '');
    return ASSOCIATION_LABELS[euroAssociation(club, 'realistic')] || ({
        'Рейнджерс': 'Шотландия', 'Интер Майами': 'США', 'Аль-Наср': 'Саудовская Аравия',
        'Аль-Хиляль': 'Саудовская Аравия', 'Фламенго': 'Бразилия', 'Палмейрас': 'Бразилия',
        'Бока Хуниорс': 'Аргентина', 'Ривер Плейт': 'Аргентина'
    })[club] || 'Другие';
}

function initTeamFilters(id, teams, render) {
    const countries = [...new Set(teams.map(t => clubCountry(t.name)))].sort((a,b) => a.localeCompare(b, 'ru'));
    const diverse = countries.length > 1;
    const host = $(id + '-filters');
    host.innerHTML = `<input type="search" id="${id}-search" placeholder="Поиск команды" aria-label="Поиск команды">
        <select id="${id}-country" aria-label="Страна" ${diverse ? '' : 'hidden'}>
            <option value="">Все страны</option>${countries.map(c => `<option>${escapeHtml(c)}</option>`).join('')}
        </select>
        <select id="${id}-sort" aria-label="Сортировка">
            <option value="strong">Сначала сильные</option><option value="weak">Сначала слабые</option>
            ${diverse ? '<option value="country">По стране</option>' : ''}<option value="name">По названию</option>
        </select>`;
    host.querySelector('input').oninput = render;
    host.querySelectorAll('select').forEach(el => el.onchange = render);
}

function filteredTeams(id, teams) {
    const query = $(id + '-search').value.trim().toLowerCase();
    const country = $(id + '-country').value;
    const sort = $(id + '-sort').value;
    const byName = (a,b) => a.name.localeCompare(b.name, 'ru');
    return teams.map(t => ({ ...t, country: clubCountry(t.name) }))
        .filter(t => (!country || t.country === country) && (!query || t.name.toLowerCase().includes(query)))
        .sort((a,b) => {
            if (sort === 'name') return byName(a,b);
            const region = sort === 'country' ? a.country.localeCompare(b.country, 'ru') : 0;
            return region || (sort === 'weak' ? a.rating - b.rating : b.rating - a.rating) || byName(a,b);
        });
}

function visiblePickerTeams() {
    return filteredTeams('picker', pickerTeams().filter(t => picker.league === 'all' || t.origin === picker.league));
}

const picker = { settings: null, onDone: null, type: null, selected: [], league: 'all' };

function openParticipantPicker(settings, onDone) {
    picker.settings = settings;
    picker.onDone = onDone;
    // Прошлый выбор сохраняем, если лига та же (удобно, если вернулись назад)
    if (picker.type !== settings.teamType) picker.selected = [];
    picker.type = settings.teamType;
    picker.selected = picker.selected.slice(0, settings.count);
    picker.league = 'all';
    initTeamFilters('picker', pickerTeams(), renderPicker);
    renderPicker();
    showScreen('picker');
}

function pickerTeams() {
    const d = getTeamsData(picker.type);
    return d.names.map((name, i) => ({ name, emoji: d.emojis[i] || '⚪', rating: teamRatings[name] ?? 75, origin: getTeamOrigin(name) }));
}

function renderPicker() {
    const need = picker.settings.count;
    const sel = new Set(picker.selected);
    const full = sel.size >= need;

    setText('picker-count', `${sel.size} / ${need}`);
    $('picker-count').classList.toggle('done', sel.size === need);
    $('picker-league-tabs').style.display = picker.type === 'mixed' ? '' : 'none';
    document.querySelectorAll('#picker-league-tabs .style-btn').forEach(b => b.classList.toggle('active', b.dataset.league === picker.league));
    $('btn-picker-next').disabled = sel.size !== need;

    const teams = visiblePickerTeams();

    $('picker-grid').innerHTML = teams.map(t => {
        const on = sel.has(t.name);
        const order = on ? picker.selected.indexOf(t.name) + 1 : '';
        const t2 = getClubTactics(t.name, t.rating);
        return `<div class="team-select-card picker-card ${on ? 'selected' : ''} ${!on && full ? 'disabled' : ''}" data-name="${escapeHtml(t.name)}">
            ${on ? `<span class="picker-order">${order}</span>` : ''}
            <span class="team-emoji">${crestHtml(t, 'lg')}</span>
            <h3>${escapeHtml(t.name)}</h3>
            <div class="picker-meta">${escapeHtml(t.country)}</div>
            <div class="rating">${t.rating}</div>
            <div class="picker-meta">${t2.formation} · ${(STYLES[t2.style] || STYLES.balance).label}</div>
        </div>`;
    }).join('') || '<div class="muted">Ничего не найдено</div>';

    document.querySelectorAll('#picker-grid .picker-card').forEach(el => el.onclick = () => togglePick(el.dataset.name));
}

function togglePick(name) {
    const i = picker.selected.indexOf(name);
    if (i !== -1) picker.selected.splice(i, 1);
    else if (picker.selected.length < picker.settings.count) picker.selected.push(name);
    renderPicker();
}

// Добрать недостающих случайно (из видимой лиги, если выбрана вкладка)
function pickerFillRandom() {
    const pool = visiblePickerTeams()
        .map(t => t.name)
        .filter(n => !picker.selected.includes(n))
        .sort(() => Math.random() - 0.5);
    while (picker.selected.length < picker.settings.count && pool.length) picker.selected.push(pool.shift());
    renderPicker();
}

// Сильнейшие по рейтингу
function pickerStrongest() {
    picker.selected = visiblePickerTeams()
        .sort((a, b) => b.rating - a.rating)
        .slice(0, picker.settings.count)
        .map(t => t.name);
    renderPicker();
}

function pickerContinue() {
    if (picker.selected.length !== picker.settings.count) return;
    const byName = Object.fromEntries(pickerTeams().map(t => [t.name, t]));
    const pool = picker.selected.map(n => ({ name: n, emoji: byName[n].emoji, rating: byName[n].rating }));
    picker.onDone(pool);
}

function initPickerScreen() {
    document.querySelectorAll('#picker-league-tabs .style-btn').forEach(b => b.onclick = () => { picker.league = b.dataset.league; $('picker-country').value = ''; renderPicker(); });
    $('btn-picker-random').onclick = pickerFillRandom;
    $('btn-picker-strongest').onclick = pickerStrongest;
    $('btn-picker-clear').onclick = () => { picker.selected = []; renderPicker(); };
    $('btn-picker-back').onclick = () => showScreen('setup');
    $('btn-picker-next').onclick = pickerContinue;
}

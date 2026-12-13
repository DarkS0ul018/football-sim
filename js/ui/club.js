// Музей включает все прохождения за команду. Карьера ограничена текущей серией
// или историей выбранного клуба / сборной. Просмотр не записывает текущий сезон.
function careerProfile(team, live, seriesId) {
    let seasons;
    if (seriesId) {
        seasons = (readMuseum().clubs[team.name]?.seasons || []).filter(s => s.seriesId === seriesId);
    } else if (isNationCareer()) {
        seasons = readNationCareer().tournaments.filter(t => t.team === team.name).reverse();
    } else {
        const c = readCareer();
        seasons = c.teamName === team.name ? c.seasons.reverse() : [];
    }
    if (live) {
        const s = clubSnapshot(team);
        s.live = true;
        s.place = 'В игре';
        if (!seriesId && !isNationCareer()) s.seasonNumber = seasons.length + 1;
        seasons.unshift(s);
    }
    return { name: team.name, emoji: team.emoji, seasons };
}

function clubSeasonRow(s, i) {
    const [w, d, l] = (s.record || '').split('-').map(Number);
    const [gf, ga] = (s.goals || '').split(':').map(Number);
    const fmt = s.fmt || s.format || s.cup || 'Турнир';
    const number = s.seasonNumber || s.season;
    const edition = archiveSeason({ format: fmt, seasonNumber: number, editionYear: s.editionYear });
    const fallback = s.n ? `Турнир №${s.n}` : s.date || 'Без даты';
    const label = s.live ? 'В игре' : edition.key === 'unknown' ? fallback : edition.label;
    const group = s.seriesId && number ? `${s.seriesId}:${number}` : String(i);
    return {
        ...s, fmt, label, group, seasonNumber: number, competitionId: s.competitionId || s.cupKey,
        trophy: s.trophy ?? s.place?.startsWith('🏆'),
        place: s.place || s.result, top: s.top || s.topScorer,
        cup: s.cupKey ? null : s.cup,
        w: s.w ?? (w || 0), d: s.d ?? (d || 0), l: s.l ?? (l || 0),
        gf: s.gf ?? (gf || 0), ga: s.ga ?? (ga || 0)
    };
}

function clubTitle(s) {
    const format = s.fmt || s.title;
    const brand = historyCompetition({ competitionId: s.competitionId, format });
    const text = String(format || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*·\s*сезон\s+\d+$/iu, '') || HISTORY_COMPETITIONS[brand] || format;
    return `<span class="competition-mark" aria-hidden="true">${homeCompetitionMark(brand)}</span><b>${escapeHtml(text)}</b>`;
}

function clubResults(rows) {
    return rows.map(s => {
        const date = s.date && s.date !== s.label ? ' · ' + s.date : '';
        const cup = s.cup ? `<span>${escapeHtml(s.cup)}${s.cupWinner && !s.cupTrophy ? ' · Победитель — ' + escapeHtml(s.cupWinner) : ''}</span>` : '';
        return `<article class="club-result">
            <div class="club-fixture">${clubTitle(s)}<small>${escapeHtml(s.label + date)}</small></div>
            <div class="club-place"><b>${escapeHtml(s.place || 'Участие')}</b>${cup}
            ${s.trophy && s.cupTrophy ? '<strong>Золотой дубль</strong>' : ''}</div>
            <div class="club-form"><span>В–Н–П <b>${s.w}–${s.d}–${s.l}</b></span><span>Мячи <b>${s.gf}:${s.ga}</b></span></div>
            ${s.top && s.top !== '—' ? `<small>Бомбардир · <b>${escapeHtml(s.top)}</b></small>` : ''}
        </article>`;
    }).join('') + (rows.some(s => s.cup && s.players) ? '<small>Матчи и голы сезона включают кубок лиги.</small>' : '');
}

function clubShelf(trophies) {
    if (!trophies.length) return '<p>Здесь появятся выигранные трофеи.</p>';
    return `<div class="club-shelf">${trophies.map(t => {
        const brand = historyCompetition({ competitionId: t.competitionId, format: t.title });
        const edition = archiveSeason({ ...t, format: t.title });
        const when = [edition.order && !edition.key.startsWith('completed:') && edition.label, t.date].filter(Boolean).join(' · ');
        return `<article>${trophyHtml(TROPHY_SHAPES[brand] || brand || 'custom')}
            <div class="club-fixture">${clubTitle(t)}<small>${escapeHtml(when || t.league || '')}</small></div>
            ${t.league ? `<small>${escapeHtml(t.league)}</small>` : ''}</article>`;
    }).join('')}</div>`;
}

function clubRecords(rows, saved) {
    const records = { ...saved };
    rows.forEach(s => updateClubRecords(records, s));
    const { bigWin, seasonGoals, seasonAssists, bestSeason } = records;
    const cards = [
        ['Крупнейшая победа', bigWin, bigWin?.text],
        ['Больше всего побед', bestSeason, bestSeason?.w],
        ['Рекорд по голам', seasonGoals, seasonGoals && `${seasonGoals.name} · ${seasonGoals.n}`],
        ['Рекорд по передачам', seasonAssists, seasonAssists && `${seasonAssists.name} · ${seasonAssists.n}`]
    ];
    return `<div class="club-records">${cards.filter(([, r, value]) => r && value).map(([label, r, value]) => {
        const season = r.seasonNumber && !/сезон/iu.test(r.fmt) && 'Сезон ' + r.seasonNumber;
        const info = [r.fmt || (r.text !== value && r.text), season, r.date].filter(Boolean).join(' · ');
        return `<article><small>${label}</small><b>${escapeHtml(value)}</b><small>${escapeHtml(info)}</small></article>`;
    }).join('') || '<p>Рекордов пока нет.</p>'}</div>`;
}

function clubLeaders(rows, saved, sort) {
    const totals = saved || {};
    if (!saved) rows.forEach(s => mergeClubPlayers(totals, s.players || []));
    const players = Object.entries(totals).map(([name, p]) => ({ name, ...p, average: avgRating(p) || 0 }));
    const cols = { goals: 'Голы', assists: 'Передачи', matches: 'Матчи', motm: 'Игрок матча', average: 'Оценка' };
    players.sort((a, b) => b[sort] - a[sort] || b.goals - a.goals || b.assists - a.assists || b.average - a.average);
    const note = !saved && rows.some(s => !s.players) ? '<p>В старых сезонах нет полной статистики игроков. Сохранённые бомбардиры указаны в результатах.</p>' : '';
    if (!players.length) return note || '<p>Статистика появится после первого матча.</p>';
    return `<label class="club-sort">Лучшие игроки
        <select data-club-sort>${Object.entries(cols).map(([k, v]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${v}</option>`).join('')}</select>
        </label><ol class="club-players">${players.slice(0, 10).map(p =>
        `<li><b>${escapeHtml(p.name)}</b><div>${Object.entries(cols).map(([key, title]) =>
            `<span class="${key === sort ? 'leading' : ''}">${title} <b>${key === 'average' ? (p.average ? p.average.toFixed(2) : '—') : p[key] || 0}</b></span>`
        ).join('')}</div></li>`).join('')}</ol>${note}`;
}

function renderClubPanel(host, clubs, initialName) {
    if (!clubs.length) {
        host.innerHTML = '<p>Завершите турнир в режиме «Карьера» или «Вдвоём». Здесь появятся результаты вашей команды, трофеи, игроки и рекорды.</p>';
        return;
    }
    let club = clubs.find(c => c.name === initialName) || clubs[0];
    let group = '', tab = 'results', sort = 'goals';
    function render(focus) {
        const { primary, secondary } = getTeamColors(club);
        const seasons = club.seasons.map(clubSeasonRow);
        const groups = new Map();
        for (const s of seasons) {
            groups.set(s.group, groups.has(s.group) ? s.label + ' · Все турниры' : s.label + ' · ' + s.fmt);
        }
        const rows = group ? seasons.filter(s => s.group === group) : seasons;
        const trophies = (!group && club.trophies) || rows.flatMap(clubTrophies);
        const sum = key => rows.reduce((total, s) => total + s[key], 0);
        const stats = [['Матчи', sum('w') + sum('d') + sum('l')], ['Победы', sum('w')], ['Мячи', sum('gf') + ':' + sum('ga')], ['Трофеи', trophies.length]];
        const tabs = { results: 'Сезоны', trophies: 'Трофеи', records: 'Рекорды', players: 'Игроки' };
        const content = {
            results: () => clubResults(rows),
            trophies: () => clubShelf(trophies),
            records: () => clubRecords(rows, group ? null : club.records),
            players: () => clubLeaders(rows, group ? null : club.players, sort)
        };
        host.innerHTML = `<div class="club-panel">
            <div class="club-selects">
                ${clubs.length > 1 ? `<label>Команда<select data-club-name>${clubs.map((c, i) => `<option value="${i}"${c === club ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select></label>` : ''}
                ${groups.size ? `<label>Период<select data-club-season><option value="">Все сезоны</option>${[...groups].map(([key, text]) =>
                    `<option value="${escapeHtml(key)}"${group === key ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select></label>` : ''}
            </div>
            <header class="club-cover">
                ${crestHtml(club, 'lg')}
                <div><small>${group ? escapeHtml(rows[0].label) : 'Турниров · ' + rows.length}</small><strong>${escapeHtml(club.name)}</strong></div>
                <dl>${stats.map(([label, count]) => `<div><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl>
            </header>
            <div class="club-tabs">${Object.entries(tabs).map(([key, title]) =>
                `<button type="button" data-club-tab="${key}" aria-pressed="${tab === key}">${title}</button>`).join('')}</div>
            <div class="club-content">${rows.length ? content[tab]() : '<p>Результаты появятся после первого турнира.</p>'}</div>
        </div>`;
        const panel = host.firstElementChild;
        panel.style.setProperty('--club-a', primary);
        panel.style.setProperty('--club-b', secondary);
        const teamSelect = panel.querySelector('[data-club-name]');
        const period = panel.querySelector('[data-club-season]');
        const order = panel.querySelector('[data-club-sort]');
        if (teamSelect) teamSelect.onchange = () => { club = clubs[teamSelect.value]; group = ''; render('[data-club-name]'); };
        if (period) period.onchange = () => { group = period.value; render('[data-club-season]'); };
        if (order) order.onchange = () => { sort = order.value; render('[data-club-sort]'); };
        panel.querySelectorAll('[data-club-tab]').forEach(btn => btn.onclick = () => {
            tab = btn.dataset.clubTab;
            render('[aria-pressed="true"]');
        });
        if (focus) panel.querySelector(focus)?.focus({ preventScroll: true });
    }
    render();
}

function clubDialog(title, clubs, initialName) {
    document.querySelector('.club-dialog[open]')?.close();
    const dialog = document.createElement('dialog');
    dialog.className = 'club-dialog';
    dialog.setAttribute('aria-labelledby', 'club-heading');
    dialog.innerHTML = `<div class="club-bar"><h3 id="club-heading">${title}</h3>
        <button type="button" aria-label="Закрыть" autofocus>✕</button></div><div class="club-body"></div>`;
    renderClubPanel(dialog.querySelector('.club-body'), clubs, initialName);
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    document.body.appendChild(dialog);
    dialog.showModal();
}

function openMuseum(name) {
    clubDialog('Музей клуба', museumClubs(), name);
}

function openClubCareer(team, live, seriesId = state.settings.seriesId) {
    clubDialog('Моя карьера', [careerProfile(team, live, seriesId)]);
}

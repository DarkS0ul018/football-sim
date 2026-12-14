// Общие фильтры и оформление истории турниров и трофейной комнаты.
function archiveRecord(entry) {
    const id = historyCompetition(entry);
    const title = HISTORY_COMPETITIONS[id] || String(entry.format || '').replace(/^[^\p{L}\p{N}]+/u, '')
        .split(',')[0].replace(/\s*·\s*сезон\s+\d+.*$/iu, '').trim() || 'Свой турнир';
    return { entry, brand: id || 'custom', tournament: id || `custom:${title}`, title, season: archiveSeason(entry) };
}

function filterArchive(records, selection) {
    const tournaments = [...new Map(records.map(r => [r.tournament, r.title]))].sort((a, b) => a[1].localeCompare(b[1], 'ru'));
    if (!tournaments.some(([key]) => key === selection.tournament)) selection.tournament = '';
    const entries = records.filter(r => !selection.tournament || r.tournament === selection.tournament);
    const seasons = [...new Map(entries.map(r => [r.season.key, r.season])).values()]
        .sort((a, b) => b.order - a.order || a.label.localeCompare(b.label, 'ru'));
    if (!seasons.some(s => s.key === selection.season)) selection.season = '';
    const shown = entries.filter(r => !selection.season || r.season.key === selection.season);
    const select = (field, label, all, options) => `<label class="archive-filter"><span>${label}</span>
        <select data-archive-filter="${field}">
            <option value="">${all}</option>
            ${options.map(([key, text]) => `<option value="${escapeHtml(key)}"${selection[field] === key ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('')}
        </select></label>`;
    const filters = `<div class="archive-toolbar">
        ${select('tournament', 'Турнир', 'Все турниры', tournaments)}
        ${select('season', 'Сезон', 'Все сезоны', seasons.map(s => [s.key, s.label]))}
        <span class="archive-count" role="status">${shown.length} из ${records.length}</span>
    </div>`;
    return { shown, filters };
}

function archiveRecordHeading(record) {
    const { entry, brand, title, season } = record;
    return `<span class="competition-mark" aria-hidden="true">${homeCompetitionMark(brand)}</span>
        <span class="archive-name"><b>${escapeHtml(title)}</b>
        <small>${escapeHtml(season.label)}${entry.date ? ` · ${escapeHtml(entry.date)}` : ''}</small></span>`;
}

function archiveTeamLabel(team) {
    return `${crestHtml(team)} <span class="team-label-name">${escapeHtml(team.name)}</span>`;
}

function archiveRecordDetails({ entry }) {
    const rows = [
        ['Чемпион', entry.champion && archiveTeamLabel(entry.champion)],
        ['Второе место', entry.runnerUp && archiveTeamLabel(entry.runnerUp)],
        ['Третье место', entry.bronze && archiveTeamLabel(entry.bronze)],
        ['Бомбардир', entry.topScorer && `${escapeHtml(entry.topScorer.name)} · Голы ${Number(entry.topScorer.goals) || 0}`],
        ['Ваша команда', entry.userTeam && archiveTeamLabel(entry.userTeam)]
    ];
    return `<dl class="archive-facts">${rows.filter(([, value]) => value).map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function bindArchiveFilters(root, selection, render) {
    root.querySelectorAll('[data-archive-filter]').forEach(select => {
        select.onchange = () => {
            const field = select.dataset.archiveFilter;
            selection[field] = select.value;
            render();
            root.querySelector(`[data-archive-filter="${field}"]`)?.focus({ preventScroll: true });
        };
    });
}

// Общая таблица включает старые накопительные итоги. При выборе турнира или
// сезона используем только строки, для которых известен конкретный выпуск.
function archiveTotals(hall, shown, selection) {
    if (!selection.tournament && !selection.season) {
        const { titles, byCompetition, bigWins, highScoring, bestSeasons, records } = hall;
        return { titles, byCompetition, bigWins, highScoring, bestSeasons, records, players: combinedHallPlayers(hall), old: [] };
    }
    const players = Object.create(null);
    const titles = Object.create(null);
    const old = shown.filter(r => !Array.isArray(r.entry.lines));
    const bigWins = [], highScoring = [], bestSeasons = [];
    for (const { entry, title, season } of shown) {
        const name = entry.champion?.name;
        if (name) titles[name] = (titles[name] || 0) + 1;
        const where = title + ' · ' + season.label;
        addHallPlayers(players, hall.playerIndex, entry, (player, team, value) => {
            bestSeasons.push({ value, text: `${player} (${team})`, where });
        });
        for (const [field, list] of [['bigWins', bigWins], ['highScoring', highScoring]]) {
            for (const [value, text] of entry[field] || []) list.push({ value, text, where });
        }
        const top = entry.topScorer;
        if (!entry.lines && top) bestSeasons.push({ value: top.goals, text: `${top.name} (${top.team})`, where });
    }

    // В старых рекордах есть название соревнования, но нет номера сезона.
    if (selection.tournament && !selection.season) {
        const same = format => archiveRecord({ format }).tournament === selection.tournament;
        const counts = Object.create(null);
        for (const [label, teams] of Object.entries(hall.byCompetition || {})) {
            if (!same(label)) continue;
            for (const [team, n] of Object.entries(teams)) counts[team] = (counts[team] || 0) + n;
        }
        for (const [team, n] of Object.entries(counts)) titles[team] = Math.max(titles[team] || 0, n);
        for (const [field, list] of [['bigWins', bigWins], ['highScoring', highScoring], ['bestSeasons', bestSeasons]]) {
            for (const item of hall[field] || []) {
                if (same(item.where) && !list.some(x => x.text === item.text && x.value === item.value)) list.push(item);
            }
        }
    }
    return { players, titles, old, bigWins: hallTopFive(bigWins), highScoring: hallTopFive(highScoring),
        bestSeasons: hallTopFive(bestSeasons) };
}

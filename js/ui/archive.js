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

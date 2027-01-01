// Общие фильтры и оформление истории турниров и трофейной комнаты.
function archiveRecord(entry) {
    return { entry, ...archiveCompetitionKey(entry), season: archiveSeason(entry) };
}

function filterArchive(records, selection, retired = {}) {
    const options = Object.entries(retired).map(([key, data]) => [key, data.title]);
    const tournaments = [...new Map([...options, ...records.map(r => [r.tournament, r.title])])].sort((a, b) => a[1].localeCompare(b[1], 'ru'));
    if (!tournaments.some(([key]) => key === selection.tournament)) selection.tournament = '';
    let entries = records.filter(r => !selection.tournament || r.tournament === selection.tournament);
    // В разных карьерах есть свои сезоны №1. Одиночные турниры часто
    // заканчиваются даже в один день. Разделяем их только внутри турнира.
    if (selection.tournament) {
        const counts = new Map();
        for (const { season } of entries) counts.set(season.key, (counts.get(season.key) || 0) + 1);
        entries = entries.map((record, i) => {
            const { entry, season } = record;
            const standalone = season.key.startsWith('completed:') || season.key === 'unknown';
            if (!standalone && counts.get(season.key) === 1) return record;
            const n = entries.length - i + (retired[selection.tournament]?.count || 0);
            const key = entry.editionId ? 'run:' + entry.editionId : 'legacy:' + n;
            const label = [standalone ? 'Розыгрыш' : season.label, '№' + n, entry.champion?.name, entry.date].filter(Boolean).join(' · ');
            return { ...record, season: { key, label, order: season.order, n } };
        });
    }
    const seasons = [...new Map(entries.map(r => [r.season.key, r.season])).values()]
        .sort((a, b) => b.order - a.order || (b.n || 0) - (a.n || 0) || a.label.localeCompare(b.label, 'ru'));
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
        <small>${escapeHtml(season.label)}${entry.date && !season.n ? ` · ${escapeHtml(entry.date)}` : ''}</small></span>`;
}

function archiveTeamLabel(team) {
    return `${crestHtml(team)} <span class="team-label-name">${escapeHtml(team.name)}</span>`;
}

function archiveRecordDetails({ entry }, names) {
    // Старые выпуски уже хранят передачи по игрокам, но без имени лидера.
    let assist = entry.topAssist;
    if (assist === undefined && names && entry.lines) {
        const players = Object.create(null);
        addHallPlayers(players, names, entry);
        assist = allTimeLeaders({ players }, 'assists', 1)[0];
    }
    const rows = [
        ['Чемпион', entry.champion && archiveTeamLabel(entry.champion)],
        ['Второе место', entry.runnerUp && archiveTeamLabel(entry.runnerUp)],
        ['Третье место', entry.bronze && archiveTeamLabel(entry.bronze)],
        ['Бомбардир', entry.topScorer && `${escapeHtml(entry.topScorer.name)} · Голы ${Number(entry.topScorer.goals) || 0}`],
        ['Ассистент', assist && `${escapeHtml(assist.name)} · Передачи ${Number(assist.assists) || 0}`],
        ['Ваша команда', entry.userTeam && archiveTeamLabel(entry.userTeam)]
    ];
    return `<dl class="archive-facts">${rows.filter(([, value]) => value).map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function bindArchiveFilters(root, selection, render) {
    root.querySelectorAll('[data-archive-filter]').forEach(select => {
        select.onchange = () => {
            const field = select.dataset.archiveFilter;
            if (field === 'tournament') selection.season = '';
            selection[field] = select.value;
            render();
            root.querySelector(`[data-archive-filter="${field}"]`)?.focus({ preventScroll: true });
        };
    });
}

// До появления lines игра хранила общую сумму игрока за клуб без списка
// розыгрышей. Восстанавливаем её только если все возможные источники выбраны.
function legacyArchivePlayers(hall, old) {
    const rows = Object.create(null);
    const info = { rows, totals: 0, museum: 0, partial: false, ambiguous: false };
    if (!old.length) return info;
    const records = hall.tournaments.map(archiveRecord);
    const legacy = records.filter(r => !Array.isArray(r.entry.lines));
    const selected = new Set(old.map(r => r.entry));
    const count = Object.values(hall.titles || {}).reduce((n, k) => n + k, 0);
    const retired = Object.values(hall.retired || {}).reduce((n, b) => n + b.count, 0);
    const complete = count <= records.length + retired;
    const leagues = typeof CLUB_LEAGUES!=='undefined'?CLUB_LEAGUES:typeof TOP5_LEAGUES!=='undefined'?TOP5_LEAGUES:{};
    const national = new Set(['worldcup', 'euro', 'copa','unl']);
    const russian = new Set(['rpl', 'fnl', 'ruscup', 'superru']);
    const possible = new Map();
    function sources(team) {
        if (possible.has(team)) return possible.get(team);
        const original = typeof originalTeamName === 'function' ? originalTeamName(team) : team;
        const league = Object.keys(leagues).find(id => leagues[id].teams.includes(original));
        const nation = typeof NATIONS !== 'undefined' && Object.hasOwn(NATIONS, team);
        const options = legacy.filter(({ tournament, entry }) => {
            if ([entry.champion, entry.runnerUp, entry.bronze, entry.userTeam].some(t => t?.name === team)
                || entry.topScorer?.team === team) return true;
            if (league) return !national.has(tournament) && !russian.has(tournament)
                && (!leagues[tournament] || league === tournament);
            if (nation && HISTORY_COMPETITIONS[tournament]) return national.has(tournament);
            return true;
        });
        possible.set(team, options);
        return options;
    }

    const accounted = new Set();
    if (complete) for (const [key, p] of Object.entries(hall.players || {})) {
        let options = sources(p.team);
        if (!options.length || !options.some(r => selected.has(r.entry))) continue;
        // Иногда все его выступления подтверждаются записями о награде.
        const leaders = options.filter(r => r.entry.topScorer?.name === p.name && r.entry.topScorer.team === p.team);
        if (leaders.length && leaders.length === p.tournaments) options = leaders;
        if (options.some(r => !selected.has(r.entry)) || p.tournaments > options.length) {
            info.ambiguous = true;
            continue;
        }
        rows[key] = { ...p };
        accounted.add(key);
        info.totals++;
    }

    // Для карьеры есть ещё снимки своей команды в музее. Не смешиваем
    // параллельный кубок с лигой и не сопоставляем неоднозначные снимки.
    const clubs = typeof readMuseum === 'function' ? readMuseum().clubs : {};
    const snapshots = new Map();
    for (const [team, club] of Object.entries(clubs)) {
        for (const s of club.seasons || []) {
            if (!s.players?.length || s.cup || s.cupWinner || s.cupTrophy) continue;
            const id = archiveCompetitionKey({ competitionId: s.competitionId, format: s.fmt }).tournament;
            const matches = records.filter(r => r.tournament === id && r.entry.date === s.date &&
                (r.entry.seriesId || null) === (s.seriesId || null) &&
                (r.entry.seasonNumber || null) === (s.seasonNumber || null) &&
                (!r.entry.userTeam || r.entry.userTeam.name === team));
            if (matches.length !== 1 || !selected.has(matches[0].entry)) continue;
            const entry = matches[0].entry;
            if (!snapshots.has(entry)) snapshots.set(entry, new Map());
            const teams = snapshots.get(entry);
            teams.set(team, teams.has(team) ? null : s.players);
        }
    }
    for (const { entry } of old) {
        const saved = new Set();
        for (const [team, players] of snapshots.get(entry) || []) {
            for (const p of players || []) {
                const key = p.name + '|' + team;
                if (accounted.has(key)) continue;
                saved.add(key);
                const row = rows[key] ||= { name: p.name, team, goals: 0, assists: 0, matches: 0, motm: 0 };
                for (const k of ['goals', 'assists', 'matches', 'motm']) row[k] += p[k] || 0;
                info.museum++;
            }
        }
        const top = entry.topScorer;
        if (!top) continue;
        const key = top.name + '|' + (top.team || '');
        if (accounted.has(key) || saved.has(key)) continue;
        const row = rows[key] ||= { name: top.name, team: top.team || '', goals: 0, assists: 0, matches: 0 };
        row.goals += top.goals || 0;
        row.incomplete = true;
        info.partial = true;
    }
    return info;
}

function mergeArchivePlayers(players, rows) {
    for (const [key, row] of Object.entries(rows)) {
        if (!players[key]) players[key] = { ...row };
        else {
            const p = players[key];
            for (const k of ['goals', 'assists', 'matches', 'motm', 'titles', 'tournaments']) p[k] = (p[k] || 0) + (row[k] || 0);
            if (row.incomplete) p.incomplete = true;
        }
    }
}

function archiveTotals(hall, shown, selection) {
    const old = shown.filter(r => !Array.isArray(r.entry.lines));
    const recovery = legacyArchivePlayers(hall, old);
    if (!selection.tournament && !selection.season) {
        const { titles, byCompetition, bigWins, highScoring, bestSeasons, records } = hall;
        const players = combinedHallPlayers(hall);
        const extra = Object.entries(recovery.rows).filter(([key]) => !Object.hasOwn(hall.players || {}, key));
        mergeArchivePlayers(players, Object.fromEntries(extra));
        return { titles, byCompetition, bigWins, highScoring, bestSeasons, records, players, old, recovery };
    }
    const players = Object.create(null);
    const earlier = !selection.season && hall.retired?.[selection.tournament];
    if (earlier) {
        for (const [key, row] of Object.entries(earlier.players)) players[key] = { ...row };
    }
    mergeArchivePlayers(players, recovery.rows);
    const titles = Object.create(null);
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
    return { players, titles, old, recovery, earlier: earlier?.count || 0, bigWins: hallTopFive(bigWins), highScoring: hallTopFive(highScoring),
        bestSeasons: hallTopFive(bestSeasons) };
}

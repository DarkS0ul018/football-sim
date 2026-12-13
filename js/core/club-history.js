// Итоги за команду игрока. Здесь одна игра — один матч, включая ответные встречи.
// Параллельный кубок не меняет таблицу лиги, но входит в показатели сезона клуба.
const MUSEUM_KEY = 'footballSimPro.museum';

function readMuseum() {
    try {
        const d = JSON.parse(localStorage.getItem(MUSEUM_KEY));
        if (d?.clubs) return d;
    } catch (e) { /* старое или повреждённое сохранение */ }
    return { clubs: {} };
}

function museumClubs() {
    return Object.entries(readMuseum().clubs).map(([name, c]) => ({ name, ...c }))
        .sort((a, b) => b.trophies.length - a.trophies.length || b.seasons.length - a.seasons.length);
}

function betterClubWin(a, b) {
    return b && (!a || b.diff > a.diff || (b.diff === a.diff && b.my > a.my)) ? b : a;
}

function clubFixtureStats(team) {
    const totals = { w: 0, d: 0, l: 0, gf: 0, ga: 0, bigWin: null };
    const cup = state.cup?.rounds.flatMap(r => r.matches) || [];
    for (const m of [...allPlayedMatches(), ...cup]) {
        if (!m.isFinished || !m.involves(team)) continue;
        const home = m.team1.id === team.id;
        for (const score of m.legs === 2 ? [m.leg1, m.leg2] : [m.aggregateScore]) {
            const my = home ? score.t1 : score.t2, their = home ? score.t2 : score.t1;
            totals[my > their ? 'w' : my < their ? 'l' : 'd']++;
            totals.gf += my;
            totals.ga += their;
            if (my > their) {
                totals.bigWin = betterClubWin(totals.bigWin, {
                    diff: my - their, my, text: `${team.name} ${my}:${their} ${home ? m.team2.name : m.team1.name}`
                });
            }
        }
    }
    return totals;
}

function clubPlayerStats(team) {
    const rows = [];
    for (const p of Object.values(playerStats)) {
        if (p.teamId !== team.id) continue;
        const cup = (p.log || []).filter(m => m.cup);
        const row = { name: p.name, matches: p.matches || 0, goals: p.goals || 0, assists: p.assists || 0,
            motm: p.motm || 0, rated: p.rated || 0, ratingSum: p.ratingSum || 0 };
        for (const game of cup) {
            row.matches++;
            row.goals += game.g || 0;
            row.assists += game.a || 0;
            if (game.motm) row.motm++;
            if (game.rt) { row.rated++; row.ratingSum += game.rt; }
        }
        if (row.matches || row.goals || row.assists) rows.push(row);
    }
    return rows;
}

function mergeClubPlayers(target, players) {
    for (const p of players) {
        const row = Object.hasOwn(target, p.name) ? target[p.name] : { seasons: 0 };
        for (const k of ['matches', 'goals', 'assists', 'motm', 'rated', 'ratingSum']) {
            row[k] = (row[k] || 0) + (p[k] || 0);
        }
        row.seasons = (row.seasons || 0) + 1;
        Object.defineProperty(target, p.name, { value: row, enumerable: true, configurable: true, writable: true });
    }
}

function clubSnapshot(team) {
    const st = state.settings;
    const players = clubPlayerStats(team);
    const top = [...players].sort((a, b) => b.goals - a.goals || b.assists - a.assists)[0];
    const cup = isCareer() && userCupResult();
    return {
        ...clubFixtureStats(team), players, date: new Date().toLocaleDateString('ru-RU'),
        fmt: st.seriesTitle || st.title || formatLabel(st), competitionId: competitionOfSettings(st),
        seriesId: st.seriesId, seasonNumber: st.seasonNumber, editionYear: st.editionYear,
        cup: cup?.text || null, cupTrophy: !!cup?.trophy, cupWinner: state.cup?.winner?.name,
        top: top?.goals ? `${top.name} (${top.goals})` : ''
    };
}

function updateClubRecords(records, s) {
    const context = { date: s.date, fmt: s.fmt, seasonNumber: s.seasonNumber };
    if (s.bigWin) records.bigWin = betterClubWin(records.bigWin, { ...context, ...s.bigWin });
    if (!records.bestSeason || s.w > records.bestSeason.w) records.bestSeason = { ...context, w: s.w };
    for (const p of s.players || []) {
        if (p.goals > (records.seasonGoals?.n || 0)) records.seasonGoals = { ...context, name: p.name, n: p.goals };
        if (p.assists > (records.seasonAssists?.n || 0)) records.seasonAssists = { ...context, name: p.name, n: p.assists };
    }
}

function clubTrophies(s) {
    const info = { date: s.date, seasonNumber: s.seasonNumber, editionYear: s.editionYear };
    const trophies = [];
    if (s.trophy) trophies.push({ ...info, title: s.fmt, competitionId: s.competitionId });
    if (s.cupTrophy) trophies.push({ ...info, title: 'Кубок лиги', league: s.fmt });
    return trophies;
}

function museumRecord() {
    if (!hasHumans() || state.museumRecorded || state.settings.stageOnly) return;
    const mus = readMuseum();
    for (const team of humanTeams()) {
        const c = Object.hasOwn(mus.clubs, team.name) ? mus.clubs[team.name] :
            { trophies: [], seasons: [], players: {}, records: {} };
        const result = getUserResult(team);
        const s = { ...clubSnapshot(team), place: result.text, trophy: result.trophy };
        if (!s.seriesId && isCareer() && !isNationCareer()) s.seasonNumber = readCareer().seasons.at(-1)?.season;
        c.emoji = team.emoji;
        c.seasons.unshift(s);
        // За пределами последних 40 турниров оставляем краткие итоги и рекорды.
        if (c.seasons[40]) delete c.seasons[40].players;
        c.trophies.unshift(...clubTrophies(s));
        mergeClubPlayers(c.players, s.players);
        updateClubRecords(c.records, s);
        Object.defineProperty(mus.clubs, team.name, { value: c, enumerable: true, configurable: true, writable: true });
    }
    try {
        localStorage.setItem(MUSEUM_KEY, JSON.stringify(mus));
    } catch (e) {
        notify('Недостаточно места для обновления музея. Сохраните резервную копию игры.');
        return;
    }
    state.museumRecorded = true;
    renderHomeAchievements();
}

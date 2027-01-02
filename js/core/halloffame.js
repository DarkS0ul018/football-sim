// ===== ЗАЛ СЛАВЫ: чемпионы всех турниров и рекорды =====
// Хранится в localStorage отдельно от турнира и карьеры.

const HALL_KEY = 'footballSimPro.hall';
const HALL_LIMIT = 250;
const HISTORY_COMPETITIONS = {
    ucl: 'Лига чемпионов', uel: 'Лига Европы', uecl: 'Лига конференций',
    unl: 'Лига наций УЕФА', euro: 'Чемпионат Европы', worldcup: 'Чемпионат мира', copa: 'Кубок Америки', clubwc: 'Клубный чемпионат мира',
    rpl: 'РПЛ', fnl: 'Первая лига', ruscup: 'Кубок России', superru: 'Суперкубок России', superuefa: 'Суперкубок УЕФА',
    ...Object.fromEntries(Object.entries(typeof ADDED_LEAGUES==='undefined'?{}:ADDED_LEAGUES).map(([k,l])=>[k,l.title])),
    eng: 'Чемпионат Англии', esp: 'Чемпионат Испании', ita: 'Чемпионат Италии', ger: 'Чемпионат Германии', fra: 'Чемпионат Франции'
};

function historyCompetition(entry) {
    if (entry.competitionId && HISTORY_COMPETITIONS[entry.competitionId]) return entry.competitionId;
    const format = String(entry.format || '').toLocaleLowerCase('ru-RU').replace(/^[^\p{L}]+/u, '');
    const found = Object.entries(HISTORY_COMPETITIONS).find(([, label]) => {
        const key = label.toLocaleLowerCase('ru-RU');
        return format === key || [':', ',', ' '].some(separator => format.startsWith(key + separator));
    });
    return found?.[0] || '';
}

function competitionOfSettings(settings) {
    if(settings.smallTournament)return ''; // Не записываем малые турниры в историю РПЛ и сборных.
    if (settings.ucl) return settings.euroCup || 'ucl';
    if (HISTORY_COMPETITIONS[settings.teamType] && isNationType(settings.teamType)) return settings.teamType;
    if (settings.competitionId) return settings.competitionId;
    if (settings.leagueCode) return settings.leagueCode;
    if (settings.mode === 'league' && ['russia', 'fnl'].includes(settings.teamType)) return settings.teamType === 'russia' ? 'rpl' : 'fnl';
    return historyCompetition({ format: formatLabel(settings) });
}

function archiveCompetitionKey(entry) {
    const id = historyCompetition(entry);
    const title = HISTORY_COMPETITIONS[id] || String(entry.format || '').replace(/^[^\p{L}\p{N}]+/u, '')
        .split(',')[0].replace(/\s*·\s*сезон\s+\d+.*$/iu, '').trim() || 'Свой турнир';
    return { brand: id || 'custom', tournament: id || `custom:${title}`, title };
}

function archiveSeason(entry) {
    const format = String(entry.format || '');
    const range = `${format} ${entry.editionSeason || ''}`.match(/\b((?:19|20)\d{2}\/\d{2}(?:\d{2})?)\b/)?.[1];
    const year = Number(entry.editionYear) || Number(format.match(/\b((?:19|20)\d{2})\b/)?.[1]);
    const number = Number(entry.seasonNumber) || Number(format.match(/сезон\s+(\d{1,3})(?!\d)/iu)?.[1]);
    if (number > 0 && !year) return { key: `series:${number}`, label: `Сезон ${number}`, order: number };
    if (range) return { key: `edition:${range}`, label: range, order: Number(range.slice(0, 4)) };
    if (year >= 1900) return { key: `edition:${year}`, label: String(year), order: year };
    const completed = Number(String(entry.date || '').match(/\b((?:19|20)\d{2})\b/)?.[1]);
    return completed ? { key: `completed:${completed}`, label: `Завершены в ${completed}`, order: completed }
        : { key: 'unknown', label: 'Без сезона и даты', order: 0 };
}

function readHall() {
    try {
        const data = JSON.parse(localStorage.getItem(HALL_KEY));
        if (data && Array.isArray(data.tournaments)) return data;
    } catch (e) { /* ignore */ }
    return { tournaments: [], titles: {}, records: {} };
}

function writeHall(data) {
    try { localStorage.setItem(HALL_KEY, JSON.stringify(data)); return true; } catch { return false; }
}

function clearHall() {
    try { localStorage.removeItem(HALL_KEY); } catch (e) { /* ignore */ }
}

// Все сыгранные матчи турнира (группы/лига + плей-офф), без повторов
function allPlayedMatches() {
    const set = new Set([...(state.qualifyingMatches || []), ...(state.groupMatches || []), ...state.matches, ...state.tournamentHistory.flatMap(r => r.matches)]);
    return [...set].filter(m => m.isFinished);
}

const teamRef = t => t ? { name: t.name, emoji: t.emoji } : null;

// Записывает завершённый турнир (вызывается один раз на экране результатов)
function recordTournamentInHall(champion) {
    if (state.hallRecorded || !champion || state.settings.stageOnly) return;
    const hall = readHall();

    const players = Object.values(playerStats);
    const top = allTimeLeaders({ players }, 'goals', 1)[0];
    const assist = allTimeLeaders({ players }, 'assists', 1)[0];
    const teams = new Map([...state.teams, ...(state.extraTeams || [])].map(t => [t.id, t.name]));
    let runnerUp = null;
    if (state.settings.mode === 'league') runnerUp = sortGroup([...state.teams])[1];
    else {
        const final = state.tournamentHistory[state.tournamentHistory.length - 1]?.matches[0];
        if (final) runnerUp = final.winner === final.team1 ? final.team2 : final.team1;
    }

    hall.nextEdition = (Number(hall.nextEdition) || hall.tournaments.length) + 1;
    hall.tournaments.unshift({
        editionId: hall.nextEdition,
        date: new Date().toLocaleDateString('ru-RU'),
        format: formatLabel(state.settings),
        competitionId: competitionOfSettings(state.settings),
        seriesId: state.settings.seriesId || null,
        seasonNumber: state.settings.seasonNumber || null,
        editionYear: state.settings.editionYear || null,
        editionSeason: state.settings.euroDrawData?.season || null,
        qualifyingMatches: (state.qualifyingMatches || []).length,
        champion: teamRef(champion),
        runnerUp: teamRef(runnerUp),
        bronze: teamRef(state.matches.find(match => match.isThirdPlace)?.winner),
        topScorer: top && top.goals ? { name: top.name, team: teams.get(top.teamId) || '', goals: top.goals } : null,
        topAssist: assist ? { name: assist.name, team: teams.get(assist.teamId) || '', assists: assist.assists } : null,
        userTeam: isCareer() && state.userTeam ? teamRef(state.userTeam) : null
    });
    const edition = hall.tournaments[0];
    const tournament = HISTORY_COMPETITIONS[edition.competitionId] || edition.format;
    // Пары «игрок + команда» хранятся один раз. Для каждого розыгрыша сохраняем
    // [индекс, голы, передачи, матчи, награды игрока матча], включая матчи без результативных действий.
    const names = hall.playerIndex ||= [];
    const ids = new Map(names.map(([name, team], i) => [name + '|' + team, i]));
    const lines = edition.lines = [];
    for (const p of players) {
        if (!p.matches && !p.goals && !p.assists) continue;
        const team = teams.get(p.teamId) || '';
        const key = p.name + '|' + team;
        if (!ids.has(key)) ids.set(key, names.push([p.name, team]) - 1);
        lines.push(ids.get(key), p.goals || 0, p.assists || 0, p.matches || 0, p.motm || 0);
    }

    // За пределами подробной истории оставляем отдельные суммы по турнирам.
    // Старое hall.players не содержит разбивки по соревнованиям.
    while (hall.tournaments.length > HALL_LIMIT) {
        const old = hall.tournaments.pop();
        if (!Array.isArray(old.lines)) continue;
        const { tournament, title } = archiveCompetitionKey(old);
        const bucket = (hall.retired ||= {})[tournament] ||= { title, count: 0, players: {} };
        bucket.count++;
        addHallPlayers(bucket.players, hall.playerIndex, old);
    }
    hall.titles ||= {};
    hall.titles[champion.name] = (hall.titles[champion.name] || 0) + 1;
    hall.emojis = { ...hall.emojis, [champion.name]: champion.emoji };
    hall.byCompetition ||= {};
    const counts = hall.byCompetition[tournament] ||= {};
    counts[champion.name] = (counts[champion.name] || 0) + 1;

    const games = [];
    for (const m of allPlayedMatches()) {
        const legs = m.legs === 2 ? [m.leg1, m.leg2] : [{ t1: m.score1, t2: m.score2 }];
        for (const { t1, t2 } of legs) {
            games.push({ diff: Math.abs(t1 - t2), total: t1 + t2, text: `${m.team1.name} ${t1}:${t2} ${m.team2.name}` });
        }
    }
    // Для объединённого топ-5 достаточно пяти лучших результатов каждого выпуска.
    for (const [field, metric] of [['bigWins', 'diff'], ['highScoring', 'total']]) {
        const list = games.filter(g => g[metric] > 0).sort((a, b) => b[metric] - a[metric]).slice(0, 5);
        edition[field] = list.map(g => [g[metric], g.text]);
        const rows = list.map(g => ({ value: g[metric], text: g.text, where: tournament }));
        hall[field] = hallTopFive([...(hall[field] || []), ...rows]);
    }
    hall.bestSeasons = hallTopFive([...(hall.bestSeasons || []), ...players.filter(p => p.goals > 0)
        .map(p => ({ value: p.goals, text: `${p.name} (${teams.get(p.teamId) || ''})`, where: tournament }))]);
    hall.records ||= {};
    for (const [key, list] of [['biggestWin', hall.bigWins], ['mostGoals', hall.highScoring], ['topScorer', hall.bestSeasons]]) {
        if (list.length && list[0].value > (hall.records[key]?.value ?? 0)) hall.records[key] = list[0];
    }
    state.hallRecorded = writeHall(hall);
    if (!state.hallRecorded && typeof notify === 'function') notify('Не удалось записать турнир в архив. Проверьте свободное место в браузере.');
}

function hallTopFive(rows) {
    return rows.sort((a, b) => b.value - a.value).slice(0, 5);
}

function addHallPlayers(players, names, edition, visit) {
    const { lines, champion } = edition;
    if (!Array.isArray(lines)) return;
    for (let i = 0; i + 4 < lines.length; i += 5) {
        const pair = names?.[lines[i]];
        if (!pair) continue;
        const [name, team] = pair;
        const key = name + '|' + team;
        const p = players[key] ||= { name, team, goals: 0, assists: 0, matches: 0 };
        p.goals += lines[i + 1];
        p.assists += lines[i + 2];
        p.matches += lines[i + 3];
        p.motm = (p.motm || 0) + lines[i + 4];
        p.tournaments = (p.tournaments || 0) + 1;
        p.titles = (p.titles || 0) + Number(team === champion?.name);
        if (visit && lines[i + 1]) visit(name, team, lines[i + 1]);
    }
}

function combinedHallPlayers(hall) {
    const players = Object.create(null);
    for (const [key, p] of Object.entries(hall.players || {})) players[key] = { ...p };
    for (const bucket of Object.values(hall.retired || {})) {
        for (const [key, row] of Object.entries(bucket.players)) {
            const p = players[key] ||= { name: row.name, team: row.team };
            for (const k of ['goals', 'assists', 'matches', 'motm', 'tournaments', 'titles']) p[k] = (p[k] || 0) + row[k];
        }
    }
    for (const edition of hall.tournaments) addHallPlayers(players, hall.playerIndex, edition);
    return players;
}

// Таблица «за все время»: goals | assists | total | motm
function allTimeLeaders(hall, by = 'goals', n = 10, includePlayed = false) {
    const val = p => by === 'total' ? p.goals + p.assists : p[by];
    const players = hall.tournaments ? combinedHallPlayers(hall) : hall.players;
    return Object.values(players || {}).filter(p => val(p) > 0 || (includePlayed && p.matches > 0)).sort((a, b) => val(b) - val(a)
        || (by === 'goals' ? b.assists - a.assists : b.goals - a.goals)
        || a.matches - b.matches || a.name.localeCompare(b.name, 'ru')).slice(0, n);
}

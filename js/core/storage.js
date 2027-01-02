// ===== СОХРАНЕНИЕ ТУРНИРА В localStorage =====
// Матчи и команды ссылаются друг на друга, поэтому сохраняем их по id и при загрузке связываем обратно.
// Сохраняем только «между матчами»: живой матч, прерванный перезагрузкой, просто начнётся заново.

const SAVE_KEY = 'footballSimPro.save';
const SAVE_VERSION = 3; // v3: составы (схема, свежесть, дисквалификации), туры, лига

// ===== МОИ СОХРАНЕНИЯ: у каждого турнира и серии — свой слот =====
// Индекс слотов (для списка на главной) и данные каждого слота хранятся отдельно.
// Слот: { tournament: данные турнира | null, series: состояние серии | null }.
const SLOTS_KEY = 'footballSimPro.slots';
const SLOT_PREFIX = 'footballSimPro.slot.';
let currentSlotId = null;

function readSlotIndex() {
    try { const l = JSON.parse(localStorage.getItem(SLOTS_KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

function writeSlotIndex(list) {
    localStorage.setItem(SLOTS_KEY, JSON.stringify(list));
}

function readSlot(id) {
    if (!id) return null;
    try { return JSON.parse(localStorage.getItem(SLOT_PREFIX + id)) || null; } catch (e) { return null; }
}

function newSlotId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Описание слота для списка: турнир, а между турнирами серии — сама серия
function describeSlot(slot) {
    if (slot.tournament && slot.tournament.version === SAVE_VERSION) {
        const d = describeSave(slot.tournament);
        if (slot.series && typeof describeSeries === 'function') return { title: describeSeries(slot.series).title, details: d.title + ' · ' + d.details };
        return d;
    }
    if (slot.series && typeof describeSeries === 'function') return describeSeries(slot.series);
    return { title: 'Сохранение', details: '' };
}

function signalProgress() {
    if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new Event('football-save'));
}

function writeSlot(id, slot) {
    const key = SLOT_PREFIX + id;
    try {
        const info = describeSlot(slot);
        const list = readSlotIndex().filter(s => s.id !== id);
        const previous = localStorage.getItem(key);
        list.unshift({ id, savedAt: Date.now(), title: info.title, details: info.details, series: !!slot.series,
            fixture: slot.tournament?.fixture, career:slot.tournament?.settings?.gameMode==='career' });
        localStorage.setItem(key, JSON.stringify(slot));
        try {
            writeSlotIndex(list);
            signalProgress();
            return true;
        } catch (error) {
            if (previous === null) localStorage.removeItem(key);
            else localStorage.setItem(key, previous);
        }
    } catch (error) { /* хранилище недоступно или переполнено */ }
    if (typeof notify === 'function') notify('Не удалось сохранить турнир. Проверьте свободное место или экспортируйте старые сохранения.');
    return false;
}

function deleteSlot(id) {
    try {
        writeSlotIndex(readSlotIndex().filter(s => s.id !== id));
        localStorage.removeItem(SLOT_PREFIX + id);
        if (currentSlotId === id) currentSlotId = null;
        signalProgress();
        return true;
    } catch (e) {
        if (typeof notify === 'function') notify('Не удалось удалить сохранение.');
        return false;
    }
}

// Новый одиночный турнир — в новый слот (прежние сохранения не трогаем)
function startNewSlot() {
    currentSlotId = null;
}

// Старое единственное сохранение → первый слот
(function migrateOldSave() {
    try {
        const old = localStorage.getItem(SAVE_KEY);
        if (!old) return;
        const data = JSON.parse(old);
        if (data && data.version === SAVE_VERSION && writeSlot(newSlotId(), { tournament: data, series: null })) localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* ignore */ }
})();

function serializeMatch(m) {
    return {
        id: m.id, t1: m.team1.id, t2: m.team2.id, legs: m.legs, stage: m.stage,
        roundName: m.roundName, roundIndex: m.roundIndex,
        ...(m.formatSize ? {formatSize:m.formatSize} : {}),
        isFinished: m.isFinished, isFinal: m.isFinal, isThirdPlace: !!m.isThirdPlace, isStageOnly: !!m.isStageOnly,
        leg1: m.leg1, leg2: m.leg2, currentLeg: m.currentLeg,
        score1: m.score1, score2: m.score2, penalties: m.penalties,
        winner: m.winner ? m.winner.id : null, isAutoSimulated: m.isAutoSimulated, extraTime: m.extraTime, matchday: m.matchday || null,
        goals: m.goals || [], reds: m.reds || [], motms: m.motms || [], weather: m.weather || null,
        ...(m.chanceLines ? { chanceLines: m.chanceLines } : {}),
        ...(m.replayMoments?.length ? { replayMoments: m.replayMoments } : {})
    };
}

function deserializeMatch(d, teamById) {
    const m = new Match(d.id, teamById(d.t1), teamById(d.t2), d.legs, d.stage, d.roundName, d.roundIndex);
    // Загружаемый турнир может отличаться от предыдущего открытого.
    if([5,7,8,11].includes(d.formatSize))m.formatSize=d.formatSize;
    else delete m.formatSize;
    Object.assign(m, {
        isFinished: d.isFinished, isFinal: d.isFinal, isThirdPlace: !!d.isThirdPlace, isStageOnly: !!d.isStageOnly,
        leg1: d.leg1, leg2: d.leg2, currentLeg: d.currentLeg,
        score1: d.score1, score2: d.score2, penalties: d.penalties,
        winner: d.winner == null ? null : teamById(d.winner),
        isAutoSimulated: d.isAutoSimulated, extraTime: !!d.extraTime, matchday: d.matchday || undefined,
        goals: d.goals || [], reds: d.reds || [], motms: d.motms || [], weather: d.weather || null,
        chanceLines: d.chanceLines || null,
        replayMoments: Array.isArray(d.replayMoments) ? d.replayMoments : []
    });
    return m;
}

// Та же встреча открывается из меню и из календаря текущего этапа.
function nextScheduledMatch() {
    return (state.cup && userCupMatch()) ||
        state.matches.find(m => !m.isFinished && (!hasHumans() || isUserMatch(m))) || null;
}

function fixturePreview(match) {
    if (!match) return null;
    return {
        home: teamRef(match.team1), away: teamRef(match.team2),
        competition: match.cup ? '' : competitionOfSettings(state.settings),
        title: match.cup ? 'Кубок лиги' : formatLabel(state.settings),
        round: match.roundName, managed: hasHumans(),
        neutral: !getHomeSide(match, 1)
    };
}

function saveGame() {
    if (state.settings?.quickMatch) return false;
    if (!state.teams.length || state.champion || (typeof matchInProgress !== 'undefined' && matchInProgress)) return false;
    // Матч, не доигранный до конца, не сохраняем — его счёт ещё не окончательный
    const cupMatches = state.cup ? state.cup.rounds.flatMap(r => r.matches) : [];
    const live = [...state.matches, ...cupMatches].find(m => !m.isFinished && (m.score1 || m.score2 || m.leg1.t1 || m.leg1.t2 || m.currentLeg === 2));
    if (live) return false;

    // Плей-офф: текущие матчи лежат и в state.matches, и в истории. Храним каждый один раз.
    const all = [];
    const indexOf = new Map();
    const ref = m => {
        if (!indexOf.has(m)) { indexOf.set(m, all.length); all.push(serializeMatch(m)); }
        return indexOf.get(m);
    };
    const data = {
        version: SAVE_VERSION,
        fixture: fixturePreview(nextScheduledMatch()),
        savedAt: Date.now(),
        settings: state.settings,
        teams: state.teams.map(t => ({ id: t.id, name: t.name, emoji: t.emoji, rating: t.rating, stats: t.stats })),
        extraTeams: (state.extraTeams || []).map(t => ({ id: t.id, name: t.name, emoji: t.emoji, rating: t.rating, stats: t.stats })),
        groups: state.groups.map(g => g.map(t => t.id)),
        groupMatches: state.settings.mode === 'groups' ? [] : state.groupMatches.map(ref),
        qualifyingMatches: (state.qualifyingMatches || []).map(ref),
        currentMatches: state.matches.map(ref),
        history: state.tournamentHistory.map(r => ({ round: r.round, roundIndex: r.roundIndex, matches: r.matches.map(ref) })),
        matches: all,
        currentRound: state.currentRound,
        userTeam: state.userTeam ? state.userTeam.id : null,
        userTeamEliminated: state.userTeamEliminated,
        userTeams: (state.userTeams || []).map(t => t.id),
        eliminated: state.eliminated || [],
        squads: state.squads,
        rosters: state.rosters,
        playerStats,
        cup: serializeCup(),
        news: state.news || [],
        newsMeta: state.newsMeta || null,
        uclPhase: state.uclPhase || null,
        uclRanking: state.uclRanking || null
    };
    // В свой слот: серия хранит рядом своё состояние
    if (!currentSlotId) currentSlotId = newSlotId();
    const slot = readSlot(currentSlotId) || { tournament: null, series: null };
    slot.tournament = data;
    return writeSlot(currentSlotId, slot);
}

// Турнир из слота (по умолчанию — текущего)
function readSave(id = currentSlotId) {
    const slot = readSlot(id);
    const data = slot && slot.tournament;
    return data && data.version === SAVE_VERSION ? data : null;
}

// Турнир закончен или брошен: слот одиночного турнира удаляется, у серии остаётся сама серия
function clearSave(id = currentSlotId) {
    if (!id) return;
    const slot = readSlot(id);
    if (slot && slot.series) { slot.tournament = null; writeSlot(id, slot); }
    else deleteSlot(id);
}

function upgradeEuroPlaceholderRosters() {
    if (state.settings.euroDraw !== 'realistic' || !state.rosters) return;
    for (const team of state.teams) {
        const source = EURO_ROSTERS[registeredClubKey(team.name)];
        const roster = state.rosters[team.name];
        const prefix = `${team.name} №`;
        if (!source || !roster?.length || !roster.every(p => !p.playerId && p.name.startsWith(prefix)
            && /^\d+$/.test(p.name.slice(prefix.length)))) continue;

        // Старые протоколы и статистика сыгранных матчей остаются на прежних именах.
        for (const player of roster) {
            const key = `${team.id}-${player.number}`;
            const stats = playerStats[key];
            if (!stats) continue;
            if (stats.matches || stats.goals || stats.assists || stats.log?.length) {
                const id = `euro-archive:${key}`;
                playerStats[id] = { ...stats, id, archived: true };
            }
            delete playerStats[key];
        }
        const squad = buildBaseRoster(team.name, teamRatings[team.name] ?? source[0]);
        state.rosters[team.name] = squad;
        team.rating ??= teamRatings[team.name] ?? source[0];
        initTeamSquad(team, getSquad(team));
        initTeamPlayerStats(team);
    }
}

function loadGame(id = currentSlotId) {
    const data = readSave(id);
    if (!data) return false;

    try {
        if (!data.settings || !data.teams?.length || !data.squads || !data.playerStats) return false;
        const makeTeam = d => {
            const t = new Team(d.id, d.name, d.emoji, d.rating);
            t.stats = d.stats || t.stats;
            return t;
        };
        const teams = data.teams.map(makeTeam);
        const extraTeams = (data.extraTeams || []).map(makeTeam);
        const index = new Map([...teams, ...extraTeams].map(team => [team.id, team]));
        if (index.size !== teams.length + extraTeams.length
            || new Set(teams.map(team => competitionTeamKey(team.name))).size !== teams.length) return false;
        const teamById = id => {
            if (!index.has(id)) throw new Error('В сохранении отсутствует команда');
            return index.get(id);
        };
        const matches = data.matches.map(d => deserializeMatch(d, teamById));
        const matchByIndex = i => {
            if (!matches[i]) throw new Error('В сохранении отсутствует матч');
            return matches[i];
        };
        const groups = data.groups.map(g => g.map(teamById));
        const groupMatches = (data.groupMatches || []).map(matchByIndex);
        const qualifyingMatches = (data.qualifyingMatches || []).map(matchByIndex);
        const history = data.history.map(r => ({ round: r.round, roundIndex: r.roundIndex, matches: r.matches.map(matchByIndex) }));
        if (history.some(round => {
            const entered = round.matches.flatMap(match => [match.team1.id, match.team2.id]);
            return new Set(entered).size !== entered.length;
        })) return false;
        const current = data.currentMatches.map(matchByIndex);
        const last = history[history.length - 1];
        const userTeam = data.userTeam == null ? null : teamById(data.userTeam);
        const userTeams = (data.userTeams || []).map(teamById);
        const cup = deserializeCup(data.cup, teamById);
        Object.assign(state, {
            settings: data.settings, teams, extraTeams, groups, groupMatches, qualifyingMatches, tournamentHistory: history,
            matches: last && current.length && last.matches[0] === current[0] ? last.matches : current,
            currentRound: data.currentRound, userTeam, userTeams, userTeamEliminated: data.userTeamEliminated,
            eliminated: data.eliminated || (data.userTeamEliminated && userTeam ? [userTeam.id] : []),
            champion: null, activeMatch: null, squads: data.squads, rosters: data.rosters || null, cup,
            news: data.news || [], newsMeta: data.newsMeta || null,
            uclPhase: data.uclPhase || null, uclRanking: data.uclRanking || null,
            seriesProcessed: false, seasonRecorded: false, hallRecorded: false, museumRecorded: false
        });
        playerStats = data.playerStats;
        upgradeEuroPlaceholderRosters();
        currentSlotId = id;
        return true;
    } catch (error) { return false; }
}

// Краткое описание сохранения для кнопки «Продолжить»
// Название турнира для карточки «Продолжить»
function saveTournamentName(s) {
    if (s.title) return s.title.replace(/^[^А-Яа-яA-Za-z]+/, '');
    if (s.ucl) return (EURO_CUPS[s.euroCup || 'ucl'] || EURO_CUPS.ucl).title.replace(/^[^А-Яа-я]+/, '');
    if (typeof NATION_CUPS !== 'undefined' && NATION_CUPS[s.teamType]) return NATION_CUPS[s.teamType].title;
    const n = s.count;
    const word = n % 10 === 1 && n % 100 !== 11 ? 'команда' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'команды' : 'команд');
    return `${{ world: 'Европейские клубы', russia: 'РПЛ', mixed: 'РПЛ + Европа', clubwc: 'Клубы мира', fnl: 'Первая лига' }[s.teamType] || 'Турнир'}, ${n} ${word}`;
}

function describeSave(data) {
    const user = data.userTeam !== null ? data.teams.find(t => t.id === data.userTeam) : null;
    const stage = data.settings.mode === 'league' ? (data.settings.ucl ? 'Общий этап' : data.settings.originalMode === 'leaguePlayoff' ? 'Чемпионат' : 'Лига')
        : data.settings.mode === 'groups' ? 'Групповой этап'
        : (data.history[data.history.length - 1] || {}).round || '';
    const played = data.currentMatches.filter(i => data.matches[i].isFinished).length;
    return {
        title: data.settings.gameMode === 'duo' && (data.userTeams || []).length === 2
            ? `Вдвоём: ${data.userTeams.map(id => data.teams.find(t => t.id === id).name).join(' vs ')}`
            : user ? `Карьера: ${user.emoji} ${user.name}` : `${saveTournamentName(data.settings)} · смотрю турнир`,
        details: `${stage} · сыграно ${played} из ${data.currentMatches.length}`
    };
}

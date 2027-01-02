// ===== ТУРНИР: группы, плей-офф, переход между этапами =====

function getRoundName(count) {
    if (count === 2) return "Финал";
    if (count === 4) return "Полуфинал";
    if (count === 8) return "1/4 финала";
    if (count === 16) return "1/8 финала";
    if (count === 32) return "1/16 финала";
    return "1/" + (count / 2) + " финала";
}

function getRoundIndex(count) {
    // 3 = финал, 2 = полуфинал, 1 = 1/4, 0 = 1/8, -1 = 1/16
    return 3 - Math.log2(count / 2);
}

// Текущий тур (для лиги и групп): наименьший тур с несыгранными матчами
function getCurrentMatchday() {
    const pending = state.matches.filter(m => !m.isFinished && m.matchday);
    return pending.length ? Math.min(...pending.map(m => m.matchday)) : null;
}

function getTotalMatchdays() {
    return Math.max(0, ...state.matches.map(m => m.matchday || 0));
}

function isRoundRobinStage() {
    return state.settings.mode === 'groups' || state.settings.mode === 'league';
}

// Формат «Чемпионат + плей-офф»: сначала лига, потом лучшие играют на вылет
function isLeagueWithPlayoff() {
    return state.settings.originalMode === 'leaguePlayoff' || state.settings.originalMode === 'ucl';
}

function getStageTitle() {
    if (state.settings.mode === 'league') {
        const md = getCurrentMatchday();
        const name = state.settings.ucl ? 'Общий этап' : (isLeagueWithPlayoff() ? 'Чемпионат' : 'Лига');
        return md ? `${name} · тур ${md} из ${getTotalMatchdays()}` : `${name} · завершён`;
    }
    if (state.settings.mode === 'groups') {
        const md = getCurrentMatchday();
        return md ? `Групповой этап · тур ${md}` : 'Групповой этап';
    }
    const last = state.tournamentHistory[state.tournamentHistory.length - 1];
    return last ? last.round : '';
}

// settings: { count, mode, teamType, gameMode, simMode, groupLegs, playoffLegs }
class TournamentFormatError extends Error {}

function competitionTeamKey(name) {
    const text = String(name || '').normalize('NFC').trim().replace(/\s+/gu, ' ');
    return originalTeamName(text).toLocaleLowerCase('ru-RU');
}

function tournamentEntries(settings, pool) {
    const wanted = Number(settings.count);
    const unique = [], seen = new Set();
    const addUnique = d => {
        const key = competitionTeamKey(d?.name);
        if (!key || seen.has(key) || unique.length >= wanted) return;
        seen.add(key);
        unique.push({ ...d, name: String(d.name).trim() });
    };
    (pool || []).forEach(addUnique);
    if (settings.quickMatch && (wanted!==2 || unique.length!==2)) {
        throw new TournamentFormatError('Для быстрого матча выберите две разные команды.');
    }
    if (unique.length < wanted && !settings.presetGroups && !settings.presetPairs && !settings.seriesId) {
        const data = getTeamsData(settings.teamType);
        data.names.forEach((name, i) => addUnique({ name, emoji: data.emojis[i] || '⚽', rating: teamRatings[name] || 70 }));
    }
    if (!Number.isInteger(wanted) || wanted < (settings.stageOnly && settings.presetGroups ? 1 : 2) || unique.length !== wanted
        || (settings.mode === 'ucl' && wanted !== UCL_TEAMS)
        || (settings.mode === 'groups' && !settings.presetGroups && !getGroupFormat(wanted))
        || (settings.mode === 'knockout' && !settings.presetPairs && (wanted & (wanted - 1)))) {
        throw new TournamentFormatError('Для этого формата не хватает разных команд.');
    }
    return unique;
}

function resolveTournamentLayout(rows, teams, isPair = false) {
    const byKey = new Map(teams.map(t => [competitionTeamKey(t.name), t]));
    const placed = new Set();
    const layout = rows.map(row => {
        if (!Array.isArray(row) || !row.length || (isPair && row.length !== 2)) {
            throw new TournamentFormatError('В сетке есть неполная пара или пустая группа.');
        }
        return row.map(name => {
            const key = competitionTeamKey(name);
            if (!byKey.has(key) || placed.has(key)) {
                throw new TournamentFormatError(`Команда «${name || '—'}» отсутствует или указана дважды.`);
            }
            placed.add(key);
            return byKey.get(key);
        });
    });
    if (placed.size !== teams.length) throw new TournamentFormatError('В расписание попали не все участники.');
    return layout;
}

function qualificationOutcome(match, winner) {
    if (!winner) return '';
    const config = state.settings;
    if (config.ucl && match.roundName === 'Стыковой раунд') return 'выходит в 1/8 финала';
    if (!config.stageOnly && !match.isStageOnly) return '';
    if (config.seriesType === 'rpl' && config.seriesPhase === 'playoffs') {
        const fromFnl = config.promotionClubs ? config.promotionClubs.includes(winner.name) : winner === match.team1;
        return fromFnl ? 'выходит в РПЛ' : 'сохраняет место в РПЛ';
    }
    if (config.seriesType === 'rpl' && config.seriesPhase === 'cupQual') return 'выходит в Кубок России';
    if (config.seriesType === 'euro') return 'выходит в основной этап Лиги чемпионов';
    if (config.qualOutcome) return config.qualOutcome;
    if (config.seriesType === 'nations') return config.teamType === 'euro' ? 'выходит на чемпионат Европы' : 'выходит на чемпионат мира';
    return 'проходит отбор';
}

function hasThirdPlaceMatch(config = state.settings) {
    return !config.stageOnly && (config.originalMode || config.mode) === 'groups'
        && ['worldcup', 'copa', 'unl'].includes(config.teamType);
}

function isTournamentDecider() {
    return state.settings.stageOnly || state.matches.some(match => match.isFinal)
        || (state.settings.mode === 'league' && !isLeagueWithPlayoff());
}

// teamsPool: [{ name, emoji, rating }]
function createTournament(settings, teamsPool, userTeamName = null) {
    if(!settings.quickMatch&&[5,7,8].includes(settings.formatSize)&&
        ['groups','knockout','league','leaguePlayoff'].includes(settings.mode)&&!settings.seriesId){
        const {formatSize:size,mode}=settings;
        const kind={league:'Лига',groups:'Группы и плей-офф',leaguePlayoff:'Лига и плей-офф',knockout:'Кубок'}[mode];
        settings={...settings,smallTournament:true,title:(size===5?'Футзал':'Футбол')+' '+size+'×'+size+' · '+kind};
    }
    const unique = tournamentEntries(settings, teamsPool);
    const teams = unique.map((d, i) => new Team(i, d.name, d.emoji, d.rating));
    const groups = settings.presetGroups ? resolveTournamentLayout(settings.presetGroups, teams) : null;
    const pairs = settings.presetPairs ? resolveTournamentLayout(settings.presetPairs, teams, true) : null;
    state.settings = { ...settings, originalMode: settings.originalMode || settings.mode };
    state.seasonRecorded = false;
    state.hallRecorded = false;
    state.museumRecorded = false;
    state.seriesProcessed = false;
    state.stageDone = false;
    state.uclPhase = null;
    state.uclRanking = null;
    state.teams = teams;
    state.extraTeams = [];
    state.matches = [];
    state.groups = [];
    state.groupMatches = [];
    state.qualifyingMatches = [];
    state.tournamentHistory = [];
    state.currentRound = 0;
    state.userTeamEliminated = false;
    state.champion = null;
    state.activeMatch = null;
    // userTeamName: имя команды игрока (карьера) или массив из двух имён («Вдвоём»)
    const names = Array.isArray(userTeamName) ? userTeamName : (userTeamName ? [userTeamName] : []);
    const humans = settings.gameMode === 'career' || settings.gameMode === 'duo'
        ? [...new Set(names.map(n => state.teams.find(t => competitionTeamKey(t.name) === competitionTeamKey(n))).filter(Boolean))] : [];
    state.userTeams = settings.gameMode === 'duo' ? humans : [];
    state.userTeam = humans[0] || null;
    state.eliminated = [];

    // Фиксируем составы участников на весь турнир
    // (в карьере — с учётом развития игроков и трансферов из прошлых сезонов)
    // Сборные: составы из редактора, без трансферов и развития клубной карьеры
    if (!settings.quickMatch && settings.gameMode === 'career' && names[0] && !settings.seriesId && !(typeof NATION_CUPS !== 'undefined' && NATION_CUPS[settings.teamType])) activateCareerPlayers(names[0]);
    else careerPlayers = null;
    state.rosters = null;
    const rosters = {};
    state.teams.forEach(t => { rosters[t.name] = getTeamRoster(t.name, t.rating); });
    state.rosters = rosters;
    // Сохраняем базовую силу клуба. Состав на поле учитывается отдельно в MatchSimulation.

    initPlayerStats();
    initSquads();

    if (settings.quickMatch) {
        state.matches=[new Match(0,teams[0],teams[1],1,'friendly','Товарищеский матч')];
        state.cup=null;
        return;
    }
    if (settings.mode === 'ucl') {
        // Лига чемпионов: общий этап на 36 клубов (js/core/ucl.js)
        state.settings.mode = 'league';
        state.settings.ucl = true;
        createUclLeague();
    }
    else if (settings.mode === 'leaguePlayoff') {
        state.settings.mode = 'league';
        state.settings.seeded = true;
        createLeague();
    }
    else if (settings.mode === 'groups') createGroups(groups);
    else if (settings.mode === 'league') createLeague();
    else if (pairs) createKnockoutRound(null, pairs);
    else createKnockoutRound(state.teams);

    // Карьера в лиге: параллельно с чемпионатом разыгрывается кубок
    state.cup = null;
    if (cupEnabled(state.settings)) createCup();
    newsSeasonStart();
}

// Круговая система «каждый с каждым» (метод вращения): массив туров, в каждом — пары [хозяин, гость]
function roundRobinRounds(teams, legs = 1) {
    const list = [...teams];
    if (list.length % 2) list.push(null);
    const n = list.length;
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
        const pairs = [];
        for (let i = 0; i < n / 2; i++) {
            const a = list[i], b = list[n - 1 - i];
            if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]); // чередуем хозяев
        }
        rounds.push(pairs);
        list.splice(1, 0, list.pop());
    }
    if (legs === 2) rounds.push(...rounds.map(pairs => pairs.map(([a, b]) => [b, a])));
    return rounds;
}

function createGroups(presetGroups = null) {
    // Серия: группы заданы заранее (посев по корзинам, группы могут быть по 3–5 команд)
    if (presetGroups) state.groups = presetGroups;
    else {
        const groupCount = state.settings.count / 4;
        state.groups = Array.from({ length: groupCount }, () => []);
        const shuffled = [...state.teams].sort(() => 0.5 - Math.random());
        shuffled.forEach((team, i) => state.groups[i % groupCount].push(team));
    }

    state.matches = [];
    let id = 0;
    state.groups.forEach((group, gi) => {
        const letter = state.settings.nationsLeague ? divisionLabel(gi) : String.fromCharCode(65 + gi);
        roundRobinRounds(group, state.settings.groupLegs).forEach((pairs, r) => {
            pairs.forEach(([home, away]) => {
                const m = new Match(id++, home, away, 1, 'group', `Группа ${letter} · тур ${r + 1}`, 0);
                m.matchday = r + 1;
                state.matches.push(m);
            });
        });
    });
    state.matches.sort((a, b) => a.matchday - b.matchday);
}

// Лига: одна таблица на всех, без плей-офф
function createLeague() {
    state.groups = [[...state.teams]];
    state.matches = [];
    let id = 0;
    // Случайная сетка первого круга, затем зеркальные ответные встречи.
    // Если есть прошлый календарь, подбираем старт без повторения его пар.
    const pairKey = ([a,b]) => [a.name,b.name].sort().join('|');
    const old = new Set(state.settings.previousOpening || []);
    const rounds = roundRobinRounds(shuffle([...state.teams]), 1);
    const fresh = rounds.findIndex(pairs=>pairs.every(pair=>!old.has(pairKey(pair))));
    if (fresh>0) rounds.push(...rounds.splice(0,fresh));
    if (state.settings.groupLegs===2) rounds.push(...rounds.map(pairs=>pairs.map(([a,b])=>[b,a])));
    rounds.forEach((pairs, r) => {
        pairs.forEach(([home, away]) => {
            const m = new Match(id++, home, away, 1, 'group', `Тур ${r + 1}`, 0);
            m.matchday = r + 1;
            state.matches.push(m);
        });
    });
}

// pairs: массив пар [Team, Team]; если не задан — команды перемешиваются
function createKnockoutRound(teams, pairs = null, title = null) {
    if (!pairs && state.settings.seeded) {
        // Посеянная сетка: победители соседних пар встречаются друг с другом
        pairs = [];
        for (let i = 0; i < teams.length; i += 2) pairs.push([teams[i], teams[i + 1]]);
    }
    if (!pairs) {
        const shuffled = [...teams].sort(() => Math.random() - 0.5);
        pairs = [];
        for (let i = 0; i < shuffled.length; i += 2) pairs.push([shuffled[i], shuffled[i + 1]]);
    }
    const keys = pairs.flat().map(team => competitionTeamKey(team?.name));
    if (!keys.length || keys.includes('') || new Set(keys).size !== keys.length) {
        throw new TournamentFormatError('В раунде есть пустые места или повтор команды.');
    }
    // Кубок: клуб из лиги ниже принимает у себя
    if (state.settings.lowerHosts) {
        const lower = state.settings.lowerHostNames ? new Set(state.settings.lowerHostNames) : null;
        const lowerHost = name => lower ? lower.has(name) : isFnlClub(name);
        pairs = pairs.map(([a, b]) => (lowerHost(b.name) && !lowerHost(a.name) ? [b, a] : [a, b]));
    }
    const count = pairs.length * 2;
    const stageLabel = state.settings.stageOnly ? (state.settings.pairsTitle || 'Стыковые матчи') : null;
    const roundName = title || stageLabel || (state.settings.pairsTitle && state.settings.presetPairs && !state.tournamentHistory.length ? state.settings.pairsTitle : getRoundName(count));
    const roundIndex = stageLabel ? -1 : getRoundIndex(count);
    const isFinal = count === 2 && !state.settings.stageOnly;
    const legs = state.settings.nationsLeague ? (count===8?2:1) : isFinal ? 1 : state.settings.playoffLegs;

    // Как на ЧМ и ЧЕ: перед полуфиналами накопленные жёлтые сгорают (дисквалификации остаются)
    if (roundIndex === 2 && state.squads) {
        Object.values(state.squads).forEach(sq => Object.values(sq.players || {}).forEach(p => { p.yellowAcc = 0; }));
    }

    state.currentRound = roundIndex;
    state.matches = pairs.map((pair, i) => {
        const match = new Match(i, pair[0], pair[1], legs, 'playoff', roundName, roundIndex);
        match.isFinal = isFinal;
        match.isStageOnly = !!state.settings.stageOnly;
        return match;
    });
    state.tournamentHistory.push({ round: roundName, roundIndex, matches: state.matches });
}

// ----- Формат группового этапа -----
// Из групп по 4 выходят двое лучших + (если нужно) лучшие третьи, чтобы в плей-офф было 4/8/16 команд.
// 8 → 2 группы, 4 в плей-офф; 12 → 3 группы, 6 + 2 третьих = 8; 24 → 6 групп, 12 + 4 третьих = 16.
function getGroupFormat(count) {
    if (count < 8 || count % 4 !== 0) return null;
    const groups = count / 4;
    let qualifiers = 1;
    while (qualifiers < groups * 2) qualifiers *= 2;
    const thirds = qualifiers - groups * 2;
    if (thirds > groups) return null;
    return { groups, qualifiers, thirds };
}

// Кто проходит дальше: { [teamId]: 'winner' | 'runner' | 'third' }
function getQualification() {
    if (state.settings.qualRule || state.settings.nationsLeague) return internationalPlaces();
    const format = getGroupFormat(state.settings.count) || { thirds: 0 };
    const result = {};
    const thirds = [];
    state.groups.forEach(group => {
        const sorted = sortGroup([...group]);
        if (sorted[0]) result[sorted[0].id] = 'winner';
        if (sorted[1]) result[sorted[1].id] = 'runner';
        if (sorted[2]) thirds.push(sorted[2]);
    });
    thirds.sort(compareAcrossGroups).slice(0, format.thirds).forEach(t => { result[t.id] = 'third'; });
    return result;
}

// Статья 21 регламента ЧЕ. Значения — группы третьих мест для B, C, E, F.
const EURO_THIRD_GROUPS = {
    ABCD: 'ADBC', ABCE: 'AEBC', ABCF: 'AFBC', ABDE: 'DEAB', ABDF: 'DFAB',
    ABEF: 'EFBA', ACDE: 'EDCA', ACDF: 'FDCA', ACEF: 'EFCA', ADEF: 'EFDA',
    BCDE: 'EDBC', BCDF: 'FDCB', BCEF: 'FECB', BDEF: 'FEDB', CDEF: 'FEDC'
};

// Статья 12 регламента ЧМ. Порядок пар задаёт путь до финала:
// соседние пары сходятся в 1/8, затем — в 1/4 и полуфинале. Третьи места подставляются из приложения C.
const WORLD_KNOCKOUT = [
    ['E1'], ['I1'], ['A2', 'B2'], ['F1', 'C2'],
    ['K2', 'L2'], ['H1', 'J2'], ['D1'], ['G1'],
    ['C1', 'F2'], ['E2', 'I2'], ['A1'], ['L1'],
    ['J1', 'H2'], ['D2', 'G2'], ['B1'], ['K1']
];

// Приложение C регламента ЧМ-2026. Каждый вариант перечисляет соперников 1A, 1B, 1D, 1E, 1G, 1I, 1K, 1L.
// https://www.worldcup2026football.co.uk/wc-2026-regulations.pdf#page=41
const WORLD_THIRD_WINNERS = ['A1', 'B1', 'D1', 'E1', 'G1', 'I1', 'K1', 'L1'];
const WORLD_THIRD_GROUPS = new Map(`
EJIFHGLK HGIDJFLK EJIDHGLK EJIDHFLK EGIDJFLK EGJDHFLK EGIDHFLK EGJDHFLI EGJDHFIK
HGICJFLK EJICHGLK EJICHFLK EGICJFLK EGJCHFLK EGICHFLK EGJCHFLI EGJCHFIK HGICJDLK
CJIDHFLK CGIDJFLK CGJDHFLK CGIDHFLK CGJDHFLI CGJDHFIK EJICHDLK EGICJDLK EGJCHDLK
EGICHDLK EGJCHDLI EGJCHDIK CJEDIFLK CJEDHFLK CEIDHFLK CJEDHFLI CJEDHFIK CGEDJFLK
CGEDIFLK CGEDJFLI CGEDJFIK CGEDHFLK CGJDHFLE CGJDHFEK CGEDHFLI CGEDHFIK CGJDHFEI
HJBFIGLK EJIBHGLK EJBFIHLK EJBFIGLK EJBFHGLK EGBFIHLK EJBFHGLI EJBFHGIK HJBDIGLK
HJBDIFLK IGBDJFLK HGBDJFLK HGBDIFLK HGBDJFLI HGBDJFIK EJBDIHLK EJBDIGLK EJBDHGLK
EGBDIHLK EJBDHGLI EJBDHGIK EJBDIFLK EJBDHFLK EIBDHFLK EJBDHFLI EJBDHFIK EGBDJFLK
EGBDIFLK EGBDJFLI EGBDJFIK EGBDHFLK HGBDJFLE HGBDJFEK EGBDHFLI EGBDHFIK HGBDJFEI
HJBCIGLK HJBCIFLK IGBCJFLK HGBCJFLK HGBCIFLK HGBCJFLI HGBCJFIK EJBCIHLK EJBCIGLK
EJBCHGLK EGBCIHLK EJBCHGLI EJBCHGIK EJBCIFLK EJBCHFLK EIBCHFLK EJBCHFLI EJBCHFIK
EGBCJFLK EGBCIFLK EGBCJFLI EGBCJFIK EGBCHFLK HGBCJFLE HGBCJFEK EGBCHFLI EGBCHFIK
HGBCJFEI HJBCIDLK IGBCJDLK HGBCJDLK HGBCIDLK HGBCJDLI HGBCJDIK CJBDIFLK CJBDHFLK
CIBDHFLK CJBDHFLI CJBDHFIK CGBDJFLK CGBDIFLK CGBDJFLI CGBDJFIK CGBDHFLK CGBDHFLJ
HGBCJFDK CGBDHFLI CGBDHFIK HGBCJFDI EJBCIDLK EJBCHDLK EIBCHDLK EJBCHDLI EJBCHDIK
EGBCJDLK EGBCIDLK EGBCJDLI EGBCJDIK EGBCHDLK HGBCJDLE HGBCJDEK EGBCHDLI EGBCHDIK
HGBCJDEI CJBDEFLK CEBDIFLK CJBDEFLI CJBDEFIK CEBDHFLK CJBDHFLE CJBDHFEK CEBDHFLI
CEBDHFIK CJBDHFEI CGBDEFLK CGBDJFLE CGBDJFEK CGBDEFLI CGBDEFIK CGBDJFEI CGBDHFLE
CGBDHFEK HGBCJFDE CGBDHFEI HJIFAGLK EJIAHGLK EJIFAHLK EJIFAGLK EGJFAHLK EGIFAHLK
EGJFAHLI EGJFAHIK HJIDAGLK HJIDAFLK IGJDAFLK HGJDAFLK HGIDAFLK HGJDAFLI HGJDAFIK
EJIDAHLK EJIDAGLK EGJDAHLK EGIDAHLK EGJDAHLI EGJDAHIK EJIDAFLK HJEDAFLK HEIDAFLK
HJEDAFLI HJEDAFIK EGJDAFLK EGIDAFLK EGJDAFLI EGJDAFIK HGEDAFLK HGJDAFLE HGJDAFEK
HGEDAFLI HGEDAFIK HGJDAFEI HJICAGLK HJICAFLK IGJCAFLK HGJCAFLK HGICAFLK HGJCAFLI
HGJCAFIK EJICAHLK EJICAGLK EGJCAHLK EGICAHLK EGJCAHLI EGJCAHIK EJICAFLK HJECAFLK
HEICAFLK HJECAFLI HJECAFIK EGJCAFLK EGICAFLK EGJCAFLI EGJCAFIK HGECAFLK HGJCAFLE
HGJCAFEK HGECAFLI HGECAFIK HGJCAFEI HJICADLK IGJCADLK HGJCADLK HGICADLK HGJCADLI
HGJCADIK CJIDAFLK HJFCADLK HFICADLK HJFCADLI HJFCADIK CGJDAFLK CGIDAFLK CGJDAFLI
CGJDAFIK HGFCADLK CGJDAFLH HGJCAFDK HGFCADLI HGFCADIK HGJCAFDI EJICADLK HJECADLK
HEICADLK HJECADLI HJECADIK EGJCADLK EGICADLK EGJCADLI EGJCADIK HGECADLK HGJCADLE
HGJCADEK HGECADLI HGECADIK HGJCADEI CJEDAFLK CEIDAFLK CJEDAFLI CJEDAFIK HEFCADLK
HJFCADLE HJECAFDK HEFCADLI HEFCADIK HJECAFDI CGEDAFLK CGJDAFLE CGJDAFEK CGEDAFLI
CGEDAFIK CGJDAFEI HGFCADLE HGECAFDK HGJCAFDE HGECAFDI HJBAIGLK HJBAIFLK IJBFAGLK
HJBFAGLK HGBAIFLK HJBFAGLI HJBFAGIK EJBAIHLK EJBAIGLK EJBAHGLK EGBAIHLK EJBAHGLI
EJBAHGIK EJBAIFLK EJBFAHLK EIBFAHLK EJBFAHLI EJBFAHIK EJBFAGLK EGBAIFLK EJBFAGLI
EJBFAGIK EGBFAHLK HJBFAGLE HJBFAGEK EGBFAHLI EGBFAHIK HJBFAGEI IJBDAHLK IJBDAGLK
HJBDAGLK IGBDAHLK HJBDAGLI HJBDAGIK IJBDAFLK HJBDAFLK HIBDAFLK HJBDAFLI HJBDAFIK
FJBDAGLK IGBDAFLK FJBDAGLI FJBDAGIK HGBDAFLK HGBDAFLJ HGBDAFJK HGBDAFLI HGBDAFIK
HGBDAFIJ EJBAIDLK EJBDAHLK EIBDAHLK EJBDAHLI EJBDAHIK EJBDAGLK EGBAIDLK EJBDAGLI
EJBDAGIK EGBDAHLK HJBDAGLE HJBDAGEK EGBDAHLI EGBDAHIK HJBDAGEI EJBDAFLK EIBDAFLK
EJBDAFLI EJBDAFIK HEBDAFLK HJBDAFLE HJBDAFEK HEBDAFLI HEBDAFIK HJBDAFEI EGBDAFLK
EGBDAFLJ EGBDAFJK EGBDAFLI EGBDAFIK EGBDAFIJ HGBDAFLE HGBDAFEK HGBDAFEJ HGBDAFEI
IJBCAHLK IJBCAGLK HJBCAGLK IGBCAHLK HJBCAGLI HJBCAGIK IJBCAFLK HJBCAFLK HIBCAFLK
HJBCAFLI HJBCAFIK CJBFAGLK IGBCAFLK CJBFAGLI CJBFAGIK HGBCAFLK HGBCAFLJ HGBCAFJK
HGBCAFLI HGBCAFIK HGBCAFIJ EJBAICLK EJBCAHLK EIBCAHLK EJBCAHLI EJBCAHIK EJBCAGLK
EGBAICLK EJBCAGLI EJBCAGIK EGBCAHLK HJBCAGLE HJBCAGEK EGBCAHLI EGBCAHIK HJBCAGEI
EJBCAFLK EIBCAFLK EJBCAFLI EJBCAFIK HEBCAFLK HJBCAFLE HJBCAFEK HEBCAFLI HEBCAFIK
HJBCAFEI EGBCAFLK EGBCAFLJ EGBCAFJK EGBCAFLI EGBCAFIK EGBCAFIJ HGBCAFLE HGBCAFEK
HGBCAFEJ HGBCAFEI IJBCADLK HJBCADLK HIBCADLK HJBCADLI HJBCADIK CJBDAGLK IGBCADLK
CJBDAGLI CJBDAGIK HGBCADLK HGBCADLJ HGBCADJK HGBCADLI HGBCADIK HGBCADIJ CJBDAFLK
CIBDAFLK CJBDAFLI CJBDAFIK HFBCADLK CJBDAFLH HJBCAFDK HFBCADLI HFBCADIK HJBCAFDI
CGBDAFLK CGBDAFLJ CGBDAFJK CGBDAFLI CGBDAFIK CGBDAFIJ CGBDAFLH HGBCAFDK HGBCAFDJ
HGBCAFDI EJBCADLK EIBCADLK EJBCADLI EJBCADIK HEBCADLK HJBCADLE HJBCADEK HEBCADLI
HEBCADIK HJBCADEI EGBCADLK EGBCADLJ EGBCADJK EGBCADLI EGBCADIK EGBCADIJ HGBCADLE
HGBCADEK HGBCADEJ HGBCADEI CEBDAFLK CJBDAFLE CJBDAFEK CEBDAFLI CEBDAFIK CJBDAFEI
HFBCADLE HEBCAFDK HJBCAFDE HEBCAFDI CGBDAFLE CGBDAFEK CGBDAFEJ CGBDAFEI HGBCAFDE
`.trim().split(/\s+/).map(row => [[...row].sort().join(''), row]));

function worldThirdGroups(qualified) {
    const row = WORLD_THIRD_GROUPS.get([...qualified].sort().join(''));
    if (!row) throw new TournamentFormatError('Не удалось распределить третьи места в сетке ЧМ.');
    return Object.fromEntries(WORLD_THIRD_WINNERS.map((winner, i) => [winner, row[i] + '3']));
}

function nationPlayoffPairs(groups, qualification, type) {
    const group = letter => groups[letter.charCodeAt(0) - 65];
    const place = slot => group(slot[0])[Number(slot[1]) - 1];
    const thirds = groups.map((row, i) => qualification[row[2]?.id] === 'third' ? String.fromCharCode(65 + i) : '').join('');
    let pairs;
    if (type === 'euro' && groups.length === 6) {
        const [b, c, e, f] = EURO_THIRD_GROUPS[thirds];
        pairs = [['B1', b + '3'], ['A1', 'C2'], ['F1', f + '3'], ['D2', 'E2'],
            ['E1', e + '3'], ['D1', 'F2'], ['C1', c + '3'], ['A2', 'B2']];
    } else if (type === 'worldcup' && groups.length === 12) {
        const byWinner = worldThirdGroups([...thirds]);
        pairs = WORLD_KNOCKOUT.map(([a, b]) => [a, byWinner[a] || b]);
    } else if (type === 'copa' && groups.length === 4) {
        pairs = [['A1', 'B2'], ['B1', 'A2'], ['C1', 'D2'], ['D1', 'C2']];
    }
    return pairs?.map(([a, b]) => [place(a), place(b)]) || null;
}

// Посев: победители групп играют с вторыми/третьими местами, команды из одной группы по возможности не встречаются
function createPlayoffPairsFromGroups() {
    if (state.settings.nationsLeague) return nationsQuarterFinals();
    const groups = state.groups.map(g => sortGroup([...g]));
    const groupOf = new Map();
    state.groups.forEach((g, i) => g.forEach(t => groupOf.set(t.id, i)));

    const q = getQualification();
    const nationPairs = nationPlayoffPairs(groups, q, state.settings.teamType);
    if (nationPairs) return nationPairs;
    const byPlace = place => state.teams.filter(t => q[t.id] === place).sort(compareAcrossGroups);
    const seeds = [...byPlace('winner'), ...byPlace('runner'), ...byPlace('third')];

    const half = seeds.length / 2;
    const high = seeds.slice(0, half);
    const low = seeds.slice(half).reverse(); // сильнейший играет со слабейшим
    const clash = (i) => groupOf.get(high[i].id) === groupOf.get(low[i].id);
    for (let i = 0; i < half; i++) {
        if (!clash(i)) continue;
        for (let j = 0; j < half; j++) {
            if (j === i) continue;
            [low[i], low[j]] = [low[j], low[i]];
            if (!clash(i) && !clash(j)) break;
            [low[i], low[j]] = [low[j], low[i]];
        }
    }
    return high.map((t, i) => [t, low[i]]);
}

// Порядок посева для сетки на n команд: [1, 8, 4, 5, 2, 7, 3, 6] — сильнейшие встречаются как можно позже
function seedOrder(n) {
    let order = [1, 2];
    while (order.length < n) {
        const size = order.length * 2;
        order = order.flatMap(s => [s, size + 1 - s]);
    }
    return order;
}

// Сколько команд из чемпионата выходит в плей-офф (4, 8 или 16, но не больше половины участников)
function getLeaguePlayoffSize(count = state.settings.count, wanted = state.settings.playoffSize) {
    let size = wanted || 8;
    while (size > 2 && size > count / 2 + 0.01 && size > 4) size /= 2;
    return Math.min(size, count);
}

// Пары плей-офф по итогам чемпионата: 1-й против последнего прошедшего и т.д.
function createPlayoffPairsFromLeague() {
    const table = sortGroup([...state.teams]);
    const size = getLeaguePlayoffSize();
    const order = seedOrder(size).map(seed => table[seed - 1]);
    const pairs = [];
    for (let i = 0; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
    return pairs;
}

// Переходит к следующему этапу. Возвращает чемпиона, если турнир завершён.
function advanceStage() {
    if (!isStageComplete()) return null;
    // Этап серии (отбор, стыки): после него турнир заканчивается — дальше решает серия
    if (state.settings.stageOnly) {
        state.stageDone = true;
        const w = state.settings.mode === 'knockout' ? (state.matches.find(m => m.winner) || {}).winner : sortGroup([...state.groups[0]])[0];
        state.champion = w || state.teams[0];
        return state.champion;
    }
    // Лига чемпионов: общий этап → стыковой раунд → 1/8 по местам в таблице
    if (isUcl() && state.settings.mode === 'league') { uclStartPlayoffRound(); return null; }
    if (isUcl() && state.uclPhase === 'playoff') { uclStartRoundOf16(); return null; }
    if (state.settings.mode === 'league' && isLeagueWithPlayoff()) {
        const pairs = createPlayoffPairsFromLeague();
        state.groupMatches = state.matches;
        state.settings.mode = 'knockout';
        createKnockoutRound(null, pairs);
        humanTeams().forEach(t => { if (!state.matches.some(m => m.involves(t))) markEliminated(t); });
        return null;
    }
    if (state.settings.mode === 'league') {
        finishCupAuto(); // сезон заканчивается — кубок доигран
        state.champion = sortGroup([...state.teams])[0];
        return state.champion;
    }
    if (state.settings.mode === 'groups') {
        const pairs = createPlayoffPairsFromGroups();
        state.groupMatches = state.matches;
        state.settings.mode = 'knockout';
        createKnockoutRound(null, pairs);
    } else {
        const knockout = state.matches.filter(m => !m.isThirdPlace);
        const winners = knockout.map(m => m.winner).filter(Boolean);
        if (winners.length === 1) {
            finishCupAuto();
            state.champion = winners[0];
            return winners[0];
        }
        // Сетка без новой жеребьёвки: победители соседних пар встречаются друг с другом
        const next = [];
        for (let i = 0; i + 1 < winners.length; i += 2) next.push([winners[i], winners[i + 1]]);
        const bronze = hasThirdPlaceMatch() && state.currentRound === 2
            ? knockout.map(m => m.winner === m.team1 ? m.team2 : m.team1) : null;
        createKnockoutRound(null, isUcl() ? euroKnockoutHomeOrder(next) : next);
        if (bronze) {
            const match = new Match(1, bronze[0], bronze[1], 1, 'playoff', 'Матч за третье место', 3);
            match.isThirdPlace = true;
            state.matches.push(match);
            state.tournamentHistory.at(-1).round = 'Финал и матч за третье место';
        }
    }
    // Если команда игрока не попала в новый этап — она выбыла
    humanTeams().forEach(t => { if (!state.matches.some(m => m.involves(t))) markEliminated(t); });
    return null;
}

// Доигрывает все оставшиеся этапы. Возвращает чемпиона.
function autoFinishTournament() {
    const schedule=tournamentSchedule();
    for(let item=schedule.next();;item=schedule.next()){
        if(item.done)return item.value;
        autoSimulateMatch(item.value);
    }
}

function* tournamentSchedule(){
    yield* cupSchedule();
    for (let guard = 0; guard < 20; guard++) {
        yield* remainingSchedule();
        const champion = advanceStage();
        if (champion) return champion;
    }
    return null;
}

// Починка сохранений, «зависших» из-за двойного нажатия «Следующий раунд» (пустой раунд плей-офф):
// возвращаемся к последнему настоящему раунду, дальше турнир идёт как обычно
function repairEmptyStage() {
    if (state.champion || state.settings.mode !== 'knockout' || state.matches.length) return;
    const hist = state.tournamentHistory || [];
    while (hist.length && !hist[hist.length - 1].matches.length) hist.pop();
    const last = hist[hist.length - 1];
    if (!last) return;
    state.matches = last.matches;
    state.currentRound = last.roundIndex;
}

function isStageComplete() {
    return state.matches.length > 0 && state.matches.every(m => m.isFinished);
}

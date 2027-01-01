// ===== СЕРИИ: турниры, которые продолжаются =====
// РПЛ: вылет и стыки — сезон за сезоном: 15–16 места вылетают в Первую лигу, 1–2 места оттуда поднимаются,
//   13–14 места играют стыки с 4-м и 3-м местом Первой лиги.
// Лига чемпионов по сезонам — 28 лучших остаются, 8 мест разыгрываются в отборочных стыках (там и тройка РПЛ).
// Сборные: отбор → стыки → ЧЕ или ЧМ (по очереди); вне Европы в год ЧЕ — Кубок Америки.
// Этап, где играет ваша команда (или главный, если вы смотрите), идёт обычным турниром с живыми матчами;
// остальное (другая лига, отбор на других континентах) считается быстро «за кадром».
// Состояние серии хранится в её слоте сохранения (storage.js), рядом с текущим турниром. Здесь нет DOM.

const CLUB_LEAGUES={...TOP5_LEAGUES,...ADDED_LEAGUES};
const SERIES_TYPES = {
    ...ADDED_LEAGUES,
    rpl: { title: 'РПЛ: сезон по календарю', icon: '🏟️' },
    euro: { title: 'Лига чемпионов по сезонам', icon: '★' },
    unl: { title: 'Лига наций УЕФА', icon: '🏳️' },
    euros: { title: 'Чемпионат Европы с отбором', icon: '⭐' },
    worlds: { title: 'Чемпионат мира с отбором', icon: '🌍' },
    nations: { title: 'Все турниры сборных', icon: '🌍' },
    copa: { title: 'Кубок Америки по сезонам', icon: '🌎' },
    eng: { title: 'Чемпионат Англии', icon: '🏴' },
    esp: { title: 'Чемпионат Испании', icon: '🇪🇸' },
    ita: { title: 'Чемпионат Италии', icon: '🇮🇹' },
    ger: { title: 'Чемпионат Германии', icon: '🇩🇪' },
    fra: { title: 'Чемпионат Франции', icon: '🇫🇷' }
};

const CONFEDS = INTERNATIONAL_ZONES;
const CONFED_NAMES = { UEFA: 'Европа', CONMEBOL: 'Южная Америка', CONCACAF: 'Северная и Центральная Америка', AFC: 'Азия', CAF: 'Африка', OFC: 'Океания' };

function confedMembers(c) {
    return CONFEDS[c].map(shownNameOf).filter(n => NATIONS[n]);
}

function confedOf(name) {
    return Object.keys(CONFEDS).find(c => CONFEDS[c].includes(originalTeamName(name))) || null;
}

// Квоты ЧМ, применённые к доступным сборным игровой базы.
const WORLD_CONFED_SPOTS = { UEFA: 16, AFC: 8, CAF: 9, CONCACAF: 6, CONMEBOL: 6, OFC: 1 };

function uniqueSeriesNames(names) {
    const seen = new Set();
    return names.filter(name => {
        const key = competitionTeamKey(name);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function fillNationField(cycle, qualified) {
    const type = cycle === 'euro' ? 'euro' : 'worldcup';
    const target = NATION_CUPS[type].count;
    let names = uniqueSeriesNames(qualified.map(shownNameOf).filter(n => NATIONS[n]));
    const confeds = cycle === 'euro' ? { UEFA: 24 } : WORLD_CONFED_SPOTS;
    for (const [confed, quota] of Object.entries(confeds)) {
        const deficit = quota - names.filter(name => confedOf(name) === confed).length;
        const pool = byRating(confedMembers(confed).filter(name => !names.includes(name)));
        names.push(...pool.slice(0, Math.max(0, Math.min(deficit, target - names.length))));
    }
    if (names.length < target) {
        const reserve = byRating(Object.keys(confeds).flatMap(confedMembers).filter(name => !names.includes(name)));
        names = names.concat(reserve.slice(0, target - names.length));
    }
    return names.slice(0, target);
}

const ratingOf = n => teamRatings[n] ?? (typeof NATIONS !== 'undefined' && NATIONS[n] ? NATIONS[n].rating : 70);
const byRating = list => [...list].sort((a, b) => ratingOf(b) - ratingOf(a));
const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ----- Быстрый счёт для матчей «за кадром» -----
function poisson(lambda) {
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= Math.random(); } while (p > L && k < 12);
    return k - 1;
}

function quickMatch(home, away) {
    const d = (regionalStrength(home) - regionalStrength(away)) / 10;
    return [poisson(1.45 * Math.exp(0.3 * d)), poisson(1.15 * Math.exp(-0.3 * d))];
}

// Таблица круговой системы: [{ name, p, w, d, l, gf, ga, pts }] от первого места к последнему
function quickTable(names, legs = 2) {
    const row = {};
    names.forEach(n => { row[n] = { name: n, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }; });
    const play = (a, b) => {
        const [x, y] = quickMatch(a, b);
        const A = row[a], B = row[b];
        A.p++; B.p++; A.gf += x; A.ga += y; B.gf += y; B.ga += x;
        if (x > y) { A.w++; B.l++; A.pts += 3; } else if (x < y) { B.w++; A.l++; B.pts += 3; } else { A.d++; B.d++; A.pts++; B.pts++; }
    };
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        play(names[i], names[j]);
        if (legs === 2) play(names[j], names[i]);
    }
    return sortRows(Object.values(row));
}

function sortRows(rows) {
    return rows.sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || ratingOf(b.name) - ratingOf(a.name));
}

// Сравнение команд из разных групп (группы бывают разного размера): очки и разница за матч
function sortAcross(rows) {
    return [...rows].sort((a, b) => b.pts / Math.max(1, b.p) - a.pts / Math.max(1, a.p) || (b.gf - b.ga) / Math.max(1, b.p) - (a.gf - a.ga) / Math.max(1, a.p) || b.gf - a.gf);
}

// Пара из двух матчей «за кадром»: победитель и счёт
function quickTie(a, b) {
    const [x1, y1] = quickMatch(a, b), [y2, x2] = quickMatch(b, a);
    const ta = x1 + x2, tb = y1 + y2;
    let winner = ta > tb ? a : (tb > ta ? b : null), pens = '';
    if (!winner) { winner = Math.random() < ratingOf(a) / (ratingOf(a) + ratingOf(b)) ? a : b; pens = ' (пен.)'; }
    return { winner, loser: winner === a ? b : a, text: `${a} ${ta}:${tb} ${b}${pens}` };
}

// Целый турнир «за кадром»: группы по 4 → 16 лучших → плей-офф. Возвращает чемпиона и финалиста.
function quickTournament(names) {
    const groups = seedGroups(names, Math.max(1, Math.round(names.length / 4)));
    const tables = groups.map(g => quickTable(g, 1));
    const firsts = tables.map(t => t[0]), seconds = tables.map(t => t[1]).filter(Boolean);
    const rest = sortAcross(tables.flatMap(t => t.slice(2)));
    let alive = [...firsts, ...seconds, ...rest].slice(0, 16).map(r => r.name);
    let final = null;
    while (alive.length > 1) {
        const next = [];
        for (let i = 0; i < alive.length / 2; i++) {
            const a = alive[i], b = alive[alive.length - 1 - i];
            const [x, y] = quickMatch(a, b);
            const w = x > y ? a : (y > x ? b : (Math.random() < 0.5 ? a : b));
            next.push(w);
            if (alive.length === 2) final = { winner: w, loser: w === a ? b : a };
        }
        alive = next;
    }
    return final || { winner: alive[0], loser: null };
}

// Посев по корзинам: сильнейшие разведены по разным группам
function seedGroups(names, groupCount) {
    const sorted = byRating(names);
    const groups = Array.from({ length: groupCount }, () => []);
    for (let i = 0; i < sorted.length; i += groupCount) {
        shuffle(sorted.slice(i, i + groupCount)).forEach((n, k) => groups[k].push(n));
    }
    return groups.filter(g => g.length);
}

// Сильный против слабого: 1-й с последним, 2-й с предпоследним… (сеяный — первым, он принимает во втором матче)
function seededPairs(names) {
    const s = byRating(names);
    const half = Math.floor(s.length / 2);
    const top = s.slice(0, half), low = shuffle(s.slice(half, half * 2));
    return top.map((t, i) => [low[i], t]);
}

// ===== Создание серии =====
function createSeries(type, gameMode, userTeam = null) {
    const s = { id: newSlotId(), type, gameMode, userTeam, season: 1, phase: null, history: [], last: null, created: Date.now() };
    if (type === 'rpl') {
        s.rpl = [...getTeamsData('russia').names];
        s.fnl = [...getTeamsData('fnl').names];
        s.phase = 'league';
    } else if (type === 'euro') {
        const pool = byRating(getTeamsData('world').names);
        const top = uclParticipants();
        s.direct = top.slice(0, 28);
        const rpl = rplEuroSpots();
        s.qual = [...top.slice(28), ...rpl, ...pool.filter(n => !top.includes(n))].filter((n, i, a) => a.indexOf(n) === i).slice(0, 16);
        s.phase = 'qual';
        s.seasonStats = {};
    } else if (CLUB_LEAGUES[type]) {
        s.leagueTeams = [...CLUB_LEAGUES[type].teams];
        s.phase = 'league';
    } else if (['nations','worlds','euros','unl'].includes(type)) {
        s.calendar = type==='nations' ? ['unl','euro','copa','unl','wc'] : [({worlds:'wc',euros:'euro',unl:'unl'})[type]];
        s.year = ({worlds:2030,euros:2028})[type] || 2027;
        startInternationalCycle(s,0);
    } else if (type === 'copa') {
        s.year = 2028;
        s.phase = 'cup';
    } else {
        s.cycle = 'euro';
        s.year = 2028;
        s.phase = 'qual';
    }
    return s;
}

// Где играет команда игрока в РПЛ-серии
function seriesUserLeague(s) {
    return s.userTeam && s.fnl.includes(s.userTeam) ? 'fnl' : 'rpl';
}

function cycleTitle(s) {
    if (s.cycle==='unl') return 'Лига наций УЕФА '+(s.year-1)+'/'+String(s.year).slice(-2);
    if (s.cycle==='copa') return 'Кубок Америки '+s.year;
    if (s.cycle === 'euro') return `Чемпионат Европы ${s.year}`;
    return `Чемпионат мира ${s.year}`;
}

// Подпись текущего этапа
function seriesStageLabel(s) {
    if (s.calendar) return internationalLabel(s);
    if (s.type === 'rpl') {
        const league = seriesUserLeague(s) === 'fnl' ? 'Первая лига' : 'РПЛ';
        if (s.phase === 'eurocup') return `Сезон ${s.season}: ${(EURO_CUPS[s.euroKind] || EURO_CUPS.ucl).title.replace(/^[^А-Яа-я]+/, '')}`;
        if (s.phase === 'cupQual') return `Сезон ${s.season}: отбор Первой лиги в Кубок России`;
        if (s.phase === 'cup') return `Сезон ${s.season}: Кубок России`;
        if (s.phase === 'super') return `Сезон ${s.season}: Суперкубок России`;
        return s.phase === 'league' ? `Сезон ${s.season}: ${league} и Кубок России` : `Сезон ${s.season}: стыковые матчи`;
    }
    if (s.type === 'euro') return s.phase === 'qual' ? `Сезон ${s.season}: отборочные стыки` : `Сезон ${s.season}: основной турнир`;
    if (s.type === 'copa') return `Кубок Америки ${s.year}`;
    if (CLUB_LEAGUES[s.type]) return `Сезон ${s.season}: ${CLUB_LEAGUES[s.type].title}`;
    const confed = s.cycle === 'wc' ? (s.userTeam ? confedOf(s.userTeam) : 'UEFA') : 'UEFA';
    if (s.phase === 'qual') return `${cycleTitle(s)}: отбор (${CONFED_NAMES[confed]})`;
    if (s.phase === 'playoffs') return `${cycleTitle(s)}: стыковые матчи`;
    return cycleTitle(s);
}

function describeSeries(s) {
    const t = SERIES_TYPES[s.type];
    return { title: `${t.icon} ${t.title}${s.userTeam ? ' · ' + s.userTeam : ''}`, details: `Далее: ${seriesStageLabel(s)}` };
}

// ===== Этап: какой турнир сейчас играется =====
// Возвращает { settings, names, user, title }
function seriesStage(s) {
    const base = { simMode: 'realistic', teamPick: 'random', seriesId: s.id, seriesType: s.type, seriesPhase: s.phase,
        seasonNumber: s.season, editionYear: s.year || null };
    const make = (names, settings, title) => {
        const user = s.gameMode === 'career' && s.userTeam && names.includes(s.userTeam) ? s.userTeam : null;
        return { names, title, user, settings: { ...base, ...settings, count: names.length, gameMode: user ? s.gameMode : 'simulator', seriesTitle: title } };
    };

    if (s.calendar) return internationalStage(s,make);
    if (CLUB_LEAGUES[s.type]) {
        const league = CLUB_LEAGUES[s.type];
        const available = new Set(getTeamsData('world').names);
        const names = league.teams.map(shownNameOf).filter(n => available.has(n));
        return make(names, { mode: 'league', teamType: 'world', groupLegs: 2, playoffLegs: 1,
            previousOpening:s.previousOpening, leagueCode: s.type, title: league.title }, `${league.title} · сезон ${s.season}`);
    }

    if (s.type === 'rpl') {
        if (s.phase === 'eurocup') {
            // Еврокубок клуба игрока: формат нового общего этапа на 36 клубов
            const kind = s.euroKind || 'uel';
            let names = euroCupParticipants(kind);
            if (s.userTeam && !names.includes(s.userTeam)) names = [...names.slice(0, names.length - 1), s.userTeam];
            return make(names, { mode: 'ucl', teamType: kind === 'ucl' ? 'world' : 'mixed', euroCup: kind, title: EURO_CUPS[kind].title,
                groupLegs: 1, playoffLegs: 2, playoffSize: 8 }, `${EURO_CUPS[kind].title.replace(/^[^А-Яа-я]+/, '')} · сезон ${s.season}`);
        }
        if (s.phase === 'super') {
            const pair = (s.superPair || []).filter(Boolean);
            const [a, b] = pair.length === 2 ? pair : byRating(s.rpl).slice(0, 2);
            return make([a, b], { mode: 'knockout', teamType: 'russia', presetPairs: [[a, b]], pairsTitle: 'Финал', title: 'Суперкубок России',
                playoffLegs: 1, groupLegs: 1 }, `Суперкубок России · сезон ${s.season}`);
        }
        if (s.phase === 'cup') {
            const fnl = s.cupQualified || (s.pending && s.pending.fnlTable || s.fnl).slice(0, 16);
            const names = [...s.rpl, ...fnl].filter((n, i, a) => a.indexOf(n) === i).slice(0, 32);
            return make(names, { mode: 'knockout', teamType: 'rusall', lowerHosts: true, lowerHostNames: fnl, playoffLegs: 1, groupLegs: 1,
                title: 'Кубок России' }, `Кубок России · сезон ${s.season}`);
        }
        if (s.phase === 'cupQual') {
            const bottom = (s.pending && s.pending.fnlTable || s.fnl).slice(14);
            const pairs = [[bottom[3], bottom[0]], [bottom[2], bottom[1]]].filter(p => p[0] && p[1]);
            return make(pairs.flat(), { mode: 'knockout', teamType: 'fnl', presetPairs: pairs, pairsTitle: 'Отбор Кубка России',
                lowerHosts: true, lowerHostNames: bottom, stageOnly: true, playoffLegs: 1, groupLegs: 1 }, `Отбор Кубка России · сезон ${s.season}`);
        }
        if (s.phase === 'league') {
            const fnl = seriesUserLeague(s) === 'fnl';
            return make(fnl ? s.fnl : s.rpl, { mode: 'league', teamType: fnl ? 'fnl' : 'russia', groupLegs: 2, playoffLegs: 1 },
                `${fnl ? 'Первая лига' : 'РПЛ'} · сезон ${s.season}`);
        }
        const pairs = s.pending.pairs;
        return make(pairs.flat(), { mode: 'knockout', teamType: 'russia', presetPairs: pairs, pairsTitle: 'Стыки за место в РПЛ',
            promotionClubs: s.pending.fnlTable,
            stageOnly: true, playoffLegs: 2, groupLegs: 1 }, `Стыковые матчи за место в РПЛ · сезон ${s.season}`);
    }

    if (s.type === 'euro') {
        if (s.phase === 'qual') {
            const pairs = seededPairs(s.qual);
            return make(pairs.flat(), { mode: 'knockout', teamType: 'mixed', presetPairs: pairs, pairsTitle: 'Отборочные стыки',
                stageOnly: true, playoffLegs: 2, groupLegs: 1 }, `Лига чемпионов · отбор · сезон ${s.season}`);
        }
        // Основной турнир — в формате Лиги чемпионов (36 клубов, общий этап). Старые серии добираются до 36.
        const names = [...s.main];
        byRating(getTeamsData('world').names).forEach(n => { if (names.length < UCL_TEAMS && !names.includes(n)) names.push(n); });
        return make(names.slice(0, UCL_TEAMS), { mode: 'ucl', teamType: 'mixed', euroCup: 'ucl', title: EURO_CUPS.ucl.title,
            groupLegs: 1, playoffLegs: 2, playoffSize: 8 }, `Лига чемпионов · сезон ${s.season}`);
    }

    // Кубок Америки идёт отдельной серией с собственной историей сезонов.
    if (s.type === 'copa') {
        const names = copaParticipants(s);
        return make(names, { mode: 'groups', teamType: 'copa', presetGroups: seedGroups(names, 4), groupLegs: 1, playoffLegs: 1 }, `Кубок Америки ${s.year}`);
    }
    if (s.phase === 'qual') {
        const confed = s.cycle === 'wc' && s.userTeam ? confedOf(s.userTeam) : 'UEFA';
        const names = confedMembers(confed === 'OFC' ? 'UEFA' : confed);
        return make(names, { mode: 'groups', teamType: s.cycle === 'euro' ? 'euro' : 'worldcup', presetGroups: qualGroups(confed === 'OFC' ? 'UEFA' : confed, names),
            stageOnly: true, groupLegs: 2, playoffLegs: 1, qualConfed: confed }, `${cycleTitle(s)} · отбор: ${CONFED_NAMES[confed === 'OFC' ? 'UEFA' : confed]}`);
    }
    if (s.phase === 'playoffs') {
        const pairs = s.pending.pairs;
        return make(pairs.flat(), { mode: 'knockout', teamType: s.cycle === 'euro' ? 'euro' : 'worldcup', presetPairs: pairs, pairsTitle: 'Стыковые матчи',
            stageOnly: true, playoffLegs: 2, groupLegs: 1 }, `${cycleTitle(s)} · стыковые матчи`);
    }
    const names = fillNationField(s.cycle, s.pending.qualified);
    return make(names, { mode: 'groups', teamType: s.cycle === 'euro' ? 'euro' : 'worldcup', presetGroups: seedGroups(names, names.length / 4),
        groupLegs: 1, playoffLegs: 1 }, cycleTitle(s));
}

// Группы отбора по континенту
function qualGroups(confed, names) {
    if (confed === 'CONMEBOL') return [byRating(names)];                       // одна лига, дома и в гостях
    if (confed === 'AFC') return seedGroups(names, Math.max(1, Math.round(names.length / 3)));
    if (confed === 'CONCACAF') return seedGroups(names, 2);
    return seedGroups(names, Math.ceil(names.length / 4));
}

// ===== Итоги этапа: обновляем серию по сыгранному турниру =====
// Таблицы групп сыгранного турнира в виде строк quickTable
function stateGroupTables() {
    return state.groups.map(g => sortGroup([...g]).map(t => ({
        name: t.name, p: t.stats.played, w: t.stats.won, d: t.stats.drawn, l: t.stats.lost, gf: t.stats.gf, ga: t.stats.ga, pts: t.stats.points
    })));
}

function stateTieResults() {
    return state.matches.map(m => {
        const g = m.aggregateScore;
        const pens = m.penalties && m.penalties.kicks && m.penalties.kicks.length ? ` (пен. ${m.penalties.t1}:${m.penalties.t2})` : '';
        return { winner: m.winner ? m.winner.name : null, loser: m.winner ? (m.winner === m.team1 ? m.team2.name : m.team1.name) : null,
            text: `${m.team1.name} ${g.t1}:${g.t2} ${m.team2.name}${pens}` };
    });
}

// В Лиге чемпионов квалификация и общий этап — один зачёт за сезон.
// Копим протоколы по клубу и игроку и переносим их в следующую стадию.
function captureUclSeasonStats(s) {
    const snapshot = {};
    Object.values(playerStats || {}).forEach(p => {
        const team = getTeamById(p.teamId);
        if (!team || !(p.matches || p.goals || p.assists)) return;
        const key = `${team.name}|${p.number}|${p.name}`;
        snapshot[key] = { teamName: team.name, emoji: team.emoji, rating: team.rating, playerRating: p.rating, number: p.number, name: p.name, position: p.position,
            playerId: p.playerId, positionDetail: p.positionDetail, age: p.age,
            goals: p.goals || 0, assists: p.assists || 0, matches: p.matches || 0, yellowCards: p.yellowCards || 0, redCards: p.redCards || 0,
            motm: p.motm || 0, rated: p.rated || 0, ratingSum: p.ratingSum || 0,
            ...(p.chances ? { chances: { ...p.chances } } : {}) };
    });
    s.seasonStats = snapshot;
    s.qualifyingMatches = state.matches.filter(m => m.isFinished).map(match => ({
        ...serializeMatch(match),
        teams: [match.team1, match.team2].map(({ id, name, emoji, rating }) => ({ id, name, emoji, rating }))
    }));
}

function applyUclSeasonStats(s) {
    if (!s || s.type !== 'euro' || !s.seasonStats) return;
    let extraId = -1;
    const extras = new Map();
    const participants = new Map(state.teams.map(team => [competitionTeamKey(team.name), team]));
    const resolve = ({ name, emoji, rating }) => {
        const key = competitionTeamKey(name);
        if (participants.has(key)) return participants.get(key);
        if (!extras.has(key)) extras.set(key, new Team(extraId--, name, emoji || '⚽', rating || 70));
        return extras.get(key);
    };
    const playerByTeam = new Map();
    Object.values(playerStats).forEach(p => {
        playerByTeam.set(`${p.teamId}|name:${p.name}`, p);
        if (p.playerId) playerByTeam.set(`${p.teamId}|id:${p.playerId}`, p);
    });
    Object.values(s.seasonStats).forEach(row => {
        const team = resolve({ ...row, name: row.teamName });
        const byName = playerByTeam.get(`${team.id}|name:${row.name}`);
        let player = row.playerId ? playerByTeam.get(`${team.id}|id:${row.playerId}`) : byName;
        if (!player && byName && !byName.playerId) player = byName;
        if (!player) {
            const id = `ucl:${team.id}:${row.number}:${row.name}`;
            player = playerStats[id] = { id, number: row.number, name: row.name, position: row.position, rating: row.playerRating ?? row.rating,
                playerId: row.playerId, positionDetail: row.positionDetail, age: row.age,
                teamId: team.id, goals: 0, assists: 0, matches: 0, yellowCards: 0, redCards: 0, ratingSum: 0, rated: 0, motm: 0, log: [] };
        }
        ['goals', 'assists', 'matches', 'yellowCards', 'redCards', 'ratingSum', 'rated', 'motm'].forEach(k => { player[k] = row[k] || 0; });
        if (row.chances) player.chances = { ...row.chances };
    });
    state.qualifyingMatches = (s.qualifyingMatches || []).map(data => {
        const teamIndex = new Map(data.teams.map(team => [team.id, resolve(team)]));
        return deserializeMatch(data, id => teamIndex.get(id));
    });
    state.extraTeams = [...extras.values()];
}

// Места в Еврокубке: чемпион, финалист, полуфиналисты… затем третьи и четвёртые места групп
function stateCupRanking() {
    const order = [];
    const push = n => { if (n && !order.includes(n)) order.push(n); };
    if (state.champion) push(state.champion.name);
    [...state.tournamentHistory].reverse().forEach(r => r.matches.forEach(m => {
        if (m.winner) push((m.winner === m.team1 ? m.team2 : m.team1).name);
    }));
    const tables = stateGroupTables();
    [2, 3].forEach(pos => sortAcross(tables.map(t => t[pos]).filter(Boolean)).forEach(r => push(r.name)));
    state.teams.forEach(t => push(t.name));
    return order;
}

// Вызывается один раз, когда этап серии доигран. Возвращает { lines } — что произошло.
function seriesFinishStage(s) {
    const lines = [];
    const add = (icon, text) => lines.push({ icon, text });
    if (s.calendar) return finishInternationalStage(s);
    if (CLUB_LEAGUES[s.type]) s.previousOpening=state.matches.filter(m=>m.matchday===1)
        .map(m=>[m.team1.name,m.team2.name].sort().join('|'));

    if (CLUB_LEAGUES[s.type]) {
        const league = CLUB_LEAGUES[s.type], table = sortGroup([...state.teams]);
        const champion = table[0], runner = table[1];
        add('🏆', `${league.title}: чемпион — ${champion ? champion.name : '—'}.`);
        if (runner) add('🥈', `Второе место — ${runner.name}.`);
        if (s.userTeam) add('⚽', `${s.userTeam}: ${table.findIndex(t => t.name === s.userTeam) + 1}-е место из ${table.length}.`);
        s.history.unshift({ title: `${league.title} · сезон ${s.season}`, lines: lines.map(l => `${l.icon} ${l.text}`) });
        s.last = { title: `${league.title} · сезон ${s.season}`, lines };
        s.season++;
        s.phase = 'league';
        return s.last;
    }

    if (s.type === 'copa') {
        const final = state.tournamentHistory[state.tournamentHistory.length - 1]?.matches[0];
        const runner = final && final.winner ? (final.winner === final.team1 ? final.team2 : final.team1).name : null;
        add('🏆', `Кубок Америки ${s.year}: победитель — ${state.champion.name}${runner ? `, финалист — ${runner}` : ''}.`);
        if (s.userTeam) add('🎽', `${s.userTeam}: ${userResultText()}.`);
        s.history.unshift({ title: `Кубок Америки ${s.year}`, lines: [`🏆 ${state.champion.name}${runner ? ` · финал: ${runner}` : ''}`] });
        s.last = { title: `Кубок Америки ${s.year}`, lines };
        s.year += 4;
        s.season++;
        return s.last;
    }

    if (s.type === 'euro' && s.phase === 'qual') captureUclSeasonStats(s);

    if (s.type === 'rpl') {
        if (s.phase === 'eurocup') {
            const title = (EURO_CUPS[s.euroKind] || EURO_CUPS.ucl).title;
            if (state.champion) add('🏆', `${title}: побеждает ${state.champion.name}.`);
            if (s.userTeam) add('⚽', `${s.userTeam}: ${userResultText()}`);
            s.history.unshift({ title: `Сезон ${s.season}: ${title}`, lines: lines.map(l => `${l.icon} ${l.text}`) });
            s.last = { title: `Сезон ${s.season}: ${title}`, lines };
            s.phase = 'super';
            return s.last;
        }
        if (s.phase === 'super') {
            if (state.champion) add('🥇', `Суперкубок России выигрывает ${state.champion.name}.`);
            s.last = { title: `Сезон ${s.season}: Суперкубок России`, lines };
            s.phase = 'league';
            return s.last;
        }
        if (s.phase === 'league') {
            const fnlVisible = seriesUserLeague(s) === 'fnl';
            const played = sortGroup([...state.teams]).map(t => t.name);
            const rpl = fnlVisible ? quickTable(s.rpl).map(r => r.name) : played;
            const fnl = fnlVisible ? played : quickTable(s.fnl).map(r => r.name);
            const n = rpl.length;
            s.pending = {
                rplTable: rpl, fnlTable: fnl,
                relegated: rpl.slice(n - 2), promoted: fnl.slice(0, 2),
                pairs: [[fnl[3], rpl[n - 4]], [fnl[2], rpl[n - 3]]].filter(p => p[0] && p[1])
            };
            s.lastRplTable = rpl; // тройка — в отбор серии «Лига чемпионов по сезонам»
            s.cupWinner = null; // будет определён в отдельном этапе Кубка России
            add('🏆', `Чемпион РПЛ — ${rpl[0]}. Путёвки в отбор Лиги чемпионов: ${rpl.slice(0, 3).join(', ')}.`);
            add('⬇️', `Вылетают в Первую лигу: ${s.pending.relegated.join(' и ')}.`);
            add('⬆️', `Выходят в РПЛ: ${s.pending.promoted.join(' и ')} (1–2 места Первой лиги).`);
            add('⚔️', `Стыковые матчи: ${s.pending.pairs.map((p, i) => `${p[1]} (${n - 3 + i}-е место РПЛ) — ${p[0]} (${4 - i}-е место Первой лиги)`).join('; ')}.`);
            s.last = { title: `Сезон ${s.season}: чемпионат`, lines, tables: { 'РПЛ': rpl, 'Первая лига': fnl } };
            s.cupQualified = null;
            s.phase = 'cupQual';
            return s.last;
        }
        if (s.phase === 'cupQual') {
            const bottom = s.pending.fnlTable.slice(14);
            const winners = stateTieResults().map(t => t.winner).filter(Boolean);
            s.cupQualified = [...s.pending.fnlTable.slice(0, 14), ...winners].filter((n, i, a) => a.indexOf(n) === i).slice(0, 16);
            add('⚽', `В отборочном раунде сыграли клубы Первой лиги: ${bottom.join(', ')}.`);
            add('✅', `В Кубок России выходят 16 клубов Первой лиги: ${s.cupQualified.join(', ')}.`);
            s.last = { title: `Сезон ${s.season}: отбор Кубка России`, lines };
            s.history.unshift({ title: s.last.title, lines: lines.map(l => `${l.icon} ${l.text}`) });
            s.phase = 'cup';
            return s.last;
        }
        if (s.phase === 'cup') {
            s.cupWinner = state.champion ? state.champion.name : null;
            if (s.cupWinner) add('🏆', `Кубок России выиграл ${s.cupWinner}.`);
            s.last = { title: `Сезон ${s.season}: Кубок России`, lines };
            s.history.unshift({ title: `Сезон ${s.season}: Кубок России`, lines: lines.map(l => `${l.icon} ${l.text}`) });
            s.phase = 'playoffs';
            return s.last;
        }
        // Стыки
        const ties = stateTieResults();
        let rpl = s.pending.rplTable.filter(n => !s.pending.relegated.includes(n));
        let fnl = s.pending.fnlTable.filter(n => !s.pending.promoted.includes(n));
        rpl.push(...s.pending.promoted);
        fnl.push(...s.pending.relegated);
        ties.forEach(t => {
            add('⚔️', t.text);
            if (fnl.includes(t.winner)) {        // клуб Первой лиги выиграл стыки — меняются местами
                rpl = rpl.filter(n => n !== t.loser).concat(t.winner);
                fnl = fnl.filter(n => n !== t.winner).concat(t.loser);
                add('⬆️', `${t.winner} выходит в РПЛ, ${t.loser} — в Первую лигу.`);
            } else add('🛡️', `${t.winner} сохраняет место в РПЛ.`);
        });
        s.rpl = rpl; s.fnl = fnl;
        s.history.unshift({ title: `Сезон ${s.season}`, lines: [
            `🏆 Чемпион: ${s.pending.rplTable[0]}`,
            `⬇️ Вылет: ${s.pending.relegated.join(', ')}`,
            `⬆️ Подъём: ${s.pending.promoted.join(', ')}`,
            ...ties.map(t => `⚔️ ${t.text}`)
        ] });
        s.last = { title: `Сезон ${s.season}: стыковые матчи`, lines };
        s.season++;
        // Календарь следующего сезона: еврокубок для клуба игрока (если попал в зону), Суперкубок, затем чемпионат
        const place = s.userTeam ? s.pending.rplTable.indexOf(s.userTeam) : -1;
        s.euroKind = place >= 0 && place <= 1 ? 'ucl' : (place === 2 ? 'uel' : (place === 3 ? 'uecl' : null));
        s.superPair = [s.pending.rplTable[0], s.cupWinner && s.cupWinner !== s.pending.rplTable[0] ? s.cupWinner : s.pending.rplTable[1]];
        s.phase = s.euroKind && s.gameMode === 'career' ? 'eurocup' : 'super';
        s.pending = null;
        return s.last;
    }

    if (s.type === 'euro') {
        if (s.phase === 'qual') {
            const ties = stateTieResults();
            s.main = [...s.direct, ...ties.map(t => t.winner)];
            ties.forEach(t => add(t.winner ? '✅' : '❌', `${t.text} — в Лигу чемпионов проходит ${t.winner}`));
            s.last = { title: `Сезон ${s.season}: отборочные стыки`, lines };
            s.phase = 'main';
            return s.last;
        }
        const rank = uclFinalRanking();
        add('🏆', `Победитель Лиги чемпионов — ${rank[0]}, в финале — ${rank[1]}.`);
        add('🥉', `Полуфиналисты: ${rank.slice(2, 4).join(', ')}.`);
        const played = state.teams.map(t => t.name);
        const rplSpots = rplEuroSpots().filter(n => !rank.includes(n));
        const outsiders = byRating(getTeamsData('world').names.filter(n => !played.includes(n) && !rplSpots.includes(n)));
        // В отбор: 29–36 места + лучшие клубы РПЛ + претенденты из Европы (немного случайности среди них)
        const challengers = shuffle(outsiders.slice(0, 8)).slice(0, 16 - 8 - rplSpots.length);
        s.direct = rank.slice(0, 28);
        s.qual = uniqueSeriesNames([...rank.slice(28, 36), ...rplSpots, ...challengers, ...outsiders]).slice(0, 16);
        ensureUserInEuro(s);
        add('⬇️', `В отбор следующего сезона: ${rank.slice(28, 36).join(', ')}.`);
        if (rplSpots.length) add('🇷🇺', `Путёвки от РПЛ: ${rplSpots.join(', ')}.`);
        add('🆕', `Претенденты из Европы: ${challengers.join(', ')}.`);
        s.history.unshift({ title: `Сезон ${s.season}`, lines: [`🏆 ${rank[0]} · финал: ${rank[1]}`, `🥉 ${rank.slice(2, 4).join(', ')}`] });
        s.last = { title: `Сезон ${s.season}: Лига чемпионов`, lines };
        s.season++;
        s.phase = 'qual';
        s.seasonStats = {};
        s.qualifyingMatches = [];
        return s.last;
    }

    // ----- Сборные: непрерывный цикл ЧЕ ↔ ЧМ; Кубок Америки живёт в отдельной серии -----
    if (s.phase === 'qual') {
        const visible = state.settings.qualConfed === 'OFC' ? 'UEFA' : state.settings.qualConfed;
        const tables = {};
        tables[visible] = stateGroupTables();
        const confeds = s.cycle === 'euro' ? ['UEFA'] : ['UEFA', 'CONMEBOL', 'CAF', 'AFC', 'CONCACAF'];
        confeds.forEach(c => { if (!tables[c]) tables[c] = qualGroups(c, confedMembers(c)).map(g => quickTable(g, 2)); });

        const qualified = [], pairs = [];
        if (s.cycle === 'euro') {
            const ue = tables.UEFA;
            qualified.push(...ue.flatMap(t => t.slice(0, 2).map(r => r.name)));
            const thirds = sortAcross(ue.map(t => t[2]).filter(Boolean)).slice(0, 8).map(r => r.name);
            for (let i = 0; i < thirds.length / 2; i++) pairs.push([thirds[thirds.length - 1 - i], thirds[i]]);
            add('✅', `Напрямую на ЧЕ: ${qualified.join(', ')}.`);
            add('⚔️', `Стыковые матчи (лучшие третьи места): ${pairs.map(p => p.join(' — ')).join('; ')}.`);
        } else {
            const contenders = [];
            for (const [confed, quota] of Object.entries(WORLD_CONFED_SPOTS)) {
                const groups = tables[confed] || [];
                const places = Array.from({ length: Math.max(0, ...groups.map(g => g.length)) }, (_, i) =>
                    sortAcross(groups.map(group => group[i]).filter(Boolean)).map(row => row.name)).flat();
                const ranking = uniqueSeriesNames([...places, ...confedMembers(confed)]);
                const direct = confed === 'UEFA' ? quota - 4 : quota;
                const entrants = ranking.slice(0, direct);
                qualified.push(...entrants);
                if (confed === 'UEFA') pairs.push(...seededPairs(ranking.slice(direct, direct + 8)));
                else if (ranking[direct]) contenders.push(ranking[direct]);
                add('✅', `${CONFED_NAMES[confed]} · напрямую: ${entrants.join(', ')}.`);
            }
            // Игровой стыковой раунд: четыре доступных претендента на две путёвки.
            pairs.push(...seededPairs(contenders));
            add('⚔️', `Стыковые матчи: ${pairs.map(p => p.join(' — ')).join('; ')}.`);
        }
        s.pending = { qualified, pairs, tables };
        s.last = { title: `${cycleTitle(s)}: отбор`, lines, groups: tables[visible] };
        s.phase = 'playoffs';
        return s.last;
    }

    if (s.phase === 'playoffs') {
        const ties = stateTieResults();
        ties.forEach(t => add('⚔️', `${t.text} — на ${s.cycle === 'euro' ? 'ЧЕ' : 'ЧМ'} едет ${t.winner}`));
        const qualified = fillNationField(s.cycle, [...s.pending.qualified, ...ties.map(t => t.winner).filter(Boolean)]);
        s.pending = { qualified };
        if (s.userTeam) add(qualified.includes(s.userTeam) ? '🎉' : '😔', qualified.includes(s.userTeam)
            ? `${s.userTeam} едет на ${cycleTitle(s)}!` : `${s.userTeam} не прошла отбор — турнир сыграют без неё.`);
        s.last = { title: `${cycleTitle(s)}: стыковые матчи`, lines };
        s.phase = 'final';
        return s.last;
    }

    // Финальный турнир
    const champ = state.champion.name;
    const final = state.tournamentHistory.length ? state.tournamentHistory[state.tournamentHistory.length - 1].matches[0] : null;
    const runner = final && final.winner ? (final.winner === final.team1 ? final.team2 : final.team1).name : null;
    add('🏆', `${cycleTitle(s)}: победитель — ${champ}${runner ? `, финалист — ${runner}` : ''}.`);
    if (s.userTeam) {
        const tookPart = state.teams.some(team => competitionTeamKey(team.name) === competitionTeamKey(s.userTeam));
        add('🎽', `${s.userTeam}: ${tookPart ? userResultText() : 'не прошла отбор'}.`);
    }
    s.history.unshift({ title: cycleTitle(s), lines: [`🏆 ${champ}${runner ? ' · финал: ' + runner : ''}`] });
    s.last = { title: cycleTitle(s), lines };
    s.cycle = s.cycle === 'euro' ? 'wc' : 'euro';
    s.year += 2;
    s.phase = 'qual';
    s.pending = null;
    return s.last;
}

function userResultText() {
    try { return getUserResult().text.toLowerCase(); } catch (e) { return 'сыграла'; }
}

// ===== Хранение серии в слоте =====
function readSeries(id = currentSlotId) {
    const slot = readSlot(id);
    // У старой серии не меняем текущую сетку или список уже прошедших отбор.
    const s = slot?.series;
    if (s?.type === 'nations' && !s.calendar && !slot.tournament && s.phase === 'qual') {
        s.calendar = ['unl','euro','copa','unl','wc'];
        startInternationalCycle(s, s.cycle === 'euro' ? 1 : 4);
    }
    return slot && slot.series ? slot.series : null;
}

function writeSeries(s, { stageFinished = false } = {}) {
    const slot = readSlot(s.id) || { tournament: null, series: null };
    slot.series = s;
    if (stageFinished) slot.tournament = null;
    if (!writeSlot(s.id, slot)) return false;
    currentSlotId = s.id;
    return true;
}

// Итоговые места в Лиге чемпионов: по стадии вылета, внутри стадии — по месту в общем этапе
function uclFinalRanking() {
    const league = (state.uclRanking || []).map(id => state.teams.find(t => t.id === id).name);
    const order = [];
    const push = n => { if (n && !order.includes(n)) order.push(n); };
    if (state.champion) push(state.champion.name);
    [...state.tournamentHistory].reverse().forEach(r => {
        r.matches.map(m => m.winner ? (m.winner === m.team1 ? m.team2 : m.team1).name : null).filter(Boolean)
            .sort((a, b) => league.indexOf(a) - league.indexOf(b)).forEach(push);
    });
    league.forEach(push);
    state.teams.forEach(t => push(t.name));
    return order;
}

// Путёвки РПЛ в отбор Лиги чемпионов: тройка последнего сезона из серии «РПЛ», иначе — три сильнейших клуба
function rplEuroSpots() {
    const rplSlot = readSlotIndex().find(x => x.series && /РПЛ/.test(x.title));
    const rs = rplSlot ? readSeries(rplSlot.id) : null;
    const table = rs && rs.lastRplTable;
    return (table && table.length ? table : byRating(getTeamsData('russia').names)).slice(0, 3);
}

// Клуб игрока всегда хотя бы в отборе (если не прошёл напрямую)
function ensureUserInEuro(s) {
    if (s.type !== 'euro' || !s.userTeam || s.direct.includes(s.userTeam) || s.qual.includes(s.userTeam)) return;
    s.qual[s.qual.length - 1] = s.userTeam;
}

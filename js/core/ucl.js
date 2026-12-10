// ===== ЕВРОКУБКИ: формат с общим этапом =====
// По 36 клубов. В ЛЧ и ЛЕ — по два соперника из каждой из четырёх корзин, в ЛК — по одному из шести.
// В каждом туре все клубы играют по одному матчу. При жеребьёвке стараемся избежать пар из одной страны.
// Плей-офф: 1–8 места — сразу в 1/8 финала, 9–24 — стыковой раунд (два матча), 25–36 выбывают.
// Пары 1/8: 1–2 места против победителей стыков 15/16–17/18, 3–4 — 13/14–19/20, 5–6 — 11/12–21/22, 7–8 — 9/10–23/24.
// Дальше сетка без новой жеребьёвки, финал — один матч.

const UCL_TEAMS = 36;
const CLUB_COUNTRY = {
    'Арсенал': 'ENG', 'Ливерпуль': 'ENG', 'Тоттенхэм': 'ENG', 'Челси': 'ENG', 'Манчестер Сити': 'ENG', 'Манчестер Юнайтед': 'ENG',
    'Астон Вилла': 'ENG', 'Ньюкасл': 'ENG',
    'Барселона': 'ESP', 'Реал Мадрид': 'ESP', 'Атлетико': 'ESP', 'Бетис': 'ESP', 'Севилья': 'ESP', 'Валенсия': 'ESP', 'Осасуна': 'ESP',
    'Жирона': 'ESP', 'Вильярреал': 'ESP', 'Атлетик': 'ESP',
    'Бавария': 'GER', 'Боруссия Д': 'GER', 'Айнтрахт': 'GER', 'Байер': 'GER', 'РБ Лейпциг': 'GER',
    'Интер': 'ITA', 'Рома': 'ITA', 'Наполи': 'ITA', 'Аталанта': 'ITA', 'Фиорентина': 'ITA', 'Милан': 'ITA', 'Ювентус': 'ITA', 'Лацио': 'ITA',
    'ПСЖ': 'FRA', 'Ницца': 'FRA', 'Марсель': 'FRA', 'Монако': 'FRA',
    'Бенфика': 'POR', 'Спортинг': 'POR', 'Порту': 'POR',
    'Аякс': 'NED', 'Фейеноорд': 'NED', 'ПСВ': 'NED',
    'Брюгге': 'BEL', 'Галатасарай': 'TUR', 'Фенербахче': 'TUR', 'Селтик': 'SCO'
};
Object.assign(CLUB_COUNTRY, {
    'Брайтон': 'ENG', 'Ноттингем Форест': 'ENG', 'Кристал Пэлас': 'ENG',
    'Борнмут': 'ENG', 'Брентфорд': 'ENG', 'Ковентри': 'ENG', 'Эвертон': 'ENG', 'Фулхэм': 'ENG', 'Халл Сити': 'ENG', 'Ипсвич': 'ENG', 'Лидс': 'ENG', 'Сандерленд': 'ENG',
    'Сельта': 'ESP', 'Алавес': 'ESP', 'Эльче': 'ESP', 'Хетафе': 'ESP', 'Леванте': 'ESP', 'Малага': 'ESP', 'Расинг Сантандер': 'ESP', 'Райо Вальекано': 'ESP', 'Депортиво': 'ESP', 'Эспаньол': 'ESP',
    'Кальяри': 'ITA', 'Комо': 'ITA', 'Фрозиноне': 'ITA', 'Дженоа': 'ITA', 'Лечче': 'ITA', 'Монца': 'ITA', 'Парма': 'ITA', 'Сассуоло': 'ITA', 'Торино': 'ITA', 'Удинезе': 'ITA', 'Венеция': 'ITA',
    'Хоффенхайм': 'GER', 'Аугсбург': 'GER', 'Майнц': 'GER', 'Унион Берлин': 'GER', 'Боруссия М': 'GER', 'Гамбург': 'GER', 'Кёльн': 'GER', 'Вердер': 'GER', 'Эльферсберг': 'GER', 'Падерборн': 'GER', 'Шальке': 'GER',
    'Анже': 'FRA', 'Осер': 'FRA', 'Брест': 'FRA', 'Гавр': 'FRA', 'Ланс': 'FRA', 'Лорьян': 'FRA', 'Ренн': 'FRA', 'Страсбур': 'FRA', 'Тулуза': 'FRA', 'Ле-Ман': 'FRA', 'Труа': 'FRA', 'Пари ФК': 'FRA',
    'Реал Сосьедад': 'ESP', 'Болонья': 'ITA', 'Штутгарт': 'GER', 'Фрайбург': 'GER',
    'Лилль': 'FRA', 'Лион': 'FRA'
});
const countryOf = name => CLUB_COUNTRY[name] || (russianTeams.names.includes(name) ? 'RUS' : 'X:' + name); // своя команда — «отдельная страна»

// Полные составы лиг сезона 2026/27. Клубы и составы дополняются в teams/clubs-extra
// и squads; проверки целостности находятся в tools/check-data.html.
const TOP5_LEAGUES = {
    eng: { title: 'Чемпионат Англии', country: 'ENG', teams: ['Арсенал', 'Астон Вилла', 'Борнмут', 'Брентфорд', 'Брайтон', 'Челси', 'Ковентри', 'Кристал Пэлас', 'Эвертон', 'Фулхэм', 'Халл Сити', 'Ипсвич', 'Лидс', 'Ливерпуль', 'Манчестер Сити', 'Манчестер Юнайтед', 'Ньюкасл', 'Ноттингем Форест', 'Сандерленд', 'Тоттенхэм'] },
    esp: { title: 'Чемпионат Испании', country: 'ESP', teams: ['Алавес', 'Атлетик', 'Атлетико', 'Барселона', 'Бетис', 'Сельта', 'Депортиво', 'Эльче', 'Эспаньол', 'Хетафе', 'Леванте', 'Малага', 'Осасуна', 'Райо Вальекано', 'Расинг Сантандер', 'Реал Мадрид', 'Реал Сосьедад', 'Севилья', 'Валенсия', 'Вильярреал'] },
    ita: { title: 'Чемпионат Италии', country: 'ITA', teams: ['Аталанта', 'Болонья', 'Кальяри', 'Комо', 'Фиорентина', 'Фрозиноне', 'Дженоа', 'Интер', 'Ювентус', 'Лацио', 'Лечче', 'Милан', 'Монца', 'Наполи', 'Парма', 'Рома', 'Сассуоло', 'Торино', 'Удинезе', 'Венеция'] },
    ger: { title: 'Чемпионат Германии', country: 'GER', teams: ['Аугсбург', 'Бавария', 'Байер', 'Боруссия Д', 'Боруссия М', 'Айнтрахт', 'Эльферсберг', 'Фрайбург', 'Гамбург', 'Хоффенхайм', 'Кёльн', 'Майнц', 'Падерборн', 'РБ Лейпциг', 'Шальке', 'Штутгарт', 'Унион Берлин', 'Вердер'] },
    fra: { title: 'Чемпионат Франции', country: 'FRA', teams: ['Анже', 'Осер', 'Брест', 'Гавр', 'Ланс', 'Ле-Ман', 'Лилль', 'Лион', 'Лорьян', 'Марсель', 'Монако', 'Ницца', 'Пари ФК', 'ПСЖ', 'Ренн', 'Страсбур', 'Тулуза', 'Труа'] }
};

// Участники: сильнейшие европейские клубы, не больше 5 от страны (как по квотам), остаток — по рейтингу
function uclParticipants() {
    const pool = [...getTeamsData('world').names].sort((a, b) => (teamRatings[b] ?? 70) - (teamRatings[a] ?? 70));
    const out = [], per = {};
    for (const limit of [5, 6, 99]) {
        for (const n of pool) {
            if (out.length >= UCL_TEAMS) break;
            const c = countryOf(n);
            if (out.includes(n) || (per[c] || 0) >= limit) continue;
            out.push(n);
            per[c] = (per[c] || 0) + 1;
        }
    }
    return out.slice(0, UCL_TEAMS);
}

function uclShuffle(a) {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

// Каждый элемент — один тур, пары записаны в порядке «хозяин, гость».
// Места в корзинах заполняются клубами уже после построения календаря.
function euroLeagueTemplate(conference) {
    if (conference) {
        const rounds = roundRobinRounds([1, 2, 3, 4, 5, 6]);
        const days = rounds.map(pairs => pairs.flatMap(([first, second]) => {
            const a = first - 1, b = second - 1;
            const delta = (b - a + 6) % 6;
            const aHome = delta < 3 || (delta === 3 && a < b);
            return Array.from({ length: 6 }, (_, lane) => {
                const pair = [a * 6 + lane, b * 6 + lane];
                return aHome !== (lane % 2 === 1) ? pair : pair.reverse();
            });
        }));
        days.push(Array.from({ length: 6 }, (_, pot) => [0, 2, 4].map(lane => {
            const pair = [pot * 6 + lane, pot * 6 + lane + 1];
            return pot < 3 ? pair.reverse() : pair;
        })).flat());
        return days;
    }

    const days = Array.from({ length: 8 }, () => []);
    const slot = (pot, lane) => pot * 9 + lane;
    // Две соседние корзины делят четыре тура. Внутренние циклы из девяти
    // клубов занимают три тура, оставшиеся места заполняют встречи между корзинами.
    for (const [a, b] of [[0, 1], [2, 3]]) {
        for (let lane = 0; lane < 8; lane++) {
            days[lane % 2].push([slot(a, lane), slot(a, lane + 1)], [slot(b, lane), slot(b, lane + 1)]);
        }
        days[0].push([slot(a, 8), slot(b, 8)]);
        days[1].push([slot(a, 0), slot(b, 0)]);
        days[2].push([slot(a, 8), slot(a, 0)], [slot(b, 8), slot(b, 0)]);
        for (let lane = 0; lane < 9; lane++) {
            if (lane > 0 && lane < 8) days[2].push([slot(a, lane), slot(b, lane)]);
            days[3].push([slot(b, lane), slot(a, (lane + 1) % 9)]);
        }
    }
    [[[0, 2], [1, 3]], [[0, 3], [1, 2]]].forEach((potPairs, i) => {
        for (const [a, b] of potPairs) {
            for (let lane = 0; lane < 9; lane++) {
                days[4 + i * 2].push([slot(a, lane), slot(b, lane)]);
                days[5 + i * 2].push([slot(b, lane), slot(a, (lane + 2 + i) % 9)]);
            }
        }
    });
    return days;
}

function drawEuroLeague(teams, euroCup) {
    const conference = euroCup === 'uecl';
    const potSize = conference ? 6 : 9;
    const template = euroLeagueTemplate(conference);
    const sorted = [...teams].sort((a, b) => b.rating - a.rating);
    const opponents = teams.map(() => []);
    for (const [a, b] of template.flat()) {
        opponents[a].push(b);
        opponents[b].push(a);
    }
    const countries = new Map(teams.map(team => [team, countryOf(originalTeamName(team.name))]));
    const countPenalty = (draw, index) => {
        const own = countries.get(draw[index]);
        const counts = new Map();
        let penalty = 0;
        for (const other of opponents[index]) {
            const country = countries.get(draw[other]);
            const count = (counts.get(country) || 0) + 1;
            counts.set(country, count);
            if (country === own) penalty += 8;
            else if (count > 2) penalty++;
        }
        return penalty;
    };
    let best = sorted, bestScore = Infinity;
    // В игровых пулах ЛЕ и ЛК многие клубы из одной страны. Если идеальной
    // сетки нет, сохраняем число туров, уникальных соперников и баланс полей.
    for (let attempt = 0; attempt < 8 && bestScore; attempt++) {
        const draw = Array.from({ length: teams.length / potSize }, (_, i) =>
            uclShuffle(sorted.slice(i * potSize, (i + 1) * potSize))).flat();
        let score = draw.reduce((sum, _, i) => sum + countPenalty(draw, i), 0);
        for (let step = 0; step < 850 && score; step++) {
            const i = Math.floor(Math.random() * draw.length);
            const j = Math.floor(i / potSize) * potSize + Math.floor(Math.random() * potSize);
            if (i === j) continue;
            const affected = [...new Set([i, j, ...opponents[i], ...opponents[j]])];
            const before = affected.reduce((sum, k) => sum + countPenalty(draw, k), 0);
            [draw[i], draw[j]] = [draw[j], draw[i]];
            const after = affected.reduce((sum, k) => sum + countPenalty(draw, k), 0);
            if (after > before) [draw[i], draw[j]] = [draw[j], draw[i]];
            else score += after - before;
        }
        if (score < bestScore) { best = draw; bestScore = score; }
    }
    return template.map(day => day.map(([a, b]) => [best[a], best[b]]));
}

function createUclLeague() {
    state.groups = [[...state.teams]];
    state.uclPhase = 'league';
    state.uclRanking = null;
    const rounds = drawEuroLeague(state.teams, state.settings.euroCup);
    let id = 0;
    state.matches = rounds.flatMap((pairs, index) => pairs.map(([home, away]) => {
        const day = index + 1;
        const match = new Match(id++, home, away, 1, 'group', 'Общий этап · тур ' + day, 0);
        match.matchday = day;
        return match;
    }));
}

// Места в таблице общего этапа: 'r16' (1–8), 'playoff' (9–24), 'out' (25–36)
function uclZone(place) {
    return place <= 8 ? 'r16' : (place <= 24 ? 'playoff' : 'out');
}

function euroLeagueStandings(matches = getGroupMatches()) {
    const data = new Map(state.teams.map(team => [team.id, { team, points: 0, gf: 0, ga: 0, played: 0, won: 0,
        drawn: 0, lost: 0, awayGoals: 0, awayWins: 0, opponents: [] }]));
    for (const match of matches) {
        if (!match.isFinished) continue;
        const home = data.get(match.team1.id), away = data.get(match.team2.id);
        const { t1, t2 } = match.aggregateScore;
        for (const [row, opponent, gf, ga] of [[home, away, t1, t2], [away, home, t2, t1]]) {
            row.opponents.push(opponent);
            row.played++;
            row.gf += gf;
            row.ga += ga;
            row.points += gf > ga ? 3 : Number(gf === ga);
            if (gf > ga) row.won++;
            else if (gf === ga) row.drawn++;
            else row.lost++;
        }
        away.awayGoals += t2;
        if (t2 > t1) away.awayWins++;
    }
    const gd = row => row.gf - row.ga;
    const points = row => row.points;
    const goals = row => row.gf;
    const sum = (row, value) => row.opponents.reduce((total, opponent) => total + value(opponent), 0);
    return [...data.values()].sort((a, b) => b.points - a.points || gd(b) - gd(a) || b.gf - a.gf
        || b.awayGoals - a.awayGoals || b.won - a.won || b.awayWins - a.awayWins
        || sum(b, points) - sum(a, points) || sum(b, gd) - sum(a, gd) || sum(b, goals) - sum(a, goals)
        || b.team.rating - a.team.rating || a.team.id - b.team.id);
}

// После общего этапа — стыковой раунд за выход в 1/8
function uclStartPlayoffRound() {
    const table = euroLeagueStandings().map(row => row.team);
    state.uclRanking = table.map(t => t.id);
    state.groupMatches = state.matches;
    state.settings.mode = 'knockout';
    state.uclPhase = 'playoff';
    const pairs = [];
    for (let k = 0; k < 4; k++) {
        const high = uclShuffle([table[8 + 2 * k], table[9 + 2 * k]]);
        const low = [table[23 - 2 * k], table[22 - 2 * k]];
        high.forEach((h, i) => pairs.push([low[i], h])); // клуб выше в таблице принимает ответный матч
    }
    createKnockoutRound(null, pairs, 'Стыковой раунд');
    state.tournamentHistory[state.tournamentHistory.length - 1].roundIndex = -1;
    state.matches.forEach(m => { m.roundIndex = -1; });
    // Свои команды на 25–36 местах — выбыли; на 1–8 — ждут 1/8 финала
    humanTeams().forEach(t => { if (table.indexOf(t) >= 24) markEliminated(t); });
}

function euroKnockoutHomeOrder(pairs) {
    const first = state.tournamentHistory.find(round => round.roundIndex === 0 && round.matches.length === 8);
    if (!first || !state.uclRanking || ![0, 1].includes(state.currentRound)) return pairs;
    const width = state.currentRound === 0 ? 1 : 2;
    const cutoff = state.currentRound === 0 ? 4 : 2;
    const seededPath = index => first.matches.slice(index * width, (index + 1) * width).some(match => {
        const rank = state.uclRanking.indexOf(match.team2.id);
        return rank >= 0 && rank < cutoff;
    });
    return pairs.map(([a, b], i) => seededPath(i * 2) ? [b, a] : [a, b]);
}

// После стыкового раунда — 1/8 финала по местам в таблице
function uclStartRoundOf16() {
    const byId = id => state.teams.find(t => t.id === id);
    const rank = state.uclRanking.map(byId);
    const winners = state.matches.map(m => m.winner);           // по порядку: k = 0..3, по две пары
    const seedsFor = [[rank[6], rank[7]], [rank[4], rank[5]], [rank[2], rank[3]], [rank[0], rank[1]]];
    const vs = {};                                               // место (0..7) → соперник
    for (let k = 0; k < 4; k++) {
        const seeds = uclShuffle(seedsFor[k]);
        [winners[2 * k], winners[2 * k + 1]].forEach((w, i) => { vs[rank.indexOf(seeds[i])] = w; });
    }
    // Сетка: 1 и 2 места — в разных половинах, встретиться могут только в финале
    const order = [0, 7, 3, 4, 1, 6, 2, 5];
    const pairs = order.map(p => [vs[p], rank[p]]);
    state.settings.seeded = true;
    state.uclPhase = 'knockout';
    createKnockoutRound(null, pairs);
    humanTeams().forEach(t => { if (!state.matches.some(m => m.involves(t))) markEliminated(t); });
}

function isUcl() {
    return !!(state.settings && state.settings.ucl);
}

// ===== Три еврокубка в одном формате =====
// Лига чемпионов — 36 сильнейших; Лига Европы — следующие по силе клубы Европы и лучшие клубы РПЛ;
// Лига конференций — клубы попроще, вся РПЛ и лучшие клубы Первой лиги.
const EURO_CUPS = {
    ucl: { title: '★ Лига чемпионов', winner: 'Победитель Лиги чемпионов', theme: 'theme-ucl' },
    uel: { title: '🟠 Лига Европы', winner: 'Победитель Лиги Европы', theme: 'theme-uel' },
    uecl: { title: '🟢 Лига конференций', winner: 'Победитель Лиги конференций', theme: 'theme-uecl' }
};

function euroCupParticipants(id) {
    if (id === 'ucl') return uclParticipants();
    const byR = list => [...list].sort((a, b) => (teamRatings[b] ?? 70) - (teamRatings[a] ?? 70));
    const euro = byR(getTeamsData('world').names), rpl = byR(getTeamsData('russia').names), fnl = byR(getTeamsData('fnl').names);
    if (id === 'uel') return [...euro.slice(18, 45), ...rpl.slice(0, 9), ...euro, ...rpl]
        .filter((name, i, all) => all.indexOf(name) === i).slice(0, UCL_TEAMS);
    return [...euro.slice(Math.max(0, euro.length - 12)), ...rpl, ...fnl].filter((n, i, a) => a.indexOf(n) === i).slice(0, UCL_TEAMS);
}

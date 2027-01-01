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
if(typeof SECOND_LEAGUES!=='undefined')for(const [code,league] of Object.entries(SECOND_LEAGUES))
    for(const name of league.teams)CLUB_COUNTRY[name]=code.toUpperCase();
if(typeof SECOND_LEAGUES!=='undefined')for(const name of ['Мирандес','Уэска'])CLUB_COUNTRY[name]='ESP';
if(typeof EURO_ACCESS!=='undefined')for(const [n,[code]] of Object.entries(EURO_ACCESS))CLUB_COUNTRY[n]=code;
for(const l of Object.values(ADDED_LEAGUES))for(const n of l.teams)CLUB_COUNTRY[n]=l.country;
const countryOf = name => CLUB_COUNTRY[name] || (russianTeams.names.includes(name) ? 'RUS' : 'X:' + name); // своя команда — «отдельная страна»

// Участники лиг сезона 2026/27. Заявки — в top5-rosters.js, проверка — в tools/check-data.html.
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

function euroSlotCycle(size) {
    const slots = uclShuffle(Array.from({ length: size }, (_, i) => i));
    const next = new Array(size);
    slots.forEach((slot, i) => { next[slot] = slots[(i + 1) % size]; });
    return next;
}

// Каждый элемент — один тур, пары записаны в порядке «хозяин, гость».
// Места в корзинах заполняются клубами уже после построения календаря.
function euroLeagueTemplate(conference, strict = false, expanded = false) {
    if (conference) {
        const rounds = roundRobinRounds([1, 2, 3, 4, 5, 6]);
        const days = rounds.map(pairs => pairs.flatMap(([first, second]) => {
            const a = first - 1, b = second - 1;
            const delta = (b - a + 6) % 6;
            const aHome = delta < 3 || (delta === 3 && a < b);
            return Array.from({ length: 6 }, (_, lane) => {
                const pair = [a * 6 + lane, b * 6 + lane];
                // В ЛК в каждой паре корзин один соперник дома, другой в гостях.
                const home = strict ? (Math.floor(a / 2) === Math.floor(b / 2)
                    ? a % 2 === lane % 2 : (a % 2 === b % 2) === (a < b))
                    : aHome !== (lane % 2 === 1);
                return home ? pair : pair.reverse();
            });
        }));
        days.push(Array.from({ length: 6 }, (_, pot) => [0, 2, 4].map(lane => {
            const pair = [pot * 6 + lane, pot * 6 + lane + 1];
            return (strict ? pot % 2 === 0 : pot < 3) ? pair.reverse() : pair;
        })).flat());
        return days;
    }

    const days = Array.from({ length: 8 }, () => []);
    const slot = (pot, lane) => pot * 9 + lane;
    // Две соседние корзины делят четыре тура. Внутренние циклы из девяти
    // клубов занимают три тура, оставшиеся места заполняют встречи между корзинами.
    for (const [a, b] of [[0, 1], [2, 3]]) {
        const cycle = strict&&!expanded ? euroSlotCycle(9) : null;
        for (let lane = 0; lane < 8; lane++) {
            days[lane % 2].push([slot(a, lane), slot(a, lane + 1)], [slot(b, lane), slot(b, lane + 1)]);
        }
        days[0].push([slot(a, 8), slot(b, 8)]);
        days[1].push([slot(a, 0), slot(b, 0)]);
        days[2].push([slot(a, 8), slot(a, 0)], [slot(b, 8), slot(b, 0)]);
        for (let lane = 0; lane < 9; lane++) {
            if (lane > 0 && lane < 8) days[2].push([slot(a, lane), slot(b, lane)]);
            days[3].push([slot(b, lane), slot(a, cycle ? cycle[lane] : (lane + 1) % 9)]);
        }
    }
    [[[0, 2], [1, 3]], [[0, 3], [1, 2]]].forEach((potPairs, i) => {
        for (const [a, b] of potPairs) {
            // Развёртка для семи клубов одной ассоциации. Места 0,2,12,14,18,20,30
            // не соседствуют, каждое другое место встречает не более двух из них.
            const shift=expanded?(a===0?4:2):0;
            const delta=expanded?(a===1&&b===3?6:8):2+i;
            const lanes = strict&&!expanded ? uclShuffle(Array.from({ length: 9 }, (_, j) => j)) : null;
            const cycle = strict&&!expanded ? euroSlotCycle(9) : null;
            for (let lane = 0; lane < 9; lane++) {
                const other = lanes ? lanes[lane] : (lane+shift)%9;
                days[4 + i * 2].push([slot(a, lane), slot(b, other)]);
                days[5 + i * 2].push([slot(b, other), slot(a, cycle ? cycle[lane] : (lane + delta) % 9)]);
            }
        }
    });
    return days;
}

function euroAssociation(name, draw = 'classic') {
    const original = originalTeamName(name);
    return (draw === 'realistic' ? EURO_SEASON_CLUBS.get(original)?.association : null) || countryOf(original);
}

function euroDrawPots(teams, euroCup, draw = 'classic') {
    if (draw === 'realistic') {
        const byName = new Map(teams.map(team => [originalTeamName(team.name), team]));
        const pots = EURO_SEASON_POTS[euroCup].map(pot => pot.map(([name]) => byName.get(name)));
        if (teams.length !== UCL_TEAMS || pots.some(pot => pot.some(team => !team))) {
            throw new TournamentFormatError(`Для реалистичной жеребьёвки нужен полный список участников ${EURO_DRAW_SEASON}.`);
        }
        return pots;
    }
    const count = euroCup === 'uecl' ? 6 : 4;
    const size = UCL_TEAMS / count;
    const sorted = [...teams].sort((a, b) => b.rating - a.rating);
    return Array.from({ length: count }, (_, i) => sorted.slice(i * size, (i + 1) * size));
}

// Заполняем позиции по ассоциациям. Для каждой ассоциации запрещены рёбра
// между её клубами и три её клуба среди соседей любой позиции календаря.
function assignEuroLeagueSlots(pots, opponents, expanded=false) {
    const potSize = pots[0].length;
    const slots = pots.map((pot, i) => pot.map((_, j) => i * potSize + j));
    const associations = new Map();
    pots.forEach((pot, i) => pot.forEach(team => {
        const code = euroAssociation(team.name, 'realistic');
        if (!associations.has(code)) associations.set(code, pots.map(() => []));
        associations.get(code)[i].push(team);
    }));
    const draw = new Array(UCL_TEAMS);
    const associationAt = new Array(UCL_TEAMS);
    // Запрет пары Испания — Гибралтар действовал на жеребьёвке ЛК 2026/27.
    const blocked = new Map([['ESP', 'GIB'], ['GIB', 'ESP']]);
    const groups = uclShuffle([...associations].map(([code, byPot]) => ({ code, byPot,
        size: byPot.reduce((sum, teams) => sum + teams.length, 0) })));
    const needsSearch = ({ size, code }) => size > 1 || blocked.has(code);
    const constrained = groups.filter(needsSearch).sort((a, b) => b.size - a.size);
    let remaining = 120000;
    function assignAssociation(index) {
        if (index === constrained.length) return true;
        const { code, byPot } = constrained[index];
        const forbidden = blocked.get(code);
        const picks = byPot.flatMap((teams, pot) => uclShuffle(teams).map(team => ({ team, pot })));
        const options = slots.map(uclShuffle);
        if(expanded&&picks.length===7)options[0]=[0,2,12,14,18,20,30];
        const selected = new Set();
        const adjacentCount = new Uint8Array(UCL_TEAMS);
        function place(i, start) {
            if (i === picks.length) return assignAssociation(index + 1);
            const { team, pot } = picks[i];
            for (let j = start; j < potSize && remaining > 0; j++) {
                const slot = options[pot][j];
                remaining--;
                if (draw[slot] || opponents[slot].some(neighbor => selected.has(neighbor) || adjacentCount[neighbor] === 2
                    || (forbidden && associationAt[neighbor] === forbidden))) continue;
                draw[slot] = team;
                associationAt[slot] = code;
                selected.add(slot);
                opponents[slot].forEach(neighbor => { adjacentCount[neighbor]++; });
                const samePot = picks[i + 1]?.pot === pot;
                if (place(i + 1, samePot ? j + 1 : 0)) return true;
                opponents[slot].forEach(neighbor => { adjacentCount[neighbor]--; });
                selected.delete(slot);
                draw[slot] = undefined;
                associationAt[slot] = undefined;
            }
            return false;
        }
        return place(0, 0);
    }
    if (!assignAssociation(0)) return null;
    const singles = groups.filter(group => !needsSearch(group));
    slots.forEach((potSlots, pot) => {
        const teams = uclShuffle(singles.flatMap(group => group.byPot[pot]));
        potSlots.filter(slot => !draw[slot]).forEach((slot, i) => { draw[slot] = teams[i]; });
    });
    return draw;
}

function drawEuroLeague(teams, euroCup = 'ucl', drawMode = 'classic') {
    const conference = euroCup === 'uecl';
    const strict = drawMode === 'realistic' || drawMode === 'season';
    const potSize = conference ? 6 : 9;
    const pots = euroDrawPots(teams, euroCup, drawMode);
    const opponentsOf = template => {
        const opponents = teams.map(() => []);
        for (const [a, b] of template.flat()) {
            opponents[a].push(b);
            opponents[b].push(a);
        }
        return opponents;
    };
    if (strict) {
        const counts=new Map();
        for(const t of teams){
            const code=euroAssociation(t.name,'realistic');
            counts.set(code,(counts.get(code)||0)+1);
        }
        const expanded=drawMode==='season'&&!conference&&Math.max(...counts.values())===7;
        for (let attempt = 0; attempt < 16; attempt++) {
            const template = euroLeagueTemplate(conference,true,expanded);
            // Составы следующего сезона меняются. При невозможной разбивке
            // по рейтингу перераспределяем посев, сохраняя запреты на пары.
            const seed=drawMode==='season'&&(expanded||attempt>=2)?[teams]:pots;
            const draw = assignEuroLeagueSlots(seed,opponentsOf(template),expanded);
            if (draw) return template.map(day => day.map(([a, b]) => [draw[a], draw[b]]));
        }
        throw new TournamentFormatError('Жеребьёвка не нашла календарь с ограничениями по ассоциациям. Запустите её ещё раз.');
    }
    const template = euroLeagueTemplate(conference);
    const opponents = opponentsOf(template);
    const countries = new Map(teams.map(team => [team, euroAssociation(team.name, drawMode)]));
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
    let best, bestScore = Infinity;
    // В игровых пулах ЛЕ и ЛК многие клубы из одной страны. Если идеальной
    // сетки нет, сохраняем число туров, уникальных соперников и баланс полей.
    for (let attempt = 0; attempt < 8 && bestScore; attempt++) {
        const draw = pots.flatMap(pot => uclShuffle(pot));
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
    const { euroCup = 'ucl', euroDraw = 'classic' } = state.settings;
    const rounds = drawEuroLeague(state.teams, euroCup, euroDraw);
    state.settings.euroDrawData = {
        season: euroDraw === 'realistic' ? EURO_DRAW_SEASON : null,
        pots: euroDrawPots(state.teams, euroCup, euroDraw).map(pot => pot.map(team => team.id)),
        associations: Object.fromEntries(state.teams.map(team => [team.id, euroAssociation(team.name, euroDraw)]))
    };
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
        const slots = [table[23 - 2 * k], table[22 - 2 * k]];
        const low = state.settings.euroDraw === 'realistic' ? uclShuffle(slots) : slots;
        high.forEach((h, i) => pairs.push([low[i], h])); // клуб выше в таблице принимает ответный матч
    }
    createKnockoutRound(null, pairs, 'Стыковой раунд');
    state.tournamentHistory[state.tournamentHistory.length - 1].roundIndex = -1;
    state.matches.forEach(m => { m.roundIndex = -1; });
    // Свои команды на 25–36 местах — выбыли; на 1–8 — ждут 1/8 финала
    humanTeams().forEach(t => { if (table.indexOf(t) >= 24) markEliminated(t); });
}

// В каждой половине сетки по одному матчу из каждого диапазона стыков.
const EURO_PATH_BANDS = [3, 0, 1, 2];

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
    const seeds = seedsFor.map(uclShuffle);
    let pairs;
    if (state.settings.euroDraw === 'realistic') {
        pairs = [0, 1].flatMap(half => EURO_PATH_BANDS.map(band => [winners[2 * band + half], seeds[band][half]]));
    } else {
        const vs = new Map(seeds.flatMap((pair, band) => pair.map((team, i) => [team, winners[2 * band + i]])));
        // Сетка: 1 и 2 места — в разных половинах, встретиться могут только в финале.
        pairs = [0, 7, 3, 4, 1, 6, 2, 5].map(i => [vs.get(rank[i]), rank[i]]);
    }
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

function euroCupParticipants(id, draw = 'classic') {
    if (draw === 'realistic') return EURO_SEASON_POTS[id].flatMap(pot => pot.map(([name]) => shownNameOf(name)));
    if (id === 'ucl') return uclParticipants();
    const byR = list => [...list].sort((a, b) => (teamRatings[b] ?? 70) - (teamRatings[a] ?? 70));
    const euro = byR(getTeamsData('world').names), rpl = byR(getTeamsData('russia').names), fnl = byR(getTeamsData('fnl').names);
    if (id === 'uel') return [...euro.slice(18, 45), ...rpl.slice(0, 9), ...euro, ...rpl]
        .filter((name, i, all) => all.indexOf(name) === i).slice(0, UCL_TEAMS);
    return [...euro.slice(Math.max(0, euro.length - 12)), ...rpl, ...fnl].filter((n, i, a) => a.indexOf(n) === i).slice(0, UCL_TEAMS);
}

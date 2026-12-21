// Проверка старой и новой статистики без доступа к сохранениям браузера.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const storage = new Map();
const context = vm.createContext({
    assert, escapeHtml: String, formatLabel: s => s.title,
    TOP5_LEAGUES: { eng: { teams: ['Арсенал', 'Тоттенхэм'] }, esp: { teams: ['Барселона'] } },
    localStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key)
    }
});
for (const name of ['core/state', 'core/halloffame', 'core/club-history', 'ui/archive']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../js/' + name + '.js'), 'utf8'), context, { filename: name });
}

vm.runInContext(`
const record = (id, season, team, goals, assists, score, player = 'Ламин Ямаль') => {
    const a = new Team(1, team, '🔵', 88), b = new Team(2, 'Вторая команда', '⚽', 80);
    const m = Object.assign(new Match(1, a, b), { isFinished: true, score1: score, score2: 1, winner: a });
    const settings = { competitionId: id, title: HISTORY_COMPETITIONS[id], seasonNumber: season, gameMode: 'simulator', mode: 'knockout' };
    Object.assign(state, { settings, teams: [a, b], extraTeams: [], matches:[m], qualifyingMatches: [], groupMatches: [],
        tournamentHistory: [{ matches: [m] }], hallRecorded: false });
    playerStats = {
        p: { name: player, teamId: 1, goals, assists, matches: 7, motm: 2 },
        q: { name: 'Педри', teamId: 1, goals: 1, assists: 5, matches: 6 },
        r: { name: 'Иван Александр Длинная Фамилия', teamId: 2, goals: 2, assists: 1, matches: 6 }
    };
    recordTournamentInHall(a);
    recordTournamentInHall(a);
};
const seedHall = () => {
    writeHall({
        tournaments: [{ format: 'Чемпионат мира 2022', champion: { name: 'Аргентина' },
            topScorer: { name: 'Килиан Мбаппе', team: 'Франция', goals: 8 } }],
        titles: { 'Аргентина': 1 },
        players: { 'Килиан Мбаппе|Франция': { name: 'Килиан Мбаппе', team: 'Франция', matches: 7, goals: 8, assists: 2 } },
        bigWins: [{ where: 'Чемпионат мира', value: 6, text: 'Старый матч ЧМ' }]
    });
    record('ucl', 1, 'Барселона', 7, 4, 8);
    record('euro', 1, 'Испания', 3, 5, 6);
    record('worldcup', 2, 'Испания', 9, 3, 5);
    record('ucl', 2, 'Барселона', 6, 8, 7);
};
seedHall();


function totals(tournament = '', season = '') {
    const hall = readHall(), selection = { tournament, season };
    const { shown } = filterArchive(hall.tournaments.map(archiveRecord), selection);
    assert.equal(selection.tournament, tournament);
    assert.equal(selection.season, season);
    return archiveTotals(hall, shown, selection);
}
const club = 'Ламин Ямаль|Барселона', national = 'Ламин Ямаль|Испания';
assert.equal(readHall().tournaments.length, 5);
const ucl = totals('ucl');
assert.equal(ucl.players[club].goals, 13);
assert.equal(ucl.players[club].assists, 12);
assert.equal(ucl.players[club].matches, 14);
assert.equal(ucl.players[club].motm, 4);
assert.equal(ucl.players[club].titles, 2);
assert.equal(ucl.players[national], undefined);
assert.equal(ucl.titles['Барселона'], 2);
assert.ok(ucl.bigWins[0].text.includes('8:1'));
assert.equal(ucl.highScoring[0].value, 9);
assert.equal(ucl.bestSeasons[0].value, 7);
assert.equal(allTimeLeaders(ucl, 'total')[0].name, 'Ламин Ямаль');
assert.equal(allTimeLeaders(readHall())[0].goals, 13);
const season = totals('ucl', 'series:2');
assert.equal(season.players[club].goals, 6);
assert.equal(season.players[club].assists, 8);
assert.equal(season.titles['Барселона'], 1);
assert.equal(season.bigWins[0].value, 6);
assert.equal(totals('worldcup').players[national].goals, 9);
assert.equal(totals('worldcup').old.length, 1);
assert.equal(totals('worldcup').bigWins[0].value, 6);
const legacy = totals('worldcup', 'edition:2022');
assert.equal(legacy.players['Килиан Мбаппе|Франция'].goals, 8);
assert.equal(legacy.players['Килиан Мбаппе|Франция'].assists, 2);
assert.equal(legacy.bestSeasons[0].value, 8);
assert.equal(totals('euro').players[national].goals, 3);
assert.equal(totals().players[national].goals, 12);
assert.equal(totals().players['Килиан Мбаппе|Франция'].goals, 8);
state.hallRecorded = false;
state.settings.stageOnly = true;
recordTournamentInHall(state.teams[0]);
assert.equal(readHall().tournaments.length, 5);
record('ucl', 2, 'Барселона', 3, 1, 4);
record('esp', null, 'Барселона', 13, 6, 6);
record('esp', null, 'Барселона', 8, 3, 4);
const archive = readHall();
const runs = tournament => filterArchive(archive.tournaments.map(archiveRecord), { tournament }).shown;
const editions = runs('ucl');
assert.equal(new Set(editions.map(r => r.season.key)).size, 3);
assert.equal(totals('ucl', editions[0].season.key).players[club].goals, 3);
assert.equal(totals('ucl', editions[1].season.key).players[club].assists, 8);
assert.equal(totals('ucl').players[club].goals, 16);
assert.equal(totals('ucl').players[club].assists, 13);
const spanish = runs('esp');
assert.equal(spanish.length, 2);
assert.notEqual(spanish[0].season.key, spanish[1].season.key);
assert.equal(totals('esp', spanish[0].season.key).players[club].goals, 8);
assert.equal(totals('esp', spanish[1].season.key).players[club].assists, 6);
assert.equal(totals('esp').players[club].goals, 21);
assert.equal(totals('esp').players[club].assists, 9);
assert.equal(totals().players[club].goals, 37);
assert.equal(totals().players[club].assists, 22);
assert.equal(spanish[0].entry.topAssist.name, 'Педри');
assert.equal(spanish[1].entry.topAssist.name, 'Ламин Ямаль');
const selection = { tournament: 'ucl', season: 'series:1' };
const select = { dataset: { archiveFilter: 'tournament' }, value: 'euro' };
bindArchiveFilters({ querySelectorAll: () => [select], querySelector: () => null }, selection, () => {});
select.onchange();
assert.equal(selection.season, '');
assert.equal(selection.tournament, 'euro');
clearHall();
for (let i = 1; i <= HALL_LIMIT + 1; i++) record('ucl', i, 'Барселона', 1, 0, 3);
assert.equal(readHall().tournaments.length, HALL_LIMIT);
assert.equal(totals().players[club].goals, HALL_LIMIT + 1);
assert.equal(totals('ucl').players[club].goals, HALL_LIMIT + 1);
assert.equal(totals('ucl').players['Педри|Барселона'].assists, 5 * (HALL_LIMIT + 1));
assert.equal(totals('ucl').titles['Барселона'], HALL_LIMIT + 1);
assert.equal(totals('ucl', 'series:2').players[club].goals, 1);
clearHall();
assert.equal(readHall().tournaments.length, 0);

// Пять старых английских сезонов, один новый, один испанский.
const oldEngland = Array.from({length: 5}, (_, i) => ({
    competitionId: 'eng', date: '01.12.2026', seriesId: 'A', seasonNumber: i+1, champion: { name: 'Арсенал' },
    topScorer: { name: 'Кай Хаверц', team: 'Арсенал', goals: 20+i }
}));
const havertz = 'Кай Хаверц|Арсенал';
const oldTotals = {
    [havertz]: { name: 'Кай Хаверц', team: 'Арсенал', goals: 110, assists: 23, matches: 185, tournaments: 5 },
    [club]: { name: 'Ламин Ямаль', team: 'Барселона', goals: 20, assists: 12, matches: 38, tournaments: 1 }
};
for (let i=0; i<35; i++) oldTotals['Игрок ' + i + '|Тоттенхэм'] =
    { name: 'Игрок ' + i, team: 'Тоттенхэм', matches: 50, goals: i, assists: 35-i, tournaments: 3 };
writeHall({ tournaments: [...oldEngland, { competitionId: 'esp', seasonNumber: 1 }],
    titles: { 'Арсенал': 5, 'Барселона': 1 }, players: oldTotals });
record('eng', 6, 'Арсенал', 29, 0, 3, 'Кай Хаверц');
const saved = JSON.stringify(readHall());
const eng = totals('eng');
assert.equal(eng.players[havertz].goals, 139);
assert.equal(eng.players[havertz].matches, 192);
assert.equal(eng.players[havertz].assists, 23);
assert.equal(eng.players[club], undefined);
assert.equal(allTimeLeaders(eng, 'goals', Infinity, true).length, 38);
assert.equal(totals('eng', 'series:6').players[havertz].goals, 29);
const first = totals('eng', 'series:1').players[havertz];
assert.equal(first.goals, 20);
assert.equal(first.incomplete, true);
assert.equal(totals().players[havertz].goals, 139);
assert.equal(JSON.stringify(readHall()), saved);
localStorage.setItem(MUSEUM_KEY, JSON.stringify({ clubs: { 'Арсенал': { seasons: [
    { ...oldEngland[0], players: [{ name: 'Кай Хаверц', goals: 20, assists: 4, matches: 36 }] },
    { ...oldEngland[1], cup: 'Финал', players: [{ name: 'Кай Хаверц', goals: 32, assists: 20, matches: 45 }] }
] } } }));
assert.equal(totals('eng', 'series:1').players[havertz].assists, 4);
assert.equal(totals('eng', 'series:2').players[havertz].goals, 21);
assert.equal(totals('eng').players[havertz].goals, 139);
const mixed = readHall();
mixed.tournaments.push({competitionId:'ucl', champion: { name: 'Арсенал' }});
mixed.players[havertz].tournaments++;
mixed.players[havertz].assists += 8;
writeHall(mixed);
assert.equal(totals('eng').players[havertz].assists, 4);
assert.equal(totals('eng').players[havertz].goals, 139);
assert.equal(totals().players[havertz].assists, 31);
assert.equal(totals('ucl').players[havertz], undefined);
`, context);
console.log('PASS archive filters, totals, legacy records and history limit');

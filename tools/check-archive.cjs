// Проверка старой и новой статистики без доступа к сохранениям браузера.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const storage = new Map();
const context = vm.createContext({
    assert, escapeHtml: String, formatLabel: s => s.title,
    localStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key)
    }
});
for (const name of ['core/state', 'core/halloffame', 'ui/archive']) {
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
assert.equal(Object.keys(legacy.players).length, 0);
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
`, context);
console.log('PASS archive filters, totals, legacy records and history limit');

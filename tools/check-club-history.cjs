// node tools/check-club-history.cjs — изолированное хранилище, без браузера и зависимостей.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const data = new Map();
const context = vm.createContext({
    assert,
    localStorage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) },
    renderHomeAchievements() {},
    getUserResult: () => ({ text: 'Чемпион', trophy: true }),
    userCupResult: () => ({ text: 'Обладатель кубка', trophy: true }),
    isNationCareer: () => false,
    readCareer: () => ({ seasons: [{ season: 1 }] }),
    notify: assert.fail
});
for (const file of ['core/state', 'core/halloffame', 'core/club-history', 'ui/club']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../js/' + file + '.js'), 'utf8'), context, { filename: file });
}

vm.runInContext(`
const team = new Team(0, 'Клуб', '🔵', 80);
const rival = new Team(1, 'Соперник', '🔴', 80);
const tie = Object.assign(new Match(1, rival, team, 2), {
    isFinished: true, leg1: { t1: 0, t2: 3 }, leg2: { t1: 1, t2: 2 }
});
const final = Object.assign(new Match(2, team, rival), {
    isFinished: true, cup: true, score1: 1, score2: 1, winner: team
});
Object.assign(state, {
    settings: { gameMode: 'career', competitionId: 'esp', title: 'Чемпионат Испании' },
    userTeam: team, teams: [team, rival], matches: [tie], tournamentHistory: [{ matches: [tie] }],
    cup: { rounds: [{ matches: [final] }], winner: team }
});
playerStats = {
    a: { name: 'Игрок', teamId: 0, matches: 2, goals: 2, assists: 1, rated: 2, ratingSum: 15,
        log: [{ cup: false, g: 2 }, { cup: true, g: 1, motm: true, rt: 9 }] },
    b: { name: 'Соперник', teamId: 1, goals: 4 }
};

const live = careerProfile(team, true);
assert.equal(live.seasons[0].live, true);
assert.equal(museumClubs().length, 0);
state.settings.stageOnly = true;
museumRecord();
assert.equal(museumClubs().length, 0);
state.settings.stageOnly = false;
museumRecord();
museumRecord();
const club = museumClubs()[0];
assert.equal(club.seasons.length, 1);
assert.equal(club.trophies.length, 2);
assert.equal(club.records.bigWin.text, 'Клуб 3:0 Соперник');
assert.equal(club.records.seasonGoals.n, 3);
assert.equal(club.records.seasonAssists.n, 1);
const [season] = club.seasons;
assert.deepEqual([season.w, season.d, season.l, season.gf, season.ga], [2, 1, 0, 6, 2]);
assert.deepEqual(Object.keys(club.players), ['Игрок']);
const p = club.players['Игрок'];
assert.deepEqual([p.matches, p.goals, p.motm, avgRating(p)], [3, 3, 1, 8]);
assert.equal(playerStats.a.goals, 2);

const old = clubSeasonRow({ season: 3, format: 'Лига', result: 'Финал', record: '3-2-1', goals: '8:5', topScorer: 'Игрок (4)' }, 0);
assert.deepEqual([old.w, old.d, old.l, old.gf, old.ga, old.top], [3, 2, 1, 8, 5, 'Игрок (4)']);
assert.equal(clubTrophies(clubSeasonRow({ fmt: 'Лига', place: '🏆 Победитель' }, 0)).length, 1);
const group = id => clubSeasonRow({ seriesId: id, seasonNumber: 1 }, 3).group;
assert.notEqual(group('a'), group('b'));
`, context);
console.log('Club history checks passed');

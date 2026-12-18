// node tools/check-balance.cjs 32 [classic|realistic]

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
Object.assign(global, {
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null }, window: {}, location: { protocol: 'http:' }
});
for (const [, file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file), { filename: file });
}

const iterations = Number(process.argv[2] || 4);
const euroDraw = process.argv[3] || 'classic';
const club = 'Барселона';
const base = teamRatings[club];
const names = euroCupParticipants('ucl', euroDraw);
assert.ok(names.includes(club) && new Set(names).size === 36);
const settings = { mode: 'ucl', count: 36, euroCup: 'ucl', euroDraw, simMode: 'realistic',
    teamType: 'world', gameMode: 'simulator', groupLegs: 1, playoffLegs: 2 };
function start(rating, n) {
    teamRatings[club] = rating;
    let seed = 12091 + n;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    createTournament(settings, names.map(name => ({ name, rating: teamRatings[name] })));
    return state.teams.find(t => t.name === club);
}
function report(rating) {
    const row = {rating, games: iterations, quarter: 0, final: 0, wins: 0, under82wins: 0, under82quarter: 0};
    for (let i = 0; i < iterations; i++) {
        const barca = start(rating, i);
        assert.equal(barca.rating, rating);
        if (!i) row.under82entrants = state.teams.filter(t => teamRatings[t.name] <= 81).length;
        for (let round = 0; !state.champion && round < 8; round++) {
            const teams = state.matches.flatMap(m => [m.team1, m.team2]);
            if (teams.length === 8) {
                if (teams.includes(barca)) row.quarter++;
                row.under82quarter += teams.filter(t => teamRatings[t.name] <= 81).length;
            }
            if (teams.length === 2 && teams.includes(barca)) row.final++;
            autoSimulateAllRemainingMatches();
            advanceStage();
        }
        assert.ok(state.champion);
        if (state.champion === barca) row.wins++;
        if (teamRatings[state.champion.name] <= 81) row.under82wins++;
    }
    console.log(row);
    return row;
}
// Меняем только силу клуба при неизменных игроках, затем проверяем режим равных сил.
function checkStrength() {
    const team = start(base, 0);
    const opponent = state.teams.find(t => t.name !== club);
    const sim = new MatchSimulation(new Match(1, team, opponent));
    const metrics = () => [sim.strength('team1'), sim.team1AttackProbability(), sim.finishBonus('team1')];
    team.rating = 81;
    const low = metrics();
    team.rating = 99;
    assert.ok(metrics().every((v,i) => v > low[i]));
    state.settings.simMode = 'random';
    const random = metrics();
    team.rating = 81;
    assert.deepEqual(metrics(), random);
}

function checkManagement() {
    const team = start(base, 1);
    const sim = new MatchSimulation(new Match(1, team, state.teams.find(t => t !== team)));
    for (const [side, s] of Object.entries(sim.sides)) {
        const defence = s.onPitch.find(p => p.position === 'DEF');
        const keeper = s.onPitch.find(p => p.position === 'GK');
        const attacker = s.onPitch.find(p => p.position === 'FWD');
        const fieldSubs = s.bench.filter(p => p.natPos !== 'GK');
        const [reserve, second] = fieldSubs;
        const to = [attacker.position, attacker.baseX, attacker.baseY];
        assert.equal(sim.swapPositions(side, keeper.number, attacker.number), false);
        assert.ok(sim.swapPositions(side, defence.number, attacker.number));
        assert.deepEqual([defence.position, defence.baseX, defence.baseY], to);
        assert.equal(s.subsUsed, 0);
        assert.equal(sim.substitute(side, keeper, reserve), false);
        assert.ok(sim.manualSubstitute(side, attacker.number, reserve.number));
        assert.ok(sim.reshape(side, '5-3-2'));
        assert.equal(sim.manualSubstitute(side, defence.number, attacker.number), false);
        // Даже ошибочно возвращённый на скамейку игрок не может выйти второй раз.
        s.bench.push(attacker);
        assert.equal(sim.substitute(side, defence, attacker), false);
        s.bench.pop();
        assert.ok(sim.manualSubstitute(side, reserve.number, second.number));
        assert.equal(sim.manualSubstitute(side, second.number, reserve.number), false);
        assert.equal(s.subsUsed, 2);
        sim.sendOff(side, keeper, 'Красная карточка');
        assert.equal(s.onPitch.length, 10);
        assert.equal(s.onPitch.filter(p => p.position === 'GK').length, 1);
        assert.equal(s.subsUsed, 3);
        for (const p of fieldSubs.slice(2)) {
            const before = s.subsUsed;
            const out = s.onPitch.find(p => p.position !== 'GK');
            assert.equal(sim.manualSubstitute(side, out.number, p.number), before < MAX_SUBS);
        }
        assert.equal(s.subsUsed, MAX_SUBS);
        assert.ok(s.subbedOff.every(off => !s.onPitch.some(p => p.number === off.number)));
        assert.equal(new Set(s.onPitch.map(p => p.number)).size, 10);
    }
}

checkStrength();
checkManagement();
console.log('PASS club ratings, random mode, position swaps, substitutes, red cards and substitution limit');
console.log(euroDraw, names.map(n=>n + ' ' + teamRatings[n]).join(', '));
const normal = report(base);
const maximum = report(99);
if (iterations >= 32) assert.ok(maximum.wins > normal.wins);

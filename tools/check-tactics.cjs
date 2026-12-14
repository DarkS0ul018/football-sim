// node tools/check-tactics.cjs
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
vm.runInThisContext(read('js/ui/matchstats.js'), { filename: 'matchstats.js' });
let seed = 19342;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
state.settings = { simMode: 'realistic', gameMode: 'simulator', mode: 'league', teamType: 'world' };
state.teams = ['Барселона', 'Реал Мадрид'].map((name, i) => new Team(i + 1, name, '', 88));
initSquads();
initPlayerStats();
const fixture = new Match(1, ...state.teams);
const game = new MatchSimulation(fixture);
const { team1: home, team2: away } = game.sides;
const decision = (sim, minute, t1, t2) => {
    sim.minute = minute;
    sim.score = { t1, t2 };
    sim.aiCoach();
    for (const team of Object.values(sim.sides)) {
        const xi = team.onPitch;
        assert.equal(new Set(xi.map(p => p.number)).size, xi.length);
        assert.equal(new Set(xi.map(p => p.baseX + '/' + p.baseY)).size, xi.length);
        assert.equal(xi.filter(p => p.position === 'GK').length, 1);
    }
};
decision(game, 62, 0, 1);
assert.equal(home.style, 'pressing');
const eventCount = game.events.length;
decision(game, 63, 0, 1);
assert.equal(game.events.length, eventCount);
decision(game, 64, 0, 2);
assert.equal(home.style, 'attack');
assert.equal(away.style, 'defense');
decision(game, 65, 1, 2);
assert.equal(home.style, 'pressing');
decision(game, 66, 2, 2);
assert.equal(home.style, home.coach.base.style);
assert.equal(home.formation, home.coach.base.formation);
decision(game, 83, 3, 2);
assert.equal(home.formation, '5-3-2');
assert.equal(away.formation, '3-4-3');
decision(game, 84, 3, 3);
decision(game, 85, 3, 4);
assert.equal(home.style, 'attack');
assert.equal(away.style, 'defense');

const tie = new Match(2, ...state.teams, 2, 'playoff');
tie.leg1 = { t1: 3, t2: 0 };
const second = new MatchSimulation(tie, 2);
decision(second, 80, 0, 2);
assert.equal(second.sides.team1.style, 'defense');
assert.equal(second.sides.team2.style, 'pressing');
assert.notEqual(second.analystHint('team1')?.id, 'chase');
second.stats.offsides.team1 = 2;
game.stats.offsides.team1 = 3;
const view = combinedView([game, second]);
assert.equal(view.stats.offsides.team1, 5);
assert.equal(view.shapeLabel('team1'), '5-3-2');
decision(second, 81, 0, 3);
assert.equal(second.sides.team1.style, 'attack');

const reduced = new MatchSimulation(fixture);
reduced.sendOff('team1', reduced.sides.team1.onPitch[2], 'Удаление');
decision(reduced, 30, 0, 0);
assert.equal(reduced.shapeLabel('team1'), '4-4-1');
decision(reduced, 86, 0, 1);
assert.equal(reduced.shapeLabel('team1'), '4-3-2');
const manual = new MatchSimulation(fixture);
state.settings.gameMode = 'duo';
state.userTeams = state.teams;
manual.setStyle('team1', 'possession');
manual.setLine('team1', 'mid');
manual.reshape('team2', '3-5-2');
decision(manual, 86, 0, 1);
assert.equal(manual.sides.team1.style, 'possession');
assert.equal(manual.sides.team1.line, 'mid');
assert.equal(manual.sides.team2.formation, '3-5-2');
state.settings.gameMode = 'simulator';
state.userTeams = [];
state.settings.simMode = 'random';
decision(manual, 89, 0, 1);
assert.equal(manual.sides.team1.style, 'possession');
state.settings.simMode = 'realistic';

const sim = new MatchSimulation(fixture);
const team = sim.sides.team1, defense = sim.sides.team2;
const passer = team.onPitch[6], runner = team.onPitch[10];
const sample = (height, counter, ballR = 62) => {
    defense.line = height;
    let caught = 0, beaten = 0, flags = 0;
    for (let i = 0; i < 1200; i++) {
        const run = sim.readRun('team1', passer, runner, { r: ballR, y: 30 }, { r: 90, y: 45 }, counter);
        assert.equal(run.offside, run.r > Math.max(50, run.line, run.ball.r));
        if (run.offside) flags++;
        if (run.caught) {
            assert.ok(run.trap && run.r <= run.before && run.line < run.r);
            caught++;
        } else if (run.trap && !run.offside) beaten++;
    }
    return { flags, caught, beaten };
};
const high = sample('high', false);
assert.ok(high.caught && high.beaten);
assert.equal(sample('high', true).caught, 0);
assert.equal(sample('low', false).caught, 0);
assert.equal(sample('high', false, 94).flags, 0);
const left = sim.defensiveBlock('team2', 65, 15).block;
const right = sim.defensiveBlock('team2', 65, 85).block;
for (const p of defense.onPitch) assert.ok(left.get(p).y < right.get(p).y);
const press = style => {
    team.style = style;
    let attempts = 0, wins = 0;
    for (let i = 0; i < 200; i++) {
        for (const p of team.onPitch) p.fitness = 100;
        const play = sim.startPlay('team1', 'attack', [passer, runner], { r: 71, y: 50 });
        play.end = { type: 'tackle', at: { r: 71, y: 50 }, defender: defense.onPitch[2].number };
        sim.counterpress(play);
        if (!play.press) continue;
        attempts++;
        if (play.press.won) wins++;
        assert.equal(sim.nextPossession, play.press.won ? 'team1' : 'team2');
        assert.ok(team.onPitch.find(p => p.number === play.press.first).fitness < 100);
    }
    return { attempts, wins };
};
const intense = press('pressing');
assert.ok(intense.wins > 0 && intense.wins < intense.attempts);
assert.ok(intense.attempts > press('balance').attempts);
assert.equal(press('defense').attempts, 0);
console.log('PASS coaching, aggregate, dismissals, manual tactics, offside and counterpress');

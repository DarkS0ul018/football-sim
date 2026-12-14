// node tools/check-scorers.cjs 8 — восемь сезонов в каждой из пяти лиг.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const seasons = Number(process.argv[2] || 1);
assert.ok(Number.isInteger(seasons) && seasons > 0);
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
Object.assign(global, {
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null }, window: {}, location: { protocol: 'http:' }
});
for (const [, file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file), { filename: file });
}

state.settings = { simMode: 'realistic', gameMode: 'simulator', mode: 'league', teamType: 'world' };
const stats = {}, types = {};
let games = 0, goals = 0, subs = 0, expected = 0;
const original = MatchSimulation.prototype.goal;
MatchSimulation.prototype.goal = function (side, p, a, ...args) {
    const active = this.sides[side].onPitch;
    assert.ok(active.includes(p) && (!a || (a !== p && active.includes(a))), 'invalid scorer or assist');
    return original.call(this, side, p, a, ...args);
};

function play(a, b) {
    const sim = new MatchSimulation(new Match(++games, a, b));
    const xi = Object.values(sim.sides).flatMap(s => s.onPitch);
    sim.runToEnd();
    expected += sim.score.t1 + sim.score.t2;
    const chances = sim.playerChances();
    for (const side of ['team1', 'team2']) {
        const t = sim.sides[side];
        const events = sim.events.filter(e => e.type === 'goal' && e.side === side);
        for (const p of [...t.onPitch, ...t.subbedOff, ...t.sentOff]) {
            const row = stats[t.team.name + ' / ' + p.name] ??= {
                starts: 0, bench: 0, shots: 0, xg: 0, goals: 0, assists: 0, pen: 0
            };
            if (xi.includes(p)) row.starts++;
            else row.bench++;
            const line = chances[side].get(p.number);
            row.shots += line?.shots || 0;
            row.xg += line?.xg || 0;
            assert.equal(line?.goals || 0, events.filter(e => e.player === p).length);
            for (const e of events) {
                if (e.assister === p) row.assists++;
                if (e.player !== p) continue;
                assert.equal(e.protocolGoal.p, p.name);
                assert.equal(e.protocolGoal.a, e.assister?.name ?? null);
                row.goals++;
                goals++;
                if (!xi.includes(p)) subs++;
                if (e.shotType === 'penalty') row.pen++;
                const type = p.positionDetail || p.natPos;
                types[type] = (types[type] || 0) + 1;
            }
        }
    }
}

for (const league of ['esp', 'eng', 'ger', 'ita', 'fra']) {
    state.teams = TOP5_LEAGUES[league].teams.map((name, i) => new Team(i, name, '', teamRatings[name]));
    for (let n = 0; n < seasons; n++) {
        let seed = 21701 + n;
        Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        initSquads();
        initPlayerStats();
        const teams = [...state.teams];
        for (let round = 0; round < 2 * (teams.length - 1); round++) {
            for (let i = 0; i < teams.length / 2; i++) {
                const a = teams[i], b = teams.at(-i - 1);
                if (round % 2) play(b, a);
                else play(a, b);
            }
            teams.splice(1, 0, teams.pop());
        }
    }
}
assert.equal(goals, expected);
assert.ok(goals / games > 1.8 && goals / games < 3.6);
assert.ok(types.CF / goals < 0.46 && (types.LW + types.RW) / goals > 0.18);
console.log({ games, goals, subs, types });
const sample = Object.entries(stats).filter(([k]) => /Ямаль|Габриэл Жезус|Рафинья|Сака|Килиан Мбаппе|Винисиус|Гордон|Гарри Кейн|Усман Дембеле/.test(k));
const perSeason = row => Object.fromEntries(Object.entries(row).map(([field, v]) => [field, +(v / seasons).toFixed(1)]));
console.table(Object.fromEntries(sample.map(([k, row]) => [k, perSeason(row)])));

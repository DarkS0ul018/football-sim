// node tools/check-individuality.cjs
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
state.settings = { simMode: 'realistic', gameMode: 'simulator', mode: 'league', teamType: 'world' };
let seed;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
seed = 961;
const known = new Set();
for (const [name, [rating]] of Object.entries(REGISTERED_ROSTERS)) {
    assert.ok(attackPattern({ name, rating }).title);
    for (const p of getTeamRoster(name, rating)) {
        const profile = playerTraits(p);
        assert.ok(Object.hasOwn(FOOT_NAMES, profile.foot));
        for (const k of Object.keys(TRAIT_NAMES)) assert.ok(profile[k] >= 1 && profile[k] <= 99);
        if (!profile.estimated) known.add(p.playerId);
    }
}
assert.equal(known.size, REGISTERED_FEET.size);
const yamal = getTeamRoster('Барселона', 91).find(p => p.playerId === 937958);
assert.equal(playerTraits(yamal).foot, 'left');
assert.deepEqual(playerTraits({ name: yamal.name, position: 'FWD' }), playerTraits(yamal));
assert.equal(playerTraits({name:'Дебютант',position:'MID'}).estimated, true);
const both = { name: 'Усман Дембеле', playerId: 288230, side: 'team1' };
assert.equal(playerTraits(both).foot, 'both');
assert.equal(shotFoot(both, { r: 91, y: 30 }).foot, 'right');
assert.equal(shotFoot(both, { r: 91, y: 70 }).foot, 'left');
assert.equal(insideFoot('team1', 78), insideFoot('team2', 22));

state.teams = ['Барселона', 'Интер'].map((name, i) => new Team(i + 1, name, '', 88));
initSquads();
initPlayerStats();
// Без специального профиля тот же клуб меняет акцент вместе с основой.
const custom = { name: 'Тестовый клуб', rating: 80 };
const sample = ids => Object.keys(REGISTERED_ROSTERS).flatMap(name => getTeamRoster(name, teamRatings[name]))
    .filter(p => ids.includes(p.playerId));
assert.equal(attackPattern(custom, sample([398073, 198116])), ATTACK_PATTERNS.wings);
assert.equal(attackPattern(custom, sample([937958, 371998])), ATTACK_PATTERNS.skill);
assert.equal(attackPattern(custom, sample([683840, 240306])), ATTACK_PATTERNS.direct);
assert.equal(attackPattern(custom, sample([369081, 126414])), ATTACK_PATTERNS.second);
const fixture = new Match(1, ...state.teams);
const sim = new MatchSimulation(fixture);
const side = sim.sides.team1;
assert.equal(side.pattern, ATTACK_PATTERNS.combine);
assert.equal(sim.sides.team2.pattern, ATTACK_PATTERNS.wings);
for (const sd of ['team1', 'team2']) {
    const s = sim.sides[sd];
    for (const [i, p] of s.onPitch.entries()) {
        const width = FORMATIONS[s.formation][i][2];
        assert.equal(p.baseY, sd === 'team1' ? width : 100 - width);
    }
}
const winger = side.onPitch.find(p => p.number === yamal.number);
const back = side.onPitch.find(p => p.position === 'DEF' && Math.abs(p.baseY - 50) >= 18);
assert.equal(insideFoot(winger.side, winger.baseY), 'left');
const full = sim.overlapWeight(back);
back.fitness = 50;
assert.ok(sim.overlapWeight(back) < full);
back.fitness = 100;
const testPattern = pattern => {
    seed = 19342;
    side.pattern = pattern;
    const counts = { walls: 0, dribbles: 0, through: 0, overlaps: 0, long: 0 };
    for (let i = 0; i < 3200; i++) {
        const at = pickShotSpot('open', false, sim.distanceChance('team1'));
        if (at.r < 80) counts.long++;
        const plan = sim.planAttack('team1', winger, { r: 89, y: 55 }, false);
        if (plan?.type === 'one-two') counts.walls++;
        if (plan?.type === 'dribble') counts.dribbles++;
        if (plan?.type === 'through') counts.through++;
        if (plan?.overlap) counts.overlaps++;
        for (const p of side.onPitch) p.fitness = 100;
    }
    return counts;
};
const results = Object.fromEntries(Object.entries(ATTACK_PATTERNS).map(([k, v]) => [k, testPattern(v)]));
console.table(results);
for (const [pattern, key] of Object.entries({combine:'walls', skill:'dribbles', direct:'through', wings:'overlaps', second:'long'})) {
    assert.ok(results[pattern][key] > results.balanced[key] * 1.15, pattern);
}
state.settings.simMode = 'random';
assert.equal(tendency(winger, 'dribble'), 1);
assert.equal(sim.distanceChance('team1'), 0.21);
console.log('PASS individual profiles,', known.size, 'registered feet and team patterns');

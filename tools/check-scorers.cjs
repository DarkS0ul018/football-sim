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
const moves = {};
const contacts = { controls: 0, heavy: 0, errors: 0, shields: 0, dispossessed: 0, save: 0, blocked: 0, post: 0, wall: 0, cleared: 0 };
const finishes={},sequences={double:0,turns:0,press:0};
const saves = new Set(), methods=new Set(), receptions=new Set();
const actions = { overlaps: 0, cuts: 0, left: 0, right: 0, weak: 0, distance: 0 };
let recovered = 0, secondChances = 0, switches = 0, switchedGoals = 0;
const step = MatchSimulation.prototype.step;
MatchSimulation.prototype.step = function () {
    const previous = this.play;
    const minute = this.minuteLabel();
    const before = this.shotLog.length;
    const restart = this.minute === 0 ? this.firstKick : this.periodKick;
    const events = step.call(this);
    if (restart) assert.equal(this.attackingSide, restart);
    if (this.periodKick) {
        const expected = this.minute === 45 ? otherSide(this.firstKick)
            : this.minute === 90 ? this.extraKick : otherSide(this.extraKick);
        assert.equal(this.periodKick, expected);
    }
    const goal = events.find(e => e.type === 'goal');
    if (goal) assert.equal(this.nextPossession, otherSide(goal.side));
    const { move, loose, side, end } = this.play || {};
    const control = this.play?.control;
    if (control) {
        contacts.controls++;
        if(control.duel&&!control.heavy){
            assert(Math.abs(control.body)<=1);
            sequences.press++;
        }
        if(control.technique){
            assert(['left','right'].includes(control.receivingFoot));
            receptions.add(control.technique);
        }
        if (control.heavy) contacts.heavy++;
        if (control.duel) contacts.shields++;
        if (control.lost) {
            assert.equal(this.shotLog.length, before);
            assert.equal(end.defender, control.marker);
            assert.ok(control.marker != null);
            assert.equal(this.nextPossession, this.play.press?.won ? side : otherSide(side));
            contacts[control.heavy ? 'errors' : 'dispossessed']++;
        }
    }
    if (end?.type === 'save') {
        saves.add(end.saveStyle);
        methods.add(end.saveMethod);
        assert.equal(!!(loose || this.play.out), ['tip', 'parry', 'spread'].includes(end.saveStyle)
            || (end.saveStyle === 'dive' && !!this.play.out));
        if (end.saveStyle === 'tip') assert.equal(this.play.out.type, 'corner');
    }
    if (loose) {
        assert.ok(['save', 'blocked', 'post', 'wall', 'cleared'].includes(end.type));
        contacts[end.type]++;
        if (end.type === 'cleared') {
            assert.ok(['corner','freekick','cross'].includes(this.play.kind));
            if(this.play.kind==='cross'){
                assert.equal(this.play.aerial.back,end.blocker);
                assert.equal(this.shotLog.length,before);
            }
            assert.ok(!loose.followUp);
        }
        if (loose.rival) {
            assert.equal(loose.rival.side,otherSide(loose.side));
            assert.ok(this.sides[loose.rival.side].onPitch.some(p => p.number === loose.rival.n));
        }
        assert.ok(!!loose.contact && loose.contact === end.contact);
        assert.ok(0 < loose.r && loose.r < 100 && 0 < loose.y && loose.y < 100);
        assert.ok(this.sides[loose.side].onPitch.some(p => p.number === loose.player));
        assert.ok(!this.play.out && !this.pendingRestart);
        if (loose.followUp) {
            assert.equal(loose.side, side);
            assert.equal(this.pendingRebound, loose);
            secondChances++;
        } else {
            assert.equal(this.nextPossession, loose.side);
            recovered++;
        }
    }
    if (end?.type === 'offside') {
        const { run } = this.play;
        assert.ok(run.r > Math.max(50, run.line, run.ball.r));
        assert.equal(this.shotLog.length, before);
        assert.equal(this.nextPossession, otherSide(side));
        assert.ok(!this.play.press);
        assert.deepEqual(this.pendingRestart,{type:'freekick',side:otherSide(side),indirect:true,location:{r:100-run.r,y:run.y}});
    }
    if (this.play?.press) {
        assert.equal(end.type, 'tackle');
        assert.ok(!this.play.out);
        assert.equal(this.nextPossession, this.play.press.won ? side : otherSide(side));
    }
    for (const shot of this.shotLog.slice(before)) {
        if (shot.header) { assert.ok(!shot.foot); continue; }
        assert.ok(shot.foot === 'left' || shot.foot === 'right');
        actions[shot.foot]++;
        if (shot.weak) actions.weak++;
        if (shot.r < 80 && !shot.freekick) actions.distance++;
    }
    if (!move) return events;
    if (move.overlap) {
        assert.equal(move.type, 'cutback');
        const player = this.sides[side].onPitch.find(p => p.number === move.route[1].n);
        assert.equal(player.position, 'DEF');
        assert.equal(move.route[1].n, move.route[2].n);
        actions.overlaps++;
    }
    if (move.cutInside) {
        assert.equal(move.type, 'dribble');
        assert.ok(Math.abs(move.route[0].y - 50) > Math.abs(move.route[1].y - 50));
        actions.cuts++;
    }
    const { type, route, lost } = move;
    if (move.switched) {
        assert.ok(['through', 'cutback'].includes(type));
        assert.notEqual(move.runner, move.support.n);
        assert.ok(move.shadow != null);
        switches++;
    }
    const row = moves[type] ??= { attempts: 0, stopped: 0, shots: 0, goals: 0 };
    row.attempts++;
    for (const [i, point] of route.entries()) {
        assert.ok(point.r >= 0 && point.r <= 100 && point.y >= 0 && point.y <= 100);
        assert.equal(!!point.carry, i > 0 && route[i - 1].n === point.n);
    }
    if (lost) {
        assert.equal(this.shotLog.length, before);
        assert.equal(this.nextPossession, this.play.press?.won ? side : otherSide(side));
        row.stopped++;
        return events;
    }
    const shot = this.shotLog.at(-1);
    assert.equal(this.shotLog.length, before + 1);
    assert.equal(shot.player, route.at(-1).n);
    if (move.switched) {
        assert.equal(shot.player, move.runner);
        assert.notEqual(shot.creator, move.support.n);
        if (shot.result === 'goal') switchedGoals++;
    }
    assert.equal(shot.shotType, move.layoff ? 'square' : type);
    assert.notEqual(shot.player, shot.creator);
    if (type === 'one-two') assert.equal(route[0].n, move.layoff?.holder??shot.player);
    if (type === 'cutback') assert.ok(route.at(move.layoff?-3:-2).r > (move.layoff?.at.r??shot.r));
    if (type === 'one-on-one') assert.notEqual(shot.result, 'blocked');
    if (move.layoff) {
        assert.equal(shot.creator,move.runner);
        assert.equal(shot.player,move.layoff.receiver);
        assert.ok(move.layoff.start.r<=move.layoff.line);
        if(shot.r>move.layoff.at.r)distribution.forwardRuns++;
        assert.equal(shot.r,move.layoff.to.r);
        assert.ok(move.layoff.score>move.layoff.shot);
    } else if (type === 'dribble' || type === 'rebound') assert.equal(shot.creator, null);
    if (type === 'rebound') {
        const finish=previous.loose.finish;
        assert(finish && finish.mode===shot.finish);
        finishes[finish.mode]=(finishes[finish.mode]||0)+1;
        assert.equal(shot.header,finish.mode==='header');
        if(finish.mode==='volley')assert.equal(shot.style,'volley');
        if(previous.end.type==='save'){
            assert.equal(previous.end.keeper,finish.keeper.number);
            assert.equal(end.flight.setY,finish.keeper.setY);
            assert.equal(end.flight.setR,finish.keeper.setR);
            sequences.turns++;
            if(shot.result==='save'){
                assert(shot.doubleSave && end.doubleSave);
                assert.equal(shot.keeper,previous.end.keeper);
                sequences.double++;
            }
        }else assert(!shot.doubleSave);
        assert.equal(previous.loose, move.loose);
        assert.ok(['save', 'blocked', 'post', 'wall'].includes(previous.end.type));
        assert.ok(previous.loose.followUp);
        assert.equal(shot.player, previous.loose.player);
        assert.equal(this.minuteLabel(), minute);
        assert.ok(!this.pendingRebound);
    }
    if (shot.result !== 'cancelled') row.shots++;
    if (shot.result === 'goal') {
        row.goals++;
        const goal = events.find(e => e.type === 'goal');
        assert.equal(goal.assister?.number ?? null, shot.creator);
        assert.equal(goal.path.at(-1)[0], shot.player);
        if (type === 'rebound') assert.equal(goal.path.at(-2)[0], null);
    }
    return events;
};
const tactical = { offsides: 0, traps: 0, counterpresses: 0, recoveries: 0 };
let games = 0, goals = 0, subs = 0, expected = 0;
const distribution={shots:0,headers:0,created:0,forwardKeyPasses:0,assisted:0,layoffs:0,forwardRuns:0};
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
    const roster=Object.fromEntries(['team1','team2'].map(side=>{
        const s=sim.sides[side];
        return [side,new Map([...s.onPitch,...s.subbedOff,...s.sentOff].map(p=>[p.number,p]))];
    }));
    for(const shot of sim.shotLog){
        if(shot.result==='cancelled')continue;
        distribution.shots++;
        if(shot.header)distribution.headers++;
        if(shot.shotType==='square')distribution.layoffs++;
        if(shot.creator!=null){
            const provider=roster[shot.side].get(shot.creator);
            assert.ok(provider && shot.player!==shot.creator);
            distribution.created++;
            if(['SS','CF'].includes(provider.positionDetail))distribution.forwardKeyPasses++;
            if(shot.result==='goal')distribution.assisted++;
        }
    }
    for (const key of Object.keys(tactical)) tactical[key] += sim.stats[key].team1 + sim.stats[key].team2;
    for (const passes of Object.values(sim.passes)) {
        for (const pair of Object.keys(passes)) {
            const [a, b] = pair.split('>');
            assert.notEqual(a, b, 'self pass');
        }
    }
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
// Меняем строго один параметр, сохраняя точку приёма и профиль игрока.
const passer = { name: 'Пасующий', number: 8, position: 'MID', rating: 78 };
const runner = { name: 'Адресат', number: 9, position: 'FWD', rating: 78, fitness: 100 };
const defender = { name: 'Опекун', number: 4, position: 'DEF', rating: 78 };
function receive({ weather = 'clear', receiver = runner, source = passer, distance = 33, gap = 2 } = {}) {
    const test = {
        weather, sides: { team2: { style: 'balance' } },
        defensiveBlock: () => ({ block: new Map([[defender, { r: 75 + gap, y: 45 }]]) })
    };
    return MatchSimulation.prototype.receivePass.call(test, 'team1', source, receiver,
        { r: 75 - distance, y: 45 }, { r: 75, y: 45 }, 'through');
}
const baseline = receive().risk;
assert.ok(receive({ distance: 12 }).risk < baseline);
assert.ok(receive({ gap: 20 }).risk < baseline);
assert.ok(receive({ weather: 'rain' }).risk > baseline);
assert.ok(receive({ receiver: { ...runner, fitness: 30 } }).risk > baseline);
assert.ok(receive({ receiver: { ...runner, rating: 94 } }).risk < baseline);
assert.ok(receive({ source: { ...passer, rating: 94 } }).risk < baseline);
state.settings.simMode = 'random';
assert.equal(receive({ receiver: { ...runner, rating: 40 } }).risk, receive({ receiver: { ...runner, rating: 99 } }).risk);
state.settings.simMode = 'realistic';
console.log('PASS first touch, distance, pressure, weather, fatigue and skill');
assert.equal(goals, expected);
console.log(contacts, [...saves]);
assert.equal(saves.size, 6);
assert.deepEqual(methods,new Set(['scoop','highCatch','foot','wrap','fingertips','wide','punch','palm']));
for(const technique of ['chest','cushion','shield','push'])assert(receptions.has(technique),technique);
assert.ok(Object.values(contacts).every(n => n > 0));
assert.ok(contacts.errors < contacts.heavy && contacts.dispossessed < contacts.shields);
for (const type of ['one-two', 'through', 'one-on-one', 'dribble', 'cutback', 'rebound']) {
    assert.ok(moves[type]?.shots > 0);
    if (type !== 'rebound') assert.ok(moves[type].stopped > 0);
}
assert.ok(recovered > 0);
assert.equal(secondChances, moves.rebound.shots);
console.log('Rebounds',finishes,sequences);
assert(sequences.press&&sequences.double&&sequences.turns>sequences.double);
for(const key of ['volley','header','place','snap','settle'])assert(finishes[key],key);
console.table(moves);
console.log(tactical, actions);
assert.ok(Object.values(actions).every(n => n > 0));
assert.ok(Object.values(tactical).every(n => n > 0));
assert.ok(switches > 0 && switchedGoals > 0);
console.log({ recovered, secondChances, switches, switchedGoals });
assert.ok(goals / games > 1.8 && goals / games < 3.6);
assert.ok(types.CF / goals < 0.46 && (types.LW + types.RW) / goals > 0.18);
console.log({ games, goals, subs, types });
console.log(distribution);
assert.ok(distribution.forwardRuns && distribution.layoffs && distribution.assisted);
const sample = Object.entries(stats).filter(([k]) => /Ямаль|Габриэл Жезус|Рафинья|Сака|Килиан Мбаппе|Винисиус|Гордон|Гарри Кейн|Усман Дембеле/.test(k));
const perSeason = row => Object.fromEntries(Object.entries(row).map(([field, v]) => [field, +(v / seasons).toFixed(1)]));
console.table(Object.fromEntries(sample.map(([k, row]) => [k, perSeason(row)])));

// node tools/check-kickoff.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const game = vm.createContext({
    $: () => null, document: { querySelectorAll: () => [] },
    clamp: (v, min, max) => Math.min(max, Math.max(min, v))
});
for (const file of ['core/squad', 'ui/pitch']) {
    const filename = path.join(__dirname, '../js', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), game, { filename });
}
const pitch = vm.runInContext('pitch', game);
const formations = vm.runInContext('FORMATIONS', game);
const sounds = [];
game.playSound = name => {
    sounds.push(name);
    if (!name.startsWith('whistle')) return;
    assert.equal(pitch.ball.x, 50);
    assert.equal(pitch.ball.y, 50);
    for (const { p, x, y } of pitch.restart.layout.positions) {
        assert.equal(p.x, x);
        assert.equal(p.y, y);
        const horizontal = p.side === 'team1' ? 50 - x : x - 50;
        assert.ok(horizontal > 0);
        if (p.side !== pitch.restart.side) assert.ok(horizontal >= 9.15);
    }
};
for (const slots of Object.values(formations)) {
    const team = side => ({ onPitch: slots.map(([position, r, baseY], i) => ({
        position, number: i + 1, side, baseY, baseX: side === 'team1' ? r : 100 - r,
        x: side === 'team1' ? 92 : 8, y: 60
    })) });
    for (const side of ['team1', 'team2']) {
        for (const ms of [100, 1000]) {
            pitch.sim = { sides: { team1: team('team1'), team2: team('team2') } };
            if (ms === 100) pitch.sim.sides.team2.onPitch.pop();
            pitch.msPerMinute = ms;
            for (const afterGoal of [true, false]) {
                sounds.length = 0;
                let done = 0;
                if (!afterGoal) game.pitchKickoff(true, side);
                else game.placeBall(99, 46);
                const celebrate = afterGoal ? 500 : 0;
                pitch.restart = { side, elapsed: celebrate, celebrate, done: () => done++ };
                for (let frame = 0; frame < 300 && !done; frame++) {
                    const fromX = pitch.ball.x;
                    game.stepCenterRestart(.016);
                    assert.ok(Math.abs(fromX - pitch.ball.x) < 4);
                    if (afterGoal && frame < 34) assert.equal(sounds.length, 0);
                    if (sounds.length && !sounds.includes('kick')) assert.equal(pitch.ball.x, 50);
                }
                assert.equal(done, 1);
                assert.deepEqual(sounds, [afterGoal ? 'whistle-short' : 'whistle-long', 'kick']);
                assert.equal(pitch.holder.side, side);
                assert.equal(pitch.holder.x, pitch.ball.x);
                assert.equal(pitch.holder.y, pitch.ball.y);
                assert.equal(pitch.restart, null);
                assert.equal(pitch.kickoff, false);
            }
        }
    }
}

pitch.msPerMinute = 1000;
const runner = { x: 23, y: 50, tx: 40, ty: 50 };
const events = [];
game.placeBall(10, 50);
const pass = { x: 31, y: 50, follow: runner, dur: 300, onArrive: () => events.push('pass') };
pitch.path = [pass, { x: 60, y: 50, shot: true, spin: 1, dur: 100, onArrive: () => events.push('shot') }];
game.stepBall(150);
const destination = pass.x;
assert.ok(destination > 23 && destination <= 29);
runner.tx = 80;
runner.ty = 8;
game.stepBall(200);
assert.equal(runner.x, destination);
assert.equal(runner.y, 50);
assert.equal(pitch.path[0].t, 50);
assert.ok(pitch.ball.y > 50);
game.flushPendingPath();
assert.equal(pitch.ball.x, 60);
assert.equal(pitch.ball.y, 50);
assert.deepEqual(events, ['pass', 'shot']);
console.log('PASS kickoff, goal restarts, short-handed sides, passing and shots in', Object.keys(formations).length, 'formations');

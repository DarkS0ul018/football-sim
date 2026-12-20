// node tools/check-replays.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const game = vm.createContext({
    btoa, atob, $: () => null,
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    otherSide: side => side === 'team1' ? 'team2' : 'team1',
    escapeHtml: String
});
for (const file of ['core/squad', 'ui/pitch', 'ui/highlights']) {
    const filename = path.join(__dirname, '../js', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), game, { filename });
}
const pitch = vm.runInContext('pitch', game);
for (const s of [1, 2]) {
    const side = 'team' + s;
    const x = r => s === 1 ? r : 100 - r;
    const spot = { x: x(76), y: 43 };
    const keeper = { x: x(98), y: 50, position: 'GK' };
    const save = { x: x(95), y: 46, save: true };
    pitch.overrides = new Map();
    const react = game.shotResponse(save, keeper, x(99), s === 1 ? 1 : -1);
    react(0);
    assert.equal(keeper.y, 50);
    react(0.5);
    assert.ok(keeper.y > 46 && keeper.y < 50);
    react(1);
    assert.equal(keeper.x, save.x);
    assert.equal(keeper.y, save.y);
    const defender = { x: x(82), y: 46 };
    const tackle = game.meetBall(defender, spot);
    tackle(0.5);
    assert.ok(defender._approach);
    tackle(1);
    assert.equal(defender._approach, false);
    assert.equal(defender.x, spot.x);
    assert.equal(defender.y, spot.y);
    const taker = { x: x(63), y: 50 };
    pitch.overrides = new Map([[taker, { x: x(73), y: 43 }]]);
    const approach = game.freeKickRunUp(taker, side, spot);
    approach(0.74);
    assert.equal(taker.x, x(73));
    approach(1);
    assert.ok(Math.abs(taker.x - x(75.15)) < 0.001);
    assert.equal(pitch.overrides.get(taker).x, taker.x);
    assert.equal(taker.y, spot.y);

    const entry = { s, type: 'direct-freekick', path: [[9, 76, 43]] };
    const score = { t1: Number(s === 1), t2: Number(s === 2) };
    const clip = game.protocolReplay({}, entry, score);
    for (const frame of clip.frames) {
        assert.equal(frame.players.length, 22);
        for (const p of frame.players) {
            assert.match(game.playerInnerHtml(p.n, ''), /<svg class="player-fig"/);
            assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
        }
    }
    const shooter = frame => frame.players.find(p => p.s === side && p.n === 9);
    assert.equal(shooter(clip.frames.at(-1)).x, x(76));
    assert.equal(clip.frames.at(-1).ball.x, x(100));

    // Старая запись с неверным положением бьющего в воротах.
    const frames = [spot, { x: x(100), y: 50 }].map(ball => ({
        ball, players: [{ id: 'kicker', n: 9, s: side, gk: false, ...ball }]
    }));
    entry.replay = game.packReplayFrames(frames);
    const saved = JSON.stringify(entry);
    const restored = game.protocolReplay({}, entry, score);
    assert.equal(restored.synthetic, false);
    assert.equal(shooter(restored.frames[0]).x, x(75));
    assert.equal(shooter(restored.frames[1]).x, x(75));
    assert.equal(restored.frames[1].ball.x, x(100));
    assert.equal(JSON.stringify(entry), saved);

    const passes = game.reconstructGoalFrames([[9, 52, 33], [8, 72, 30], [9, 86, 51]], 'shot', true, side);
    assert.equal(shooter(passes.at(-1)).x, x(86));
    const path = [[7, 67, 25], [7, 93, 18], [9, 87, 43], [null, 96, 46], [11, 90, 42]];
    const rebound = game.protocolReplay({}, { s, type: 'rebound', path }, score);
    assert.equal(rebound.frames.length, 6);
    const parry = rebound.frames.at(-3);
    const goalie = parry.players.find(p => p.gk && p.s !== side);
    assert.equal(goalie.x, parry.ball.x);
    assert.equal(goalie.y, parry.ball.y);
    assert.equal(shooter(rebound.frames.at(-1)).x, x(87));
    assert.equal(rebound.frames.at(-1).players.find(p => p.n === 11).x, x(90));
    assert.equal(rebound.label, 'Гол · Добивание');
    const blocked = game.reconstructGoalFrames([[9, 86, 45], [null, 88, 46, 4], [11, 84, 49]], 'rebound', false, side);
    const blockerFrame = blocked[1].players.find(p => p.s !== side && p.n === 4);
    assert.equal(blockerFrame.x, blocked[1].ball.x);
    assert.equal(blockerFrame.y, blocked[1].ball.y);
    assert.ok(!blockerFrame.gk);
    const flight = game.packReplayFrames(frames.map((frame, i) => ({
        ...frame, ball: { ...frame.ball, height: i ? 0 : 14, bounce: i ? 7 : 0 }
    })));
    assert.equal(game.unpackReplayFrames(flight)[0].ball.height, 14);
    assert.equal(game.unpackReplayFrames(flight)[1].ball.bounce, 7);
    flight[2] = 'invalid!';
    assert.equal(game.unpackReplayFrames(flight)[1].ball.bounce, 0);
    assert.equal(game.bounceHeight(0, 14, 7), 14);
    assert.equal(game.bounceHeight(.45, 14, 7), 0);
    assert.equal(game.bounceHeight(1, 14, 7), 0);
    assert.ok(game.bounceHeight(.63, 0, 7) < game.bounceHeight(.23, 0, 7));
}
console.log('Free kick and replay checks passed');

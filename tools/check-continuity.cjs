// node tools/check-continuity.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
Object.assign(global, {
    localStorage:{getItem:()=>null,setItem(){}}, $:()=>null,
    document:{getElementById:()=>null,querySelectorAll:()=>[]},
    window:{innerWidth:1000}, location:{protocol:'http:'}
});
for (const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file),{filename:file});
}
vm.runInThisContext(read('js/ui/pitch.js'),{filename:'pitch.js'});
for (const name of ['highlightPlayer','playSound','standReaction','showPitchBanner','showBallTag',
    'addMoment','showOffsideFlag','showCancelledGoal','cameraPunch','recordHighlight','onGoalAnimation']) {
    global[name] = () => {};
}
global.ATTACK_NAMES = {};
vm.runInThisContext(read('js/ui/highlights.js'),{filename:'highlights.js'});
global.recordHighlight = () => {};
const poses = new Set();
let seed = 19342;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
state.settings = {simMode:'realistic',gameMode:'simulator',mode:'league',teamType:'world'};
state.teams = ['Интер Майами','Арсенал'].map((name,i) => new Team(i+1,name,'',85));
initSquads();
initPlayerStats();
const fixture = reversed => new MatchSimulation(new Match(1,...(reversed ? [...state.teams].reverse() : state.teams)));
const coords = p => ({x:p.x,y:p.y});
const dist = (a,b) => Math.hypot(a.x-b.x,(a.y-b.y)*.66);
let kicks = 0, longs = 0, maxStep = 0;
for (const reversed of [false,true]) {
    const sim = fixture(reversed);
    const side = reversed ? 'team2' : 'team1';
    const xi = sim.sides[side].onPitch;
    const messi = xi.find(p => p.name.includes('Месси'));
    assert.equal(messi.position,'FWD');
    sim.minute = 65;
    for (const shape of Object.keys(FORMATIONS)) {
        const before = xi.map(coords);
        sim.reshape(side,shape);
        assert.deepEqual(xi.map(coords),before);
        assert.equal(xi.filter(p => p.position === 'GK').length,1);
        assert.equal(new Set(xi.map(p => p.baseX + '/' + p.baseY)).size,11);
        assert.ok(['MID','FWD'].includes(messi.position),shape);
        if (shape === '5-3-2') assert.equal(messi.position,'FWD',shape);
        assert.ok(rel(side,messi.baseX) > 30,shape);
    }
    for (const ms of [100,500,1000]) {
        for (const y of [35,65]) {
            const game = fixture(reversed);
            game.minute = 22;
            const attack = otherSide(side);
            const striker = game.sides[attack].onPitch.find(p => p.position === 'FWD');
            const play = game.startPlay(attack,'attack',[striker]);
            play.end = {type:'off',at:{r:83,y},shooter:striker.number};
            game.ballOut(play,{r:100,y},attack,'удара мимо',striker);
            assert.equal(game.pendingRestart.type,'goal-kick');
            Object.assign(pitch,{kickoff:false,holder:null,path:[],ball:{x:striker.x,y:striker.y}});
            animateMinute(game,[],ms,2);
            while(pitch.path.length) stepBall(16);
            const at = coords(pitch.ball);
            assert.deepEqual(at,{x:abs(attack,100),y});
            const events = game.step();
            assert.equal(game.minute,22);
            const kick = game.play;
            assert.equal(kick.kind,'goal-kick');
            assert.equal(kick.side,side);
            assert.equal(game.nextPossession,side);
            const [keeper,receiver] = kick.chain.map(n => game.sides[side].onPitch.find(p=>p.number===n));
            assert.equal(keeper.position,'GK');
            assert.equal(game.passes[side][kick.chain.join('>')],1);
            assert.equal(kick.points[0].r,5);
            assert.equal(game.buildChain(side,3)[0],receiver);
            const plan = animateMinute(game,events,ms);
            assert.deepEqual(coords(pitch.ball),at);
            assert.ok(plan.total>0);
            let touches = 0;
            const all = [...game.sides.team1.onPitch,...game.sides.team2.onPitch];
            for (let frame=0;pitch.path.length;frame++) {
                assert.ok(frame < 600);
                const prev = all.map(coords), ball = coords(pitch.ball);
                stepBall(16);
                computeTargets();
                stepPlayers(.016);
                assert.ok(dist(pitch.ball,ball) < 10);
                all.forEach((p,i) => {
                    const d = dist(p,prev[i]);
                    assert.ok(d < 7,p.name+' '+d);
                    maxStep = Math.max(d,maxStep);
                });
                if (pitch.holder === keeper) {
                    assert.ok(dist(keeper,pitch.ball)<.1);
                    assert.equal(rel(side,pitch.ball.x),5);
                    touches++;
                }
            }
            assert.ok(touches>0);
            assert.equal(pitch.holder,receiver);
            assert.ok(dist(receiver,pitch.ball)<.1);
            kicks++;
            if (kick.restart.long) longs++;
        }
    }
}
assert.ok(longs && longs<kicks);
console.log('PASS Messi both directions, all shapes, goal kicks', {kicks,longs,maxStep});

let worst=0, jumps=0, longest=0, mins=0, duration=0;
const matches = 48;
for(let g=0;g<matches;g++){
    const game=fixture(g%2);
    const ms=[100,500,1000][g%3];
    Object.assign(pitch,{kickoff:false,holder:null,path:[],ball:{x:50,y:50}});
    while(!game.isOver){
        const previous=game.play;
        const minute=game.minute;
        const events=game.step();
        if (previous?.end?.type === 'off' || previous?.end?.outcome === 'off') {
            assert.equal(game.play.kind,'goal-kick');
            assert.equal(game.play.side,otherSide(previous.side));
            assert.equal(game.minute,minute);
        }
        for (const team of Object.values(game.sides)) {
            const star=team.onPitch.find(p=>p.name.includes('Месси'));
            if (star) assert.notEqual(star.position,'DEF');
        }
        const all=[...game.sides.team1.onPitch,...game.sides.team2.onPitch];
        const before=all.map(coords), start=coords(pitch.ball);
        const plan=animateMinute(game,events,ms,game.play?.end?2:1);
        assert.deepEqual(coords(pitch.ball),start);
        assert.ok(all.every((p,i)=>dist(p,before[i])<.01));
        if(!plan)continue;
        assert.ok(Number.isFinite(plan.total));
        duration+=plan.total/ms;mins++;
        for(let frame=0;pitch.path.length;frame++){
            assert.ok(frame < 1200);
            const prev=all.map(coords),ball=coords(pitch.ball);
            stepBall(16);
            computeTargets();
            stepPlayers(.016);
            const delta=dist(ball,pitch.ball);
            longest=Math.max(delta,longest);
            all.forEach((p,i)=>{
                const d=dist(p,prev[i]);
                if(d>7)jumps++;
                worst=Math.max(worst,d);
                assert.ok(Number.isFinite(d));
            });
        }
        const frames = pitch.recording;
        if (frames.length > 1 && frames.some(f => f.pose)) {
            const saved = packReplayFrames(frames);
            assert.ok(saved);
            const restored = unpackReplayFrames(JSON.parse(JSON.stringify(saved)));
            for (const [i,f] of restored.entries()) {
                assert.deepEqual(f.pose,frames[i].pose);
                if (f.pose) poses.add(f.pose[1]);
            }
        }
    }
}
for (const action of ['quick','shield','stepover','fakeShot','turn','bodyFeint','lowDrive','power','volley','chip','curl']) {
    assert.ok(poses.has(action),action);
}
console.log('PASS saved replay poses', [...poses]);
assert.equal(jumps,0);
assert.ok(longest < 14);
assert.ok(mins >= matches * 90);
assert.ok(duration < mins*4);
console.log('PASS three speeds, 16 ms frames', {matches,mins,worst,jumps,longest});

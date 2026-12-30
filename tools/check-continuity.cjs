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
vm.runInThisContext(read('js/ui/football-motion.js'),{filename:'football-motion.js'});
vm.runInThisContext(read('js/ui/pitch.js'),{filename:'pitch.js'});
for (const name of ['highlightPlayer','playSound','standReaction','showPitchBanner','showBallTag',
    'addMoment','showOffsideFlag','showCancelledGoal','cameraPunch','recordHighlight','onGoalAnimation']) {
    global[name] = () => {};
}
global.ATTACK_NAMES = {};
vm.runInThisContext(read('js/ui/highlights.js'),{filename:'highlights.js'});
vm.runInThisContext(read('js/ui/commentary.js'),{filename:'commentary.js'});
global.showSimEvent=()=>{};
global.later=fn=>fn();
let exits = 0;
global.addMatchEvent=(_m,_minute,type,text)=>{
    assert.ok(!text.includes('undefined'),text);
    if (!['throw-in','goal-kick','corner'].includes(type)) return;
    const {side,out} = pitch.sim.play;
    assert.equal(type,out.type);
    assert.ok(dist(pitch.ball,{x:abs(side,out.at.r),y:out.at.y}) < 1e-6);
    exits++;
};
global.recordHighlight = () => {};
const poses = new Set(), contacts = {drive:0,fall:0,chest:0};
let seed = 19342;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
state.settings = {simMode:'realistic',gameMode:'simulator',mode:'league',teamType:'world'};
state.teams = ['Интер Майами','Арсенал'].map((name,i) => new Team(i+1,name,'',85));
initSquads();
initPlayerStats();
const fixture = reversed => new MatchSimulation(new Match(1,...(reversed ? [...state.teams].reverse() : state.teams)));
const coords = p => ({x:p.x,y:p.y});
const dist = (a,b) => Math.hypot(a.x-b.x,(a.y-b.y)*.66);
// Независимо от дальности исходных позиций игроки не догоняют навес из центра поля.
for(const side of ['team1','team2'])for(const ms of [100,1000])for(const type of ['wall','cleared','off']){
    const g=fixture(false),attack=g.sides[side].onPitch,defence=g.sides[otherSide(side)].onPitch;
    const taker=attack.at(-1),runner=attack[1],back=defence[4];
    const location={r:75,y:41},at={r:type==='wall'?83:90,y:47};
    runner.x=abs(side,21);back.x=abs(side,30);
    Object.assign(pitch,{kickoff:false,holder:null,path:[],ball:{x:abs(side,75),y:41}});
    g.play={side,kind:'freekick',chain:[taker.number],restart:{mode:type==='wall'?'direct':'cross',taker:taker.number,location},
        end:{type,at,contact:{...at,height:8},blocker:back.number,shooter:type==='cleared'?null:type==='wall'?taker.number:runner.number}};
    if(type!=='wall')g.play.aerial={runner:runner.number,back:back.number,sign:1};
    animateMinute(g,[],ms);
    const flight=pitch.path[2];
    let count=0,start;
    while(pitch.path.length){
        stepBall(8);
        if(pitch.path[0]!==flight)continue;
        if(!start)start=[taker,runner,back].map(coords);
        assert.ok(dist(taker,start[0])<.01,'taker follows kick');
        assert.ok(dist(runner,start[1])<2.1&&dist(back,start[2])<2.1,'cross carries player');
        count++;
    }
    assert.ok(count>1);
}
console.log('PASS stationary kicker, detached flight and short receiving runs in both directions');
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
            animateMinute(game,[],ms);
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

// Мяч уже у форварда перед воротами. Первая точка следующего
// эпизода должна оставаться у него, даже на максимальной скорости.
const close = {shots:0,tackles:0,passes:0};
// К выходам по центру добавляем острый угол с открытым партнёром.
for (const side of ['team1','team2']) for (let i=0;i<48;i++) {
    const game=fixture(false), ms=[100,500,1000][i%3];
    const player=game.sides[side].onPitch.find(p=>p.position==='FWD');
    const at={r:87,y:i<36?45+i%11:67};
    const defense=game.sides[otherSide(side)];
    defense.coach.base.line=defense.line=['high','low','mid'][i%3];
    if(i%3===1) defense.onPitch.find(p=>p.position==='DEF').baseY=at.y;
    game.minute=20;
    game.nextPossession=side;
    game.lastPlay=game.startPlay(side,'keep',[player],at);
    Object.assign(player,{x:abs(side,at.r),y:at.y});
    Object.assign(pitch,{kickoff:false,holder:player,path:[],ball:coords(player)});
    const events=game.step();
    assert.equal(game.play.chain[0],player.number);
    const {choice,end}=game.play;
    assert.notEqual(game.play.out?.type,'throw-in');
    if(choice?.action==='pass'){
        if(i<36)assert.equal(defense.line,'low','no layoff when clean through');
        assert.deepEqual(choice.at,at);
        assert.notEqual(choice.receiver,player.number);
        if(!end.intercepted){
            assert.equal(end.shooter,choice.receiver);
            assert.equal(game.shotLog.at(-1).creator,player.number);
            assert.deepEqual(end.at,choice.to);
        }
        close.passes++;
    }else{
        assert.deepEqual(game.play.chain,[player.number]);
        assert.deepEqual(end.at,at);
        if(end.type==='tackle') close.tackles++;
        else {assert.equal(end.shooter,player.number);close.shots++;}
    }
    animateMinute(game,events,ms);
    assert.ok(dist(pitch.path[0],player)<.001);
    while(pitch.path.length)stepBall(16);
}
assert.ok(close.shots && close.tackles && close.passes);
console.log('PASS attack continues from last touch',close);
for(const side of ['team1','team2']) for(const outcome of ['save','post','off','goal']){
    const game=fixture(false), taker=game.sides[side].onPitch[5];
    const play=game.startPlay(side,'penalty',[taker],{r:89.5,y:50});
    play.end={type:outcome==='goal'?'penalty-goal':'penalty-miss',outcome,taker:taker.number};
    if(outcome==='off') play.out={type:'goal-kick',at:{r:100,y:35}};
    Object.assign(pitch,{livePenalty:true,path:[],holder:null,ball:{x:50,y:50}});
    const plan=animateMinute(game,[],500);
    let kicks=0,outs=0;
    plan.cues.penalty=()=>{kicks++;};
    plan.cues.out=()=>{outs++;};
    while (pitch.path.length) stepBall(16);
    assert.equal(kicks,1);
    assert.equal(outs,0);
    playPenaltyFlight(game,'left',plan.cues);
    while(pitch.path.length)stepBall(16);
    assert.equal(outs,outcome==='off'?1:0);
    if (outcome==='save') assert.equal(pitch.holder.position,'GK');
    assert.ok(rel(side,pitch.ball.x)>=97);
    pitch.livePenalty=false;
}
console.log('PASS live penalty transitions on both sides');

let worst=0, jumps=0, longest=0, mins=0, duration=0;
const matches = 80;
const restarts = {},duels = {};
const flow={links:0,outlets:0,turnovers:0,sweeps:0,layoffs:0,twoVsOne:0,threeVsTwo:0};
for(let g=0;g<matches;g++){
    const game=fixture(g%2);
    resetCommentary(game);
    const ms=[100,500,1000][g%3];
    Object.assign(pitch,{kickoff:false,holder:null,path:[],ball:{x:50,y:50}});
    while(!game.isOver){
        const previous=game.play;
        const minute=game.minute;
        const events=game.step();
        if(previous?.out){
            const out=previous.out,play=game.play;
            assert.equal(play.kind,out.type);
            assert.equal(play.side,otherSide(out.lastSide));
            assert.equal(game.minute,minute);
            restarts[out.type]=(restarts[out.type]||0)+1;
            if(play.kind==='throw-in'){
                const [a,b]=play.points;
                assert.ok(Math.abs(abs(play.side,a.r)-pitch.ball.x)<1e-6);
                assert.equal(a.y,pitch.ball.y);
                assert.ok(Math.hypot(a.r-b.r,(a.y-b.y)*.66)<15);
                assert.notEqual(play.chain[0],play.chain[1]);
            }
        }
        if(previous?.end?.type==='offside' || previous?.end?.cancelled){
            assert.equal(game.play.kind,'freekick');
            assert.equal(game.play.side,otherSide(previous.side));
            const at=previous.end.at;
            assert.deepEqual(game.play.restart.location,{r:100-at.r,y:at.y});
            assert.equal(game.minute,minute);
        }
        if(previous?.end?.type==='foul'){
            const at=previous.end.reviewedAt || previous.end.at;
            assert.equal(game.play.kind,inPenaltyArea(at)?'penalty':'freekick');
            assert.equal(game.play.side,previous.side);
            assert.deepEqual(game.play.restart.location,at);
            assert.equal(game.minute,minute);
        }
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
        const plan=animateMinute(game,events,ms);
        assert.deepEqual(coords(pitch.ball),start);
        assert.ok(all.every((p,i)=>dist(p,before[i])<.01));
        if(!plan)continue;
        const {side,out,duel,end,link,distribution,turnover,move}=game.play;
        let completed=0;
        plan.cues.complete=()=>completed++;
        if(game.play.overload){
            const {runs,backs,at}=game.play.overload;
            const drive=pitch.path.find(w=>w.carry && dist(w,{x:abs(side,at.r),y:at.y})<.01);
            assert.ok(drive);
            const arrive=drive.onArrive;
            drive.onArrive=()=>{
                arrive();
                for(const [squad,targets] of [[side,runs],[otherSide(side),backs]]){
                    for(const q of targets){
                        const p=game.sides[squad].onPitch.find(p=>p.number===q.n);
                        assert.ok(p && dist(p,{x:abs(side,q.r),y:q.y})<.01);
                    }
                }
                flow[runs.length===1?'twoVsOne':'threeVsTwo']++;
            };
        }
        if(link){
            flow.links++;
            assert.equal(pitch.holder?.number,link[0].n);
            assert.equal(pitch.holder?.side,side);
            assert.ok(dist(start,{x:abs(side,link[0].r),y:link[0].y})<.01,
                JSON.stringify({start,link,kind:previous.kind,end:previous.end?.type}));
        }
        if(move?.layoff) flow.layoffs++;
        if(end?.type==='sweep'){
            flow.sweeps++;
            assert.equal(end.hands,inPenaltyArea(end.at));
            assert.ok(move.race.arrival<=move.race.time);
            assert.ok(!game.play.chain.includes(move.runner));
            assert.ok(!events.some(e=>['goal','shot','shot-off'].includes(e.type)));
        }
        const beforeExit=exits;
        commentMinute(game.match,game,events,plan,ms,1);
        assert.equal(exits,beforeExit);
        if (duel) {
            duels[duel.action]=(duels[duel.action]||0)+1;
            assert.equal(duel.action==='intercept',!!end.intercepted);
            assert.ok(plan.duelAt>0);
            if(out) assert.ok(plan.outAt>plan.duelAt);
        }
        if (out?.type==='throw-in') {
            assert.ok(out.at.y===0 || out.at.y===100);
            assert.ok(Math.abs((end.contact || end.at).y-out.at.y)<=27);
        }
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
        assert.equal(completed,1);
        if(distribution || turnover){
            const point=distribution?.to || {r:100-turnover.r,y:turnover.y,n:turnover.n};
            const opp=otherSide(side);
            if(distribution) flow.outlets++;
            else flow.turnovers++;
            assert.equal(pitch.possession,opp);
            assert.equal(pitch.holder?.number,point.n);
            assert.equal(pitch.holder?.side,opp);
            assert.ok(dist(pitch.ball,{x:abs(opp,point.r),y:point.y})<.01);
            assert.deepEqual(game.possessionStart(opp),point);
        }
        if(out) {
            assert.equal(exits,beforeExit+1);
            assert.equal(pitch.holder,null);
        }
        if(game.play.kind==='throw-in'){
            assert.equal(pitch.holder.number,game.play.restart.receiver);
            assert.equal(pitch.holder.side,side);
            assert.ok(dist(pitch.holder,pitch.ball)<.1);
        }
        if(duel && !out && !game.play.press && end.type==='tackle'){
            assert.equal(pitch.holder.number,end.defender);
            assert.equal(pitch.holder.side,otherSide(side));
            assert.ok(dist(pitch.ball,{x:abs(side,duel.exit.r),y:duel.exit.y})<.001);
        }
        const frames = pitch.recording;
        if (frames.length > 1 && frames.some(f => f.pose || f.contact)) {
            const saved = packReplayFrames(frames);
            assert.ok(saved);
            const restored = unpackReplayFrames(JSON.parse(JSON.stringify(saved)));
            for (const [i,f] of restored.entries()) {
                assert.deepEqual(f.pose,frames[i].pose);
                assert.deepEqual(f.rivalPose,frames[i].rivalPose);
                if (f.pose) poses.add(f.pose[1]);
                assert.deepEqual(f.contact,frames[i].contact);
                assert.deepEqual(f.contest,frames[i].contest);
                if(f.contest){
                    const [back,runner,action]=f.contest;
                    const {moves}=FootballMotion.replay({clip:{frames:restored,side},sample:{from:f,progress:0}});
                    assert.equal(moves.get(f.players[back].id)?.duel?.action,action);
                    if(runner>=0)assert.equal(moves.get(f.players[runner].id)?.duel?.defender,false);
                }
                if(f.contact&&i<restored.length-1){
                    const [index,kind]=f.contact;
                    contacts[kind]++;
                    const run={clip:{frames:restored,side},sample:{from:f,to:restored[i+1],progress:kind==='fall'?.6:0}};
                    const first=FootballMotion.replay(run).moves.get(f.players[index].id);
                    assert.ok(first?.[kind==='chest'?'air':kind],kind);
                    if(kind==='chest')assert.equal(f.ball.height,10);
                    if(kind==='fall')assert.ok(duel?.stumble);
                    run.sample.progress=.95;
                    FootballMotion.replay(run);
                    run.sample.progress=kind==='fall'?.6:0;
                    assert.deepEqual(FootballMotion.replay(run).moves.get(f.players[index].id),first);
                }
            }
        }
    }
}
for (const kind of ['goal-kick','throw-in','corner']) assert.ok(restarts[kind],kind);
assert.ok(Object.values(flow).every(n=>n>0));
console.log('PASS possession links, goalkeeper exits and counters',flow);
for (const action of ['tackle','poke','shoulder','intercept']) assert.ok(duels[action],action);
console.log('PASS correct restart, timing and contact', {restarts,duels,exits});
for (const action of ['quick','shield','stepover','fakeShot','turn','bodyFeint','lowDrive','power','volley','chip','curl']) {
    assert.ok(poses.has(action),action);
}
console.log('PASS saved replay poses', [...poses]);
console.log('Recorded touches',contacts);
assert.ok(Object.values(contacts).every(n=>n>0));
assert.equal(jumps,0);
assert.ok(longest < 14);
assert.ok(mins >= matches * 90);
assert.ok(duration < mins*4);
console.log('PASS three speeds, 16 ms frames', {matches,mins,worst,jumps,longest});

// Действующий цикл трансляции с разным количеством кадров на один шаг.
function playLive(fps,ms,change=false) {
    state.teams = ['Интер Майами','Арсенал'].map((name,i) => new Team(i+1,name,'',85));
    initSquads();
    initPlayerStats();
    seed=91357;
    const sim=fixture(false);
    Object.assign(pitch,{sim,requestedMs:ms,msPerMinute:ms,livePenalty:false,transition:null,restart:null});
    const kickoff=side=>{
        const previousRate=pitch.clockSim===sim ? pitch.rate : 0;
        const {receiver}=pitchKickoff(true,side);
        assert.equal(pitch.rate,previousRate);
        pitch.kickoff=false;
        pitch.holder=receiver.p;
        placeBall(receiver.x,receiver.y);
    };
    kickoff(sim.firstKick);
    let frames=0,continuations=0,reads=0,changed=0,redirected=0,pickups=0;
    const trace=[];
    const scan=sim.readField.bind(sim);
    sim.readField=(...args)=>{reads++;scan(...args);};
    function decide(){
        if(sim.isOver)return;
        if(sim.periodKick) kickoff(sim.periodKick);
        const next=sim.pendingTouch,minute=sim.minute;
        const shot=sim.pendingShot,spill=sim.pendingSpill,attempts=sim.shotLog.length;
        const passes=shot && JSON.stringify(sim.passes[shot.side]);
        sim.readField(pitch.ball,pitch.possession,pitch.holder,pitch.ticks);
        const events=sim.step();
        const play=sim.play;
        if (sim.pendingShot) {
            assert.equal(sim.shotLog.length,attempts);
            assert.equal(play.end,null);
        }
        if (shot) {
            assert.equal(sim.minute,minute);
            assert.equal(sim.shotLog.length,attempts+1);
            assert.equal(JSON.stringify(sim.passes[shot.side]),passes);
            assert.equal(pitch.holder,shot.chain.at(-1));
            assert.equal(play.end.shooter,pitch.holder.number);
            assert.ok(dist(pitch.ball,{x:abs(play.side,shot.at.r),y:shot.at.y})<.2);
            const f=play.end.flight;
            assert.equal(f.originalAim,shot.approach.windup.aim);
            if (f.adjusted) {changed++;assert.equal(f.aim,100-f.originalAim);}
        }
        if (spill) {
            assert.equal(sim.minute,minute);
            assert.equal(sim.shotLog.length,attempts);
            assert.equal(play.origin,spill.origin);
            assert.equal(play.loose.contact,spill.origin.end.contact);
            assert.ok(sim.sides[play.loose.side].onPitch.some(p=>p.number===play.loose.player));
            pickups++;
        }
        if (next?.closedBy!=null) {
            const leg=play.build?.[0];
            assert.ok(play.escape || leg?.cancelled);
            assert.notEqual(leg?.to.n,next.intent.n);
            redirected++;
        }
        if(next) {
            assert.equal(sim.minute,minute);
            assert.equal(play.side,next.side);
            // Повторное решение после каждого приёма в серии до четырёх пасов.
            assert.ok(next.depth>=1 && next.depth<=3);
            if(sim.pendingTouch){
                assert.ok(play.build && !play.end && !play.turnover);
                assert.equal(sim.pendingTouch.depth,next.depth+1);
                assert.equal(sim.pendingTouch.trail.at(-1),play.chain.at(-1));
                assert.equal(sim.pendingTouch.trail.at(-2),play.chain.at(-2));
                assert.equal(sim.pendingTouch.side,next.side);
                assert.ok(sim.pendingTouch.intent);
            }
            continuations++;
        }
        assert.ok(!play.build || play.build.length===1);
        trace.push([sim.minute,play.side,play.chain,play.end?.type,play.end?.flight?.aim,play.loose?.side,
            play.loose?.player,play.build?.[0]?.cancelled?.receiver]);
        const plan=animateMinute(sim,events,ms);
        assert.ok(plan?.total>0);
    }
    while(!sim.isOver || pitch.path.length){
        if(change && frames%180===0) pitch.requestedMs=ms=ms===100?800:100;
        const oldRate=pitch.rate;
        advanceLivePitch(1/fps,decide);
        if(oldRate && pitch.rate && change && !sim.periodKick){
            // Одна и та же смена темпа занимает вдвое меньше кадров при 30 Гц.
            const frameLimit=Math.abs(1000/ms-oldRate)*(1-Math.exp(-1/(fps*.21)));
            assert.ok(Math.abs(oldRate-pitch.rate)<=frameLimit+1e-8);
        }
        assert.ok(Number.isFinite(pitch.ball.x+pitch.ball.y));
        assert.ok(++frames<fps*1200);
    }
    if(sim.format.rolling){
        assert.equal(sim.minute,sim.format.half*2);
        assert.equal(sim.stats.offsides.team1+sim.stats.offsides.team2,0);
        console.log('PASS live small sided',sim.format.size,{steps:trace.length,frames});
        return {trace,seconds:frames/fps};
    }
    assert.ok(continuations>5 && reads>trace.length*3);
    assert.equal(sim.possessionTicks.team1+sim.possessionTicks.team2,sim.minute+
        sim.events.filter(e=>e.type==='stoppage').reduce((n,e)=>n+e.added,0));
    assert.ok(changed && redirected && pickups);
    console.log('PASS live clock',{fps,ms,frames,reads,continuations,changed,redirected,pickups,steps:trace.length});
    return {trace,seconds:frames/fps};
}
// Скорость реакции учитывается в шагах поля, а не в кадрах монитора.
{
    const sim=fixture(false), team=sim.sides.team1.onPitch;
    const p=team.find(q=>q.position==='MID');
    const ball={x:50,y:45};
    sim.readField(ball,'team1',null,0);
    const before=sim.fieldRead.players.get(p).sense;
    sim.readField({x:10,y:15},'team1',null,before.next-1);
    assert.equal(sim.fieldRead.players.get(p).sense,before);
    sim.readField({x:10,y:15},'team1',null,before.next);
    assert.notEqual(sim.fieldRead.players.get(p).sense,before);
    sim.readField(ball,'team1',p,before.next+1);
    assert.equal(sim.fieldRead.holder,p);
    assert.ok(sim.fieldRead.players.get(p).sense.next>before.next+1);
}
// Партнёр предлагает пас за пределами перекрытого защитником коридора.
for(const side of ['team1','team2']){
    const sim=fixture(false),sign=side==='team1'?1:-1;
    const ball={x:50,y:50};
    const runner={position:'MID',baseY:50,x:50+sign*13,y:50};
    const marker={x:50+sign*9,y:50};
    const offer=sim.supportRun(runner,ball,sign,[runner,ball],[marker],{focus:.9});
    assert.ok(offer.lane>2.2&&Math.abs(offer.y-50)>5,'blocked support lane');
    const blocked={...offer};
    const next=sim.supportRun(runner,ball,sign,[runner,ball,blocked],[marker],{focus:.9},offer);
    assert.ok(Math.abs(next.y-blocked.y)>5,'two runners in same space');
}
// Тот же коридор сначала свободен, затем его закрывает защитник.
for (const side of ['team1','team2']) {
    const sim=fixture(false), opp=otherSide(side);
    const [holder,receiver]=sim.sides[side].onPitch.filter(p=>p.position==='MID');
    const back=sim.sides[opp].onPitch.find(p=>p.position==='DEF');
    const keeper=sim.goalkeeper(opp);
    const from={n:holder.number,r:50,y:50};
    const plan={intent:{n:receiver.number,r:70,y:50,pace:15}};
    for (const p of sim.sides[opp].onPitch) Object.assign(p,{x:abs(side,85),y:10});
    Object.assign(holder,{x:50,y:50});
    sim.readField(holder,side,holder);
    assert.ok(!sim.recheckLane(side,from,plan));
    Object.assign(back,{x:abs(side,60),y:50});
    sim.readField(holder,side,holder);
    assert.ok(sim.recheckLane(side,from,plan));
    assert.equal(plan.closedBy,back.number);
    const fallback=sim.outlet(side,from,[holder,receiver],null,false,plan);
    assert.ok(fallback.carry && !fallback.to);
    const at={r:85,y:50};
    Object.assign(keeper,{x:abs(side,98),y:53.5});
    assert.equal(readGoal(holder,keeper,at,new Map(),54,fieldSense(holder)).aim,46);
    keeper.y=46.5;
    assert.equal(readGoal(holder,keeper,at,new Map(),54,fieldSense(holder)).aim,54);
}
const baseline=playLive(60,500);
for(const [fps,speed] of [[10,1],[15,1.25],[30,2],[120,2],[60,10]]){
    const sample=playLive(fps,1000/speed);
    assert.deepEqual(sample.trace,baseline.trace);
    assert.ok(Math.abs(sample.seconds*speed-baseline.seconds*2)<=speed/fps+2/60,'match duration');
}
assert.deepEqual(playLive(60,800,true).trace,baseline.trace);
for(const formatSize of [8,7,5]){
    state.settings={...state.settings,quickMatch:true,formatSize,mode:'friendly'};
    assert.deepEqual(playLive(30,500,true).trace,playLive(60,200).trace);
}

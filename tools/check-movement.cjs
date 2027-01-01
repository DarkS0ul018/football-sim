// node tools/check-movement.cjs — фиксированные матчи, без отрисовки и сети.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){}},$:()=>null,
    document:{getElementById:()=>null,querySelectorAll:()=>[]},window:{innerWidth:1000},location:{protocol:'http:'}});
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))vm.runInThisContext(read(file),{filename:file});
for(const f of ['football-motion','pitch','highlights','commentary'])vm.runInThisContext(read('js/ui/'+f+'.js'),{filename:f});
for(const name of ['highlightPlayer','playSound','standReaction','showPitchBanner','showBallTag','addMoment',
    'showOffsideFlag','showCancelledGoal','cameraPunch','recordHighlight','onGoalAnimation','showSimEvent','addMatchEvent'])global[name]=()=>{};
global.ATTACK_NAMES={};
global.later=fn=>fn();
let seed=91357;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;

const near=(x,y)=>assert(Math.abs(x-y)<1e-6,x+' != '+y);
function fixture(formatSize){
    state.settings={simMode:'realistic',gameMode:'simulator',mode:'friendly',teamType:'world',quickMatch:true,formatSize};
    state.teams=['Интер Майами','Арсенал'].map((name,i)=>new Team(i+1,name,'',85));
    initSquads();initPlayerStats();
    const sim=new MatchSimulation(new Match(1,...state.teams));
    Object.assign(pitch,{sim,requestedMs:1000,msPerMinute:1000,transition:null,restart:null});
    pitchKickoff(true,sim.firstKick);
    return sim;
}

let cases=0;
for(const size of [5,7,8,11])for(const side of ['team1','team2'])for(const y of [0,100])
for(const ends of [1,-1])for(const mode of ['normal','show','fast'])for(const short of [true,false]){
    const sim=fixture(size),fmt=sim.format,opp=otherSide(side);
    global.prefs={spMode:mode};
    const restart={side,type:'corner',location:{r:100,y}};
    const taker=sim.setPieceTaker(side,'corner');
    if(short)assert.ok(sim.restartCombination(restart,taker));
    else sim.crossRestart(restart,taker);
    const ball={x:abs(side,100),y:y===0?37:63};
    Object.assign(pitch,{ends,kickoff:false,holder:null,path:[],ball});
    if(ends<0)sim.fieldRead={side,players:new Map()};
    animateMinute(sim,sim.newEvents,mode==='fast'?100:1000);
    const [set,wait,flight]=pitch.path;
    const mark=cornerSpot(fmt,y),flag={x:abs(side,mark.r),y:mark.y};
    const dist=(a,b)=>Math.hypot((a.x-b.x)*fmt.len/100,(a.y-b.y)*fmt.wid/100);
    assert.ok(dist(flag,{x:abs(side,100),y})<fmt.cornerRadius);
    let touches=0,steps=0,foot;
    while(pitch.path.length){
        stepBall(12);
        assert.ok(++steps<3300);
        if(pitch.path[0]===wait)assert.ok(dist(pitch.ball,flag)<.0001);
        if(pitch.path[0]!==flight||!flight.t)continue;
        near(flight.fromX,flag.x);near(flight.fromY,flag.y);
        if(!foot)foot={x:taker.x,y:taker.y};
        assert.ok(dist(foot,flag)<.92&&dist(foot,taker)<.001);
        assert.equal(pitch.holder,null);
        touches++;
    }
    assert.ok(touches>0);
    const replay=unpackReplayFrames(JSON.parse(JSON.stringify(packReplayFrames(pitch.recording))));
    const kick=frame=>[frame.pose,frame.rivalPose,frame.extraPose].find(p=>p?.[1]==='pass');
    const delivery=replay.find(frame=>kick(frame)&&dist(frame.ball,flag)<.002);
    assert.ok(delivery,'missing corner release in archive');
    const passer=delivery.players[kick(delivery)[0]];
    assert.equal(passer.n,taker.number);
    assert.ok(dist(passer,flag)<1.02);
    cases++;
}
console.log('PASS corners',cases,'size, side, ends, tempo, short and long, stationary ball and detached kicker');

for(const side of ['team1','team2']){
    const sim=fixture(11),ball={x:abs(side,48),y:50},opp=otherSide(side);
    const carrier=sim.sides[side].onPitch.at(-1),mates=sim.sides[side].onPitch;
    const backs=sim.sides[opp].onPitch.filter(p=>p.position!=='GK');
    for(const p of mates)Object.assign(p,{x:abs(side,28),y:p.baseY});
    for(const p of backs)Object.assign(p,{x:abs(side,80),y:p.baseY});
    Object.assign(carrier,ball);
    sim.readField(ball,side,carrier);
    const start={r:48,y:50,n:carrier.number};
    const run=sim.advanceInSpace(side,start,carrier);
    assert.ok(run?.to.r>=52);
    sim.attackingSide=side;
    sim.decidePossession(null,0,.5);
    assert.ok(sim.play.escape.clear&&sim.play.chain[0]===carrier.number);
    Object.assign(backs[0],{x:abs(side,46),y:50});
    Object.assign(backs[1],{x:abs(side,52),y:50});
    Object.assign(backs[2],{x:abs(side,56),y:54});
    sim.readField(ball,side,carrier);
    assert.equal(sim.advanceInSpace(side,start,carrier),null);
    const q=sim.fieldRead;
    assert.equal(q.press,backs[1]);
    assert.ok(q.cover&&q.press!==q.cover);
    assert.ok(q.players.get(q.cover).screen);
    assert.ok(!q.players.get(q.press).mark);
}
console.log('PASS carry into space, blocked route, defensive handover and cover in both directions');
for(const count of [1,2,6,24])for(const pressure of [0,.5,1]){
    const drive={count,pressure,control:.75};
    let prev=-1;
    for(let i=0;i<=2000;i++){
        const t=i/2000,x=t+FootballMotion.push(drive,t);
        assert.ok(x>prev&&x<=1);
        prev=x;
    }
    near(prev,1);
}
console.log('PASS ball accelerates after contact without reversal or overshoot');

for(let technique=1;technique<=5;technique++)for(const pressure of [0,.82])for(const left of [true,false]){
    const drive={count:6,left,control:.7,pressure,technique,arc:pressure?1.12:0};
    const p={id:'1-3',s:'team1',n:3,gk:false,x:22,y:50,nm:'Игрок'};
    const frames=[{players:[p],ball:{x:22,y:50},contact:[0,'drive',left?-1:1,6,.7,pressure,technique,drive.arc,1]},
        {players:[{...p,x:39}],ball:{x:39,y:50}}];
    const [a,b]=unpackReplayFrames(JSON.parse(JSON.stringify(packReplayFrames(frames))));
    assert.deepEqual(a.contact,frames[0].contact);
    let last=0;
    for(let i=0;i<=900;i++){
        const e=i/900,s=FootballMotion.carrySample(a,b,e);
        assert.ok(s.x>last&&s.x<=39.00001);
        last=s.x;
        near(s.x,22+17*(e+FootballMotion.push(drive,e)));
        near(s.y,50+(4*e*(1-e)*drive.arc+FootballMotion.lateral(drive,e))/.66);
        if(pressure)assert.equal(FootballMotion.driving(drive,e,0).left,left);
    }
    const before=FootballMotion.carrySample(a,b,.39);
    FootballMotion.carrySample(a,b,.75);
    assert.deepEqual(FootballMotion.carrySample(a,b,.39),before);
    a.contact[6]=0;
    assert.equal(FootballMotion.carrySample(a,b,.39),null);
}
console.log('PASS 5 dribbling techniques, both feet, shielding, replay path and legacy data');

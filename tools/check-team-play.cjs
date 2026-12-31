// node tools/check-team-play.cjs — фиксированные матчи, без отрисовки и сети.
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

for(const size of [5,7,8,11])for(const side of ['team1','team2']){
    const sim=fixture(size), other=otherSide(side);
    const team=sim.sides[side].onPitch,foes=sim.sides[other].onPitch;
    const runner=team.find(p=>p.position==='FWD'),passer=team.find(p=>p.position==='MID');
    const keeper=sim.goalkeeper(other), backs=foes.filter(p=>p.position!=='GK');
    const at={r:86,y:49},box={r:93,y:50};
    const free=new Map([[keeper,{r:93,y:49}],[backs[0],{r:80,y:55}]]);
    assert.ok(sim.cleanBreak(at,free));
    const option={player:passer,to:{r:82,y:56}};
    assert.equal(sim.finishChoice(runner,at,free,[option],true).action,'shoot');
    free.set(backs[1],{r:88,y:50});
    assert.ok(!sim.cleanBreak(at,free));

    // Вратарь вышел за пределы штрафной, один полевой остался у ворот.
    const all=[...foes,...team],point=(p,r)=>Object.assign(p,{x:abs(side,r),y:50});
    for(const p of foes)point(p,55);
    point(keeper,64);point(backs[0],96);point(backs[1],73);
    const read=(r,b)=>{
        point(passer,b);point(runner,r);
        sim.fieldRead={side,x:passer.x,y:50,holder:passer,players:new Map(all.map(p=>[p,{}]))};
        const run=sim.readRun(side,passer,runner,{r:b,y:50},box,false);
        assert.ok(run.live);near(run.line,73);near(run.r,r);
        return run.offside;
    };
    assert.equal(read(73,61),false);
    assert.equal(read(74,61),size===11);
    assert.equal(read(80,80),false);
    assert.equal(read(79,80),false);
    assert.equal(sim.beyondLine(50,30,44),false);
    assert.equal(sim.beyondLine(49,39,41),false);
    point(backs[1],96);
    assert.equal(sim.secondLast([{r:96},{r:96},{r:80}]),96);
    const cover=sim.keeperCover(side,{at:{r:82,y:46}});
    assert.ok(cover.length&&cover[0].role==='goal');
    assert.equal(new Set(cover.map(p=>p.n)).size,cover.length);
    assert.ok(!cover.some(q=>q.n===keeper.number));
}
for(const side of ['team1','team2']){
    const sim=fixture(11),other=otherSide(side);
    const runner=sim.sides[side].onPitch.find(p=>p.position==='FWD');
    const keeper=sim.goalkeeper(other);
    sim.periodKick=null;
    for(const p of sim.sides[other].onPitch)Object.assign(p,{x:abs(side,p===keeper?94:60),y:50});
    let at={r:71,y:52};
    sim.lastPlay=sim.startPlay(side,'keep',[runner],at);
    for(let i=0;i<2;i++){
        Object.assign(runner,{x:abs(side,at.r),y:at.y});
        sim.nextPossession=side;
        sim.readField({x:runner.x,y:runner.y},side,runner,i+1);
        sim.step();
        assert.deepEqual(sim.play.chain,[runner.number]);
        if(!i){
            assert.ok(sim.play.escape.clear);
            at=sim.play.escape.to;
            assert.ok(at.r>=79);
        }else assert.equal(sim.play.choice.action,'shoot');
    }
}
console.log('PASS isolated finish, offside at contact, level, half, keeper out, two covers, both directions');

for(const size of [5,11])for(const side of ['team1','team2'])for(const type of ['corner','freekick']){
    const sim=fixture(size),taker=sim.setPieceTaker(side,type==='corner'?'corner':'delivery');
    const restart={side,type,location:type==='corner'?{r:100,y:0}:{r:79,y:68}};
    assert.equal(sim.restartCombination({...restart,noWall:true},taker),false);
    assert.ok(sim.restartCombination(restart,taker));
    const {play}=sim;
    assert.equal(new Set(play.chain).size,3);
    assert.ok(play.restart.start.r<=play.points[1].r);
    const who=play.chain[2];
    Object.assign(pitch,{kickoff:false,holder:null,path:[],ball:{x:abs(side,restart.location.r),y:restart.location.y}});
    animateMinute(sim,sim.newEvents,500);
    let steps=0;
    while(pitch.path.length){stepBall(16);assert.ok(++steps<2000);}
    assert.equal(pitch.holder?.number,who);
    near(pitch.ball.x,abs(side,play.points[2].r));near(pitch.ball.y,play.points[2].y);
    sim.lastPlay=play;
    assert.equal(sim.possessionStart(side).n,who);
    assert.equal(sim.shotCreator(side,'open',{chain:[who]},pitch.holder,sim.sides[side].onPitch.find(p=>p.number===play.chain[1]))?.number,play.chain[1]);
}
console.log('PASS live restart combinations, final pass credit, reception and continuation');

for(const side of ['team1','team2']){
    const sim=fixture(5),other=otherSide(side),victim=sim.sides[side].onPitch[2];
    const keeper=sim.goalkeeper(other);
    for(let n=1;n<=8;n++){
        const at={r:n===7?80:n===8?91:65,y:50};
        sim.startPlay(side,'keep',[victim],at);
        assert.ok(sim.foul(side,victim,at));
        const kick=sim.pendingRestart;
        sim.pendingRestart=null;
        assert.equal(sim.halfFouls[other],n);
        assert.equal(sim.halfFouls[side],0);
        if(n===8){assert.equal(kick.type,'penalty');continue;}
        assert.equal(kick.noWall,n>=6);
        if(n<6)continue;
        assert.equal(kick.location.r,n===7?80:75);
        sim.freeKick(kick);
        const {play}=sim;
        assert.equal(play.restart.mode,'direct');assert.notEqual(play.end.type,'wall');
        assert.ok((play.end.flight.setR-kick.location.r)*.4>=5-1e-6);
        const team=sim.sides[side].onPitch,foes=sim.sides[other].onPitch;
        pitch.overrides=new Map();
        stageFreeKick(side,team,foes,{...kick.location,taker:play.restart.taker,noWall:true,direct:true});
        for(const p of [...team,...foes]){
            if(p===keeper||p.position==='GK'||(p.side===side&&p.number===play.restart.taker))continue;
            const pt=pitch.overrides.get(p),r=abs(side,pt.x);
            assert.ok((kick.location.r-r)*.4>=5);
        }
    }
    sim.minute=sim.format.half;sim.subMinute=2;sim.finishMinute();
    assert.deepEqual(sim.halfFouls,{team1:0,team2:0});
}
console.log('PASS fifth, sixth and subsequent accumulated fouls, area, distances and half-time');

const runs={diagonal:0,exchange:0,decoy:0};
for(let i=0;i<24;i++){
    const sim=fixture(11);
    while(!sim.isOver){
        sim.step();
        for(const leg of sim.play?.build||[]){
            if(!leg.runs)continue;
            const {type,run,follow}=leg.runs;
            runs[type]++;
            if(run){
                assert.ok(run.n!==leg.from.n&&run.n!==leg.to.n);
                assert.ok(run.r>=0&&run.r<=100&&run.y>=0&&run.y<=100);
            }
            if(follow)assert.ok(follow.n!==leg.marker?.n&&follow.n!==leg.cover?.n);
        }
    }
}
assert.ok(Object.values(runs).every(n=>n>0),JSON.stringify(runs));
console.log('PASS coordinated movement in 24 matches',runs);

for(const side of ['team1','team2']){
    const sim=fixture(11),other=otherSide(side);
    const team=sim.sides[side].onPitch,foes=sim.sides[other].onPitch;
    const [wing,mid,runner]=team.filter(p=>p.position!=='GK');
    const [stopper,back]=foes.filter(p=>p.position==='DEF');
    const move=(p,r,y)=>Object.assign(p,{x:abs(side,r),y,vx:0,vy:0});
    team.forEach(p=>move(p,35,50));
    foes.forEach(p=>move(p,60,55));
    move(sim.goalkeeper(other),97,50);
    move(stopper,84,17);move(back,91,57);
    move(wing,82,17);move(runner,89,55);
    sim.readField(wing,side,wing);
    const read=sim.fieldRead;
    assert.equal(read.farPost,back);
    assert.equal(read.players.get(back).mark,runner);
    assert.notEqual(read.press,back);
    near(read.limit,90.4);
    move(wing,44,32);move(mid,54,50);move(runner,70,50);
    sim.readField(wing,side,wing);
    assert.equal(sim.fieldRead.farPost,undefined);
    const lane=q=>sim.nextLane(side,{n:wing.number},{n:mid.number,r:side==='team1'?mid.x:100-mid.x,y:50},team,new Map([[stopper,q]]),1);
    assert.equal(lane({r:62,y:60}).n,runner.number);
    assert.equal(lane({r:62,y:53,vy:-6}),null,'moving defender intercepts next pass');
    move(mid,70,50);move(runner,89,50);
    sim.readField(wing,side,wing);
    assert.equal(lane({r:62,y:60}).n,runner.number);
    move(runner,93,50);
    sim.readField(wing,side,wing);
    assert.equal(lane({r:62,y:60}),null);
}
console.log('PASS far post assignment, support limit and moving defenders on both sides');

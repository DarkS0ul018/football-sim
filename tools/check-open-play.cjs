// node tools/check-open-play.cjs [--extended] — 4 или 16 матчей, без отрисовки и сети.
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
const delta=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*.66);
function game(size,sampleSeed){
    seed=sampleSeed;
    state.settings={simMode:'realistic',gameMode:'simulator',mode:'friendly',teamType:'world',quickMatch:true,formatSize:size};
    state.teams=['Интер Майами','Арсенал'].map((name,i)=>new Team(i+1,name,'',85));
    initSquads();initPlayerStats();
    const sim=new MatchSimulation(new Match(1,...state.teams));
    Object.assign(pitch,{sim,requestedMs:1000,msPerMinute:1000,livePenalty:false,transition:null,restart:null});
    const kickoff=side=>{
        const {receiver}=pitchKickoff(true,side);
        pitch.kickoff=false;pitch.holder=receiver.p;
        placeBall(receiver.x,receiver.y);
    };
    kickoff(sim.firstKick);
    const decide=()=>{
        if(sim.isOver)return;
        if(sim.periodKick)kickoff(sim.periodKick);
        sim.readField(pitch.ball,pitch.possession,pitch.holder,pitch.ticks);
        const pending=sim.pendingTouch;
        const events=sim.step();
        const play=sim.play,leg=play?.build?.[0];
        if(leg && !play.end){
            if(pending?.depth===2)count.series++;
            if(pending?.depth===3)count.four++;
            if(leg.pattern)count[leg.pattern]++;
            if(leg.pattern==='wall')assert.equal(leg.to.n,pending.incoming.n);
            if(leg.pattern==='third')assert.ok(!pending.trail.includes(leg.to.n));
        }
        if(play?.escape?.drive)count.drives++;
        if(play?.end?.type==='off' && play.out?.at?.over){
            count.high++;
            assert.equal(sim.pendingRestart.type,'goal-kick');
            assert.ok(play.out.at.height>sim.format.goalHeight);
        }
        animateMinute(sim,events,1000);
    };
    const recent=new Map(),quiet=new Map();
    const count={series:0,four:0,wall:0,third:0,reset:0,switch:0,drives:0,high:0,windows:0,stall:0,loop:0,flips:0,crowded:0,longWait:0,idleWait:0,protected:0,longStall:0};
    let wait=0,frames=0;
    while(!sim.isOver||pitch.path.length){
        advanceLivePitch(.1,decide);
        assert.ok(++frames<14000,'clock stalled');
        const seg=pitch.path[0];
        if(!seg||sim.play?.restart||pitch.setupWalk||pitch.kickoff||seg.restartSetup){
            recent.clear();quiet.clear();wait=0;continue;
        }
        if(seg.leadMs>seg.t)wait++;else wait=0;
        if(wait===13){
            count.longWait++;
            if(!seg.drift)count.idleWait++;
        }
        if(seg.drive?.pressure)count.protected++;
        for(const side of ['team1','team2']){
            const team=sim.sides[side].onPitch;
            for(const p of team){
                assert.ok(Number.isFinite(p.x+p.y+p.tx+p.ty)&&p.x>=0&&p.x<=100&&p.y>=0&&p.y<=100,'positions');
                if(p.position==='GK'||pitch.overrides.has(p)||p===pitch.holder){
                    recent.delete(p);quiet.delete(p);continue;
                }
                const prev=recent.get(p)||{x:p.x,y:p.y,first:{x:p.x,y:p.y},steps:0,moved:0,aim:0};
                const dx=p.x-prev.x,dy=(p.y-prev.y)*.66,m=Math.hypot(dx,dy);
                if(m>.065&&prev.m>.065&&dx*prev.dx+dy*prev.dy<-.55*m*prev.m)count.flips++;
                prev.aim+=Math.hypot(p.tx-p.x,(p.ty-p.y)*.66);
                const q=quiet.get(p)||{origin:{x:p.x,y:p.y},frames:0};
                if(delta(q.origin,p)>.45||Math.hypot(p.tx-p.x,(p.ty-p.y)*.66)<1.2)quiet.delete(p);
                else {
                    if(++q.frames===20)count.longStall++;
                    quiet.set(p,q);
                }
                prev.moved+=m;
                Object.assign(prev,{dx,dy,m,x:p.x,y:p.y});
                if(++prev.steps===10){
                    count.windows++;
                    const progress=delta(prev.first,p);
                    if(progress<.32&&prev.aim>12)count.stall++;
                    if(prev.moved>.6&&progress<prev.moved*.25)count.loop++;
                    if(team.some(q=>q!==p&&delta(q,p)<1.2))count.crowded++;
                    recent.delete(p);
                }else recent.set(p,prev);
            }
        }
    }
    assert.ok(sim.isOver&&count.windows>100);
    return count;
}
// Неперекрывающиеся секундные интервалы. Движение к цели отдельно
// от осмысленного удержания позиции, стандартов и заданных точек приёма.
const seeds=process.argv.includes('--extended')?[915,42740,675,91357]:[91357];
const totals={};
for(const trial of seeds)for(const size of [11,8,7,5]){
    const counts=game(size,trial);
    console.log(trial,size,JSON.stringify(counts));
    for(const k in counts)totals[k]=(totals[k]||0)+counts[k];
}
assert.ok(totals.stall/totals.windows<.004,'too many stalled runs');
assert.ok(totals.loop/totals.windows<.0022,'repeated reversals');
assert.ok(totals.longStall<=2*seeds.length,'stuck for two seconds');
assert.ok(totals.protected>0&&totals.longWait>0&&totals.idleWait<.25*totals.longWait,'passer waiting without movement');
for(const key of ['series','wall','third','reset','switch','drives','high'])assert.ok(totals[key]>0,key);
console.log('PASS open play',totals);

state.settings.formatSize=11;
initSquads();initPlayerStats();
const fixture=new MatchSimulation(new Match(1,...state.teams));
Object.assign(pitch,{sim:fixture,overrides:new Map(),holder:null});
for(const side of ['team1','team2']){
    const opp=otherSide(side),dir=side==='team1'?1:-1;
    const a=fixture.sides[side].onPitch,b=fixture.sides[opp].onPitch;
    const [holder,near,far]=a.filter(p=>p.position!=='GK');
    const [first,second,left,right]=b.filter(p=>p.position!=='GK');
    const place=(p,r,y)=>Object.assign(p,{x:abs(side,r),y,vx:0,vy:0});
    for(const p of a)place(p,12,10);
    for(const p of b)place(p,93,65);
    place(holder,50,50);place(near,60,35);place(far,63,69);
    place(first,53,50);place(second,56,52);place(left,61,34);place(right,65,68);
    fixture.readField(holder,side,holder);
    const {press,cover,players}=fixture.fieldRead;
    assert.equal(press,first);assert.equal(cover,second);
    assert.equal(players.get(left).mark,near);assert.equal(players.get(right).mark,far);
    const from={r:50,y:50,n:holder.number},target={r:64,y:50,n:near.number};
    const plan={intent:{...target,pace:16}};
    place(first,57,54);place(second,82,70);
    fixture.readField(holder,side,holder);
    assert.ok(!fixture.recheckLane(side,from,plan));
    first.vy=-18;
    fixture.readField(holder,side,holder);
    assert.ok(fixture.recheckLane(side,from,plan),'marker arrives in passing lane');
    const route=fixture.escapeRoute({r:50,y:3},new Map([[first,{r:52,y:3}]]),holder);
    assert.ok(route.to.y>4,'move away from touchline');
    const drive=()=>carryProfile({freeCarry:true,carrier:holder,fromX:50,fromY:50,x:50+dir*14,y:50,
        arrivals:[{player:holder}]},14);
    place(first,54,51);
    const tight=drive();
    assert.ok(tight.pressure>.48&&tight.offsetY<0);
    place(first,56,49);
    assert.ok(drive().offsetY>0 && drive().left!==tight.left);
    place(first,88,45);
    assert.ok(tight.count>drive().count);
    // Обычный игрок обегает стоящего партнёра, цель при этом не смещается.
    place(near,40,50);place(far,43,50);
    Object.assign(near,{tx:abs(side,47),ty:50});
    const mark={x:near.tx,y:near.ty};
    for(let i=0;i<180;i++){
        const step=runningTarget(near,1/120,1);
        advanceRunner(near,1/120,1,1,step);
        assert.ok(delta(near,far)>1.24,'runner crossed through teammate');
    }
    assert.ok(delta(near,mark)<.4);
    assert.equal(near.ty,50);
}
console.log('PASS coordinated cover, passing lanes, shielding and avoidance in both directions');

// Эффект навыка при той же роли, состоянии газона и позиции.
const a=fixture.sides.team1.onPitch.find(p=>p.position==='FWD');
const star={...a,rating:95,fitness:100};
const tired={...star,fitness:38},ordinary={...star,rating:70};
for(const key of ['carry','run','create','finish']){
    assert.ok(playerInitiative(star)[key]>playerInitiative(ordinary)[key],key);
    assert.ok(playerInitiative(star)[key]>playerInitiative(tired)[key],key);
}
const box={r:84,y:50};
const clean=shotBalance(star,box,{r:68,y:50},9,false,false);
const awkward=shotBalance(tired,box,{r:88,y:54},1,true,true);
assert.ok(clean>awkward);
const goalkeeper=fixture.goalkeeper('team2');
seed=765;
const onTime=strikePlan(star,goalkeeper,box,{balance:clean});
seed=765;
const rushed=strikePlan(star,goalkeeper,box,{balance:awkward});
assert.ok(onTime.accuracy>rushed.accuracy);
fixture.minute=87;
fixture.score={t1:1,t2:0};
const leading=fixture.possessionPlan('team1',box,false);
fixture.score={t1:0,t2:1};
assert.ok(leading.patience>fixture.possessionPlan('team1',box,false).patience);
const curve={fromHeight:0,loft:4,toHeight:8};
assert.equal(strikeHeight(curve,.5),8);
assert.equal(strikeHeight({...curve,skid:.6},.6),0);
assert.equal(strikeHeight({...curve,skid:.6},1),8);
for(const format of Object.values(MATCH_FORMATS)){
    let high=0,wide=0;
    for(let i=0;i<100;i++){
        const f=strikePlan(star,goalkeeper,box,{format});
        const miss=missedStrike(f,format);
        assert.ok(f.height<format.goalHeight);
        if(miss.over){
            high++;
            assert.ok(miss.height>format.goalHeight && f.style!=='lowDrive');
        }else{
            wide++;
            assert.ok(Math.abs(miss.y-50)*format.wid/100>format.goalWidth/2);
        }
    }
    assert.ok(high&&wide);
}
console.log('PASS initiative, score, turn, pressure, ball height, post and bar in all four formats');

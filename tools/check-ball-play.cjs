// node tools/check-ball-play.cjs — фиксированные матчи, без отрисовки и сети.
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
let kicks=0;
for(const size of [5,7,8,11]){
    const sim=fixture(size),fmt=sim.format;
    const home=sim.sides.team1.onPitch.find(p=>p.position==='GK');
    assert(stadiumCoord(home.x)<50);
    const start=[home.x,home.y];
    sim.minute=fmt.half;sim.periodKick=otherSide(sim.firstKick);
    const transition=pitchKickoff(false,sim.periodKick);
    near(stadiumCoord(home.x),start[0]);near(stadiumCoord(home.y),start[1]);
    for(const q of transition.positions)moveToKickoff(q,1);
    assert(stadiumCoord(home.x)>50);
    sim.periodKick=null;sim.minute++;
    pitchKickoff(true,sim.firstKick);
    assert(stadiumCoord(home.x)>50);
    const [attacker,defender]=['team1','team2'].map(s=>sim.sides[s].onPitch[2]);
    const duel=sim.aerialDuel(attacker,defender,{r:86,y:42});
    const contest={attacker,defender,winner:defender,duel,direction:1};
    assert(FootballMotion.jumpForBall(defender,contest,0).lift>0);
    assert.equal(FootballMotion.jumpForBall(attacker,contest,0).contact,0);
    for(const side of ['team1','team2'])for(const pace of [1,.28])for(const outcome of ['goal','save','off','post']){
        const team=sim.sides[side].onPitch,foes=sim.sides[otherSide(side)].onPitch;
        const taker=team[2],keeper=foes.find(p=>p.position==='GK');
        const play=sim.startPlay(side,'penalty',[taker],{r:fmt.penalty,y:50});
        play.end={type:outcome==='goal'?'penalty-goal':'penalty-miss',outcome,taker:taker.number};
        if(outcome==='off')play.out={type:'goal-kick',at:{r:100,y:35}};
        Object.assign(pitch,{livePenalty:true,kickoff:false,path:[],holder:null,ball:{x:50,y:50}});
        const all=[...team,...foes];
        // Все нарушают дистанцию до расстановки, даже вратарь вышел с линии.
        for(const p of all)Object.assign(p,{x:abs(side,96),y:51,vx:4,vy:-2});
        const check=()=>{
            near(rel(side,pitch.ball.x),fmt.penalty);near(pitch.ball.y,50);
            near(rel(side,keeper.x),100);near(keeper.y,50);
            for(const p of all)if(p!==taker&&p!==keeper){
                const r=rel(side,p.x),y=p.y;
                assert(r<fmt.penalty&&!inPenaltyArea({r,y}),[size,side,r,y]);
                assert(Math.hypot((r-fmt.penalty)*fmt.len/100,(y-50)*fmt.wid/100)>=fmt.wall);
            }
        };
        const plan=animateMinute(sim,[],pace*900);
        let ready=false;
        plan.cues.penalty=()=>{check();ready=true;};
        const run=()=>{for(let i=0;pitch.path.length&&i<2000;i++){
            stepBall(16);stepPlayers(.016,1);
        }assert(!pitch.path.length);};
        run();assert(ready);
        playPenaltyFlight(sim,'left',plan.cues,{pace,diveDir:'left',onKick(){check();kicks++;},onDone(){}});
        run();
    }
}
assert.equal(kicks,64);
assert.equal(endsForMinute(91),1);assert.equal(endsForMinute(106),-1);
console.log('PASS continuous switch of ends and 64 penalty positions at setup and strike');

const fmt=MATCH_FORMATS[11];
const impact={type:'post',at:{r:83,y:50},contact:{r:100,y:55,height:5},flight:{pace:26,spin:.6}};
const rebound=wet=>{seed=300;return ricochetPlan(impact,fmt,wet);};
const dry=rebound(false),wet=rebound(true);
assert(dry.r<100 && dry.y<55);
assert(wet.distance>dry.distance && wet.bounce<dry.bounce);
impact.flight.pace=15;
assert(rebound(false).distance<dry.distance);
impact.type='save';
assert(rebound(false).y>55);

function flight(frame,spin){
    placeBall(20,50);
    pitch.path=[{x:70,y:50,loft:9,dur:1200,spin}];
    stepBall(0);
    for(let i=0;i<600;i+=frame)stepBall(frame);
    const mid={...pitch.ball};
    for(let i=0;i<600;i+=frame)stepBall(frame);
    return [mid,{...pitch.ball}];
}
const sim=fixture(11);
const [a,b]=flight(10,.76),[c,d]=flight(60,.76),[opposite]=flight(10,-.76);
near(a.y,c.y);near(a.turn[2],c.turn[2]);near(b.turn[1],d.turn[1]);
near(b.y,50);near(b.x,70);
assert(a.y>50&&opposite.y<50&&opposite.turn[2]<0&&a.turn[2]>0);
const frames=[a,b].map(ball=>({ball,players:[{x:91,y:51,s:'team2',n:1,gk:true}]}));
frames[0].pose=[0,'parry',-1,0,'punch'];
const packed=packReplayFrames(frames);
const replay=unpackReplayFrames(JSON.parse(JSON.stringify(packed)));
assert.equal(replay[0].pose[4],'punch');
assert(Math.abs(replay[1].ball.turn[2]-b.turn[2])<=.005);
assert.equal(unpackReplayFrames(packed.slice(0,3))[0].ball.turn,undefined);
console.log('PASS reflection, wet pitch, spin at different speeds, saved contact and legacy replay');

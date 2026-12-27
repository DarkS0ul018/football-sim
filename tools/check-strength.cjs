// node tools/check-strength.cjs — один и тот же эпизод с разными исполнителями и закрытием зоны.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){throw Error('unexpected save');}},
    document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
let seed=47;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
applyCustomData();
const names=['Барселона','Реал Мадрид'];
const entries=names.map(name=>({name,rating:ratingOf(name)}));
const settings={mode:'friendly',quickMatch:true,count:2,gameMode:'simulator',simMode:'realistic',neutral:true};
assert.throws(()=>createTournament(settings,[entries[0],entries[0]]),TournamentFormatError);
createTournament(settings,entries);
assert.equal(state.matches.length,1);
const m=state.matches[0], sim=new MatchSimulation(m);
assert.equal(sim.homeSide,null);
assert.equal(sim.allowExtraTime,false);
assert.equal(needsShootout(m),false);
assert.equal(saveGame(),false);
const side=sim.sides.team1;
const forward=side.onPitch.find(p=>p.position==='FWD');
const playmaker=side.onPitch.find(p=>p.position==='MID');
const back=sim.sides.team2.onPitch.find(p=>p.position==='DEF');
const keeper=sim.goalkeeper('team2');
for(const t of Object.values(sim.sides))for(const player of t.onPitch){
    const d=footballProfile(player);
    assert.deepEqual(Object.keys(d),Object.keys(PLAYER_DIMENSIONS));
    assert.ok(Object.values(d).every(x=>Number.isInteger(x)&&x>=25&&x<=99));
}
const phases=sim.phases('team1'),power=sim.strength('team1');
assert.deepEqual(Object.keys(phases),Object.keys(TEAM_DIMENSIONS));
assert.ok(Object.values(phases).every(x=>x>=20&&x<=99));
assert.ok(Math.abs(lineupStrength(side.team)-power)<.001);
forward.fitness=30;
assert.ok(sim.phases('team1').finishing<phases.finishing);
assert.ok(sim.strength('team1')<power);
forward.fitness=100;
sim.recordTouches('team1',[forward.number,playmaker.number,forward.number]);
sim.minute++;
assert.ok(sim.phases('team1').cohesion>phases.cohesion);
const at={r:87,y:70},to={r:91,y:50};
const option={player:playmaker,start:{r:86,y:50},to};
const free=new Map([[keeper,{r:97,y:62}],[back,{r:82,y:32}]]);
const decision=sim.finishChoice(forward,at,free,[option],false);
assert.equal(decision.action,'pass');
assert.ok(decision.score>decision.shot);
assert.equal(sim.finishChoice(forward,at,free,[{...option,start:to}],false).action,'shoot');
assert.equal(sim.finishChoice(forward,at,free,[{...option,start:{r:53,y:50}}],false).action,'shoot');
const tracked=new Map([[keeper,{r:97,y:62}],[back,{r:90,y:54}]]);
assert.equal(sim.finishChoice(forward,at,tracked,[option],false).action,'shoot');
const chain={chain:[playmaker.number,forward.number]};
assert.equal(sim.shotCreator('team1','open',chain,forward),playmaker);
assert.equal(sim.shotCreator('team1','rebound',chain,forward),null);
assert.equal(sim.shotCreator('team1','open',{chain:[forward.number,forward.number]},forward),null);
sim.lastPlay={side:'team1',...chain};
assert.equal(sim.shotCreator('team1','open',{chain:[forward.number]},forward,playmaker),playmaker);
sim.lastPlay.end={type:'tackle'};
assert.equal(sim.shotCreator('team1','open',{chain:[forward.number]},forward,playmaker),null);
for(const n of [...Object.keys(NATIONS),...worldTeams.names,...russianTeams.names]){
    const value=regionalStrength(n);
    assert.ok(Number.isFinite(value)&&value>0&&value<=99,n+' '+value);
}
console.log('PASS profile dimensions, fatigue, cohesion, forward pass, offside, marker, unreachable ball, assists and background ratings');

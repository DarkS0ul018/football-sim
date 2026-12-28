// node tools/check-motion.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const env = vm.createContext({localStorage:{getItem:()=>null}, document:{getElementById:()=>null},
    $:()=>null, TextEncoder, TextDecoder, window:{}, location:{protocol:'http:'}, console});
for (const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInContext(read(file),env,{filename:file});
}
vm.runInContext(read('js/ui/pitch.js'),env);
vm.runInContext("state.settings={simMode:'realistic'};pitch.overrides=new Map()",env);
const athlete = (fitness=100) => ({x:20,y:45,tx:85,ty:45,fitness,position:'FWD',name:'Test',rating:82});
const a={...athlete(),vx:7,vy:2}, b={...athlete(45),x:21,vx:-7,vy:4};
env.shoulderContact(a,b,1/60,1);
assert.ok(a.vx<b.vx && a.x<20 && b.x>21);
assert.equal(a.vy,2);
assert.equal(b.vy,4);
assert.ok(b.x-21>20-a.x);
const fixed={...athlete(),vx:0,vy:0};
const pitch=vm.runInContext('pitch',env);
pitch.holder=fixed;
env.shoulderContact(fixed,{...athlete(),vx:-6,vy:-2},1/60,1);
assert.deepEqual(fixed,{...athlete(),vx:0,vy:0});
pitch.holder=null;
const run = (p, fps, seconds) => {
    for(let i=0;i<Math.round(fps*seconds);i++) env.advanceRunner(p,1/fps,1,1);
    return p;
};
const runner = run(athlete(),60,1);
assert.ok(runner.x > run(athlete(25),60,1).x);
assert.ok(Math.abs(runner.x-run(athlete(),30,1).x)<.05);
assert.ok(Math.abs(runner.x-run(athlete(),120,1).x)<.25);
runner.tx = 12;
const before = runner.x;
run(runner,60,1/60);
assert.ok(runner.x > before, 'a runner needs braking distance to reverse direction');
run(runner,60,4);
assert.ok(Math.abs(runner.x-12)<.06);
const marker={...athlete(),position:'DEF'};
const block = new Map([[marker,{r:68,y:50}]]);
const from={r:55,y:50}, to={r:86,y:50};
assert.equal(env.passWindow(from,to,block,16).player,marker);
assert.equal(env.passWindow(from,to,block,16,true),null);
block.get(marker).y=63;
assert.equal(env.passWindow(from,to,block,16),null);
const keeper={...athlete(),position:'GK',name:'Keeper'};
const shot = {r:87,y:38};
const timed = (rating,opts={}) => {
    vm.runInContext('Math.random=()=>.44',env);
    return env.strikePlan(athlete(),{...keeper,rating},shot,opts);
};
const skilled=timed(92), novice=timed(62);
assert.ok(skilled.reaction<novice.reaction && skilled.reach>novice.reach);
assert.ok(timed(92,{weak:true,rushed:true}).accuracy<skilled.accuracy);
assert.ok(timed(92,{header:true}).pace<skilled.pace);
assert.ok(timed(92,{duel:true}).setR<skilled.setR);
assert.ok(skilled.aim>44.6 && skilled.aim<55.4 && skilled.height<2.44);
const save={x:skilled.setR,y:skilled.contactY,save:true,flight:skilled};
keeper.x=skilled.setR;keeper.y=skilled.setY;
const react=env.shotResponse(save,keeper,99,1);
react(skilled.delay*.9);
assert.equal(keeper.y,skilled.setY);
react(1);
assert.equal(keeper.y,save.y);
const route=[{x:20,y:50,carry:true},{x:40,y:50,control:{pace:16}},{x:60,y:50,shot:true,flight:{pace:27}}];
const start={x:0,y:50}, durations=env.pathDurationPlan(route,620,start);
assert.ok(durations[0]>durations[1] && durations[1]>durations[2]);
assert.equal(env.pathDurationPlan(route.slice(0,1),620,start)[0],durations[0]);
assert.ok(env.pathDurationPlan(route,200,start).every((d,i)=>d<durations[i]));
// Время внутри живого матча не зависит от скорости воспроизведения.
const pathInMetres=[{x:15/1.05,y:50},{x:40/1.05,y:50,shot:true,flight:{pace:25}},
    {x:48/1.05,y:50,carry:true},{x:48/1.05,y:50,wait:310,prepare:'jockey'}];
for(const ms of [100,400,800,1000]){
    const times=env.pathDurationPlan(pathInMetres,ms,start,true);
    env.timePitchRuns(pathInMetres,times,ms,start,true);
    [1000,1000,1000,310].forEach((expected,i)=>assert.ok(Math.abs(times[i]-expected)<.01,'physical pace'));
}
let previous=0;
for(let i=1;i<=200;i++){
    const u=env.strideProgress(i/200);
    assert.ok(u>previous && u<=1);
    previous=u;
}
// A late runner delays release, not flight. The kick fires exactly once.
const late=athlete(), target={x:60,y:45};
let kicks=0;
const segment={...target,dur:150,canWait:true,arrivals:[{player:late,target}],
    motion:env.meetBall(late,target),onStart:()=>kicks++};
Object.assign(pitch,{msPerMinute:1000,ball:{x:50,y:45},path:[segment]});
env.stepBall(200);
assert.equal(kicks,0);
assert.equal(pitch.ball.x,50);
assert.ok(late.x>20);
env.stepBall(segment.leadMs-200+75);
assert.equal(kicks,1);
assert.ok(pitch.ball.x>55 && pitch.ball.x<57);
env.stepBall(76);
assert.equal(kicks,1);
assert.equal(pitch.ball.x,late.x);
assert.equal(pitch.path.length,0);
console.log('PASS acceleration, turn, fatigue, 30/60/120 fps, interception, shot pace, pass timing and keeper timing');

const fresh=env.fieldSense({...athlete(),rating:92},12);
const pressed=env.fieldSense({...athlete(),rating:92},1);
const worn=env.fieldSense({...athlete(25),rating:92},1,true);
assert.ok(fresh.reaction<pressed.reaction && pressed.reaction<worn.reaction);
assert.ok(fresh.focus>pressed.focus && pressed.focus>worn.focus);
const back={r:35,y:50};
assert.ok(env.passingView(fresh,from,to)>env.passingView(fresh,from,back));
assert.ok(env.passingView(fresh,from,back)>env.passingView(worn,from,back));
assert.ok(env.passingView({...worn,lookX:-1},from,back)>env.passingView(worn,from,back));
const braking=weather=>{
    pitch.sim={weather};
    const p={...athlete(),vx:16,vy:0,tx:20,ty:78};
    run(p,60,.1);
    return p;
};
const dryTurn=braking('clear'),wetTurn=braking('rain');
assert.ok(wetTurn.x>dryTurn.x && wetTurn.y<dryTurn.y && dryTurn.vx>0 && dryTurn.vy>0);
const left={...athlete(),vx:9,vy:8},right={...athlete(),x:21,vx:-9,vy:-8};
env.shoulderContact(left,right,1/60,1);
assert.ok(left.vy>0 && left.vy<8 && Math.abs(left.vy+right.vy)<1e-8);
assert.ok(Math.abs(left.vx+right.vx)<1e-8);
console.log('PASS pressured vision, fatigue, turning on wet grass and glancing contact');

for(const mobile of [false,true]) {
    const c={boost:0},ball={x:22,y:15},long={pass:true,x:79,y:80,distance:71};
    const near=env.broadcastFrame(c,ball,{...long,x:25,y:18,distance:4},.1,mobile,false);
    let wide;
    for(let i=0;i<24;i++) wide=env.broadcastFrame(c,ball,long,1/60,mobile,false);
    assert.ok(wide.z>=1 && wide.z<near.z-.08 && wide.x>ball.x && wide.y>ball.y);
    const end=env.broadcastFrame(c,{x:78,y:79},long,1/60,mobile,false);
    assert.ok(Math.abs(wide.z-end.z)<.01);
    const eased=env.broadcastFrame(c,ball,null,1/60,mobile,false);
    assert.ok(eased.z>end.z && eased.z<near.z);
    assert.equal(env.broadcastFrame({},ball,{...long,pass:false},.3,mobile,false).tilt,12);
}
console.log('PASS sustained wide view on cross-field passes and smooth recovery');

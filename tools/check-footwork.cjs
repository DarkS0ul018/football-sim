// Считываем суставы из того же скелета, который попадает в WebGL.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const env=vm.createContext({
    clampv:(x,a,b)=>Math.max(a,Math.min(x,b)),
    hexToRgb:()=>[0,0,0]
});
for(const f of ['../data/model-colors','arena-gl','football-motion','footballers']){
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..','js','ui',f+'.js'),'utf8'),env,{filename:f});
}
const {actor,motion}=vm.runInContext('({actor:Footballers.actor,motion:FootballMotion})',env);
const kits={team1:{},team2:{},gk1:{},gk2:{}};
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const gpu={shadows:{shadow(){}},players:{
    rod(){},quad(){},
    body(a,b,shape){
        assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite),'invalid joint');
        if(shape[0][1]===.04&&shape[0][2]===.057)this.boots.push([a,b]);
        if(shape[0][1]===.048)this.gloves.push([a,b]);
    }
}};
const state=new Map(),p={id:1,seed:3,side:'team1',x:0,z:0};
function draw(q,dt=1/60,ball={x:45,z:0,radius:.113}){
    gpu.players.boots=[];gpu.players.gloves=[];
    const result=actor(gpu,kits,state,{...p,...q},ball,dt);
    assert.equal(gpu.players.boots.length,2);
    for(const [heel,toe] of gpu.players.boots){
        assert.ok(heel[1]>=.068&&toe[1]>=.052,'boot below grass');
    }
    return result;
}
{
    const {rig}=draw({}),bone={};
    const bend=pole=>rig.solve(bone,[0,1,0],[0,.19,0],pole,.45,.45);
    rig.begin('run',1/60);
    bend([0,0,1]);
    bend([0,-1,0]);
    assert.ok(bone.bend[2]>.999,'lost bend at singularity');
    bend([0,0,-1]);
    assert.ok(bone.bend[2]>.90,'knee reversed in one frame');
    rig.follow('test',0,1);
    rig.begin('duel',1/60);
    const first=rig.follow('test',1,1);
    assert.ok(first>0&&first<.5,'abrupt action change');
    for(let i=0;i<20;i++){rig.begin('duel',1/60);rig.follow('test',1,1);}
    assert.ok(rig.channels.test.value>.999,'persistent offset');
    rig.begin('kick',1/60);
    assert.equal(rig.follow('test',0,1,1),0,'late contact');
}
for(const fps of [30,60,120,144]){
    for(const gait of [0,1,2,3,4]){
        state.clear();
        let x=0,planted=0,last,accelerating=false,braking=false;
        for(let i=0;i<fps*3;i++){
            const t=i/fps;
            const speed=Math.max(0,Math.min(7,t*8,(2.5-t)*10));
            x+=speed/fps;
            const q={x,gait};
            draw(q,1/fps);
            const s=state.get(1);
            if(t<1&&s.accel>.55&&s.lean>.14)accelerating=true;
            if(t>1.8&&s.accel<-.55&&s.lean<.05)braking=true;
            const feet=gpu.players.boots;
            if(t>1.2&&t<1.78)for(let k=0;k<2;k++){
                if(gap(last[k][1],feet[k][1])<.003&&feet[k][1][1]<.075)planted++;
            }
            // Повторная отрисовка на той же отметке не снимает опору.
            draw(q,0);
            assert.deepEqual(gpu.players.boots,feet);
            last=feet;
        }
        assert.ok(accelerating&&braking,'missing weight transfer');
        assert.ok(planted>=2,'foot sliding '+fps+' '+gait+' '+planted);
        assert.ok(state.get(1).speed<.01);
    }
}
// При дрожании позиции на сантиметр в каждую сторону человек не идёт.
state.clear();
draw({x:0});
const idle=state.get(1).phase;
for(let i=0;i<120;i++)draw({x:i%2?.01:-.01});
assert.ok(state.get(1).speed<.02);
assert.ok(Math.abs(idle-state.get(1).phase)<.02);
for(const direction of [1,-1])for(const sign of [-1,1])for(const action of ['shoulder','intercept','tackle','poke']){
    const event={action,direction,sign,impact:.8,stumble:true};
    for(const defender of [true,false]){
        state.clear();
        for(let ms=-350;ms<=800;ms+=10){
            const duel=motion.contest(event,defender,ms);
            const pose=draw({duel},.01,{x:0,z:0,radius:.113});
            if(ms===0){
                assert.equal(!!pose.contact?.boot,defender&&action!=='shoulder');
                if(defender&&action==='tackle')assert.ok(pose.head[1]<1.4);
                if(action==='shoulder')assert.equal(duel.push,-motion.contest(event,!defender,ms).push);
            }
            if(ms===250&&!defender)assert.ok(duel.stumble>.6);
            if(ms>=100)assert.ok(!pose.contact);
            if(ms===800)assert.ok(!duel&&pose.head[1]>1.8);
        }
    }
}
for(const left of [false,true])for(const action of ['pass','quick','trap']){
    state.clear();
    const ball={x:0,z:0,radius:.113};
    for(let i=-12;i<=12;i++){
        const boot=motion.boot(action,i/12,Math.PI/2,left);
        const pose=draw({boot},1/60,ball);
        if(!i){
            assert.equal(pose.contact.weight,1);
            const toe=gpu.players.boots[left?1:0][1];
            assert.ok(gap(toe,[0,ball.radius,0])<.165,'missed ball '+action+' '+left);
        }
        if(Math.abs(i)>5)assert.equal(pose.contact,null);
    }
}
for(const side of ['team1','team2'])for(const sign of [-1,1]){
    for(const [action,height] of [['low',.25],['catch',1.64],['tip',2.4],['dive',.57],['parry',1.05],['spread',.32]]){
        state.clear();
        for(let i=0;i<=120;i++){
            const save={action,height,sign,progress:i/60,saved:true};
            const pose=draw({gk:true,side,save},1/60,{x:0,z:0,radius:.113});
            const hands=gpu.players.gloves;
            assert.equal(hands.length,2);
            if(i===60){
                const feet=action==='spread';
                const dist=Math.min(...(feet?gpu.players.boots:hands).flat().map(q=>gap(q,[0,height,0])));
                assert.ok(dist<.245,'missed save '+action+' '+dist);
                assert.ok(feet?pose.contact?.boot:pose.contact?.glove);
                assert.equal(draw({gk:true,side,save:{...save,saved:false}},0).contact,null);
            }
            if(i===120)assert.ok(pose.head[1]>1.8&&!pose.contact,'recovery');
        }
    }
}
console.log('PASS foot plants, acceleration, braking, repeat frames, left/right touches and keeper contacts');

state.clear();
let displaced=0;
for(let i=0;i<120;i++){
    const scale=1.008+(p.seed%7)*.012;
    const {rig}=draw({x:Math.min(i,74)*.09,action:i>92?'celebrate':'',t:.5,close:true});
    for(const limb of rig.limbs){
        for(const [bone,upper,lower] of [[limb.arm,.318,.274],[limb.leg,.455,.447]]){
            assert.ok(Math.abs(gap(bone.start,bone.mid)-upper*scale)<1e-6,'upper segment stretched');
            assert.ok(Math.abs(gap(bone.mid,bone.end)-lower*scale)<1e-6,'lower segment stretched');
        }
    }
    displaced=Math.max(displaced,Math.abs(rig.cloth.shift));
    if(i===119){
        assert.ok(rig.face.joy>.8,'expression');
        assert.ok(displaced>.002 && Math.abs(rig.cloth.shift)<displaced/2,'shirt inertia');
    }
}
console.log('PASS rig lengths, expression and cloth settling');

const shape=vm.runInContext('Footballers.physique',env);
assert.equal(new Set(Array.from({length:2048},(_,i)=>shape(i))).size,80);
for(const fps of [30,60,120]){
    state.clear();
    let last=draw({}).yaw,peak=0;
    for(let i=1;i<=fps;i++){
        const pose=draw({},1/fps,{x:-5,z:0,radius:.113});
        assert.ok(Math.abs(last-pose.yaw)<=10.5/fps);
        peak=Math.max(peak,state.get(1).pivot);
        last=pose.yaw;
    }
    assert.ok(peak>.6&&Math.sin(last)<-.99);
}
console.log('PASS consistent body profiles and bounded half turn at 30, 60 and 120 fps');

// Проверяем реальные варианты, которые движок сохраняет в протокол.
for(const [action,method,height] of [
    ['low','scoop',.26],['catch','highCatch',2.07],['spread','foot',.33],['dive','wrap',.94],
    ['dive','wide',.81],['tip','fingertips',2.35],['parry','punch',1.72],['parry','palm',1.12]
]){
    for(const dir of [-1,1])for(const sign of [-1,1]){
        state.clear();
        const side=dir>0?'team1':'team2';
        let last;
        for(let i=0;i<=120;i++){
            const save={action,method,height,sign,progress:i/60,saved:true};
            const pose=draw({gk:true,side,save,portrait:true},1/60,{x:0,z:0,radius:.113});
            if(i===60){
                const ends=(method==='foot'?gpu.players.boots:gpu.players.gloves).flat();
                const d=Math.min(...ends.map(p=>gap(p,[0,height,0])));
                assert.ok(d<.255,method+' missed '+d);
                assert.ok(pose.contact?.weight>.99);
            }
            if(i>71)assert.ok(!pose.contact,'contact after save '+method);
            const head=pose.rig.head;
            if(last)assert.ok(gap(last,head)<.19,'jump in '+method+' at '+i+' '+gap(last,head));
            last=head;
        }
    }
}
console.log('PASS 8 goalkeeper techniques, left/right, both ends, contact and recovery');

for(const direction of [1,-1])for(const sign of [-1,1]){
    const runner={id:'runner',x:5,z:3};
    const duel=motion.contest({runner:runner.id,sign,direction,action:'shoulder',impact:.77},true,0);
    const back={x:5+.72*direction,z:3+.95*sign,duel};
    motion.shoulderPose([back,runner]);
    assert.ok(Math.abs((back.z-runner.z)*sign-.826)<.001);
    assert.ok(Math.abs((back.x-runner.x)*direction-.115)<.001);
    const far={x:8,z:7,duel};
    motion.shoulderPose([far,runner]);
    assert.equal(far.x,8);
    assert.equal(far.z,7);
}
console.log('PASS shoulder spacing with both leading sides, no attraction outside reach');

// Run with node tools/check-match-surface.cjs. No GPU or network required.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=file=>fs.readFileSync(path.resolve(__dirname,'../js/'+file+'.js'),'utf8');
const read=(file,symbol,scope={})=>new Function(...Object.keys(scope),source(file)+'\nreturn '+symbol)(...Object.values(scope));
const surface=read('ui/match-surface','MatchSurface',{ArenaGL:{white:[1,1,1]}});
const motion=read('ui/football-motion','FootballMotion');
const effects=read('ui/broadcast-effects','BroadcastEffects',{FootballMotion:motion,clampv:(v,a,b)=>Math.max(a,Math.min(v,b))});
const formats=new Function('FORMATIONS',source('core/squad').match(/const MATCH_FORMATS=\{[\s\S]*?\n\};/)[0]+'; return MATCH_FORMATS;')({});
function mesh(){
    return {n:0,count:0,points:[],reset(){this.n=this.count=this.points.length=0;},
        vertex(v){assert.ok(v.every(Number.isFinite));this.n++;this.points.push(v);},
        face(...q){for(const i of q)assert.ok(Number.isInteger(i)&&i>=0&&i<this.n);this.count+=6;},
        quad(a,b,c,d){for(const v of [a,b,c,d])this.vertex(v);}
    };
}
for(const fmt of Object.values(formats)){
    const net=mesh();
    for(const dir of [-1,1]){
        surface.goal(net,fmt,dir);
        const hit=(t,z=0,power=1,reduced=false)=>surface.impact(fmt,dir,1.26,z,t,power,reduced);
        assert.ok(Math.abs(hit(.067).x)>Math.abs(hit(0).x));
        assert.ok(Math.abs(hit(.067).x)>Math.abs(hit(.067,fmt.goalWidth/2-.2).x));
        assert.ok(Math.abs(hit(.067).x)>Math.abs(hit(.067,0,.2).x));
        assert.equal(hit(.067,0,1,true).hit[3],0);
        const seek=hit(.19);
        for(let i=0;i<200;i++){
            const ball=hit(i/100);
            assert.ok(ball.x*dir>fmt.len*.5&&ball.h>=0&&ball.h<fmt.goalHeight);
        }
        assert.deepEqual(hit(.19),seek);
        assert.equal(hit(2).h,0);
    }
    assert.ok(net.n>1000&&net.n<65536);
    const game=surface.create(),gpu={turf:mesh(),particles:mesh(),shadows:mesh()};
    const frame={eye:[1,2,1],aim:[0,1,0],axes:{visible:()=>true},ends:1,weather:'rain'};
    const frames=Array.from({length:7},()=>({players:[{x:50,y:50}],ball:{x:50,y:50}}));
    frames[1].contest=[0,1,'tackle',-1,.85,0,1];
    frames[4].extraPose=[0,'header'];
    frames[4].rivalPose=[1,'parry'];
    const run={duration:6000,clip:{frames,side:'team1'},sample:{fraction:0}};
    function draw(clock,reduced=false,economy=false){
        gpu.shadows.reset();gpu.particles.reset();
        game.update(gpu,frame,fmt,[],run,clock,false,economy,reduced);
        return JSON.stringify([gpu.shadows.points,gpu.particles.points]);
    }
    draw(.8);
    assert.equal(gpu.shadows.n,0);
    const marks=draw(1.13);
    assert.equal(gpu.turf.n>0,!fmt.futsal);
    assert.equal(gpu.shadows.n>0,!fmt.futsal);
    assert.equal(gpu.particles.n>0,!fmt.futsal);
    draw(1.84);assert.equal(gpu.particles.n,0);
    draw(.1);assert.equal(draw(1.13),marks);
    draw(1.13,true);assert.equal(gpu.shadows.n+gpu.particles.n,0);
    draw(1.13,false,true);assert.equal(gpu.turf.n+gpu.particles.n,0);
    frame.wide=true;draw(1.13);assert.equal(gpu.turf.n,0);
    const shot=t=>{
        run.sample.fraction=t;
        return effects.director(run,{x:11,z:1,h:.7},fmt,.52);
    };
    const close=shot(.13);
    assert.equal(close.shot,'duel');assert.equal(shot(.58).shot,'header');
    assert.equal(shot(.96).shot,'save');assert.deepEqual(shot(.13),close);
    run.clip.score={t1:1,t2:0};assert.equal(shot(.96).shot,'goal');
}
console.log('PASS 4 surfaces, net indices, both goals, impact and recoil, wet slides, indoor, reduced motion, replay seek and shot selection');

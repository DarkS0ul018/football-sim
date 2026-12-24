// node tools/check-technique.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:()=>null},
    window:{},location:{protocol:'http:'}});
for (const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file),{filename:file});
}
let seed = 16416;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
state.settings = {simMode:'realistic',gameMode:'simulator',mode:'league',teamType:'world'};
state.teams = ['Барселона','Арсенал'].map((name,i)=>new Team(i+1,name,'',86));
initSquads();
initPlayerStats();
const fixture = () => new MatchSimulation(new Match(1,...state.teams));
const test = fixture();
const runner = test.sides.team1.onPitch.find(p=>p.position==='FWD');
const back = test.sides.team2.onPitch.find(p=>p.position==='DEF');
const start = {r:60,y:40}, arrival = {r:70,y:44}, target = {r:82,y:52};
function sample(rating,fitness,wet){
    seed = 160;
    const player = {...runner,rating,fitness};
    let quick=0,sold=0;
    for(let i=0;i<1000;i++){
        quick += Number(planRelease(player,start,arrival,target,true,wet).action === 'quick');
        sold += Number(planFeint(player,back,start,target,false).sold);
        assert.notEqual(planRelease(player,{r:25,y:13},arrival,target,true,wet).action,'quick');
        assert.notEqual(planFeint(player,back,start,arrival,false).action,'fakeShot');
    }
    return {quick,sold};
}
const skilled=sample(94,100,false), tired=sample(70,32,false), wet=sample(94,100,true);
assert.ok(skilled.quick>tired.quick && skilled.sold>tired.sold && skilled.quick>wet.quick);
const styles={}, actions={};
let firstTime=0;
for(let i=0;i<160;i++){
    const game=fixture();
    const seen={team1:[0,0,0,0],team2:[0,0,0,0]};
    while(!game.isOver){
        const events=game.step();
        const play=game.play;
        if(!play) continue;
        const {move,side,end}=play;
        const s=seen[side];
        const leg=play.build?.at(-1);
        const release=move?.release || leg?.release;
        if(release?.action==='quick'){
            s[0]++;
            if(!move?.lost && !leg?.interception && !play.control?.lost) s[1]++;
            assert.ok(play.chain.length>=2);
        }
        if(move?.feint){
            s[2]++;
            if(!move.lost) s[3]++;
            assert.equal(move.type,'dribble');
            assert.equal(play.chain.length,1);
            assert.ok(move.route.every(t=>t.n===move.runner));
            assert.equal(move.route[1].y,move.feint.y);
        }
        const technique = [release?.action,move?.feint?.action,play.control?.action,play.duel?.action,
            play.duel?.stumble && 'stumble',move?.jockey && 'jockey',play.aerial && 'aerial',play.kind==='throw-in' && 'throwIn'];
        for(const a of technique) if(a) actions[a]=(actions[a] || 0)+1;
        if(move?.firstTime){
            firstTime++;
            assert.equal(move.type,'cutback');
            assert.ok(!play.control);
        }
        if(!end?.flight) continue;
        const f=end.flight;
        assert.ok(Object.hasOwn(STRIKE_NAMES,f.style));
        assert.ok(f.pace>=11 && f.pace<=33 && f.height>0 && f.height<2.44);
        assert.equal(game.shotLog.at(-1).style,f.style);
        if(f.style==='chip'){
            assert.equal(move.type,'one-on-one');
            assert.ok(f.contactHeight>f.height && f.loft>14 && !end.weak);
        }
        if(f.style==='volley') assert.ok(end.shotType.endsWith('-volley'));
        if(f.style==='lowDrive') assert.ok(f.height<.4 && f.loft<.5 && !end.bar);
        if(f.style==='curl') assert.ok(f.spin>1);
        if(end.header) assert.equal(f.style,'header');
        if(end.type==='goal' && !end.cancelled) assert.equal(events.find(e=>e.type==='goal').style,f.style);
        styles[f.style]=(styles[f.style]||0)+1;
    }
    for(const side of ['team1','team2']){
        assert.deepEqual(['quickPasses','quickCompleted','feints','feintsWon'].map(k=>game.stats[k][side]),seen[side]);
    }
}
for(const key of Object.keys(STRIKE_NAMES)) assert.ok(styles[key],key);
for(const key of Object.keys(BALL_ACTIONS)) assert.ok(actions[key],key);
assert.ok(firstTime>0);
console.log('PASS 160 games, challenges, release decisions, footwork and shot physics', {styles,actions,firstTime,skilled,tired,wet});

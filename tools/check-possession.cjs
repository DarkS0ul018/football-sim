// node tools/check-possession.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:()=>null},
    window:{},location:{protocol:'http:'}});
for (const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file),{filename:file});
}
vm.runInThisContext(read('js/ui/matchstats.js'));
let seed = 74689;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
state.settings = {simMode:'realistic',gameMode:'simulator',mode:'league',teamType:'world'};
state.teams = ['Барселона','Арсенал'].map((name,i)=>new Team(i+1,name,'',86));
initSquads();
initPlayerStats();
const fixture = () => new MatchSimulation(new Match(1,...state.teams));
const sides = ['team1','team2'];
const passing = style => {
    seed = 3652;
    const sim=fixture(), t=sim.sides.team2;
    t.style=style;
    t.line=style==='pressing'?'high':'low';
    let covered=0, switches=0, backs=0, cuts=0, escapes=0, touches=0;
    for(let i=0;i<500;i++){
        sim.nextPossession=null;
        assert.ok(sim.positionalPlay('team1'));
        const play=sim.play;
        assert.equal(play.points.length,play.chain.length);
        for(const [j,l] of play.build.entries()){
            assert.equal(l.from.n,play.chain[j]);
            assert.notEqual(l.from.n,l.to.n);
            if(l.interception){
                assert.equal(play.end.defender,l.interception.n);
                assert.equal(sim.nextPossession,'team2');
                assert.equal(play.chain.length,j+1);
                cuts++;
            } else {
                assert.equal(l.to.n,play.chain[j+1]);
            }
            if(l.cover){
                assert.notEqual(l.cover.n,l.marker.n);
                assert.ok(l.cover.r>=l.marker.r);
                covered++;
            }
            if(l.escaped) escapes++;
            if(l.marker && l.to.r<l.from.r) backs++;
            if(l.switchPlay) switches++;
            touches++;
        }
    }
    assert.equal(escapes,sim.stats.pressExits.team1);
    const tests=sim.stats.pressTests.team1;
    assert.ok(escapes<=tests);
    return {tests,escapes,covered,switches,backs,cuts,touches};
};
const high=passing('pressing'), low=passing('defense');
console.table({high,low});
assert.ok(high.tests>low.tests);
assert.ok(high.switches>low.switches && high.switches<high.touches*.25);
assert.ok(high.covered && high.switches && high.backs && high.cuts && high.escapes<high.tests);

const counts={builds:0, coverStops:0, outlets:0, pickUps:0, aerial:0, ground:0, kept:0, lost:0,
    diagonal:0,twoVsOne:0,threeVsTwo:0,pass:0,shoot:0,press:0,track:0,screen:0,delay:0,drawn:0};
let last;
// Подстраховка за прессингующим защитником встречается редко на выходах 3 в 2.
for(let i=0;i<180;i++){
    const game=fixture();
    const seen={team1:0,team2:0};
    while(!game.isOver){
        game.step();
        const play=game.play;
        if(!play) continue;
        const {side,loose,move}=play;
        if(play.build) counts.builds++;
        if(play.build?.some(l=>l.switchPlay && !l.interception)) counts.diagonal++;
        if(play.overload){
            const {runs,backs,at,holder}=play.overload;
            assert.equal(backs.length,runs.length);
            assert.equal(new Set([holder,...runs.map(q=>q.n)]).size,runs.length+1);
            assert.equal(new Set(backs.map(q=>q.n)).size,backs.length);
            assert.ok(runs.every(q=>q.r<=at.r && Math.abs(q.y-at.y)>=9));
            counts[runs.length===1?'twoVsOne':'threeVsTwo']++;
            counts[play.choice.action]++;
            for(const q of backs) counts[q.action]++;
            if(backs.some(q=>runs.some(r=>r.decoy && r.n===q.mark))) counts.drawn++;
            if(play.end.intercepted) assert.equal(play.end.type,'tackle');
            else {
                assert.equal(play.end.shooter,play.choice.receiver ?? holder);
                if(play.choice.receiver) assert.equal(play.chain.at(-2),holder);
                if(play.end.blocker!=null) assert.ok(backs.some(q=>q.n===play.end.blocker));
            }
        }
        if(move?.cover?.won){
            assert.equal(play.end.defender,move.cover.n);
            counts.coverStops++;
        }
        if(play.press?.outlet) {
            const to=play.press.outlet, opp=otherSide(side);
            assert.ok(!play.press.won);
            assert.equal(game.nextPossession,opp);
            assert.equal(game.possessionStart(opp).n,to.n);
            assert.ok(game.passes[opp][play.end.defender+'>'+to.n]>0);
            counts.outlets++;
        }
        if(!loose) continue;
        counts.pickUps++;
        seen[loose.side]++;
        assert.ok(game.sides[loose.side].onPitch.some(p=>p.number===loose.player));
        if(loose.rival){
            assert.equal(loose.rival.side,otherSide(loose.side));
            counts[loose.rival.aerial?'aerial':'ground']++;
        }
        if(play.end.type==='cleared'){
            assert.equal(game.nextPossession,loose.side);
            assert.ok(!game.pendingRebound);
            counts[side===loose.side?'kept':'lost']++;
        }
        const start=game.possessionStart(loose.side);
        assert.equal(start.n,loose.player);
        assert.equal(start.r,side===loose.side?loose.r:100-loose.r);
    }
    assert.deepEqual(game.stats.secondBalls,seen);
    if(last){
        const combined=combinedView([last,game]);
        for(const key of ['pressTests','pressExits','secondBalls','quickPasses','quickCompleted','feints','feintsWon']) for(const side of sides){
            assert.equal(combined.stats[key][side],last.stats[key][side]+game.stats[key][side]);
        }
    }
    last=game;
}
console.log(counts);
assert.ok(Object.values(counts).every(n=>n>0));
console.log('PASS escape routes, cover, possession, clearances, second balls and aggregate stats');

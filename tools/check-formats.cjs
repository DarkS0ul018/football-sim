// node tools/check-formats.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
Object.assign(global, {
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null }, window: {}, location: { protocol: 'http:' }
});
for (const [, file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g)) {
    vm.runInThisContext(read(file), { filename: file });
}
vm.runInThisContext(read('js/ui/matchstats.js'), { filename: 'matchstats.js' });
let seed = 19342;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

function create(size){
    state.settings={simMode:'realistic',gameMode:'simulator',mode:'friendly',teamType:'all',quickMatch:true,formatSize:size};
    state.teams=['Барселона','Реал Мадрид'].map((name,i)=>new Team(i+1,name,'',88));
    initSquads();initPlayerStats();
    return new MatchSimulation(new Match(1,...state.teams));
}
for(const size of [5,7,8,11]){
    const sim=create(size),s=sim.sides.team1;
    const {half,shapes}=sim.format;
    assert.equal(s.onPitch.length,size);
    for(const shape of Object.keys(shapes)){
        assert.ok(sim.reshape('team1',shape));
        assert.equal(s.onPitch.filter(p=>p.position==='GK').length,1);
    }
    if(size===8){
        assert.equal(sim.format.mark,10);assert.ok(inPenaltyArea({r:83,y:50}));assert.ok(!inPenaltyArea({r:82,y:50}));
    }
    const out=s.onPitch.find(p=>p.position!=='GK');
    const sub=sim.bestBenchFor('team1',out);
    assert.ok(sim.substitute('team1',out,sub));
    const again=s.bench.find(p=>p.number===out.number);
    assert.equal(!!again,size!==11);
    if(again)assert.ok(sim.substitute('team1',s.onPitch.find(p=>p.number===sub.number),again));
    if(size===5){
        const red=s.onPitch.find(p=>p.position==='MID');
        sim.sendOff('team1',red,'Тест');
        sim.minute=1;sim.restoreStrength('team1');assert.equal(s.onPitch.length,4);
        sim.minute=2;sim.restoreStrength('team1');assert.equal(s.onPitch.length,5);
        assert.ok(!s.onPitch.concat(s.bench).some(p=>p.number===red.number));
        const game=create(5);
        assert.ok(game.requestTimeout('team1'));
        assert.ok(!game.requestTimeout('team1'));
        game.futsalRestart({type:'throw-in',location:{r:35,y:0},side:'team1'});
        assert.equal(game.breaks.team1,'used');
        const random=Math.random;
        Math.random=()=>.999;
        game.sides.team2.style='pressing';
        const changed=game.futsalRestart({type:'throw-in',location:{r:35,y:0},side:'team1'});
        Math.random=random;
        assert.equal(changed.side,'team2');assert.equal(changed.location.r,65);
        game.halfFouls.team2=5;
        const p=game.sides.team1.onPitch[3],spot={r:60,y:50};
        game.startPlay('team1','keep',[p],spot);
        game.foul('team1',p,spot);
        assert.ok(game.pendingRestart.noWall);
        game.step();assert.equal(game.play.restart.mode,'direct');assert.notEqual(game.play.end.type,'wall');
    }
    let goals=0,fouls=0;
    const rounds=Number(process.env.SIM_COUNT||100);
    for(let i=0;i<rounds;i++){
        const g=create(size);
        let count=0;
        while(!g.isOver){
            g.step();
            assert.ok(++count<1500);
            for(const t of Object.values(g.sides)){
                const active=t.onPitch.concat(t.bench);
                assert.ok(t.onPitch.length<=size);
                assert.equal(new Set(active.map(q=>q.number)).size,active.length);
                assert.ok(t.sentOff.every(q=>!active.some(p=>p.number===q.number)));
            }
        }
        assert.equal(g.minute,half*2);
        assert.equal(g.events.filter(e=>e.type==='half'&&e.periodEnd===half).length,1);
        assert.ok(Number.isFinite(g.score.t1+g.score.t2));
        if(size<11)assert.equal(g.stats.offsides.team1+g.stats.offsides.team2,0);
        if(size===5)assert.equal(g.events.filter(e=>e.type==='stoppage').length,0);
        assert.equal(g.playerRatings().length,new Set(g.playerRatings().map(p=>p.side+'-'+p.number)).size);
        goals+=g.score.t1+g.score.t2;fouls+=g.stats.fouls.team1+g.stats.fouls.team2;
    }
    console.log('PASS',size,rounds,'games, avg goals',goals/rounds,'fouls',fouls/rounds);
}
state.settings.quickMatch=false;state.settings.formatSize=5;
assert.equal(gameFormat().size,11);

// Проверяем весь путь до чемпиона, включая смену этапа и двусторонние встречи.
const pool=['Барселона','Реал Мадрид','Ливерпуль','Арсенал','Челси','Интер','Милан','Бавария'].map(name=>({name,rating:86,emoji:''}));
for(const size of [5,7,8]){
    const extra=create(size);
    extra.allowExtraTime=true;
    extra.minute=extra.format.regulation;
    extra.halfFouls.team2=5;
    extra.endOfPeriod();
    assert.equal(extra.maxMinute,extra.minute+10);
    if(size===8){
        extra.events.push({type:'goal',minute:53},{type:'goal',minute:57});
        assert.equal(extra.stoppageFor(65),0);
        extra.events.push({type:'goal',minute:61},{type:'injury',minute:64});
        assert.equal(extra.stoppageFor(65),1);
    }
    if(size===5){
        assert.ok(!extra.requestTimeout('team1'));
        const p=extra.sides.team1.onPitch[2],spot={r:55,y:50};
        extra.startPlay('team1','keep',[p],spot);
        extra.foul('team1',p,spot);
        assert.equal(extra.pendingRestart.noWall,true);
        assert.deepEqual(extra.pendingRestart.location,{r:75,y:50});
        const area=create(5);
        area.halfFouls.team2=5;
        const q=area.sides.team1.onPitch[2],inside={r:95,y:50};
        area.startPlay('team1','keep',[q],inside);
        area.foul('team1',q,inside);
        assert.equal(area.pendingRestart.type,'penalty');
    }
    let count=0,rotations=0,extraPlayed=0;
    for(const mode of ['league','knockout','groups','leaguePlayoff']){
        createTournament({formatSize:size,mode,teamType:'world',count:8,gameMode:'simulator',
            simMode:'realistic',groupLegs:1,playoffLegs:2,playoffSize:4},pool);
        assert.equal(gameFormat().size,size);
        assert.ok(state.settings.title.includes(size+'×'+size));
        assert.equal(competitionOfSettings(state.settings),'');
        for(const t of state.teams)assert.equal(getSquad(t).lineup.length,size);
        const plan=tournamentSchedule();
        for(let item=plan.next();;item=plan.next()){
            if(item.done){assert.ok(item.value);break;}
            const m=item.value;
            assert.equal(m.formatSize,size);
            const test=new MatchSimulation(m);
            if(count===0){
                let steps=0;
                while(!test.isOver){
                    test.step();assert.ok(++steps<3000);
                    for(const s of Object.values(test.sides)){
                        const numbers=[...s.onPitch,...s.bench,...s.sentOff].map(p=>p.number);
                        assert.equal(new Set(numbers).size,numbers.length);
                        assert.ok(s.onPitch.length<=size);
                    }
                }
                rotations=test.sides.team1.subsUsed+test.sides.team2.subsUsed;
                assert.ok(rotations>=4);
                // Финальный счёт изолированной проверки не входит в турнир.
                m.score1=m.score2=0;m.leg1={t1:0,t2:0};m.currentLeg=1;
            }
            autoSimulateMatch(m);count++;
            assert.ok(m.isFinished);
            if(m.extraTime)extraPlayed++;
            const copy=deserializeMatch(serializeMatch(m),id=>state.teams.find(t=>t.id===id));
            assert.equal(copy.formatSize,size);
        }
    }
    console.log('PASS',size,'4 competitions, fixtures',count,'extra time',extraPlayed,'rotations in first game',rotations);
}

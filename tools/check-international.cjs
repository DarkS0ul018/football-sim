// node tools/check-international.cjs [--live] — полный цикл с движком матча.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const memory=new Map();
Object.assign(global,{localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
    document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
const read=file=>fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
let seed=6565;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
applyCustomData();
const all=Object.values(CONFEDS).flat();
assert.equal(new Set(all).size,211);
assert.equal(all.length,211);
assert.equal(new Set(all.map(teamShort)).size,211);
for(const n of all) {
    assert.match(teamShort(n),/^[А-ЯЁA-Z]{2,4}$/u,n);
    assert.ok(NATIONS[n].kit.every(color=>/^#[0-9a-f]{6}$/i.test(color)),n);
    const squad=buildBaseRoster(n,ratingOf(n));
    assert.equal(squad.filter(p=>p.starter).length,11,n);
    assert.equal(new Set(squad.map(p=>p.name)).size,squad.length,n);
    assert.equal(new Set(squad.map(p=>p.number)).size,squad.length,n);
    assert.ok(squad.every(p=>Number.isFinite(p.rating+p.age)),n);
}
const linked=new Map();
for(const team of all) for(const [name,id] of playerLinks.get(team)){
    assert.ok(!linked.has(id),name+' в двух сборных');
    linked.set(id,registeredPlayer(team,name));
}
assert.equal(linked.size,1107);
for(const [country,club,name] of [
    ['Россия','Монако','Александр Головин'],['Россия','Зенит','Максим Глушенков'],
    ['Россия','Зенит','Александр Соболев'],['Россия','Локомотив','Александр Сильянов'],
    ['Шотландия','Севилья','Robbie Ure'],['Ирландия','Брентфорд','Caoimhín Kelleher'],
    ['Буркина-Фасо','Лорьян','Arsène Kouassi']
]){
    const national=registeredPlayer(country,name),local=registeredPlayer(club,name);
    assert.ok(national?.id&&local?.id,name);
    assert.equal(national.id,local.id,name);
    assert.equal(national.birthDate,local.birthDate,name);
}
{
    const previous={teams:state.teams,squads:state.squads};
    state.teams=[new Team(1,'Россия'),new Team(2,'Испания')];
    initSquads();
    const {onPitch,bench}=new MatchSimulation(new Match(1,...state.teams,1,'friendly')).sides.team1;
    for(const name of ['Александр Головин','Максим Глушенков','Александр Соболев'])
        assert.equal([...onPitch,...bench].filter(p=>p.name===name).length,1,name);
    Object.assign(state,previous);
}
for(const [team,roster] of registeredPlayerIndex) {
    if(NATIONS[team])continue;
    for(const player of roster.values()) {
        const national=linked.get(player.id);
        if(!national)continue;
        assert.equal(national.birthDate,player.birthDate);
        assert.equal(national.rating,player.rating);
        linked.delete(player.id);
    }
}
assert.equal(linked.size,0);
const get=t=>buildBaseRoster(t,ratingOf(t)).find(p=>p.name==='Ламин Ямаль');
for(const [team,rating,num] of [['Барселона',98,79],['Испания',88,77],['Барселона',94,79]]){
    const d=defaultTeamInfo(team)||{...DEFAULT_DATA.nations[team],type:'national'};
    assert.ok(saveTeamOverride(team,{...d,playerRatings:{'Ламин Ямаль':rating},playerNumbers:{'Ламин Ямаль':num}}));
    applyCustomData();
    for(const t of ['Барселона','Испания'])assert.equal(get(t).rating,rating);
    assert.equal(get(team).number,num);
    assert.notEqual(get('Испания').number,get('Барселона').number);
}
assert.equal(get('Барселона').playerId,get('Испания').playerId);
console.log('PASS 211 squads and two-way player ratings');
const legacy=createSeries('nations','simulator');
delete legacy.calendar;
Object.assign(legacy,{cycle:'wc',phase:'qual',year:2030});
assert.ok(writeSeries(legacy));
assert.equal(readSeries(legacy.id).calendarIndex,4);
legacy.phase='playoffs';
assert.ok(writeSeries(legacy));
assert.equal(readSeries(legacy.id).calendar,undefined);
let games=0,stages=0;
function playStage(s,live=false) {
    const {settings,names,user}=seriesStage(s);
    assert.equal(names.length,new Set(names).size);
    createTournament(settings,names.map(name=>({name,rating:ratingOf(name),emoji:''})),user);
    if(settings.nationsLeague)assert.equal(getHomeSide(state.matches[0],1),'team1');
    if(settings.teamType==='worldcup'&&!settings.stageOnly) {
        assert.equal(getHomeSide(state.matches[0],1),null);
        assert.equal(names.length,48);
        for(const group of state.groups) {
            assert.equal(group.length,4);
            for(const z in CONFEDS)assert.ok(group.filter(t=>confedOf(t.name)===z).length<=(z==='UEFA'?2:1));
        }
    }
    for(let i=0;i<9;i++){
        assert.ok(state.matches.length);
        for(const m of state.matches){
            if(live)autoSimulateMatch(m);
            else {m.leg1.t1=1;completeMatch(m,m.team1);}
            games++;
        }
        if(advanceStage())break;
        if(settings.nationsLeague){
            const q=state.matches.length===4;
            assert.equal(getHomeSide(state.matches[0],1),q?'team1':null);
            assert.equal(getHomeSide(state.matches[0],2),q?'team2':null);
            assert.ok(state.matches.every(m=>m.legs===(q?2:1)));
            if(q)for(const m of state.matches)assert.ok(!state.groups.some(g=>g.includes(m.team1)&&g.includes(m.team2)));
        }
    }
    assert.ok(state.champion);
    if(settings.nationsLeague){
        assert.ok(state.matches.some(m=>m.isThirdPlace));
        assert.equal(new Set(state.settings.nextDivisions.flat()).size,54);
    }
    seriesFinishStage(s);stages++;
}
for(const zone in CONFEDS) {
    const s=createSeries('worlds','career',confedMembers(zone).at(-1));
    for(let i=0;i<12 && !s.history.length;i++)playStage(s);
    assert.equal(s.history.length,1,zone);
    assert.equal(s.year,2034);
    console.log('PASS qualification',zone);
}
for(const series of ['euros','unl','copa','nations']){
    const s=createSeries(series,'simulator');
    const target=series==='nations'?5:2;
    for(let i=0;i<25&&s.history.length<target;i++)playStage(s,series==='nations'&&process.argv.includes('--live'));
    assert.equal(s.history.length,target);console.log('PASS',s.history.map(h=>h.title));
}
const league=createSeries('eng','simulator');
for(let i=0;i<12;i++){
    const last=league.previousOpening;
    playStage(league);
    if(last)assert.ok(last.every(pair=>!league.previousOpening.includes(pair)));
    const home=state.matches.map(m=>m.team1.name+'|'+m.team2.name);
    assert.equal(new Set(home).size,380);
    for(let day=1;day<=38;day++)assert.equal(new Set(state.matches.filter(m=>m.matchday===day).flatMap(m=>[m.team1,m.team2])).size,20);
}
const src=read('js/ui/setup.js');
vm.runInThisContext(src.slice(src.indexOf('function hallRanking'),src.indexOf('function renderHall()')));
global.escapeHtml=String;
global.archiveTeamLabel=t=>t.name;
assert.ok(hallRanking({titles:{Арсенал:2}},'titles').includes('Арсенал'));
console.log('PASS titles, 12 league seasons',{games,stages});

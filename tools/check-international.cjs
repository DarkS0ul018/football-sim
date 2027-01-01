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
const secondTeams=Object.values({...SECOND_ROSTERS,...QUALIFYING_ROSTERS}).flatMap(([,rows])=>rows);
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
    const rows=INTERNATIONAL_ROSTERS[n][2];
    assert.equal(squad.length,rows.length,n);
    const numbers=rows.map(row=>row[3]).filter(num=>num!=null);
    assert.equal(new Set(numbers).size,numbers.length,n);
    for(const [line,name,birthDate,number,id,role,caps,goals,assessment] of rows){
        const label=n+' / '+name;
        const p=squad.find(player=>player.name===name);
        assert.ok(p,label);
        assert.equal(p.position,{GK:'GK',DF:'DEF',MF:'MID',FW:'FWD'}[line],label);
        assert.equal(PLAYER_POSITIONS[p.positionDetail]?.[0],LINE_KEYS[p.position],label);
        if(role)assert.equal(PLAYER_POSITIONS[role]?.[0],LINE_KEYS[p.position],label);
        const matches=!id&&birthDate?secondTeams.filter(r=>r[1]===name&&r[2]===birthDate):[];
        const linkedId=matches.length===1?matches[0][0]:id;
        assert.equal(p.playerId,linkedId,label);
        if(matches.length===1)assert.equal(p.rating,matches[0][5],label);
        assert.equal(p.birthDate,birthDate,label);
        if(birthDate)assert.equal(new Date(birthDate).toISOString().slice(0,10),birthDate,label);
        assert.equal(p.age,birthDate?ageOnDate(birthDate):null,label);
        for(const count of [caps,goals])assert.ok(count==null||Number.isInteger(count)&&count>=0,label);
        assert.ok(Number.isInteger(p.rating)&&p.rating>=40&&p.rating<=99,label);
        if(!linkedId)assert.equal(p.rating,assessment??internationalRating(INTERNATIONAL_ROSTERS[n][1],line,caps,goals),label);
    }
}
assert.equal(ageOnDate('2000-10-04',new Date(2026,9,3)),25);
assert.equal(ageOnDate('2000-10-04',new Date(2026,9,4)),26);
assert.equal(registeredPlayer('Мальта','Rashed Al-Tumi').birthDate,'2000-10-04');
assert.equal(registeredPlayer('Непал','Yogesh Gurung').position,'DM');
assert.equal(registeredPlayer('Макао','Nuno Pereira').birthDate,'1997-11-22');
assert.equal(registeredPlayer('Самоа','Paul Taupau').birthDate,'2001-01-31');
assert.equal(registeredPlayer('Малайзия','Safawi Rasid').position,'RM');
assert.equal(INTERNATIONAL_ROSTERS['Малайзия'][2].length,23);
assert.ok(!registeredPlayer('Малайзия','Nooa Laine'));
assert.equal(registeredPlayer('Танзания','Yona Amosi').position,'GK');
assert.ok(!registeredPlayer('Танзания','Yonna Geoffrey'));
assert.equal(registeredPlayer('Чад','Franky Tchaouna').position,'CM');
assert.equal(registeredPlayer('Чад','Franck Tchaouna').position,'CF');
assert.notEqual(registeredPlayer('Мальдивы','Ahmed Aiham').birthDate,
    registeredPlayer('Мальдивы','Ahmed Aiham (Мазия)').birthDate);
assert.ok(internationalRating(74,'FW',48,22)>internationalRating(74,'FW',48,1));
assert.ok(internationalRating(74,'MF',48,0)>internationalRating(74,'MF',1,0));
assert.equal(internationalRating(74,'GK',48,0),internationalRating(74,'GK',48,22));
const linked=new Map();
for(const team of all) for(const [name,id] of playerLinks.get(team)){
    assert.ok(!linked.has(id),name+' в двух сборных');
    linked.set(id,registeredPlayer(team,name));
}
assert.equal(linked.size,1122+193+203);
for(const [country,club,name] of [
    ['Франция','Вольфсбург','Saël Kumbedi'],
    ['Россия','Монако','Александр Головин'],['Россия','Зенит','Максим Глушенков'],
    ['Россия','Зенит','Александр Соболев'],['Россия','Локомотив','Александр Сильянов'],
    ['Шотландия','Севилья','Robbie Ure'],['Ирландия','Брентфорд','Caoimhín Kelleher'],
    ['Буркина-Фасо','Лорьян','Arsène Kouassi'],
    ['Испания','Тоттенхэм','Педро Порро'],['Грузия','Хетафе','Саба Сазонов'],
    ['Чехия','Виктория Пльзень','Филип Пребсл'],['Коморы','Гамбург','Вармед Омари']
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
if(process.argv.includes('--live')){
    const previous={teams:state.teams,squads:state.squads};
    for(let i=0;i<all.length;i+=2){
        state.teams=[new Team(1,all[i]),new Team(2,all[(i+1)%all.length])];
        initSquads();
        const sim=new MatchSimulation(new Match(i+1,...state.teams,1,'friendly'));
        for(const [index,side] of [sim.sides.team1,sim.sides.team2].entries()){
            const n=state.teams[index].name;
            const selected=[...side.onPitch,...side.bench];
            assert.equal(side.onPitch.length,11,n);
            assert.equal(new Set(selected.map(p=>p.name)).size,selected.length,n);
            assert.ok(selected.every(p=>registeredPlayer(n,p.name)),n);
        }
    }
    Object.assign(state,previous);
    console.log('PASS matchday selection in 211 national teams');
}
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

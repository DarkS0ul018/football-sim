// Лига наций 2026/27. Первый розыгрыш использует жеребьёвку УЕФА.
// В следующих сезонах состав лиг определяется результатами на поле.
const UNL_GROUPS = [
    ['Франция','Италия','Бельгия','Турция'],['Германия','Нидерланды','Сербия','Греция'],
    ['Испания','Хорватия','Англия','Чехия'],['Португалия','Дания','Норвегия','Уэльс'],
    ['Шотландия','Швейцария','Словения','Северная Македония'],['Венгрия','Украина','Грузия','Северная Ирландия'],
    ['Израиль','Австрия','Ирландия','Косово'],['Польша','Босния и Герцеговина','Румыния','Швеция'],
    ['Албания','Финляндия','Беларусь','Сан-Марино'],['Черногория','Армения','Кипр','Латвия'],
    ['Казахстан','Словакия','Фарерские острова','Молдова'],['Исландия','Болгария','Эстония','Люксембург'],
    ['Гибралтар','Мальта','Андорра'],['Литва','Азербайджан','Лихтенштейн']
];
NATION_CUPS.unl={title:'Лига наций УЕФА',icon:'🏳️',count:54,names:UNL_GROUPS.flat(),mode:'groups'};
DEFAULT_DATA.cups.unl=[...NATION_CUPS.unl.names];
function divisionLabel(index) {return 'ABCD'[Math.floor(index/4)]+(index%4+1);}
function nationsSlots(reset=false) {
    const original=UNL_GROUPS.flat().map(shownNameOf);
    const order=reset?null:readCustomData().nationsOrder;
    const pool=new Set((reset?original:NATION_CUPS.unl.names).filter(n=>Object.hasOwn(NATIONS,n)));
    const slots=original.map((name,i)=>{
        const n=Array.isArray(order)&&typeof order[i]==='string'?shownNameOf(order[i]):name;
        return pool.delete(n)?n:'';
    });
    const extra=[...pool];
    return slots.map(n=>n||extra.shift()||'');
}
function nationsGroups() {
    const slots=nationsSlots();
    if(slots.includes('')||NATION_CUPS.unl.names.length!==54)throw Error('Для Лиги наций выберите ровно 54 сборные.');
    let start=0;
    return UNL_GROUPS.map(g=>slots.slice(start,start+=g.length));
}
function saveNationsSlots(slots) {
    if(slots.length!==54||new Set(slots).size!==54||slots.some(n=>!Object.hasOwn(NATIONS,n)))return false;
    const data=readCustomData(),current=effectiveTeams();
    const before=new Set(NATION_CUPS.unl.names);
    for(const n of new Set([...before,...slots])){
        if(before.has(n)===slots.includes(n))continue;
        const key=originalTeamName(n);
        const cups=Object.keys(NATION_CUPS).filter(k=>k==='unl'?slots.includes(n):NATION_CUPS[k].names.includes(n));
        data.teams[key]={...current[key],type:'national',cups};
    }
    data.nationsOrder=slots.map(originalTeamName);
    if(!writeCustomData(data))return false;
    applyCustomData();
    return true;
}
function leagueOfNationsSettings(groups=nationsGroups()) {
    return {mode:'groups',teamType:'unl',competitionId:'unl',title:'Лига наций УЕФА',nationsLeague:true,
        groupLegs:2,playoffLegs:1,presetGroups:groups,count:54,simMode:'realistic',teamPick:'random'};
}
function nationsQuarterFinals() {
    const groups=state.groups.map(g=>sortGroup([...g]));
    const move = [], changes=[];
    const swap=(a,b)=>{move.push([a.name,b.name]);changes.push(b.name+' ↑ · '+a.name+' ↓');};
    const tie=(a,b)=>{if(quickTie(b.name,a.name).winner===b.name) swap(a,b);};
    for (const i of [0,4]) {
        const lower=shuffle(groups.slice(i+4,i+8));
        groups.slice(i,i+4).forEach((g,k)=>{swap(g[3],lower[k][0]);tie(g[2],lower[k][1]);});
    }
    const last=groups.slice(8,12).map(g=>g[3]).sort(compareAcrossGroups);
    const bottom=shuffle(groups.slice(12));
    bottom.forEach((g,i)=>{swap(last[i+2],g[0]);tie(last[i],g[1]);});
    const next=groups.map(g=>g.map(t=>t.name));
    for(const [a,b] of move) {
        const high=next.find(g=>g.includes(a)),low=next.find(g=>g.includes(b));
        high[high.indexOf(a)]=b;low[low.indexOf(b)]=a;
    }
    state.settings.nextDivisions=[0,4,8,12].flatMap(i=>seedGroups(next.slice(i,i+4).flat(),i===12?2:4));
    state.settings.divisionChanges=changes;
    state.settings.groupWinners=[0,4,8,12].flatMap(i=>groups.slice(i,i+4).map(g=>g[0]).sort(compareAcrossGroups).map(t=>t.name));
    const a=groups.slice(0,4);
    let rivals=shuffle(a);
    // Переставляем совпавших соперников, чтобы в четвертьфинале не было повторов своей группы.
    for(let i=0;i<4;i++)if(rivals[i]===a[i]){
        const j=(i+1)%4; [rivals[i],rivals[j]]=[rivals[j],rivals[i]];
    }
    return a.map((g,i)=>[rivals[i][1],g[0]]);
}

function startInternationalCycle(s,index) {
    s.calendarIndex=index;
    s.cycle=s.calendar[index];
    s.phase=['unl','copa'].includes(s.cycle)?'final':'qual';
    s.pending=null;
    s.path=null;
}
function worldRegion(s) {return confedOf(s.userTeam || '') || s.region || 'UEFA';}
function copaParticipants(s) {
    const {names,count}=NATION_CUPS.copa;
    const pool=uniqueSeriesNames(names.filter(n=>NATIONS[n]));
    if(pool.length<=count)return pool;
    const ranked=byRating(pool);
    if(pool.includes(s.userTeam))ranked.unshift(...ranked.splice(ranked.indexOf(s.userTeam),1));
    return ranked.slice(0,count);
}
function internationalLabel(s) {
    const label=cycleTitle(s);
    if(s.phase==='final')return label;
    if(s.phase==='interSemi')return label+' · межконтинентальные полуфиналы';
    if(s.phase==='interFinal')return label+' · межконтинентальные финалы';
    if(s.cycle==='euro')return label+(s.phase==='qual'?' · отбор':' · стыки');
    const region=worldRegion(s);
    const first={UEFA:'Групповой отбор',CAF:'Групповой отбор',CONMEBOL:'Общая таблица'};
    return label+' · '+CONFED_NAMES[region]+' · '+(s.path?.label||first[region]||'Предварительный раунд');
}
function regionalGroups(names,count,label,places,rule,legs=2) {
    return {groups:seedGroups(names,count),label,places,rule,legs};
}
function regionalPairs(pairs,label,outcome='выходит в следующий раунд отбора',legs=1) {
    return {pairs,label,outcome,legs};
}
function firstRegionalRound(c) {
    const teams=byRating(confedMembers(c));
    if(c==='UEFA')return regionalGroups(teams,12,'Групповой отбор',1,'12 победителей групп проходят напрямую. Вторые места и 4 сборные по итогам Лиги наций играют в стыках.');
    if(c==='CAF')return regionalGroups(teams,9,'Групповой отбор',1,'9 победителей групп проходят напрямую. Четыре лучших вторых места играют за выход в межконтинентальные стыки.');
    if(c==='CONMEBOL')return regionalGroups(teams,1,'Общая таблица',6,'Первые шесть выходят на ЧМ. Седьмая сборная играет в межконтинентальных стыках.');
    const n={AFC:26,CONCACAF:25,OFC:7}[c];
    return {...regionalPairs(seededPairs(teams.slice(n)),'Предварительный раунд','проходит дальше',c==='OFC'?1:2),bye:teams.slice(0,n)};
}
function leaders(tables,rank) {return sortAcross(tables.map(t=>t[rank]).filter(Boolean)).map(t=>t.name);}
function worldStep(c,p,tables,winners,leagueWinners=[]) {
    const done=(direct,contenders=[])=>({direct,contenders});
    const finish='выходит на чемпионат мира', inter='выходит в межконтинентальные стыки';
    const stage=p.stage||0;
    const advance=(next,data={})=>({...next,...data,stage:stage+1});
    const place=i=>leaders(tables,i);
    if(c==='CONMEBOL')return done(tables[0].slice(0,6).map(t=>t.name),place(6));
    if(c==='UEFA') {
        if(!stage) {
            const direct=place(0),second=place(1);
            const rest=uniqueSeriesNames([...leagueWinners,...byRating(tables.flatMap(t=>t.slice(2).map(q=>q.name)))])
                .filter(name=>tables.some(t=>t.slice(2).some(q=>q.name===name))).slice(0,4);
            const low=shuffle(second.slice(8)),extra=shuffle(rest);
            const pairs=second.slice(0,4).flatMap((t,i)=>[[t,extra[i]],[second[i+4],low[i]]]);
            return advance(regionalPairs(pairs,'Полуфиналы стыков'),{through:direct});
        }
        if(stage===1)return advance(regionalPairs([0,2,4,6].map(i=>winners.slice(i,i+2)),'Финалы стыков',finish),{through:p.through});
        return done([...p.through,...winners]);
    }
    if(c==='CAF'){
        if(!stage)return advance(regionalPairs(seededPairs(place(1).slice(0,4)),'Полуфиналы стыков'),{through:place(0)});
        if(stage===1)return advance(regionalPairs([winners],'Финал стыков',inter),{through:p.through});
        return done(p.through,winners);
    }
    if(c==='OFC') {
        if(!stage)return advance(regionalPairs([winners],'Финал предварительного раунда'),{bye:p.bye});
        if(stage===1)return advance(regionalGroups([...p.bye,...winners],2,'Групповой отбор',2,'Две лучшие сборные каждой группы выходят в полуфиналы.',1));
        if(stage===2)return advance(regionalPairs(tables.map((g,i)=>[g[0].name,tables[1-i][1].name]),'Полуфиналы'));
        if(stage===3)return advance(regionalPairs([winners],'Финал Океании',finish));
        return done(winners,p.pairs[0].filter(t=>!winners.includes(t)));
    }
    if(c==='CONCACAF'){
        if(!stage)return advance(regionalGroups([...p.bye,...winners],6,'Второй раунд',2,'Две лучшие сборные из каждой группы выходят в решающий раунд.',1));
        if(stage===1)return advance(regionalGroups([...place(0),...place(1)],3,'Решающий раунд',2,'Первые две команды каждой группы проходят на ЧМ. Две лучшие третьи играют в стыках.'));
        return done([...place(0),...place(1)],place(2).slice(0,2));
    }
    if(!stage)return advance(regionalGroups([...p.bye,...winners],9,'Второй раунд',2,'Первые две команды каждой группы проходят в третий раунд.'));
    if(stage===1)return advance(regionalGroups([...place(0),...place(1)],3,'Третий раунд',2,'Первые две выходят на ЧМ, третьи и четвёртые играют в четвёртом раунде.'));
    if(stage===2)return advance(regionalGroups([...place(2),...place(3)],2,'Четвёртый раунд',1,'Победители выходят на ЧМ. Вторые места играют стыки.',1),{through:[...place(0),...place(1)]});
    if(stage===3)return advance(regionalPairs([place(1)],'Азиатские стыки',inter,2),{through:[...p.through,...place(0)]});
    return done(p.through,winners);
}
function simulateRegion(c,leagueWinners) {
    let path=firstRegionalRound(c);
    while(!path.direct){
        const tables=path.groups?.map(g=>quickTable(g,path.legs));
        const winners=path.pairs?.map(([a,b])=>{
            if(path.legs===2)return quickTie(a,b).winner;
            const [x,y]=quickMatch(a,b);
            return x===y ? (Math.random()<.5?a:b) : x>y?a:b;
        });
        path=worldStep(c,path,tables,winners,leagueWinners);
    }
    return path;
}
function internationalStage(s,make) {
    const title=internationalLabel(s);
    if(s.cycle==='unl') {
        const settings=leagueOfNationsSettings(s.nextDivisions);
        return make(settings.presetGroups.flat(),settings,title);
    }
    const euro=s.cycle==='euro',teamType=euro?'euro':s.cycle==='copa'?'copa':'worldcup';
    if(s.phase==='final'){
        const names=s.pending?.qualified||copaParticipants(s);
        const groups=teamType==='worldcup'?worldFinalGroups(names):seedGroups(names,names.length/4);
        return make(names,{mode:'groups',teamType,presetGroups:groups,groupLegs:1,playoffLegs:1},title);
    }
    const path=s.path || (euro?regionalGroups(confedMembers('UEFA'),10,'Отбор',2,'Первые две сборные каждой группы выходят на ЧЕ. Восемь лучших третьих мест играют стыки.'):firstRegionalRound(worldRegion(s)));
    const settings={mode:path.groups?'groups':'knockout',stageOnly:true,teamType,qualConfed:euro?'UEFA':worldRegion(s),
        qualRule:path.rule,qualPlaces:path.places,qualOutcome:path.outcome,roundPath:path,presetGroups:path.groups,presetPairs:path.pairs,
        groupLegs:path.legs,playoffLegs:path.legs,pairsTitle:path.label};
    return make((path.groups||path.pairs).flat(),settings,title);
}
function internationalPlaces() {
    const result={};
    state.groups.forEach((group,i)=>{
        const slots=state.settings.nationsLeague?(i<4?2:1):state.settings.qualPlaces;
        sortGroup([...group]).slice(0,slots).forEach((team,k)=>result[team.id]=k?'runner':'winner');
    });
    return result;
}
// Один представитель конфедерации в группе, для УЕФА максимум два.
// Сначала заполняем каждую группу европейской командой, затем наименее заполненные группы.
function worldFinalGroups(names) {
    const groups=Array.from({length:12},()=>[]);
    for(const c of ['UEFA','CAF','AFC','CONCACAF','CONMEBOL','OFC']){
        const order=shuffle(groups).sort((a,b)=>a.length-b.length);
        const pool=shuffle(names.filter(n=>confedOf(n)===c));
        pool.forEach((t,i)=>order[i%12].push(t));
    }
    return shuffle(groups);
}
function finishInternationalStage(s) {
    const title=internationalLabel(s), lines=[];
    const note=(icon,text)=>lines.push({icon,text});
    const end=()=>s.last={title,lines};
    if(s.phase==='final') {
        note('🏆','Победитель — '+state.champion.name+'.');
        if(s.userTeam && state.teams.some(t=>t.name===s.userTeam))note('🎽',s.userTeam+' · '+userResultText());
        if(s.cycle==='unl'){
            s.leagueWinners=state.settings.groupWinners;
            s.nextDivisions=state.settings.nextDivisions;
            note('↕️','Повышение и вылет с учётом автоматических стыков — '+state.settings.divisionChanges.join(', '));
        }
        s.history.unshift({title,lines:lines.map(l=>l.icon+' '+l.text)});
        const index=(s.calendarIndex+1)%s.calendar.length;
        s.year+=s.calendar.length>1 ? [1,1,0,1,1][index] : s.cycle==='unl'?2:4;
        s.season++;
        startInternationalCycle(s,index);
        return end();
    }
    const p=state.settings.roundPath;
    const tables=p.groups?stateGroupTables():null;
    const ties=p.pairs?stateTieResults():[];
    const winners=ties.map(t=>t.winner);
    ties.forEach(t=>note('⚔️',t.text+' · '+t.winner));
    const setFinal=qualified=>{
        if(new Set(qualified).size!==NATION_CUPS[state.settings.teamType].count)throw new TournamentFormatError('Проверьте участников отбора');
        s.pending={qualified};s.phase='final';s.path=null;
        if(s.userTeam)note('🎽',s.userTeam+(qualified.includes(s.userTeam)?' проходит в финальный турнир':' не прошла отбор'));
    };
    if(s.cycle==='euro') {
        if(tables){
            const direct=[...leaders(tables,0),...leaders(tables,1)];
            note('✅','Прямые путёвки — '+direct.join(', '));
            s.path={...regionalPairs(seededPairs(leaders(tables,2).slice(0,8)),'Стыковые матчи','выходит на чемпионат Европы',2),through:direct};
            s.phase='playoffs';
        }else setFinal([...p.through,...winners]);
    } else if(s.phase==='interSemi'){
        s.path=regionalPairs(winners.map((n,i)=>[p.seeds[i],n]),'Финалы стыков','выходит на чемпионат мира');
        s.phase='interFinal';
    } else if(s.phase==='interFinal'){
        setFinal([...s.pending.qualified,...winners]);
    } else {
        const region=worldRegion(s);
        const next=worldStep(region,p,tables,winners,s.leagueWinners);
        if(!next.direct){
            s.path=next;
            if(tables)note('➡️','Следующий этап — '+(next.groups||next.pairs).flat().join(', '));
            if(next.through?.length)note('✅','На ЧМ — '+next.through.join(', '));
            return end();
        }
        const qualified=[],contenders=[];
        for(const c of Object.keys(WORLD_CONFED_SPOTS)){
            const results=c===region?next:simulateRegion(c,s.leagueWinners);
            qualified.push(...results.direct);contenders.push(...results.contenders);
            note('✅',CONFED_NAMES[c]+' · '+results.direct.join(', '));
        }
        const [a,b,...rest]=byRating(contenders);
        const pairs=seededPairs(rest);
        if(pairs.some(pair=>confedOf(pair[0])===confedOf(pair[1]))) [pairs[0][0],pairs[1][0]]=[pairs[1][0],pairs[0][0]];
        if(pairs[0].some(n=>confedOf(n)===confedOf(a))||pairs[1].some(n=>confedOf(n)===confedOf(b)))pairs.reverse();
        s.path={...regionalPairs(pairs,'Полуфиналы стыков'),seeds:[a,b]};
        note('⚔️','Сеяные финалисты стыков — '+[a,b].join(', '));
        s.pending={qualified};s.phase='interSemi';
    }
    return end();
}

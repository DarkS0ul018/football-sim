// Профиль игрока строится из общей базы. Это расчёт симулятора, не скаутские замеры.
// Не записываем его в сохранения. У формы, позиции и усталости есть отдельные поправки.
const PLAYER_DIMENSIONS={
    technique:'Техника',reading:'Игровой интеллект',creation:'Создание моментов',finishing:'Завершение',
    dribbling:'Дриблинг',pace:'Скорость',movement:'Игра без мяча',composure:'Хладнокровие',
    physical:'Физическая борьба',consistency:'Стабильность'
};
const TEAM_DIMENSIONS={
    build:'Выход из обороны',control:'Контроль мяча',creation:'Создание моментов',finishing:'Завершение',
    press:'Прессинг',defence:'Позиционная оборона',counter:'Контратаки',set:'Стандарты',cohesion:'Сыгранность'
};
const dimensionCache = new WeakMap();
function footballProfile(p) {
    const cached=dimensionCache.get(p);
    const pos=p.natPos||p.position;
    if(cached && cached.rating===p.rating && cached.pos===pos && cached.detail===p.positionDetail
        && cached.name===p.name && cached.id===p.playerId)return cached.values;
    const r=p.rating??75, sk=playerSkills(p), traits=playerTraits(p);
    const limit=n=>Math.round(clamp(n,25,99));
    const key=p.playerId||p.name;
    const edge=k=>(hashString(key+':profile:'+k)-.5)*8;
    const pass=sk.pas??sk.dis??r, shot=sk.sho??r-32;
    const midfield=pos==='MID', keeper=pos==='GK', back=pos==='DEF';
    const values={
        technique:limit(.55*r+.45*pass+(traits.dribble-50)*.07+edge('touch')),
        reading:limit(.7*r+.3*(keeper?sk.out:back?sk.tck:pass)+edge('read')),
        creation:limit(.65*pass+.35*r+(traits.through-50)*.13+edge('create')*.55),
        finishing:limit(.8*shot+.2*r+edge('finish')*.5),
        dribbling:limit(.8*r+.2*pass+(traits.dribble-50)*.21+edge('dribble')-(keeper?14:0)),
        pace:limit(sk.pac??(r-15+edge('speed'))),
        movement:limit(.8*r+.2*(back?sk.tck:keeper?sk.out:sk.pac)+edge('run')+(midfield?1:0)),
        composure:limit(.85*r+.15*(keeper?sk.ref:r)+edge('calm')),
        physical:limit(.52*r+.32*(sk.hea??r)+.16*(sk.tck??r)+edge('duel')-(traits.dribble-50)*.12),
        consistency:limit(r+edge('steady')*1.35)
    };
    dimensionCache.set(p,{values,rating:p.rating,pos,detail:p.positionDetail,name:p.name,id:p.playerId});
    return values;
}

// За каждую линию берём среднее, чтобы лишний нападающий не заменял защитника.
// Сыгранность учитывает свою позицию, привычную команду и взаимные передачи в этом матче.
function phaseProfile(s,passes={}) {
    const realistic=isRealistic(), xi=s.onPitch;
    const lines={GK:[],DEF:[],MID:[],FWD:[]};
    let familiarity=0, links=0;
    for(const p of xi){
        const d=footballProfile(p), sk=playerSkills(p), quality=effRating(p);
        const delta=quality-p.rating;
        const live=v=>realistic?clamp(v+delta,20,99):75;
        const touch=live((d.technique+d.composure+2*(sk.pas??sk.dis??p.rating))/4);
        const vision=live((d.reading+d.creation)/2);
        const pace=live((d.pace+d.movement)/2);
        const defend=live((d.reading+d.physical+2*(sk.tck??sk.ref??p.rating))/4);
        lines[p.position].push({
            touch,vision,pace,defend,quality,
            pressure:(pace+defend)/2,
            finish:live((2*d.finishing+d.movement+d.composure)/4),
            set:live((d.technique+d.creation+d.composure+(sk.hea??p.rating))/4)
        });
        familiarity+=((p.natPos===p.position || isWingMidfielder(p,p.position,p.baseY))?1:0)
            - (p.origTeam && p.origTeam!==s.team.name ? .2:0);
        if(p.partnerLinks)for(const q of xi)if(q.number<p.number && p.partnerLinks.has(q.number)
            && passes[p.number+'>'+q.number] && passes[q.number+'>'+p.number])links++;
    }
    const avg=(pos,key)=>lines[pos].length?lines[pos].reduce((a,p)=>a+p[key],0)/lines[pos].length:55;
    const base=avg('GK','quality')*.12+avg('DEF','quality')*.28+avg('MID','quality')*.32+avg('FWD','quality')*.28;
    const cohesion=realistic?clamp(base+(familiarity/Math.max(1,xi.length)-.92)*16+Math.min(4,links*.25),30,99):75;
    const blend=n=>clamp(.76*n+.18*(realistic?s.team.rating:75)+.06*cohesion,20,99);
    return {
        build:blend(.2*avg('GK','touch')+.45*avg('DEF','touch')+.35*avg('MID','vision')),
        control:blend(.6*avg('MID','touch')+.25*avg('FWD','touch')+.15*avg('DEF','touch')),
        creation:blend(.55*avg('MID','vision')+.25*avg('FWD','vision')+.2*avg('FWD','pace')),
        finishing:blend(.72*avg('FWD','finish')+.28*avg('MID','finish')),
        press:blend(.42*avg('MID','pressure')+.36*avg('FWD','pressure')+.22*avg('DEF','pressure')),
        defence:blend(.52*avg('DEF','defend')+.24*avg('GK','defend')+.24*avg('MID','defend')),
        counter:blend(.52*avg('FWD','pace')+.28*avg('MID','vision')+.2*avg('DEF','pace')),
        set:blend(.4*avg('MID','set')+.32*avg('FWD','set')+.28*avg('DEF','set')),
        cohesion
    };
}

function phaseStrength(profile,teamRating,count,target=11) {
    const p=profile;
    const value=.12*p.build+.14*p.control+.14*p.creation+.13*p.finishing+.09*p.press+
        .19*p.defence+.08*p.counter+.06*p.set+.05*p.cohesion;
    return (isRealistic()?value*.8+teamRating*.2:value)-4*(target-count);
}

function selectedProfile(team,players,slots){
    const onPitch=getSquad(team).lineup.flatMap((n,i)=>players[n]?
        [{...players[n],position:slots[i][0],baseY:slots[i][2]}]:[]);
    const phases=phaseProfile({team,onPitch});
    return {phases,strength:phaseStrength(phases,team.rating,onPitch.length,slots.length)};
}

// Фоновые отборы играются без инициализации тура, замен и формы. Кэш привязан
// к заявке, которую редактор заменяет при изменении футболистов или рейтинга.
const regionalProfiles=new WeakMap();
function regionalStrength(name) {
    const rating=ratingOf(name);
    if(!isRealistic())return 75;
    const roster=buildBaseRoster(name,rating);
    if(!regionalProfiles.has(roster)){
        const onPitch=Object.entries(FORMATION).flatMap(([pos,count])=>roster.filter(p=>p.position===pos)
            .sort((a,b)=>b.rating-a.rating).slice(0,count).map(p=>({...p,natPos:pos})));
        const profile=phaseProfile({team:{name,rating},onPitch});
        regionalProfiles.set(roster,phaseStrength(profile,rating,onPitch.length));
    }
    return regionalProfiles.get(roster);
}

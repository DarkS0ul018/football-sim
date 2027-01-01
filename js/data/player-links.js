// Номер и позиция относятся к конкретной заявке. Личность и рейтинг общие.
const playerLinks = new Map();
const sharedRatings = new Map();
const internationalSquads = new Map();
function ratingIdentity(team, name) {
    return playerLinks.get(registeredClubKey(team))?.get(name);
}
function sharedRating(team, name) {
    return sharedRatings.get(ratingIdentity(team,name));
}

// Оценка для футболистов без клубной карточки и индивидуальной оценки.
// Матчи и голы относятся только к исходной заявке, в статистику карьеры не попадают.
function internationalRating(base, line, caps, goals) {
    // Маленькая выборка и один удачный матч не должны создавать суперзвезду.
    const level = Math.min(base, 78 + (base - 78) * .45);
    if (!Number.isFinite(caps)) return Math.max(40, Math.round(level - 3));
    const experience = 7 * (1 - Math.exp(-caps / 22));
    const impact = line === 'FW' ? 8 : line === 'MF' ? 6 : 0;
    const finishing = caps > 0 ? Math.min(3, impact * (goals || 0) / (caps + 12)) : 0;
    return Math.max(40, Math.min(90, Math.round(level - Math.min(6, (base - 40) / 2) + experience + finishing)));
}

(function registerInternationalSquads() {
    const source = new Map();
    const lines = {GK:'goalkeepers',DF:'defenders',MF:'midfielders',FW:'forwards'};
    for (const [club,players] of registeredPlayerIndex) {
        const ids = new Map();
        for (const [name,p] of players) {
            ids.set(name,p.id);
            source.set(p.id,p);
        }
        playerLinks.set(club,ids);
    }
    // Ссылка по точному имени и дате только при единственном совпадении в новой лиге.
    const extra = new Map();
    const imports=[typeof SECOND_ROSTERS==='undefined'?{}:SECOND_ROSTERS,
        typeof QUALIFYING_ROSTERS==='undefined'?{}:QUALIFYING_ROSTERS];
    for(const pool of imports)for(const [,rows] of Object.values(pool))
        for(const [id,name,dob] of rows)if(dob){
            const key=name+'|'+dob;
            extra.set(key,extra.has(key)?null:id);
        }
    function register(team, rows, base, national) {
        const players = new Map(), ids = new Map();
        const squad = {goalkeepers:[], defenders:[], midfielders:[], forwards:[]};
        for (const row of rows) {
            const [line,name] = row;
            const key = lines[line];
            // В клубной записи после имени идут номер, рейтинг и дата рождения.
            const [birthDate,number,clubId,role,caps,goals,assessment] = national
                ? row.slice(2) : [row[4],row[2]];
            const id = national ? clubId ?? extra.get(name+'|'+birthDate) ?? null : birthDate ? 'ext:'+name+':'+birthDate : null;
            const link = id && source.get(id);
            if (id) ids.set(name,id);
            const clubRole = link && PLAYER_POSITIONS[link.position][0] === key ? link.position : null;
            const position = (clubRole && !['D','M','F'].includes(clubRole) ? clubRole : null)
                ?? role ?? clubRole ?? {GK:'GK',DF:'D',MF:'M',FW:'F'}[line];
            const rating = national ? link?.rating ?? assessment ?? internationalRating(base,line,caps,goals) : row[3];
            const player = {id,number,birthDate,position,rating};
            players.set(name,player);
            if (!national && id) source.set(id,player);
            squad[key].push(name);
        }
        for(const list of Object.values(squad)) list.sort((a,b)=>players.get(b).rating-players.get(a).rating);
        playerLinks.set(team,ids);
        registeredPlayerIndex.set(team,players);
        internationalSquads.set(team,base);
        return squad;
    }
    for (const [team,rows] of Object.entries(ADDITIONAL_CLUB_ROSTERS))
        SQUADS.world[team]=register(team,rows,teamRatings[team],false);
    // У одноимённых начал («Сент-…», «Сан-…», «Мал…») разные коды на табло.
    const codes={by:'БЛР',bo:'БОЛ',bg:'БЛГ',gd:'ГРН',lc:'СЛЮ',vc:'СВГ',bz:'БЛЗ',kn:'СКН',
        dm:'ДМН',ai:'АНЛ',sy:'СРИ',my:'МЗИ',id:'ИДН',hk:'ГКГ',tw:'ТБЭ',tm:'ТКМ',mv:'МДВ',
        mn:'МНГ',ml:'МЛИ',cd:'ДРК',ao:'АНО',gw:'ГБИ',gq:'ЭГВ',ly:'ЛВЯ',ne:'НЕР',mr:'МРТ',
        mw:'МЛВ',bi:'БРН',st:'СТП',pf:'ТАТ',as:'АСМ',ck:'КУК'};
    // Игровые палитры для новых федераций. Старые комплекты и правки редактора приоритетны.
    const palettes=[
        ['ua lt md cw gd gy vc bb my lk vu pg sb','#f5cb26','#214f99'],
        ['lv by mt gi tt pr ag kn om bh cn lb sy kg vn id kp hk sg ye mm mv np tl mn cg ao ug gn gw mz ke sd mg mu gm mw bi et ss er pf to','#cc2336','#f5f5f2'],
        ['fo do cu bm vi tc ae ps tj ph tw af gu km ly cf so fj','#f4f4f0','#214880'],
        ['dm ms tm bd pk mo bf zm tz mr ck','#168858','#f7da51'],
        ['sr aw bs bt ne','#eb741f','#202c55'],
        ['sm gt ni lc bw sl cd','#76c5e7','#15324c']
    ];
    const kits=new Map(palettes.flatMap(([list,a,b])=>list.split(' ').map(iso=>[iso,[a,b]])));
    for (const [team,[iso,rating,rows]] of Object.entries(INTERNATIONAL_ROSTERS)) {
        const kit=kits.get(iso)||['#20589b','#f4f4f4'];
        const entry=NATIONS[team] ||= {code:codes[iso]||team.slice(0,3).toUpperCase(),rating,
            kit,flag:{t:'plain',c:[kit[0]]}};
        if(codes[iso])entry.code=codes[iso];
        entry.squad=register(team,rows,rating,true);
        teamMeta[team]=[entry.code,null];
        teamRatings[team]=rating;
        TEAM_IDENTITIES[team] ||= ['assets/flags/'+iso+'.svg',iso];
    }
})();

// Приоритет у локальной правки. Два старых переопределения не должны
// становиться двумя разными рейтингами после перезапуска или импорта.
function refreshSharedRatings(custom) {
    sharedRatings.clear();
    const local=readCustomData().teams;
    for(const teams of [custom,local]) for(const [team,data] of Object.entries(teams)) {
        if(!custom[team] || data._reset) continue;
        for(const [name,value] of Object.entries(data.playerRatings || {})) {
            const id=ratingIdentity(team,name);
            if(id!=null) sharedRatings.set(id,value);
        }
    }
}

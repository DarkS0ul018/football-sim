// Единый календарь. Состояние изолировано от state, карьеры и обычного зала славы.
const FootballWorld=(()=>{
    const leagues=[...WorldPyramid.codes.flatMap(c=>[c,c+'2']),...Object.keys(ADDED_LEAGUES),'rpl','fnl'];
    const europe=['ucl','uel','uecl'];
    const cups={...Object.fromEntries(Object.entries(ADDED_LEAGUES).map(([k,l])=>[k,l.title.replace('Чемпионат','Кубок')])),eng:'Кубок Англии',esp:'Кубок Испании',ita:'Кубок Италии',ger:'Кубок Германии',fra:'Кубок Франции',rpl:'Кубок России'};
    const labels={friendlyN:'Товарищеские матчи сборных',rpl:'РПЛ',fnl:'Первая лига',unlStay:'Стыки Лиги наций',promotion:'Стыки за место в РПЛ',superru:'Суперкубок России',
        superuefa:'Суперкубок УЕФА',euro:'Чемпионат Европы',worldcup:'Чемпионат мира',copa:'Кубок Америки',
        unl:'Лига наций',inter:'Межконтинентальные стыки',euroQ:'Отбор на Евро'};
    for(const c of WorldPyramid.codes){
        labels[c+'2']=SECOND_LEAGUES[c].title;
        labels['rise-'+c]='Стыки · '+TOP5_LEAGUES[c].title;
    }
    const title=id=>labels[id]||CLUB_LEAGUES[id]?.title||EURO_CUPS[id]?.title||
        (id.startsWith('cup-')?cups[id.slice(4)]:'Отбор ЧМ · '+CONFED_NAMES[id]);
    const windows=s=>s.uefa?[10,11,15,34,38,44]:[7,11,15,34,38,44];
    const euroDates=[12,14,16,19,21,22,26,27],knockDates=[29,31,33,35,37,39,41,42,45];
    const cupDates=s=>[3,s.uefa?9:8,18,28,36,43];
    const season=y=>y+'/'+String(y+1).slice(-2);
    const pairs=teams=>teams.filter((_,i)=>!(i%2)).map((a,i)=>[a,teams[2*i+1]]);
    const empty=names=>names.map(name=>({name,id:name,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0}));
    function credit(table,m){
        for(const [name,x,y] of [[m.a,m.x,m.y],[m.b,m.y,m.x]]){
            const r=table.find(t=>t.name===name);
            r.p++;r.gf+=x;r.ga+=y;
            if(x>y){r.w++;r.pts+=3;}else if(x===y){r.d++;r.pts++;}else r.l++;
        }
    }
    function schedule(s,id,week,stage,fixtures,options={}){
        if(!Number.isInteger(week)||week<1||week>52)throw Error('Неверная неделя · '+title(id)+' · '+stage);
        const used=new Set();
        for(const [a,b] of fixtures){
            if(!a||!b||a===b||used.has(a)||used.has(b))throw Error('Повтор команды · '+title(id)+' · '+stage);
            used.add(a);used.add(b);
        }
        const round={id,week,stage,fixtures:fixtures.map(([a,b])=>({a,b})),...options};
        s.rounds.push(round);
        return round;
    }
    function domestic(prev){
        const pools=Object.fromEntries(Object.entries(CLUB_LEAGUES).map(([k,l])=>[k,l.teams.map(shownNameOf)]));
        for(const c of WorldPyramid.codes){
            pools[c]=prev?.nextPools?.[c]?.slice()||pools[c];
            pools[c+'2']=prev?.nextPools?.[c+'2']?.slice()||SECOND_LEAGUES[c].teams.map(shownNameOf);
        }
        pools.rpl=prev?.nextRpl||getTeamsData('russia').names.slice();
        pools.fnl=prev?.nextFnl||getTeamsData('fnl').names.slice();
        return pools;
    }
    function tickets(prev){
        // Старые миры завершают свой сезон с исходными квотами.
        if(prev?.nextPools)return WorldPyramid.tickets(prev);
        const fields=Object.fromEntries(europe.map(k=>[k,euroCupParticipants(k,'realistic')]));
        if(!prev)return fields;
        const holders={ucl:[prev.win.ucl,prev.win.uel],uel:[prev.win.uecl],uecl:[]};
        const domestic=new Set();
        for(const [code,info] of Object.entries(TOP5_LEAGUES)){
            const ranking=prev.tables[code].map(t=>t.name);
            ranking.forEach(n=>domestic.add(n));
            const entrant=prev.win['cup-'+code];
            for(const k of europe){
                const priority=k==='uel'?[...holders[k],entrant]:holders[k];
                for(const n of priority.slice().reverse())if(ranking.includes(n))ranking.unshift(...ranking.splice(ranking.indexOf(n),1));
                fields[k]=fields[k].map(n=>euroAssociation(n,'realistic')===info.country?ranking.shift():n);
            }
        }
        // В лигах без собственного календаря повышаем обладателя кубка,
        // обменивая его место с клубом из пула приглашённых.
        for(const k of europe)for(const n of holders[k]){
            if(domestic.has(n))continue;
            const from=europe.find(id=>fields[id].includes(n));
            if(!from||europe.indexOf(from)<=europe.indexOf(k))continue;
            const allowed=t=>!domestic.has(t)&&!holders.ucl.includes(t)&&t!==prev.win.uecl;
            const out=fields[k].find(t=>allowed(t)&&euroAssociation(t,'realistic')===euroAssociation(n,'realistic'))||
                byRating(fields[k].filter(allowed)).at(-1);
            fields[from][fields[from].indexOf(n)]=out;
            fields[k][fields[k].indexOf(out)]=n;
        }
        return fields;
    }
    // Сводка и календарь следующего сезона читают одну и ту же заявку.
    function qualified(s){
        if(!s||s.week!==52)return null;
        const fields=s.nextEurope||(s.uefa?.next?WorldEurope.group(s.uefa.next):tickets(s));
        const seen=new Set();
        for(const id of europe){
            if(fields[id]?.length!==(s.uefa?Object.entries(WorldEurope.quota).reduce((a,[k,n])=>a+(WorldEurope.cup(k)===id?n:0),0):36))throw Error('Неполная заявка · '+title(id));
            for(const name of fields[id]){
                if(!name||seen.has(name))throw Error('Повтор участника еврокубков · '+name);
                seen.add(name);
            }
        }
        return fields;
    }
    function outlook(s){
        const fields=qualified(s);
        if(!fields)return null;
        const cups={};
        for(const [id,n] of Object.entries(s.win))if(id.startsWith('cup-'))cups[n]=id;
        const places=new Map();
        for(const code of Object.keys(s.pools)){
            s.tables[code].forEach((row,i)=>places.set(row.name,{id:code,rank:i+1}));
        }
        const eps=new Set();
        if(s.uefa)for(const n of s.uefa.extra||[])eps.add(n);
        else if(s.nextPools)for(const {c} of WorldPyramid.scores(s).slice(0,2)){
            const member=s.tables[c].slice(c==='fra'?3:4).find(t=>![s.win.ucl,s.win.uel].includes(t.name));
            if(member)eps.add(member.name);
        }
        const europeans=europe.map(id=>({id,clubs:fields[id].map(name=>{
            const place=places.get(name);
            let via='';
            if(id==='ucl'&&[s.win.ucl,s.win.uel].includes(name))via=title(name===s.win.ucl?'ucl':'uel');
            else if(id==='uel'&&name===s.win.uecl)via=title('uecl');
            else if(id==='uel'&&cups[name])via=title(cups[name]);
            const reason=via?'Победитель · '+via:id==='ucl'&&eps.has(name)&&place?
                'Дополнительная путёвка · '+title(place.id)+' · '+place.rank+' место':place?title(place.id)+' · '+place.rank+' место':'Приглашённый клуб';
            const route=s.uefa?.next?.[name];
            return {name,reason:route?WorldEurope.label(route)+' · '+reason:reason,league:place?.id,rank:place?.rank,route};
        })}));
        const changes=s.nextPools?WorldPyramid.changes(s):[];
        for(const id of ['rpl','fnl']){
            const target=id==='fnl'?'rpl':'fnl';
            const promoted=target==='rpl'?s.nextRpl:s.nextFnl;
            s.tables[id].forEach((row,i)=>{
                if(promoted?.includes(row.name))changes.push({name:row.name,from:id,to:target,rank:i+1,
                    playOff:id==='fnl'?i>=2:i<14});
            });
        }
        return {europeans,changes};
    }
    function leaguePhase(s){
        const all=europe.flatMap(id=>s.entrants[id]);
        if(all.length!==108||new Set(all).size!==108)throw Error('Повтор клуба в общем этапе');
        for(const id of europe){
            const names=s.entrants[id];
            if(names.length!==36)throw Error('Неполная заявка · '+title(id));
            s.tables[id]=empty(names);
            // Одинаковая выплата за общий этап для прямых мест и прошедших отбор.
            for(const n of names)WorldClub.post(s,n,'Призовые',{ucl:25,uel:12,uecl:5}[id],title(id)+' · общий этап',s.week);
            const teams=names.map(name=>({name,rating:ratingOf(name)}));
            const days=drawEuroLeague(teams,id,'season');
            const dates=id==='uecl'?euroDates.slice(0,6):euroDates;
            days.forEach((f,i)=>schedule(s,id,dates[i],'Тур '+(i+1),f.map(([a,b])=>[a.name,b.name]),{league:true,mid:true}));
        }
    }
    function create(prev){
        if(prev&&prev.week!==52)throw Error('Сезон ещё продолжается');
        const s={year:prev?prev.year+1:2026,week:0,revision:0,rounds:[],tables:{},win:{},cups:{},groups:{},regionalTables:{},
            policies:{...prev?.policies},entrants:{},routes:structuredClone(prev?.routes||{}),leagueWinners:prev?.leagueWinners||[],
            divisions:prev?.divisions||nationsGroups(),rosters:{},nextPools:{},pools:domestic(prev)};
        for(const id of leagues){
            const names=s.pools[id];
            s.tables[id]=empty(names);
            const days=roundRobinRounds(shuffle(names),2);
            const dates=WorldPyramid.dates(id,days.length,windows({uefa:true}));
            days.forEach((f,i)=>schedule(s,id,dates[i].week,'Тур '+(i+1),f,{league:true,mid:dates[i].mid}));
        }
        WorldEurope.setup(s,prev,schedule);
        for(const k of Object.keys(cups)){
            const names=shuffle(s.pools[k]);
            const id='cup-'+k;
            // Первые матчи Кубка России играют только команды Первой лиги.
            const lower=k==='rpl'?s.pools.fnl:(s.pools[k+'2']||[]).filter(WorldPyramid.eligible);
            const pool=[...shuffle(lower),...names];
            const size=2**Math.floor(Math.log2(pool.length));
            const n=(pool.length-size)*2;
            if(!n){s.cups[id]=[];knock(s,id,cupDates(s).at(-Math.log2(size)),pool,{mid:true});continue;}
            s.cups[id]=pool.slice(n);
            schedule(s,id,cupDates(s).at(-Math.log2(size)-1),'Отбор',pairs(pool.slice(0,n)),{mid:true,ko:true});
        }
        if(prev){
            const champ=prev.win.rpl,cup=prev.win['cup-rpl'];
            schedule(s,'superru',1,'Финал',[[champ,cup===champ?prev.tables.rpl[1].name:cup]],{ko:true});
            schedule(s,'superuefa',1,'Финал',[[prev.win.ucl,prev.win.uel]],{ko:true,mid:true});
        }
        if(s.year%2===0)groups(s,'unl',s.divisions,2,[10,10,11,11,15,15]);
        else if(s.year%4===3){
            groups(s,'euroQ',seedGroups(confedMembers('UEFA'),10),2,[10,10,11,11,15,15,34,34,38,38]);
        }
        if(s.year%4===0){
            for(const c of Object.keys(WORLD_CONFED_SPOTS))if(c!=='UEFA'&&!s.routes[c])s.routes[c]=route(firstRegionalRound(c));
        }
        if(s.year%4===1)s.routes.UEFA=route(firstRegionalRound('UEFA'));
        WorldPlayers.start(s,prev);
        WorldBoard.start(s,prev);
        for(const n of Object.keys(s.policies))if(!s.rosters[n])delete s.policies[n];
        WorldCoach.init(s,prev);
        WorldDevelopment.init(s,prev);
        WorldBoard.arrive(s,prev);
        if(prev)WorldMarket.transferDay(s,true);
        prepare(s);
        return s;
    }
    const contribution={
        GK:[0,0],CB:[.61,.46],LB:[.78,1.38],RB:[.78,1.38],FB:[.78,1.38],
        DM:[.51,.73],CM:[.89,1.09],AM:[1.32,1.42],LM:[1.1,1.25],RM:[1.1,1.25],
        LW:[1,1.4],RW:[1,1.4],W:[1,1.4],SS:[1.1,1.1],CF:[1.16,.85]
    };
    function choose(list,key){
        const weight=p=>{
            const goal=key==='goal',focus=goal?p.focusGoal:p.focusAssist;
            const order=p.order=== (goal?'finish':'create')?1.55:p.order==='cover'?.48:p.order==='take'?1.08:1;
            const role=p.role?(ROLE_FX[goal?'open':'assist'][p.role]||1):1;
            const position=p.slot||p.position;
            const profile=position===p.position?contribution[p.detail]?.[goal?0:1]??1:.85;
            const freshness=clamp(.65+(p.fitness??100)*.0035,.65,1);
            return Math.exp((p.rating-80)/8)*profile*freshness*
                (goal?{FWD:6,MID:3,DEF:1}:{FWD:3,MID:5,DEF:2})[position]*order*role*(focus?1.8:1);
        };
        let r=Math.random()*list.reduce((v,p)=>v+weight(p),0);
        return list.find(p=>(r-=weight(p))<=0)||list.at(-1);
    }
    function play(s,r,m,live){
        if(m.x!=null)return;
        WorldCoach.lock(s,r,m);
        const teams=[m.a,m.b];
        const sheets=teams.map(n=>WorldPlayers.teamSheet(s,n,r));
        const edge=clamp((sheets[0].power-sheets[1].power)*.037,-1.25,1.25);
        const chance=i=>{
            const own=STYLES[sheets[i].tactic.style],opp=STYLES[sheets[1-i].tactic.style];
            const line=LINES[sheets[i].tactic.line],opposing=LINES[sheets[1-i].tactic.line];
            return (r.neutral?1.29:i?1.16:1.45)*Math.exp(i?-edge:edge)*
                (1+own.ownFinish+opp.oppFinish+own.attackShare-opp.attackShare+line.attackShare+opposing.oppFinish);
        };
        m.x=live?.x??poisson(chance(0));
        m.y=live?.y??poisson(chance(1));
        if(live?.extra)m.extra=true;
        if(!live&&r.ko&&!m.noExtra&&m.x-m.y+(m.carry||0)===0&&(r.id!=='copa'||r.stage==='Финал')){
            m.extra=true;
            m.regular=[m.x,m.y];
            m.x+=poisson(chance(0)/3);m.y+=poisson(chance(1)/3);
        }
        m.goals=[];
        const report=live?.report||[];
        if(live){
            for(const g of live.goals||[])m.goals.push([g.s-1,g.p,g.a||null,g.min]);
            m.live=true;
        }else for(let i=0;i<2;i++){
            const slots=WorldPlayers.rotations(sheets[i],m.extra?120:90);
            report.push(slots.map(({p,start,end})=>({id:p.id,number:p.number,min:end-start})));
            for(let j=0;j<(i?m.y:m.x);j++){
                const extra=m.regular&&j>=m.regular[i];
                const minute=(extra?91:1)+Math.floor(Math.random()*(extra?30:90));
                const players=slots.filter(e=>e.start<minute&&e.end>=minute&&(e.p.slot||e.p.position)!=='GK').map(e=>e.p);
                const scorer=choose(players,'goal');
                const assist=Math.random()<.73?choose(players.filter(p=>p!==scorer),'assist'):null;
                m.goals.push([i,scorer.name,assist?.name||null,minute]);
            }
        }
        delete m.prep;
        m.goals.sort((a,b)=>a[3]-b[3]);
        WorldPlayers.record(s,r,m,sheets,live?.report,report);
        if(r.regGroup!=null)credit(s.routes[r.id].tables[r.regGroup],m);
        if(r.league)credit(s.tables[r.id],m);
        if(r.group!=null)credit(s.groups[r.id][r.group],m);
        if(r.ko){
            const result=m.x-m.y+(m.carry||0);
            if(!result&&m.prefer)m.winner=m.prefer;
            else if(!result&&live?.pens)m.pens=live.pens;
            else if(!result){
                let a=0,b=0;
                for(let i=0;i<5||a===b;i++){a+=Number(Math.random()<.76);b+=Number(Math.random()<.76);}
                m.pens=[a,b];
            }
            if(result||!m.prefer)m.winner=(result||m.pens[0]-m.pens[1])>0?m.a:m.b;
        }
        WorldCoach.result(s,r,m);
        WorldClub.result(s,r,m);
    }
    function groups(s,id,pools,legs,dates){
        s.groups[id]=pools.map(empty);
        pools.forEach((g,group)=>roundRobinRounds(g,legs).forEach((f,i)=>
            schedule(s,id,dates[i],(id==='unl'?divisionLabel(group):'Группа '+String.fromCharCode(65+group))+' · '+(i+1),f,{group,slot:i%2})));
    }
    const label=n=>n===2?'Финал':n===4?'Полуфинал':'1/'+n/2+' финала';
    const winners=r=>r.fixtures.map(m=>m.winner);
    function knock(s,id,week,teams,opts={}){
        schedule(s,id,week,label(teams.length),pairs(teams),{ko:true,neutral:teams.length===2,...opts});
    }
    function two(s,id,dates,stage,fixtures){
        schedule(s,id,dates[0],stage+' · 1',fixtures,{mid:true,second:dates[1]});
    }
    function second(s,r){
        const ret=schedule(s,r.id,r.second,r.stage.slice(0,-1)+'2',r.fixtures.map(m=>[m.b,m.a]),{mid:true,ko:true});
        ret.fixtures.forEach((m,i)=>{
            m.first=[r.fixtures[i].y,r.fixtures[i].x];
            m.carry=m.first[0]-m.first[1];
        });
    }
    function knockout(s,r){
        const id=r.id,week=r.week,won=winners(r);
        if(id==='promotion'){
            const safe=s.tables.rpl.slice(0,12).map(x=>x.name);
            s.nextRpl=[...safe,...s.tables.fnl.slice(0,2).map(x=>x.name),...won];
            s.nextFnl=[...s.pools.fnl,...s.pools.rpl].filter(n=>!s.nextRpl.includes(n));
        }else if(id==='euroQ'){
            finals(s,'euro',[...s.groups.euroQ.flatMap(g=>g.slice(0,2).map(t=>t.name)),...won]);
        }else if(won.length===1&&!s.cups[id]?.length)s.win[id]=won[0];
        else if(id.startsWith('cup-')){
            const pool=shuffle([...won,...s.cups[id]]);
            s.cups[id]=[];
            knock(s,id,cupDates(s)[cupDates(s).indexOf(week)+1],pool,{mid:true});
        }else if(europe.includes(id)){
            const i=knockDates.indexOf(week)+1;
            if(won.length===2)knock(s,id,s.nextPools?43:knockDates[i],won);
            else{
                const top=s.tables[id];
                const f=week===knockDates[1]?[0,1].flatMap(h=>EURO_PATH_BANDS.map(b=>[won[b*2+h],top[6-2*b+h].name])):pairs(won);
                two(s,id,knockDates.slice(i),label(f.length*2),f);
            }
        }else{
            if(won.length===2&&['worldcup','copa'].includes(id)){
                schedule(s,id,week+1,'За 3-е место',[r.fixtures.map(m=>m.a===m.winner?m.b:m.a)],{ko:true,bronze:true,neutral:true});
            }
            knock(s,id,week+1,won);
        }
    }
    // Отборочные пути общие с сериями сборных. Незаконченный раунд
    // переносится в следующий сезон вместе с очками и счётом первой игры.
    function route(path){
        if(path.direct)return path;
        return {path,index:0,tables:path.groups?.map(empty),
            rounds:path.groups?.map(g=>roundRobinRounds(g,path.legs))};
    }
    function qualifying(s,c,slot,preview){
        const q=s.routes[c];
        if(!q||q.direct)return;
        const {path:p,tables,index}=q;
        const round=(f,stage,ko=false)=>{
            if(!preview)return s.rounds.find(r=>r.week===s.week+1&&r.id===c&&r.slot===slot&&r.stage===stage);
            const r=schedule(s,c,s.week+1,stage,f,{slot,regional:true,ko,progress:p.outcome});
            if(q.carry)r.fixtures.forEach((m,i)=>{m.carry=q.carry[i];m.first=q.first?.[i];});
            return r;
        };
        let won=[];
        if(tables){
            for(const [j,g] of q.rounds.entries()){
                if(!g[index])continue;
                const r=round(g[index],p.label+' · '+String.fromCharCode(65+j)+' · '+(index+1));
                if(preview){r.regGroup=j;continue;}
                sortRows(tables[j]);
            }
            if(preview)return;
            q.index++;
            if(q.rounds.some(g=>g[q.index]))return;
            s.regionalTables[c]??=[];
            s.regionalTables[c].push({label:p.label,rule:p.rule,tables});
        }else{
            const last=p.legs===1||index===1;
            const r=round(index?p.pairs.map(([a,b])=>[b,a]):p.pairs,p.label,last);
            if(preview)return;
            if(!last){q.index++;q.carry=r.fixtures.map(m=>m.y-m.x);q.first=r.fixtures.map(m=>[m.y,m.x]);return;}
            won=winners(r);
        }
        s.routes[c]=route(worldStep(c,p,tables,won,s.leagueWinners));
    }
    function intercontinental(s,slot){
        if(slot===1){
            const [a,b]=s.interSeeds;
            const [x,y]=winners(s.rounds.find(r=>r.id==='inter'&&r.slot===0));
            schedule(s,'inter',44,'Финалы стыков',[[a,x],[b,y]],{ko:true,slot,regional:true,neutral:true});
            return;
        }

        // УЕФА разыгрывает свои последние места в те же дни, без межконтинентальных стыков.
        const {UEFA,...other}=s.routes;
        const paths=Object.values(other);
        if(paths.length!==5||paths.some(p=>!p.direct))throw Error('Не завершён отбор на ЧМ');
        const [a,b,...rest]=byRating(paths.flatMap(p=>p.contenders));
        s.interSeeds=[a,b];
        const semi=seededPairs(rest);
        if(semi.some(([x,y])=>confedOf(x)===confedOf(y)))[semi[0][0],semi[1][0]]=[semi[1][0],semi[0][0]];
        if(semi[0].some(t=>confedOf(t)===confedOf(a))||semi[1].some(t=>confedOf(t)===confedOf(b)))semi.reverse();
        schedule(s,'inter',44,'Полуфиналы стыков',semi,{ko:true,slot,regional:true,neutral:true});
    }
    function finishInter(s){
        const paths=Object.values(s.routes);
        if(paths.length!==6||paths.some(p=>!p.direct))throw Error('Не завершён отбор на ЧМ');
        const qualified=winners(s.rounds.find(r=>r.id==='inter'&&r.slot===1));
        // После жеребьёвки освобождаем живые маршруты, оставляя решения
        // всех конфедераций для архива и страницы сборных.
        s.worldFinalists=Object.fromEntries(Object.entries(s.routes).map(([id,path])=>
            [id,{direct:[...path.direct],contenders:[...path.contenders]}]));
        finals(s,'worldcup',[...paths.flatMap(p=>p.direct),...qualified]);
        s.routes={};
    }
    function finals(s,id,names){
        const count={euro:24,copa:16,worldcup:48}[id];
        if(names.length!==count||new Set(names).size!==count)throw Error('Ошибка отбора · '+title(id));
        groups(s,id,id==='worldcup'?worldFinalGroups(names):seedGroups(names,count/4),1,[46,46,47]);
    }
    function nationsLeague(s){
        const g=s.groups.unl;
        const movement=[];
        const auto=[];
        for(const i of [0,4]){
            const lower=shuffle(g.slice(i+4,i+8));
            g.slice(i,i+4).forEach((a,k)=>{
                auto.push([a[3].name,lower[k][0].name]);
                movement.push([lower[k][1].name,a[2].name]);
            });
        }
        const last=sortAcross(g.slice(8,12).map(row=>row[3]));
        g.slice(12).forEach((a,k)=>{
            auto.push([last[k+2].name,a[0].name]);
            movement.push([a[1].name,last[k].name]);
        });
        s.movement=auto;
        two(s,'unlStay',[34,38],'Стыки дивизионов',movement);
        const top=g.slice(0,4);
        two(s,'unl',[34,38],'Четвертьфинал',top.map((a,i)=>[top[(i+1)%4][1].name,a[0].name]));
        s.leagueWinners=[0,4,8,12].flatMap(i=>leaders(g.slice(i,i+4),0));
    }
    function promotions(s,r){
        for(const m of r.fixtures)if(m.winner===m.b)s.movement.push([m.a,m.b]);
        const switches=new Map(s.movement.flatMap(([a,b])=>[[a,b],[b,a]]));
        const pool=s.groups.unl.map(g=>g.map(t=>switches.get(t.name)||t.name));
        s.divisions=[0,4,8,12].flatMap(i=>seedGroups(pool.slice(i,i+4).flat(),i===12?2:4));
    }
    function prepare(s){
        WorldCoach.init(s);
        WorldDevelopment.init(s);
        if(s.week>=52||s.prepared)return;
        const week=s.week+1;
        s.prepared=true;
        if(!s.phase&&week===44&&s.year%4===3)s.routes.AFC=route(firstRegionalRound('AFC'));
        if(windows(s).includes(week))for(const c of Object.keys(s.routes))qualifying(s,c,s.phase,true);
        if(week===44&&s.year%4===1)intercontinental(s,s.phase);
        WorldCoach.makeFriendly(s);
    }
    // Ответные встречи и пары следующего дня создаются после предыдущих результатов.
    function playable(s,r,m){
        if(r.week!==s.week+1||m.x!=null||WorldPlayers.slot(r)<s.phase)return false;
        return s.phase===1||WorldPlayers.slot(r)===0||!s.rounds.some(q=>q.week===r.week&&!WorldPlayers.slot(q)&&
            q.fixtures.some(f=>f.x==null&&[f.a,f.b].some(n=>n===m.a||n===m.b)));
    }
    function advance(s){
        const week=s.week;
        while(week===s.week&&s.week<52)nextDay(s);
    }
    function nextDay(s){
        if(s.week>=52)return;
        prepare(s);
        const week=s.week+1;
        for(const r of s.rounds.filter(r=>r.week===week&&WorldPlayers.slot(r)===s.phase)){
            for(const m of r.fixtures)play(s,r,m);
            if(r.league)sortRows(s.tables[r.id]);
            if(r.group!=null)sortRows(s.groups[r.id][r.group]);
            if(r.qual){WorldEurope.finish(s,r,schedule);continue;}
            if(r.rise){WorldPyramid.finish(s,r,schedule);continue;}
            if(r.second)second(s,r);
            if(r.id==='unlStay'&&r.ko)promotions(s,r);
            else if(r.id==='unl'&&r.ko&&week===38)knock(s,'unl',46,winners(r));
            else if(r.ko&&!r.bronze&&!r.regional)knockout(s,r);
        }
        if(windows(s).includes(week))for(const c of Object.keys(s.routes))qualifying(s,c,s.phase,false);
        s.prepared=false;
        if(!s.phase){s.phase=1;prepare(s);return;}
        WorldPlayers.transferDay(s);
        s.phase=0;s.week=week;
        if(s.uefa&&week<=8&&week%2===0){
            if(week<8)WorldEurope.draw(s,week/2,schedule);
            else leaguePhase(s);
        }
        if(week===15&&s.groups.unl)nationsLeague(s);
        if(week===27)for(const id of europe){
            const t=s.tables[id];
            const f=[0,1,2,3].flatMap(i=>{
                const high=shuffle(t.slice(8+i*2,10+i*2)),low=shuffle(t.slice(22-i*2,24-i*2));
                return high.map((a,j)=>[low[j].name,a.name]);
            });
            two(s,id,knockDates,'Стыковой раунд',f);
        }
        if(week===38&&s.groups.euroQ){
            schedule(s,'euroQ',44,'Стыковые матчи',seededPairs(leaders(s.groups.euroQ,2).slice(0,8)),{ko:true});
            finals(s,'copa',copaParticipants({}));
        }
        if(s.nextPools)WorldPyramid.open(s,week,schedule);
        if(week===43){
            for(const id of Object.keys(s.pools)){
                s.win[id]=s.tables[id][0].name;
                WorldCoach.trophy(s,s.win[id],id);
            }
            const a=s.tables.rpl,b=s.tables.fnl;
            two(s,'promotion',[45,46],'Стыки',[[b[3].name,a[12].name],[b[2].name,a[13].name]]);
        }
        if(week===44&&s.year%4===1)finishInter(s);
        if(week===47)for(const id of ['euro','worldcup','copa']){
            const g=s.groups[id];
            if(!g)continue;
            const q={};
            for(const name of leaders(g,2).slice(0,id==='worldcup'?8:id==='euro'?4:0))q[name]='third';
            const f=nationPlayoffPairs(g,q,id).map(pair=>pair.map(t=>t.name));
            schedule(s,id,48,label(f.length*2),f,{ko:true,neutral:true});
        }
        if(week===52){
            if(s.uefa){
                s.uefa.next=WorldEurope.allocate(s);
                s.nextEurope=WorldEurope.group(s.uefa.next);
            }
            s.nextEurope=qualified(s);
        }
        WorldClub.weekly(s);
        WorldDevelopment.week(s);
        WorldCoach.review(s);
        prepare(s);
    }
    // Для статистики выступлений связываем ведомости минут и события голов
    // по ID футболиста. Старые сезоны могут содержать лишь протоколы голов.
    function performance(seasons,id=''){
        const data=totals(seasons,id);
        const players=new Map(data.all.map(p=>[p.id,p]));
        for(const s of seasons){
            const people=new Map();
            for(const lists of [s.rosters,s.callExtras,s.departed])for(const list of Object.values(lists||{}))
                for(const p of list)people.set(p.id,p);
            for(const [comp,rows] of Object.entries(s.lines||{})){
                if(id&&comp!==id)continue;
                for(const [key,[minutes,marks,clean,games,clubs]] of Object.entries(rows)){
                    const person=people.get(key);
                    if(!person||!games)continue;
                    if(!players.has(key))players.set(key,{id:key,name:person.name,teams:new Set(),goals:0,assists:0});
                    const p=players.get(key);
                    p.games=(p.games||0)+games;
                    p.minutes=(p.minutes||0)+minutes;
                    p.marks=(p.marks||0)+marks;
                    p.clean=(p.clean||0)+clean;
                    p.position=person.position;
                    if(Array.isArray(clubs))for(const team of clubs)p.teams.add(team);
                }
            }
        }
        const rows=[...players.values()];
        for(const p of rows)if(p.minutes>0)p.average=Math.round(p.marks/p.minutes/10)/10;
        return rows;
    }
    function totals(seasons,id=''){
        const players=new Map(),titles=new Map();
        for(const s of seasons){
            const people=new Map();
            for(const [team,list] of Object.entries(s.rosters))for(const p of list)people.set(team+'|'+p.name,p);
            for(const [team,list] of Object.entries(s.callExtras||{}))for(const p of list)people.set(team+'|'+p.name,p);
            for(const [team,list] of Object.entries(s.departed||{}))for(const p of list)people.set(team+'|'+p.name,p);
            for(const [k,n] of Object.entries(s.win))if(!id||id===k)titles.set(n,(titles.get(n)||0)+1);
            for(const r of s.rounds)if(!id||id===r.id)for(const m of r.fixtures){
                for(const [side,name,assist] of m.goals||[]){
                    const team=side?m.b:m.a;
                    for(const [player,field] of [[name,'goals'],[assist,'assists']]){
                        if(!player)continue;
                        const person=people.get(team+'|'+player);
                        const key=person?.id||team+'|'+player;
                        if(!players.has(key))players.set(key,{id:key,name:player,age:person?.age,teams:new Set(),goals:0,assists:0});
                        const p=players.get(key);
                        p.teams.add(team);p[field]++;
                    }
                }
            }
        }
        const all=[...players.values()].sort((a,b)=>(b.goals+b.assists)-(a.goals+a.assists)||b.goals-a.goals);
        return {all,goals:all.slice().sort((a,b)=>b.goals-a.goals),assists:all.slice().sort((a,b)=>b.assists-a.assists),
            young:all.find(p=>p.age>0&&p.age<=21),titles:[...titles].sort((a,b)=>b[1]-a[1])};
    }
    return {create,advance,performance,outlook,qualified,nextDay,prepare,playable,play,totals,title,season,leagues,europe};
})();

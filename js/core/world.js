// Единый календарь. Состояние изолировано от state, карьеры и обычного зала славы.
const FootballWorld=(()=>{
    const leagues=[...Object.keys(TOP5_LEAGUES),'rpl','fnl'];
    const europe=['ucl','uel','uecl'];
    const cups={eng:'Кубок Англии',esp:'Кубок Испании',ita:'Кубок Италии',ger:'Кубок Германии',fra:'Кубок Франции',rpl:'Кубок России'};
    const labels={rpl:'РПЛ',fnl:'Первая лига',unlStay:'Стыки Лиги наций',promotion:'Стыки за место в РПЛ',superru:'Суперкубок России',
        superuefa:'Суперкубок УЕФА',euro:'Чемпионат Европы',worldcup:'Чемпионат мира',copa:'Кубок Америки',
        unl:'Лига наций',inter:'Межконтинентальные стыки',euroQ:'Отбор на Евро'};
    const title=id=>labels[id]||TOP5_LEAGUES[id]?.title||EURO_CUPS[id]?.title||
        (id.startsWith('cup-')?cups[id.slice(4)]:'Отбор ЧМ · '+CONFED_NAMES[id]);
    const windows=[7,11,15,34,38,44];
    const weekends=Array.from({length:43},(_,i)=>i+2).filter(n=>!windows.includes(n));
    const euroDates=[5,9,13,16,19,21,26,27],knockDates=[29,31,33,35,37,39,41,42,45];
    const cupDates=[3,8,18,28,36,43];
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
        const pools=Object.fromEntries(Object.entries(TOP5_LEAGUES).map(([k,l])=>[k,l.teams.map(shownNameOf)]));
        pools.rpl=prev?.nextRpl||getTeamsData('russia').names.slice();
        pools.fnl=prev?.nextFnl||getTeamsData('fnl').names.slice();
        return pools;
    }
    function tickets(prev){
        // Первый сезон использует игровые корзины. Далее сохраняем число мест
        // каждой ассоциации, меняем представителей по итогам внутренних турниров.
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
    function create(prev){
        if(prev&&prev.week!==52)throw Error('Сезон ещё продолжается');
        const s={year:prev?prev.year+1:2026,week:0,revision:0,rounds:[],tables:{},win:{},cups:{},groups:{},regionalTables:{},
            entrants:tickets(prev),routes:structuredClone(prev?.routes||{}),leagueWinners:prev?.leagueWinners||[],
            divisions:prev?.divisions||UNL_GROUPS.map(g=>g.map(shownNameOf)),rosters:{},pools:domestic(prev)};
        for(const id of leagues){
            const names=s.pools[id];
            s.tables[id]=empty(names);
            const days=roundRobinRounds(shuffle(names),2);
            const dates=weekends.slice();
            if(days.length>dates.length)dates.splice(dates.indexOf(24),0,24);
            days.forEach((f,i)=>{
                const index=Math.round(i*(dates.length-1)/(days.length-1));
                schedule(s,id,dates[index],'Тур '+(i+1),f,{league:true,mid:dates[index]===dates[index+1]});
            });
        }
        for(const id of europe){
            const names=s.entrants[id];
            if(names.length!==36)throw Error('Неполная заявка · '+title(id));
            s.tables[id]=empty(names);
            const teams=names.map(name=>({name,rating:ratingOf(name)}));
            const days=drawEuroLeague(teams,id,prev?'season':'realistic');
            days.forEach((f,i)=>schedule(s,id,euroDates[i],'Тур '+(i+1),f.map(([a,b])=>[a.name,b.name]),{league:true,mid:true}));
        }
        for(const k of Object.keys(cups)){
            const names=shuffle(s.pools[k]);
            const id='cup-'+k;
            // Первые матчи Кубка России играют только команды Первой лиги.
            const pool=k==='rpl'?[...shuffle(s.pools.fnl),...names]:names;
            const size=2**Math.floor(Math.log2(pool.length));
            const n=(pool.length-size)*2;
            s.cups[id]=pool.slice(n);
            schedule(s,id,cupDates.at(-Math.log2(size)-1),'Отбор',pairs(pool.slice(0,n)),{mid:true,ko:true});
        }
        if(prev){
            const champ=prev.win.rpl,cup=prev.win['cup-rpl'];
            schedule(s,'superru',1,'Финал',[[champ,cup===champ?prev.tables.rpl[1].name:cup]],{ko:true});
            schedule(s,'superuefa',1,'Финал',[[prev.win.ucl,prev.win.uel]],{ko:true,mid:true});
        }
        if(s.year%2===0)groups(s,'unl',s.divisions,2,[7,7,11,11,15,15]);
        else if(s.year%4===3){
            groups(s,'euroQ',seedGroups(confedMembers('UEFA'),10),2,[7,7,11,11,15,15,34,34,38,38]);
        }
        if(s.year%4===0){
            for(const c of Object.keys(WORLD_CONFED_SPOTS))if(c!=='UEFA'&&!s.routes[c])s.routes[c]=route(firstRegionalRound(c));
        }
        if(s.year%4===1)s.routes.UEFA=route(firstRegionalRound('UEFA'));
        return s;
    }
    // Снимок заявки и стабильный идентификатор связывают клуб и сборную.
    function roster(s,n){
        if(!Object.hasOwn(s.rosters,n)){
            const pool=buildBaseRoster(n,ratingOf(n));
            const lineup=Object.entries(FORMATION).flatMap(([pos,size])=>pool.filter(p=>p.position===pos)
                .sort((a,b)=>b.rating-a.rating).slice(0,size));
            s.rosters[n]=pool.map(p=>({name:p.name,age:p.age+s.year-2026,
                id:p.playerId?'p'+p.playerId:n+'|'+p.name,position:p.position,rating:p.rating,starts:lineup.includes(p)}));
        }
        return s.rosters[n];
    }
    function choose(list,key){
        const weight=p=>Math.exp((p.rating-80)/8)*(key==='goal'?{FWD:6,MID:3,DEF:1}:{FWD:3,MID:5,DEF:2})[p.position];
        let r=Math.random()*list.reduce((v,p)=>v+weight(p),0);
        return list.find(p=>(r-=weight(p))<=0)||list.at(-1);
    }
    function play(s,r,m,live){
        if(m.x!=null)return;
        const teams=[m.a,m.b];
        const squads=teams.map(n=>roster(s,n));
        const starters=squads.map(list=>list.filter(p=>p.starts));
        const power=(n,i)=>ratingOf(n)*.65+.35*starters[i].reduce((v,p)=>v+p.rating,0)/starters[i].length;
        const edge=clamp((power(m.a,0)-power(m.b,1))*.037,-1.25,1.25);
        m.x=live?.x??poisson((r.neutral?1.29:1.45)*Math.exp(edge));
        m.y=live?.y??poisson((r.neutral?1.29:1.16)*Math.exp(-edge));
        m.goals=[];
        if(live){
            for(const g of live.goals||[])m.goals.push([g.s-1,g.p,g.a||null,g.min]);
            m.live=true;
        }else for(let i=0;i<2;i++){
            const players=starters[i].filter(p=>p.position!=='GK');
            for(let j=0;j<(i?m.y:m.x);j++){
                const scorer=choose(players,'goal');
                const assist=Math.random()<.73?choose(players.filter(p=>p!==scorer),'assist'):null;
                m.goals.push([i,scorer.name,assist?.name||null,1+Math.floor(Math.random()*90)]);
            }
        }
        m.goals.sort((a,b)=>a[3]-b[3]);
        if(r.league)credit(s.tables[r.id],m);
        if(r.group!=null)credit(s.groups[r.id][r.group],m);
        if(r.ko){
            const result=m.x-m.y+(m.carry||0);
            if(!result){
                let a=0,b=0;
                for(let i=0;i<5||a===b;i++){a+=Number(Math.random()<.76);b+=Number(Math.random()<.76);}
                m.pens=[a,b];
            }
            m.winner=(result||m.pens[0]-m.pens[1])>0?m.a:m.b;
        }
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
        ret.fixtures.forEach((m,i)=>m.carry=r.fixtures[i].y-r.fixtures[i].x);
    }
    function knockout(s,r){
        const id=r.id,week=r.week,won=winners(r);
        if(id==='promotion'){
            const safe=s.tables.rpl.slice(0,12).map(x=>x.name);
            s.nextRpl=[...safe,...s.tables.fnl.slice(0,2).map(x=>x.name),...won];
            s.nextFnl=[...s.pools.fnl,...s.pools.rpl].filter(n=>!s.nextRpl.includes(n));
        }else if(id==='euroQ'){
            finals(s,'euro',[...s.groups.euroQ.flatMap(g=>g.slice(0,2).map(t=>t.name)),...won]);
        }else if(won.length===1)s.win[id]=won[0];
        else if(id.startsWith('cup-')){
            const pool=shuffle([...won,...s.cups[id]]);
            s.cups[id]=[];
            knock(s,id,cupDates[cupDates.indexOf(week)+1],pool,{mid:true});
        }else if(europe.includes(id)){
            const i=knockDates.indexOf(week)+1;
            if(won.length===2)knock(s,id,knockDates[i],won);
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
    function qualifying(s,c,slot){
        const q=s.routes[c];
        if(!q||q.direct)return;
        const {path:p,tables,index}=q;
        const round=(f,stage,ko=false)=>{
            const r=schedule(s,c,s.week,stage,f,{slot,regional:true,ko});
            if(q.carry)r.fixtures.forEach((m,i)=>m.carry=q.carry[i]);
            r.fixtures.forEach(m=>play(s,r,m));
            return r;
        };
        let won=[];
        if(tables){
            for(const [j,g] of q.rounds.entries()){
                if(!g[index])continue;
                const r=round(g[index],p.label+' · '+String.fromCharCode(65+j)+' · '+(index+1));
                r.fixtures.forEach(m=>credit(tables[j],m));
                sortRows(tables[j]);
            }
            q.index++;
            if(q.rounds.some(g=>g[q.index]))return;
            s.regionalTables[c]??=[];
            s.regionalTables[c].push({label:p.label,tables});
        }else{
            const last=p.legs===1||index===1;
            const r=round(index?p.pairs.map(([a,b])=>[b,a]):p.pairs,p.label,last);
            if(!last){q.index++;q.carry=r.fixtures.map(m=>m.y-m.x);return;}
            won=winners(r);
        }
        s.routes[c]=route(worldStep(c,p,tables,won,s.leagueWinners));
    }
    function intercontinental(s){
        const paths=Object.values(s.routes);
        if(paths.length!==6||paths.some(p=>!p.direct))throw Error('Не завершён отбор на ЧМ');
        const [a,b,...rest]=byRating(paths.flatMap(p=>p.contenders));
        function playOff(f,stage,slot){
            const r=schedule(s,'inter',44,stage,f,{ko:true,slot,regional:true,neutral:true});
            r.fixtures.forEach(m=>play(s,r,m));
            return winners(r);
        }
        const semi=seededPairs(rest);
        if(semi.some(([x,y])=>confedOf(x)===confedOf(y)))[semi[0][0],semi[1][0]]=[semi[1][0],semi[0][0]];
        if(semi[0].some(t=>confedOf(t)===confedOf(a))||semi[1].some(t=>confedOf(t)===confedOf(b)))semi.reverse();
        const [x,y]=playOff(semi,'Полуфиналы стыков',0);
        const qualified=playOff([[a,x],[b,y]],'Финалы стыков',1);
        finals(s,'worldcup',[...paths.flatMap(p=>p.direct),...qualified]);
        s.routes={};
    }
    function finals(s,id,names){
        const count={euro:24,copa:16,worldcup:48}[id];
        if(names.length!==count||new Set(names).size!==count)throw Error('Ошибка отбора · '+title(id));
        groups(s,id,id==='worldcup'?worldFinalGroups(names):seedGroups(names,count/4),1,[45,46,47]);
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
    function advance(s){
        if(s.week>=52)return;
        const week=++s.week;
        for(const r of s.rounds.filter(r=>r.week===week)){
            for(const m of r.fixtures)play(s,r,m);
            if(r.league)sortRows(s.tables[r.id]);
            if(r.group!=null)sortRows(s.groups[r.id][r.group]);
            if(r.second)second(s,r);
            if(r.id==='unlStay'&&r.ko)promotions(s,r);
            else if(r.id==='unl'&&r.ko&&week===38)knock(s,'unl',45,winners(r));
            else if(r.ko&&!r.bronze)knockout(s,r);
        }
        // У Азии самый длинный путь. Отдельное окно для предварительных
        // матчей оставляет время между азиатским и межконтинентальным стыками.
        if(week===44&&s.year%4===3)s.routes.AFC=route(firstRegionalRound('AFC'));
        if(windows.includes(week)){
            for(const slot of [0,1])for(const c of Object.keys(s.routes))qualifying(s,c,slot);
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
        if(week===43){
            for(const id of leagues)s.win[id]=s.tables[id][0].name;
            const a=s.tables.rpl,b=s.tables.fnl;
            two(s,'promotion',[45,46],'Стыки',[[b[3].name,a[12].name],[b[2].name,a[13].name]]);
        }
        if(week===44&&s.year%4===1)intercontinental(s);
        if(week===47)for(const id of ['euro','worldcup','copa']){
            const g=s.groups[id];
            if(!g)continue;
            const q={};
            for(const name of leaders(g,2).slice(0,id==='worldcup'?8:id==='euro'?4:0))q[name]='third';
            const f=nationPlayoffPairs(g,q,id).map(pair=>pair.map(t=>t.name));
            schedule(s,id,48,label(f.length*2),f,{ko:true,neutral:true});
        }
    }
    function totals(seasons,id=''){
        const players=new Map(),titles=new Map();
        for(const s of seasons){
            const people=new Map();
            for(const [team,list] of Object.entries(s.rosters))for(const p of list)people.set(team+'|'+p.name,p);
            for(const [k,n] of Object.entries(s.win))if(!id||id===k)titles.set(n,(titles.get(n)||0)+1);
            for(const r of s.rounds)if(!id||id===r.id)for(const m of r.fixtures){
                for(const [side,name,assist] of m.goals||[]){
                    const team=side?m.b:m.a;
                    for(const [player,field] of [[name,'goals'],[assist,'assists']]){
                        if(!player)continue;
                        const person=people.get(team+'|'+player);
                        const key=person?.id||team+'|'+player;
                        if(!players.has(key))players.set(key,{name:player,age:person?.age,teams:new Set(),goals:0,assists:0});
                        const p=players.get(key);
                        p.teams.add(team);p[field]++;
                    }
                }
            }
        }
        const all=[...players.values()].sort((a,b)=>(b.goals+b.assists)-(a.goals+a.assists)||b.goals-a.goals);
        return {all,goals:all.slice().sort((a,b)=>b.goals-a.goals),assists:all.slice().sort((a,b)=>b.assists-a.assists),
            young:all.find(p=>p.age<=21),titles:[...titles].sort((a,b)=>b[1]-a[1])};
    }
    function upcomingQualifiers(s){
        const n=s.week+1;
        if(!windows.includes(n))return [];
        const ids=Object.keys(s.routes).filter(id=>!s.routes[id].direct);
        if(n===44&&s.year%4===3)ids.push('AFC');
        if(n===44&&s.year%4===1)ids.push('inter');
        return ids;
    }
    return {create,advance,play,totals,title,season,leagues,europe,upcomingQualifiers};
})();

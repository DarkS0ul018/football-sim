// Первый сезон использует точки входа 2026/27. Дальше состав каждой стадии
// определяется таблицами, кубками и результатами двухматчевых противостояний.
const WorldEurope=(()=>{
    const ids=['ucl','uel','uecl'];
    const top=Object.keys(TOP5_LEAGUES);
    const cup=k=>k[0]==='K'?'uecl':k[0]==='E'?'uel':'ucl';
    const stages=['Первый раунд','Второй раунд','Третий раунд','Раунд плей-офф','Общий этап'];
    const label=k=>+k[1]===4?stages[4]:'Отбор · '+stages[k[1]]+
        (k[0]==='C'||k[2]==='C'?' · Путь чемпионов':k[0]==='L'?' · Путь лиг':'');
    const template=()=>Object.fromEntries(Object.entries(EURO_ACCESS).map(([name,[,k]])=>[shownNameOf(name),k]));
    const country=n=>euroAssociation(n,'realistic');
    const guests=()=>Object.keys(EURO_ACCESS).map(shownNameOf).filter(n=>!top.includes(country(n).toLowerCase()));
    const quota=Object.values(EURO_ACCESS).reduce((a,[,k])=>{a[k]=(a[k]||0)+1;return a;},{});
    const rank=(a,b)=>b.total-a.total||b.years[4]-a.years[4]||b.years[3]-a.years[3]||
        b.years[2]-a.years[2]||b.years[1]-a.years[1]||a.code.localeCompare(b.code);
    const rows=data=>Object.entries(data).map(([code,years])=>({code,years,total:years.reduce((a,b)=>a+b,0)})).sort(rank);
    const group=access=>Object.fromEntries(ids.map(id=>[id,Object.keys(access).filter(n=>cup(access[n])===id)]));
    function bonus(id,i){
        if(id==='uecl')return Math.max(0,i<8?4-i*.25:2-(i-8)*.125);
        return (id==='ucl'?6:0)+Math.max(0,6-i*.25);
    }
    function ranking(s){
        const points=new Map(Object.keys(s.uefa.access).map(n=>[n,0]));
        for(const id of ids){
            const table=s.tables[id];
            if(table[0]?.p)table.forEach(({name},i)=>points.set(name,bonus(id,i)));
        }
        for(const r of s.rounds)if(ids.includes(r.id)){
            const add=!r.qual&&!r.league&&r.week>31&&r.fixtures.length<=8?{ucl:1.5,uel:1,uecl:.5}[r.id]:0;
            for(const m of r.fixtures){
                if(add&&!m.first)for(const n of [m.a,m.b])points.set(n,points.get(n)+add);
                if(m.x==null)continue;
                const f=r.qual?.5:1;
                points.set(m.a,points.get(m.a)+f*(m.x>m.y?2:m.x===m.y?1:0));
                points.set(m.b,points.get(m.b)+f*(m.x<m.y?2:m.x===m.y?1:0));
            }
        }
        const by=new Map();
        for(const [name,value] of points){
            const code=country(name);
            if(!by.has(code))by.set(code,[]);
            by.get(code).push({name,value});
        }
        const table=Object.entries(s.uefa.previous).map(([code,prior])=>{
            const clubs=by.get(code)||[];
            const current=Math.floor(clubs.reduce((sum,t)=>sum+t.value,0)*1000/Math.max(1,clubs.length));
            const years=[...prior.slice(1),current];
            return {code,clubs,years,current,total:years.reduce((a,b)=>a+b,0)};
        }).sort(rank);
        const eps=table.filter(t=>t.clubs.length).sort((a,b)=>b.current-a.current).slice(0,2).map(t=>t.code);
        return {table,eps,points};
    }
    // Коэффициент пятилетия с годовым лагом задаёт доступ, а две путёвки
    // за лучший отдельный сезон опираются на текущий год.
    function allocate(s){
        const {eps,points}=ranking(s);
        const order=rows(s.uefa.previous).map(r=>r.code).filter(c=>c!=='RUS');
        const domestic=order.map(c=>c.toLowerCase()).filter(c=>top.includes(c));
        // В новых лигах сохраняем число путёвок ассоциации, меняем клубы
        // по таблице. Кубок даёт приоритет после мест в Лиге чемпионов.
        const pool=guests(),used=new Map(),remaining={...quota};
        const assign=(name,k)=>{
            if(!name||used.has(name)||!remaining[k])return false;
            used.set(name,k);remaining[k]--;return true;
        };
        const listings=new Map();
        for(const c of domestic)listings.set(c.toUpperCase(),s.tables[c].map(r=>r.name));
        for(const n of pool){
            const code=country(n);
            if(!listings.has(code))listings.set(code,[]);
            listings.get(code).push(n);
        }
        for(const [code,list] of listings)if(!top.includes(code.toLowerCase())){
            const c=code.toLowerCase(),rows=s.tables[c];
            if(ADDED_LEAGUES[c]&&rows?.length){
                const ordered=rows.map(t=>t.name),winner=s.win['cup-'+c];
                const guaranteed=[s.win.ucl,s.win.uel,s.win.uecl,winner].filter(n=>ordered.includes(n));
                const limit=list.length;
                const picks=[...new Set([ordered[0],...guaranteed,...ordered])].slice(0,limit);
                const result=ordered.filter(n=>picks.includes(n));
                if(result.indexOf(winner)>2){
                    result.splice(result.indexOf(winner),1);result.splice(2,0,winner);
                }
                for(const n of list)pool.splice(pool.indexOf(n),1);
                pool.push(...result);
                listings.set(code,result);
                continue;
            }
            list.sort((a,b)=>(points.get(b)||0)-(points.get(a)||0)||ratingOf(b)-ratingOf(a));
            // Обладатель ЛК имеет гарантированное место в общем этапе ЛЕ.
            if(list[0]===s.win.uecl&&list.length>1)[list[0],list[1]]=[list[1],list[0]];
        }
        const available=c=>listings.get(c)?.find(n=>!used.has(n));
        const take=(c,k)=>assign(available(c),k);
        for(const c of domestic)for(let i=0;i<(c===domestic[4]?3:4);i++)take(c.toUpperCase(),'C4');
        for(const n of [s.win.ucl,s.win.uel])assign(n,'C4');
        const outside=order.filter(c=>!domestic.includes(c.toLowerCase())&&listings.has(c));
        // У Лихтенштейна нет чемпионата, путёвку получает обладатель кубка.
        // Остальные 48 чемпионов делят 6 прямых мест и 42 места в отборе.
        const champions=outside.filter(c=>c!=='LIE');
        const champion=c=>listings.get(c)[0];
        let direct=champions.length-quota.C0-quota.C1-quota.C3-
            champions.filter(c=>used.has(champion(c))).length;
        for(const c of champions)if(direct&&assign(champion(c),'C4'))direct--;
        for(const k of ['C3','C1','C0']){
            for(const code of champions)if(remaining[k])assign(champion(code),k);
        }
        // Победитель еврокубка сохраняет право на более высокий турнир.
        if(listings.has('LIE')&&s.win.uecl!==champion('LIE'))take('LIE','K1');
        const extra=[];
        for(const code of eps){
            const n=available(code);
            if(assign(n,'C4'))extra.push(n);
        }
        take(domestic[4].toUpperCase(),'L2');
        for(const c of domestic){
            const code=c.toUpperCase();
            if(!assign(s.win['cup-'+c],'E4'))take(code,'E4');
            take(code,'E4');
        }
        assign(s.win.uecl,'E4');
        // Заполняем свободные прямые места в порядке рейтинга ассоциаций.
        for(const code of outside)if(remaining.C4)take(code,'C4');
        for(const c of domestic)take(c.toUpperCase(),'K3');
        // Внешний пул ограничен. При переходе бонусов за пределы пяти лиг
        // оставшиеся места заполняют следующие команды внутренних таблиц.
        for(const c of domestic)if(used.size+pool.filter(n=>!used.has(n)).length<237)
            take(c.toUpperCase(),remaining.E4?'E4':'E3');
        for(const code of outside)if(remaining.E4)take(code,'E4');
        // Одна команда без внутреннего чемпионата представляет одну позицию
        // в списке своей ассоциации. Более поздние раунды достаются лидерам.
        const tiers=outside.map(c=>listings.get(c).filter(n=>!used.has(n)));
        const candidates=Array.from({length:10},(_,i)=>tiers.map(a=>a[i]).filter(Boolean)).flat();
        const nonLeague=()=>outside.flatMap(c=>listings.get(c).slice(1)).filter(n=>!used.has(n));
        const leagueCodes=new Set();
        for(const k of ['L2','L1'])for(const code of outside){
            if(remaining[k]&&!leagueCodes.has(code)&&take(code,k))leagueCodes.add(code);
        }
        for(const k of ['E3','E2','E1','E0','K1','K0']){
            for(const n of nonLeague().sort((a,b)=>listings.get(country(a)).indexOf(a)-listings.get(country(b)).indexOf(b))){
                if(!remaining[k])break;
                assign(n,k);
            }
            for(const n of candidates)if(remaining[k])assign(n,k);
        }
        if(used.size!==237)throw Error('Неполная заявка еврокубков · '+used.size);
        s.uefa.extra=extra;
        return Object.fromEntries(used);
    }
    function setup(s,prev,schedule){
        let access=prev?.uefa?.next||template();
        const previous=prev?.uefa?Object.fromEntries(ranking(prev).table.map(t=>[t.code,t.years])):
            Object.fromEntries(Object.entries(UEFA_HISTORY).map(([c,data])=>[c,data.slice(-5)]));
        if(prev&&!prev.uefa){
            // Старый сезон не меняем. Для посева берём его реальные итоги.
            const known=Object.fromEntries(ids.flatMap(id=>prev.entrants[id].map(n=>[n,''])));
            const recent={...prev,uefa:{access:known,previous}};
            access=allocate(recent);
        }
        s.uefa={access,previous,waiting:{}};
        for(const id of ids){s.tables[id]=[];s.entrants[id]=[];}
        for(const [n,k] of Object.entries(access))enter(s,n,k);
        draw(s,0,schedule);
    }
    function enter(s,name,key){
        if(key[1]==='4')s.entrants[cup(key)].push(name);
        else (s.uefa.waiting[key]??=[]).push(name);
    }
    function allowed(a,b){
        const x=country(a),y=country(b);
        return x!==y&&!['ESP-GIB','GIB-ESP','UKR-BLR','BLR-UKR','ARM-AZE','AZE-ARM','KOS-SRB','SRB-KOS','BIH-KOS','KOS-BIH'].includes(x+'-'+y);
    }
    // Паросочетание с перестановкой уже выбранного соперника. Никто не
    // получает повторную путёвку из-за неудачной последней пары.
    function pairs(teams){
        if(teams.length%2)throw Error('Нечётное число участников отбора');
        const size=teams.length/2,ranked=shuffle(teams).sort((a,b)=>ratingOf(b)-ratingOf(a));
        for(let attempt=0;attempt<48;attempt++){
            const ordered=attempt<2?ranked:shuffle(teams);
            const left=shuffle(ordered.slice(0,size)),right=shuffle(ordered.slice(size));
            const picks=new Map();
            function place(a,seen){
                for(const b of right)if(!seen.has(b)&&allowed(a,b)){
                    seen.add(b);
                    if(!picks.has(b)||place(picks.get(b),seen)){picks.set(b,a);return true;}
                }
                return false;
            }
            if(left.every(n=>place(n,new Set())))return [...picks].map(pair=>Math.random()<.5?pair:pair.reverse());
        }
        throw Error('Нет допустимых пар · '+teams.join(', '));
    }
    function draw(s,index,schedule){
        for(const key of ['C','L','E','K'].flatMap(k=>[k+index,k+index+'C'])){
            const list=s.uefa.waiting[key];
            if(!list?.length)continue;
            delete s.uefa.waiting[key];
            schedule(s,cup(key),index*2+1,label(key)+' · 1',pairs(list),{mid:true,qual:key});
        }
    }
    function finish(s,r,schedule){
        const key=r.qual,index=+key[1],type=key[0];
        if(!r.ko){
            const ret=schedule(s,r.id,r.week+1,label(key)+' · 2',r.fixtures.map(m=>[m.b,m.a]),{ko:true,mid:true,qual:key});
            ret.fixtures.forEach((m,i)=>{
                const f=r.fixtures[i];m.first=[f.y,f.x];m.carry=f.y-f.x;
            });
            return;
        }
        const bye=key==='C0'?new Set(shuffle(r.fixtures).slice(0,2)):null;
        for(const m of r.fixtures){
            const lost=m.winner===m.a?m.b:m.a;
            const next=(type==='L'&&index===3?'C':type)+(index+1)+(type==='K'&&key[2]==='C'&&index<3?'C':'');
            const drop=key==='C0'?(bye.has(m)?'K2C':'K1C'):({C1:'E2C',L1:'E2',C2:'E3',L2:'E4',C3:'E4',L3:'E4',
                E0:'K1',E1:'K2',E2:'K3',E2C:'K3C',E3:'K4'})[key];
            enter(s,m.winner,next);if(drop)enter(s,lost,drop);
            m.route=[next,drop||null];
        }
    }
    function validate(s,fail){
        if(!s.uefa)return;
        const {access,previous,next,waiting}=s.uefa;
        if(!previous||Object.keys(previous).length!==Object.keys(UEFA_HISTORY).length||!waiting||
            s.week<52&&next||s.week===52&&!s.nextEurope)fail();
        for(const code of Object.keys(UEFA_HISTORY)){
            if(!Array.isArray(previous?.[code])||previous[code].length!==5||
                previous[code].some(v=>!Number.isSafeInteger(v)||v<0))fail();
        }
        for(const data of [access,...(s.week===52?[next]:[])]){
            if(!data||Object.keys(data).length!==237)fail();
            const check={...quota};
            for(const [name,k] of Object.entries(data))if(!s.rosters[name]||!Object.hasOwn(check,k)||--check[k]<0)fail();
        }
        const active=ids.flatMap(id=>s.entrants[id]);
        for(const [k,names] of Object.entries(waiting)){
            if(!/^(?:C[0-3]|L[1-3]|E[0-3]|E2C|K[0-3]|K[1-3]C)$/.test(k)||!Array.isArray(names)||s.week>=8)fail();
            active.push(...names);
        }
        if(new Set(active).size!==active.length||active.some(n=>!Object.hasOwn(access,n))||
            s.week>=8&&ids.some(id=>s.entrants[id].length!==36))fail();
        if(s.week===52)for(const id of ids)if(s.nextEurope[id].some(n=>cup(next[n])!==id))fail();
    }
    return {cup,label,ids,ranking,allocate,group,setup,guests,draw,finish,validate,rows,country,quota};
})();

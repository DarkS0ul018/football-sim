// Время здесь календарное. Форма принадлежит человеку, карточки — соревнованию.
const WorldPlayers=(()=>{
    const slot=r=>r.slot??(r.mid?0:1);
    const day=(s,r)=>(s.year-2026)*364+((r?.week??s.week+1)-1)*7+(r?slot(r):s.phase||0)*3;
    const clubs=s=>[...new Set([...Object.values(s.pools).flat(),...(s.uefa?WorldEurope.guests():Object.values(s.entrants).flat())])];
    const managed=(s,name)=>name===s.coach?.club||name===s.coach?.country;
    const plan=(s,n)=>s.plans[n]||getClubTactics(n,ratingOf(n));
    const windowOpen=s=>s.week<6||s.week>=23&&s.week<28;
    const round=n=>Math.round(n*10)/10;
    const price=(p,y)=>round(Math.max(.2,12*Math.exp((p.rating-80)/5.7)*
        (p.age<24?1.27:p.age>29?Math.pow(.82,p.age-29):1)*(p.until===y+1?.64:1)));
    const extendCost=(s,p)=>round(Math.max(.1,price(p,s.year)*.09));
    const term=(s,p)=>s.year+1+Math.floor(hashString(p.id+'term')*4);
    function number(list){
        const used=new Set(list.map(p=>p.number));
        for(let i=1;i<=99;i++)if(!used.has(i))return i;
        throw Error('Нет свободных номеров');
    }
    function base(n){
        return buildBaseRoster(n,ratingOf(n)).map(p=>({id:p.playerId?'p'+p.playerId:n+'|'+p.name,
            name:p.name,age:p.age??null,rating:p.rating,position:p.position,number:p.number,detail:p.positionDetail}));
    }
    function roster(s,n){
        if(!Object.hasOwn(s.rosters,n)){
            const pool=base(n);
            const club=!NATIONS[n];
            const byId=club?null:new Map(clubs(s).flatMap(name=>s.rosters[name]||[]).map(p=>[p.id,p]));
            for(const p of pool){
                if(p.age)p.age+=s.year-2026;
                if(club)p.until=term(s,p);
                else if(byId.has(p.id))p.rating=byId.get(p.id).rating;
            }
            s.rosters[n]=pool;
        }
        return s.rosters[n];
    }
    function academy(s,n,list,position,index){
        const id='y'+s.year+'-'+n+'-'+index;
        const names=base(n).map(p=>p.name);
        const choice=suffix=>names[Math.floor(hashString(id+suffix)*names.length)].trim().split(' ');
        const first=choice('first')[0],last=choice('last').at(-1);
        let name=first+' '+last;
        if(list.some(p=>p.name===name))name+=' '+String(s.year).slice(-2)+'-'+index;
        return {id,name,number:number(list),age:17+Math.floor(hashString(id)*3),position,
            rating:Math.round(clamp(ratingOf(n)-20+hashString('talent'+id)*14,45,82)),until:s.year+4};
    }
    function uniqueNumbers(list){
        const used=new Set();
        for(const p of list){
            if(!Number.isInteger(p.number)||p.number<1||p.number>99||used.has(p.number))p.number=number(list);
            used.add(p.number);
        }
    }
    function migrate(s,rollover=false){
        if(s.schema===2)return s;
        s.coach??={club:'',country:''};
        s.plans??={};s.health??={};s.lines??={};s.market??=[];s.departed??={};s.money??={};s.phase??=0;
        s.news??={retired:0,youth:0};
        for(const [name,list] of Object.entries(s.rosters)){
            // Переход сезона сохраняет возраст воспитанников, номера после
            // трансферов, амплуа и уже подписанные контракты.
            if(!rollover){
                const data=new Map(base(name).map(p=>[p.id,p]));
                for(const p of list){
                    const original=data.get(p.id);
                    p.number??=original?.number;
                    p.detail??=original?.detail;
                    if(!original?.age)p.age=null;
                    if(!NATIONS[name])p.until??=term(s,p);
                }
            }
            uniqueNumbers(list);
        }
        for(const n of clubs(s)){
            roster(s,n);
            s.money[n]??=Math.round(clamp(22*Math.exp((ratingOf(n)-80)/6),3,175));
        }
        s.schema=2;
        return s;
    }
    function start(s,prev){
        if(prev){
            migrate(prev);
            s.coach={...prev.coach};s.plans=structuredClone(prev.plans);
            s.news={retired:0,youth:0};s.health={};s.money={};
            const growth=new Map(),retired=new Set(),replacement=new Map();
            for(const [id,h] of Object.entries(prev.health)){
                if(h.until>day(s)||h.load>0)s.health[id]={day:h.day,load:h.load,until:h.until,injury:h.injury};
            }
            const minutes={};
            for(const rows of Object.values(prev.lines))for(const [id,l] of Object.entries(rows))minutes[id]=(minutes[id]||0)+l[0];
            const teams=[...clubs(s),...Object.keys(prev.rosters).filter(n=>NATIONS[n])];
            for(const n of teams){
                if(!prev.rosters[n])continue;
                const list=s.rosters[n]=[],vacant=[];
                for(const old of prev.rosters[n]){
                    const p={...old};
                    if(p.age)p.age++;
                    const late=p.position==='GK'?3:0;
                    if(retired.has(p.id)||p.age>=35+late+Math.floor(6*hashString(p.id+'retirement'))){
                        if(!retired.has(p.id))s.news.retired++;
                        retired.add(p.id);vacant.push(p);continue;
                    }
                    if(!growth.has(p.id)){
                        const dev=hashString(p.id+s.year);
                        const delta=!p.age?0:p.age<24?Math.floor(dev*2+Math.min(1.8,(minutes[p.id]||0)/1300)):
                            p.age>30+late?-Math.floor(dev*1.6+(p.age-30-late)*.38):dev<.16?1:dev>.88?-1:0;
                        const trained=prev.development?.people[p.id]?.growth||0;
                        growth.set(p.id,clamp(p.rating+(delta>0?Math.max(0,delta-Math.ceil(trained/2)):delta),40,Math.max(p.potential||96,p.rating)));
                    }
                    p.rating=growth.get(p.id);
                    list.push(p);
                }
                vacant.forEach((old,i)=>{
                    // Если завершил карьеру игрок сборной, учитываем его преемника из клуба.
                    const candidate=NATIONS[n]&&replacement.get(old.id);
                    const youth=candidate&&!list.some(p=>p.name===candidate.name)?
                        {...candidate,number:number(list)}:academy(s,n,list,old.position,i);
                    if(NATIONS[n])delete youth.until;
                    else{
                        const nation=WorldCoach.passport(old);
                        if(nation)youth.nation=nation;
                        replacement.set(old.id,youth);
                    }
                    list.push(youth);
                    if(!candidate)s.news.youth++;
                });
                if(!NATIONS[n])s.money[n]=round(Math.min(250,.45*prev.money[n]+clamp(22*Math.exp((ratingOf(n)-80)/6),3,175)
                    +(s.uefa?0:s.entrants.ucl.includes(n)?25:s.entrants.uel.includes(n)?12:0)));
            }
        }
        migrate(s,!!prev);
        return s;
    }
    function canMove(s,from,to,p){
        const src=s.rosters[from],dst=s.rosters[to];
        return !!(src&&dst&&p&&src.includes(p)&&to!==from&&!NATIONS[from]&&!NATIONS[to]&&
            !s.market.some(t=>t.id===p.id)&&WorldDevelopment.space(s,to)&&!dst.some(t=>t.name===p.name||t.id===p.id)
            &&!(s.departed[to]||[]).some(t=>t.name===p.name)
            &&WorldDevelopment.enoughAfterReturn(s,from,p));
    }
    function move(s,from,to,id,free=false,negotiated=null,loan=false){
        const p=s.rosters[from]?.find(p=>p.id===id);
        if(!windowOpen(s)||!canMove(s,from,to,p))throw Error('Переход недоступен');
        const fee=free&&p.until<=s.year?0:negotiated??price(p,s.year);
        if(!Number.isFinite(fee)||fee<0)throw Error('Неверная цена');
        if(fee>s.money[to])throw Error('Недостаточно средств');
        (s.departed[from]??=[]).push({...p});
        s.rosters[from].splice(s.rosters[from].indexOf(p),1);
        if(s.rosters[to].some(t=>t.number===p.number))p.number=number(s.rosters[to]);
        p.until=s.year+(p.age>32?2:4);
        s.rosters[to].push(p);
        WorldClub.post(s,to,loan?'Аренда':'Покупка',-fee,p.name);
        WorldClub.post(s,from,loan?'Аренда':'Продажа',fee,p.name);
        s.market.push({from,to,id,name:p.name,fee,week:s.week+1});
    }
    function extend(s,p){
        const n=s.coach.club,cost=extendCost(s,p);
        if(WorldDevelopment.active(s,p.id)||!s.rosters[n]?.includes(p)||p.until>s.year+2||cost>s.money[n]||s.week===52)throw Error('Продление недоступно');
        p.until+=p.age>=32?1:3;WorldClub.post(s,n,'Продление',-cost,p.name);
    }
    function offer(s,p){
        const club=s.coach.club;
        const fee=price(p,s.year);
        if(s.uefa){
            let buyer,best=-3;
            for(const to of clubs(s)){
                if(to===club||s.money[to]<fee||Math.abs(ratingOf(to)-p.rating)>6)continue;
                const view=WorldMarket.plan(s,to);
                const score=WorldMarket.score(p,fee,view,view.needs.find(q=>q.position===p.position));
                if(score>best&&canMove(s,club,to,p)){buyer=to;best=score;}
            }
            return buyer;
        }
        return clubs(s).filter(to=>s.money[to]>=fee&&Math.abs(ratingOf(to)-p.rating)<=5&&canMove(s,club,to,p))
            .sort((a,b)=>Math.abs(ratingOf(a)-p.rating)-Math.abs(ratingOf(b)-p.rating))[0];
    }
    function transferDay(s){
        if(s.uefa)return WorldMarket.transferDay(s);
        if(![2,5,24,27].includes(s.week+1))return;
        const pool=shuffle(clubs(s).filter(n=>!managed(s,n)));
        for(let i=0;i<pool.length-1;i+=2){
            const from=pool[i],to=pool[i+1];
            if(Math.random()>.43)continue;
            const candidate=shuffle(s.rosters[from]).find(p=>p.position!=='GK'&&Math.abs(ratingOf(to)-p.rating)<6
                &&canMove(s,from,to,p)&&price(p,s.year)<=s.money[to]);
            if(candidate)move(s,from,to,candidate.id);
        }
    }
    function condition(s,p,r){
        const h=s.health[p.id],now=day(s,r);
        const days=Math.max(0,(h?.until||0)-now);
        const rest=h?Math.max(0,now-h.day):0;
        const load=Math.max(0,(h?.load||0)-rest*(p.age>=32?4.7:5.6));
        return {fitness:Math.round(100-load),days,injury:days?h.injury:null,
            suspended:h?.bans?.[r?.id]?.games||0};
    }
    // План привязан к этой паре и к личным идентификаторам, номера могут перейти новичку.
    function matchPlan(s,r,n){
        if(!r||!managed(s,n))return;
        return r.fixtures.find(m=>m.x==null&&m.prep?.team===n&&(m.a===n||m.b===n))?.prep;
    }
    function validPlan(m,d){
        return !!d&&[m.a,m.b].includes(d.team)&&Object.hasOwn(FORMATIONS,d.formation)&&
            FORMATIONS[d.formation].length===11&&Object.hasOwn(STYLES,d.style)&&Object.hasOwn(LINES,d.line)&&
            Array.isArray(d.xi)&&d.xi.length===11&&new Set(d.xi.map(q=>q?.id)).size===11&&
            d.xi.every((q,i)=>typeof q?.id==='string'&&(!q.role||Object.hasOwn(rolesFor(FORMATIONS[d.formation][i][0]),q.role))&&
                (!q.order||['stay','rush','cover','press','take','create','finish'].includes(q.order)))&&
            [d.attackFocus,d.setPieces].every(o=>o&&typeof o==='object'&&Object.values(o).every(id=>d.xi.some(p=>p.id===id)));
    }
    function draft(s,r,m,t){
        const squad=getSquad(t),{formation,style,line}=squad;
        const players=WorldCoach.matchList(s,t.name,r);
        const id=num=>players.find(p=>p.number===num)?.id;
        const xi=squad.lineup.map((num,i)=>{
            const role=squad.roles?.[num];
            return {id:id(num),role:Object.hasOwn(rolesFor(FORMATIONS[formation][i][0]),role)?role:null,order:squad.orders?.[num]};
        });
        const map=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj?.[k]!=null&&squad.lineup.includes(obj[k])).map(k=>[k,id(obj[k])]));
        const d={team:t.name,formation,style,line,xi,captain:id(squad.captain),
            attackFocus:map(squad.attackFocus,['creator','finisher']),setPieces:map(squad.setPieces,['direct','delivery','corner','penalty'])};
        if(!managed(s,t.name)||!validPlan(m,d)||xi.some(q=>{const p=players.find(p=>p.id===q.id);
            const c=condition(s,p,r);return c.days||c.suspended;}))throw Error('Проверьте доступность игроков в стартовом составе');
        return d;
    }
    function teamSheet(s,n,r){
        const d=matchPlan(s,r,n);
        const tactic=d?{formation:d.formation,style:d.style,line:d.line}:WorldClub.tactic(s,n,r);
        const selection=WorldCoach.matchList(s,n,r);
        if(!s.uefa)uniqueNumbers(selection);
        const players=selection.map(p=>({...p,...condition(s,p,r),
            rating:clamp(p.rating+WorldDevelopment.adjust(s,n,p),1,99)}));
        for(const p of players)p.priority=WorldDevelopment.priority(s,n,p);
        const pool=players.filter(p=>!p.days&&!p.suspended);
        const xi=[];
        const value=p=>p.rating-(100-p.fitness)*.55;
        const chosen=d?.xi.map(q=>pool.find(p=>p.id===q.id));
        const retained=new Set(chosen?.filter(Boolean));
        for(const [i,[pos]] of FORMATIONS[tactic.formation].entries()){
            const pick=chosen?.[i];
            if(pick){
                const q=d.xi[i];
                pick.order=q.order;pick.role=q.role;pick.slot=pos;
                pick.focusGoal=d.attackFocus.finisher===q.id;
                pick.focusAssist=d.attackFocus.creator===q.id;
                xi.push(pick);pool.splice(pool.indexOf(pick),1);continue;
            }
            const rank=p=>value(p)-(pos===p.position?-p.priority:pos==='GK'||p.position==='GK'?70:18);
            pool.sort((a,b)=>Number(retained.has(a))-Number(retained.has(b))||rank(b)-rank(a));
            if(pool.length){const p=pool.shift();p.slot=pos;xi.push(p);}
        }
        const avg=xi.reduce((a,p)=>a+p.rating-(100-p.fitness)*.24,0)/11;
        return {tactic,players,xi,d,power:ratingOf(n)*.53+avg*.47};
    }
    function rotations(sheet,length){
        const slots=sheet.xi.map(p=>({p,start:0,end:length}));
        const bench=sheet.players.filter(p=>!p.days&&!p.suspended&&!sheet.xi.includes(p));
        const starters=slots.filter(e=>(e.p.slot||e.p.position)!=='GK').sort((a,b)=>a.p.fitness-b.p.fitness||a.p.rating-b.p.rating);
        let count=0;
        for(const e of starters){
            const sub=bench.filter(p=>p.position===(e.p.slot||e.p.position)&&p.fitness>68).sort((a,b)=>b.rating-a.rating)[0];
            if(!sub||sub.rating<e.p.rating-14&&e.p.fitness>=85)continue;
            e.end=55+count*6+Math.floor(Math.random()*7);
            // При замене сохраняется задание на позиции. Персональный
            // приоритет исполнителя на сменщика не переносится.
            sub.slot=e.p.slot;sub.order=e.p.order;sub.role=e.p.role;
            slots.push({p:sub,start:e.end,end:length});
            bench.splice(bench.indexOf(sub),1);
            if(++count===5||count>=3&&Math.random()<.36)break;
        }
        return slots;
    }
    function bind(s,r,match){
        if(WorldCoach.needsCall(s,r)&&[match.team1.name,match.team2.name].includes(s.coach.country))WorldCoach.call(s,s.coach.country,r,[],true);
        if(match.world)match.world.managers=Object.fromEntries(['team1','team2'].map(k=>[k,
            managed(s,match[k].name)?null:WorldClub.coach(match[k].name).key]));
        for(const t of [match.team1,match.team2]){
            const sheet=teamSheet(s,t.name,r);
            state.rosters[t.name]=sheet.players.map(p=>({name:p.name,number:p.number,rating:p.rating,
                position:p.position,positionDetail:p.detail,age:p.age,origTeam:t.name,starter:sheet.xi.includes(p),
                playerId:/^p\d+$/.test(p.id)?Number(p.id.slice(1)):null}));
        }
        initPlayerStats();
        for(const t of [match.team1,match.team2]){
            const sheet=teamSheet(s,t.name,r);
            initTeamSquad(t,sheet.tactic);
            const squad=getSquad(t);
            for(const p of sheet.players){
                const row=squad.players[p.number];
                row.fitness=p.fitness;row.suspended=p.suspended;
                if(p.priority)row.worldPriority=p.priority;
                if(p.days)row.injury={matches:Math.ceil(p.days/7),type:p.injury+' · '+p.days+' дн.'};
            }
            squad.lineup=autoLineup(t);
            const d=sheet.d;
            if(d&&sheet.xi.length===11){
                const num=id=>sheet.xi.find(p=>p.id===id)?.number;
                squad.lineup=sheet.xi.map(p=>p.number);
                squad.captain=num(d.captain);
                for(const key of ['roles','orders'])squad[key]=Object.fromEntries(sheet.xi.map(p=>[p.number,p[key.slice(0,-1)]]));
                for(const [key,allowed] of [['attackFocus',['creator','finisher']],['setPieces',['direct','delivery','corner','penalty']]])
                    squad[key]=Object.fromEntries(allowed.map(k=>[k,num(d[key][k])]).filter(([,v])=>v!=null));
            }
        }
    }
    function report(sim){
        return ['team1','team2'].map(side=>{
            const t=sim.sides[side],length=sim.match.extraTime?120:90;
            const ratings=sim.playerRatings();
            return Array.from(t.appeared,number=>{
                let start=0,end=length;
                for(const e of sim.events)if(e.side===side){
                    if(e.type==='substitution'&&e.sub.number===number)start=e.minute;
                    if(e.type==='substitution'&&e.out.number===number||e.type==='card-red'&&e.player?.number===number)end=e.minute;
                }
                return {number,min:Math.max(1,end-start),red:t.sentOff.find(p=>p.number===number)?.banLen||Number(t.sentOff.some(p=>p.number===number)),
                    yellow:t.yellowed.has(number),injury:t.injured.get(number),mark:ratings.find(p=>p.side===side&&p.number===number)?.rating};
            });
        });
    }
    // Один учёт нагрузки для быстрого расчёта и полной трансляции.
    function record(s,r,m,sheets,live,report){
        const now=day(s,r);
        const rows=s.lines[r.id]??={};
        for(const [i,n] of [m.a,m.b].entries()){
            const {players,xi,tactic}=sheets[i];
            for(const p of players){
                const ban=s.health[p.id]?.bans?.[r.id];
                if(ban?.games)ban.games--;
            }
            const against=i?m.x:m.y,diff=(i?m.y:m.x)-against;
            const events=m.goals.filter(g=>g[0]===i);
            const length=m.extra?120:90;
            const appeared=report?.[i]||xi.map(p=>({number:p.number,min:length}));
            WorldDevelopment.record(s,n,players,appeared,diff);
            for(const entry of appeared){
                const p=players.find(q=>entry.id?q.id===entry.id:q.number===entry.number);
                if(!p)continue;
                const h=s.health[p.id]??={};
                const minutes=entry.min;
                const intensity=(STYLES[tactic.style]?.fatigue||1)*(p.position==='GK'?.37:1);
                h.load=round(Math.min(67,100-p.fitness+minutes*.34*intensity));
                h.day=now;
                if(NATIONS[n])h.international=now;
                const injury=live?entry.injury:typeof prefs!=='undefined'&&prefs.injuries===false?null:
                    Math.random()<.0065*minutes/90*intensity*(1+(100-p.fitness)/20)?rollInjury():null;
                if(injury){
                    h.until=now+WorldClub.recovery(s,n,injury.matches*6);h.injury=injury.type;
                    (m.absences??=[]).push([i,p.name,injury.type,h.until-now]);
                }
                const red=live?entry.red:Number(Math.random()<.003*minutes/90);
                const yellow=live?entry.yellow:Math.random()<(p.position==='DEF'?.2:.11)*minutes/90;
                if(red||yellow){
                    const b=(h.bans??={})[r.id]??={games:0,yellow:0};
                    if(red)b.games+=red;
                    else if(++b.yellow>=3){b.games++;b.yellow=0;}
                    if(b.games)(m.absences??=[]).push([i,p.name,red?'Удаление':'Перебор карточек',-b.games]);
                }
                const goals=events.filter(g=>g[1]===p.name).length,passes=events.filter(g=>g[2]===p.name).length;
                const clean=Number(!against&&minutes>=60);
                const defense=p.position==='DEF'||p.position==='GK';
                const mark=entry.mark??clamp(6.25+.012*(p.rating-75)+.17*clamp(diff,-2,2)+goals*.89+passes*.59+
                    (defense?.68*clean-.16*Math.max(0,against-1):0)-.16*Number(yellow)-1.4*Number(!!red)+Math.random()*.58,3,10);
                // Минуты, сумма оценок с весом минут, сухие матчи, игры.
                const line=rows[p.id]??=[0,0,0,0];
                line[0]+=minutes;line[1]+=Math.round(mark*100*minutes);line[2]+=clean;line[3]++;
                // После аренды или перехода сохраняем клуб, за который сыграны минуты.
                const teams=line[4]??=[];
                if(!teams.includes(n))teams.push(n);
            }
        }
    }
    function prizes(s,id=''){
        const data=FootballWorld.totals([s],id);
        const people=new Map(),res=new Map();
        for(const [n,list] of Object.entries(s.rosters))for(const p of list)people.set(p.id,p);
        for(const dict of [s.departed,s.callExtras])for(const list of Object.values(dict||{}))
            for(const p of list)if(!people.has(p.id))people.set(p.id,p);
        const scorers=new Map(data.all.map(p=>[p.id,p]));
        for(const [comp,rows] of Object.entries(s.lines||{})){
            if(id&&comp!==id)continue;
            const weight=({ucl:1.28,worldcup:1.36,euro:1.28,copa:1.2,uel:1.12,fnl:.78})[comp]||1;
            for(const [key,[min,rt,cs,count]] of Object.entries(rows)){
                const p=people.get(key);
                if(!p)continue;
                if(!res.has(key))res.set(key,{...p,minutes:0,mark:0,clean:0,games:0,points:0,
                    goals:scorers.get(key)?.goals||0,assists:scorers.get(key)?.assists||0});
                const a=res.get(key);
                a.minutes+=min;a.mark+=rt;a.clean+=cs;a.games+=count;
                a.points+=(rt/100-5.8*min)*weight;
            }
        }
        const ranked=[...res.values()];
        for(const p of ranked){
            p.average=round(p.mark/p.minutes/100);
            const defensive=p.position==='GK'||p.position==='DEF';
            p.score=round((p.points/90+(p.goals+.75*p.assists)*.45+(defensive?p.clean*.4:0))/Math.pow(p.minutes/90+6,.45));
        }
        ranked.sort((a,b)=>b.score-a.score||b.minutes-a.minutes);
        const eleven=Object.entries({GK:1,DEF:4,MID:3,FWD:3}).flatMap(([pos,n])=>ranked.filter(p=>p.position===pos).slice(0,n));
        return {ranked,eleven};
    }
    return {draft,validPlan,academy,number,offer,rotations,start,migrate,slot,day,clubs,managed,plan,roster,teamSheet,condition,bind,report,record,prizes,windowOpen,price,canMove,move,extend,extendCost,transferDay};
})();

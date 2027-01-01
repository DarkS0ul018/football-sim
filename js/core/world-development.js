// Персонал клуба. Все сроки в игровых неделях, деньги в млн €, зарплата в тыс. €/нед.
const WorldDevelopment=(()=>{
    const P=WorldPlayers,C=WorldCoach,round=x=>Math.round(x*10)/10;
    const plans={rest:'Восстановление',balanced:'Баланс',intense:'Интенсивный цикл',tactic:'Подготовка к матчу'};
    const roles={prospect:'Перспектива',rotation:'Ротация',starter:'Основа',leader:'Лидер'};
    const share={prospect:.10,rotation:.32,starter:.61,leader:.78};
    const focuses={normal:'По плану команды',growth:'Индивидуальная работа',rest:'Щадящая нагрузка'};
    const young=p=>p.age>0&&p.age<=23;
    const active=(s,id)=>s.development?.loans.find(l=>l.id===id&&!l.returned);
    const talent=p=>hashString('academy/'+p.id);
    function init(s,previous){
        if(!s.development){
            const d=s.development={groups:{},people:{},loans:[],scouts:[]};
            if(previous?.development){
                const old=previous.development;
                for(const [club,g] of Object.entries(old.groups)){
                    if(!s.rosters[club])continue;
                    d.groups[club]={plan:g.plan,last:0};
                    for(const p of s.rosters[club]){
                        const a=old.people[p.id];
                        if(a?.club!==club)continue;
                        const b=profile(s,club,p);
                        b.mood=Math.round(62+(a.mood-62)*.7);
                        b.focus=a.focus;b.mentor=a.mentor;
                        b.role=a.role;b.promise=a.promise?{...a.promise}:null;
                        b.request=a.request;
                        b.progress=Math.floor(a.progress*.5);
                    }
                }
            }
        }
        const n=s.coach.club;
        if(n&&s.rosters[n])open(s,n);
        WorldClub.init(s,previous);
        return s.development;
    }
    function open(s,n){
        const d=s.development;
        if(!d.groups[n])d.groups[n]={plan:'balanced',last:0};
        for(const p of s.rosters[n])profile(s,n,p);
        return d.groups[n];
    }
    function expected(s,n,p){
        const line=s.rosters[n].filter(q=>q.position===p.position&&q.id!==p.id);
        const ahead=line.filter(q=>q.rating>p.rating).length;
        const places={GK:1,DEF:4,MID:3,FWD:3}[p.position];
        if(ahead===0&&p.rating>=ratingOf(n)+1)return 'leader';
        if(ahead<places&&p.rating>=ratingOf(n)-6)return 'starter';
        return young(p)&&p.rating<ratingOf(n)-7?'prospect':'rotation';
    }
    function profile(s,n,p){
        const table=s.development.people;
        const old=table[p.id];
        if(old?.club===n)return old;
        return table[p.id]={club:n,role:expected(s,n,p),focus:'normal',mentor:'',mood:63,minutes:0,recent:[],
            growth:old?.growth||0,progress:old?.progress||0,promise:null,request:false,boost:0,last:0};
    }
    function inform(s,n,name,text,endOfWeek=false){
        if(n===s.coach.club)s.staff.history.unshift({week:Math.min(52,s.week+Number(!endOfWeek)),name,text});
    }
    function adjust(s,n,p){
        const a=s.development?.people[p.id];
        if(!a||a.club!==n)return 0;
        return clamp((a.mood>=83?1:a.mood<30?-2:a.mood<49?-1:0)+a.boost,-3,2);
    }
    // Приоритет только для автоподбора на родную позицию, без прибавки к навыкам.
    function priority(s,n,p){
        const a=s.development?.people[p.id],q=a?.promise;
        if(!q||a.club!==n||p.fitness<74||q.minutes>=q.goal)return 0;
        return clamp(Math.ceil((q.goal-q.minutes)/q.left/6)+4,5,16);
    }
    const target=a=>Math.ceil(share[a.role]*360);
    function promise(s,p){
        const a=s.development.people[p.id];
        if(!a||a.club!==s.coach.club||a.promise||a.mood>=50||s.week>=52)throw Error('Разговор недоступен');
        a.promise={left:4,minutes:0,goal:target(a)};
        inform(s,a.club,p.name,'Обещано '+a.promise.goal+' мин за 4 доступных матча');
    }
    // Считаем только те клубные встречи, в которых игрок мог выйти на поле.
    function record(s,n,players,entries,diff){
        const d=s.development;
        if(!d||NATIONS[n]||!d.groups[n]&&n!==s.coach.club)return;
        const group=open(s,n);
        group.games=(group.games||0)+1;
        const used=new Map(entries.map(e=>[e.number,e.min]));
        for(const p of players){
            if(p.days||p.suspended)continue;
            const a=d.people[p.id],min=used.get(p.number)||0;
            a.minutes+=min;
            a.recent.push(Math.min(90,min));if(a.recent.length>6)a.recent.shift();
            const ratio=a.recent.reduce((x,v)=>x+v,0)/(90*a.recent.length);
            const before=a.mood,gap=ratio-share[a.role];
            const trend=a.recent.length<4?0:clamp(Math.round(gap*10),-6,3);
            a.mood=clamp(a.mood+trend+Math.sign(diff)+Math.round((64-a.mood)*.045),10,98);
            if(a.promise){
                const q=a.promise;
                q.minutes+=min;
                if(!--q.left){
                    const kept=q.minutes>=q.goal;
                    a.mood=kept?Math.max(58,a.mood+15):Math.max(10,a.mood-14);
                    if(!kept)a.request=true;
                    inform(s,n,p.name,(kept?'Обещание выполнено':'Обещание нарушено')+' · '+q.minutes+' из '+q.goal+' мин');
                    a.promise=null;
                }
            }
            if(a.mood>=55)a.request=false;
            if(a.mood<30&&!a.request){
                a.request=true;
                inform(s,n,p.name,'Просит сменить клуб из-за нехватки игрового времени');
            }else if(before>=50&&a.mood<50&&gap<0)inform(s,n,p.name,'Недоволен игровым временем · '+Math.round(ratio*100)+'% минут');
        }
    }
    function mentors(s,n,p){
        return s.rosters[n].filter(q=>q.position===p.position&&q.age>=28&&q.id!==p.id&&q.rating>=p.rating-3);
    }
    function train(s,club,g){
        const d=s.development,now=P.day(s);
        const light=g.games>=2||g.plan==='rest';
        let training=0,resting=0;
        for(const p of s.rosters[club]){
            const a=profile(s,club,p);
            const health=s.health[p.id],cond=P.condition(s,p);
            a.boost=0;a.last=0;
            if(cond.days||health?.until>now-7||health?.international>=now-7){
                resting++;continue;
            }
            const rest=light||a.focus==='rest'||cond.fitness<76;
            const hard=!rest&&g.plan==='intense',extra=!rest&&a.focus==='growth';
            const load=rest?-11:(hard?10:2)+(extra?5:0);
            const h=s.health[p.id]??={};
            h.load=clamp(100-cond.fitness+load,0,67);h.day=now;
            a.boost=!rest&&g.plan==='tactic'?1:0;
            if(rest)resting++;else training++;
            const mentor=young(p)&&a.mentor&&mentors(s,club,p).some(q=>q.id===a.mentor&&!P.condition(s,q).days);
            const rate=young(p)?1.85+talent(p)*1.65:p.age&&p.age<29?.94:.45;
            const practice=a.recent.length?a.recent.reduce((x,m)=>x+m,0)/a.recent.length/90:0;
            const max=young(p)?2:1;
            if(a.growth>=max||p.rating>=(p.potential||96))continue;
            a.last=round(WorldClub.fitnessBonus(s,club)*rate*(rest?.35:hard?1.32:1)*(extra?1.35:1)*(mentor?1.18:1)*(.64+.75*practice)*(a.mood<45?.82:1));
            a.progress=round(a.progress+a.last);
            if(a.progress>=100){
                a.progress=round(a.progress-100);a.growth++;p.rating++;
                for(const [name,list] of Object.entries(s.rosters))if(NATIONS[name]){
                    const same=list.find(q=>q.id===p.id);
                    if(same)same.rating=p.rating;
                }
                inform(s,club,p.name,'Тренировки · рейтинг вырос до '+p.rating,true);
            }
        }
        g.last=s.week;g.resting=resting;g.training=training;g.games=0;
    }
    function week(s){
        const d=s.development;
        if(!d)return;
        for(const [n,g] of Object.entries(d.groups)){
            if(s.week<=46&&(n===s.coach.club||d.loans.some(l=>l.to===n&&!l.returned)))train(s,n,g);
            else {g.games=0;for(const p of s.rosters[n])if(d.people[p.id]?.club===n)d.people[p.id].boost=0;}
        }
        for(const q of d.scouts)if(!q.report&&q.due<=s.week)finishScout(s,q);
        if(s.week===52)for(const l of d.loans)if(!l.returned)returnLoan(s,l);
    }
    function find(s,id){
        for(const n of P.clubs(s)){
            const p=s.rosters[n].find(q=>q.id===id);
            if(p)return {n,p};
        }
    }
    const scouting=s=>s.development.scouts.filter(q=>q.club===s.coach.club);
    function assign(s,id){
        const club=s.coach.club,list=scouting(s),player=find(s,id);
        if(!club||!player||player.n===club||s.week>50)return 'Игрок недоступен для наблюдения.';
        if(list.some(x=>x.id===id))return 'Игрок уже в списке скаутов.';
        if(list.filter(x=>!x.report).length>=3)return 'Все трое скаутов заняты.';
        s.development.scouts.unshift({club,id,name:player.p.name,due:s.week+2});
        return 'Скаут изучит игрока за две недели.';
    }
    function finishScout(s,q){
        const {p,n}=find(s,q.id)||{};
        if(!p||n===q.club)q.report={closed:true};
        else{
            const line=s.rosters[q.club].filter(t=>t.position===p.position);
            const delta=p.rating-Math.max(...line.map(t=>t.rating));
            const growth=young(p)?Math.round(1+talent(p)*4+Math.max(0,22-p.age)*.6):p.age>=31?-2:1;
            const ceiling=clamp(p.rating+growth,40,p.potential||99);
            const stats=C.stats(s).get(p.id);
            q.report={n,delta,low:Math.max(40,ceiling-2),high:Math.min(p.potential||99,ceiling+2),role:expected(s,q.club,p),
                price:P.price(p,s.year),minutes:stats?.min||0,form:stats?.form||0,days:P.condition(s,p).days};
        }
        inform(s,q.club,q.name,'Готов отчёт скаута',true);
    }
    // Клуб-владелец сохраняет часть зарплаты и место в составе для возврата.
    function payrollDelta(s,n){
        return (s.development?.loans||[]).reduce((sum,l)=>sum+(l.returned?0:l.from===n?l.retained:l.to===n?-l.retained:0),0);
    }
    function space(s,n){
        return s.rosters[n].length+(s.precontracts||[]).filter(c=>c.to===n).length+(s.development?.loans||[]).filter(l=>!l.returned&&l.from===n).length<34;
    }
    function enoughAfterReturn(s,club,p){
        const signed=s.rosters[club].filter(t=>!active(s,t.id)&&!WorldBoard.signed(s,t.id));
        return signed.length>19&&signed.filter(t=>t.position===p.position).length>({GK:2,DEF:6,MID:5,FWD:3})[p.position];
    }
    function loanTerms(s,from,to,p){
        if(!p||!P.windowOpen(s)||![from,to].includes(s.coach.club)||!P.canMove(s,from,to,p)||p.until<=s.year+1)return null;
        const current=s.development.loans.filter(l=>!l.returned);
        if(current.filter(l=>l.to===to).length>=5||current.filter(l=>l.from===from).length>=5)return null;
        const origin=expected(s,from,p),role=expected(s,to,p);
        const wantsOut=s.development.people[p.id]?.request;
        if(origin==='leader'||role==='prospect'||role==='rotation'&&!young(p))return null;
        if(!wantsOut&&(origin==='starter'||p.rating>=86&&p.age>23||p.age>29))return null;
        const fee=Math.max(.1,round(P.price(p,s.year)*(s.week<6?.065:.035)));
        const pct=ratingOf(to)>=ratingOf(from)?100:ratingOf(to)>=ratingOf(from)-6?70:50;
        const retained=Math.round(C.wage(p)*(100-pct)/100);
        const salary=C.wage(p)-retained;
        const cap=C.payroll(s,to);
        if(fee>s.money[to]||salary>cap.limit-cap.spent-cap.reserve)return null;
        return {id:p.id,name:p.name,from,to,fee,pct,retained,salary,role,week:s.week+1};
    }
    function borrowers(s,p){
        const from=s.coach.club;
        if(!P.windowOpen(s)||p.until<=s.year+1)return [];
        return Object.values(s.pools).flat().filter(n=>Math.abs(p.rating-ratingOf(n))<=7)
            .map(n=>loanTerms(s,from,n,p)).filter(Boolean)
            .sort((a,b)=>share[b.role]-share[a.role]||ratingOf(b.to)-ratingOf(a.to)).slice(0,3);
    }
    function loan(s,from,to,id){
        const p=s.rosters[from]?.find(p=>p.id===id);
        const l=loanTerms(s,from,to,p);
        if(!l)return 'Условия аренды больше недоступны.';
        for(const n of [from,to])s.staff.limits[n]=C.payroll(s,n).limit;
        l.until=p.until;l.number=p.number;
        l.oldRole=s.development.people[id]?.role||expected(s,from,p);
        P.move(s,from,to,id,false,l.fee,true);
        p.until=l.until;p.wage=l.salary+l.retained;
        s.market.at(-1).loan=true;
        s.development.loans.push(l);
        open(s,to);
        profile(s,to,p).role=l.role;
        s.staff.watch=s.staff.watch.filter(q=>q!==id);
        inform(s,s.coach.club,p.name,'Аренда до лета · '+from+' → '+to+' · '+l.fee+' млн €');
        return '✓ '+p.name+' · аренда в '+to+' до лета '+(s.year+1);
    }
    function returnLoan(s,l){
        const list=s.rosters[l.to],home=s.rosters[l.from],idx=list.findIndex(p=>p.id===l.id);
        if(idx<0)throw Error('Не удалось вернуть арендованного футболиста');
        l.minutes=s.development.people[l.id].minutes;
        const [p]=list.splice(idx,1);
        (s.departed[l.to]??=[]).push({...p});
        p.number=home.some(q=>q.number===l.number)?P.number(home):l.number;
        home.push(p);l.returned=true;
        const a=profile(s,l.from,p);
        a.role=l.oldRole;
        if([l.to,l.from].includes(s.coach.club))inform(s,s.coach.club,p.name,'Возврат из аренды · '+l.from,true);
    }
    function agent(s,p,n,want){
        const role=expected(s,n,p);
        const bonus=Math.max(.1,round(want*(young(p)?7:10)/1000));
        return {role,bonus};
    }
    function validate(s,fail){
        const d=s.development;
        if(!d)return;
        if(!d.groups||!d.people||!Array.isArray(d.scouts)||!Array.isArray(d.loans))fail();
        for(const [club,g] of Object.entries(d.groups))if(!s.rosters[club]||!Object.hasOwn(plans,g.plan))fail();
        for(const a of Object.values(d.people))if(!Object.hasOwn(roles,a.role)||!Object.hasOwn(focuses,a.focus)||
            !s.rosters[a.club]||!Number.isInteger(a.mood)||a.mood<0||a.mood>100||!Number.isFinite(a.progress)||!Array.isArray(a.recent)||
            a.recent.length>6||a.recent.some(m=>!Number.isFinite(m)||m<0||m>90)||!Number.isInteger(a.minutes)||!Number.isInteger(a.growth)||!Number.isInteger(a.boost)||!Number.isFinite(a.last)||
            a.promise&&(!Number.isInteger(a.promise.goal)||!Number.isInteger(a.promise.left)||!Number.isInteger(a.promise.minutes)))fail();
        if(new Set(d.loans.map(l=>l.id)).size!==d.loans.length)fail();
        for(const l of d.loans){
            if(!Array.isArray(s.rosters[l.from])||!Array.isArray(s.rosters[l.to])||l.from===l.to||NATIONS[l.from]||NATIONS[l.to]||
                !d.people[l.id]||!Number.isInteger(l.number)||!Number.isFinite(l.fee)||!Number.isInteger(l.retained)||!Object.hasOwn(roles,l.oldRole)||
                !s.rosters[l.returned?l.from:l.to].some(p=>p.id===l.id)||s.rosters[l.returned?l.to:l.from].some(p=>p.id===l.id))fail();
        }
        for(const q of d.scouts)if(!s.rosters[q.club]||!Number.isInteger(q.due)||typeof q.id!=='string'||typeof q.name!=='string')fail();
    }
    return {priority,enoughAfterReturn,plans,roles,focuses,share,young,active,init,open,profile,adjust,target,promise,record,mentors,week,
        find,scouting,assign,payrollDelta,space,loanTerms,borrowers,loan,agent,validate};
})();

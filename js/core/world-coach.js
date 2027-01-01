// Два независимых контракта тренера. События привязаны к игровой неделе.
const WorldCoach=(()=>{
    const P=WorldPlayers,roles=['club','country'];
    const currency=n=>Math.round(n*10)/10;
    const when=s=>52*(s.year-2026)+Math.min(51,s.week);
    const matches=(s,n)=>s.rounds.flatMap(r=>r.fixtures.filter(m=>m.a===n||m.b===n).map(m=>({r,m})));
    const league=(s,n)=>Object.keys(s.pools).find(k=>s.pools[k].includes(n));
    const titles={club:'Клуб',country:'Сборная'};
    function init(s,previous){
        if(!s.staff){
            const old=previous?.staff;
            s.staff=old?structuredClone(old):{career:false,reputation:58,income:0,limits:{},jobs:{},offers:[],history:[],watch:[],talks:{},rejected:{}};
            const a=s.staff;
            a.history=[];a.closedJobs=[];a.talks={};a.rejected={};a.limits={};a.annual=0;
            if(old){
                if(s.coach.club&&!P.clubs(s).includes(s.coach.club))
                    leave(s,'club','Клуб выбыл из доступных дивизионов',false);
                for(const role of roles){
                    const j=a.jobs[role];
                    if(!j)continue;
                    if(j.until<=s.year){
                        if(j.trust<52){leave(s,role,'Контракт не продлён',false);continue;}
                        j.until=s.year+2;
                        note(s,j.name,'Контракт продлён до лета '+j.until);
                    }
                    a.jobs[role]=job(s,role,j.name,j.until,j.pay,Math.round((j.trust+65)/2));
                }
                a.offers=a.offers.filter(o=>o.expires>=when(s)&&(!o.role||o.role!=='club'||P.clubs(s).includes(o.name)));
                a.watch=a.watch.filter(id=>P.clubs(s).some(n=>s.rosters[n].some(p=>p.id===id)));
            }
        }
        s.calls??={};s.callExtras??={};
        return s.staff;
    }
    function note(s,n,text){
        s.staff.history.unshift({week:Math.min(52,s.week+1),name:n,text});
    }
    function expectations(s,role,n){
        const id=role==='club'?league(s,n):null;
        const field=id?s.pools[id].slice().sort((a,b)=>ratingOf(b)-ratingOf(a)):[];
        const seed=field.indexOf(n)+1;
        const rank=id?(seed<=2?2:seed<=5?Math.min(6,field.length):Math.min(field.length-2,seed+2)):0;
        const target=id?clamp(2.26-(rank-1)*1.48/field.length,.9,2.25):clamp(1.34+(ratingOf(n)-76)*.046,.85,2.15);
        const cup=role==='club'?(id?'cup-'+(id==='fnl'?'rpl':WorldPyramid.parent(id)):s.uefa?.access[n]?WorldEurope.cup(s.uefa.access[n]):Object.keys(s.entrants).find(k=>s.entrants[k].includes(n))):null;
        const cupTarget=cup?(id?seed<=3?4:seed<=9?8:16:ratingOf(n)>=82?8:24):0;
        return {id,rank,target:currency(target),cup,cupTarget};
    }
    const salary=(n,role)=>Math.round((role==='country'?11:18)*Math.exp((ratingOf(n)-75)/8));
    function job(s,role,n,until=s.year+2,pay=salary(n,role),trust=66){
        return {name:n,role,until,pay,trust,goals:expectations(s,role,n),games:0,points:0,wins:0,draws:0,losses:0,
            form:[],warnings:0,start:s.week,cupBest:null,lastReview:0};
    }
    // Снимок должности относится только к своему сезону. Закрытые
    // назначения остаются в архиве, в новый год переходят лишь действующие.
    function recordJob(s,j,reason=''){
        return {name:j.name,role:j.role,start:j.start,end:s.week,reason,
            wins:j.wins,draws:j.draws,losses:j.losses,trust:j.trust,cups:[...(j.cups||[])]};
    }
    function closeJob(s,j,reason){
        if(!j)return;
        (s.staff.closedJobs??=[]).push(recordJob(s,j,reason));
    }
    function logbook(s){
        const a=s.staff;
        if(!a)return [];
        return [...(a.closedJobs||[]),...Object.values(a.jobs).map(j=>recordJob(s,j))];
    }
    function trophy(s,n,id){
        if(!s.staff?.career)return;
        const j=Object.values(s.staff.jobs).find(job=>job.name===n);
        if(!j||j.cups?.includes(id))return;
        (j.cups??=[]).push(id);
        j.trust=Math.min(100,j.trust+12);
        s.staff.reputation=Math.min(100,s.staff.reputation+5);
        note(s,n,'Трофей · '+FootballWorld.title(id));
    }
    function appoint(s,club,country,career){
        const a=init(s);
        if(a.career&&career)throw Error('Для смены работы примите предложение.');
        if(club&&!P.clubs(s).includes(club)||country&&!NATIONS[country])throw Error('Команда недоступна');
        for(const j of Object.values(a.jobs))closeJob(s,j,'Смена режима');
        a.career=career;
        a.jobs={};a.offers=[];a.talks={};s.coach={club,country};
        for(const role of roles){
            const n=s.coach[role];
            if(!n)continue;
            P.roster(s,n);
            if(career){
                a.jobs[role]=job(s,role,n);
                note(s,n,'Назначение · контракт до лета '+a.jobs[role].until);
            }
        }
        WorldDevelopment.init(s);
        if(career)for(const role of roles)if(!s.coach[role])invite(s,role);
    }
    function leave(s,role,reason,archive=true){
        const a=s.staff,n=s.coach[role];
        if(!n)return;
        note(s,n,reason);
        a.rejected[n]=when(s)+24;
        if(archive)closeJob(s,a.jobs[role],reason);
        delete a.jobs[role];
        s.coach[role]='';
        if(role==='club')a.talks={};
    }
    // У тренера две независимые должности. Перед заключительным годом
    // руководство может согласовать новые условия отдельно по каждой из них.
    function renewal(s,role){
        const j=s.staff?.jobs[role];
        if(!j||!s.staff.career||j.until>s.year+1||s.week<35||j.games<1||j.trust<52)return null;
        return {name:j.name,until:s.year+(j.trust>=75?4:3),
            pay:Math.round(j.pay*(1+Math.min(.2,(j.trust-50)/240)))};
    }
    function prolong(s,role){
        const offer=renewal(s,role);
        if(!offer)return false;
        Object.assign(s.staff.jobs[role],offer);
        note(s,offer.name,'Новый договор до лета '+offer.until+' · '+offer.pay+' тыс. €/нед.');
        return true;
    }
    function invite(s,role){
        const a=s.staff;
        if(!a.career||a.offers.some(o=>o.role===role))return;
        const current=s.coach[role],rep=a.reputation;
        const candidates=role==='club'?Object.values(s.pools).flat():Object.keys(NATIONS);
        const level=clamp(51+rep*.42,55,94);
        const fit=n=>{
            const id=role==='club'&&league(s,n);
            const short=id?s.tables[id].findIndex(x=>x.name===n)-s.tables[id].filter(t=>ratingOf(t.name)>ratingOf(n)).length:0;
            const pressure=id&&s.week>9?clamp(short*.55,-4,4):0;
            return pressure-Math.abs(ratingOf(n)-level)+hashString(n+'/'+when(s))*7;
        };
        const pool=candidates.filter(n=>n!==current&&!(a.rejected[n]>when(s))&&ratingOf(n)<=level+5);
        const name=pool.sort((x,y)=>fit(y)-fit(x))[0];
        if(!name)return;
        const pay=salary(name,role);
        const offer={role,name,pay,term:ratingOf(name)>84?2:3,expires:when(s)+2,round:0};
        a.offers.push(offer);
        note(s,name,'Предложение о работе · '+titles[role].toLowerCase());
    }
    function respond(s,role,action,pay,term){
        const a=s.staff,o=a.offers.find(t=>t.role===role);
        if(!a.career||!o||o.expires<when(s))throw Error('Срок предложения истёк');
        if(action==='counter'){
            if(!Number.isInteger(pay)||pay<1||pay>500||![1,2,3,4].includes(term))throw Error('Проверьте условия контракта');
            const ceiling=Math.round(salary(o.name,role)*(1.03+a.reputation/480));
            const years=a.reputation>=70?4:3;
            if(pay<=ceiling&&term<=years){
                o.term=term;o.pay=pay;o.agreed=true;o.feedback='Условия согласованы. Подтвердите назначение.';return;
            }
            if(!o.round){
                o.pay=Math.min(pay,ceiling);o.term=Math.min(term,years);o.round++;
                o.feedback='Руководство прислало встречные условия. Это окончательное предложение.';return;
            }
            action='decline';
        }
        if(action==='accept'){
            leave(s,role,'Переход на другую работу');
            s.coach[role]=o.name;
            P.roster(s,o.name);
            WorldDevelopment.init(s);
            a.jobs[role]=job(s,role,o.name,s.year+o.term+Number(s.week>=35),o.pay);
            note(s,o.name,'Новый контракт до лета '+a.jobs[role].until);
        }else{
            a.rejected[o.name]=when(s)+16;
            note(s,o.name,'Предложение отклонено');
        }
        a.offers=a.offers.filter(t=>t!==o);
    }
    function result(s,r,m){
        if(!s.staff?.career)return;
        for(const j of Object.values(s.staff.jobs)){
            const n=j.name;
            if(m.a!==n&&m.b!==n)continue;
            const diff=(m.x-m.y)*(m.a===n?1:-1);
            // Результат ответной встречи и исход пары могут отличаться.
            const win=diff>0,draw=diff===0;
            const advanced=m.winner?m.winner===n:win;
            const earned=win?3:draw?1:0;
            const opponent=m.a===n?m.b:m.a;
            const expected=clamp(1.36+(ratingOf(n)-ratingOf(opponent))*.065+(r.neutral?0:m.a===n?.2:-.2),.2,2.75);
            const importance=r.id==='friendlyN'?.35:r.ko?1.55:1;
            const change=(earned-expected)*2.65*importance;
            j.trust=clamp(Math.round(j.trust+change),0,100);
            j.games++;j.points+=earned;
            j[win?'wins':draw?'draws':'losses']++;
            j.form.push(win?'В':draw?'Н':'П');j.form=j.form.slice(-5);
            if(r.ko&&r.id===j.goals.cup){
                // Отбор может состоять всего из двух пар, но это не полуфинал.
                let best=r.fixtures.length*(advanced?1:2);
                if(r.stage==='Отбор'){
                    const total=r.id==='cup-rpl'?s.pools.rpl.length+s.pools.fnl.length:s.pools[r.id.slice(4)].length+(s.pools[r.id.slice(4)+'2']?.filter(WorldPyramid.eligible).length||0);
                    best=2**Math.floor(Math.log2(total))*(advanced?1:2);
                }
                if(r.stage.startsWith('Стыковой раунд'))best=advanced?16:24;
                j.cupBest=Math.min(j.cupBest||128,best);
            }
            if(r.ko&&r.stage==='Финал'&&advanced&&!r.regional)trophy(s,n,r.id);
        }
    }
    function review(s){
        const a=s.staff;
        if(!a?.career)return;
        const t=when(s);
        a.offers=a.offers.filter(o=>o.expires>=t);
        for(const role of roles){
            const j=a.jobs[role];
            if(j){
                a.income+=j.pay;a.annual+=j.pay;
                const g=j.goals,place=g.id?s.tables[g.id].findIndex(row=>row.name===j.name)+1:0;
                const end=s.week===52;
                const checkpoint=end||j.games-j.lastReview>=(role==='club'?6:3);
                if(checkpoint&&j.games>0){
                    const delta=place?clamp((g.rank-place)*2,-12,6):clamp((j.points/j.games-g.target)*8,-9,6);
                    const cup=end&&j.cupBest!=null?(j.cupBest<=g.cupTarget?6:-4):0;
                    const change=Math.round(delta+cup);
                    j.trust=clamp(j.trust+change,0,100);
                    j.feedback=(end?'Итоги сезона':'Оценка после '+j.games+' игр')+' · '+(place?'место '+place:
                        currency(j.points/j.games)+' очка за матч')+' · доверие '+(change>0?'+':'')+change;
                    if(end)note(s,j.name,j.feedback);
                    j.lastReview=j.games;
                    a.reputation=clamp(a.reputation+Math.round((j.trust-57)/12),15,99);
                    if(j.trust<40){
                        if(j.warnings&&j.trust<30&&j.games>=(role==='club'?10:5)){
                            leave(s,role,'Увольнение · доверие '+j.trust+'% · '+j.wins+'В '+j.draws+'Н '+j.losses+'П');
                            a.reputation=Math.max(15,a.reputation-5);
                        }else if(!j.warnings){
                            j.warnings=1;
                            note(s,j.name,'Предупреждение · руководство ждёт улучшения результатов');
                        }
                    }else if(j.trust>=50)j.warnings=0;
                }
            }
            const vacancy=!s.coach[role]&&(j||s.week%5===0);
            if(vacancy||
                (role==='club'?[12,24,39,51]:[16,35,48]).includes(s.week))invite(s,role);
        }
    }
    // Сборная сохраняет исходную заявку даже после вызова резервиста.
    const windows=s=>s.uefa?[10,11,15,34,38,44]:[7,11,15,34,38,44];
    const campKey=(n,week)=>n+'@'+(week>=45?'final':week);
    const nationalPool=new Map(Object.entries(NATIONAL_RESERVES).flatMap(([n,ids])=>ids.map(id=>['p'+id,n])));
    function passport(p){
        return p.nation||nationalPool.get(p.id);
    }
    function makeFriendly(s){
        const n=s.coach.country,w=s.week+1;
        if(!n||s.phase||!windows(s).includes(w))return;
        const busy=new Set(s.rounds.filter(r=>r.week===w).flatMap(r=>r.fixtures.flatMap(m=>[m.a,m.b])));
        // Не занимать соперника, который ещё может получить пару во втором слоте.
        const pending=k=>Object.entries(s.routes).some(([zone,v])=>!v.direct&&confedOf(k)===zone)||
            (s.interSeeds||[]).includes(k);
        if(busy.has(n)||pending(n))return;
        const pool=Object.keys(NATIONS).filter(k=>k!==n&&!busy.has(k)&&!pending(k));
        if(!pool.length)return;
        const recent=new Set(matches(s,n).filter(({r})=>r.id==='friendlyN').flatMap(({m})=>[m.a,m.b]));
        const fit=k=>Math.abs(ratingOf(k)-ratingOf(n))+(recent.has(k)?18:0)+hashString(k+w+s.year)*8;
        const rival=pool.sort((a,b)=>fit(a)-fit(b))[0];
        s.rounds.push({id:'friendlyN',week:w,stage:'Товарищеский матч',slot:1,fixtures:[{a:n,b:rival}]});
    }
    function nextCamp(s){
        const n=s.coach.country;
        if(!n||s.week>=52)return null;
        const known=matches(s,n).filter(({m,r})=>m.x==null&&r.week>s.week).sort((a,b)=>a.r.week-b.r.week||P.slot(a.r)-P.slot(b.r))[0];
        const w=Math.min(known?.r.week||99,windows(s).find(w=>w>s.week)??99);
        if(w===99)return null;
        return known?.r.week===w?known.r:{id:'friendlyN',stage:'Международное окно',week:w,slot:0};
    }
    function stats(s){
        const lines=new Map();
        for(const rows of Object.values(s.lines))for(const [id,[min,points,,games]] of Object.entries(rows)){
            const a=lines.get(id)||{min:0,points:0,games:0};
            a.min+=min;a.points+=points;a.games+=games;
            a.form=currency(a.points/100/a.min);lines.set(id,a);
        }
        return lines;
    }
    function candidates(s,n,r){
        const byId=new Map(),names=new Set(),form=stats(s);
        function add(p,club){
            if(names.has(p.name)&&!byId.has(p.id))return;
            names.add(p.name);
            const state=P.condition(s,p,r);
            const record=form.get(p.id)||{};
            const score=p.rating+clamp(((record.form||6.5)-6.5)*3,-3,4)*Math.min(1,(record.min||0)/500)
                -(100-state.fitness)*.22-(state.suspended?3:0);
            byId.set(p.id,{p,club,score,...state,...record});
        }
        for(const p of P.roster(s,n))add(p,'');
        for(const name of P.clubs(s))for(const p of s.rosters[name]){
            const known=byId.get(p.id);
            if(known)add({...known.p,rating:p.rating,age:p.age},name);
            else if(passport(p)===n)add(p,name);
        }
        return [...byId.values()].sort((a,b)=>b.score-a.score);
    }
    function rules(pool){
        const healthy=pool.filter(x=>!x.days);
        const size=Math.min(23,healthy.length);
        const min={GK:Math.min(2,healthy.filter(x=>x.p.position==='GK').length),DEF:4,MID:3,FWD:2};
        for(const k in min)min[k]=Math.min(min[k],healthy.filter(x=>x.p.position===k).length);
        return {size,min};
    }
    function suggested(pool){
        const {size,min}=rules(pool);
        const healthy=pool.filter(x=>!x.days);
        const ids=new Set();
        // В заявку должно хватить сменщиков по каждой линии и запасного вратаря.
        const target={GK:3,DEF:8,MID:7,FWD:5};
        for(const k in min){
            const line=healthy.filter(x=>x.p.position===k).sort((a,b)=>Number(!!a.suspended)-Number(!!b.suspended));
            line.slice(0,min[k]).forEach(x=>ids.add(x.p.id));
        }
        for(const k of ['FWD','MID','DEF','GK']){
            const line=healthy.filter(x=>x.p.position===k);
            const aim=Math.max(min[k],Math.round(target[k]*size/23));
            for(const x of line.slice(0,aim))if(ids.size<size)ids.add(x.p.id);
        }
        for(const x of healthy)if(ids.size<size)ids.add(x.p.id);
        return [...ids];
    }
    function issues(pool,ids){
        const {size,min}=rules(pool);
        const list=pool.filter(x=>ids.includes(x.p.id));
        if(list.length!==ids.length||list.some(x=>x.days))return 'Уберите травмированных и повторяющиеся вызовы.';
        if(ids.length!==size)return 'В заявке должно быть '+size+' игроков.';
        const labels={GK:'ВР',DEF:'ЗЩ',MID:'ПЗ',FWD:'НП'};
        for(const k in min)if(list.filter(x=>x.p.position===k).length<min[k])return 'Недостаточно игроков на позиции '+labels[k]+' · минимум '+min[k];
        if(list.filter(x=>!x.suspended).length<11||!list.some(x=>!x.suspended&&x.p.position==='GK'))return 'Нужны 11 доступных игроков, включая вратаря.';
        return '';
    }
    function call(s,n,r,ids,auto=false){
        const key=campKey(n,r.week);
        const old=s.calls[key];
        if(old?.locked)throw Error('Заявка на эти матчи закрыта');
        const pool=candidates(s,n,r);
        if(auto)ids=suggested(pool);
        const error=issues(pool,ids);
        if(error&&!auto)throw Error(error);
        const players=[],used=new Set();
        for(const {p,club} of pool.filter(x=>ids.includes(x.p.id))){
            let number=p.number;
            if(used.has(number)||!number){number=1;while(used.has(number))number++;}
            used.add(number);
            const copy={...p,number,club};
            delete copy.until;
            players.push(copy);
            if(!s.rosters[n].some(q=>q.id===p.id)){
                const list=s.callExtras[n]??=[];
                if(!list.some(q=>q.id===p.id))list.push(copy);
            }
        }
        s.calls[key]={week:r.week,name:n,players,auto,locked:false};
    }
    function needsCall(s,r){
        const n=s.coach.country;
        if(!n||!r||!r.fixtures?.some(m=>m.x==null&&(m.a===n||m.b===n)))return false;
        const previous=s.calls[campKey(n,r.week)];
        return !previous||(!previous.locked&&previous.players.some(p=>P.condition(s,p,r).days>0));
    }
    function pending(s){
        return s.coach.country&&s.rounds.find(r=>r.week===s.week+1&&needsCall(s,r));
    }
    function matchList(s,n,r){
        const record=s.calls?.[campKey(n,r.week)];
        if(!record)return P.roster(s,n);
        return record.players;
    }
    function lock(s,r,m){
        const n=s.coach.country;
        if(!n||m.a!==n&&m.b!==n)return;
        if(needsCall(s,r))call(s,n,r,[],true);
        const item=s.calls[campKey(n,r.week)];
        if(item)item.locked=true;
    }
    // Суммы трансферов в миллионах евро. Зарплата — тысячи евро в неделю.
    const wage=p=>p.wage||Math.max(1,Math.round(34*Math.exp((p.rating-80)/6)));
    function payroll(s,n){
        const spent=s.rosters[n].reduce((sum,p)=>sum+wage(p),WorldDevelopment.payrollDelta(s,n));
        const reserve=(s.precontracts||[]).reduce((a,c)=>a+(c.to===n?c.salary:0),0);
        const limit=s.staff.limits[n]??Math.ceil(spent+(.17*spent+Math.max(10,s.money[n]*1.4))*WorldBoard.model(n).wages);
        return {spent,limit,reserve};
    }
    function terms(s,type,id,other){
        const n=s.coach.club,buy=type==='buy',sale=type==='sell',renew=type==='renew';
        const from=buy?other:n,to=sale?other:n;
        const p=s.rosters[from]?.find(p=>p.id===id);
        if(!n||!p||WorldBoard.signed(s,id)||!(buy||sale||renew)||s.week===52&&(!renew||p.until>s.year+1))return null;
        if(renew){
            if(p.until>s.year+2||WorldDevelopment.active(s,id))return null;
        }else if(!P.windowOpen(s)||!P.canMove(s,from,to,p))return null;
        const fee=renew?P.extendCost(s,p):P.price(p,s.year);
        const key=type+'-'+p.id+(sale?'-'+to:'');
        const drop=buy?Math.max(0,ratingOf(from)-ratingOf(to)):0;
        const want=Math.max(1,Math.ceil(wage(p)*((p.age>=33?.94:1.08)+drop*.026)));
        const years=p.age>=34?1:p.age>=31?2:p.age<=23?4:3;
        const cap=payroll(s,n);
        const room=cap.limit-cap.spent-cap.reserve+(renew?wage(p):0);
        const premium=hashString(p.id+n+s.year)*.1;
        const competing=buy&&s.uefa?WorldBoard.rivals(s,from,p):[];
        const low=Math.max(competing[0]?.fee||0,currency(fee*(p.until===s.year+1?.86:.93)+fee*premium));
        const high=currency(Math.min(s.money[to],fee*(1.07+premium)));
        const agent=WorldDevelopment.agent(s,p,n,want);
        return {p,type,id,key,from,to,fee,want,years,room,low,high,cap,agent,competing,previous:s.staff.talks[key]};
    }
    function negotiate(s,type,id,other,fee,salary,years,role,bonus){
        const t=terms(s,type,id,other);
        if(!t)return 'Эта сделка уже недоступна.';
        const {p,from,to,key,want,low,high,previous}=t;
        const sale=type==='sell',renew=type==='renew';
        const D=WorldDevelopment;
        role??=t.agent.role;
        bonus=sale?0:bonus??t.agent.bonus;
        if(!Object.hasOwn(D.roles,role)||!Number.isFinite(bonus)||bonus<0||bonus>100)return 'Проверьте роль и комиссию агента.';
        bonus=currency(bonus);
        if(renew&&s.development.people[id]?.request)return 'Агент просит сначала решить вопрос с игровым временем.';
        if(previous?.blocked>when(s))return 'Переговоры приостановлены до следующей недели.';
        if(!Number.isFinite(fee)||fee<.1||fee>1000||(!sale&&(!Number.isInteger(years)||years<1||years>5||
            !Number.isInteger(salary)||salary<1||salary>5000)))return 'Проверьте сумму, зарплату и срок договора.';
        fee=currency(fee);
        if(!sale&&currency(fee+bonus)>s.money[to])return 'Сумма превышает бюджет клуба.';
        if(!sale&&salary>t.room)return 'В зарплатном бюджете осталось '+t.room+' тыс. € в неделю.';
        const minimum=Math.max(1,t.years-1),maximum=Math.min(5,t.years+1);
        // За меньшую роль агент требует компенсацию. Сильно понижать статус игрок не согласен.
        const gap=D.share[t.agent.role]-D.share[role];
        const requested=Math.ceil(want*(1+Math.max(0,gap)*.65));
        const agree=sale?fee<=high:fee>=low&&gap<=.33&&salary>=requested&&bonus>=t.agent.bonus&&years>=minimum&&years<=maximum;
        if(!agree){
            if((previous?.count||0)>=1){
                s.staff.talks[key]={blocked:when(s)+1};
                return 'Соглашение не достигнуто. Повторить переговоры можно через неделю.';
            }
            s.staff.talks[key]={count:1,fee:sale?high:Math.max(fee,low),salary:Math.max(want,salary||0),years:t.years,role:t.agent.role,bonus:t.agent.bonus};
            return 'Получено встречное предложение. Условия в форме обновлены.';
        }
        s.staff.limits[s.coach.club]=t.cap.limit;
        if(renew){
            p.until+=years;WorldClub.post(s,from,'Продление',-fee,p.name);
        }else P.move(s,from,to,id,false,fee);
        if(!sale){
            WorldClub.post(s,to,'Агенты',-bonus,p.name);
            D.profile(s,to,p).role=role;
            p.wage=salary;
            if(!renew)p.until=s.year+years;
        }else delete p.wage;
        delete s.staff.talks[key];
        if(!renew)s.staff.watch=s.staff.watch.filter(q=>q!==id);
        const message=renew?'Контракт продлён до лета '+p.until:sale?'Продан в '+to:'Переход из '+from;
        note(s,p.name,message+' · '+fee+' млн €'+(sale?'':' · агент '+bonus+' млн € · '+D.roles[role]+' · '+salary+' тыс. €/нед.'));
        return '✓ '+p.name+' · '+message;
    }
    function scout(s){
        const appearances=stats(s),list=[];
        for(const n of P.clubs(s)){
            if(n===s.coach.club)continue;
            for(const p of s.rosters[n]){
                const price=P.price(p,s.year);
                const ready=P.canMove(s,n,s.coach.club,p);
                list.push({n,p,price,ready,wage:wage(p),...appearances.get(p.id),...P.condition(s,p),star:s.staff.watch.includes(p.id)});
            }
        }
        return list;
    }
    return {init,when,logbook,trophy,renewal,prolong,expectations,appoint,invite,leave,respond,result,review,makeFriendly,
        nextCamp,campKey,candidates,suggested,rules,issues,call,needsCall,pending,matchList,lock,
        salary,stats,scout,wage,payroll,terms,negotiate,passport};
})();

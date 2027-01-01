// Игровые модели владения и финансов. Суммы в млн евро, зарплата в тыс. евро в неделю.
const WorldBoard=(()=>{
    const profiles={
        members:['Члены клуба',.97,1.05,1.04,'Оборот и развитие академии'],
        group:['Группа клубов',1.18,1.09,1.08,'Покупки молодых игроков и аренды'],
        investor:['Частный инвестор',1.28,1.14,1.07,'Быстрый рост и усиление состава'],
        local:['Региональные акционеры',.82,.91,.98,'Баланс и доход от продаж'],
        foundation:['Фонд развития',.9,.95,1,'Воспитанники и долгосрочные контракты']
    };
    const owners={'Барселона':'members','Реал Мадрид':'members','Атлетик':'members','Осасуна':'members',
        'Манчестер Сити':'group','Жирона':'group','ПСЖ':'investor','Челси':'investor','Зальцбург':'group','Лейпциг':'group'};
    function model(n){
        const club=registeredClubKey(n);
        const key=owners[club]||Object.keys(profiles)[Math.floor(hashString('board'+club)*4.999)];
        const [label,investment,wages,revenue,aim]=profiles[key];
        const gate=clamp(Math.sqrt(stadiumOf(n).capacity/47000),.58,1.32);
        const reach=clamp(1.05+(ratingOf(n)-82)*.017,.65,1.24);
        return {key,label,aim,wages,revenue,gate,investment:investment*(.72+.28*gate)*reach};
    }
    const signed=(s,id)=>s.precontracts?.find(t=>t.id===id);
    function start(s,prev){
        s.precontracts=[];
        for(const n of WorldPlayers.clubs(s)){
            const board=model(n);
            const prior=prev?.money[n]??0;
            const fund=clamp(22*Math.exp((ratingOf(n)-80)/6),3,175);
            const carry=prev?.rosters[n]?.length ? .45*prior : 0;
            const last=prev?.tables&&Object.keys(prev.pools).find(k=>prev.pools[k].includes(n));
            const position=last?prev.tables[last].findIndex(x=>x.name===n):-1;
            const result=position>=0?1.12-.24*position/(prev.tables[last].length-1):1;
            s.money[n]=Math.round(10*clamp(carry+fund*board.investment*result,1,320))/10;
        }
    }
    function growth(p,minutes,prev){
        const late=p.position==='GK'?3:p.position==='DEF'?1:0;
        const age=p.age;
        if(!age)return 0;
        const use=clamp(minutes/2200,0,1.25);
        const potential=p.potential||96;
        const seed=hashString(p.id+'progress'+prev.year);
        const trained=prev.development?.people[p.id]?.growth||0;
        const peak=29+late+Math.floor(hashString('peak'+p.id)*3);
        const missed=prev.health[p.id]?.until>WorldPlayers.day(prev)+30?.6:0;
        const development=age<=23?(.65+2.55*use)*clamp((potential-p.rating)/8,.18,1):
            age<=peak?use*.9-.32:-.72-(age-peak)*.38+.66*use;
        return clamp(Math.floor(development+seed-missed-(use<.1&&age>20?.45:0)-Math.min(.8,trained*.28)),-5,4);
    }
    // Один список предложений на неделю для конкретного игрока. Состав и
    // бюджет проверяются заново при подтверждении.
    function rivals(s,from,p,free=false){
        const price=free?0:WorldPlayers.price(p,s.year);
        const clubs=WorldPlayers.clubs(s).filter(c=>c!==from&&c!==s.coach.club&&s.money[c]>=price&&Math.abs(ratingOf(c)-p.rating)<=5);
        const seed=Math.floor(hashString(p.id+'-'+s.year+'-'+s.week)*clubs.length);
        const out=[];
        for(let i=0;i<Math.min(16,clubs.length);i++){
            const to=clubs[(seed+i)%clubs.length];
            const plan=WorldMarket.plan(s,to),need=plan.needs.find(q=>q.position===p.position);
            const fit=WorldMarket.score(p,price,plan,need);
            if(fit<0||!WorldPlayers.canMove(s,from,to,p))continue;
            const bid=Math.min(plan.budget,Math.round(price*(.94+Math.min(12,fit)*.013)*10)/10);
            const salary=Math.ceil(WorldCoach.wage(p)*(1.02+Math.min(10,fit)*.008));
            if(salary<=plan.spare)out.push({to,fee:bid,salary});
        }
        return out.sort((a,b)=>b.fee-a.fee||b.salary-a.salary).slice(0,3);
    }
    function preOffer(s,from,p){
        const to=s.coach.club;
        if(!to||s.week<26||s.week>=52||!p||p.age>=34||p.until!==s.year+1||
            !s.rosters[from]?.includes(p)||!WorldPlayers.canMove(s,from,to,p))return null;
        const offers=rivals(s,from,p,true);
        const salary=Math.max(Math.ceil(WorldCoach.wage(p)*1.1),(offers[0]?.salary||0)+1);
        const bonus=Math.max(.1,Math.round(salary*.1)/10);
        const cap=WorldCoach.payroll(s,to);
        return {from,to,id:p.id,name:p.name,year:s.year+1,years:p.age>=30?2:4,salary,bonus,offers,
            ok:salary<=cap.limit-cap.spent-cap.reserve&&bonus<=s.money[to]&&ratingOf(to)>=p.rating-7};
    }
    function agree(s,from,id){
        const t=preOffer(s,from,s.rosters[from]?.find(p=>p.id===id));
        if(!t?.ok)throw Error('Условия изменились. Проверьте бюджет и доступность игрока.');
        const {offers,ok,...contract}=t;
        s.staff.limits[t.to]??=WorldCoach.payroll(s,t.to).limit;
        WorldClub.post(s,t.to,'Агенты',-t.bonus,'Предконтракт · '+t.name);
        (s.precontracts??=[]).push(contract);
    }
    function arrive(s,prev){
        for(const c of prev?.precontracts||[]){
            const p=s.rosters[c.from]?.find(t=>t.id===c.id);
            if(!p||!s.rosters[c.to]||!WorldPlayers.canMove(s,c.from,c.to,p)){
                if(s.rosters[c.to])WorldClub.post(s,c.to,'Агенты',c.bonus,'Возврат · '+c.name);
                continue;
            }
            WorldPlayers.move(s,c.from,c.to,p.id,false,0);
            p.until=s.year+c.years;p.wage=c.salary;
            Object.assign(s.market.at(-1),{policy:WorldMarket.strategy(s,c.to),line:p.position,reason:'Предконтракт'});
        }
    }
    function validate(s,fail){
        if(!s.precontracts)return;
        if(!Array.isArray(s.precontracts)||new Set(s.precontracts.map(c=>c.id)).size!==s.precontracts.length)fail();
        for(const c of s.precontracts)if(!s.rosters[c.from]?.some(p=>p.id===c.id&&p.until===s.year+1)||
            !s.rosters[c.to]||c.to===c.from||!Number.isInteger(c.salary)||c.salary<1||c.salary>5000||
            !Number.isFinite(c.bonus)||c.bonus<0||c.bonus>100||![2,4].includes(c.years)||c.year!==s.year+1)fail();
    }
    return {start,model,growth,rivals,preOffer,agree,arrive,signed,validate};
})();

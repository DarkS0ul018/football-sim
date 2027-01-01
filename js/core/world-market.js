// Спортивный директор. Каждый клуб оценивает свой состав до выбора кандидата.
const WorldMarket=(()=>{
    const profiles={
        develop:{name:'Развитие',text:'Игроки до 24 лет с перспективой попасть в основу',share:.48,young:1.55},
        compete:{name:'Результат',text:'Готовые игроки для стартового состава',share:.76,young:.2},
        trade:{name:'Перепродажа',text:'Молодые игроки и выгодные контракты',share:.37,young:1.14},
        balance:{name:'Баланс',text:'Глубина состава и смена поколений',share:.58,young:.72}
    };
    const typical={'Аякс':'develop','Боруссия Д':'develop','Барселона':'develop','Брайтон':'trade',
        'Бенфика':'trade','Зальцбург':'trade','Порту':'trade','Реал Мадрид':'compete','Бавария':'compete',
        'Манчестер Сити':'compete','ПСЖ':'compete'};
    const roles={GK:'Вратари',DEF:'Защита',MID:'Полузащита',FWD:'Атака'};
    const wage=p=>WorldCoach.wage(p);
    function strategy(s,n){
        const normal=ratingOf(n)>84?'compete':ratingOf(n)<68?'trade':'balance';
        return s.policies?.[n]||typical[registeredClubKey(n)]||(hashString('academy'+n)<.21?'develop':normal);
    }
    function plan(s,n){
        const key=strategy(s,n),profile=profiles[key],pool=s.rosters[n];
        const cap=WorldCoach.payroll(s,n),cash=s.money[n];
        const scheme=FORMATIONS[WorldPlayers.plan(s,n).formation],base=ratingOf(n);
        const needs=Object.keys(roles).map(position=>{
            const line=pool.filter(p=>p.position===position).sort((a,b)=>b.rating-a.rating);
            const first=scheme.filter(([pos])=>pos===position).length;
            const target=first+Math.max(1,Math.ceil(first*.65));
            const starter=line[first-1]?.rating??base-16;
            const backup=line[first]?.rating??base-18;
            const old=line.slice(0,first).filter(p=>p.age>= (position==='GK'?35:31)||p.until<=s.year+1).length;
            const short=target-line.length;
            const score=clamp(short,-2,3)*3+clamp(base-starter,-4,12)+Math.max(0,base-5-backup)*.42+old*1.6;
            return {position,score,starter,backup,first,count:line.length,target,old};
        }).sort((a,b)=>b.score-a.score);
        return {key,profile,base,needs,spare:cap.limit-cap.spent-cap.reserve,budget:Math.floor(cash*profile.share*10)/10};
    }
    function score(p,fee,plan,need){
        const age=p.age??27,young=age<24;
        if(fee>plan.budget||wage(p)>plan.spare||p.position!==need.position||age>34&&p.position!=='GK')return -Infinity;
        if(plan.key==='develop'&&age>24||plan.key==='trade'&&age>27)return -Infinity;
        if(need.count>=need.target+2||p.rating>plan.base+6)return -Infinity;
        const upgrade=p.rating-need.starter;
        if(need.count>=need.target&&upgrade<=0&&!(young&&need.old&&upgrade>=-3))return -Infinity;
        if(p.rating<plan.base-(young?6:4)||plan.key==='compete'&&upgrade<0&&need.count>=need.first+1)return -Infinity;
        const growth=clamp(25-age,-3,6)*plan.profile.young;
        const price=fee/Math.max(.1,plan.budget)*(plan.key==='trade'?5:2.5);
        return upgrade+growth+clamp(need.score,-5,9)*.55-price;
    }
    function transferDay(s,expired=false){
        const week=s.week+1;
        if(!expired&&![2,5,24,27].includes(week))return;
        const P=WorldPlayers,summer=week<6;
        const all=P.clubs(s),clubs=shuffle(all.filter(n=>!P.managed(s,n)));
        const market={GK:[],DEF:[],MID:[],FWD:[]},sold=new Set(s.market.map(t=>t.id));
        for(const from of expired?all:clubs){
            const depth={GK:0,DEF:0,MID:0,FWD:0};
            const scheme=FORMATIONS[P.plan(s,from).formation];
            for(const p of [...s.rosters[from]].sort((a,b)=>b.rating-a.rating)){
                const starter=++depth[p.position]<=scheme.filter(([pos])=>pos===p.position).length;
                if(sold.has(p.id)||WorldDevelopment.active(s,p.id))continue;
                if(expired){
                    if(p.until<=s.year)market[p.position].push({p,from,fee:0,starter,last:true});
                    continue;
                }
                const request=s.development.people[p.id]?.request;
                const last=p.until<=s.year+1;
                if(starter&&!last&&!request)continue;
                const fee=Math.round(P.price(p,s.year)*(starter&&!request?1.18:request?.83:1)*10)/10;
                market[p.position].push({p,from,fee,starter,last});
            }
        }
        // Директор составляет короткий список до ответа продавцов. При
        // конкуренции за одного игрока остальные возвращаются к запасным целям.
        const offers=[];
        for(const to of clubs){
            if(!WorldDevelopment.space(s,to))continue;
            const profile=plan(s,to),need=profile.needs[0];
            if(need.score<0||profile.spare<1||Math.random()>(summer?.57:.28))continue;
            const targets=[];
            for(const bid of market[need.position]){
                const {p,from,fee,starter,last}=bid;
                if(from===to||sold.has(p.id)||Math.abs(profile.base-p.rating)>6)continue;
                if(starter&&ratingOf(from)>profile.base+2&&!s.development.people[p.id]?.request)continue;
                const value=score(p,fee,profile,need);
                if(!Number.isFinite(value))continue;
                const counter=last||expired?0:Math.min(.13,Math.max(0,value)*.012);
                const bidPrice=Math.round(fee*(1+counter)*10)/10;
                if(bidPrice>profile.budget)continue;
                const rank=value+Math.random()*2+(last?.7:0)+(countryOf(from)===countryOf(to)?.8:0);
                if(rank<=-2||targets.length===3&&targets[2].rank>=rank||!P.canMove(s,from,to,p))continue;
                const salary=Math.min(profile.spare,Math.ceil(wage(p)*(1+Math.min(.10,Math.max(0,rank)*.006))));
                targets.push({p,from,to,fee:bidPrice,salary,rank,policy:profile.key,need});
                targets.sort((a,b)=>b.rank-a.rank);
                if(targets.length>3)targets.pop();
            }
            if(targets.length)offers.push(targets);
        }
        const filled=new Set();
        for(let stage=0;stage<3;stage++){
            const byPlayer=new Map();
            for(const batch of offers){
                const bid=batch[stage];
                if(!bid||filled.has(bid.to)||sold.has(bid.p.id))continue;
                if(!byPlayer.has(bid.p.id))byPlayer.set(bid.p.id,[]);
                byPlayer.get(bid.p.id).push(bid);
            }
            for(const bids of byPlayer.values()){
                bids.sort((a,b)=>b.fee-a.fee||b.salary-a.salary||b.rank-a.rank);
                for(const {p,from,to,fee,salary,policy,need} of bids){
                    if(fee>s.money[to]||!P.canMove(s,from,to,p))continue;
                    const cap=WorldCoach.payroll(s,to);
                    if(salary>cap.limit-cap.spent-cap.reserve)continue;
                    s.staff.limits[to]??=cap.limit;
                    P.move(s,from,to,p.id,expired,fee);
                    p.wage=salary;
                    filled.add(to);sold.add(p.id);
                    Object.assign(s.market.at(-1),{policy,line:need.position,bidders:bids.length,
                        reason:expired?'Свободный агент':need.count<need.target?'Глубина состава':need.old&&p.age<25?'Смена поколений':'Усиление основы'});
                    break;
                }
            }
        }
        // Продлеваем оставшиеся договоры после одновременного поиска клуба.
        if(expired)for(const n of all)for(const p of s.rosters[n]){
            if(p.until<=s.year)p.until=s.year+(p.age>32?1:3);
        }
    }
    return {profiles,roles,plan,strategy,score,transferDay};
})();

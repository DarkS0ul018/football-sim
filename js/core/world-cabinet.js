// Личный календарь и входящие вычисляются из фактических матчей и решений штаба.
// В сохранении нужны только отметки о прочтении и избранном.
const WorldCabinet=(()=>{
    const P=WorldPlayers,C=WorldCoach,L=WorldClub;
    const dayMs=86400000;
    const start=s=>WorldPyramid.start(s);
    const date=(s,day)=>new Date(start(s)+day*dayMs);
    const now=s=>Math.min(363,s.week*7+3*s.phase);
    const dayOf=(r)=>7*(r.week-1)+P.slot(r)*3;
    const enabled=s=>!!(s.coach?.club||s.coach?.country||s.staff?.career);
    function fixtureList(s,n=''){
        const all=[];
        for(const [i,r] of s.rounds.entries()){
            for(const [j,m] of r.fixtures.entries()){
                const side=[m.a,m.b].find(name=>n?name===n:P.managed(s,name));
                if(!side)continue;
                all.push({i,j,r,m,side,other:side===m.a?m.b:m.a,day:dayOf(r),played:m.x!=null});
            }
        }
        return all.sort((a,b)=>a.day-b.day||a.i-b.i);
    }
    function card(s,n){
        const club=n===s.coach.club;
        const league=club&&Object.keys(s.pools).find(k=>s.pools[k].includes(n));
        const table=s.tables[league]||[];
        const rank=table.findIndex(t=>t.name===n)+1;
        const all=fixtureList(s,n);
        const played=all.filter(x=>x.played);
        const form=played.slice(-5).map(({m})=>{
            const diff=(m.x-m.y)*(m.a===n?1:-1);
            return diff>0?'В':diff<0?'П':'Н';
        });
        const job=s.staff.jobs[club?'club':'country'];
        const unavailable=s.rosters[n].filter(p=>P.condition(s,p).days).length;
        return {n,club,league,rank,row:table[rank-1],form,job,played:played.length,unavailable,
            next:all.find(x=>!x.played&&FootballWorld.playable(s,x.r,x.m))||all.find(x=>!x.played)};
    }
    function events(s,scope=''){
        const list=fixtureList(s,scope).map(x=>({...x,kind:'match'}));
        const add=(day,kind,title,page)=>{if(day>=0&&day<364)list.push({day,kind,title,page});};
        const club=s.coach.club,country=s.coach.country;
        if(club&&(!scope||scope===club)){
            for(const w of [1,6,24,28])add(w===1||w===24?(w-1)*7:w*7-1,'market',
                w===1||w===24?'Открытие трансферного окна':'Закрытие трансферного окна','market');
            const b=L.get(s);
            if(b?.project)add((s.week+b.project.weeks)*7-1,'club','Завершение работ · '+L.facilities[b.project.key].name,'campus');
            for(const q of WorldDevelopment.scouting(s))add(q.due*7-1,'club','Отчёт скаута · '+q.name,'scouts');
            for(const t of b?.ledger||[])if(t.category==='Строительство')add((t.week-1)*7,'club','Начало работ · '+t.text,'campus');
        }
        if(country&&(!scope||scope===country)){
            const r=C.nextCamp(s);
            if(r&&!s.calls[C.campKey(country,r.week)]&&r.week<=52)add((r.week-1)*7,'country','Заявка · '+country,'calls');
        }
        for(const o of s.staff.offers)if(!scope||s.coach[o.role]===scope){
            add((o.expires-52*(s.year-2026)+1)*7-1,'club','Ответить на предложение · '+o.name,'jobs');
        }
        return list.sort((a,b)=>a.day-b.day);
    }
    const route=t=>/минут|игровым временем|Обещание|Просит сменить/.test(t)?'locker':
        /скаута/.test(t)?'scouts':/аренд/i.test(t)?'loans':/Тренировки/.test(t)?'training':
        /Продан|Переход из|продлён до лета.*млн/.test(t)?'market':'jobs';
    function messages(s){
        const rows=[],a=s.staff,w=Math.min(52,s.week+1);
        function add(id,week,from,title,body,page,urgent=false){
            rows.push({id,week,from,title,body,page,urgent,read:s.mail?.seen.includes(id)||false,star:s.mail?.stars.includes(id)||false});
        }
        const pending=C.pending(s);
        if(pending)add('call-'+s.coach.country+'-'+pending.week,w,'Сборная',s.coach.country+' · требуется заявка',
            'Утвердите состав перед первой игрой окна. После начала матча список закроется.','calls',true);
        for(const o of a.offers){
            const left=o.expires-C.when(s)+1;
            add('job-'+o.role+'-'+o.expires+'-'+o.name+'-'+o.round+'-'+!!o.agreed,w,'Руководство',o.name+' · предложение о работе',
                'Срок договора в сезонах · '+o.term+'. Зарплата '+o.pay+' тыс. € в неделю. Осталось недель для ответа · '+left+'.','jobs',true);
        }
        for(const item of L.interviews(s)){
            add('press-'+item.key+'-'+item.post,item.r.week,'Пресс-служба',item.n+' · '+(item.post?'после игры':'перед игрой')+' с '+item.other,
                item.question,'press');
        }
        for(const [i,t] of a.history.entries()){
            if(/Предложение о работе/.test(t.text)&&a.offers.some(o=>o.name===t.name))continue;
            const page=route(t.text);
            const label=({scouts:'Скауты',training:'Тренировки',loans:'Аренды',market:'Трансферы',locker:'Раздевалка'})[page]||'Карьера';
            add('history-'+(a.history.length-i),t.week,label,t.name,t.text,page);
        }
        const feed=s.clubLife.feed;
        for(const [i,t] of feed.entries()){
            if(t.kind!=='club'&&t.kind!=='press')continue;
            const dest=t.kind==='press'?'news':t.text.includes('контракт')?'academy':'campus';
            add('notice-'+(feed.length-i),t.week,t.kind==='press'?'Пресс-служба':'Клуб',t.name,t.text,dest);
        }
        for(const [role,j] of Object.entries(a.jobs))if(j.warnings)add('warning-'+role+'-'+j.name+'-'+j.lastReview,w,'Руководство',j.name+' · предупреждение',
            'Доверие '+j.trust+'%. Проверьте задачи и результаты ближайших игр.','jobs',true);
        // Важное письмо остаётся доступным и после закрытия вопроса или срока ответа.
        for(const t of s.mail?.saved||[]){
            if(!rows.some(row=>row.id===t.id)){
                add(t.id,t.week,t.from,t.title,t.body+' · Вопрос закрыт.',t.page==='press'?'news':t.page);
            }
        }
        return rows.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||b.week-a.week);
    }
    function mark(s,act,id){
        const list=messages(s);
        if(act!=='all'&&!list.some(t=>t.id===id))return;
        const mail=s.mail??={seen:[],stars:[]};
        if(act==='all'){mail.seen=[...new Set([...mail.seen,...list.map(t=>t.id)])];return;}
        const key=act==='star'?'stars':'seen',set=new Set(mail[key]);
        if(act!=='read'&&set.has(id))set.delete(id);else set.add(id);
        mail[key]=[...set];
        if(act==='star'){
            mail.saved=(mail.saved||[]).filter(t=>t.id!==id);
            if(set.has(id))mail.saved.push(list.find(t=>t.id===id));
        }
    }
    function validate(s,fail){
        if(!s.mail)return;
        const saved=s.mail.saved??[];
        const pages=['press','news','calls','locker','jobs','training','market','academy','scouts','loans','campus'];
        if(!Array.isArray(saved)||saved.some(t=>!pages.includes(t.page)||!Number.isInteger(t.week)||
            [t.id,t.title,t.from,t.body].some(x=>typeof x!=='string')))fail();
        for(const ids of [s.mail.seen,s.mail.stars])if(!Array.isArray(ids)||ids.some(v=>typeof v!=='string'||v.length>300)||new Set(ids).size!==ids.length)fail();
    }
    return {start,date,now,enabled,fixtureList,card,events,messages,mark,validate};
})();

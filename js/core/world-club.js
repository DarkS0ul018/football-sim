// Клубные решения хранятся в сезоне мира, независимо от обычных турниров.
const WorldClub=(()=>{
    const P=WorldPlayers,D=WorldDevelopment,C=WorldCoach;
    const round=x=>Math.round(x*10)/10;
    const week=s=>Math.min(52,s.week+1);
    const facilities={
        school:{name:'Академия',cost:2,time:6,effect:'Ещё одно место при новом наборе и быстрее рост воспитанников'},
        base:{name:'Тренировочная база',cost:3,time:8,effect:'Дополнительно 6% к тренировочному прогрессу основы за уровень'},
        medical:{name:'Медицинский центр',cost:2.5,time:7,effect:'Минус 7% от срока новых травм за уровень, минимум 4 дня'},
        stands:{name:'Трибуны',cost:5,time:12,effect:'Дополнительно 15% дохода с билетов за уровень'}
    };
    const types={
        bold:{name:'Максималист',push:51,protect:84,urgent:76,style:'attack',line:'high',description:'Рано усиливает атаку и долго не закрывается при преимуществе.'},
        careful:{name:'Прагматик',push:66,protect:68,urgent:85,style:'counter',line:'low',description:'Охотно отдаёт мяч и раньше переходит на оборону.'},
        press:{name:'Сторонник прессинга',push:54,protect:80,urgent:81,style:'pressing',line:'high',description:'Поднимает линию отбора, но снижает темп при усталости.'},
        control:{name:'Сторонник контроля',push:63,protect:76,urgent:83,style:'possession',line:'mid',description:'Предпочитает владение и терпеливое развитие атак.'},
        flexible:{name:'Тактик',push:58,protect:74,urgent:80,style:'balance',line:'mid',description:'Подстраивается под силу соперника и счёт первой встречи.'}
    };
    const pick=(key,values)=>values[Math.min(values.length-1,Math.floor(hashString(key)*values.length))];
    function coach(n){
        const normal=getClubTactics(n,ratingOf(n));
        const familiar=({possession:'control',pressing:'press',attack:'bold',counter:'careful',defense:'careful'})[normal.style];
        const key=familiar&&hashString('lean'+n)<.52?familiar:pick('manager'+n,Object.keys(types));
        return {key,...types[key]};
    }
    function tactic(s,n,r){
        if(P.managed(s,n)||!r)return P.plan(s,n);
        const plan=getClubTactics(n,ratingOf(n)),ct=coach(n);
        const m=r.fixtures?.find(m=>m.a===n||m.b===n);
        if(!m)return plan;
        const opp=m.a===n?m.b:m.a,gap=ratingOf(opp)-ratingOf(n);
        const carry=(m.carry||0)*(m.a===n?1:-1);
        const under=gap>=(ct.key==='bold'?10:ct.key==='careful'?3:7);
        const chasing=carry<0&&(ct.key==='bold'||carry<=-2||ct.key==='flexible');
        if(chasing)return {...plan,style:'attack',line:'high'};
        if(carry>0&&ct.key!=='bold')return {...plan,style:'counter',line:'low'};
        if(under)return {...plan,style:gap>=11?'defense':'counter',line:'low'};
        if(ct.key==='flexible')return gap<=-5?{...plan,style:'attack',line:'high'}:plan;
        return {...plan,style:ct.style,line:ct.line};
    }
    const get=(s,n=s.coach.club)=>s.clubLife?.clubs[n];
    const level=(s,n,k)=>get(s,n)?.levels[k]||0;
    const fitnessBonus=(s,n)=>1+level(s,n,'base')*.06;
    const recovery=(s,n,days)=>Math.max(4,Math.round(days*(1-.07*level(s,n,'medical'))));
    function publish(s,kind,name,text,w=week(s)){
        s.clubLife.feed.unshift({week:w,kind,name,text});
    }
    const names={
        esp:['Диего Матео Алекс Хавьер Рауль Дани Икер Хесус Марк Карлос Иван Пабло','Серра Ромеро Наварро Молина Феррер Сото Морено Луна Сантос Ривас Вега Пардо'],
        eng:['Итан Бен Льюис Райан Джейк Дилан Харви Айзек Джеймс Сэм Каллум Оливер','Кларк Моррис Уорд Хьюз Бейкер Миллс Грин Палмер Стоун Вуд Барнс Купер'],
        ger:['Леон Финн Лукас Нико Маркус Йонас Феликс Давид Пауль Оскар Ларс Юлиан','Рихтер Краус Хоффман Кох Кляйн Бауэр Вебер Ланге Бек Шульц Майер Штайн'],
        ita:['Маттео Дарио Лука Андреа Марко Леонардо Стефано Лоренцо Давиде Паоло Фабио Энцо','Рива Греко Конти Карузо Бианки Ферри Коста Марини Нери Ломбарди Моретти Вилла'],
        fra:['Жюль Матео Луи Ноа Поль Уго Мало Саид Ян Тео Энцо Адам','Ру Морель Жирар Манже Лоран Блан Дюпон Фонтен Жирардо Пети Мартен Дюваль'],
        rpl:['Илья Артём Иван Даниил Роман Никита Тимур Сергей Алексей Павел Кирилл Денис','Соколов Беляев Мельников Тихонов Голубев Баранов Крылов Фролов Быков Гордеев Лапин Власов']
    };
    function youthName(s,n,id,occupied,i){
        const league=Object.keys(s.pools).find(k=>s.pools[k].includes(n));
        const pool=names[league==='fnl'?'rpl':league&&WorldPyramid.parent(league)];
        if(!pool)return P.academy(s,n,occupied,'MID',120+i).name;
        const [first,last]=pool.map(v=>v.split(' '));
        let j=0,name;
        do{
            name=pick(id+'given'+j+'first',first)+' '+pick(id+'family'+j+'last',last);
        }while(++j<50&&occupied.some(t=>t.name===name));
        return name;
    }
    function intake(s,n,b){
        const occupied=[...s.rosters[n],...b.kids,...(s.departed[n]||[])];
        for(let i=0;b.kids.length<6+b.levels.school;i++){
            const id='grad-'+i+'-'+s.year+'-'+n;
            const lineup=['GK','DEF','MID','FWD','DEF','MID','FWD','DEF','MID'].slice(0,6+b.levels.school);
            for(const player of b.kids){
                const index=lineup.indexOf(player.position);
                if(index>=0)lineup.splice(index,1);
            }
            const position=lineup[0];
            const p={name:youthName(s,n,id,occupied,i)};
            if(occupied.some(q=>q.name===p.name))p.name+=' '+(i+1);
            const age=i===0?17:15+Math.min(3,Math.floor(hashString('age'+id)*4));
            const rating=clamp(Math.round(ratingOf(n)-33+(age-15)*3+hashString('level'+id)*11+b.levels.school),40,76);
            const kid={id,position,name:p.name,age,rating,ceiling:Math.min(92,rating+7+Math.floor(hashString('ceiling'+id)*17)),progress:0,gain:0};
            occupied.push(kid);b.kids.push(kid);
        }
    }
    function createClub(s,n,last){
        const wage=C.payroll(s,n).spent;
        const b={levels:last?{...last.levels}:{school:0,base:0,medical:0,stands:0},
            project:last?.project?{...last.project}:null,kids:[],focus:'',ledger:[],opening:s.money[n],carry:0,
            weekly:Math.round((wage*.91+Math.max(10,ratingOf(n)-48)*1.6)*WorldBoard.model(n).revenue),start:s.week};
        if(last){
            b.kids=last.kids.filter(k=>k.age<18).map(k=>({...k,age:k.age+1,gain:0}));
            if(b.kids.some(k=>k.id===last.focus))b.focus=last.focus;
        }
        s.clubLife.clubs[n]=b;
        if(last?.carry<0)post(s,n,'Задолженность',last.carry/1000,'Дефицит прошлого сезона',1);
        intake(s,n,b);
        return b;
    }
    function init(s,previous){
        if(!s.clubLife){
            s.clubLife={clubs:{},feed:[],rumours:[],press:{}};
            for(const [n,b] of Object.entries(previous?.clubLife?.clubs||{}))if(s.rosters[n])createClub(s,n,b);
        }
        const n=s.coach.club;
        if(n&&!get(s,n)&&s.rosters[n])createClub(s,n);
        if(n&&P.windowOpen(s)&&!s.clubLife.rumours.some(t=>t.club===n&&t.week>=week(s)-2))rumour(s,n);
    }
    // Касса в млн евро с шагом в 0,1. Остаток округления сохраняется в тысячах.
    function post(s,n,category,amount,text,w=week(s)){
        const b=get(s,n);
        if(!b){s.money[n]=round(s.money[n]+amount);return;}
        const value=Math.round(amount*1000);
        if(!value)return;
        const exact=Math.round(s.money[n]*1000)+b.carry+value;
        const cash=Math.max(0,Math.floor(exact/100)*100);
        b.carry=exact-cash;s.money[n]=cash/1000;
        b.ledger.push({week:w,category,value,text});
    }
    function quote(s,key,n=s.coach.club){
        const f=facilities[key],b=get(s,n);
        if(!f||!b)return null;
        const tier=b.levels[key]+1;
        const cost=round(f.cost*tier*clamp((ratingOf(n)-52)/25,.45,1.8));
        return {key,cost,weeks:f.time+tier-1,tier};
    }
    function build(s,key){
        const n=s.coach.club,b=get(s,n),q=quote(s,key);
        if(!q||b.project||s.week>=52||q.tier>3||s.money[n]<q.cost)return 'Сейчас запустить стройку нельзя.';
        const title=facilities[key].name+' · уровень '+q.tier;
        post(s,n,'Строительство',-q.cost,title);
        b.project=q;
        publish(s,'club',n,'Начались работы · '+title);
        return 'Строительство началось · '+title;
    }
    function terms(s,k){
        const n=s.coach.club,cap=C.payroll(s,n);
        const pay=Math.max(1,Math.round(C.wage(k)*.65)),cost=Math.max(.1,round(pay*.01));
        const why=s.week>=52?'Сезон завершён':k.age<16?'С 16 лет':!D.space(s,n)?'Заявка заполнена':
            cap.spent+cap.reserve+pay>cap.limit?'Нет места в фонде зарплат':cost>s.money[n]?'Недостаточно средств':'';
        return {pay,cost,why};
    }
    function graduate(s,id){
        const n=s.coach.club,b=get(s,n),k=b?.kids.find(p=>p.id===id);
        if(!k)return 'Воспитанник недоступен.';
        const {pay,cost,why}=terms(s,k);
        if(why)return why;
        if([...s.rosters[n],...(s.departed[n]||[])].some(p=>p.name===k.name||p.id===id))return 'Игрок уже зарегистрирован.';
        s.staff.limits[n]=C.payroll(s,n).limit;
        post(s,n,'Подписной бонус',-cost,k.name);
        const p={name:k.name,id,age:k.age,number:P.number(s.rosters[n]),position:k.position,rating:k.rating,
            until:s.year+3,wage:pay,graduate:n,potential:k.ceiling};
        s.rosters[n].push(p);
        b.kids=b.kids.filter(p=>p!==k);
        if(b.focus===id)b.focus='';
        D.profile(s,n,p).role='prospect';
        s.news.youth++;
        publish(s,'club',n,k.name+' подписал первый контракт до лета '+p.until);
        return 'В основной состав переведён '+k.name+' · № '+p.number;
    }
    function rumour(s,n){
        const b=get(s,n),w=week(s);
        if(b.checked===w)return;
        b.checked=w;
        const buzz=s.clubLife.rumours;
        // Поводом служит доступное предложение либо реальное наблюдение скаута.
        const watched=D.scouting(s).filter(q=>!buzz.some(t=>t.id===q.id));
        for(const q of watched){
            const entry=D.find(s,q.id);
            if(!entry||!P.canMove(s,entry.n,n,entry.p)||P.price(entry.p,s.year)>s.money[n])continue;
            buzz.unshift({club:n,week:w,from:entry.n,to:n,id:q.id,name:q.name,source:'Наблюдение скаута'});
            return;
        }
        const list=s.rosters[n].filter(p=>!buzz.some(t=>t.id===p.id))
            .sort((a,b)=>Number(!!s.development.people[b.id]?.request)-Number(!!s.development.people[a.id]?.request)||hashString(a.id+w)-hashString(b.id+w));
        for(const p of list){
            const to=P.offer(s,p);
            if(!to)continue;
            buzz.unshift({club:n,week:w,from:n,to,id:p.id,name:p.name,source:s.development.people[p.id]?.request?'Запрос игрока':'Интерес покупателя'});
            break;
        }
    }
    function status(s,t){
        const deal=s.market.find(m=>m.id===t.id);
        if(deal)return deal.to===t.to&&!deal.loan?'Переход подтверждён':deal.loan?'Оформлена аренда':'Выбран другой клуб';
        if(s.week>=t.week+2||!P.windowOpen(s))return 'Не подтвердилось';
        return 'Слух';
    }
    function eventKey(s,r,m,n){return n+'/'+s.rounds.indexOf(r)+'/'+r.fixtures.indexOf(m);}
    function interviews(s){
        const items=[];
        for(const [i,r] of s.rounds.entries()){
            if(r.week!==s.week+1&&r.week!==s.week)continue;
            for(const [j,m] of r.fixtures.entries()){
                const n=[m.a,m.b].find(name=>P.managed(s,name));
                if(!n||m.x==null&&!FootballWorld.playable(s,r,m))continue;
                const post=m.x!=null,other=m.a===n?m.b:m.a;
                const key=n+'/'+i+'/'+j;
                if(s.clubLife.press[key]?.[post?'post':'pre'])continue;
                const gap=ratingOf(n)-ratingOf(other);
                const diff=post?(m.a===n?m.x-m.y:m.y-m.x):0;
                const decisive=r.ko&&r.stage==='Финал';
                const question=post?(diff>0?'Что стало решающим в победе?':diff<0?'Кто отвечает за поражение?':'Как оцените ничью?'):
                    decisive?'Готова ли команда справиться с давлением финала?':m.carry?'Как счёт первой встречи влияет на ваши ожидания?':gap>=4?'Вас считают фаворитом. Обязаны побеждать?':gap<=-4?'Как выстроите игру против фаворита?':'Чего ждать болельщикам от этой встречи?';
                const answers=post?[['support',diff<0?'Ответственность беру на себя':'Спасибо команде за самоотдачу'],['demand','Нам нужно прибавить. Жду большего'],['neutral','Обсудим детали в раздевалке']]:
                    [['win','Мы должны победить'],['protect',gap<=-4?'Не будем давить на ребят. Сыграем дисциплинированно':'Главное — выполнить план без лишнего давления'],['neutral','Состав и тактику пока не раскрываем']];
                items.push({key,r,m,n,other,post,question,answers});
            }
        }
        return items.sort((a,b)=>b.r.week-a.r.week||Number(a.post)-Number(b.post)||P.slot(a.r)-P.slot(b.r));
    }
    function influence(s,n,morale,trust){
        for(const p of s.rosters[n]||[]){
            const a=s.development.people[p.id];
            if(a?.club===n)a.mood=clamp(a.mood+morale,10,98);
        }
        const job=Object.values(s.staff.jobs).find(j=>j.name===n);
        if(job)job.trust=clamp(job.trust+trust,0,100);
    }
    function speak(s,key,phase,choice){
        const item=interviews(s).find(t=>t.key===key&&(t.post?'post':'pre')===phase);
        const answer=item?.answers.find(([id])=>id===choice);
        if(!answer)return 'Эта пресс-конференция закончилась.';
        const {n,other,post,m}=item;
        const row=s.clubLife.press[key]??={};
        row[phase]=choice;
        const defeat=post&&(m.a===n?m.x<m.y:m.y<m.x);
        if(choice==='protect')influence(s,n,1,0);
        if(choice==='support')influence(s,n,2,defeat?-1:0);
        if(choice==='demand')influence(s,n,-2,defeat?1:0);
        publish(s,'press',n,(post?'После игры':'Перед игрой')+' · '+other+' · «'+answer[1]+'»');
        return 'Ответ опубликован в ленте.';
    }
    function result(s,r,m){
        if(!s.clubLife)return;
        const current=[m.a,m.b].find(n=>P.managed(s,n));
        const score=m.a+' '+m.x+':'+m.y+' '+m.b+(m.pens?' · пен. '+m.pens.join(':'):'');
        if(current||r.stage==='Финал')publish(s,'game',FootballWorld.title(r.id),r.stage+' · '+score,r.week);
        for(const n of [m.a,m.b]){
            const rival=n===m.a?m.b:m.a;
            const key=eventKey(s,r,m,n),row=s.clubLife.press[key];
            if(row?.pre==='win'&&!row.settled){
                const win=m.pens&&m.carry==null?m.winner===n:n===m.a?m.x>m.y:m.y>m.x;
                if(P.managed(s,n))influence(s,n,win?2:-2,win?2:-2);
                publish(s,'press',n,(win?'Обещание победить выполнено':'Обещание победить не выполнено')+' · '+score,r.week);
                row.settled=true;
            }
            if(!get(s,n))continue;
            if(n===m.a&&!r.neutral){
                const interest=clamp((ratingOf(rival)-65)/35,.2,1);
                const tickets=clamp(1.65*Math.exp((ratingOf(n)-87)/7),.045,4.5)*WorldBoard.model(n).gate*(1+.15*level(s,n,'stands'))*(.75+.45*interest);
                post(s,n,'Билеты',tickets,'Матч с '+rival,r.week);
            }
            if(m.winner===n&&r.stage==='Финал')post(s,n,'Призовые',({ucl:12,uel:7,uecl:4})[r.id]||1.5,FootballWorld.title(r.id),r.week);
        }
    }
    function weekly(s){
        for(const [n,b] of Object.entries(s.clubLife.clubs)){
            const w=s.week;
            const manager=s.staff.jobs.club;
            const payroll=C.payroll(s,n).spent+(manager?.name===n?manager.pay:0);
            const maintenance=8+b.kids.length*2+Object.values(b.levels).reduce((a,v)=>a+v*5,0);
            post(s,n,'Спонсоры и ТВ',b.weekly/1000,'Регулярный платёж',w);
            post(s,n,'Зарплаты',-payroll/1000,'Игроки и главный тренер',w);
            post(s,n,'Содержание',-maintenance/1000,'Академия и инфраструктура',w);
            if(w===43){
                const table=Object.keys(s.pools).find(k=>s.pools[k].includes(n));
                if(table){
                    const t=s.tables[table],place=t.findIndex(q=>q.name===n)+1;
                    post(s,n,'Призовые',(table==='fnl'?.6:table==='rpl'?3:table.endsWith('2')?1.5:8)*(t.length+1-place)/t.length,'Место в лиге · '+place,w);
                }
            }
            if(w<=46)for(const kid of b.kids){
                if(kid.rating>=kid.ceiling||kid.gain>=5)continue;
                kid.progress=round(kid.progress+(4+hashString(kid.id+'ability')*4)*(1+b.levels.school*.1)*(kid.id===b.focus?1.32:1));
                if(kid.progress>=100){kid.rating++;kid.gain++;kid.progress=round(kid.progress-100);}
            }
            if(b.project&&--b.project.weeks===0){
                const q=b.project;
                b.levels[q.key]=q.tier;b.project=null;
                publish(s,'club',n,'Завершено · '+facilities[q.key].name+' · уровень '+q.tier,w);
            }
        }
        if(s.week===43)for(const k of Object.keys(s.pools))if(s.win[k])publish(s,'game',FootballWorld.title(k),'Чемпион · '+s.win[k],s.week);
    }
    function validate(s,fail){
        const life=s.clubLife;
        if(!life)return;
        if(!life.clubs||!Array.isArray(life.feed)||!Array.isArray(life.rumours)||!life.press)fail();
        for(const [name,b] of Object.entries(life.clubs)){
            if(!Array.isArray(s.rosters[name])||NATIONS[name]||!Array.isArray(b.kids)||!Array.isArray(b.ledger)||
                !Number.isInteger(b.weekly)||!Number.isInteger(b.carry)||!Number.isFinite(b.opening)||!b.levels||
                Object.keys(facilities).some(k=>!Number.isInteger(b.levels[k])||b.levels[k]<0||b.levels[k]>3))fail();
            const q=b.project;
            if(q&&(!Object.hasOwn(facilities,q.key)||!Number.isInteger(q.weeks)||q.weeks<1||q.tier!==b.levels[q.key]+1||q.tier>3))fail();
            const ids=new Set(s.rosters[name].map(p=>p.id));
            for(const p of b.kids){
                if(!Object.hasOwn(FORMATION,p.position)||typeof p.id!=='string'||ids.has(p.id)||typeof p.name!=='string'||
                    !Number.isInteger(p.age)||p.age<15||p.age>18||!Number.isInteger(p.rating)||!Number.isFinite(p.progress)||
                    !Number.isInteger(p.ceiling)||!Number.isInteger(p.gain))fail();
                ids.add(p.id);
            }
            if(b.ledger.some(t=>!Number.isInteger(t.value)||!Number.isInteger(t.week)||typeof t.category!=='string'))fail();
            const balance=Math.round(b.opening*1000)+b.ledger.reduce((a,t)=>a+t.value,0);
            if(balance!==Math.round(s.money[name]*1000)+b.carry)fail();
        }
        if(life.feed.some(t=>typeof t.text!=='string'||!Number.isInteger(t.week))||
            life.rumours.some(t=>!s.rosters[t.from]||!s.rosters[t.to]||typeof t.id!=='string'||!Number.isInteger(t.week)))fail();
    }
    return {get,facilities,types,coach,tactic,fitnessBonus,recovery,init,post,quote,build,terms,graduate,status,interviews,speak,result,weekly,validate};
})();

// Сезоны мира записываются отдельно. При одновременной игре в двух
// вкладках более старое состояние не может затереть уже сыгранные матчи.
const WorldCentre=(()=>{
    const dialog=$('world-dialog'),W=FootballWorld;
    const C=WorldCoach,P=WorldPlayers,fetchData=WorldStore.read;
    let active,years,tab,filter,shown,week,busy=false,writing=null,order='goals',expected='';
    async function persist(s){
        await WorldStore.write([s],expected);
        active=s;expected=WorldStore.stamp(s);
        window.dispatchEvent(new Event('football-save'));
    }
    const team=n=>`<span class="w-team">${crestHtml({name:n},'xs')}<span>${escapeHtml(n)}</span></span>`;
    const countries={
        eng:['Англия','gb-eng'],esp:['Испания','es'],ita:['Италия','it'],ger:['Германия','de'],fra:['Франция','fr'],
        por:['Португалия','pt'],ned:['Нидерланды','nl'],bel:['Бельгия','be'],tur:['Турция','tr'],
        nor:['Норвегия','no'],swe:['Швеция','se'],rpl:['Россия','ru']
    };
    const flag=id=>'<img class="w-flag" alt="" width="24" height="16" src="assets/flags/'+countries[id][1]+'.svg">';
    const mark=id=>{
        const code=WorldPyramid.parent(id);
        if(countries[code]&&id.startsWith('cup-'))return '<span class="w-mark w-cup">'+icon('trophy',22)+flag(code)+'</span>';
        const emblem=countries[code]&&!HOME_COMPETITION_MARKS.has(code)?flag(code):homeCompetitionMark(code);
        return '<span class="w-mark">'+emblem+'</span>';
    };
    const clean=id=>escapeHtml(W.title(id).replace(/^[^А-Яа-яЁёA-Za-z0-9]+/u,''));
    const symbols={now:'home',office:'briefcase',calendar:'calendar',tables:'chart',players:'users',archive:'trophy'};
    // Короткий обзор каждой национальной лиги. Данные берём из текущей
    // таблицы, до первого матча показываем первую пару и дату старта.
    function leagueStrip(s,compact=false){
        const cards=Object.keys(countries).filter(id=>s.tables[id]?.length).map(id=>{
            const rows=s.tables[id],played=rows.some(t=>t.p);
            const start=!played&&s.rounds.find(r=>r.id===id&&r.fixtures.length);
            const focus=filter===id||filter===id+'2';
            const label='<span class="w-country">'+flag(id)+countries[id][0]+'</span>';
            let info='';
            if(!compact&&played)info=rows.slice(0,3).map((t,i)=>
                '<span class="w-standing"><i>'+(i+1)+'</i>'+team(t.name)+'<b>'+t.pts+'</b></span>').join('');
            if(!compact&&!played&&start){
                const m=start.fixtures[0];
                info='<span class="w-opening">'+team(m.a)+team(m.b)+'</span><small>Старт · '+period(s,start.week,P.slot(start)*3)+'</small>';
            }
            return '<button type="button" class="w-league-card" data-league="'+id+'" aria-pressed="'+focus+'">'+label+info+'</button>';
        });
        if(!cards.length)return '';
        return '<section class="w-leagues'+(compact?' compact':'')+'">'+
            (compact?'':'<div class="w-strip-title"><h3>Чемпионаты</h3><span>'+cards.length+' стран</span></div>')+
            '<div class="w-scroller"><button data-pan="-1" aria-label="Предыдущие лиги">‹</button>'+
            '<div class="w-strip">'+cards.join('')+'</div><button data-pan="1" aria-label="Следующие лиги">›</button></div></section>';
    }
    function feature(s,item){
        const {r,m}=item;
        const tint=name=>{
            const c=getTeamColors({name}).primary;
            return /^#[0-9a-f]{6}$/i.test(c)?c:'#1f607e';
        };
        const badge=name=>'<span class="w-crest-club">'+crestHtml({name},'lg')+'<strong>'+escapeHtml(name)+'</strong></span>';
        return '<div class="w-feature" style="--home-kit:'+tint(m.a)+';--away-kit:'+tint(m.b)+'">'+
            '<div class="w-fixture-label">'+mark(r.id)+'<span>'+clean(r.id)+'<small>'+escapeHtml(r.stage)+' · '+period(s,r.week,P.slot(r)*3)+'</small></span></div>'+
            '<div class="w-faceoff">'+badge(m.a)+'<span class="w-vs">VS</span>'+badge(m.b)+'</div>'+
            watch(r,m,mine(s,m)?'Подготовить команду':'Смотреть матч')+'</div>';
    }
    function seasonControl(s,rounds){
        const games=rounds.flatMap(r=>r.fixtures),count=games.filter(m=>m.x!=null).length;
        const total=new Set(rounds.map(r=>r.id)).size;
        const dates=Array.from({length:5},(_,i)=>Math.min(48,Math.max(1,s.week-1))+i);
        const current=s.week+1;
        return '<section class="w-week"><div class="w-week-title"><b>Неделя '+current+' / 52</b><span>'+W.season(s.year)+'</span></div>'+
            '<div class="w-progress"><i style="width:'+100*s.week/52+'%"></i></div>'+
            '<div class="w-dates">'+dates.map(n=>'<button type="button" data-week="'+n+'" aria-label="Календарь на неделю '+n+'"'+
                (current===n?' aria-current="date"':'')+'>'+period(s,n).replace('.','').replace(/^(\d+)\s*/, '$1<span>')+'</span></button>').join('')+'</div>'+
            '<small>Турниры · '+total+'　 Матчи · '+count+' из '+games.length+'</small>'+
            '<div class="w-sim">'+
            (!s.phase&&rounds.some(r=>P.slot(r)===0)?button('day','Завершить первый день','w-day'):'')+
            button('step','Далее на неделю →','w-primary')+button('month','+ 4 недели')+
            button('skip','До конца сезона')+(s.coach.club||s.coach.country?button('until','До моей игры','w-day'):'')+'</div></section>';
    }
    function switchList(ids){
        const domestic=ids.filter(id=>W.leagues.includes(id));
        const cups=ids.filter(id=>id.startsWith('cup-')||id.startsWith('rise-')||id==='promotion');
        const euro=ids.filter(id=>W.europe.includes(id)||id==='coefficients');
        const other=ids.filter(id=>!domestic.includes(id)&&!cups.includes(id)&&!euro.includes(id));
        return [['Чемпионаты',domestic],['Еврокубки',euro],['Кубки и стыковые матчи',cups],['Другие турниры',other]].map(([label,list])=>
            list.length?'<optgroup label="'+label+'">'+list.map(id=>option(id,id==='coefficients'?'Рейтинг УЕФА · 5 сезонов':W.title(id),filter)).join('')+'</optgroup>':'').join('');
    }
    const button=(act,txt,cls='')=>`<button type="button" class="${cls}" data-world="${act}">${txt}</button>`;
    const option=(id,name,selected)=>`<option value="${escapeHtml(String(id))}" ${id==selected?'selected':''}>${escapeHtml(name)}</option>`;
    const period=(s,n,offset=0)=>new Date(WorldPyramid.start(s)+((n-1)*7+offset)*86400000).toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'});
    const caption=(s,n)=>'Неделя '+n+' · '+period(s,n);
    // В ленте только сыгранные матчи последней игровой недели или
    // анонсы на старте сезона. Сначала по одной встрече из каждого турнира.
    function scoreStrip(s){
        let n=0,rounds=[];
        for(const r of s.rounds){
            if(r.week<n||r.week>s.week+1||!r.fixtures.some(m=>m.x!=null))continue;
            if(r.week>n){n=r.week;rounds=[];}
            rounds.push(r);
        }
        if(!n)rounds=s.rounds.filter(r=>r.week===s.week+1);
        const games=rounds.flatMap(r=>r.fixtures.map((m,i)=>({r,m,i}))).filter(({m})=>!!n===(m.x!=null));
        if(!games.length)return '';
        games.sort((a,b)=>Number(mine(s,b.m))-Number(mine(s,a.m))||a.i-b.i||P.slot(b.r)-P.slot(a.r));
        const title=n?'Результаты':'Ближайшие матчи';
        const cards=games.slice(0,16).map(({r,m,i})=>{
            const line=(name,value)=>'<span class="w-score-line">'+team(name)+'<b>'+value+'</b></span>';
            const key=s.rounds.indexOf(r)+'-'+i;
            return '<button type="button" class="w-score" data-score-game="'+key+'">'+
                '<span class="w-score-name">'+clean(r.id)+(m.pens?' · пен. '+m.pens.join(':'):'')+'</span>'+
                line(m.a,m.x??'–')+line(m.b,m.y??'–')+'</button>';
        });
        return '<section class="w-scores" aria-label="'+title+'"><div class="w-strip-title"><h3>'+title+
            '</h3><span>Неделя '+(n||s.week+1)+'</span></div><div class="w-scroller">'+
            '<button data-pan="-1" aria-label="Предыдущие матчи">‹</button>'+
            '<div class="w-strip">'+cards.join('')+'</div><button data-pan="1" aria-label="Следующие матчи">›</button></div></section>';
    }
    function banner(s,all){
        const label=all?'Все сезоны':W.season(s.year);
        return heading.replace('</b>','</b><span class="w-season-label">'+label+'</span>');
    }
    const heading=`<div class="w-title"><span class="w-sigil">${icon('trophy',22)}</span><b>Футбольный мир</b><button type="button" aria-label="Закрыть" data-world="close"><span>Закрыть</span> ×</button></div>`;
    const hint='Мир сохраняется на устройстве. Для синхронизации закройте мир и откройте «Приложение → Сохранения». Файл мира переносится отдельно через «Штаб».';
    function error(e){
        console.error(e);
        dialog.innerHTML=heading+`<p role="alert">Не удалось открыть или сохранить сезон. ${escapeHtml(e.message)} Проверьте свободное место и доступ к хранилищу.</p>${button('retry','Открыть заново')}`;
    }
    async function task(fn){
        if(busy)return;
        busy=true;dialog.setAttribute('aria-busy','true');
        try{await fn();}catch(e){error(e);}
        finally{busy=false;dialog.removeAttribute('aria-busy');}
    }
    async function open(archive=false){
        if(!dialog.open)dialog.showModal();
        dialog.innerHTML=heading+'<p>Открываем календарь…</p>';
        await task(async()=>{

            years=(await fetchData('getAllKeys')).reverse();
            active=years.length?await fetchData('get',years[0]):null;
            desk.reset();cabinet.reset();expected=WorldStore.stamp(active);
            if(active){P.migrate(active);W.prepare(active);}
            shown=active?[active]:[];tab=archive?'archive':'now';filter='';week=undefined;
            if(!active){
                dialog.innerHTML=heading+`<div class="w-hero w-welcome"><small>СЕЗОН 2026/27</small><h2>Весь сезон в одном календаре</h2>
                    <div class="w-flags">${Object.keys(countries).map(flag).join('')}</div>
                    <div class="w-start-stats"><span><b>12</b> стран</span><span><b>18</b> дивизионов</span><span><b>52</b> недели</span></div>
                    <p>Начните с летней квалификации или возглавьте клуб в разделе «Штаб». В еврокубках участвуют 237 команд. Сборные играют в международные окна.</p>
                    ${button('start','Начать сезон','w-primary')}${button('upload','Загрузить мир')}<input id="w-file" type="file" accept=".json,application/json" hidden></div>
                    <p>В разделе «Штаб» можно возглавить клуб и сборную. Все матчи можно смотреть в эфире или рассчитать сразу. В архиве останутся результаты, голы, передачи и награды каждого сезона.</p><p>${hint}</p>`;
            }else render();
        });
    }
    const pos={GK:'ВР',DEF:'ЗЩ',MID:'ПЗ',FWD:'НП'};
    const backupButtons=()=>'<div class="w-actions">'+button('backup','Скачать мир')+button('upload','Загрузить мир')+'<input id="w-file" type="file" accept=".json,application/json" hidden></div>';
    const chooseTeam=(id,label,pool,value)=>'<label>'+label+'<select id="w-'+id+'">'+option('','Без команды',value)+
        pool.sort((a,b)=>a.localeCompare(b,'ru')).map(n=>option(n,n,value)).join('')+'</select></label>';
    const control=(s,n)=>P.managed(s,n);
    const mine=(s,m)=>control(s,m.a)||control(s,m.b);
    function today(s){
        const rounds=s.rounds.filter(r=>r.week===s.week+1);
        return rounds.flatMap(r=>r.fixtures.filter(m=>W.playable(s,r,m)).map(m=>({r,m})));
    }
    const desk=WorldOffice({current:()=>active,team,button,option,pos,updateTeam,navigate:()=>{
        tab='office';shown=[active];filter='';render();
    }});
    function openGame(key){
        const i=Number(key.split('-')[0]),r=active.rounds[i];
        tab='calendar';calendarClub='';filter=r.id;week=r.week;shown=[active];render();
        const target=dialog.querySelector('[data-game="'+key+'"]');
        if(target){const note=target.nextElementSibling;
            const details=note?.matches('small')?note.nextElementSibling:note;
            if(details?.matches('details'))details.open=true;
            target.scrollIntoView({block:'center'});target.classList.add('cb-target');}
    }
    const cabinet=WorldCoachRoom({current:()=>active,desk,render,updateTeam,button,team,mark,watch,go:openGame});
    function office(){return desk.render(active,teamsView);}
    function teamsView(){
        const s=active,club=s.coach.club,country=s.coach.country;
        const roles=s.staff.career?desk.compact(s):'<section class="w-office"><h3>Мои команды</h3><div class="w-actions">'+
            chooseTeam('club','Клуб',P.clubs(s),club)+chooseTeam('country','Сборная',Object.keys(NATIONS),country)+'</div>'+
            '<label class="wo-check"><input type="checkbox" id="w-career"> Тренерская карьера</label>'+
            '<p>С контрактами, предложениями о работе и риском увольнения. Можно начать без команды или совмещать две должности. Без галочки доступна свободная смена команд.</p>'+
            button('appoint','Применить','w-primary')+'</section>';
        const teams=[club,country].filter(Boolean).map(n=>{
            const tactic=P.plan(s,n);
            const next=s.rounds.filter(r=>r.week>s.week&&r.fixtures.some(m=>m.x==null&&(m.a===n||m.b===n)))
                .sort((a,b)=>a.week-b.week||P.slot(a)-P.slot(b))[0];
            const selector=(key,title,values)=>'<label>'+title+'<select data-club="'+escapeHtml(n)+'" data-plan="'+key+'">'+
                Object.keys(values).map(v=>option(v,values[v].label||v,tactic[key])).join('')+'</select></label>';
            const register=n===country&&next?C.matchList(s,n,next):P.roster(s,n);
            const players=register.map(p=>({...p,...P.condition(s,p,{week:s.week+1,slot:s.phase,id:next?.id})})).sort((a,b)=>b.rating-a.rating);
            const row=p=>{
                const cost=P.extendCost(s,p);
                const code=escapeHtml(p.id);
                const message=p.days?p.injury+' · ещё '+p.days+' дн.':p.suspended?'Пропуск игр · '+p.suspended+' · '+W.title(next.id):'Готовность '+p.fitness+'%';
                return '<div class="w-person"><span class="w-pos">'+pos[p.position]+'</span><span><b>'+escapeHtml(p.name)+'</b>'+
                    '<small>'+(p.age?p.age+' лет · ':'')+escapeHtml(message)+(n===club&&p.until?' · до лета '+p.until+' · '+C.wage(p)+' тыс. €/нед.':'')+'</small></span><strong>'+p.rating+'</strong>'+
                    (n===club&&!WorldDevelopment.active(s,p.id)&&p.until<=s.year+2&&s.week<52?'<button data-extend="'+code+'" '+(cost>s.money[n]?'disabled':'')+'>Продлить · '+cost+' млн</button>':'')+'</div>';
            };
            return '<section class="w-office"><h3>'+team(n)+'</h3><div class="w-actions">'+selector('formation','Схема',FORMATIONS)+
                selector('style','Стиль',STYLES)+selector('line','Линия',LINES)+'</div><details><summary>Состав · '+players.length+
                (n===club?'　 Бюджет '+s.money[n]+' млн €':'')+'</summary>'+players.map(row).join('')+'</details></section>';
        });
        return ((club||country||s.staff.career)?'<div class="cb-intro"><b>'+escapeHtml([club,country].filter(Boolean).join(' · ')||'Свободный тренер')+'</b><button data-cab="open" class="w-primary">В кабинет →</button></div>':'')+roles+teams.join('')+'<h3>Сохранение и перенос</h3><p>'+hint+'</p>'+backupButtons();
    }
    function prizes(s){
        const {ranked,eleven}=P.prizes(s,filter);
        if(!ranked.length)return '';
        const name=p=>'<b>'+escapeHtml(p.name)+'</b>';
        const card=(title,p)=>p?'<article><small>'+title+'</small>'+name(p)+'<strong>'+p.games+' игр · '+p.minutes+' мин</strong><small>Оценка '+p.average+' · '+p.goals+' Г · '+p.assists+' П'+
            (['GK','DEF'].includes(p.position)?' · '+p.clean+' сух.':'')+'</small></article>':'';
        const pitch=['FWD','MID','DEF','GK'].map(line=>'<div>'+eleven.filter(p=>p.position===line).map(p=>'<span><em>'+pos[line]+'</em>'+name(p)+'<small>'+p.average+'</small></span>').join('')+'</div>').join('');
        return '<h3>'+(s.week===52?'Лучшие по оценкам':'Гонка за наградами')+'</h3><div class="w-prizes">'+
            card(filter?'Игрок турнира':'Золотой мяч',ranked[0])+card('Вратарь',ranked.find(p=>p.position==='GK'))+
            card('Защитник',ranked.find(p=>p.position==='DEF'))+'</div><details><summary>Символическая сборная · 4-3-3</summary><div class="w-eleven">'+pitch+
            '</div><p>Учитываются оценки за сыгранные минуты, уровень турнира, голы и передачи. Для защитников и вратарей также важны сухие матчи. Оценки учитываются с версии 56.</p></details>';
    }
    function records(list){
        const best={};
        const keep=(k,v,detail)=>{if(!best[k]||best[k].v<v)best[k]={v,detail};};
        for(const s of list){
            const data=W.totals([s],filter),season=W.season(s.year);
            for(const [key,title] of [['goals','Голы за сезон'],['assists','Передачи за сезон']]){
                const p=data[key][0];
                if(p?.[key])keep(title,p[key],p.name+' · '+season);
            }
            for(const r of s.rounds)if(!filter||r.id===filter)for(const m of r.fixtures)if(m.x!=null){
                const detail=m.a+' '+m.x+':'+m.y+' '+m.b+' · '+W.title(r.id)+' · '+season;
                if(m.x!==m.y)keep('Крупнейшая победа',Math.abs(m.x-m.y),detail);
                keep('Мячей за матч',m.x+m.y,detail);
            }
        }
        return Object.keys(best).length?'<h3>Рекорды</h3><div class="w-prizes">'+Object.entries(best).map(([title,p])=>
            '<article><small>'+title+'</small><b>'+p.v+'</b><small>'+escapeHtml(p.detail)+'</small></article>').join('')+'</div>':'';
    }
    function careerBook(list){
        const years=list.flatMap(s=>(s.careerLog||C.logbook(s)).map(j=>({...j,year:s.year})));
        if(!years.length)return '';
        const games=j=>j.wins+j.draws+j.losses;
        const total=years.reduce((a,j)=>a+games(j),0);
        const trophies=years.reduce((a,j)=>a+j.cups.length,0);
        return '<details class="w-career-book" open><summary>Моя карьера · '+total+' игр · Трофеи '+trophies+'</summary>'+
            years.map(j=>`<article class="w-finish-row"><div><small>${W.season(j.year)} · ${j.role==='country'?'Сборная':'Клуб'}</small>
                ${team(j.name)}<small>${escapeHtml(j.reason||'Доверие '+j.trust+'%')}</small></div>
                <div><b>${games(j)} игр</b><small>${j.wins} В　${j.draws} Н　${j.losses} П</small>
                ${j.cups.map(id=>'<small>🏆 '+escapeHtml(W.title(id))+'</small>').join('')}</div></article>`).join('')+'</details>';
    }
    function destinations(s){
        const out=W.outlook(s);
        if(!out)return '';
        const movements=out.changes.filter(x=>!filter||[x.from,x.to].includes(filter)||
            (filter==='promotion'&&[x.from,x.to].includes('rpl'))||
            (filter.startsWith('rise-')&&[x.from,x.to].includes(WorldPyramid.parent(filter))));
        const europe=out.europeans.map(({id,clubs})=>{
            const rows=clubs.filter(c=>!filter||id===filter||c.league===filter||s.win[filter]===c.name&&filter.startsWith('cup-'));
            if(!rows.length)return '';
            return '<details class="w-ticket"'+(filter?' open':'')+'><summary>'+W.title(id)+' · '+rows.length+'</summary>'+
                rows.map(c=>'<div class="w-finish-row">'+team(c.name)+'<small>'+escapeHtml(c.reason)+'</small></div>').join('')+'</details>';
        }).join('');
        const reserves=(!filter||['esp','esp2','rise-esp'].includes(filter))?(s.reserveChanges||[]).map(q=>
            '<div class="w-finish-row">'+team(q.promoted)+'<small>В Сегунду вместо '+escapeHtml(q.reserve)+
            ' · вылет основной команды</small></div>').join(''):'';
        const promotion=movements.length?'<details class="w-ticket" open><summary>Переходы между дивизионами</summary>'+
            movements.map(c=>'<div class="w-finish-row">'+team(c.name)+'<div><b>'+(c.to==='rpl'||c.from.endsWith('2')?'↑ ':'↓ ')+W.title(c.to)+
                '</b><small>'+c.rank+' место · '+(c.playOff?'через стыки':'напрямую')+'</small></div></div>').join('')+reserves+'</details>':'';
        return europe||promotion?'<section class="w-destinations"><h3>Путёвки на сезон '+W.season(s.year+1)+'</h3>'+europe+promotion+'</section>':'';
    }
    function finishCard(s){
        const count=s.rounds.reduce((n,r)=>n+r.fixtures.filter(m=>m.x!=null).length,0);
        return '<p>'+count.toLocaleString('ru')+' матчей · Трофеи '+Object.keys(s.win).length+'</p>'+
            button('next','Начать сезон '+W.season(s.year+1),'w-primary')+
            button('archive','Архив и награды')+button('players','Статистика игроков')+
            button('podium','Вручение трофеев')+
            (s.coach.club?'<button data-desk="market">Истекающие контракты · '+s.rosters[s.coach.club].filter(p=>p.until<=s.year+1).length+'</button>':'')+
            (s.staff.career?'<button data-desk="jobs">Мои контракты</button>':'');
    }
    function overview(){
        const s=active,done=s.week===52;
        const rounds=s.rounds.filter(r=>r.week===s.week+1);
        const item=today(s).sort((a,b)=>Number(mine(s,b.m))-Number(mine(s,a.m))||P.slot(a.r)-P.slot(b.r)||
            Number(b.r.ko||0)-Number(a.r.ko||0)||ratingOf(b.m.a)+ratingOf(b.m.b)-ratingOf(a.m.a)-ratingOf(a.m.b))[0];
        let head;
        if(done){
            head='<div class="w-hero"><small>'+W.season(s.year)+'</small><h2>Сезон завершён</h2>'+finishCard(s)+'</div>';
        }else{
            const intro=item?feature(s,item):'<div class="w-intermission"><small>'+caption(s,s.week+1)+'</small><h2>'+
                (s.week===0?'Старт сезона':rounds.length?'Матчи дня сыграны':'Перерыв между турами')+'</h2></div>';
            head='<div class="w-overview"><div class="w-hero w-feature-wrap">'+intro+
                (item&&mine(s,item.m)?'<details class="wc-opponent"><summary>Стиль соперника</summary>'+desk.life.rival(control(s,item.m.a)?item.m.b:item.m.a)+'</details>':'')+
                '</div>'+seasonControl(s,rounds)+'</div>'+leagueStrip(s);
        }
        head+=scoreStrip(s)+desk.announcements(s)+desk.life.preview(s);
        if(done)return head+honours(shown);
        head+='<div class="w-actions w-duty">'+button('office','Штаб')+'<span>'+([s.coach.club,s.coach.country].filter(Boolean).map(escapeHtml).join(' · ')||'Наблюдатель · выберите клуб и сборную')+'</span></div>';
        const played=s.rounds.filter(r=>r.week===s.week);
        const packed=rs=>rs.map(r=>`<button type="button" class="w-round" data-round="${s.rounds.indexOf(r)}">${mark(r.id)}<span>${clean(r.id)}<small>${escapeHtml(r.stage)}</small></span><b>${r.fixtures.length} ›</b></button>`).join('');
        return head+`<div class="w-columns"><section><h3>На этой неделе</h3>${packed(rounds)||'<p>На этой неделе матчей нет.</p>'}</section>
            <section><h3>Последние результаты</h3>${packed(played)||'<p>Сыграйте первую неделю. Здесь появятся матчи всех соревнований.</p>'}</section></div><p>${hint}</p>`;
    }
    function watch(r,m,text){
        return `<button type="button" data-watch="${active.rounds.indexOf(r)}-${r.fixtures.indexOf(m)}">▶ ${text}</button>`;
    }
    function matchNote(s,r,m){
        if(m.x==null)return '';
        const order=[m.extra?'Доп. время':''];
        if(m.first)order.push('Сумма '+(m.first[0]+m.x)+':'+(m.first[1]+m.y));
        if(m.prefer&&m.x-m.y+(m.carry||0)===0)order.push('Выше в таблице');
        if(m.pens)order.push('Пенальти '+m.pens.join(':'));
        if(m.winner){
            const name=escapeHtml(m.winner);
            if(r.qual&&m.route){
                const route=k=>W.title(WorldEurope.cup(k))+' · '+WorldEurope.label(k).replace('Отбор · ','');
                const other=m.winner===m.a?m.b:m.a;
                order.push(name+' → '+route(m.route[0]),escapeHtml(other)+' → '+(m.route[1]?route(m.route[1]):'Вылет'));
                return order.filter(Boolean).join(' · ');
            }
            const status=r.bronze?'3-е место':
                r.rise&&r.step==='final'?'Место в высшей лиге':r.id==='promotion'?'Место в РПЛ':r.id==='unlStay'?'Место в высшем из двух дивизионов':
                r.id==='euroQ'?'Выход на Евро':r.id==='inter'&&r.slot===1?'Выход на ЧМ':
                s.win[r.id]===m.winner&&r.stage==='Финал'?'Победитель турнира':'Дальше проходит';
            order.push(r.progress?name+' '+escapeHtml(r.progress):status+' · '+name);
        }
        return order.filter(Boolean).join(' · ');
    }
    function routeSummary(s,id){
        const q=s.worldFinalists?.[id]||s.routes[id];
        const rows=(label,names)=>names?.length?'<details class="w-ticket" open><summary>'+label+' · '+names.length+
            '</summary><div class="w-qualified">'+names.map(team).join('')+'</div></details>':'';
        const names=k=>s.groups[k]?.flatMap(g=>g.map(row=>row.name));
        if(id==='unl'||id==='unlStay'){
            if(!s.divisions||!s.groups.unl||s.week<38)return '';
            const group=(list,n)=>'ABCD'[Math.floor(list.findIndex(g=>g.some(x=>(x.name||x)===n))/4)];
            const moved=names('unl').filter(n=>group(s.groups.unl,n)!==group(s.divisions,n));
            return '<details class="w-ticket"><summary>Лига наций · смена дивизиона · '+moved.length+'</summary>'+
                moved.map(n=>'<div class="w-finish-row">'+team(n)+'<b>'+group(s.groups.unl,n)+' → '+group(s.divisions,n)+'</b></div>').join('')+'</details>';
        }
        if(id==='euroQ')return rows('Вышли на Евро',names('euro'));
        if(id==='inter')return rows('Вышли на ЧМ через стыки',s.rounds.find(r=>r.id==='inter'&&r.slot===1)?.fixtures.map(m=>m.winner).filter(Boolean));
        if(!q)return '';
        const finished=s.groups.worldcup&&s.worldFinalists;
        const finalists=finished?new Set(names('worldcup')):null;
        const stage=q.path;
        return (stage?'<h3>'+escapeHtml(stage.label)+'</h3><p>'+escapeHtml(stage.rule||stage.outcome||'')+'</p>':'')+
            rows('Путёвки на ЧМ',q.direct||stage?.through)+
            (finished?rows('Вышли через межконтинентальные стыки',q.contenders.filter(t=>finalists.has(t))):
                rows('Межконтинентальные стыки',q.contenders));
    }
    function knockoutTable(s){
        const rounds=s.rounds.filter(r=>r.id===filter&&(r.ko||r.second||r.qual||r.rise||r.regional&&r.regGroup==null))
            .sort((a,b)=>a.week-b.week||P.slot(a)-P.slot(b));
        if(!rounds.length)return '';
        return '<h3>Матчи на вылет</h3>'+rounds.map(r=>'<details class="w-ticket"'+(rounds.length<3||r===rounds.at(-1)?' open':'')+
            '><summary>'+escapeHtml(r.stage)+' · '+caption(s,r.week)+'</summary>'+r.fixtures.map(m=>
                '<div class="w-fixture">'+team(m.a)+'<b>'+(m.x==null?'—':m.x+' : '+m.y)+'</b>'+team(m.b)+'</div>'+
                '<small>'+matchNote(s,r,m)+'</small>').join('')+
            '<button data-week="'+r.week+'">Открыть в календаре</button></details>').join('');
    }
    let calendarClub='';
    function calendar(s){
        const all=s.rounds.filter(r=>!filter||r.id===filter);
        const pool=[...new Set(all.flatMap(r=>r.fixtures.flatMap(m=>[m.a,m.b])))].sort((a,b)=>a.localeCompare(b,'ru'));
        if(!pool.includes(calendarClub))calendarClub='';
        const show=m=>!calendarClub||m.a===calendarClub||m.b===calendarClub;
        const rounds=all.filter(r=>r.fixtures.some(show)).sort((a,b)=>P.slot(a)-P.slot(b));
        const dates=[...new Set(rounds.map(r=>r.week))].sort((a,b)=>a-b);
        if(!dates.includes(week))week=dates.find(d=>d>s.week)??dates.at(-1);
        const select=`<select aria-label="Неделя" id="w-week">${dates.map(n=>option(n,caption(s,n),week)).join('')}</select>`;
        const i=dates.indexOf(week);
        const controls='<div class="w-week-nav"><button aria-label="Предыдущая игровая неделя" '+(i>0?'data-week-step="'+dates[i-1]+'"':'disabled')+'>←</button>'+
            select+'<button aria-label="Следующая игровая неделя" '+(i>=0&&i<dates.length-1?'data-week-step="'+dates[i+1]+'"':'disabled')+'>→</button></div>';
        const jump=s===active&&week>s.week+1?button('jump','Доиграть до недели '+week,'w-primary'):'';
        const teamPick='<select id="w-calendar-team" aria-label="Команда в календаре">'+option('','Все команды',calendarClub)+
            pool.map(n=>option(n,n,calendarClub)).join('')+'</select>';
        return teamPick+controls+jump+rounds.filter(r=>r.week===week).map(r=>`<section class="w-block w-fixtures"><h3>${mark(r.id)} ${clean(r.id)} · ${escapeHtml(r.stage)}</h3><small>${period(s,r.week,P.slot(r)*3)}</small>${r.fixtures.filter(show).map(m=>{
            const available=s===active&&W.playable(s,r,m);
            const score=m.x==null?(available?watch(r,m,mine(s,m)?'Играть':'Эфир'):'—'):`<b>${m.x} : ${m.y}</b>`;
            const goals=(m.goals||[]).map(([i,n,a,min])=>`<div>${escapeHtml(String(min))}′ · ${escapeHtml(n)} ${a?'('+escapeHtml(a)+')':''} · ${escapeHtml(i?m.b:m.a)}</div>`).join('');
            const absences=(m.absences||[]).map(([,name,reason,n])=>'<small>'+escapeHtml(name)+' · '+escapeHtml(reason)+' · '+(n>0?n+' дн.':-n+' игр.')+'</small>').join('');
            const note=matchNote(s,r,m);
            return `<div class="w-fixture" data-game="${s.rounds.indexOf(r)}-${r.fixtures.indexOf(m)}">${team(m.a)}${score}${team(m.b)}</div>${note?'<small>'+note+'</small>':''}${goals||absences?'<details><summary>Протокол матча</summary>'+goals+absences+'</details>':''}`;
        }).join('')}</section>`).join('');
    }
    function table(rows){
        return `<table class="w-ranking"><thead><tr><th>Команда</th><th>И</th><th>В</th><th>Н</th><th>П</th><th>Мячи</th><th>О</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td><span class="w-rank-team"><i>${i+1}</i>${team(r.name)}</span></td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}–${r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table>`;
    }
    function associationBoard(s){
        const {table,eps}=WorldEurope.ranking(s);
        const prior=WorldEurope.rows(s.uefa.previous);
        const points=n=>(n/1000).toFixed(3);
        const year=s.year;
        const leaders=table.filter(t=>eps.includes(t.code)&&t.current>0).sort((a,b)=>b.current-a.current);
        const heading='<div class="w-hero"><small>УЕФА　/　'+W.season(year)+'</small><h2>Рейтинг ассоциаций</h2>'+
            '<p>Пять сезонов определяют доступ в еврокубки через год. Два лучших результата за сезон дают дополнительные места в ЛЧ.</p>'+
            (leaders.length?'<div class="we-eps">'+leaders.map(t=>'<b>'+UEFA_HISTORY[t.code][0]+'　'+points(t.current)+'</b>').join('')+'</div>':'')+'</div>';
        return heading+'<p>Выберите страну, чтобы увидеть вклад клубов. В отборе победа даёт 1 очко, ничья — 0,5. С общего этапа — 2 и 1. В сумму входят бонусы за место и выход в следующий раунд.</p>'+
            '<div class="we-grid we-head"><b>№</b><span>Страна</span><span>Сезон</span><span>5 лет</span></div>'+
            table.map(({code,clubs,years,current,total},i)=>{
                const [name,iso]=UEFA_HISTORY[code],before=prior.findIndex(t=>t.code===code),delta=before-i;
                const change=delta===0?'':delta<0?' ↓'+(-delta):' ↑'+delta;
                return '<details class="we-country"><summary class="we-grid"><span>'+(i+1)+'</span><span><img src="assets/flags/'+iso+'.svg" alt="">'+name+
                    '<small>'+change+'</small></span><span>'+points(current)+'</span><b>'+points(total)+'</b></summary>'+
                    '<div class="we-card"><div class="we-years">'+years.map((x,j)=>'<span><small>'+W.season(year-4+j)+'</small><b>'+points(x)+'</b></span>').join('')+'</div>'+
                    (clubs.length?'<p>'+clubs.reduce((a,t)=>a+t.value,0)+' очк. / '+clubs.length+' клуб. · '+points(current)+'</p>'+
                    clubs.sort((a,b)=>b.value-a.value).map(({name:n,value})=>'<div class="w-rank">'+team(n)+'<b>'+value+'</b></div>').join(''):
                    '<p>В этом сезоне нет участников.</p>')+'</div></details>';
            }).join('');
    }
    function euroHeader(s,id){
        const routes=Object.entries(s.uefa.access).filter(([,k])=>WorldEurope.cup(k)===id);
        const clubs=s.entrants[id];
        const from=routes.filter(([,k])=>k[1]==='4').length;
        return '<div class="w-hero"><small>ЕВРОКУБКИ　/　'+W.season(s.year)+'</small><h2>'+W.title(id)+'</h2>'+
            '<p>Общий этап · '+clubs.length+' из 36　 /　Прямых мест · '+from+'</p>'+
            '<button data-division="coefficients">Рейтинг УЕФА →</button></div>'+
            (clubs.length&&s.week<8?'<details class="w-ticket"><summary>Уже в общем этапе · '+clubs.length+'</summary>'+
                clubs.map(n=>'<div class="w-rank">'+team(n)+'</div>').join('')+'</details>':'')+
            '<details class="w-ticket"><summary>Стартовые раунды · '+routes.length+'</summary>'+
            routes.sort((a,b)=>a[1].localeCompare(b[1])).map(([n,k])=>'<div class="w-finish-row">'+team(n)+
            '<small>'+WorldEurope.label(k)+'</small></div>').join('')+'</details>';
    }
    function division(s,id){
        const c=WorldPyramid.parent(id);
        if(!s.nextPools||!WorldPyramid.codes.includes(c)||!s.pools[id])return '';
        const lower=id!==c,rows=s.tables[id];
        const math=s.uefa?WorldEurope.ranking(s).table.filter(t=>t.clubs.length).sort((a,b)=>b.current-a.current)
            .map(t=>({c:t.code.toLowerCase(),score:t.current/1000})):WorldPyramid.scores(s);
        const extra=math.slice(0,2).some(q=>q.c===c&&q.score>0);
        const fifth=s.uefa?WorldEurope.rows(s.uefa.previous).filter(t=>TOP5_LEAGUES[t.code.toLowerCase()]).at(-1).code.toLowerCase():'fra';
        const base=c===fifth?3:4;
        const places=base+(extra?1:0);
        const rise='rise-'+c;
        const stages=s.rounds.filter(r=>r.id===rise);
        const rule={
            eng:'1–2-е места выходят напрямую. В стыках 5-я команда принимает 8-ю, 6-я — 7-ю. В полуфиналах по два матча, финал на нейтральном поле.',
            esp:'3–6-е места · по два матча. При равной сумме после дополнительного времени проходит команда выше в таблице. Резервные составы не участвуют.',
            ita:'3–8-е места · при отрыве от 4-го места на 14 очков и более третья команда выходит напрямую.',
            ger:'3-е место · два матча против 16-й команды Бундеслиги.',
            fra:'4-я и 5-я команды играют за встречу с 3-й. Победитель играет два матча с 16-й командой Лиги 1.'
        };
        const down=WorldPyramid.cross(c)?2:3;
        const decided=s.nextPools[c];
        const info=lower?((c==='eng'?'':'Две прямые путёвки. ')+rule[c]):'ЛЧ · '+base+' мест'+(extra?' + 1 за еврокубковый сезон':'')+
            '. Вылет · '+down+' места'+(down===2?', 16-е место играет стыки':'')+'.';
        const ranks=WorldPyramid.ladder(s,c);
        const straight=WorldPyramid.direct(s,c)?3:2;
        const path=(n,i)=>{
            if(lower&&!WorldPyramid.eligible(n))return decided&&!s.nextPools[id].includes(n)?['out','Вылет резерва']:['reserve','Резерв'];
            if(decided){
                if(lower&&decided.includes(n))return ['up','Выход ↑'];
                if(!lower&&!decided.includes(n))return ['out','Вылет ↓'];
                if(s.nextEurope)for(const cup of W.europe)if(s.nextEurope[cup].includes(n))return ['europe',W.title(cup)+(s.uefa?.next?.[n]?.[1]&&s.uefa.next[n][1]!=='4'?' · отбор':'')];
            }
            if(lower){
                const k=ranks.findIndex(t=>t.name===n);
                if(k<straight)return ['up','Выход ↑'];
                if(!decided&&straight===2&&k<({eng:8,esp:6,ita:8,ger:3,fra:5})[c])return ['play','Стыки'];
            }else{
                if(!decided&&i>=rows.length-down)return ['out','Вылет ↓'];
                if(!decided&&down===2&&i===rows.length-3)return ['play','Стыки'];
                if(!s.nextEurope&&i<places)return ['up',i<base?'ЛЧ':'ЛЧ +1'];
            }
            return [];
        };
        const spots=lower?'':s.uefa?'<button data-division="coefficients">Рейтинг УЕФА →</button>':'<details class="w-ticket"><summary>Рейтинг сезона · два дополнительных места в ЛЧ</summary>'+
            math.map(({c,score},i)=>'<div class="w-rank">'+mark(c)+escapeHtml(W.title(c))+'<b>'+score.toFixed(3)+(i<2?' · +1':'')+'</b></div>').join('')+
            '<small>Среди пяти лиг. Очки за матчи и бонусы делятся на число участников от страны. Обладатели кубков и переход мест учитываются в итогах сезона.</small></details>';
        const list=rows.map((r,i)=>{
            const [zone,label]=r.p?path(r.name,i):[];
            return '<tr><td><div class="w-side '+(zone||'')+'"><b>'+(i+1)+'</b><div>'+team(r.name)+(label?'<small>'+label+'</small>':'')+'</div></div></td>'+
                '<td>'+r.p+'</td><td>'+r.w+'</td><td>'+r.d+'</td><td>'+r.l+'</td><td>'+r.gf+'–'+r.ga+'</td><td><b>'+r.pts+'</b></td></tr>';
        }).join('');
        return '<section class="w-block"><div class="w-actions">'+[c,c+'2',...(stages.length?[rise]:[])].map(k=>
            '<button data-division="'+k+'" class="'+(k===id?'on':'')+'">'+(k===rise?'Стыки':escapeHtml(W.title(k)))+'</button>').join('')+'</div>'+
            '<p>'+info+'</p>'+spots+'<table class="w-ladder"><thead><tr><th>Команда</th><th>И</th><th>В</th><th>Н</th><th>П</th><th>Мячи</th><th>О</th></tr></thead><tbody>'+list+'</tbody></table></section>';
    }
    function tables(s){
        const sections=[];
        const add=(name,rows)=>sections.push(`<section class="w-block"><h3>${escapeHtml(name)}</h3>${table(rows)}</section>`);
        if(s.uefa&&filter==='coefficients')return associationBoard(s);
        if(s.uefa&&W.europe.includes(filter))sections.push(euroHeader(s,filter));
        const ladder=division(s,filter);
        if(ladder)sections.push(ladder);
        else if(s.tables[filter]?.length)add(W.title(filter),s.tables[filter]);
        if(filter.startsWith('rise-')){
            const c=WorldPyramid.parent(filter);
            sections.push('<button data-division="'+c+'2">← '+escapeHtml(W.title(c+'2'))+'</button>');
        }
        const groupList=(g,title)=>g?.forEach((t,i)=>add(title+' · '+(filter==='unl'?divisionLabel(i):String.fromCharCode(65+i)),t));
        groupList(s.groups[filter],W.title(filter));
        s.regionalTables[filter]?.forEach(q=>{
            if(q.rule)sections.push('<p>'+escapeHtml(q.rule)+'</p>');
            groupList(q.tables,q.label);
        });
        groupList(s.routes[filter]?.tables,W.title(filter));
        return routeSummary(s,filter)+sections.join('')+knockoutTable(s)||
            '<p>Здесь нет турнирной таблицы.</p>'+button('calendar','К матчам');
    }
    const stats=p=>`<b>${escapeHtml(p.name)}</b><small>${escapeHtml([...p.teams].join(' · '))}</small>`;
    function honours(list){
        const data=W.totals(list,filter);
        const card=(title,p)=>p?`<article><small>${title}</small>${stats(p)}<strong>${p.goals} гол. · ${p.assists} пас.</strong></article>`:'';
        const medals=list.flatMap(s=>Object.entries(s.win).filter(([id])=>!filter||filter===id).map(([id,n])=>
            `<div class="w-round">${mark(id)}<span>${W.title(id)}<small>${W.season(s.year)}</small></span>${team(n)}</div>`));
        return `<h3>${list.length>1?'Лидеры всех сезонов':list[0].week===52?'Награды сезона':'Лидеры сезона'}</h3>
            <div class="w-prizes">${card('Бомбардир',data.goals[0])}${card('Ассистент',data.assists[0]?.assists&&data.assists[0])}${card('Гол + пас',data.all[0])}${list.length===1&&data.young?card('До 21 года включительно · '+data.young.age+' г.',data.young):''}</div>
            ${!filter?careerBook(list):''}
            ${list.length===1?destinations(list[0])+prizes(list[0]):''}${records(list)}
            ${list.length===1&&!filter?desk.life.history(list[0]):''}
            ${list.length===1&&list[0].staff?.history.length?'<details><summary>Журнал тренера</summary>'+desk.history(list[0])+'</details>':''}
            <h3>Обладатели трофеев</h3>${list.length>1?data.titles.map(([n,count])=>`<div class="w-round">${team(n)}<b>${count}</b></div>`).join(''):''}${medals.join('')||'<p>В этом разделе пока нет вручённых трофеев.</p>'}`;
    }
    // Для сводной таблицы не держим в памяти медкарты, заявки и турнирные сетки всех лет.
    async function summaries(update){
        const list=[];
        for(const y of years){
            await update('Сезон '+W.season(y),list.length,years.length);
            const s=+y===active.year?active:await fetchData('get',y);
            const rosters={};
            const rounds=s.rounds.map(r=>{
                for(const m of r.fixtures)for(const n of [m.a,m.b])if(!rosters[n])
                    rosters[n]=(s.rosters[n]||[]).concat(s.departed?.[n]||[],s.callExtras?.[n]||[]).map(({id,name,age,position})=>({id,name,age,position}));
                return {id:r.id,fixtures:r.fixtures.filter(m=>m.x!=null).map(({a,b,x,y,goals})=>({a,b,x,y,goals}))};
            });
            list.push({year:s.year,week:s.week,win:s.win,rounds,rosters,lines:s.lines,careerLog:C.logbook(s)});
        }
        return list;
    }
    let limit=30,query='',rosterTable=[];
    const fold=t=>t.toLocaleLowerCase('ru').replaceAll('ё','е');
    function playerRows(){
        const search=fold(query.trim());
        const found=search?rosterTable.filter(p=>p.search.includes(search)):rosterTable;
        return '<small>Игроков · '+found.length.toLocaleString('ru')+'</small>'+
            found.slice(0,limit).map((p,i)=>{
                const figures=p.games?[(pos[p.position]||''),p.minutes+' мин','Оценка '+p.average,
                    ['DEF','GK'].includes(p.position)?p.clean+' сух.':''].filter(Boolean).join(' · '):'Нет данных о минутах';
                return `<div class="w-row"><span>${i+1}</span><div>${stats(p)}<small>${figures}</small></div>
                    <b>${p.games||'—'}</b><b>${p.goals}</b><b>${p.assists}</b><b>${p.goals+p.assists}</b></div>`;
            }).join('')+(found.length>limit?button('more','Показать ещё · '+limit+' из '+found.length):
                !found.length?'<p>'+(search?'Совпадений нет':'В выбранном сезоне ещё нет статистики')+'</p>':'');
    }
    function players(list){
        const score=p=>order==='all'?p.goals+p.assists:p[order]||0;
        rosterTable=W.performance(list,filter);
        rosterTable.sort((a,b)=>score(b)-score(a)||b.goals+b.assists-a.goals-a.assists||
            (b.minutes||0)-(a.minutes||0)||a.name.localeCompare(b.name,'ru'));
        for(const p of rosterTable)p.search=fold([p.name,...p.teams].join(' '));
        const by=(key,title)=>button(key,title,order===key?'on':'');
        return `<input type="search" id="w-player-query" aria-label="Поиск игрока или команды" placeholder="Игрок или команда" value="${escapeHtml(query)}">
            <div class="w-row"><span>№</span><strong>Футболист</strong>${by('games','И')}${by('goals','Г')}${by('assists','П')}${by('all','Г+П')}</div>
            <div id="w-player-list">${playerRows()}</div>`;
    }
    const tabs={now:'Обзор',office:'Штаб',calendar:'Календарь',tables:'Таблицы',players:'Игроки',archive:'Архив'};
    function render(){
        const buttons=Object.entries(tabs).map(([id,t])=>button(id,icon(symbols[id],18)+'<span>'+(id==='now'&&WorldCabinet.enabled(active)?'Кабинет':t)+'</span>',id===tab?'on':'')).join('');
        if(tab!=='calendar')calendarClub='';
        if(tab!=='players'){query='';rosterTable=[];}
        const aggregate=tab==='players'||tab==='archive';
        if(!aggregate&&shown.length>1)shown=[active];
        const s=shown[0];
        const ids=[...new Set(shown.flatMap(v=>v.rounds.map(r=>r.id)))];
        if(s.uefa&&tab==='tables')ids.unshift('coefficients');
        if(filter&&!ids.includes(filter)){
            if(aggregate)ids.push(filter);
            else filter='';
        }
        if(tab==='tables'&&!filter)filter='eng';
        const options=switchList(ids);
        const year=shown.length>1?'any':s.year;
        const filters=tab==='now'||tab==='office'?'':`<div class="w-filters"><select aria-label="Сезон" id="w-year">${aggregate&&years.length>1?option('any','Все сезоны',year):''}${years.map(y=>option(y,W.season(y),year)).join('')}</select>
            <select aria-label="Соревнование" id="w-comp">${tab==='tables'?'':option('','Все турниры',filter)}${options}</select></div>`;
        const content=tab==='office'?office():tab==='now'?cabinet.screen(active,overview):tab==='archive'?honours(shown):tab==='calendar'?calendar(s):tab==='tables'?tables(s):players(shown);
        const rail=tab==='tables'||tab==='calendar'?leagueStrip(s,true):'';
        dialog.innerHTML=banner(s,shown.length>1)+`<nav aria-label="Разделы мира">${buttons}</nav>${rail}${filters}<div class="w-content w-page-${tab}">${content}</div>`;
        dialog.querySelector('nav .on').setAttribute('aria-current','page');
        const current=dialog.querySelector('.w-strip [aria-pressed=true]');
        if(current)current.parentElement.scrollLeft=current.offsetLeft-(current.parentElement.clientWidth-current.offsetWidth)/2;
        if(tab==='office')desk.dealPreview();
        dialog.scrollTop=0;
    }
    function reset(){
        cabinet.reset();tab='now';filter='';shown=[active];week=undefined;
        render();
    }
    function broadcast(id){
        const [i,j]=id.split('-').map(Number);
        const r=active.rounds[i],m=r.fixtures[j];
        if(!W.playable(active,r,m))return;
        if(C.needsCall(active,r)&&mine(active,m))return desk.show('calls');
        const coach=[m.a,m.b].find(n=>control(active,n));
        dialog.close();
        startNewSlot();
        createTournament({quickMatch:true,mode:'friendly',teamType:'all',count:2,gameMode:coach?'career':'simulator',
            simMode:'realistic',neutral:!!r.neutral,title:W.title(r.id),groupLegs:1,playoffLegs:1},
            [m.a,m.b].map(name=>({name,rating:ratingOf(name),emoji:teamEmojiOf(name)})),coach);
        const match=state.matches[0];
        match.roundName=r.stage;
        match.world={i,j,id:r.id,stage:r.stage,year:active.year,rev:active.revision,ko:!!r.ko,prefer:m.prefer,noExtra:m.noExtra,carry:m.carry,first:m.first};
        P.bind(active,r,match);
        openMatch(match);
    }
    async function savePlan(match,t){
        const {year,rev,i,j}=match.world;
        if(active.year!==year||active.revision!==rev||writing)throw Error('Календарь изменился. Откройте кабинет заново.');
        const s=structuredClone(active),r=s.rounds[i],m=r.fixtures[j];
        if(!W.playable(s,r,m))throw Error('Этот матч уже недоступен');
        m.prep=P.draft(s,r,m,t);
        writing=persist(s);
        try{await writing;match.world.rev=s.revision;}finally{writing=null;}
    }
    function recent(name){
        const matches=[];
        for(const r of active.rounds)for(const m of r.fixtures)if(m.x!=null&&(m.a===name||m.b===name)){
            const home=m.a===name;
            matches.push({day:P.day(active,r),opponent:home?m.b:m.a,goals:home?m.x:m.y,against:home?m.y:m.x});
        }
        return matches.sort((a,b)=>b.day-a.day).slice(0,5);
    }
    function finish(match,btn){
        btn.textContent='Сохранение…';
        btn.disabled=true;
        const {i,j,year,rev}=match.world;
        writing=(async()=>{
            if(active.year!==year||active.revision!==rev)throw Error('Календарь уже изменился');
            const s=structuredClone(active),r=s.rounds[i],m=r.fixtures[j];
            if(m.a!==match.team1.name||m.b!==match.team2.name)throw Error('Изменилась пара команд');
            const {t1:x,t2:y}=match.aggregateScore;
            const pens=match.penalties;
            W.play(s,r,m,{x,y,goals:match.goals,extra:match.extraTime,report:P.report(currentSim),
                pens:pens.kicks.length?[pens.t1,pens.t2]:null});
            if(r.league)sortRows(s.tables[r.id]);
            if(r.group!=null)sortRows(s.groups[r.id][r.group]);
            if(r.regGroup!=null)sortRows(s.routes[r.id].tables[r.regGroup]);
            await persist(s);
        })().then(()=>{
            btn.title=btn.textContent='В футбольный мир';
            btn.onclick=back;
        }).catch(e=>{
            notify('Матч не сохранён. '+e.message);
            btn.title=btn.textContent='Повторить сохранение';
            btn.onclick=()=>finish(match,btn);
        }).finally(()=>{btn.disabled=false;});
    }
    async function back(){
        await writing;
        goHome();
        await open();
    }
    async function updateTeam(change){
        const s=structuredClone(active);
        change(s);
        const offset=dialog.scrollTop;
        const expanded=[...dialog.querySelectorAll('details')].map(d=>d.open);
        await persist(s);
        shown=[s];render();
        dialog.querySelectorAll('details').forEach((d,i)=>d.open=!!expanded[i]);
        dialog.scrollTop=offset;
    }
    dialog.oninput=e=>{
        if(e.target.id==='w-player-query'){
            query=e.target.value;limit=30;
            $('w-player-list').innerHTML=playerRows();
        }else if(e.target.tagName==='INPUT'){
            if($('wo-cost'))desk.dealPreview();
            else desk.filter(e.target);
        }
    };
    dialog.onchange=e=>{
        if(e.target.dataset.filter){desk.filter(e.target);return;}
        if(e.target.id==='w-file'){
            const file=e.target.files[0];
            if(file)task(async()=>WorldStore.restore(file)).then(()=>{if(!dialog.querySelector('[role=alert]'))open();});
            return;
        }
        task(async()=>{
        const {id,value}=e.target;
        const {plan,club}=e.target.dataset;
        if(plan&&control(active,club))return updateTeam(s=>s.plans[club]={...P.plan(s,club),[plan]:value});
        if(['w-club','w-country','w-career'].includes(id)||id.startsWith('wo-'))return;
        if(id==='w-year'){
            shown=value==='any'?await withGameProgress('Собираем архив',update=>summaries(update)):[+value===active.year?active:await fetchData('get',+value)];
            week=undefined;
        }
        if(id==='w-comp'){filter=value;week=undefined;}
        if(id==='w-week')week=+value;
        if(id==='w-calendar-team'){calendarClub=value;week=undefined;}
        limit=30;
        render();
        });
    };
    dialog.onclick=e=>{
        const el=e.target.closest('button');
        if(!el||busy)return;
        const {world:act,round,watch:fixture}=el.dataset;
        if(el.dataset.pan){
            const rail=el.parentElement.querySelector('.w-strip');
            const dx=rail.firstElementChild.offsetWidth+9;
            rail.scrollBy({left:+el.dataset.pan*dx*Math.max(1,Math.floor(rail.clientWidth/dx)),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
            return;
        }
        if(el.dataset.scoreGame)return openGame(el.dataset.scoreGame);
        if(el.dataset.league){
            filter=el.dataset.league;week=undefined;calendarClub='';
            if(tab!=='calendar')tab='tables';
            render();return;
        }
        if(act==='close'){dialog.close();GameCloud.schedule();return;}
        if(act==='retry')return open();
        if(act==='upload')return $('w-file').click();
        if(act==='podium'&&active?.week===52)return trophyNight(Object.entries(active.win)
            .filter(([id])=>!id.startsWith('rise-')&&id!=='promotion')
            .map(([id,name])=>[W.title(id),{name}]));
        task(async()=>{
            if(el.dataset.division){filter=el.dataset.division;week=undefined;return render();}
            if(el.dataset.weekStep){week=+el.dataset.weekStep;return render();}
            if(el.dataset.week){
                if(el.closest('.w-dates'))filter='';
                week=+el.dataset.week;tab='calendar';calendarClub='';return render();
            }
            if(el.dataset.cab==='open')return reset();
            if(el.dataset.cab==='table'){
                tab='tables';filter=el.dataset.val;week=undefined;shown=[active];return render();
            }
            if(el.dataset.cab)return cabinet.handle(el);
            if(el.matches('[data-life],[data-dev],[data-desk],[data-office],[data-buy],[data-sell],[data-extend],[data-pick],[data-star]'))return desk.handle(el);
            if(act==='more'){
                const offset=dialog.scrollTop;limit+=100;
                $('w-player-list').innerHTML=playerRows();dialog.scrollTop=offset;return;
            }
            limit=30;
            if(act==='backup')return WorldStore.backup();
            if(act==='appoint'){
                const club=$('w-club').value,country=$('w-country').value,career=$('w-career').checked;
                cabinet.reset();
                return updateTeam(s=>{C.appoint(s,club,country,career);C.makeFriendly(s);});
            }
            if(fixture)return broadcast(fixture);
            if(round!==undefined){
                const r=active.rounds[round];
                tab='calendar';filter=r.id;week=r.week;shown=[active];
            }else if(act==='start'||act==='next'){
                if(act==='next'&&active?.week!==52||act==='start'&&active)return;
                if(!active&&(NATION_CUPS.unl.names.length!==54||nationsSlots().includes(''))){editNationsGroups();return;}
                const next=await withGameProgress('Составляем календарь',()=>W.create(active));
                if(!next.rounds.some(r=>r.week===1))W.advance(next);
                await persist(next);
                years.unshift(active.year);
                return reset();
            }else if(act==='skip'){
                const panel=el.closest('.w-week, .cb-game');
                panel.innerHTML='<h2>Завершить сезон?</h2><p>Все оставшиеся матчи будут сыграны автоматически. Вернуться к предыдущей неделе будет нельзя.</p>'+button('finish','Завершить сезон','w-primary')+button('now','Отмена');
                panel.querySelector('[data-world="now"]').focus({preventScroll:true});
                panel.scrollIntoView({block:'nearest'});
                return;
            }else if(['step','day','month','until','finish','jump'].includes(act)){
                const s=structuredClone(active);
                const target=act==='jump'?week-1:Math.min(52,s.week+(act==='step'?1:act==='month'?4:52));
                if(act==='jump'&&(shown[0]!==active||target<=s.week||target>=52||
                    !await askConfirm('Разыграть матчи до начала недели '+week+'? Календарь остановится перед вашей игрой или решением тренера.')))return;
                const current=today(s).some(({m})=>mine(s,m));
                if(act!=='finish'&&C.pending(s))return desk.show('calls');
                const countEvents=s.staff.history.length;
                if((act==='until'||act==='jump')&&current){if(act==='jump')return reset();dialog.scrollTop=0;return;}
                if(act!=='finish'&&current&&!await askConfirm('Передать оставшиеся матчи своих команд на этом отрезке помощнику?'))return;
                if(act==='day')W.nextDay(s);
                else await withGameProgress('Футбольный мир',async update=>{
                    const first=s.week;
                    while(s.week<target){
                        W.nextDay(s);
                        await update('Неделя '+Math.min(52,s.week+1)+' из 52',s.week-first,target-first);
                        if(act!=='finish'&&(C.pending(s)||s.staff.history.length!==countEvents))break;
                        if((act==='until'||act==='month'||act==='jump')&&today(s).some(({m})=>mine(s,m)))break;
                    }
                });
                await persist(s);
                if(act==='jump'&&s.week===target){shown=[active];week=active.week+1;return render();}
                return reset();
            }else if(Object.hasOwn(tabs,act)){
                tab=act;
                if(tab==='now')return reset();
                if(tab==='office'){desk.reset();shown=[active];filter='';}
            }else if(['games','goals','assists','all'].includes(act))order=act;
            render();
        });
    };
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    $('world-open').onclick=()=>open();
    $('world-archive').onclick=()=>open(true);
    return {finish,back,recent,savePlan,get busy(){return busy||!!writing;}};
})();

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
    const mark=id=>`<span class="w-mark">${homeCompetitionMark(id)}</span>`;
    const button=(act,txt,cls='')=>`<button type="button" class="${cls}" data-world="${act}">${txt}</button>`;
    const option=(id,name,selected)=>`<option value="${escapeHtml(String(id))}" ${id==selected?'selected':''}>${escapeHtml(name)}</option>`;
    const period=(s,n)=>new Date(Date.UTC(s.year,6,25+(n-1)*7)).toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'});
    const caption=(s,n)=>'Неделя '+n+' · '+period(s,n);
    const heading=`<div class="w-title"><b>Футбольный мир</b><span class="world-beta">Бета</span>${button('close','Закрыть ×')}</div>`;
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
                dialog.innerHTML=heading+`<div class="w-hero"><small>СЕЗОН 2026/27</small><h2>Одна неделя для всего футбола</h2>
                    <p>Пять ведущих лиг Европы, РПЛ и Первая лига. Путёвки в еврокубки зависят от итогов сезона. Сборные играют в свои международные окна.</p>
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
    const cabinet=WorldCoachRoom({current:()=>active,desk,render,updateTeam,button,team,mark,watch,go:key=>{
        const i=Number(key.split('-')[0]),r=active.rounds[i];
        tab='calendar';filter=r.id;week=r.week;shown=[active];render();
        const target=dialog.querySelector('[data-game="'+key+'"]');
        if(target){const note=target.nextElementSibling;
            const details=note?.matches('small')?note.nextElementSibling:note;
            if(details?.matches('details'))details.open=true;
            target.scrollIntoView({block:'center'});target.classList.add('cb-target');}
    }});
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
    function overview(){
        const s=active,done=s.week===52;
        const rounds=s.rounds.filter(r=>r.week===s.week+1);
        const item=today(s).sort((a,b)=>Number(mine(s,b.m))-Number(mine(s,a.m))||P.slot(a.r)-P.slot(b.r)||
            Number(b.r.ko||0)-Number(a.r.ko||0)||ratingOf(b.m.a)+ratingOf(b.m.b)-ratingOf(a.m.a)-ratingOf(a.m.b))[0];
        let head=`<div class="w-hero"><small>${W.season(s.year)}　 /　 ${done?'ФИНАЛ СЕЗОНА':caption(s,s.week+1)}</small>`;
        if(!done&&item){
            const {r,m}=item;
            head+=`<h2>${escapeHtml(m.a)} — ${escapeHtml(m.b)}</h2><p>${W.title(r.id)} · ${escapeHtml(r.stage)}</p>${watch(r,m,mine(s,m)?'Подготовить команду':'Смотреть матч')}`;
            if(mine(s,m))head+='<details class="wc-opponent"><summary>Стиль соперника</summary>'+desk.life.rival(control(s,m.a)?m.b:m.a)+'</details>';
        }else head+=`<h2>${done?'Сезон завершён':s.week===0?'Старт сезона':rounds.length?'Матчи дня сыграны':'Перерыв между турами'}</h2>`;
        head+=done?button('next','Начать сезон '+W.season(s.year+1),'w-primary'):
            (!s.phase&&rounds.some(r=>P.slot(r)===0)?button('day','Завершить первый день','w-primary'):'')+
            button('step','Далее на неделю','w-primary')+button('month','+ 4 недели')+
            (s.coach.club||s.coach.country?button('until','До моей игры'):'')+button('skip','До конца сезона');
        head+='</div>';
        head+=desk.announcements(s)+desk.life.preview(s);
        if(done)return head+honours(shown);
        head+='<div class="w-actions w-duty">'+button('office','Штаб')+'<span>'+([s.coach.club,s.coach.country].filter(Boolean).map(escapeHtml).join(' · ')||'Наблюдатель · выберите клуб и сборную')+'</span></div>';
        const played=s.rounds.filter(r=>r.week===s.week);
        const packed=rs=>rs.map(r=>`<button type="button" class="w-round" data-round="${s.rounds.indexOf(r)}">${mark(r.id)}<span>${W.title(r.id)}<small>${escapeHtml(r.stage)}</small></span><b>${r.fixtures.length} ›</b></button>`).join('');
        return head+`<div class="w-columns"><section><h3>На этой неделе</h3>${packed(rounds)||'<p>На этой неделе матчей нет.</p>'}</section>
            <section><h3>Последние результаты</h3>${packed(played)||'<p>Сыграйте первую неделю. Здесь появятся матчи всех соревнований.</p>'}</section></div><p>${hint}</p>`;
    }
    function watch(r,m,text){
        return `<button type="button" data-watch="${active.rounds.indexOf(r)}-${r.fixtures.indexOf(m)}">▶ ${text}</button>`;
    }
    function calendar(s){
        const rounds=s.rounds.filter(r=>!filter||r.id===filter);
        const dates=[...new Set(rounds.map(r=>r.week))].sort((a,b)=>a-b);
        if(!dates.includes(week))week=dates.find(d=>d>s.week)??dates.at(-1);
        const select=`<select aria-label="Неделя" id="w-week">${dates.map(n=>option(n,caption(s,n),week)).join('')}</select>`;
        return select+rounds.filter(r=>r.week===week).map(r=>`<section class="w-block"><h3>${mark(r.id)} ${W.title(r.id)} · ${escapeHtml(r.stage)}</h3>${r.fixtures.map(m=>{
            const available=s===active&&W.playable(s,r,m);
            const score=m.x==null?(available?watch(r,m,mine(s,m)?'Играть':'Эфир'):'—'):`<b>${m.x} : ${m.y}</b>`;
            const goals=m.goals?.map(([i,n,a,min])=>`<div>${escapeHtml(String(min))}′ · ${escapeHtml(n)} ${a?'('+escapeHtml(a)+')':''} · ${escapeHtml(i?m.b:m.a)}</div>`).join('');
            const absences=(m.absences||[]).map(([,name,reason,n])=>'<small>'+escapeHtml(name)+' · '+escapeHtml(reason)+' · '+(n>0?n+' дн.':-n+' игр.')+'</small>').join('');
            const note=(m.extra?'Доп. время · ':'')+(m.carry!=null?'По сумме двух матчей · ':'')+(m.pens?'Пенальти '+m.pens.join(':')+' · ':'')+(m.winner?'Победа · '+escapeHtml(m.winner):'');
            return `<div class="w-fixture" data-game="${s.rounds.indexOf(r)}-${r.fixtures.indexOf(m)}">${team(m.a)}${score}${team(m.b)}</div>${note?'<small>'+note+'</small>':''}${goals||absences?'<details><summary>Протокол матча</summary>'+goals+absences+'</details>':''}`;
        }).join('')}</section>`).join('');
    }
    function table(rows){
        return `<table><thead><tr><th>Команда</th><th>И</th><th>В</th><th>Н</th><th>П</th><th>Мячи</th><th>О</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${i+1}　${team(r.name)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}–${r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table>`;
    }
    function tables(s){
        const sections=[];
        const add=(name,rows)=>sections.push(`<section class="w-block"><h3>${escapeHtml(name)}</h3>${table(rows)}</section>`);
        if(s.tables[filter])add(W.title(filter),s.tables[filter]);
        const groupList=(g,title)=>g?.forEach((t,i)=>add(title+' · '+(filter==='unl'?divisionLabel(i):String.fromCharCode(65+i)),t));
        groupList(s.groups[filter],W.title(filter));
        s.regionalTables[filter]?.forEach(q=>groupList(q.tables,q.label));
        groupList(s.routes[filter]?.tables,W.title(filter));
        return sections.join('')||'<p>Матчи на вылет доступны в календаре.</p>';
    }
    const stats=p=>`<b>${escapeHtml(p.name)}</b><small>${escapeHtml([...p.teams].join(' · '))}</small>`;
    function honours(list){
        const data=W.totals(list,filter);
        const card=(title,p)=>p?`<article><small>${title}</small>${stats(p)}<strong>${p.goals} гол. · ${p.assists} пас.</strong></article>`:'';
        const medals=list.flatMap(s=>Object.entries(s.win).filter(([id])=>!filter||filter===id).map(([id,n])=>
            `<div class="w-round">${mark(id)}<span>${W.title(id)}<small>${W.season(s.year)}</small></span>${team(n)}</div>`));
        return `<h3>${list.length>1?'Лидеры всех сезонов':list[0].week===52?'Награды сезона':'Лидеры сезона'}</h3>
            <div class="w-prizes">${card('Бомбардир',data.goals[0])}${card('Ассистент',data.assists[0]?.assists&&data.assists[0])}${card('Гол + пас',data.all[0])}${list.length===1&&data.young?card('До 21 года включительно · '+data.young.age+' г.',data.young):''}</div>
            ${list.length===1?prizes(list[0]):''}${records(list)}
            ${list.length===1&&!filter?desk.life.history(list[0]):''}
            ${list.length===1&&list[0].staff?.history.length?'<details><summary>Журнал тренера</summary>'+desk.history(list[0])+'</details>':''}
            <h3>Обладатели трофеев</h3>${list.length>1?data.titles.map(([n,count])=>`<div class="w-round">${team(n)}<b>${count}</b></div>`).join(''):''}${medals.join('')||'<p>В этом разделе пока нет вручённых трофеев.</p>'}`;
    }
    // Для сводной таблицы не держим в памяти медкарты, заявки и турнирные сетки всех лет.
    async function summaries(){
        const list=[];
        for(const y of years){
            const s=+y===active.year?active:await fetchData('get',y);
            const rosters={};
            const rounds=s.rounds.map(r=>{
                for(const m of r.fixtures)for(const n of [m.a,m.b])if(!rosters[n])
                    rosters[n]=(s.rosters[n]||[]).concat(s.departed?.[n]||[],s.callExtras?.[n]||[]).map(({id,name,age})=>({id,name,age}));
                return {id:r.id,fixtures:r.fixtures.filter(m=>m.x!=null).map(({a,b,x,y,goals})=>({a,b,x,y,goals}))};
            });
            list.push({year:s.year,win:s.win,rounds,rosters});
        }
        return list;
    }
    let limit=30;
    function players(list){
        const data=W.totals(list,filter)[order];
        const section=(start,end)=>data.slice(start,end).map((p,i)=>`<div class="w-row"><span>${i+start+1}</span><div>${stats(p)}</div><b>${p.goals}</b><b>${p.assists}</b><b>${p.goals+p.assists}</b></div>`).join('');
        return `<div class="w-row"><span>№</span><strong>Футболист</strong>${button('goals','Г',order==='goals'?'on':'')}${button('assists','П',order==='assists'?'on':'')}${button('all','Г+П',order==='all'?'on':'')}</div>
            ${section(0,limit)||'<p>Пока нет результативных действий.</p>'}${data.length>limit?button('more','Показать ещё · '+limit+' из '+data.length):''}`;
    }
    const tabs={now:'Обзор',office:'Штаб',calendar:'Календарь',tables:'Таблицы',players:'Игроки',archive:'Архив'};
    function render(){
        const buttons=Object.entries(tabs).map(([id,t])=>button(id,id==='now'&&WorldCabinet.enabled(active)?'Кабинет':t,id===tab?'on':'')).join('');
        const aggregate=tab==='players'||tab==='archive';
        if(!aggregate&&shown.length>1)shown=[active];
        const s=shown[0];
        const ids=[...new Set(shown.flatMap(v=>v.rounds.map(r=>r.id)))];
        if(!ids.includes(filter))filter='';
        if(tab==='tables'&&!filter)filter='eng';
        const options=ids.map(id=>option(id,W.title(id),filter)).join('');
        const year=shown.length>1?'any':s.year;
        const filters=tab==='now'||tab==='office'?'':`<div class="w-filters"><select aria-label="Сезон" id="w-year">${aggregate&&years.length>1?option('any','Все сезоны',year):''}${years.map(y=>option(y,W.season(y),year)).join('')}</select>
            <select aria-label="Соревнование" id="w-comp">${tab==='tables'?'':option('','Все турниры',filter)}${options}</select></div>`;
        const content=tab==='office'?office():tab==='now'?cabinet.screen(active,overview):tab==='archive'?honours(shown):tab==='calendar'?calendar(s):tab==='tables'?tables(s):players(shown);
        dialog.innerHTML=heading+`<nav>${buttons}</nav>${filters}<div class="w-content">${content}</div>`;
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
        match.world={i,j,id:r.id,stage:r.stage,year:active.year,rev:active.revision,ko:!!r.ko,carry:m.carry,first:m.first};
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
    dialog.oninput=e=>{if(e.target.tagName==='INPUT')desk.filter(e.target);};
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
            shown=value==='any'?await summaries():[+value===active.year?active:await fetchData('get',+value)];
            week=undefined;
        }
        if(id==='w-comp'){filter=value;week=undefined;}
        if(id==='w-week')week=+value;
        limit=30;
        render();
        });
    };
    dialog.onclick=e=>{
        const el=e.target.closest('button');
        if(!el||busy)return;
        const {world:act,round,watch:fixture}=el.dataset;
        if(act==='close'){dialog.close();GameCloud.schedule();return;}
        if(act==='retry')return open();
        if(act==='upload')return $('w-file').click();
        task(async()=>{
            if(el.dataset.cab==='open')return reset();
            if(el.dataset.cab==='table'){
                tab='tables';filter=el.dataset.val;week=undefined;shown=[active];return render();
            }
            if(el.dataset.cab)return cabinet.handle(el);
            if(el.matches('[data-life],[data-dev],[data-desk],[data-office],[data-buy],[data-sell],[data-extend],[data-pick],[data-star]'))return desk.handle(el);
            if(act==='more'){
                const offset=dialog.scrollTop;limit+=100;render();dialog.scrollTop=offset;return;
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
                const next=W.create(active);
                if(!next.rounds.some(r=>r.week===1))W.advance(next);
                await persist(next);
                years.unshift(active.year);
                return reset();
            }else if(act==='skip'){
                el.closest('.w-hero').innerHTML='<h2>Завершить сезон?</h2><p>Все оставшиеся матчи будут сыграны автоматически. Вернуться к предыдущей неделе будет нельзя.</p>'+button('finish','Завершить сезон','w-primary')+button('now','Отмена');
                return;
            }else if(['step','day','month','until','finish'].includes(act)){
                const s=structuredClone(active);
                const target=Math.min(52,s.week+(act==='step'?1:act==='month'?4:52));
                const current=today(s).some(({m})=>mine(s,m));
                if(act!=='finish'&&C.pending(s))return desk.show('calls');
                const countEvents=s.staff.history.length;
                if(act==='until'&&current){dialog.scrollTop=0;return;}
                if(act!=='finish'&&current&&!await askConfirm('Передать оставшиеся матчи своих команд на этом отрезке помощнику?'))return;
                if(act==='day')W.nextDay(s);
                else await withGameProgress('Футбольный мир',async update=>{
                    const first=s.week;
                    while(s.week<target){
                        W.nextDay(s);
                        await update('Неделя '+Math.min(52,s.week+1)+' из 52',s.week-first,target-first);
                        if(act!=='finish'&&(C.pending(s)||s.staff.history.length!==countEvents))break;
                        if((act==='until'||act==='month')&&today(s).some(({m})=>mine(s,m)))break;
                    }
                });
                await persist(s);
                return reset();
            }else if(Object.hasOwn(tabs,act)){
                tab=act;
                if(tab==='now')return reset();
                if(tab==='office'){desk.reset();shown=[active];filter='';}
            }else if(['goals','assists','all'].includes(act))order=act;
            render();
        });
    };
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    $('world-open').onclick=()=>open();
    $('world-archive').onclick=()=>open(true);
    return {finish,back,recent,savePlan,get busy(){return busy||!!writing;}};
})();

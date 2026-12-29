// Сезоны мира записываются отдельно. При одновременной игре в двух
// вкладках более старое состояние не может затереть уже сыгранные матчи.
const WorldCentre=(()=>{
    const dialog=$('world-dialog'),W=FootballWorld;
    let db,active,years,tab,filter,shown,week,busy=false,writing=null,order='goals';
    function connect(){
        if(db)return Promise.resolve(db);
        return new Promise((resolve,reject)=>{
            const req=indexedDB.open('football-world',1);
            req.onupgradeneeded=()=>req.result.createObjectStore('seasons',{keyPath:'year'});
            req.onsuccess=()=>{db=req.result;resolve(db);};
            req.onerror=()=>reject(req.error);
        });
    }
    function fetchData(method,key){
        return new Promise((resolve,reject)=>{
            const store=db.transaction('seasons').objectStore('seasons');
            const req=key==null?store[method]():store[method](key);
            req.onsuccess=()=>resolve(req.result);
            req.onerror=()=>reject(req.error);
        });
    }
    function persist(s){
        return new Promise((resolve,reject)=>{
            const tx=db.transaction('seasons','readwrite');
            const store=tx.objectStore('seasons');
            const previous=store.get(s.year);
            tx.onabort=()=>reject(tx.error||Error('Сезон изменён в другой вкладке. Откройте мир заново.'));
            previous.onsuccess=()=>{
                if((previous.result?.revision||0)!==s.revision){tx.abort();return;}
                s.revision++;
                store.put(s);
            };
            tx.oncomplete=()=>{active=s;resolve();};
        });
    }
    const team=n=>`<span class="w-team">${crestHtml({name:n},'xs')}<span>${escapeHtml(n)}</span></span>`;
    const mark=id=>`<span class="w-mark">${homeCompetitionMark(id)}</span>`;
    const button=(act,txt,cls='')=>`<button type="button" class="${cls}" data-world="${act}">${txt}</button>`;
    const option=(id,name,selected)=>`<option value="${id}" ${id==selected?'selected':''}>${escapeHtml(name)}</option>`;
    const period=(s,n)=>new Date(Date.UTC(s.year,6,25+(n-1)*7)).toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'});
    const caption=(s,n)=>'Неделя '+n+' · '+period(s,n);
    const heading=`<div class="w-title"><b>Футбольный мир</b><span class="world-beta">Бета</span>${button('close','Закрыть ×')}</div>`;
    const hint='Ускоренное моделирование, игровые квоты и календарь. Мир хранится только на этом устройстве, отдельно от карьеры.';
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
            await connect();
            years=(await fetchData('getAllKeys')).reverse();
            active=years.length?await fetchData('get',years[0]):null;
            shown=active?[active]:[];tab=archive?'archive':'now';filter='';week=undefined;
            if(!active){
                dialog.innerHTML=heading+`<div class="w-hero"><small>СЕЗОН 2026/27</small><h2>Одна неделя для всего футбола</h2>
                    <p>Пять ведущих лиг Европы, РПЛ и Первая лига. Путёвки в еврокубки зависят от итогов сезона. Сборные играют в свои международные окна.</p>
                    ${button('start','Начать сезон','w-primary')}</div>
                    <p>Выберите игру чемпионата для трансляции или промотайте неделю целиком. В архиве останутся результаты, голы, передачи и награды каждого сезона.</p><p>${hint}</p>`;
            }else render();
        });
    }
    function overview(){
        const s=active,done=s.week===52;
        const rounds=s.rounds.filter(r=>r.week===s.week+1);
        const qualifiers=W.upcomingQualifiers(s);
        const choices=rounds.filter(r=>r.league);
        const item=choices.flatMap(r=>r.fixtures.filter(m=>m.x==null).map(m=>({r,m})))
            .sort((a,b)=>ratingOf(b.m.a)+ratingOf(b.m.b)-ratingOf(a.m.a)-ratingOf(a.m.b))[0];
        let head=`<div class="w-hero"><small>${W.season(s.year)}　 /　 ${done?'ФИНАЛ СЕЗОНА':caption(s,s.week+1)}</small>`;
        if(!done&&item){
            const {r,m}=item;
            head+=`<h2>${escapeHtml(m.a)} — ${escapeHtml(m.b)}</h2><p>${W.title(r.id)} · ${r.stage}</p>${watch(r,m,'Смотреть матч')}`;
        }else head+=`<h2>${done?'Сезон завершён':s.week===0?'Старт сезона':choices.length?'Матчи лиг сыграны':qualifiers.length?'Международное окно':rounds.length?W.title(rounds[0].id):'Перерыв между турами'}</h2>`;
        head+=done?button('next','Начать сезон '+W.season(s.year+1),'w-primary'):
            button('step','Далее на неделю','w-primary')+button('month','+ 4 недели')+button('skip','До конца сезона');
        head+='</div>';
        if(done)return head+honours(shown);
        const preview=qualifiers.map(id=>`<div class="w-round">${mark(id)}<span>${W.title(id)}<small>Результаты после завершения недели</small></span></div>`).join('');
        const played=s.rounds.filter(r=>r.week===s.week);
        const packed=rs=>rs.map(r=>`<button type="button" class="w-round" data-round="${s.rounds.indexOf(r)}">${mark(r.id)}<span>${W.title(r.id)}<small>${escapeHtml(r.stage)}</small></span><b>${r.fixtures.length} ›</b></button>`).join('');
        return head+`<div class="w-columns"><section><h3>На этой неделе</h3>${(packed(rounds)+preview)||'<p>На этой неделе матчей нет.</p>'}</section>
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
            const available=m.x==null&&s===active&&r.league&&r.week===s.week+1;
            const score=m.x==null?(available?watch(r,m,'Эфир'):'—'):`<b>${m.x} : ${m.y}</b>`;
            const goals=m.goals?.map(([i,n,a,min])=>`<div>${escapeHtml(String(min))}′ · ${escapeHtml(n)} ${a?'('+escapeHtml(a)+')':''} · ${escapeHtml(i?m.b:m.a)}</div>`).join('');
            const note=(m.carry!=null?'По сумме двух матчей · ':'')+(m.pens?'Пенальти '+m.pens.join(':')+' · ':'')+(m.winner?'Победа · '+escapeHtml(m.winner):'');
            return `<div class="w-fixture">${team(m.a)}${score}${team(m.b)}</div>${note?'<small>'+note+'</small>':''}${goals?'<details><summary>Голы и передачи</summary>'+goals+'</details>':''}`;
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
            <h3>Обладатели трофеев</h3>${list.length>1?data.titles.map(([n,count])=>`<div class="w-round">${team(n)}<b>${count}</b></div>`).join(''):''}${medals.join('')||'<p>В этом разделе пока нет вручённых трофеев.</p>'}`;
    }
    function players(list){
        const data=W.totals(list,filter)[order];
        const section=(start,end)=>data.slice(start,end).map((p,i)=>`<div class="w-row"><span>${i+start+1}</span><div>${stats(p)}</div><b>${p.goals}</b><b>${p.assists}</b><b>${p.goals+p.assists}</b></div>`).join('');
        return `<div class="w-row"><span>№</span><strong>Футболист</strong>${button('goals','Г',order==='goals'?'on':'')}${button('assists','П',order==='assists'?'on':'')}${button('all','Г+П',order==='all'?'on':'')}</div>
            ${section(0,30)||'<p>Пока нет результативных действий.</p>'}${data.length>30?'<details><summary>Все игроки · '+data.length+'</summary>'+section(30)+'</details>':''}`;
    }
    const tabs={now:'Обзор',calendar:'Календарь',tables:'Таблицы',players:'Игроки',archive:'Архив'};
    function render(){
        const buttons=Object.entries(tabs).map(([id,t])=>button(id,t,id===tab?'on':'')).join('');
        const aggregate=tab==='players'||tab==='archive';
        if(!aggregate&&shown.length>1)shown=[active];
        const s=shown[0];
        const ids=[...new Set(shown.flatMap(v=>v.rounds.map(r=>r.id)))];
        if(!ids.includes(filter))filter='';
        if(tab==='tables'&&!filter)filter='eng';
        const options=ids.map(id=>option(id,W.title(id),filter)).join('');
        const year=shown.length>1?'any':s.year;
        const filters=tab==='now'?'':`<div class="w-filters"><select aria-label="Сезон" id="w-year">${aggregate&&years.length>1?option('any','Все сезоны',year):''}${years.map(y=>option(y,W.season(y),year)).join('')}</select>
            <select aria-label="Соревнование" id="w-comp">${tab==='tables'?'':option('','Все турниры',filter)}${options}</select></div>`;
        const content=tab==='now'?overview():tab==='archive'?honours(shown):tab==='calendar'?calendar(s):tab==='tables'?tables(s):players(shown);
        dialog.innerHTML=heading+`<nav>${buttons}</nav>${filters}<div class="w-content">${content}</div>`;
        dialog.scrollTop=0;
    }
    function reset(){
        tab='now';filter='';shown=[active];week=undefined;
        render();
    }
    function broadcast(id){
        const [i,j]=id.split('-').map(Number);
        const r=active.rounds[i],m=r.fixtures[j];
        if(!r.league||r.week!==active.week+1||m.x!=null)return;
        dialog.close();
        startNewSlot();
        createTournament({quickMatch:true,mode:'friendly',teamType:'all',count:2,gameMode:'simulator',
            simMode:'realistic',neutral:false,title:W.title(r.id),groupLegs:1,playoffLegs:1},
            [m.a,m.b].map(name=>({name,rating:ratingOf(name),emoji:teamEmojiOf(name)})));
        const match=state.matches[0];
        match.world={i,j,id:r.id,stage:r.stage,year:active.year,rev:active.revision};
        openMatch(match);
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
            W.play(s,r,m,{x,y,goals:match.goals});
            sortRows(s.tables[r.id]);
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
    dialog.onchange=e=>task(async()=>{
        const {id,value}=e.target;
        if(id==='w-year'){
            shown=value==='any'?(await fetchData('getAll')).reverse():[+value===active.year?active:await fetchData('get',+value)];
            week=undefined;
        }
        if(id==='w-comp'){filter=value;week=undefined;}
        if(id==='w-week')week=+value;
        render();
    });
    dialog.onclick=e=>{
        const el=e.target.closest('button');
        if(!el||busy)return;
        const {world:act,round,watch:fixture}=el.dataset;
        if(act==='close')return dialog.close();
        if(act==='retry')return open();
        task(async()=>{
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
            }else if(['step','month','finish'].includes(act)){
                const s=structuredClone(active);
                const count=act==='step'?1:act==='month'?4:52;
                for(let i=0;i<count&&s.week<52;i++)W.advance(s);
                await persist(s);
                return reset();
            }else if(Object.hasOwn(tabs,act)){
                tab=act;
                if(tab==='now')return reset();
            }else if(['goals','assists','all'].includes(act))order=act;
            render();
        });
    };
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    $('world-open').onclick=()=>open();
    $('world-archive').onclick=()=>open(true);
    return {finish,back};
})();

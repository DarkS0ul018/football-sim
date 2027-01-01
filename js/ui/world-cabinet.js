// Персональный обзор. Все команды передаются существующему контроллеру мира.
function WorldCoachRoom({current,desk,updateTeam,render,watch,button,team,mark,go}){
    const B=WorldCabinet,L=WorldClub,P=WorldPlayers,W=FootballWorld;
    const esc=x=>escapeHtml(String(x));
    const action=(act,text,val='',attr='')=>'<button type="button" data-cab="'+act+'" data-val="'+esc(val)+'" '+attr+'>'+text+'</button>';
    const link=(page,text,cls='')=>'<button type="button" data-desk="'+page+'" class="'+cls+'">'+text+'</button>';
    const money=v=>v.toLocaleString('ru-RU',{maximumFractionDigits:2})+' млн €';
    const dateText=(s,d,format={day:'numeric',month:'short'})=>B.date(s,d).toLocaleDateString('ru-RU',{...format,timeZone:'UTC'});
    const logo=(n,size='md')=>crestHtml({name:n},size);
    const mailIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></svg>';
    const mapIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true"><path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>';
    const colors=n=>{
        const kit=getTeamColors({name:n,emoji:teamEmojiOf(n)});
        return [kit.primary,kit.secondary].map(c=>/^#[a-f0-9]{6}$/i.test(c)?c:'#4b92b8');
    };
    let section='home',role='',day=null,scope='',filter='all',letter='',facility='stands',limit=15;
    function reset(){
        section='home';role='';day=null;scope='';filter='all';letter='';facility='stands';limit=15;
    }
    function bar(s,rows){
        const unread=rows.filter(t=>!t.read).length;
        const list=[['home',icon('home',18),'Сегодня'],['agenda',icon('calendar',18),'Мои даты'],['mail',mailIcon,'Входящие'+(unread?' <i>'+unread+'</i>':'')]];
        if(s.coach.club)list.push(['campus',mapIcon,'База']);
        return '<div class="cb-bar">'+list.map(([key,glyph,title])=>action('tab',glyph+'<span>'+title+'</span>',key,'aria-pressed="'+(section===key)+'"')).join('')+'</div>';
    }
    function identity(s,n){
        const date=dateText(s,B.now(s),{day:'numeric',month:'long',year:'numeric'});
        const c=n?colors(n):['#247879','#2a4770'];
        const swap=section!=='campus'&&s.coach.club&&s.coach.country?(n===s.coach.club?s.coach.country:s.coach.club):'';
        return '<header class="cb-id" style="--club-a:'+c[0]+';--club-b:'+c[1]+'">'+(n?logo(n,'lg'):icon('briefcase',32))+
            '<div><small>Кабинет тренера　/　'+W.season(s.year)+'</small><b>'+esc(n||'Свободный тренер')+'</b>'+
            '<small>'+date+' · Неделя '+Math.min(52,s.week+1)+'</small></div>'+
            (swap?action('role',logo(swap,'xs')+'<span>'+esc(swap)+'</span> ⇄',swap,'aria-label="Переключиться на '+esc(swap)+'"'):'')+'</header>';
    }
    function profile(s,c){
        const n=c.n;
        const stat=(label,value)=>'<div><small>'+label+'</small><b>'+value+'</b></div>';
        const title=c.club?'Карточка клуба':'Карточка сборной';
        const league=c.league?W.title(c.league):c.club?'Еврокубки':'Международные матчи';
        return '<section class="cb-panel"><div class="cb-head"><b>'+title+'</b>'+link('teams','Состав →')+'</div>'+
            '<div class="cb-profile">'+logo(n,'lg')+'<div><strong>'+esc(n)+'</strong><small>'+esc(league)+'</small></div><b>'+ratingOf(n)+'</b></div>'+
            '<div class="cb-stats">'+(c.rank?stat('Место',c.row.p?c.rank+' / '+s.tables[c.league].length:'—')+stat('Очки',c.row.pts):
                stat('Сыграно',c.played)+stat('Травмы',c.unavailable))+
            stat(c.job?'Доверие':'Репутация',c.job?c.job.trust+'%':s.staff.reputation+'/100')+'</div>'+
            '<div class="cb-form"><small>Последние матчи</small>'+(c.form.map(x=>'<span class="cb-'+x+'">'+x+'</span>').join('')||'—')+'</div>'+
            '<div class="cb-links">'+(c.league?action('table','Таблица',c.league):'')+(c.club?link('finance',money(s.money[n]))+link('training','Тренировки'):link('calls','Заявка на игры'))+link('jobs','Карьера')+'</div></section>';
    }
    function match(s,c){
        const f=c?.next;
        const canPlay=f&&W.playable(s,f.r,f.m);
        const live=s.rounds.some(r=>r.week===s.week+1&&r.fixtures.some(m=>[m.a,m.b].some(n=>P.managed(s,n))&&W.playable(s,r,m)));
        const otherLive=live&&!canPlay;
        const inner=f?'<div class="cb-game-top">'+mark(f.r.id)+'<div>'+esc(W.title(f.r.id))+'<small>'+esc(f.r.stage)+' · '+dateText(s,f.day)+'</small></div></div>'+
            '<div class="cb-pair"><div>'+logo(f.m.a,'lg')+'<b>'+esc(f.m.a)+'</b></div><span>VS</span><div>'+logo(f.m.b,'lg')+'<b>'+esc(f.m.b)+'</b></div></div>'+
            (f.m.carry!=null?'<small>По итогам первой встречи · '+(f.m.carry>0?'+':'')+f.m.carry+'</small>':'')+
            '<details class="wc-opponent"><summary>План соперника</summary>'+desk.life.rival(f.other)+'</details>':
            '<h2>'+(c?'Перерыв в календаре':'Выбор команды')+'</h2><p>'+(c?'Новые пары появятся после расчёта предыдущих матчей.':'Посмотрите предложения о работе или выберите свободное управление.')+'</p>';
        const primary=canPlay?watch(f.r,f.m,f.m.prep?.team===c.n?'Открыть план матча':'Подготовить команду'):otherLive?action('role','К ближайшему матчу',s.coach.club===c?.n?s.coach.country:s.coach.club):
            c?button('until','До моей игры','w-primary'):link('jobs','Предложения','w-primary');
        const mid=!s.phase&&s.rounds.some(r=>r.week===s.week+1&&P.slot(r)===0&&r.fixtures.some(m=>m.x==null));
        return '<div class="w-hero cb-game"><small>'+(f?'Ближайший матч':'Текущая неделя')+'</small>'+inner+
            '<div class="cb-main">'+primary+button('step','Далее на неделю')+'</div>'+
            '<details class="wc-opponent"><summary>Управление временем</summary>'+(mid?button('day','Завершить первый день'):'')+
            button('month','+ 4 недели')+button('skip','До конца сезона')+'</details></div>';
    }
    function events(s,items){
        if(!items.length)return '<p>На эту дату нет событий.</p>';
        return items.map(x=>{
            const end=x.kind==='match'?(x.played?x.m.x+' : '+x.m.y:W.playable(s,x.r,x.m)?'Играть':'Тур →'):'→';
            const body='<time>'+dateText(s,x.day)+'</time><span><b>'+esc(x.kind==='match'?x.m.a+' — '+x.m.b:x.title)+'</b><small>'+
                esc(x.kind==='match'?W.title(x.r.id)+' · '+x.r.stage:({market:'Трансферы',country:'Сборная',club:'Штаб'})[x.kind])+'</small></span><strong>'+end+'</strong>';
            if(x.kind==='match'){
                const target=W.playable(s,x.r,x.m)?'data-watch="'+x.i+'-'+x.j+'"':'data-cab="round" data-val="'+x.i+'-'+x.j+'"';
                return '<button class="cb-event" '+target+'>'+body+'</button>';
            }
            return x.page==='campus'?action('tab',body,'campus','class="cb-event"'):link(x.page,body,'cb-event');
        }).join('');
    }
    function calendar(s){
        const list=B.events(s,scope);
        const d=day??B.now(s),when=B.date(s,d),y=when.getUTCFullYear(),m=when.getUTCMonth();
        const first=(Date.UTC(y,m,1)-B.start(s))/86400000;
        const last=(Date.UTC(y,m+1,1)-B.start(s))/86400000-1;
        const pad=(B.date(s,first).getUTCDay()+6)%7;
        let cells=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(t=>'<small>'+t+'</small>').join('')+'<span></span>'.repeat(pad);
        for(let i=first;i<=last;i++){
            const item=list.filter(t=>t.day===i);
            const dots=[...new Set(item.map(t=>t.kind==='match'?(t.played?'score':t.side===s.coach.club?'club':'country'):'other'))];
            cells+=action('day',String(i-first+1)+'<span>'+dots.map(t=>'<i class="cb-dot cb-dot-'+t+'"></i>').join('')+'</span>',i,
                'aria-label="'+dateText(s,i,{day:'numeric',month:'long'})+' · событий '+item.length+'" aria-pressed="'+(i===d)+'" '+(i===B.now(s)?'aria-current="date" ':'')+(i<0||i>363?'disabled':''));
        }
        const sel=list.filter(t=>t.day===d);
        const future=list.filter(t=>t.day>d).slice(0,5);
        const options=s.coach.club&&s.coach.country?['',s.coach.club,s.coach.country].map(n=>action('scope',esc(n||'Все команды'),n,'aria-pressed="'+(scope===n)+'"')).join(''):'';
        return '<div class="cb-layout"><section class="cb-panel"><div class="cb-links">'+options+'</div>'+
            '<div class="cb-month">'+action('day','‹',Math.max(0,first-1),'aria-label="Предыдущий месяц" '+(first<=0?'disabled':''))+
            '<b>'+dateText(s,d,{month:'long',year:'numeric'})+'</b>'+action('day','›',last+1,'aria-label="Следующий месяц" '+(last>=363?'disabled':''))+'</div>'+
            '<div class="cb-days">'+cells+'</div><div class="cb-legend">'+[['club','Клуб'],['country','Сборная'],['score','Сыграно'],['other','Штаб']].map(([k,t])=>'<span><i class="cb-dot cb-dot-'+k+'"></i>'+t+'</span>').join('')+'</div>'+
            '<div class="cb-links">'+action('day','Сегодня',B.now(s))+button('calendar','Все турниры')+'</div></section>'+
            '<section class="cb-panel cb-on-date"><div class="cb-head"><b>'+dateText(s,d,{day:'numeric',month:'long'})+'</b></div>'+events(s,sel)+
            (future.length?'<h3>Далее</h3>'+events(s,future):'')+'</section></div>';
    }
    function letters(rows){
        return rows.map(t=>action('letter','<span><small>'+esc(t.from)+' · Неделя '+t.week+(t.urgent?' · Срок ответа':'')+'</small><b>'+esc(t.title)+'</b><span>'+esc(t.body)+'</span></span>'+(t.star?'★':'›'),t.id,
            'class="cb-letter '+(t.read?'':'cb-new')+'" aria-pressed="'+(t.id===letter)+'"')).join('')||'<p>Здесь пока нет сообщений.</p>';
    }
    function inbox(rows){
        const all=rows.filter(t=>filter==='all'||(filter==='unread'?!t.read:t.star));
        const active=rows.find(t=>t.id===letter);
        const names={jobs:'Карьера',calls:'Вызовы',press:'Ответить',news:'К новостям',scouts:'Отчёты',market:'Поиск',academy:'Академия',campus:'На базу',training:'Тренировки',loans:'Аренды',locker:'Раздевалка'};
        const detail=active?'<article class="cb-panel cb-open"><small>'+esc(active.from)+' · Неделя '+active.week+'</small><h3>'+esc(active.title)+'</h3><p>'+esc(active.body)+'</p><div class="cb-links">'+
            (active.page==='campus'?action('tab',names.campus,'campus'):link(active.page,names[active.page],'w-primary'))+
            action('star',active.star?'★ Убрать':'☆ Важное',active.id)+action('seen',active.read?'В новые':'Прочесть',active.id)+action('close','Закрыть письмо')+'</div></article>':'';
        return '<div class="cb-tools">'+[['all','Все'],['unread','Новые'],['star','Важные']].map(([k,t])=>action('filter',t,k,'aria-pressed="'+(k===filter)+'"')).join('')+
            action('all','Прочесть все','',rows.every(t=>t.read)?'disabled':'')+'</div>'+
            '<div class="cb-layout cb-post"><section class="cb-panel">'+letters(all.slice(0,limit))+(all.length>limit?action('more','Показать ещё'):'')+'</section>'+
            (detail||'<section class="cb-panel cb-empty">'+mailIcon+'<b>Входящие</b><p>Откройте сообщение, чтобы перейти к решению или отметить его как важное.</p></section>')+'</div>';
    }
    function campus(s){
        const n=s.coach.club,b=L.get(s);
        if(!b)return '<p>Для развития базы возглавьте клуб.</p>'+link('teams','Выбрать команду');
        const ground=stadiumOf(n);
        const q=L.quote(s,facility),f=L.facilities[facility],tier=b.levels[facility],current=b.project?.key===facility;
        const reason=tier>=3?'Достигнут максимальный уровень':b.project?'До открытия · '+b.project.weeks+' нед.':s.week>=52?'Сезон завершён':s.money[n]<q.cost?'Недостаточно средств':'';
        return '<div class="cb-layout cb-campus"><section class="cb-panel"><div class="cb-head"><b>'+esc(n)+' · База</b>'+link('finance',money(s.money[n]))+'</div>'+
            '<p>'+esc(ground.name)+(ground.city?' · '+esc(ground.city):'')+' · '+ground.capacity.toLocaleString('ru-RU')+' мест</p>'+
            clubCampus(b,facility,colors(n))+'<div class="cb-links">'+Object.entries(L.facilities).map(([k,v])=>action('facility',v.name,k,'aria-pressed="'+(k===facility)+'"')).join('')+'</div></section>'+
            '<section class="cb-panel"><small>Инфраструктура · '+tier+' из 3</small><h3>'+f.name+'</h3><div class="cb-tiers">'+[1,2,3].map(i=>'<i class="'+(tier>=i?'built':current&&q.tier===i?'work':'')+'"></i>').join('')+'</div>'+
            '<p>'+esc(f.effect)+'.</p>'+(tier<3?'<b>'+money(q.cost)+' · '+q.weeks+' нед.</b><p>Содержание вырастет на 5 тыс. € в неделю.</p>':'')+
            (b.project?'<div class="cb-progress"><b>Строится · '+L.facilities[b.project.key].name+'</b><progress value="'+(L.quote(s,b.project.key).weeks-b.project.weeks)+'" max="'+L.quote(s,b.project.key).weeks+'"></progress></div>':'')+
            (reason?'<p>'+reason+'</p>':'<button class="w-primary" data-life="build" data-key="'+facility+'">Улучшить до уровня '+q.tier+'</button>')+
            '<div class="cb-links">'+link('finance','Все расходы')+(facility==='school'?link('academy','Воспитанники'):facility==='base'?link('training','Тренировки'):'')+'</div></section></div>';
    }
    function home(s,n,rows,overview){
        const c=n?B.card(s,n):null;
        const unread=rows.filter(t=>!t.read).length;
        const b=L.get(s);
        return '<div class="cb-layout"><div class="cb-col">'+match(s,c)+
            '<section class="cb-panel"><div class="cb-head"><b>Ближайшие события</b>'+action('tab','Мои даты →','agenda')+'</div>'+
            events(s,B.events(s).filter(x=>!x.played&&x.day>=B.now(s)).slice(0,4))+'</section>'+
            (b?'<section class="cb-panel"><div class="cb-head"><b>База клуба</b>'+action('tab','Управление →','campus')+'</div>'+clubCampus(b,'',colors(s.coach.club))+'</section>':'')+'</div>'+
            '<div class="cb-col">'+(c?profile(s,c):'<section class="cb-panel"><b>Карьера</b>'+desk.compact(s)+'</section>')+
            '<section class="cb-panel"><div class="cb-head"><b>Входящие · '+unread+'</b>'+action('tab','Все →','mail')+'</div>'+
            letters([...rows.filter(t=>!t.read),...rows.filter(t=>t.read)].slice(0,3))+'</section>'+
            '<section class="cb-panel"><b>Быстрый доступ</b><div class="cb-links">'+
            (s.coach.club?link('locker','Раздевалка')+link('market','Трансферы')+link('academy','Академия'):'')+
            (s.coach.country?link('calls','Вызовы'):'')+link('press','Пресса')+link('news','Новости')+action('tab','Обзор мира','world')+'</div></section></div></div>'+
            (s.week===52?overview():'');
    }
    function screen(s,overview){
        if(!B.enabled(s))return (s.week<52?'<div class="cb-intro">'+icon('briefcase',22)+'<b>Кабинет тренера</b>'+link('teams','Выбрать команду','w-primary')+'</div>':'')+overview();
        const n=[s.coach.club,s.coach.country].includes(role)&&role?role:s.coach.club||s.coach.country;
        const rows=B.messages(s);
        if(section==='world'||s.week===52&&section==='home')return '<div class="cb-tools">'+(section==='world'?action('tab','← Кабинет','home'):bar(s,rows))+'</div>'+overview();
        return '<section class="cb">'+identity(s,section==='campus'?s.coach.club:n)+bar(s,rows)+
            (section==='agenda'?calendar(s):section==='mail'?inbox(rows):section==='campus'?campus(s):home(s,n,rows,overview))+'</section>';
    }
    async function handle(el){
        const {cab:act,val:v}=el.dataset;
        const y=$('world-dialog').scrollTop;
        if(act==='round'){go(v);return;}
        if(act==='role')role=v;
        if(act==='tab'){
            section=v;letter='';filter='all';limit=15;
            if(v==='agenda'){day=null;scope='';}
            if(v==='campus')facility=L.get(current())?.project?.key||'stands';
        }
        if(act==='day')day=Math.min(363,Math.max(0,+v));
        if(act==='scope')scope=v;
        if(act==='facility'){facility=v;section='campus';}
        if(act==='filter'){filter=v;letter='';limit=15;}
        if(act==='more')limit+=15;
        if(act==='close')letter='';
        if(act==='letter'){section='mail';letter=v;}
        if(['letter','seen','star','all'].includes(act)){
            if(act==='all')letter='';
            await updateTeam(s=>B.mark(s,act==='letter'?'read':act,v));
            if(act==='letter')$('world-dialog').querySelector('.cb-open')?.scrollIntoView({block:'nearest'});
            return;
        }
        render();
        if(['more','day','scope','filter'].includes(act))$('world-dialog').scrollTop=y;
        if(act==='day'&&el.closest('.cb-days'))$('world-dialog').querySelector('.cb-on-date .cb-head')?.scrollIntoView({block:'nearest'});
        if(act==='facility')$('world-dialog').querySelector('.cb-campus h3')?.scrollIntoView({block:'nearest'});
    }
    return {screen,handle,reset};
}

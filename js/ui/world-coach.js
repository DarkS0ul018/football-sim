// Экраны штаба меняют только копию мира через общую транзакцию WorldCentre.
function WorldOffice({current,team,button,option,pos,navigate,updateTeam}){
    const C=WorldCoach,P=WorldPlayers,esc=v=>escapeHtml(v);
    const sections={teams:'Команды',jobs:'Карьера',training:'Тренировки',locker:'Раздевалка',market:'Трансферы',scouts:'Скауты',loans:'Аренды',academy:'Академия',finance:'Финансы',calls:'Вызовы',press:'Пресса',journal:'Журнал'};
    let page='teams',message='',search={},offset=0,rows=[],pendingDeal=null,draft=null;
    const roles={club:'Клуб',country:'Сборная'};
    const nav=(id,text,cls='')=>'<button type="button" class="'+cls+'" data-desk="'+id+'">'+esc(text)+'</button>';
    const D=WorldDevelopment;
    const staff=WorldTraining({current,option,pos,nav,updateTeam,notice:text=>{message=text;}});
    const life=WorldClubDesk({current,nav,pos,updateTeam,navigate,notice:text=>{message=text;}});
    const action=(id,label,cls='')=>'<button type="button" data-office="'+id+'" class="'+cls+'">'+esc(label)+'</button>';
    const field=(id,label,value,min,max,step=1)=>'<label>'+label+'<input type="number" id="wo-'+id+'" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
    const num=id=>Number($('wo-'+id)?.value||0);
    const money=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:1});
    const head=(s)=>'<div class="wo-menu">'+Object.entries(sections).map(([k,v])=>nav(k,v+(k==='jobs'&&s.staff.offers.length?' · '+s.staff.offers.length:''),page===k?'on':'')).join('')+'</div>'+
        (message?'<p role="status" class="wo-notice">'+esc(message)+'</p>':'');
    const history=(s,limit=Infinity)=>(s.staff?.history||[]).slice(0,limit).map(t=>'<div class="wo-log"><small>Неделя '+t.week+'</small><div><b>'+esc(t.name)+'</b><p>'+esc(t.text)+'</p></div></div>').join('');
    function announcements(s){
        const a=s.staff,call=C.pending(s),warning=Object.values(a.jobs).some(j=>j.warnings);
        const item=a.history.find(e=>e.week>=s.week&&/Увольнение|не продлён/.test(e.text));
        const unhappy=s.coach.club?s.rosters[s.coach.club].filter(p=>{
            const a=s.development.people[p.id];
            return a?.mood<50&&!a.promise;
        }).length:0;
        const reports=D.scouting(s).filter(q=>q.report&&q.due===s.week).length;
        return (reports?'<div class="wo-banner"><span>Новые отчёты скаутов · '+reports+'</span>'+nav('scouts','Посмотреть')+'</div>':'')+
            (unhappy?'<div class="wo-banner"><span>Недовольны игровым временем · '+unhappy+'</span>'+nav('locker','Раздевалка')+'</div>':'')+
            (call?'<div class="wo-banner"><span><b>'+esc(s.coach.country)+' · нужна заявка</b><small>Выберите состав до первой игры окна.</small></span>'+nav('calls','Вызвать игроков','w-primary')+'</div>':'')+
            (item||warning||a.offers.length?'<div class="wo-banner"><span><b>'+(item?esc(item.name)+' · '+esc(item.text):warning?'Предупреждение руководства':'Предложения о работе · '+a.offers.length)+'</b>'+
            '<small>'+a.offers.map(o=>esc(o.name)+' · осталось '+(o.expires-C.when(s)+1)+' нед.').join(' / ')+'</small></span>'+nav('jobs','Карьера')+'</div>':'');
    }
    function objectives(g){
        const stage={4:'полуфинал',8:'четвертьфинал',16:'1/8 финала',24:'стыковой раунд'};
        return (g.id?FootballWorld.title(g.id)+' · не ниже '+g.rank+'-го места':'Набрать '+money(g.target)+' очка за матч в среднем')+
            (g.cup?'<br>'+FootballWorld.title(g.cup)+' · '+stage[g.cupTarget]:'');
    }
    function compact(s){
        const a=s.staff;
        if(!a.career)return '';
        return '<div class="wo-banner"><span><b>Карьера · репутация '+a.reputation+'/100</b><small>'+
            (Object.values(a.jobs).map(j=>esc(j.name)+' · доверие '+j.trust+'%').join(' / ')||'Свободный тренер')+'</small></span>'+nav('jobs','Контракты')+'</div>';
    }
    function jobs(s){
        const a=s.staff;
        if(!a.career)return '<section class="w-office"><h3>Тренерская карьера</h3><p>Выберите клуб и сборную в разделе «Команды» и включите карьеру. Можно начать без работы и дождаться предложения. Свободный режим оставляет за вами право менять команды в любое время.</p>'+nav('teams','Выбрать команды')+'</section>';
        const cards=Object.keys(roles).map(role=>{
            const j=a.jobs[role];
            if(!j)return '<article><small>'+roles[role]+'</small><b>Без контракта</b><p>Кандидатуры рассматриваются по ходу сезона.</p></article>';
            const g=j.goals,extension=C.renewal(s,role);
            const rank=g.id?s.tables[g.id].findIndex(x=>x.name===j.name)+1:0;
            const goal=rank?(s.tables[g.id][rank-1].p?rank+'-е место':'Лига ещё не стартовала'):(j.games?money(j.points/j.games)+' очка за матч':'Впереди первый матч');
            return '<article><small>'+roles[role]+' · до лета '+j.until+'</small><h3>'+team(j.name)+'</h3>'+
                '<p>'+j.pay+' тыс. € в неделю</p><b>Доверие '+j.trust+'%</b><meter min="0" max="100" low="40" high="65" optimum="90" value="'+j.trust+'"></meter>'+
                '<p>'+j.wins+' В　'+j.draws+' Н　'+j.losses+' П　'+j.form.join(' ')+'</p><b>Задачи</b><p>'+objectives(g)+'</p>'+
                '<b>Сейчас</b><p>'+goal+(j.cupBest?' · '+(j.cupBest===1?'кубок выигран':'топ-'+j.cupBest+' в кубке'):'')+'</p>'+
                (j.feedback?'<p>'+esc(j.feedback)+'</p>':'')+
                (j.warnings?'<p class="wo-notice">Под угрозой увольнения. На следующей проверке доверие должно быть не ниже 30%.</p>':'')+
                (extension?'<p>Новые условия · до лета '+extension.until+' · '+extension.pay+' тыс. €/нед.</p>'+
                    action('prolong-'+role,'Продлить контракт','w-primary'):j.until<=s.year+1?'<p>Договор истекает летом. С 35-й недели для продления нужно доверие от 52%.</p>':'')+
                action('resign-'+role,'Подать в отставку')+'</article>';
        }).join('');
        const offers=a.offers.map(o=>{
            const remaining=o.expires-C.when(s)+1;
            return '<article><small>'+roles[o.role]+' · осталось '+remaining+' нед.</small><h3>'+team(o.name)+'</h3>'+
                '<p>'+objectives(C.expectations(s,o.role,o.name))+'</p><b>'+o.pay+' тыс. € в неделю · сезонов '+o.term+'</b>'+
                '<p>'+esc(o.feedback||'Условия руководства')+'</p><div class="w-actions">'+action('accept-'+o.role,'Принять','w-primary')+
                action('decline-'+o.role,'Отказаться')+'</div>'+(o.agreed||o.round?'':'<details><summary>Обсудить контракт</summary><div class="w-actions">'+
                field(o.role+'pay','Тыс. € в неделю',o.pay,1,500)+field(o.role+'term','Сезонов',o.term,1,4)+action('counter-'+o.role,'Предложить')+'</div></details>')+'</article>';
        }).join('');
        return '<div class="w-hero"><small>РЕПУТАЦИЯ ТРЕНЕРА</small><h2>'+a.reputation+' / 100</h2><p>Доход за сезон · '+money(a.annual)+' тыс. €　За карьеру · '+money(a.income)+' тыс. €</p><p>Результаты против сильных соперников повышают доверие. После предупреждения руководство может расторгнуть контракт.</p></div>'+
            '<h3>Предложения о работе</h3><div class="wo-grid">'+(offers||'<p>Новых предложений пока нет.</p>')+'</div><h3>Действующие контракты</h3><div class="wo-grid">'+cards+'</div>'+
            '<h3>Последние события</h3>'+history(s,5)+'<div class="w-actions">'+nav('journal','Весь журнал')+action('free','Вернуться к свободному выбору')+'</div>';
    }
    function options(id,title,items,selected){
        return '<label>'+title+'<select data-filter="'+id+'">'+Object.entries(items).map(([k,v])=>option(k,v,selected)).join('')+'</select></label>';
    }
    const positionNames={'':'Все линии',GK:'Вратари',DEF:'Защитники',MID:'Полузащитники',FWD:'Нападающие'};
    const filterNumber=(id,title,max)=>'<label>'+title+'<input type="number" data-filter="'+id+'" min="0" max="'+max+'" value="'+esc(String(search[id]||''))+'" placeholder="Любой"></label>';
    function filters(market){
        return '<div class="wo-filters">'+
            '<label class="wo-wide">Поиск по игроку или клубу<input type="search" data-filter="query" placeholder="Имя или клуб" value="'+esc(search.query||'')+'"></label>'+
            options('pos','Позиция',positionNames,search.pos)+options('sort','Сортировка',{rating:'Рейтинг',form:'Оценка',min:'Минуты',age:'Молодые',...(market?{fitClub:'По политике клуба',price:'Дешевле',wage:'Зарплата'}:{fitness:'Готовность'})},search.sort)+
            (market?filterNumber('maxAge','Возраст до',55)+filterNumber('minRating','Рейтинг от',99)+filterNumber('fee','До, млн €',1000)+
                options('status','Условия',{'':'Все игроки',ready:'В бюджете',loan:'Доступны в аренду',last:'Контракт истекает',star:'Избранные'},search.status):
                options('status','Выбор',{'':'Все игроки',selected:'Вызваны',reserve:'В резерве',fit:'Без травм'},search.status))+'</div>';
    }
    function searchList(){
        const s=current(),market=page==='market';
        const q=(search.query||'').trim().toLowerCase();
        const field=search.sort||'rating';
        const policy=market&&field==='fitClub'?WorldMarket.plan(s,s.coach.club):null;
        const value=x=>policy?WorldMarket.score(x.p,x.price,policy,policy.needs.find(t=>t.position===x.p.position)):field==='age'?x.p.age||100:field==='rating'?x.p.rating:x[field]||0;
        const sign=['price','age','wage'].includes(field)?1:-1;
        const list=rows.filter(x=>{
            const p=x.p;
            if(q&&!(p.name+' '+(x.n||x.club||'')).toLowerCase().includes(q)||search.pos&&p.position!==search.pos)return false;
            if(market){
                if(policy&&(!Number.isFinite(value(x))||!P.canMove(s,x.n,s.coach.club,p)))return false;
                if(search.maxAge&&(!p.age||p.age>+search.maxAge)||search.minRating&&p.rating<+search.minRating||search.fee&&x.price>+search.fee)return false;
                if(search.status==='loan'&&(!x.ready||!D.loanTerms(s,x.n,s.coach.club,p)))return false;
                if(search.status==='star'&&!x.star||search.status==='last'&&p.until>s.year+1||
                    search.status==='ready'&&(!x.ready||x.price>s.money[s.coach.club]))return false;
            }else if(search.status==='selected'&&!draft.ids.includes(p.id)||search.status==='reserve'&&draft.ids.includes(p.id)||search.status==='fit'&&x.days)return false;
            return true;
        }).sort((a,b)=>sign*(value(a)-value(b))||b.p.rating-a.p.rating);
        const max=16;
        if(offset>=list.length)offset=0;
        const buttons='<div class="wo-pager">'+(offset?action('prev','←'):'')+'<span>'+(list.length?(offset+1)+'–'+Math.min(offset+max,list.length)+' из '+list.length:'Ничего не найдено')+'</span>'+(offset+max<list.length?action('next','→'):'')+'</div>';
        return buttons+list.slice(offset,offset+max).map(x=>{
            const {p}=x;
            const id=esc(p.id);
            const pre=market&&WorldBoard.preOffer(s,x.n,p);
            const picked=!market&&draft.ids.includes(p.id);
            const badge='<span class="wo-rating">'+p.rating+'<small>'+pos[p.position]+'</small></span>';
            const info='<span class="wo-player"><b>'+esc(p.name)+(p.lastChange?' · '+(p.lastChange>0?'+':'')+p.lastChange:'')+'</b><small>'+esc(x.n||x.club||'Без клубной карточки')+' · '+(p.age||'—')+' лет'+
                (p.detail&&PLAYER_POSITIONS[p.detail]?' · '+PLAYER_POSITIONS[p.detail][1]:'')+'</small><small>'+
                (x.days?'Травма · '+x.days+' дн.':x.suspended?'Дисквалификация · '+x.suspended:'Готовность '+x.fitness+'%')+
                ' · '+(x.min||0)+' мин'+(x.form?' · оценка '+x.form:'')+'</small>'+
                (market?'<small>'+money(x.price)+' млн € · '+x.wage+' тыс. €/нед. · до '+p.until+'</small>':'')+'</span>';
            return '<div class="wo-player-row'+(picked?' picked':'')+'">'+badge+info+(market?
                '<button data-star="'+id+'" aria-label="Избранное" aria-pressed="'+x.star+'">'+(x.star?'★':'☆')+'</button>'+
                '<div class="wd-buttons">'+staff.scoutButton(s,p.id)+staff.loanButton(D.loanTerms(s,x.n,s.coach.club,p),'Аренда')+
                (pre?'<button data-office="precontract" data-player="'+id+'" data-from="'+esc(x.n)+'">Предконтракт</button>':'')+
                (P.windowOpen(s)&&x.ready?'<button data-buy="'+id+'" data-from="'+esc(x.n)+'">Переговоры</button>':'<small>'+(x.ready?'Вне окна':'Недоступен')+'</small>')+'</div>':
                '<button data-pick="'+id+'" aria-pressed="'+picked+'" '+(draft.locked||x.days&&!picked?'disabled':'')+'>'+(picked?'Убрать':'Вызвать')+'</button>')+'</div>';
        }).join('');
    }
    function selection(){
        const {size,min}=C.rules(rows),ids=draft.ids;
        const missing=C.issues(rows,ids);
        const counts=Object.entries(min).map(([k,v])=>pos[k]+' '+rows.filter(x=>x.p.position===k&&ids.includes(x.p.id)).length+'/'+v).join(' · ');
        return '<div><b>'+ids.length+' из '+size+' · '+(draft.locked?'Заявка закрыта':draft.saved?'Заявка подана':'Выбор игроков')+'</b>'+
            '<small>Выбрано / минимум　'+counts+'</small>'+(missing&&!draft.locked?'<small>'+esc(missing)+'</small>':'')+'</div>'+
            (draft.locked?'':'<div class="w-actions">'+action('auto','Автовыбор')+action('clear','Очистить')+
                '<button class="w-primary" data-office="submit" '+(missing?'disabled':'')+'>Подать заявку</button></div>');
    }
    function calls(s){
        const n=s.coach.country,r=C.nextCamp(s);
        if(!n)return '<p>Для вызова футболистов возглавьте сборную.</p>'+nav('teams','Мои команды');
        if(!r)return '<p>В этом сезоне международные окна завершены.</p>';
        const key=C.campKey(n,r.week);
        const item=s.calls[key];
        rows=C.candidates(s,n,r);
        if(!draft||draft.key!==key||draft.year!==s.year){
            draft={key,year:s.year,r,locked:item?.locked,ids:item?item.players.map(p=>p.id):C.suggested(rows),saved:!!item};
        }
        const rivals=s.rounds.filter(q=>q.week===r.week).flatMap(q=>q.fixtures.filter(m=>m.a===n||m.b===n).map(m=>m.a===n?m.b:m.a));
        return '<h3>'+team(n)+'</h3><p>Неделя '+r.week+' · '+esc(rivals.join(' / ')||r.stage)+
            (r.week>=45?' · Заявка действует до конца финального турнира.':' · Одна заявка на всё окно.')+
            ' После первого матча список фиксируется. Доступны игроки заявки и клубные кандидаты с известным гражданством.</p>'+
            '<section id="wo-selection" class="wo-selection">'+selection()+'</section>'+filters(false)+'<div id="wo-results">'+searchList()+'</div>';
    }
    function negotiations(s){
        const {type,id,other}=pendingDeal;
        const t=C.terms(s,type,id,other);
        if(!t)return '<p>Сделка недоступна.</p>'+action('cancel','Назад');
        const {p,fee,years,want,previous}=t;
        const sale=type==='sell',renew=type==='renew';
        const agent=t.agent;
        const agentPanel=sale?'':'<section class="wd-agent"><b>Переговоры с агентом</b><p>Запрос · '+D.roles[agent.role]+' ('+Math.round(D.share[agent.role]*100)+'% минут) · комиссия '+agent.bonus+' млн €. Снижение роли может потребовать повышения зарплаты.</p>'+
            '<div class="w-actions"><label>Роль в команде<select id="wo-role">'+Object.entries(D.roles).map(([k,v])=>option(k,v+' · '+Math.round(D.share[k]*100)+'%',previous?.role||agent.role)).join('')+'</select></label>'+
            field('bonus','Агенту, млн €',previous?.bonus??agent.bonus,0,100,.1)+'</div></section>';
        const title=renew?'Продление контракта':sale?'Продажа · '+t.to:'Покупка · '+t.from;
        return '<section class="w-office"><h3>'+esc(title)+'</h3><h3>'+esc(p.name)+' · '+p.rating+'</h3>'+
            '<p>'+pos[p.position]+' · '+(p.age||'—')+' лет · действующий контракт до лета '+p.until+'</p>'+
            '<p>'+(sale?'Покупатель предлагает ':'Запрашивают ')+money(fee)+' млн €'+(sale?'':' · зарплата '+want+' тыс. € в неделю · срок '+years+' г.')+'</p>'+
            (t.competing.length?'<p class="wc-owner">Другие предложения · '+t.competing.map(b=>esc(b.to)+' · '+money(b.fee)+' млн €').join(' / ')+'</p>':'')+
            (!sale?'<p>Бюджет '+money(s.money[s.coach.club])+' млн € · доступно на зарплату '+t.room+' тыс. €/нед.</p>':'')+
            (previous?.blocked>C.when(s)?'<p>Вернитесь к переговорам через неделю.</p>':'<div class="w-actions">'+
                field('fee',renew?'Бонус, млн €':'Цена, млн €',previous?.fee||fee,.1,1000,.1)+
                (sale?'':field('wage','Тыс. € в неделю',previous?.salary||want,1,5000)+field('term',renew?'Продление, лет':'Срок в годах',previous?.years||years,1,5))+
                '</div>'+agentPanel+'<p id="wo-cost" role="status"></p><p>Если условия устроят обе стороны, договор будет подписан сразу. Комиссия списывается из бюджета клуба.</p>'+action('submit-deal','Предложить условия','w-primary'))+
            ' '+action('cancel','Отмена')+'</section>';
    }
    function contractList(s,n){
        const ending=s.rosters[n].filter(p=>p.until<=s.year+2&&!D.active(s,p.id)).sort((a,b)=>a.until-b.until||b.rating-a.rating);
        if(!ending.length)return '';
        const urgent=ending.filter(p=>p.until<=s.year+1).length;
        return '<details class="w-ticket" id="wo-expiry"'+(s.week===52&&urgent?' open':'')+'><summary>Контракты · этим летом '+urgent+' · через год '+(ending.length-urgent)+'</summary>'+
            '<p>По истечении контракта игрок может уйти без компенсации. Арендованные игроки вернутся в свои клубы.</p>'+
            ending.map(p=>'<div class="w-finish-row"><div><b>'+esc(p.name)+'</b><small>'+pos[p.position]+' · '+p.rating+' · до лета '+p.until+'</small></div>'+
                (C.terms(s,'renew',p.id)?'<button data-extend="'+esc(p.id)+'">Продлить</button>':'<small>В новом сезоне</small>')+'</div>').join('')+'</details>';
    }
    function dealPreview(){
        const box=$('wo-cost');
        if(!box||!pendingDeal)return;
        const s=current(),{type,id,other}=pendingDeal;
        const t=C.terms(s,type,id,other);
        if(!t)return;
        const fee=num('fee'),agent=num('bonus'),salary=num('wage');
        const costs=type==='sell'?-fee:fee+agent;
        const budget=s.money[s.coach.club]-costs;
        const room=t.room-salary;
        box.textContent='После сделки · '+money(budget)+' млн €'+(type==='sell'?'':' · запас на зарплаты '+money(room)+' тыс. €/нед.');
        if(budget<-.001||type!=='sell'&&room<0)box.textContent+=' · Превышение бюджета';
    }
    function director(s,n){
        const {key,needs,budget,profile}=WorldMarket.plan(s,n);
        const first=needs[0],actions=Object.entries(WorldMarket.profiles).map(([id,t])=>
            '<button data-office="policy" data-mode="'+id+'" class="'+(id===key?'on':'')+'" aria-pressed="'+(id===key)+'">'+t.name+'</button>').join('');
        const moves=s.market.filter(t=>t.policy).slice(-12).reverse().map(t=>
            '<div class="w-finish-row"><span><b>'+esc(t.name)+'</b><small>'+esc(t.from)+' → '+esc(t.to)+'</small></span>'+
            '<span>'+money(t.fee)+' млн €<small>'+esc(t.reason)+(t.bidders>1?' · заявок '+t.bidders:'')+' · '+esc(WorldMarket.profiles[t.policy]?.name||'')+'</small></span></div>').join('');
        return '<section class="w-block"><h3>Трансферная политика</h3><div class="w-actions">'+actions+'</div>'+
            '<p>'+profile.text+'. Ориентир на одну покупку · до '+money(budget)+' млн €.</p>'+
            '<div class="w-actions"><button data-office="recommend" class="w-primary">Подобрать · '+WorldMarket.roles[first.position]+'</button>'+
            (search.sort==='fitClub'?'<button data-office="clearPlan">Все кандидаты</button>':'')+'</div>'+
            '<details class="w-ticket"><summary>Глубина состава</summary>'+
            needs.map(t=>'<div class="w-rank">'+WorldMarket.roles[t.position]+'<b>'+t.count+' из '+t.target+'</b></div>').join('')+
            '<small>Цель зависит от текущей схемы и числа необходимых запасных. Переговоры и окончательное решение остаются за вами.</small></details>'+
            (moves?'<details class="w-ticket"><summary>Последние сделки клубов</summary>'+moves+'</details>':'')+'</section>';
    }
    function market(s){
        const n=s.coach.club;
        if(!n)return '<p>Для работы на трансферном рынке возглавьте клуб.</p>'+nav('teams','Мои команды');
        if(pendingDeal)return negotiations(s);
        const {spent,limit,reserve}=C.payroll(s,n);
        const bids=P.windowOpen(s)?s.rosters[n].map(p=>({p,to:P.offer(s,p)})).filter(b=>b.to):[];
        rows=C.scout(s);
        return '<div class="w-hero"><small>'+esc(n)+' · '+(P.windowOpen(s)?'Окно открыто':'Окно закрыто')+'</small><h2>'+money(s.money[n])+' млн €</h2>'+
            '<p>Зарплаты '+money(spent)+(reserve?' + резерв '+money(reserve):'')+' из '+money(limit)+' тыс. €/нед. · избранных '+s.staff.watch.length+'</p></div>'+
            '<p>'+(P.windowOpen(s)?'Окно закрывается после '+(s.week<6?6:28)+'-й недели.':
                s.week<23?'Следующее окно откроется на 24-й неделе.':'Следующее окно откроется летом.')+'</p>'+
            '<details class="wc-owner"><summary>Предконтракты · '+(s.precontracts||[]).filter(c=>c.to===n).length+'</summary>'+
            '<p>С 27-й недели можно договориться с игроками, чей контракт закончится летом. Выберите фильтр по истекающим контрактам. Комиссия списывается сразу, место и зарплата резервируются до перехода.</p>'+
            (s.precontracts||[]).filter(c=>c.to===n).map(c=>'<p>'+esc(c.name)+' · '+esc(c.from)+' → '+c.year+' · '+c.salary+' тыс. €/нед.</p>').join('')+'</details>'+
            director(s,n)+contractList(s,n)+
            (bids.length?'<details><summary>Предложения по моим игрокам · '+bids.length+'</summary>'+
                bids.map(({p,to})=>'<div class="w-person"><span>'+esc(p.name)+'<small>'+esc(to)+'</small></span><button data-sell="'+
                    esc(p.id)+'" data-from="'+esc(to)+'">Обсудить · '+money(P.price(p,s.year))+' млн</button></div>').join('')+'</details>':'')+
            filters(true)+'<div id="wo-results">'+searchList()+'</div>';
    }
    function journal(s){
        const historyList=s.market.slice().reverse().sort((a,b)=>Number([b.from,b.to].includes(s.coach.club))-Number([a.from,a.to].includes(s.coach.club)));
        return nav('news','Лента новостей')+'<h3>События сезона</h3>'+(history(s)||'<p>Здесь появятся предложения, оценки руководства и заключённые сделки.</p>')+
            '<h3>Сборы</h3>'+Object.values(s.calls).map(c=>'<details><summary>'+esc(c.name)+' · неделя '+c.week+' · '+c.players.length+
            (c.auto?' · помощник':'')+'</summary><p>'+esc(c.players.map(p=>p.name).join(' · '))+'</p></details>').join('')+
            '<h3>Все переходы · '+historyList.length+'</h3><p>Новички академий · '+s.news.youth+'　 Завершили карьеру · '+s.news.retired+'</p>'+
            historyList.map(t=>'<p><b>'+esc(t.name)+'</b> · '+(t.loan?'Аренда · ':'')+esc(t.from)+' → '+esc(t.to)+' · '+(t.fee?money(t.fee)+' млн €':'свободный агент')+'</p>').join('');
    }
    function render(s,teams){
        return head(s)+(Object.hasOwn(life.pages,page)?life.render(s,page):Object.hasOwn(staff.screens,page)?staff.render(s,page):page==='teams'?teams():page==='jobs'?jobs(s):page==='market'?market(s):page==='calls'?calls(s):journal(s));
    }
    function reset(){
        life.reset();page='teams';message='';search={};offset=0;rows=[];pendingDeal=null;draft=null;
    }
    function show(section){
        reset();page=section;navigate();
    }
    function refresh(){
        if($('wo-results'))$('wo-results').innerHTML=searchList();
        if($('wo-selection'))$('wo-selection').innerHTML=selection();
    }
    function filter(el){
        if(!el.dataset.filter)return false;
        search[el.dataset.filter]=el.value;offset=0;refresh();return true;
    }
    async function handle(el){
        const {desk,office:act,buy,sell,extend,from,pick,star}=el.dataset;
        const s=current();
        if(act==='precontract'){
            const id=el.dataset.player;
            const t=WorldBoard.preOffer(s,from,s.rosters[from]?.find(p=>p.id===id));
            if(!t)return;
            const details=t.name+' · переход летом '+t.year+' без трансферной выплаты. Срок договора · '+t.years+' г. Зарплата · '+t.salary+' тыс. €/нед. Комиссия · '+t.bonus+' млн €.'+
                (t.offers.length?' Также заинтересованы '+t.offers.map(b=>b.to).join(', ')+'.':'');
            if(!t.ok){await askConfirm(details+' Условия по зарплате, бюджету или уровню клуба не подходят.',{ok:'Понятно'});return;}
            if(await askConfirm(details,{ok:'Подписать'}))return updateTeam(copy=>WorldBoard.agree(copy,from,id));
            return;
        }
        if(act==='policy'&&s.coach.club&&Object.hasOwn(WorldMarket.profiles,el.dataset.mode)){
            offset=0;
            return updateTeam(copy=>{(copy.policies??={})[copy.coach.club]=el.dataset.mode;});
        }
        if(act==='recommend'||act==='clearPlan'){
            const first=WorldMarket.plan(s,s.coach.club).needs[0];
            search=act==='recommend'?{pos:first.position,sort:'fitClub'}:{};
            offset=0;return navigate();
        }
        if(el.dataset.life)return life.handle(el);
        if(el.dataset.dev)return staff.handle(el);
        if(desk==='borrow'){reset();page='market';search.status='loan';navigate();return;}
        if(desk){show(desk);return;}
        if(buy||sell||extend){
            pendingDeal={id:buy||sell||extend,type:buy?'buy':sell?'sell':'renew',other:from};
            message='';page='market';navigate();return;
        }
        if(star){
            return updateTeam(copy=>{
                const watch=copy.staff.watch;
                if(watch.includes(star))watch.splice(watch.indexOf(star),1);else watch.push(star);
            });
        }
        if(pick){
            if(draft.locked)return;
            if(draft.ids.includes(pick))draft.ids=draft.ids.filter(id=>id!==pick);
            else draft.ids.push(pick);
            draft.saved=false;refresh();return;
        }
        if(act==='prev'||act==='next'){offset+=act==='prev'?-16:16;refresh();$('wo-results').scrollIntoView({block:'start'});return;}
        if(act==='clear'||act==='auto'){
            draft.ids=act==='auto'?C.suggested(rows):[];draft.saved=false;refresh();return;
        }
        if(act==='submit'){
            await updateTeam(copy=>C.call(copy,s.coach.country,draft.r,draft.ids));
            draft=null;message='Заявка сборной сохранена.';navigate();return;
        }
        if(act==='cancel'){pendingDeal=null;message='';navigate();return;}
        if(act==='submit-deal'){
            const {type,id,other}=pendingDeal;
            const fee=num('fee'),salary=num('wage'),years=num('term');
            await updateTeam(copy=>{
                message=C.negotiate(copy,type,id,other,fee,salary,years,$('wo-role')?.value,num('bonus'));
                if(message.startsWith('✓'))pendingDeal=null;
            });
            $('world-dialog').scrollTop=0;return;
        }
        if(act==='free'){
            if(!await askConfirm('Перейти к свободному выбору? Задачи и контракты тренера будут сняты.'))return;
            await updateTeam(copy=>C.appoint(copy,copy.coach.club,copy.coach.country,false));
            show('teams');return;
        }
        const [actionName,role]=act.split('-');
        if(actionName==='prolong'){
            if(!await askConfirm('Принять новые условия договора с командой «'+s.coach[role]+'»?'))return;
            await updateTeam(copy=>C.prolong(copy,role));
        }else if(actionName==='resign'){
            if(!await askConfirm('Покинуть команду «'+s.coach[role]+'»?'))return;
            await updateTeam(copy=>{C.leave(copy,role,'Отставка');C.invite(copy,role);});
        }else{
            if(actionName==='accept'&&s.coach[role]&&!await askConfirm('Завершить работу в «'+s.coach[role]+'» и принять новое предложение?'))return;
            const pay=num(role+'pay'),term=num(role+'term');
            if(actionName==='counter'&&(!Number.isInteger(pay)||pay<1||pay>500||!Number.isInteger(term)||term<1||term>4)){
                message='Укажите 1–4 сезона и зарплату от 1 до 500 тыс. € в неделю.';navigate();return;
            }
            await updateTeam(copy=>{C.respond(copy,role,actionName,pay,term);C.makeFriendly(copy);});
        }
        show('jobs');
    }
    return {life,render,reset,show,filter,dealPreview,handle,compact,history,announcements};
}

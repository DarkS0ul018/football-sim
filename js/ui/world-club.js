// Клубные экраны и лента работают с той же копией сезона, что и штаб.
function WorldClubDesk({current,nav,pos,updateTeam,navigate,notice}){
    const L=WorldClub,P=WorldPlayers,esc=t=>escapeHtml(String(t));
    const cash=value=>value.toLocaleString('ru-RU',{maximumFractionDigits:3})+' млн €';
    const categories={all:'Все',game:'Матчи',market:'Сделки',rumour:'Слухи',press:'Пресса',club:'Клуб'};
    let channel='all',count=15;
    const action=(act,id,title,attr='')=>'<button data-life="'+act+'" data-key="'+esc(id)+'" '+attr+'>'+esc(title)+'</button>';
    const metric=(title,x)=>'<div><small>'+esc(title)+'</small><b>'+esc(x)+'</b></div>';
    function hero(n,title,info){
        return '<div class="w-hero wc-hero"><small>'+esc(n)+'</small><h2>'+esc(title)+'</h2><p>'+esc(info)+'</p></div>';
    }
    function academy(s,n,b){
        const picks=b.kids.slice().sort((x,y)=>y.age-x.age||y.rating-x.rating);
        const home=s.rosters[n].filter(p=>p.graduate===n);
        return hero(n+'　 /　 Академия','Группа до 19 лет','Первый контракт доступен с 16 лет. Игроки, которым исполнится 19, покинут группу летом. Выберите одного воспитанника для дополнительных занятий.')+
            '<div class="wd-stats">'+metric('В группе',picks.length)+metric('В основе',home.length)+metric('Выпуск летом',picks.filter(p=>p.age===18).length)+'</div>'+
            (home.length?'<details><summary>Воспитанники в составе</summary><p>'+home.map(p=>esc(p.name)+' · № '+p.number).join(' / ')+'</p></details>':'')+
            '<div class="wd-cards">'+(picks.map(k=>{
                const t=L.terms(s,k),chosen=b.focus===k.id;
                return '<article class="'+(chosen?'wc-picked':'')+'"><div class="wd-head"><span class="wo-rating">'+k.rating+'<small>'+pos[k.position]+'</small></span><div><b>'+esc(k.name)+'</b><small>'+k.age+' лет · рост +'+k.gain+'</small></div></div>'+
                    '<p>Потенциал · до '+k.ceiling+'</p><progress value="'+k.progress+'" max="100" aria-label="Развитие"></progress>'+
                    '<small>Прогресс '+k.progress+' / 100</small><div class="w-actions">'+(s.week<46?action('focus',k.id,chosen?'Снять приоритет':'Дать приоритет','aria-pressed="'+chosen+'"'):'')+
                    (t.why?'<small>'+esc(t.why)+'</small>':action('signup',k.id,'Первый контракт','class="w-primary"'))+'</div></article>';
            }).join('')||'<p>Новый набор состоится летом.</p>')+'</div>';
    }
    function finance(s,n,b){
        let incoming=0,costs=0;
        const totals=new Map();
        for(const t of b.ledger){
            if(t.value>0)incoming+=t.value;else costs-=t.value;
            totals.set(t.category,(totals.get(t.category)||0)+t.value);
        }
        const total=b.opening+(incoming-costs)/1000;
        const cap=WorldCoach.payroll(s,n),board=WorldBoard.model(n);
        return hero(n+'　 /　 Финансы','Доступно '+cash(s.money[n]),'На момент открытия счёта '+cash(b.opening)+'. Денежный остаток '+cash(total)+'. Для сделок сумма округляется вниз до 0,1 млн €.')+
            '<section class="wc-owner"><small>Модель владения в игре</small><h3>'+board.label+'</h3><p>'+board.aim+'</p><p>Финансирование · '+Math.round(board.investment*100)+'% базового бюджета. Доход от билетов зависит от вместимости арены и уровня трибун.</p></section>'+
            '<div class="wd-stats wc-totals">'+metric('Доходы',cash(incoming/1000))+metric('Расходы',cash(costs/1000))+metric('Итог периода',cash((incoming-costs)/1000))+'</div>'+
            '<details><summary>Бюджет и операции · '+b.ledger.length+'</summary><p>Спонсоры и ТВ · '+cash(b.weekly/1000)+' в неделю. Игроки · '+cap.spent+' из '+cap.limit+' тыс. €/нед.</p>'+
            [...totals].map(([label,v])=>'<div class="wc-row"><b>'+esc(label)+'</b><span>'+cash(v/1000)+'</span></div>').join('')+
            '<h3>Все операции</h3>'+b.ledger.slice().reverse().map(t=>'<div class="wc-row"><span>'+esc(t.category)+'<small>Неделя '+t.week+' · '+esc(t.text)+'</small></span><b>'+cash(t.value/1000)+'</b></div>').join('')+'</details>'+
            '<h3>Инфраструктура</h3><p>Одновременно ведётся одна стройка. Расходы на содержание растут на 5 тыс. € в неделю за каждый уровень.</p><div class="wd-cards">'+Object.entries(L.facilities).map(([key,f])=>{
                const q=L.quote(s,key,n),level=b.levels[key],building=b.project?.key===key;
                return '<article class="'+(building?'wc-picked':'')+'"><b>'+f.name+'</b><small>Уровень '+level+' из 3</small><progress value="'+level+'" max="3" aria-label="Уровень"></progress><p>'+f.effect+'</p>'+
                    (building?'<b>До открытия · '+b.project.weeks+' нед.</b>':level===3?'<b>Готово</b>':
                    '<small>'+cash(q.cost)+' · '+q.weeks+' нед.</small>'+action('build',key,b.project?'Идёт стройка':s.money[n]<q.cost?'Мало средств':'Улучшить',b.project||s.money[n]<q.cost||s.week===52?'disabled':''))+'</article>';
            }).join('')+'</div>';
    }
    function rival(n){
        const c=L.coach(n);
        return '<small>Тренер · '+esc(n)+' · '+c.name+'</small><p>'+c.description+'</p>';
    }
    function press(s){
        const items=L.interviews(s);
        return hero('Пресс-центр','Вопросы журналистов','На каждый вопрос можно ответить один раз. Обещание победить проверяется по результату. Ответы могут изменить мораль клуба и доверие руководства.')+
            '<div class="w-actions">'+nav('news','Перейти к новостям')+'</div>'+
            (items.map(({post,key,n,other,r,m,question,answers})=>'<section class="w-office wc-question"><small>Неделя '+r.week+' · '+esc(FootballWorld.title(r.id))+' · '+(post?'После матча':'До матча')+'</small>'+
                '<h3>'+esc(m.a)+(post?' '+m.x+' : '+m.y+' ':' — ')+esc(m.b)+'</h3>'+(!post?rival(other):'')+
                '<b>'+esc(question)+'</b><div class="w-actions">'+answers.map(([value,text])=>action('speak',key,text,'data-phase="'+(post?'post':'pre')+'" data-answer="'+value+'"')).join('')+'</div></section>').join('')||
                '<p>Новых вопросов пока нет. Пресс-конференции доступны перед матчами ваших команд и после них.</p>')+
            '<h3>Последние ответы и реакции</h3>'+s.clubLife.feed.filter(t=>t.kind==='press').slice(0,8).map(story).join('');
    }
    function story(t){
        return '<article class="wc-story wc-'+esc(t.kind)+'"><small>Неделя '+esc(t.week)+' · '+esc(categories[t.kind]||'Мир')+'</small><b>'+esc(t.name)+'</b><div>'+esc(t.text)+'</div></article>';
    }
    function stories(s){
        if(!s.clubLife)return [];
        const rumours=s.clubLife.rumours.map(t=>({kind:'rumour',week:t.week,name:t.name+' · '+L.status(s,t),
            text:t.source+' · '+t.from+' → '+t.to}));
        const market=s.market.map(t=>({kind:'market',week:t.week,name:t.name+' · '+(t.loan?'Аренда':'Переход'),
            text:t.from+' → '+t.to+' · '+(t.fee?cash(t.fee):'Свободный агент')}));
        const staff=(s.staff?.history||[]).filter(t=>/Увольнение|Назначение|Отставка|Новый контракт|Просит сменить клуб|Трофей/.test(t.text))
            .map(t=>({...t,kind:'club'}));
        return [...s.clubLife.feed,...staff,...rumours,...market.reverse()].sort((a,b)=>b.week-a.week);
    }
    function news(s){
        const list=stories(s).filter(t=>channel==='all'||t.kind===channel);
        return hero('Сезон '+FootballWorld.season(s.year),'Лента новостей','События вашего футбольного мира. Слухи основаны на интересе клубов и наблюдениях скаутов. Итог сделки появится в той же заметке.')+
            '<div class="w-actions">'+Object.entries(categories).map(([k,t])=>action('channel',k,t,k===channel?'class="on"':'')).join('')+'</div>'+
            (list.slice(0,count).map(story).join('')||'<p>Сообщений пока нет.</p>')+(list.length>count?action('more','','Показать ещё'):'');
    }
    const pages={academy,finance,press,news};
    function render(s,page){
        const n=s.coach.club,b=L.get(s);
        if(!b&&['academy','finance'].includes(page))return '<p>Для этого раздела возглавьте клуб.</p>'+nav('teams','Выбрать клуб');
        return pages[page](s,n,b);
    }
    function preview(s){
        const item=L.interviews(s)[0],news=stories(s)[0];
        return '<section class="wc-brief"><div class="wc-row"><b>Новости мира</b>'+nav('news','Вся лента')+'</div>'+
            (news?story(news):'<p>Здесь появятся первые результаты и переходы.</p>')+
            (item?'<div class="wc-row"><span>'+esc(item.n)+' · '+(item.post?'после матча':'до матча')+'<small>'+esc(item.question)+'</small></span>'+nav('press','Ответить')+'</div>':'')+'</section>';
    }
    function history(s){
        if(!s.clubLife)return '';
        const finances=Object.entries(s.clubLife.clubs).map(([name,b])=>{
            const end=b.opening+b.ledger.reduce((sum,t)=>sum+t.value,0)/1000;
            return '<div class="wc-row"><span>'+esc(name)+'<small>Начальный бюджет '+cash(b.opening)+'</small></span><b>'+cash(end)+'</b></div>';
        }).join('');
        return '<details><summary>Новости сезона</summary>'+stories(s).map(story).join('')+'</details>'+
            (finances?'<details><summary>Финансы клубов под вашим управлением</summary>'+finances+'</details>':'');
    }
    function reset(){channel='all';count=15;}
    async function handle(el){
        const s=current(),n=s.coach.club,b=L.get(s);
        const {life:act,key,phase,answer}=el.dataset;
        if(act==='channel'){channel=key;count=15;navigate();return;}
        if(act==='more'){const d=$('world-dialog'),y=d.scrollTop;count+=15;navigate();d.scrollTop=y;return;}
        if(act==='signup'){
            const p=b.kids.find(t=>t.id===key);
            if(!p)return;
            const q=L.terms(s,p);
            if(q.why||!await askConfirm(p.name+' · до лета '+(s.year+3)+'\nЗарплата '+q.pay+' тыс. €/нед. · бонус '+cash(q.cost)+'\nПеревести в основную команду?'))return;
        }
        if(act==='build'){
            const q=L.quote(s,key);
            if(!q||!await askConfirm(L.facilities[key].name+' · уровень '+q.tier+'\nСписать '+cash(q.cost)+' за строительство на '+q.weeks+' нед.?'))return;
        }
        await updateTeam(copy=>{
            const club=L.get(copy);
            if(act==='focus'&&club?.kids.some(p=>p.id===key)&&copy.week<46){
                club.focus=club.focus===key?'':key;
                notice(club.focus?'Назначены дополнительные занятия.':'Дополнительные занятия отменены.');
            }
            if(act==='signup')notice(L.graduate(copy,key));
            if(act==='build')notice(L.build(copy,key));
            if(act==='speak')notice(L.speak(copy,key,phase,answer));
        });
        if(act==='speak')$('world-dialog').scrollTop=0;
    }
    return {pages,handle,render,preview,history,reset,rival};
}

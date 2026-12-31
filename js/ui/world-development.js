// Разделы штаба используют общую транзакцию мира и его календарь.
function WorldTraining({current,option,pos,nav,updateTeam,notice}){
    const D=WorldDevelopment,P=WorldPlayers,C=WorldCoach,esc=v=>escapeHtml(String(v));
    const actions=(act,label,id='',extra='')=>'<button data-dev="'+act+'" data-id="'+esc(id)+'" '+extra+'>'+esc(label)+'</button>';
    const choose=(key,values,v)=>'<select id="wo-'+key+'">'+Object.entries(values).map(([k,t])=>option(k,t,v)).join('')+'</select>';
    const group=(s,club)=>s.development.groups[club];
    const face=p=>'<span class="wo-rating">'+p.rating+'<small>'+pos[p.position]+'</small></span>';
    const years=p=>p.age?' · '+p.age+' лет':'';
    const mark=(n,suffix='')=>(n>0?'+':'')+n+suffix;
    function header(s,kicker,title,info){
        return '<div class="w-hero wd-header"><small>'+esc(s.coach.club)+'　 /　 '+esc(kicker)+'</small><h2>'+esc(title)+'</h2><p>'+esc(info)+'</p></div>';
    }
    const metric=(title,x)=>'<div><small>'+esc(title)+'</small><b>'+esc(String(x))+'</b></div>';
    function training(s,n,list){
        const g=group(s,n),all=s.development.people;
        const kids=list.filter(D.young);
        const growth=list.reduce((v,p)=>v+all[p.id].growth,0);
        const previous=g.last?'Неделя '+g.last+' · тренировались '+g.training+' · восстанавливались или отсутствовали '+g.resting:'Первый отчёт появится в конце недели.';
        let body=header(s,'Тренировки',D.plans[g.plan],previous)+
            '<div class="wd-stats">'+metric('Игроки до 24 лет',kids.length)+metric('Личный план',list.filter(p=>all[p.id].focus!=='normal').length)+metric('Рост рейтинга',mark(growth))+'</div>';
        if(s.week>=46)body+='<p>Тренировки возобновятся в новом сезоне.</p>';
        else body+='<div class="wd-plans">'+Object.entries(D.plans).map(([k,t],i)=>'<button data-dev="plan" data-id="'+k+'" aria-pressed="'+(k===g.plan)+'"><b>'+t+'</b><small>'+
            ['Снимает усталость, замедляет рост','Равномерная нагрузка','Быстрее рост, сильнее усталость','+1 к форме на неделю'][i]+'</small></button>').join('')+'</div>';
        body+='<h3>Индивидуальные планы</h3><p>После двух матчей за неделю или при готовности ниже 76% нагрузка снижается автоматически. Молодые игроки прибавляют быстрее с практикой и наставником своей линии.</p>';
        return body+'<div class="wd-cards">'+list.slice().sort((x,y)=>Number(D.young(y))-Number(D.young(x))||all[y.id].progress-all[x.id].progress)
            .map((p,i)=>{
                const a=all[p.id],mentors=D.young(p)?D.mentors(s,n,p):[];
                const h=P.condition(s,p),capped=a.growth>=(D.young(p)?2:1)||p.rating>=(p.potential||96);
                return '<article><div class="wd-head">'+face(p)+'<div><b>'+esc(p.name)+'</b><small>'+D.focuses[a.focus]+years(p)+'</small></div></div>'+
                    '<div class="wd-sub">'+(h.days?'Травма · '+h.days+' дн.':'Готовность '+h.fitness+'%')+' · '+(capped?'Предел сезона':a.progress+' / 100')+' · рост '+mark(a.growth)+'</div>'+
                    (a.last?'<small>За неделю '+mark(a.last)+' к прогрессу</small>':'')+
                    (mentors.some(m=>m.id===a.mentor)?'<small>Наставник · '+esc(mentors.find(m=>m.id===a.mentor).name)+'</small>':'')+
                    '<progress max="100" value="'+(capped?100:a.progress)+'" aria-label="Прогресс"></progress>'+
                    (s.week>=46?'':'<details><summary>Настроить план</summary><label>Нагрузка'+choose('focus'+i,D.focuses,a.focus)+'</label>'+
                    (mentors.length?'<label>Наставник'+choose('mentor'+i,{'':'Без наставника',...Object.fromEntries(mentors.map(t=>[t.id,t.name]))},a.mentor)+'</label>':'')+
                    actions('focus','Сохранить план',p.id,'data-row="'+i+'"')+'</details>')+'</article>';
            }).join('')+'</div>';
    }
    function locker(s,n,list){
        const all=s.development.people;
        const order=list.slice().sort((x,y)=>all[x.id].mood-all[y.id].mood);
        const avg=Math.round(list.reduce((t,p)=>t+all[p.id].mood,0)/list.length);
        return header(s,'Раздевалка','Мораль команды · '+avg+' / 100','Игроки оценивают минуты за шесть последних доступных матчей клуба. Травмы и дисквалификации не учитываются. При автоподборе помощник учитывает обещания.')+
            '<div class="wd-stats">'+metric('Недовольны',list.filter(p=>all[p.id].mood<50).length)+metric('Обещания',list.filter(p=>all[p.id].promise).length)+metric('Просятся уйти',list.filter(p=>all[p.id].request).length)+'</div>'+
            '<div class="wd-cards">'+order.map(p=>{
                const a=all[p.id],q=a.promise,delta=D.adjust(s,n,p);
                const recent=a.recent.length?Math.round(a.recent.reduce((x,k)=>x+k,0)*100/(a.recent.length*90))+'%':'—';
                return '<article class="'+(a.mood<50?'wd-warn':'')+'"><div class="wd-head">'+face(p)+'<div><b>'+esc(p.name)+'</b><small>'+D.roles[a.role]+' · '+a.minutes+' мин</small></div><b>'+a.mood+'/100</b></div>'+
                    '<meter value="'+a.mood+'" min="0" max="100" low="50" high="75" optimum="90" aria-label="Мораль"></meter>'+
                    '<small>Доля минут '+recent+' · ждёт '+Math.round(D.share[a.role]*100)+'% · форма '+mark(delta)+'</small>'+
                    (a.request?'<p>Просит сменить клуб</p>':a.mood<50?'<p>Недоволен игровым временем</p>':'')+
                    (q?'<b>Обещание · '+q.minutes+' из '+q.goal+' мин</b><small>Осталось матчей · '+q.left+'</small>':
                    a.mood<50&&s.week<52?actions('promise','Пообещать '+D.target(a)+' мин за 4 матча',p.id):'')+'</article>';
            }).join('')+'</div>';
    }
    function report(s,q){
        const r=q.report;
        const player=D.find(s,q.id);
        const title='<b>'+esc(q.name)+'</b>';
        if(!r)return '<article>'+title+'<p>Наблюдение · осталось недель '+(q.due-s.week)+'</p><progress max="2" value="'+(2-q.due+s.week)+'"></progress></article>';
        if(r.closed||!player||player.n===q.club)return '<article>'+title+'<p>Наблюдение завершено. Переход не требуется.</p></article>';
        const {p,n}=player;
        return '<article><div class="wd-head">'+face(p)+'<div>'+title+'<small>'+esc(n)+years(p)+'</small></div></div>'+
            '<p>'+D.roles[r.role]+' · '+mark(r.delta)+' к лучшему на позиции</p><b>Прогноз через два года · '+r.low+'–'+r.high+'</b>'+
            '<small>Отчёт за неделю '+q.due+' · '+r.minutes+' мин · оценка '+(r.form||'—')+(r.days?' · травма '+r.days+' дн.':'')+'</small>'+
            '<p>Оценка стоимости · '+r.price+' млн €</p><div class="w-actions">'+actions('archive','Убрать отчёт',p.id)+
            (C.terms(s,'buy',p.id,n)?'<button data-buy="'+esc(p.id)+'" data-from="'+esc(n)+'">Переговоры</button>':'')+'</div></article>';
    }
    function scouts(s){
        const list=D.scouting(s),busy=list.filter(q=>!q.report).length;
        return header(s,'Скауты','На задании · '+busy+' из 3','Выберите игрока в поиске. Через две недели скаут оценит его перспективы, конкуренцию на позиции и стоимость.')+
            '<div class="w-actions">'+nav('market','Найти игрока','w-primary')+'</div><div class="wd-cards">'+list.map(q=>report(s,q)).join('')+'</div>';
    }
    function scoutButton(s,id){
        const q=D.scouting(s).find(t=>t.id===id);
        return q?nav('scouts',q.report?'Отчёт':'Изучается'):s.week<=50?actions('scout','Скаут',id):'';
    }
    const offerText=l=>l.fee+' млн € · '+l.pct+'% зарплаты ('+l.salary+' тыс. €/нед.)';
    function loanButton(l,caption){
        return l?actions('loan',caption,l.id,'data-source="'+esc(l.from)+'" data-dest="'+esc(l.to)+'"'):'';
    }
    function loans(s,n,list){
        const records=s.development.loans.filter(l=>[l.to,l.from].includes(n));
        return header(s,'Аренды','До лета '+(s.year+1),'Игрок сохраняет контракт. Принимающий клуб платит за аренду и берёт на себя долю зарплаты. После сезона футболист вернётся в родной клуб.')+
            '<div class="w-actions">'+nav('borrow','Взять игрока в аренду','w-primary')+'</div>'+
            (records.length?'<h3>Сделки сезона</h3><div class="wd-cards">'+records.map(l=>'<article><b>'+esc(l.name)+'</b><small>'+esc(l.from)+' → '+esc(l.to)+'</small><p>'+offerText(l)+'</p><b>'+
                (l.returned?'Возвращён в клуб · '+l.minutes+' мин':D.roles[l.role]+' · '+s.development.people[l.id].minutes+' мин')+'</b></article>').join('')+'</div>':'')+
            (P.windowOpen(s)?'<h3>Отдать в аренду</h3><p>Показаны подходящие предложения для игроков с контрактом дольше текущего сезона. Перед подписанием можно проверить условия.</p>'+
            (list.map(p=>{
                const deals=D.borrowers(s,p);
                return deals.length?'<details><summary>'+esc(p.name)+' · '+pos[p.position]+' · '+p.rating+'</summary>'+deals.map(l=>
                    '<div class="wo-banner"><span><b>'+esc(l.to)+'</b><small>'+D.roles[l.role]+' · '+offerText(l)+'</small></span>'+loanButton(l,'Обсудить')+'</div>').join('')+'</details>':'';
            }).join('')||'<p>Предложений пока нет.</p>'):'<p>Окно закрыто. Аренды доступны в недели 1–6 и 24–28.</p>');
    }
    const screens={training,locker,loans,scouts};
    function render(s,page){
        const n=s.coach.club;
        if(!n)return '<p>Для этого раздела возглавьте клуб.</p>'+nav('teams','Выбрать команду');
        return screens[page](s,n,s.rosters[n]);
    }
    async function handle(el){
        const {dev,id,row,source,dest}=el.dataset;
        const s=current(),n=s.coach.club;
        if(!n)return;
        if(dev==='promise'&&!await askConfirm('Обещание будет действовать четыре доступных матча. При нарушении футболист попросит трансфер. Дать слово?'))return;
        if(dev==='loan'){
            const l=D.loanTerms(s,source,dest,s.rosters[source]?.find(p=>p.id===id));
            if(!l||!await askConfirm(l.name+' · '+source+' → '+dest+'\nАренда до лета '+(s.year+1)+' · '+D.roles[l.role]+'\n'+dest+' платит '+offerText(l)+'\n'+source+' продолжит платить '+l.retained+' тыс. €/нед.\nПодписать соглашение без права досрочного отзыва?'))return;
        }
        const focus=$('wo-focus'+row)?.value,mentor=$('wo-mentor'+row)?.value||'';
        await updateTeam(copy=>{
            const d=copy.development,p=copy.rosters[n].find(q=>q.id===id);
            if(dev==='plan'&&Object.hasOwn(D.plans,id)&&copy.week<46){
                d.groups[n].plan=id;notice('План команды · '+D.plans[id]);
            }
            if(dev==='focus'&&p&&Object.hasOwn(D.focuses,focus)&&copy.week<46){
                const a=d.people[p.id];a.focus=focus;a.mentor=mentor;
                notice(p.name+' · '+D.focuses[focus]);
            }
            if(dev==='promise'&&p){D.promise(copy,p);notice(p.name+' · договорённость записана');}
            if(dev==='loan')notice(D.loan(copy,source,dest,id));
            if(dev==='scout')notice(D.assign(copy,id));
            if(dev==='archive')d.scouts=d.scouts.filter(q=>q.club!==n||q.id!==id);
        });
    }
    return {screens,render,handle,scoutButton,loanButton};
}

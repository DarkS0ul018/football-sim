// Штаб перед игрой работает с тем же составом, который выйдет на поле.
const WorldPrep=(()=>{
    const labels={GK:'ВР',DEF:'ЗЩ',MID:'ПЗ',FWD:'НП'};
    const orders={stay:'Остаться ближе к воротам',rush:'Выходить на перехват',cover:'Страховать партнёра',press:'Вступать в отбор',
        take:'Чаще обыгрывать',create:'Искать последний пас',finish:'Чаще завершать'};
    const tabs={report:'Соперник',lineup:'Состав',approach:'Тактика',tasks:'Задания'};
    const esc=t=>escapeHtml(t);
    let opponent,scout,pending=false;
    function open(match,team,opp){
        const screen=$('screen-tactics');
        screen.classList.toggle('wp',!!match.world);
        if(!match.world){delete screen.dataset.panel;return;}
        opponent=opp;
        const squad=getSquad(opp),list=getSquadPlayers(opp),by=Object.fromEntries(list.map(p=>[p.number,p]));
        const slots=FORMATIONS[squad.formation],coach=WorldClub.coach(opp.name);
        const xi=squad.lineup.flatMap((num,i)=>by[num]?[{...by[num],pos:slots[i][0],value:Math.round(effectiveRating(by[num],slots[i][0],slots[i][2]))}]:[]);
        const recent=WorldCentre.recent(opp.name);
        const sum=key=>recent.reduce((a,m)=>a+m[key],0);
        const results=recent.map(m=>'<span class="wp-outcome '+(m.goals>m.against?'win':m.goals<m.against?'loss':'')+'">'+
            crestHtml({name:m.opponent},'xs')+esc(m.opponent)+' <b>'+m.goals+' – '+m.against+'</b></span>').join('');
        const sorted=[...xi].sort((a,b)=>b.value-a.value);
        const threats=sorted.filter(p=>p.pos==='FWD'||p.pos==='MID').slice(0,2);
        const missing=list.filter(p=>!isAvailable(p)).map(p=>esc(p.name)+' · '+esc(absenceText(p))).join(', ');
        const id=squad.line==='high'?'counter':squad.line==='low'?'possession':squad.style==='counter'?'balance':'pressing';
        const tips={
            counter:'За высокой линией остаётся пространство. Отправьте быстрого нападающего за спины защитников.',
            possession:'Соперник обороняется глубоко. Растягивайте блок переводами мяча, оставьте защитника на подстраховке.',
            balance:'Соперник ждёт потери мяча. Оставьте свободного защитника за первой линией отбора.',
            pressing:'Попробуйте отбирать мяч у штрафной соперника. Следите за усталостью полузащитников.'
        };
        const proposal={style:id,line:id==='pressing'?'high':id==='balance'?'low':'mid'};
        const lead=match.world.carry*(match.team1===team?1:-1);
        scout={...proposal,profile:selectedProfile(opp,by,slots),body:
            '<div class="wp-vs"><div>'+crestHtml(opp,'xl')+'<div><small>План соперника</small><h2>'+esc(opp.name)+'</h2>'+
            '<strong>'+esc(squad.formation)+' · '+STYLES[squad.style].label+' · '+LINES[squad.line||'mid'].label+' линия</strong></div></div>'+
            '<p>'+esc(coach.name)+' · '+esc(coach.description)+'</p>'+
            (match.world.carry!=null?'<b>По сумме встреч до игры · '+(lead>0?'+':'')+lead+'</b>':'')+'</div>'+
            '<div class="wp-panels"><article><h3>Форма соперника</h3>'+(recent.length?'<p>Последние матчи · '+sum('goals')+' забито, '+sum('against')+' пропущено</p><div class="wp-results">'+results+'</div>':'<p>В этом сезоне команда ещё не играла.</p>')+
            '<h3>За кем следить</h3>'+threats.map(p=>'<div class="wp-threat"><span>'+labels[p.pos]+' · '+esc(p.name)+'</span><b>'+p.value+'</b></div>').join('')+
            '<details><summary>Ожидаемый состав · '+xi.length+'</summary>'+xi.map(p=>'<div class="wp-threat"><span>'+labels[p.pos]+' · '+esc(p.name)+'</span><b>'+p.fitness+'%</b></div>').join('')+
            (missing?'<p>Пропускают игру · '+missing+'</p>':'')+'</details></article>'+
            '<article><h3>Рекомендация штаба</h3><p>'+tips[id]+'</p><button id="wp-suggest" class="btn-secondary">Применить · '+STYLES[id].label+' / '+LINES[proposal.line].label+'</button>'+
            '<div id="wp-comparison"></div></article></div>'};
        $('wp-report').innerHTML=scout.body;
        $('wp-suggest').onclick=()=>{Object.assign(getSquad(team),proposal);renderTactics();show('approach');};
        $('wp-nav').innerHTML=Object.entries(tabs).map(([id,label])=>'<button type="button" data-panel="'+id+'">'+label+'</button>').join('');
        $('wp-nav').onclick=e=>{const key=e.target.dataset.panel;if(key)show(key);};
        $('wp-save').onclick=()=>save(true);
        $('wp-save').disabled=false;
        show('report');
    }
    function show(key){
        $('screen-tactics').dataset.panel=key;
        $('wp-nav').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.panel===key)));
        $('tactics-roles-card').open=key==='tasks';
        if($('wp-nav').getBoundingClientRect().top<78)$('wp-nav').scrollIntoView({block:'start'});
    }
    function render(squad,by,slots,profile){
        if(!tacticsMatch?.world)return;
        $('wp-comparison').innerHTML='<p>'+esc(tacticsTeam.name)+' / '+esc(opponent.name)+'</p>'+
            teamDimensionsHtml(profile.phases,scout.profile.phases).replace('<details ','<details open ');
        squad.orders??={};
        const choices=(obj,keys,current)=>keys.map(k=>'<option value="'+k+'" '+(current===k?'selected':'')+'>'+esc(obj[k].label||obj[k])+'</option>').join('');
        $('wp-orders').innerHTML='<h3>Индивидуальные задания</h3><p>Задания действуют только в этом матче. Указание уточняет роль футболиста.</p>'+
            squad.lineup.map((n,i)=>{
                const p=by[n];if(!p)return '';
                const [pos,,y]=slots[i],roles=rolesFor(pos);
                const keys=pos==='GK'?['stay','rush']:['cover','press','take','create','finish'];
                if(!keys.includes(squad.orders[n]))delete squad.orders[n];
                const auto=roles[autoRole({...p,position:pos},y)];
                return '<div class="wp-person"><b>'+labels[pos]+' · '+esc(p.name)+'</b><select aria-label="Роль · '+esc(p.name)+'" data-wp-role="'+n+'"><option value="">Авто · '+auto.label+'</option>'+
                    choices(roles,Object.keys(roles),squad.roles[n])+'</select><select aria-label="Задание · '+esc(p.name)+'" data-wp-order="'+n+'"><option value="">По роли</option>'+
                    choices(orders,keys,squad.orders[n])+'</select></div>';
            }).join('');
        $('wp-orders').onchange=e=>{
            const d=e.target.dataset,key=d.wpRole?'roles':'orders',num=d.wpRole||d.wpOrder;
            if(e.target.value)squad[key][num]=e.target.value;else delete squad[key][num];
            renderTactics();
        };
    }
    async function save(back=false){
        if(pending)return false;
        pending=true;
        const controls=['btn-tactics-back','btn-tactics-play','wp-save'].map($);
        controls.forEach(b=>b.disabled=true);
        $('screen-tactics').inert=true;
        try{
            await WorldCentre.savePlan(tacticsMatch,tacticsTeam);
            if(back){await WorldCentre.back();notify('План сохранён до этого матча');}
            return true;
        }catch(e){notify('Не удалось сохранить план. '+e.message);return false;}
        finally{pending=false;$('screen-tactics').inert=false;controls.forEach(b=>b.disabled=false);}
    }
    return {open,render,save};
})();

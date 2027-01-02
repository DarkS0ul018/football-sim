// Быстрый матч живёт в памяти. Список слотов, турниры и карьеры остаются на месте.
const friendly={teams:[],selected:[],side:0};
function openFriendly(){
    const all=getTeamsData('all'), legends=new Set(legendTeamsData().names);
    friendly.teams=all.names.map((name,i)=>({name,emoji:all.emojis[i],rating:ratingOf(name),
        kind:NATIONS[name]?'nations':legends.has(name)?'legends':'clubs'}));
    const find=name=>friendly.teams.find(t=>t.name===name);
    const home=find(friendly.selected[0]?.name)||find('Барселона')||friendly.teams[0];
    const away=find(friendly.selected[1]?.name)||find('Реал Мадрид');
    friendly.selected=[home,away && away!==home ? away : friendly.teams.find(t=>t!==home)];
    friendly.side=0;
    friendlyFilters();
    showScreen('quick');
}

function friendlyPool(){
    const kind=$('friendly-kind').value;
    return friendly.teams.filter(t=>kind==='all'||t.kind===kind);
}

function friendlyFilters(){
    initTeamFilters('friendly',friendlyPool(),renderFriendlyList);
    refreshFriendly();
}

function refreshFriendly(){
    friendly.selected.forEach((t,index)=>{
        const btn=$(index?'friendly-away':'friendly-home');
        btn.setAttribute('aria-pressed',String(index===friendly.side));
        btn.innerHTML='<small>'+(index?'Гости':'Хозяева')+'</small>'+crestHtml(t,'xl')+
            '<b>'+escapeHtml(t.name)+'</b><span>Рейтинг '+t.rating+'</span>';
    });
    setText('friendly-hint',friendly.side?'Выберите гостей':'Выберите хозяев');
    $('friendly-start').disabled=!friendly.selected[1]||friendly.selected[0].name===friendly.selected[1].name;
    renderFriendlyList();
}

function renderFriendlyList(){
    const pool=filteredTeams('friendly',friendlyPool());
    const [active,other]=[friendly.selected[friendly.side],friendly.selected[1-friendly.side]];
    $('friendly-list').innerHTML=pool.map(t=>
        '<button type="button" data-team="'+escapeHtml(t.name)+'" aria-pressed="'+(t.name===active.name)+'" '+
        (t.name===other.name?'disabled':'')+'>'+crestHtml(t,'sm')+'<span>'+escapeHtml(t.name)+
        '<small>'+escapeHtml(t.kind==='nations'?CONFED_NAMES[confedOf(t.name)]||'Сборная':t.country)+'</small></span><b>'+t.rating+'</b></button>'
    ).join('')||'<p class="muted">Попробуйте другое название или снимите фильтр.</p>';
}

function launchFriendly(){
    const [a,b]=friendly.selected;
    if(!a||!b||competitionTeamKey(a.name)===competitionTeamKey(b.name))return;
    const mode=$('friendly-control').value;
    const humans=mode==='duo'?[a.name,b.name]:mode==='watch'?null:mode==='home'?a.name:b.name;
    const fmt=MATCH_FORMATS[friendly.size||11];
    const settings={quickMatch:true,formatSize:fmt.size,mode:'friendly',teamType:'all',count:2,gameMode:mode==='watch'?'simulator':mode==='duo'?'duo':'career',
        simMode:'realistic',neutral:$('friendly-venue').value==='neutral',title:fmt.size===11?'Быстрый матч':fmt.label+' · '+fmt.size+'×'+fmt.size,groupLegs:1,playoffLegs:1};
    if(screens.match.classList.contains('active'))leaveMatchScreen();
    startNewSlot();
    createTournament(settings,[a,b],humans);
    state.matches[0].formatSize=fmt.size;
    openMatch(state.matches[0]);
}

function selectFormat(size){
    friendly.size=size;
    const fmt=MATCH_FORMATS[size];
    $('friendly-formats').innerHTML=[11,8,7,5].map(k=>'<button type="button" aria-pressed="'+(k===size)+'" data-size="'+k+'"><b>'+k+' × '+k+'</b><small>'+MATCH_FORMATS[k].label+'</small></button>').join('');
    const rules=['2 × '+fmt.half+' мин',size===11?'Офсайд · 5 замен':'Без офсайда · обратные замены',
        fmt.kickIn?'Аут ногой':'Аут руками','Пенальти с '+fmt.mark+' м'];
    if(fmt.ground)rules.unshift(fmt.ground+' · '+fmt.len+' × '+fmt.wid+' м');
    if(fmt.futsal)rules.push('Ввод за 4 секунды · от ворот рукой · с 6-го фола за тайм удар без стенки · 1 тайм-аут');
    setText('format-rules',rules.join(' · '));
    setText('friendly-tournament','Создать турнир '+size+'×'+size+' →');
    setText('friendly-duration',(fmt.half*2)+' минут · Возможна ничья · Без записи в историю турниров');
}
function initFriendly(){
    selectFormat(11);
    $('friendly-formats').onclick=e=>{
        const node=e.target.closest('button');
        if(node){selectFormat(Number(node.dataset.size));$('friendly-formats').querySelector('[aria-pressed=true]').focus({preventScroll:true});}
    };
    $('btn-friendly').insertAdjacentHTML('afterbegin',icon('play',18));
    $('btn-friendly').onclick=openFriendly;
    $('friendly-back').onclick=goHome;
    $('friendly-tournament').onclick=()=>{
        setTournamentSize(friendly.size);
        setSelect('game-mode',({watch:'simulator',duo:'duo',home:'career',away:'career'})[$('friendly-control').value]);
        showScreen('setup');
    };
    $('friendly-start').onclick=launchFriendly;
    $('friendly-kind').onchange=friendlyFilters;
    $('friendly-swap').onclick=()=>{
        friendly.selected.reverse();
        refreshFriendly();
        const ball=$('friendly-swap').querySelector('.flight-ball');
        for(const animation of ball.getAnimations?.()||[])animation.currentTime=0;
    };
    $('friendly-random').onclick=()=>{
        const pool=filteredTeams('friendly',friendlyPool());
        if(pool.length<2)return notify('Расширьте поиск, чтобы выбрать две разные команды.');
        friendly.selected=shuffle(pool).slice(0,2);
        refreshFriendly();
    };
    ['home','away'].forEach((side,i)=>$('friendly-'+side).onclick=()=>{friendly.side=i;refreshFriendly();});
    $('friendly-list').onclick=e=>{
        const target=e.target.closest('button[data-team]');
        if(!target||target.disabled)return;
        const team=friendly.teams.find(t=>t.name===target.dataset.team);
        if(!team||team.name===friendly.selected[1-friendly.side].name)return;
        friendly.selected[friendly.side]=team;
        friendly.side=1-friendly.side;
        $('friendly-search').value='';
        refreshFriendly();
        $('friendly-list').scrollTop=0;
        if(!matchMedia('(min-width:800px)').matches)$('screen-quick').scrollIntoView({block:'start'});
    };
}

function playerDimensionsHtml(p){
    const values=footballProfile(p);
    return '<details class="phase-panel"><summary>Профиль игрока</summary><div class="phase-personal">'+
        Object.entries(PLAYER_DIMENSIONS).map(([key,title])=>'<div><span>'+title+'</span><b>'+values[key]+'</b>'+
        '<i style="--pct:'+values[key]+'%"></i></div>').join('')+'</div>'+
        '<small>Расчётные навыки до поправок на форму, усталость и позицию.</small></details>';
}

function teamDimensionsHtml(left,right){
    const title=right?'Сравнить команды':'Сила по фазам игры';
    const rows=Object.entries(TEAM_DIMENSIONS).map(([key,label])=>{
        const a=Math.round(left[key]), b=right?Math.round(right[key]):null;
        const bar=n=>'<i style="--pct:'+n+'%"></i>';
        return '<div class="phase-line">'+(right?'<b>'+a+'</b>'+bar(a):'')+'<span>'+label+'</span>'+
            bar(right?b:a)+'<b>'+(right?b:a)+'</b></div>';
    }).join('');
    return '<details class="phase-panel '+(right?'phase-vs':'')+'"><summary>'+title+'</summary>'+
        rows+'<small>Оценки зависят от состава на поле, свежести и сыгранности.</small></details>';
}

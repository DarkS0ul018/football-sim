// Настройка нового розыгрыша. Текущий сезон хранит собственную жеребьёвку.
function nationsOption(series){
    return {icon:'⚙',title:'Изменить участников',text:'Лига наций · замены и группы A–D',run:()=>editNationsGroups(series)};
}
function editNationsGroups(series){
    let slots=nationsSlots();
    const el=gameDialog('unl-editor','<div class="season-row"><h2>Лига наций</h2><button data-done aria-label="Закрыть">✕</button></div>'+
        '<p>Выберите место, затем сборную. Если она уже участвует, команды поменяются местами. Изменения действуют с нового розыгрыша.</p>'+
        '<div class="season-row"><select aria-label="Группа" id="unl-group"></select><button data-reset>Исходные группы</button></div>'+
        '<div id="unl-slots"></div><label>Сборная для замены<select id="unl-nation"></select></label>'+
        '<div class="season-row"><span role="status"></span><button class="btn-primary" data-apply>Сохранить</button></div>');
    const group=el.querySelector('#unl-group'),pick=el.querySelector('#unl-nation');
    let index=Math.max(0,slots.indexOf(''));
    const groupAt=i=>i<48?Math.floor(i/4):12+Math.floor((i-48)/3);
    group.innerHTML=UNL_GROUPS.map((a,i)=>'<option value="'+i+'">Группа '+divisionLabel(i)+'</option>').join('');
    const teams=Object.keys(NATIONS).sort((a,b)=>a.localeCompare(b,'ru'));
    function render(){
        const g=groupAt(index);group.value=String(g);
        el.querySelector('#unl-slots').innerHTML=slots.map((n,i)=>groupAt(i)===g?'<button data-seat="'+i+'" aria-pressed="'+(i===index)+'">'+(n?escapeHtml(n):'Выберите сборную')+'</button>':'').join('');
        pick.innerHTML='<option value="">Выбрать сборную…</option>'+teams.map(n=>{
            const i=slots.indexOf(n);return '<option value="'+escapeHtml(n)+'">'+escapeHtml(n)+(i<0?'':' · '+divisionLabel(groupAt(i)))+'</option>';
        }).join('');
        el.querySelector('[role=status]').textContent=slots.filter(Boolean).length+' из 54';
        el.querySelector('[data-apply]').disabled=slots.includes('');
    }
    group.onchange=()=>{index=slots.findIndex((n,i)=>groupAt(i)===+group.value);render();};
    pick.onchange=()=>{
        if(!pick.value)return;
        const old=slots.indexOf(pick.value);
        if(old>=0)slots[old]=slots[index];
        slots[index]=pick.value;
        if(slots.includes(''))index=slots.indexOf('');
        render();
    };
    el.onclick=e=>{
        const b=e.target.closest('button');
        if(!b)return;
        if(b.hasAttribute('data-done'))el.close();
        if(b.hasAttribute('data-seat')){index=+b.dataset.seat;render();}
        if(b.hasAttribute('data-reset')){slots=nationsSlots(true);index=0;render();}
        if(b.hasAttribute('data-apply')){
            if(!saveNationsSlots(slots)){el.querySelector('[role=status]').textContent='Не удалось сохранить состав';return;}
            el.close();
            if(series)openSeriesStart(series);
            else if(!$('world-dialog')?.open)openCupSheet(HOME_CUPS.find(c=>c.id==='unl'));
        }
    };
    render();el.showModal();
}

function setupPlayerColors(form,list){
    if(!list?.length)return;
    const box=document.createElement('details');
    box.className='season-colors';
    box.innerHTML='<summary>Внешность в 3D · оттенок кожи</summary><select aria-label="Игрок">'+
        list.map((p,i)=>'<option value="'+i+'">'+escapeHtml(p.name)+'</option>').join('')+'</select>'+
        '<div class="season-row">'+KIT_PALETTE.map((c,i)=>'<button type="button" style="background:'+c+'" aria-label="Оттенок '+(i+1)+'" data-palette="'+i+'"></button>').join('')+'</div>'+
        '<button type="button" class="btn-secondary" data-palette="-1">Исходный оттенок</button><small role="status"></small>';
    const player=()=>list[+box.querySelector('select').value];
    const update=()=>{
        const tone=PlayerColors.value(player());
        box.querySelectorAll('[data-palette]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.palette===tone));
    };
    box.onchange=update;
    box.onclick=e=>{
        const b=e.target.closest('button[data-palette]');if(!b)return;
        box.querySelector('small').textContent=PlayerColors.set(player(),+b.dataset.palette)?' Сохранено на устройстве':' Не удалось сохранить';
        update();
    };
    form.querySelector('.editor-squad').before(box);update();
}

function trophyNight(winners){
    if(!winners.length)return;
    const modal=gameDialog('trophy-night','<div class="season-row"><b>Награждение</b><button aria-label="Закрыть" class="btn-secondary">✕</button></div>'+
        (winners.length>1?'<select aria-label="Турнир">'+winners.map(([title],i)=>'<option value="'+i+'">'+escapeHtml(title)+'</option>').join('')+'</select>':'')+
        '<div class="ceremony-stage" aria-live="polite"></div><button class="btn-primary">К итогам</button>');
    const stage=modal.querySelector('.ceremony-stage');
    function present(i){
        const [title,team]=winners[i],colors=getTeamColors(team);
        stage.style.setProperty('--club',colors.primary);
        stage.style.setProperty('--trim',colors.secondary);
        const pieces=Array.from({length:42},(_,j)=>'<i style="left:'+(j*73%100)+'%;animation-delay:'+(j*41%19/10+.55)+'s"></i>').join('');
        stage.innerHTML='<small>'+escapeHtml(title)+'</small><div class="trophy-rays"></div>'+pieces+
            '<svg class="trophy-gold" viewBox="0 0 160 185" aria-hidden="true"><defs><linearGradient id="trophy-metal"><stop stop-color="#8f5217"/><stop offset=".23" stop-color="#ffd67c"/><stop offset=".36" stop-color="#fffad5"/><stop offset=".65" stop-color="#c38927"/><stop offset=".85" stop-color="#ffe88a"/><stop offset="1" stop-color="#98612a"/></linearGradient></defs>'+
            '<g fill="none" stroke="url(#trophy-metal)" stroke-width="8"><path d="M37 24H9Q12 84 63 84M123 24H151Q148 84 97 84"/></g>'+
            '<path fill="url(#trophy-metal)" d="M32 13H128Q126 84 91 100Q81 125 108 142H52Q79 125 69 100Q34 84 32 13Z"/>'+
            '<ellipse cx="80" cy="13" rx="48" ry="7" stroke="#fff4b1" stroke-width="3" fill="#82521c"/><path d="M44 145H116L124 170H36Z" fill="#132739" stroke="#f7cf71" stroke-width="3"/><path fill="#f3d996" d="M55 151H105V163H55Z"/></svg>'+
            '<div class="trophy-club">'+crestHtml(team,'lg')+'<strong>'+escapeHtml(team.name)+'</strong></div>';
    }
    modal.querySelectorAll('button').forEach(b=>b.onclick=()=>modal.close());
    modal.onchange=e=>present(+e.target.value);
    present(0);modal.showModal();
}

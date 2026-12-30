// ===== ЭКРАН ТАКТИКИ: схема, стиль, стартовый состав (карьера) =====

let tacticsMatch = null;
let tacticsTeam = null;   // чью тактику сейчас настраиваем
let tacticsQueue = [];    // «Вдвоём», дерби: кто ещё должен настроить свою команду
let tacticsSelection = null; // { from: 'lineup' | 'reserve', index | number }

function playerRowHtml(p, opts = {}) {
    const slot = opts.slot;
    const eff = Math.round(effectiveRating(p, slot || p.natPos, opts.slotY));
    const outOfPos = slot && slot !== p.natPos && !isWingMidfielder(p, slot, opts.slotY);
    const badges = [];
    if (isInjured(p)) badges.push(`<span class="badge badge-injury" title="Травма: ${absenceText(p)}">🚑 ${p.injury.matches}</span>`);
    if (p.suspended) badges.push(`<span class="badge badge-red" title="${absenceText(p)}">🚫 ${p.suspended > 1 ? p.suspended : 'дискв.'}</span>`);
    else if (p.yellowAcc && !isInjured(p)) badges.push('<span class="badge badge-yellow" title="Ещё одна жёлтая — пропуск матча">🟨</span>');
    if (outOfPos) badges.push(`<span class="badge" title="Играет не на своей позиции">${p.natPos}→${slot}</span>`);
    const f = Math.round(p.fitness);
    return `
        <div class="tactics-player ${opts.selected ? 'selected' : ''} ${isAvailable(p) ? '' : 'unavailable'}" data-key="${opts.key}">
            ${slot ? `<span class="tp-slot">${slot}</span>` : `<span class="tp-slot muted">${p.natPos}</span>`}
            <span class="tp-num">${p.number}</span>
            <span class="tp-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span>
            ${p.age ? `<span class="tr-age" title="Возраст">${p.age}</span>` : ''}
            ${bestSkillTag({ ...p, natPos: p.natPos || p.position })}
            ${badges.join('')}
            ${moodHtml(p)}
            <span class="tp-fitness" title="Свежесть ${f}%"><span style="width:${f}%;background:${fitnessColor(f)}"></span></span>
            <span class="tp-rating" title="Базовый рейтинг ${p.rating}, с учётом свежести, позиции, формы и морали ${eff}">${eff}</span>
        </div>`;
}

function openTactics(match, team = humanTeams().find(t => match.involves(t))) {
    tacticsMatch = match;
    tacticsSelection = null;
    tacticsTeam = team;
    $('coach-pitch').replaceChildren();
    $('coach-team').innerHTML = teamLabel(team);
    const kit = getTeamColors(team);
    $('coach-pitch').style.setProperty('--coach-kit', kit.primary);
    $('coach-pitch').style.setProperty('--coach-trim', kit.secondary);
    $('coach-pitch').style.setProperty('--coach-number', kit.text);
    const opp = match.team1.id === team.id ? match.team2 : match.team1;
    const leg = match.legs === 2 ? match.currentLeg : 1;
    const homeSide = getHomeSide(match, leg);
    const isHome = homeSide && (homeSide === 'team1' ? match.team1 : match.team2).id === team.id;
    const venue = !homeSide ? 'нейтральное поле' : (isHome ? 'дома' : 'в гостях');
    const who = humanLabel(team) ? `<span class="duo-tag p${humanIndex(team) + 1}">${humanLabel(team)}</span> ` : '';
    setHtml('tactics-opponent', `${who}${escapeHtml(match.roundName)} · ${teamLabel(team)} — ${teamLabel(opp)} · ${venue}` + teamMoodHtml(team, opp));

    const changes = validateLineup(team);
    $('tactics-warnings').innerHTML = changes.map(c => `<div>⚠️ ${c}</div>`).join('');

    prepareTeamForMatch(opp); // соперник выбирает состав (видим его силу и привычную тактику)
    const os = getSquad(opp);
    if (isHuman(opp)) setHtml('tactics-opp-strength', `${teamLabel(opp)} · ${humanLabel(opp)} — тактика соперника скрыта`);
    else setHtml('tactics-opp-strength', `${teamLabel(opp)} ${lineupStrength(opp).toFixed(1)} · ${os.formation} · ${(STYLES[os.style] || STYLES.balance).label}${isRealistic() ? " · " + attackPattern(opp).title : ""}`);

    $('tactics-formation').innerHTML = Object.keys(gameFormat().shapes).map(f => `<option value="${f}">${f}</option>`).join('');
    $('tactics-roles-card').open = !hasHumans();
    WorldPrep.open(match,team,opp);
    renderTactics();
    showScreen('tactics');
}

// Кнопки выбора (стиль игры, линия обороны)
function renderChoiceButtons(containerId, options, current, onPick) {
    const box = $(containerId);
    box.innerHTML = Object.entries(options).map(([key, s]) =>
        `<button class="style-btn ${key === current ? 'active' : ''}" data-style="${key}" title="${s.hint}">${s.label}</button>`).join('');
    box.querySelectorAll('.style-btn').forEach(b => b.onclick = () => onPick(b.dataset.style));
}

function renderStyleButtons(containerId, current, onPick) {
    renderChoiceButtons(containerId, STYLES, current, onPick);
}

// Игровые координаты ориентированы слева направо. На доске вратарь внизу.
// Близкие по глубине позиции одной линии разводим по ширине, включая схемы с пятью защитниками.
function coachPositions(slots) {
    const lines = [];
    slots.forEach(([pos, depth, width], i) => {
        let line = lines.at(-1);
        if (!line || line.pos !== pos || Math.abs(line.depth - depth) > 7) {
            line = { pos, depth, slots: [] };
            lines.push(line);
        }
        line.slots.push({ i, width });
    });
    const result = [];
    lines.forEach((line, row) => {
        line.slots.sort((a, b) => a.width - b.width).forEach(({ i, width }, col) => {
            const center = 100 * (col + 0.5) / line.slots.length;
            result[i] = { x: center * .8 + width * .2, y: 89 - 77 * row / (lines.length - 1), cols: line.slots.length };
        });
    });
    return result;
}

function renderCoachBoard(squad, byNum, slots, selection) {
    const board = $('coach-pitch');
    const old = new Map([...board.children].map(node => [node.dataset.player, node]));
    coachPositions(slots).forEach(({ x, y, cols }, index) => {
        const player = byNum[squad.lineup[index]];
        const id = player ? String(player.number) : 'empty-' + index;
        const node = old.get(id) || document.createElement('button');
        old.delete(id);
        node.type = 'button';
        node.dataset.player = id;
        node.dataset.key = 'l' + index;
        const slot = slots[index][0];
        node.dataset.pos = slot;
        node.setAttribute('aria-pressed', String(selection?.key === node.dataset.key));
        node.style.left = x + '%';
        node.style.top = y + '%';
        node.style.width = Math.min(24, 96 / cols) + '%';
        node.title = player ? `${player.name} · ${slot} · ${Math.round(effectiveRating(player, slot, slots[index][2]))}` : 'Свободно · ' + slot;
        node.setAttribute('aria-label', node.title);
        node.innerHTML = `<b>${player ? escapeHtml(player.number) : '+'}</b><span>${player ? escapeHtml(shortName(player.name)) : slot}</span>`;
        if (!node.isConnected) board.append(node);
    });
    old.forEach(node => node.remove());
    const key = selection?.key;
    const selected = key && byNum[key[0] === 'l' ? squad.lineup[Number(key.slice(1))] : Number(key.slice(1))];
    const status = $('coach-selection');
    status.replaceChildren();
    if (!selected) {
        status.textContent = key ? 'Выберите игрока на свободную позицию' : 'Выберите игрока для перестановки или замены';
        return;
    }
    status.textContent = `${selected.name} · ${selected.natPos} · рейтинг ${selected.rating} · свежесть ${Math.round(selected.fitness)}%`;
    const traits = document.createElement('div');
    traits.innerHTML = traitSummary(selected, true)+playerDimensionsHtml(selected);
    status.append(traits);
    if (key[0] !== 'l') return;
    const reserves = Object.values(byNum).filter(p => !squad.lineup.includes(p.number) && isAvailable(p));
    const [slot, , slotY] = slots[Number(key.slice(1))];
    reserves.sort((a, b) => effectiveRating(b, slot, slotY) - effectiveRating(a, slot, slotY));
    if (!reserves.length) return;
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Заменить игрока на поле');
    select.add(new Option('Заменить на…', ''));
    reserves.forEach(p => select.add(new Option(`${p.name} · ${p.natPos} · ${Math.round(effectiveRating(p, slot, slotY))}`, 'r' + p.number)));
    select.onchange = () => { if (select.value) onTacticsClick(select.value); };
    status.append(select);
}

function renderTactics() {
    const team = tacticsTeam;
    const squad = getSquad(team);
    const players = getSquadPlayers(team);
    const byNum = Object.fromEntries(players.map(p => [p.number, p]));
    const slots = gameFormat().shapes[squad.formation];

    $('tactics-formation').value = squad.formation;
    renderStyleButtons('tactics-style', squad.style, style => { squad.style = style; renderTactics(); });
    setText('tactics-style-hint', (STYLES[squad.style] || STYLES.balance).hint);
    const pattern = attackPattern(team, squad.lineup.map(n => byNum[n]).filter(Boolean));
    const identity = $('tactics-pattern');
    identity.hidden = !isRealistic();
    identity.innerHTML = `<strong>Почерк команды · ${pattern.title}</strong><span>${pattern.hint}</span>`;
    const line = LINES[squad.line] ? squad.line : 'mid';
    renderChoiceButtons('tactics-line', LINES, line, l => { squad.line = l; renderTactics(); });
    setText('tactics-line-hint', LINES[line].hint);
    const profile=selectedProfile(team,byNum,slots);
    setText('tactics-strength',profile.strength.toFixed(1));
    $('tactics-profile').innerHTML=teamDimensionsHtml(profile.phases);

    const sel = tacticsSelection;
    renderCoachBoard(squad, byNum, slots, sel);
    $('tactics-lineup').innerHTML = squad.lineup.map((num, i) => byNum[num]
        ? playerRowHtml(byNum[num], { slot: slots[i][0], slotY: slots[i][2], key: `l${i}`, selected: sel && sel.key === `l${i}` })
        : `<div class="tactics-player empty" data-key="l${i}"><span class="tp-slot">${slots[i][0]}</span><span class="tp-name muted">— пусто —</span></div>`).join('');

    const inLineup = new Set(squad.lineup);
    const order = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    $('tactics-reserves').innerHTML = players.filter(p => !inLineup.has(p.number))
        .sort((a, b) => order[a.natPos] - order[b.natPos] || b.rating - a.rating)
        .map(p => playerRowHtml(p, { key: `r${p.number}`, selected: sel && sel.key === `r${p.number}` })).join('');

    document.querySelectorAll('#screen-tactics .tactics-player').forEach(el => el.onclick = () => onTacticsClick(el.dataset.key));
    renderRolesCard(squad, byNum, slots);
    WorldPrep.render(squad,byNum,slots,profile);
}

function onTacticsClick(key) {
    const squad = getSquad(tacticsTeam);
    const byNum = Object.fromEntries(getSquadPlayers(tacticsTeam).map(p => [p.number, p]));
    if (!tacticsSelection) {
        tacticsSelection = { key };
        renderTactics();
        return;
    }
    const a = tacticsSelection.key, b = key;
    tacticsSelection = null;
    if (a === b) { renderTactics(); return; }

    const isL = k => k[0] === 'l';
    const val = k => Number(k.slice(1));
    if (isL(a) && isL(b)) {
        [squad.lineup[val(a)], squad.lineup[val(b)]] = [squad.lineup[val(b)], squad.lineup[val(a)]];
    } else if (isL(a) !== isL(b)) {
        const slotIdx = val(isL(a) ? a : b);
        const reserve = byNum[val(isL(a) ? b : a)];
        if (!isAvailable(reserve)) { notify(`${reserve.name} пропускает этот матч: ${absenceText(reserve)}`); renderTactics(); return; }
        squad.lineup[slotIdx] = reserve.number;
    } else {
        renderTactics();
        return;
    }
    if (!hasHumans()) squad.manualLineup = true;
    renderTactics();
}

function initTacticsScreen() {
    $('coach-pitch').onclick = e => {
        const node = e.target.closest('button[data-key]');
        if (!node) return;
        onTacticsClick(node.dataset.key);
        if (tacticsSelection && matchMedia('(max-width: 850px)').matches) {
            $('coach-selection').scrollIntoView({ block: 'nearest' });
        }
    };
    $('tactics-formation').addEventListener('change', e => {
        setFormation(tacticsTeam, e.target.value);
        tacticsSelection = null;
        renderTactics();
    });
    $('btn-auto-lineup').onclick = () => {
        const squad = getSquad(tacticsTeam);
        squad.lineup = autoLineup(tacticsTeam);
        delete squad.manualLineup;
        tacticsSelection = null;
        renderTactics();
    };
    $('btn-tactics-back').onclick = () => { if(tacticsMatch?.world)return WorldCentre.back(); if(state.settings.quickMatch)return openFriendly(); saveGame(); openDashboard(); };
    $('btn-tactics-play').onclick = async () => {
        const squad = getSquad(tacticsTeam);
        if (squad.lineup.filter(n => n !== null).length < gameFormat().size) { notify('В стартовом составе должно быть '+gameFormat().size+' игроков'); return; }
        if(tacticsMatch.world&&!(await WorldPrep.save()))return;
        saveGame();
        // Дерби «Вдвоём»: теперь тактику настраивает второй игрок
        const next = tacticsQueue.shift();
        if (next) { showHandoff(next, () => openTactics(tacticsMatch, next)); return; }
        openMatchScreen(tacticsMatch);
    };
}

// В карьере перед своим матчем — экран тактики, иначе сразу матч
function openMatch(match) {
    const humans = humanTeams().filter(t => match.involves(t));
    if (!humans.length) { openMatchScreen(match); return; }
    tacticsQueue = humans.slice(1);
    if (isDuo()) showHandoff(humans[0], () => openTactics(match, humans[0]));
    else openTactics(match, humans[0]);
}

// «Вдвоём»: экран-заставка «Передайте устройство Игроку N» (чтобы соперник не подсмотрел тактику)
function showHandoff(team, onReady) {
    if (!isDuo()) { onReady(); return; }
    document.querySelector('.handoff')?.remove();
    const i = humanIndex(team) + 1;
    const el = document.createElement('div');
    el.className = `handoff p${i}`;
    el.innerHTML = `<div class="handoff-box">
        <div class="duo-tag p${i}">Игрок ${i}</div>
        <div class="handoff-crest">${crestHtml(team, 'xl')}</div>
        <h2>${team.name}</h2>
        <p>Передайте устройство Игроку ${i}: его очередь готовить состав и тактику.</p>
        <button type="button" class="btn-primary">Я готов →</button>
    </div>`;
    document.body.appendChild(el);
    el.querySelector('button').onclick = () => { el.remove(); onReady(); };
}

// ----- Форма и мораль на экране тактики -----
function moodHtml(p) {
    const fi = formInfo(p);
    const mi = moraleInfo(p.morale ?? MORALE_DEFAULT);
    const fTitle = fi.value === null ? 'Форма: ещё нет матчей' : `Форма: ${fi.label.toLowerCase()} (средняя оценка ${fi.value.toFixed(1)})`;
    return `<span class="tp-form ${fi.cls}" title="${fTitle}">${fi.arrow}</span><span class="tp-morale" title="Мораль: ${mi.label.toLowerCase()} (${p.morale ?? MORALE_DEFAULT})">${mi.icon}</span>`;
}

function teamMoodHtml(team, opp) {
    const side = t => {
        const mi = moraleInfo(teamMorale(t));
        return `<span class="tm-side">${t.name}: <span class="tm-morale ${mi.cls}">${mi.icon} ${mi.label.toLowerCase()} мораль</span> ${teamFormHtml(t)}</span>`;
    };
    return `<div class="tactics-mood">${side(team)}${side(opp)}</div>`;
}

// ----- Капитан, исполнители стандартов и роли игроков стартового состава -----
function renderRolesCard(squad, byNum, slots) {
    const box = $('tactics-roles');
    if (!box) return;
    const xi = squad.lineup.map((num, i) => byNum[num] ? { ...byNum[num], position: slots[i][0], slotY: slots[i][2] } : null).filter(Boolean);
    if (!xi.length) { box.innerHTML = '<div class="muted">Сначала соберите стартовый состав.</div>'; return; }
    squad.roles = squad.roles || {};
    squad.setPieces = squad.setPieces || {};
    squad.attackFocus = squad.attackFocus || {};
    const field = xi.filter(p => p.position !== 'GK');
    const capNum = squad.captain != null && xi.some(p => p.number === squad.captain) ? squad.captain : autoCaptain(xi);
    const capAuto = squad.captain == null || !xi.some(p => p.number === squad.captain);
    const opt = (p, sel, extra = '') => `<option value="${p.number}" ${sel ? 'selected' : ''}>${escapeHtml(p.name)}${extra}</option>`;
    const playerSelect = (attr, key, label, current, auto, sorted, describe) => {
        const off = byNum[current];
        const inactive = off && !field.some(p => p.number === off.number) ? opt(off, true, ' · вне старта') : '';
        return `<label class="tr-field"><span>${label}</span><select ${attr}="${key}">
            <option value="">${auto}</option>${inactive}
            ${sorted.map(p => opt(p, current === p.number, describe(p))).join('')}
        </select></label>`;
    };
    const takerSelect = (kind, label, skillLabel) => {
        const score = p => setPieceAbility(p, kind);
        const candidates = [...field].sort((a, b) => score(b) - score(a));
        const auto = isRealistic() && candidates.length ? `Авто · ${escapeHtml(candidates[0].name)}` : 'Авто';
        return playerSelect('data-sp', kind, label, assignedSetPiece(squad.setPieces, kind), auto, candidates,
            p => ` · ${skillLabel} ${Math.round(score(p))}`);
    };
    const attackSelect = (key, label, skill) => {
        const score = p => setPieceAbility(p, skill);
        return playerSelect('data-attack-focus', key, label, squad.attackFocus[key], 'Авто · по позиции и навыкам',
            [...field].sort((a, b) => score(b) - score(a)), p => ` · ${skill === 'delivery' ? 'пас' : 'удар'} ${Math.round(score(p))}`);
    };
    box.innerHTML = `<div class="tr-grid">
            <label class="tr-field"><span>©️ Капитан</span><select data-captain>
                <option value="" ${capAuto ? 'selected' : ''}>Авто — ${escapeHtml((xi.find(p => p.number === capNum) || {}).name || '—')}</option>
                ${xi.map(p => opt(p, !capAuto && p.number === capNum, p.age ? ` · ${p.age} лет` : '')).join('')}
            </select></label>
            ${takerSelect('corner', 'Угловые', 'пас')}
            ${takerSelect('direct', 'Штрафные · прямой удар', 'удар')}
            ${takerSelect('delivery', 'Штрафные · подача и розыгрыш', 'пас')}
            ${takerSelect('penalty', 'Пенальти', 'удар')}
        </div>
        <p class="tr-note muted">Если исполнителя нет на поле, игра подберёт замену. Назначенный пенальтист начинает серию, если остался на поле.</p>
        <h3 class="tr-subheading">Игра в атаке</h3>
        <div class="tr-grid">
            ${attackSelect('creator', 'Чаще создаёт моменты', 'delivery')}
            ${attackSelect('finisher', 'Чаще завершает атаки с игры', 'direct')}
        </div>
        <p class="tr-note muted">Приоритет влияет на выбор игрока для паса или удара. В каждой атаке учитываются его позиция и действия партнёров.</p>
        <h3 class="tr-subheading">Роли в схеме</h3>
        <div class="tr-roles">${xi.map(p => {
            const roles = rolesFor(p.position);
            const cur = squad.roles[p.number] && roles[squad.roles[p.number]] ? squad.roles[p.number] : '';
            const auto = autoRole(p, p.slotY);
            const shown = cur || auto;
            return `<div class="tr-role"><span class="tp-slot">${p.position}</span><span class="tr-name">${escapeHtml(p.name)}${p.number === capNum ? ' <b class="tr-c">C</b>' : ''}</span>
                <select data-role="${p.number}" title="${escapeHtml(roles[shown].hint)}">
                    <option value="">Авто — ${roles[auto].label}</option>
                    ${Object.entries(roles).map(([k, r]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${r.label}</option>`).join('')}
                </select><small class="muted">${roles[shown].hint}</small></div>`;
        }).join('')}</div>`;
    const capName = (xi.find(p => p.number === capNum) || {}).name;
    setText('tactics-roles-peek', capName ? `· капитан ${capName}` : '');
    box.querySelector('[data-captain]').onchange = e => { squad.captain = e.target.value ? Number(e.target.value) : null; renderTactics(); };
    box.querySelectorAll('[data-sp]').forEach(s => s.onchange = () => {
        squad.setPieces[s.dataset.sp] = s.value ? Number(s.value) : null;
    });
    box.querySelectorAll('[data-attack-focus]').forEach(s => s.onchange = () => {
        if (s.value) squad.attackFocus[s.dataset.attackFocus] = Number(s.value);
        else delete squad.attackFocus[s.dataset.attackFocus];
    });
    box.querySelectorAll('[data-role]').forEach(s => s.onchange = () => {
        if (s.value) squad.roles[s.dataset.role] = s.value; else delete squad.roles[s.dataset.role];
        renderTactics();
    });
}

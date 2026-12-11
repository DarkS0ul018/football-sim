// ===== КОРЗИНЫ, КВОТЫ И ПУТЬ ПО СЕТКЕ ЕВРОКУБКОВ =====

function renderEuroPots(box) {
    box.hidden = !isUcl();
    if (box.hidden) return;
    const { euroCup = 'ucl', euroDraw = 'classic', euroDrawData } = state.settings;
    const strict = euroDraw === 'realistic';
    const season = euroDrawData?.season || EURO_DRAW_SEASON;
    const byId = new Map(state.teams.map(team => [team.id, team]));
    const pots = euroDrawData?.pots ? euroDrawData.pots.map(pot => pot.map(id => byId.get(id))) : euroDrawPots(state.teams, euroCup, euroDraw);
    const counts = new Map();
    const codeOf = team => {
        const code = euroDrawData?.associations?.[team.id] || euroAssociation(team.name, euroDraw);
        return code.startsWith('X:') ? '—' : code;
    };
    for (const team of state.teams) {
        const code = codeOf(team);
        counts.set(code, (counts.get(code) || 0) + 1);
    }
    const sorted = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
    const rule = euroCup === 'uecl' ? 'По одному сопернику из каждой корзины, три матча дома и три в гостях.'
        : 'По два соперника из каждой корзины. С одним клуб играет дома, с другим в гостях.';
    box.innerHTML = `<summary>Корзины и ${strict ? 'квоты' : 'участники'} <small>${strict ? `Реалистичная · ${escapeHtml(season)}` : 'Текущая'}</small></summary>
        <p class="euro-draw-note">${rule}${strict ? ' На общем этапе исключены пары одной ассоциации и допускается до двух соперников от каждой другой.' : ''}</p>
        <div class="euro-pot-grid">${pots.map((pot, i) => `<section class="euro-pot">
            <h3>Корзина ${i + 1}</h3><ul>${pot.map(team => `<li>${crestHtml(team, 'xs')}
                <span>${escapeHtml(team.name)}</span><small>${escapeHtml(codeOf(team))}</small></li>`).join('')}</ul></section>`).join('')}</div>
        <details class="euro-quota-list"><summary>${strict ? `Квоты общего этапа · ${escapeHtml(season)}` : 'Участники по ассоциациям'}</summary>
            <ul>${sorted.map(([code, count]) => `<li><span>${code === '—' ? 'Прочие' : escapeHtml(code)}</span> <b>${count}</b></li>`).join('')}</ul>
        </details>${strict && state.teams.some(team => state.rosters?.[team.name]?.[0]?.name.startsWith(`${team.name} №`))
        ? '<p class="euro-draw-note">Для клубов без заявок в базе используются игровые составы.</p>' : ''}`;
}

const EURO_ROUTE_ROUNDS = ['1/8 финала', '1/4 финала', 'Полуфинал', 'Финал'];

function euroPairName(match) { return `${match.team1.name} — ${match.team2.name}`; }

function euroBranchClubs(byRound, round, slot) {
    const match = byRound.get(round)?.[slot];
    if (match) return match.winner ? [match.winner.name] : [match.team1.name, match.team2.name];
    if (round === 0) return [];
    return [0, 1].flatMap(branch => euroBranchClubs(byRound, round - 1, slot * 2 + branch));
}

function euroTeamRoute(team, ranking, byRound) {
    const place = ranking.indexOf(team.id) + 1;
    if (place > 24) return { place, rows: [{ title: 'Общий этап', text: 'Не прошла в плей-офф' }] };
    const playoff = byRound.get(-1) || [];
    const playoffSlot = playoff.findIndex(match => match.involves(team));
    const first = byRound.get(0) || [];
    const firstSlot = first.findIndex(match => match.involves(team));
    const rows = [];
    const strict = state.settings.euroDraw === 'realistic';
    const half = firstSlot >= 0 ? Number(firstSlot >= 4) : (strict && playoffSlot >= 0 ? playoffSlot % 2 : null);
    const halfLabel = half === null ? '' : (half === 0 ? 'Левая половина сетки' : 'Правая половина сетки');
    const addMatch = (title, match) => {
        const homeSlot = match.team1 === team;
        const opponent = homeSlot ? match.team2 : match.team1;
        const score = match.aggregateScore;
        const display = values => homeSlot ? `${values.t1}:${values.t2}` : `${values.t2}:${values.t1}`;
        const outcome = match.isFinished
            ? ` · ${display(score)}${match.penalties.kicks.length ? ` (пен. ${display(match.penalties)})` : ''} · ${match.winner === team ? 'победа' : 'поражение'}`
            : '';
        rows.push({ title, text: `${opponent.name}${outcome}`, match });
    };
    if (playoffSlot >= 0) {
        const match = playoff[playoffSlot];
        addMatch('Стыковой раунд', match);
        if (match.isFinished && match.winner !== team) return { place, halfLabel, rows };
    }
    if (firstSlot < 0) {
        const band = place < 9 ? 3 - Math.floor((place - 1) / 2) : Math.floor(playoffSlot / 2);
        const teamAt = i => state.teams.find(t => t.id === ranking[i])?.name;
        const next = place < 9
            ? playoff.slice(2 * band, 2 * band + 2).map(match => match.winner?.name || `победитель пары ${euroPairName(match)}`)
            : [teamAt(6 - 2 * band), teamAt(7 - 2 * band)];
        if (next.length) rows.push({ title: '1/8 финала', text: next.join(' или ') });
        return { place, halfLabel, rows };
    }
    for (let round = 0; round < EURO_ROUTE_ROUNDS.length; round++) {
        const slot = Math.floor(firstSlot / 2 ** round);
        const match = byRound.get(round)?.[slot];
        const title = EURO_ROUTE_ROUNDS[round];
        if (match) {
            addMatch(title, match);
            if (match.isFinished && match.winner !== team) break;
        } else {
            const neighbor = Math.floor(firstSlot / 2 ** (round - 1)) ^ 1;
            const prior = byRound.get(round - 1)?.[neighbor];
            const candidates = euroBranchClubs(byRound, round - 1, neighbor);
            const text = prior?.winner?.name || (prior ? `Победитель пары ${euroPairName(prior)}`
                : round === 3 ? `Победитель ${half === 0 ? 'правой' : 'левой'} половины сетки`
                    : `Возможные соперники — ${candidates.join(', ')}`);
            rows.push({ title, text });
        }
    }
    return { place, halfLabel, rows };
}

function renderEuroPath() {
    const box = $('dashboard-euro-path');
    box.hidden = !isUcl();
    if (box.hidden) return;
    const ranking = state.uclRanking;
    const previous = box.dataset.slot === currentSlotId ? box.querySelector('select')?.value : undefined;
    box.dataset.slot = currentSlotId;
    const bands = EURO_PATH_BANDS.map(band => `<li><span>${9 + 2 * band}–${10 + 2 * band} против ${23 - 2 * band}–${24 - 2 * band}</span>
        <small>Победители играют с ${7 - 2 * band}–${8 - 2 * band} местами</small></li>`).join('');
    const rules = `<p class="euro-draw-note">Места 1–8 выходят в 1/8 финала, места 9–24 играют стыки, места 25–36 завершают турнир.</p>
        <ul class="euro-path-bands">${bands}</ul>`;
    box.innerHTML = '<summary>Путь по сетке плей-офф</summary>' + rules;
    if (!ranking) return;
    const rankedTeams = ranking.map(id => state.teams.find(team => team.id === id));
    const byRound = new Map(state.tournamentHistory.map(round => [round.roundIndex, round.matches]));
    box.insertAdjacentHTML('beforeend', `<label class="euro-route-team">Команда
        <select>${rankedTeams.map((team, i) => `<option value="${team.id}">${i + 1}. ${escapeHtml(team.name)}</option>`).join('')}</select>
        </label><div class="euro-route-result"></div>`);
    const select = box.querySelector('select');
    select.value = previous ?? String(state.userTeam?.id ?? rankedTeams[0].id);
    const update = () => {
        const team = rankedTeams.find(t => t.id === Number(select.value));
        const { place, halfLabel, rows } = euroTeamRoute(team, ranking, byRound);
        box.querySelector('.euro-route-result').innerHTML = `<p>${place}-е место на общем этапе${halfLabel ? ` · ${halfLabel}` : ''}</p>
            <ol>${rows.map(row => `<li><b>${row.title}</b>${row.match?.isFinished
                ? `<button type="button" class="btn-secondary"${reportAttr(row.match)}>${escapeHtml(row.text)}</button>`
                : `<span>${escapeHtml(row.text)}</span>`}</li>`).join('')}</ol>`;
    };
    select.onchange = update;
    update();
}

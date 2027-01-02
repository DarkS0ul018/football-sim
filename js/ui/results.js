// ===== ЭКРАН РЕЗУЛЬТАТОВ: путь к победе, награды, достижения =====


function calculateTournamentAwards() {
    const players = Object.values(playerStats).filter(p => p.matches > 0);
    const best = (score, list = players) => [...list].sort((a, b) => score(b) - score(a))[0] || null;

    const playedTeams = state.teams.filter(t => t.stats.played > 0);

    return {
        bestPlayer: best(p => p.goals + p.assists),
        topScorer: allTimeLeaders({ players }, 'goals', 1)[0] || null,
        topAssister: allTimeLeaders({ players }, 'assists', 1)[0] || null,
        bestAttack: [...playedTeams].sort((a, b) => b.stats.gf - a.stats.gf)[0] || null,
        bestDefense: [...playedTeams].sort((a, b) => a.stats.ga / a.stats.played - b.stats.ga / b.stats.played)[0] || null
    };
}

function awardCard(icon, title, name, teamText, stat) {
    return `<div class="award-card">
        <span class="award-icon">${icon}</span>
        <div class="award-title">${title}</div>
        <div class="award-player">${escapeHtml(name)}</div>
        <div class="award-team">${teamText || ''}</div>
        <div class="award-stat">${stat}</div>
    </div>`;
}

function renderTournamentAwards() {
    const a = calculateTournamentAwards();
    const playerTeam = p => { const t = p && getTeamById(p.teamId); return t ? teamLabel(t) : ''; };
    $('tournament-awards').innerHTML = [
        a.bestPlayer && (a.bestPlayer.goals || a.bestPlayer.assists) && awardCard('★', 'Лидер по голам и передачам', a.bestPlayer.name, playerTeam(a.bestPlayer), `Голы ${a.bestPlayer.goals} · передачи ${a.bestPlayer.assists}`),
        a.topScorer && awardCard('⚽', 'Лучший бомбардир', a.topScorer.name, playerTeam(a.topScorer), `Голы ${a.topScorer.goals}`),
        a.topAssister && awardCard('🎯', 'Лучший ассистент', a.topAssister.name, playerTeam(a.topAssister), `Голевые передачи ${a.topAssister.assists}`),
        a.bestAttack && awardCard('🔥', 'Лучшая атака', a.bestAttack.name, '', `Забито ${a.bestAttack.stats.gf} за ${a.bestAttack.stats.played} игр`),
        a.bestDefense && awardCard('🛡️', 'Лучшая защита', a.bestDefense.name, '', `${(a.bestDefense.stats.ga / a.bestDefense.stats.played).toFixed(2)} пропущено за матч`)
    ].filter(Boolean).join('');
}

function renderTournamentPath() {
    $('tournament-path').innerHTML = state.tournamentHistory.map(r => `
        <section class="outcome-round">
            <h4>${escapeHtml(r.round)}</h4>
            ${r.matches.map(m => {
                const agg = m.aggregateScore;
                const info = [
                    m.isThirdPlace && 'Матч за третье место',
                    m.legs === 2 && `По матчам ${m.leg1.t1}:${m.leg1.t2}, ${m.leg2.t1}:${m.leg2.t2}`,
                    m.penalties.kicks.length && `Пенальти ${m.penalties.t1}:${m.penalties.t2}`
                ].filter(Boolean).join(' · ');
                return `<button class="outcome-match" type="button"${reportAttr(m)}${m.isFinished ? '' : ' disabled'}>
                    <span>${teamLabel(m.team1)}</span><b>${agg.t1}:${agg.t2}</b><span>${teamLabel(m.team2)}</span>
                    ${info ? `<small>${info}</small>` : ''}
                </button>`;
            }).join('')}
        </section>`).join('');
}

function outcomeBrandHtml({ id, name }) {
    return `<span class="competition-mark" aria-hidden="true">${homeCompetitionMark(id)}</span><span>${escapeHtml(name)}</span>`;
}

// ----- «Вдвоём»: итог дуэли -----
// Кто выше: чемпион > финалист > дальше в плей-офф > выше в таблице
function duoRank(team) {
    if (state.champion && state.champion.id === team.id) return 1000;
    const rounds = state.tournamentHistory.filter(r => r.matches.some(m => m.involves(team)));
    const deepest = rounds.length ? Math.max(...rounds.map(r => r.roundIndex)) + 10 : 0;
    const table = sortGroup([...(state.groups.find(g => g.some(t => t.id === team.id)) || state.teams)]);
    const place = table.findIndex(t => t.id === team.id) + 1;
    return deepest * 100 + (100 - place) + team.stats.points / 1000;
}

function renderDuoCard() {
    const card = $('career-card');
    const [a, b] = humanTeams();
    if (!a || !b) { card.style.display = 'none'; return; }
    const ra = duoRank(a), rb = duoRank(b);
    const winner = ra === rb ? null : (ra > rb ? a : b);
    // Очные встречи: все этапы
    const all = [...(state.groupMatches || []), ...state.matches, ...state.tournamentHistory.flatMap(r => r.matches)];
    const h2h = [...new Set(all)].filter(m => m.isFinished && m.involves(a) && m.involves(b));
    const side = (t, res) => {
        const r = getUserResult(t);
        return `<div class="duo-side ${winner === t ? 'win' : ''}">
            <span class="duo-tag p${humanIndex(t) + 1}">${humanLabel(t)}</span>
            <div class="duo-crest">${crestHtml(t, 'xl')}</div>
            <div class="duo-name">${t.name}</div>
            <div class="duo-res">${r ? r.text : ''}</div>
            <div class="muted">${t.stats.won}-${t.stats.drawn}-${t.stats.lost} · мячи ${t.stats.gf}:${t.stats.ga}</div>
        </div>`;
    };
    card.querySelector('h3').textContent = 'Итог дуэли';
    $('career-result').innerHTML = `
        <div class="duo-verdict">${winner ? `🏆 Побеждает ${humanLabel(winner)} — «${winner.name}»` : 'Ничья в дуэли — одинаковый результат'}</div>
        <div class="duo-board">${side(a)}<div class="duo-vs">VS</div>${side(b)}</div>
        <div class="duo-h2h"><b>Личные встречи</b>${h2h.length ? h2h.map(m => {
            const g = m.aggregateScore;
            return `<div>${teamLabel(m.team1)} ${g.t1}:${g.t2}${m.penalties.kicks.length ? ` (пен. ${m.penalties.t1}:${m.penalties.t2})` : ''} ${teamLabel(m.team2)} <small class="muted">${m.roundName}</small></div>`;
        }).join('') : '<div class="muted">Команды не встретились</div>'}</div>`;
    $('btn-next-season').style.display = 'none';
    card.style.display = 'block';
}

// ----- Карьера за сборную: история всех турниров сборных и следующий турнир -----
// Выбор следующего турнира: только те, где играет эта сборная
function openNextNationTournament(teamName) {
    const cups = HOME_CUPS.filter(c => c.nations && NATION_CUPS[c.type].names.includes(teamName));
    if (!cups.length) { notify('Эта сборная больше не участвует в турнирах — добавьте её в редакторе'); return; }
    openHomeSheet(`Следующий турнир · ${teamName}`, [
        ...cups.map(c => ({ icon: c.icon, title: c.title, text: homeCupSubtitle(c), run: () => startNationCareer(c, teamName) })),
        { icon: '🔁', title: 'Сменить сборную', text: 'Выбрать другую команду', minor: true, run: () => openModeSheet('career') }
    ]);
}

function startNationCareer(cup, teamName) {
    applyHomePreset(cup, 'career');
    if(state.settings?.smallTournament)setTournamentSize(state.settings.formatSize);
    const settings = readSettings();
    startNewSlot();
    const pool = pickRandomTeams(settings.teamType, getTeamsData(settings.teamType).names.length);
    startTournament(settings, trimPool(pool, [teamName], settings.count), teamName);
}

function renderCareerCard() {
    const card = $('career-card');
    if (isDuo()) { renderDuoCard(); return; }
    if (!isCareer() || !state.userTeam || state.settings.stageOnly) { card.style.display = 'none'; return; }
    const team = state.userTeam;
    const nation = isNationCareer();
    card.querySelector('h3').textContent = nation ? 'Карьера сборной' : 'Моя карьера';
    renderClubPanel($('career-result'), [careerProfile(team, false, state.settings.seriesId)]);
    const btn = $('btn-next-season');
    btn.style.display = state.settings.seriesId ? 'none' : '';
    btn.querySelector('.btn-text').textContent = nation ? 'Следующий турнир за «' + team.name + '» →' : 'Следующий сезон →';
    btn.onclick = nation ? () => openNextNationTournament(team.name) : openTransferWindow;
    card.style.display = 'block';
}

function showResults(champion) {
    state.champion = champion;
    if (!state.settings.seriesId) clearSave();
    playSound('whistle-end');

    const brand = tournamentIdentity();
    $('screen-results').dataset.brand = brand.id;
    $('tournament-outcome-brand').innerHTML = outcomeBrandHtml(brand);
    setHtml('champion-name', crestHtml(champion, 'xl') + ' ' + escapeHtml(champion.name));
    const isLeague = state.settings.mode === 'league';
    $('tournament-path-card').style.display = isLeague || state.settings.stageOnly ? 'none' : 'block';
    renderTournamentPath();
    const seriesSaved = renderSeriesResult();
    if (seriesSaved && !state.settings.stageOnly) recordTournamentInHall(champion);
    renderPodium(champion);

    $('teams-stats').innerHTML = [...state.teams].sort((a, b) => b.stats.points - a.stats.points).map(t => `
        <tr data-team-id="${t.id}" style="${userRowStyle(t.id)}">
            <td>${teamLabel(t)} ${!state.settings.stageOnly && t.id === champion.id ? '👑' : ''}</td>
            <td>${t.stats.played}</td><td>${t.stats.won}</td><td>${t.stats.points}</td><td>${t.stats.gf}-${t.stats.ga}</td>
        </tr>`).join('');

    renderFullScorers();
    $('tournament-awards').closest('.card').hidden = !!state.settings.stageOnly;
    if (state.settings.stageOnly) $('season-awards')?.remove();
    else {
        renderTournamentAwards();
        renderSeasonAwards();
        achOnTournament(champion);
        recordCareerSeason();
        museumRecord();
    }
    renderCareerCard();
    renderWhatsNext();
    renderChronicleButton();
    renderAchievements();
    showScreen('results');
    $('trophy-ceremony')?.remove();
    if(!state.settings.stageOnly&&champion&&typeof trophyNight==='function'){
        const button=document.createElement('button');
        button.type='button';button.id='trophy-ceremony';button.className='btn-secondary';
        button.textContent='Вручение трофея';
        button.onclick=()=>trophyNight([[state.settings.title||'Победитель турнира',champion]]);
        $('champion-name').after(button);
    }
}

// ----- «Что дальше» после отдельного турнира: следующий сезон, цикл сборных, серия -----
function renderWhatsNext() {
    const card = $('next-card');
    if (!card) return;
    const st = state.settings;
    if (st.seriesId || st.stageOnly) { card.style.display = 'none'; return; }
    const user = state.userTeam ? state.userTeam.name : null;
    const mode = isCareer() ? 'career' : (isDuo() ? 'duo' : 'simulator');
    const nationCup = typeof NATION_CUPS !== 'undefined' && NATION_CUPS[st.teamType];
    let tileId = null;
    try { tileId = localStorage.getItem('footballSimPro.lastTile'); } catch (e) { /* ignore */ }
    const tile = HOME_CUPS.find(c => c.id === tileId);
    const opts = [];
    if (st.smallTournament) opts.push({id:'small',icon:'↻',title:'Новый турнир '+st.formatSize+'×'+st.formatSize,text:'Изменить участников и правила или повторить розыгрыш'});
    const classic = !st.smallTournament;
    if (classic && nationCup && mode !== 'duo') {
        const next = HOME_SERIES_SUBS.nations;
        opts.push({ id: 'nations', icon: '🌍', title: 'Продолжить цикл сборных', text: next });
    }
    if (classic && st.euroCup === 'ucl' && mode !== 'duo') opts.push({ id: 'ucl', icon: '★', title: 'Лига чемпионов по сезонам', text: 'Отборочные стыки, общий этап, плей-офф — сезон за сезоном' });
    if (classic && st.teamType === 'russia' && (st.originalMode || st.mode) === 'league' && mode !== 'duo')
        opts.push({ id: 'rpl', icon: '🏟️', title: 'РПЛ: сезон по календарю', text: 'Чемпионат и Кубок, вылет и стыки, Суперкубок и еврокубки для лучших' });
    if (classic && tile && mode === 'simulator') opts.push({ id: 'again', icon: '🔁', title: `Следующий сезон: ${tile.title}`, text: 'Новая жеребьёвка, рекорды и музей сохраняются' });
    if (!opts.length) { card.style.display = 'none'; return; }
    card.innerHTML = `<div class="hr-label">Что дальше</div>
        <div class="next-opts">${opts.map(o => `<button type="button" class="next-opt" data-next="${o.id}"><span class="no-icon">${o.icon}</span><span><b>${escapeHtml(o.title)}</b><small class="muted">${escapeHtml(o.text)}</small></span></button>`).join('')}</div>`;
    card.style.display = '';
    card.querySelectorAll('[data-next]').forEach(b => b.onclick = () => {
        const id = b.dataset.next;
        if (id === 'small') {
            setTournamentSize(st.formatSize);
            setSelect('team-type',st.teamType);
            onTeamTypeChange();
            setSelect('tournament-mode',st.originalMode||st.mode);
            setSelect('team-count',st.count);
            setSelect('game-mode',mode);
            setSelect('group-legs',st.groupLegs);
            setSelect('playoff-legs',st.playoffLegs);
            setSelect('playoff-size',st.playoffSize);
            setSelect('team-pick',st.teamPick);
            setSelect('sim-mode',st.simMode);
            validateSettings();
            showScreen('setup');
            return;
        }
        if (id === 'again') { startHomePreset(tile, 'simulator'); return; }
        if (id === 'ucl') { beginSeries('euro', mode, user); return; }
        if (id === 'rpl') { beginSeries('rpl', mode, user); return; }
        if (id === 'nations') {
            // Следующий турнир цикла — другой: после ЧМ — ЧЕ (а для Америки — Кубок Америки), после них — ЧМ
            const s = createSeries('nations', mode, user && confedOf(user) ? user : null);
            const index=({unl:1,euro:2,copa:3,worldcup:0})[st.teamType]??0;
            s.year=[2027,2028,2028,2029][index];
            startInternationalCycle(s,index);
            if(st.nextDivisions) s.nextDivisions=st.nextDivisions;
            if (writeSeries(s)) openSeries();
        }
    });
}

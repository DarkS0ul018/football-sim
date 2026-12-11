// ===== ПРОТОКОЛ МАТЧА: авторы голов и передач, удаления, лучший игрок =====
// Данные пишет движок в сам матч (m.goals, m.reds, m.motms — см. recordProtocol в engine.js),
// поэтому протокол есть у любого сыгранного матча: живого, быстрого и досчитанного автоматически.

// Фамилия — для компактных строк («Холанд 23', 67'»)
function shortName(name) {
    const parts = String(name || '').trim().split(/\s+/);
    return parts.length > 1 ? parts.slice(1).join(' ') : parts[0];
}

// Авторы голов одной команды: игрок и его минуты (в паре — с пометкой игры)
function scorersOf(m, s, { short = true } = {}) {
    const goals = (m.goals || []).filter(g => g.s === s).sort(compareProtocolEvents);
    const byPlayer = new Map();
    goals.forEach(g => {
        const key = g.p;
        const mark = `${protocolMinute(g)}${g.pen ? ' (п)' : ''}${m.legs === 2 ? `<sup>${g.leg}</sup>` : ''}`;
        byPlayer.set(key, [...(byPlayer.get(key) || []), mark]);
    });
    return [...byPlayer.entries()].map(([p, mins]) => `${short ? shortName(p) : p} ${mins.join(', ')}`);
}

function protocolMinute(event) { return `${event.min}${event.plus ? '+' + event.plus : ''}′`; }
function compareProtocolEvents(a, b) { return a.leg - b.leg || a.min - b.min || (a.plus || 0) - (b.plus || 0); }

// Блок под счётом в карточке результата: слева голы хозяев, справа гостей
function scorersMiniHtml(m) {
    if (!m.isFinished || !(m.goals && m.goals.length)) return '';
    const left = scorersOf(m, 1), right = scorersOf(m, 2);
    return `<div class="mini-scorers"><div>${left.map(x => `<span>⚽ ${x}</span>`).join('')}</div><div>${right.map(x => `<span>${x} ⚽</span>`).join('')}</div></div>`;
}

// Полный протокол — окно поверх экрана
function openMatchReport(m) {
    if (!m || !m.isFinished || matchReplay) return;
    document.querySelector('.report-overlay')?.remove();
    const trigger = document.activeElement;
    const agg = m.aggregateScore;
    const legs = m.legs === 2 ? [1, 2] : [1];
    const legScore = leg => (leg === 1 && m.legs === 2 ? m.leg1 : (leg === 2 ? m.leg2 : agg));
    const legHome = leg => (m.legs === 2 && leg === 2 ? m.team2 : m.team1);
    const clips = [];
    const replayButton = (entry, score = null) => {
        const clip = protocolReplay(m, entry, score);
        if (!clip) return '';
        const index = clips.push(clip) - 1;
        const label = `Повтор · ${protocolMinute(entry)} · ${entry.p || clip.label}`;
        return `<button type="button" class="broadcast-clip-button rp-replay" data-protocol-replay="${index}" aria-label="${escapeHtml(label)}">▶ Повтор</button>`;
    };

    const legBlock = leg => {
        const score = { t1: 0, t2: 0 };
        const events = [
            ...(m.goals || []).map(entry => ({ entry, kind: 'goal' })),
            ...(m.reds || []).map(entry => ({ entry, kind: 'red' })),
            ...(m.replayMoments || []).map(entry => ({ entry, kind: 'moment' }))
        ].filter(({ entry }) => entry.leg === leg).sort((a, b) => compareProtocolEvents(a.entry, b.entry));
        const items = events.flatMap(({ entry, kind }) => {
            if (kind === 'red') return [{ entry, html: `🟥 <b>${escapeHtml(entry.p)}</b> <span class="muted">удаление</span>` }];
            if (kind === 'moment') {
                const button = replayButton(entry);
                return button ? [{ entry, html: `🎬 <b>${escapeHtml(entry.label)}</b>${entry.p ? `<small>${escapeHtml(entry.p)}</small>` : ''}${button}` }] : [];
            }
            score[entry.s === 2 ? 't2' : 't1']++;
            const detail = entry.type !== 'penalty' && SHOT_TYPE_LABELS[entry.type];
            const html = `⚽ <b>${escapeHtml(entry.p)}</b>${entry.pen ? ' <span class="muted">(пен.)</span>' : ''}
                ${entry.a ? `<small>${assistLabel(entry.sp)}: ${escapeHtml(entry.a)}</small>` : ''}
                ${detail ? `<small>${escapeHtml(detail)}</small>` : ''}${replayButton(entry, { ...score })}`;
            return [{ entry, html }];
        });
        const sc = legScore(leg);
        const head = m.legs === 2
            ? `<div class="rp-leg">${leg}-й матч · дома ${escapeHtml(legHome(leg).name)} · <b>${sc.t1}:${sc.t2}</b></div>` : '';
        const rows = items.length ? items.map(i => `
            <div class="rp-row ${i.entry.s === 1 ? 'home' : 'away'}">
                <div class="rp-side">${i.entry.s === 1 ? i.html : ''}</div>
                <div class="rp-min">${escapeHtml(protocolMinute(i.entry))}</div>
                <div class="rp-side">${i.entry.s === 2 ? i.html : ''}</div>
            </div>`).join('') : '<div class="muted rp-empty">Без голов</div>';
        return head + rows;
    };

    // Лучший игрок: в паре из двух матчей — лучший каждой игры
    const motmItem = x => `<span>${m.legs === 2 ? `${x.leg}-й матч: ` : ''}<b>${escapeHtml(x.p)}</b> ${crestHtml(x.s === 1 ? m.team1 : m.team2, 'xs')} <span class="rp-rate ${ratingClass(x.r)}">${x.r.toFixed(1)}</span></span>`;
    const motms = (m.motms || []).slice().sort((a, b) => a.leg - b.leg);
    const motmHtml = motms.length ? `<div class="rp-motm">⭐ Лучший игрок${m.legs === 2 ? ' по играм' : ''}: ${motms.map(motmItem).join('<span class="muted">·</span>')}</div>` : '';
    const pens = m.penalties.kicks.length ? `<div class="rp-pens">Серия пенальти: <b>${m.penalties.t1}:${m.penalties.t2}</b></div>` : '';
    const notes = [m.extraTime ? 'дополнительное время' : '', m.isAutoSimulated ? 'досчитан автоматически' : ''].filter(Boolean).join(' · ');
    const timeline = legs.map(legBlock).join('');
    const chanceLegs = Object.keys(m.chanceLines || {});

    const el = document.createElement('div');
    el.className = 'report-overlay';
    const brand = matchCompetitionIdentity(m);
    el.dataset.brand = brand.id;
    el.innerHTML = `<div class="report-box" role="dialog" aria-modal="true" aria-label="Протокол матча">
        <button type="button" class="report-close" aria-label="Закрыть протокол">✕</button>
        <div class="outcome-brand">${outcomeBrandHtml(brand)}</div>
        <div class="rp-round">${escapeHtml(m.roundName)}${m.isFinal ? ' · финал' : ''}</div>
        <div class="rp-score">
            <div class="rp-team">${crestHtml(m.team1, 'lg')}<span>${escapeHtml(m.team1.name)}</span></div>
            <div class="rp-num">${agg.t1}:${agg.t2}${m.legs === 2 ? '<small>по сумме</small>' : ''}</div>
            <div class="rp-team">${crestHtml(m.team2, 'lg')}<span>${escapeHtml(m.team2.name)}</span></div>
        </div>
        ${pens}
        ${matchOutcomeNumbers(m)}
        ${notes ? `<div class="muted rp-notes">${notes}</div>` : ''}
        ${clips.length > 1 ? `<div class="rp-replay-all"><button type="button" class="broadcast-clip-button" data-protocol-replay="all">▶ Все повторы · ${clips.length}</button></div>` : ''}
        <div class="rp-timeline">${timeline}</div>
        ${chanceLegs.length ? `<details class="player-chances"><summary>Моменты игроков${m.legs === 2
            ? chanceLegs.length === 2 ? ' · оба матча' : ` · ${escapeHtml(chanceLegs[0])}-й матч` : ''}</summary><div class="player-chances-body"></div></details>` : ''}
        ${motmHtml}
        ${!(m.goals || []).length && !(m.motms || []).length ? '<div class="muted">Подробностей нет: матч сыгран в старой версии игры.</div>' : ''}
    </div>`;
    const chanceDetails = el.querySelector('.player-chances');
    chanceDetails?.addEventListener('toggle', () => {
        const content = chanceDetails.querySelector('.player-chances-body');
        if (chanceDetails.open && !content.firstElementChild) renderPlayerChances(content, m, sumMatchChances(m));
    });
    const close = () => { el.remove(); trigger?.focus({ preventScroll: true }); };
    el.addEventListener('click', e => {
        if (e.target === el || e.target.closest('.report-close')) { close(); return; }
        const button = e.target.closest('[data-protocol-replay]');
        if (!button) return;
        const index = button.dataset.protocolReplay;
        openMatchReplay(index === 'all' ? clips : [clips[Number(index)]], { report: el, match: m });
    });
    el.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        if (e.key !== 'Tab') return;
        const controls = [...el.querySelectorAll('.report-box :is(button, summary, select, [tabindex="0"])')]
            .filter(control => control.getClientRects().length);
        const first = controls[0], last = controls.at(-1);
        if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
        }
    });
    document.body.appendChild(el);
    el.querySelector('.report-close').focus({ preventScroll: true });
}

// Нажатие на сыгранный матч (результаты тура, сетка, кубок, итоги) открывает протокол.
// Карточки строятся строками HTML, поэтому матч передаётся номером в реестре.
const reportRegistry = [];
function reportIndex(m) {
    let i = reportRegistry.indexOf(m);
    if (i < 0) { reportRegistry.push(m); i = reportRegistry.length - 1; }
    return i;
}
function reportAttr(m) {
    return m && m.isFinished ? ` data-report="${reportIndex(m)}" title="Протокол матча"` : '';
}
document.addEventListener('click', e => {
    const el = e.target.closest('[data-report]');
    if (el) openMatchReport(reportRegistry[Number(el.dataset.report)]);
});

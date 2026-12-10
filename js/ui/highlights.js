// ===== ПОВТОРЫ ТРАНСЛЯЦИИ =====
// Во время живого матча каждая голевая атака записывается покадрово (pitch.js → recordHighlight).
// Для «Быстрого результата» атака восстанавливается по данным движка: цепочка передач, точка удара.

const highlights = { goals: [], sims: [] }; // sims — игры этого матча (для двухматчевых пар их две)
let matchReplay = null;

function resetHighlights() {
    closeMatchReplay(false);
    highlights.goals = [];
    highlights.sims = [];
    const btn = $('btn-highlights');
    if (btn) btn.style.display = 'none';
}

function recordHighlight(sim, ev, frames) {
    const clip = highlights.goals.find(g => g.ev === ev);
    if (clip) {
        Object.assign(clip, { frames, synthetic: false });
        return clip;
    }
    return addGoalClip(sim, ev, frames, { ...sim.score });
}

function addGoalClip(sim, ev, frames, score, synthetic = false) {
    const minute = ev.plus ? `${ev.minute}+${ev.plus}′` : `${ev.minute}′`;
    const label = ev.shotType === 'penalty' ? 'Гол с пенальти' : 'Гол';
    const clip = {
        ev, frames, score, synthetic, leg: sim.leg, side: ev.side, team: ev.team, minute,
        label, player: ev.player?.name, assist: ev.assister ? `${assistLabel(ev.setPiece)} · ${ev.assister.name}` : ''
    };
    highlights.goals.push(clip);
    return clip;
}

function replayForGoal(ev) {
    const clip = highlights.goals.find(g => g.ev === ev);
    if (clip) return clip;
    const sim = highlights.sims.find(s => s.events.includes(ev));
    if (!sim) return null;
    const score = { t1: 0, t2: 0 };
    for (const event of sim.events) {
        if (event.type === 'goal') score[event.side === 'team1' ? 't1' : 't2']++;
        if (event === ev) break;
    }
    return addGoalClip(sim, ev, synthGoalFrames(sim, ev), score, true);
}

function showHighlightsButton() {
    const btn = $('btn-highlights');
    if (!btn) return;
    btn.style.display = highlights.goals.length ? '' : 'none';
    btn.querySelector('.btn-text').textContent = `Обзор голов · ${highlights.goals.length}`;
}

// ----- Восстановление атаки по данным движка (для быстрого результата) -----
function synthGoalFrames(sim, ev) {
    const side = ev.side, opp = otherSide(side);
    const shot = sim.shotLog.find(s => s.side === side && s.minute === ev.minute && ev.player && s.player === ev.player.number && /goal/.test(s.result))
        || { r: 88, y: 50 };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const mine = sim.sides[side].onPitch, theirs = sim.sides[opp].onPitch;
    const byNum = n => mine.find(p => p.number === n) || null;
    const scorer = ev.player ? byNum(ev.player.number) : null;
    const assister = ev.assister ? byNum(ev.assister.number) : null;
    const pick = pos => { const list = mine.filter(p => p.position === pos && p !== scorer && p !== assister); return list[Math.floor(Math.random() * list.length)] || null; };

    // Точки мяча (в координатах «от своих ворот») и кто с мячом
    const steps = shot.penalty
        ? [{ r: 89.5, y: 50, who: scorer }]
        : [
            { r: rnd(30, 42), y: rnd(25, 75), who: pick('DEF') },
            { r: rnd(52, 64), y: rnd(20, 80), who: pick('MID') },
            assister ? { r: rnd(74, 84), y: shot.y < 50 ? rnd(62, 85) : rnd(15, 38), who: assister } : null,
            { r: shot.r, y: shot.y, who: scorer }
        ].filter(Boolean);
    steps.push({ r: 99.6, y: rnd(46, 54), who: null, goal: true });

    const frameAt = st => {
        const ballR = Math.min(st.r, 97);
        const players = [];
        // Атакующие поднимаются за мячом, обороняющиеся отходят к своим воротам
        mine.forEach(p => {
            let r = rel(side, p.baseX), y = p.baseY;
            if (p.position !== 'GK') { r = Math.max(4, Math.min(93, r + (ballR - 45) * 0.55)); y = y * 0.8 + st.y * 0.2; }
            if (p === st.who) { r = st.r; y = st.y; }
            players.push(clipPlayer(p, abs(side, r), y));
        });
        theirs.forEach(p => {
            let r = rel(opp, p.baseX), y = p.baseY;
            if (p.position !== 'GK') { r = Math.max(4, Math.min(60, r * 0.55 + (100 - ballR) * 0.3)); y = y * 0.65 + st.y * 0.35; }
            players.push(clipPlayer(p, abs(opp, r), y));
        });
        return { ball: { x: abs(side, st.r), y: st.y }, holder: st.who ? { teamId: st.who.teamId, number: st.who.number } : null, players };
    };
    // Стартовый кадр — розыгрыш в глубине
    return [frameAt({ r: steps[0].r - 8, y: steps[0].y, who: steps[0].who }), ...steps.map(frameAt)];
}

// Для быстрого результата: восстановить голы, которых нет в записи
function buildHighlightsFromSims(sims) {
    sims.forEach(sim => {
        let t1 = 0, t2 = 0;
        sim.events.filter(e => e.type === 'goal').forEach(ev => {
            if (ev.side === 'team1') t1++; else t2++;
            if (highlights.goals.some(g => g.ev === ev)) return;
            addGoalClip(sim, ev, synthGoalFrames(sim, ev), { t1, t2 }, true);
        });
    });
    highlights.goals.sort((a, b) => (a.leg - b.leg) || (a.ev.minute - b.ev.minute));
}

// Игрок в кадре повтора: где стоит и кто это (чтобы показать его, даже если сейчас его нет на поле)
function clipPlayer(p, x, y) {
    return { id: playerElId(p), x, y, s: p.side, n: p.number, nm: p.name.split(' ').slice(-1)[0], gk: p.position === 'GK' };
}

function openMatchReplay(clips) {
    const playable = clips.filter(clip => clip?.frames?.length > 1);
    if (!playable.length || matchReplay || interludeOn || (matchInProgress && !simStep)) return;
    const overlay = document.createElement('section');
    overlay.className = 'broadcast-replay';
    overlay.dataset.angle = 'top';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'broadcast-replay-title');
    overlay.innerHTML = `<div class="broadcast-replay-card">
        <header class="broadcast-replay-head">
            <div><p id="broadcast-replay-title">Повтор</p><p class="broadcast-replay-counter"></p></div>
            <button type="button" id="btn-replay-fullscreen" aria-pressed="false">⛶</button>
            <button type="button" data-replay="close" aria-label="Закрыть повтор">✕</button>
        </header>
        <div class="broadcast-replay-caption"></div>
        <div class="broadcast-replay-viewport"><div class="football-field broadcast-replay-pitch" aria-hidden="true"></div></div>
        <progress class="broadcast-replay-progress" aria-label="Ход повтора" max="1" value="0"></progress>
        <div class="broadcast-replay-controls">
            <div role="group" aria-label="Эпизод">
                <button type="button" data-replay="prev" aria-label="Предыдущий эпизод">‹</button>
                <button type="button" data-replay="play">Пауза</button>
                <button type="button" data-replay="next" aria-label="Следующий эпизод">›</button>
            </div>
            <div role="group" aria-label="Ракурс повтора">
                <button type="button" data-angle="top" aria-pressed="true">Сверху</button>
                <button type="button" data-angle="behind" aria-pressed="false">Из-за ворот</button>
            </div>
        </div>
    </div>`;
    const trigger = document.activeElement;
    const resume = pauseForReplay();
    const field = overlay.querySelector('.broadcast-replay-pitch');
    for (const mark of $('football-field').querySelectorAll('.field-markings, .pitch-line, .pitch-spot, .goal')) {
        const copy = mark.cloneNode(false);
        copy.classList.remove('net-shake');
        field.append(copy);
    }
    const ball = document.createElement('div');
    ball.className = 'ball';
    field.append(ball);
    matchReplay = { overlay, field, ball, clips: playable, index: 0, trigger, resume, angle: 'top', raf: null, playing: false };
    $('broadcast-frame').inert = true;
    fieldBox().append(overlay);
    updateFullscreenControls();
    if (!isFieldFullscreen()) fieldBox().scrollIntoView({ block: 'nearest' });
    overlay.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const run = matchReplay;
        if (button.id === 'btn-replay-fullscreen') toggleFieldFullscreen();
        else if (button.dataset.angle) {
            run.angle = button.dataset.angle;
            renderReplayAngle(run);
        } else if (button.dataset.replay === 'close') closeMatchReplay();
        else if (button.dataset.replay === 'prev') showReplayClip(run.index - 1);
        else if (button.dataset.replay === 'next') showReplayClip(run.index + 1);
        else if (button.dataset.replay === 'play') {
            if (run.elapsed >= run.duration) showReplayClip(run.index);
            else setReplayPlaying(!run.playing);
        }
    });
    document.addEventListener('keydown', handleReplayKey, true);
    showReplayClip(0);
    overlay.querySelector('[data-replay="close"]').focus({ preventScroll: true });
}

function handleReplayKey(event) {
    if (!matchReplay) return;
    if (event.key === 'Escape') {
        event.preventDefault();
        closeMatchReplay();
        return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(matchReplay.overlay.querySelectorAll('button:not(:disabled)'));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    }
}

function closeMatchReplay(restore = true) {
    if (!matchReplay) return;
    const { raf, overlay, resume, trigger } = matchReplay;
    cancelAnimationFrame(raf);
    overlay.remove();
    matchReplay = null;
    $('broadcast-frame').inert = false;
    document.removeEventListener('keydown', handleReplayKey, true);
    if (restore && resume) resumeAfterReplay();
    if (restore) (trigger?.isConnected && trigger.getClientRects().length ? trigger : $('btn-fullscreen'))?.focus({ preventScroll: isFieldFullscreen() });
}

function showReplayClip(index) {
    const run = matchReplay;
    const clip = run.clips[index];
    if (!clip) return;
    run.index = index;
    run.clip = clip;
    run.duration = Math.max(1400, Math.min(7200, (clip.frames.length - 1) * 730));
    run.elapsed = 0;
    run.lastPaint = null;
    run.overlay.querySelector('.broadcast-replay-counter').textContent = run.clips.length > 1 ? `Эпизод ${index + 1} из ${run.clips.length}` : '';
    run.overlay.querySelector('.broadcast-replay-caption').innerHTML = `<div class="broadcast-replay-description">
        ${crestHtml(clip.team, 'sm')} <div><strong>${escapeHtml(clip.minute)} · ${escapeHtml(clip.label)}${clip.player ? ' · ' + escapeHtml(clip.player) : ''}</strong>
        ${clip.assist ? `<small>${escapeHtml(clip.assist)}</small>` : ''}</div></div>
        <div class="broadcast-replay-context">${clip.score ? `<b>${clip.score.t1} : ${clip.score.t2}</b>` : ''}
        ${state.activeMatch?.legs === 2 ? `<small>${clip.leg}-й матч</small>` : ''}
        ${clip.synthetic ? '<small>Реконструкция</small>' : ''}</div>`;
    run.overlay.querySelector('[data-replay="prev"]').disabled = index === 0;
    run.overlay.querySelector('[data-replay="next"]').disabled = index === run.clips.length - 1;
    run.players?.forEach(player => player.remove());
    run.players = new Map();
    for (const p of clip.frames[0].players) {
        const el = document.createElement('div');
        el.className = `player ${p.s}${p.gk ? ' goalkeeper' : ''}`;
        el.textContent = p.n;
        run.field.append(el);
        run.players.set(p.id, el);
    }
    renderReplayAngle(run);
    drawReplay(run, 0);
    setReplayPlaying(true);
}

function renderReplayAngle(run) {
    run.overlay.dataset.angle = run.angle;
    run.overlay.querySelectorAll('button[data-angle]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.angle === run.angle)));
    const right = run.clip.side === 'team1';
    run.field.style.setProperty('--replay-turn', right ? '-90deg' : '90deg');
    run.field.style.setProperty('--replay-focus', right ? '85%' : '15%');
}

function drawReplay(run, fraction) {
    const frames = run.clip.frames;
    const position = fraction * (frames.length - 1);
    const index = Math.floor(position);
    const from = frames[index], to = frames[index + 1] || from;
    const progress = position - index;
    const paint = (el, a, b) => {
        el.style.left = `${a.x + (b.x - a.x) * progress}%`;
        el.style.top = `${a.y + (b.y - a.y) * progress}%`;
    };
    paint(run.ball, from.ball, to.ball);
    from.players.forEach((p, i) => {
        const el = run.players.get(p.id);
        if (!el) return;
        const next = to.players[i]?.id === p.id ? to.players[i] : to.players.find(q => q.id === p.id) || p;
        paint(el, p, next);
    });
    run.overlay.querySelector('progress').value = fraction;
}

function setReplayPlaying(playing) {
    const run = matchReplay;
    cancelAnimationFrame(run.raf);
    run.playing = playing;
    run.lastTime = null;
    run.overlay.querySelector('[data-replay="play"]').textContent = playing ? 'Пауза' : run.elapsed >= run.duration ? 'Повторить' : 'Продолжить';
    run.raf = playing ? requestAnimationFrame(stepReplay) : null;
}

function stepReplay(time) {
    const run = matchReplay;
    if (!run?.playing) return;
    if (run.lastTime !== null) run.elapsed += Math.min(55, time - run.lastTime);
    run.lastTime = time;
    const fraction = Math.min(1, run.elapsed / run.duration);
    if (run.lastPaint === null || time - run.lastPaint >= 32) {
        drawReplay(run, fraction);
        run.lastPaint = time;
    }
    if (run.elapsed >= run.duration + 650) {
        if (run.index + 1 < run.clips.length) showReplayClip(run.index + 1);
        else setReplayPlaying(false);
        return;
    }
    run.raf = requestAnimationFrame(stepReplay);
}

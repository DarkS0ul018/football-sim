// ===== ПОВТОРЫ ТРАНСЛЯЦИИ =====
// Во время живого матча каждая голевая атака записывается покадрово (pitch.js → recordHighlight).
// Для «Быстрого результата» и автоматических матчей атака восстанавливается по точкам розыгрыша.

const highlights = { goals: [], moments: [], sims: [] }; // sims — игры этого матча (для двухматчевых пар их две)
let matchReplay = null;

const ATTACK_NAMES = {
    'one-on-one': 'Один на один', 'one-two': 'Стенка', cutback: 'Прострел',
    through: 'Пас вразрез', dribble: 'Обводка', rebound: 'Добивание'
};

function replayGoalLabel(type,style) {
    if (type === 'penalty') return 'Гол с пенальти';
    const parts = ['Гол',ATTACK_NAMES[type]];
    if (style && Object.hasOwn(STRIKE_NAMES,style)) parts.push(STRIKE_NAMES[style]);
    return parts.filter(Boolean).join(' · ');
}

function resetHighlights() {
    closeMatchReplay(false);
    highlights.goals = [];
    highlights.moments = [];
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
    const label = replayGoalLabel(ev.shotType,ev.style);
    const clip = {
        ev, frames, score, type:ev.shotType, synthetic, weather:sim.weather, leg: sim.leg, side: ev.side, team: ev.team, minute,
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
    return addGoalClip(sim, ev, reconstructGoalFrames(ev.path, ev.shotType, !!ev.assister, ev.side, sim.format), score, true);
}

function showHighlightsButton() {
    const btn = $('btn-highlights');
    if (!btn) return;
    btn.style.display = highlights.goals.length ? '' : 'none';
    btn.querySelector('.btn-text').textContent = `Обзор голов · ${highlights.goals.length}`;
}

// Старые протоколы хранят тип удара, но ещё не хранят точки розыгрыша.
function legacyGoalPath(type, assisted, fmt=MATCH_FORMATS[11]) {
    if (type === 'penalty') return [['У', fmt.penalty, 50]];
    if (type === 'direct-freekick') return [['У', 77, 42]];
    const flag=cornerSpot(fmt,0);
    const start = type?.startsWith('corner') ? [flag.r,flag.y] : type?.startsWith('freekick') ? [73, 24] : [72, 33];
    const shot = type === 'long-range' ? [76, 51] : [89, 49];
    return assisted ? [['П', ...start], ['У', ...shot]] : [['У', ...shot]];
}

function reconstructGoalFrames(path, type, assisted, side, fmt=MATCH_FORMATS[11]) {
    const steps = Array.isArray(path) ? path.slice(0, 10).filter(point => {
        if (!Array.isArray(point) || !point.slice(1, 3).every(n => Number.isFinite(n) && n >= 0 && n <= 100)) return false;
        if (Number.isInteger(point[0])) return point.length === 3;
        // Три значения у старого сейва, четвёртое — номер блокирующего или каркас ворот.
        return type === 'rebound' && point[0] === null && (point.length === 3 ||
            (point.length === 4 && (Number.isInteger(point[3]) || point[3] === 'post')));
    }) : [];
    if (!steps.length) steps.push(...legacyGoalPath(type, assisted,fmt));
    const opp = otherSide(side);
    const setup=fmt.rolling?fmt.shapes[fmt.layouts[0]]:FORMATIONS['4-3-3'];
    const actors = [...new Set(steps.map(([number]) => number).filter(n => n !== null))];
    const actorSlots = [...setup.keys()].slice(-actors.length);
    const scene = [...steps, [null, 100, 50]];
    if (steps.length === 1) scene.unshift(steps[0]);
    return scene.map(([holder, r, y, contact], frame) => {
        const players = setup.flatMap(([pos, bx, by], i) => {
            const number = actors[actorSlots.indexOf(i)];
            const actor = number === holder ? [holder, r, y] : number != null
                ? (scene.slice(0, frame).reverse().find(point => point[0] === number) || steps.find(point => point[0] === number)) : null;
            const x1 = actor ? actor[1] : pos === 'GK' ? bx : clamp(bx + (r - 50) * 0.45, 5, 94);
            const y1 = actor ? actor[2] : by * 0.85 + y * 0.15;
            const block = Number.isInteger(contact) && i === 2;
            const hit = block || (contact === undefined && pos === 'GK' && holder === null && frame < scene.length - 1);
            const x2 = hit ? 100 - r : pos === 'GK' ? bx : clamp(bx * 0.58 + (100 - r) * 0.22, 5, 82);
            return [
                { id: `attack-${i}`, s: side, n: number ?? '', gk: pos === 'GK', x: abs(side, x1), y: y1 },
                { id: `defend-${i}`, s: opp, n: block ? contact : '', gk: pos === 'GK', x: abs(opp, x2), y: hit ? y : pos === 'GK' && frame === scene.length - 1 ? 46 : by }
            ];
        });
        return { ball: { x: abs(side, r), y }, players };
    });
}

// Для быстрого результата: восстановить голы, которых нет в записи
function buildHighlightsFromSims(sims) {
    sims.forEach(sim => {
        let t1 = 0, t2 = 0;
        sim.events.filter(e => e.type === 'goal').forEach(ev => {
            if (ev.side === 'team1') t1++; else t2++;
            if (highlights.goals.some(g => g.ev === ev)) return;
            addGoalClip(sim, ev, reconstructGoalFrames(ev.path, ev.shotType, !!ev.assister, ev.side, sim.format), { t1, t2 }, true);
        });
    });
    highlights.goals.sort((a, b) => (a.leg - b.leg) || (a.ev.minute - b.ev.minute));
}

// Игрок в кадре повтора: где стоит и кто это (чтобы показать его, даже если сейчас его нет на поле)
function clipPlayer(p, x, y) {
    return { id: playerElId(p), x, y, s: p.side, n: p.number, nm: p.name.split(' ').slice(-1)[0], gk: p.position === 'GK',
        tone:typeof PlayerColors==='undefined'?undefined:PlayerColors.value(p),look:typeof FootballMotion==='undefined'?undefined:FootballMotion.appearance(p),
        gait:typeof FootballMotion==='undefined'?undefined:FootballMotion.gait(p) };
}

// К прежней записи координат добавляем высоту и отскок только там, где они есть.
const SAVED_REPLAY_FRAMES = 16;
const SAVED_REPLAY_MOMENTS = 8;

function packReplayFrames(frames) {
    if (frames.length < 2) return null;
    const roster = frames[0].players;
    const size = Math.min(frames.length, SAVED_REPLAY_FRAMES);
    const bytes = [], flight = [], poses = [], contacts = [], contests = [],turns=[], corners=[];
    let midFlight=0;
    for (let i = 0; i < size; i++) {
        const frame = frames[Math.round(i * (frames.length - 1) / (size - 1))];
        if (frame.players.length !== roster.length || frame.players.some((p, index) => p.id !== roster[index].id)) return null;
        // В основной записи координаты округлены до процента поля.
        // У флажка это может вынести мяч за пределы дуги. Сохраняем
        // точное место касания, не меняя формат координат старых повторов.
        const {x:bx,y:by}=frame.ball;
        if(Math.min(bx,100-bx)<1.5&&Math.min(by,100-by)<1.5){
            corners.push([i,Math.round(bx*1000),Math.round(by*1000)]);
        }
        if (frame.pose) poses.push([i,...frame.pose]);
        if (frame.rivalPose) poses.push([i,...frame.rivalPose]);
        if (frame.extraPose) poses.push([i,...frame.extraPose]);
        if (frame.contact) contacts.push([i,...frame.contact]);
        if (frame.contest) contests.push([i,...frame.contest]);
        if (frame.midFlight) midFlight |= 1<<i;
        if(frame.ball.turn)turns.push([i,...frame.ball.turn.map(a=>Math.round(a*100))]);
        flight.push(Math.round(clamp(frame.ball.height || 0, 0, 32)), Math.round(clamp(frame.ball.bounce || 0, 0, 16)));
        for (const { x, y } of [frame.ball, ...frame.players]) {
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            bytes.push(Math.round(clamp(x, 0, 100)), Math.round(clamp(y, 0, 100)));
        }
    }
    // Фамилии нужны только для титров героев повтора. Не привязываем
    // архив к сегодняшнему составу команды после переходов и смены номеров.
    const stars=new Set(poses.filter(p=>/^(strike|volley|lowDrive|power|placed|curl|chip|header|dive|low|spread|parry|catch|tip)$/.test(p[2])).map(p=>p[1]));
    const data = [roster.map((p,i)=>{
        const row=[p.s === 'team1' ? 1 : 2, p.n, Number(p.gk),p.gait,p.look,p.tone];
        if(stars.has(i)&&p.nm)row.push(p.nm.slice(0,40));
        return row;
    }), btoa(String.fromCharCode(...bytes))];
    if (flight.some(Boolean)) data.push(btoa(String.fromCharCode(...flight)));
    if (poses.length) data[3] = poses;
    if (midFlight) data[4]=midFlight;
    if (contacts.length) data[5]=contacts;
    if (contests.length) data[6]=contests;
    if(turns.length)data[7]=turns;
    if(corners.length)data[8]=corners;
    return data;
}

function unpackReplayFrames(data) {
    if (!Array.isArray(data)) return null;
    const [roster, coords] = data;
    if (!Array.isArray(roster) || !roster.length || roster.length > 22 || typeof coords !== 'string') return null;
    if (!roster.every(p => Array.isArray(p) && (p[0] === 1 || p[0] === 2) && Number.isInteger(p[1]))) return null;
    const stride = 2 * (roster.length + 1);
    if (coords.length > Math.ceil(stride * SAVED_REPLAY_FRAMES / 3) * 4) return null;
    let bytes;
    try { bytes = atob(coords); } catch { return null; }
    const length = bytes.length / stride;
    if (!Number.isInteger(length) || length < 2 || length > SAVED_REPLAY_FRAMES || /[^\x00-\x64]/.test(bytes)) return null;
    let flight = '';
    if (typeof data[2] === 'string' && data[2].length <= 44) {
        try {
            const values = atob(data[2]);
            if (values.length === length * 2 && !/[^\x00-\x20]/.test(values)) flight = values;
        } catch { /* Повреждённая высота не мешает восстановить координаты. */ }
    }
    const point = offset => ({ x: bytes.charCodeAt(offset), y: bytes.charCodeAt(offset + 1) });
    const frames = Array.from({ length }, (_, i) => ({
        ball: { ...point(i * stride), height: flight.charCodeAt(i * 2) || 0, bounce: flight.charCodeAt(i * 2 + 1) || 0 },
        midFlight:Number.isInteger(data[4])&&!!(data[4]&(1<<i)),
        players: roster.map(([side, n, gk, gait, look, tone, name], j) => ({
            nm:typeof name==='string'?name.slice(0,40):undefined,tone:Number.isInteger(tone)&&tone>=0&&tone<9?tone:undefined,id: `${side}-${n}`, s: `team${side}`, n, gk: !!gk,
            look:Number.isInteger(look)&&look>=0&&(look<=65535||look>=155*65536&&look<211*65536)?look:undefined,
            gait:Number.isInteger(gait)&&gait>=0&&gait<5?gait:undefined, ...point(i * stride + (j + 1) * 2) }))
    }));
    if(Array.isArray(data[8]))for(const entry of data[8].slice(0,length)){
        if(!Array.isArray(entry)||entry.length!==3||!entry.every(Number.isInteger))continue;
        const [i,x,y]=entry,b=frames[i]?.ball;
        if(b&&x>=0&&y>=0&&x<=100000&&y<=100000&&Math.round(x/1000)===b.x&&Math.round(y/1000)===b.y){
            b.x=x/1000;b.y=y/1000;
        }
    }
    if(Array.isArray(data[7]))for(const t of data[7].slice(0,length)){
        if(Array.isArray(t)&&t.length===4&&Number.isInteger(t[0])&&frames[t[0]]&&
            t.every(n=>Number.isSafeInteger(n)&&Math.abs(n)<1e8)){
            frames[t[0]].ball.turn=t.slice(1).map(a=>a/100);
        }
    }
    if (Array.isArray(data[3])) {
        for (const pose of data[3].slice(0,length*3)) {
            if (!Array.isArray(pose)) continue;
            const [i,j,action,sign,left,method] = pose;
            if (!Number.isInteger(i) || !Number.isInteger(j) || !frames[i]?.players[j] ||
                typeof action !== 'string' || (!/^(pass|strike|dive|low|spread|parry|catch|tip)$/.test(action) && !Object.hasOwn(BALL_ACTIONS,action) && !Object.hasOwn(STRIKE_NAMES,action))) continue;
            const key = !frames[i].pose?'pose':!frames[i].rivalPose?'rivalPose':'extraPose';
            frames[i][key] = [j,action,sign === -1 ? -1 : 1,left === 1 ? 1 : 0];
            if(['foot','punch','fingertips','palm','wide','wrap','highCatch','scoop'].includes(method))frames[i][key].push(method);
        }
    }
    if(Array.isArray(data[5])){
        for(const entry of data[5].slice(0,length)){
            if(!Array.isArray(entry))continue;
            const [i,j,kind,sign,amount,control,pressure,technique,arc,free]=entry;
            if(!Number.isInteger(i)||!Number.isInteger(j)||!frames[i]?.players[j]||
                !['drive','chest','fall'].includes(kind)||!Number.isFinite(amount)||!Number.isFinite(control))continue;
            frames[i].contact=[j,kind,sign===-1?-1:1,kind==='drive'?clamp(Math.round(amount),1,48):clamp(amount,0,1),clamp(control,0,1)];
            if(kind==='drive'&&Number.isFinite(pressure)){
                frames[i].contact.push(clamp(pressure,0,1));
                if(Number.isInteger(technique)&&technique>=1&&technique<=5&&Number.isFinite(arc))
                    frames[i].contact.push(technique,clamp(arc,-2.4,2.4),Number(free===1));
            }
        }
    }
    if(Array.isArray(data[6]))for(const entry of data[6].slice(0,length)){
        if(!Array.isArray(entry))continue;
        const [i,back,runner,action,sign,impact,stumble,direction]=entry;
        if(![i,back,runner].every(Number.isInteger)||!frames[i]?.players[back]||
            (runner!==-1&&(!frames[i].players[runner]||runner===back))||
            !['shoulder','poke','tackle','intercept'].includes(action)||!Number.isFinite(impact))continue;
        frames[i].contest=[back,runner,action,sign===-1?-1:1,clamp(impact,0,1),stumble===1?1:0,direction===-1?-1:1];
    }
    return frames;
}

function archiveMatchHighlights(match) {
    for (const clip of highlights.goals) {
        if (clip.synthetic || !clip.ev.protocolGoal) continue;
        const frames = packReplayFrames(clip.frames);
        if (frames) {
            clip.ev.protocolGoal.replay = frames;
            clip.ev.protocolGoal.weather=clip.weather;
        }
    }
    match.replayMoments = highlights.moments.flatMap(clip => {
        const replay = packReplayFrames(clip.frames);
        const display=clip.doubleSave?otherSide(clip.side):clip.side;
        return replay ? [{ leg: clip.leg, min: clip.min, plus: clip.plus, s:display==='team1'?1:2, doubleSave:clip.doubleSave,
            p: clip.player, label: clip.label, weather:clip.weather, replay }] : [];
    });
}

function protocolReplay(match, entry, score) {
    const frames = unpackReplayFrames(entry.replay);
    if (!frames && !score) return null;
    const display=entry.s===2?'team2':'team1';
    const side=entry.doubleSave?otherSide(display):display;
    // В ранних записях исполнитель прямого штрафного бежал за ударом.
    // Исправляем только распакованные кадры, оставляя протокол без изменений.
    if (frames && (entry.type === 'direct-freekick' || entry.sp === 'прямой штрафной')) {
        const spot = frames.at(-2).ball;
        const taker = Array.isArray(entry.path) ? entry.path.at(-1)?.[0] : null;
        const distance = p => Math.hypot(p.x - spot.x, p.y - spot.y);
        const attackers = frames.at(-2).players.filter(p => p.s === side);
        const player = attackers.find(p => p.n === taker) || attackers.sort((a, b) => distance(a) - distance(b))[0];
        if (player && (player.n === taker || distance(player) < 4)) {
            for (const frame of frames.slice(-2)) {
                const kicker = frame.players.find(p => p.id === player.id);
                kicker.x = spot.x + (side === 'team1' ? -1 : 1);
                kicker.y = spot.y;
            }
        }
    }
    return {
        frames: frames || reconstructGoalFrames(entry.path, entry.pen ? 'penalty' : entry.type, !!entry.a, side, MATCH_FORMATS[match.formatSize]||MATCH_FORMATS[11]),
        score, type:entry.pen ? 'penalty' : entry.type, weather:entry.weather, synthetic: !frames, leg: entry.leg, side, team: match[display],doubleSave:entry.doubleSave,
        minute: `${entry.min}${entry.plus ? '+' + entry.plus : ''}′`,
        label: entry.label || replayGoalLabel(entry.pen ? 'penalty' : entry.type,entry.style), player: entry.p,
        assist: entry.a ? `${assistLabel(entry.sp)} · ${entry.a}` : ''
    };
}

function canPlayLiveReplay() {
    return !interludeOn && (!matchInProgress || !!simStep);
}

function openMatchReplay(clips, { report = null, match = state.activeMatch, standalone = false } = {}) {
    const playable = clips.filter(clip => clip?.frames?.length > 1);
    if (!playable.length || matchReplay || (!report && !canPlayLiveReplay())) return;
    const host = report || fieldBox();
    const covered = standalone ? document.querySelector('.chron-overlay') || document.querySelector('.app-container')
        : report?.querySelector('.report-box') || $('broadcast-frame');
    const overlay = document.createElement('section');
    overlay.className = `broadcast-replay${report ? ' is-archive' : ''}`;
    if (standalone) overlay.classList.add('goal-replay-overlay');
    const { id, name } = matchCompetitionIdentity(match);
    overlay.dataset.brand = id;
    overlay.dataset.angle = 'top';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'broadcast-replay-title');
    overlay.innerHTML = `<div class="broadcast-replay-card">
        <header class="broadcast-replay-head">
            <div class="broadcast-brand">
                <span class="competition-mark" aria-hidden="true">${homeCompetitionMark(id)}</span>
                <div><p id="broadcast-replay-title">Повтор</p><p class="broadcast-replay-counter"></p></div>
                <span class="broadcast-replay-competition">${escapeHtml(name)}</span>
            </div>
            ${report ? '' : '<button type="button" id="btn-replay-fullscreen" aria-pressed="false">⛶</button>'}
            <button type="button" data-replay="close" aria-label="Закрыть повтор">✕</button>
        </header>
        <div class="broadcast-replay-caption"></div>
        <div class="broadcast-replay-viewport">
            <div class="football-field broadcast-replay-pitch" aria-hidden="true"></div>
            <div class="replay-identity" hidden><b></b><span></span><small></small></div>
        </div>
        <div class="replay-track"><time>0.0</time><input type="range" min="0" max="1000" step="1" value="0" aria-label="Перемотка повтора"><time>0.0</time></div>
        <div class="broadcast-replay-controls">
            <div role="group" aria-label="Эпизод">
                <button type="button" data-replay="prev" aria-label="Предыдущий эпизод">‹</button>
                <button type="button" data-replay="play">Пауза</button>
                <button type="button" data-replay="next" aria-label="Следующий эпизод">›</button>
                <button type="button" data-replay="slow" aria-label="Замедленное воспроизведение" aria-pressed="false">½×</button>
            </div>
            <div role="group" aria-label="Ракурс повтора">
                <button type="button" data-angle="director" aria-pressed="false" hidden title="Автоматическая смена камер">Кино</button>
                <button type="button" data-angle="tv" aria-pressed="false" hidden>ТВ</button>
                <button type="button" data-angle="player" aria-pressed="false" hidden>Игрок</button>
                <button type="button" data-angle="portrait" aria-pressed="false" hidden>Крупно</button>
                <button type="button" data-angle="touchline" aria-pressed="false" hidden>Бровка</button>
                <button type="button" data-angle="cable" aria-pressed="false" hidden>Над полем</button>
                <button type="button" data-angle="top" aria-pressed="true">Сверху</button>
                <button type="button" data-angle="behind" aria-pressed="false">Из-за ворот</button>
            </div>
        </div>
    </div>`;
    const trigger = document.activeElement;
    const resume = !report && pauseForReplay();
    setMatchKitColors(overlay, match);
    const field = overlay.querySelector('.broadcast-replay-pitch');
    const format=MATCH_FORMATS[match?.formatSize]||MATCH_FORMATS[11];
    field.dataset.size=format.size;
    field.style.setProperty('--pen-mark',(100-format.penalty)+'%');
    field.parentElement.style.aspectRatio=format.len+' / '+format.wid;
    for (const mark of $('football-field').querySelectorAll('.field-markings, .pitch-line, .pitch-spot, .goal')) {
        const copy = mark.cloneNode(false);
        copy.classList.remove('net-shake');
        field.append(copy);
    }
    const ball = document.createElement('div');
    ball.className = 'ball';
    field.append(ball);
    matchReplay = { overlay, field, ball, clips: playable, index: 0, trigger, covered, resume, match, angle: Telecast.available ? (matchMedia('(prefers-reduced-motion: reduce)').matches?'top':'director') : 'top', raf: null, playing: false };
    const replay=matchReplay;
    replay.portrait=overlay.querySelector('.replay-identity');
    replay.seek=overlay.querySelector('.replay-track input');
    [replay.time,replay.endTime]=overlay.querySelectorAll('.replay-track time');
    replay.seek.oninput=()=>{
        if(replay!==matchReplay)return;
        const f=replay.seek.valueAsNumber/1000;
        replay.elapsed=f*replay.duration;
        setReplayPlaying(false);
        drawReplay(replay,f);
    };
    covered.inert = true;
    host.append(overlay);
    if (!report) {
        updateFullscreenControls();
        if (!isFieldFullscreen()) host.scrollIntoView({ block: 'nearest' });
    }
    overlay.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const run = matchReplay;
        if (button.id === 'btn-replay-fullscreen') toggleFieldFullscreen();
        else if (button.dataset.angle) {
            run.angle = button.dataset.angle;
            renderReplayAngle(run);
            Telecast.invalidate();
            Telecast.repaintReplay(run);
        } else if (button.dataset.replay === 'close') closeMatchReplay();
        else if (button.dataset.replay === 'prev') showReplayClip(run.index - 1);
        else if (button.dataset.replay === 'next') showReplayClip(run.index + 1);
        else if (button.dataset.replay === 'slow') {
            run.slow=!run.slow;
            button.setAttribute('aria-pressed',String(run.slow));
        }else if (button.dataset.replay === 'play') {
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
        event.stopPropagation();
        closeMatchReplay();
        return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(matchReplay.overlay.querySelectorAll('button:not([hidden]):not(:disabled), .replay-track input'));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    }
}

function closeMatchReplay(restore = true) {
    if (!matchReplay) return;
    const { raf, overlay, resume, trigger, covered } = matchReplay;
    cancelAnimationFrame(raf);
    Telecast.detach();
    overlay.remove();
    matchReplay = null;
    covered.inert = false;
    document.removeEventListener('keydown', handleReplayKey, true);
    if (restore && resume) resumeAfterReplay();
    if (restore) (trigger?.isConnected && trigger.getClientRects().length ? trigger : $('btn-fullscreen'))?.focus({ preventScroll: true });
}

function showReplayClip(index) {
    const run = matchReplay;
    const clip = run.clips[index];
    if (!clip) return;
    run.index = index;
    run.clip = clip;
    delete run.portrait.dataset.player;
    run.ends=endsForMinute(clip.ev?.minute??parseInt(clip.minute,10),MATCH_FORMATS[run.match?.formatSize]);
    run.duration = Math.max(1400, Math.min(7200, (clip.frames.length - 1) * 730));
    run.elapsed = 0;
    run.lastPaint = null;
    run.overlay.querySelector('.broadcast-replay-counter').textContent = run.clips.length > 1 ? `Эпизод ${index + 1} из ${run.clips.length}` : '';
    run.overlay.querySelector('.broadcast-replay-caption').innerHTML = `<div class="broadcast-replay-description">
        ${crestHtml(clip.team, 'sm')} <div><strong>${escapeHtml(clip.minute)} · ${escapeHtml(clip.label)}${clip.player ? ' · ' + escapeHtml(clip.player) : ''}</strong>
        ${clip.assist ? `<small>${escapeHtml(clip.assist)}</small>` : ''}</div></div>
        <div class="broadcast-replay-context">${clip.score ? `<b>${clip.score.t1} : ${clip.score.t2}</b>` : ''}
        ${run.match?.legs === 2 ? `<small>${clip.leg}-й матч</small>` : ''}
        ${clip.synthetic ? '<small>Реконструкция</small>' : ''}</div>`;
    run.overlay.querySelector('[data-replay="prev"]').disabled = index === 0;
    run.overlay.querySelector('[data-replay="next"]').disabled = index === run.clips.length - 1;
    run.players?.forEach(player => player.remove());
    run.players = new Map();
    for (const p of clip.frames[0].players) {
        const el = document.createElement('div');
        el.className = `player ${p.s}${p.gk ? ' goalkeeper' : ''}`;
        el.innerHTML = playerInnerHtml(p.n, p.nm || '');
        el.style.setProperty('--face', p.s === 'team2' ? -run.ends : run.ends);
        run.field.append(el);
        run.players.set(p.id, el);
    }
    renderReplayAngle(run);
    drawReplay(run, 0);
    setReplayPlaying(true);
}

function renderReplayAngle(run) {
    if(!Telecast.available&&['director','tv','player','portrait','touchline','cable'].includes(run.angle))run.angle='top';
    for(const angle of ['director','tv','player','portrait','touchline','cable'])run.overlay.querySelector('[data-angle="'+angle+'"]').hidden=!Telecast.available;
    run.overlay.dataset.angle = run.angle;
    run.portrait.hidden=run.angle!=='portrait';
    run.overlay.querySelectorAll('button[data-angle]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.angle === run.angle)));
    const right=(run.clip.side==='team1')===(run.ends>0);
    run.field.style.setProperty('--replay-turn', right ? '-90deg' : '90deg');
    run.field.style.setProperty('--cam-rz', run.angle === 'behind' ? 'var(--replay-turn)' : '0deg');
    run.field.style.setProperty('--replay-focus', right ? '85%' : '15%');
}

function paintFlatReplay(run){
    if(!run?.sample)return;
    const {from,to,progress,carry,ball}=run.sample;
    const {height,turn}=ball;
    const paint = (el, a, b) => {
        el.style.left = `${stadiumCoord(a.x+(b.x-a.x)*progress,run.ends)}%`;
        el.style.top = `${stadiumCoord(a.y+(b.y-a.y)*progress,run.ends)}%`;
    };
    paint(run.ball,ball,ball);
    run.ball.style.transform=ballTransform(height,turn);
    from.players.forEach((p, i) => {
        const el = run.players.get(p.id);
        if (!el) return;
        const next = to.players[i]?.id === p.id ? to.players[i] : to.players.find(q => q.id === p.id) || p;
        if(carry&&carry.id===p.id){
            const q={x:p.x+(next.x-p.x)*progress+carry.ox,y:p.y+(next.y-p.y)*progress+carry.oy};
            paint(el,q,q);
        }else paint(el,p,next);
        const pose = from.pose?.[0]===i?from.pose:from.rivalPose?.[0]===i?from.rivalPose:from.extraPose;
        if (pose?.[0] === i && from !== to) {
            const [,action,sign,left] = pose;
            el.dataset.action = action;
            el.dataset.foot = left ? 'left' : 'right';
            el.style.setProperty('--reaction-dir',sign*run.ends);
            el.style.setProperty('--action-time','1s');
            el.style.setProperty('--pose-delay',(-progress).toFixed(3) + 's');
        } else if (el.dataset.action) {
            delete el.dataset.action;
            delete el.dataset.foot;
        }
    });
}

function drawReplay(run, fraction) {
    const frames = run.clip.frames;
    const position = fraction * (frames.length - 1);
    const index = Math.floor(position);
    const from = frames[index], to = frames[index + 1] || from;
    const progress = position - index;
    const carry=FootballMotion.carrySample(from,to,progress);
    const ball=carry||{x:from.ball.x+(to.ball.x-from.ball.x)*progress,y:from.ball.y+(to.ball.y-from.ball.y)*progress};
    const height = to.ball.bounce ? bounceHeight(progress, from.ball.height || 0, to.ball.bounce)
        : (from.ball.height || 0) * (1 - progress) + (to.ball.height || 0) * progress;
    const fmt=MATCH_FORMATS[run.match?.formatSize]||MATCH_FORMATS[11];
    const angles=b=>b.turn||(from.ball.turn||to.ball.turn?[0,0,0]:[b.y*fmt.wid/11,-b.x*fmt.len/11,0]);
    const a=angles(from.ball),b=angles(to.ball);
    const turn=a.map((v,i)=>v+(b[i]-v)*progress);
    run.sample = {from,to,progress,fraction,carry,ball:{x:ball.x,y:ball.y,height,turn}};
    if(Telecast.available)Telecast.repaintReplay(run);
    else paintFlatReplay(run);
    if(run.seek){
        const value=Math.round(fraction*1000);
        run.seek.value=value;
        run.seek.style.setProperty('--at',value/10+'%');
        const time=(fraction*run.duration/1000).toFixed(1),total=(run.duration/1000).toFixed(1);
        if(run.time.textContent!==time){
            run.time.textContent=time;
            run.seek.setAttribute('aria-valuetext',time+' из '+total+' с');
        }
        if(run.endTime.textContent!==total)run.endTime.textContent=total;
    }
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
    if (run.lastTime !== null) run.elapsed += Math.min(55, time - run.lastTime)*(run.slow&&run.elapsed<run.duration?.5:1);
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

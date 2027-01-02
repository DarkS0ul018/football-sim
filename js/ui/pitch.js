// ===== ПОЛЕ: живое движение игроков, пасы, удары, повтор гола =====
// Каждый игрок играет свою роль (из схемы): команда с мячом поднимается и растягивается,
// обороняющаяся — стоит компактным блоком, сдвинутым к мячу, ближайшие прессингуют.
// Позиции обновляются покадрово (requestAnimationFrame) с ограничением скорости — игроки бегут, а не скользят.
// Движок получает координаты с поля перед выбором следующего действия.

const pitch = {
    ends:1, // направление атаки первой команды на поле стадиона
    ball: { x: 50, y: 50 },
    focus: { x: 50, y: 50 },  // куда летит мяч — к этой точке подстраиваются игроки
    holder: null,             // у кого мяч
    possession: 'team1',      // какая команда атакует
    path: [],                 // очередь движения мяча: { x, y, dur, t, onArrive }
    sim: null,
    msPerMinute: 1000,
    kickoff: true,            // расстановка на розыгрыш с центра
    raf: null,
    lastTs: 0,
    timers: [],
    recording: []
};

// Тактические координаты всегда отсчитываются от своих ворот. Поворот
// на 180° в координатах стадиона сохраняет правый и левый фланг команды.
function endsForMinute(minute,format=MATCH_FORMATS[11]){
    const regular=2*format.half;
    return minute>regular+(format.extraHalf||15) || (minute>format.half && minute<=regular)?-1:1;
}
function stadiumCoord(value,sign=pitch.ends){
    return sign<0?100-value:value;
}

function pitchLater(fn, ms) {
    pitch.timers.push(setTimeout(fn, ms));
}

function clearPitchTimers() {
    pitch.timers.forEach(clearTimeout);
    pitch.timers = [];
}

function playerElId(p) {
    return `player-${p.teamId}-${p.number}`;
}

// ----- Отрисовка -----
function renderPlayers(sim) {
    if(sim.format){
        $('football-field').dataset.size=sim.format.size;
        $('stadium').style.setProperty('--pitch-ratio',sim.format.len/sim.format.wid);
        $('football-field').style.setProperty('--pen-mark',(100-sim.format.penalty)+'%');
    }
    pitch.sim = sim; // покадровый цикл двигает игроков именно этой игры
    renderFanBand(sim);
    const field = $('football-field');
    field.querySelectorAll('.player').forEach(el => el.remove());
    ['team1', 'team2'].forEach(side => {
        sim.sides[side].onPitch.forEach((p, i) => {
            const el = document.createElement('div');
            p._run=false;
            p._strideX=p.x;p._strideY=p.y;p._strideSpeed=p._strideVX=p._strideVY=0;
            el.className = `player ${side} ${p.position === "GK" ? "goalkeeper" : ""} ${sim.sides[side].captain === p.number ? "captain" : ""}`;
            el.style.cssText = `left:${stadiumCoord(p.x)}%;top:${stadiumCoord(p.y)}%;z-index:${10 + i};transition:none;--face:${side === 'team2' ? -pitch.ends : pitch.ends}`;
            el.innerHTML = playerInnerHtml(p.number, p.name.split(' ').slice(-1)[0]);
            el.id = playerElId(p);
            el.title = `${p.name} · ${p.position} · ${p.rating}`;
            field.appendChild(el);
            p.el = el;
            p._face = undefined; p._run = undefined; // новый элемент — состояние анимации заново
        });
    });
}

function renderField(sim) {
    pitch.ends=endsForMinute(sim.minute,sim.format);
    pitch.frameSample={elapsed:0,frames:0,slow:0};
    $('screen-match').classList.remove('light-stands');
    const field = $('football-field');
    clearPitchTimers();
    field.querySelector('.ball')?.remove();
    hideGoalTicker();
    resetFlatCamera();
    applyMatchKits(sim.match);
    applyVenue(sim);
    renderPlayers(sim);
    const ball = document.createElement('div');
    ball.className = 'ball';
    ball.id = 'match-ball';
    field.querySelector('.ball-shadow')?.remove();
    const shadow = document.createElement('div');
    shadow.className = 'ball-shadow';
    shadow.id = 'ball-shadow';
    field.appendChild(shadow);
    ball.style.transition = 'none';
    field.appendChild(ball);
    pitch.sim = sim;
    pitch.restart = null;
    pitchKickoff(true, sim.firstKick);
    startPitchLoop();
}

function setTransition(el, ms) {
    el.style.transition = ms > 0 ? `left ${ms}ms ease-in-out, top ${ms}ms ease-in-out` : 'none';
}

// Мгновенно (или CSS-переходом — только для повтора) ставит мяч в точку
// h — высота полёта в пикселях: мяч поднимается и чуть растёт, тень остаётся на газоне
function placeBall(x, y, ms = 0, h = 0) {
    pitch.ball = { x, y, height: h };
    if (pitch.stepping) return;
    drawBall(ms);
}

// Углы вокруг двух горизонтальных осей и подкрутка вокруг вертикали.
// Вычисляем от начала отрезка, независимо от частоты кадров и перемотки.
function ballRotation(seg,k,e){
    const fmt=pitch.sim?.format||MATCH_FORMATS[11];
    const [a,b,c]=seg.rotation||[0,0,0];
    const dx=(pitch.ball.x-seg.fromX)*fmt.len/100,dz=(pitch.ball.y-seg.fromY)*fmt.wid/100;
    const rolling=seg.bounce?.72:seg.loft>3?.21:seg.shot?.52:1;
    const factor=rolling/(fmt.futsal?.10:.11);
    const twist=(seg.spin||0)*Math.min(24,seg.distance*.82)*(seg.loft>3?k:e);
    return [a+dz*factor,b-dx*factor,c+twist];
}

function ballTransform(h,turn){
    const lift=h>.5?`translateY(${-h}px) scale(${1+h/45})`:'';
    if(!turn)return lift;
    return lift+' rotate('+(turn[0]*.63-turn[1]*.82+turn[2])+'rad)';
}

function drawBall(ms=0) {
    const x=stadiumCoord(pitch.ball.x),y=stadiumCoord(pitch.ball.y),h=pitch.ball.height;
    const ball = $('match-ball');
    if (!ball) return;
    setTransition(ball, ms);
    ball.style.left = `${x}%`;
    ball.style.top = `${y}%`;
    ball.style.transform=ballTransform(h,pitch.ball.turn);
    const sh = $('ball-shadow');
    if (sh) {
        setTransition(sh, ms);
        sh.style.left = `${x}%`;
        sh.style.top = `${y}%`;
        sh.style.opacity = h > 0.5 ? String(Math.max(0.35, 1 - h / 40)) : '0';
        sh.style.transform = h > 0.5 ? `scale(${Math.max(0.6, 1 - h / 50)})` : '';
    }
}

function highlightPlayer(player) {
    document.querySelectorAll('.player.has-ball').forEach(el => el.classList.remove('has-ball'));
    if (player) $(playerElId(player))?.classList.add('has-ball');
}

// ----- Роли -----
// Координаты «от своих ворот»: 0 — свои ворота, 100 — чужие
const rel = (side, x) => side === 'team1' ? x : 100 - x;
const abs = rel; // преобразование симметрично

function roleOf(p, side) {
    const bx = rel(side, p.baseX), by = p.baseY;
    if (p.position === 'GK') return 'GK';
    const wide = by < 27 || by > 73;
    if (p.position === 'DEF') return wide ? 'FB' : 'CB';
    if (p.position === 'FWD') return (by < 35 || by > 65) ? 'W' : 'ST';
    if (by < 24 || by > 76) return 'WM';
    if (bx <= 33) return 'DM';
    if (bx >= 45) return 'AM';
    return 'CM';
}

// push — насколько роль подключается к атаке; max — как далеко может зайти; wa/wd — ширина в атаке/обороне
const ROLE = {
    CB: { push: 0,  max: 56, wa: 1.05, wd: 0.75 },
    FB: { push: 16, max: 84, wa: 1.25, wd: 0.82 },
    DM: { push: 4,  max: 62, wa: 1.0,  wd: 0.7 },
    CM: { push: 9,  max: 78, wa: 1.05, wd: 0.7 },
    AM: { push: 11, max: 86, wa: 1.05, wd: 0.7 },
    WM: { push: 13, max: 86, wa: 1.2,  wd: 0.8 },
    W:  { push: 13, max: 92, wa: 1.18, wd: 0.85 },
    ST: { push: 14, max: 93, wa: 1.0,  wd: 0.8 }
};

function clampv(v, a, b) { return Math.max(a, Math.min(b, v)); }

// Целевые точки всех игроков на текущий кадр
// Ближний игрок задерживает контратаку, остальные возвращаются за
// линию мяча. Два партнёра открываются по разные стороны от перехвата.
function gainPossession(side,holder) {
    if (pitch.possession===side) return;
    pitch.possession=side;
    const sim=pitch.sim;
    const {x,y}=pitch.ball;
    const distance=p=>Math.hypot(p.x-x,(p.y-y)*.66);
    const field=s=>sim.sides[s].onPitch.filter(p=>p.position!=='GK' && p!==holder)
        .sort((a,b)=>distance(a)-distance(b));
    const [near,cover]=field(otherSide(side));
    const outlets=field(side);
    const first=outlets[0];
    const second=first && outlets.find(p=>(p.y-y)*(first.y-y)<0);
    pitch.transition={sim,side,x,y,near,cover,first,second,remaining:1};
    pitch.overrides.clear();
}

function computeTargets() {
    const sim = pitch.sim;
    if (!sim) return;
    // На смене владения команда реагирует на мяч и на ближнюю часть
    // траектории, а не мгновенно разворачивается к её дальней точке.
    const read=sim.fieldRead;
    const liveRead=read && read.side===pitch.possession && !pitch.kickoff && !pitch.setupWalk && !pitch.restart;
    const ball = pitch.ball, ahead = pitch.focus;
    const f = { x:ball.x + clampv((ahead.x - ball.x) * .35, -8, 8),
        y:ball.y + clampv((ahead.y - ball.y) * .35, -10, 10) };
    const defense = sim.defensiveBlock(otherSide(pitch.possession), rel(pitch.possession, f.x), f.y,
        sim.play?.kind === 'counter' && sim.play.side === pitch.possession);
    ['team1', 'team2'].forEach(side => {
        const s = sim.sides[side];
        const attacking = pitch.possession === side;
        const ballRel = rel(side, f.x);

        if (pitch.kickoff) return;

        if (attacking) {
            const shift = clampv((ballRel - 40) * 0.55, -10, 30);
            const oppLine = defense.line; // линия защиты соперника в наших координатах
            s.onPitch.forEach(p => {
                const role = roleOf(p, side); // роль заново: схема могла смениться
                const bx = rel(side, p.baseX);
                if (role === 'GK') {
                    const sweeper = sim.roleOf && sim.roleOf(p) === 'sweeper';
                    p.tx = abs(side, 5 + (s.line === 'high' ? 7 : 3) + (ballRel > 60 ? 4 : 0) + (sweeper ? 6 : 0));
                    p.ty = 50 + (f.y - 50) * 0.15;
                    return;
                }
                const r = ROLE[role];
                let x = bx + shift + r.push * (ballRel > 55 ? 0.9 : 0.4);
                if (role === 'ST' || role === 'W') x = Math.max(x, Math.min(oppLine - 1, ballRel + 38)); // бег на линию последнего защитника
                x = Math.min(x, r.max, role === 'ST' || role === 'W' ? Math.max(46, ballRel + 35) : ballRel + 28);
                if (ballRel < oppLine) x = Math.min(x, oppLine + 1); // не уходить в офсайд, пока мяч перед линией обороны
                let y = 50 + (p.baseY - 50) * r.wa + (f.y - 50) * 0.22;
                // Роль игрока (роли — в js/core/roles.js): кто подключается, кто держится позади, кто смещается в центр
                const pr = sim.roleOf ? sim.roleOf(p) : null;
                if (pr === 'fb') {
                    const go = sim.overlapWeight(p);
                    const sameWing = (f.y - 50) * (p.baseY - 50) > 0;
                    x = Math.min(x + (sameWing ? Math.min(14, 5 * go) : 1), 88);
                }
                else if (pr === 'destroyer') x -= 8;
                else if (pr === 'box') x = Math.min(x + 5, 88);
                else if (pr === 'false9') x -= 10;
                else if (pr === 'inverted') { y = 50 + (y - 50) * 0.55; x += 2; }
                else if (pr === 'poacher' || pr === 'target') y = 50 + (y - 50) * 0.75;
                p.tx = abs(side, clampv(x + (p.jx || 0), 3, 96));
                p.ty = clampv(y + (p.jy || 0), 4, 96);
            });
        } else {
            for (const [p, q] of defense.block) {
                p.tx = abs(side, 100 - q.r);
                p.ty = q.y;
            }
            if(liveRead)return;
            // Полузащитник встречает мяч, второй страхует передачу внутрь.
            // Центральные защитники держат створ, пока мяч перед блоком.
            const distance = p => Math.hypot(p.tx - f.x, (p.ty - f.y) * 0.66);
            const [close, cover] = s.onPitch.filter(p => p.position !== 'GK' &&
                (p.position !== 'FWD' || ballRel > 36) &&
                (p.position !== 'DEF' || 100 - ballRel > defense.line - 6))
                .sort((a, b) => distance(a) - distance(b));
            if (close && distance(close) < (s.style === 'pressing' ? 26 : 15)) {
                close.tx = abs(side, clampv(ballRel - 2, 3, 96));
                close.ty = f.y;
                if (cover && cover.position !== 'DEF' && (s.style === 'pressing' || s.line === 'high')) {
                    cover.tx = abs(side, clampv(ballRel - 7, 4, 95));
                    cover.ty = f.y + (f.y < 50 ? 7 : -7);
                }
            }
        }
    });
    if(liveRead) {
        const dir=read.side==='team1'?1:-1;
        for (const [p,q] of read.players) {
            if (p===pitch.holder || p.position==='GK' || pitch.overrides?.has(p)) continue;
            if (q.offer) {
                // Сбросить опеку, сохранив позицию в схеме и линию офсайда.
                if (q.d<34 && (q.offer.returning||q.gap<9||q.offer.lane!=null)) {
                    const weight=q.offer.returning?.94:q.offer.lane!=null?(q.gap<6?.79:.61):.52;
                    p.ty=clampv(p.ty+(q.offer.y-p.ty)*weight,4,96);
                    const limit=sim.format?.rolling||!pitch.holder?96:
                        (read.limit??Math.max(50,defense.line-1,rel(read.side,ball.x)));
                    const x=Math.min(limit,rel(read.side,q.offer.x));
                    p.tx=abs(read.side,Math.min(limit,rel(read.side,p.tx)*(1-weight)+x*weight));
                }
            } else if(p===read.press) {
                // На сближении не перелетать мимо ведущего. Блокируем путь внутрь.
                const gap=q.close?.gap??(q.d<4?1.55:2);
                p.tx=clampv(ball.x+dir*gap+clampv((f.x-ball.x)*.44,-1.3,1.3),2,98);
                p.ty=clampv(ball.y+(q.close?.y??(50-ball.y)*.04)+clampv((f.y-ball.y)*.35,-2,2),2,98);
            } else if(p===read.cover){
                p.tx=q.screen?.x??clampv(ball.x+dir*6,3,97);
                p.ty=q.screen?.y??clampv(ball.y+(50-ball.y)*.34,4,96);
            } else if(q.post){
                const runner=q.mark;
                p.tx=q.post.x+(runner?clampv((runner.x-q.post.x)*.5,-2,2):0);
                p.ty=q.post.y+(runner?clampv((runner.y-q.post.y)*.65,-4,4):0);
            } else if(q.mark){
                const m=q.mark;
                const tight=clampv(1-q.d/60,.5,.92);
                const x=(q.shadow?.x??m.x)+dir*1.58+(q.anticipate?.x||0);
                const y=(q.shadow?.y??m.y)+(50-m.y)*.055+(q.anticipate?.y||0);
                p.tx=clampv(p.tx+(x-p.tx)*tight,3,97);
                p.ty=clampv(p.ty+(y-p.ty)*tight,4,96);
            } else if(q.recover){
                p.tx=clampv(ball.x+dir*4.8,3,97);
                p.ty=clampv(ball.y+(50-ball.y)*.24,4,96);
            }
        }
    }
    const change=pitch.transition;
    if (change && change.sim===sim && change.side===pitch.possession && !pitch.kickoff && !pitch.setupWalk) {
        const {side,x,y,remaining,near,cover,first,second}=change;
        const dir=side==='team1'?1:-1;
        const aim=(p,dx,ty)=>{
            if (!p || p===pitch.holder) return;
            p.tx+= (clampv(x+dir*dx,3,97)-p.tx)*remaining;
            p.ty+= (clampv(ty,5,95)-p.ty)*remaining;
        };
        if (sim.sides[otherSide(side)].style!=='defense') aim(near,2,y);
        aim(cover,9,y+(50-y)*.4);
        for(const p of sim.sides[otherSide(side)].onPitch) {
            if(p===near || p===cover || !['MID','DEF'].includes(p.position)) continue;
            if((p.tx-x)*dir<5) aim(p,p.position==='DEF'?16:7,50+(p.baseY-50)*.65);
        }
        aim(first,7,y+(first?.y>y?14:-14));
        aim(second,16,y+(second?.y>y?19:-19));
    }
    // Персональные задания на эту минуту (из розыгрыша): бьющий бежит в зону удара,
    // подающий — к флажку, нарушитель — к сопернику, которого сфолит
    if (pitch.overrides && !pitch.kickoff) {
        pitch.overrides.forEach((t, p) => { if (!t) return; const q = t.follow || t; p.tx = q.x; p.ty = q.y; });
    }
    // Два партнёра без мяча открываются в разные коридоры. При борьбе
    // и выполнении заданной комбинации точки контакта остаются точными.
    if (!pitch.kickoff && !pitch.setupWalk && !pitch.restart) {
        const team = sim.sides[pitch.possession].onPitch;
        for (let i = 0; i < team.length; i++) {
            const a = team[i];
            if (a === pitch.holder || a.position === 'GK' || pitch.overrides?.has(a)) continue;
            for (let j = 0; j < i; j++) {
                const b = team[j];
                if (b.position === 'GK' || Math.abs(a.tx - b.tx) > 4 || Math.abs(a.ty - b.ty) > 7 || b === pitch.holder || pitch.overrides?.has(b)) continue;
                const shift = (7 - Math.abs(a.ty - b.ty)) * (a.ty > b.ty ? .5 : -.5);
                a.ty = clampv(a.ty + shift, 4, 96);
                b.ty = clampv(b.ty - shift, 4, 96);
            }
        }
    }
    // Фокус камеры уже у цели следующего паса. Игрок остаётся у мяча до удара.
    if (pitch.holder && !pitch.kickoff && !pitch.path[0]?.restartSetup) {
        pitch.holder.tx = pitch.ball.x;
        pitch.holder.ty = pitch.ball.y;
    }
}

// Небольшой разброс, чтобы строй не был «под линейку» (меняется при смене владения)
function reshuffleJitter() {
    const sim = pitch.sim;
    if (!sim) return;
    ['team1', 'team2'].forEach(side => sim.sides[side].onPitch.forEach(p => {
        p.jx = (Math.random() - 0.5) * 5;
        p.jy = (Math.random() - 0.5) * 6;
    }));
}

// ----- Покадровый цикл -----
function startPitchLoop() {
    if (!pitch.raf) {
        pitch.lastTs = 0;
        pitch.raf = requestAnimationFrame(pitchFrame);
    }
}

function stopPitchLoop() {
    if (pitch.raf) cancelAnimationFrame(pitch.raf);
    pitch.raf = null;
    Telecast.reset();
}

function pitchFrame(ts) {
    const elapsed=pitch.lastTs ? (ts-pitch.lastTs)/1000 : 0;
    // Учитываем и медленные кадры (в том числе WebGL на телефоне).
    // После подвисания или сворачивания не догоняем пропущенную игру.
    const dt=elapsed>0 && elapsed<.5 ? Math.min(.25,elapsed) : 0;
    pitch.lastTs = ts;
    if (pitch.sim && !document.hidden && !matchReplay && !replayPaused && (!isPaused || pitch.walkout)) {
        if (pitch.walkout || pitch.restart) pitch.poseTime=(pitch.poseTime||0)+dt*1000;
        if (pitch.walkout) stepPitchWalkout(ts);
        else if (pitch.restart) stepCenterRestart(dt);
        else if (!pitch.kickoff) {
            if (pitch.path.length && elapsed>0 && elapsed<.5) samplePitchRate(elapsed);
            advanceLivePitch(dt,nextLiveAction);
        }
    }
    if (pitch.sim && !matchReplay && !document.hidden) {
        if (Telecast.available) Telecast.frame(ts);
        else if (!isPaused || pitch.walkout) stepCamera(dt);
    }
    pitch.raf = requestAnimationFrame(pitchFrame);
}

// Два интервала подряд ниже 30 кадров/с — убираем только фоновые
// эффекты. Гистерезис защищает от переключений при одиночном долгом кадре.
function samplePitchRate(elapsed) {
    const sample=pitch.frameSample;
    sample.elapsed+=elapsed;
    sample.frames++;
    if (sample.elapsed<1.5) return;
    const fps=sample.frames/sample.elapsed;
    sample.slow=fps<30 ? Math.max(0,sample.slow)+1 : fps>50 ? Math.min(0,sample.slow)-1 : 0;
    if (sample.slow===2) $('screen-match').classList.add('light-stands');
    if (sample.slow===-5) $('screen-match').classList.remove('light-stands');
    sample.elapsed=sample.frames=0;
}

// В координатах поля одна продольная единица равна 1,05 м.
// Старые траектории были ускорены в 4,4 раза относительно заданного темпа.
const LIVE_DISTANCE_SCALE=1.05/4.4;

// Фиксированный шаг в игровом времени. Смена скорости плавно меняет
// количество шагов, а не физику бега и не точку приёма мяча.
function advanceLivePitch(dt,decide) {
    const sim=pitch.sim;
    if (!pitch.path.length) decide();
    if (!pitch.path.length || pitch.restart || pitch.sim!==sim) return;
    // У крупного плана пенальти длительность уже учитывает скорость.
    const live=pitch.path[0].liveTime;
    const requested=live ? 1000/Math.max(100,pitch.requestedMs || pitch.msPerMinute) : 1;
    const previous=live && pitch.rate || requested;
    // Интеграл экспоненциального перехода одинаков при 15, 60 и 120 кадрах/с.
    const tau=.21;
    pitch.rate=requested+(previous-requested)*Math.exp(-dt/tau);
    const tick=1/60;
    pitch.budget=(pitch.budget || 0)+dt*requested+(previous-pitch.rate)*tau;
    let advanced=0;
    pitch.stepping=true;
    try {
        while (pitch.budget+1e-9>=tick) {
            pitch.budget-=tick;
            if (!pitch.path.length) decide();
            if (!pitch.path.length || pitch.restart || pitch.sim!==sim) { pitch.budget=0; break; }
            const seg=pitch.path[0];
            advanced+=tick;
            // Сохраняем только предпоследнюю позу для промежуточных кадров WebGL.
            if (pitch.budget<tick && typeof Telecast!=='undefined' && Telecast.available) Telecast.beforeTick?.(sim);
            pitch.poseTime=(pitch.poseTime||0)+1000*tick;
            stepBall(1000*tick);
            if (pitch.restart || pitch.sim!==sim) { pitch.budget=0; break; }
            const contact=seg!==pitch.path[0];
            pitch.ticks=(pitch.ticks || 0)+1;
            if (contact || pitch.ticks%6===1) sim.readField(pitch.ball,pitch.possession,pitch.holder,pitch.ticks);
            if (contact || pitch.ticks%2===1 || seg!==pitch.lastSegment) computeTargets();
            pitch.lastSegment=seg;
            stepPlayers(tick*(seg.liveTime ? LIVE_DISTANCE_SCALE : 1),1);
        }
    } finally { pitch.stepping=false; }
    if (pitch.sim!==sim) return;
    // Скрытую 2D-сцену обновляем при возврате из WebGL.
    if(typeof Telecast==='undefined'||!Telecast.available){
        drawBall();
        drawPlayers(sim,advanced);
    }
    stepReferee(advanced);
}

// Стартовые составы выходят из одного тоннеля, приветствуют трибуны и расходятся по позициям.
function playPitchWalkout(sim, onDone) {
    cancelPitchWalkout();
    const field = $('football-field'), hud = $('field-hud');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tunnel = document.createElement('span');
    tunnel.className = 'walkout-tunnel';
    tunnel.textContent = 'Тоннель';
    tunnel.setAttribute('aria-hidden', 'true');
    field.append(tunnel);
    field.classList.add('walkout');

    const controls = document.createElement('div');
    controls.className = 'walkout-controls';
    controls.innerHTML = '<b role="status">Команды выходят на поле</b><button type="button">Пропустить выход</button>';
    hud.append(controls);
    const skip = controls.querySelector('button');
    pitchKickoff(true, sim.firstKick);
    const players = ['team1', 'team2'].flatMap((side, column) => {
        const team = sim.sides[side];
        const ordered = [...team.onPitch].sort((a, b) => Number(b.number === team.captain) - Number(a.number === team.captain));
        return ordered.map((p, index) => {
            const dir = column ? 1 : -1;
            const line = { x: 50 + dir * (6 + index * 3.65), y: 33 };
            const greeting = index === 0 ? { x: 50 + dir * 4, y: 49 } : line;
            return { player: p, el: p.el, delay: 500 + index * 135, entryX: 50 + dir * 2.45, line, greeting,
                formation: { x: p.tx, y: p.ty } };
        });
    });
    const referee = ensureReferee();
    const assistants = [1, 2].map(n => {
        const el = document.createElement('div');
        el.className = 'player referee walkout-official';
        el.innerHTML = playerInnerHtml('', '');
        el.setAttribute('aria-hidden', 'true');
        el.dataset.official = String(n);
        field.append(el);
        return el;
    });
    const officials = [referee, ...assistants].map((el, index) => {
        const lane = [0, -1, 1][index];
        return { el, delay: index * 120, entryX: 50 + lane * 2.45,
            line: { x: 50 + lane * 3.8, y: 25 }, greeting: { x: 50 + lane * 3.8, y: index ? 25 : 45 },
            formation: index ? { x: 50 + lane * 25, y: index === 1 ? 1 : 99 } : { x: 50, y: 41 } };
    });
    const finish = () => {
        const wasFocused = document.activeElement === skip;
        cancelPitchWalkout();
        onDone();
        if (wasFocused) {
            const next = $('interlude').querySelector('.il-go') || $('btn-pause-match');
            next?.focus({ preventScroll: true });
        }
    };
    skip.onclick = finish;
    pitch.walkout = { sim, players, officials, controls, tunnel, reduce, finish, start: performance.now() };
    stepPitchWalkout(pitch.walkout.start);
    skip.focus({ preventScroll: true });
}

function stepPitchWalkout(now) {
    const scene = pitch.walkout;
    const t = now - scene.start;
    const stage = scene.reduce ? 'Стартовые составы на поле'
        : t < 4350 ? 'Команды выходят на поле' : t < 6100 ? 'Приветствие и жребий' : 'Расстановка перед свистком';
    const label = scene.controls.querySelector('b');
    if (label.textContent !== stage) label.textContent = stage;
    const move = (from, to, elapsed) => {
        const v = clampv(elapsed, 0, 1);
        const k = v * v * (3 - 2 * v);
        return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
    };
    for (const actor of [...scene.officials, ...scene.players]) {
        const walk = t - actor.delay;
        let point = actor.line, moving = false;
        if (!scene.reduce) {
            if (t >= 6100) point = move(actor.greeting, actor.formation, (t - 6100) / 1600);
            else if (t >= 4350) point = move(actor.line, actor.greeting, (t - 4350) / 850);
            else if (walk < 780) point = move({ x: actor.entryX, y: -7 }, { x: actor.entryX, y: 16 }, walk / 780);
            else point = move({ x: actor.entryX, y: 16 }, actor.line, (walk - 780) / 1810);
            moving = (t >= 6100 && t < 7700) || (t < 4350 && walk > 0 && walk < 2590)
                || (t >= 4350 && t < 5200 && actor.line.y !== actor.greeting.y);
        }
        actor.point = point;
        actor.el.style.visibility = !scene.reduce && walk < 0 ? 'hidden' : '';
        actor.el.style.left = `${point.x}%`;
        actor.el.style.top = `${point.y}%`;
        actor.el.classList.toggle('running', moving);
    }
    if (t >= (scene.reduce ? 1400 : 7850)) scene.finish();
}

function cancelPitchWalkout() {
    const scene = pitch.walkout;
    if (!scene) return;
    pitch.walkout = null;
    scene.controls.remove();
    scene.tunnel.remove();
    $('football-field').classList.remove('walkout');
    scene.officials.slice(1).forEach(({ el }) => el.remove());
    const main = scene.officials[0];
    pitch.ref = { ...main.formation, vx: 0, vy: 0 };
    main.el.style.visibility = '';
    main.el.classList.remove('running');
    main.el.style.left = `${pitch.ref.x}%`;
    main.el.style.top = `${pitch.ref.y}%`;
    scene.players.forEach(({ player, el, formation }) => {
        Object.assign(player, { ...formation, vx: 0, vy: 0, _lx: undefined, _ly: undefined, _run: false });
        el.style.visibility = '';
        el.style.left = `${player.x}%`;
        el.style.top = `${player.y}%`;
        el.classList.remove('running');
    });
    pitchKickoff(true, scene.sim.firstKick);
}

// Скорость: чем быстрее идёт матч, тем быстрее бегут игроки
function speedScale() {
    return 1000 / Math.max(80, pitch.msPerMinute);
}

// Скорости по обеим осям в продольных единицах поля. Игрок сначала
// гасит инерцию, затем отталкивается в направлении новой цели.
function advanceRunner(p, dt, scale, sprint, target=p) {
    const tx=target===p?p.tx:target.x,ty=target===p?p.ty:target.y;
    const fit = .72 + .28 * clampv((p.fitness ?? 100) / 100, 0, 1);
    const pace = p._pace || (p._pace = 1 + clampv(skillEdge(p, 'pac'), -9, 9) * .02);
    const tempo = Math.min(3, Math.sqrt(scale));
    const top = 16 * scale * fit * pace * sprint * (p.position === 'GK' ? .72 : 1) * (target.brake??1);
    const grip = pitch.sim?.weather === 'storm' ? .8 : pitch.sim?.weather === 'rain' ? .91 : 1;
    const drive = 82 * scale * tempo * fit * pace * grip;
    // Подшаг сохраняет одинаковую длину торможения при падении FPS.
    const steps = Math.max(1, Math.ceil(dt * 60)), h = dt / steps;
    let vx = p.vx || 0, vy = p.vy || 0;
    for (let i = 0; i < steps; i++) {
        const dx = tx - p.x, dy = (ty - p.y) * .66;
        const d = Math.hypot(dx, dy);
        if (d < .045) { p.x = tx; p.y = ty; vx = vy = 0; break; }
        const speed = Math.hypot(vx, vy);
        const facing = speed < .1 ? 1 : clampv((vx * dx + vy * dy) / (speed * d), -1, 1);
        // Сначала тормозим вдоль текущего бега. Поперечный импульс для
        // поворота ограничен сцеплением, особенно на мокром газоне.
        const brake=drive*(1.3+.18*fit);
        const turning=clampv((1-facing)*speed/Math.max(1,top),0,1);
        const desired = Math.min(top * (1-.58*turning), Math.sqrt(2*brake*d), d*(target===p?6:13)*tempo);
        const ax = desired * dx / d - vx, ay = desired * dy / d - vy;
        const forward=speed>.1 ? (ax*vx+ay*vy)/speed : Math.hypot(ax,ay);
        const sideways=speed>.1 ? (ax*vy-ay*vx)/speed : 0;
        const gripLimit=drive*grip*(1-.38*turning);
        const time=Math.hypot(forward/(forward<0?brake:drive),sideways/gripLimit);
        const fraction = Math.min(1,h/Math.max(.0001,time));
        vx += ax * fraction;
        vy += ay * fraction;
        if ((vx * dx + vy * dy) * h >= d * d && Math.abs(vx * dy - vy * dx) * h < .2 * d) {
            p.x = tx; p.y = ty; vx = vy = 0; break;
        }
        p.x = clampv(p.x + vx * h, 0, 100);
        p.y = clampv(p.y + vy * h / .66, 0, 100);
    }
    p.vx = p.x<=0&&vx<0||p.x>=100&&vx>0?0:vx;
    p.vy = p.y<=0&&vy<0||p.y>=100&&vy>0?0:vy;
}

// Контакт вне сценария отбора. Гасим сближение по нормали, оставляя
// движение вдоль плеча. Игрок с мячом и заданные точки приёма остаются
// на своей траектории. Скорости записаны в одном масштабе по обеим осям.
function shoulderContact(a,b,dt,scale) {
    const dx = a.x-b.x, dy = (a.y-b.y)*.66;
    if (Math.abs(dx)>1.65 || Math.abs(dy)>1.65) return;
    if(dt<=0||scale<=0)return;
    const d = Math.hypot(dx,dy);
    if (d>=1.65) return;
    const free = p => p!==pitch.holder && !pitch.overrides?.has(p) && p.position!=='GK';
    // При параллельном беге опору теряет тот, кто хуже держит плечо.
    const opposed=a.side!==b.side;
    const edge=opposed && free(a) && free(b)?bodyPosition(a,b):0;
    const resistance=(p,advantage)=>free(p)?clampv(1.2-(p.fitness??100)*.004-skillEdge(p,'hea')*.024-advantage*.31,.38,1.48):0;
    const wa=resistance(a,edge),wb=resistance(b,-edge);
    if (!wa && !wb) return;
    const nx = d ? dx/d : 0, ny = d ? dy/d : 1;
    const closing = ((b.vx||0)-(a.vx||0))*nx + ((b.vy||0)-(a.vy||0))*ny;
    // Реакция на тесный контакт без назначения отбора или фола.
    if(a.side!==b.side&&d<1.38&&closing>4*scale&&a.position!=='GK'&&b.position!=='GK'){
        const at=pitch.poseTime||0;
        const recoil=(p,weight)=>{
            if(!p.el||!weight||at-(p.el.bump3d?.at??-500)<390)return;
            p.el.bump3d={at,nx:nx*Math.sign(weight),nz:ny*Math.sign(weight),
                force:clampv(closing*Math.abs(weight)/(22*scale),.14,.86)};
        };
        recoil(a,wa);recoil(b,-wb);
    }
    // Погашение встречной скорости зависит от глубины контакта.
    // Касание на ходу оставляет касательную скорость, без резкого отскока.
    const overlap=1.65-d;
    const cushion=Math.min(scale*2.35,overlap*(4.4+2.6*overlap));
    const impulse=Math.max(0,closing+cushion)/(wa+wb);
    const slip=((b.vy||0)-(a.vy||0))*nx-((b.vx||0)-(a.vx||0))*ny;
    // При обычном контакте плечом сохраняем продольный ход обоих.
    const friction=clampv(Math.sign(slip)*Math.max(0,Math.abs(slip)-3)*.13,-impulse*.18,impulse*.18);
    const push = (p,w) => {
        p.vx = (p.vx||0) + (impulse*nx-friction*ny)*w;
        p.vy = (p.vy||0) + (impulse*ny+friction*nx)*w;
        // Контакт в момент разворота чаще вынуждает уступить позицию.
        // Импульс при равных параметрах остаётся симметричным.
        const turning=(p.tx-p.x)*p.vx+(p.ty-p.y)*.66*p.vy<0;
        const nudge = Math.min(.38,overlap*(1-Math.exp(-dt*(turning?12:10))))*w/(wa+wb);
        p.x = clampv(p.x + nudge*nx,0,100);
        p.y = clampv(p.y + nudge*ny/.66,0,100);
    };
    if (wa) push(a,wa);
    if (wb) push(b,-wb);
}

// Отдельная цель ближайшего шага. Тактическое задание остаётся на месте:
// партнёры не отталкивают его всё дальше каждый тик. Выбранную сторону
// обхода держим до расхождения, даже если плечи на миг поменялись местами.
const runningLines=new WeakMap();
function runningTarget(p,dt,scale){
    const dx=p.tx-p.x,dy=(p.ty-p.y)*.66,d=Math.hypot(dx,dy);
    let line=runningLines.get(p);
    if(!line){
        line={x:p.tx,y:p.ty,hold:0,side:pitch.possession};
        runningLines.set(p,line);
    }
    const elapsed=dt*scale;
    // Смена владения и прессинг требуют немедленной реакции.
    const read=pitch.sim.fieldRead;
    const urgent=line.side!==pitch.possession || read?.press===p;
    // Дальняя цель задаёт направление рывка. Ближнюю точку доводим
    // быстрее, чтобы бегущий не тормозил за шаг до освобождения зоны.
    const alpha=urgent?1:1-Math.exp(-elapsed*(d>6?48:36));
    line.x+=(p.tx-line.x)*alpha;
    line.y+=(p.ty-line.y)*alpha;
    line.side=pitch.possession;
    const x=line.x-p.x,y=(line.y-p.y)*.66;
    const length=Math.hypot(x,y);
    line.hold-=elapsed;
    if(length<.18 && d<.32 && Math.hypot(p.vx||0,p.vy||0)<1.2)return {x:p.x,y:p.y};
    if(length<.7)return line;
    const ux=x/length,uy=y/length;
    let nearest=4,obstacle,offset,left=0,right=0;
    for(const side of ['team1','team2']){
        for(const q of pitch.sim.sides[side].onPitch){
            if(q===p || Math.abs(q.x-p.x)>5 || Math.abs(q.y-p.y)>7)continue;
            const rx=q.x-p.x,ry=(q.y-p.y)*.66;
            const along=rx*ux+ry*uy;
            if(along<.05 || along>length+.55 || along>4.8)continue;
            const t=clampv((along-1)/18,0,.1)/scale;
            const cross=(ry+(q.vy||0)*t)*ux-(rx+(q.vx||0)*t)*uy;
            // Прогноз на один шаг. Занятый соседний коридор нельзя считать
            // свободным только потому, что его закрывает другой футболист.
            const weight=clampv((5-along)*.35,0,1);
            left+=Math.max(0,1-Math.abs(cross+1.9)*.54)*weight;
            right+=Math.max(0,1-Math.abs(cross-1.9)*.54)*weight;
            if(along>nearest||along>length+.2||Math.abs(cross)>1.9)continue;
            nearest=along;obstacle=q;offset=cross;
        }
    }
    if(!obstacle){
        // На скорости разворачиваемся через плечо по дуге. При внезапной
        // смене цели футболист не повторяет свой путь задним ходом.
        const vx=p.vx||0,vy=p.vy||0,speed=Math.hypot(vx,vy);
        if(speed>2.4*scale && vx*ux+vy*uy<-.43*speed && length>.86){
            const cross=vx*uy-vy*ux;
            if(!line.pivot)line.pivot=Math.sign(cross)||Math.sign(p.baseY-p.y)||1;
            const arc=line.pivot*Math.min(2.6,length*.9);
            return {x:p.x-vy/speed*arc+ux*.7,y:p.y+(vx/speed*arc+uy*.7)/.66};
        }
        line.pivot=0;
        return line;
    }
    const tight=clampv(Math.min(left,right)+.38*(2-nearest),0,1);
    if(!line.blocker || line.hold<=0 || (line.sign<0?left-right:right-left)>1.25){
        line.blocker=obstacle;
        line.hold=.2+.09*tight;
        line.sign=Math.abs(left-right)>.35?Math.sign(left-right):Math.abs(offset)>.3?-Math.sign(offset):line.sign||1;
        if(p.y+ux*line.sign*3<1||p.y+ux*line.sign*3>99||
            p.x-uy*line.sign*2<1||p.x-uy*line.sign*2>99)line.sign*=-1;
    }
    const slide=line.sign*Math.min(2.25,1.98+offset*line.sign)*clampv((4-nearest)/1.9,0,1);
    const reach=Math.min(length,Math.max(.5,nearest-.6));
    return {x:clampv(p.x+ux*reach-uy*slide,0,100),y:clampv(p.y+(uy*reach+ux*slide)/.66,0,100),
        brake:1-.39*tight,tight:Math.max(tight,clampv((3-nearest)*.38,0,.8))};
}

function stepPlayers(dt,scale=speedScale() ** .72) {
    const sim = pitch.sim;
    if (pitch.transition && (pitch.transition.remaining-=dt*scale*.72)<=0) pitch.transition=null;
    if (!pitch.kickoff && !pitch.setupWalk && !pitch.restart && dt>0) {
        for (const a of sim.sides.team1.onPitch) {
            for (const b of sim.sides.team2.onPitch) shoulderContact(a,b,dt,scale);
        }
        for(const side of ['team1','team2']){
            const team=sim.sides[side].onPitch;
            for(let i=0;i<team.length;i++)for(let j=0;j<i;j++)shoulderContact(team[i],team[j],dt,scale);
        }
    }
    ['team1', 'team2'].forEach(side => sim.sides[side].onPitch.forEach(p => {
        if (p.tx === undefined) return;
        const ov = pitch.overrides?.get(p);
        // Позицию задаёт подход к точке, затем линии нельзя покидать до удара.
        if(ov?.penaltyLock){
            p.tx=p.x=ov.x; p.ty=p.y=ov.y; p.vx=p.vy=0;
            return;
        }
        const group=pitch.restart?.group;
        if(group&&!pitch.restart.layout){
            // После гола игроки добегают до своих мест с ограниченной скоростью.
            const role=group.members.get(p);
            advanceRunner(p, dt, role?.lead ? .37 : role ? .59 : .32, 1);
        }else{
            const free=pitch.stepping && !pitch.kickoff && !pitch.setupWalk && !pitch.restart &&
                !ov && p!==pitch.holder && p.position!=='GK';
            if(!free)runningLines.delete(p);
            const target=free?runningTarget(p,dt,scale):p;
            if(p.el)p.el.tight=target.tight||0;
            advanceRunner(p,dt,scale,ov?(ov.follow?2.3:2.1):1,target);
        }
    }));
    if (!pitch.stepping) drawPlayers(sim,dt);
}

function drawPlayers(sim,dt) {
    ['team1', 'team2'].forEach(side => sim.sides[side].onPitch.forEach(p => {
        const el = p.el && p.el.isConnected ? p.el : (p.el = $(playerElId(p)));
        if (el) {
            // Позицию пишем, только если игрок заметно сдвинулся (меньше работы браузеру)
            if (Math.abs(p.x - (p._lx ?? -99)) > 0.02 || Math.abs(p.y - (p._ly ?? -99)) > 0.02) {
                p._lx = p.x; p._ly = p.y;
                el.style.left = `${stadiumCoord(p.x).toFixed(2)}%`; el.style.top = `${stadiumCoord(p.y).toFixed(2)}%`;
            }
            const speed = Math.hypot(p.vx, p.vy);
            // Заданная скорость может остаться большой при упоре в соперника или боковую.
            // Анимацию ног запускает фактическое смещение, включая движение к пасу.
            const stepX=p.x-(p._strideX??p.x),stepY=(p.y-(p._strideY??p.y))*.66;
            p._strideX=p.x;p._strideY=p.y;
            if(dt>0){
                const smooth=1-Math.exp(-dt*18);
                p._strideVX=(p._strideVX||0)*(1-smooth)+clampv(stepX/dt,-14,14)*smooth;
                p._strideVY=(p._strideVY||0)*(1-smooth)+clampv(stepY/dt,-14,14)*smooth;
                p._strideSpeed=Math.hypot(p._strideVX,p._strideVY);
            }
            const run=(p._strideSpeed||0)>(p._run ? .86 : 1.55);
            if (run !== p._run) { p._run = run; el.classList.toggle('running', run); }
            // Разворот по направлению бега — только если направление держится ~0.3 с
            // (иначе у цели фигурка дёргалась туда-сюда); стоя долго — лицом к воротам соперника
            const home = p.side === 'team2' ? -1 : 1;
            let want = p._face ?? home;
            if (p._approach && p._runDirection) want = p._runDirection;
            else if (Math.abs(p.vx) > 6 && Math.abs(p.vx) > Math.abs(p.vy) * 0.8) want = p.vx > 0 ? 1 : -1; // явно бежит вбок
            else if (speed < 1) { p._still = (p._still || 0) + dt; if (p._still > 0.8) want = home; }
            if (speed >= 1) p._still = 0;
            if (want !== p._face) {
                p._turn = (p._turn || 0) + dt;
                if (p._face === undefined || p._approach || p._turn > 0.45) { p._face = want; p._turn = 0; el.style.setProperty('--face', want*pitch.ends); }
            } else p._turn = 0;
        }
    }));
}

// Оцениваем линию ведения в момент первого касания. Изгиб задаётся
// только для совместного движения игрока и мяча, без изменения точки паса.
function carryProfile(seg,d){
    const p=seg.carrier,sim=pitch.sim;
    const dx=(seg.x-seg.fromX)/d,dy=(seg.y-seg.fromY)*.66/d;
    const scale=(sim?.format?.len||105)/105;
    let pressure=0,side=0;
    if(seg.freeCarry && seg.arrivals?.some(a=>a.player===p)){
        for(const q of sim.sides[otherSide(p.side)].onPitch){
            const rx=q.x-seg.fromX,ry=(q.y-seg.fromY)*.66;
            const along=rx*dx+ry*dy,cross=ry*dx-rx*dy;
            if(along< -1.5 || along>d+1)continue;
            const risk=clampv(1-(Math.abs(cross)+.33*Math.abs(along))*.18*Math.sqrt(scale),0,1);
            if(risk<=pressure)continue;
            pressure=risk;
            side=Math.abs(cross)<.25?(playerTraits(p).foot==='left'?-1:1):-Math.sign(cross);
        }
    }
    const wet=sim?.weather==='rain'||sim?.weather==='storm';
    const drive=FootballMotion.dribble(p,d,{scale,pressure,wet,side});
    if(pressure>0){
        const room=Math.min(seg.x,seg.fromX,100-seg.x,100-seg.fromX,
            .66*Math.min(seg.y,seg.fromY,100-seg.y,100-seg.fromY));
        const arc=side*Math.min(d*.21,Math.max(0,room-.4),pressure*(.85+1.55*drive.control));
        drive.arc=arc;
        drive.offsetX=-dy*arc;
        drive.offsetY=dx*arc/.66;
    }
    return drive;
}

// За время открывания партнёра сместиться на свободную ногу. Сравниваем
// не только расстояние до опекуна, но и его проекцию на путь ведущего.
function preparePassStep(seg,holder,flight) {
    const {fromX:x,fromY:y,distance:d,leadMs}=seg;
    const dx=(seg.x-x)/d,dy=(seg.y-y)*.66/d;
    const attack=holder.side==='team1'?1:-1; // Координаты симуляции до отражения камеры.
    const stride=clampv(5.1+((holder.rating||75)-75)*.045-(100-(holder.fitness??100))*.018,3,6.3);
    const limit=Math.min(seg.openPlay?7:2.1,d*.38,leadMs*.001*stride*.78);
    const rivals=pitch.sim.sides[otherSide(holder.side)].onPitch;
    let best;
    const forward=Math.atan2(-dy,dx)+(attack<0?Math.PI:0);
    for(const angle of (seg.openPlay?[forward,forward+.58,forward-.58,0,.9,-.9,1.62,-1.62]:[0,.9,-.9,1.62,-1.62])){
        const u=(dx*Math.cos(angle)-dy*Math.sin(angle))*limit;
        const v=(dy*Math.cos(angle)+dx*Math.sin(angle))*limit;
        if(x+u<1 || x+u>99 || y+v/.66<1 || y+v/.66>99)continue;
        let space=6,lane=4;
        for(const q of rivals){
            const rx=q.x-x,ry=(q.y-y)*.66;
            const t=clampv((rx*u+ry*v)/(limit*limit),0,1);
            const lead=Math.min(.36,leadMs/1000)*LIVE_DISTANCE_SCALE;
            const a=(q.vx||0)*lead-u,b=(q.vy||0)*lead-v;
            lane=Math.min(lane,Math.hypot(rx+a*t,ry+b*t));
            space=Math.min(space,Math.hypot(rx+a,ry+b));
        }
        if(lane<1.1)continue;
        const score=space+lane*1.6+Math.cos(angle)*1.2+(seg.openPlay?attack*u*.93:0);
        if(!best||score>best.score)best={score,u,v,space};
    }
    if(!best||best.space<1.1)return;
    const drive=FootballMotion.dribble(holder,limit,{pressure:clampv(1-best.space/6,0,1)});
    seg.drift={holder,x,y,drive,yaw:Math.atan2(best.u,best.v)};
    seg.fromX+=best.u;seg.fromY+=best.v/.66;
    seg.distance=Math.hypot(seg.x-seg.fromX,(seg.y-seg.fromY)*.66);
    const remaining=flight*seg.distance/d;
    seg.leadMs=Math.max(leadMs,seg.dur-remaining);
    seg.dur=seg.leadMs+remaining;
}

// Точка приёма фиксируется в момент паса. Игрок открывается на ход,
// мяч не меняет направление вслед за движением получателя.
function releaseBall(seg) {
    seg.t = 0;
    seg.fromX = pitch.ball.x;
    seg.fromY = pitch.ball.y;
    seg.rotation=pitch.ball.turn||[0,0,0];
    const tempo = seg.liveTime ? LIVE_DISTANCE_SCALE : speedScale() ** .72;
    const p = seg.follow;
    if (p && !seg.motion) {
        const dx = (p.tx ?? seg.x) - p.x, dy = (p.ty ?? seg.y) - p.y;
        const distance = Math.hypot(dx, dy * .66);
        const reach = 20 * tempo * seg.dur / 1000;
        const lead = Math.min(.7, reach / Math.max(distance, .01));
        seg.x = p.x + dx * lead;
        seg.y = p.y + dy * lead;
        seg.motion = meetBall(p, { x: seg.x, y: seg.y });
    }
    const d = seg.distance = Math.hypot(seg.x - seg.fromX, (seg.y - seg.fromY) * .66);
    if(seg.carrier && d>.45 && typeof FootballMotion!=='undefined' &&
        Math.hypot(seg.carrier.x-seg.fromX,(seg.carrier.y-seg.fromY)*.66)<2.2){
        seg.drive=carryProfile(seg,d);
        recordContact(seg.carrier,'drive',seg.drive.left?-1:1,seg.drive.count,seg.drive.control,seg.drive.pressure,seg.drive,seg.freeCarry);
    }
    if(seg.chest)seg.chestYaw=Math.atan2(seg.fromX-seg.x,(seg.fromY-seg.y)*.648);
    // При передаче на ход точка приёма уточняется только здесь.
    // Держим скорость мяча в тех же пределах, что и при планировании.
    if (!seg.shot) seg.dur = Math.max(seg.dur, d * 1000 / ((seg.carry ? 34 : 80) * tempo));
    const flight=seg.dur;
    // Уточняем, сколько осталось бежать адресату. Если он не успевает,
    // пасующий придерживает мяч до открытия, скорость полёта не меняется.
    if (seg.arrivals?.length) {
        for (const {player,target} of seg.arrivals) {
            const remaining = Math.hypot(player.x - target.x, (player.y - target.y) * .66);
            seg.dur = Math.max(seg.dur, remaining * 1000 / (43 * tempo));
        }
    }
    seg.leadMs = seg.canWait ? Math.max(0,seg.dur-flight) : 0;
    const holder=pitch.holder;
    if(seg.pass&&seg.leadMs&&holder&&holder!==seg.groundReceiver){
        seg.waitingPasser=holder;
        if(seg.allowStep && seg.leadMs>130 && holder.position!=='GK' && d>4 &&
            !seg.arrivals?.some(q=>q.player===holder) &&
            Math.hypot(holder.x-seg.fromX,(holder.y-seg.fromY)*.66)<1 &&
            typeof FootballMotion!=='undefined')preparePassStep(seg,holder,flight);
    }
    // Подачи получают боковое вращение от рабочей ноги подающего.
    if(!seg.spin && seg.pass && d>14 && holder && !seg.shot && !seg.carry && !seg.restartSetup){
        const foot=playerTraits(holder).foot;
        seg.spin=(foot==='left'?-1:1)*(seg.loft>4?.67:.16);
    }
    if (!seg.leadMs) seg.onStart?.();
    if (seg.kick?.player?.el) {
        const {player,action,left}=seg.kick;
        const yaw=Math.atan2(seg.x-seg.fromX,(seg.y-seg.fromY)*.648);
        const gap=Math.hypot((player.x-seg.fromX)*1.05,(player.y-seg.fromY)*.68);
        player.el.strike3d={action,left,yaw,gap,at:pitch.poseTime||0};
    }
    const wet = ['rain','storm'].includes(pitch.sim?.weather);
    seg.drag = seg.shot ? .09 : seg.loft ? .14 : wet ? .18 : .28;
    seg.loft ??= seg.carry ? 0 : seg.shot ? Math.min(6, d * .18) : d > 22 ? Math.min(18, d * .32) : 0;
}

// Два касания газона. Высота и длительность следующего подскока
// уменьшаются, а в точке подбора мяч уже катится по земле.
function bounceHeight(t, start, peak) {
    if (t < .45) {
        const u = t / .45;
        return start * (1 - u) + 4 * peak * u * (1 - u);
    }
    if (t >= .8) return 0;
    const u = (t - .45) / .35;
    return 4 * peak * .32 * u * (1 - u);
}

// Низовой удар может коснуться газона до вратаря. После отскока
// сохраняется точная точка сейва, попадания в каркас или выхода за линию.
function strikeHeight(seg,k){
    const from=seg.fromHeight||0,to=seg.toHeight||0;
    if(seg.skid){
        if(k<seg.skid){
            const u=k/seg.skid;
            return from*(1-u)+4*u*(1-u)*1.45;
        }
        const u=(k-seg.skid)/(1-seg.skid);
        return to*u+.95*4*u*(1-u);
    }
    return from*(1-k)+to*k+seg.loft*4*k*(1-k);
}

// На ускорении один кадр может включать несколько касаний.
function stepBall(dtMs) {
    const path = pitch.path;
    while (dtMs > 0 && path.length && pitch.path === path) {
        const seg = path[0];
        if (seg.t === undefined) releaseBall(seg);
        const duration = Math.max(1, seg.dur);
        const used = Math.min(dtMs, duration - seg.t);
        dtMs -= used;
        seg.t += used;
        const run = Math.min(1,seg.t/duration);
        seg.runUp?.(run);
        seg.motion?.(run);
        const lead=seg.leadMs || 0;
        if (seg.drift && seg.t-used<lead) {
            const {holder,x,y}=seg.drift;
            const f=strideProgress(Math.min(1,seg.t/lead));
            holder.tx=holder.x=x+(seg.fromX-x)*f;
            holder.ty=holder.y=y+(seg.fromY-y)*f;
            holder.vx=holder.vy=0;
            pitch.overrides.set(holder,{x:holder.x,y:holder.y});
            placeBall(holder.x,holder.y);
            pitch.ball.turn=seg.rotation;
        }
        if (seg.t<lead) return;
        if (lead && seg.t-used<lead) seg.onStart?.();
        const k = Math.min(1,(seg.t-lead)/(duration-lead));
        const e = seg.carry ? strideProgress(k) : k * (1 + seg.drag * (1 - k));
        const arc = k === 1 ? 0 : Math.sin(Math.PI * k);
        const height=seg.bounce?bounceHeight(k,seg.fromHeight||0,seg.bounce):
            seg.shot?strikeHeight(seg,k):
            (seg.fromHeight||0)*(1-e)+(seg.toHeight||0)*e+seg.loft*arc;
        // Подкрутка перпендикулярна полёту, а при ведении мяч отрывается
        // от стопы короткими толчками и возвращается к следующему касанию.
        const bend = (seg.spin || 0) * Math.min(3.2, seg.distance * .085) * arc;
        seg.prevProgress=seg.progress||0;
        seg.progress=e;
        const touches = seg.drive?.count ?? Math.max(1, Math.round(seg.distance / 3.5));
        // Мелкие касания меняют скорость, но мяч не пятится между шагами.
        const touch=seg.drive?FootballMotion.push(seg.drive,e):
            seg.carry&&k<1?.35*Math.sin(2*Math.PI*touches*e)/(2*Math.PI*touches):0;
        const progress = e + touch;
        const dx = seg.x - seg.fromX, dy = seg.y - seg.fromY;
        const normal = bend / Math.max(.01, seg.distance);
        // Во время финта мяч остаётся рядом с опорной ногой.
        const shift = (seg.shift || 0) * arc;
        let ox=0,oy=0;
        if(seg.drive?.pressure){
            const {carrier,drive}=seg;
            const weight=4*e*(1-e),slope=4-8*e;
            ox=drive.offsetX*weight;oy=drive.offsetY*weight;
            drive.yaw=Math.atan2(dx+slope*drive.offsetX,(dy+slope*drive.offsetY)*.648);
            carrier.x=carrier.tx=clampv(carrier.x+ox,0,100);
            carrier.y=carrier.ty=clampv(carrier.y+oy,0,100);
            pitch.overrides.set(carrier,{x:carrier.x,y:carrier.y});
        }
        // Ведущий перекладывает мяч между ногами, но не уводит его
        // сквозь соперника. Начальная и конечная точки не меняются.
        if(seg.drive && seg.freeCarry && k<1){
            const lateral=FootballMotion.lateral(seg.drive,e);
            ox-=dy*.66*lateral/seg.distance;
            oy+=dx*lateral/(.66*seg.distance);
        }
        placeBall(seg.fromX + dx * progress - dy * .66 * normal + ox,
            seg.fromY + dy * progress + dx * normal + shift + oy, 0, height);
        pitch.ball.turn=ballRotation(seg,k,e);
        if (seg.net) pitch.ball.net = true;
        if (seg.post) pitch.ball.post = true;
        if (seg.sample && k >= .38 && k < .82) {
            recordFrame(pitch.holder);
            if(seg.shot)pitch.recording.at(-1).midFlight=true;
            seg.sample = false;
        }
        if (k < 1) return;
        const receiver=seg.groundReceiver;
        if(receiver?.el&&seg.distance>.7){
            receiver.el.boot3d={action:'trap',at:pitch.poseTime||0,duration:185,
                yaw:Math.atan2(-dx,-dy*.648),left:(seg.receivingFoot||playerTraits(receiver).foot)==='left',gap:0};
        }
        if(seg.chest?.el)seg.chest.el.chest3d={yaw:seg.chestYaw,at:pitch.poseTime||0};
        if(seg.stop?.player?.el&&seg.stop.action){
            const {player,sign,height,action,saved,method}=seg.stop;
            const duration=path[1]?.keeperHold===player?Math.min(680,path[1].dur):680;
            player.el.landing3d={sign,height,action,saved,method,duration,at:pitch.poseTime||0};
        }
        path.shift();
        if (!path.length && !seg.penaltySpot) pitch.overrides?.clear();
        const recordStart=pitch.recording?.length;
        seg.onArrive?.();
        if(seg.contest){
            const {back,runner,action,sign,impact,stumble,direction}=seg.contest;
            const event={action,sign,impact,stumble,direction,at:pitch.poseTime||0};
            if(back?.el)back.el.contest3d={...event,defender:true,runner};
            if(runner?.el)runner.el.contest3d={...event,defender:false};
            const frame=pitch.recording?.[recordStart];
            if(frame&&back){
                const index=p=>p?frame.players.findIndex(q=>q.s===p.side&&q.n===p.number):-1;
                frame.contest=[index(back),index(runner),action,sign,impact,Number(!!stumble),direction];
            }
        }
        if (!path.length && path===pitch.path) seg.onComplete?.();
        if (path[0]) pitch.focus = { x: path[0].x, y: path[0].y };
    }
}

// ----- Розыгрыш минуты -----
// Кадр для повтора гола: где мяч и все игроки
function recordFrame(holder, bounce = 0) {
    const sim = pitch.sim;
    pitch.recording.push({
        ball: { ...pitch.ball, bounce },
        holder: holder ? { teamId: holder.teamId, number: holder.number } : null,
        players: ['team1', 'team2'].flatMap(s => sim.sides[s].onPitch.map(p => clipPlayer(p, p.x, p.y)))
    });
}

// Розыгрыш минуты строится по описанию из движка (sim.play): те же игроки, что в ленте событий
// Мгновенно доигрывает недошедший до конца розыгрыш: мяч в последнюю точку, все события срабатывают
// (иначе гол, начатый в прошлой минуте, мог потеряться — без повтора, сетки и титра)
function flushPendingPath() {
    stepBall(Infinity);
}

// Одинаковое действие занимает одинаковое время в короткой и длинной атаке.
function pathDurationPlan(wps, ms, start = pitch.ball, live = false) {
    const tempo=live ? 1 : (1000/Math.max(100,ms))**.72;
    let from = { ...start };
    return wps.map(w => {
        const dx=w.x-from.x,dy=w.y-from.y;
        const d=Math.hypot(dx,dy*.66);
        const format=(w.flight||w.cornerDelivery) && pitch.sim?.format;
        const metres=format?Math.hypot(dx*format.len/100,dy*format.wid/100):d*1.05;
        from = w;
        if (w.wait) return w.prepare ? w.wait/tempo : w.wait;
        const shot = w.shot || w.goal || w.save || w.post || w.miss;
        const pace = w.flight?.pace || w.control?.pace || w.controlSpeed || (shot ? 23 : w.carry ? 8 : w.loft ? 19 : 15);
        // Скорость передачи, ведения и удара задаётся в метрах в секунду.
        // Ускорение живой игры применяется только в advanceLivePitch.
        const travel=live ? metres*1000/pace : d*1000/(pace*4.4);
        return Math.max(shot ? 145 : w.collect ? 125 : 65,travel)/tempo;
    });
}

// Бюджет минуты — ориентир. Длинная передача и рывок к мячу должны
// занять несколько кадров даже при ускорении трансляции.
function timePitchRuns(wps, durations, ms, start = pitch.ball, live = false) {
    const tempo = live ? LIVE_DISTANCE_SCALE : (1000 / Math.max(100, ms)) ** .72;
    const waitScale = live ? 1 : tempo;
    const distance = (a,b) => Math.hypot(a.x - b.x, (a.y - b.y) * .66);
    const positions = new Map();
    let elapsed=0;
    let from = start;
    wps.forEach((w,i) => {
        const shot = w.shot || w.goal || w.save || w.post || w.miss;
        const to = !w.fixed && !w.motion && !w.wait && !shot ? w.receiver || w.player || w : w;
        const travel = distance(from,to);
        const flight = shot&&live&&w.flight?0:travel*1000/((shot?120:w.carry?34:80)*tempo);
        let time = shot ? 140 : 65;
        if (w.restartSetup || w.distribution) time = Math.max(time, 220);
        if (w.prepare) time = Math.max(time,w.wait);
        if(w.whistle&&w.runUp){
            for(const {player,target} of w.arrivals||[]){
                const run=distance(player,target);
                time=Math.max(time,run*1000/(live?20*LIVE_DISTANCE_SCALE:20));
            }
        }
        if (w.protect || w.recovery) time = Math.max(time,320);
        if (w.out) time = Math.max(time,270);
        durations[i] = Math.max(durations[i], flight, time / waitScale, Math.min(115, travel * 2.4));
        if (!i && w.carry && w.player===pitch.holder && travel<.05 && !w.wait) durations[i]=1;
        w.canWait = (i>0 || !!pitch.holder) && !shot && !w.wait && !w.carry && !w.collect && !w.out && !w.restartSetup && !w.sweep && !w.interception;
        // Учитываем время открывания во время предыдущих передач только
        // при планировании. В releaseBall будет известна точная дистанция.
        let runMs=0;
        for (const {player,target} of w.arrivals || []) {
            const prev=positions.get(player);
            const available=elapsed-(prev?.time || 0);
            runMs=Math.max(runMs,distance(prev?.target || player,target)*1000/(43*tempo)-available*.48);
        }
        elapsed+=Math.max(durations[i],runMs);
        for (const {player,target} of w.arrivals || []) positions.set(player,{target,time:elapsed});
        w.estimate=Math.max(durations[i],runMs);
        from = to;
    });
}

// Движение к точке контакта синхронизировано с траекторией мяча.
// При ускорении матча отбор и сейв всё равно завершаются в нужном кадре.
function strideProgress(t) {
    return t===1 ? 1 : t - .55*Math.sin(2*Math.PI*t)/(2*Math.PI);
}

function meetBall(player, target, delay = 0) {
    if (!player) return null;
    let start;
    return k => {
        if (k < delay) return;
        start ||= { x: player.x, y: player.y, vx:player.vx||0, vy:player.vy||0,
            run: Math.hypot(target.x - player.x, target.y - player.y) > 3 };
        const t = (k - delay) / (1 - delay);
        const u = strideProgress(t);
        const inertia=start.run && !delay ? .38*t*(1-t)**2/Math.max(1,Math.hypot(start.vx,start.vy)/18) : 0;
        player.x = clampv(start.x+(target.x-start.x)*u+start.vx*inertia,0,100);
        player.y = clampv(start.y+(target.y-start.y)*u+start.vy*inertia/.66,0,100);
        player._approach = start.run && t < .94 && (player.position !== 'GK' || !delay);
        player._runDirection = player._approach ? Math.sign(target.x - start.x) : 0;
        player.vx = player.vy = 0;
        pitch.overrides.set(player, { x: player.x, y: player.y });
    };
}

function recordContact(p,action,sign,amount=1,control=0,pressure=0,profile=null,free=false){
    const frame=pitch.recording?.at(-1);
    if(!frame||!p)return;
    const index=frame.players.findIndex(q=>q.s===p.side&&q.n===p.number);
    if(index>=0){
        frame.contact=[index,action,sign,amount,control];
        if(profile)frame.contact.push(pressure,profile.technique,profile.arc||0,Number(!!free));
        else if(pressure)frame.contact.push(pressure);
    }
}

// Поза относится к отрезку после касания. Повтор хранит её даже при
// ускоренном просмотре, где короткие анимации в эфире пропускаются.
function recordPose(p,action,sign,foot,method) {
    const frame = pitch.recording.at(-1);
    if (!p || !frame) return;
    const index = frame.players.findIndex(q => q.s === p.side && q.n === p.number);
    if (index >= 0) {
        const key=!frame.pose||frame.pose[0]===index?'pose':
            !frame.rivalPose||frame.rivalPose[0]===index?'rivalPose':'extraPose';
        frame[key] = [index,action,sign,foot === 'left' ? 1 : 0];
        if(method)frame[key].push(method);
    }
}

function playerAction(p, pose, duration, direction = 1, foot = null) {
    if (!p?.el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (pitch.msPerMinute < 250) {
        if (!Object.hasOwn(BALL_ACTIONS,pose) && !Object.hasOwn(STRIKE_NAMES,pose)) return;
        duration = clampv(duration,90,Math.max(120,pitch.msPerMinute));
    }
    const el = p.el;
    clearTimeout(el.actionEnd);
    el.style.setProperty('--reaction-dir', direction*pitch.ends);
    const timed=pitch.stepping && pitch.path[0]?.liveTime;
    const shown=timed ? Math.max(70,duration/(pitch.rate||1)) : duration;
    el.style.setProperty('--action-time', shown + 'ms');
    if (foot) el.dataset.foot = foot;
    else delete el.dataset.foot;
    el.pose3d = { pose, start:timed ? pitch.poseTime : performance.now(), timed, duration, sign:direction, left:foot === "left" };
    el.dataset.action = pose;
    el.actionEnd = setTimeout(() => { delete el.dataset.action; delete el.dataset.foot; }, shown);
}

function shotResponse(target, keeper, goalX, direction) {
    if (!keeper) return null;
    const saved = target.save;
    const flight = target.flight;
    const setY = flight?.setY ?? 50;
    const y = saved ? target.y : setY + (target.y - setY) * (flight ? clampv(.32 + flight.reach * .12, .38, .78) : .6);
    const delay = flight ? clampv(flight.delay + (saved ? 0 : .12), .1, .84) : saved ? .1 : .32;
    const reach = meetBall(keeper, { x: saved ? target.x : goalX - direction * Math.max(.8, 99 - (flight?.setR ?? 97.2)), y }, delay);
    target.stop={player:keeper,delay,method:target.method,saved:!!saved,height:(target.toHeight||0)/8+.19};
    let reacted = false;
    return k => {
        if (!reacted && k >= delay) {
            reacted = true;
            const dive = Math.abs(y - keeper.y) > 2 || Math.abs(y - 50) > 3 || target.deflect || !saved;
            const pose = target.style || (dive ? 'dive' : 'catch');
            const sign = y >= keeper.y ? 1 : -1;
            Object.assign(target.stop,{action:pose,sign});
            recordPose(keeper,pose,sign,null,target.method);
            playerAction(keeper, pose, 580, sign);
        }
        reach(k);
    };
}

// Поддержка своего сектора после отбора и сейва, вздох после упущенного момента.
function standReaction(side, mood) {
    if (typeof Telecast !== 'undefined') Telecast.react(side,mood);
    if (pitch.msPerMinute < 250 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const band = $('fan-band')?.querySelector('.fan-sec.' + side);
    const stadium = $('stadium');
    if (!band || !stadium) return;
    clearTimeout(band.reactionEnd);
    band.dataset.reaction = mood;
    const key = 'reaction' + side;
    stadium.dataset[key] = mood;
    band.reactionEnd = setTimeout(() => {
        delete band.dataset.reaction;
        if (band.isConnected) delete stadium.dataset[key];
    }, mood === 'cheer' ? 1350 : 850);
}

function animateMinute(sim, events, ms) {
    if (pitch.path.length) return; // следующий такт разрешён лишь после последнего касания
    clearPitchTimers();
    pitch.sim = sim;
    pitch.msPerMinute = ms;
    const liveTime=!!sim.fieldRead;
    const period=liveTime ? 1000 : ms;
    const displayRate=liveTime ? speedScale() : 1;
    const fast = ms < 250;
    const play = sim.play || { side: sim.attackingSide, kind: 'keep', chain: [], end: null };
    const side = play.side, opp = otherSide(side);
    const team = sim.sides[side].onPitch, foes = sim.sides[opp].onPitch;
    const byNum = (list, n) => (n === undefined || n === null) ? null : list.find(p => p.number === n) || null;
    const end = play.end;
    const goalEv = events.find(e => e.type === 'goal' && e.side === side);

    if (pitch.possession !== side) reshuffleJitter();
    pitch.possession = side;
    if (play.restart || pitch.transition?.sim!==sim || pitch.transition?.side!==side) pitch.transition=null;
    pitch.overrides = new Map();
    if (!team.length) return;
    for (const p of [...team, ...foes]) p._approach = false;

    // Стандарт как в жизни: мяч ставят, игроки бегут на свои места, пауза, свисток — подача
    const setup = (play.kind === 'corner' || (play.kind === 'freekick' && play.restart?.mode !== 'short')) ? setPieceSetupMs(liveTime ? period : undefined) : 0;
    pitch.setupWalk = setup > 0;
    pitch.setupMs = setup/displayRate;

    let chain = play.chain.map(n => byNum(team, n)).filter(Boolean);
    const shooter = end ? byNum(team, end.shooter ?? end.taker) : null;
    if (shooter && chain[chain.length - 1] === shooter) chain = chain.slice(0, -1);

    const goalX = side === 'team1' ? 99 : 1;
    const spot = (r, y) => ({ x: abs(side, r), y });
    const wps = [];
    // Сохраняем участников каждой встречи с мячом для расчёта времени подбегания.
    const track = (w, player, target) => {
        if (player) (w.arrivals ||= []).push({ player, target });
        return meetBall(player, target);
    };
    function stageCorner(taker){
        const {r,y}=cornerSpot(sim.format,play.restart.location.y);
        const flag=spot(r,y);
        const near=y<50;
        // На разбеге двигается подающий. До контакта мяч остаётся на дуге,
        // в том числе при отключённой паузе на стандартных положениях.
        const edge=Math.max(.31,sim.format.cornerRadius*.44)*100/sim.format.wid;
        const foot=spot(100,near?edge:100-edge);
        const ready={...flag,wait:setup||Math.max(100,period*.18),whistle:true,fixed:true,loft:0};
        pitch.holder=null;
        highlightPlayer(null);
        if(taker){
            pitch.overrides.set(taker,foot);
            ready.motion=track(ready,taker,foot);
        }
        wps.push({...flag,fixed:true,restartSetup:true,loft:0,
            banner:play.restart.mode==='routine'?'КОРОТКИЙ УГЛОВОЙ':'УГЛОВОЙ'},ready);
        return flag;
    }
    const lead = p => ({ x: (p.tx ?? p.x) * 0.6 + p.x * 0.4, y: (p.ty ?? p.y) * 0.6 + p.y * 0.4 }); // пас на ход

    if (shooter && end.at && !play.move) {
        pitch.overrides.set(shooter, spot(end.at.r, end.at.y));
    }

    if (play.continued) {
        wps.push({...spot(end.at.r,end.at.y),player:shooter,fixed:true,planned:true,carry:true,loft:0,
            label:end.flight?.adjusted?'Смена угла':null});
    } else if (play.escape) {
        const {from,to,sign}=play.escape;
        wps.push({...spot(from.r,from.y),player:chain[0],carry:true,fixed:true,planned:true,
            release:play.escape.clear?null:{action:play.escape.drive?'bodyFeint':'shield',sign},
            label:play.escape.clear?'Выход к воротам':play.escape.drive?'Рывок с мячом':'Укрывает мяч'});
        wps.push({...spot(to.r,to.y),player:chain[0],carry:true,fixed:true,planned:true});
    } else if (play.kind === 'throw-in' && play.restart) {
        const [from,to] = play.points;
        const [taker,receiver] = chain;
        const edge = spot(from.r,from.y);
        const height = window.innerWidth < 760 ? 14 : 21;
        wps.push({...edge,player:taker,fixed:true,planned:true,restartSetup:true,loft:0});
        if(play.restart.kickIn){
            wps.push({...edge,wait:Math.max(160,period*.22),player:taker,fixed:true});
            wps.push({...spot(to.r,to.y),receiver,receivingSide:side,planned:true,fixed:true,
                distribution:true,loft:0,deadBallPass:taker});
        }else{
        wps.push({...edge,wait:Math.max(260,period*.35),prepare:'throwIn',actor:taker,sign:side === 'team1' ? 1 : -1,
            fixed:true,loft:0,toHeight:height});
        wps.push({...spot(to.r,to.y),receiver,receivingSide:side,planned:true,fixed:true,
            distribution:true,fromHeight:height,loft:7,thrown:true});
        }
    } else if (play.kind === 'goal-kick' && play.restart) {
        const { location, long } = play.restart;
        const taker = byNum(team, play.restart.taker);
        const receiver = byNum(team, play.restart.receiver);
        const start = spot(location.r, location.y);
        const point = play.points.at(-1);
        const target = spot(point.r, point.y);
        pitch.holder = null;
        highlightPlayer(null);
        // После ухода за лицевую мяч возвращается в площадь ворот.
        // Вратарь подходит к мячу, партнёры расходятся, затем следует пас.
        wps.push({ ...start, player:taker, planned:true, fixed:true, restartSetup:true, loft:0,
            fromHeight:pitch.ball.height||0,banner:fast ? null : play.restart.hand?'БРОСОК ОТ ВОРОТ':'УДАР ОТ ВОРОТ' });
        wps.push({ ...start, wait:Math.max(85, period * .32), player:taker, fixed:true });
        wps.push({ ...target, player:receiver, planned:true, fixed:true, distribution:true,
            keeperPass:play.restart.hand?taker:null,thrown:play.restart.hand,fromHeight:play.restart.hand?9:0,loft:long ? 19 : 0 });
        pitch.overrides.set(taker,start);
        pitch.overrides.set(receiver,target);
        for (const p of team) {
            if (p === receiver || p === taker) continue;
            const r = p.position === 'DEF' ? 18 : p.position === 'MID' ? 33 : 50;
            pitch.overrides.set(p, spot(r + (long ? 6 : 0), p.baseY));
        }
    } else if(play.restart?.mode==='routine'){
        const [taker,partner,runner]=chain;
        const [at,relay,box]=play.points;
        const {start}=play.restart;
        const corner=play.kind==='corner';
        if(corner)stageCorner(taker);
        const origin=spot(at.r,at.y);
        if(!corner)stageFreeKick(side,team,foes,{...at,taker:taker.number,direct:false});
        else {
            foes.filter(p=>p.position!=='GK').slice(0,5).forEach((p,i)=>
                pitch.overrides.set(p,spot(87+(i%2)*2.5,34+i*8)));
        }
        pitch.holder=null;
        highlightPlayer(null);
        pitch.overrides.set(partner,spot(relay.r,relay.y));
        pitch.overrides.set(runner,spot(start.r,start.y));
        if(!corner)wps.push({...origin,fixed:true,restartSetup:true,loft:0,banner:'РОЗЫГРЫШ ШТРАФНОГО'},
            {...origin,wait:setup||Math.max(100,period*.36),whistle:true,
                runUp:freeKickRunUp(taker,side,origin),arrivals:[{player:taker,target:origin}]});
        const first={...spot(relay.r,relay.y),player:partner,fixed:true,planned:true,loft:0,deadBallPass:taker};
        first.support=track(first,runner,spot(start.r,start.y));
        wps.push(first,{...spot(box.r,box.y),player:runner,fixed:true,planned:true,loft:0,
            quick:partner,label:'Под удар',run:()=>pitch.overrides.delete(runner)});
    } else if (play.kind === 'freekick' && play.restart) {
        const { location, mode } = play.restart;
        const taker = byNum(team, play.restart.taker);
        const ballSpot = spot(location.r, location.y);
        if (mode === 'short') {
            if (taker) stagePlace(side, taker, location.r - 1.8, location.y);
            showPitchBanner(play.restart.indirect ? 'СВОБОДНЫЙ' : 'ШТРАФНОЙ');
        } else {
            stageFreeKick(side, team, foes, { ...location, direct: mode === 'direct', taker: play.restart.taker, blocker: end?.blocker, noWall:play.restart.noWall });
            showPitchBanner(play.restart.noWall?'УДАР БЕЗ СТЕНКИ':mode === 'direct' ? 'ШТРАФНОЙ · УДАР' : 'ШТРАФНОЙ · ПОДАЧА');
        }
        pitch.holder = null;
        highlightPlayer(null);
        const runUp = taker ? freeKickRunUp(taker, side, ballSpot) : null;
        wps.push({ ...ballSpot, fixed:true, restartSetup:true, loft:0 });
        wps.push({ ...ballSpot, wait: setup || Math.max(100, period * .36), whistle:true, runUp,
            arrivals:taker ? [{player:taker, target:ballSpot}] : [] });
        if (mode === 'short' && play.points[1]) {
            const to = play.points[1];
            wps.push({...spot(to.r,to.y),player:chain[1],fixed:true,planned:true,loft:0,deadBallPass:taker});
        }
        else if (mode === 'cross' && shooter) wps.push({ ...spot(end.at.r,end.at.y), player: shooter, fixed: true, loft:16 });
        if(mode==='cross'&&wps[2])wps[2].deadBallPass=taker;
    } else if (play.kind === 'corner' && play.restart) {
        const taker = byNum(team, play.restart.taker);
        const flag=stageCorner(taker);
        {
            const box = team.filter(p => p !== taker && p.position !== 'GK' && p !== shooter)
                .sort((a, b) => ({ DEF: 0, FWD: 1, MID: 2 }[a.position] - { DEF: 0, FWD: 1, MID: 2 }[b.position])).slice(0, 4);
            box.forEach((p, i) => pitch.overrides.set(p, spot(86 + (i % 2) * 3, 38 + i * 8)));
            foes.filter(p => p.position !== 'GK').slice(0, 6).forEach((p, i) => pitch.overrides.set(p, spot(88 + (i % 3) * 2.5, 36 + i * 5.5)));
            const gk = foes.find(p => p.position === 'GK');
            if (gk) pitch.overrides.set(gk, spot(98.5, 50 + (flag.y > 50 ? 3 : -3)));
            if(setup)cameraPunch(pitch.setupMs / 1000 + 0.8);
        }
        if (shooter) wps.push({ ...pitch.overrides.get(shooter), player: shooter, fixed: true,loft:16 });
    } else if (play.build) {
        // Пасующие, свободный партнёр и страхующий двигаются к тем
        // точкам, для которых симуляция проверяла окно передачи.
        let called = false;
        for (const leg of play.build) {
            const from = leg.from;
            const source = byNum(team,from.n);
            const w = { ...spot(from.r,from.y), player:source, fixed:true, planned:true, release:leg.release,
                carry:!wps.length && pitch.holder === source };
            const assignments = [];
            for (const [q,squad] of [[leg.marker,foes],[leg.cover,foes],[leg.support,team],[leg.runs?.follow,foes]]) {
                if (!q) continue;
                const p = byNum(squad,q.n);
                if (p) assignments.push([p,spot(q.r,q.y)]);
            }
            w.run = () => {
                for (const [p,target] of assignments) {
                    if(!pitch.overrides.has(p)){target.support=true;pitch.overrides.set(p,target);}
                }
                if (leg.cancelled && !fast) showBallTag('Смена решения',480);
                else if (leg.marker && !fast && !called) {
                    called = true;
                    showBallTag(leg.switchPlay && !leg.interception ? 'Смена фланга' : 'Прессинг',480);
                }
            };
            wps.push(w);
        }
        const last = play.build.at(-1), cut = last.interception;
        if (cut) {
            wps.push({ ...spot(cut.r,cut.y), planned:true, fixed:true, receiver:byNum(foes,cut.n),
                receivingSide:opp, interception:true, loft:0 });
        } else {
            wps.push({ ...spot(last.to.r,last.to.y), player:byNum(team,last.to.n), fixed:true, planned:true });
        }
        for (let i=0; i<play.build.length; i++) {
            const leg = play.build[i];
            if (leg.interception) continue;
            const w = wps[i+1];
            w.loft = Math.hypot(leg.to.r - leg.from.r,(leg.to.y - leg.from.y) * .66) > 25 ? 13 : 0;
            const patterns={wall:'Стенка',third:'Игра через третьего',switch:'Перевод на фланг',reset:'Сохранение мяча'};
            const movements={exchange:'Смена позиций',decoy:'Ложное открывание',diagonal:'Диагональный рывок'};
            w.label=movements[leg.runs?.type] || patterns[leg.pattern] || (leg.escaped?'Выход из прессинга':null);
            if(leg.runs?.run){
                const next=w.run;
                w.run=()=>{
                    next?.();
                    // Без ожидания мяча: темп движения задаёт обычная физика бега.
                    for(const [q,squad] of [[leg.runs.run,team],[leg.runs.follow,foes]]){
                        if(!q)continue;
                        const p=byNum(squad,q.n);
                        if(p&&!pitch.overrides.has(p))pitch.overrides.set(p,{...spot(q.r,q.y),support:true});
                    }
                };
            }
        }
    } else if(play.move?.type==='rebound' && end?.finish){
        // Мяч уже пришёл к игроку на подборе. Сохраняем высоту встречи
        // до удара, без нового паса из той же точки и без второго прыжка.
        const finish=end.finish;
        const contact={...spot(end.at.r,end.at.y),player:shooter,fixed:true,planned:true,
            fromHeight:finish.height,toHeight:finish.height,loft:0,wait:finish.delay*1000,
            prepare:finish.mode==='settle'?'trap':null,actor:shooter,sign:side==='team1'?1:-1};
        if(finish.mode==='settle')contact.shift=end.foot==='left'?-.65:.65;
        wps.push(contact);
    } else if (play.move) {
        const { type, route, runner, lane, line, lost, marker } = play.move;
        const defender = byNum(foes, marker);
        const receiver = byNum(team, runner);
        const shadow = byNum(foes, play.move.shadow);
        const support = play.move.support;
        const partner = support && byNum(team, support.n);
        if (partner) pitch.overrides.set(partner, spot(Math.min(line - 2, support.r), support.y));
        if (receiver && type !== 'dribble') {
            // До паса нападающий держится перед линией обороны.
            pitch.overrides.set(receiver, spot(Math.min(line - 1, route.at(-1).r - 5), lane));
        }
        const cover = play.move.cover;
        if (cover && cover.n !== play.move.marker) {
            const back = byNum(foes,cover.n);
            if (back) pitch.overrides.set(back,spot(cover.r,cover.y));
        }
        if (defender) {
            const gate = type === 'cutback' && !shadow ? route.at(lost ? -1 : -2).y : lane;
            pitch.overrides.set(defender, spot(line, gate));
        }
        if (shadow) pitch.overrides.set(shadow, spot(line, play.move.switched ? support.y : lane));
        if (type === 'one-on-one' && !lost) {
            // Защита догоняет со спины. Между нападающим и воротами остаётся вратарь.
            for (const p of foes) {
                if (p.position !== 'GK') pitch.overrides.set(p, spot(Math.min(line, rel(side, p.x) + 8),
                    p === defender ? lane + 4 : p.baseY));
            }
        }
        for (const [i, node] of route.entries()) {
            const player = byNum(team, node.n);
            const final = i === route.length - 1;
            const p = { ...spot(node.r, node.y), player, fixed: true, carry: node.carry, planned: true };
            if (play.move.overlap && i === 0) {
                const wide = route[1];
                p.support = track(p, byNum(team, wide.n), spot(wide.r - 16, wide.y));
            }
            if (i === 1 && type === 'one-two' && receiver) {
                p.run = () => pitch.overrides.set(receiver, spot(Math.min(line - 1, node.r + 6), lane));
            }
            if (final && play.move.layoff) p.loft=0;
            if (final && !lost && partner!==player) {
                if (partner) p.support = track(p, partner, spot(support.r, support.y));
                if (shadow) {
                    const followed = play.move.switched ? support : node;
                    p.mark = track(p, shadow, spot(followed.r - 1.8, followed.y + 2.4));
                }
            }
            if (node.carry || (type === 'cutback' && final) || type === 'one-two' || type === 'rebound') p.loft = 0;
            const feint = play.move.feint;
            if (i === 0 && play.move.jockey) {
                const guard = byNum(foes,play.move.jockey.n);
                p.mark = track(p,guard,spot(node.r+4,node.y));
                p.jockey = guard;
            }
            if (type === 'dribble' && i === 1 && feint) {
                p.release = feint;
                p.marker = byNum(foes,feint.guard) || defender;
                p.mark = track(p,p.marker,spot(node.r + 2.2,node.y));
            }
            if (node.carry && type === 'dribble' && i === (feint ? 2 : 1)) {
                if (lost) Object.assign(p, { tackle: defender, victim: player });
                else p.beaten = defender;
            }
            if (play.move.release && i === 1) p.release = play.move.release;
            if (type === 'one-on-one' && node.carry && !end?.flight) {
                const gk = foes.find(q => q.position === 'GK');
                if (gk) p.closeDown = track(p, gk, spot(Math.min(95, node.r + 5), 50 + (node.y - 50) * 0.45));
            }
            wps.push(p);
        }
        if (end?.intercepted) {
            wps.push({ ...spot(end.at.r, end.at.y), fixed: true, planned: true, loft: 0,
                receiver: defender, receivingSide: opp, interception: true });
        }
    } else if (play.overload) {
        const {from,at,runs,backs,holder}=play.overload;
        const player=byNum(team,holder);
        const start={...spot(from.r,from.y),player,fixed:true,planned:true,
            carry:pitch.holder===player && !play.link?.[1],label:runs.length===1?'Два в одного':'Три в два'};
        const drive={...spot(at.r,at.y),player,fixed:true,planned:true,carry:true,loft:0};
        const moves=[];
        for (const p of foes) {
            if (p.position==='GK' || backs.some(q=>q.n===p.number)) continue;
            const depth=p.position==='DEF'?10:p.position==='MID'?16:26;
            pitch.overrides.set(p,spot(at.r-depth,p.baseY+(at.y-p.baseY)*.22));
        }
        for (const q of [...runs,...backs]) {
            const p=byNum(q.start?team:foes,q.n);
            if (!p) continue;
            const initial=q.start || q.initial;
            const target=spot(q.r,q.y);
            pitch.overrides.set(p,spot(initial.r,initial.y));
            moves.push(track(drive,p,target));
        }
        drive.shape=k=>moves.forEach(run=>run(k));
        wps.push(start,drive);
        if (play.choice.action==='pass') {
            drive.label='Пас под удар';
            const pass={...spot(end.at.r,end.at.y),planned:true,fixed:true,loft:0};
            if (end.intercepted) Object.assign(pass,{receiver:byNum(foes,end.defender),receivingSide:opp,interception:true});
            else pass.player=shooter;
            wps.push(pass);
        }
    } else if (play.kind !== 'penalty') {
        const contact = !play.control && end && !end.intercepted && (end.type === 'foul' || end.type === 'tackle') ? chain.pop() : null;
        chain.forEach((p,i) => {
            const point = play.points?.[i];
            const held = !i && pitch.holder === p && !play.link?.[1];
            const target = held && !play.windup ? pitch.ball : point ? spot(point.r,point.y) : lead(p);
            wps.push({x:target.x,y:target.y,player:p,fixed:true,planned:true,carry:held});
        });
        if (end?.intercepted) {
            wps.push({...spot(end.at.r,end.at.y),receiver:byNum(foes,end.defender),
                receivingSide:opp,interception:true,planned:true,fixed:true,loft:0});
        }
        if (contact) {
            const where = spot(end.at.r, end.at.y);
            pitch.overrides.set(contact, where);
            const defender = byNum(foes, end.offender ?? end.defender);
            if (defender) pitch.overrides.set(defender, { ...where, x: where.x + (side === 'team1' ? 1.6 : -1.6) });
            if (wps.length) {
                const approach = spot(Math.max(2,end.at.r-4),end.at.y);
                wps.push({...approach,player:contact,planned:true,fixed:true});
            }
            wps.push({ ...where, player: contact, fixed: true, carry:!!wps.length || pitch.holder === contact,
                foul: end.type === 'foul', victim: contact, offender: defender,
                tackle: end.type === 'tackle' ? defender : null, hard: events.some(e => e.type === 'card-yellow' || e.type === 'card-red') });
        }
        if (shooter) {
            const held = !chain.length && pitch.holder === shooter;
            if (!chain.length && !held) wps.push({ ...lead(shooter), player: shooter, planned:true, fixed:true });
            wps.push({ ...pitch.overrides.get(shooter), player: shooter, fixed:true, planned:true, carry:!chain.length });
        }
        if (play.choice?.action==='pass' && !end?.intercepted) {
            const pass=wps.at(-2);
            Object.assign(pass,spot(play.choice.at.r,play.choice.at.y),{label:'Пас под удар'});
            wps.at(-1).loft=0;
        }
    }
    // Снимок на замахе пасующего. Согласованный шаг вперёд или
    // запоздавший защитник видны до вылета мяча, в том числе при ускорении.
    const run = !play.continued && (play.run || play.move?.run);
    if (run) {
        const runner = byNum(team, end?.player ?? play.move?.runner);
        const passIndex = play.run ? wps.length - 1
            : play.move.route.findLastIndex(p => p.n !== play.move.runner && p.n !== play.move.layoff?.receiver);
        const kick = wps[passIndex];
        if (kick && runner) {
            Object.assign(kick, spot(run.ball.r, run.ball.y), { fixed: true, planned: true });
            const lineUp = run.backs.map(p => track(kick, byNum(foes, p.n), spot(p.r, p.y)));
            const open = track(kick, runner, spot(run.r, run.y));
            kick.shape = k => {
                for (const step of lineUp) step?.(k);
                open(k);
            };
            if (run.offside) wps.push({ ...spot(run.r, run.y), planned: true, fixed: true, player: runner, offside: true });
        }
    }
    const race=!play.continued && play.move?.race;
    if (race) {
        const keeper=byNum(foes,race.n), runner=byNum(team,play.move.runner);
        const kick=wps.findLastIndex(w=>w.player!==runner);
        const pass=wps[kick];
        if (pass && keeper) {
            if(!run?.backs.some(p=>p.n===race.n))
                pass.readyKeeper=track(pass,keeper,spot(race.start.r,race.start.y));
            const target=spot(race.at.r,race.at.y);
            if (race.won) {
                const sweep={...target,planned:true,fixed:true,receiver:keeper,receivingSide:opp,
                    sweep:true,loft:0};
                sweep.challenge=track(sweep,runner,spot(race.at.r-2.7,race.at.y+(race.at.y<50?-2:2)));
                wps.push(sweep);
            } else if (wps[kick+1]) wps[kick+1].closeDown=track(wps[kick+1],keeper,target);
            const flight=wps[kick+1];
            if(flight&&race.cover?.length){
                const original=flight.run;
                flight.run=()=>{
                    original?.();
                    for(const q of race.cover){
                        const p=byNum(foes,q.n);
                        if(p)pitch.overrides.set(p,spot(q.r,q.y));
                    }
                    if(!fast)showBallTag(race.won?'Вратарь на выходе':'Страховка ворот',460);
                };
            }
        }
    }
    // Сначала пас в точку встречи, затем касание и короткое движение за мячом.
    // Это не дополнительный пас и не новый удар в статистике.
    const control = !play.continued && play.control;
    if (control) {
        const receiver = byNum(team, control.runner);
        const guard = byNum(foes, control.marker);
        const index = wps.findLastIndex(w => w.player === receiver && !w.carry);
        if (index >= 0 && receiver) {
            const w = wps[index];
            const { start, finish, sign, heavy, lost, duel } = control;
            const chest=control.lofted&&!duel&&receiver.position!=='GK'&&!end?.header&&!w.quick;
            Object.assign(w, spot(start.r, start.y), { planned: true, fixed: true, control,
                chest:chest?receiver:null, loft: control.lofted ? 14 : 0, toHeight: chest ? 10 : control.lofted ? 6 : 0 });
            if(guard){
                w.challenge=track(w,guard,spot(start.r+.78,start.y+sign*(duel?1.32:6)));
                if(duel&&!heavy)w.marking={runner:receiver,back:guard,action:'shoulder',sign,
                    direction:side==='team1'?1:-1,impact:.43+.42*Math.abs(control.body||0)};
            }
            const winner = lost ? guard : receiver;
            const other = lost ? receiver : guard;
            const edge = lost ? -sign : sign;
            const follow = heavy ? start : finish;
            const collection = { ...spot(finish.r, finish.y), fixed: true, planned: true,
                protect: !heavy && control.action !== 'trap',
                collect: true, carry: !heavy && !lost, bounce: heavy ? 4 : 0, loft: 0, fromHeight: w.toHeight,
                settle:chest?receiver:null, receiver: winner, receivingSide: lost ? opp : side };
            if(chest)collection.wait=heavy?185:255;
            if(other){
                const leverage=(control.body||0)*(lost?-1:1);
                const q=spot(clampv(follow.r-.76-leverage*.68,1,99),
                    clampv(follow.y+edge*(duel?1.75+leverage*.38:2.8),1,99));
                collection.challenge=track(collection,other,q);
            }
            wps.splice(index + 1, 0, collection);
        }
    }
    // Сначала точка отбора, затем движение по инерции. Контрпрессинг
    // начинается только после того, как защитник завладел мячом.
    if (play.duel && wps.length) {
        const duel = play.duel, contact = wps.at(-1);
        const back = byNum(foes,end.defender ?? end.offender);
        const runner = byNum(team,duel.runner);
        contact.duel = duel;
        contact.back = back;
        contact.runner = runner;
        if (back && !play.out && end.type === 'tackle') {
            const exit = {...spot(duel.exit.r,duel.exit.y),fixed:true,planned:true,receiver:back,
                receivingSide:opp,carry:true,loft:0,recovery:true};
            if (runner) exit.challenge = track(exit,runner,spot(clampv(end.at.r + 1 + duel.impact,2,98),
                clampv(end.at.y - duel.sign * (1.5 + duel.impact * 2),2,98)));
            wps.push(exit);
        }
    }
    if (play.press) {
        const press = play.press;
        const first = byNum(team, press.first), help = byNum(team, press.cover);
        const holder = byNum(foes, end.defender);
        const point = spot(press.r, press.y);
        const challenge = track(point, first, spot(press.r + (press.won ? 0 : 3.5), press.y));
        const cover = track(point, help, spot(press.r - 3, press.y + (press.y < 50 ? 6 : -6)));
        const escape = track(point, holder, spot(press.r + (press.won ? 1.5 : 0), press.y + (press.won ? 1 : 0)));
        wps.push({ ...point, fixed: true, carry: true, loft: 0, player: holder, press,
            motion: k => { challenge?.(k); cover?.(k); escape?.(k); },
            receiver: press.won ? first : holder, receivingSide: press.won ? side : opp });
        if (press.outlet) {
            const {r,y,n} = press.outlet;
            wps.push({x:abs(opp,r), y, planned:true, fixed:true, receiver:byNum(foes,n), receivingSide:opp});
        }
    }

    // Финал эпизода
    if (end) {
        if (String(end.type).startsWith('penalty')) {
            const taker = byNum(team, end.taker);
            const ps = spot(sim.format?.penalty??89.5, 50);
            const places=stagePenalty(side,team,foes,taker);
            showPitchBanner('ПЕНАЛЬТИ');
            // Мяч возвращается на точку. Сам удар показывается крупным планом.
            pitch.holder = null;
            const setup={...ps,penaltySpot:true,fixed:true,restartSetup:true,loft:0};
            const walks=Array.from(places,([p,target])=>track(setup,p,target));
            setup.motion=k=>{
                for(const walk of walks)walk(k);
                for(const p of places.keys())pitch.overrides.get(p).penaltyLock=true;
            };
            wps.push(setup);
            if (!pitch.livePenalty) {
                if(taker)wps.push({...ps,wait:470,fixed:true,runUp:freeKickRunUp(taker,side,ps)});
                if (end.type === 'penalty-goal') wps.push({ x: goalX, y: 44 + Math.random() * 12, goal: true });
                else if (end.outcome === 'save') wps.push({...spot(97,50),player:foes.find(p=>p.position==='GK'),save:true,loft:2});
                else if (end.outcome === 'post') wps.push({...spot(99.2,44.4),post:true,loft:2});
                else wps.push({ ...spot(100,play.out?.at.y ?? 35), miss: true });
            }
        } else if (end.type === 'goal') {
            wps.push({ x: goalX, y: end.flight?.aim ?? 50, goal: true,
                toHeight:(end.flight?.height ?? .75) * 8, loft:end.flight?.loft ?? 3 });
        } else if (end.type === 'save') {
            const gk = byNum(foes, end.keeper) || foes.find(p => p.position === 'GK');
            const hit = end.contact || { r: 96, y: 50, height: 0 };
            wps.push({ ...spot(hit.r, hit.y), player: gk, save: true, style: end.saveStyle,method:end.saveMethod,
                toHeight: hit.height, loft: 0, deflect: !!play.out || !!play.loose || !!play.spill });
        } else if (end.type === 'blocked' || end.type === 'wall') {
            const blocker = byNum(foes, end.blocker);
            const block = spot(end.contact.r, end.contact.y);
            if (blocker && !play.overload) pitch.overrides.set(blocker, block);
            wps.push({ ...block, blocked: true, blocker, shot: true, toHeight: end.contact.height, loft: 0 });
        } else if (end.type === 'cleared') {
            wps.push({ ...spot(end.at.r,end.at.y), fixed:true, planned:true, loft:16, toHeight:end.contact.height,
                receiver:byNum(foes,end.blocker), receivingSide:opp, clearance:true });
        } else if (end.type === 'post') {
            // Штанга или перекладина: мяч звенит о каркас и отскакивает обратно в поле
            wps.push({ ...spot(end.contact.r, end.contact.y), post: true, bar: !!end.bar,
                toHeight: end.contact.height, loft: 0 });
        } else if (end.type === 'off') {
            const at = play.out?.at || { r: 100, y: end.at.y < 50 ? 35 : 65 };
            wps.push({ ...spot(at.r, at.y), miss:true, toHeight:(at.height||0)*8 });
        }
    }
    if (play.loose) {
        const ball = play.loose;
        const winner = byNum(sim.sides[ball.side].onPitch, ball.player);
        const aerial = ball.rival?.aerial;
        const pickup = { ...spot(ball.r, ball.y), receiver:winner, receivingSide:ball.side, planned:true,
            fixed:true,collect:true,pickup:true,fromHeight:ball.contact.height,spin:ball.spin,controlSpeed:ball.pace,
            loft:aerial ? 6 : 0, bounce:aerial ? 0 : ball.bounce, toHeight:aerial ? 12 : 0 };
        if (ball.rival) {
            pickup.rival = byNum(sim.sides[ball.rival.side].onPitch,ball.rival.n);
            if(aerial) {
                pickup.aerial={attacker:winner,defender:pickup.rival,winner,
                    duel:sim.aerialDuel(winner,pickup.rival,ball),direction:ball.side==='team1'?1:-1};
                pickup.toHeight=(pickup.aerial.duel?.height||1.98)*8;
            }
            if(!aerial && pickup.rival && winner)pickup.marking={runner:winner,back:pickup.rival,action:'shoulder',
                direction:ball.side==='team1'?1:-1,sign:ball.y<50?1:-1,impact:.48+.37*Math.abs(ball.rival.body||0)};
            pickup.challenge = track(pickup,pickup.rival,spot(ball.r + (ball.side === side ? 1 : -1),
                clampv(ball.y + (ball.y < 50 ? 1.4 : -1.4),2,98)));
        }
        if(ball.finish){
            const f=ball.finish;
            if(f.height){
                pickup.toHeight=f.height;
                pickup.bounce=0;
                pickup.loft=f.mode==='header'?2.3:1.1;
            }
            if(f.keeper){
                const gk=byNum(foes,f.keeper.number);
                const recovery=spot(f.keeper.setR,f.keeper.setY);
                const start=spot(ball.contact.r,ball.contact.y);
                if(gk){
                    // Вратарь поднялся после броска только к концу подбора.
                    pitch.overrides.set(gk,start);
                    const move=track(pickup,gk,recovery);
                    pickup.closeDown=k=>move(clampv((k-.26)/.74,0,1));
                    pickup.rise={player:gk,duration:f.keeper.rise*1000};
                }
            }
        }
        wps.push(pickup);
        if (aerial && !ball.finish) wps.push({ ...spot(ball.r,ball.y), fixed:true, receiver:winner, receivingSide:ball.side,
            fromHeight:pickup.toHeight, loft:0, wait:Math.max(55,period*.15) });
    }
    if (play.out?.type === 'throw-in' || play.out?.type === 'corner') {
        const { type, at } = play.out;
        const edge = spot(at.r, at.y);
        wps.push({ ...edge, out:type, fixed:true, fromHeight: end?.contact?.height,
            toHeight: end?.saveStyle === 'tip' ? 23 : 0, loft: end?.saveStyle === 'tip' ? 4 : undefined });
    }
    if (play.distribution) {
        const {from,to,long,throwing}=play.distribution;
        const keeper=byNum(foes,from.n);
        const receiver=byNum(foes,to.n);
        const hold={x:abs(opp,from.r),y:from.y,fixed:true,keeperHold:keeper,wait:throwing?320:410,loft:0,
            toHeight:throwing?9:0,fromHeight:end.contact?.height || 0};
        hold.motion=track(hold,keeper,hold);
        wps.push(hold,{x:abs(opp,to.r),y:to.y,fixed:true,planned:true,receiver,receivingSide:opp,
            keeperPass:keeper,thrown:throwing,loft:long?16:throwing?5:0,fromHeight:hold.toHeight});
    }
    if (play.turnover) {
        const {r,y,n}=play.turnover;
        wps.push({...spot(r,y),planned:true,fixed:true,receiver:byNum(foes,n),receivingSide:opp,
            interception:true,turnover:true,loft:0});
    }
    if (!wps.length) return;

    if (play.move?.jockey && wps[0].jockey) {
        const {x,y,jockey} = wps[0];
        const dir = side === 'team1' ? 1 : -1;
        const step = {x,y,wait:310,prepare:'jockey',actor:jockey,sign:-dir,fixed:true,loft:0};
        const close = track(step,jockey,{x:x+dir*1.6,y});
        const drop = meetBall(jockey,{x:x+dir*(play.move.jockey.read ? 4 : 2),y:y+(play.move.jockey.read ? 0 : 3)});
        step.motion = k => k < .5 ? close(k*2) : drop(k*2-1);
        wps.splice(1,0,step);
    }

    // Скидка в касание идёт сразу с точки приёма. Для остальных действий
    // оставляем время на перенос веса, не начисляя дополнительных передач.
    for (let i=wps.length-2; i>=0; i--) {
        const w = wps[i];
        if (!w.release || !w.player) continue;
        const {action,sign,sold} = w.release;
        if (action === 'quick') {
            wps[i+1].quick = w.player;
            continue;
        }
        const wait = {trap:140, turn:340, shield:330, bodyFeint:355, stepover:425, fakeShot:390}[action];
        const prep = {x:w.x,y:w.y,wait,prepare:action,actor:w.player,sign,fixed:true,loft:0,
            shift:sign * ({turn:1.55,shield:1.15,stepover:.55,bodyFeint:.75,fakeShot:.3}[action] || 0)};
        if (w.marker) {
            prep.motion = track(prep,w.marker,{x:w.x + (side === 'team1' ? 1.8 : -1.8),
                y:w.y + sign * (sold ? 3.6 : -.6)});
        }
        wps.splice(i+1,0,prep);
    }

    if (play.link && !play.continued) {
        const pivot=play.link[1];
        if (pivot) wps.unshift({...spot(pivot.r,pivot.y),player:byNum(team,pivot.n),planned:true,fixed:true,loft:6});
        else if (pitch.holder && pitch.holder===wps[0].player) {
            wps[0].carry=true;
            wps[0].loft=0;
        }
    }
    // Сходятся к передаче, затем контакт, затем самостоятельный полёт мяча.
    const direction = side === 'team1' ? 1 : -1;
    const keeper = foes.find(p => p.position === 'GK');
    if (play.windup && !play.continued && keeper) {
        const {at}=play.windup;
        const step=Math.min((100-at.r)*.55,play.move?.type==='one-on-one'?5.8:at.r>89?3.4:1.9);
        const y=50+clampv((at.y-50)*step/Math.max(1,100-at.r)+play.windup.lean,-3.4,3.4);
        delete wps.at(-1).closeDown;
        wps.at(-1).readyKeeper=track(wps.at(-1),keeper,spot(100-step,y));
    }
    let strike = wps.findIndex(w => w.shot || w.goal || w.save || w.post || w.miss);
    if (strike >= 0 && end?.flight) {
        const flight = end.flight;
        wps[strike].flight = flight;
        if (wps[strike].save) {
            const fraction=clampv((flight.setR-end.at.r)/Math.max(.01,100-end.at.r),0,1);
            wps[strike].loft=flight.loft*fraction*fraction;
        }
        if (wps[strike].miss || wps[strike].post) wps[strike].loft = flight.loft;
        if (keeper && !wps[strike].blocked && strike > 0) {
            const prepare = track(wps[strike - 1], keeper, spot(flight.setR, flight.setY));
            const previous = wps[strike - 1];
            // Выход навстречу сокращает угол до удара, а не во время сейва.
            previous.readyKeeper = prepare;
            if (previous.closeDown) delete previous.closeDown;
        }
    }
    if(strike>0 && end?.finish){
        wps[strike].fromHeight=end.finish.height;
    }else if (strike > 0 && end?.flight?.style === 'volley') {
        wps[strike-1].toHeight = window.innerWidth < 760 ? 6 : 9;
        wps[strike].fromHeight = wps[strike-1].toHeight;
    }
    if (strike > 0 && end?.header && !end.finish) {
        // Подача приходит на высоту головы, удар продолжается с этой же высоты.
        const height=(play.aerial?.height||2.125)*8;
        wps[strike - 1].toHeight = height;
        wps[strike].fromHeight = height;
    }
    // Сначала занять место у цели подачи. Соперники сходятся плечом к плечу,
    // один удерживает внутреннюю дорожку, второй обходит его в момент рывка.
    if(play.aerial && (end.header||end.type==='cleared'||end.flight?.style==='volley')){
        const {runner,back,sign,body=0}=play.aerial;
        const w=end.type==='cleared'?wps.find(p=>p.clearance):wps[strike-1];
        const attacker=byNum(team,runner),defender=byNum(foes,back);
        if(w && attacker && defender){
            const rival=w.clearance?attacker:defender;
            const margin=w.clearance?-1:1;
            const separation=1.05+body*.16*margin;
            if(end.header||w.clearance){
                w.aerial={attacker,defender,winner:w.clearance?defender:attacker,duel:play.aerial,direction};
            }
            w.challenge=track(w,rival,{x:w.x+direction*margin*separation,
                y:clampv(w.y+margin*sign*1.35,1,99)});
            w.planned=true;
            const ready=wps[wps.indexOf(w)-1];
            if(ready && ready.player!==attacker && ready.receiver!==attacker && !ready.carry){
                const x=w.x-direction*(1.38-body*.43);
                const y=w.y+sign*(.39-body*.36);
                ready.leverage=body;
                ready.marking={back:defender,runner:attacker,action:'shoulder',sign,direction,
                    impact:.37+.45*Math.abs(body)};
                ready.pair=[
                    [attacker,{x,y:y-sign*.52}],
                    [defender,{x:x+direction*.83,y:y+sign*.69}]
                ];
                for(const [p,point] of ready.pair)pitch.overrides.set(p,point);
            }
        }
    }
    for (const w of wps) {
        if (w.victim) {
            const defender = w.tackle || w.offender;
            // Разводим тела в метрах. При борьбе плечом бегут рядом,
            // в подкате центр тяжести защитника остаётся за рабочей ногой.
            const body=w.duel?.action==='shoulder',slide=w.duel?.action==='tackle';
            const sx=100/sim.format.len,sy=(w.duel?.sign||1)*100/sim.format.wid;
            const attack=track(w,w.victim,{x:w.x-direction*sx*(body?.43:.77),y:w.y-sy*(body?.11:.13)});
            const challenge=track(w,defender,{x:w.x+direction*sx*(body?-.32:slide?.86:.61),
                y:w.y+sy*(body?.61:slide?.52:.32)});
            w.motion = k => { attack(k); challenge?.(k); };
        } else if (w.planned) {
            const actor = w.receiver || w.player;
            const arrive = track(w, actor, w);
            const beat = w.beaten ? track(w, w.beaten, { x: w.x - direction * 2.8,
                y: w.y + (play.move?.feint?.sign || 1) * (play.move?.feint?.sold ? 6 : 2) }) : null;
            w.motion = k => {
                arrive?.(k);
                w.challenge?.(k);
                w.shape?.(k);
                w.support?.(k);
                w.mark?.(k);
                beat?.(k);
                w.closeDown?.(k);
            };
        } else if (w.fixed && shooter && w.player === shooter && !w.corner) {
            w.motion = track(w, shooter, w);
        } else if (w.blocker) {
            w.motion = track(w, w.blocker, w);
        } else if (w.save || w.goal || w.post) {
            w.motion = shotResponse(w, w.save ? w.player : keeper, goalX, direction);
        }
        if (w.aerial || w.duel || (w.pickup && w.rival)) {
            const run = w.motion;
            let reacted = false;
            w.motion = k => {
                run?.(k);
                if (reacted || k < .82) return;
                reacted = true;
                if (w.duel) {
                    playerAction(w.back,w.duel.action,w.duel.action === 'tackle' ? 530 : 330,-direction);
                } else if (w.aerial || w.toHeight) {
                    playerAction(w.aerial?.attacker || w.receiver,'aerial',400,direction);
                    playerAction(w.aerial?.defender || w.rival,'aerial',400,-direction);
                }
            };
        }
    }

    // Адресат подачи и его опекун занимают позиции до свистка.
    // Дальний рывок из центра поля нельзя интерполировать за время полёта мяча.
    if((play.kind==='freekick'||play.kind==='corner')&&play.restart){
        const ready=wps.find(w=>w.whistle),flight=wps[wps.indexOf(ready)+1];
        const taker=byNum(team,play.restart.taker);
        if(ready&&flight){
            const places=new Map(pitch.overrides);
            places.delete(taker);
            if(play.restart.mode==='short')places.clear();
            for(const {player,target} of flight.arrivals||[]){
                if(!player||player===taker||player.position==='GK')continue;
                const shift=play.restart.mode==='direct'?0:team.includes(player)?-1.6:1.5;
                places.set(player,{x:clampv(target.x+direction*shift,1,99),y:target.y});
            }
            const motions=[];
            for(const [p] of ready.pair||[])places.delete(p);
            for(const [p,point] of places){
                if(p.position==='GK'||!point)continue;
                const dest={x:point.x,y:point.y};
                pitch.overrides.set(p,dest);
                motions.push(track(ready,p,dest));
            }
            const original=ready.motion;
            ready.motion=k=>{original?.(k);for(const move of motions)move(Math.min(1,k/.89));};
            flight.fixed=true;
            flight.detach=taker;
            if(play.kind==='corner'){
                flight.deadBallPass=taker;
                flight.cornerDelivery=true;
            }
        }
    }

    for(const w of wps){
        if(!w.pair)continue;
        const previous=w.motion;
        const moves=w.pair.map(([p,to])=>track(w,p,to));
        let touched=false;
        w.motion=k=>{
            previous?.(k);
            const t=Math.min(1,k/.88);
            moves.forEach(move=>move(t));
            // После сближения давим плечом поперёк линии рывка. meetBall
            // каждый шаг начинает с исходной точки, смещение не накапливается.
            const lean=clampv((k-.61)/.39,0,1);
            const shift=lean*lean*(3-2*lean)*w.leverage;
            for(const [p] of w.pair){
                const target=pitch.overrides.get(p);
                target.x=p.x+=direction*.38*shift;
                target.y=p.y+=w.marking.sign*.53*shift;
            }
            if(k>=.74 && !touched){
                touched=true;
                playerAction(w.marking.runner,'shield',330,direction);
                playerAction(w.marking.back,'shoulder',330,-direction);
            }
        };
    }

    // Игрок начинает открываться до передачи. Задания для стенки,
    // рывка из-за спины и прочих комбинаций имеют приоритет.
    for (const w of wps) {
        for (const {player,target} of w.arrivals || []) {
            if (player !== pitch.holder && !pitch.overrides.has(player)) {
                pitch.overrides.set(player, {x:target.x, y:target.y});
            }
        }
    }
    const durations = pathDurationPlan(wps, period, pitch.ball, liveTime);
    timePitchRuns(wps, durations, period, pitch.ball, liveTime);

    // Сейв и добивание относятся к одному повтору, даже на ускоренном просмотре.
    const followUp = play.move?.type === 'rebound' && pitch.lastLoose === play.move.loose;
    if (!followUp && !play.continued && !play.origin) {
        pitch.recording = [];
        recordFrame(pitch.holder);
    }
    pitch.lastLoose = play.loose || null;
    const cues = {};
    pitch.path = wps.map((w, i) => ({
        x: w.x, y: w.y,
        cornerSet:play.kind==='corner'&&i<2,
        penaltySpot:w.penaltySpot,restartSetup:w.restartSetup, runUp: w.runUp, motion: w.readyKeeper ? k => { w.motion?.(k); w.readyKeeper(k); } : w.motion, carry: w.carry,
        loft: w.loft ?? (w.toHeight ? 15 : undefined), bounce: w.bounce, fromHeight: w.fromHeight, toHeight: w.toHeight,
        follow: !w.motion && !w.fixed && !w.corner && !w.penaltySpot && !w.wait
            ? w.receiver || (team.includes(w.player) ? w.player : null) : null,
        spin: i === strike && end?.foot && !end.header && play.kind !== 'penalty'
            ? (end.foot === 'left' ? -1 : 1) * (end.flight?.spin ?? 1) : w.spin||0,
        net:w.goal, post:w.post, skid:w.blocked?0:w.flight?.skid,
        freeCarry:liveTime && !play.restart && !w.shift && !w.aerial && !w.beaten && !w.victim && !w.wait,
        carrier:w.carry&&!w.recovery&&!w.duel&&!w.collect?(w.player||w.receiver):null,
        groundReceiver:!w.chest&&!w.toHeight&&!w.carry&&!w.wait&&!w.out&&!w.save&&!w.shot&&!w.foul&&
            !w.tackle&&!w.duel&&!w.interception&&!w.recovery&&!w.restartSetup&&!w.aerial&&
            (w.receiver||w.player)?.position!=='GK'?(w.receiver||w.player):null,
        quick:w.quick,keeperHold:w.keeperHold,receivingFoot:w.control?.receivingFoot,
        contest:w.marking?w.marking:w.duel&&w.back?{...w.duel,back:w.back,runner:w.runner,direction}:
            w.interception&&w.receiver&&w.receiver.position!=='GK'?
                {back:w.receiver,action:'intercept',direction,sign:w.y>=50?1:-1,impact:.22}:null,
        preparingPass:w.wait&&!w.prepare?(wps[i+1]?.deadBallPass||w.player):null,
        chest:w.chest,settle:w.settle,
        kick:i===strike&&shooter?{player:shooter,action:end.flight?.style||(end.header?'header':'strike'),left:end.foot==='left'}:null,
        stop:w.stop,aerial:w.aerial,
        shot: !!(w.shot || w.goal || w.save || w.miss || w.post),
        dur: durations[i], liveTime, canWait:w.canWait, arrivals:w.arrivals, shift:w.shift,
        pass:!!(w.player||w.receiver) && !w.wait && !w.restartSetup && !w.carry && !w.save &&
            !w.shot && !w.collect && !w.recovery && !w.tackle && !w.foul,
        allowStep:liveTime && !play.restart && !w.distribution && !w.quick && !w.detach && !w.interception && !w.thrown,
        openPlay:liveTime && !play.restart && !play.move && !play.overload && !play.choice && !w.distribution,
        onComplete: i===wps.length-1 ? () => cues.complete?.() : null,
        sample: !!w.shift || (i === strike && !end?.fk && ['curl','chip','volley'].includes(end?.flight?.style)),
        onStart: () => {
            if(w.rise?.player.el?.landing3d)w.rise.player.el.landing3d.duration=w.rise.duration;
            if (w.aerial) {
                recordPose(w.aerial.attacker,'aerial',w.aerial.direction);
                recordPose(w.aerial.defender,'aerial',-w.aerial.direction);
            }
            if (w.prepare) {
                recordPose(w.actor,w.prepare,w.sign);
                playerAction(w.actor,w.prepare,Math.max(120,durations[i]),w.sign);
                if (!fast && w.prepare !== 'trap') showBallTag(BALL_ACTIONS[w.prepare],500);
            }
            if (w.wait) return;
            if (shooter && i===strike && play.kind==='penalty')releasePenaltyPlayers(shooter,keeper);
            if(w.detach){
                const p=w.detach;
                pitch.holder=null;
                p.tx=p.x;p.ty=p.y;p.vx=p.vy=0;
                pitch.overrides.set(p,{x:p.x,y:p.y});
            }
            if(w.deadBallPass||w.detach)pitch.setupWalk=false;
            if (w.distribution) pitch.overrides.clear();
            // Когда мяч покинул ногу, участники прессинга уже реагируют на новый пас.
            if(play.build && pitch.path[0]?.pass){
                for(const [p,target] of pitch.overrides)if(target?.support)pitch.overrides.delete(p);
            }
            // Закончив обычный пас, игрок снова может открыться. Будущие точки
            // приёма, стенка и исполнитель стандарта остаются под управлением эпизода.
            const released=pitch.holder;
            const lock=pitch.overrides?.get(released);
            if(released&&lock&&!lock.follow&&pitch.path[0]?.pass&&!play.restart&&!w.detach&&
                released!==(w.receiver||w.player)&&Math.hypot(lock.x-released.x,lock.y-released.y)<.2&&
                !pitch.path.some(seg=>seg.arrivals?.some(dest=>dest.player===released))){
                pitch.overrides.delete(released);
                released._approach=false;
            }
            w.run?.();
            const passer=w.quick||w.keeperPass||w.deadBallPass||pitch.holder;
            const seg=pitch.path[0];
            // Ставим метку именно на отрыв мяча после ожидания партнёра.
            if(seg?.pass&&!w.thrown&&!w.interception&&!w.out&&!w.corner&&!w.penaltySpot&&
                passer&&passer!==(w.receiver||w.player)&&seg.distance>.7){
                const gap=Math.hypot((passer.x-seg.fromX)*sim.format.len/100,(passer.y-seg.fromY)*sim.format.wid/100);
                if(gap<1.25){
                    const foot=playerTraits(passer).foot;
                    if(passer.el)passer.el.boot3d={action:w.quick?'quick':'pass',left:foot==='left',gap,
                        yaw:Math.atan2(seg.x-seg.fromX,(seg.y-seg.fromY)*.648),at:pitch.poseTime||0,duration:w.quick?175:240};
                    if(!w.quick&&(w.deadBallPass||!pitch.recording.at(-1)?.pose))recordPose(passer,'pass',direction,foot);
                }
            }
            if (play.move && !play.move.lost && !fast && i === strike - 1) {
                const label = play.move.layoff ? 'Пас под удар' : play.move.overlap ? 'Забегание и прострел' : play.move.cutInside ? 'Смещение в центр' : ATTACK_NAMES[play.move.type];
                showBallTag(label, Math.min(780, durations[i]/displayRate + 240));
            }
            if (shooter && i === strike) {
                const pose = end.flight?.style || (end.header ? 'header' : 'strike');
                recordPose(shooter,pose,direction,end.foot);
                playerAction(shooter,pose,pose === 'power' ? 390 : 320,direction,end.foot);
                if(!fast && end.finish)showBallTag(REBOUND_NAMES[end.finish.mode],590);
                else if (!fast && STRIKE_NAMES[pose]) showBallTag(STRIKE_NAMES[pose],520);
            } else if (w.keeperPass) {
                playerAction(w.keeperPass,w.thrown?'rollOut':'pass',320,-direction);
            } else if (w.quick) {
                recordPose(w.quick,'quick',direction,playerTraits(w.quick).foot);
                playerAction(w.quick,'quick',175,direction);
                if (!fast) showBallTag(BALL_ACTIONS.quick,440);
            } else if (pitch.holder && pitch.holder !== w.player && !w.corner && !w.penaltySpot && !w.out && !w.thrown && !w.recovery && !w.carry) {
                playerAction(pitch.holder, 'pass', 240);
            }
            if (pitch.holder && w.player !== pitch.holder) {
                pitch.holder = null;
                highlightPlayer(null);
            }
            if (!fast && i > 0 && !w.carry && !w.collect && !w.out && !w.thrown && !wps[i - 1].save) playSound('kick');
        },
        onArrive: () => {
            if(w.aerial){
                for(const p of [w.aerial.attacker,w.aerial.defender]){
                    if(p?.el)p.el.airLanding={at:pitch.poseTime||0,contest:w.aerial};
                }
            }
            if (w.miss || w.save || w.post || w.blocked) cues.finish?.();
            if (w.out || w.miss) cues.out?.();
            if (w.duel) cues.contact?.();
            if (w.foul) cues.foul?.();
            if (w.banner) showPitchBanner(w.banner);
            if (!fast && w.label && !w.control?.lost) showBallTag(w.label,500);
            if (w.out) {
                pitch.holder = null;
                highlightPlayer(null);
                recordFrame(null);
                if (!fast) showBallTag(w.out === 'corner' ? 'за лицевой' : 'аут');
                return;
            }
            if (w.beaten && (play.move?.feint?.sold || play.move?.jockey?.read === false)) playerAction(w.beaten, 'stumble', 420, -direction);
            if (w.duel) {
                const {action,stumble} = w.duel;
                recordFrame(null);
                recordPose(w.back,action,-direction);
                if (w.runner) {
                    const reaction = stumble ? 'stumble' : 'shield';
                    playerAction(w.runner,reaction,stumble ? 470 : 280,direction);
                    recordPose(w.runner,reaction,direction);
                    if(stumble&&(action==='tackle'||action==='shoulder'||w.foul)&&w.duel.impact>=.48){
                        const {impact,sign}=w.duel;
                        if(w.runner.el)w.runner.el.fall3d={at:pitch.poseTime||0,impact,sign};
                        recordContact(w.runner,'fall',sign,impact);
                    }
                }
                if (!fast && !w.foul) showBallTag(BALL_ACTIONS[action],480);
                pitch.holder = null;
                highlightPlayer(null);
                if (w.tackle && end.at.r > 77) standReaction(opp,'applause');
                if (!w.foul) return;
            }
            if (w.control) {
                const c = w.control;
                const guard = byNum(foes, c.marker);
                playerAction(w.player, c.action || 'trap', 320, -c.sign);
                if (c.duel) playerAction(guard, 'shoulder', 360, -c.sign);
                if (!fast && (c.heavy || c.lost)) showBallTag(c.heavy ? 'мяч отскочил' : 'борьба корпусом', 520);
                pitch.holder = null;
                highlightPlayer(null);
                recordFrame(null);
                recordPose(w.player,c.action || 'trap',-c.sign,c.receivingFoot);
                if(!fast && !c.heavy && !c.lost && !w.chest){
                    if(c.technique==='sole')showBallTag('Остановка подошвой',470);
                    if(c.technique==='push')showBallTag('Приём на ход',470);
                }
                if(w.chest){
                    recordContact(w.player,'chest',c.heavy?-1:1);
                    if(!fast&&!c.heavy)showBallTag('Приём грудью',480);
                }
                return;
            }
            if (w.receiver) {
                if (w.sweep || w.turnover) {
                    playerAction(w.receiver,w.sweep && race.hands?'low':'intercept',350,-direction);
                    if (w.sweep && !fast) showBallTag(race.hands?'Вратарь на выходе':'Вынос ногой',560);
                    cues.intercept?.();
                }
                // Отделяем первый контакт от следующей борьбы за отскок в повторе.
                recordFrame(w.receiver, w.bounce);
                if (w.clearance) playerAction(w.receiver,'header',320);
                if (w.rival) {
                    playerAction(w.receiver,w.toHeight ? 'header' : 'shield',340);
                    playerAction(w.rival,w.toHeight ? 'header' : 'shoulder',320,-direction);
                    if (!fast) showBallTag(w.toHeight ? 'Борьба в воздухе' : 'Борьба за подбор',500);
                }
                if (w.press && !fast) {
                    if (w.press.won) playerAction(w.receiver, 'tackle', 330, direction);
                    showBallTag(w.press.won ? 'возврат мяча' : 'выход из прессинга');
                }
                if (w.interception && !fast && !play.press) showBallTag(play.move?.cover?.won ? 'Подстраховка' : 'Перехват');
                pitch.holder = w.receiver;
                gainPossession(w.receivingSide,w.receiver);
                highlightPlayer(w.receiver);
                if (w.collect) {
                    const attempt=play.origin?.end || end;
                    if (w.pickup && !attempt.doubleSave && !play.loose?.followUp && (attempt.type === 'post' || attempt.xg >= .25)) {
                        addMoment(sim, attempt, side, pitch.recording.slice());
                    }
                }
                return;
            }
            if (w.blocked) {
                playerAction(w.blocker, 'block', 440);
                standReaction(opp, 'applause');
                pitch.holder = null; highlightPlayer(null); recordFrame(null);
                if (!fast) showBallTag('удар заблокирован');
                return;
            }
            if (w.post) { recordFrame(null); standReaction(side, 'sigh'); pitch.holder = null; highlightPlayer(null); if (!fast) { playSound('post'); showBallTag(w.bar ? 'перекладина!' : 'штанга!', 1200); } return; }
            if (w.offside) { pitch.holder = null; highlightPlayer(null); pitch.possession = opp; if (!fast) showOffsideFlag(run?.caught ? 'ЛОВУШКА · ОФСАЙД' : 'ОФСАЙД'); return; }
            if (w.runUp) {
                if (w.whistle && !fast) playSound('whistle-short');
                pitch.holder = null;
                highlightPlayer(null);
                recordFrame(null);
                return;
            }
            if(w.wait&&(w.marking||w.whistle&&play.kind==='corner'))recordFrame(pitch.holder);
            if (w.wait) { if (w.whistle && !fast) playSound('whistle-short'); return; }
            if (w.foul && w.victim && !fast) {
                // Фол: игрок падает (после жёсткого — катается по газону), соперники идут спорить с судьёй
                const vEl = $(playerElId(w.victim));
                if (vEl) { vEl.classList.add(w.hard ? 'rolling' : 'fallen'); setTimeout(() => vEl.classList.remove('fallen', 'rolling'), w.hard ? 1600 : 1000); }
                if (w.hard && pitch.ref && w.offender) {
                    const mates = foes.filter(p => p !== w.offender && p.position !== 'GK')
                        .sort((a, b) => Math.hypot(a.x - pitch.ref.x, a.y - pitch.ref.y) - Math.hypot(b.x - pitch.ref.x, b.y - pitch.ref.y)).slice(0, 2);
                    mates.forEach((p, i) => pitch.overrides && pitch.overrides.set(p, { x: pitch.ref.x + (i ? 2 : -2), y: pitch.ref.y + 2 }));
                }
            }
            if (w.save) {
                if(end.doubleSave&&!fast)showBallTag('Двойной сейв!',950);
                if (!play.spill && play.loose?.side !== side) {
                    standReaction(opp, 'cheer');
                    standReaction(side, 'sigh');
                } else if (!fast && !end.doubleSave) showBallTag('отскок');
                pitch.holder = w.deflect ? null : w.player || null;
                if (!w.deflect) gainPossession(opp,w.player);
                highlightPlayer(null);
                if (!fast) playSound('save');
            } else if (w.miss) {
                if (end?.xg > 0.18) standReaction(side, 'sigh');
                pitch.holder = null;
                highlightPlayer(null);
                // Следующий эпизод назначает движок. Таймер не переносит мяч.
            } else if (w.player && !w.foul && team.includes(w.player) && !(w.corner && play.kind === 'freekick')) {
                pitch.holder = w.player;
                highlightPlayer(w.player);
            } else {
                pitch.holder = null;
                highlightPlayer(null);
            }
            recordFrame(pitch.holder);
            if (w.penaltySpot) cues.penalty?.();
            // Опасный момент без гола (сейв, мимо при большом xG) — в ленту с кнопкой повтора
            if(w.save && end.doubleSave)addMoment(sim,end,side,pitch.recording.slice());
            else if ((w.save || w.miss) && !end?.doubleSave && !play.loose && !play.spill && end && (end.finish || end.xg >= 0.25 || String(end.type) === 'penalty-miss')) addMoment(sim, end, side, pitch.recording.slice());
            if (w.goal && end && end.cancelled) { cues.finish?.(); showCancelledGoal(sim, end, side); return; } // офсайд или VAR
            if (w.goal) {
                const ev = goalEv || events.find(e => e.type === 'goal');
                if (ev) {
                    recordHighlight(sim, ev, pitch.recording.slice());
                    cues.finish?.();
                    onGoalAnimation(sim, ev);
                }
            }
        }
    }));
    pitch.focus = { x: wps[0].x, y: wps[0].y };
    // Когда мяч влетит в ворота (для показа гола на табло ровно в этот момент)
    // и когда бьющий получает мяч / эпизод заканчивается (для комментатора)
    let acc = 0, goalAt = null, finishAt = null, shotAt = null, outAt = null, collectionAt = null, duelAt = null;
    pitch.path.forEach((seg, i) => {
        const w = wps[i];
        if ((w.goal || w.save || w.miss || w.blocked || w.post || w.shot) && shotAt === null) shotAt = acc;
        acc += w.estimate/displayRate;
        if ((w.goal || w.save || w.miss || w.blocked || w.post || w.shot || w.foul) && finishAt === null) finishAt = acc;
        if (w.collect && collectionAt === null) collectionAt = acc;
        if (w.clearance) finishAt = acc;
        if (w.pickup) collectionAt = acc;
        if (w.out || w.miss) outAt = acc;
        if (w.duel) duelAt = acc;
        if (w.goal && goalAt === null) goalAt = acc;
    });
    return { goalAt, shotAt, finishAt, outAt, collectionAt, duelAt, cues, total: acc };
}

// Пока показан крупный план, общий план завершает тот же пенальти.
// После возврата камеры мяч уже у вратаря, в сетке или за линией ворот.
function releasePenaltyPlayers(taker,keeper){
    for(const [p,point] of pitch.overrides){
        if(p!==taker && p!==keeper)pitch.overrides.delete(p);
        else if(point)delete point.penaltyLock;
    }
}

function playPenaltyFlight(sim,shotDir,cues,view) {
    const {side,out,end} = sim.play;
    const opp = otherSide(side);
    const keeper = sim.sides[opp].onPitch.find(p=>p.position==='GK');
    const saved = end.outcome === 'save', post = end.outcome === 'post';
    const fmt=sim.format||MATCH_FORMATS[11];
    const radius=fmt.goalWidth*50/fmt.wid;
    const aim=shotDir==='left'?-1:shotDir==='right'||post?1:0;
    const target={x:abs(side,saved?97:post?99.2:100),
        y:out?.at.y??50+aim*radius*(post?1:.76)};
    pitch.holder = null;
    highlightPlayer(null);
    const taker=sim.sides[side].onPitch.find(p=>p.number===end.taker);
    const reach=view&&keeper?meetBall(keeper,saved?target:{x:abs(side,98),y:50+(view.diveDir==='left'?-1:view.diveDir==='right'?1:0)*radius*.68},.18):null;
    const pace=view?.pace ?? 1;
    const attempt={...target,shot:true,net:end.type==='penalty-goal',post,dur:view?435*pace:240,loft:3,
        kick:taker?{player:taker,action:'strike',left:end.foot==='left'}:null,
        stop:view&&keeper?{player:keeper,saved,action:view.diveDir==='center'?'low':'dive',sign:view.diveDir==='left'?-1:1,delay:.18,height:.24}:null,
        motion:reach||(saved?meetBall(keeper,target):null),
        onStart:()=>{
            releasePenaltyPlayers(taker,keeper);
            if(!view)return;
            recordFrame(taker);
            recordPose(taker,'strike',side==='team1'?1:-1,end.foot);
            playerAction(taker,'strike',340,side==='team1'?1:-1,end.foot);
            const pose=view.diveDir==='center'?'low':'dive', sign=view.diveDir==='left'?-1:1;
            recordPose(keeper,pose,sign);
            playerAction(keeper,pose,580,sign);
            if (view.onKick) view.onKick(); else playSound('kick');
        },
        onArrive:()=>{
            if (saved && keeper) {
                pitch.holder = keeper;
                pitch.possession = opp;
                highlightPlayer(keeper);
            }
            if (out) cues.out?.();
            if(view){
                recordFrame(pitch.holder);
                const ev=sim.events.findLast(e=>e.type==='goal'&&e.shotType==='penalty'&&e.side===side&&e.minute===sim.minute);
                if(attempt.net&&ev)recordHighlight(sim,ev,pitch.recording.slice());
                if(!view.onKick && (saved||post))playSound(saved?'save':'post');
                if(!attempt.net){standReaction(side,'sigh');standReaction(opp,saved?'cheer':'applause');}
                later(view.onDone,260*pace);
            }
        }};
    pitch.path=[attempt];
    if(view&&taker){
        const spot={x:pitch.ball.x,y:pitch.ball.y};
        pitch.overrides.set(taker,{x:abs(side,fmt.penalty-280/fmt.len),y:50.5,penaltyLock:true});
        pitch.path.unshift({...spot,dur:470*pace,loft:0,runUp:freeKickRunUp(taker,side,spot)});
    }
}

function onGoalAnimation(sim, ev) {
    const field = $('football-field');
    const goalEl = field.querySelector((ev.side==='team1')===(pitch.ends>0) ? '.goal-right' : '.goal-left');
    goalEl?.classList.add('net-shake');
    setTimeout(() => goalEl?.classList.remove('net-shake'), 700);
    showGoalBanner(ev);
    fanCelebrate(ev.side, sim);
    standReaction(ev.side, 'cheer');
    if(typeof Telecast!=='undefined')Telecast.react(ev.side,'goal');
    standReaction(otherSide(ev.side), 'sigh');
    if (pitch.msPerMinute >= 250) cameraPunch(1.2);
    // В последнюю минуту периода следующий розыгрыш назначает арбитр после перерыва.
    if (!pitch.livePenalty || sim.isOver || interludeOn || !simStep) return;
    const duration = pitch.reduceMotion?.matches?0:clampv(970+pitch.msPerMinute*2.7,1200,3500);
    startCenterRestart(sim, otherSide(ev.side), duration);
    if(duration&&pitch.restart)pitch.restart.group=startCelebration(sim,ev,duration);
}

// Одни и те же координаты для выхода из тоннеля, пропуска заставки и возврата после гола.
function kickoffLayout(sim, kicking) {
    const positions = [];
    let taker, receiver;
    for (const side of ['team1', 'team2']) {
        const players = sim.sides[side].onPitch;
        const field = players.filter(p => p.position !== 'GK');
        const depth = p => rel(side, p.baseX);
        if (side === kicking) {
            const priority = p => depth(p) - Math.abs(p.baseY - 50) * 0.32;
            taker = [...field].sort((a,b) => priority(b) - priority(a))[0];
        }
        // Соперник за пределами центрального круга, крайние игроки сохраняют ширину.
        const limit = side === kicking ? 46 : 40;
        const scale = limit / Math.max(limit, ...field.map(depth));
        for (const p of players) {
            const x = p === taker ? 49 : p.position === 'GK' ? 6 : Math.max(10, depth(p) * scale);
            positions.push({p, x:abs(side,x), y:p === taker ? 50 : p.baseY});
        }
    }
    const distance = q => Math.hypot(q.x - 50, (q.y - 50) * .66) + (q.p.position === 'MID' ? 0 : 13);
    receiver = positions.filter(q => q.p.side === kicking && q.p !== taker && q.p.position !== 'GK')
        .sort((a,b) => distance(a) - distance(b))[0];
    return {positions,taker,receiver};
}

function pitchKickoff(instant, side) {
    const sim=pitch.sim;
    const sign=endsForMinute(sim.minute+(sim.periodKick?1:0),sim.format);
    if(sign!==pitch.ends && !instant){
        // Начать переход с текущего места каждого игрока в стадионе.
        pitch.cam.x=100-pitch.cam.x;
        pitch.cam.y=100-pitch.cam.y;
        for(const p of [...sim.sides.team1.onPitch,...sim.sides.team2.onPitch,pitch.ref,pitch.restart?.returnFrom]){
            if(!p)continue;
            p.x=100-p.x;p.y=100-p.y;
            p.vx=p.vy=0;
        }
    }
    pitch.ends=sign;
    const layout = kickoffLayout(pitch.sim, side);
    pitch.kickoff = true;
    pitch.possession = side;
    pitch.holder = null;
    pitch.path = [];
    // Возобновление после гола или перерыва не обрывает плавную
    // смену скорости. Новый матч начинает со своей настройки.
    if (pitch.clockSim!==pitch.sim) {
        pitch.rate=0;
        pitch.budget=0;
        pitch.hotPlay=false;
        pitch.requestedMs=null;
        pitch.poseTime=0;
        pitch.clockSim=pitch.sim;
    }
    // Если свисток пришёл внутри фиксированного шага, остаток времени этого кадра
    // принадлежит следующей атаке. Его потеря зависела от FPS и скорости просмотра.
    if(!pitch.stepping)pitch.budget=0;
    pitch.ticks=0;
    pitch.lastSegment=null;
    pitch.sim.fieldRead=null;
    pitch.overrides = new Map();
    pitch.cam.shot = null;
    pitch.cam.boost = 0;
    pitch.cam.wide=0;
    if (instant) placeBall(50, 50);
    pitch.focus = { x: 50, y: 50 };
    highlightPlayer(null);
    for (const q of layout.positions) {
        const {p,x,y} = q;
        p.tx = x; p.ty = y;
        q.fromX = p.x; q.fromY = p.y;
        q.dist = Math.hypot(x - p.x, (y - p.y) * .66);
        p.vx = p.vy = 0;
        p._approach = false;
        if (instant) moveToKickoff(q,1);
    }
    return layout;
}

function moveToKickoff(q, k) {
    const {p,x,y,fromX,fromY} = q;
    const u = k * k * (3 - 2 * k);
    p.x = p._lx = k === 1 ? x : fromX + (x - fromX) * u;
    p.y = p._ly = k === 1 ? y : fromY + (y - fromY) * u;
    p._run = k < 1 && q.dist > 3;
    if (!p.el) return;
    p.el.style.left = stadiumCoord(p.x) + '%';
    p.el.style.top = stadiumCoord(p.y) + '%';
    p.el.classList.toggle('running', p._run);
    p._face = p._run ? Math.sign(x - fromX) || 1 : p.side === 'team1' ? 1 : -1;
    p.el.style.setProperty('--face',p._face*pitch.ends);
}

// Это игровое время анимации. Пауза, повтор и скрытая вкладка не расходуют его.
function stepCenterRestart(dt) {
    const scene = pitch.restart;
    scene.elapsed += dt * 1000;
    if (!scene.layout && scene.elapsed < scene.celebrate) {
        computeTargets();
        stepPlayers(dt);
        return;
    }
    if (!scene.layout) {
        scene.group=null;
        scene.returnFrom = { ...pitch.ball };
        scene.layout = pitchKickoff(false, scene.side);
        const longest = Math.max(...scene.layout.positions.map(q => q.dist));
        scene.duration = longest < .1 || pitch.reduceMotion?.matches ? 0
            : clampv(pitch.msPerMinute * 2.4, 600, 2400);
        scene.elapsed = 0;
    }
    const {positions,taker,receiver} = scene.layout;
    if (!scene.whistled) {
        const from = scene.returnFrom;
        const t = scene.duration ? Math.min(1, scene.elapsed / (scene.duration * .8)) : 1;
        const u = t * (2 - t);
        placeBall(from.x + (50 - from.x) * u, from.y + (50 - from.y) * u, 0,
            (from.height || 0) * (1 - u) + bounceHeight(t, 0, 7));
        let ready = true;
        for (const q of positions) {
            const time = scene.duration * clampv(q.dist / 48, .42, 1);
            const k = time && q.dist > .01 ? Math.min(1, scene.elapsed / time) : 1;
            moveToKickoff(q,k);
            if (k < 1) ready = false;
        }
        if (!ready || scene.elapsed < scene.duration + 180) return;
        scene.whistled = true;
        scene.elapsed = 0;
        highlightPlayer(taker);
        playSound(scene.celebrate ? 'whistle-short' : 'whistle-long');
        return;
    }
    if (scene.elapsed < 130) return;
    if (!scene.kicked) {
        scene.kicked = true;
        playerAction(taker, 'pass', 240);
        playSound('kick');
        highlightPlayer(null);
    }
    const k = Math.min(1, (scene.elapsed - 130) / clampv(pitch.msPerMinute * .55, 180, 480));
    const u = k * (1.3 - .3 * k);
    if (receiver) placeBall(50 + (receiver.x - 50) * u, 50 + (receiver.y - 50) * u);
    if (k < 1) return;
    pitch.holder = receiver?.p || null;
    highlightPlayer(pitch.holder);
    pitch.kickoff = false;
    pitch.restart = null;
    scene.done();
}

function startCelebration(sim, ev, ms) {
    if (!ev.player || !pitch.overrides) return;
    const side = ev.side, opp = otherSide(side);
    const team = sim.sides[side].onPitch, foes = sim.sides[opp].onPitch;
    const scorer = team.find(p => p.number === ev.player.number);
    if (!scorer) return;
    const sign=scorer.y<50?-1:1;
    const distance=p=>Math.hypot((p.x-scorer.x)*1.05,(p.y-scorer.y)*.68);
    const partners=team.filter(p=>p!==scorer&&p.position!=='GK')
        .sort((a,b)=>distance(a)-distance(b)).slice(0,4);
    // Ведём автора к ближайшей трибуне. Если партнёры далеко, сокращаем рывок.
    const run=clampv(5-(partners.length?distance(partners[0])*.23:0),1.6,5);
    const x=clampv(scorer.x+(side==='team1'?1:-1)*run*.34,6,94);
    const y=clampv(scorer.y+sign*run/.68,12,88);
    const members=new Map();
    const place=(p,offset,depth,index)=>{
        const target={x:x+offset/1.05,y:y-sign*depth/.68};
        members.set(p,{lead:!index,index,offset,sign,target});
        pitch.overrides.set(p,target);
    };
    place(scorer,0,0,0);
    // Ближайшая пара обнимает автора за плечи, ещё двое подходят вторым рядом.
    for(let i=0;i<partners.length;i+=2){
        const pair=partners.slice(i,i+2).sort((a,b)=>a.x-b.x);
        pair.forEach((p,j)=>place(p,(j?1:-1)*(i ? .51:.68),i ? .92:.18,i+j+1));
    }
    playerAction(scorer, 'celebrate', Math.round(ms * 0.9));
    cameraFollow(scorer, ms * 0.85);
    foes.forEach(p => { if (p.el) p.el.classList.add('dejected'); });
    setTimeout(() => foes.forEach(p => { if (p.el) p.el.classList.remove('dejected'); }), ms);
    return {scorer,members,sign};
}

// ===== Карточка от судьи и табло замены =====
function showCardAnim(ev) {
    if (!ev.player) return;
    const el = $(playerElId(ev.player));
    if (!el) return;
    const card = document.createElement('span');
    card.className = `card-pop ${ev.type === 'card-red' ? 'red' : 'yellow'}`;
    el.appendChild(card);
    setTimeout(() => card.remove(), 1900);
}

function showSubBoard(ev) {
    const field = $('field-hud') || $('football-field'); // слой поверх поля — камера его не трогает
    if (!field || !ev.out || !ev.sub) return;
    field.querySelector('.sub-board')?.remove();
    const el = document.createElement('div');
    el.className = `sub-board ${ev.side}`;
    el.innerHTML = `<span class="sb-out">${ev.out.number}</span><span class="sb-arrows">⇄</span><span class="sb-in">${ev.sub.number}</span>
        <small>${escapeHtml(shortName(ev.out.name))} → ${escapeHtml(shortName(ev.sub.name))}</small>`;
    field.appendChild(el);
    setTimeout(() => el.remove(), 2400);
}

// Титр гола поверх нижнего края кадра, без изменения высоты поля.
let goalTickerTimer = null;
function showGoalBanner(ev) {
    const ticker = $('goal-ticker');
    if (!ticker) return;
    const clip = replayForGoal(ev);
    const player = ev.player?.name || ev.team.name;
    const label = ev.shotType === 'penalty' ? 'Гол с пенальти' : 'Гол';
    const note = ev.assister ? `${assistLabel(ev.setPiece)} · ${ev.assister.name}` : SHOT_TYPE_LABELS[ev.shotType];
    const minute = clip?.minute || `${ev.minute}′`;
    ticker.innerHTML = `${crestHtml(ev.team, 'sm')}<div><span class="broadcast-goal-label">${label} · ${minute}</span>
        <strong>${escapeHtml(player)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ''}</div>
        ${clip ? '<button type="button" class="broadcast-clip-button">▶ Повтор</button>' : ''}`;
    if (clip) {
        const button = ticker.querySelector('button');
        button.disabled = !canPlayLiveReplay();
        button.onclick = () => openMatchReplay([clip]);
    }
    ticker.hidden = false;
    clearTimeout(goalTickerTimer);
    goalTickerTimer = setTimeout(hideGoalTicker, 4500);
}

function hideGoalTicker() {
    clearTimeout(goalTickerTimer);
    const ticker = $('goal-ticker');
    if (ticker) ticker.hidden = true;
}

// ===== Стандарты: расстановка как в трансляции =====
// Разбег заканчивается у точки штрафного. После контакта движется только мяч.
function freeKickRunUp(taker, side, spot) {
    const start = pitch.overrides.get(taker);
    const contact = { x: spot.x + (side === 'team1' ? -0.85 : 0.85), y: spot.y };
    let from;
    return progress => {
        from ||= { x:taker.x, y:taker.y };
        const approach = progress < 0.74;
        const a = approach ? from : start, b = approach ? start : contact;
        const t = approach ? progress / 0.74 : (progress - 0.74) / 0.26;
        taker.x = a.x + (b.x - a.x) * t;
        taker.y = a.y + (b.y - a.y) * t;
        taker.vx = taker.vy = 0;
        pitch.overrides.set(taker, { x: taker.x, y: taker.y,penaltyLock:start?.penaltyLock });
        if (progress === 1 && taker.el && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            taker.el.querySelector('.pf-leg-r')?.animate(
                [{ transform: 'rotate(28deg)' }, { transform: 'rotate(-52deg)' }, { transform: 'rotate(0)' }],
                { duration: 230, easing: 'ease-out' }
            );
        }
    };
}

function stagePlace(side, p, r, y) {
    const pt = { x: abs(side, clampv(r, 2, 98)), y: clampv(y, 3, 97) };
    pitch.overrides.set(p, pt);
}

// Сколько длится расстановка на угловой и штрафной (зависит от выбора в настройках и скорости матча)
function setPieceSetupMs(interval) {
    const mode = (typeof prefs !== 'undefined' && prefs.spMode) || 'normal';
    if (mode === 'fast') return 0;
    const n = interval ?? (typeof normalMatchInterval === 'function' ? normalMatchInterval() : 600);
    if (n < 250) return Math.round(n * (mode === 'show' ? 3 : 2));
    return mode === 'show' ? Math.round(clampv(n * 3, 1600, 3200)) : Math.round(clampv(n * 2, 700, 2000));
}

// Штрафной: стенка в 9,15 м на линии «мяч — ворота», атакующие и опекуны в штрафной, вратарь в воротах
function stageFreeKick(side, team, foes, fk) {
    const fmt=pitch.sim?.format||MATCH_FORMATS[11];
    const bx = fk.r * fmt.len/100, by = fk.y * fmt.wid/100;
    const gx = fmt.len, gy = fmt.wid/2;
    const d = Math.hypot(gx - bx, gy - by) || 1;
    const ux = (gx - bx) / d, uy = (gy - by) / d;
    const cx = bx + ux * fmt.wall, cy = by + uy * fmt.wall;
    const n = fk.noWall?0:Math.min(fmt.size-3,Math.abs(fk.y - 50) < 15 ? 4 : 3);
    const ballAbs = { x: abs(side, fk.r), y: fk.y };
    const field = foes.filter(p => p.position !== 'GK');
    const wall = [...field].sort((a, b) => Math.hypot(a.x - ballAbs.x, a.y - ballAbs.y) - Math.hypot(b.x - ballAbs.x, b.y - ballAbs.y)).slice(0, n);
    const blocker = field.find(p => p.number === fk.blocker);
    if (blocker && wall.length) {
        const center = Math.floor(wall.length / 2);
        const previous = wall.indexOf(blocker);
        if (previous >= 0) wall[previous] = wall[center];
        wall[center] = blocker;
    }
    wall.forEach((p, i) => {
        const off = (i - (n - 1) / 2) * 1.8;             // игроки стенки плечом к плечу (с запасом под размер фишек)
        stagePlace(side, p, (cx - uy * off)*100/fmt.len, (cy + ux * off)*100/fmt.wid);
    });
    const gk = foes.find(p => p.position === 'GK');
    if (gk) stagePlace(side, gk, 98.4, 50 + (fk.y - 50) * 0.12);
    const taker = team.find(p => p.number === fk.taker);
    const att = team.filter(p => p !== taker && p.position !== 'GK')
        .sort((a, b) => ({ FWD: 0, DEF: 1, MID: 2 }[a.position] - { FWD: 0, DEF: 1, MID: 2 }[b.position])).slice(0, fk.direct ? 3 : 5);
    att.forEach((p, i) => stagePlace(side, p, 87 + (i % 2) * 3, 36 + i * (28 / Math.max(1, att.length - 1))));
    field.filter(p => !wall.includes(p)).slice(0, att.length).forEach((p, i) => stagePlace(side, p, 89.5 + (i % 2) * 2, 37.5 + i * (28 / Math.max(1, att.length - 1))));
    if (taker) stagePlace(side, taker, fk.r - 2.6, fk.y + (fk.y < 50 ? -2 : 2));
    if(fk.noWall)for(const players of [team,foes]){
        const field=players.filter(p=>p!==taker&&p.position!=='GK');
        field.forEach((p,i)=>stagePlace(side,p,fk.r-(players===team?17:13),18+i*64/Math.max(1,field.length-1)));
    }
    cameraGoalView(side, abs(side, fk.r), fk.y, 8000);
}

// Пенальти: мяч на точке, вратарь на линии, остальные за пределами штрафной
// Места ожидания в метрах. У малых форматов используем разметку их
// арен и дистанцию для стандартов, заданную в MATCH_FORMATS.
function penaltyLayout(side,team,foes,taker,fmt){
    const places=new Map();
    const keeper=foes.find(p=>p.position==='GK');
    const add=(p,r,y)=>{if(p)places.set(p,{x:abs(side,r),y});};
    add(keeper,100,50);
    add(taker,fmt.penalty-2.8*100/fmt.len,50.5);
    const depth=fmt.size===11?16.5:fmt.size===8?11:6;
    const distance=fmt.wall+.85;
    for(const group of [foes,team]){
        const players=group.filter(p=>p!==taker&&p!==keeper&&p.position!=='GK')
            .sort((a,b)=>a.baseY-b.baseY);
        const row=group===team?1:0;
        const span=Math.min(fmt.wid*.63,Math.max(1,players.length-1)*3.9);
        players.forEach((p,i)=>{
            const across=players.length===1?0:(i/(players.length-1)-.5)*span;
            const back=Math.max(depth+1.15,fmt.mark+Math.sqrt(Math.max(0,distance**2-across**2)));
            const hold=row && p.position==='DEF'?fmt.len*.13:0;
            add(p,100-(back+row*2.35+hold)*100/fmt.len,50+across*100/fmt.wid);
        });
    }
    const own=team.find(p=>p.position==='GK');
    if(own!==taker)add(own,20,50);
    return places;
}

function stagePenalty(side,team,foes,taker){
    const fmt=pitch.sim?.format||MATCH_FORMATS[11];
    const places=penaltyLayout(side,team,foes,taker,fmt);
    for(const [p,point] of places)pitch.overrides.set(p,point);
    cameraGoalView(side,abs(side,fmt.penalty-1),50,3000,true);
    return places;
}

// Надпись поверх поля: «ПЕНАЛЬТИ», «ШТРАФНОЙ»…
function showPitchBanner(text) {
    const field = $('field-hud') || $('football-field'); // слой поверх поля — камера его не трогает
    if (!field) return;
    field.querySelector('.pitch-banner')?.remove();
    const el = document.createElement('div');
    el.className = 'pitch-banner';
    el.textContent = text;
    field.appendChild(el);
    setTimeout(() => el.remove(), 1800);
}

// ===== Стадион матча: узор газона и подпись =====
function matchVenue(sim) {
    const m = sim.match;
    const fmt=sim.format||MATCH_FORMATS[m.formatSize];
    if(fmt?.rolling)return {name:fmt.ground,capacity:fmt.capacity,formatSize:fmt.size,
        pattern:fmt.size===7?'checks':'wide',neutral:!sim.homeSide};
    const home = sim.homeSide ? m[sim.homeSide] : null;
    const national = home && typeof NATIONS !== 'undefined' && NATIONS[home.name];
    if (!home || national) {
        const h = hashString('venue:' + m.team1.name + m.team2.name + (m.roundName || ''));
        const name = national ? 'Домашнее поле · ' + home.name : m.isFinal ? 'Нейтральное поле · финал' : 'Нейтральное поле';
        return { name, capacity: 60000, pattern: PITCH_PATTERNS[Math.floor(h * PITCH_PATTERNS.length)], neutral: !home };
    }
    return stadiumOf(home.name);
}

function describeVenue(sim) {
    const v = matchVenue(sim);

    const crowd = Math.round(v.capacity * (0.8 + hashString('crowd:' + sim.match.id + sim.leg + sim.match.team1.name) * 0.2));
    // Время матча: днём — солнце и тени, вечером — закат, ночью — прожекторы
    const th = hashString('time:' + sim.match.team1.name + sim.match.team2.name + sim.leg + (sim.match.roundName || ''));
    const time = th < 0.4 ? 'day' : (th < 0.7 ? 'evening' : 'night');
    const timeLabel = v.formatSize===5?'💡 освещение зала':{ day: '☀️ дневной матч', evening: '🌇 вечерний матч', night: '🌙 под прожекторами' }[time];
    return { ...v, crowd, time, timeLabel, homeSide:sim.homeSide, leg:sim.leg };
}

function applyVenue(sim) {
    const v = describeVenue(sim);
    const {crowd,time,timeLabel}=v;
    const field = $('football-field');
    if (field) {
        field.dataset.pattern = v.pattern;
        field.dataset.time = time;
        if (!field.querySelector('.pitch-surface')) {
            const surf = document.createElement('div');
            surf.className = 'pitch-surface';
            field.insertBefore(surf, field.firstChild);
        }
    }
    setText('field-venue', `🏟️ ${v.name} · ${crowd.toLocaleString('ru-RU')} зрителей · ${timeLabel}`);
    sim.venue = v;
    return sim.venue;
}

function addMoment(sim, end, side, frames) {
    if (frames.length < 2 || !state.activeMatch) return;
    const team=sim.sides[end.doubleSave?otherSide(side):side].team;
    const keeper=end.doubleSave && sim.sides[otherSide(side)].onPitch.find(p=>p.number===end.keeper);
    const shooter = sim.sides[side].onPitch.concat(sim.sides[side].subbedOff || []).find(p => p.number === (end.shooter ?? end.taker));
    const kind = end.doubleSave ? 'Двойной сейв' : end.type === 'save' ? 'Сейв' : (String(end.type) === 'penalty-miss' ? 'Нереализованный пенальти' : 'Опасный момент');
    const minute = sim.minuteLabel ? sim.minuteLabel() : sim.minute;
    const clip = { frames, weather:sim.weather, side, team, doubleSave:end.doubleSave, label: kind, minute: `${minute}′`, player: keeper?.name||shooter?.name, leg: sim.leg, min: sim.minute, plus: sim.plus };
    highlights.moments.push(clip);
    if (highlights.moments.length > SAVED_REPLAY_MOMENTS) highlights.moments.shift();
    const detail = keeper?kind+' · '+keeper.name:`${kind}${shooter ? ' · ' + shooter.name : ''}${end.xg ? ' · xG ' + end.xg.toFixed(2) : ''}`;
    addMatchEvent(sim.match, `${minute}′`, 'moment', detail, team, '', clip);
}

// ===== Фигурка игрока: голова, футболка цвета формы, шорты, ноги (на бегу — шаг) =====
// Цвета — из CSS-переменных команды (--shirt, --shorts), разворот по направлению бега — --face
const PLAYER_FIGURE = `<svg class="player-fig" viewBox="0 0 22 30" aria-hidden="true">
    <ellipse class="pf-shadow" cx="11" cy="28.6" rx="6" ry="1.4"/>
    <path class="pf-arm pf-arm-l" d="M4.6 12.5 L3.2 15.6 L4 18.4"/>
    <path class="pf-arm pf-arm-r" d="M17.4 12.5 L18.8 15.6 L18 18.4"/>
    <path class="pf-leg pf-leg-l" d="M8.6 21.5 L8 27.6"/>
    <path class="pf-leg pf-leg-r" d="M13.4 21.5 L14 27.6"/>
    <rect class="pf-shorts" x="6.2" y="17.2" width="9.6" height="5" rx="1.3"/>
    <path class="pf-shirt" d="M6.3 8.6 Q11 7.1 15.7 8.6 L18.8 11.8 L16.9 13.9 L15.9 12.7 V18.2 H6.1 V12.7 L5.1 13.9 L3.2 11.8 Z"/>
    <circle class="pf-head" cx="11" cy="4.7" r="3.4"/>
    <path class="pf-hair" d="M7.6 4.3 A3.4 3.4 0 0 1 14.4 4.3 Q11 2.7 7.6 4.3 Z"/>
</svg>`;

function playerInnerHtml(number, shortName) {
    return `${PLAYER_FIGURE}<span class="player-num">${escapeHtml(number)}</span><span class="player-name">${escapeHtml(shortName)}</span>`;
}

// ===== Камера трансляции: поле чуть наклонено и приближено, камера плавно ведёт мяч; гол — наезд =====
pitch.cam = { x: 50, y: 50, z: 1, boost: 0 };
const CAM_TILT = 12; // градусов

function cameraOn() {
    return !(typeof prefs !== 'undefined' && prefs.camera === false);
}

// Ширина плана зависит от всей передачи, а не только оставшейся
// дистанции. После приёма возвращаем крупность медленнее, чем раскрываем.
function broadcastFrame(c,ball,seg,dt,mobile,fast) {
    const dx=(seg?.x??ball.x)-ball.x,dy=(seg?.y??ball.y)-ball.y;
    const length=seg?.pass ? seg.distance??Math.hypot(dx,dy*.66) : 0;
    const spread=clampv((length-17)/24,0,1);
    const target=spread*spread*(3-2*spread);
    const previous=c.wide||0;
    c.wide=previous+(target-previous)*(1-Math.exp(-dt*(target>previous?10:2.1)));
    const lead=fast ? .12 : seg?.shot ? .3 : .14+.23*c.wide;
    const x=ball.x+clampv(dx*lead,-14,14),y=ball.y+clampv(dy*lead,-19,19);
    const close=Math.max(0,Math.abs(x-50)-25)/25;
    const near=fast?1.045:(mobile?1.12:1.2)+close*.16+clampv((c.boost||0)*1.6,0,1)*.2;
    return {x,y,z:1+(near-1)*(1-c.wide),tilt:CAM_TILT-8*c.wide};
}

function resetFlatCamera(){
    const rig=$('stadium');
    rig?.style.removeProperty('transform');
    rig?.style.removeProperty('--cam-rz');
    Object.assign(pitch.cam,{x:50,y:50,z:1,wide:0,boost:0,shot:null,tilt:0,rz:0,_rzStr:undefined});
}

function stepCamera(dt) {
    const field = $('football-field');
    const rig = $('stadium') || field; // камера двигает стадион целиком: поле вместе с трибунами
    if (!field) return;
    pitch.reduceMotion ??= matchMedia('(prefers-reduced-motion: reduce)');
    if (pitch.walkout || pitch.kickoff || pitch.reduceMotion.matches || (!cameraOn() && !pitch.cam.forced) || !pitch.sim) {
        if (rig.style.transform) { rig.style.transform = ''; rig.style.removeProperty('--cam-rz'); }
        pitch.cam.rz = 0; pitch.cam._rzStr = undefined;
        return;
    }
    const c = pitch.cam;
    if (c.rz == null) c.rz = 0;
    const mobile = window.innerWidth < 760;
    const now = performance.now();
    const shot = c.shot && now < c.shot.until ? c.shot : null;
    if (c.shot && !shot) c.shot = null;
    const replay = field.classList.contains('replaying');
    if (c.boost > 0) c.boost -= dt;

    // В проекции сверху сохраняем пропорции поля и оставляем место для ворот.
    const view=broadcastFrame(c,pitch.ball,replay?null:pitch.path[0],dt,mobile,pitch.msPerMinute<250);
    const target=shot?.kind==='follow'?shot.target:null;
    const tx0=target?.x??view.x,ty0=target?.y??view.y;
    const zT=shot?(mobile?1.12:1.18):Math.min(view.z,mobile?1.065:1.105);
    const k = 1 - Math.exp(-dt * (shot ? 3 : pitch.path[0]?.shot ? 4.2 : 2.4));
    const zoomRate=!shot && c.wide>.18 && zT<c.z ? 7 : 2.5;
    c.z += (zT - c.z) * (1 - Math.exp(-dt * zoomRate));
    c.x += (tx0 - c.x) * k;
    c.y += (ty0 - c.y) * k;
    const limit=(1-1/c.z)*50;
    const tx=clampv(50-c.x,-limit,limit),ty=clampv(50-c.y,-limit,limit);
    rig.style.transform=`scale(${c.z.toFixed(4)}) translate(${(tx*pitch.ends).toFixed(3)}%, ${(ty*pitch.ends).toFixed(3)}%)`;
}

// Наезд камеры на момент (гол, пенальти)
function cameraPunch(seconds = 1.6) {
    pitch.cam.boost = seconds;
}

// Ракурс «из-за спины бьющего» на штрафной и пенальти: точка между мячом и воротами, ворота — вверху кадра
function cameraGoalView(side, ballX, ballY, ms = 2600, penalty = false) {
    if (!cameraOn() || pitch.msPerMinute < 250 || prefs.spMode === "fast") return;
    const mpm = typeof normalMatchInterval === "function" ? normalMatchInterval() : (pitch.msPerMinute || 1000);
    if (prefs.spMode !== "show" && !(penalty && mpm >= 350) && (pitch.setupMs || 0) < 900) return; // без паузы на расстановку разворот камеры не успевает — остаёмся на общем плане
    ms = Math.min(ms, penalty ? mpm * 2.4 : (pitch.setupMs || 0) + mpm * 1.6);
    const goalX = side === 'team1' ? 100 : 0;
    pitch.cam.shot = { kind: 'goal-view', until: performance.now() + ms,
        cx: ballX + (goalX - ballX) * 0.45, cy: ballY + (50 - ballY) * 0.3, rz: side === 'team1' ? -90 : 90 };
}

// Крупный план игрока
function cameraFollow(target, ms = 2000) {
    if (!cameraOn() || pitch.msPerMinute < 250 || !target) return;
    pitch.cam.shot = { kind: 'follow', target, until: performance.now() + ms };
}

// ----- Переключатель камеры прямо на поле: «ТВ-камера» ведёт мяч, «Всё поле» — неподвижный общий план -----
function renderCameraToggle() {
    const b = $('btn-camera');
    if (!b) return;
    const tv = cameraOn();
    const icon=tv
        ? '<rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4z"/>'
        : '<rect x="1" y="4" width="22" height="16" rx="1"/><circle cx="12" cy="12" r="3"/><path d="M12 4v16M1 9h4v6H1m22-6h-4v6h4"/>';
    b.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" style="vertical-align:middle">${icon}</svg> <span>${tv?'ТВ-камера':'Всё поле'}</span>`;
    b.classList.toggle('fixed', !tv);
    b.setAttribute('aria-label', tv ? 'Камера · ТВ-режим' : 'Камера · всё поле');
    b.setAttribute('aria-pressed', String(tv));
}

function toggleCamera() {
    setPref('camera', !cameraOn());
    Telecast.invalidate();
    resetFlatCamera();
    renderCameraToggle();
}

(function initCameraToggle() {
    const b = $('btn-camera');
    if (!b) return;
    b.onclick = toggleCamera;
    renderCameraToggle();
    document.addEventListener('keydown', e => {
        if ((e.key === 'c' || e.key === 'с' || e.key === 'C' || e.key === 'С') && !e.ctrlKey && !e.metaKey && !e.altKey
            && !(e.target.closest && e.target.closest('input, textarea, select')) && $('field-viewport') && $('field-viewport').offsetParent) toggleCamera();
    });
})();

// ===== Судейские эпизоды: добавленное время, офсайд, VAR, травма =====
function hudHost() { return $('field-hud') || $('football-field'); }

function holdLive(ms) {
    if (pitch.livePenalty && typeof holdForCelebration === 'function') holdForCelebration(ms);
}

function liveEventScale() {
    return Math.max(0.25, Math.min(1, (pitch.msPerMinute || 600) / 600));
}

// Табло резервного судьи: «+4»
function showAddedBoard(n) {
    const host = hudHost();
    if (!host || !n) return;
    host.querySelector('.added-board')?.remove();
    const el = document.createElement('div');
    el.className = 'added-board';
    el.innerHTML = `<span>ДОБАВЛЕНО</span><b>+${n}</b>`;
    host.appendChild(el);
    setTimeout(() => el.remove(), 2800);
}

// Флажок помощника: офсайд
function showOffsideFlag(text = 'ОФСАЙД') {
    const host = hudHost();
    if (!host) return;
    host.querySelector('.offside-flag')?.remove();
    const el = document.createElement('div');
    el.className = 'offside-flag';
    el.innerHTML = `<i></i><span>🚩 ${text}</span>`;
    host.appendChild(el);
    playSound('whistle-short');
    setTimeout(() => el.remove(), 2200);
}

// VAR: «проверка…», затем решение. Матч ждёт, пока идёт просмотр
function showVarCheck(resultText, ms = Math.round(2600 * liveEventScale())) {
    const host = hudHost();
    if (!host) return;
    host.querySelector('.var-box')?.remove();
    const el = document.createElement('div');
    el.className = 'var-box checking';
    el.innerHTML = `<div class="var-logo">VAR</div><div class="var-text">ПРОВЕРКА ЭПИЗОДА</div><div class="var-scan"></div>`;
    host.appendChild(el);
    holdLive(ms + Math.round(400 * liveEventScale()));
    setTimeout(() => {
        el.classList.remove('checking');
        el.querySelector('.var-text').textContent = resultText;
        el.querySelector('.var-scan')?.remove();
        playSound('whistle-short');
        if (typeof crowdBoo === 'function') crowdBoo(0.8);
    }, ms * 0.6);
    setTimeout(() => el.remove(), ms + Math.round(300 * liveEventScale()));
}

// Мяч в сетке, но гол отменён: офсайд (флажок) или после VAR
function showCancelledGoal(sim, end, side) {
    const field = $('football-field');
    const goalEl = field && field.querySelector((side==='team1')===(pitch.ends>0) ? '.goal-right' : '.goal-left');
    goalEl?.classList.add('net-shake');
    setTimeout(() => goalEl?.classList.remove('net-shake'), 700);
    if (end.cancelled === 'offside') {
        holdLive(1800 * liveEventScale());
        setTimeout(() => showOffsideFlag('ОФСАЙД · ГОЛ НЕ ЗАСЧИТАН'), 250 * liveEventScale());
    } else {
        playSound('goal'); // трибуны успевают взреветь…
        setTimeout(() => showVarCheck(`ГОЛ ОТМЕНЁН · ${String(end.reason || '').toUpperCase()}`), 700 * liveEventScale());
        holdLive(3400 * liveEventScale());
    }
    // Мяч остаётся там, где пересёк линию. Следующий розыгрыш
    // возвращает его на поле в общем покадровом цикле.
}

// Травма: игра останавливается, врачи выбегают, носилки
function showInjuryStop(ev) {
    if (!ev.player) return;
    const el = $(playerElId(ev.player));
    if (el) {
        el.classList.add('injured-down');
        const badge = document.createElement('span');
        badge.className = 'injury-pop';
        badge.textContent = '🚑';
        el.appendChild(badge);
        setTimeout(() => { el.classList.remove('injured-down'); badge.remove(); }, 2400 * liveEventScale());
    }
    showPitchBanner('ТРАВМА · ИГРА ОСТАНОВЛЕНА');
    playSound('whistle-short');
    holdLive(2200 * liveEventScale());
}

// Погода поменялась по ходу матча — сразу видно на поле
function applyLiveWeather(w) {
    const field = $('football-field');
    if (field && w) field.dataset.weather = w;
}

// Короткая подпись у мяча («аут», «от ворот»)
function showBallTag(text, ms = 900) {
    const host = $('football-field');
    if (!host || !pitch.ball) return;
    host.querySelector('.ball-tag')?.remove();
    const el = document.createElement('div');
    el.className = 'ball-tag';
    el.textContent = text;
    el.style.left = `${stadiumCoord(clampv(pitch.ball.x, 16, 84))}%`;
    el.style.top = `${stadiumCoord(pitch.ball.y)}%`;
    host.appendChild(el);
    setTimeout(() => el.remove(), ms);
}

// ===== Фан-секторы: клубные знамёна и национальные флаги =====
function fanFlag(team, index, stand = false) {
    const national = NATIONS[team.name]?.flag;
    const variant = ['striped', 'diagonal', 'trim'][(Math.floor(hashString(team.name) * 7) + index) % 3];
    const image = national ? teamFlagHtml(team, true) : crestHtml(team, 'xs');
    return `<span class="fan-flag ${variant}${stand ? ' stand-flag' : ''}" data-fan-type="${national ? 'nation' : 'club'}"
        title="${escapeHtml(team.name)}">${image}</span>`;
}

function renderFanBand(sim) {
    const band = $('fan-band');
    if (!band || !sim || pitch.fanMatch === sim) return;
    pitch.fanMatch = sim;
    const home = sim.homeSide;
    const share = side => !home ? 1 : (side === home ? 1.65 : 1);
    band.innerHTML = ['team1', 'team2'].map(side => {
        const t = sim.sides[side].team;
        const { primary, secondary } = getTeamColors(t);
        const message = NATIONS[t.name] ? t.name : `Вперёд, ${t.name}!`;
        return `<div class="fan-sec ${side}" style="flex:${share(side)};--fan-primary:${primary};--fan-secondary:${secondary}">
            ${fanFlag(t, 0)}
            <span class="fan-banner" title="${escapeHtml(message)}">${crestHtml(t, 'xs')}<b>${escapeHtml(message)}</b></span>
            ${fanFlag(t, 1)}
            <i class="flare f1"></i><i class="flare f2"></i><i class="flare f3"></i>
        </div>`;
    }).join('');
    band.classList.remove('flares-team1', 'flares-team2', 'jump-team1', 'jump-team2');
    renderStandFlags(sim);
    if (sim.derby) later(() => {
        if (pitch.sim !== sim) return;
        fanFlares('team1', 6000);
        fanFlares('team2', 6000);
    }, 400);
}

function fanFlares(side, ms = 4000) {
    const band = $('fan-band');
    if (!band) return;
    band.classList.add(`flares-${side}`);
    clearTimeout(band[`_fl_${side}`]);
    band[`_fl_${side}`] = setTimeout(() => band.classList.remove(`flares-${side}`), ms);
}

// Гол: сектор забившей команды прыгает, а в дерби и в концовке — ещё и файеры
function fanCelebrate(side, sim) {
    const band = $('fan-band');
    if (!band) return;
    band.classList.remove(`jump-${side}`);
    void band.offsetWidth;
    band.classList.add(`jump-${side}`);
    setTimeout(() => band.classList.remove(`jump-${side}`), 2600);
    if (sim && (sim.derby || sim.minute >= 80)) fanFlares(side, 4500);
}

// ===== Главный судья: держится рядом с эпизодом, но не мешает игре =====
function ensureReferee() {
    const field = $('football-field');
    if (!field) return null;
    let el = field.querySelector('.player.referee');
    if (!el) {
        el = document.createElement('div');
        el.className = 'player referee';
        el.innerHTML = playerInnerHtml('', 'Судья');
        el.title = 'Главный судья';
        field.appendChild(el);
        pitch.ref = { x: 50, y: 40, vx: 0, vy: 0 };
    }
    return el;
}

function stepReferee(dt) {
    const el = ensureReferee();
    if (!el || !pitch.ball) return;
    const r = pitch.ref || (pitch.ref = { x: 50, y: 40, vx: 0, vy: 0 });
    // Цель: по диагонали от мяча, в 10–14 % от него, ближе к центру поля
    const bx = pitch.ball.x, by = pitch.ball.y;
    const tx = clampv(bx + (bx > 50 ? -11 : 11), 8, 92), ty = clampv(by + (by > 50 ? -14 : 14), 6, 94);
    const dx = tx - r.x, dy = (ty - r.y) * 0.66, dist = Math.hypot(dx, dy);
    const vmax = 6; // шаг арбитра уже учитывает скорость трансляции
    const v = Math.min(vmax, dist * 2.4);
    const wantX = dist > 0.05 ? dx / dist * v : 0, wantY = dist > 0.05 ? dy / dist * v : 0;
    const acc = Math.min(1, dt * 5);
    r.vx += (wantX - r.vx) * acc; r.vy += (wantY - r.vy) * acc;
    r.x += r.vx * dt; r.y += r.vy * dt / 0.66;
    if (Math.abs(r.x - (r._lx ?? -9)) > 0.03 || Math.abs(r.y - (r._ly ?? -9)) > 0.03) {
        r._lx = r.x; r._ly = r.y;
        el.style.left = `${stadiumCoord(r.x).toFixed(2)}%`; el.style.top = `${stadiumCoord(r.y).toFixed(2)}%`;
    }
    if (Math.abs(r.vx) > 4) { const f = r.vx > 0 ? 1 : -1; if (f !== r._f) { r._f = f; el.style.setProperty('--face', f*pitch.ends); } }
}

// ===== Плашка статистики каждые 15 минут =====
function showStatsPlate(sim) {
    const host = hudHost();
    if (!host || !sim) return;
    host.querySelector('.stats-plate')?.remove();
    const st = sim.stats;
    const t1 = sim.sides.team1.team, t2 = sim.sides.team2.team;
    const code = t => (typeof teamShort === 'function' ? teamShort(t.name) : t.name.slice(0, 3).toUpperCase());
    const row = (label, a, b) => `<div class="sp-row"><b>${a}</b><span>${label}</span><b>${b}</b></div>`;
    const el = document.createElement('div');
    el.className = 'stats-plate';
    el.innerHTML = `<div class="sp-head"><span>${escapeHtml(code(t1))}</span><em>${sim.minute}'</em><span>${escapeHtml(code(t2))}</span></div>
        ${row('владение', st.possession.team1 + '%', st.possession.team2 + '%')}
        ${row('удары', st.shots.team1, st.shots.team2)}
        ${row('в створ', st.shotsOnTarget.team1, st.shotsOnTarget.team2)}
        ${row('xG', st.xg.team1.toFixed(1), st.xg.team2.toFixed(1))}`;
    host.appendChild(el);
    setTimeout(() => el.remove(), 3600);
}

// ===== Трибуны вокруг поля: флаги, волна, вспышки телефонов =====
function renderStandFlags(sim) {
    const st = $('stadium');
    if (!st) return;
    st.querySelectorAll('.stand-flag').forEach(f => f.remove());
    st.classList.remove('crowd-wave', 'phone-lights');
    delete st.dataset.reactionteam1;
    delete st.dataset.reactionteam2;
    pitch.lastWave = 0;
    const top = [7, 17, 29, 39, 61, 71, 83, 93].map(p => [p, 'top']);
    const bottom = [10, 23, 36, 64, 77, 90].map(p => [p, 'bottom']);
    const divide = sim.homeSide === 'team1' ? 66 : sim.homeSide === 'team2' ? 34 : 50;
    [...top, ...bottom].forEach(([p, edge], i) => {
        const side = p < divide ? 'team1' : 'team2';
        const team = sim.sides[side].team;
        const { primary, secondary } = getTeamColors(team);
        st.insertAdjacentHTML('beforeend', fanFlag(team, i, true));
        const f = st.lastElementChild;
        f.setAttribute('aria-hidden', 'true');
        f.dataset.side = side;
        f.style.setProperty('--fan-primary', primary);
        f.style.setProperty('--fan-secondary', secondary);
        f.style.animationDelay = `${(i % 5) * -0.27}s`;
        f.style.left = `${p}%`;
        f.style[edge] = '1px';
    });
}

// Каждую минуту: иногда трибуны запускают волну; в напряжённой концовке — фонарики телефонов
function crowdAtmosphere(sim) {
    const st = $('stadium');
    if (!st || !sim) return;
    const now = performance.now();
    if (now - (pitch.lastWave || 0) > 25000 && Math.random() < 0.035 && !sim.isOver) {
        pitch.lastWave = now;
        if(typeof Telecast!=='undefined')Telecast.react(null,'wave');
        st.classList.remove('crowd-wave'); void st.offsetWidth; st.classList.add('crowd-wave');
        setTimeout(() => st.classList.remove('crowd-wave'), 3500);
    }
    const tense = sim.minute >= 80 && Math.abs(sim.score.t1 - sim.score.t2) <= 1;
    st.classList.toggle('phone-lights', !sim.isOver && (tense || (sim.match.isFinal && sim.minute >= 75)));
}

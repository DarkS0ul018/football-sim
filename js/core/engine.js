// ===== ДВИЖОК МАТЧА =====
// Один поминутный движок для всего: живой матч, «быстрый результат» и автосимуляция
// прогоняют одну и ту же MatchSimulation — разница только в том, показываем ли мы минуты.
// Здесь нет работы с DOM.

// ----- Ростер команды -----
const FORMATION = { GK: 1, DEF: 4, MID: 4, FWD: 2 };
const LINE_KEYS = { GK: 'goalkeepers', DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' };
const BASE_POSITIONS = {
    GK:  [{ x: 8, y: 50 }],
    DEF: [{ x: 20, y: 22 }, { x: 18, y: 41 }, { x: 18, y: 59 }, { x: 20, y: 78 }],
    MID: [{ x: 40, y: 25 }, { x: 37, y: 43 }, { x: 37, y: 57 }, { x: 40, y: 75 }],
    FWD: [{ x: 58, y: 40 }, { x: 58, y: 60 }]
};
const BENCH_SIZE = 9;
const MAX_SUBS = 5;

function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967295; // 0..1, всегда одинаково для одной строки
}

const rosterCache = {};

// Детерминированный ростер: одинаковый в каждом матче и после перезагрузки.
function getTeamRoster(teamName, teamRating) {
    // В идущем турнире составы зафиксированы при старте (правки в редакторе на него не влияют)
    if (state.rosters && state.rosters[teamName]) return state.rosters[teamName];
    const base = buildBaseRoster(teamName, teamRating);
    // В карьере: развитие игроков и трансферы (career.js)
    return careerPlayers ? applyCareerRoster(teamName, base) : base;
}

// Возраст: настоящий (js/data/ages.js), а если год рождения неизвестен — условный 20–31,
// всегда одинаковый для игрока
function baseAge(teamName, playerName) {
    const real = typeof knownAge === 'function' ? knownAge(teamName, playerName) : null;
    // Для реальной заявки сборной без даты возраст неизвестен. Не включаем
    // игрока в возрастные награды на основании случайно назначенного числа.
    if (typeof INTERNATIONAL_ROSTERS !== 'undefined' && INTERNATIONAL_ROSTERS[teamName]) return real;
    if(typeof SECOND_ROSTERS!=='undefined'&&SECOND_ROSTERS[registeredClubKey(teamName)])return real;
    return real ?? 20 + Math.floor(hashString('age:' + teamName + playerName) * 12);
}

function buildBaseRoster(teamName, teamRating) {
    const key = `${teamName}|${teamRating}`;
    if (rosterCache[key]) return rosterCache[key];

    const origin = getTeamOrigin(teamName);
    const listed = origin === 'national' ? NATIONS[teamName].squad
        : (typeof SQUADS !== 'undefined' && SQUADS[origin] && SQUADS[origin][teamName])
            || EXTRA_EURO_SQUADS[registeredClubKey(teamName)]
            || (typeof legendSquad === 'function' && legendSquad(teamName));
    const data = listed || fallbackPlayerNames[origin];
    const used = new Set();
    const unique = list => (list || []).filter(n => !used.has(n) && used.add(n));
    const lines = {};
    Object.keys(LINE_KEYS).forEach(pos => { lines[pos] = unique(data[LINE_KEYS[pos]]); });
    if (registeredPlayerIndex.has(registeredClubKey(teamName))) {
        const base = REGISTERED_ROSTERS[registeredClubKey(teamName)]?.[0] ?? internationalSquads.get(registeredClubKey(teamName));
        const roster = Object.entries(lines).flatMap(([position, names]) => names.map((name, i) => {
            const player = registeredPlayer(teamName, name);
            const positionDetail = player && PLAYER_POSITIONS[player.position][0] === LINE_KEYS[position] ? player.position : null;
            const rating = playerRatingOverride(teamName, name, teamRating)
                ?? Math.round(clamp((teamRating ?? base) - 7 + (hashString(teamName + name) - 0.5) * 6, 40, 99));
            return { name, position, positionDetail, rating, age: baseAge(teamName, name), origTeam: teamName,
                birthDate: player?.birthDate ?? null, playerId: player?.id ?? null,
                number: player?.number ?? null, starter: i < FORMATION[position] };
        }));
        applyNumberOverrides(teamName, roster, true);
        rosterCache[key] = roster;
        return roster;
    }

    // Если в линии не хватает игроков (в данных бывают повторы) — добираем из других линий
    const starters = [];
    Object.keys(FORMATION).forEach(pos => {
        const take = lines[pos].splice(0, FORMATION[pos]).map(name => ({ name, position: pos }));
        while (take.length < FORMATION[pos]) {
            const donor = ['MID', 'DEF', 'FWD'].find(p => p !== 'GK' && lines[p].length > (pos === 'GK' ? 99 : 0));
            const name = donor ? lines[donor].shift() : `Игрок ${starters.length + take.length + 1}`;
            take.push({ name, position: pos });
        }
        starters.push(...take);
    });

    // Скамейка: запасной вратарь + лучшие из остальных по порядку в заявке
    const benchPool = [];
    if (lines.GK.length) benchPool.push({ name: lines.GK.shift(), position: 'GK' });
    const maxLen = Math.max(lines.DEF.length, lines.MID.length, lines.FWD.length);
    for (let i = 0; i < maxLen && benchPool.length < BENCH_SIZE; i++) {
        ['DEF', 'MID', 'FWD'].forEach(pos => {
            if (lines[pos][i] && benchPool.length < BENCH_SIZE) benchPool.push({ name: lines[pos][i], position: pos });
        });
    }

    const lineIndex = {};
    const rate = (p, isStarter) => {
        const idx = lineIndex[p.position] = (lineIndex[p.position] ?? -1) + 1;
        const fixed = playerRatingOverride(teamName, p.name, teamRating); // звезда или рейтинг из редактора
        if (fixed) return fixed;
        const noise = (hashString(teamName + p.name) - 0.5) * 6; // ±3
        const base = isStarter ? teamRating + 1 - idx * 0.8 : teamRating - 6 - idx * 0.6; // средний по старту ≈ рейтинг команды
        return Math.round(Math.max(50, Math.min(99, base + noise)));
    };

    let number = 1;
    const withMeta = p => ({ ...p, age: baseAge(teamName, p.name), origTeam: teamName });
    const toPlayer = (p, starter) => withMeta({ ...p, number: number++, rating: rate(p, starter), starter });
    const roster = starters.map(p => toPlayer(p, true));
    Object.keys(lineIndex).forEach(k => delete lineIndex[k]); // у скамейки своя нумерация по линиям
    roster.push(...benchPool.map(p => toPlayer(p, false)));
    applyNumberOverrides(teamName, roster);
    rosterCache[key] = roster;
    return roster;
}

// Сначала номера редактора, затем заявочные и свободные номера.
function applyNumberOverrides(teamName, roster, keepRegistered = false) {
    const nums = PLAYER_NUMBER_OVERRIDES[teamName] || {};
    if (!keepRegistered && !Object.keys(nums).length) return;
    const taken = new Set(), fixed = new Set();
    const keep = (p, n) => {
        if (!fixed.has(p) && Number.isInteger(n) && n >= 1 && n <= 99 && !taken.has(n)) {
            p.number = n;
            taken.add(n);
            fixed.add(p);
        }
    };
    const registered = keepRegistered ? roster.map(p => p.number) : [];
    roster.forEach(p => keep(p, Number(nums[p.name])));
    if (keepRegistered) roster.forEach((p, i) => keep(p, registered[i]));
    let next = 1;
    roster.forEach(p => {
        if (fixed.has(p)) return;
        while (taken.has(next)) next++;
        p.number = next;
        taken.add(next);
    });
}

// Короткая сводка состава (для статистики игроков)
function generateTeamSquad(teamName, teamId) {
    const team = getTeamById(teamId);
    return getTeamRoster(teamName, team ? team.rating : (teamRatings[teamName] || 75));
}

// ----- Счёт и режимы -----
function isRealistic() {
    return state.settings.simMode !== 'random';
}

// В режиме «рандом» все игроки равны — исход решает только случай.
// В «реализме» учитываются усталость и игра не на своей позиции (см. squad.js).
function effRating(p) {
    return isRealistic() ? effectiveRating(p, p.position) : 75;
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

function weightedPick(list, weightFn) {
    const weights = list.map(x => weightFn(x));
    const total = weights.reduce((s, w) => s + w, 0);
    let r = Math.random() * total;
    for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1] || null;
}

// Счёт конкретной игры матча (для двухматчевых пар — leg1/leg2)
function getLegScore(m, leg) {
    if (m.legs === 2) return leg === 1 ? m.leg1 : m.leg2;
    return { t1: m.score1, t2: m.score2 };
}

function setLegScore(m, leg, score) {
    if (m.legs === 2) Object.assign(leg === 1 ? m.leg1 : m.leg2, score);
    else { m.score1 = score.t1; m.score2 = score.t2; }
}

// Кто хозяин в игре: в первом матче пары — team1, во втором — team2, финал — нейтральное поле
function getHomeSide(m, leg) {
    if (m.stage==='friendly') return state.settings.neutral ? null : 'team1';
    if (m.isFinal || m.isThirdPlace) return null;
    const config = state.settings || {};
    if (config.nationsLeague && m.stage === 'playoff' && m.legs !== 2) return null;
    if (['worldcup','euro','copa'].includes(config.teamType)) {
        // Финальные турниры и централизованные раунды отбора проходят без бонуса хозяев.
        if (!config.stageOnly || ['interSemi','interFinal'].includes(config.seriesPhase)) return null;
        if (config.qualConfed === 'OFC' || (config.qualConfed === 'CAF' && m.stage === 'playoff')
            || (config.qualConfed === 'AFC' && config.roundPath?.stage === 3)) return null;
    }
    return m.legs === 2 && leg === 2 ? 'team2' : 'team1';
}

// ----- Ожидаемые голы (xG) -----
// Точка удара: r — путь к воротам соперника в % длины поля (100 — линия ворот), y — поперёк поля (0–100).
// Модель как у аналитиков: чем ближе и чем шире угол обзора ворот, тем выше шанс; удар головой — ниже.
const PITCH_M = { len: 105, wid: 68, goal: 7.32 };

function shotXg(r, y, { header = false, counter = false } = {}) {
    const dx = Math.max(0.5, (100 - r) * PITCH_M.len / 100);
    const dy = Math.abs(y - 50) * PITCH_M.wid / 100;
    const d = Math.hypot(dx, dy);
    const g = PITCH_M.goal;
    let angle = Math.atan2(g * dx, dx * dx + dy * dy - (g / 2) ** 2); // угол, под которым видны ворота
    if (angle < 0) angle += Math.PI;
    let xg = 1 / (1 + Math.exp(-(-1.0 - 0.12 * d + 1.2 * angle)));
    if (header) xg *= 0.55;
    if (counter) xg *= 1.25; // выход один на один после контратаки
    return clamp(xg, 0.01, 0.8);
}

// Зона определяется по развитию атаки, до выбора того, кто сможет в ней пробить.
function pickShotSpot(kind, counter, distanceChance = 0.21) {
    const rnd = Math.random;
    let r;
    if (kind === 'corner' || kind === 'freekick') r = 87 + rnd() * 7;
    else if (kind === 'cross') r = 84 + rnd() * 10;
    else if (counter) r = 83 + rnd() * 12;
    else {
        const depth = rnd();
        r = depth < (1 - distanceChance) * 0.66 ? 88 + rnd() * 7
            : depth < 1 - distanceChance ? 81 + rnd() * 7 : 67 + rnd() * 13;
    }
    const spread = clamp((100 - r) * 2.7, 18, 60);
    const y = 50 + (rnd() - 0.5) * spread;
    return { r: Math.round(r * 10) / 10, y: Math.round(y * 10) / 10 };
}

function inPenaltyArea({ r, y }) {
    const fmt=gameFormat();
    const x=(100-r)*fmt.len/100,z=Math.abs(y-50)*fmt.wid/100;
    if(fmt.size===8)return x<=11&&z<=13.8;
    if(fmt.size===7)return Math.hypot(x,z)<=6+1e-8;
    if(fmt.futsal)return Math.hypot(x,Math.max(0,z-1.5))<=6+1e-8;
    return (100 - r) * PITCH_M.len <= 1650 + 1e-8 && Math.abs(y - 50) * PITCH_M.wid <= 2016 + 1e-8;
}

function shotTypeFor(kind, at, header = false, counter = false) {
    if (kind === 'penalty') return 'penalty';
    if (kind === 'direct-freekick') return 'direct-freekick';
    if (kind === 'corner') return header ? 'corner-header' : 'corner-volley';
    if (kind === 'freekick') return header ? 'freekick-header' : 'freekick-volley';
    if (kind === 'cross') return header ? 'open-header' : 'open-volley';
    if (counter) return 'counter';
    if (at.r >= 88) return 'close-range';
    if (at.r >= 80) return 'medium-range';
    return 'long-range';
}

const SHOT_TYPE_LABELS = {
    square:'после скидки партнёра',
    'one-on-one': 'выход один на один', 'one-two': 'после стенки', dribble: 'после обводки',
    cutback: 'после прострела', through: 'после разрезающего паса', rebound: 'на добивании',
    'close-range': 'с близкой дистанции', 'medium-range': 'с линии штрафной', 'long-range': 'дальний удар',
    counter: 'после контратаки', 'open-header': 'головой после навеса', 'open-volley': 'ударом после навеса', 'corner-header': 'головой после углового',
    'corner-volley': 'ударом после углового', 'freekick-header': 'головой после штрафного',
    'freekick-volley': 'ударом после подачи штрафного', 'direct-freekick': 'прямым ударом со штрафного', penalty: 'с пенальти'
};

const XG_MEAN = 0.11; // средний xG удара в этой модели (калибровка: общая результативность не меняется)

const SIDE_KEY = { team1: 't1', team2: 't2' };
const otherSide = side => side === 'team1' ? 'team2' : 'team1';

// ----- Симуляция одной игры -----
// Время реакции в секундах. Соперник вплотную и длинный спринт
// сужают обзор. В случайном режиме сохраняем равные условия.
function fieldSense(p,gap=Infinity,sprinting=false) {
    const fatigue=isRealistic()?clamp((78-(p.fitness??100))/58,0,1):0;
    const pressure=clamp(1-gap/8,0,1);
    const reading=isRealistic()?clamp((footballProfile(p).reading-76)*.022+
        skillEdge(p,p.position==='DEF'?'tck':'pas')*.056,-.6,.9):0;
    const focus=clamp(.65+reading*.31-pressure*.24-fatigue*.21-(sprinting ? .1 : 0),.12,1);
    const reaction=clamp(.24-reading*.09+fatigue*.12+pressure*.05,.14,.46);
    return {pressure,fatigue,focus,reaction};
}

// Ось взгляда в направлении атаки. Ближний партнёр за спиной
// может быть замечен периферическим зрением или после осмотра поля.
function passingView(sense,from,to) {
    const dx=to.r-from.r,dy=(to.y-from.y)*.66;
    const d=Math.hypot(dx,dy);
    const cosine=(dx*(sense.lookX??1)+dy*(sense.lookY??0))/Math.max(.01,d);
    const peripheral=clamp(.45+cosine*.8+sense.focus*.5,0,1);
    const range=clamp((d-16-18*sense.focus)/24,0,1);
    return clamp(1-(1-peripheral)*(.97-.52*sense.focus)-range*(.62-.37*sense.focus),.08,1);
}

// Положение игроков хранится в процентах поля. Время полёта и радиус отбора
// сравниваем в метрах и секундах до ускорения трансляции.
function passWindow(from, to, block, speed, lofted = false) {
    const dx = (to.r - from.r) * 1.05, dy = (to.y - from.y) * .68;
    const length = Math.hypot(dx, dy);
    let best = null;
    if (length < 3) return null;
    for (const [p, q] of block) {
        if (p.position === 'GK') continue;
        const x = (q.r - from.r) * 1.05, y = (q.y - from.y) * .68;
        const k = (x * dx + y * dy) / (length * length);
        if (k < .10 || k > .92 || (lofted && k > .2 && k < .82)) continue;
        const reaction = fieldSense(p).reaction;
        const time = Math.max(0, length * k / speed - reaction);
        const reach = .85 + Math.min(5, time * (4.8 + skillEdge(p, 'pac') * .09));
        // До осознанной смены направления защитник продолжает начатый шаг.
        const inertia=Math.min(reaction,length*k/speed,.24);
        const margin = reach - Math.hypot(x + (q.vr||0)*inertia - k*dx, y + (q.vy||0)*inertia - k*dy);
        if (margin <= 0 || (best && margin <= best.margin)) continue;
        best = { player:p, margin, at:{r:from.r + k * (to.r - from.r), y:from.y + k * (to.y - from.y)} };
    }
    return best;
}

// Способ обработки и техника удара независимы от типа атаки.
// Решение принимается в симуляции, до построения анимации.
const BALL_ACTIONS = {
    stepover:'Переступание', bodyFeint:'Финт корпусом', fakeShot:'Ложный замах',
    turn:'Разворот', shield:'Укрывание мяча', quick:'В одно касание', trap:'Приём',
    tackle:'Подкат', shoulder:'Борьба корпусом', poke:'Отбор', intercept:'Перехват на ходу',
    jockey:'Ложный выпад', stumble:'Потеря равновесия', aerial:'Борьба в воздухе', throwIn:'Вбрасывание'
};
const STRIKE_NAMES = {
    header:'Удар головой', volley:'Удар с лёта', power:'Сильный удар', lowDrive:'Удар низом',
    curl:'Обводящий удар', chip:'Переброс вратаря', placed:'Удар на точность'
};

// Угол между направлением прилёта и следующего паса. Скидка назад
// проще резкого перевода, особенно под давлением и на мокром газоне.
function planRelease(p, incoming, at, to, pressed, wet, wall = false) {
    const dx = at.r - incoming.r, dy = (at.y - incoming.y) * .66;
    const ex = to.r - at.r, ey = (to.y - at.y) * .66;
    const length = Math.hypot(dx,dy), next = Math.hypot(ex,ey);
    const dot = clamp((dx * ex + dy * ey) / Math.max(.01,length * next),-1,1);
    const turn = dx * ey - dy * ex;
    const sign = Math.sign(turn) || (at.y < 50 ? 1 : -1);
    const touch = skillEdge(p,'pas') + (effRating(p) - 78) * .55;
    const awkward = 1 - Math.abs(dot);
    const speed = clamp((wall ? .83 : .46) + touch * .02 + (pressed ? .12 : 0)
        - awkward * .22 - (wet ? .12 : 0) - Math.max(0,length - 13) * .025, .06,.96);
    if (length <= 23 && next <= 29 && Math.random() < speed) {
        const risk = clamp(.06 + awkward * .065 + (wet ? .045 : 0) - touch * .005,.01,.23);
        return {action:'quick', sign, risk};
    }
    const action = pressed && (dot < -.3 || skillEdge(p,'hea') > 2) ? 'shield'
        : awkward > .27 || dot < -.55 ? 'turn' : 'trap';
    return {action,sign,risk:0};
}

function planFeint(player, marker, from, exit, covered) {
    const flair = tendency(player,'dribble');
    const skill = (effRating(player) - effRating(marker)) * .012 + (flair - 1) * .24
        + (skillEdge(player,'pac') - skillEdge(marker,'tck')) * .017;
    const action = weightedPick(['stepover','bodyFeint','fakeShot'], key => {
        if (key === 'stepover') return flair * (Math.abs(from.y - 50) > 15 ? 2 : .8);
        if (key === 'fakeShot') return exit.r >= 77 ? clamp(1 + skillEdge(player,'sho') * .08,.4,1.8) : 0;
        return 1.35;
    });
    const sign = Math.sign(from.y - exit.y) || (from.y < 50 ? -1 : 1);
    const sold = Math.random() < clamp(.48 + skill - (covered ? .12 : 0),.12,.88);
    // Сближение с защитником перед сменой направления.
    const r = exit.r - Math.min(5,(exit.r - from.r) * .42);
    const y = clamp(exit.y + sign * (action === 'stepover' ? 4 : 3),8,92);
    return {action,sign,sold,r,y,guard:marker.number};
}

// Инициативу определяет навык, нужный для конкретной задачи. Звезда
// после длинного рывка и игрок, получивший задание страховать, рискуют реже.
function playerInitiative(p){
    if(!isRealistic())return {carry:0,create:0,run:0,finish:0};
    const q=footballProfile(p);
    const fresh=clamp(((p.fitness??100)-25)/65,.25,1);
    const edge=(a,b)=>clamp((a*.68+b*.32-76)/17,-.55,1.25)*fresh;
    const cover=p.order==='cover';
    return {
        carry:edge(q.dribbling,q.technique)*(cover?.24:1),
        create:edge(q.creation,q.reading)+(p.order==='create'?.28:0),
        run:edge(q.movement,q.pace)*(cover?.3:1),
        finish:edge(q.finishing,q.composure)+(p.order==='finish'?.2:0)
    };
}

// Насколько удобно наносить удар после последнего касания. При развороте
// назад, потере равновесия или плотной опеке сложнее приложиться по мячу.
function shotBalance(shooter,at,incoming,gap,heavy,firstTime){
    if(!isRealistic())return 0;
    const profile=footballProfile(shooter);
    const dx=incoming?at.r-incoming.r:0,dy=incoming?(at.y-incoming.y)*.66:0;
    const length=Math.hypot(dx,dy),target=Math.hypot(100-at.r,(50-at.y)*.66);
    const alignment=length>1&&target>0?
        clamp((dx*(100-at.r)+dy*(50-at.y)*.66)/(length*target),-1,1):1;
    const turn=(1-alignment)*(firstTime?.29:.14);
    const pressure=clamp(1-gap/5,0,1);
    const control=(profile.technique+profile.composure-152)/100;
    return clamp(control*.52+(.45-pressure)*.37-turn-(heavy?.32:0)
        -clamp((72-(shooter.fitness??100))/110,0,.4),-.91,.46);
}

// Промахи привязаны к реальной ширине створа и высоте перекладины
// конкретного поля. Направление замаха остаётся в flight.aim.
function missedStrike(flight,format){
    const span=format.goalWidth*50/format.wid;
    const error=clamp(1.08-flight.balance*.56+(flight.pace-21)*.017,.65,1.8);
    const over=flight.style!=='lowDrive' && Math.random()<
        clamp(.13+flight.height*.18+(flight.style==='power'?.16:0),.1,.69);
    const side=flight.aim<50?-1:1;
    const y=over?clamp(flight.aim,50-span+.4,50+span-.4):
        50+side*(span+(.24+Math.random()**1.5*3.1*error)*100/format.wid);
    const height=over?format.goalHeight+.23+Math.random()*1.75*error:flight.height;
    return {r:100,y,height,over};
}

function strikeStyle(shooter, at, distance, opts) {
    const {header, volley, direct, duel, weak, rushed, foot, firstTime} = opts;
    if (header) return 'header';
    if (volley) return 'volley';
    const skill = skillEdge(shooter,'sho') + (effRating(shooter) - 78) * .45;
    const inside = foot && Math.abs(at.y - 50) > 5 && foot === insideFoot(shooter.side,at.y);
    const feel = clamp(1 + (opts.balance||0)*.32 + skill * .04 - (weak ? .24 : 0) - (rushed ? .18 : 0),.38,1.6);
    const weights = direct ? {curl:3 * feel,power:1} : {
        chip:duel && !weak && !rushed && distance >= 8 && distance < 20 ? .95 * feel : 0,
        curl:distance >= 12 && !firstTime ? (inside ? 2.4 : .65) * feel : 0,
        placed:(distance < 15 ? 1.9 : .65) * feel,
        lowDrive:(firstTime || rushed ? 1.9 : 1) + (distance < 12 ? .5 : 0),
        power:distance >= 16 ? 2.3 : .65
    };
    return weightedPick(Object.keys(weights).filter(k=>weights[k]>0),k=>weights[k]);
}

// Намерение бьющего и исходная стойка вратаря общие для симуляции,
// эфира и повтора. Координата y задана по ширине поля, высота в метрах.
// На замахе сравниваем оба угла. Учитываем только тех, кто действительно
// стоит между мячом и воротами, в координатах атакующей команды.
function readGoal(shooter, keeper, at, block, initial, sense) {
    const lane = aim => {
        const dy = aim-at.y, length = Math.max(.1,100-at.r);
        const gap = (r,y) => Math.abs(at.y + dy*(r-at.r)/length - y)*.68;
        const depth = shooter.side==='team1' ? keeper.x : 100-keeper.x;
        const gloves = depth>at.r ? clamp(1-gap(depth,keeper.y)/3.4,0,1) : 0;
        let cover=0, player=null;
        for(const [p,q] of block) {
            if(p.position==='GK' || q.r<=at.r || q.r>=100) continue;
            const reach=clamp(1-gap(q.r,q.y)/(1.1+(q.r-at.r)*.055),0,1);
            if(reach>cover) { cover=reach; player=p; }
        }
        return {aim, danger:cover+gloves*.85, cover, player};
    };
    const first=lane(initial), other=lane(100-initial);
    const cost=clamp(.32-sense.focus*.21+sense.pressure*.13-skillEdge(shooter,'sho')*.01,.07,.5);
    return first.danger-other.danger>cost ? other : first;
}

// Плечо в плечо. Опора и чтение эпизода важны и до подачи, и в момент приёма.
// Положительный перевес у первого игрока, отрицательный у его опекуна.
function bodyPosition(a,b,preparing=false){
    const support=p=>{
        const profile=footballProfile(p);
        const legs=clamp(((p.fitness??100)-70)/30,-1,1);
        const strength=isRealistic()?profile.physical*.56+profile.reading*.16+
            (preparing?profile.movement:profile.technique)*.28:75;
        return strength+legs*4;
    };
    return clamp((support(a)-support(b))/24,-1,1);
}

// Сначала решаем, каким касанием можно закончить отскок. Точка встречи,
// высота мяча и доступное вратарю время общие для матча и трансляции.
function reboundFinish(loose,player,source,keeper,fmt){
    const {r,y,contact,pace,bounce,rival}=loose;
    const profile=footballProfile(player);
    const skill=isRealistic()?clamp((profile.technique+profile.composure-150)/48,-1,1):0;
    const distance=Math.hypot((contact.r-r)*fmt.len/100,(contact.y-y)*fmt.wid/100);
    const seconds=distance/Math.max(3,pace);
    const high=contact.height>9 && bounce>6 && (rival?.aerial || seconds<.63);
    const mode=high?'header':bounce>5.7&&pace>8?'volley':
        rival||seconds<.46?'snap':Math.abs(y-50)>9||skill<-.14?'settle':'place';
    const height=mode==='header'?clamp(contact.height+1.5,13,17):
        mode==='volley'?clamp(bounce*.83,4.2,7.4):0;
    const delay=mode==='settle'?.29:mode==='place'?.16:.055;
    const difficulty=clamp((rival?.19:0)+height*.018+Math.max(0,pace-8)*.015-skill*.15,0,.62);
    const finish={mode,height,delay,difficulty};
    if(source.type!=='save'||!keeper||source.keeper!==keeper.number)return finish;
    const reflex=skillEdge(keeper,'ref');
    const time=seconds+delay;
    const landing=source.saveStyle==='spread'?.51:source.saveMethod==='punch'?.37:.64;
    const rise=clamp(landing-reflex*.014+(100-(keeper.fitness??100))*.002,.24,.93);
    const recovery=clamp((time-.12)/rise,0,1);
    // Вратарь отталкивается с места первого сейва. На перемещение
    // к противоположной стойке остаётся только время после приземления.
    const delta=clamp(y-50,-4,4)*.43+50-contact.y;
    const reach=Math.max(0,time-.19)*(2.2+recovery*2)*100/fmt.wid;
    const setY=contact.y+clamp(delta,-reach,reach);
    const setR=clamp(contact.r+Math.min(1.7,Math.max(0,time-.18)*2.1),r+.15,99.6);
    finish.keeper={number:keeper.number,setR,setY,recovery,rise,time};
    return finish;
}

const REBOUND_NAMES={header:'Добивание головой',volley:'Добивание с лёта',
    snap:'В одно касание',place:'Точный удар на добивании',settle:'Приём и добивание'};

function strikePlan(shooter, keeper, at, opts = {}) {
    const {header,duel,weak,direct,rushed,wet,balance=0,format=MATCH_FORMATS[11]} = opts;
    const technique = skillEdge(shooter, header ? 'hea' : 'sho');
    const distance=Math.hypot((100-at.r)*format.len/100,(50-at.y)*format.wid/100);
    const close = duel || distance < 11;
    const flank = at.y < 50 ? -1 : 1;
    const second=opts.finish,reset=second?.keeper;
    const style=second?.mode==='snap'?'lowDrive':second?.mode==='place'?'placed':strikeStyle(shooter,at,distance,opts);
    const chip = style === 'chip', curl = style === 'curl', low = style === 'lowDrive';
    const far = Math.random() < (curl ? .87 : Math.abs(at.y - 50) > 5 ? .68 : .5);
    const sign=reset && Math.abs(reset.setY-50)>1.5 && opts.balance>-.27?
        Math.sign(50-reset.setY):far?-flank:flank;
    const basePace = {header:15, chip:14, curl:22, placed:20, lowDrive:25, power:28, volley:24}[style];
    const pace = clamp(basePace + balance*3 + technique * .32 + (Math.random() - .5) * 5 - (weak ? 2 : 0), 11, 33);
    const aim = opts.lane?.aim ?? 50 + sign * clamp(.5 + Math.random() * (chip ? 2.4 : 4.1)
        + (curl || style === 'placed' ? .6 : 0), .5, 5.1);
    const rawHeight = low ? .08 + Math.random() * .28 : chip ? .65 + Math.random() * .8
        : Math.random() < (direct ? .78 : curl ? .66 : close ? .22 : .39) ? 1.35 + Math.random() * .94 : .12 + Math.random() * .9;
    const height=Math.min(rawHeight,format.goalHeight-.17);
    // Высота над прямой между ударом и целью при полёте под действием
    // тяжести. В трансляции один метр высоты соответствует восьми единицам.
    const path=Math.hypot((100-at.r)*format.len/100,(aim-at.y)*format.wid/100);
    const rise=9.81*(path/pace)**2;
    const loft=low?.28:chip?clamp(rise,15.5,23):direct?clamp(rise,6,16):
        clamp(rise,.16,header?4:curl?12:9);
    const reflex = skillEdge(keeper, close ? 'out' : 'ref') + (effRating(keeper) - 78) * .32;
    const advance = Math.min(opts.noWall?Math.max(0,100-at.r-500/format.len):Infinity,Math.max(0, (100 - at.r) * .55), duel ? 5.8 : close ? 3.4 : 1.9);
    const setY = reset ? reset.setY : opts.lane ? clamp(keeper.y,45,55) : 50 + clamp((at.y - 50) * advance / Math.max(1, 100 - at.r), -3.4, 3.4);
    const setR = reset?.setR ?? 100 - advance;
    const fraction = (setR - at.r) / Math.max(.01, 100 - at.r);
    const contactY = at.y + (aim - at.y) * fraction;
    const flight = path * fraction / pace;
    const readiness=reset?.recovery??1;
    const reaction=clamp(.205-reflex*.005+(wet?.015:0)+(1-readiness)*.092,.125,.4);
    const available = Math.max(0, flight - reaction);
    // При перебросе мяч возле вышедшего вратаря выше, чем на линии ворот.
    const contactHeight=Math.min(2.7,(second?.height||0)/8*(1-fraction)+height*fraction+loft/8*4*fraction*(1-fraction));
    const stretch = Math.hypot((contactY-setY)*format.wid/100,(contactHeight-1)*.75);
    const reach=clamp(1.05+available*4.1+reflex*.025,.72,3.85)*(.63+.37*readiness);
    const pressure = (weak ? .06 : 0) + (rushed ? .09 : 0);
    const precision = {placed:.045, power:-.035, chip:-.04, volley:-.05, lowDrive:.015}[style] || 0;
    const skid=low && path>9 ? clamp(.78-(wet?.10:0)-path*.005,.44,.74) : 0;
    return { style, aim, balance, height, skid, contactHeight, pace, setY, setR, contactY, flight, reaction, stretch, reach,
        delay:clamp(reaction / Math.max(.05, flight), .1, .72),
        spin:header || chip ? 0 : curl ? 1.35 : low ? .08 : .22, loft,
        accuracy:clamp(1.05+balance*.19+precision-pressure-(Math.abs(aim-50)-2)*.026,.68,1.13),
        difficulty:clamp(1 + (stretch - reach + .55) * .115 + (pace - 22) * .007, .76, 1.25) };
}

// Импульс после контакта. Вычисляем в метрах относительно направления
// атаки, затем возвращаем точку подбора в координатах поля.
function ricochetPlan(end,fmt,wet){
    const {at,contact,flight}=end;
    const dx=(contact.r-at.r)*fmt.len/100,dz=(contact.y-at.y)*fmt.wid/100;
    const length=Math.max(.01,Math.hypot(dx,dz));
    const post=end.type==='post',save=end.type==='save',clear=end.type==='cleared';
    const flank=Math.sign(contact.y-50)||Math.sign(dz)||1;
    const side=save||post?flank:Math.random()<.5?-1:1;
    const spin=(flight?.spin||0)*(end.foot==='left'?-1:1);
    // Внутренний край стойки отбивает мяч обратно к центру. Вратарь
    // направляет его наружу, а подставленная нога меняет угол отражения.
    const slope=clear?side*(.21+Math.random()*.45):
        save?side*(end.saveMethod==='foot'?.36:.85):
        post?(end.bar?0:-side*.38):side*(.18+Math.random()*.68);
    const angle=Math.atan(slope),nx=Math.cos(angle),nz=Math.sin(angle);
    const x=dx/length,z=dz/length;
    const dot=x*nx-z*nz;
    const elastic=post?.72:save?.34:end.type==='wall'?.29:.43;
    const u=Math.max(.18,Math.abs(x-(1+elastic)*dot*nx));
    const v=z*.55+(1+elastic)*dot*nz+spin*.12;
    const pace=clear?16:clamp((flight?.pace||20)*elastic*(.85+Math.random()*.29),3.7,22);
    const path=clear?14+Math.random()*15:clamp(pace*(wet?.91:.75)+contact.height*.064,2.4,16);
    const distance=Math.min(path,fmt.len*.33),norm=Math.hypot(u,v);
    const r=clamp(contact.r-distance*u/norm*100/fmt.len,2,98);
    const y=clamp(contact.y+distance*v/norm*100/fmt.wid,2,98);
    const bounce=clamp((pace*.43+contact.height*.18)*(wet?.74:1)*(end.bar?1.26:1),1.6,13);
    return {r,y,pace,distance,bounce,spin:clamp(spin*.36-v*.34,-.88,.88)};
}

class MatchSimulation {
    constructor(match, leg = 1) {
        this.match = match;
        this.leg = leg;
        this.minute = 0;
        this.format=gameFormat();
        this.maxMinute = this.format.regulation;
        this.halfFouls={team1:0,team2:0};
        this.exclusions={team1:[],team2:[]};
        this.breaks={team1:'ready',team2:'ready'};
        this.plus = 0;               // добавленное время текущей минуты («45+2»)
        this.stoppageLeft = 0;
        this.stoppageDone = {};
        this.weatherShiftAt = Math.random() < 0.22 ? 50 + Math.floor(Math.random() * 30) : null; // погода может смениться во втором тайме
        this.phase = 'regular';      // regular | extra | over
        this.isOver = false;
        this.homeSide = getHomeSide(match, leg);
        this.score = { t1: 0, t2: 0 };
        this.firstKick = Math.random() < 0.5 ? 'team1' : 'team2';
        this.attackingSide = this.nextPossession = this.firstKick;
        this.possessionTicks = { team1: 0, team2: 0 };
        this.events = [];
        this.newEvents = []; // события текущей минуты (есть и до первого шага — для смены тактики в паузе)
        // Доп. время возможно только в решающей игре плей-офф
        this.allowExtraTime = match.world ? match.world.ko && !match.world.noExtra && (match.world.id!=='copa'||match.world.stage==='Финал')
            : match.stage === 'playoff' && (match.legs === 1 || leg === 2)
            && !(!this.format.rolling && state.settings.teamType === 'copa' && !state.settings.stageOnly && !match.isFinal);
        this.stats = {
            possession: { team1: 50, team2: 50 },
            shots: { team1: 0, team2: 0 },
            shotsOnTarget: { team1: 0, team2: 0 },
            offsides: { team1: 0, team2: 0 },
            traps: { team1: 0, team2: 0 },
            counterpresses: { team1: 0, team2: 0 },
            recoveries: { team1: 0, team2: 0 },
            pressTests: { team1: 0, team2: 0 },
            pressExits: { team1: 0, team2: 0 },
            secondBalls: { team1: 0, team2: 0 },
            feints: {team1:0,team2:0}, feintsWon: {team1:0,team2:0},
            quickPasses: {team1:0,team2:0}, quickCompleted: {team1:0,team2:0},
            corners: { team1: 0, team2: 0 },
            freeKicks: { team1: 0, team2: 0 },
            fouls: { team1: 0, team2: 0 },
            yellowCards: { team1: 0, team2: 0 },
            redCards: { team1: 0, team2: 0 },
            substitutions: { team1: [], team2: [] },
            xg: { team1: 0, team2: 0 }
        };
        this.touches = { team1: {}, team2: {} }; // касания мяча: номер → [[x, y]…] (команда атакует вправо)
        this.passes = { team1: {}, team2: {} };  // передачи: «от>кому» → количество
        this.shotLog = []; // все удары: { side, minute, r, y, xg, result, player, name, keeper, header }
        this.sides = {
            team1: this.createSide(match.team1, 'team1'),
            team2: this.createSide(match.team2, 'team2')
        };
        this.prematchPlan();
        for (const s of Object.values(this.sides)) {
            s.coach = { base: { style: s.style, line: s.line, formation: s.formation }, lastChange: -10 };
        }
        this.weather = this.format.futsal?'clear':matchWeather(match, leg);
        if(this.format.futsal)this.weatherShiftAt=null;
        this.derby = typeof derbyTitle === "function" ? derbyTitle(match.team1, match.team2) : null; // дерби: накал, больше фолов
        const w = WEATHER[this.weather];
        this.log('weather', null, this.format.futsal?'Мини-футбол · 2 × 20 мин':`${w.icon} Погода: ${w.label}`);
    }

    // Команда под управлением компьютера? (в карьере команда игрока — нет)
    isAI(side) {
        return !isHuman(this.sides[side].team);
    }

    // Перед матчем тренер подстраивается под соперника: против намного более сильного — играет от обороны
    prematchPlan() {
        if (!isRealistic()) return;
        ['team1', 'team2'].forEach(side => {
            if (!this.isAI(side)) return;
            const s = this.sides[side];
            const gap = this.strength(otherSide(side)) - this.strength(side);
            if (gap >= 6 && !['counter', 'defense'].includes(s.style)) {
                s.style = gap >= 10 ? 'defense' : 'counter';
                s.line = 'low';
                s.plan = 'против фаворита — от обороны';
            } else if (gap <= -8 && ['counter', 'defense'].includes(s.style)) {
                s.style = 'balance';
                s.line = 'mid';
                s.plan = 'против слабого — берёт игру на себя';
            }
        });
    }

    // Состав берётся из тактики команды (squad.js): схема, стартовые 11, свежесть, дисквалификации
    createSide(team, side) {
        prepareTeamForMatch(team);
        const squad = getSquad(team);
        const players = getSquadPlayers(team);
        const byNum = Object.fromEntries(players.map(p => [p.number, p]));
        const slots = this.format.shapes[squad.formation];
        const mirror = side === 'team2'; // team1 всегда слева, team2 справа

        const onPitch = [];
        squad.lineup.forEach((num, i) => {
            const p = byNum[num];
            if (!p) return;
            const [pos, sx, sy] = slots[i];
            const x = mirror ? 100 - sx : sx;
            const y = mirror ? 100 - sy : sy;
            onPitch.push({ ...p, order:squad.orders?.[num], position: pos, teamId: team.id, side, yellow: 0, x, y, baseX: x, baseY: y });
        });
        const inLineup = new Set(squad.lineup);
        const bench = players.filter(p => isAvailable(p) && !inLineup.has(p.number))
            .sort((a, b) => (a.position === 'GK' ? -1 : 0) - (b.position === 'GK' ? -1 : 0) || b.rating - a.rating)
            .filter((p, i, arr) => p.position !== 'GK' || arr.findIndex(x => x.position === 'GK') === i) // один запасной вратарь
            .slice(0, this.format.bench||BENCH_SIZE)
            .map(p => ({ ...p, teamId: team.id, side, yellow: 0 }));

        const inXI = onPitch.length ? onPitch : players;
        const captain = squad.captain != null && inXI.some(p => p.number === squad.captain) ? squad.captain : autoCaptain(inXI);
        return {
            team, side, onPitch, bench,
            pattern: isRealistic() ? attackPattern(team, onPitch) : ATTACK_PATTERNS.balanced,
            roles: { ...(squad.roles || {}) },
            setPieces: { ...(squad.setPieces || {}) },
            attackFocus: { ...(squad.attackFocus || {}) },
            captain,
            style: STYLES[squad.style] ? squad.style : 'balance',
            formation: squad.formation,
            line: LINES[squad.line] ? squad.line : 'mid',
            autoSubs: true,
            subsUsed: 0,
            sentOff: [],
            subbedOff: [],
            yellowed: new Set(),
            appeared: new Set(onPitch.map(p => p.number)),
            served: new Set(players.filter(p => !isAvailable(p)).map(p => p.number)), // пропускают матч: дисквалификация или травма
            injured: new Map(),    // травмы этого матча: номер → { type, matches }
            absent: players.filter(p => !isAvailable(p)).sort((a, b) => b.rating - a.rating)
                .map(p => ({ number: p.number, name: p.name, rating: p.rating, injured: isInjured(p), reason: absenceText(p) }))
        };
    }

    setStyle(side, style) {
        if (!STYLES[style]) return;
        this.sides[side].style = style;
        this.log('tactic', side, `Тактика: ${STYLES[style].label}`);
    }

    setLine(side, line) {
        if (!LINES[line]) return;
        this.sides[side].line = line;
        this.log('tactic', side, `Линия обороны: ${LINES[line].label}`);
    }

    // Перестроение под новую схему: игроки на поле расставляются по слотам.
    // Если игроков меньше 11 (удаление) — сначала убираются слоты нападающих.
    reshape(side, formation, reason = '') {
        const s = this.sides[side];
        if (!this.format.shapes[formation]) return false;
        let slots = this.format.shapes[formation].map(([pos, x, y]) => ({ pos, x, y }));
        const players = [...s.onPitch];
        for (const drop of ['FWD', 'MID', 'DEF']) {
            while (slots.length > players.length) {
                const idx = slots.map(sl => sl.pos).lastIndexOf(drop);
                if (idx === -1) break;
                slots.splice(idx, 1);
            }
        }
        const mirror = side === 'team2';
        // Выбираем расстановку целиком. Жадный выбор защитников мог
        // забрать лучшего форварда ещё до распределения мест в атаке.
        const cost = slots.map(sl => players.map(p => {
            const natural = p.natPos || p.position;
            const keeper = (natural === 'GK') !== (sl.pos === 'GK');
            const opposite = (natural === 'FWD' && sl.pos === 'DEF') || (natural === 'DEF' && sl.pos === 'FWD');
            const depth = mirror ? 100 - p.baseX : p.baseX;
            const width = mirror ? 100 - p.baseY : p.baseY;
            const distance = Math.hypot(sl.x - depth, (sl.y - width) * .65);
            const mismatch = keeper ? 1000 : opposite ? 200 : natural !== sl.pos ? 26 : 0;
            const fit = effectiveRating(p, sl.pos, sl.y) + lineupPositionBonus(p, [sl.pos, sl.x, sl.y]);
            // Среди равноценных вариантов сохраняем фланг и привычную линию.
            return mismatch + distance * .19 + (p.position === sl.pos ? 0 : 4) - fit
                - (natural === sl.pos ? p.rating * .18 : 0);
        }));
        // В маске максимум 11 бит. Для каждой группы игроков сохраняем
        // самый дешёвый способ заполнить первые k мест.
        const n = players.length, limit = 1 << n;
        const best = new Float64Array(limit).fill(Infinity);
        const choice = new Uint8Array(limit);
        const count = new Uint8Array(limit);
        best[0] = 0;
        for (let mask = 1; mask < limit; mask++) {
            const row = cost[(count[mask] = count[mask & (mask - 1)] + 1) - 1];
            for (let left = mask; left; left &= left - 1) {
                const bit = left & -left, i = 31 - Math.clz32(bit);
                const score = best[mask ^ bit] + row[i];
                if (score < best[mask]) { best[mask] = score; choice[mask] = i; }
            }
        }
        let mask = limit - 1;
        for (let j = n - 1; j >= 0; j--) {
            const i = choice[mask], p = players[i], sl = slots[j];
            mask ^= 1 << i;
            p.position = sl.pos;
            p._rolePos = null;
            p.baseX = mirror ? 100 - sl.x : sl.x;
            p.baseY = mirror ? 100 - sl.y : sl.y;
        }
        s.formation = formation;
        if (reason) this.log('tactic', side, `${reason}: ${this.shapeLabel(side)}`, { lineupChanged: true });
        return true;
    }

    // Оцениваем турнирное положение до розыгрыша, чтобы схема не менялась
    // между последней передачей и ударом или во время добивания.
    scoreMargin(side) {
        const first = this.match.legs === 2 && this.leg === 2 ? this.match.leg1 : null;
        const diff = this.score.t1 - this.score.t2 + (first ? first.t1 - first.t2 : 0);
        return side === 'team1' ? diff : -diff;
    }

    shapeLabel(side) {
        const s = this.sides[side];
        if (s.onPitch.length === this.format.size) return s.formation;
        const { DEF, MID, FWD } = this.shape(side);
        return [DEF, MID, FWD].join('-');
    }

    aiCoach() {
        if (!isRealistic()) return;
        for (const side of ['team1', 'team2']) {
            if (!this.isAI(side)) continue;
            const s = this.sides[side], coach = s.coach, opp = otherSide(side);
            const diff = this.scoreMargin(side);
            const short = s.onPitch.length < this.sides[opp].onPitch.length;
            const tired = s.onPitch.filter(p => p.fitness < 60).length >= 5;
            const identity = this.match.world?.managers?.[side];
            const character = identity && WorldClub.types[identity];
            const clock=this.minute*45/this.format.half;
            const late = clock >= (character?.protect ?? 78), urgent = clock >= (character?.urgent ?? 82) || diff <= -2;
            const base = coach.base;
            let plan = { ...base, reason: 'возвращается к стартовому плану' };
            if (diff < 0 && (clock >= (character?.push ?? 60) || (clock >= 35 && diff <= -2))) {
                const push = urgent || tired || short;
                plan = {
                    style: push ? 'attack' : 'pressing', line: short && !urgent ? 'mid' : 'high',
                    formation: urgent && !short && !tired ? '3-4-3' : '4-3-3',
                    reason: push ? 'отыгрывается и усиливает атаку' : 'поднимает прессинг, чтобы сравнять счёт'
                };
            } else if (short || (diff > 0 && (late || (diff >= 2 && clock >= 60)))) {
                plan = {
                    style: diff > 0 ? 'defense' : 'counter', line: 'low',
                    formation: short ? '4-4-2' : '5-3-2',
                    reason: short ? 'сужает линии в меньшинстве' : 'защищает преимущество'
                };
            } else if (!diff && this.allowExtraTime && this.minute >= 80 && !tired) {
                plan = { style: 'attack', line: 'mid', formation: '4-3-3', reason: 'ищет победный гол' };
            } else if (tired && base.style === 'pressing') {
                plan = { ...base, style: 'balance', line: 'mid', reason: 'снижает темп из-за усталости' };
            } else if (this.minute >= 30 && this.stats.shots[opp] - this.stats.shots[side] >= 5 && diff >= 0) {
                plan = { style: 'counter', line: 'mid', formation: '4-1-4-1', reason: 'укрепляет центр под давлением соперника' };
            }
            // При любом изменении разницы мячей или численности реагируем
            // сразу. Остальным перестроениям даём время проявить себя.
            const key = [diff, s.onPitch.length, this.sides[opp].onPitch.length].join('/');
            const changed = key !== coach.situation;
            coach.situation = key;
            if (!changed && this.minute - coach.lastChange < 8) continue;
            if(this.format.layouts&&!this.format.shapes[plan.formation])plan.formation=this.format.layouts[plan.style==='attack'?2:1];
            const reshape = s.formation !== plan.formation;
            if (!reshape && s.style === plan.style && s.line === plan.line) continue;
            if (reshape) this.reshape(side, plan.formation);
            s.style = plan.style;
            s.line = plan.line;
            s.plan = plan.reason;
            coach.lastChange = this.minute;
            this.log('tactic', side, `«${s.team.name}» ${plan.reason} · ${this.shapeLabel(side)} · ${STYLES[s.style].label} · ${LINES[s.line].label} линия`,
                { lineupChanged: reshape, margin: diff, formation: s.formation, style: s.style, line: s.line });
        }
    }

    // ----- Аналитик: подсказка по ходу матча (для команды человека) -----
    // Смотрит на ход игры и предлагает одно изменение. Если подсказку принять, пока ситуация не изменилась,
    // команда 15 минут играет заметно лучше (s.advice): тактика попала в слабое место соперника.
    analystHint(side) {
        if (!isRealistic() || this.isOver || this.minute < 12) return null;
        const s = this.sides[side], o = otherSide(side), opp = this.sides[o];
        const st = this.stats;
        const first = this.match.legs === 2 && this.leg === 2 ? this.match.leg1 : null;
        const my = this.score[SIDE_KEY[side]] + (first?.[SIDE_KEY[side]] || 0);
        const their = my - this.scoreMargin(side);
        const fit = sd => { const l = this.sides[sd].onPitch; return l.reduce((a, p) => a + (p.fitness ?? 100), 0) / Math.max(1, l.length); };
        const fastest = s.onPitch.filter(p => p.position === 'FWD' || p.position === 'MID')
            .sort((a, b) => playerSkills(b).pac - playerSkills(a).pac)[0];
        const aerial = s.onPitch.filter(p => p.position !== 'GK').sort((a, b) => playerSkills(b).hea - playerSkills(a).hea)[0];
        const oppGk = this.goalkeeper(o);
        const hints = [];
        if (my < their && this.minute >= 60 && s.style !== 'attack')
            hints.push({ id: 'chase', text: `Проигрываем${first ? " по сумме" : ""} ${my}:${their} — пора рисковать: атака и высокая линия.`, apply: { style: 'attack', line: 'high' }, effect: { att: 0.04, fin: 0.02 } });
        if (my - their === 1 && this.minute >= 75 && s.style !== 'defense')
            hints.push({ id: 'hold', text: 'Ведём в один мяч — закрываемся низким блоком и доводим матч.', apply: { style: 'defense', line: 'low' }, effect: { oppFin: -0.03 } });
        if (opp.line === 'high' && fastest && playerSkills(fastest).pac >= 80 && s.style !== 'counter')
            hints.push({ id: 'counter', text: `У соперника высокая линия, а у нас быстрый ${fastest.name} (скорость ${playerSkills(fastest).pac}) — играем на контратаках за спину.`, apply: { style: 'counter' }, effect: { fin: 0.035 } });
        if (st.possession[side] <= 41 && this.minute >= 15 && !['pressing', 'possession', 'defense', 'counter'].includes(s.style) && fit(side) > 70)
            hints.push({ id: 'press', text: `Соперник владеет мячом (${st.possession[o]}%) — включаем прессинг, отбираем выше.`, apply: { style: 'pressing' }, effect: { att: 0.04 } });
        if (st.shots[o] >= st.shots[side] + 4 && s.line !== 'low')
            hints.push({ id: 'deep', text: `Нас вскрывают: удары ${st.shots[side]}–${st.shots[o]}. Опускаем линию обороны.`, apply: { line: 'low' }, effect: { oppFin: -0.03 } });
        if (fit(o) < 62 && fit(side) > fit(o) + 6 && s.style !== 'pressing' && this.minute >= 55)
            hints.push({ id: 'tired', text: 'Соперник выдохся — прессингуем, у нас больше сил.', apply: { style: 'pressing' }, effect: { att: 0.035, fin: 0.01 } });
        if (s.style === 'pressing' && fit(side) < 58)
            hints.push({ id: 'rest', text: 'Команда устала от прессинга — переходим на баланс, иначе пропустим.', apply: { style: 'balance' }, effect: { oppFin: -0.02 } });
        if (aerial && playerSkills(aerial).hea >= 84 && skillEdge(oppGk, 'out') < 0 && s.style !== 'attack' && this.minute >= 20)
            hints.push({ id: 'aerial', text: `${aerial.name} силён в воздухе (${playerSkills(aerial).hea}), а вратарь соперника слаб на выходах — больше навесов и угловых.`, apply: { style: 'attack' }, effect: { fin: 0.03 } });
        return hints.find(h => !(s.hintsSeen || (s.hintsSeen = new Set())).has(h.id)) || null;
    }

    applyAdvice(side, hint) {
        const s = this.sides[side];
        (s.hintsSeen || (s.hintsSeen = new Set())).add(hint.id);
        if (hint.apply.style) { s.style = hint.apply.style; }
        if (hint.apply.line) { s.line = hint.apply.line; }
        s.advice = { id: hint.id, until: this.minute + 15, ...hint.effect };
        const parts = [hint.apply.style && STYLES[hint.apply.style].label, hint.apply.line && `линия ${LINES[hint.apply.line].label}`].filter(Boolean);
        this.log('tactic', side, `Совет аналитика принят: ${parts.join(', ')}`);
    }

    dismissHint(side, hint) {
        const s = this.sides[side];
        (s.hintsSeen || (s.hintsSeen = new Set())).add(hint.id);
    }

    adviceBonus(side, key) {
        const a = this.sides[side].advice;
        return a && this.minute <= a.until ? (a[key] || 0) : 0;
    }

    // Замена по решению игрока (номера из onPitch и bench)
    manualSubstitute(side, outNumber, inNumber) {
        const s = this.sides[side];
        const out = s.onPitch.find(p => p.number === outNumber);
        const inP = s.bench.find(p => p.number === inNumber);
        if (!out || !inP) return false;
        return this.substitute(side, out, inP);
    }

    swapPositions(side, first, second) {
        const s = this.sides[side];
        const a = s.onPitch.find(p => p.number === first);
        const b = s.onPitch.find(p => p.number === second);
        if (this.isOver || !a || !b || a === b || a.position === 'GK' || b.position === 'GK') return false;
        for (const key of ['position', 'baseX', 'baseY']) [a[key], b[key]] = [b[key], a[key]];
        a._rolePos = b._rolePos = null;
        this.log('tactic', side, `Смена позиций: ${a.name} ⇄ ${b.name}`, { lineupChanged: true });
        return true;
    }

    goalkeeper(side) {
        return this.sides[side].onPitch.find(p => p.position === 'GK') || { name: 'полевой игрок', rating: 45 };
    }

    // Считаем каждую линию по тем, кто сейчас на поле.
    lineStrength(side, pos) {
        const list = this.sides[side].onPitch.filter(p => p.position === pos);
        return list.length ? list.reduce((a, p) => a + effRating(p), 0) / list.length : 55;
    }

    // Запоминаем профиль лишь до смены минуты или состава. В паузе
    // результат замены и перестановки должен быть виден сразу.
    phases(side) {
        const s=this.sides[side], xi=s.onPitch;
        const old=s._phases;
        if(old && old.minute===this.minute && old.plus===this.plus && old.real===isRealistic()
            && old.rating===s.team.rating && old.members.length===xi.length
            && xi.every((p,i)=>old.members[i]===p && old.positions[i]===p.position && old.fitness[i]===p.fitness))return old.values;
        const values=phaseProfile(s,this.passes[side]);
        s._phases={minute:this.minute,plus:this.plus,real:isRealistic(),rating:s.team.rating,
            members:xi.slice(),positions:xi.map(p=>p.position),fitness:xi.map(p=>p.fitness),values};
        return values;
    }

    strength(side) {
        const s=this.sides[side];
        return phaseStrength(this.phases(side),s.team.rating,s.onPitch.length,this.format.size);
    }

    attackQualityEdge(side,counter=false) {
        if (!isRealistic()) return 0;
        const a=this.phases(side), d=this.phases(otherSide(side));
        const build=counter ? a.counter : a.creation;
        return .58*(build-d.defence)+.22*(a.control-d.press)+.2*(a.finishing-d.defence);
    }

    // Сколько игроков в каждой линии сейчас на поле (схема + удаления)
    shape(side) {
        const count = { DEF: 0, MID: 0, FWD: 0 };
        this.sides[side].onPitch.forEach(p => { if (count[p.position] !== undefined) count[p.position]++; });
        return count;
    }

    // Насколько тактика команды увеличивает её долю атак
    tacticalAttack(side) {
        if (!isRealistic()) return 0;
        const s = this.sides[side], opp = this.sides[otherSide(side)];
        const sh = this.shape(side);
        let v = STYLES[s.style].attackShare + LINES[s.line].attackShare;
        v += (sh.FWD - 2) * 0.012 - (sh.DEF - 4) * 0.015;      // больше нападающих — больше атак
        if (s.style === 'possession' && opp.style === 'pressing') v -= 0.03; // прессинг мешает строить игру
        return v + this.adviceBonus(side, 'att');
    }

    // Доля атак team1: середина поля решает, у кого мяч; атака против защиты — кто чаще доходит до ворот
    team1AttackProbability(gap = this.strength('team1') - this.strength('team2')) {
        const a=this.phases('team1'), b=this.phases('team2');
        const exit=(a.build-b.press)-(b.build-a.press);
        let p=.5+gap*.0095+(a.control-b.control)*.004+exit*.002;
        if (isRealistic() && this.homeSide) p += this.homeSide === 'team1' ? 0.04 : -0.04;
        p += this.tacticalAttack('team1') - this.tacticalAttack('team2');
        return clamp(p, 0.25, 0.75);
    }

    // Поправка к реализации моментов от тактики обеих команд
    finishBonus(side) {
        const s = this.sides[side], opp = this.sides[otherSide(side)];
        if (!isRealistic()) return 0;
        const oppShape = this.shape(otherSide(side)), myShape = this.shape(side);
        let v = STYLES[s.style].ownFinish + STYLES[opp.style].oppFinish + LINES[opp.line].oppFinish;
        v += clamp((s.team.rating - opp.team.rating) * 0.0028, -0.047, 0.047);
        v += (myShape.FWD - 2) * 0.006;                         // больше нападающих в штрафной
        v -= (oppShape.DEF - 4) * 0.012;                        // пятёрка защитников мешает
        if (s.style === 'counter' && opp.line === 'high') {
            v += 0.03; // контратака за спину высокой линии
            const oppGk = opp.onPitch.find(p => p.position === 'GK');
            if (oppGk && this.roleOf(oppGk) === 'sweeper') v -= 0.02; // вратарь-чистильщик страхует
        }
        // Капитан на поле поднимает команду, когда она уступает
        const trailing = this.scoreMargin(side) < 0;
        if (trailing && s.captain != null && s.onPitch.some(p => p.number === s.captain)) v += 0.015;
        return v + this.adviceBonus(side, 'fin') + this.adviceBonus(otherSide(side), 'oppFin');
    }

    tire() {
        ['team1', 'team2'].forEach(side => {
            const k = (this.format.futsal?.68:this.format.rolling?.32:.22) * STYLES[this.sides[side].style].fatigue;
            this.sides[side].onPitch.forEach(p => { p.fitness = Math.max(20, (p.fitness ?? 100) - k * WEATHER[this.weather].tired * (0.8 + Math.random() * 0.4)); });
        });
    }

    log(type, side, text, extra = {}) {
        const ev = { minute: this.minute, plus: this.plus || 0, type, side, team: side ? this.sides[side].team : null, text, ...extra };
        this.events.push(ev);
        this.newEvents.push(ev);
        return ev;
    }

    // В трансляции оцениваем реальных соседей, включая игроков без мяча.
    // Один снимок на всех: порядок обхода не меняет решения партнёров.
    // При открывании важны и свободная точка приёма, и весь коридор до мяча.
    supportRun(p,ball,dir,attackers,defenders,sense,previous,reserved=[]){
        const flank=p.y>50?1:-1;
        const run=p.name?playerInitiative(p).run:0;
        const forward=(p.position==='FWD'?5:p.position==='MID'?3:1)+run*1.35;
        const maxY=Math.min(94,p.baseY+23),minY=Math.max(6,p.baseY-23);
        let best=null,value=-Infinity;
        for(const [dx,dy] of [[forward,0],[forward,7],[forward,-7],[-2,9],[-2,-9],[1,flank*12]]){
            const x=clamp(p.x+dx*dir,5,95),y=clamp(p.y+dy,minY,maxY);
            const vx=x-ball.x,vy=(y-ball.y)*.66,len2=vx*vx+vy*vy;
            if(len2<36||len2>40*40)continue;
            // Прогноз на время рывка. Попытка занять карман между
            // линиями проигрывает, если защитник уже движется туда.
            const arrival=Math.hypot(dx,dy*.66)/(6.7+run);
            const lead=clamp(arrival*.33,.09,.28);
            let lane=6,room=11,spacing=9,margin=7;
            for(const q of defenders){
                const u=q.x-ball.x,v=(q.y-ball.y)*.66;
                const t=clamp((u*vx+v*vy)/len2,.18,1);
                lane=Math.min(lane,Math.hypot(u-t*vx,v-t*vy));
                room=Math.min(room,Math.hypot(u-vx,v-vy));
                const predicted=Math.hypot(u-vx+(q.vx||0)*lead,v-vy+(q.vy||0)*lead);
                margin=Math.min(margin,predicted-4.6*Math.max(0,arrival-.32));
            }
            for(const q of attackers)if(q!==p)spacing=Math.min(spacing,Math.hypot(q.x-x,(q.y-y)*.66));
            for(const q of reserved)spacing=Math.min(spacing,Math.hypot(q.x-x,(q.y-y)*.66));
            if(spacing<3)continue;
            const width=Math.abs(y-p.baseY);
            const settled=previous && Math.hypot(previous.x-x,(previous.y-y)*.66)<3;
            const score=(1+sense.focus)*lane+room*.4+spacing*.91+dx*(.42+.14*run)
                +clamp(margin,-3,5)*(.4+sense.focus*.34)-
                width*.115-Math.abs(Math.sqrt(len2)-14)*.23+(settled?1.7:0);
            if(score>value){best={x,y,lane,room,margin};value=score;}
        }
        return best;
    }

    // Первый встречает игрока с мячом, второй закрывает путь к воротам.
    // Остальные делят опасных соперников, не бросая дальнюю штангу.
    organizeDefense(read,attackers,defenders,previous) {
        const {players,chase,side,x,y,holder}=read;
        const dir=side==='team1'?1:-1;
        const team=this.sides[otherSide(side)];
        const same=previous?.side===side;
        const free=defenders.filter(p=>p.position!=='GK');
        const distance=(p,q)=>Math.hypot(p.x-q.x,(p.y-q.y)*.66);
        const choose=(target,cost)=>{
            let best,score=Infinity;
            for(const p of free){
                const value=distance(p,target)+cost(p);
                if(value<score){score=value;best=p;}
            }
            return best;
        };
        // Если дриблёр прошёл первого защитника, передаём опеку тому,
        // кто стоит лицом к мячу. Бывший прессингующий возвращается в центр.
        let first=chase;
        if(chase&&holder&&(x-chase.x)*dir>1.3){
            const facing=choose({x:x+dir*2,y},p=>(p.x-x)*dir<.3?50:0);
            if(facing&&facing!==chase&&(facing.x-x)*dir>0&&players.get(facing).d<Math.min(8,players.get(chase).d+3.8)){
                first=facing;
                players.get(chase).recover=true;
            }
        }
        const chasing=first && players.get(first).d < (team.style==='pressing'?19:team.style==='defense'?10:14)
            + (same&&previous.press===first?2:0);
        if(chasing){
            read.press=first;
            free.splice(free.indexOf(first),1);
            const goalDistance=dir===1?100-x:x;
            const pressure=players.get(first);
            const delay=goalDistance<23||team.style==='pressing'?.17:.31;
            // Повернуться к внутренней дорожке, оставить атакующему менее
            // опасный выход вдоль бровки. При передаче подстраховать адресата.
            const forward=clamp(dir*(holder?.vx||0)*.25,0,7);
            const shift=clamp((holder?.vy||0)*.25*delay,-1.7,1.7);
            const behind=goalDistance<16?.9:team.style==='pressing'?1.32:1.9;
            pressure.close={gap:clamp(behind+forward*delay,1,3.8),
                y:shift+clamp((50-y)*.10,-2.5,2.5)};
            const gate={x:clamp(x+dir*clamp(goalDistance*.26,3.4,7.6),3,97),y:y+(50-y)*.34};
            let outlet,threat=-Infinity;
            for(const p of attackers){
                if(p===holder||p.position==='GK'||(p.x-x)*dir<1||players.get(p).d>24)continue;
                const score=(p.x-x)*dir*.65-Math.abs(50-p.y)*.42+Math.min(6,players.get(p).gap);
                if(score>threat){threat=score;outlet=p;}
            }
            if(outlet){
                const t=clamp((gate.x-x)/(outlet.x-x),.16,.83);
                const shade=y+(outlet.y-y)*t;
                gate.y+=clamp(shade-gate.y,-6,6)*.68;
            }
            const cover=choose(gate,p=> (p.position==='FWD'?6:0)+
                Math.max(0,(x-p.x)*dir)*.5-(same&&previous.cover===p?3:0));
            if(cover && distance(cover,gate)<17 && free.length>1){
                read.cover=cover;
                players.get(cover).screen=gate;
                free.splice(free.indexOf(cover),1);
            }
        }
        // При атаке с фланга дальний защитник держит штангу. Он
        // смещается к набегающему, но не уходит за ним обратно к бровке.
        const depth=dir===1?x:100-x;
        if(depth>69 && Math.abs(y-50)>19 && free.length>1){
            const far=y<50?1:-1;
            const post={x:dir===1?91:9,y:50+far*7};
            const back=choose(post,p=>(p.position==='DEF'?0:5)-(same&&previous.farPost===p?4:0));
            if(back&&distance(back,post)<24){
                read.farPost=back;
                const move=players.get(back);
                move.post=post;
                const runner=attackers.find(p=>p!==holder && p.position!=='GK'&&distance(p,post)<8);
                if(runner)move.mark=runner;
                free.splice(free.indexOf(back),1);
            }
        }
        const danger=p=>(p.x-x)*dir*.65-players.get(p).d*.38-Math.abs(50-p.y)*.22;
        const watched=players.get(read.farPost)?.mark;
        const runners=attackers.filter(p=>p!==holder && p!==watched && p.position!=='GK' &&
            players.get(p).d<37 && (p.x-x)*dir>-14).sort((a,b)=>danger(b)-danger(a));
        for(const target of runners){
            if(!free.length)break;
            const lead=clamp(players.get(target).d/18,.15,.55);
            const run={x:clamp(target.x+(target.vx||0)*.25*lead,2,98),
                y:clamp(target.y+(target.vy||0)*.37*lead,3,97)};
            const marker=choose(run,p=>Math.abs(p.baseY-target.y)*.11+
                Math.max(0,(target.x-p.x)*dir)*.32-
                (same&&previous.players.get(p)?.mark===target?3.5:0));
            if(distance(marker,target)>14)continue;
            // Быстро читающий защитник раньше смещается к точке приёма,
            // но не оставляет своего игрока, если коридор уже закрыт.
            const offer=players.get(target).offer;
            if(offer && (offer.returning||offer.lane>2.5) && distance(marker,target)<10){
                const weight=clamp(players.get(marker).sense.focus*.46,.12,.43);
                players.get(marker).anticipate={x:clamp((offer.x-target.x)*weight,-2.3,2.3),
                    y:clamp((offer.y-target.y)*weight,-3.6,3.6)};
            }
            players.get(marker).mark=target;
            players.get(marker).shadow=run;
            free.splice(free.indexOf(marker),1);
        }
    }

    readField(ball,side,holder,tick=(this.fieldRead?.tick??-6)+6) {
        const opp=otherSide(side), dir=side==='team1'?1:-1;
        const attackers=this.sides[side].onPitch, defenders=this.sides[opp].onPitch;
        const distance=(a,b)=>Math.hypot((a.x-b.x)*1.05,(a.y-b.y)*.68);
        const players=new Map();
        const previous=this.fieldRead;
        const observe=(p,gap)=>{
            const last=previous?.players.get(p)?.sense;
            if(last && previous.side===side && tick<last.next && (p!==holder || previous.holder===p)) return last;
            const vx=p.vx||0, vy=p.vy||0, speed=Math.hypot(vx,vy);
            const sense=fieldSense(p,gap,speed>13);
            const facing=p.side==='team1'?1:-1;
            const tracking=p!==holder && distance(p,ball)>1;
            const dx=tracking?(ball.x-p.x)*facing:1;
            const dy=tracking?(ball.y-p.y)*.66:0;
            const d=Math.max(.01,Math.hypot(dx,dy));
            const weight=clamp(speed/24,0,.68);
            // Сразу после приёма корпус ещё развёрнут к источнику передачи.
            const turn=p===holder && last && previous.holder!==holder ? (1-sense.focus)*.58 : 0;
            const x=dx/d*(1-weight)+facing*vx*weight/Math.max(1,speed)+turn*((last?.lookX??1)-1);
            const y=dy/d*(1-weight)+vy*weight/Math.max(1,speed)+turn*(last?.lookY||0);
            const norm=Math.max(.01,Math.hypot(x,y));
            return {...sense,lookX:x/norm,lookY:y/norm,next:tick+Math.round(sense.reaction*60)};
        };
        const closest=(p,list)=>{
            let gap=Infinity, rival=null;
            for(const q of list) {
                const d=distance(p,q);
                if(d<gap){gap=d; rival=q;}
            }
            return {gap,rival};
        };
        let lastMan=0,second=0;
        for(const q of defenders){
            const r=dir===1?q.x:100-q.x;
            if(r>lastMan){second=lastMan;lastMan=r;}else if(r>second)second=r;
        }
        const limit=this.format.rolling?96:Math.max(50,second-.6,dir===1?ball.x:100-ball.x);
        const reserved=[];
        const runner=this.pendingTouch?.side===side && this.pendingTouch.runner;
        for(const p of attackers) {
            const {gap,rival}=closest(p,defenders);
            const d=distance(p,ball);
            const escape=rival && gap<9 ? (p.y>=rival.y?1:-1)*(9-gap) : 0;
            const advance=p.position==='FWD'?6:p.position==='MID'?3:1;
            const offer={x:clamp(p.x+dir*advance,4,96),y:clamp(p.y+escape,5,95)};
            const sense=observe(p,gap), last=previous?.players.get(p);
            const near=p!==holder&&p.position!=='GK'&&d<30;
            // Дать закончить рывок. Отменить, если зону заняли или мяч ушёл.
            const prior=previous?.side===side && last?.offer;
            const keep=near && prior && prior.until>tick && distance(prior,p)>1.1 &&
                distance(prior,ball)>5 && distance(prior,ball)<34 &&
                !reserved.some(q=>distance(q,prior)<4) &&
                !defenders.some(q=>distance(q,prior)<2.6);
            const bounce=near && runner?.n===p.number && {x:dir===1?runner.r:100-runner.r,y:runner.y};
            const ready=bounce && !reserved.some(q=>distance(q,bounce)<(prior?.returning?3:4)) &&
                !defenders.some(q=>distance(q,bounce)<(prior?.returning?1.8:2.6));
            const option=ready?{...bounce,returning:true}:keep?prior:near?
                this.supportRun(p,ball,dir,attackers,defenders,sense,prior,reserved):null;
            if(option){
                // До отделения мяча от ноги не обгоняем предпоследнего.
                if(holder && !this.format.rolling && (dir===1?option.x:100-option.x)>limit){
                    option.x=dir===1?limit:100-limit;
                    option.until=Math.min(option.until??Infinity,tick+10);
                }
                if(!keep && !ready && !option.until)option.until=tick+Math.round(35+sense.reaction*55);
                reserved.push(option);
            }
            players.set(p,{gap,d,sense,offer:option||offer});
        }
        let chase, best=Infinity;
        for (const p of defenders) {
            const {gap}=closest(p,attackers);
            const d=distance(p,ball);
            const sense=observe(p,gap);
            const closing=((p.vx||0)*(ball.x-p.x)+(p.vy||0)*(ball.y-p.y)*.66)/Math.max(1,d);
            const eta=d/(7+skillEdge(p,'pac')*.12)+Math.max(0,(ball.x-p.x)*dir)*.04+
                sense.reaction-clamp(closing*.009,-.15,.15)-(previous?.side===side&&p===previous.chase?.38:0);
            if(p.position!=='GK' && eta<best){best=eta;chase=p;}
            players.set(p,{gap,d,sense});
        }
        this.fieldRead={side,holder,x:ball.x,y:ball.y,players,chase,tick,limit};
        this.organizeDefense(this.fieldRead,attackers,defenders,previous);
    }

    // Прогноз блока нужен для дальних комбинаций. Вблизи мяча приоритет
    // у фактических позиций в момент приёма, а не у исходной схемы.
    blockAtContact(side,at,counter=false) {
        const defense=this.defensiveBlock(otherSide(side),at.r,at.y,counter);
        const read=this.fieldRead;
        if (!read || read.side!==side) return defense;
        const relative=x=>side==='team1'?x:100-x;
        const d=Math.hypot(relative(read.x)-at.r,(read.y-at.y)*.66);
        const weight=clamp(1-d/24,0,1);
        if (!weight) return defense;
        for (const [p,q] of defense.block) {
            if (!read.players.has(p)) continue;
            q.r+=(relative(p.x)-q.r)*weight;
            q.y+=(p.y-q.y)*weight;
            q.vr=clamp((p.vx||0)*.4,-8,8)*weight*(side==='team1'?1:-1);
            q.vy=clamp((p.vy||0)*.4,-8,8)*weight;
        }
        defense.line=this.secondLast(defense.block);
        return defense;
    }

    // Учитываем время и усталость один раз после последнего касания.
    completePlay() {
        this.lastPlay=this.play;
        return this.pendingTouch || this.pendingShot || this.pendingSpill || this.pendingRestart || this.pendingRebound
            ? this.newEvents : this.finishMinute();
    }

    requestTimeout(side){
        if(!this.format.futsal||this.phase!=='regular'||this.isOver||this.breaks[side]!=='ready')return false;
        this.breaks[side]='pending';
        return true;
    }

    // Четыре секунды отсчитываются с готовности к вводу, вне зависимости от скорости просмотра.
    futsalRestart(restart){
        const {side,type,location}=restart,opp=otherSide(side),s=this.sides[side];
        if(this.breaks[side]==='pending'){
            this.breaks[side]='used';
            for(const team of Object.values(this.sides))for(const p of team.onPitch)p.fitness=Math.min(100,p.fitness+2);
            this.log('comment',side,'Тайм-аут · '+s.team.name+' · минута на отдых',{timeout:true});
            return restart;
        }
        if(type==='penalty'||restart.noWall)return restart;
        const options=s.onPitch.filter(p=>p.position!=='GK');
        const freshness=options.reduce((a,p)=>a+p.fitness,0)/Math.max(1,options.length);
        const pressed=this.sides[opp].style==='pressing';
        const seconds=.65+Math.random()*3.05+(pressed?.35:.05)+Math.max(0,100-freshness)*.006;
        if(seconds<=4)return restart;
        this.log('comment',opp,'Истекли четыре секунды · мяч у '+this.sides[opp].team.name);
        if(type==='corner')return {type:'goal-kick',side:opp,location:{r:5,y:50}};
        if(type==='throw-in')return {type,side:opp,location:{r:100-location.r,y:location.y}};
        return {type:'freekick',side:opp,indirect:true,location:type==='goal-kick'?{r:85,y:50}:{r:100-location.r,y:location.y}};
    }

    // Стандарты и добивания продолжают минуту, в которой начался розыгрыш.
    step() {
        this.newEvents = [];
        if (this.isOver) return this.newEvents;
        if (this.pendingShot) {
            const {side,chain,at,counter,context,approach}=this.pendingShot;
            this.pendingShot=null;
            this.shot(side,'open',chain,at,false,counter,null,approach.move,{...context,approach});
            return this.completePlay();
        }
        if (this.pendingSpill) {
            const {origin,shooter}=this.pendingSpill;
            this.pendingSpill=null;
            this.play={side:origin.side,kind:'pickup',chain:[],points:[],end:null,origin};
            if(!this.looseBall(origin,shooter,this.play)) this.nextPossession=otherSide(origin.side);
            return this.completePlay();
        }
        // Отскок остаётся частью текущей минуты. До добивания нет паузы на замены.
        if (this.pendingRebound) {
            const loose = this.pendingRebound;
            this.pendingRebound = null;
            const player = this.sides[loose.side].onPitch.find(p => p.number === loose.player);
            if (player) {
                this.attackingSide = loose.side;
                const at = { r: loose.r, y: loose.y };
                this.shot(loose.side, 'rebound', [player], at, loose.finish?.mode==='header', false, null, {
                    type: 'rebound', route: [{ ...at, n: player.number }], loose
                });
                return this.completePlay();
            }
            // Например, игрока заменили вручную в паузе между сейвом и отскоком.
            this.play = null;
            this.nextPossession = otherSide(loose.side);
            return this.finishMinute();
        }
        if (this.pendingRestart) {
            const restart = this.format.futsal?this.futsalRestart(this.pendingRestart):this.pendingRestart;
            this.pendingRestart = null;
            this.play = null;
            this.attackingSide = restart.side;
            if (restart.type === 'corner') this.takeCorner(restart);
            else if (restart.type === 'freekick') this.freeKick(restart);
            else if (restart.type === 'goal-kick') this.takeGoalKick(restart);
            else if (restart.type === 'throw-in') this.takeThrow(restart);
            else if (restart.type === 'penalty') this.penaltyKick(restart);
            return this.completePlay();
        }
        // Открывание и первый пас ещё не определяют исход атаки. После
        // приёма заново выбираем продолжение, не начисляя вторую минуту.
        const continuation=this.pendingTouch;
        this.pendingTouch=null;
        if (!continuation&&!this.subMinute) this.beginMinute();
        const gap = this.strength('team1') - this.strength('team2');
        const p1 = this.team1AttackProbability(gap);
        this.attackingSide = continuation?.side || this.nextPossession || (Math.random() < p1 ? 'team1' : 'team2');
        this.nextPossession = null;
        if (!continuation) {
            this.possessionTicks[this.attackingSide]++;
            const t = this.possessionTicks;
            this.stats.possession.team1 = Math.round(t.team1 / (t.team1 + t.team2) * 100);
            this.stats.possession.team2 = 100 - this.stats.possession.team1;
        }
        return this.decidePossession(continuation,gap,p1);
    }

    beginMinute() {
        if (this.stoppageLeft > 0) { this.stoppageLeft--; this.plus = (this.plus || 0) + 1; }
        else { this.minute++; this.plus = 0; }

        if (this.periodKick) {
            this.lastPlay = null;
            this.nextPossession = this.periodKick;
            this.periodKick = null;
        }
        if(this.format.rolling)for(const side of ['team1','team2']){
            if(this.format.futsal)this.restoreStrength(side);
            const recovery=this.format.futsal?.55:.31;
            for(const p of this.sides[side].bench)p.fitness=Math.min(100,p.fitness+recovery);
        }
        this.aiCoach();
    }

    decidePossession(continuation,gap,p1) {
        // После перехвата или стандарта владение уже определено. Сила влияет и на развитие такой атаки.
        const edge = isRealistic() ? (this.attackingSide === 'team1' ? gap : -gap) : 0;
        const advance = this.lastPlay?.side === this.attackingSide ? this.lastPlay.progression : 0;
        const momentum = clamp((advance || 0) * .004, -.08, .11);
        const prior = this.possessionStart(this.attackingSide);
        const read=this.fieldRead;
        const carrier=read?.side===this.attackingSide && prior && read.holder?.number===prior.n ? read.holder : null;
        const space=read?.players.get(carrier)?.gap ?? 6;
        const keep=prior&&isRealistic()?this.possessionPlan(this.attackingSide,prior,space<6):null;
        const plannedPass=continuation?.intent && continuation.trail?.length>=2 && prior && prior.r<72;
        const urgency=(continuation ? (plannedPass ? (continuation.forward?.58:.10) : continuation.forward ? .91 : .17)
            : this.lastPlay?.press ? .74 : .46)-(keep?.protect||0)*.16;
        const attack = Math.random() < urgency + momentum + clamp(edge * 0.009, -0.15, 0.15)
            + (carrier ? clamp((space-5)*.021,-.11,.07) : 0);

        // Розыгрыш минуты: кто начал атаку, через кого шёл мяч, чем закончилось (для показа на поле)
        this.play = null;
        // Мяч уже принят в ударной зоне. Не начинаем новую комбинацию
        // от защитников, пока не было передачи, потери или остановки.
        const ready = prior && (!this.lastPlay?.loose || carrier) && prior.r >= 79 && Math.abs(prior.y - 50) <= 17
            && this.sides[this.attackingSide].onPitch.find(p => p.number === prior.n && p.position !== 'GK');
        // После отбора или паса за спину ещё далеко до удара. Пока
        // коридор открыт, продвигаемся сами, на следующем касании — новый обзор.
        const clearRun=carrier && carrier.position!=='GK' && space>2 && prior.r>=64 && prior.r<79 &&
            Math.abs(prior.y-50)<=15 && this.cleanBreak(prior,this.blockAtContact(this.attackingSide,prior).block);
        const lane=!clearRun&&carrier&&isRealistic()&&!plannedPass&&space>7.5&&
            prior.r>12&&prior.r<73&&carrier.position!=='GK'&&
            this.advanceInSpace(this.attackingSide,prior,carrier);
        if(lane){
            const play=this.startPlay(this.attackingSide,'keep',[carrier],lane.to);
            play.escape={...lane,drive:true,clear:true};
            play.progression=lane.to.r-prior.r;
            this.nextPossession=this.attackingSide;
        }else if(clearRun){
            const to={r:Math.min(83,prior.r+10),y:prior.y+(50-prior.y)*.24};
            const play=this.startPlay(this.attackingSide,'keep',[carrier],to);
            play.escape={from:prior,to,drive:true,clear:true,sign:prior.y<50?1:-1};
            this.nextPossession=this.attackingSide;
        }else if (ready) {
            const at = {r:prior.r,y:prior.y};
            const {block}=this.blockAtContact(this.attackingSide,at);
            const gapTo=p=>Math.hypot((block.get(p).r-at.r)*1.05,(block.get(p).y-at.y)*.68);
            const guard=[...block.keys()].filter(p=>p.position!=='GK').sort((a,b)=>gapTo(a)-gapTo(b))[0];
            const chance = guard && !this.cleanBreak(at,block) && gapTo(guard)<7 ? clamp(.56+gapTo(guard)*.065 +
                (skillEdge(ready,'sho')-skillEdge(guard,'tck'))*.012-(this.lastPlay?.control?.heavy ? .18 : 0),.35,.97) : 1;
            if (Math.random() < chance) {
                this.finishAttack(this.attackingSide,[ready],at,false);
            } else {
                const play = this.startPlay(this.attackingSide,'attack',[ready],at);
                this.winChallenge(play,ready,guard,at);
            }
        } else if (continuation?.intent && prior && this.recheckLane(this.attackingSide,prior,continuation)) {
            this.positionalPlay(this.attackingSide,continuation,continuation.forward);
        } else if (attack && read && isRealistic() && !continuation && prior && prior.r<46 && !this.lastPlay?.press) {
            // Сначала выйти из обороны. Перехват отменяет дальнейший план.
            if (!this.positionalPlay(this.attackingSide,null,true)) this.playAttack(this.attackingSide);
        } else if (attack) this.playAttack(this.attackingSide);
        if (!this.play) {
            const side = this.attackingSide;
            const defender = this.sides[otherSide(side)];
            const pressure = isRealistic() ? Math.max(0, STYLES[defender.style].fouls - 1) : 0;
            const foul = !continuation && Math.random() < 0.09 + pressure * 0.16 + (this.derby ? 0.035 : 0);
            if (foul || !isRealistic() || !this.positionalPlay(side,continuation)) {
                const chain = this.buildChain(side, 2 + (Math.random() < 0.5 ? 1 : 0));
                const victim = chain.at(-1);
                const play = this.startPlay(side,'keep',chain);
                if (victim && foul) {
                    this.foul(side, victim, { r: 28 + Math.random() * 35, y: victim.baseY });
                } else if (chain.length >= 2) {
                    this.controlLastPass(play,chain);
                }
            }
        }
        // Один учёт на эпизод до ответного прессинга. Финт не считается пасом.
        const {move,build,side} = this.play;
        if (move?.feint) {
            this.stats.feints[side]++;
            if (!move.lost) this.stats.feintsWon[side]++;
        }
        const release = move?.release || build?.at(-1)?.release;
        if (release?.action === 'quick') {
            this.stats.quickPasses[side]++;
            if (!move?.lost && !build?.at(-1)?.interception && !this.play.control?.lost) this.stats.quickCompleted[side]++;
        }
        if (!this.play.end && !this.pendingTouch && !this.pendingShot) this.continuePossession(this.play,side==='team1' ? p1 : 1-p1);
        if (this.play.end?.type === 'tackle' && !this.play.out && !this.pendingRestart) {
            this.planChallenge(this.play);
            this.counterpress(this.play);
        }
        this.connectPlay(this.play,prior);
        return this.completePlay();
    }

    finishMinute() {
        // На малом поле за игровую минуту успевают смениться несколько владений.
        const actions=this.format.futsal?3:this.format.rolling&&this.minute%2===0?2:1;
        this.subMinute=(this.subMinute||0)+1;
        if(this.subMinute<actions)return this.newEvents;
        this.subMinute=0;
        this.tire();
        if (prefs.injuries && Math.random() < 0.0025) this.injury(Math.random() < 0.5 ? 'team1' : 'team2');
        this.aiSubstitutions();
        this.weatherShift();

        // Конец тайма: сначала судья добавляет время, потом свисток
        const interval = this.minute === this.format.half || (this.phase === 'extra' && this.minute === this.format.regulation+this.format.extraHalf);
        const periodEnd = interval ? this.minute : (this.minute >= this.maxMinute ? this.maxMinute : null);
        if (periodEnd && !this.stoppageLeft) {
            if (!this.stoppageDone[periodEnd]) {
                this.stoppageDone[periodEnd] = true;
                const n = this.stoppageFor(periodEnd);
                if (n > 0) {
                    this.stoppageLeft = n;
                    this.log('stoppage', null, `Добавлено ${n} мин.`, { added: n });
                    return this.newEvents;
                }
            }
            if (interval) {
                if(periodEnd===this.format.half)this.halfFouls={team1:0,team2:0};
                if(this.phase==='regular')this.breaks={team1:'ready',team2:'ready'};
                this.periodKick = otherSide(periodEnd === this.format.half ? this.firstKick : this.extraKick);
                const title = periodEnd === this.format.half ? 'Перерыв' : 'Перерыв в дополнительное время';
                this.log('half', null, `${title}: ${this.score.t1}:${this.score.t2}`, { periodEnd });
            } else this.endOfPeriod();
        }
        return this.newEvents;
    }

    // Сколько добавить: замены, голы, карточки, травмы в этом тайме
    stoppageFor(end) {
        if(this.format.futsal||this.format.size===7)return 0;
        if(this.format.size===8){
            const duration=this.phase==='extra'?this.format.extraHalf:this.format.half;
            return Math.min(3,Math.floor(this.events.filter(e=>e.minute>end-duration&&e.minute<=end&&['injury','goal','card-red'].includes(e.type)).length/2));
        }
        const from = end === 45 ? 0 : (end === 90 ? 45 : end - 15);
        const ev = this.events.filter(e => e.minute > from && e.minute <= end);
        const count = type => ev.filter(e => e.type === type).length;
        let n = (end === 45 ? 0.4 : (end === 90 ? 2 : 1)) + count('goal') * 0.5 + count('substitution') * 0.3
            + (count('card-yellow') + count('card-red')) * 0.25 + count('injury') * 1.2 + count('var') * 1;
        n = Math.round(n + Math.random() * 0.8);
        return Math.max(end === 90 ? 1 : 0, Math.min(end === 90 ? 8 : 4, n));
    }

    // Подпись минуты для табло и ленты: «45+2'»
    minuteLabel() {
        return this.plus ? `${this.minute}+${this.plus}` : `${this.minute}`;
    }

    // Погода может поменяться по ходу матча: начинается дождь, ливень стихает, выглянуло солнце
    weatherShift() {
        if (!prefs.weather || this.weatherChanged || this.plus || this.minute !== this.weatherShiftAt) return;
        this.weatherChanged = true;
        const next = { clear: ['cloudy'], cloudy: ['rain', 'clear'], rain: ['storm', 'cloudy'], storm: ['rain'], snow: ['snow'], wind: ['rain', 'cloudy'], heat: ['clear'] }[this.weather] || [];
        const to = next[Math.floor(Math.random() * next.length)];
        if (!to || to === this.weather) return;
        const text = { cloudy: 'небо затянуло тучами', rain: 'начался дождь — газон становится скользким', storm: 'дождь перешёл в ливень', clear: 'выглянуло солнце' }[to] || WEATHER[to].label;
        this.weather = to;
        this.log('weather', null, `${WEATHER[to].icon} Погода меняется: ${text}`, { weather: to });
    }
    // Касания и передачи для сети передач и тепловой карты: точки от базовой позиции игрока к воротам соперника
    recordTouches(side, nums, endAt, route, penultimate = null) {
        const s = this.sides[side], n = nums.length;
        const T = this.touches[side], P = this.passes[side];
        return nums.map((num, i) => {
            const p = s.onPitch.find(x => x.number === num);
            if (!p) return null;
            const bx = side === 'team2' ? 100 - p.baseX : p.baseX;
            const prog = n > 1 ? i / (n - 1) : 0.5;
            const x = clamp(bx + 4 + prog * 16 + (Math.random() - 0.5) * 14, 2, 98);
            const y = clamp(p.baseY + (Math.random() - 0.5) * 18, 3, 97);
            const point = route?.[i] || (endAt && i === n - 1 ? endAt :
                penultimate && i === n-2 ? penultimate : { r: x, y });
            (T[num] || (T[num] = [])).push([Math.round(point.r), Math.round(point.y)]);
            if (T[num].length > 160) T[num].shift();
            if (i < n - 1 && num !== nums[i + 1]) {
                const next=nums[i+1], k=num+'>'+next;
                P[k]=(P[k]||0)+1;
                if(P[next+'>'+num]){
                    const larger=next>num?s.onPitch.find(q=>q.number===next):p;
                    if(larger)(larger.partnerLinks ||= new Set()).add(Math.min(num,next));
                }
            }
            return point;
        });
    }
    // ----- Описание розыгрыша (для показа на поле) -----
    // play = { side, kind: keep|attack|counter|corner|foul, chain: [номера игроков по порядку], end: {...} | null }
    startPlay(side, kind, chain, endAt = null, move = null, route = null, penultimate = null) {
        const nums = move ? move.route.map(point => point.n) : chain.filter(Boolean).map(p => p.number);
        this.play = {
            side, kind, end: null,
            chain: nums.filter((n, i) => n !== nums[i - 1])
        };
        if (move) {
            this.play.move = move;
            this.play.control = move.control;
        }
        this.play.points = this.recordTouches(side, move ? nums : this.play.chain, endAt, move?.route || route,penultimate);
        return this.play;
    }

    // Координаты — в направлении атаки. Для симуляции без экрана и для
    // трансляции используем один контакт и одно решение о владении.
    receivePass(side, passer, receiver, from, to, kind, marker = null, leg = null) {
        const dx = to.r - from.r, dy = (to.y - from.y) * .66;
        const distance = Math.hypot(dx, dy);
        if (distance < 6 || !passer || !receiver || passer === receiver) return null;
        const opp = otherSide(side);
        const { block } = this.defensiveBlock(opp, from.r, from.y);
        // При выходе из прессинга защитники уже покинули исходные
        // позиции. Приём мяча проверяем против той же расстановки.
        if (leg?.marker || leg?.runs?.follow) {
            for (const p of block.keys()) {
                if(p.number===leg.runs?.follow?.n)block.set(p,leg.runs.follow);
                else if (p.number === leg.marker?.n) block.set(p,leg.marker);
                else if (p.number === leg.cover?.n) block.set(p,leg.cover);
            }
        }
        const separation = p => {
            const pos = block.get(p);
            return Math.hypot(pos.r - to.r, (pos.y - to.y) * .66);
        };
        if (!marker) {
            for (const p of block.keys()) {
                if (p.position !== 'GK' && (!marker || separation(p) < separation(marker))) marker = p;
            }
        }
        const gap = marker ? separation(marker) : Infinity;
        const reach = 2 + Math.min(8, distance * .18) + (this.sides[opp].style === 'pressing' ? 2 : 0);
        const duel = gap < reach;
        const lofted = distance > 25 && kind !== 'cutback' && kind !== 'one-two';
        const wet = ['rain', 'storm'].includes(this.weather);
        const ability = (p, key) => (effRating(p) - 75) * .45 + skillEdge(p, key);
        const pace = clamp(10 + distance * .25 + (kind === 'cutback' ? 5 : 0) + ability(passer, 'pas') * .09, 10, 25);
        const profile=footballProfile(receiver);
        const touch = ability(receiver, 'pas') + (tendency(receiver, 'dribble') - 1) * 4
            + (isRealistic() ? (profile.technique-receiver.rating)*.35 : 0);
        const difficulty = (distance - 14) * .003 + (lofted ? .085 : kind === 'cutback' ? .06 : 0)
            + (wet ? .05 : 0) + (duel ? .06 : 0) + Math.max(0, pace - 17) * .006;
        const sense=fieldSense(receiver,gap);
        const error=sense.fatigue*(.044+.05*sense.pressure)+(leg?.error||0);
        // Мягко погасить скорость мяча, подставить подошву в зале или
        // первым касанием прокинуть под рывок. Дальняя нога закрыта корпусом.
        const foot=playerTraits(receiver).foot;
        const openFoot=(side==='team1'?dy:-dy)>0?'right':'left';
        const farFoot=marker && block.get(marker).y<to.y ?
            (side==='team1'?'right':'left'):(side==='team1'?'left':'right');
        const receivingFoot=duel?farFoot:Math.abs(dy)>4?openFoot:foot==='both'?openFoot:foot;
        const weak=isRealistic() && foot!=='both' && foot!==receivingFoot;
        const skill=isRealistic()?clamp((profile.technique+profile.dribbling-150)/40,-.7,1):0;
        const technique=lofted&&!duel?'chest':this.format?.futsal && !lofted && pace<19?'sole':
            duel?'shield':dx>5 && gap>10 && skill>.23 && !weak?'push':'cushion';
        const penalty=(weak?.022:0)+(technique==='sole'?-.017:0)-skill*.022;
        const risk = clamp(.035+difficulty+error+penalty+(leg?.marker?.06:0)-touch*.007-ability(passer,'pas')*.004,.012,.49);
        const heavy = Math.random() < risk;
        const pressure = duel || (heavy && gap < reach + 6);
        const strength = ability(receiver, 'hea') * .55 + touch * .45
            + (isRealistic() ? (profile.physical-receiver.rating)*.42 : 0);
        const action = heavy ? 'trap' : duel ? (touch > 3 && gap > 2.5 && Math.random() < .44 ? 'turn' : 'shield')
            : Math.abs(dy) > Math.abs(dx) && kind !== 'cutback' ? 'turn' : 'trap';
        const protection = action === 'shield' ? clamp(.035 + strength * .004,0,.09)
            : action === 'turn' ? clamp(touch * .006 - .025,-.07,.06) : 0;
        const body=duel && !heavy?bodyPosition(receiver,marker):0;
        const loss = pressure ? clamp((heavy ? .62 : .17) - protection - body*.105 + (ability(marker, 'tck') - strength) * .012
            + (reach - gap) * .012, .04, .86) : 0;
        const lost = pressure && Math.random() < loss;
        const travel=heavy?clamp(4.5+Math.random()*3-skill*.83+(wet?.6:0),3,8):1.8;
        const sign = marker && block.get(marker).y < to.y ? -1 : 1;
        const start = { r: clamp(to.r - dx / distance * 1.3, 2, 98), y: clamp(to.y - dy / distance * 2, 2, 98) };
        const finish = heavy || lost ? {
            r: clamp(start.r + (heavy ? dx / distance : .5) * travel, 2, 97),
            y: clamp(start.y + sign * travel, 2, 98)
        } : { r: to.r, y: to.y };
        if (!lost && !heavy && action !== 'trap') {
            // Отвести мяч за дальнюю ногу, пока соперник давит с другой стороны.
            finish.y = clamp(finish.y - sign * (action === 'turn' ? 3.2 : 1.6),2,98);
            if (action === 'turn' && kind !== 'cutback') finish.r = Math.min(97,finish.r + 1.2);
            if(duel){
                // Защитник может вытеснить принимающего от ворот даже без отбора.
                finish.r=clamp(finish.r+body*1.25,2,97);
                finish.y=clamp(finish.y+sign*body*.95,2,98);
            }
        }
        if(!heavy&&!lost && kind==='keep' && !duel){
            if(technique==='push'){
                finish.r=clamp(finish.r+1.1+skill,2,97);
                finish.y=clamp(finish.y+(receivingFoot==='left'?-1:1)*(side==='team1'?1:-1)*.86,2,98);
            }else if(technique==='sole'){
                finish.r=start.r+(to.r-start.r)*.35;
                finish.y=start.y+(to.y-start.y)*.35;
            }
        }
        return {action,start,finish,technique,body,receivingFoot,runner:receiver.number,marker:pressure?marker.number:null,
            sign, lofted, duel, heavy, lost, risk, pace };
    }

    loseControl(play, control) {
        play.end = { type: 'tackle', at: control.finish, defender: control.marker };
        // Неудачное касание есть на тепловой карте, завершённого паса нет.
        const key = play.chain.at(-2) + '>' + control.runner;
        const passes = this.passes[play.side];
        if (passes[key] === 1) delete passes[key];
        else if (passes[key] > 1) passes[key]--;
        this.nextPossession = otherSide(play.side);
    }

    // Координаты мяча в направлении атаки новой команды. Для трансляции
    // и быстрой игры исходная точка одинакова, даже при смене сторон.
    possessionStart(side) {
        const prev = this.lastPlay;
        if (!prev && this.fieldRead?.holder?.side===side) {
            const {holder,x,y}=this.fieldRead;
            return {n:holder.number,r:side==='team1'?x:100-x,y};
        }
        if (!prev) return null;
        const own = prev.side === side;
        const point = (n, at) => at && n != null ? { n, r:own ? at.r : 100 - at.r, y:at.y } : null;
        if (prev.distribution) return !own ? prev.distribution.to : null;
        if (prev.turnover) return !own ? point(prev.turnover.n,prev.turnover) : null;
        if (prev.loose?.side === side) return point(prev.loose.player, prev.loose);
        if (prev.press) {
            if (prev.press.won && own) return point(prev.press.first, prev.press);
            if (!prev.press.won && !own) return prev.press.outlet || point(prev.end.defender, prev.press);
            return null;
        }
        if (!own && prev.end?.type === 'tackle' && !prev.out) return point(prev.end.defender, prev.duel?.exit || prev.end.at);
        if (own && !prev.end) return point(prev.chain?.at(-1), prev.control?.finish || prev.points?.at(-1));
        return null;
    }

    // Успешный приём сохраняет владение. Для смены команды нужен
    // соперник, который действительно успевает к следующей передаче.
    continuePossession(play,retention) {
        const {side} = play, opp = otherSide(side);
        const at = play.control?.finish || play.points.at(-1);
        const keep = this.nextPossession === side;
        this.nextPossession = side;
        if (keep || !at || at.r >= 76 || Math.random()<retention) return;
        const {block} = this.blockAtContact(side,at);
        const holder = this.sides[side].onPitch.find(p=>p.number===play.chain.at(-1));
        if (!holder) return;
        let best;
        for (const p of this.sides[side].onPitch) {
            if (p===holder || p.position==='GK') continue;
            const to = {r:Math.min(83,at.r+(p.position==='FWD'?23:13)),y:p.baseY};
            const cut = passWindow(at,to,block,clamp(16+skillEdge(holder,'pas')*.24,12,22));
            if (!cut || cut.margin<.1) continue;
            const score = cut.margin + (p.position==='FWD'?1:0) - Math.abs(to.y-at.y)*.035;
            if (!best || score>best.score) best={...cut,score,receiver:p.number};
        }
        if (!best) return;
        play.turnover = {...best.at,n:best.player.number,receiver:best.receiver};
        this.recordTouches(opp,[best.player.number],{r:100-best.at.r,y:best.at.y});
        this.nextPossession=opp;
    }

    // Сохраняем адресата предыдущего эпизода даже в комбинациях,
    // которые начинаются с другого игрока. Длинный выход идёт через опору.
    connectPlay(play,prior) {
        if (!prior || !play.chain.length) return;
        const {side,chain,points} = play;
        const start = {n:chain[0],...(play.overload?.from || points[0])};
        const field = this.sides[side].onPitch;
        if (!field.some(p=>p.number===prior.n)) return;
        const distance = (a,b)=>Math.hypot((a.r-b.r)*1.05,(a.y-b.y)*.68);
        const link = [prior];
        if (distance(prior,start)>38 || (start.n===prior.n && start.r<prior.r-9)) {
            const mid = {r:(prior.r+start.r)/2,y:(prior.y+start.y)/2};
            const options=field.filter(p=>p.position!=='GK' && p.number!==prior.n && p.number!==start.n);
            const score=p=>Math.abs(p.baseY-mid.y)*.3 - skillEdge(p,'pas') - (p.position==='MID'?5:0);
            const pivot=options.sort((a,b)=>score(a)-score(b))[0];
            if (pivot) {
                const point={...mid,n:pivot.number,y:mid.y+clamp(pivot.baseY-mid.y,-6,6)};
                link.push(point);
                this.recordTouches(side,[pivot.number],point);
            }
        }
        play.link=link;
        for (let i=0;i<link.length;i++) {
            const a=link[i],b=link[i+1] || start;
            if (a.n===b.n) continue;
            const key=a.n+'>'+b.n;
            this.passes[side][key]=(this.passes[side][key]||0)+1;
        }
    }

    // Ближний игрок выходит на мяч, второй смещается внутрь за его спину.
    // Дальняя подстраховка не успевает закрыть коридор до передачи.
    coverBehind(block, first, at, excluded) {
        const target = {r:Math.min(94, at.r + 5), y:at.y + clamp((50 - at.y) * .35, -8, 8)};
        let best;
        for (const [p,q] of block) {
            if (p === first || p.number === excluded || p.position === 'GK' || p.position === 'FWD') continue;
            const distance = Math.hypot(q.r - target.r, (q.y - target.y) * .66);
            const reach = 10 + skillEdge(p,'pac') * .22 + skillEdge(p,'tck') * .16;
            if (distance > reach || (best && distance >= best.distance)) continue;
            best = {n:p.number, ...target, distance};
        }
        return best;
    }

    // Сохранять мяч у своих ворот, выманивать низкий блок или ускорять
    // розыгрыш в концовке. Контекст пересматривается при каждом касании.
    possessionPlan(side,from,pressed){
        const team=this.sides[side];
        const time=clamp((this.minute/this.maxMinute-.68)/.27,0,1);
        const margin=this.scoreMargin(side);
        const protect=time*clamp(margin,-1,1);
        const patience=clamp(.27+(team.style==='possession'?.35:team.style==='attack'?-.16:0)
            +protect*.47+(from.r<38?.16:0)+(pressed?.11:0),0,1);
        return {patience,protect};
    }

    // Два партнёра не должны одновременно открываться в одном створе.
    // Первый пасующий может продолжить рывок за спину своего опекуна.
    returnRun(side,leg,field){
        const runner=field.find(p=>p.number===leg.from.n);
        if(!runner || runner.order==='cover' || leg.switchPlay ||
            (runner.position==='DEF' && leg.from.r<36))return null;
        const {from,to}=leg;
        const length=Math.hypot(to.r-from.r,(to.y-from.y)*.66);
        if(length<6 || length>23 || Math.abs(to.r-from.r)>13)return null;
        const edge=playerInitiative(runner);
        const gain=clamp(length*.38+edge.run*1.6,4,9);
        const r=clamp(from.r+gain,4,94);
        const y=clamp(from.y+(from.y-to.y)*.17+(50-from.y)*.12,6,94);
        if(r<to.r-4 || Math.hypot(r-to.r,(y-to.y)*.66)<6)return null;
        return {n:from.n,r,y};
    }

    recheckLane(side,from,plan) {
        const {intent}=plan;
        const holder=this.sides[side].onPitch.find(p=>p.number===from.n);
        const sense=this.fieldRead?.players.get(holder)?.sense;
        if (!sense || !this.sides[side].onPitch.some(p=>p.number===intent.n)) return false;
        const {block}=this.blockAtContact(side,from);
        const distance=Math.hypot(intent.r-from.r,(intent.y-from.y)*.66);
        const cut=passWindow(from,intent,block,intent.pace,distance>25);
        if (!cut || cut.margin<.09 || passingView(sense,from,intent)+sense.focus<.86) return false;
        plan.closedBy=cut.player.number;
        return true;
    }

    // Изменяются цели рывков, но не базовые позиции в расстановке.
    crossingRuns(side,from,to,field,block,marker,cover,diagonal) {
        if(from.r<26 || to.r<43 || to.r<=from.r+2)return null;
        const live=this.fieldRead?.side===side;
        const start=p=>live && this.fieldRead.players.has(p)
            ? {r:side==='team1'?p.x:100-p.x,y:p.y}
            : {r:clamp(from.r+(p.position==='FWD'?13:5),31,79),y:p.baseY};
        const receiver=field.find(p=>p.number===to.n);
        const origin=start(receiver);
        const limit=this.format.rolling?94:Math.max(from.r,50,this.secondLast(block))-.6;
        let best;
        for(const p of field){
            if(p===receiver||p.number===from.n||p.position==='DEF')continue;
            const a=start(p);
            const d=Math.hypot(a.r-to.r,(a.y-to.y)*.66);
            if(d>22 || a.r>limit || d<2)continue;
            const swap=(origin.y-a.y)*(to.y-a.y)<=0 && Math.abs(origin.y-a.y)>5 &&
                Math.abs(origin.y-a.y)<22 && Math.abs(a.r-to.r)<14;
            const score=(swap?6:0)-d+playerInitiative(p).run*2;
            if(!best||best.score<score)best={score,p,a,swap};
        }
        if(!best)return diagonal?{type:'diagonal'}:null;
        const {p,a,swap}=best;
        const sign=(swap?origin.y: a.y)>to.y?1:-1;
        const run={n:p.number,r:Math.min(limit,a.r+(swap && to.r>a.r?1:7)),
            y:clamp(swap?origin.y:a.y+sign*10,6,94)};
        // Свободный защитник может сопроводить ложный рывок. Игроки,
        // прессингующие мяч и страхующие за ними, сохраняют свои роли.
        let follow,nearest=8;
        for(const [back,q] of block){
            if(back.position==='GK'||marker?.n===back.number||cover?.n===back.number)continue;
            const d=Math.hypot(q.r-a.r,(q.y-a.y)*.66);
            if(d>=nearest || Math.abs(q.r-to.r)>12)continue;
            nearest=d;
            const k=clamp(.38-(footballProfile(back).reading-75)*.009,.16,.52);
            follow={n:back.number,r:q.r+clamp((run.r-q.r)*k,-3,3),y:q.y+clamp((run.y-q.y)*k,-5,5)};
        }
        return {type:swap?'exchange':follow?'decoy':'diagonal',run,follow};
    }

    // Сканирование до паса: сможет ли принимающий продолжить атаку?
    // Подсказка не резервирует будущий пас. После касания всё оцениваем заново.
    // Сколько пространства останется на первое касание. До реакции опекун
    // заканчивает шаг, затем может сократить дистанцию до точки приёма.
    receivingSpace(to,block,seconds,turn){
        let room=14;
        for(const [p,q] of block){
            const dx=(q.r-to.r)*1.05,dy=(q.y-to.y)*.68;
            if(dx*dx+dy*dy>484)continue;
            const reaction=this.fieldRead?.players.get(p)?.sense?.reaction??.32;
            const lead=Math.min(seconds,reaction+.13);
            const closing=Math.min(3.8,Math.max(0,seconds+turn-reaction)*2.1);
            const gap=Math.hypot(dx+(q.vr||0)*lead,dy+(q.vy||0)*lead)-closing;
            if(gap<room)room=gap;
        }
        return Math.max(0,room);
    }

    nextLane(side,from,to,field,block,seconds){
        const read=this.fieldRead;
        if(!read||read.side!==side||to.r>82)return null;
        const goalSide=side==='team1'?1:-1;
        const lead=clamp(seconds*.24,.08,.36);
        const line=block.size>1?this.secondLast(block,lead):read.limit??96;
        let best=null;
        for(const p of field){
            if(p.number===from.n||p.number===to.n||p.position==='GK')continue;
            const info=read.players.get(p);
            if(!info)continue;
            const start=goalSide===1?p.x:100-p.x;
            const r=clamp(start+(p.vx||0)*lead*goalSide,2,97);
            if(this.beyondLine(r,to.r,line))continue;
            const y=clamp(p.y+(p.vy||0)*lead/.66,3,97);
            const dx=r-to.r,dy=(y-to.y)*.66,d2=dx*dx+dy*dy;
            if(dx< -5||d2<36||d2>625)continue;
            // Прогноз к моменту второго паса. Учитываем движение опекуна
            // поперёк линии передачи и свободное место при приёме мяча.
            const flight=Math.sqrt(d2)/17;
            let gap=5,room=7;
            for(const q of block.values()){
                const vx=q.vr||0,vy=q.vy||0;
                const u=q.r+vx*lead-to.r,v=(q.y-to.y)*.66+vy*lead;
                const ex=dx-vx*flight*.58,ey=dy-vy*flight*.58;
                const t=clamp((ex*u+ey*v)/Math.max(1,ex*ex+ey*ey),.08,1);
                const space=(u-ex*t)**2+(v-ey*t)**2;
                const near=(u-ex)**2+(v-ey)**2;
                if(near<room*room)room=Math.sqrt(near);
                if(space<gap*gap)gap=Math.sqrt(space);
                if(gap<1.6)break;
            }
            if(gap<1.6||room<2.1||info.gap<2.1&&room<3)continue;
            const score=gap+clamp((room-3)*.33,-.4,1)+clamp(dx*.16,-.6,2.1)-Math.abs(y-50)*.025;
            if(!best||score>best.score)best={n:p.number,r,y,score};
        }
        return best;
    }

    outlet(side, from, field, incoming,forward=false, plan=null, preview=false) {
        const opponent = this.sides[otherSide(side)], team = this.sides[side];
        const {line,block} = this.blockAtContact(side,from);
        const dist = (a,b) => Math.hypot(a.r - b.r, (a.y - b.y) * .66);
        const holder = field.find(p => p.number === from.n);
        const high = opponent.style === 'pressing' || opponent.line === 'high';
        const near = [...block.keys()].filter(p => p.position !== 'GK')
            .sort((a,b) => dist(block.get(a),from) - dist(block.get(b),from))[0];
        const gap = near ? dist(block.get(near),from) : Infinity;
        const pressed = gap < (high ? 15 : opponent.style === 'defense' ? 6 : 9);
        let marker, cover;
        if (pressed) {
            marker = {n:near.number, r:from.r + 1.8, y:from.y + clamp((block.get(near).y - from.y) * .3,-3,3)};
            block.set(near,marker);
            cover = this.coverBehind(block, near, marker);
            if (cover) block.set(opponent.onPitch.find(p => p.number === cover.n),cover);
        }
        const skill = skillEdge(holder,'pas') + (effRating(holder) - 75) * .4;
        const sense=this.fieldRead?.players.get(holder)?.sense || fieldSense(holder,gap);
        const crowded = [...block.values()].filter(q => dist(q,from)<19).length >= 3;
        const options = [];
        const {patience}=this.possessionPlan(side,from,pressed);
        const brain=playerInitiative(holder);
        for (const p of field) {
            if (p === holder) continue;
            const deep = p.position === 'DEF', wide = Math.abs(p.baseY - 50) > 18;
            const base = side === 'team1' ? p.baseX : 100 - p.baseX;
            const depth = base + clamp((from.r - 28) * .68, -6, 27);
            const advance = deep ? (wide ? 8 : 2) : p.position === 'MID' ? 12 : 20;
            const r = clamp(depth, Math.max(9, from.r - 18), Math.min(78, Math.max(line - 1,from.r), from.r + advance + 7));
            const width = 50 + (p.baseY - 50) * (wide ? 1.17 : .95);
            // Живое открывание добавляется к позиционным вариантам, если игрок успел освободиться.
            const runner=this.fieldRead?.side===side && this.fieldRead.players.get(p);
            if(runner && this.fieldRead.holder===holder && this.beyondLine(side==='team1'?p.x:100-p.x,from.r,line))continue;
            const offer=runner?.offer;
            const optionsY=offer?.lane>2&&offer.room>3?[-1,1,0]:[-1,1];
            // При прессинге нужен и пас в ноги или на ближайший шаг.
            const current=runner&&{r:side==='team1'?p.x:100-p.x,y:p.y};
            if(current && dist(current,from)<35)optionsY.push(2);
            const launch=current||{r:Math.min(line-2,depth),y:p.baseY};
            if(!deep && launch.r>=35 && launch.r<79 && Math.abs(launch.y-50)>8 &&
                !this.beyondLine(launch.r,from.r,line))optionsY.push(4);
            const traits=playerInitiative(p);
            const bounce=plan?.runner?.n===p.number && plan.runner;
            if(bounce && (this.format.rolling||bounce.r<=Math.max(50,line-1,from.r)))optionsY.push(3);
            for (const offset of optionsY) {
                const depthTarget=offset?r+(offset<0?-3:1):side==='team1'?offer.x:100-offer.x;
                const to={n:p.number,r:clamp(depthTarget,6,Math.max(49,line-1,from.r)),
                    y:offset?clamp(width+offset*8,5,95):offer.y};
                if(offset===4){
                    // Пас в свободный полуфланг после старта из широкой позиции.
                    const step=clamp(dist(from,launch)*.28+1,3,7);
                    to.r=launch.r+step;
                    to.y=launch.y+Math.sign(50-launch.y)*step*1.1;
                }else if(offset===3){
                    to.r=bounce.r;to.y=bounce.y;
                }else if(offset===2){
                    const lead=clamp(dist(current,from)*.014,.09,.26);
                    to.r=clamp(current.r+(p.vx||0)*lead*(side==='team1'?1:-1),5,96);
                    to.y=clamp(current.y+(p.vy||0)*lead/.66,4,96);
                    if(this.beyondLine(current.r,from.r,line))continue;
                }
                const distance = dist(from,to);
                const change = Math.abs(to.y - from.y) > 44 && (from.y - 50) * (to.y - 50) < 0;
                if (distance < 7 || distance > (change && crowded ? 54 : pressed ? 42 : 38)) continue;
                if (p.position === 'FWD' && to.r < 39) continue;
                let space = 14;
                for (const q of block.values()) space = Math.min(space,dist(q,to));
                const progress = to.r - from.r;
                // Длинная диагональ оправдана при перегрузе фланга. Сразу
                // переводить обратно или под опеку обычно слишком рискованно.
                const diagonal = !change ? 0 : incoming && Math.abs(incoming.y-from.y)>44 ? -9
                    : crowded && pressed && space>7 ? clamp((space-7)*.55+skill*.14,0,4) : -4;
                const direct = team.style === 'counter' || team.style === 'attack';
                const run=runner?.offer ? Math.hypot((side==='team1'?runner.offer.x:100-runner.offer.x)-to.r,(runner.offer.y-to.y)*.66) : 0;
                const pace=clamp(6.7+skillEdge(p,'pac')*.12-(100-(p.fitness??100))*.02,4,9);
                const late=current?Math.max(0,dist(current,to)/pace - distance/clamp(10+distance*.25+skill*.09,10,25)):0;
                const availability=runner ? Math.min(9,runner.gap)*.38 - Math.max(0,run-distance*.44)*.42
                    -late*(pressed?6:3.5) + (pressed&&offset===2?1.8:0) : 0;
                const view=passingView(sense,from,to);
                const wall=offset===3 && space>=3 && !plan?.returned;
                const third=plan?.trail?.length>=2 && !plan.trail.includes(p.number) && progress>2;
                const repeat=plan?.trail?.includes(p.number);
                const pattern=wall?'wall':change?'switch':third?'third':progress< -4 && (pressed || patience>.55)?'reset':null;
                const purpose=(wall?6+traits.run:third?2.8+brain.create:repeat?-2.8:0)
                    + patience*(clamp(space-5,-3,4)*.64-Math.max(0,distance-18)*.23)
                    + (space>2.8?(to.r>68?traits.finish+traits.run:traits.create+traits.carry)*.95:0)
                    + (progress>6 && space>4?brain.create*1.55:0);
                const score = purpose + availability + (offset===4&&space>3?2+traits.run:0) + (offset===0?1.4*sense.focus:0) + space * (pressed ? .85 : .55) + clamp(progress,-12,20) * (forward ? .8 : direct ? .46 : .31)
                    - (1-view)*(5+5*sense.pressure) - sense.pressure*Math.max(0,distance-18)*.13
                    - Math.abs(distance - (team.style === 'possession' ? 13 : 19)) * .24
                    - Math.max(0,distance - 22) * (direct ? .12 : .27)
                    + diagonal + (p.number === incoming?.n && !wall ? -4 : 0)
                    + skillEdge(p,'pas') * .15 - Math.abs(depth - r) * .3;
                const facing=runner?.sense;
                const turn=Number.isFinite(facing?.lookX)&&Number.isFinite(facing.lookY)?clamp(.17*(1+((to.r-from.r)*facing.lookX+(to.y-from.y)*.66*facing.lookY)/distance),0,.34):0;
                options.push({to,distance,space,change,score,view,turn,pattern,diagonal:offset===4});
            }
        }
        // Сравниваем коридоры лучших вариантов с учётом времени на перехват.
        options.sort((a,b) => b.score - a.score);
        const closed=plan?.closedBy!=null;
        const shortlist = closed ? options.filter(o=>o.to.n!==plan.intent.n) : options.slice(0,5);
        for (const option of shortlist) {
            const pace = clamp(10 + option.distance * .25 + skill * .09, 10, 25);
            option.pace=pace;
            const room=this.receivingSpace(option.to,block,option.distance/pace,option.turn);
            const reads=clamp(sense.focus+.12,.38,1);
            option.score-=reads*(clamp(3.2-room,0,3.2)*2.25+option.turn*3);
            // У лицевой ищем прострел в свободный центр за первой волной
            // защитников. На прямом выходе к воротам бережём преимущество.
            const central=Math.abs(option.to.y-50)<17;
            const cutback=from.r>86&&Math.abs(from.y-50)>15&&central&&option.to.r>78&&option.to.r<from.r;
            if(cutback&&room>2.1)option.score+=6.5*reads;
            if(from.r>76&&gap>4&&option.to.r<from.r-8&&!cutback)option.score-=4.5;
            option.space=Math.min(option.space,room+.6);
            option.cut = passWindow(from,option.to,block,pace,option.distance > 25);
            if (option.cut) option.score -= 5 + option.cut.margin * 1.4 + patience*4 + Math.max(0,brain.create);
            else {
                if (!closed && plan?.intent?.n===option.to.n)option.score+=4;
                if(this.fieldRead && option.to.r<=82){
                    option.next=this.nextLane(side,from,option.to,field,block,option.distance/pace);
                    const trapped=option.space<5 || Math.abs(option.to.y-50)>38;
                    const foresight=option.next?clamp(option.next.score*.53,0,3.2):trapped?-3.2:-.5;
                    option.score+=foresight*clamp(sense.focus+.18,.42,1.15);
                }
            }
        }
        shortlist.sort((a,b)=>b.score-a.score);
        if (preview) {
            const open=shortlist.find(o=>!o.cut && o.space>3);
            return open && {...open.to,pace:open.pace};
        }
        if (closed) {
            const safe=shortlist.filter(o=>!o.cut && o.space>2.5 && o.view>.35);
            if (!safe.length) return {from,carry:true};
            shortlist.splice(0,shortlist.length,...safe.slice(0,4));
        }
        if (!shortlist.length) return this.fieldRead?{from,carry:true}:null;
        // Перед первым касанием смотрим за ближнего защитника. Если партнёр
        // ещё закрыт, продвигаем мяч до следующей линии, затем снова читаем поле.
        if(!closed && this.fieldRead?.side===side && gap>4.2 && from.r>13 && from.r<79 &&
            !shortlist.some(o=>!o.cut && o.space>3.5 && (o.to.r>78||o.pattern==='wall'))){
            const route=this.escapeRoute(from,block,holder);
            const forwardPass=shortlist.some(o=>!o.cut&&o.to.r>from.r+7&&o.space>3.2);
            const turning=plan?.incoming&&plan.incoming.r>from.r+3;
            const drive=clamp(.19+brain.carry*.25+(gap>8?.22:0)+(forwardPass?-.31:.28)-
                patience*.16-(turning?.13:0)-(holder.position==='DEF'?.1:0),.02,.92);
            if(route.to.r>=from.r+2.6&&route.space>3.4&&route.lane>2.6&&
                ((!forwardPass&&gap>8&&!turning)||Math.random()<drive)){
                route.clear=route.space>=5&&route.lane>3.8;
                return {from,carry:true,route};
            }
        }
        // Нет безопасного продолжения, но впереди достаточно места для ведения.
        if (!closed && this.fieldRead?.side===side && gap>5 && from.r<76 &&
            shortlist.every(o=>o.cut || o.to.r<from.r-4 || o.space<1.6))return {from,carry:true};
        const choice = weightedPick(shortlist, opt => Math.exp(opt.score / clamp(3.3 - skill * .09+1.6*sense.fatigue,1.5,6)));
        const error=clamp((1-choice.view)*.08+sense.fatigue*.035+sense.pressure*(1-sense.focus)*.055,0,.13);
        const risk = choice.cut ? clamp(.15 + choice.cut.margin * .06 + (pressed ? .1 : 0) - skill * .009,.04,.62) : 0;
        // Прессинг вплотную: ближний может накрыть пас в момент удара,
        // даже если за его спиной коридор был свободен.
        const release = closed ? {action:gap<4?'shield':choice.to.r<from.r?'turn':'bodyFeint',
            sign:choice.to.y>=from.y?1:-1} :
            incoming && planRelease(holder,incoming,from,choice.to,pressed,['rain','storm'].includes(this.weather));
        if (release?.action === 'shield' && marker) release.sign = marker.y <= from.y ? 1 : -1;
        const quick = release?.action === 'quick';
        const smother = pressed ? clamp(.12 - gap * .009 + (skillEdge(near,'tck') - skill) * .006,.01,.26) : 0;
        const interceptRisk = risk + error + (quick ? release.risk - .055 : 0);
        const interception = Math.random() < smother * (quick ? .42 : release?.action === 'shield' ? .74 : 1)
            ? {player:near,at:marker}
            : choice.cut && Math.random() < interceptRisk ? choice.cut : null;
        const support = shortlist.find(opt => opt.to.n !== choice.to.n && dist(opt.to,choice.to) > 9)?.to;
        const runs=interception?null:this.crossingRuns(side,from,choice.to,field,block,marker,cover,choice.diagonal);
        return {from,release,to:choice.to,space:choice.space,switchPlay:choice.change,marker,cover,runs,
            support:runs?.run||choice.next||support,nextLane:choice.next,
            pattern:choice.pattern,
            cancelled:closed ? {receiver:plan.intent.n,by:plan.closedBy} : null,
            error,view:choice.view,reaction:sense.reaction,
            interception:interception && {n:interception.player.number,...interception.at}};
    }

    // Контролируемый первый шаг в свободный коридор. Выход партнёра
    // за спину обороны и уже начатая стенка важнее нового ведения.
    advanceInSpace(side,from,holder){
        const {players,limit}=this.fieldRead;
        const {block}=this.blockAtContact(side,from);
        for(const mate of this.sides[side].onPitch){
            if(mate===holder||mate.position==='GK')continue;
            const q=players.get(mate);
            if(!q||q.gap<3.6||q.d>27)continue;
            const r=side==='team1'?mate.x:100-mate.x;
            if(r>limit||r<from.r+8)continue;
            if((r>=74||r>from.r+14)&&!passWindow(from,{r,y:mate.y},block,18))return null;
        }
        const route=this.escapeRoute(from,block,holder,true);
        if(!route||route.to.r<from.r+4||route.lane<3.6||route.space<4.2)return null;
        return route;
    }

    escapeRoute(from,block,holder,open=false){
        const skill=playerTraits(holder).dribble;
        const stride=clamp((open?6.7:4.5)+(skill-70)*.055-(100-(holder.fitness??100))*.018,3,open?8:6);
        let best;
        for(const [dx,dy] of [[1,0],[.78,1],[.78,-1],[.1,1.4],[.1,-1.4],[-.44,1],[-.44,-1]]){
            const to={r:clamp(from.r+dx*stride,2,96),y:clamp(from.y+dy*stride,3,97)};
            const x=to.r-from.r,y=(to.y-from.y)*.66,len2=x*x+y*y;
            if(len2<2)continue;
            let space=9,lane=6;
            for(const q of block.values()){
                const u=q.r-from.r,v=(q.y-from.y)*.66;
                const t=clamp((x*u+y*v)/len2,.2,1);
                const lead=open?Math.min(.94,stride/7):Math.min(.48,stride/7);
                const vx=(q.vr||0)*lead,vy=(q.vy||0)*lead;
                lane=Math.min(lane,Math.hypot(u+(vx-x)*t,v+(vy-y)*t));
                space=Math.min(space,Math.hypot(u+vx-x,v+vy-y));
            }
            const value=1.6*lane+space+x*.72-Math.max(0,Math.abs(to.y-50)-39)*.58;
            if(!best||value>best.value)best={from,to,space,lane,sign:y>=0?1:-1,value};
        }
        return best;
    }

    positionalPlay(side,continuation=null,forward=false) {
        const team = this.sides[side], field = team.onPitch.filter(p => p.position !== 'GK');
        const prior = this.possessionStart(side);
        const start = field.find(p => p.number === prior?.n) || this.buildChain(side,1)[0];
        if (!start) return false;
        const points = [start.number === prior?.n ? prior : {n:start.number, y:start.baseY,
            r:clamp((side === 'team1' ? start.baseX : 100 - start.baseX) + 7,15,62)}];
        const legs = [];
        const patience=this.possessionPlan(side,points[0],false).patience;
        const combine=!continuation && (forward || Math.random()<.30+patience*.75);
        // В быстром расчёте нет промежуточного кадра. Всё равно заново
        // проверяем коридоры перед каждым пасом в серии.
        const count=combine && !this.fieldRead ? (Math.random()<.22+patience*.4?3:2) : 1;
        let plan=continuation;
        for (let i=0; i<count; i++) {
            const leg=this.outlet(side,points.at(-1),field,points.at(-2)||plan?.incoming,forward,plan);
            if (!leg) break;
            if (leg.carry) {
                // Нет свободной линии. Укрыть мяч и уйти в сторону от опеки.
                const from=leg.from, {block}=this.blockAtContact(side,from);
                const escape=leg.route||this.escapeRoute(from,block,start);
                escape.drive=!!leg.route;
                const play=this.startPlay(side,'keep',[start],escape.to);
                play.escape=escape;
                this.nextPossession=side;
                return true;
            }
            legs.push(leg);
            if (leg.interception) break;
            points.push(leg.to);
            if(i+1<count)plan={runner:this.returnRun(side,leg,field),trail:points.map(t=>t.n),
                returned:plan?.returned || leg.pattern==='wall'};
        }
        if (!legs.length) return false;
        const players = points.map(t => field.find(p => p.number === t.n));
        const last = legs.at(-1);
        const play = this.startPlay(side,'keep',players,null,null,points);
        play.build = legs;
        if (last.interception) {
            const at = last.interception;
            play.end = {type:'tackle', defender:at.n, intercepted:true, at};
            this.nextPossession = otherSide(side);
        } else {
            this.controlLastPass(play,players);
        }
        for (const leg of legs) {
            if (!leg.marker) continue;
            this.stats.pressTests[side]++;
            if (leg.interception || (leg === last && play.control?.lost)) continue;
            this.stats.pressExits[side]++;
            leg.escaped = true;
        }
        if (!play.end) {
            play.progression = last.to.r - points[0].r;
            const depth=(continuation?.depth||0)+1;
            const extend=continuation && depth<4 && last.to.r<72 && !play.control?.heavy &&
                !last.cancelled && Math.random()<(.32+.45*patience)*(depth===3?.62:1);
            if (this.fieldRead && (combine||extend)) {
                // Только намерение. Ни касаний, ни передач до реального приёма.
                const trail=[...(continuation?.trail||[last.from.n]),last.to.n];
                const next={side,forward,depth,trail,incoming:last.from,
                    runner:this.returnRun(side,last,field),returned:continuation?.returned||last.pattern==='wall'};
                next.intent=this.outlet(side,last.to,field,last.from,forward,next,true);
                if(combine || next.intent)this.pendingTouch=next;
            }
            if (legs.some(l => l.escaped) || play.progression > 14) this.nextPossession = side;
        }
        return true;
    }

    controlLastPass(play,players) {
        const points = play.points;
        const control = this.receivePass(play.side, players.at(-2), players.at(-1), points.at(-2), points.at(-1),'keep',null,play.build?.at(-1));
        if (!control) return;
        play.control = control;
        if (control.lost) this.loseControl(play,control);
        else if (control.heavy || control.duel) this.nextPossession = play.side;
    }

    // Цепочка передач: от защиты через полузащиту вперёд
    buildChain(side, n) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
        const stages = [{ DEF: 3, MID: 2, FWD: 0.3 }, { DEF: 0.8, MID: 3, FWD: 1 }, { DEF: 0.3, MID: 2, FWD: 2.5 }];
        const chain = [];
        const prior = this.possessionStart(side);
        const holder = prior && field.find(p => p.number === prior.n);
        if (holder) chain.push(holder);
        for (let i = chain.length; i < n; i++) {
            const w = stages[Math.min(i, stages.length - 1)];
            const last = chain[chain.length - 1];
            // Считаем по позициям в схеме, чтобы результат не зависел от
            // частоты кадров и от того, смотрят ли матч в прямом эфире.
            const range = last ? clamp(25 + (effRating(last) - 75) * .22 + skillEdge(last, 'pas') * .6, 18, 38) : 0;
            const p = weightedPick(field.filter(x => x !== last), x => {
                let weight = (w[x.position] || .1)
                    * clamp(1 + (effRating(x) - 75) * .012 + skillEdge(x, 'pas') * .035, .5, 1.65);
                if (last) {
                    const d = Math.hypot(x.baseX - last.baseX, (x.baseY - last.baseY) * .66);
                    weight *= clamp(1 - (d - range) * .024, .24, 1.16);
                    if (x === chain.at(-2)) weight *= .65;
                }
                return weight;
            });
            if (p) chain.push(p);
        }
        return chain;
    }

    // Координаты в направлении атаки соперника. Один блок используется
    // при выборе коридора, оценке перехвата и движении игроков в трансляции.
    defensiveBlock(side, ballR, ballY, counter = false) {
        const s = this.sides[side];
        const deep = s.line === 'low' || s.style === 'defense';
        const height = s.line === 'high' ? 70 : s.line === 'low' ? 83 : 77;
        const line = clamp(height + clamp((ballR - 60) * 0.32, -12, 9) - (counter ? 3 : 0), 52, 92);
        const block = new Map();
        for (const p of s.onPitch) {
            const back = p.position === 'DEF', mid = p.position === 'MID';
            const width = (deep ? 0.7 : 0.84) + (counter ? 0.12 : 0);
            const bx = side === 'team1' ? p.baseX : 100 - p.baseX;
            const y = clamp(50 + (p.baseY - 50) * width + (ballY - 50) * (back ? 0.26 : 0.4), 5, 95);
            const gap = deep ? 9 : 12;
            const offset = back ? (bx - 18) * 0.38 : mid ? gap + (bx - 38) * 0.4 : gap * 2;
            const r = p.position === 'GK' ? (s.line === 'high' ? 91 : 96) : line - offset;
            block.set(p, { r, y: p.position === 'GK' ? 50 + (ballY - 50) * 0.22 : y });
        }
        return { line, block };
    }

    // Снимок в момент паса. Линию офсайда определяет предпоследний
    // соперник, включая вратаря. Учитываем отставшего защитника и положение мяча.
    // Координаты отсчитываются от своих ворот. Защитить линию может
    // любой соперник, в том числе полевой игрок за спиной вратаря.
    secondLast(block,seconds=0) {
        let first=0,second=0;
        for(const q of block.values()){
            const r=q.r+(q.vr||0)*seconds;
            if(r>=first){second=first;first=r;}
            else if(r>second)second=r;
        }
        return second;
    }

    beyondLine(r,ball,line) {
        return !this.format.rolling && r>Math.max(50,ball,line)+1e-7;
    }

    readRun(side, passer, runner, ball, target, counter) {
        const read=this.fieldRead;
        const relative=x=>side==='team1'?x:100-x;
        // Прогноз для будущих передач не подменяет снимок при живом пасе.
        if(read?.side===side && read.holder===passer && read.players.has(runner) &&
            Math.hypot(relative(read.x)-ball.r,(read.y-ball.y)*.66)<2){
            const backs=this.sides[otherSide(side)].onPitch.map(p=>({n:p.number,r:relative(p.x),y:p.y}));
            const line=this.secondLast(backs),r=relative(runner.x);
            const kick={r:relative(read.x),y:read.y};
            return {ball:kick,line,before:line,r,y:runner.y,backs,live:true,
                offside:this.beyondLine(r,kick.r,line),trap:false,caught:false};
        }
        const opp = otherSide(side), s = this.sides[opp];
        const { block } = this.defensiveBlock(opp, ball.r, ball.y, counter);
        const backs = s.onPitch.filter(p => p.position === 'DEF');
        const ability = p => (effRating(p) - 75) * 0.4 + skillEdge(p, 'tck');
        const leader = backs.reduce((a, b) => ability(a) > ability(b) ? a : b,backs[0]||s.onPitch[0]);
        const readiness = (s.line === 'high' ? 0.62 : 0.23) + ability(leader) * 0.015;
        const trap = !this.format.rolling && !counter && backs.length >= 3 && s.line !== 'low'
            && Math.random() < clamp(readiness, 0.08, 0.85);
        const lastTwo = () => this.secondLast(block);
        const before = lastTwo();
        if (trap) {
            for (const p of backs) {
                const sync = clamp(0.86 + ability(p) * 0.012 - (100 - p.fitness) * 0.003, 0.45, 0.98);
                if (Math.random() < sync) block.get(p).r -= 2.5;
            }
        }
        const line = lastTwo();
        const timing = clamp((effRating(runner) + effRating(passer) - 150) * 0.013
            + skillEdge(passer, 'pas') * 0.06, -0.75, 0.75);
        const r = Math.min(target.r - 0.5, before + 1.05 - Math.random() * 7 - timing);
        const offside = this.beyondLine(r,ball.r,line);
        const caught = trap && offside && r <= before;
        return { ball: { r: ball.r, y: ball.y }, line, before, r, y: target.y, offside, trap, caught,
            backs: s.onPitch.filter(p=>p.position==='DEF'||block.get(p).r>=line).map(p => ({ n: p.number, ...block.get(p) })) };
    }

    flagRun(side, runner, run) {
        const opp = otherSide(side);
        this.play.run = run;
        this.play.end = { type: 'offside', player: runner.number, at: { r: run.r, y: run.y } };
        this.stats.offsides[side]++;
        if (run.caught) this.stats.traps[opp]++;
        const text = run.caught ? `«${this.sides[opp].team.name}» поднимает линию — ${runner.name} в офсайде`
            : `${runner.name} слишком рано открылся за спину — офсайд`;
        this.log('offside', side, text, { player: runner, trap: run.caught });
        this.nextPossession = opp;
        this.pendingRestart = {type:'freekick',side:opp,indirect:true,location:{r:100-run.r,y:run.y}};
    }

    // Только живой мяч после отбора. Ближайшие к потере закрывают
    // первый пас. При выходе из-под давления перед соперником много места.
    counterpress(play) {
        const { side, end } = play;
        const opp = otherSide(side), s = this.sides[side];
        const holder = this.sides[opp].onPitch.find(p => p.number === end.defender);
        const at = play.duel?.exit || end.at;
        if (!holder || !isRealistic() || at.r < 45 || s.style === 'defense') return;
        const nearby = [];
        for (const p of s.onPitch) {
            if (p.position === 'GK' || p.fitness < 35) continue;
            if (play.duel?.stumble && play.duel.runner === p.number) continue;
            const i = play.chain.lastIndexOf(p.number);
            const q = play.move?.route.findLast(t => t.n === p.number)
                || (i >= 0 ? play.points[i] : null)
                || (p.number === play.move?.runner ? { r: play.move.line, y: play.move.lane } : null)
                || (p.number === play.move?.support?.n ? play.move.support : null);
            const r = q?.r ?? (p.position === 'DEF' ? 42 : p.position === 'MID' ? 60 : 75);
            const d = Math.hypot(r - at.r, ((q?.y ?? p.baseY) - at.y) * 0.66);
            if (d < 18) nearby.push({ p, d });
        }
        if (!nearby.length) return;
        nearby.sort((a, b) => a.d - b.d);
        const [{ p: first, d }, help] = nearby;
        const rate = { pressing: 0.88, attack: 0.56, possession: 0.48, balance: 0.3, counter: 0.14 }[s.style];
        const intensity = rate + (s.line === 'high' ? 0.1 : s.line === 'low' ? -0.12 : 0);
        if (Math.random() >= intensity * first.fitness / 100) return;
        const edge = (play.duel?.action === 'tackle' ? .09 : 0) + (effRating(first) - effRating(holder)) * 0.007
            + (skillEdge(first, 'tck') - skillEdge(holder, 'pas')) * 0.014;
        const won = Math.random() < clamp(0.33 + edge + (help ? 0.14 : 0) - d * 0.013, 0.1, 0.78);
        for (const p of [first, help?.p]) if (p) p.fitness = Math.max(20, p.fitness - 0.65);
        play.press = { first: first.number, cover: help?.p.number, won,
            r: at.r - (won ? 3 : 8), y: clamp(at.y + (at.y < 50 ? 4 : -4), 4, 96) };
        this.stats.counterpresses[side]++;
        if (won) this.stats.recoveries[side]++;
        else {
            // Отбор уже состоялся. Если партнёр открыт, команда уходит
            // от повторного давления передачей, иначе мяч остаётся у игрока.
            const from = {n:holder.number,r:100 - play.press.r,y:play.press.y};
            const field = this.sides[opp].onPitch.filter(p => p.position !== 'GK');
            const exit = this.outlet(opp,from,field);
            if (exit && !exit.interception && exit.space > 5) {
                play.press.outlet = exit.to;
                this.recordTouches(opp,[holder.number,exit.to.n],exit.to,[from,exit.to]);
            }
        }
        this.nextPossession = won ? side : opp;
        this.log('counterpress', won ? side : opp, won ? `${first.name} сразу возвращает мяч после потери`
            : `${holder.name} уходит из-под контрпрессинга «${s.team.name}»`, { won });
    }

    // Координаты розыгрыша — от своих ворот к чужим для обеих команд.
    // Это оценка свободных коридоров по схеме, без зависимости от частоты кадров.
    planAttack(side, runner, at, counter) {
        const attack = this.sides[side], defense = this.sides[otherSide(side)];
        const field = attack.onPitch.filter(p => p !== runner && p.position !== 'GK');
        const markers = defense.onPitch.filter(p => p.position !== 'GK');
        if (!field.length || !markers.length) return null;
        const { line, block } = this.defensiveBlock(otherSide(side), 60, at.y, counter);
        const distance = (p, r, y) => Math.hypot(block.get(p).r - r, (block.get(p).y - y) * 0.66);
        const room = (r, y) => Math.min(...markers.map(p => distance(p, r, y)));
        const edge = (p, key) => (effRating(p) - 75) * 0.35 + skillEdge(p, key);
        const speed = edge(runner, 'pac');
        const role = this.roleOf(runner);
        const deep = at.r >= 83;
        const lanes = [at.y - 7, at.y, at.y + 7].map(y => clamp(y, 31, 69));
        // Открывание на свободном плече с учётом позиции и скорости рывка.
        const lane = weightedPick(lanes, y => {
            const space = room(line, y);
            const balance = Math.abs(runner.baseY - y) / 30 + Math.abs(y - at.y) / 10;
            return (1 + space) * (1 + Math.min(space, 9) * (counter ? .085 : .045))
                / (1 + balance * clamp(1 - speed * .025, .7, 1.25));
        });
        const wide = field.filter(p => Math.abs(p.baseY - 50) >= 18);
        const pattern = attack.pattern;
        // Сильный вингер чаще идёт один в один, при двойной опеке
        // ищет стенку. Скоростной нападающий предпочитает разрезающий пас.
        const profile=playerInitiative(runner);
        const doubled=markers.filter(p=>distance(p,line,lane)<7).length>1;
        const dribble=tendency(runner,'dribble')*(1+profile.carry*.44)*(doubled?.54:1);
        const creators = field.filter(p => p.position !== 'DEF');
        const passing = creators.length ? creators.reduce((n, p) => n + tendency(p, 'through'), 0) / creators.length : 1;
        const weights = {
            dribble: dribble * (runner.order==='take'?1.65:runner.order==='create'?.7:1) * (pattern.dribble || 1) * (role === 'inverted' ? 1.65 : 1) * clamp(1 + speed * 0.055, 0.6, 1.65),
            'one-on-one': deep && runner.position !== 'DEF' ? (counter ? 2 : 0.55)
                * (defense.line === 'high' ? 1.55 : defense.line === 'low' ? 0.45 : 1)
                * clamp(1 + speed * 0.065, 0.5, 1.8) : 0,
            cutback: deep && wide.length ? (pattern.wings || 1) * (attack.style === 'attack' ? 1.5 : 1.1) : 0,
            'one-two': (pattern.wall||1)*(attack.style==='possession'?1.7:.95)*(doubled?1.5:1)*(1+profile.create*.19),
            through:deep?1.5*(pattern.through||1)*passing*(1+profile.run*.31):0,
            open: 1.4
        };
        const type = weightedPick(Object.keys(weights).filter(k => weights[k] > 0), k => weights[k]);
        if (type === 'open') return null;
        const cut = type === 'cutback', solo = type === 'dribble', duel = type === 'one-on-one';
        const target = { r: at.r, y: Math.round((lane * 0.45 + at.y * 0.55) * 10) / 10 };
        if (duel) target.r = clamp(at.r, 86, 91);
        if (cut) target.r = clamp(at.r, 84, 92);
        const passer = solo ? null : weightedPick(cut ? wide : field, p => {
            const free = room(line, p.baseY);
            const option = cut ? this.overlapWeight(p) : type === 'through' || duel ? tendency(p, 'through') : 1;
            const vision=type==='through'||duel?1+playerInitiative(p).create*.37:1;
            return this.creatorWeight(p) * option * vision * (cut ? 1 + free * 0.1 : 1 / (1 + Math.abs(lane - p.baseY) / 28));
        });
        const flank = (solo ? runner : passer).baseY < 50 ? -1 : 1;
        const overlap = cut && passer.position === 'DEF' && isRealistic();
        const cutInside = solo && isRealistic() && Math.abs(runner.baseY - 50) >= 18
            && [insideFoot(side, runner.baseY), 'both'].includes(playerTraits(runner).foot);
        if (cutInside) target.y = 50 + flank * Math.min(12, Math.abs(target.y - 50) * 0.7);
        const gate = cut ? 50 + flank * 30 : lane;
        const mark = markers.slice().sort((a, b) => distance(a, line, gate) - distance(b, line, gate))[0];
        const route = [];
        const touch = (p, r, y) => route.push({ n: p.number, r, y, carry: route.at(-1)?.n === p.number });
        const origin = Math.min(line - 12, target.r - 18);
        const live=this.fieldRead;
        const ballR=live&&(side==='team1'?live.x:100-live.x);
        const now=!solo && !cut && type!=='one-two' && live?.holder===passer && live.side===side &&
            ballR>44 && ballR<target.r-4 && Math.abs(live.y-lane)<32;
        if (solo) {
            touch(runner, origin, cutInside ? 50 + flank * 28 : clamp(lane + flank * 9, 12, 88));
            touch(runner, target.r - 6, cutInside ? target.y + flank * 6 : lane - flank * 4);
        } else if (type === 'one-two') {
            touch(runner, origin, lane);
            touch(passer, origin + 7, clamp(lane + flank * 14, 12, 88));
        } else if(now){
            touch(passer,ballR,live.y);
        } else {
            const partners = field.filter(p => p !== passer);
            const near = overlap ? partners.filter(p => p.position !== 'DEF' && (p.baseY - 50) * flank > 0) : [];
            const pivot = weightedPick(near.length ? near : partners, p =>
                this.creatorWeight(p) * (p.position === 'MID' ? 2 : 1));
            if (pivot) touch(pivot, overlap ? 62 : origin - 9, overlap ? 50 + flank * 22 : Math.round(50 + (pivot.baseY - 50) * 0.6));
            if (overlap) passer.fitness = Math.max(20, passer.fitness - 0.38);
            if (cut) {
                touch(passer, 73, 50 + flank * 35);
                touch(passer, 94, 50 + flank * 30);
            } else {
                touch(passer, origin, clamp(lane + flank * 13, 14, 86));
            }
        }
        // При простреле и пасе вразрез опекун может пойти за первым
        // открыванием. Пасующий сравнивает два варианта в момент передачи.
        const candidates = field.filter(p => p !== passer && p.position !== 'DEF'
            && !route.some(t => t.n === p.number));
        const otherLane = 50 - flank * 12;
        const fit = p => Math.abs(p.baseY - otherLane) - edge(p, 'pac') * 1.5;
        const alternative = candidates.sort((a, b) => fit(a) - fit(b))[0];
        let support = alternative ? { n: alternative.number, r: target.r - 3, y: otherLane } : null;
        let receiver = runner, pressure = mark, shadow = null;
        let gap = room(line, gate), runLane = lane;
        const passOrigin = route.at(-1);
        const readLane = point => {
            const d = Math.hypot((point.r - passOrigin.r) * 1.05, (point.y - passOrigin.y) * .68);
            return passWindow(passOrigin, point, block, clamp(10 + d * .25 + (cut ? 5 : 0) + edge(passer, 'pas') * .09, 10, 25),
                d > 26 && !cut && type !== 'one-two');
        };
        if (alternative && (cut || type === 'through') && Math.abs(otherLane - target.y) >= 8) {
            const nearest = (list, y) => list.reduce((best, p) =>
                !best || distance(p, line, y) < distance(best, line, y) ? p : best, null);
            const guard = nearest(markers, lane);
            const coverPlayer = nearest(markers.filter(p => p !== guard), otherLane);
            const openSpace = coverPlayer ? distance(coverPlayer, line, otherLane) : 14;
            const urgency = defense.style === 'pressing' ? 0.1 : 0;
            const follows = distance(guard, line, lane) < 8 &&
                Math.random() < clamp(0.55 + urgency + edge(guard, 'tck') * 0.02, 0.3, 0.9);
            const laneGain = (readLane(target)?.margin || 0) - (readLane({r:target.r,y:50 - flank * 8})?.margin || 0);
            if (follows) {
                shadow = guard.number;
                const focus = attack.attackFocus.finisher;
                const quality = p => edge(p, 'sho') + edge(p, 'pac') * 0.4 + (p.number === focus ? 8 : 0);
                const advantage = Math.min(12, openSpace) - distance(guard, line, lane)
                    + (quality(alternative) - quality(runner)) * 0.55 + laneGain * 2.2;
                const vision = clamp(0.48 + edge(passer, 'pas') * 0.035, 0.18, 0.9);
                if (advantage > 1 && Math.random() < vision) {
                    support = { n: runner.number, ...target };
                    receiver = alternative;
                    pressure = coverPlayer || guard;
                    gap = openSpace;
                    runLane = otherLane;
                    target.y = 50 - flank * 8;
                } else pressure = guard;
            }
        }
        const run = !solo && !cut && (now || target.r > line) && isRealistic()
            ? this.readRun(side, passer, receiver, route.at(-1), target, counter) : null;
        if (run?.offside) {
            // До адресата мяч не дошёл. В сети передач остаются только завершённые пасы.
            this.startPlay(side, counter ? 'counter' : 'attack', route.map(t => field.find(p => p.number === t.n) || runner), run.ball);
            this.flagRun(side, receiver, run);
            return { lost: true };
        }
        // Защитник может прочитать передачу или отобрать мяч ещё до удара.
        const execution = solo ? speed + (dribble - 1) * 3 + (isRealistic() ? (footballProfile(runner).dribbling-76)*.25 : 0) : edge(passer, 'pas') * 0.7 + edge(receiver, 'pac') * 0.3;
        const destination = duel ? { r:Math.min(Math.max(line+2,passOrigin.r+2),target.r-1), y:lane } : target;
        const interceptor = solo ? null : readLane(destination);
        // Страхующий может закрыть пространство за вышедшим из линии
        // партнёром. При контратаке у него меньше времени на смещение.
        const cover = isRealistic() && !duel ? this.coverBehind(block,pressure,
            {r:Math.min(line,target.r - 5),y:runLane},shadow) : null;
        const covered = cover && cover.distance < (counter ? 5 : 9) &&
            Math.hypot(cover.r - target.r,(cover.y - target.y) * .66) < 11;
        const feint = solo ? planFeint(runner,pressure,route[0],route[1],covered) : null;
        if (feint) {
            route.splice(1,0,{n:runner.number,r:feint.r,y:feint.y,carry:true});
        }
        const release = !solo && !cut && route.length > 1
            ? planRelease(passer,route.at(-2),passOrigin,destination,gap < 6,
                ['rain','storm'].includes(this.weather),type === 'one-two') : null;
        const jockey = solo && Math.random() < clamp(.32 + edge(pressure,'tck') * .017,.12,.65);
        const read = jockey && Math.random() < clamp(.54 + (edge(pressure,'tck') - execution) * .02,.2,.86);
        const adjustment = jockey ? (read ? .13 : -.09) : feint ? (feint.sold ? -.095 : .065)
            : release?.action === 'quick' ? release.risk - (gap < 6 ? .105 : .065) : 0;
        const risk = adjustment + (covered ? .045 : 0) + (solo ? 0.24 : cut ? 0.19 : 0.13) + (edge(pressure, 'tck') - execution) * 0.009
            - Math.min(7, gap) * 0.009 - (run?.trap ? 0.035 : 0)
            + (solo ? 0 : interceptor ? Math.min(.13, .04 + interceptor.margin * .04) : -.025);
        const lost = Math.random() < clamp(risk, 0.04, 0.38);
        const move = { type, route, support, run, overlap, cutInside, feint, release, marker: pressure.number, runner: receiver.number, line,
            lane: runLane, lost, shadow, cover, switched: receiver !== runner };
        if (jockey) move.jockey = { n:pressure.number, read };
        if (lost) {
            if (covered && !interceptor && Math.random() < .5) {
                pressure = markers.find(p => p.number === cover.n);
                move.marker = pressure.number;
                move.cover.won = true;
            }
            if (interceptor) {
                pressure = interceptor.player;
                move.marker = pressure.number;
                move.interception = interceptor.at;
            }
            const location = solo ? route.at(-1) : interceptor?.at || destination;
            const play = this.startPlay(side, counter ? 'counter' : 'attack', [], location, move);
            play.end = { type: 'tackle', defender: pressure.number, at: location, intercepted: !solo };
            this.nextPossession = otherSide(side);
            return move;
        }
        if (type==='through' || duel) {
            const race=this.keeperRace(side,passOrigin,destination,passer,receiver,run);
            if (race) {
                move.race=race;
                race.cover=this.keeperCover(side,race);
                if (race.won) {
                    move.lost=true;
                    const play=this.startPlay(side,counter?'counter':'attack',[],passOrigin,move);
                    play.end={type:'sweep',keeper:race.n,at:race.at,hands:race.hands};
                    this.distribute(play,this.goalkeeper(otherSide(side)),race.at,race.hands);
                    return move;
                }
            }
        }
        // Перед выходом один на один форвард принимает мяч на линии,
        // перед прострелом или стенкой — непосредственно в точке удара.
        if (!solo) {
            const arrival = destination;
            // При низком простреле можно пробить сразу, без лишней обработки.
            move.firstTime = cut && Math.hypot((arrival.r - passOrigin.r) * 1.05, (arrival.y - passOrigin.y) * .68) < 28
                && Math.random() < clamp(.48 + edge(receiver,'sho') * .02 + (gap < 4 ? .12 : 0),.18,.88);
            const control = !move.firstTime && this.receivePass(side, passer, receiver, route.at(-1), arrival, type, pressure);
            if (control) {
                move.control = control;
                touch(receiver, control.finish.r, control.finish.y);
                if (control.lost) {
                    move.lost = true;
                    const play = this.startPlay(side, counter ? 'counter' : 'attack', [], control.finish, move);
                    this.loseControl(play, control);
                    return move;
                }
                if (!duel) Object.assign(target, control.finish);
            } else touch(receiver, arrival.r, arrival.y);
        }
        if (duel || solo) touch(receiver, target.r, target.y);
        return { ...move, target, passer, receiver };
    }

    // Вратарь сравнивает время выхода с полётом мяча и рывком
    // нападающего. За пределами штрафной разрешена только игра ногой.
    keeperRace(side,from,to,passer,runner,run) {
        const opp=otherSide(side), gk=this.goalkeeper(opp);
        if (gk.number==null || run?.offside || to.r<77 || to.r<=from.r+6) return null;
        const sweeper=gk.order==='rush'||(gk.order!=='stay'&&this.roleOf(gk)==='sweeper');
        const high=this.sides[opp].line==='high';
        const start={r:high ? (sweeper?87:91) : sweeper?93:96,y:50+(from.y-50)*.22};
        const skill=skillEdge(gk,'out')+(effRating(gk)-78)*.35;
        const speed=clamp(6.7+skill*.084-(100-gk.fitness)*.016,4.6,8.5);
        const delay=clamp(.36+(gk.order==='stay'?.14:0)-skill*.009-(sweeper ? .09 : 0),.14,.55);
        const distance=(a,b)=>Math.hypot((a.r-b.r)*1.05,(a.y-b.y)*.68);
        const flight=distance(from,to)/clamp(17+skillEdge(passer,'pas')*.18,13,22);
        const sprint=clamp(7.1+skillEdge(runner,'pac')*.12-(100-runner.fitness)*.014,5,9);
        const reach=at=>delay+Math.max(0,distance(start,at)-(inPenaltyArea(at)?1.35:.65))/speed;
        // На заведомо проигранном мяче остаёмся на линии.
        if (reach(to)>flight+(sweeper ? .38 : .22)) return null;
        for (let i=10;i<=20;i++) {
            const k=i/20;
            const at={r:from.r+k*(to.r-from.r),y:from.y+k*(to.y-from.y)};
            const time=flight*k;
            if(reach(at)>time || (!sweeper && !inPenaltyArea(at))) continue;
            const runnerTime=run ? distance(run,at)/sprint : flight;
            if (runnerTime<=time && reach(at)+.18>time) continue;
            return {n:gk.number,start,at,won:true,hands:inPenaltyArea(at),time,arrival:reach(at)};
        }
        const k=clamp((flight-delay)*speed/Math.max(1,distance(start,to)),0,.72);
        return {n:gk.number,start,won:false,at:{r:start.r+(to.r-start.r)*k,y:start.y+(to.y-start.y)*k}};
    }

    keeperCover(side,race) {
        const {block}=this.blockAtContact(side,race.at,true);
        const backs=[...block.keys()].filter(p=>p.position==='DEF');
        const flank=race.at.y<=50?-1:1;
        const tasks=[];
        for(const target of [
            {r:Math.min(97,race.at.r+7),y:50-flank*4,role:'goal'},
            {r:race.at.r-3,y:clamp(race.at.y+flank*6,7,93),role:'channel'}
        ]){
            if(!backs.length)break;
            const cost=p=>Math.hypot(block.get(p).r-target.r,(block.get(p).y-target.y)*.66)
                -skillEdge(p,'pac')*.12;
            const best=backs.reduce((a,b)=>cost(a)<cost(b)?a:b);
            tasks.push({...target,n:best.number});
            backs.splice(backs.indexOf(best),1);
        }
        return tasks;
    }

    distribute(play,keeper,at,hands) {
        const side=otherSide(play.side);
        this.nextPossession=side;
        if (keeper.number==null) return;
        const from={n:keeper.number,r:100-at.r,y:at.y};
        const {block}=this.defensiveBlock(play.side,from.r,from.y);
        let best;
        for (const p of this.sides[side].onPitch) {
            if (p===keeper || p.position==='GK') continue;
            const long=p.position!=='DEF';
            const to={n:p.number,r:long ? (p.position==='FWD'?53:41) : Math.max(19,from.r+8),
                y:clamp(p.baseY,12,88)};
            // Страхующий ворота остаётся за мячом, второй защитник
            // открывает ширину для короткого ввода.
            const role=play.move?.race?.cover?.find(q=>q.n===p.number)?.role;
            if(role==='goal' && this.sides[side].onPitch.length>3)continue;
            if(role==='channel')to.y=from.y<50?17:83;
            const distance=Math.hypot((from.r-to.r)*1.05,(from.y-to.y)*.68);
            const free=Math.min(...[...block.values()].map(q=>Math.hypot(to.r-q.r,(to.y-q.y)*.66)));
            const risk=passWindow(from,to,block,long?23:16,long);
            const score=Math.min(free,14)-distance*.19-(risk?8:0)+(long ?
                (this.sides[side].style==='counter'?6:0)+skillEdge(keeper,'dis')*.32 : 0);
            if (!best || score>best.score) best={to,score,long,distance};
        }
        if (!best) return;
        const {to,distance,long}=best;
        play.distribution={side,from,to,long,throwing:hands && !long && distance<25};
        this.recordTouches(side,[keeper.number,to.n],to,[from,to]);
    }

    // Координаты касания и результат сейва одни для эфира и быстрой симуляции.
    saveShot(play, keeper, shooter) {
        const { side, end } = play;
        const { at, xg } = end;
        const close = play.move?.type === 'one-on-one' || at.r > 89;
        const wet = ['rain', 'storm'].includes(this.weather);
        const reflex = skillEdge(keeper, close ? 'out' : 'ref') + (effRating(keeper) - 78) * .32;
        const plan = end.flight;
        const late=clamp((plan.reaction+.09-plan.flight)*3,0,.62);
        const load=clamp((plan.stretch-plan.reach)*.055+(plan.pace-20)*.009,-.1,.19);
        const danger=clamp(.12+load+xg*.19+late*.15+(wet?.08:0)-reflex*.008,.055,.46);
        const reset=end.finish?.keeper;
        const second=reset?.number!=null && reset.number===keeper.number;
        const parry=keeper.number!=null && Math.random()<danger+(second?(1-reset.recovery)*.19:0);
        const outside=!parry && keeper.number!=null &&
            Math.random()<clamp(.12+xg*.44+load+late*.14-reflex*.008,.07,.45);
        const wide = plan.stretch > 1.55;
        const high = plan.contactHeight > 1.3;
        const style = (close || second && reset.recovery<.62) && !high && (parry || outside) ? 'spread' : outside && high ? 'tip'
            : parry ? 'parry' : outside || wide ? 'dive' : high ? 'catch' : 'low';
        end.saveStyle = style;
        end.saveMethod=style==='spread'?'foot':style==='tip'?'fingertips':
            style==='parry'?(high&&plan.pace>20?'punch':'palm'):
            style==='dive'?(outside?'wide':'wrap'):high?'highCatch':'scoop';
        end.contact = { r:plan.setR, y:plan.contactY, height:plan.contactHeight * 8 };
        const verb = { spread: 'отражает удар ногой', tip: 'переводит мяч за перекладину', parry: 'парирует удар',
            dive: outside ? 'отбивает в прыжке' : 'ловит мяч в прыжке', catch: 'ловит мяч', low: 'накрывает мяч внизу' };
        end.saveText=({punch:'отбивает кулаками',wide:'переводит мяч за лицевую',
            scoop:'прижимает мяч к газону',highCatch:'ловит мяч над головой'})[end.saveMethod]||verb[style];
        if(second){
            end.doubleSave=true;
            end.saveText='снова '+end.saveText;
        }
        const label=second?'Двойной сейв! ':'';
        this.log('shot',side,label+keeper.name+' '+end.saveText+' ('+shooter.name+')',
            {player:shooter,xg,saveStyle:style,doubleSave:second});
        if (outside) return this.deflectShot(play, keeper, 'сейва');
        if (parry && this.looseBall(play, shooter)) return;
        this.distribute(play,keeper,end.contact,true);
    }

    // Направление после контакта зависит от входящего удара и места встречи.
    // Дистанция до точки подбора считается в одном масштабе по обеим осям.
    looseBall(play, shooter, pickup=null) {
        if (!pickup && this.fieldRead && isRealistic()) {
            play.spill=true;
            this.pendingSpill={origin:play,shooter};
            return true;
        }
        const { side, end } = play;
        const { contact, at } = end;
        const cleared = end.type === 'cleared';
        const blocked = end.type === 'blocked' || end.type === 'wall';
        const rebound=ricochetPlan(end,this.format,['rain','storm'].includes(this.weather));
        const {r,y,distance}=rebound;
        const defense = pickup ? null : this.defensiveBlock(otherSide(side), at.r, at.y, play.kind === 'counter').block;
        const reach = p => {
            const attack = p.side === side;
            const speed = clamp(6.7 + skillEdge(p,'pac') * .12 + (effRating(p) - 75) * .03, 5, 8.8);
            const recovery = p === shooter || (!attack && p.number === end.blocker) ? .36 : 0;
            if (pickup) {
                // После рикошета бегущий в другую сторону теряет время на торможение.
                const dx=((side==='team1'?r:100-r)-p.x)*1.05, dy=(y-p.y)*.68;
                const d=Math.hypot(dx,dy), vx=(p.vx||0)*1.05, vy=(p.vy||0)*.68;
                const along=(vx*dx+vy*dy)/Math.max(.1,d);
                const sense=this.fieldRead.players.get(p)?.sense || fieldSense(p);
                const turn=clamp((Math.hypot(vx,vy)-along)*.016,0,.42);
                return recovery+sense.reaction+turn+d/(speed*(1-sense.fatigue*.12)+clamp(along*.13,0,1.3));
            }
            // К мячу ближе тот, кто уже сделал рывок в штрафную. Пасующий
            // остаётся на фланге, а опекун следует за своим игроком.
            const move = play.move;
            const support = move?.support;
            let position = p === shooter ? end.at : !attack && end.blocker === p.number ? contact : null;
            if (attack && move && !position) {
                position = support?.n === p.number ? support : move.route.findLast(t => t.n === p.number);
            } else if (!attack && move?.shadow === p.number) {
                position = move.switched ? support : end.at;
            }
            if (!attack && !position && move?.cover?.n === p.number) position = move.cover;
            if ((blocked || cleared) && !position && !attack) position = defense.get(p);
            if (blocked && !position && attack) {
                const index = play.chain.lastIndexOf(p.number);
                if (index >= 0) position = play.points[index];
            }
            const follow = this.sides[side].pattern === ATTACK_PATTERNS.second && p.position === 'MID';
            if (cleared && attack && !play.restart) {
                if (p.number === play.chain.at(-1)) position = play.points.at(-1);
                if (p.number === play.aerial?.runner) position = end.at;
            }
            if (cleared && attack && play.restart && !position) {
                // На стандарте часть игроков остаётся за штрафной на подборе.
                const guard = p.position === 'DEF' && Math.abs(p.baseY - 50) > 20;
                position = p.number === play.restart.taker ? play.restart.location :
                    {r:guard ? 56 : p.position === 'MID' ? (follow ? 73 : 67) : 87, y:p.baseY};
            }
            const depth = position?.r ?? (attack ? (p.position === 'FWD' ? 86 : follow ? 82 : 78)
                : (p.position === 'DEF' ? 87 : 77));
            const lane = position?.y ?? (50 + (p.baseY - 50) * 0.52);
            const reaction = clamp(.27 - skillEdge(p,attack ? 'sho' : 'tck') * .009, .15,.41);
            return reaction + recovery + Math.hypot((depth - r) * 1.05, (lane - y) * .68) / speed + Math.random() * .21;
        };
        // Сравниваем первых с каждой стороны. Если разрыв мал, мяч
        // ещё можно выиграть корпусом либо первым касанием в воздухе.
        const leaders = [side,otherSide(side)].map(s => this.sides[s].onPitch
            .filter(p => p.position !== 'GK').map(p => ({p,time:reach(p)}))
            .sort((a,b) => a.time - b.time)[0]).filter(Boolean).sort((a,b) => a.time - b.time);
        if (!leaders.length) return false;
        const aerial = cleared || (contact.height>9 && distance>5 && rebound.bounce>6);
        let first = leaders[0].p, rival = null;
        const gap = leaders.length > 1 ? leaders[1].time - leaders[0].time : Infinity;
        if (gap < (aerial ? .58 : .38)) {
            const quality = p => skillEdge(p,'hea') * (aerial ? 1 : .45)
                + skillEdge(p,p.side === side ? 'pas' : 'tck') * (aerial ? .25 : .7)
                + (effRating(p) - 75) * .4;
            let other = leaders[1].p;
            const duel=aerial?this.aerialDuel(first,other,{r,y}):null;
            const body=bodyPosition(first,other);
            const win=clamp(.5+gap*.67+(duel?.5-duel.pressure:(quality(first)-quality(other))*.012+body*.13),.15,.94);
            if (Math.random() > win) [first,other] = [other,first];
            rival = {n:other.number, side:other.side, aerial,body:bodyPosition(first,other)};
        }
        this.stats.secondBalls[first.side]++;
        const followUp = !cleared && first.side === side && play.move?.type !== 'rebound' &&
            r >= 82 && Math.abs(y - 50) < 20 && (!blocked || Math.random() < .36);
        const loose = { r, y, player: first.number, side: first.side, contact, followUp, rival,
            bounce:rebound.bounce,pace:rebound.pace,spin:rebound.spin };
        (pickup || play).loose = loose;
        if(followUp){
            loose.finish=reboundFinish(loose,first,end,this.goalkeeper(otherSide(side)),this.format);
            this.pendingRebound=loose;
        }
        else this.nextPossession = first.side;
        return true;
    }

    // Сравниваем видимую часть ворот и вероятность довести пас.
    // Координаты в направлении атаки, метры вдоль и поперёк поля.
    cleanBreak(at,block) {
        // Один на один: преследователь за плечом не перекрывает створ.
        if(at.r<64 || Math.abs(at.y-50)>15)return false;
        for(const [p,q] of block){
            if(p.position==='GK'||q.r<at.r-1)continue;
            const t=clamp((q.r-at.r)/Math.max(.1,100-at.r),0,1);
            const lane=at.y+(50-at.y)*t;
            if(Math.abs(q.y-lane)<3.6+3*t)return false;
        }
        return true;
    }

    finishChoice(holder,at,block,options,counter) {
        const dist=(a,b)=>Math.hypot((a.r-b.r)*1.05,(a.y-b.y)*.68);
        const evaluate=(p,pos)=>{
            let space=20, blocked=0;
            for (const [back,q] of block) {
                if (back.position!=='GK') space=Math.min(space,dist(pos,q));
                const k=(q.r-pos.r)/(100-pos.r);
                if (k<=0 || k>=1) continue;
                const offset=Math.abs(q.y-pos.y-(50-pos.y)*k)*.68;
                const reach=back.position==='GK'?1.45:.73;
                blocked=Math.max(blocked,clamp((reach+k*3.66-offset)/(2*k*3.66),0,1));
            }
            const profile=footballProfile(p);
            const finish=isRealistic()?profile.finishing-p.rating:0;
            const calm=isRealistic()?profile.composure-76:0;
            const foot=isRealistic()?playerTraits(p).foot:'both';
            const angle=foot==='both'||Math.abs(pos.y-50)<6||foot===insideFoot(p.side,pos.y)?1:.91;
            const skill=clamp(1+finish*.016+(effRating(p)-78)*.012+calm*.003,.56,1.55)*angle;
            return {space,blocked,value:shotXg(pos.r,pos.y,{counter}) * skill *
                (1-.6*blocked)*clamp(.5+space*.14,.5,1)};
        };
        const own=evaluate(holder,at);
        const sense=(this.fieldRead?.holder===holder && this.fieldRead.players.get(holder)?.sense) || fieldSense(holder,own.space);
        const brain=footballProfile(holder);
        const reading=isRealistic()?brain.reading-76:0;
        const vision=clamp(.98+reading*.006+skillEdge(holder,'pas')*.012+(tendency(holder,'through')-1)*.14,.68,1.18);
        const rushed=clamp((3-own.space)/3,0,1);
        const shot=own.value*(at.r<81 ? clamp(tendency(holder,'distance'),.74,1.28) : 1)
            *(1-rushed*clamp(.26-reading*.004,.12,.38));
        let best={action:'shoot',shot,score:shot,space:own.space,blocked:own.blocked};
        if(at.r>=79 && this.cleanBreak(at,block))return {...best,isolated:true};
        const line=Math.max(at.r,50,this.secondLast(block));
        for(const {player,to,start=to} of options) {
            const length=dist(at,to);
            // Офсайд определяет позиция в момент передачи, а не место приёма мяча.
            if(!player || player===holder || length<3.5 || length>23 || this.beyondLine(start.r,at.r,line) || to.r<at.r-(own.space>3?2:6))continue;
            const pace=isRealistic()?clamp(6.7+(footballProfile(player).pace-75)*.055-(100-player.fitness)*.018,4,9):7;
            if(dist(start,to)>pace*(length/16+.14))continue;
            const chance=evaluate(player,to);
            if(chance.space<1.6 || chance.value<=shot*1.04) continue;
            const speed=16+skillEdge(holder,'pas')*.15;
            const cut=passWindow(at,to,block,speed);
            if(cut && cut.margin>.6) continue;
            // За время передачи опекун успевает накрыть и неподвижного адресата.
            // За спиной на рывке у него меньше времени развернуться.
            let room=chance.space;
            for(const [back,q] of block) {
                const turn=back.position==='GK'?0:clamp((to.r-q.r)*.024,0,.24);
                const reaction=fieldSense(back).reaction+turn;
                const step=Math.max(0,length/speed+.18-reaction);
                room=Math.min(room,dist(q,to)-step*(5+skillEdge(back,'pac')*.08)-(back.position==='GK' ? .75:0));
            }
            if(room<1.25)continue;
            const safety=clamp(.99-length*.01-(cut?.margin||0)*.55-(own.space<2 ? .13 : 0),.35,.96);
            const score=chance.value*vision*safety*(.66+.34*passingView(sense,at,to))*clamp(.5+room*.12,.58,1);
            if(score>best.score+.004) best={action:'pass',shot,score,to,player,safety,cut,line,start};
        }
        return best;
    }

    // Быстрый выход. Считаем тех, кто успевает закрыть коридор до удара.
    // Координаты в направлении атаки, расстояния в метрах.
    breakShape(side,holder,at,block) {
        const opp=this.sides[otherSide(side)];
        const dist=(a,b)=>Math.hypot((a.r-b.r)*1.05,(a.y-b.y)*.68);
        const pace=p=>clamp(7+skillEdge(p,'pac')*.12-(100-p.fitness)*.018,5,9);
        const from={r:at.r-17,y:clamp(at.y+(holder.baseY-at.y)*.26,16,84)};
        if (this.possessionStart(side)?.r>from.r+4) return null;
        const time=dist(from,at)/pace(holder);
        const anchor={r:at.r-4,y:at.y};
        const eta=p=>dist(block.get(p),anchor)/pace(p);
        const backs=[...block.keys()].filter(p=>p.position!=='GK' && eta(p)<time*.73)
            .sort((a,b)=>eta(a)-eta(b));
        if (!backs.length || backs.length>2) return null;

        const partners=this.sides[side].onPitch.filter(p=>p!==holder && ['MID','FWD'].includes(p.position));
        const runs=[];
        while (runs.length<backs.length) {
            let best=null;
            // Игрок может как сместиться в центр, так и растянуть защиту.
            for (const player of partners) {
                if (runs.some(q=>q.player===player)) continue;
                for (const y of [26,35,43,50,57,65,74]) {
                    if (Math.abs(y-at.y)<9 || Math.abs(y-at.y)>31 || runs.some(q=>Math.abs(q.to.y-y)<12)) continue;
                    const start={r:from.r-(player.position==='MID'?4:1),y:50+(player.baseY-50)*.72};
                    const to={r:at.r-1.2,y};
                    const cost=dist(start,to)/pace(player);
                    if (cost>time+1) continue;
                    const space=Math.min(13,...[...block.values()].map(q=>dist(q,to)));
                    const score=space*.7-cost*3-Math.abs(y-50)*.21+skillEdge(player,'sho')*.22;
                    if (!best || score>best.score) best={player,start,to,score};
                }
            }
            if (!best) return null;
            runs.push(best);
        }
        // Наружный рывок уводит опекуна и открывает коридор второму партнёру.
        if (runs.length===2) {
            runs.sort((a,b)=>Math.abs(b.to.y-50)-Math.abs(a.to.y-50));
            const wide=runs[0].to;
            const outside=wide.y+Math.sign(wide.y-50)*5;
            if (Math.abs(outside-at.y)>9 && Math.abs(outside-runs[1].to.y)>10) wide.y=outside;
            runs[0].decoy=true;
        }
        const decisions=[];
        for (const back of backs) {
            const initial=block.get(back);
            const nearest=runs.slice().sort((a,b)=>dist(initial,a.to)-dist(initial,b.to))[0];
            const mark=nearest.to;
            const reads=skillEdge(back,'tck')*.06+(effRating(back)-78)*.025;
            const partner=decisions[0];
            const press=(this.roleOf(back)==='stopper' ? .8 : 0)+(opp.style==='pressing' ? .6 : 0)
                + (time*.73-eta(back)) + reads + (back.order==='press'?1.15:back.order==='cover'?-1.35:0);
            const follows=dist(initial,mark)<dist(initial,at)+1.5 && (!nearest.decoy || reads<.5);
            let action,target;
            if (!partner && press>1) {
                action='press';
                target={r:at.r+1.5,y:at.y+(50-at.y)*.09};
            } else if (follows && partner?.mark!==nearest.player.number) {
                action='track';
                target={r:mark.r+1.6,y:mark.y+(at.y-mark.y)*.12};
            } else if (partner?.action==='press' || (reads>0 && Math.abs(mark.y-50)<Math.abs(at.y-50))) {
                action='screen';
                target={r:at.r-.4,y:at.y+(mark.y-at.y)*.4};
            } else {
                action='delay';
                target={r:at.r+3.4,y:at.y+(50-at.y)*.21};
            }
            block.set(back,target);
            decisions.push({n:back.number,action,...target,initial,mark:action==='track'?nearest.player.number:null});
        }
        return {from,holder:holder.number,at,backs:decisions,runs:runs.map(({player,start,to,decoy})=>
            ({n:player.number,start,...to,decoy:!!decoy}))};
    }

    finishAttack(side,chain,at,counter,move=null,shape=null) {
        const holder=chain.at(-1), opp=otherSide(side);
        const {block}=shape || this.blockAtContact(side,at,counter);
        const team=this.sides[side].onPitch;
        const options=shape ? shape.plan.runs.map(q=>({player:team.find(p=>p.number===q.n),to:{r:q.r,y:q.y}})) : [];
        if(!shape) for(const player of team){
            if(chain.includes(player)||!['FWD','MID'].includes(player.position))continue;
            const wide=Math.abs(player.baseY-50)>=18;
            const depth=player.position==='MID'&&!wide?4:1.2;
            // Ближняя и дальняя штанга, второй темп. Если центрфорвард
            // сам с мячом, крайний нападающий может занять его коридор.
            const central=holder.position==='FWD' && Math.abs(holder.baseY-50)<18;
            const lane=wide && central && player.position==='FWD' ? .26 : .43;
            // Забегание центрального игрока смещается к одной из штанг.
            // В открытой игре учитываем, с какой стороны идёт подача.
            const post=!wide && player.position==='FWD' ? (at.y>=50?-1:1)*4 : 0;
            let start={r:at.r-depth,y:clamp(50+post+(player.baseY-50)*lane+(at.y-50)*.12,33,67)};
            const read=this.fieldRead;
            // В продолжении владения используем реальное положение партнёра.
            if(read?.holder===holder && read.players.has(player) && Math.hypot((side==='team1'?read.x:100-read.x)-at.r,(read.y-at.y)*.66)<5){
                start={r:side==='team1'?player.x:100-player.x,y:player.y};
            }
            options.push({player,start,to:start});
            if(isRealistic() && at.r<91 && start.r>=at.r-6 && start.r<=at.r && (wide||player.position==='FWD')){
                const burst=clamp(3.2+(footballProfile(player).movement-75)*.07,2,5);
                const to={r:Math.min(93,start.r+burst),y:start.y+(50-start.y)*.16};
                options.push({player,start,to});
            }
        }
        const choice=this.finishChoice(holder,at,block,options,counter);
        const target=choice.to || at;
        const distance=q=>Math.hypot(q.r-target.r,(q.y-target.y)*.66);
        const nearest=shape?.plan.backs.slice().sort((a,b)=>distance(a)-distance(b))[0];
        const cover=nearest && {player:this.sides[opp].onPitch.find(p=>p.number===nearest.n),
            reach:clamp((6-distance(nearest))/3,0,1)};
        if(choice.action==='shoot' || (move && choice.cut)) {
            const source=!move && chain.length===1 && this.lastPlay?.side===side && !this.lastPlay.end
                && this.lastPlay.chain.at(-1)===holder.number ? this.lastPlay.chain.at(-2) : null;
            const creator=team.find(p=>p.number===source);
            this.shot(side,'open',chain,at,false,counter,null,move,{creator,choice,cover});
            this.play.choice={action:'shoot',at,holder:holder.number,blocked:choice.blocked};
            return;
        }
        const {player,to,cut,safety}=choice;
        const pass={action:'pass',holder:holder.number,at,to,receiver:player.number,
            start:choice.start,line:choice.line,shot:choice.shot,score:choice.score};
        if (cut && Math.random()>safety) {
            const play=this.startPlay(side,counter?'counter':'attack',chain,at);
            play.choice=pass;
            play.end={type:'tackle',defender:cut.player.number,at:cut.at,intercepted:true};
            this.nextPossession=opp;
            return;
        }
        if (move) {
            move.layoff=pass;
            move.route.push({...to,n:player.number,carry:false});
        }
        this.shot(side,'open',[...chain,player],to,false,counter,null,move,{pass,cover});
        this.play.choice=pass;
    }

    playAttack(side) {
        const opp = otherSide(side);
        const pattern = this.sides[side].pattern;
        const previous = this.lastPlay;
        const turnover = previous && previous.side !== side && !previous.out && !previous.end?.cancelled
            && (!previous.end || ['save', 'tackle', 'blocked', 'post'].includes(previous.end.type));
        const pace = clamp(1 + this.lineSkill(side, 'FWD', 'pac') * 0.05, 0.7, 1.35);
        const counter = !!turnover && (!!previous.press || Math.random() < (this.sides[side].style === 'counter' ? 0.6 : 0.2) * pace * (pattern.break || 1));
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
        if (!field.length) return;
        const breakers = isRealistic() ? (this.countRole(opp, 'destroyer') + this.countRole(opp, 'stopper') * 0.5 - 1) * 0.012 : 0;
        const quality = clamp(this.attackQualityEdge(side,counter), -20, 20) * 0.004;
        const roll = Math.random() + this.lineSkill(opp, 'DEF', 'tck') * 0.006 + breakers - quality;
        const shotThreshold = 0.565;
        if (roll < shotThreshold) {
            const crossChance = clamp((0.13 + this.countRole(side, 'fb') * 0.022) * (pattern.wings || 1) + (this.sides[side].style === 'attack' ? 0.04 : 0) - (counter ? 0.06 : 0), 0.07, 0.24);
            const cross = Math.random() < crossChance;
            const kind = cross ? 'cross' : 'open';
            const at = pickShotSpot(kind, counter, this.distanceChance(side));
            const header = cross && Math.random() < 0.62;
            const shooter = this.pickShooter(side, kind, at, header, counter);
            if (!shooter) return;
            if (isRealistic() && counter && !cross && at.r>=78 && at.r<=93 && Math.abs(at.y-50)<20) {
                const {block}=this.defensiveBlock(opp,at.r-17,at.y,true);
                const shape=this.breakShape(side,shooter,at,block);
                if (shape) {
                    this.finishAttack(side,[shooter],at,true,null,{block,plan:shape});
                    this.play.overload=shape;
                    return;
                }
            }
            const plan = !cross && this.planAttack(side, shooter, at, counter);
            if (plan) {
                if (plan.lost) return;
                const { target, passer, receiver, ...move } = plan;
                const chain=passer ? [passer,receiver] : [receiver];
                if (move.type==='dribble' || (['through','one-two','cutback'].includes(move.type)
                    && !move.switched && !move.race && !move.control?.heavy && !move.firstTime))
                    this.finishAttack(side,chain,target,counter,move);
                else this.shot(side, kind, chain, target, false, counter, null, move);
                return;
            }
            const solo = !cross && Math.random() < (counter ? 0.29 : 0.22);
            const passer = solo ? null : weightedPick(field.filter(p => p !== shooter),
                p => this.creatorWeight(p) * (cross ? (0.25 + Math.abs(p.baseY - 50) / 18) * this.overlapWeight(p) : 1));
            const chain = passer ? [...this.buildChain(side, counter ? 1 : 2), passer, shooter] : [shooter];
            if(cross&&passer){
                const back=this.pickDefender(opp,at);
                const duel=this.aerialDuel(shooter,back,at);
                // Вынос не считается ударом или точной передачей нападающему.
                if(duel && Math.random()<clamp((header?.23:.09)+(duel.pressure-.5)*.58-skillEdge(passer,'pas')*.01,.04,.63)){
                    const start={r:clamp(at.r-11,60,86),y:passer.baseY<50?17:83};
                    const play=this.startPlay(side,'cross',chain.slice(0,-1),start);
                    this.headClearance(side,play,duel,back,at);
                    return;
                }
                this.shot(side,kind,chain,at,header,counter,null,null,{aerial:duel});
            }else if (cross) this.shot(side,kind,chain,at,header,counter);
            else this.finishAttack(side,chain,at,counter);
            return;
        }

        const carrier = weightedPick(field, p => this.creatorWeight(p));
        const chain = [...this.buildChain(side, counter ? 1 : 2), carrier];
        const progress = (side === 'team1' ? carrier.baseX : 100 - carrier.baseX) - 48;
        const at = {
            r: Math.round(clamp(69 + progress * 0.34 + (counter ? 4 : 0) + (Math.random() - 0.5) * 30, 44, 96) * 10) / 10,
            y: Math.round(clamp(carrier.baseY + (Math.random() - 0.5) * 26, 3, 97) * 10) / 10
        };
        const play = this.startPlay(side, counter ? 'counter' : 'attack', chain, at);
        const foulRate = 0.2 * (isRealistic() ? STYLES[this.sides[opp].style].fouls : 1) + (this.derby ? 0.035 : 0);
        if (roll < shotThreshold + foulRate && this.foul(side, carrier, at)) return;

        if (isRealistic() && at.r < 84 && Math.random() < 0.65) {
            const target = { r: 91, y: clamp(at.y, 30, 70) };
            const runner = this.pickShooter(side, 'open', target, false, counter, carrier);
            const run = runner && this.readRun(side, carrier, runner, at, target, counter);
            if (run?.offside) return this.flagRun(side, runner, run);
        }

        this.winChallenge(play,carrier,this.pickDefender(opp, at),at);
    }

    // Вектор выбивания ограничен силой контакта. Из центра слабый
    // отскок физически не доходит до боковой линии.
    winChallenge(play,carrier,defender,at) {
        if (!defender) { this.nextPossession = play.side; return; }
        play.end = { type:'tackle', at, defender:defender.number };
        this.planChallenge(play);
        const {action,sign,impact} = play.duel;
        const flank = at.y < 50 ? -1 : 1;
        const reach = 4 + impact * 11;
        if (at.r >= 77 && Math.random() < .34) {
            const y = clamp(at.y + flank * 10, 3, 97);
            this.ballOut(play,{r:100,y},defender.side,'выноса защитника',defender);
        } else if (sign === flank && Math.min(at.y,100-at.y)*.68 <= reach && Math.random() < .67) {
            const last = action === 'shoulder' || Math.random() < .22 ? carrier : defender;
            this.ballOut(play,{r:Math.min(99,at.r + 2.5),y:flank < 0 ? 0 : 100},last.side,'борьбы за мяч',last);
        } else this.nextPossession = defender.side;
    }

    planChallenge(play) {
        if (play.duel) return;
        const {side,end,control,move} = play;
        const back = this.sides[otherSide(side)].onPitch.find(p=>p.number === (end.defender ?? end.offender));
        if (!back) return;
        const runner = end.intercepted ? null : control?.runner ?? play.chain.at(-1);
        const carrier = this.sides[side].onPitch.find(p=>p.number === runner);
        const wet = ['rain','storm'].includes(this.weather);
        const tired = (100 - back.fitness) / 100;
        const sign = control ? -control.sign : end.at.y < back.baseY ? -1 : 1;
        const urgent = play.kind === 'counter' || move?.type === 'dribble' || control?.heavy;
        const late = end.type === 'foul';
        const slide = clamp(.14 + (urgent ? .24 : 0) + (late ? .18 : 0) + tired * .18
            - (inPenaltyArea(end.at) ? .13 : 0) - (back.yellow ? .1 : 0),.04,.7);
        const action = end.intercepted ? 'intercept' : Math.random() < slide ? 'tackle'
            : control?.duel || Math.random() < .44 ? 'shoulder' : 'poke';
        const impact = clamp((action === 'tackle' ? .74 : action === 'shoulder' ? .5 : .16)
            + (urgent ? .12 : 0) + (wet ? .09 : 0) + skillEdge(back,'pac') * .008,.1,1);
        const stumble = !!carrier && (late || Math.random() < impact * (.8 + (100-carrier.fitness)*.005));
        const distance = action === 'intercept' ? 3.2 : action === 'tackle' ? 2.2 : 1.15;
        const exit = { r:clamp(end.at.r - distance,2,98), y:clamp(end.at.y + sign * distance,2,98) };
        play.duel = {action,runner,impact,stumble,sign,exit};
        back.fitness = Math.max(20,back.fitness - impact * .5);
        if (stumble) carrier.fitness = Math.max(20,carrier.fitness - impact * .45);
    }

    // Сначала команда решает, идти ли до штрафной, затем выбирает бьющего.
    distanceChance(side) {
        if (!isRealistic()) return 0.21;
        const s = this.sides[side];
        const field = s.onPitch.filter(p => p.position === 'MID' || p.position === 'FWD');
        if (!field.length) return 0.21;
        const average = field.reduce((sum, p) => sum + tendency(p, 'distance'), 0) / field.length;
        const block = this.sides[otherSide(side)].line === 'low' ? 1.12 : 1;
        return clamp(0.19 * average * block * (s.pattern.distance || 1), 0.09, 0.36);
    }

    overlapWeight(p) {
        if (!isRealistic() || p.position !== 'DEF' || Math.abs(p.baseY - 50) < 18) return 1;
        const s = this.sides[p.side];
        const freedom = this.roleOf(p) === 'fb' ? 1.35 : 0.45;
        const caution = s.style === 'defense' || s.onPitch.length < this.format.size ? 0.5 : 1;
        return tendency(p, 'overlap') * freedom * caution * (s.pattern.overlap || 1) * clamp(p.fitness / 85, 0.4, 1);
    }

    creatorWeight(p) {
        const wide = Math.abs(p.baseY - 50) >= 18;
        const advanced = (p.side === 'team1' ? p.baseX : 100 - p.baseX) >= 42;
        const position = p.position === 'DEF' ? (wide ? 1.65 : 0.42)
            : p.position === 'MID' ? (advanced ? 4.5 : 2.9) : wide ? 3.8 : 2.45;
        const preferred = this.sides[p.side].attackFocus.creator === p.number ? 3.2 : 1;
        const link=isRealistic()?clamp(1+(footballProfile(p).creation-p.rating)*.028,.72,1.35):1;
        return position * link * (p.order==='create'?1.6:p.order==='cover'?.6:1) * (ROLE_FX.assist[this.roleOf(p)] || 1)
            * clamp(Math.exp((effRating(p) - 78) * 0.052 + skillEdge(p, 'pas') * 0.07), 0.25, 3.4) * preferred;
    }

    // Прогноз рывка из последней известной позиции. Длина окна зависит от того,
    // сколько мячу ещё лететь и сколько времени есть на развитие комбинации.
    arrivalWeight(side,p,at,lane,counter) {
        if(!isRealistic())return 1;
        const skill=footballProfile(p), read=this.fieldRead;
        const relative=x=>side==='team1'?x:100-x;
        const live=read?.side===side && read.players.has(p);
        const ball=live?relative(read.x):this.possessionStart(side)?.r??55;
        const depth=relative(p.baseX);
        const from=live?relative(p.x):clamp(depth+Math.max(0,ball-44)*.81,5,at.r);
        const y=live?p.y:lane;
        const distance=Math.hypot((from-at.r)*1.05,(y-at.y)*.68);
        const speed=clamp(7+(skill.pace-76)*.048-(100-p.fitness)*.023,4.2,9);
        const gap=live?read.players.get(p).gap:6;
        const reaction=live?read.players.get(p).sense.reaction:fieldSense(p,gap).reaction;
        const eta=distance/speed+reaction;
        const window=(counter?1.7:2.6)+Math.max(0,at.r-ball)*.118;
        const time=live?clamp(1.08+(window-eta)*.25,.13,1.3):clamp(1+(window-eta)*.085,.64,1.13);
        const open=live?clamp(.65+gap*.065,.65,1.2):1;
        return time*open*clamp(1+(skill.movement-p.rating)*.045,.72,1.3);
    }

    pickShooter(side, kind, at, header, counter, exclude = null) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK' && p !== exclude);
        const setPiece = kind === 'corner' || kind === 'freekick';
        const long = at.r < 80 && !header;
        const cross = kind === 'cross';
        const skill = header ? 'hea' : 'sho';
        const focus = this.sides[side].attackFocus.finisher;
        const pair = this.sides[side].onPitch.filter(p => p.position === 'FWD' && Math.abs(p.baseY - 50) < 18).length > 1;
        const block=!setPiece && isRealistic() ? this.blockAtContact(side,at,counter).block : null;
        return weightedPick(field, p => {
            const role = this.roleOf(p);
            const wide = Math.abs(p.baseY - 50) >= 18;
            const depth = side === 'team1' ? p.baseX : 100 - p.baseX;
            const wing = wide && (p.position === 'FWD' || (p.position === 'MID' && depth >= 40));
            const forward = p.position === 'FWD' && !wide;
            const centreBack = p.position === 'DEF' && !wide;
            const attackingMid = p.position === 'MID' && (depth >= 44 || p.positionDetail === 'AM');
            let weight;
            if (setPiece) {
                weight = centreBack ? 4.8 : forward ? 3.9 : wing ? 1.7 : 1.65;
            } else if (cross) {
                weight = forward ? 4.65 : wing ? 3.95 : attackingMid ? 3.6 : p.position === 'DEF' ? 0.6 : 1.85;
            } else if (long) {
                weight = wing ? 4.8 : forward ? 3 : attackingMid ? 5.2 : p.position === 'MID' ? 3.7 : wide ? 1.3 : 0.5;
            } else {
                weight = forward ? 4.4 : wing ? 4.55 : attackingMid ? 4.25 : p.position === 'MID' ? 2.6 : wide ? 0.92 : 0.3;
            }
            // Два форварда делят центральную зону. Во втором темпе открываются полузащитники.
            if (pair && forward) weight *= 0.72;
            // Крайний игрок смещается в полуфланг и может замкнуть дальнюю штангу.
            const lane = wing ? 50 + (p.baseY - 50) * (cross ? -0.25 : 0.38) : p.baseY;
            const lateral = setPiece ? 1 : clamp(1 - Math.abs(lane - at.y) / 58, 0.32, 1);
            // Защитник на пути к воротам снижает доступность забегания в своей зоне.
            let free=1;
            if(block)for(const [back,q] of block){
                if(back.position==='GK'||q.r<at.r-12||q.r>at.r+3)continue;
                const gap=Math.abs(q.y-(lane+at.y)*.5)*.68;
                const mark=clamp((5-gap)/5,0,1)*clamp(.27+skillEdge(back,'tck')*.012,.15,.4);
                free=Math.min(free,1-mark);
            }
            const run = counter ? clamp(1 + skillEdge(p, 'pac') * 0.05, 0.65, 1.4) : 1;
            const zoneRole = (header ? ROLE_FX.set : long ? ROLE_FX.long : ROLE_FX.open)[role] || 1;
            const preferred = !setPiece && focus === p.number ? 3.2 : 1;
            const ability = clamp(Math.exp((effRating(p) - 78) * 0.043 + skillEdge(p, skill) * 0.042), 0.2, 3.2);
            const arrival=setPiece?1:this.arrivalWeight(side,p,at,lane,counter);
            return weight * lateral * run * arrival * (p.order==='finish'?1.55:p.order==='cover'?.35:p.order==='create'?.78:1) * zoneRole * preferred * ability * free * (long && !setPiece ? tendency(p, 'distance') : 1);
        });
    }

    pickDefender(side, at, includeKeeper = false) {
        const field = this.sides[side].onPitch.filter(p => includeKeeper || p.position !== 'GK');
        return weightedPick(field, p => {
            // Высокий отбор доступен форварду, у своих ворот встречает ближняя линия.
            const weight = p.position === 'FWD' && at.r > 71 ? .025 :
                ({ GK: 0.32, DEF: 3.6, MID: 2, FWD: 0.75 })[p.position];
            return weight * (p.order==='press'?1.5:p.order==='cover'?.67:1) * clamp(1 - Math.abs(p.baseY - at.y) / 94, 0.36, 1)
                * clamp(1 + skillEdge(p, 'tck') * 0.045, 0.65, 1.4);
        });
    }

    // Роль игрока в этом матче (заданная или по навыкам); пересчитывается, если игрок сменил позицию
    roleOf(p) {
        if (!isRealistic()) return null;
        if (p._role && p._rolePos === p.position && p._roleY === p.baseY) return p._role;
        const s = this.sides[p.side] || this.sides.team1;
        p._role = playerRole(p, s.roles, p.baseY);
        p._rolePos = p.position;
        p._roleY = p.baseY;
        return p._role;
    }

    // Исполнитель стандарта: назначенный в составе (если на поле) или лучший по навыку
    setPieceTaker(side, kind) {
        const s = this.sides[side];
        const field = s.onPitch.filter(p => p.position !== 'GK');
        const want = assignedSetPiece(s.setPieces, kind);
        const assigned = want != null && field.find(p => p.number === want);
        return assigned || (isRealistic() ? bestTaker(field, kind) : weightedPick(field, p => p.position === 'DEF' ? 0.65 : 1));
    }

    countRole(side, role) {
        return this.sides[side].onPitch.filter(p => this.roleOf(p) === role).length;
    }

    // Средний навык линии (отклонение от обычного): скорость атаки, отбор защиты
    lineSkill(side, pos, k) {
        const list = this.sides[side].onPitch.filter(p => p.position === pos);
        return list.length ? list.reduce((a, p) => a + skillEdge(p, k), 0) / list.length : 0;
    }

    // Из касаний убраны повторы при ведении. Подбор начинает новую цепочку.
    // При продолжении без новой передачи проверяем источник в предыдущем владении.
    shotCreator(side,kind,play,shooter,source) {
        if(kind==='rebound' || play.chain.at(-1)!==shooter.number)return null;
        const prev=this.lastPlay;
        const carry=source && prev?.side===side && !prev.end && !prev.out && !prev.loose
            && prev.chain?.at(-1)===shooter.number && prev.chain.at(-2)===source.number;
        const number=play.chain.at(-2)??(carry?source.number:null);
        if(number==null || number===shooter.number)return null;
        return this.sides[side].onPitch.find(p=>p.number===number)||null;
    }

    shot(side, kind, chain, at, header, counter = false, restart = null, move = null, context = {}) {
        const play = context.approach ? (this.play={...context.approach,continued:true})
            : this.startPlay(side, restart ? restart.type : (counter ? 'counter' : 'attack'), chain, at, move,null,context.pass?.at);
        const shooter=this.sides[side].onPitch.find(p=>p.number===play.chain.at(-1));
        if(!shooter) { this.nextPossession=otherSide(side); return; }
        const passer=this.shotCreator(side,kind,play,shooter,context.creator);
        if (restart) play.restart = { ...restart, taker: passer.number };
        const opp = otherSide(side);
        const gk = this.goalkeeper(opp);
        let lane;
        if (context.approach) {
            const {block}=this.blockAtContact(side,at,counter);
            const sense=this.fieldRead.players.get(shooter)?.sense || fieldSense(shooter);
            lane=readGoal(shooter,gk,at,block,play.windup.aim,sense);
            context.cover={player:lane.player,reach:lane.cover};
        } else if (this.fieldRead && isRealistic() && kind==='open' && !header && !move?.firstTime && !restart && !context.cover) {
            const sign=(at.y<50?1:-1)*(Math.random()<.7?1:-1);
            // Иногда вратарь читает разворот корпуса и делает шаг ещё до удара.
            const early=Math.random()<clamp(.24+skillEdge(gk,'ref')*.018,.12,.43);
            play.windup={aim:50+sign*(2+Math.random()*2.9),at,lean:early ? sign*1.35 : 0};
            this.pendingShot={side,chain,at,counter,context,approach:play};
            return;
        }
        const duel = move?.type === 'one-on-one';
        // Чистый коридор исключает блок из-за спины. Повышенный xG и
        // переброс положены только при выходе вратаря навстречу форварду.
        const clear=!!context.choice?.isolated && (!lane || !lane.player);
        const second = kind === 'rebound';
        const finish=second?move.loose.finish:null;
        const reset=finish?.keeper;
        const urgency=reset?1-reset.recovery:0;
        const xg = clamp(shotXg(at.r, at.y, { header, counter: counter && !duel })
            * (duel ? 1.65 : second ? 1.32+urgency*.32-(finish?.difficulty||0)*.47 : 1), 0.01, 0.8);
        const shotType = move?.layoff ? 'square' : move?.type || shotTypeFor(kind, at, header, counter);
        this.stats.shots[side]++;
        this.stats.xg[side] += xg;

        const sk = header ? 'hea' : 'sho';
        // Для удара важны абсолютный навык и состояние в момент удара.
        const strike = !header && isRealistic() ? shotFoot(shooter, at, move?.cutInside && !move.layoff) : null;
        if(context.aerial)play.aerial=context.aerial;
        else if(header&&!second)play.aerial=this.aerialDuel(shooter,this.pickDefender(opp,at),at);
        const pressure = play.aerial?.pressure || 0;
        const technique = isRealistic() ? clamp((playerSkills(shooter)[sk] ?? shooter.rating)
            - shooter.rating - (header ? 1 : 2) - (strike?.weak ? 6 : 0) - pressure * 6, -12, 8) : 0;
        const live=this.fieldRead?.holder===shooter && this.fieldRead.players.get(shooter);
        const gap=live?live.gap:context.choice?.space??(move?.race?2.5:5);
        const incoming=move?.loose?.contact || play.points.at(-2) || (this.lastPlay?.side===side && this.lastPlay.chain?.at(-1)===shooter.number
            ?this.lastPlay.points?.at(-2):null);
        const balance=shotBalance(shooter,at,incoming,gap,move?.control?.heavy||move?.control?.duel,
            move?.firstTime||second)-(finish?.difficulty||0)*.36;
        const flight = strikePlan(shooter,gk,at,{lane,header,duel,weak:strike?.weak,foot:strike?.foot,
            balance,format:this.format,
            finish,volley:finish?.mode==='volley'||shotType.endsWith('-volley'), firstTime:move?.firstTime || second,
            rushed:!!move?.race || move?.control?.heavy || move?.control?.duel, wet:['rain','storm'].includes(this.weather)});
        if (lane) {
            flight.originalAim=play.windup.aim;
            flight.adjusted=flight.aim!==flight.originalAim;
        }
        const obstruction = lane ? (lane.cover-.48)*.24 : context.choice?.blocked!=null ? (context.choice.blocked-.48)*.24 : context.pass ? -.065 : 0;
        const blockChance = duel || clear ? 0 : clamp((restart ? 0.16 : 0.26) + obstruction + (100 - at.r - 13) * 0.004
            + this.lineSkill(opp, 'DEF', 'tck') * 0.006 - (counter ? 0.06 : 0), 0.10, 0.43);
        const pOnTarget = clamp(0.35 + balance*.039 + (effRating(shooter) - 80) * 0.005 + technique * 0.0035, 0.20, 0.57);
        const skill = technique - skillEdge(gk, header || duel ? 'out' : 'ref');
        const quality=footballProfile(shooter);
        const stress=clamp((lane?.cover??.4)+pressure+(strike?.weak ? .2:0),0,1.35);
        const calm=isRealistic()?((quality.composure-78)*stress+(quality.consistency-78)*.38
            +(header?quality.physical-shooter.rating:quality.finishing-shooter.rating))*.00072:0;
        const extra=restart && isRealistic()?clamp((this.phases(side).set-this.phases(opp).defence)*.001,-.017,.017):0;
        const pConvert = clamp(0.248 + (effRating(shooter) - effRating(gk)) * 0.0045 + skill * 0.002 + this.finishBonus(side)+calm+extra, 0.10, 0.48);
        const delivery = passer ? clamp(1 + (skillEdge(passer, 'pas') * 0.015 + (effRating(passer) - 80) * 0.004), 0.82, 1.18) : 1;
        // Вратарь видит замах без помех и раньше успевает занять позицию.
        const sight=clear&&!duel?clamp(.8-skillEdge(gk,'ref')*.009,.69,.93):1;
        const conversion = clamp(flight.accuracy * flight.difficulty * pOnTarget * pConvert * xg / XG_MEAN * delivery * sight * WEATHER[this.weather].goals, 0.004, 0.76);
        // Повторный бросок возможен лишь в пределах досягаемости из новой стойки.
        const recoverChance=reset?clamp(1.23-(flight.stretch-flight.reach)*.54-urgency*.13,0,1):1;
        const onFrame=Math.min(1-conversion,flight.accuracy*pOnTarget*(1-pConvert)*clamp(.6+xg/XG_MEAN*.4,.6,1.6));
        const pGoal=conversion+onFrame*(1-recoverChance);
        const pSave=onFrame*recoverChance;
        const blocked = Math.random() < blockChance * (context.cover?.reach ?? 1);
        const u = Math.random();
        const result = blocked ? 'blocked' : u < pGoal ? 'goal' : u < pGoal + pSave ? 'save' : 'off';
        const shotInfo = { side, minute: this.minute, r: at.r, y: at.y, xg, result, header, shotType, counter, style:flight.style, ...strike,
            player:shooter.number,name:shooter.name,keeper:gk.number,creator:passer?.number??null,
            pace:flight.pace,balance,pressure:gap<3 };
        this.shotLog.push(shotInfo);
        play.end = { type: result, shooter: shooter.number, at, xg, header, shotType, flight, ...strike };

        if(finish){
            play.end.finish=finish;
            shotInfo.finish=finish.mode;
        }
        if (result === 'blocked') {
            const blocker = context.cover?.player || this.pickDefender(opp, at);
            play.end.blocker = blocker?.number;
            shotInfo.blocker = blocker?.number;
            const r = lane ? (side==='team1'?blocker.x:100-blocker.x) : at.r + Math.min(3.2, (99 - at.r) * .45);
            play.end.contact = { r, y: at.y + (flight.aim - at.y) * (r - at.r) / (100 - at.r), height: header ? 11 : 4 };
            this.log('block', side, `${shooter.name} бьёт — ${blocker ? blocker.name : 'защитник'} блокирует удар`, { player: shooter, blocker, xg });
            if (blocker && Math.random() < clamp(0.57 + (at.r - 83) * 0.016, 0.23, 0.77)) this.deflectShot(play, blocker, 'блокировки');
            else if (!this.looseBall(play, shooter)) this.nextPossession = opp;
            return;
        }

        if (result === 'off') {
            if (Math.random() < 0.08 + Math.min(0.08, xg * 0.25)) {
                shotInfo.result = 'post';
                play.end.type = 'post';
                play.end.bar = flight.style !== 'lowDrive' && Math.random() < 0.3;
                const post=this.format.goalWidth*50/this.format.wid;
                play.end.contact={r:99.2,y:play.end.bar?flight.aim:50+(flight.aim<50?-post:post),
                    height:play.end.bar?this.format.goalHeight*8:flight.height*8};
                if (!this.looseBall(play, shooter)) this.nextPossession = opp;
                this.log('post', side, `${play.end.bar ? 'Перекладина' : 'Штанга'}! ${shooter.name} был в сантиметрах от гола`, { player: shooter, xg });
            } else {
                const miss=missedStrike(flight,this.format);
                shotInfo.over=miss.over;
                this.log('shot-off',side,(miss.over?'Выше перекладины — ':'Удар мимо — ')+shooter.name,{player:shooter,xg});
                this.ballOut(play,miss,side,'удара мимо',shooter);
            }
            return;
        }

        this.stats.shotsOnTarget[side]++;
        if (result === 'save') {
            play.end.keeper = gk.number;
            this.saveShot(play, gk, shooter);
            shotInfo.saveStyle = play.end.saveStyle;
            shotInfo.saveMethod=play.end.saveMethod;
            if(play.end.doubleSave)shotInfo.doubleSave=true;
            return;
        }
        // Офсайд уже проверен при передаче. VAR проверяет другие нарушения.
        if (!this.format.rolling && passer && kind !== 'corner' && isRealistic() && Math.random() < 0.018) {
            shotInfo.result = 'cancelled';
            this.stats.shots[side]--;
            this.stats.shotsOnTarget[side]--;
            this.stats.xg[side] = Math.max(0, this.stats.xg[side] - xg);
            const why = Math.random() < 0.5 ? 'игра рукой' : 'фол в атаке';
            Object.assign(play.end, { cancelled: 'var', reason: why });
            this.nextPossession = opp;
            this.pendingRestart = {type:'freekick',side:opp,location:{r:100-at.r,y:at.y}};
            this.log('var', side, `VAR: гол ${shooter.name} отменён — ${why}`, { player: shooter, outcome: 'cancel', reason: why });
            return;
        }
        shotInfo.assister = passer?.number ?? null;
        const note = { freekick: 'штрафной', corner: 'угловой', cross: 'навес' }[kind] || '';
        this.nextPossession = opp;
        this.goal(side, shooter, passer, note, xg, shotType, counter);
    }

    deflectShot(play, player, cause) {
        const { at } = play.end;
        const hit = play.end.contact || at;
        const flank = hit.y < 50 ? -1 : 1;
        const over = play.end.saveStyle === 'tip';
        const goesForward = over || Math.min(hit.y,100-hit.y) > 27 || Math.random() < .77;
        // До пересечения лицевой мяч уходит в сторону под углом к удару.
        const fmt=this.format||MATCH_FORMATS[11];
        const clearance=(fmt.goalWidth/2+.35)*100/fmt.wid;
        const outward=clamp(.24+Math.abs(hit.y-at.y)*.021+(play.end.flight?.pace||20)*.012,.25,1.3);
        const drift=clamp((100-hit.r)*fmt.len/fmt.wid*outward,1,16);
        const wide=Math.max(clearance,Math.abs(hit.y-50)+drift);
        const destination = goesForward ? {r:100,y:over?hit.y:clamp(50+flank*wide,1,99)}
            : { r: Math.min(98, hit.r + 6), y: flank < 0 ? 0 : 100 };
        this.ballOut(play, destination, otherSide(play.side), cause, player);
    }

    ballOut(play, at, lastSide, cause, player = null) {
        const side = play.side, opp = otherSide(side);
        const goalLine = at.r === 100;
        const restartSide = goalLine ? (lastSide === side ? opp : side) : otherSide(lastSide);
        const type = goalLine ? (restartSide === side ? 'corner' : 'goal-kick') : 'throw-in';
        const out = { type, side: restartSide, at, lastSide, lastTouch: player?.number, cause };
        play.out = out;
        if (type === 'corner') {
            const location = { r: 100, y: at.y < 50 ? 0 : 100 };
            this.stats.corners[side]++;
            this.pendingRestart = { ...out, location };
            this.log('corner', side, `Мяч за лицевой после ${cause} — угловой`, { cause, location, lastTouch: player });
        } else {
            if (type === 'goal-kick') {
                this.pendingRestart = { ...out, location: { r: 5, y: at.y < 50 ? 41 : 59 } };
            } else {
                this.pendingRestart = { ...out, location:{r:side === restartSide ? at.r : 100-at.r, y:at.y} };
            }
            this.nextPossession = restartSide;
            const text = type === 'goal-kick' ? (this.format.futsal?'Бросок от ворот':'Удар от ворот') :
                (this.format.kickIn?'Аут ногой':'Аут')+' после '+cause;
            this.log(type, restartSide, text, { cause, location: at, lastTouch: player });
        }
    }

    takeThrow(restart) {
        const {side,location} = restart;
        const field = this.sides[side].onPitch.filter(p=>p.position !== 'GK');
        const depth = p => side === 'team1' ? p.baseX : 100-p.baseX;
        const distance = p => Math.hypot(depth(p)-location.r,(p.baseY-location.y)*.66);
        field.sort((a,b)=>distance(a)-distance(b));
        const [taker,receiver] = field;
        if (!receiver) return;
        const target = {r:clamp(location.r + clamp(depth(receiver)-location.r+5,-7,11),3,97),
            y:location.y === 0 ? 13 : 87};
        const play = this.startPlay(side,'throw-in',[taker,receiver],target,null,[location,target]);
        play.restart = {...restart,taker:taker.number,receiver:receiver.number,kickIn:!!this.format.kickIn};
        this.nextPossession = side;
    }

    takeGoalKick(restart) {
        const { side, location } = restart;
        const s = this.sides[side], opposition = this.sides[otherSide(side)];
        const taker = s.onPitch.find(p => p.position === 'GK') ||
            s.onPitch.find(p => p.position === 'DEF') || s.onPitch[0];
        const available = s.onPitch.filter(p => p !== taker);
        if (!taker || !available.length) return;
        const short = available.filter(p => p.position === 'DEF');
        const outlet = available.filter(p => p.position === 'MID' || p.position === 'FWD');
        const pressed = opposition.style === 'pressing' || opposition.line === 'high';
        const long = outlet.length > 0 && (!short.length || Math.random() <
            clamp(.25 + (pressed ? .25 : 0) + (s.style === 'counter' ? .16 : s.style === 'possession' ? -.18 : 0), .06, .82));
        const pool = long ? outlet : short.length ? short : available;
        const receiver = weightedPick(pool, p => long
            ? (p.position === 'MID' ? 1.5 : 1) * clamp(1 + skillEdge(p,'hea') * .06,.5,1.6)
            : (1 + Math.abs(p.baseY - 50) / 30) / (1 + Math.abs(p.baseY - location.y) / 24));
        const target = { r: long ? (receiver.position === 'FWD' ? 55 : 44) : 18 + Math.random() * 6,
            y:clamp(receiver.baseY, 12, 88) };
        const play = this.startPlay(side,'goal-kick',[taker,receiver],target,null,[location,target]);
        play.restart = { ...restart, taker:taker.number, receiver:receiver.number, long, hand:!!this.format.futsal };
        this.nextPossession = side;
    }

    // Короткий ввод и вторая передача под удар. Адресат начинает
    // движение из глубины, за линией мяча. Удар решается уже при приёме.
    restartCombination(restart,taker) {
        const {side,type,location:at}=restart;
        const corner=type==='corner';
        if(restart.indirect || restart.noWall || !corner && (at.r<72 || at.r>92))return false;
        const field=this.sides[side].onPitch.filter(p=>p.position!=='GK'&&p!==taker);
        if(field.length<2)return false;
        const flank=at.y<50?-1:1;
        const relay=corner?{r:91,y:50+flank*36}:
            {r:Math.min(89,at.r+1),y:clamp(at.y-flank*10,20,80)};
        const box={r:corner?84:clamp(at.r+3,79,88),y:50+flank*(corner?7:4)};
        if(Math.hypot(box.r-relay.r,(box.y-relay.y)*.66)<5)box.y=50-flank*8;
        const partner=weightedPick(field,p=>this.creatorWeight(p)/(1+Math.abs(p.baseY-relay.y)*.06));
        const runner=weightedPick(field.filter(p=>p!==partner),p=>
            (p.position==='DEF'?.4:1)*Math.exp((footballProfile(p).finishing-75)*.045));
        if(!runner||!partner)return false;
        const play=this.startPlay(side,type,[taker,partner,runner],box,null,[at,relay,box]);
        play.restart={...restart,mode:'routine',taker:taker.number,receiver:runner.number,
            start:{r:Math.min(box.r-4,relay.r-1),y:box.y-flank*6}};
        this.log(corner?'delivery':'freekick',side,
            (corner?'Короткий угловой':'Розыгрыш штрафного')+' · '+taker.name+' → '+partner.name+' → '+runner.name,
            {player:taker,location:at,mode:'routine'});
        this.nextPossession=side;
        return true;
    }

    takeCorner(restart) {
        const { side } = restart;
        const taker = this.setPieceTaker(side, 'corner');
        if (!taker) return;
        if(isRealistic() && Math.random()<(this.format.futsal?.58:.19) && this.restartCombination(restart,taker))return;
        this.log('delivery', side, `Угловой подаёт ${taker.name}`, { player: taker, location: restart.location });
        this.crossRestart(restart, taker);
    }

    aerialDuel(runner,back,at) {
        if(!runner||!back)return null;
        const jump=p=>{
            const profile=footballProfile(p);
            const reading=isRealistic()?profile.reading-76:0;
            const lift=isRealistic()?profile.physical-76:0;
            const tired=clamp((92-(p.fitness??100))/80,0,1);
            const lane=Math.abs(p.baseY-at.y);
            const timing=clamp(.72+reading*.008-tired*.19-lane*.004,.19,.96);
            const height=clamp(1.92+lift*.006+skillEdge(p,'hea')*.011+timing*.28,1.81,2.52);
            return {height,timing,quality:skillEdge(p,'hea')+lift*.25+timing*15-tired*6};
        };
        const a=jump(runner),d=jump(back);
        const body=bodyPosition(runner,back,true);
        const pressure=clamp(.5+(d.quality-a.quality)*.018-body*.17,.06,.94);
        return {runner:runner.number,back:back.number,sign:back.baseY<at.y?-1:1,pressure,body,
            height:a.height,defenderHeight:d.height,attackTime:a.timing,defenseTime:d.timing};
    }

    headClearance(side,attack,duel,defender,at){
        const opp=otherSide(side);
        attack.aerial=duel;
        attack.end={type:'cleared',at,blocker:defender?.number,
            contact:{...at,height:(duel?.defenderHeight||1.88)*8}};
        if(!this.looseBall(attack,defender))this.nextPossession=opp;
        this.log('clearance',opp,defender?defender.name+' выносит мяч головой':'Защитники выносят мяч после подачи');
    }

    crossRestart(restart, taker) {
        const { side, type } = restart;
        const at = pickShotSpot(type, false);
        const header = Math.random() < (type === 'corner' ? 0.73 : 0.61);
        const shooter = this.pickShooter(side, type, at, header, false, taker);
        const opponent = otherSide(side);
        const backs = this.sides[opponent].onPitch.filter(p => p.position === 'DEF' || p.position === 'MID');
        const defender = weightedPick(backs, p => clamp(1 + skillEdge(p,'hea') * .07,.4,1.8)
            / (1 + Math.abs(at.y - p.baseY) / 18));
        const duel = this.aerialDuel(shooter,defender,at);
        const completion = clamp(0.37 + skillEdge(taker, 'pas') * 0.021 + (effRating(taker) - 75) * 0.004 + (.5-(duel?.pressure ?? .5))*.4, 0.23, 0.57);
        if (shooter && Math.random() < completion) {
            this.shot(side, type, [taker, shooter], at, header, false, restart, null, {aerial:duel});
        } else {
            const play = this.startPlay(side, type, [taker], restart.location);
            play.restart = { ...restart, taker: taker.number };
            this.headClearance(side,play,duel,defender,at);
        }
    }

    goal(side, scorer, assister, note = '', xg = null, shotType = null, counter = false) {
        this.nextPossession = otherSide(side);
        this.score[SIDE_KEY[side]]++;
        if(this.format.futsal&&this.sides[side].onPitch.length>this.sides[otherSide(side)].onPitch.length)
            this.restoreStrength(otherSide(side),true);
        setLegScore(this.match, this.leg, this.score);
        this.addStat(this.sides[side].team.id, scorer.number, 'goals');
        if (assister) this.addStat(this.sides[side].team.id, assister.number, 'assists');
        const parts = [`ГОЛ! ${scorer.name}`];
        // Угловой, штрафной: голевая передача — это подача, пишем кто подавал
        const delivery = { 'угловой': 'подача с углового', 'штрафной': 'подача со штрафного', 'навес': 'навес' }[note];
        const method = delivery
            ? ({ 'corner-header': 'головой', 'corner-volley': 'с лёта', 'freekick-header': 'головой', 'freekick-volley': 'ударом',
                'open-header': 'головой', 'open-volley': 'с лёта' }[shotType])
            : (note ? null : SHOT_TYPE_LABELS[shotType]);
        if (method) parts.push(this.play.end?.finish?REBOUND_NAMES[this.play.end.finish.mode].toLowerCase():method);
        const style = this.play.end?.flight?.style;
        if (style && !['header','volley'].includes(style)) parts.push(STRIKE_NAMES[style].toLowerCase());
        const foot = this.play.end?.foot;
        if (foot) parts.push(foot === 'left' ? 'левой ногой' : 'правой ногой');
        if (counter && shotType === 'open-header') parts.push('после контратаки');
        if (assister) parts.push(`${delivery || 'пас'}: ${assister.name}`);
        if (note && !delivery) parts.push(note);
        const play = this.play;
        const touches = attack => attack.points.flatMap((point, i) => {
            const origin=i===0&&attack.chain.length>1&&attack.restart?.location;
            const pos=origin&&attack.kind==='corner'?cornerSpot(this.format,origin.y):origin||point;
            const num = attack.move?.route[i].n ?? attack.chain[i];
            return pos ? [[num, Math.round(pos.r * 10) / 10, Math.round(pos.y * 10) / 10]] : [];
        });
        const path = touches(play);
        if(assister && play.chain.length===1 && this.lastPlay?.side===side){
            path.unshift(...touches(this.lastPlay).slice(0,-1));
        }
        if (play.move?.type === 'rebound' && this.lastPlay?.loose === play.move.loose) {
            const hit = play.move.loose.contact;
            const point = [null, hit.r, hit.y];
            const origin=this.lastPlay.origin || this.lastPlay;
            if (origin.end.type !== 'save') point.push(origin.end.blocker ?? 'post');
            path.unshift(...touches(origin), point);
        }
        this.log('goal', side, parts.join(' · '), { player: scorer, assister, xg, setPiece: delivery ? note : null, shotType, style, counter, path });
    }

    foul(victimSide, victim, at) {
        const side = otherSide(victimSide);
        const s = this.sides[side];
        const inside = inPenaltyArea(at);
        const offender = this.pickDefender(side, at, inside);
        if (!offender) return false;

        const play = this.play;
        play.end = { type: 'foul', offender: offender.number, victim: victim.number, at };
        this.planChallenge(play);
        if (play.chain.at(-1) === victim.number && play.kind === 'keep') {
            const touches = this.touches[victimSide][victim.number];
            if (touches?.length) touches[touches.length - 1] = [Math.round(at.r), Math.round(at.y)];
        }
        this.stats.fouls[side]++;
        this.halfFouls[side]++;
        const incident = this.log('foul', side, `Фол на ${victim.name} — нарушил ${offender.name}`+(this.format.futsal?` · за тайм ${this.halfFouls[side]}`:''), { player: offender, victim, location: at });

        const r = Math.random();
        if (r < 0.0025) this.sendOff(side, offender, 'Прямая красная карточка');
        else if (r < 0.17) {
            offender.yellow++;
            s.yellowed.add(offender.number);
            this.stats.yellowCards[side]++;
            this.addStat(s.team.id, offender.number, 'yellowCards');
            if (offender.yellow >= 2) this.sendOff(side, offender, 'Вторая жёлтая — удаление');
            else this.log('card-yellow', side, `Жёлтая карточка — ${offender.name}`, { player: offender });
        }

        if (inside) {
            this.log('penalty-awarded', victimSide, `Фол на ${victim.name} в штрафной — пенальти`, { player: victim, offender, location: at, incident });
            if (!this.format.rolling && isRealistic() && at.r < 86 && Math.random() < 0.20) {
                this.log('var', victimSide, 'VAR: фол был за пределами штрафной — назначен штрафной', { outcome: 'no-pen' });
                // Видео меняет место контакта только у линии штрафной. Смещение отражается в решении и показе стандарта.
                const reviewed = { r: 84.2, y: at.y };
                play.end.reviewedAt = reviewed;
                this.pendingRestart = { type: 'freekick', side: victimSide, location: reviewed, incident };
                return true;
            }
        }
        const noWall=this.format.futsal&&!inside&&this.halfFouls[side]>=6;
        if(noWall)this.log('comment',victimSide,'Накопленный фол №'+this.halfFouls[side]+' · удар без стенки');
        if(this.format.futsal && this.halfFouls[side]===5)
            this.log('comment',side,'Пятый фол за тайм · следующее такое нарушение вне штрафной — удар без стенки');
        // В последних 10 м атакующие могут выбрать место нарушения.
        // С острого угла выгоднее бить с центральной отметки.
        const x=(100-at.r)*this.format.len/100,z=(at.y-50)*this.format.wid/100;
        const preferSpot=x<10 && x>=6 && x*x+z*z<10*x;
        const location=noWall&&!preferSpot?{r:100-1000/this.format.len,y:50}:at;
        this.pendingRestart = { type: inside ? 'penalty' : 'freekick', side: victimSide, location, incident, noWall };
        return true;
    }

    freeKick(restart) {
        const { side, location: at } = restart;
        const dangerous = restart.noWall || !restart.indirect && at.r >= 66 && at.y >= 11 && at.y <= 89;
        const direct = restart.noWall || dangerous && at.r >= 74 && Math.abs(at.y - 50) <= 23 && Math.random() < 0.65;
        const nearby = this.sides[side].onPitch.filter(p=>p.position!=='GK');
        const depth = p => side === 'team1' ? p.baseX : 100-p.baseX;
        const range = p => Math.hypot(depth(p)-at.r,(p.baseY-at.y)*.66);
        nearby.sort((a,b)=>range(a)-range(b));
        const taker = dangerous ? this.setPieceTaker(side, direct ? 'direct' : 'delivery') : nearby[0];
        if (!taker) return;
        this.stats.freeKicks[side]++;
        if(dangerous && !direct && isRealistic() && Math.random()<(this.format.futsal?.6:.31)
            && this.restartCombination(restart,taker))return;
        const mode = direct ? 'direct' : dangerous ? 'cross' : 'short';
        const kick = { ...restart, mode };
        const description = { direct: 'бьёт по воротам', cross: 'подаёт в штрафную', short: 'разыгрывает мяч коротко' };
        const label = restart.noWall?'Удар без стенки':restart.indirect ?
            (this.format.futsal?'Свободный за нарушение четырёх секунд':'Свободный после офсайда') : 'Штрафной';
        this.log('freekick', side, `${label} — ${taker.name} ${description[mode]}`, { player: taker, location: at, incident: restart.incident, mode });
        if (mode === 'cross') {
            this.crossRestart(kick, taker);
            return;
        }
        if (!direct && nearby[1]) {
            const receiver = nearby[1];
            const to = {r:clamp(at.r+clamp(depth(receiver)-at.r+5,4,12),2,97),
                y:clamp(at.y+clamp(receiver.baseY-at.y,-10,10),3,97)};
            const play = this.startPlay(side,'freekick',[taker,receiver],to,null,[at,to]);
            play.restart = {...kick,taker:taker.number,receiver:receiver.number};
            this.nextPossession = side;
            return;
        }
        const play = this.startPlay(side, 'freekick', [taker], at);
        play.restart = { ...kick, taker: taker.number };
        if (!direct) return;
        const gk = this.goalkeeper(otherSide(side));
        // Прямой удар
        this.stats.shots[side]++;
        const xg = restart.noWall?.33:clamp(0.035 + shotXg(at.r, at.y) * 0.65, 0.035, 0.13);
        this.stats.xg[side] += xg;
        const pOnTarget = clamp(0.3 + (effRating(taker) - 80) * 0.003 + skillEdge(taker, 'sho') * 0.012, 0.18, 0.48);
        const keeperRating = gk ? effRating(gk) : 75;
        const conversion = clamp(0.14 + (effRating(taker) - keeperRating) * 0.002 + skillEdge(taker, 'sho') * 0.004 - skillEdge(gk, 'ref') * 0.003, 0.07, 0.25);
        const flight = strikePlan(taker, gk, at, {direct:true,noWall:restart.noWall,format:this.format,wet:['rain','storm'].includes(this.weather)});
        const pGoal = restart.noWall?clamp(.33+(effRating(taker)-keeperRating)*.005,.20,.49):clamp(flight.accuracy * flight.difficulty * pOnTarget * conversion * clamp(xg / 0.07, 0.45, 1.8) * WEATHER[this.weather].goals, 0.005, 0.12);
        const pSave = Math.max(0, (restart.noWall?.78:pOnTarget) - pGoal);
        const pWall = restart.noWall?0:clamp(0.34 - Math.abs(at.y - 50) * 0.003 - skillEdge(taker, 'sho') * 0.004, 0.2, 0.46);
        const u = Math.random();
        const result = u < pGoal ? 'goal' : (u < pGoal + pSave ? 'save' : (u < pGoal + pSave + pWall ? 'wall' : 'off'));
        const shotType = shotTypeFor('direct-freekick', at);
        const foot = setPieceFoot(taker, at.y);
        this.shotLog.push({ side, minute: this.minute, r: at.r, y: at.y, xg, result: result === 'wall' ? 'blocked' : result, freekick: true, shotType, foot, style:flight.style,
            player:taker.number,name:taker.name,keeper:gk?gk.number:null,pace:flight.pace });
        if (result === 'goal') {
            this.stats.shotsOnTarget[side]++;
            play.end = { type: 'goal', shooter: taker.number, at, xg, fk: true, shotType, foot, flight };
            this.nextPossession = otherSide(side);
            this.goal(side, taker, null, 'прямой штрафной', xg, shotType);
        } else if (result === 'save') {
            this.stats.shotsOnTarget[side]++;
            play.end = { type: 'save', shooter: taker.number, keeper: gk ? gk.number : null, at, xg, fk: true, shotType, foot, flight };
            this.saveShot(play, gk, taker);
            this.shotLog.at(-1).saveStyle = play.end.saveStyle;
        } else if (result === 'wall') {
            const blocker = this.pickDefender(otherSide(side), at);
            const distance=Math.hypot((100-at.r)*this.format.len/100,(50-at.y)*this.format.wid/100);
            const fraction=Math.min(.95,this.format.wall/distance);
            const contact = { r: at.r + (100 - at.r) * fraction, y: at.y + (50 - at.y) * fraction, height: 12 };
            play.end = { type: 'wall', blocker: blocker?.number, contact, shooter: taker.number, at, xg, fk: true, shotType, foot, flight };
            this.log('shot-off', side, `${taker.name} бьёт в стенку`, { player: taker, blocker, xg });
            this.shotLog.at(-1).blocker = blocker?.number;
            if (!this.looseBall(play, taker)) this.nextPossession = otherSide(side);
        } else {
            play.end = { type: 'off', shooter: taker.number, at, xg, fk: true, shotType, foot, flight };
            const miss=missedStrike(flight,this.format);
            this.shotLog.at(-1).over=miss.over;
            this.log('shot-off',side,taker.name+' бьёт со штрафного '+(miss.over?'выше ворот':'мимо ворот'),{player:taker,xg});
            this.ballOut(play,miss,side,'удара мимо',taker);
        }
    }

    penaltyKick(restart) {
        const { side, incident } = restart;
        if (incident?.type !== 'foul' || incident.side !== otherSide(side) || !inPenaltyArea(incident.location)) return;
        const taker = this.setPieceTaker(side, 'penalty');
        if (!taker) return;
        const gk = this.goalkeeper(otherSide(side));
        this.stats.shots[side]++;
        const play = this.startPlay(side, 'penalty', [taker], { r: this.format.penalty, y: 50 });
        play.restart = { ...restart, taker: taker.number };
        this.nextPossession = otherSide(side);
        const foot = setPieceFoot(taker, 50);
        const PEN_XG = 0.76;
        this.stats.xg[side] += PEN_XG;
        const shotInfo = { side, minute: this.minute, r: this.format.penalty, y: 50, xg: PEN_XG, result: "pen-miss", penalty: true, foot, shotType: 'penalty', player: taker.number, name: taker.name, keeper: gk ? gk.number : null };
        this.shotLog.push(shotInfo);
        const penSkill = (skillEdge(taker, 'sho') - 4) * 0.003 - skillEdge(gk, 'ref') * 0.003;
        if (Math.random() < clamp(0.76 + (effRating(taker) - effRating(gk)) * 0.005 + penSkill, 0.6, 0.92)) {
            this.stats.shotsOnTarget[side]++;
            shotInfo.result = 'pen-goal';
            play.end = { type: 'penalty-goal', taker: taker.number, foot, shotType: 'penalty' };
            this.goal(side, taker, null, 'с пенальти', PEN_XG, 'penalty');
        } else {
            const roll = Math.random();
            const outcome = roll < 0.64 && gk.number != null ? 'save' : roll < 0.83 ? 'off' : 'post';
            const description = { save: `${gk.name} отражает удар`, off: 'мимо ворот', post: 'штанга' };
            if (outcome === 'save') this.stats.shotsOnTarget[side]++;
            shotInfo.outcome = outcome;
            play.end = { type: 'penalty-miss', taker: taker.number, foot, shotType: 'penalty', outcome };
            this.log('penalty-miss', side, `Пенальти не забит — ${taker.name}, ${description[outcome]}`, { player: taker, outcome });
            if (outcome === 'off') this.ballOut(play, {r:100, y:Math.random() < .5 ? 35 : 65}, side, 'удара мимо', taker);
        }
    }

    // Протокол игры в самом матче (сохраняется): голы с авторами и передачами, удаления, лучший игрок.
    // s: 1 — team1, 2 — team2; в паре из двух матчей у каждой записи свой leg.
    recordProtocol(motm) {
        const m = this.match;
        const leg = this.leg;
        const side = s => (s === 'team1' ? 1 : 2);
        m.goals = (m.goals || []).filter(g => g.leg !== leg);
        m.reds = (m.reds || []).filter(r => r.leg !== leg);
        m.motms = (m.motms || []).filter(x => x.leg !== leg);
        this.events.forEach(e => {
            if (e.type === 'goal') {
                e.protocolGoal = { leg, min: e.minute, s: side(e.side), p: e.player?.name || '', a: e.assister?.name || null,
                    pen: e.shotType === 'penalty', sp: e.setPiece || null, type: e.shotType || null, style:e.style,
                    counter: !!e.counter, xg: e.xg != null ? Math.round(e.xg * 100) / 100 : null,
                    ...(e.plus ? { plus: e.plus } : {}), path: e.path };
                m.goals.push(e.protocolGoal);
            }
            if (e.type === 'card-red') m.reds.push({ leg, min: e.minute, s: side(e.side), p: e.player?.name || '', ...(e.plus ? { plus: e.plus } : {}) });
        });
        if (motm) m.motms.push({ leg, s: side(motm.side), p: motm.name, r: motm.rating });
    }

    // Матч в карточку каждого сыгравшего: соперник, счёт, оценка, голы, передачи, карточки
    recordPlayerLogs(ratings, motm, chances) {
        const m = this.match;
        const stage = (m.roundName || '') + (m.legs === 2 ? ` · ${this.leg}-й матч` : '');
        const count = (side, key) => {
            const c = new Map();
            this.events.forEach(e => { if (e.type === 'goal' && e.side === side && e[key]) c.set(e[key].number, (c.get(e[key].number) || 0) + 1); });
            return c;
        };
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side], opp = this.sides[otherSide(side)];
            const goals = count(side, 'player'), assists = count(side, 'assister');
            const my = this.score[SIDE_KEY[side]], their = this.score[SIDE_KEY[otherSide(side)]];
            const reds = new Set(s.sentOff.map(p => p.number));
            ratings.filter(r => r.side === side).forEach(r => recordPlayerMatch(s.team.id, r.number, {
                st: stage, opp: opp.team.name, oppId: opp.team.id, home: side === 'team1', sc: `${my}:${their}`,
                res: my > their ? 'W' : (my < their ? 'L' : 'D'), rt: r.rating,
                g: goals.get(r.number) || 0, a: assists.get(r.number) || 0,
                y: s.yellowed.has(r.number) ? 1 : 0, r: reds.has(r.number),
                motm: !!(motm && motm.side === side && motm.number === r.number), cup: !!m.cup
            }, chances[side].get(r.number) || {}));
        });
    }

    // Статистика игроков: кубковые голы — в отдельную таблицу кубка
    addStat(teamId, number, field) {
        if (this.match.cup) addCupStat(teamId, number, field);
        else addPlayerStat(teamId, number, field);
    }

    // Учитываем состоявшиеся удары и последний пас перед каждым из них.
    playerChances() {
        const chances = { team1: new Map(), team2: new Map() };
        const entry = (side, number) => {
            const players = chances[side];
            if (!players.has(number)) players.set(number, { shots: 0, onTarget: 0, goals: 0, created: 0, xg: 0, xa: 0 });
            return players.get(number);
        };
        for (const shot of this.shotLog) {
            if (shot.result === 'cancelled') continue;
            const shooter = entry(shot.side, shot.player);
            const goal = shot.result === 'goal' || shot.result === 'pen-goal';
            shooter.shots++;
            shooter.onTarget += Number(goal || shot.result === 'save' || shot.outcome === 'save');
            shooter.goals += Number(goal);
            shooter.xg += shot.xg;
            if (shot.creator == null) continue;
            const creator = entry(shot.side, shot.creator);
            creator.created++;
            creator.xa += shot.xg;
        }
        return chances;
    }

    chanceLines(chances = this.playerChances()) {
        return ['team1', 'team2'].map(side => {
            const s = this.sides[side];
            return [...s.onPitch, ...s.subbedOff, ...s.sentOff].map(p => {
                const row = chances[side].get(p.number);
                // Номер, имя и поля PLAYER_CHANCE_FIELDS в фиксированном порядке.
                return [p.number, p.name, ...PLAYER_CHANCE_FIELDS.map(k => Math.round((row?.[k] || 0) * 10000) / 10000)];
            });
        });
    }

    // ----- Оценки игроков за матч (3–10), как в спортивных приложениях -----
    // Голы, передачи, качество ударов (xG), сейвы, пропущенные, «сухарь», карточки, результат команды
    playerRatings(chances = this.playerChances()) {
        const out = [];
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side], opp = otherSide(side);
            const my = this.score[SIDE_KEY[side]], their = this.score[SIDE_KEY[opp]];
            const result = my > their ? 0.3 : (my < their ? -0.3 : 0);
            const seen = new Set();
            [...s.onPitch, ...s.subbedOff, ...s.sentOff].forEach(p => {
                if (seen.has(p.number)) return;
                seen.add(p.number);
                const mine = e => e.side === side && e.player && e.player.number === p.number;
                let r = 6.3 + result;
                this.events.forEach(e => {
                    if (e.type === 'goal' && mine(e)) r += e.shotType === 'penalty' ? 0.6 : 1.0;
                    if (e.type === 'goal' && e.side === side && e.assister && e.assister.number === p.number) r += 0.6;
                    if (e.type === 'card-yellow' && mine(e)) r -= 0.3;
                    if (e.type === 'card-red' && mine(e)) r -= 1.5;
                });
                const row = chances[side].get(p.number);
                if (row) r += row.xg * 1.2 + (row.onTarget - row.goals) * 0.08 + Math.min(0.7, row.created * 0.08 + row.xa * 0.45);
                this.shotLog.forEach(sh => {
                    if (sh.side === opp && sh.keeper === p.number && p.position === 'GK') {
                        if (sh.result === 'save' || sh.outcome === 'save') r += 0.3;
                        if (sh.result === 'goal' || sh.result === 'pen-goal') r -= 0.4;
                    }
                });
                if (p.position === 'GK' && their === 0) r += 0.6;
                if (p.position === 'DEF') r += their === 0 ? 0.4 : -0.2 * their;
                if (p.position === 'MID' && their === 0) r += 0.1;
                if (p.position === 'FWD' && !row?.shots && !row?.created) r -= 0.2;
                r += ((p.number * 37 + (side === 'team1' ? 11 : 23)) % 9 - 4) * 0.05; // небольшой разброс «по игре»
                out.push({ side, number: p.number, name: p.name, position: p.position, rating: Math.round(clamp(r, 3, 10) * 10) / 10 });
            });
        });
        return out;
    }

    // Лучший игрок матча: высшая оценка, при равенстве — из победившей команды
    manOfTheMatch(ratings = this.playerRatings()) {
        const { t1, t2 } = this.score;
        const winner = t1 > t2 ? 'team1' : (t2 > t1 ? 'team2' : null);
        return [...ratings].sort((a, b) => b.rating - a.rating || (b.side === winner) - (a.side === winner))[0] || null;
    }

    sendOff(side, player, text) {
        const s = this.sides[side];
        s.onPitch = s.onPitch.filter(p => p !== player);
        s.sentOff.push(player);
        if(this.format.futsal)this.exclusions[side].push({until:this.minute+2,player});
        player.banLen = /Вторая жёлтая/.test(text) ? 1 : rollRedBan(); // прямая красная — 1–3 матча
        this.stats.redCards[side]++;
        this.addStat(s.team.id, player.number, 'redCards');
        this.log('card-red', side, `${text} — ${player.name}`, { player, lineupChanged: true });
        this.passArmband(side, player);

        // Удалён вратарь: выпускаем запасного вместо полевого игрока
        if (player.position === 'GK') {
            const benchGk = s.bench.find(p => p.position === 'GK');
            const victim = [...s.onPitch].filter(p => p.position !== 'GK').sort((a, b) => a.rating - b.rating)[0];
            if (benchGk && victim && (this.format.rolling||s.subsUsed < MAX_SUBS)) this.substitute(side, victim, benchGk, 'вынужденная');
        }
        // Тренер перестраивает команду в меньшинстве (убирает нападающего из схемы)
        if (this.isAI(side) && s.onPitch.length >= 7) {
            this.reshape(side, s.formation, `«${s.team.name}» перестраивается в меньшинстве`);
        }
    }

    restoreStrength(side,conceded=false){
        const s=this.sides[side],queue=this.exclusions[side];
        while(queue.length&&(conceded||queue[0].until<=this.minute)){
            const out=queue[0].player;
            const sub=s.bench.find(p=>p.natPos!=='GK'&&!s.injured.has(p.number)&&isAvailable(p));
            if(!sub||s.onPitch.length>=this.format.size)break;
            queue.shift();
            s.bench=s.bench.filter(p=>p!==sub);
            s.subbedOff=s.subbedOff.filter(p=>p.number!==sub.number);
            s.appeared.add(sub.number);
            const pos=out.position==='GK'?'DEF':out.position;
            s.onPitch.push({...sub,position:pos,baseX:out.baseX,baseY:out.baseY,x:50,y:98,cameOn:this.minute});
            this.reshape(side,s.formation);
            this.log('comment',side,'Численный состав восстановлен · '+sub.name,{lineupChanged:true});
            if(conceded)break;
        }
    }

    canSubstitute(side, out, reserve) {
        const s = this.sides[side];
        if (this.isOver || (!this.format.rolling&&s.subsUsed >= MAX_SUBS) || !s.onPitch.includes(out) || !s.bench.includes(reserve)) return false;
        // appeared хранит и заменённых, и удалённых до конца матча, включая дополнительное время.
        if ((!this.format.rolling&&s.appeared.has(reserve.number)) || s.sentOff.some(p=>p.number===reserve.number) || s.injured.has(reserve.number) || !isAvailable(reserve)) return false;
        if (reserve.natPos === 'GK') return out.position === 'GK' || !s.onPitch.some(p => p.position === 'GK');
        return out.position !== 'GK';
    }

    substitute(side, out, inPlayer, reason = '') {
        const s = this.sides[side];
        const idx = s.onPitch.indexOf(out);
        if (!this.canSubstitute(side, out, inPlayer)) return false;
        const fresh = { ...inPlayer, cameOn: this.minute, yellow: inPlayer.yellow||0, x: out.x, y: out.y, baseX: out.baseX, baseY: out.baseY };
        // Выходящий занимает позицию ушедшего (вратарь — всегда в ворота)
        fresh.position = inPlayer.natPos === 'GK' ? 'GK' : (out.position === 'GK' ? 'DEF' : out.position);
        if (fresh.position === 'GK') {
            // Запасной вратарь встаёт в ворота, а не на место ушедшего полевого
            fresh.baseX = side === 'team2' ? 92 : 8;
            fresh.baseY = 50;
        }
        s.onPitch[idx] = fresh;
        s.bench = s.bench.filter(p => p !== inPlayer);
        if(this.format.rolling){
            s.subbedOff=s.subbedOff.filter(p=>p.number!==inPlayer.number);
            s.lastRotation=this.minute;
            if(!s.injured.has(out.number)&&isAvailable(out)){
                // Не переносим DOM-узел и скорость предыдущей смены на скамейку.
                const {el,vx,vy,tx,ty,...rest}=out;
                s.bench.push({...rest,position:out.natPos,restSince:this.minute});
            }
        }
        s.subbedOff.push(out);
        s.subsUsed++;
        s.appeared.add(fresh.number);
        this.stats.substitutions[side].push({ out: out.name, in: fresh.name, minute: this.minute });
        this.log('substitution', side, `Замена${reason ? ' (' + reason + ')' : ''}: ${out.name} → ${fresh.name}`, { lineupChanged: true, out: { number: out.number, name: out.name }, sub: { number: fresh.number, name: fresh.name } });
        this.passArmband(side, out);
        return true;
    }

    // Капитан ушёл с поля (замена, удаление) — повязка переходит самому опытному из оставшихся
    passArmband(side, leaving) {
        const s = this.sides[side];
        if (!leaving || s.captain !== leaving.number || !s.onPitch.length) return;
        const next = autoCaptain(s.onPitch);
        if (next == null || next === leaving.number) return;
        s.captain = next;
        const p = s.onPitch.find(x => x.number === next);
        if (p) this.log('comment', side, `Капитанская повязка у нового игрока: ${p.name}`, { lineupChanged: true });
    }

    bestBenchFor(side, out) {
        const bench = this.sides[side].bench.filter(p => p.position !== 'GK');
        const slot = [out.position, side === 'team1' ? out.baseX : 100 - out.baseX, side === 'team1' ? out.baseY : 100 - out.baseY];
        const natural = bench.filter(p => (p.natPos || p.position) === out.position);
        const adjacent = bench.filter(p => out.position === 'MID' || (p.natPos || p.position) === 'MID');
        const options = natural.length ? natural : adjacent.length ? adjacent : bench;
        return options.sort((a, b) => compareLineupCandidates(a, b, slot))[0] || null;
    }

    // События конца минуты обрабатываются до показа эпизода на поле.
    inAction(p) {
        if (this.pendingShot || this.pendingSpill || this.pendingRebound) return true;
        const play = this.play;
        if (!play) return false;
        // Сейв и добивание записываются одним клипом. Между этими
        // касаниями нет остановки даже для игрока вне штрафной.
        if (play.move?.type === 'rebound') return true;
        if (play.overload && (p.side===play.side ? play.overload.runs : play.overload.backs).some(q=>q.n===p.number)) return true;
        if (play.link?.some(q=>q.n===p.number) && p.side===play.side) return true;
        if (p.side!==play.side && (play.distribution?.to.n===p.number || play.turnover?.n===p.number)) return true;
        if (play.aerial && (play.side === p.side ? play.aerial.runner : play.aerial.back) === p.number) return true;
        if (play.side !== p.side && play.move?.jockey?.n === p.number) return true;
        if (play.loose?.side === p.side && play.loose.player === p.number) return true;
        if (play.loose?.rival?.side === p.side && play.loose.rival.n === p.number) return true;
        if (play.build?.some(l => p.side === play.side ? l.support?.n === p.number :
            l.marker?.n === p.number || l.cover?.n === p.number)) return true;
        if (play.side !== p.side && (play.move?.cover?.n === p.number || play.move?.feint?.guard === p.number || play.press?.outlet?.n === p.number)) return true;
        if (p.side === play.side) return play.chain.includes(p.number) || play.move?.runner === p.number || play.move?.support?.n === p.number
            || play.end?.player === p.number || play.press?.first === p.number || play.press?.cover === p.number;
        if ((play.run || play.move?.run)?.backs.some(q => q.n === p.number)) return true;
        return [play.control?.marker, play.move?.marker, play.move?.shadow, play.end?.defender, play.end?.blocker, play.end?.offender].includes(p.number);
    }

    injury(side) {
        const s = this.sides[side];
        const field = s.onPitch.filter(p => p.position !== 'GK' && !s.injured.has(p.number) && !this.inAction(p));
        if (!field.length) return;
        // Уставшие травмируются чаще
        const player = weightedPick(field, p => 1 + (100 - (p.fitness ?? 100)) / 25);
        const inj = rollInjury();
        s.injured.set(player.number, inj);
        const note = inj.matches >= 6 ? ' Похоже, надолго.' : '';
        this.log('injury', side, `${player.name} травмирован (${inj.type}) — пропустит ${matchesWord(inj.matches)}.${note}`, { player, injury: inj });
        const replacement = this.bestBenchFor(side, player);
        if (!(replacement && this.substitute(side, player, replacement, 'травма'))) {
            player.fitness = Math.min(player.fitness ?? 100, 25); // замен не осталось — доигрывает через боль
        }
    }

    // Тренеры делают 3-5 замен во втором тайме, в первую очередь меняя уставших
    aiSubstitutions() {
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side];
            if (!s.autoSubs) return;
            if(this.format.rolling){
                const futsal=this.format.futsal,shift=futsal?3:this.format.size===7?6:8;
                if(this.minute<shift||this.minute>=this.maxMinute||this.pendingRestart||this.pendingShot)return;
                const since=this.minute-(s.lastRotation||0);
                if(since<(futsal?1:2)||since<shift&&Math.random()>(futsal?.52:.32))return;
                const out=s.onPitch.filter(p=>p.position!=='GK'&&!this.inAction(p)&&this.minute-(p.cameOn||0)>=shift).sort((a,b)=>a.fitness-b.fitness||(a.cameOn||0)-(b.cameOn||0))[0];
                if(out){
                    // Сначала восстановившиеся игроки с подходящей позицией.
                    const options=s.bench.filter(p=>this.canSubstitute(side,out,p)&&this.minute-(p.restSince??-shift)>=(futsal?2:3));
                    const score=p=>p.fitness+(p.natPos===out.position?6:0)+p.rating*.21+Math.min(5,(this.minute-(p.restSince||0))*.26);
                    const sub=options.sort((a,b)=>score(b)-score(a))[0];
                    if(sub&&sub.fitness>=out.fitness-.5)this.substitute(side,out,sub,'ротация');
                }
                return;
            }
            if (this.minute < 55 || s.subsUsed >= MAX_SUBS) return;
            const chance = s.subsUsed < 3 ? 0.11 : (this.minute > 70 ? 0.065 : 0);
            if (Math.random() >= chance) return;
            const candidates = s.onPitch.filter(p => p.position !== 'GK' && p.cameOn == null
                && !this.inAction(p));
            if (!candidates.length) return;
            const margin = this.scoreMargin(side);
            const need = margin < 0 ? 'FWD' : margin > 0 ? 'DEF' : 'MID';
            const tacticalSub = isRealistic() && this.isAI(side) && this.minute >= 65;
            // Выбираем пару с учётом свежести, позиции и качества замены.
            const options = candidates.map(out => {
                const replacement = this.bestBenchFor(side, out);
                if (!replacement) return null;
                const gain = effectiveRating(replacement, out.position, out.baseY) - effectiveRating(out, out.position);
                const fresh = replacement.fitness - out.fitness;
                const tactical = tacticalSub && out.position === need ? 2 : 0;
                const rest = out.position === 'FWD' ? 1.4 : out.position === 'MID' ? 0.8 : 0;
                const priority = gain + 0.12 * fresh + rest + tactical + (out.yellow ? 1.5 : 0);
                return { out, replacement, priority };
            }).filter(option => option && option.priority > -4);
            const change = weightedPick(options, option => Math.exp(option.priority * 0.36));
            if (change) this.substitute(side, change.out, change.replacement);
        });
    }

    aggregateTied() {
        const m = this.match;
        if(m.world)return this.score.t1+(m.world.carry||0)===this.score.t2;
        if (m.legs === 2) return m.leg1.t1 + this.score.t1 === m.leg1.t2 + this.score.t2;
        return this.score.t1 === this.score.t2;
    }

    endOfPeriod() {
        if (this.phase === 'regular' && this.allowExtraTime && this.aggregateTied()) {
            this.phase = 'extra';
            this.maxMinute = this.format.fullTime;
            if(this.format.futsal)this.breaks={team1:'used',team2:'used'};
            this.extraKick = this.periodKick = Math.random() < 0.5 ? 'team1' : 'team2';
            this.log('half', null, 'Ничья — назначено дополнительное время');
            return;
        }
        this.finish();
    }

    finish() {
        if (this.isOver) return;
        if (this.phase === 'extra') this.match.extraTime = true;
        this.isOver = true;
        this.phase = 'over';
        setLegScore(this.match, this.leg, this.score);
        // Оценки за матч — в форму игроков; результат — в мораль
        const chances = this.playerChances();
        const ratings = this.playerRatings(chances);
        const motm = this.manOfTheMatch(ratings);
        (this.match.chanceLines ||= {})[this.leg] = this.chanceLines(chances);
        this.recordProtocol(motm);
        this.recordPlayerLogs(ratings, motm, chances);
        const strengths = { team1: this.strength('team1'), team2: this.strength('team2') };
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side];
            s.appeared.forEach(num => this.addStat(s.team.id, num, 'matches'));
            // Свежесть, восстановление, дисквалификации, форма и мораль — в состав команды
            const all = [...s.onPitch, ...s.subbedOff, ...s.sentOff];
            const endFitness=new Map(all.map(p=>[p.number,p.fitness]));
            // На скамейке после обратной замены игрок продолжает восстанавливаться.
            if(this.format.rolling)for(const p of s.bench)if(s.appeared.has(p.number))endFitness.set(p.number,p.fitness);
            const my = this.score[SIDE_KEY[side]], their = this.score[SIDE_KEY[otherSide(side)]];
            const goals = new Map();
            this.events.forEach(e => { if (e.type === 'goal' && e.side === side && e.player) goals.set(e.player.number, (goals.get(e.player.number) || 0) + 1); });
            s.newBans = applyPostMatch(s.team, {
                served: s.served,
                endFitness,
                redCards: new Map(s.sentOff.map(p => [p.number, p.banLen || 1])),
                yellowCards: s.yellowed,
                ratings: new Map(ratings.filter(r => r.side === side).map(r => [r.number, r.rating])),
                result: my > their ? 'W' : (my < their ? 'L' : 'D'),
                margin: Math.abs(my - their),
                underdog: strengths[otherSide(side)] - strengths[side] >= 4,
                goals,
                motm: motm && motm.side === side ? motm.number : null,
                injuries: s.injured
            });
            if (isRealistic()) captainInfluence(getSquad(s.team), s.captain); // настроение капитана — всей раздевалке
        });
        this.match.currentLeg = this.match.legs === 2 && this.leg === 1 ? 2 : this.leg;
        try { newsFromSim(this); } catch (e) { /* новости не должны ломать матч */ }
    }

    runToEnd() {
        while (!this.isOver) this.step();
        return this;
    }
}

// ----- Результат, победитель -----
function needsShootout(m) {
    const agg = m.aggregateScore;
    if(m.world)return m.world.ko&&!m.world.prefer&&agg.t1+(m.world.carry||0)===agg.t2;
    return m.stage === 'playoff' && agg.t1 === agg.t2;
}

function winnerByScore(m) {
    const agg = m.aggregateScore;
    if(m.world?.prefer&&agg.t1+(m.world.carry||0)===agg.t2)
        return m.world.prefer===m.team1.name?m.team1:m.team2;
    if(m.world?.carry){
        const margin=agg.t1-agg.t2+m.world.carry;
        return margin>0?m.team1:margin<0?m.team2:null;
    }
    return agg.t1 > agg.t2 ? m.team1 : (agg.t2 > agg.t1 ? m.team2 : null);
}

// Прогоняет все оставшиеся игры матча. Возвращает симуляцию последней игры.
function simulateRemainingLegs(m) {
    let sim = null;
    const lastLeg = m.legs === 2 ? 2 : 1;
    for (let leg = m.legs === 2 ? m.currentLeg : 1; leg <= lastLeg; leg++) {
        sim = new MatchSimulation(m, leg).runToEnd();
        m.lastSims = (m.lastSims || []).concat(sim);
    }
    return sim;
}

// ----- Серия пенальти -----
// Удар за ударом: направление удара и прыжок вратаря. Если направления не заданы — выбираются случайно.
// Бьют игроки, оставшиеся на поле (лучшие — первыми).
const KICK_DIRS = ['left', 'center', 'right'];
const KICK_DIR_LABELS = { left: '← влево', center: '↑ по центру', right: 'вправо →' };

function randomShotDir() {
    const r = Math.random();
    return r < 0.4 ? 'left' : (r < 0.6 ? 'center' : 'right');
}

function randomDiveDir() {
    const r = Math.random();
    return r < 0.45 ? 'left' : (r < 0.55 ? 'center' : 'right');
}

class Shootout {
    constructor(m, sim) {
        this.match = m;
        const onPitchOf = side => sim ? sim.sides[side].onPitch : [];
        const takersFor = side => {
            const onPitch = onPitchOf(side);
            const first = assignedSetPiece(sim?.sides[side].setPieces, 'penalty');
            const field = onPitch.filter(p => p.position !== 'GK').sort((a, b) =>
                Number(b.number === first) - Number(a.number === first)
                || (isRealistic() ? setPieceAbility(b, 'penalty') - setPieceAbility(a, 'penalty') : 0));
            return [...field, ...onPitch.filter(p => p.position === 'GK')];
        };
        this.takers = { team1: takersFor('team1'), team2: takersFor('team2') };
        this.keepers = {
            team1: onPitchOf('team1').find(p => p.position === 'GK') || { name: 'вратарь', rating: 70 },
            team2: onPitchOf('team2').find(p => p.position === 'GK') || { name: 'вратарь', rating: 70 }
        };
        this.kicks = [];
        this.n = { team1: 0, team2: 0 };
        this.s = { team1: 0, team2: 0 };
        this.winner = null;
    }

    get isOver() { return !!this.winner; }

    nextSide() { return this.n.team1 === this.n.team2 ? 'team1' : 'team2'; }

    nextTaker() {
        const side = this.nextSide();
        const list = this.takers[side];
        return list[this.n[side] % Math.max(1, list.length)] || { name: '—', rating: 75 };
    }

    nextKeeper() { return this.keepers[otherSide(this.nextSide())]; }

    kick(shotDir = randomShotDir(), diveDir = randomDiveDir()) {
        if (this.winner) return null;
        const side = this.nextSide();
        const taker = this.nextTaker();
        const gk = this.nextKeeper();
        const skill = isRealistic() ? (effRating(taker) - effRating(gk)) * 0.005
            + (skillEdge(taker, 'sho') - skillEdge(gk, 'ref')) * 0.003 : 0;

        let scored, note;
        if (Math.random() < 0.05) { scored = false; note = 'мимо ворот'; }
        else if (shotDir === diveDir) {
            scored = Math.random() < clamp(0.3 + skill, 0.15, 0.5);
            note = scored ? 'вратарь угадал, но не достал' : 'вратарь угадал и отбил!';
        } else {
            scored = Math.random() < clamp(0.97 + skill, 0.85, 0.99);
            note = scored ? 'вратарь прыгнул не туда' : 'в штангу!';
        }

        this.n[side]++;
        if (scored) this.s[side]++;
        const kick = { side, team: (side === 'team1' ? this.match.team1 : this.match.team2).name, player: taker.name, keeper: gk.name, shotDir, diveDir, scored, note, number: this.n[side] };
        this.kicks.push(kick);
        this.checkWinner();
        return kick;
    }

    checkWinner() {
        const { n, s } = this;
        const m = this.match;
        if (n.team1 <= 5 && n.team2 <= 5) {
            if (s.team1 > s.team2 + (5 - n.team2)) this.winner = m.team1;
            else if (s.team2 > s.team1 + (5 - n.team1)) this.winner = m.team2;
        } else if (n.team1 === n.team2 && s.team1 !== s.team2) {
            this.winner = s.team1 > s.team2 ? m.team1 : m.team2;
        }
        if (!this.winner && this.kicks.length >= 60) this.winner = Math.random() < 0.5 ? m.team1 : m.team2;
    }

    result() {
        return { kicks: this.kicks, t1: this.s.team1, t2: this.s.team2, winner: this.winner };
    }
}

// Вся серия сразу (для автосимуляции и «быстрого результата»)
function computeShootout(m, sim) {
    const so = new Shootout(m, sim);
    while (!so.isOver) so.kick();
    return so.result();
}

function applyShootout(m, shootout) {
    m.penalties = { t1: shootout.t1, t2: shootout.t2, kicks: shootout.kicks };
}

// ----- Завершение матча (без UI) -----
function completeMatch(m, winner) {
    m.isFinished = true;
    m.winner = winner;
    m.lastSims = null; // симуляции больше не нужны
    if (m.stage==='friendly') return;
    try { if (typeof recordH2H === 'function') recordH2H(m, winner); } catch (e) { /* ignore */ }

    const agg = m.aggregateScore;
    const isDraw = agg.t1 === agg.t2;
    if (m.cup) {
        // Кубок: только форма команд, таблица лиги не меняется
        updateTeamForm(m.team1, agg.t1, agg.t2, isDraw ? null : winner === m.team1);
        updateTeamForm(m.team2, agg.t2, agg.t1, isDraw ? null : winner === m.team2);
        try { newsFromMatch(m, winner); } catch (e) { /* ignore */ }
        return;
    }
    updateTeamStats(m.team1, agg.t1, agg.t2, isDraw ? null : winner === m.team1);
    updateTeamStats(m.team2, agg.t2, agg.t1, isDraw ? null : winner === m.team2);

    if (hasHumans() && m.stage === 'playoff' && !m.isThirdPlace
        && !(m.roundIndex === 2 && hasThirdPlaceMatch())) {
        humanTeams().forEach(t => { if (m.involves(t) && winner !== t) markEliminated(t); });
    }
    try { newsFromMatch(m, winner); } catch (e) { /* ignore */ }
}

function autoSimulateMatch(m) {
    const sim = simulateRemainingLegs(m);
    let winner = winnerByScore(m);
    if (needsShootout(m)) {
        const shootout = computeShootout(m, sim);
        applyShootout(m, shootout);
        winner = shootout.winner;
    }
    m.isAutoSimulated = true;
    completeMatch(m, winner);
}

function* remainingSchedule(filter = () => true) {
    for(const m of state.matches)if(!m.isFinished && filter(m))yield m;
}

function autoSimulateAllRemainingMatches(filter) {
    for(const m of remainingSchedule(filter))autoSimulateMatch(m);
}

// ===== ПОГОДА =====
// Выбирается для каждого матча (в паре — для каждой игры) и сохраняется в нём.
// goals — множитель шанса забить, fouls — множитель фолов, tired — насколько быстрее устают.
const WEATHER = {
    clear:  { icon: '☀️', label: 'ясно, поле в идеальном состоянии', w: 34, goals: 1.0, fouls: 1.0, tired: 1.0 },
    cloudy: { icon: '⛅', label: 'облачно', w: 26, goals: 1.0, fouls: 1.0, tired: 1.0 },
    rain:   { icon: '🌧️', label: 'дождь, поле скользкое — больше ошибок', w: 16, goals: 0.93, fouls: 1.15, tired: 1.05 },
    storm:  { icon: '⛈️', label: 'ливень, вода на газоне — мяч вязнет', w: 5, goals: 0.82, fouls: 1.2, tired: 1.1 },
    snow:   { icon: '❄️', label: 'снег, оранжевый мяч — голов меньше', w: 5, goals: 0.8, fouls: 1.05, tired: 1.1 },
    wind:   { icon: '💨', label: 'сильный ветер — дальние удары непредсказуемы', w: 8, goals: 0.95, fouls: 1.0, tired: 1.0 },
    heat:   { icon: '🥵', label: 'жара — игроки быстрее устают', w: 6, goals: 1.03, fouls: 0.95, tired: 1.25 }
};

function rollWeather() {
    const list = Object.entries(WEATHER);
    let r = Math.random() * list.reduce((a, [, w]) => a + w.w, 0);
    return (list.find(([, w]) => (r -= w.w) <= 0) || list[0])[0];
}

function matchWeather(match, leg) {
    match.weather = match.weather || {};
    if (!match.weather[leg]) match.weather[leg] = prefs.weather ? rollWeather() : 'clear';
    return match.weather[leg];
}

// ===== ДВИЖОК МАТЧА =====
// Один поминутный движок для всего: живой матч, «быстрый результат» и автосимуляция
// прогоняют одну и ту же MatchSimulation — разница только в том, показываем ли мы минуты.
// Здесь нет работы с DOM.

// ----- Ростер команды (20 игроков: 11 в старте + 9 на скамейке) -----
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
    return real ?? 20 + Math.floor(hashString('age:' + teamName + playerName) * 12);
}

function buildBaseRoster(teamName, teamRating) {
    const key = `${teamName}|${teamRating}`;
    if (rosterCache[key]) return rosterCache[key];

    const origin = getTeamOrigin(teamName);
    const data = origin === 'national' ? NATIONS[teamName].squad
        : (typeof SQUADS !== 'undefined' && SQUADS[origin] && SQUADS[origin][teamName])
            || (typeof legendSquad === 'function' && legendSquad(teamName)) || fallbackPlayerNames[origin];
    const used = new Set();
    const unique = list => (list || []).filter(n => !used.has(n) && used.add(n));
    const lines = {};
    Object.keys(LINE_KEYS).forEach(pos => { lines[pos] = unique(data[LINE_KEYS[pos]]); });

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
    const roster = starters.map(p => withMeta({ ...p, number: number++, rating: rate(p, true), starter: true }));
    Object.keys(lineIndex).forEach(k => delete lineIndex[k]); // у скамейки своя нумерация по линиям
    roster.push(...benchPool.map(p => withMeta({ ...p, number: number++, rating: rate(p, false), starter: false })));
    applyNumberOverrides(teamName, roster);
    rosterCache[key] = roster;
    return roster;
}

// Свои номера из редактора: заданные — как указано, остальные получают свободные номера по порядку
function applyNumberOverrides(teamName, roster) {
    const nums = typeof PLAYER_NUMBER_OVERRIDES !== 'undefined' ? PLAYER_NUMBER_OVERRIDES[teamName] : null;
    if (!nums || !Object.keys(nums).length) return;
    const taken = new Set(), fixed = new Set();
    roster.forEach(p => {
        const n = Number(nums[p.name]);
        if (n >= 1 && n <= 99 && !taken.has(n)) { p.number = n; taken.add(n); fixed.add(p); }
    });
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
    const total = list.reduce((s, x) => s + weightFn(x), 0);
    let r = Math.random() * total;
    for (const x of list) { r -= weightFn(x); if (r <= 0) return x; }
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
    if (m.isFinal || m.isThirdPlace) return null;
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

// Откуда бьёт игрок: нападающие — из штрафной, полузащитники и защитники — чаще издали
function pickShotSpot(position, kind, counter) {
    const rnd = Math.random;
    let r;
    if (kind === 'corner' || kind === 'freekick') r = 87 + rnd() * 7;
    else if (kind === 'cross') r = 84 + rnd() * 10;
    else if (counter) r = 84 + rnd() * 11;
    else r = ({ FWD: 82 + rnd() * 13, MID: 74 + rnd() * 17, DEF: 73 + rnd() * 15 })[position] ?? 80 + rnd() * 12;
    const spread = clamp((100 - r) * 2.4, 16, 44); // вблизи ворот бьют по центру, издали — откуда угодно
    const y = 50 + (rnd() - 0.5) * spread;
    return { r: Math.round(r * 10) / 10, y: Math.round(y * 10) / 10 };
}

function shotTypeFor(kind, at, header = false, counter = false) {
    if (kind === 'penalty') return 'penalty';
    if (kind === 'direct-freekick') return 'direct-freekick';
    if (kind === 'corner') return header ? 'corner-header' : 'corner-volley';
    if (kind === 'freekick') return header ? 'freekick-header' : 'freekick-volley';
    if (header) return 'open-header';
    if (counter) return 'counter';
    if (at.r >= 88) return 'close-range';
    if (at.r >= 80) return 'medium-range';
    return 'long-range';
}

const SHOT_TYPE_LABELS = {
    'close-range': 'с близкой дистанции', 'medium-range': 'с линии штрафной', 'long-range': 'дальний удар',
    counter: 'после контратаки', 'open-header': 'головой после навеса', 'corner-header': 'головой после углового',
    'corner-volley': 'ударом после углового', 'freekick-header': 'головой после штрафного',
    'freekick-volley': 'ударом после подачи штрафного', 'direct-freekick': 'прямым ударом со штрафного', penalty: 'с пенальти'
};

const XG_MEAN = 0.11; // средний xG удара в этой модели (калибровка: общая результативность не меняется)

const SIDE_KEY = { team1: 't1', team2: 't2' };
const otherSide = side => side === 'team1' ? 'team2' : 'team1';

// ----- Симуляция одной игры -----
class MatchSimulation {
    constructor(match, leg = 1) {
        this.match = match;
        this.leg = leg;
        this.minute = 0;
        this.maxMinute = 90;
        this.plus = 0;               // добавленное время текущей минуты («45+2»)
        this.stoppageLeft = 0;
        this.stoppageDone = {};
        this.weatherShiftAt = Math.random() < 0.22 ? 50 + Math.floor(Math.random() * 30) : null; // погода может смениться во втором тайме
        this.phase = 'regular';      // regular | extra | over
        this.isOver = false;
        this.homeSide = getHomeSide(match, leg);
        this.score = { t1: 0, t2: 0 };
        this.attackingSide = 'team1';
        this.possessionTicks = { team1: 0, team2: 0 };
        this.events = [];
        this.newEvents = []; // события текущей минуты (есть и до первого шага — для смены тактики в паузе)
        // Доп. время возможно только в решающей игре плей-офф
        this.allowExtraTime = match.stage === 'playoff' && (match.legs === 1 || leg === 2)
            && !(state.settings.teamType === 'copa' && !state.settings.stageOnly && !match.isFinal);
        this.stats = {
            possession: { team1: 50, team2: 50 },
            shots: { team1: 0, team2: 0 },
            shotsOnTarget: { team1: 0, team2: 0 },
            corners: { team1: 0, team2: 0 },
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
        this.weather = matchWeather(match, leg);
        this.derby = typeof derbyTitle === "function" ? derbyTitle(match.team1, match.team2) : null; // дерби: накал, больше фолов
        const w = WEATHER[this.weather];
        this.log('weather', null, `${w.icon} Погода: ${w.label}`);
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
        const slots = FORMATIONS[squad.formation];
        const mirror = side === 'team2'; // team1 всегда слева, team2 справа

        const onPitch = [];
        squad.lineup.forEach((num, i) => {
            const p = byNum[num];
            if (!p) return;
            const [pos, sx, sy] = slots[i];
            const x = mirror ? 100 - sx : sx;
            onPitch.push({ ...p, position: pos, teamId: team.id, side, yellow: 0, x, y: sy, baseX: x, baseY: sy });
        });
        const inLineup = new Set(squad.lineup);
        const bench = players.filter(p => isAvailable(p) && !inLineup.has(p.number))
            .sort((a, b) => (a.position === 'GK' ? -1 : 0) - (b.position === 'GK' ? -1 : 0) || b.rating - a.rating)
            .filter((p, i, arr) => p.position !== 'GK' || arr.findIndex(x => x.position === 'GK') === i) // один запасной вратарь
            .slice(0, BENCH_SIZE)
            .map(p => ({ ...p, teamId: team.id, side, yellow: 0 }));

        const inXI = onPitch.length ? onPitch : players;
        const captain = squad.captain != null && inXI.some(p => p.number === squad.captain) ? squad.captain : autoCaptain(inXI);
        return {
            team, side, onPitch, bench,
            roles: { ...(squad.roles || {}) },
            setPieces: { ...(squad.setPieces || {}) },
            captain,
            style: STYLES[squad.style] ? squad.style : 'balance',
            formation: squad.formation,
            line: LINES[squad.line] ? squad.line : 'mid',
            coach: {},             // решения тренера по ходу матча (чтобы не повторять)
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
        if (!FORMATIONS[formation]) return false;
        let slots = FORMATIONS[formation].map(([pos, x, y]) => ({ pos, x, y }));
        const players = [...s.onPitch];
        for (const drop of ['FWD', 'MID', 'DEF']) {
            while (slots.length > players.length) {
                const idx = slots.map(sl => sl.pos).lastIndexOf(drop);
                if (idx === -1) break;
                slots.splice(idx, 1);
            }
        }
        const mirror = side === 'team2';
        const free = [...players];
        const take = (slot) => {
            free.sort((a, b) => effectiveRating(b, slot.pos) - effectiveRating(a, slot.pos));
            return free.shift();
        };
        // Вратарь — в ворота, затем защита, полузащита, атака
        ['GK', 'DEF', 'MID', 'FWD'].forEach(pos => {
            slots.filter(sl => sl.pos === pos).forEach(sl => {
                const p = pos === 'GK' ? (free.find(x => x.natPos === 'GK') || take(sl)) : take(sl);
                if (!p) return;
                if (free.includes(p)) free.splice(free.indexOf(p), 1);
                p.position = sl.pos;
                p.baseX = mirror ? 100 - sl.x : sl.x;
                p.baseY = sl.y;
            });
        });
        s.formation = formation;
        if (reason) this.log('tactic', side, `${reason}: ${formation}`, { lineupChanged: true });
        return true;
    }

    // Тренер меняет игру по ходу матча (только команды компьютера)
    aiCoach() {
        if (!isRealistic() || this.minute < 55) return;
        const m = this.match;
        const agg = m.legs === 2 && this.leg === 2
            ? { t1: m.leg1.t1 + this.score.t1, t2: m.leg1.t2 + this.score.t2 }
            : this.score;
        ['team1', 'team2'].forEach(side => {
            if (!this.isAI(side)) return;
            const s = this.sides[side];
            const my = side === 'team1' ? agg.t1 : agg.t2, their = side === 'team1' ? agg.t2 : agg.t1;
            const diff = my - their;
            const outfield = s.onPitch.filter(p => p.position !== 'GK').length;

            // Проигрываем — рискуем
            if (diff < 0 && !s.coach.chasing && (this.minute >= 68 || diff <= -2)) {
                s.coach.chasing = true;
                const target = outfield >= 10 ? (s.formation.startsWith('3') ? '3-4-3' : '4-3-3') : '4-4-1';
                this.reshape(side, FORMATIONS[target] ? target : '4-3-3', `Тренер «${s.team.name}» бросает всех вперёд`);
                s.style = 'attack';
                s.line = 'high';
            }
            // Ведём в концовке — закрываемся
            else if (diff > 0 && diff <= 1 && !s.coach.protecting && this.minute >= 78) {
                s.coach.protecting = true;
                this.reshape(side, '5-3-2', `Тренер «${s.team.name}» закрывается`);
                s.style = 'defense';
                s.line = 'low';
            }
            // В плей-офф при ничьей в концовке решающего матча — идём вперёд
            else if (diff === 0 && !s.coach.pushing && this.minute >= 80 && this.allowExtraTime && s.style !== 'attack') {
                s.coach.pushing = true;
                s.style = 'attack';
                this.log('tactic', side, `Тренер «${s.team.name}» требует идти вперёд`);
            }
        });
    }

    // ----- Аналитик: подсказка по ходу матча (для команды человека) -----
    // Смотрит на ход игры и предлагает одно изменение. Если подсказку принять, пока ситуация не изменилась,
    // команда 15 минут играет заметно лучше (s.advice): тактика попала в слабое место соперника.
    analystHint(side) {
        if (!isRealistic() || this.isOver || this.minute < 12) return null;
        const s = this.sides[side], o = otherSide(side), opp = this.sides[o];
        const st = this.stats;
        const my = this.score[SIDE_KEY[side]], their = this.score[SIDE_KEY[o]];
        const fit = sd => { const l = this.sides[sd].onPitch; return l.reduce((a, p) => a + (p.fitness ?? 100), 0) / Math.max(1, l.length); };
        const fastest = s.onPitch.filter(p => p.position === 'FWD' || p.position === 'MID')
            .sort((a, b) => playerSkills(b).pac - playerSkills(a).pac)[0];
        const aerial = s.onPitch.filter(p => p.position !== 'GK').sort((a, b) => playerSkills(b).hea - playerSkills(a).hea)[0];
        const oppGk = this.goalkeeper(o);
        const hints = [];
        if (my < their && this.minute >= 60 && s.style !== 'attack')
            hints.push({ id: 'chase', text: `Проигрываем ${my}:${their} — пора рисковать: атака и высокая линия.`, apply: { style: 'attack', line: 'high' }, effect: { att: 0.04, fin: 0.02 } });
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

    goalkeeper(side) {
        return this.sides[side].onPitch.find(p => p.position === 'GK') || { name: 'полевой игрок', rating: 45 };
    }

    // Сила команды — только по тем, кто на поле: по линиям, с весами (середина держит мяч, атака создаёт, защита и вратарь мешают)
    lineStrength(side, pos) {
        const list = this.sides[side].onPitch.filter(p => p.position === pos);
        return list.length ? list.reduce((a, p) => a + effRating(p), 0) / list.length : 55;
    }

    strength(side) {
        const s = this.sides[side];
        const missing = 11 - s.onPitch.length;
        const L = pos => this.lineStrength(side, pos);
        const total = L('GK') * 0.12 + L('DEF') * 0.28 + L('MID') * 0.32 + L('FWD') * 0.28;
        return total - missing * 4;
    }

    // Качество атаки относительно обороны соперника. Рейтинг влияет на то,
    // как часто команда доводит владение до опасного эпизода, а не только на выбор бьющего.
    attackQualityEdge(side) {
        if (!isRealistic()) return 0;
        const opp = otherSide(side);
        const attack = this.lineStrength(side, 'FWD') * 0.55
            + this.lineStrength(side, 'MID') * 0.30
            + this.lineStrength(side, 'DEF') * 0.15;
        const defense = this.lineStrength(opp, 'DEF') * 0.60
            + this.lineStrength(opp, 'MID') * 0.15
            + this.lineStrength(opp, 'GK') * 0.25;
        return attack - defense;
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
    team1AttackProbability() {
        const mid = this.lineStrength('team1', 'MID') - this.lineStrength('team2', 'MID');
        const edge1 = this.lineStrength('team1', 'FWD') - this.lineStrength('team2', 'DEF');
        const edge2 = this.lineStrength('team2', 'FWD') - this.lineStrength('team1', 'DEF');
        let p = 0.5 + (this.strength('team1') - this.strength('team2')) * 0.0095 + mid * 0.004 + (edge1 - edge2) * 0.002;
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
        v += (myShape.FWD - 2) * 0.006;                         // больше нападающих в штрафной
        v -= (oppShape.DEF - 4) * 0.012;                        // пятёрка защитников мешает
        if (s.style === 'counter' && opp.line === 'high') {
            v += 0.03; // контратака за спину высокой линии
            const oppGk = opp.onPitch.find(p => p.position === 'GK');
            if (oppGk && this.roleOf(oppGk) === 'sweeper') v -= 0.02; // вратарь-чистильщик страхует
        }
        // Капитан на поле поднимает команду, когда она уступает
        const trailing = this.score[SIDE_KEY[side]] < this.score[SIDE_KEY[otherSide(side)]];
        if (trailing && s.captain != null && s.onPitch.some(p => p.number === s.captain)) v += 0.015;
        return v + this.adviceBonus(side, 'fin') + this.adviceBonus(otherSide(side), 'oppFin');
    }

    tire() {
        ['team1', 'team2'].forEach(side => {
            const k = 0.22 * STYLES[this.sides[side].style].fatigue;
            this.sides[side].onPitch.forEach(p => { p.fitness = Math.max(20, (p.fitness ?? 100) - k * WEATHER[this.weather].tired * (0.8 + Math.random() * 0.4)); });
        });
    }

    log(type, side, text, extra = {}) {
        const ev = { minute: this.minute, plus: this.plus || 0, type, side, team: side ? this.sides[side].team : null, text, ...extra };
        this.events.push(ev);
        this.newEvents.push(ev);
        return ev;
    }

    // Один шаг = одна игровая минута. Возвращает события этой минуты.
    step() {
        this.newEvents = [];
        if (this.isOver) return this.newEvents;
        // Добавленное время: минута на табло не растёт («45+2»), идут компенсированные минуты
        if (this.stoppageLeft > 0) { this.stoppageLeft--; this.plus = (this.plus || 0) + 1; }
        else { this.minute++; this.plus = 0; }

        const p1 = this.team1AttackProbability();
        const attack = Math.random() < 0.52; // с учётом добавленного времени — та же результативность
        this.attackingSide = Math.random() < p1 ? 'team1' : 'team2';
        this.possessionTicks[this.attackingSide]++;
        const t = this.possessionTicks;
        this.stats.possession.team1 = Math.round(t.team1 / (t.team1 + t.team2) * 100);
        this.stats.possession.team2 = 100 - this.stats.possession.team1;

        // Розыгрыш минуты: кто начал атаку, через кого шёл мяч, чем закончилось (для показа на поле)
        this.play = null;
        if (attack) this.playAttack(this.attackingSide);
        if (!this.play) {
            const side = this.attackingSide;
            this.startPlay(side, 'keep', this.buildChain(side, 2 + (Math.random() < 0.5 ? 1 : 0)));
        }
        // Прессингующие команды чаще фолят (дополнительные фолы)
        if (isRealistic()) ['team1', 'team2'].forEach(side => {
            const extra = STYLES[this.sides[side].style].fouls - 1;
            if (extra > 0 && Math.random() < 0.18 * extra) this.foul(side, otherSide(side));
            if (this.derby && Math.random() < 0.04) this.foul(side, otherSide(side)); // дерби — борьба на грани
        });
        this.tire();
        if (prefs.injuries && Math.random() < 0.0025) this.injury(Math.random() < 0.5 ? 'team1' : 'team2');
        this.aiSubstitutions();
        this.aiCoach();
        this.weatherShift();

        this.lastPlay = this.play;
        // Конец тайма: сначала судья добавляет время, потом свисток
        const periodEnd = this.minute === 45 ? 45 : (this.minute >= this.maxMinute ? this.maxMinute : null);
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
            if (periodEnd === 45) this.log('half', null, `Перерыв: ${this.score.t1}:${this.score.t2}`);
            else this.endOfPeriod();
        }
        return this.newEvents;
    }

    // Сколько добавить: замены, голы, карточки, травмы в этом тайме
    stoppageFor(end) {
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
    recordTouches(side, nums) {
        const s = this.sides[side], n = nums.length;
        const T = this.touches[side], P = this.passes[side];
        nums.forEach((num, i) => {
            const p = s.onPitch.find(x => x.number === num);
            if (!p) return;
            const bx = side === 'team2' ? 100 - p.baseX : p.baseX;
            const prog = n > 1 ? i / (n - 1) : 0.5;
            const x = clamp(bx + 4 + prog * 16 + (Math.random() - 0.5) * 14, 2, 98);
            const y = clamp(p.baseY + (Math.random() - 0.5) * 18, 3, 97);
            (T[num] || (T[num] = [])).push([Math.round(x), Math.round(y)]);
            if (T[num].length > 160) T[num].shift();
            if (i < n - 1) { const k = num + '>' + nums[i + 1]; P[k] = (P[k] || 0) + 1; }
        });
    }
    // ----- Описание розыгрыша (для показа на поле) -----
    // play = { side, kind: keep|attack|counter|corner|foul, chain: [номера игроков по порядку], end: {...} | null }
    startPlay(side, kind, chain) {
        // Повторы убираем, оставляя последнее появление игрока (порядок «пас — удар» важнее)
        const nums = chain.filter(Boolean).map(p => p.number);
        this.play = {
            side, kind, end: null,
            chain: nums.filter((n, i) => nums.lastIndexOf(n) === i)
        };
        this.recordTouches(side, this.play.chain);
        return this.play;
    }

    // Цепочка передач: от защиты через полузащиту вперёд
    buildChain(side, n) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
        const stages = [{ DEF: 3, MID: 2, FWD: 0.3 }, { DEF: 0.8, MID: 3, FWD: 1 }, { DEF: 0.3, MID: 2, FWD: 2.5 }];
        const chain = [];
        for (let i = 0; i < n; i++) {
            const w = stages[Math.min(i, stages.length - 1)];
            const last = chain[chain.length - 1];
            const p = weightedPick(field.filter(x => x !== last), x => w[x.position] || 0.1);
            if (p) chain.push(p);
        }
        return chain;
    }

    // Точка нарушения считается в координатах атаки (0 — свои ворота, 100 — чужие).
    // Игроки ближе к воротам чаще зарабатывают стандарты в опасной зоне.
    attackFoulSpot(side, pre, victim, counter = false) {
        const chain = pre || [];
        const last = chain.length ? chain[chain.length - 1] : victim;
        const progress = last ? (side === 'team2' ? 100 - last.baseX : last.baseX) : 48;
        // Координата фола не должна автоматически оказываться у ворот лишь потому,
        // что атакующий — форвард. Базовый сдвиг учитывает продвижение мяча, а не позицию игрока.
        const r = clamp(progress + 20 + (counter ? 4 : 0) + (Math.random() - 0.5) * 16, 48, 96);
        const y = clamp((victim && victim.baseY || 50) + (Math.random() - 0.5) * 20, 3, 97);
        return { r: Math.round(r * 10) / 10, y: Math.round(y * 10) / 10,
            inPenaltyArea: r >= 84 && y >= 20.5 && y <= 79.5,
            dangerous: r >= 65 && y >= 12 && y <= 88 };
    }

    playAttack(side) {
        // Контратака: мяч только что сменил владельца, а команда любит играть на выпадах
        const turnover = this.lastPlay && this.lastPlay.side !== side;
        // Быстрые нападающие чаще убегают в контратаку
        const pace = clamp(1 + this.lineSkill(side, 'FWD', 'pac') * 0.05, 0.7, 1.35);
        const counter = turnover && Math.random() < (this.sides[side].style === 'counter' ? 0.6 : 0.2) * pace;
        const pre = this.buildChain(side, counter ? 1 : 1 + (Math.random() < 0.5 ? 1 : 0));
        // Защита с хорошим отбором чаще срывает атаку до удара (и наоборот)
        // Разрушители и стопперы соперника (сверх одного «обычного») тоже мешают дойти до удара
        const opp = otherSide(side);
        const breakers = isRealistic() ? (this.countRole(opp, 'destroyer') + this.countRole(opp, 'stopper') * 0.5 - 1) * 0.012 : 0;
        const quality = clamp(this.attackQualityEdge(side), -20, 20) * 0.004;
        const roll = clamp(Math.random() + this.lineSkill(opp, 'DEF', 'tck') * 0.006 + breakers - quality, 0, 0.9999);
        if (roll < 0.42) {
            // Фланговые игроки и атакующий стиль чаще заканчивают эпизод навесом.
            const crossChance = clamp(0.12 + this.countRole(side, 'fb') * 0.025 + (this.sides[side].style === 'attack' ? 0.04 : 0) - (counter ? 0.05 : 0), 0.08, 0.22);
            this.shot(side, Math.random() < crossChance ? 'cross' : 'open', pre, counter);
        }
        else if (roll < 0.60) {
            this.stats.corners[side]++;
            const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
            const taker = isRealistic() ? this.setPieceTaker(side, 'corner') : weightedPick(field, p => ({ MID: 3, FWD: 2, DEF: 0.5 })[p.position]);
            const attacker = this.pickShooter(side, 'open', taker);
            const blocker = weightedPick(this.sides[otherSide(side)].onPitch.filter(p => p.position !== 'GK'), p => p.position === 'DEF' ? 3 : 1);
            const at = attacker ? pickShotSpot(attacker.position, 'open', counter) : null;
            const xg = at ? shotXg(at.r, at.y, { counter }) : 0;
            this.stats.shots[side]++;
            this.stats.xg[side] += xg;
            const blockedShot = attacker ? { side, minute: this.minute, r: at.r, y: at.y, xg, result: 'blocked', header: false, shotType: shotTypeFor('open', at, false, counter),
                player: attacker.number, name: attacker.name, blocker: blocker ? blocker.number : null } : null;
            if (blockedShot) this.shotLog.push(blockedShot);
            const play = this.startPlay(side, 'corner', [...pre, taker]);
            play.blocked = blockedShot ? { shooter: attacker.number, blocker: blocker ? blocker.number : null, at, xg } : null;
            this.log('block', side, `${attacker ? attacker.name : 'Удар'} бьёт — ${blocker ? blocker.name : 'защитник'} блокирует, мяч уходит за лицевую`,
                { player: attacker, blocker, xg, shot: !!blockedShot });
            this.log('corner', side, taker ? `Угловой — подаёт ${taker.name}` : 'Угловой', { player: taker });
            // Качество подачи: пас подающего (лучший по пасу — это «обычный» исполнитель)
            if (Math.random() < 0.35 * clamp(1 + (skillEdge(taker, 'pas') - 4) * 0.03, 0.8, 1.2)) this.shot(side, 'corner', pre, false, taker);
        } else if (roll < 0.92) {
            // Срывают именно текущую атаку: последнего участника цепочки, а не случайного игрока команды.
            // Так точка фола и возможный пенальти связаны с реальным продвижением мяча.
            const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
            const victim = pre[pre.length - 1] || weightedPick(field, p => ({ FWD: 3, MID: 2, DEF: 0.5 })[p.position]);
            const spot = this.attackFoulSpot(side, pre, victim, counter);
            this.startPlay(side, 'foul', [...pre, victim]);
            this.foul(otherSide(side), side, victim, spot);
        } else {
            const fwd = this.sides[side].onPitch.filter(p => p.position === 'FWD');
            if (isRealistic() && fwd.length && Math.random() < 0.35) {
                // Пас за спину защитникам — помощник поднимает флажок
                const runner = fwd[Math.floor(Math.random() * fwd.length)];
                const play = this.startPlay(side, counter ? 'counter' : 'attack', [...pre, runner]);
                play.end = { type: 'offside', player: runner.number };
                this.log('offside', side, `Офсайд — ${runner.name}`, { player: runner });
            } else this.startPlay(side, counter ? 'counter' : 'attack', pre); // атака сорвалась без удара
        }
    }

    pickShooter(side, kind, exclude = null) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK' && p !== exclude);
        const aerial = kind === 'corner' || kind === 'freekick' || kind === 'cross';
        const posWeight = kind === 'corner' || kind === 'freekick'
            ? { FWD: 3, MID: 1, DEF: 3 }
            : kind === 'cross' ? { FWD: 5.2, MID: 1.7, DEF: 2.4 }
                : { FWD: 4.8, MID: 3.6, DEF: 0.45 };
        const sk = aerial ? 'hea' : 'sho';
        const fx = aerial ? ROLE_FX.set : ROLE_FX.open;
        const skillScale = aerial ? 0.04 : 0.045;
        const skillFloor = aerial ? 0.68 : 0.72;
        const skillCeiling = aerial ? 1.4 : 1.45;
        return weightedPick(field, p => posWeight[p.position] * Math.pow(effRating(p) / 75, 3.2) * clamp(1 + skillEdge(p, sk) * skillScale, skillFloor, skillCeiling)
            * (fx[this.roleOf(p)] || 1));
    }

    // Роль игрока в этом матче (заданная или по навыкам); пересчитывается, если игрок сменил позицию
    roleOf(p) {
        if (!isRealistic()) return null;
        if (p._role && p._rolePos === p.position) return p._role;
        const s = this.sides[p.side] || this.sides.team1;
        p._role = playerRole(p, s.roles, p.baseY);
        p._rolePos = p.position;
        return p._role;
    }

    // Исполнитель стандарта: назначенный в составе (если на поле) или лучший по навыку
    setPieceTaker(side, kind) {
        const s = this.sides[side];
        const field = s.onPitch.filter(p => p.position !== 'GK');
        const want = s.setPieces && s.setPieces[kind];
        return (want != null && field.find(p => p.number === want)) || bestTaker(field, kind);
    }

    countRole(side, role) {
        return this.sides[side].onPitch.filter(p => this.roleOf(p) === role).length;
    }

    // Средний навык линии (отклонение от обычного): скорость атаки, отбор защиты
    lineSkill(side, pos, k) {
        const list = this.sides[side].onPitch.filter(p => p.position === pos);
        return list.length ? list.reduce((a, p) => a + skillEdge(p, k), 0) / list.length : 0;
    }

    pickAssister(side, scorer, chain = []) {
        // Голевой пас может получить только участник розыгрыша, который действительно
        // доставил мяч к бьющему; полный состав больше не участвует в случайной жеребьёвке.
        const involved = [...new Set((chain || []).filter(p => p && p.position !== 'GK' && p.number !== scorer.number))].slice(-3);
        if (!involved.length) return null;
        const posWeight = { MID: 4, FWD: 3, DEF: 1.2 };
        return weightedPick(involved, p => posWeight[p.position] * Math.pow(effRating(p) / 75, 2) * clamp(1 + skillEdge(p, 'pas') * 0.05, 0.55, 1.45)
            * (ROLE_FX.assist[this.roleOf(p)] || 1));
    }

    // pre — начало розыгрыша; cornerTaker — кто подавал угловой
    shot(side, kind, pre = [], counter = false, cornerTaker = null) {
        const shooter = this.pickShooter(side, kind, cornerTaker); // подающий угловой сам себе не забивает
        if (!shooter) return;
        // Последний пас перед ударом: подающий угловой или партнёр (он же — кандидат на голевую передачу)
        const setPiece = kind === 'corner' || kind === 'freekick';  // навес: голевой пас — у подающего
        const passer = setPiece ? cornerTaker : this.pickAssister(side, shooter, pre);
        const play = this.startPlay(side, setPiece ? kind : (counter ? 'counter' : 'attack'),
            [...pre.filter(p => p !== shooter && p !== passer), passer, shooter]);
        const gk = this.goalkeeper(otherSide(side));
        this.stats.shots[side]++;
        // Точка удара и xG (качество момента); навес с углового — чаще удар головой
        const header = kind === 'cross' || (kind === 'corner' ? Math.random() < 0.72 : kind === 'freekick' && Math.random() < 0.58);
        const at = pickShotSpot(shooter.position, kind, counter);
        const xg = shotXg(at.r, at.y, { header, counter });
        const shotType = shotTypeFor(kind, at, header, counter);
        this.stats.xg[side] += xg;
        // Мастерство бьющего и вратаря, тактика — как раньше; xG смещает шанс относительно среднего момента
        const pOnTarget = clamp(0.35 + (effRating(shooter) - 80) * 0.005, 0.22, 0.5);
        // Навыки: удар (или игра головой) бьющего против реакции (или выходов) вратаря
        const skill = skillEdge(shooter, header ? 'hea' : 'sho') - skillEdge(gk, header ? 'out' : 'ref');
        const pConvert = clamp(0.276 + (effRating(shooter) - effRating(gk)) * 0.0055 + skill * 0.003 + this.finishBonus(side), 0.12, 0.5);
        const pGoal = clamp(pOnTarget * pConvert * xg / XG_MEAN * WEATHER[this.weather].goals * (isRealistic() ? 1.08 : 1), 0.005, 0.85); // ×1.08: часть голов отменяют офсайд и VAR
        const pSave = Math.min(1 - pGoal, pOnTarget * (1 - pConvert) * clamp(0.6 + xg / XG_MEAN * 0.4, 0.6, 1.6));
        const u = Math.random();
        const result = u < pGoal ? 'goal' : (u < pGoal + pSave ? 'save' : 'off');
        const shotInfo = { side, minute: this.minute, r: at.r, y: at.y, xg, result, header, shotType, counter,
            player: shooter.number, name: shooter.name, keeper: gk ? gk.number : null };
        this.shotLog.push(shotInfo);
        if (result === 'off') {
            // Иногда мяч попадает в штангу или перекладину (чаще — после опасных ударов)
            if (Math.random() < 0.08 + Math.min(0.08, xg * 0.25)) {
                shotInfo.result = 'post';
                play.end = { type: 'post', shooter: shooter.number, at, xg, header, shotType, bar: Math.random() < 0.3 };
                this.log('post', side, `${play.end.bar ? 'Перекладина' : 'Штанга'}! ${shooter.name} был в сантиметрах от гола`, { player: shooter, xg });
                return;
            }
            play.end = { type: 'off', shooter: shooter.number, at, xg, header, shotType };
            this.log('shot-off', side, `Удар мимо — ${shooter.name}`, { player: shooter, xg });
            return;
        }
        this.stats.shotsOnTarget[side]++;
        // Гол может быть отменён: офсайд (флажок помощника) или VAR (офсайд, игра рукой, фол в атаке)
        if (result === "goal" && isRealistic() && Math.random() < 0.075) {
            const byVar = Math.random() < 0.5;
            const why = byVar ? ["офсайд", "игра рукой", "фол в атаке"][Math.floor(Math.random() * 3)] : "офсайд";
            shotInfo.result = "cancelled";
            play.end = { type: "goal", cancelled: byVar ? "var" : "offside", reason: why, shooter: shooter.number, at, xg, header, shotType };
            if (byVar) this.log("var", side, `VAR: гол ${shooter.name} отменён — ${why}`, { player: shooter, outcome: "cancel", reason: why });
            else this.log("offside", side, `Гол не засчитан: офсайд у ${shooter.name}`, { player: shooter, goalCancelled: true });
            return;
        }
        if (result === "goal") {
            // После углового гол почти всегда с передачи подающего (навес — это и есть голевой пас)
            const assister = setPiece ? (passer && Math.random() < 0.88 ? passer : null) : (passer && Math.random() < 0.68 ? passer : null);
            shotInfo.assister = assister ? assister.number : null;
            play.end = { type: 'goal', shooter: shooter.number, at, xg, header, shotType };
            const spName = kind === 'freekick' ? 'штрафной' : 'угловой';
            this.goal(side, shooter, assister, setPiece ? spName : '', xg, shotType, counter);
        } else {
            play.end = { type: 'save', shooter: shooter.number, keeper: gk ? gk.number : null, at, xg, header, shotType };
            this.log('shot', side, `${gk.name} отражает удар (${shooter.name})`, { player: shooter, xg });
        }
    }

    goal(side, scorer, assister, note = '', xg = null, shotType = null, counter = false) {
        this.score[SIDE_KEY[side]]++;
        setLegScore(this.match, this.leg, this.score);
        this.addStat(this.sides[side].team.id, scorer.number, 'goals');
        if (assister) this.addStat(this.sides[side].team.id, assister.number, 'assists');
        const parts = [`ГОЛ! ${scorer.name}`];
        // Угловой, штрафной: голевая передача — это подача, пишем кто подавал
        const setPiece = { 'угловой': 'подача с углового', 'штрафной': 'подача со штрафного' }[note];
        const method = setPiece
            ? ({ 'corner-header': 'головой', 'corner-volley': 'с лёта', 'freekick-header': 'головой', 'freekick-volley': 'ударом' }[shotType])
            : (note ? null : SHOT_TYPE_LABELS[shotType]);
        if (method) parts.push(method);
        if (counter && shotType === 'open-header') parts.push('после контратаки');
        if (assister) parts.push(`${setPiece || 'пас'}: ${assister.name}`);
        if (note && !setPiece) parts.push(note);
        else if (!assister && setPiece) parts.push(`после ${note === 'угловой' ? 'углового' : 'штрафного'}`);
        this.log('goal', side, parts.join(' · '), { player: scorer, assister, xg, setPiece: setPiece ? note : null, shotType, counter });
    }

    foul(side, victimSide, victim = null, spot = null) {
        const s = this.sides[side];
        // Аккуратные команды (владение) фолят реже
        const foulK = isRealistic() ? STYLES[s.style].fouls : 1;
        if (foulK < 1 && Math.random() > foulK) return;
        const offender = weightedPick(s.onPitch, p => ({ DEF: 3, MID: 2, FWD: 1, GK: 0.2 })[p.position]);
        if (!offender) return;
        this.stats.fouls[side]++;
        if (victim && this.play && this.play.side === victimSide) {
            this.play.end = { type: 'foul', offender: offender.number, victim: victim.number, at: spot || null };
        }

        const r = Math.random();
        if (r < 0.0025) this.sendOff(side, offender, 'Прямая красная карточка');
        else if (r < 0.17) {
            offender.yellow++;
            s.yellowed.add(offender.number);
            this.stats.yellowCards[side]++;
            this.addStat(s.team.id, offender.number, 'yellowCards');
            if (offender.yellow >= 2) this.sendOff(side, offender, 'Вторая жёлтая — удаление');
            else this.log('card-yellow', side, `Жёлтая карточка — ${offender.name}`, { player: offender });
        } else {
            this.log('foul', side, `Фол — ${offender.name}`, { player: offender });
        }

        // Пенальти назначается только после нарушения с точкой внутри штрафной.
        // Остальные фолы в опасной зоне дают штрафной, а не случайный пенальти.
        if (victim && spot && spot.inPenaltyArea) {
            this.log('penalty-awarded', victimSide, `Фол на ${victim.name} в штрафной — пенальти`, { player: victim, offender, location: spot });
            if (isRealistic() && Math.random() < 0.12) {
                this.log('var', victimSide, 'VAR: пенальти отменён — нарушения не было', { outcome: 'no-pen' });
                this.startPlay(side, 'keep', this.buildChain(side, 2));
            } else this.penaltyKick(victimSide);
        } else if (victim && spot && this.play && this.play.side === victimSide) {
            this.freeKick(victimSide, spot);
        }
    }

    // Удар или навес у ворот; в средней/своей трети команда разыгрывает мяч коротко.
    freeKick(side, spot = null) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
        if (!field.length) return;
        const taker = isRealistic() ? this.setPieceTaker(side, 'freekick') : [...field].sort((a, b) => (effRating(b) + (b.position === 'MID' ? 3 : 0)) - (effRating(a) + (a.position === 'MID' ? 3 : 0)))[0];
        const at = spot ? { r: spot.r, y: spot.y } : { r: Math.round((72 + Math.random() * 10) * 10) / 10, y: Math.round((22 + Math.random() * 56) * 10) / 10 };
        const dangerous = !spot || spot.dangerous;
        const direct = dangerous && at.r > 75 && Math.abs(at.y - 50) < 20 && Math.random() < 0.6;
        this.stats.freeKicks = this.stats.freeKicks || { team1: 0, team2: 0 };
        this.stats.freeKicks[side]++;
        if (!dangerous) {
            this.log('freekick', side, `Штрафной — ${taker.name} разыгрывает мяч`, { player: taker, location: at });
            this.startPlay(side, 'keep', [taker, ...this.buildChain(side, 2)]);
            return;
        }
        const gk = this.goalkeeper(otherSide(side));
        const play = this.startPlay(side, 'freekick', [taker]);
        play.fk = { r: at.r, y: at.y, direct, taker: taker.number };
        if (!direct) {
            this.log('freekick', side, `Штрафной — навес в штрафную подаёт ${taker.name}`, { player: taker });
            if (Math.random() < 0.35 * clamp(1 + (skillEdge(taker, 'pas') - 4) * 0.03, 0.8, 1.2)) this.shot(side, 'freekick', [], false, taker);
            else { play.end = { type: 'cleared', fk: true }; this.log('freekick', otherSide(side), 'Защитники выносят мяч после подачи', {}); }
            return;
        }
        // Прямой удар
        this.log('freekick', side, `Штрафной — ${taker.name} бьёт по воротам`, { player: taker });
        this.stats.shots[side]++;
        const xg = clamp(0.035 + shotXg(at.r, at.y) * 0.65, 0.035, 0.13);
        this.stats.xg[side] += xg;
        const pOnTarget = clamp(0.3 + (effRating(taker) - 80) * 0.003 + skillEdge(taker, 'sho') * 0.012, 0.18, 0.48);
        const keeperRating = gk ? effRating(gk) : 75;
        const conversion = clamp(0.14 + (effRating(taker) - keeperRating) * 0.002 + skillEdge(taker, 'sho') * 0.004 - skillEdge(gk, 'ref') * 0.003, 0.07, 0.25);
        const pGoal = clamp(pOnTarget * conversion * clamp(xg / 0.07, 0.45, 1.8) * WEATHER[this.weather].goals, 0.005, 0.12);
        const pSave = Math.max(0, pOnTarget - pGoal);
        const pWall = clamp(0.34 - Math.abs(at.y - 50) * 0.003 + skillEdge(taker, 'sho') * 0.004, 0.2, 0.46);
        const u = Math.random();
        const result = u < pGoal ? 'goal' : (u < pGoal + pSave ? 'save' : (u < pGoal + pSave + pWall ? 'wall' : 'off'));
        const shotType = shotTypeFor('direct-freekick', at);
        this.shotLog.push({ side, minute: this.minute, r: at.r, y: at.y, xg, result: result === 'wall' ? 'off' : result, freekick: true, shotType,
            player: taker.number, name: taker.name, keeper: gk ? gk.number : null });
        if (result === 'goal') {
            this.stats.shotsOnTarget[side]++;
            play.end = { type: 'goal', shooter: taker.number, at, xg, fk: true, shotType };
            this.goal(side, taker, null, 'прямой штрафной', xg, shotType);
        } else if (result === 'save') {
            this.stats.shotsOnTarget[side]++;
            play.end = { type: 'save', shooter: taker.number, keeper: gk ? gk.number : null, at, xg, fk: true, shotType };
            this.log('shot', side, `${gk ? gk.name : 'Вратарь'} отражает удар со штрафного (${taker.name})`, { player: taker, xg });
        } else if (result === 'wall') {
            play.end = { type: 'wall', shooter: taker.number, at, xg, fk: true, shotType };
            this.log('shot-off', side, `${taker.name} бьёт в стенку`, { player: taker, xg });
        } else {
            play.end = { type: 'off', shooter: taker.number, at, xg, fk: true, shotType };
            this.log('shot-off', side, `${taker.name} бьёт со штрафного рядом со штангой`, { player: taker, xg });
        }
    }

    penaltyKick(side) {
        const field = this.sides[side].onPitch.filter(p => p.position !== 'GK');
        if (!field.length) return;
        const taker = isRealistic() ? this.setPieceTaker(side, 'penalty') : [...field].sort((a, b) => effRating(b) - effRating(a) || (a.position === 'FWD' ? -1 : 1))[0];
        const gk = this.goalkeeper(otherSide(side));
        if (!this.events.some(e => e.type === 'penalty-awarded' && e.side === side && e.minute === this.minute))
            this.log('penalty-awarded', side, 'Судья назначает пенальти после нарушения в штрафной', { player: taker });
        this.stats.shots[side]++;
        if (!this.play || this.play.side !== side) this.startPlay(side, 'foul', []);
        const play = this.play;
        const PEN_XG = 0.76;
        this.stats.xg[side] += PEN_XG;
        const shotInfo = { side, minute: this.minute, r: 89.5, y: 50, xg: PEN_XG, result: "pen-miss", penalty: true, shotType: 'penalty', player: taker.number, name: taker.name, keeper: gk ? gk.number : null };
        this.shotLog.push(shotInfo);
        const penSkill = (skillEdge(taker, 'sho') - 4) * 0.003 - skillEdge(gk, 'ref') * 0.003;
        if (Math.random() < clamp(0.76 + (effRating(taker) - effRating(gk)) * 0.005 + penSkill, 0.6, 0.92)) {
            this.stats.shotsOnTarget[side]++;
            shotInfo.result = 'pen-goal';
            play.end = { ...(play.end || {}), type: 'penalty-goal', taker: taker.number, shotType: 'penalty' };
            this.goal(side, taker, null, 'с пенальти', PEN_XG, 'penalty');
        } else {
            play.end = { ...(play.end || {}), type: 'penalty-miss', taker: taker.number, shotType: 'penalty' };
            this.log('penalty-miss', side, `Пенальти не забит — ${taker.name}`, { player: taker });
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
            if (e.type === 'goal') m.goals.push({ leg, min: e.minute, s: side(e.side), p: e.player ? e.player.name : '', a: e.assister ? e.assister.name : null, pen: /пенальти/.test(e.text), sp: e.setPiece || null, type: e.shotType || null, counter: !!e.counter, xg: e.xg != null ? Math.round(e.xg * 100) / 100 : null });
            if (e.type === 'card-red') m.reds.push({ leg, min: e.minute, s: side(e.side), p: e.player ? e.player.name : '' });
        });
        if (motm) m.motms.push({ leg, s: side(motm.side), p: motm.name, r: motm.rating });
    }

    // Матч в карточку каждого сыгравшего: соперник, счёт, оценка, голы, передачи, карточки
    recordPlayerLogs(ratings, motm) {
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
            }));
        });
    }

    // Статистика игроков: кубковые голы — в отдельную таблицу кубка
    addStat(teamId, number, field) {
        if (this.match.cup) addCupStat(teamId, number, field);
        else addPlayerStat(teamId, number, field);
    }

    // ----- Оценки игроков за матч (3–10), как в спортивных приложениях -----
    // Голы, передачи, качество ударов (xG), сейвы, пропущенные, «сухарь», карточки, результат команды
    playerRatings() {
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
                    if (e.type === 'goal' && mine(e)) r += String(e.text).includes('пенальти') ? 0.6 : 1.0;
                    if (e.type === 'goal' && e.side === side && e.assister && e.assister.number === p.number) r += 0.6;
                    if (e.type === 'card-yellow' && mine(e)) r -= 0.3;
                    if (e.type === 'card-red' && mine(e)) r -= 1.5;
                });
                let shots = 0;
                this.shotLog.forEach(sh => {
                    if (sh.side === side && sh.player === p.number) {
                        shots++;
                        r += sh.xg * 1.2 + (sh.result === 'save' ? 0.08 : 0);
                    }
                    if (sh.side === opp && sh.keeper === p.number && p.position === 'GK') {
                        if (sh.result === 'save') r += 0.3;
                        if (sh.result === 'goal' || sh.result === 'pen-goal') r -= 0.4;
                    }
                });
                if (p.position === 'GK' && their === 0) r += 0.6;
                if (p.position === 'DEF') r += their === 0 ? 0.4 : -0.2 * their;
                if (p.position === 'MID' && their === 0) r += 0.1;
                if (p.position === 'FWD' && shots === 0) r -= 0.2;
                r += ((p.number * 37 + (side === 'team1' ? 11 : 23)) % 9 - 4) * 0.05; // небольшой разброс «по игре»
                out.push({ side, number: p.number, name: p.name, position: p.position, rating: Math.round(clamp(r, 3, 10) * 10) / 10 });
            });
        });
        return out;
    }

    // Лучший игрок матча: высшая оценка, при равенстве — из победившей команды
    manOfTheMatch() {
        const { t1, t2 } = this.score;
        const winner = t1 > t2 ? 'team1' : (t2 > t1 ? 'team2' : null);
        return this.playerRatings().sort((a, b) => b.rating - a.rating || (b.side === winner) - (a.side === winner))[0] || null;
    }

    sendOff(side, player, text) {
        const s = this.sides[side];
        s.onPitch = s.onPitch.filter(p => p !== player);
        s.sentOff.push(player);
        player.banLen = /Вторая жёлтая/.test(text) ? 1 : rollRedBan(); // прямая красная — 1–3 матча
        this.stats.redCards[side]++;
        this.addStat(s.team.id, player.number, 'redCards');
        this.log('card-red', side, `${text} — ${player.name}`, { player, lineupChanged: true });
        this.passArmband(side, player);

        // Удалён вратарь: выпускаем запасного вместо полевого игрока
        if (player.position === 'GK') {
            const benchGk = s.bench.find(p => p.position === 'GK');
            const victim = [...s.onPitch].filter(p => p.position !== 'GK').sort((a, b) => a.rating - b.rating)[0];
            if (benchGk && victim && s.subsUsed < MAX_SUBS) this.substitute(side, victim, benchGk, 'вынужденная');
        }
        // Тренер перестраивает команду в меньшинстве (убирает нападающего из схемы)
        if (this.isAI(side) && s.onPitch.length >= 7) {
            this.reshape(side, s.formation, `«${s.team.name}» перестраивается в меньшинстве`);
        }
    }

    substitute(side, out, inPlayer, reason = '') {
        const s = this.sides[side];
        const idx = s.onPitch.indexOf(out);
        if (idx === -1 || s.subsUsed >= MAX_SUBS) return false;
        const fresh = { ...inPlayer, yellow: 0, x: out.x, y: out.y, baseX: out.baseX, baseY: out.baseY };
        // Выходящий занимает позицию ушедшего (вратарь — всегда в ворота)
        fresh.position = inPlayer.natPos === 'GK' ? 'GK' : (out.position === 'GK' ? 'DEF' : out.position);
        if (fresh.position === 'GK') {
            // Запасной вратарь встаёт в ворота, а не на место ушедшего полевого
            fresh.baseX = side === 'team2' ? 92 : 8;
            fresh.baseY = 50;
        }
        s.onPitch[idx] = fresh;
        s.bench = s.bench.filter(p => p !== inPlayer);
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

    bestBenchFor(side, position) {
        const bench = this.sides[side].bench.filter(p => p.position !== 'GK');
        const same = bench.filter(p => p.position === position);
        return [...(same.length ? same : bench)].sort((a, b) => b.rating - a.rating)[0] || null;
    }

    injury(side) {
        const s = this.sides[side];
        const field = s.onPitch.filter(p => p.position !== 'GK' && !s.injured.has(p.number));
        if (!field.length) return;
        // Уставшие травмируются чаще
        const player = weightedPick(field, p => 1 + (100 - (p.fitness ?? 100)) / 25);
        const inj = rollInjury();
        s.injured.set(player.number, inj);
        const note = inj.matches >= 6 ? ' Похоже, надолго.' : '';
        this.log('injury', side, `${player.name} травмирован (${inj.type}) — пропустит ${matchesWord(inj.matches)}.${note}`, { player, injury: inj });
        const replacement = this.bestBenchFor(side, player.position);
        if (!(replacement && this.substitute(side, player, replacement, 'травма'))) {
            player.fitness = Math.min(player.fitness ?? 100, 25); // замен не осталось — доигрывает через боль
        }
    }

    // Тренеры делают 3-5 замен во втором тайме, в первую очередь меняя уставших
    aiSubstitutions() {
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side];
            if (!s.autoSubs || this.minute < 55 || s.subsUsed >= MAX_SUBS) return;
            const chance = s.subsUsed < 3 ? 0.06 : (this.minute > 75 ? 0.03 : 0);
            if (Math.random() >= chance) return;
            const candidates = s.onPitch.filter(p => p.position !== 'GK' && !s.subbedOff.includes(p) && s.appeared.has(p.number));
            if (!candidates.length) return;
            // В первую очередь меняют уставшего и менее полезного игрока;
            // небольшая разница в свежести не должна случайно снимать лидера атаки.
            candidates.sort((a, b) => effectiveRating(a, a.position) - effectiveRating(b, b.position)
                || a.fitness - b.fitness);
            const out = candidates[0];
            const inPlayer = this.bestBenchFor(side, out.position);
            if (inPlayer) this.substitute(side, out, inPlayer);
        });
    }

    aggregateTied() {
        const m = this.match;
        if (m.legs === 2) return m.leg1.t1 + this.score.t1 === m.leg1.t2 + this.score.t2;
        return this.score.t1 === this.score.t2;
    }

    endOfPeriod() {
        if (this.phase === 'regular' && this.allowExtraTime && this.aggregateTied()) {
            this.phase = 'extra';
            this.maxMinute = 120;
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
        const ratings = this.playerRatings();
        const motm = this.manOfTheMatch();
        this.recordProtocol(motm);
        this.recordPlayerLogs(ratings, motm);
        const strengths = { team1: this.strength('team1'), team2: this.strength('team2') };
        ['team1', 'team2'].forEach(side => {
            const s = this.sides[side];
            s.appeared.forEach(num => this.addStat(s.team.id, num, 'matches'));
            // Свежесть, восстановление, дисквалификации, форма и мораль — в состав команды
            const all = [...s.onPitch, ...s.subbedOff, ...s.sentOff];
            const my = this.score[SIDE_KEY[side]], their = this.score[SIDE_KEY[otherSide(side)]];
            const goals = new Map();
            this.events.forEach(e => { if (e.type === 'goal' && e.side === side && e.player) goals.set(e.player.number, (goals.get(e.player.number) || 0) + 1); });
            s.newBans = applyPostMatch(s.team, {
                served: s.served,
                endFitness: new Map(all.map(p => [p.number, p.fitness])),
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
    return m.stage === 'playoff' && agg.t1 === agg.t2;
}

function winnerByScore(m) {
    const agg = m.aggregateScore;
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
            const field = onPitch.filter(p => p.position !== 'GK').sort((a, b) => effRating(b) - effRating(a));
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
        const skill = isRealistic() ? (effRating(taker) - effRating(gk)) * 0.005 : 0;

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

function autoSimulateAllRemainingMatches(filter = () => true) {
    state.matches.forEach(m => { if (!m.isFinished && filter(m)) autoSimulateMatch(m); });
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

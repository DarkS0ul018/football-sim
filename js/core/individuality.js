// Склонности задают выбор действия, его успешность определяется навыками.
// Оценки для симулятора по шкале 1–99, не статистика реальных матчей.
const TRAIT_NAMES = {
    dribble: 'Обводка', distance: 'Дальние удары', through: 'Пас вразрез', overlap: 'Подключения'
};
const FOOT_NAMES = { left: 'левая', right: 'правая', both: 'обе' };
const SPECIALTIES = {
    937958: { dribble: 97, through: 86, distance: 72 }, // Ямаль
    683840: { through: 96, dribble: 73 },              // Педри
    411295: { dribble: 81, distance: 84 },             // Рафинья
    371998: { dribble: 98 }, 342229: { dribble: 89 }, 288230: { dribble: 95 },
    433177: { dribble: 90 }, 502670: { dribble: 93 }, 132098: { through: 79, distance: 78 },
    369081: { distance: 97 }, 357662: { distance: 80 }, 126414: { distance: 93, through: 81 },
    598577: { through: 92 }, 568177: { through: 91, distance: 81 }, 240306: { through: 96, distance: 87 },
    314353: { overlap: 75, through: 91 }, 398073: { overlap: 97, dribble: 77 },
    198116: { overlap: 95, distance: 82 }, 193082: { overlap: 94 }, 182712: { overlap: 86, dribble: 75 }
};
// Игровые профили для сборных и исторических составов без ID.
const CLASSIC_TRAITS = new Map([
    ['Лионель Месси', { foot: 'left', dribble: 98, through: 96, distance: 83 }],
    ['Криштиану Роналду', { foot: 'right', dribble: 78, distance: 91 }],
    ['Мохамед Салах', { foot: 'left', dribble: 90, through: 78 }],
    ['Арьен Роббен', { foot: 'left', dribble: 94, distance: 86 }],
    ['Гарет Бейл', { foot: 'left', distance: 89, dribble: 83 }],
    ['Андрей Аршавин', { foot: 'right', dribble: 90, through: 84 }]
]);
const traitCache = new Map();

function playerTraits(p) {
    // У сборных и в старых сохранениях может не быть ID. Не смешиваем однофамильцев.
    const matches = registeredPlayersByName.get(p.name);
    const record = p.playerId ? matches?.find(r => r.id === p.playerId)
        : matches?.length === 1 && (!p.birthDate || p.birthDate === matches[0].birthDate) ? matches[0] : null;
    const id = p.playerId || record?.id;
    const detail = p.positionDetail || record?.position;
    const pos = p.natPos || p.position;
    const key = [id || p.name, detail || pos].join('|');
    if (traitCache.has(key)) return traitCache.get(key);
    const random = tag => hashString((id || p.name) + ':trait:' + tag);
    const recorded = REGISTERED_FEET.get(id);
    const leftChance = detail === 'LB' ? 0.88 : detail === 'RB' ? 0.06 : detail === 'RW' ? 0.55 : 0.24;
    const foot = recorded || (random('foot') < leftChance ? 'left' : random('both') < 0.045 ? 'both' : 'right');
    const wide = ['RW', 'LW', 'W', 'RM', 'LM'].includes(detail);
    const back = ['LB', 'RB', 'FB'].includes(detail);
    const mid = detail ? ['M', 'CM', 'AM', 'DM'].includes(detail) : pos === 'MID';
    const forward = detail ? ['SS', 'CF', 'F'].includes(detail) : pos === 'FWD';
    const variation = (name, mean) => clamp(Math.round(mean + (random(name) - 0.5) * 44), 5, 95);
    const traits = { foot, estimated: !recorded,
        dribble: variation('dribble', wide ? 76 : forward || detail === 'AM' ? 55 : back || mid ? 40 : 23),
        distance: variation('distance', mid ? 63 : forward || wide ? 52 : back ? 38 : 24),
        through: variation('through', detail === 'AM' ? 79 : mid ? 66 : wide ? 52 : forward ? 34 : 37),
        overlap: variation('overlap', back ? 73 : detail === 'CB' ? 14 : pos === 'DEF' ? 50 : 30),
        ...(id ? SPECIALTIES[id] : CLASSIC_TRAITS.get(p.name)) };
    traitCache.set(key, traits);
    return traits;
}

function tendency(p, name) {
    return isRealistic() ? 1 + (playerTraits(p)[name] - 50) / 65 : 1;
}

// Команды атакуют в противоположных направлениях. На правом фланге
// левше удобнее смещаться внутрь, на левом — отдавать вдоль бровки.
function insideFoot(side, y) {
    const rightWing = side === 'team1' ? y > 50 : y < 50;
    return rightWing ? 'left' : 'right';
}

function shotFoot(p, at, cutInside = false) {
    const { foot } = playerTraits(p);
    const preferred = insideFoot(p.side, at.y);
    if (foot === 'both') return { foot: preferred, weak: false };
    const pressure = at.r >= 90 ? 0.11 : 0;
    const angle = Math.abs(at.y - 50) > 7 && foot !== preferred ? 0.13 : 0;
    const weak = Math.random() < (cutInside ? 0.06 : 0.12 + pressure + angle);
    return { foot: weak ? (foot === 'left' ? 'right' : 'left') : foot, weak };
}

function setPieceFoot(taker, y) {
    if (!isRealistic()) return null;
    const foot = playerTraits(taker).foot;
    return foot === 'both' ? insideFoot(taker.side, y) : foot;
}

// Акценты в позиционной атаке дополняют текущую тактику тренера.
const ATTACK_PATTERNS = {
    combine: { title: 'Короткие комбинации', hint: 'Стенки и передачи между линиями', wall: 1.8, through: 1.18, wings: 0.75, distance: 0.78 },
    direct: { title: 'Вертикальная игра', hint: 'Рывки за спину и передачи вразрез', through: 1.7, wall: 0.72, break: 1.3 },
    wings: { title: 'Широкая атака', hint: 'Забегания защитников, навесы и прострелы', wings: 1.56, overlap: 1.6, through: 0.82 },
    skill: { title: 'Игра один в один', hint: 'Обводки на флангах и смещения под удар', dribble: 1.72, wall: 0.85, break: 1.15 },
    second: { title: 'Второй темп', hint: 'Подборы и удары из-за штрафной', distance: 1.48, dribble: 0.77, wings: 1.08 },
    balanced: { title: 'Смешанная атака', hint: 'Чередование фланговых и центральных атак' }
};
const CLUB_PATTERNS = {
    'Барселона': 'combine', 'Манчестер Сити': 'combine', 'Аякс': 'combine', 'Краснодар': 'combine',
    'Ливерпуль': 'direct', 'Атлетико': 'direct', 'Боруссия Д': 'direct', 'Реал Сосьедад': 'direct',
    'Реал Мадрид': 'skill', 'ПСЖ': 'skill', 'Челси': 'skill', 'Зенит': 'skill',
    'Интер': 'wings', 'Бавария': 'wings', 'Аталанта': 'wings', 'Арсенал': 'wings', 'ЦСКА': 'wings',
    'Спартак': 'direct', 'Локомотив': 'direct', 'Рубин': 'second', 'Ньюкасл': 'second',
    'Испания': 'combine', 'Бразилия': 'skill', 'Аргентина': 'combine', 'Франция': 'direct',
    'Германия': 'direct', 'Нидерланды': 'wings', 'Англия': 'second', 'Португалия': 'wings'
};

function attackPattern(team, lineup) {
    const key = registeredClubKey(team.name);
    const preset = CLUB_PATTERNS[key];
    if (Object.hasOwn(CLUB_PATTERNS, key)) return ATTACK_PATTERNS[preset];
    // Если у команды нет заданного почерка, сравниваем сильные стороны
    // стартового состава. На замене по ходу матча команда сохраняет план.
    const base = getClubTactics(key, team.rating);
    const squad = state.squads?.[team.id];
    const starters = lineup || (squad ? getSquadPlayers(team).filter(p => squad.lineup.includes(p.number)) : []);
    const field = starters.filter(p => p.position !== 'GK');
    const best = (list, rate) => list.map(rate).sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0) / 2;
    const backs = field.filter(p => p.position === 'DEF');
    const fit = {
        balanced: 70,
        combine: best(field, p => (playerSkills(p).pas || 50) - 12) + (base.style === 'possession' ? 8 : 0),
        direct: best(field, p => playerTraits(p).through - 6) + (['counter', 'pressing'].includes(base.style) ? 9 : 0),
        wings: best(backs, p => playerTraits(p).overlap) + (base.formation.startsWith('3') ? 8 : 0),
        skill: best(field, p => playerTraits(p).dribble - 8) + (base.style === 'attack' ? 7 : 0),
        second: best(field, p => playerTraits(p).distance - 4) + (base.style === 'defense' ? 8 : 0)
    };
    const choice = Object.keys(fit).reduce((a, b) => fit[b] > fit[a] ? b : a);
    return ATTACK_PATTERNS[choice];
}

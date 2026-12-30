// ===== РЕПОРТАЖ: живые фразы комментатора в ленте событий =====
// Комментатор читает розыгрыш минуты (sim.play) и события движка и описывает эпизод
// по ходу: завязка — удар — развязка. Фразы появляются в такт полёту мяча на поле.
// Имена всегда в именительном падеже (склонять иностранные фамилии нельзя наугад).

const cm = {
    gen: 0,           // поколение: при открытии нового матча старые отложенные фразы не выводятся
    last: {},         // последний использованный шаблон по ключу — чтобы фразы не повторялись подряд
    quiet: 0,         // сколько минут подряд комментатор молчал
    trailed: { team1: false, team2: false }  // уступала ли команда по ходу матча (для «камбэка»)
};

const MIC = '🎙';

function cmPick(key, list) {
    if (list.length === 1) return list[0];
    let i;
    do { i = Math.floor(Math.random() * list.length); } while (i === cm.last[key]);
    cm.last[key] = i;
    return list[i];
}

const q = team => `«${team.name}»`;

function cmPlayer(sim, side, num) {
    if (num === undefined || num === null) return null;
    const s = sim.sides[side];
    return [...s.onPitch, ...s.subbedOff, ...s.sentOff].find(p => p.number === num) || null;
}

// Вывести фразу в ленту (с задержкой — в момент, когда мяч доходит до нужной точки)
function cmSay(m, minute, text, { type = 'comment', team = null, delay = 0, cls = '' } = {}) {
    const gen = cm.gen;
    const put = () => {
        if (gen !== cm.gen) return;
        addMatchEvent(m, minute, type, text, team, 'comment ' + cls);
    };
    if (delay > 0) later(put, delay); else put();
}

function resetCommentary(sim) {
    cm.gen++;
    cm.last = {};
    cm.quiet = 0;
    cm.trailed = { team1: false, team2: false };
}

// ----- Стартовый свисток -----
function commentKickoff(m, sim) {
    const s1 = sim.sides.team1, s2 = sim.sides.team2;
    const st = s => (STYLES[s.style] || STYLES.balance).label.replace(/^[^А-Яа-яЁёA-Za-z]+/, '').toLowerCase();
    cmSay(m, 0, cmPick('ko', [
        `Стартовый свисток! ${q(s1.team)} против ${q(s2.team)} — поехали!`,
        `Матч начался! На поле ${q(s1.team)} и ${q(s2.team)}.`,
        `Судья даёт свисток — встреча ${q(s1.team)} и ${q(s2.team)} началась!`
    ]), { type: 'half' });
    cmSay(m, 0, `${q(s1.team)}: ${s1.formation}, ${st(s1)}. ${q(s2.team)}: ${s2.formation}, ${st(s2)}.`, { type: 'tactic', delay: 250 });
    // Форма и настроение перед матчем
    [s1, s2].forEach((s, i) => {
        const streak = teamStreak(s.team);
        const mood = moraleInfo(teamMorale(s.team));
        let line = null;
        if (streak) line = streak.good ? `${q(s.team)} на ходу: ${streak.text}.` : `${q(s.team)} в кризисе: ${streak.text}.`;
        else if (mood.min >= 85) line = `В раздевалке ${q(s.team)} отличное настроение.`;
        else if (mood.min < 50) line = `${q(s.team)} подходит к матчу с плохой моралью.`;
        if (line) cmSay(m, 0, line, { delay: 450 + i * 150, team: s.team });
        // Важные потери: травмированные лидеры
        const lost = (s.absent || []).filter(a => a.injured).slice(0, 2);
        const avg = s.onPitch.reduce((a, p) => a + p.rating, 0) / Math.max(1, s.onPitch.length);
        if (lost.length && lost[0].rating >= avg) {
            const names = lost.map(a => a.name).join(' и ');
            cmSay(m, 0, `У ${q(s.team)} ${lost.length > 1 ? 'не сыграют травмированные' : 'не сыграет травмированный'} ${names}.`, { type: 'injury', delay: 750 + i * 150, team: s.team });
        }
        // Дисквалифицированные лидеры
        const banned = (s.absent || []).filter(a => !a.injured && a.rating >= avg - 2).slice(0, 2);
        if (banned.length) {
            cmSay(m, 0, `${q(s.team)} без ${banned.length > 1 ? 'дисквалифицированных' : 'дисквалифицированного'} ${banned.map(a => a.name).join(' и ')}.`, { type: 'card-red', delay: 850 + i * 150, team: s.team });
        }
    });
}

// ----- Завязка атаки -----
function buildupLine(sim, play, side) {
    const team = sim.sides[side].team;
    const style = sim.sides[side].style;
    const names = play.chain.map(n => cmPlayer(sim, side, n)).filter(Boolean);
    const first = names[0];
    const passer = play.end ? names[names.length - 2] : null; // его назовёт фраза удара
    const mid = names.find(p => p !== passer && p.number !== (play.end && play.end.shooter));
    if (play.move) {
        const run = cmPlayer(sim, side, play.move.runner)?.name || 'Нападающий';
        if (play.move.overlap) return `${passer?.name || 'Защитник'} подключается по флангу и забегает за спину партнёру.`;
        if (play.move.feint) {
            const verb = {stepover:'переступает через мяч', bodyFeint:'показывает корпусом движение в другую сторону',
                fakeShot:'делает ложный замах'}[play.move.feint.action];
            return `${run} ${verb} и ${play.move.cutInside ? 'смещается в центр' : 'уходит от опеки'}.`;
        }
        if (play.move.cutInside) return `${run} обыгрывает соперника и смещается с фланга в центр.`;
        if (play.move.switched) {
            const decoy = cmPlayer(sim, side, play.move.support.n);
            return `${decoy?.name || 'Партнёр'} уводит защитника, ${run} открывается на другом краю штрафной!`;
        }
        return {
            'one-two': `${run} отдаёт короткий пас и открывается под ответную передачу.`,
            'one-on-one': `${run} ускоряется за спину защитникам!`,
            cutback: `${passer?.name || 'Вингер'} прорывается по флангу к лицевой.`,
            through: `${run} открывается между защитниками.`,
            dribble: `${run} идёт в обыгрыш.`
        }[play.move.type] || null;
    }
    if (play.kind === 'counter') return cmPick('counter', [
        `Контратака ${q(team)}! ${first ? first.name + ' стремительно уходит вперёд' : 'Мяч летит вперёд'}…`,
        `Перехват — и ${q(team)} мчится в контратаку!`,
        `${q(team)} ловит соперника на выходе — быстрая атака!`
    ]);
    if (play.restart) return null;
    const byStyle = {
        possession: [`${q(team)} терпеливо разыгрывает мяч в центре`, `Короткий пас за пасом — ${q(team)} ищет брешь`],
        pressing:   [`${q(team)} отбирает мяч высоко и сразу идёт вперёд`, `Прессинг ${q(team)} приносит плоды — мяч отобран`],
        attack:     [`${q(team)} снова атакует большими силами`, `${q(team)} бросает вперёд всех — атака!`],
        counter:    [`${q(team)} быстро переводит мяч вперёд`],
        defense:    [`${q(team)} осторожно выходит из обороны`],
        balance:    [`${q(team)} начинает позиционную атаку`, `${q(team)} разгоняет атаку`]
    };
    const lines = [...(byStyle[style] || byStyle.balance)];
    if (mid) lines.push(`${mid.name} отдаёт пас вперёд — ${q(team)} в атаке`, `${mid.name} набирает скорость с мячом`);
    const line = cmPick('build', lines);
    return /[!…]$/.test(line) ? line : line + '…';
}

// ----- Удар и развязка -----
function shotLines(sim, play, side) {
    const end = play.end;
    const shooter = cmPlayer(sim, side, end.shooter ?? end.taker);
    // Последний пас: предпоследний в цепочке (последний — сам бьющий)
    const passer = cmPlayer(sim, side, play.chain[play.chain.length - 2]);
    const gk = cmPlayer(sim, otherSide(side), end.keeper);
    const sh = shooter ? shooter.name : 'Игрок';
    const finish = {power:'бьёт с силой',placed:'бьёт на точность',curl:'закручивает мяч',
        lowDrive:'бьёт низом',chip:'пытается перебросить вратаря',volley:'бьёт с лёта'}[end.flight?.style] || 'бьёт';
    let shot;
    if (end.flight?.adjusted) shot = `${sh} меняет решение на замахе и бьёт в другой угол!`;
    else if(play.move?.type==='rebound'){
        const touch={header:'добивает головой',volley:'подхватывает отскок и бьёт с лёта',
            snap:'добивает в одно касание',place:'направляет отскок в угол',settle:'подбирает мяч и бьёт после обработки'};
        shot=sh+' '+(touch[end.finish?.mode]||'первым успевает на добивание')+'!';
    }
    else if (play.choice?.action==='pass') shot = `${passer.name} отдаёт под удар — ${sh} ${finish}!`;
    else if (play.move?.cutInside && end.foot) {
        const foot = end.foot === 'left' ? 'левой' : 'правой';
        shot = `${sh} бьёт ${foot} ногой${end.at.r < 80 ? ' издали' : ''}!`;
    }
    else if (play.move?.type === 'one-on-one') shot = `${sh} выходит один на один и ${finish}!`;
    else if (play.move?.type === 'one-two') shot = `${passer.name} возвращает мяч${play.move.release?.action === "quick" ? " в касание" : " после обработки"}, ${sh} ${finish}!`;
    else if (play.move?.type === 'through') shot = `${passer.name} отдаёт вразрез — ${sh} ${finish}!`;
    else if (play.move?.type === 'cutback') shot = `${passer.name} простреливает, ${sh} ${play.move.firstTime ? "замыкает в касание" : finish}!`;
    else if (play.move?.type === 'dribble') shot = `${sh} обходит защитника и ${finish}!`;
    else if (play.restart?.mode === 'direct')
        shot = `${sh} ${finish} со штрафного!`;
    else if (play.kind === 'corner' || play.kind === 'freekick') shot = end.header
        ? `${passer?.name || 'Подача'} в штрафную — ${sh} бьёт головой!`
        : `После подачи ${passer?.name || 'со стандарта'} ${sh} бьёт с ходу!`;
    else if (end.shotType === 'open-header' || end.shotType === 'open-volley')
        shot = `${passer.name} навешивает — ${sh} ${end.header ? 'бьёт головой' : 'бьёт с лёта'}!`;
    else if (end.at.r < 80) shot = passer ? `${passer.name} отдаёт пас — ${sh} бьёт издали!` : `${sh} бьёт издали!`;
    else if (passer) shot = `${passer.name} отдаёт, и ${sh} ${finish}!`;
    else shot = `${sh} ${finish}!`;

    let result = null;
    if (end.type === 'wall') result = cmPick('wall', ['В стенку!', 'Стенка выстояла — мяч отскакивает.', 'Защитники в стенке приняли удар на себя.']);
    else if (end.type === 'off') result = cmPick('off', ['Мимо ворот!', 'Удар не в створ.', 'Мяч прошёл рядом с воротами.']);
    else if (end.type === 'save') {
        const g = gk ? gk.name : 'Вратарь';
        result=(end.doubleSave?'Двойной сейв! ':'')+g+' '+(end.saveText||'отражает удар')+'!';
    }
    // Огромный момент не реализован — комментатор хватается за голову
    if (result && !end.doubleSave && end.xg >= 0.35) result = cmPick('bigMiss', ['Стопроцентный момент! ', 'Как можно было не забить?! ', 'Невероятно! ']) + result;
    return { shot, result };
}

// Фразы к голу: контекст счёта, дубль/хет-трик, время
function goalFlavor(sim, ev) {
    const side = ev.side, opp = otherSide(side);
    const my = sim.score[SIDE_KEY[side]], their = sim.score[SIDE_KEY[opp]];
    const team = sim.sides[side].team;
    const bits = [];
    const scorerGoals = sim.events.filter(e => e.type === 'goal' && e.side === side && e.player && ev.player && e.player.number === ev.player.number).length;
    if (scorerGoals === 3) bits.push(`ХЕТ-ТРИК! ${ev.player.name} забивает третий!`);
    else if (scorerGoals === 4) bits.push(`Покер! ${ev.player.name} неудержим!`);
    else if (scorerGoals === 2) bits.push(`Дубль! ${ev.player.name} забивает второй!`);

    if (my === their) bits.push(cmPick('eq', ['Счёт снова равный!', `${q(team)} отыгрывается!`, 'Всё сначала — ничья!']));
    else if (my === their + 1 && cm.trailed[side] && my > 1) bits.push(`Камбэк! ${q(team)} вырывает преимущество!`);
    else if (my === their + 1) bits.push(cmPick('lead', [`${q(team)} выходит вперёд!`, `${q(team)} ведёт!`]));
    else if (my - their >= 3) bits.push(cmPick('rout', ['Это уже разгром!', `${q(team)} не останавливается!`]));
    else if (my < their) bits.push(`${q(team)} сокращает отставание — ещё не вечер!`);

    if (ev.xg != null && ev.xg < 0.05) bits.push(cmPick('screamer', ['Какой удар издалека — шедевр!', 'Гол из ничего!']));
    if (ev.minute >= 85) bits.push('Гол на последних минутах!');
    else if (ev.minute <= 3) bits.push('Молниеносный старт!');
    if (ev.assister && !String(ev.text).includes('пенальти')) bits.push(`${ev.assister.name} — с голевой передачей.`);
    return bits.join(' ');
}

// ----- Главная функция: описать минуту -----
// plan — тайминги полёта мяча из animateMinute (shotAt, finishAt, goalAt)
function commentMinute(m, sim, events, plan, ms, span) {
    const play = sim.play;
    const minute = sim.plus ? `${sim.minuteLabel()}'` : sim.minute;
    const side = play ? play.side : sim.attackingSide;
    const team = sim.sides[side].team;
    const fast = ms < 350; // высокая скорость: одна короткая фраза на эпизод
    const end = play && play.end;
    // У одного касания может быть несколько последствий (фол,
    // карточка, пенальти). Сохраняем их порядок при любой скорости.
    const when = (key,fn,delay) => {
        if (!plan.cues) return later(fn,delay || 0);
        const previous = plan.cues[key];
        plan.cues[key] = () => { previous?.(); fn(); };
    };
    let said = false;

    // Отметка «уступала по ходу матча» — до гола этой минуты (счёт движка уже обновлён, поэтому смотрим на счёт до голов)
    const goalsNow = events.filter(e => e.type === 'goal');
    const pre = { t1: sim.score.t1, t2: sim.score.t2 };
    goalsNow.forEach(e => pre[SIDE_KEY[e.side]]--);
    if (pre.t1 < pre.t2) cm.trailed.team1 = true;
    if (pre.t2 < pre.t1) cm.trailed.team2 = true;

    const shotEnd = end && ['goal', 'save', 'off', 'wall', 'blocked', 'post'].includes(end.type);
    if (play?.build && !play.press && !play.control?.lost && !play.turnover) {
        const leg = play.build.at(-1);
        const cut = leg.interception;
        const rival = otherSide(side);
        if (cut) {
            const defender = cmPlayer(sim,rival,cut.n);
            cmSay(m,minute,`${defender?.name || 'Защитник'} ${cut.n === leg.cover?.n ? 'страхует партнёра и перехватывает мяч' : 'перекрывает линию паса'}.`,
                {team:sim.sides[rival].team,delay:plan.total});
            said = true;
        } else if (!fast && leg.cancelled) {
            const a=cmPlayer(sim,side,leg.from.n), b=cmPlayer(sim,side,leg.to.n);
            if (a && b) {
                cmSay(m,minute,`Линия паса перекрыта. ${a.name} меняет решение, мяч получает ${b.name}.`,{team,delay:plan.total});
                said=true;
            }
        } else if (!fast && (leg.switchPlay || leg.escaped) && cm.quiet >= 2) {
            const a = cmPlayer(sim,side,leg.from.n), b = cmPlayer(sim,side,leg.to.n);
            const action = leg.switchPlay ? 'переводит мяч на другой фланг' :
                leg.to.r < leg.from.r ? 'уходит от давления пасом назад' : 'находит свободного партнёра под прессингом';
            if (a && b) {
                cmSay(m,minute,`${a.name} ${action}. Мяч принимает ${b.name}.`,{team,delay:plan.total});
                said = true;
                cm.quiet = 0;
            }
        }
    }
    if (end?.type==='sweep' || play?.turnover) {
        const opp=otherSide(side);
        const player=cmPlayer(sim,opp,play.turnover?.n ?? end.keeper);
        const action=play.turnover ? 'читает следующий пас и перехватывает мяч' :
            end.hands ? 'выходит из ворот и забирает передачу в руки' : 'опережает форварда и играет ногой';
        when('intercept',()=>cmSay(m,minute,`${player?.name || 'Игрок'} ${action}.`,{team:sim.sides[opp].team}),plan.total);
        said=true;
    } else if (play?.kind === 'throw-in') {
        const [a,b] = play.chain.map(n=>cmPlayer(sim,side,n));
        if (a && b && !fast) cmSay(m,minute,`${a.name} вводит из-за боковой, мяч принимает ${b.name}.`,{team,delay:plan.total});
        said = true;
    } else if (play?.duel && !end.intercepted && !play.control?.lost && end.type === 'tackle') {
        const rival = otherSide(side);
        const name = cmPlayer(sim,rival,end.defender)?.name || 'Защитник';
        const action = {tackle:'выбивает мяч в подкате',shoulder:'выигрывает борьбу корпусом',poke:'успевает выбить мяч из-под ноги'}[play.duel.action];
        const text = play.move?.jockey?.read ? `${name} делает ложный выпад и ${action}.` : `${name} ${action}.`;
        if (plan.cues && (!fast || play.out)) plan.cues.contact = () => cmSay(m,minute,text,{team:sim.sides[rival].team});
        said = true;
    } else if (play?.control?.lost) {
        const c = play.control;
        const player = cmPlayer(sim, side, c.runner)?.name || 'Игрок';
        const marker = cmPlayer(sim, otherSide(side), c.marker)?.name || 'Соперник';
        const text = play.duel?.action === 'tackle' ? `${marker} в подкате прерывает атаку.`
            : c.heavy ? `${player} далеко отпускает мяч, ${marker} успевает первым.`
            : play.duel?.action === 'poke' ? `${marker} выбивает мяч в момент приёма.`
            : `${player} прикрывает мяч, но ${marker} выигрывает борьбу плечом в плечо.`;
        cmSay(m, minute, text, { team: sim.sides[otherSide(side)].team, delay: plan.collectionAt ?? plan.total });
        said = true;
    } else if (play?.move?.lost && !play.press) {
        const marker = cmPlayer(sim, otherSide(side), play.move.marker);
        const text = play.move.cover?.won ? 'страхует партнёра и забирает мяч' :
            end.intercepted ? 'читает передачу и перехватывает мяч' : 'останавливает обводку чистым отбором';
        cmSay(m, minute, `${marker?.name || 'Защитник'} ${text}.`, {
            team: sim.sides[otherSide(side)].team, delay: plan.total ?? 0
        });
        said = true;
    }
    if (shotEnd) {
        const { shot, result } = shotLines(sim, play, side);
        const shotAt = plan.shotAt ?? ms * span * 0.5;
        const finishAt = plan.finishAt ?? ms * span * 0.8;
        if (!fast) {
            const build = play.overload ? (play.overload.runs.length===1 ? 'Два в одного! Партнёр открывается под пас.'
                : play.overload.backs.some(q=>q.mark===play.overload.runs[0].n)
                    ? 'Три в два! Рывок на фланг уводит защитника.' : 'Три в два! Сразу два варианта для передачи.')
                : play.choice?.action==='pass' ? null : buildupLine(sim, play, side);
            if (build) cmSay(m, minute, build, { team });
            cmSay(m, minute, shot, { team, delay: Math.max(0, shotAt - 150), cls: 'c-shot' });
        }
        if (result) {
            const type = end.type === 'save' ? 'shot' : 'shot-off';
            when('finish',()=>cmSay(m, minute, fast ? `${shot} ${result}` : result, { type, team, cls: 'c-result' }),finishAt);
        }
        said = true;
    }

    events.forEach(ev => {
        if (ev.type === 'shot' || ev.type === 'shot-off') return; // описано выше
        if (ev.type === 'goal') {
            if (ev.shotType === 'penalty') return;
            const flavor = goalFlavor(sim, ev);
            const delay = (plan.goalAt != null ? plan.goalAt + 60 : ms * span * 0.85) + 5; // сразу за строкой гола
            if (flavor) when('finish',()=>cmSay(m,minute,flavor,{team:ev.team,cls:'c-goal'}),delay);
            said = true;
        } else if (['corner', 'throw-in', 'goal-kick'].includes(ev.type)) {
            when('out',()=>cmSay(m,minute,ev.text,{type:ev.type,team:ev.team}),plan.outAt ?? plan.total);
            said = true;
        } else if (['foul', 'penalty-awarded', 'block', 'post'].includes(ev.type) || (ev.type === 'var' && ev.outcome === 'no-pen')) {
            const delay = (plan.finishAt ?? plan.total ?? 0) + (ev.type === 'foul' ? 0 : 20);
            when(end?.type==='foul' ? 'foul' : 'finish',()=>cmSay(m,minute,ev.text,{type:ev.type,team:ev.team}),delay);
            said = true;
        } else if (ev.type==='var' && end?.cancelled) {
            when('finish',()=>showSimEvent(m,ev),plan.finishAt);
            said = true;
        } else if (['card-red','card-yellow'].includes(ev.type) && end?.type==='foul') {
            when('foul',()=>showSimEvent(m,ev),plan.finishAt);
            said = true;
        } else if (['clearance', 'offside', 'counterpress'].includes(ev.type)) {
            cmSay(m, minute, ev.text, { type: ev.type, team: ev.team, delay: ev.type === 'clearance' ? plan.finishAt : plan.total ?? 0 });
            said = true;
        } else if (ev.type === 'penalty-miss') {
            cmSay(m, minute, `Пенальти! Бьёт ${ev.player.name}…`, { type: 'comment', team: ev.team });
            said = true;
        } else if (ev.type === 'half' && sim.minute === (sim.format?.half||45)) {
            const st = sim.stats;
            cmSay(m, minute, ev.text, { type: 'half' });
            cmSay(m, minute, `Удары ${st.shots.team1}–${st.shots.team2}, владение ${st.possession.team1}% на ${st.possession.team2}%. ${halfVerdict(sim)}`, { type: 'comment', delay: 200 });
            said = true;
        } else {
            showSimEvent(m, ev); // карточки, замены, тактика, травмы — как есть
            said = true;
        }
    });

    if (play?.loose && (!fast || play.loose.followUp)) {
        const ball = play.loose;
        const first = cmPlayer(sim,ball.side,ball.player);
        const action = ball.rival ? (ball.rival.aerial ? 'выигрывает верховую борьбу' : 'выигрывает борьбу за подбор') : 'первым успевает к мячу';
        cmSay(m,minute,`${first?.name || 'Игрок'} ${action}${ball.followUp ? ' — можно добивать!' : '.'}`,
            {team:sim.sides[ball.side].team, delay:plan.collectionAt ?? plan.total});
        said = true;
    }

    // Пенальти, забитый: подводка перед голом
    if (end && end.type === 'penalty-goal') {
        const taker = cmPlayer(sim, side, end.taker);
        if (taker) cmSay(m, minute, `Пенальти! К мячу подходит ${taker.name}…`, { team });
    }

    // Тихая минута: изредка — картинка игры
    if (!said && !fast && !sim.isOver) {
        cm.quiet++;
        if (cm.quiet >= 2 && Math.random() < 0.6) {
            cm.quiet = 0;
            cmSay(m, minute, quietLine(sim, play, side), { team });
        }
    } else cm.quiet = 0;
}

function halfVerdict(sim) {
    const { t1, t2 } = sim.score;
    const n1 = q(sim.sides.team1.team), n2 = q(sim.sides.team2.team);
    if (t1 === t2) return t1 === 0 ? 'Пока без голов — всё решится во втором тайме.' : 'Равная игра, интрига сохраняется.';
    const lead = t1 > t2 ? n1 : n2;
    return Math.abs(t1 - t2) >= 2 ? `${lead} уверенно контролирует матч.` : `${lead} уходит на перерыв с минимальным преимуществом.`;
}

function quietLine(sim, play, side) {
    const team = sim.sides[side].team;
    const opp = sim.sides[otherSide(side)].team;
    const poss = sim.stats.possession[side];
    const at = play?.control?.finish || play?.points?.at(-1);
    const lines = [`${q(team)} ищет вариант для продолжения атаки.`];
    if (at?.r >= 38 && at.r <= 62) lines.push(`${q(team)} контролирует мяч в середине поля.`);
    if (at?.r > 62) lines.push(`${q(opp)} отходит назад и закрывает центр.`);
    if (poss >= 58) lines.push(`${q(team)} владеет мячом ${poss}% времени.`);
    if (sim.minute > 70) lines.push('Игроки заметно устали — темп падает.');
    if (sim.minute >= 80 && sim.score.t1 === sim.score.t2) lines.push('Концовка! Кто вырвет победу?');
    const keeper = cmPlayer(sim, side, play && play.chain[0]);
    if (keeper && keeper.position === 'DEF' && at?.r < 30) lines.push(`${keeper.name} спокойно разыгрывает от своих ворот.`);
    return cmPick('quiet', lines);
}

// ----- Финальный свисток -----
function commentFinal(m, sim) {
    const { t1, t2 } = sim.score;
    const n1 = q(sim.sides.team1.team), n2 = q(sim.sides.team2.team);
    let text;
    if (m.legs === 2) text = `Финальный свисток! Во втором матче ${t1}:${t2} — итог решает сумма двух встреч.`;
    else if (t1 === t2) text = t1 === 0 ? `Финальный свисток! ${n1} и ${n2} не забили друг другу.` : `Финальный свисток! Боевая ничья ${t1}:${t2}.`;
    else {
        const winSide = t1 > t2 ? 'team1' : 'team2';
        const win = winSide === 'team1' ? n1 : n2;
        const diff = Math.abs(t1 - t2);
        text = `Финальный свисток! ${win} побеждает ${Math.max(t1, t2)}:${Math.min(t1, t2)}.`;
        const underdog = sim.strength(winSide) < sim.strength(otherSide(winSide)) - 4;
        if (cm.trailed[winSide]) text += ' Великолепный камбэк!';
        else if (underdog) text += ' Настоящая сенсация!';
        else if (diff >= 3) text += ' Убедительная победа.';
        else if (Math.min(t1, t2) === 0) text += ' Ещё и на ноль.';
    }
    cmSay(m, sim.minute, text, { type: 'finish' });
}

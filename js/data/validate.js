// ===== ПРОВЕРКА ДАННЫХ: составы, рейтинги, цвета =====
// Используется страницей tools/check-data.html и редактором команд.

const SQUAD_MINIMUM = { goalkeepers: 2, defenders: 5, midfielders: 5, forwards: 3 };
const LINE_NAMES = { goalkeepers: 'вратари', defenders: 'защитники', midfielders: 'полузащитники', forwards: 'нападающие' };
const KNOWN_COLOR_EMOJI = ['🔴', '⚪', '🔵', '🟢', '🟡', '⚫', '🟣', '🟠', '🔷', '🟤'];

// Проверка одной команды. Возвращает { errors: [], warnings: [] }
function validateTeamData(name, squad, rating, emoji) {
    const errors = [], warnings = [];
    if (!squad) return { errors: ['нет состава'], warnings };

    const seen = new Map();
    Object.keys(SQUAD_MINIMUM).forEach(line => {
        const list = squad[line] || [];
        if (list.length < SQUAD_MINIMUM[line]) {
            (line === 'goalkeepers' && list.length < 1 ? errors : warnings)
                .push(`${LINE_NAMES[line]}: ${list.length} (нужно минимум ${SQUAD_MINIMUM[line]})`);
        }
        list.forEach(player => {
            if (typeof player !== 'string' || !player.trim()) { errors.push(`пустое имя в линии «${LINE_NAMES[line]}»`); return; }
            if (/[A-Za-z]/.test(player)) warnings.push(`латиница в имени: «${player}»`);
            if (seen.has(player)) warnings.push(`повтор: «${player}» (${LINE_NAMES[seen.get(player)]} и ${LINE_NAMES[line]})`);
            else seen.set(player, line);
        });
    });
    const unique = seen.size;
    if (unique < 11) errors.push(`всего ${unique} разных игроков — не хватает на стартовый состав`);
    else if (unique < 16) warnings.push(`всего ${unique} игроков — мало запасных`);

    if (typeof rating !== 'number' || rating < 40 || rating > 99) errors.push(`рейтинг вне диапазона 40–99: ${rating}`);
    // emoji === null — сборная: цвета формы задаются отдельно (kit), не эмодзи
    if (emoji !== null) {
        const colors = Array.from(emoji || '').filter(ch => KNOWN_COLOR_EMOJI.includes(ch));
        if (!colors.length) warnings.push('нет цветов клуба (эмодзи-кружков)');
    }
    return { errors, warnings };
}

// Полнота официальных составов чемпионатов 2026/27 и наличие клубных данных.
function validateTop5Leagues() {
    const expected = { eng: 20, esp: 20, ita: 20, ger: 18, fra: 18 };
    return Object.entries(TOP5_LEAGUES || {}).map(([id, league]) => {
        const errors = [], seen = new Set();
        league.teams.forEach(name => {
            if (seen.has(name)) errors.push(`повтор команды «${name}»`);
            seen.add(name);
            if (!worldTeams.names.includes(name)) errors.push(`нет в общем списке клубов: «${name}»`);
            if (!SQUADS.world[name]) errors.push(`нет состава: «${name}»`);
            if (CLUB_COUNTRY[name] !== league.country) errors.push(`неверная страна клуба «${name}»`);
        });
        if (league.teams.length !== expected[id]) errors.push(`в лиге ${league.teams.length} клубов, ожидается ${expected[id]}`);
        return { id, title: league.title, count: league.teams.length, expected: expected[id], errors };
    });
}

// Полная проверка всех данных игры
function validateGameData() {
    const report = { teams: [], crossTeam: [], top5: [], summary: { teams: 0, players: 0, errors: 0, warnings: 0 } };
    const playerTeams = new Map();
    [['world', worldTeams], ['russia', russianTeams]].forEach(([type, data]) => {
        data.names.forEach((name, i) => {
            const squad = SQUADS[type] && SQUADS[type][name];
            const res = validateTeamData(name, squad, teamRatings[name], data.emojis[i]);
            report.teams.push({ type, name, rating: teamRatings[name], emoji: data.emojis[i], ...res,
                players: squad ? Object.values(squad).flat().length : 0 });
            if (squad) Object.values(squad).flat().forEach(p => {
                if (!playerTeams.has(p)) playerTeams.set(p, []);
                if (!playerTeams.get(p).includes(name)) playerTeams.get(p).push(name);
            });
        });
        Object.keys(SQUADS[type] || {}).forEach(name => {
            // Легендарные составы намеренно не входят в текущие списки клубов.
            const isLegacy = type === 'world' && typeof isLegendTeam === 'function' && isLegendTeam(name);
            if (!data.names.includes(name) && !isLegacy) report.crossTeam.push(`Состав «${name}» есть, но команды нет в списке`);
        });
    });
    playerTeams.forEach((teams, player) => {
        if (teams.length > 1) report.crossTeam.push(`«${player}» числится в нескольких командах: ${teams.join(', ')}`);
    });
    // Сколько игроков с настоящим возрастом
    if (typeof knownAge === 'function') {
        report.teams.forEach(t => {
            const squad = SQUADS[t.type] && SQUADS[t.type][t.name];
            const all = squad ? Object.values(squad).flat() : [];
            t.withAge = all.filter(p => knownAge(t.name, p) !== null).length;
        });
        report.summary.withAge = report.teams.reduce((s, t) => s + (t.withAge || 0), 0);
    }
    report.summary.teams = report.teams.length;
    report.summary.players = playerTeams.size;
    report.summary.errors = report.teams.reduce((s, t) => s + t.errors.length, 0);
    report.summary.warnings = report.teams.reduce((s, t) => s + t.warnings.length, 0) + report.crossTeam.length;
    report.top5 = validateTop5Leagues();
    report.summary.top5Passed = report.top5.filter(l => !l.errors.length).length;
    report.summary.top5Errors = report.top5.reduce((s, l) => s + l.errors.length, 0);
    return report;
}

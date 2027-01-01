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
            if (/[A-Za-z]/.test(player) && !registeredPlayer(name, player)) warnings.push(`латиница в имени: «${player}»`);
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
        const key=typeof registeredClubKey==='function'?registeredClubKey(name):name;
        const kit=typeof TEAM_IDENTITIES!=='undefined'&&TEAM_IDENTITIES[key]?.[2];
        const palette=Array.isArray(kit)&&kit.length>=2&&kit.every(c=>/^#[0-9a-f]{6}$/i.test(c));
        if (!colors.length&&!palette) warnings.push('нет цветов клуба');
    }
    return { errors, warnings };
}

function validRegisteredPlayer(id, name, birth, position, rating, snapshot, allowUnknownBirth=false) {
    const external=allowUnknownBirth&&birth&&id==='ext:'+name+':'+birth;
    if ((!external&&(!Number.isInteger(id)||id<1)) || typeof name!=='string' || !name.trim()
        || !position || !Number.isInteger(rating) || rating<40 || rating>99) return false;
    if (allowUnknownBirth && birth===null) return true;
    const date = Date.parse(birth);
    if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== birth) return false;
    const age = ageOnDate(birth, snapshot);
    return age >= 15 && age <= 50;
}

// Полнота официальных составов чемпионатов 2026/27 и наличие клубных данных.
function validateLeagueRosters() {
    const expected = { por:18,ned:18,bel:18,tur:18,nor:16,swe:16,eng: 20, esp: 20, ita: 20, ger: 18, fra: 18, eng2: 24, esp2: 22, ita2: 20, ger2: 18, fra2: 18, rpl: 16, fnl: 18 };
    const leagueSpecs = {
        ...TOP5_LEAGUES,...ADDED_LEAGUES,
        rpl: { title: 'Российская Премьер-лига', teams: russianTeams.names.filter(name => !isFnlClub(name)) },
        fnl: { title: 'Первая лига', teams: russianTeams.names.filter(isFnlClub) }
    };
    if(typeof SECOND_LEAGUES!=='undefined')for(const [c,league] of Object.entries(SECOND_LEAGUES)){
        leagueSpecs[c+'2']={...league,country:TOP5_LEAGUES[c].country};
    }
    const registeredClubs = new Set();
    const registeredPlayers = new Map();
    const reports = Object.entries(leagueSpecs).map(([id, league]) => {
        const errors = [], seen = new Set();
        const russian = id === 'rpl' || id === 'fnl';
        const snapshot = russian ? new Date(2026, 11, 10) : new Date(2026, 10, 19);
        const pool = russian ? russianTeams : worldTeams;
        const squads = russian ? SQUADS.russia : SQUADS.world;
        const second=id.endsWith('2');
        const rosters = russian ? RUSSIAN_ROSTERS : second ? SECOND_ROSTERS : ADDED_LEAGUES[id]?REGISTERED_ROSTERS:TOP5_ROSTERS;
        let players = 0;
        league.teams.forEach(entry => {
            const name = registeredClubKey(entry);
            if (registeredClubs.has(name)) errors.push(`повтор команды «${name}»`);
            registeredClubs.add(name);
            seen.add(name);
            const shown = typeof shownNameOf === 'function' ? shownNameOf(name) : name;
            if (!pool.names.includes(shown)) errors.push(`нет в общем списке клубов: «${name}»`);
            if (!squads[shown]) errors.push(`нет состава: «${name}»`);
            if (league.country && CLUB_COUNTRY[name] !== league.country) errors.push(`неверная страна клуба «${name}»`);
            let roster = rosters[name];
            // «Жирона» использует общую заявку дополнительных клубов.
            if(second&&!roster&&typeof ADDITIONAL_CLUB_ROSTERS!=='undefined'&&ADDITIONAL_CLUB_ROSTERS[name]){
                const pos={GK:'GK',DF:'D',MF:'M',FW:'F'};
                roster=[teamRatings[name],ADDITIONAL_CLUB_ROSTERS[name].map(([line,n,no,v,d])=>
                    ['ext:'+n+':'+d,n,d,pos[line],no,v])];
            }
            if (!roster) { errors.push(`нет заявки 2026/27: «${name}»`); return; }
            const [rating, rows] = roster;
            if(second&&!TEAM_IDENTITIES[name]?.[0])errors.push('нет эмблемы '+name);
            if (!Number.isInteger(rating) || rating < 40 || rating > 99) errors.push(`неверный рейтинг клуба «${name}»`);
            const names = new Set(), numbers = new Set();
            const lines = { goalkeepers: 0, defenders: 0, midfielders: 0, forwards: 0 };
            rows.forEach(([playerId, player, birth, position, number, value]) => {
                if (registeredPlayers.has(playerId)) errors.push(`повтор ID ${playerId} у «${player}»: ${registeredPlayers.get(playerId)} и ${name}`);
                registeredPlayers.set(playerId, name);
                if (names.has(player)) errors.push(`повтор имени «${player}» в заявке «${name}»`);
                names.add(player);
                if (!validRegisteredPlayer(playerId, player, birth, PLAYER_POSITIONS[position], value, snapshot, second||!!ADDED_LEAGUES[id])) {
                    errors.push(`неверные данные «${player}» в заявке «${name}»`);
                }
                if (PLAYER_POSITIONS[position]) lines[PLAYER_POSITIONS[position][0]]++;
                if (number === null) return;
                if (!Number.isInteger(number) || number < 1 || number > 99) {
                    errors.push(`неверный номер у «${player}» в заявке «${name}»`);
                } else if (numbers.has(number)) {
                    errors.push(`повтор номера ${number} в заявке «${name}»`);
                }
                numbers.add(number);
            });
            if (names.size < 11 || Object.values(lines).some(count => count === 0)) errors.push(`неполная заявка «${name}»`);
            players += rows.length;
        });
        if (seen.size !== expected[id]) errors.push(`в лиге ${seen.size} клубов, ожидается ${expected[id]}`);
        return { id, title: league.title, count: seen.size, expected: expected[id], players, errors };
    });
    const unexpected = [...Object.keys(TOP5_ROSTERS), ...Object.keys(RUSSIAN_ROSTERS)]
        .filter(name => !registeredClubs.has(name));
    if (unexpected.length) reports[0].errors.push(`заявки клубов без лиги: ${unexpected.join(', ')}`);
    return reports;
}

function validateEuroRosters() {
    const titles = { ucl: 'Лига чемпионов', uel: 'Лига Европы', uecl: 'Лига конференций' };
    const snapshot = new Date(2026, 11, 11);
    const clubs = new Set(), playersById = new Map();
    return Object.entries(EURO_SEASON_POTS).map(([id, pots]) => {
        const errors = [];
        let count = 0, players = 0;
        for (const [entry] of pots.flat()) {
            const name = registeredClubKey(entry);
            if (clubs.has(name)) errors.push(`повтор клуба «${name}» в еврокубках`);
            clubs.add(name);
            const roster = REGISTERED_ROSTERS[name];
            if (!roster) { errors.push(`нет заявки «${name}»`); continue; }
            count++;
            const [rating, rows] = roster;
            const [crest, flag] = TEAM_IDENTITIES[name] || [];
            if (!crest || !flag) errors.push(`нет эмблемы или флага «${name}»`);
            if (!Number.isInteger(rating) || rating < 40 || rating > 99) errors.push(`неверный рейтинг клуба «${name}»`);
            const names = new Set(), numbers = new Set();
            const lines = { goalkeepers: 0, defenders: 0, midfielders: 0, forwards: 0 };
            for (const [playerId, player, birth, position, number, value] of rows) {
                if (playersById.has(playerId)) errors.push(`повтор ID ${playerId} у «${player}»: ${playersById.get(playerId)} и ${name}`);
                playersById.set(playerId, name);
                if (names.has(player)) errors.push(`повтор имени «${player}» в заявке «${name}»`);
                names.add(player);
                const line = PLAYER_POSITIONS[position]?.[0];
                if (!validRegisteredPlayer(playerId, player, birth, line, value, snapshot)) {
                    errors.push(`неверные данные «${player}» в заявке «${name}»`);
                }
                if (line) lines[line]++;
                if (number === null && !EURO_ROSTERS[name]) continue;
                if (!Number.isInteger(number) || number < 1 || number > 99 || numbers.has(number)) {
                    errors.push(`неверный или повторный номер ${number} у «${player}» в заявке «${name}»`);
                }
                numbers.add(number);
            }
            if (names.size < 18 || lines.goalkeepers < 2 || Object.values(lines).some(total => total === 0)) {
                errors.push(`неполная заявка «${name}»`);
            }
            players += rows.length;
        }
        if (count !== 36) errors.push(`заявок ${count}, ожидается 36`);
        return { id, title: titles[id], count, expected: 36, players, errors };
    });
}

// В заявках лиг личность определяет ID. Для старых составов с тем же именем
// используем только год рождения, указанный для этого клуба.
function possibleDuplicate(player, firstTeam, secondTeam) {
    const first = registeredPlayer(firstTeam, player), second = registeredPlayer(secondTeam, player);
    if (first && second) return first.id === second.id;
    const birthYear = (team, p) => p ? Number(p.birthDate.slice(0, 4)) : BIRTH_YEARS[`${registeredClubKey(team)}|${player}`];
    const a = birthYear(firstTeam, first), b = birthYear(secondTeam, second);
    return a == null || b == null || a === b;
}

// Полная проверка всех данных игры
function validateGameData() {
    const report = { teams: [], crossTeam: [], leagues: [], summary: { teams: 0, players: 0, errors: 0, warnings: 0 } };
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
    playerTeams.forEach((teams, player) => teams.forEach((first, i) => {
        teams.slice(i + 1).filter(second => possibleDuplicate(player, first, second)).forEach(second => {
            report.crossTeam.push(`Возможный дубль «${player}»: ${first} и ${second}`);
        });
    }));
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
    report.summary.players = report.teams.reduce((s, t) => s + t.players, 0);
    report.summary.errors = report.teams.reduce((s, t) => s + t.errors.length, 0);
    report.summary.warnings = report.teams.reduce((s, t) => s + t.warnings.length, 0) + report.crossTeam.length;
    report.leagues = validateLeagueRosters();
    report.summary.leaguesPassed = report.leagues.filter(l => !l.errors.length).length;
    report.summary.leagueErrors = report.leagues.reduce((s, l) => s + l.errors.length, 0);
    report.euroCups = validateEuroRosters();
    report.summary.euroCupsPassed = report.euroCups.filter(cup => !cup.errors.length).length;
    report.summary.euroErrors = report.euroCups.reduce((s, cup) => s + cup.errors.length, 0);
    return report;
}

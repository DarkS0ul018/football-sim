// Общие позиции и поиск игроков по заявкам лиг.
const PLAYER_POSITIONS = {
    GK: ['goalkeepers', 'Вратарь'],
    D: ['defenders', 'Защитник'],
    FB: ['defenders', 'Крайний защитник'],
    CB: ['defenders', 'Центральный защитник'],
    LB: ['defenders', 'Левый защитник'],
    RB: ['defenders', 'Правый защитник'],
    DM: ['midfielders', 'Опорный полузащитник'],
    CM: ['midfielders', 'Центральный полузащитник'],
    AM: ['midfielders', 'Атакующий полузащитник'],
    LM: ['midfielders', 'Левый полузащитник'],
    RM: ['midfielders', 'Правый полузащитник'],
    M: ['midfielders', 'Полузащитник'],
    F: ['forwards', 'Нападающий'],
    W: ['forwards', 'Вингер'],
    LW: ['forwards', 'Левый вингер'],
    RW: ['forwards', 'Правый вингер'],
    SS: ['forwards', 'Второй нападающий'],
    CF: ['forwards', 'Центральный нападающий']
};

const registeredPlayerIndex = new Map();
const registeredPlayersByName = new Map();
const EXTRA_EURO_SQUADS = {};
const REGISTERED_ROSTERS = { ...LEAGUE_ROSTERS, ...TOP5_ROSTERS, ...RUSSIAN_ROSTERS, ...EURO_ROSTERS,
    ...(typeof QUALIFYING_ROSTERS==='undefined'?{}:QUALIFYING_ROSTERS),
    ...(typeof SECOND_ROSTERS==='undefined'?{}:SECOND_ROSTERS) };
if(typeof SECOND_ROSTERS!=='undefined'){
    for(const club of [...Object.keys(SECOND_ROSTERS),...Object.values(ADDED_LEAGUES).flatMap(l=>l.teams)]){
        if(worldTeams.names.includes(club))continue;
        worldTeams.names.push(club);
        worldTeams.emojis.push('⚽');
    }
}
for (const [club, [clubRating, rows]] of Object.entries(REGISTERED_ROSTERS)) {
    const squad = { goalkeepers: [], defenders: [], midfielders: [], forwards: [] };
    const players = new Map();
    for (const [id, name, birthDate, position, number, rating] of rows) {
        squad[PLAYER_POSITIONS[position][0]].push(name);
        const player = { id, birthDate, position, number, rating };
        players.set(name, player);
        if (!registeredPlayersByName.has(name)) registeredPlayersByName.set(name, []);
        registeredPlayersByName.get(name).push(player);
    }
    registeredPlayerIndex.set(club, players);
    if ((EURO_ROSTERS[club] || typeof QUALIFYING_ROSTERS!=='undefined'&&QUALIFYING_ROSTERS[club]) && !worldTeams.names.includes(club)) EXTRA_EURO_SQUADS[club] = squad;
    else SQUADS[RUSSIAN_ROSTERS[club] ? 'russia' : 'world'][club] = squad;
    teamRatings[club] = clubRating;
}

function registeredClubKey(team) {
    return (typeof TEAM_ALIAS !== 'undefined' && TEAM_ALIAS[team]) || team;
}

function registeredPlayer(team, name) {
    return registeredPlayerIndex.get(registeredClubKey(team))?.get(name) || null;
}

function findLegacyRegisteredPlayer(team, name) {
    const sameClub = registeredPlayer(team, name);
    if (sameClub) return sameClub;
    const club = registeredClubKey(team);
    if (!registeredPlayerIndex.has(club)) return null;
    const year = BIRTH_YEARS[`${club}|${name}`] ?? BIRTH_YEARS[name];
    if (year == null) return null;
    const matches = registeredPlayersByName.get(name)?.filter(p => Number(p.birthDate?.slice(0, 4)) === year);
    return matches?.length === 1 ? matches[0] : null;
}

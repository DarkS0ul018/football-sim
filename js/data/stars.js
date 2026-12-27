// ===== РЕЙТИНГИ ЗВЁЗД =====
// Обычно рейтинг игрока считается сам: от рейтинга команды и места в списке линии (первые — сильнее).
// Для лучших игроков мира рейтинг задан здесь — он одинаков в клубе и в сборной.
// Любому игроку рейтинг можно задать и в редакторе: «Ламин Ямаль (94)» — он важнее этого списка.
const STAR_RATINGS = {
    // Лучшие в мире
    'Лионель Месси': 95,
    'Ламин Ямаль': 94,
    'Килиан Мбаппе': 93,
    'Эрлинг Холанн': 92,
    'Усман Дембеле': 91,
    'Гарри Кейн': 91,
    'Педри': 90,
    'Винисиус Жуниор': 90,
    'Мохамед Салах': 89,
    'Родри': 89,
    'Рафинья': 89,
    'Витинья': 89,
    'Джуд Беллингем': 89,
    'Тибо Куртуа': 89,
    'Джамал Мусиала': 89,
    // Мировой класс
    'Букайо Сака': 88,
    'Флориан Вирц': 88,
    'Майкл Олисе': 88,
    'Хвича Кварацхелия': 88,
    'Ашраф Хакими': 88,
    'Вирджил ван Дейк': 88,
    'Вильям Салиба': 88,
    'Деклан Райс': 88,
    'Федерико Вальверде': 88,
    'Лаутаро Мартинес': 88,
    'Джанлуиджи Доннарумма': 88,
    'Алисон': 88,
    'Нуну Мендеш': 87,
    'Жуан Невеш': 87,
    'Пау Кубарси': 87,
    'Коул Палмер': 87,
    'Мартин Субименди': 86,
    'Виктор Дьёкереш': 86,
    'Александер Исак': 87,
    'Мартин Эдегор': 86,
    'Бруну Фернандеш': 86,
    'Нико Уильямс': 86,
    'Арда Гюлер': 86,
    'Йошко Гвардиол': 86,
    'Кевин Де Брёйне': 86,
    'Кевин де Брёйне': 86,
    'Криштиану Роналду': 87,
    'Неймар': 85,
    'Лука Модрич': 84,
    'Роберт Левандовский': 85,
    'Фил Фоден': 86,
    'Брадли Баркола': 86,
    'Орельен Чуамени': 86,
    'Ибраима Конате': 86
};

// Рейтинги игроков из редактора: команда (название в игре) → { игрок: рейтинг }. Заполняет customdata.js.
let PLAYER_RATING_OVERRIDES = {};
let PLAYER_NUMBER_OVERRIDES = {}; // свои номера игроков из редактора: { команда: { имя: номер } }

// Заданный рейтинг игрока или null (тогда он считается от рейтинга команды).
// Рейтинг из редактора и рейтинг звезды — точные: общий рейтинг клуба не должен уравнивать звёзд между собой.
function playerRatingOverride(teamName, playerName, teamRating = null) {
    const shared = typeof sharedRating==='function' && sharedRating(teamName,playerName);
    if (typeof shared==='number') return shared;
    const own = PLAYER_RATING_OVERRIDES[teamName];
    if (own && own[playerName] != null) return own[playerName];
    const player = registeredPlayer(teamName, playerName);
    if (!player) return STAR_RATINGS[playerName] ?? null;
    if (STAR_RATINGS[playerName] === player.rating) return player.rating;
    const base = REGISTERED_ROSTERS[registeredClubKey(teamName)]?.[0] ?? internationalSquads.get(registeredClubKey(teamName));
    return Math.max(40, Math.min(99, player.rating + (teamRating ?? base) - base));
}

// «10. Ламин Ямаль (94)» → { number: 10, name: 'Ламин Ямаль', rating: 94 }; номер и рейтинг — по желанию
function parsePlayerLine(line) {
    let s = String(line).trim();
    let number = null, rating = null;
    const n = s.match(/^(\d{1,2})\s*[.)#:-]?\s+(.*)$/) || s.match(/^#(\d{1,2})\s+(.*)$/);
    if (n) { const v = Number(n[1]); if (v >= 1 && v <= 99) { number = v; s = n[2].trim(); } }
    const r = s.match(/^(.*?)\s*\((\d{2})\)\s*$/);
    if (r) { const v = Number(r[2]); s = r[1].trim(); if (v >= 40 && v <= 99) rating = v; }
    return { name: s, rating, number };
}

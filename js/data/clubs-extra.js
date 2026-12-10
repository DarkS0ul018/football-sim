// ===== ДОПОЛНИТЕЛЬНЫЕ КЛУБЫ ЕВРОПЫ (сезон 2026/27) =====
// Добавляются к европейским клубам (worldTeams): рейтинг, код для табло и год основания, состав по линиям.
// Составы можно поправить в редакторе команд — правки сохраняются поверх этих данных.

const EXTRA_CLUBS = [
    { name: 'Брайтон', emoji: '🔵⚪', rating: 80, code: 'БРА', year: 1901 },
    { name: 'Штутгарт', emoji: '⚪🔴', rating: 80, code: 'ШТУ', year: 1893 },
    { name: 'Лилль', emoji: '🔴🔵', rating: 80, code: 'ЛИЛ', year: 1944 },
    { name: 'Реал Сосьедад', emoji: '🔵⚪', rating: 79, code: 'РСО', year: 1909 },
    { name: 'Олимпиакос', emoji: '🔴⚪', rating: 78, code: 'ОЛИ', year: 1925, squad: {
        goalkeepers: ['Штефан Ортега', 'Балша Попович', 'Димитрис Стурнарас'],
        defenders: ['Родиней', 'Панайотис Рецос', 'Лоренцо Пирола', 'Франсиско Ортега', 'Брюно Онеау', 'Джулиан Бьянкон'],
        midfielders: ['Сантьяго Эссе', 'Шикиньо', 'Даниэль Подэнсе', 'Жеулсон Мартинс', 'Диоган Нашсименту', 'Кристос Музакитис'],
        forwards: ['Айюб эль-Кааби', 'Роман Яремчук', 'Жота Силва', 'Армандо Гонсалес', 'Клейтон', 'Мариус Муандильмаджи'] } },
    { name: 'Лион', emoji: '⚪🔵', rating: 79, code: 'ЛИО', year: 1950 },
    { name: 'Ноттингем Форест', emoji: '🔴⚪', rating: 79, code: 'НОТ', year: 1865 },
    { name: 'Кристал Пэлас', emoji: '🔴🔵', rating: 79, code: 'КПЛ', year: 1905 },
    { name: 'Болонья', emoji: '🔴🔵', rating: 78, code: 'БЛН', year: 1909 },
    { name: 'Фрайбург', emoji: '🔴⚫', rating: 77, code: 'ФРБ', year: 1904 },
    { name: 'Рейнджерс', emoji: '🔵⚪', rating: 76, code: 'РЕЙ', year: 1872, squad: {
        goalkeepers: ['Джек Батленд', 'Лиам Келли'],
        defenders: ['Джеймс Таверньер', 'Джон Сутар', 'Робин Пропер', 'Джефте', 'Макс Аронс', 'Эммануэль Фернандес'],
        midfielders: ['Николас Расков', 'Мохамед Диоманде', 'Джо Ротвелл', 'Оливер Антман', 'Точи Чуквуани'],
        forwards: ['Лоуренс Шенкленд', 'Юссеф Шермити', 'Райан Надери', 'Бойан Миовски'] } },
    { name: 'Бешикташ', emoji: '⚫⚪', rating: 77, code: 'БЕШ', year: 1903, squad: {
        goalkeepers: ['Александер Нюбель', 'Доган Алемдар', 'Эмир Яшар'],
        defenders: ['Эммануэль Агбаду', 'Амир Мурильо', 'Эмирхан Топчу', 'Кассум Уаттара', 'Тьягу Джало', 'Рыдван Йылмаз', 'Тайлан Булут', 'Ясин Озджан', 'Юмит Акдаг', 'Джумали Гюрсель', 'Мустафа Азем Йортач'],
        midfielders: ['Оркун Кёкчю', 'Вилфред Ндиди', 'Леандро Троссард', 'Салих Озджан', 'Вацлав Черны', 'Милот Рашица', 'Жуниор Олайтан', 'Фабио Миретти', 'Эрнест Поку', 'Картал Йылмаз', 'Озан Севим', 'Ильхан Факылы'],
        forwards: ['Душан Влахович', 'О Хён Гю', 'Семих Кылычсой', 'Мустафа Хекимоглу', 'Ахмет Сами Бирджан'] } },
    // Участники полных чемпионатов топ-5 сезона 2026/27. Заявки хранятся в top5-rosters.js.
    { name: 'Борнмут', emoji: '⚫🔴', rating: 78, code: 'БОР', year: 1899 },
    { name: 'Брентфорд', emoji: '🔴⚪', rating: 77, code: 'БРЕ', year: 1889 },
    { name: 'Ковентри', emoji: '🔵⚪', rating: 70, code: 'КОВ', year: 1883 },
    { name: 'Эвертон', emoji: '🔵⚪', rating: 76, code: 'ЭВЕ', year: 1878 },
    { name: 'Фулхэм', emoji: '⚫⚪', rating: 77, code: 'ФУЛ', year: 1879 },
    { name: 'Халл Сити', emoji: '🟠⚫', rating: 68, code: 'ХАЛ', year: 1904 },
    { name: 'Ипсвич', emoji: '🔵⚪', rating: 70, code: 'ИПС', year: 1878 },
    { name: 'Лидс', emoji: '⚪🔵', rating: 74, code: 'ЛИД', year: 1919 },
    { name: 'Сандерленд', emoji: '🔴⚪', rating: 72, code: 'САН', year: 1879 },
    { name: 'Алавес', emoji: '🔵⚪', rating: 72, code: 'АЛА', year: 1921 },
    { name: 'Сельта', emoji: '🔵⚪', rating: 77, code: 'СЕЛ', year: 1923 },
    { name: 'Депортиво', emoji: '🔵⚪', rating: 72, code: 'ДЕП', year: 1906 },
    { name: 'Эльче', emoji: '⚪🟢', rating: 70, code: 'ЭЛЬ', year: 1923 },
    { name: 'Эспаньол', emoji: '🔵⚪', rating: 75, code: 'ЭСП', year: 1900 },
    { name: 'Хетафе', emoji: '🔵⚪', rating: 74, code: 'ХЕТ', year: 1946 },
    { name: 'Леванте', emoji: '🔴🔵', rating: 69, code: 'ЛЕВ', year: 1909 },
    { name: 'Малага', emoji: '🔵⚪', rating: 68, code: 'МАЛ', year: 1904 },
    { name: 'Райо Вальекано', emoji: '⚪🔴', rating: 74, code: 'РАЙ', year: 1924 },
    { name: 'Расинг Сантандер', emoji: '⚪🟢', rating: 69, code: 'РАС', year: 1913 },
    { name: 'Кальяри', emoji: '🔵🔴', rating: 74, code: 'КАЛ', year: 1920 },
    { name: 'Комо', emoji: '🔵⚪', rating: 77, code: 'КОМ', year: 1907 },
    { name: 'Фрозиноне', emoji: '🟡🔵', rating: 69, code: 'ФРО', year: 1912 },
    { name: 'Дженоа', emoji: '🔴🔵', rating: 75, code: 'ДЖЕ', year: 1893 },
    { name: 'Лечче', emoji: '🟡🔴', rating: 71, code: 'ЛЕЧ', year: 1908 },
    { name: 'Монца', emoji: '⚪🔴', rating: 71, code: 'МОН', year: 1912 },
    { name: 'Парма', emoji: '🟡🔵', rating: 74, code: 'ПАР', year: 1913 },
    { name: 'Сассуоло', emoji: '🟢⚫', rating: 74, code: 'САС', year: 1920 },
    { name: 'Торино', emoji: '🟤⚪', rating: 76, code: 'ТОР', year: 1906 },
    { name: 'Удинезе', emoji: '⚫⚪', rating: 74, code: 'УДИ', year: 1896 },
    { name: 'Венеция', emoji: '🟢🟠', rating: 69, code: 'ВЕН', year: 1907 },
    { name: 'Аугсбург', emoji: '🟢⚪', rating: 74, code: 'АУГ', year: 1907 },
    { name: 'Хоффенхайм', emoji: '🔵⚪', rating: 77, code: 'ХОФ', year: 1899 },
    { name: 'Майнц', emoji: '🔴⚪', rating: 75, code: 'МАЙ', year: 1905 },
    { name: 'Унион Берлин', emoji: '🔴⚪', rating: 74, code: 'УНИ', year: 1966 },
    { name: 'Боруссия М', emoji: '⚫⚪', rating: 75, code: 'БМГ', year: 1900 },
    { name: 'Гамбург', emoji: '⚪🔵', rating: 74, code: 'ГАМ', year: 1887 },
    { name: 'Кёльн', emoji: '🔴⚪', rating: 74, code: 'КЁЛ', year: 1948 },
    { name: 'Вердер', emoji: '🟢⚪', rating: 76, code: 'ВЕР', year: 1899 },
    { name: 'Эльферсберг', emoji: '⚫⚪', rating: 68, code: 'ЭЛВ', year: 1907 },
    { name: 'Падерборн', emoji: '🔵⚫', rating: 70, code: 'ПАД', year: 1907 },
    { name: 'Шальке', emoji: '🔵⚪', rating: 72, code: 'ШАЛ', year: 1904 },
    { name: 'Анже', emoji: '⚫⚪', rating: 70, code: 'АНЖ', year: 1919 },
    { name: 'Осер', emoji: '🔵⚪', rating: 72, code: 'ОСЕ', year: 1905 },
    { name: 'Брест', emoji: '🔴⚪', rating: 77, code: 'БРС', year: 1950 },
    { name: 'Гавр', emoji: '🔵⚪', rating: 70, code: 'ГАВ', year: 1872 },
    { name: 'Ланс', emoji: '🟡🔴', rating: 78, code: 'ЛАН', year: 1906 },
    { name: 'Лорьян', emoji: '🟠⚫', rating: 72, code: 'ЛОР', year: 1926 },
    { name: 'Ренн', emoji: '🔴⚫', rating: 77, code: 'РЕН', year: 1901 },
    { name: 'Страсбур', emoji: '🔵⚪', rating: 75, code: 'СТР', year: 1906 },
    { name: 'Тулуза', emoji: '🟣⚪', rating: 74, code: 'ТУЛ', year: 1970 },
    { name: 'Ле-Ман', emoji: '🔴🟡', rating: 68, code: 'ЛЕМ', year: 1985 },
    { name: 'Труа', emoji: '🔵⚪', rating: 69, code: 'ТРУ', year: 1986 },
    { name: 'Пари ФК', emoji: '🔵⚪', rating: 75, code: 'ПФК', year: 1969 }
];

(function registerExtraClubs() {
    if (typeof worldTeams === 'undefined') return;
    // Вставляем перед клубами других континентов (они в конце списка)
    const firstNonEu = worldTeams.names.findIndex(n => typeof NON_EUROPEAN_CLUBS !== 'undefined' && NON_EUROPEAN_CLUBS.has(n));
    const at = firstNonEu === -1 ? worldTeams.names.length : firstNonEu;
    EXTRA_CLUBS.forEach((c, i) => {
        if (worldTeams.names.includes(c.name)) return;
        worldTeams.names.splice(at + i, 0, c.name);
        worldTeams.emojis.splice(at + i, 0, c.emoji);
        teamRatings[c.name] = c.rating;
        teamMeta[c.name] = [c.code, c.year];
        if (c.squad && typeof SQUADS !== 'undefined') SQUADS.world[c.name] = c.squad;
    });
    if (typeof mixedTeams !== 'undefined') {
        mixedTeams.names = [...russianTeams.names, ...worldTeams.names];
        mixedTeams.emojis = [...russianTeams.emojis, ...worldTeams.emojis];
    }
})();

// ===== ОКНО НАСТРОЕК И ОФОРМЛЕНИЕ =====
// Тема (тёмная/светлая), цвет акцента, скорость матча, звук и правила игры. Всё — в prefs (js/core/prefs.js).

const ACCENTS = {
    lime:   { name: 'Лайм',    dark: ['#b8f24a', '#8fd22a', '#0a1405'], light: ['#43710d', '#365e0c', '#ffffff'] },
    blue:   { name: 'Синий',   dark: ['#4fa8ff', '#2f86e0', '#04121f'], light: ['#1f6fd1', '#1759ad', '#ffffff'] },
    red:    { name: 'Красный', dark: ['#ff5468', '#e0303f', '#1f0306'], light: ['#d42a3c', '#b01e2e', '#ffffff'] },
    gold:   { name: 'Золото',  dark: ['#f5c84b', '#d9a92a', '#1f1603'], light: ['#7e5500', '#6a4600', '#ffffff'] },
    purple: { name: 'Фиолет',  dark: ['#b98aff', '#9356f0', '#12061f'], light: ['#7a3fd6', '#632fb5', '#ffffff'] }
};

// Применяет тему и акцент; турнирная расцветка остаётся акцентом и не отключает светлую тему.
function applyPrefs() {
    const body = document.body;
    const light = prefs.theme === 'light';
    body.classList.toggle('theme-light', light);
    const a = (ACCENTS[prefs.accent] || ACCENTS.lime)[light ? 'light' : 'dark'];
    const root = document.documentElement.style;
    root.setProperty('--accent', a[0]);
    root.setProperty('--accent-2', a[1]);
    root.setProperty('--accent-ink', a[2]);
    root.setProperty('--accent-glow', a[0] + '59');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#fcfdf9' : '#0e1714');
}

function graphicsNote(){
    const profile=Telecast.graphics;
    return (profile.mode==='auto'?'Сейчас «'+profile.label+'». Игра подбирает разрешение, детализацию и тени по плавности матча.':
        'Выбрано «'+profile.label+'». Чтобы игра сама регулировала нагрузку, нажмите «Авто».');
}
function openSettings() {
    document.querySelector('.settings-overlay')?.remove();
    const el = document.createElement('div');
    el.className = 'confirm-overlay settings-overlay';
    const toggle = (key, label, hint) => `<label class="set-toggle"><span><b>${label}</b><small class="muted">${hint}</small></span>
        <input type="checkbox" data-pref="${key}" ${prefs[key] ? 'checked' : ''}><i></i></label>`;
    el.innerHTML = `<div class="confirm-box settings-box" role="dialog" aria-modal="true">
        <button type="button" class="pc-close" title="Закрыть">✕</button>
        <h3>⚙️ Настройки</h3>
        <div class="set-seg device-links">
            <button type="button" data-app="device">Приложение и офлайн</button>
            <button type="button" data-app="cloud">Синхронизация</button>
        </div>
        <div class="set-group">
            ${window.InstalledGame?.platform ? `<div class="set-label">Режим экрана</div>
            <div class="set-seg">
                <button type="button" data-window="full" class="${prefs.fullscreen !== false ? 'active' : ''}">Полный экран</button>
                <button type="button" data-window="normal" class="${prefs.fullscreen === false ? 'active' : ''}">${InstalledGame.platform === 'Android' ? 'С панелями Android' : 'Оконный'}</button>
            </div>
            <small class="muted set-note">${InstalledGame.platform === 'Android' ? 'Проведите от края экрана, чтобы временно показать системные панели.' : 'F11 переключает режим окна. В матче клавиша F разворачивает трансляцию.'}</small>
        </div><div class="set-group">` : ''}
            <div class="set-label">Тема</div>
            <div class="set-seg">${[['dark', '🌙 Тёмная'], ['light', '☀️ Светлая']].map(([v, l]) => `<button type="button" data-theme="${v}" class="${prefs.theme === v ? 'active' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="set-group">
            <div class="set-label">Цвет акцента</div>
            <div class="set-swatches">${Object.entries(ACCENTS).map(([k, a]) => `<button type="button" data-accent="${k}" class="${prefs.accent === k ? 'active' : ''}" style="--sw:${a.dark[0]}" title="${a.name}"><i></i><span>${a.name}</span></button>`).join('')}</div>
        </div>
        <div class="set-group">
            <label for="set-speed" class="set-label">Скорость матча по умолчанию · <b id="set-speed-val">${matchSpeedLabel(prefs.speed)}</b></label>
            <input type="range" min="0" max="${MATCH_SPEEDS.length-1}" value="${MATCH_SPEEDS.indexOf(prefs.speed)}" aria-valuetext="${matchSpeedLabel(prefs.speed)}" id="set-speed">
            <small class="muted set-note">×1 — естественный темп движений в 2D и 3D. Время на табло сжато. В режиме «Хайлайты» спокойные эпизоды ускоряются до ×10.</small>
        </div>
        <div class="set-group">
            <div class="set-label">Штрафные и угловые в живом матче</div>
            <div class="set-seg">${[['show', '🎬 Подробно'], ['normal', '⚖️ Обычно'], ['fast', '⚡ Быстро']].map(([v, l]) => `<button type="button" data-sp="${v}" class="${(prefs.spMode || 'normal') === v ? 'active' : ''}">${l}</button>`).join('')}</div>
            <small class="muted set-note">Подробно — матч притормаживает на стандартах, камера показывает из-за спины бьющего. Обычно — ракурс только на спокойной скорости. Быстро — без остановок и смены ракурса.</small>
        </div>
        <div class="set-group">
            <div class="set-label">Звук</div>
            <div class="set-seg">${[['on', '🔊 Стадион'], ['nocrowd', '🔉 Без трибун'], ['off', '🔇 Выкл']].map(([v, l]) => `<button type="button" data-sound="${v}" class="${sound.mode === v ? 'active' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="set-group">
            <div class="set-label">Графика 3D</div>
            <div class="set-seg" role="group" aria-label="Качество 3D">${[['auto','Авто'],['low','Экономия'],['medium','Баланс'],['high','Высокое']].map(([key,title])=>
                `<button type="button" data-graphics="${key}" aria-pressed="${Telecast.graphics.mode===key}" class="${Telecast.graphics.mode===key?'active':''}">${title}</button>`).join('')}</div>
            <small class="muted set-note" id="graphics-status" role="status">${graphicsNote()}</small>
        </div>
        <div class="set-group">
            <div class="set-label">Правила и экраны</div>
            ${toggle('view3d', '3D-трансляция', 'Объёмный стадион и футболисты. Отключите для классического 2D или переключайте вид прямо в матче.')}
            ${toggle('camera', 'ТВ-камера по умолчанию', 'поле крупнее, камера ведёт мяч; выкл — всё поле целиком. В матче: кнопка на поле или клавиша C')}
            ${toggle('preview', 'Экран перед матчем', 'составы, форма, прогноз, погода')}
            ${toggle('weather', 'Погода', 'дождь, снег, жара влияют на игру')}
            ${toggle('injuries', 'Травмы', 'игроки могут выбыть на несколько матчей')}
            ${toggle('bans', 'Дисквалификации', 'за красные и накопленные жёлтые')}
            <div class="muted set-note">Правила действуют на матчи, сыгранные после изменения.</div>
        </div>
        <div class="set-group">
            <div class="set-label">Перенос на другое устройство</div>
            <div class="set-seg">
                <button type="button" data-backup="export">⬇️ Сохранить всё в файл</button>
                <label class="set-file-btn">⬆️ Загрузить из файла<input type="file" id="set-import" accept=".json,application/json" hidden></label>
            </div>
            <small class="muted set-note">В файл попадают все сохранения, карьера, серии, редактор команд, рекорды, достижения и настройки. На другом устройстве откройте игру → Настройки → «Загрузить из файла».</small>
        </div>
        <button type="button" class="btn-secondary set-done" data-quit="1">Выход из игры</button>
        <button type="button" class="btn-primary set-done" data-done="1">Готово</button>
    </div>`;
    document.body.appendChild(el);
    if (typeof renderMobileNav === 'function') renderMobileNav();
    el.addEventListener('click', e => {
        if (e.target === el || e.target.closest('.pc-close') || e.target.closest('[data-done]')) {
            el.remove();
            if (typeof renderMobileNav === 'function') renderMobileNav();
            return;
        }
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.quit) { el.remove(); InstalledGame.quit(); return; }
        if (b.dataset.app) { openAppHub(b.dataset.app); return; }
        if (b.dataset.window) { setPref('fullscreen', b.dataset.window === 'full'); InstalledGame.syncDisplay(); }
        else if (b.dataset.theme) { setPref('theme', b.dataset.theme); applyPrefs(); }
        else if (b.dataset.accent) { setPref('accent', b.dataset.accent); applyPrefs(); }
        else if (b.dataset.sound) setSoundMode(b.dataset.sound);
        else if(b.dataset.graphics){
            Telecast.setQuality(b.dataset.graphics);
            el.querySelector('#graphics-status').textContent=graphicsNote();
            b.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
        }
        else if (b.dataset.sp) setPref('spMode', b.dataset.sp);
        else if (b.dataset.backup === 'export') { exportAllData(); return; }
        else return;
        const group = b.parentElement;
        group.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
    });
    const imp = el.querySelector('#set-import');
    if (imp) imp.onchange = () => { const f = imp.files && imp.files[0]; if (f) importAllData(f); imp.value = ''; };
    el.querySelectorAll('[data-pref]').forEach(inp => inp.onchange = () => { if (inp.dataset.pref === 'view3d') Telecast.enable(inp.checked); else setPref(inp.dataset.pref, inp.checked); if (inp.dataset.pref === 'camera' && typeof renderCameraToggle === 'function') renderCameraToggle(); });
    const sp = el.querySelector('#set-speed');
    sp.oninput = () => {
        const speed = MATCH_SPEEDS[sp.value];
        setPref('speed', speed);
        setText('set-speed-val', matchSpeedLabel(speed));
        sp.setAttribute('aria-valuetext',matchSpeedLabel(speed));
        setMatchSpeed(speed);
    };
}

function initSettings() {
    applyPrefs();
    $('btn-settings').onclick = openSettings;
}

// ----- Перенос всех данных игры в файл и обратно -----
const BACKUP_KEYS = new Set([
    SAVE_KEY, SLOTS_KEY, PREFS_KEY, SOUND_KEY, CAREER_KEY, NATION_CAREER_KEY, HALL_KEY,
    ACH_KEY, MUSEUM_KEY, H2H_KEY, CUSTOM_KEY, PUBLISHED_KEY, 'footballSimPro.lastTile'
]);

function isBackupKey(key) {
    return !!key && (BACKUP_KEYS.has(key) || key.startsWith(SLOT_PREFIX));
}

function collectBackupData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (isBackupKey(key)) data[key] = localStorage.getItem(key);
    }
    return data;
}

function replaceBackupData(incoming) {
    const previous = collectBackupData();
    const touched = new Set();
    try {
        for (const key of Object.keys(previous)) {
            if (previous[key] === incoming[key]) continue;
            localStorage.removeItem(key);
            touched.add(key);
        }
        for (const [key, value] of Object.entries(incoming)) {
            if (previous[key] === value) continue;
            localStorage.setItem(key, value);
            touched.add(key);
        }
    } catch (error) {
        touched.forEach(key => localStorage.removeItem(key));
        touched.forEach(key => { if (Object.hasOwn(previous, key)) localStorage.setItem(key, previous[key]); });
        return false;
    }
    return true;
}

function exportAllData() {
    const data = collectBackupData();
    const payload = { app: 'football-sim-pro', version: 1, date: new Date().toISOString(), data };
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    if (window.InstalledGame?.save(blob, `football-sim-${stamp}.json`)) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `football-sim-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    notify(`💾 Сохранено записей: ${Object.keys(data).length}`);
}

async function importAllData(file) {
    if (matchInProgress) { notify('Завершите матч, прежде чем загружать сохранения.'); return; }
    if (file.size > 20 * 1024 * 1024) return notify('Слишком большой файл сохранений (максимум 20 МБ).');
    let payload;
    try { payload = JSON.parse(await file.text()); } catch (e) { notify('⚠️ Это не файл сохранений игры'); return; }
    if (!payload || payload.app !== 'football-sim-pro' || payload.version !== 1 || !payload.data || typeof payload.data !== 'object') { notify('⚠️ Это не файл сохранений игры'); return; }
    const incoming = Object.fromEntries(Object.entries(payload.data).filter(([key, value]) => isBackupKey(key) && typeof value === 'string'));
    const count = Object.keys(incoming).length;
    if (!count) { notify('⚠️ В файле нет сохранений'); return; }
    try {
        for (const [key, value] of Object.entries(incoming)) {
            if ([SOUND_KEY, 'footballSimPro.lastTile'].includes(key)) continue;
            const data = JSON.parse(value, (name, entry) => {
                if (['__proto__','prototype','constructor'].includes(name)) throw Error();
                return entry;
            });
            if (data === null || typeof data !== 'object') throw Error();
            if (key === PREFS_KEY && data.speed != null && !Number.isFinite(data.speed)) throw Error();
        }
        if (Object.hasOwn(incoming, SLOTS_KEY)) {
            const slots = JSON.parse(incoming[SLOTS_KEY]);
            if (!Array.isArray(slots) || slots.some(slot => typeof slot?.id !== 'string'
                || !JSON.parse(incoming[SLOT_PREFIX + slot.id]))) throw new Error('Нет данных сохранения');
        }
    } catch (error) { notify('⚠️ В файле повреждены данные сохранений.'); return; }
    const when = payload.date ? new Date(payload.date).toLocaleString('ru-RU') : 'неизвестно';
    const ok = typeof askConfirm === 'function'
        ? await askConfirm(`Загрузить сохранения из файла (${count} записей, от ${when})? Текущие сохранения на этом устройстве будут заменены.`, { ok: 'Загрузить', danger: true })
        : confirm('Заменить сохранения на этом устройстве?');
    if (!ok || matchInProgress) return;
    try {
        if (!replaceBackupData(incoming)) {
            notify('⚠️ Импорт не удался. Прежние сохранения восстановлены.');
            return;
        }
    } catch (e) { notify('⚠️ Хранилище недоступно. Проверьте сохранения перед повторной попыткой.'); return; }
    location.reload();
}

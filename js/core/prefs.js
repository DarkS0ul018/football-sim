// ===== НАСТРОЙКИ ИГРЫ (этого устройства) =====
// Тема, цвет, скорость матча по умолчанию и правила: погода, травмы, дисквалификации, экран перед матчем.
// Хранятся в localStorage; движок читает только правила (здесь нет DOM).

const PREFS_KEY = 'footballSimPro.prefs';
const PREFS_DEFAULT = { theme: 'dark', accent: 'lime', speed: 1, paceVersion: 1, weather: true, injuries: true, bans: true, preview: true, camera: true, view3d: true, graphics: 'auto', hlMode: false, spMode: 'normal' };

const MATCH_SPEEDS = [1,1.25,1.5,1.75,2,3,4,5,6,7,8,9,10];
function matchSpeedValue(value) {
    const n=Number(value);
    if (!Number.isFinite(n)) return 1;
    return MATCH_SPEEDS.reduce((a,b)=>Math.abs(n-b)<Math.abs(n-a)?b:a);
}

function matchSpeedLabel(speed) {
    return '×' + String(speed).replace('.',',');
}

let prefs = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
        // До версии 53 деление 5 было значением по умолчанию, а не пятикратным ускорением.
        const speed = !saved.paceVersion && Number(saved.speed) === 5 ? 1 : matchSpeedValue(saved.speed);
        return { ...PREFS_DEFAULT, ...saved, speed, paceVersion: 1 };
    } catch (e) { return { ...PREFS_DEFAULT }; }
})();

function setPref(key, value) {
    prefs = { ...prefs, [key]: value };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
}

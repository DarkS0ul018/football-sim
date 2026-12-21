// В установленных сборках HTML, графика и данные поставляются одним пакетом.
window.InstalledGame = (() => {
    const release = Number(document.querySelector('meta[name=game-release]')?.content);
    const android = location.origin === 'https://appassets.androidplatform.net' && !!window.FootballDevice;
    const windows = location.origin === 'https://footballsim.example';
    const platform = release && (android ? 'Android' : windows ? 'Windows' : '');
    const site = 'https://darks0ul018.github.io/football-sim/downloads/';
    let busy = false, newer = 0;

    function save(blob, filename) {
        if (!android) return false;
        const reader = new FileReader();
        reader.onerror = () => notify('Не удалось подготовить файл.');
        reader.onload = () => FootballDevice.save(filename, reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
        return true;
    }

    async function check() {
        if (busy) return;
        busy = true;
        const button = $('app-check');
        button.disabled = true;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
            const response = await fetch(site + 'version.json?check=' + Date.now(),
                {cache: 'no-store', credentials: 'omit', signal: controller.signal});
            if (!response.ok) throw Error();
            const {version} = await response.json();
            if (!Number.isSafeInteger(version) || version < 1) throw Error();
            newer = version > release ? version : 0;
            setText('app-version', newer
                ? `Доступна версия ${newer}. Скачайте и откройте файл после матча. Установите поверх текущей версии, чтобы сохранить прогресс.`
                : `Установлена версия ${release}. Проверка выполняется автоматически.`);
            button.textContent = newer ? 'Скачать обновление' : 'Проверить обновления';
            $('btn-install').classList.toggle('has-update', !!newer);
        } catch {
            if (!newer) setText('app-version', `Версия ${release}. Нет связи с сервером обновлений. Игра доступна офлайн.`);
        } finally {
            busy = false;
            clearTimeout(timer);
            button.disabled = false;
        }
    }

    function init() {
        document.documentElement.classList.add('is-standalone');
        for (const id of ['windows-setup', 'android-setup', 'browser-setup']) $(id).hidden = true;
        $('native-info').hidden = false;
        setText('native-title', 'Football Sim Pro · ' + platform + ' · v' + release);
        setText('app-cache', 'Готово. Игра, составы и графика уже на устройстве.');
        $('app-check').onclick = () => {
            if (!newer) return check();
            if (matchInProgress) return notify('Завершите матч перед обновлением.');
            if (android) FootballDevice.update();
            else window.chrome.webview.postMessage('update');
        };
        window.addEventListener('online', check);
        setInterval(() => { if (!document.hidden && navigator.onLine) check(); }, 1800000);
        check();
    }
    return { platform, init, save };
})();

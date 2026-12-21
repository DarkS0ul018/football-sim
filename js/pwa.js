// Установка, состояние кэша и безопасная смена версии.
function openAppHub(tab = 'device') {
    const panel = $('app-hub');
    panel.querySelectorAll('[data-hub]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.hub === tab)));
    $('app-device').hidden = tab !== 'device';
    $('app-cloud').hidden = tab !== 'cloud';
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
}

(() => {
    const hub = $('app-hub');
    const sw = navigator.serviceWorker;
    const standalone = matchMedia('(display-mode: standalone)');
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(navigator.userAgent);
    const windows = /Windows/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Windows';
    $('windows-options').open = windows;
    $('android-options').open = android;
    $('browser-setup').hidden = windows || android;
    if (windows) $('app-device').prepend($('windows-setup'));
    else if (!android) $('app-device').prepend($('browser-setup'));
    $('backup-download').onclick = exportAllData;
    $('backup-upload').onclick = () => $('backup-input').click();
    $('backup-input').onchange = e => {
        const input = e.target, file = input.files[0];
        input.value = '';
        if (file) { hub.close(); importAllData(file); }
    };
    let installed = false, prompt, registration, checking, media, applying, snooze, countdown;
    const network = () => setText('app-network', navigator.onLine ? 'В сети' : 'Без сети');
    function installState() {
        const ready = installed || standalone.matches || navigator.standalone;
        document.documentElement.classList.toggle('is-standalone', !!ready);
        $('app-install').hidden = windows || ready || !prompt;
        setText('app-platform',ready ? 'Установлено' : ios ? 'Установка на iPhone и iPad'
            : android ? 'Установка на Android' : 'Установка на компьютер');
        setText('app-guide', ready ? 'Запускайте игру с иконки приложения.'
            : location.protocol === 'file:' ? 'Для установки откройте сайт игры через HTTPS.'
            : prompt ? 'Игра получит свою иконку и будет открываться в отдельном окне.'
            : ios ? 'Откройте игру в Safari. Нажмите «Поделиться» → «На экран Домой». Включите «Открывать как веб-приложение», если доступно, и нажмите «Добавить».'
            : android ? 'Откройте меню Chrome ⋮ → «Добавить на главный экран» → «Установить».'
            : 'В Chrome или Edge нажмите значок установки в адресной строке. В Edge также доступно меню «Приложения». Если игра уже установлена, откройте её из меню «Пуск».');
    }
    window.addEventListener('beforeinstallprompt', event => {
        if (ios) return;
        event.preventDefault();
        if (windows || android || InstalledGame.platform) return;
        prompt = event;
        installState();
    });
    window.addEventListener('appinstalled', () => { installed = true; prompt = null; installState(); });
    standalone.addEventListener?.('change',installState);
    $('app-install').onclick = async () => {
        if (!prompt) return;
        const request = prompt;
        prompt = null;
        try { await request.prompt(); await request.userChoice; }
        catch { setText('app-platform','Используйте меню браузера'); }
        installState();
    };
    $('btn-install').onclick = () => openAppHub($('btn-install').classList.contains('needs-attention') ? 'cloud' : 'device');
    $('app-close').onclick = () => hub.close();
    hub.addEventListener('close', () => {
        $('sync-password').value = $('sync-token').value = '';
        autoUpdate();
    });
    hub.querySelectorAll('[data-hub]').forEach(button => button.onclick = () => openAppHub(button.dataset.hub));
    installState();
    GameCloud.init();
    network();
    if (InstalledGame.platform) {
        window.addEventListener('online', network);
        window.addEventListener('offline', network);
        window.addEventListener('football-home', () => GameCloud.schedule());
        return InstalledGame.init();
    }

    function send(worker, type, timeout = 4000) {
        return new Promise(resolve => {
            const channel = new MessageChannel();
            const finish = result => { clearTimeout(timer); channel.port1.close(); resolve(result); };
            const timer = setTimeout(() => finish(null), timeout);
            channel.port1.onmessage = event => finish(event.data);
            try { worker.postMessage(type, [channel.port2]); } catch { finish(null); }
        });
    }
    function progress(value) {
        const bar = $('media-progress');
        const complete = value && value.done === value.total;
        if (value) { bar.max = value.total; bar.value = value.done; }
        bar.hidden = !value || complete;
        $('app-media').hidden = !navigator.onLine || !!media || complete;
        setText('app-cache', complete ? 'Готово. Игра, эмблемы и флаги доступны без сети.'
            : 'Игра доступна офлайн. ' + (value ? 'Графика ' + value.done + ' из ' + value.total + '.' : 'Подготовка графики…'));
    }
    async function download() {
        if (media || !registration?.active) return;
        const worker = registration.active;
        const info = await send(worker,'status');
        if (media || !info) return;
        if (info.progress && info.progress.done === info.progress.total) return progress(info.progress);
        media = setInterval(async () => {
            if (hub.open) progress((await send(worker,'status'))?.progress);
        }, 1200);
        progress(info.progress);
        const done = await send(worker,'media',180000);
        clearInterval(media);
        media = null;
        progress(done);
    }
    $('app-media').onclick = download;
    const safe = () => screens.home.classList.contains('active') && !matchInProgress && !GameCloud.busy
        && !document.hidden && !document.querySelector('.confirm-overlay, dialog[open]:not(#entry-screen)');
    function version(message) {
        setText('app-version',message);
        setText('app-check',registration?.waiting ? 'Применить обновление' : 'Проверить обновления');
    }
    async function activate() {
        const worker = registration?.waiting;
        if (!worker || applying) return;
        if (!safe()) return version('Вернитесь в главное меню и закройте открытые окна. Игра сохранит текущую версию до завершения матча.');
        applying = true;
        const ok = await send(worker,'activate');
        if (!ok) {
            applying = false;
            version('Закройте другие окна игры и повторите обновление.');
            $('app-update').hidden = true;
        }
    }
    function autoUpdate() {
        if (!registration?.waiting || applying || snooze || countdown) return;
        version('Обновление загружено. Установка в главном меню.');
        if (!safe()) return;
        setText('update-message','Обновление готово. Перезапуск через 8 секунд.');
        $('app-update').hidden = false;
        countdown = setTimeout(() => {
            countdown = null;
            $('app-update').hidden = true;
            if (safe()) activate();
        },8000);
    }
    $('update-later').onclick = () => {
        snooze = true;
        clearTimeout(countdown);
        countdown = null;
        $('app-update').hidden = true;
        version('Обновление готово. Примените его здесь или закройте все окна игры.');
    };
    async function check() {
        if (checking || !registration || !navigator.onLine) return;
        checking = true;
        try {
            await registration.update();
            if (registration.waiting) autoUpdate();
            else version(registration.installing ? 'Скачиваем новую версию…' : 'Установлена актуальная версия. Проверка выполняется автоматически.');
        } catch { version('Нет связи с сервером обновлений. Повторим позже.'); }
        finally { checking = false; }
    }
    $('app-check').onclick = () => {
        if (!registration) return register();
        if (!registration.waiting) return check();
        if (!screens.home.classList.contains('active') || matchInProgress) return version('Обновление будет доступно в главном меню.');
        hub.close();
        document.querySelector('.settings-overlay')?.remove();
        activate();
    };
    window.addEventListener('football-home', () => { GameCloud.schedule(); autoUpdate(); });
    window.addEventListener('offline', () => {
        network();
        if (!registration?.waiting) version('Проверим обновления при подключении.');
    });
    window.addEventListener('online', () => { network(); if (!registration) register(); else { check(); download(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) autoUpdate(); });
    if (!sw || !isSecureContext || location.protocol === 'file:') {
        setText('app-cache','Для автономной игры откройте сайт через HTTPS.');
        $('app-check').hidden = true;
        return version('Обновления недоступны при таком запуске.');
    }
    sw.addEventListener('controllerchange', () => {
        if (!applying) return;
        applying = false;
        if (safe()) location.reload();
        else version('Версия обновлена. Перезапустите игру после матча.');
    });
    async function register() {
        try {
            registration = await sw.register('sw.js',{updateViaCache:'none'});
            const watch = () => {
                const worker = registration.installing;
                worker?.addEventListener('statechange', () => {
                    if (worker.state === 'installed') setTimeout(autoUpdate, 100);
                    if (worker.state === 'redundant') {
                        if (!registration.active) setText('app-cache','Установка не завершена. Проверьте подключение и свободное место.');
                        version('Загрузка прервалась. Повторите проверку.');
                    }
                });
            };
            registration.addEventListener('updatefound',watch);
            watch();
            if (registration.waiting) autoUpdate();
            await sw.ready;
            version(registration.waiting ? 'Новая версия загружена.' : navigator.onLine
                ? 'Автоматическая проверка при запуске и во время игры.' : 'Проверим обновления при подключении.');
            download();
        } catch {
            setText('app-cache','Не удалось настроить офлайн. Проверьте доступ браузера к хранилищу.');
            version('Повторите подключение при наличии сети.');
        }
    }
    const local = ['127.0.0.1','localhost'].includes(location.hostname);
    if (!local || new URLSearchParams(location.search).has('sw')) {
        register();
        setInterval(() => { if (!document.hidden) check(); }, 30 * 60 * 1000);
        setInterval(() => { if (registration?.waiting) autoUpdate(); }, 15000);
    } else version('Локальная разработка. Для офлайн-кэша используйте ?sw=1.');
})();

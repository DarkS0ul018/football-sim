// Это решение нужно до первого кадра, в том числе при обновлении PWA.
try {
    if (sessionStorage.getItem('footballSimPro.entered')) {
        document.documentElement.classList.add('session-entered');
    }
} catch { /* Без хранилища доступен обычный вход. */ }

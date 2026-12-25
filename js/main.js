// ===== ТОЧКА ВХОДА =====
// Порядок подключения скриптов задан в index.html:
// data → core (state, engine, tournament, storage) → ui → main

applyCustomData(); // правки из редактора команд — до всего остального
// Свежий опубликованный стандарт с сайта: если изменился — обновляем открытые экраны
fetchPublishedData(() => {
    if (screens.editor && screens.editor.classList.contains("active")) { renderEditorList(); renderEditorForm(); }
    if (screens.setup && screens.setup.classList.contains("active") && typeof onTeamTypeChange === "function") onTeamTypeChange();
    if (screens.home.classList.contains("active")) renderHome();
});
initStatTabs();
initEditorScreen();
initSetupScreens();
initHome();
initSeriesScreen();
initPassMap();
initSettings();
initTools();
applyIcons();
initShowcase();
initPickerScreen();
initMatchScreen();
initTacticsScreen();
initSound();
initTransfersScreen();
// Быстрые действия с иконки установленной игры ведут сразу в нужный раздел.
const launchSection = new URLSearchParams(location.search).get('section');
if (['career', 'series', 'archive', 'resume'].includes(launchSection)) {
    const url = new URL(location.href);
    url.searchParams.delete('section');
    history.replaceState(history.state, '', url);
    if (launchSection === 'resume') {
        if (latestSlot()) resumeTournament();
        else notify('Пока нет сохранённых турниров');
    }
    else if (launchSection === 'career') openModeSheet('career');
    else showHomeSection(launchSection, true);
} else initEntryScreen();
document.body.classList.remove('entry-pending');

// Следующий сезон начинается с трансферного окна
$('btn-next-season').onclick = openTransferWindow; // для сборной результаты ставят «Следующий турнир»

$('btn-restart').addEventListener('click', () => {
    clearSave();
    startNewSlot();
    state.activeMatch = null;
    $('hall-card').open = false;
    renderResumeCard();
    renderHall();
    goHome();
    showHomeSection('tournaments');
    $('home-title').focus({preventScroll:true});
});

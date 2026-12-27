# Мяч на экране быстрого матча

В игре используется готовый файл [match-flight.webp](../../assets/match-flight.webp). Атлас из 24 кадров занимает одну строку шириной 3 840 пикселей. Темп вращения задаёт CSS, при включённом ограничении движения остаётся статичный кадр. Проект не загружает графические библиотеки во время матча.

Для повторной генерации использованы Three.js 0.180.0, Blender 4.5.18, Rive CLI 1.16.0 и Playwright Core 1.58.2 с Chromium. Сцену и геометрию можно редактировать независимо. При запуске из корня проекта в PowerShell переменная CHROME_PATH задаёт путь к локальному Chrome. Node находит three и playwright-core по стандартным путям или через NODE_PATH.

```powershell
New-Item -ItemType Directory -Force android/work/art47 | Out-Null
node tools/graphics/ball.cjs
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/graphics/render.py
$steps = foreach ($i in 0..23) {
    "screenshot android/work/art47/streak$i.png"
    'advance 2'
}
$steps | rive tools/graphics/streaks --commands
node tools/graphics/atlas.cjs
node tools/check-friendly.cjs
```

Первая команда Node строит усечённый икосаэдр и вращение в Three.js. В Blender из панелей формируется поверхность мяча и рассчитывается студийное освещение. Rive рисует линии движения. Последняя сборочная команда объединяет слои вне игры через Canvas. Исходная анимация Rive находится в [scene.rml](streaks/scene.rml).

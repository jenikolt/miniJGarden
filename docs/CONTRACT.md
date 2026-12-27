# Контракт модулей «Сэкитэй»

Миниатюра японского сада камней. Three.js r188, TypeScript (strict), сборка esbuild, без внешних запросов в рантайме.
Настроение: тихий вечер в Киото, стилизованный реализм ручной работы (дорогая диорама), НЕ «лоу-поли демо» и не пластик.
Приглушённая тёплая палитра, акценты: красный клён, карпы, огни фонарей. Главный герой — песок; остальное его обрамляет.

Чай, мостик и пейзажи: [CONTRACT-tea.md](CONTRACT-tea.md).

## Правила
1. Меняй ТОЛЬКО свои файлы. Нужна правка в ядре (`src/core`, `src/main.ts`, `tools`) — напиши ведущему в отчёте.
2. Файл кода: семантический блок, цель до 600–800 строк, жёсткий максимум 800 строк / 30k токенов. Проверка вместе с типами: `pnpm run check`.
   Без `any`, `@ts-ignore` и `as unknown as`. Договоры между частями — в `src/core/types.ts`; импорт с расширением `.ts`, типы — через `import type`. Только стираемый синтаксис (без enum и namespace): node запускает файлы как есть.
3. Git не трогать: коммиты делает ведущий.
4. Координаты только из `src/core/layout.ts` (`heightAt`, `pondSDF`, `isLawn`, `PLACES`…).
5. Никаких сетевых запросов в рантайме. Скачивать при разработке — только CC0, источник и лицензию записать в `docs/CREDITS-<роль>.md`.
6. Временные файлы: `qa/` (в .gitignore).
7. Комментарии в коде по-русски, коротко.

## Интерфейс части
`export function createX(ctx: Ctx)` → `{ group: THREE.Group, update(dt, t), ...api }`. `ctx.scene.add(group)` делает main.

`ctx`: `THREE, scene, camera, renderer, canvas, bus, env, layout, mats, models, quality{mobile,tier,density,shadowSize}, parts{sky,world,sand,flora,props,life,audio,game}, app, shadowsDirty, QA`.
Порядок создания: mats → models → sky → world → sand → flora → props → life → audio → game. В update доступны все части, но проверяй `ctx.parts.x?.`.

`env`: `hour, night 0..1, dusk 0..1, lantern 0..1, sunDir, wind{x,z,strength 0.1..1,gust 0..1}, uniforms{uTime,uWind(vec3: x,z,strength),uNight,uLantern}` — подключай эти объекты uniforms напрямую в onBeforeCompile / ShaderMaterial.

Обязательные части: mats, sky, world, sand, game. Сбой остальных не мешает войти в сад; часть, упавшая пять кадров подряд, замирает.

## Песок: менять сад можно только командами `ctx.parts.sand`
Песок один владеет камнями, картой высот, отменой и записью. Интерфейс и ввод зовут команды и не трогают `ops` в обход них (кроме чтения: `near`, `group`, `template`).

| команда | что делает |
|---|---|
| `beginStroke`, `endStroke` | штрих рукой: один шаг отмены |
| `newStone`, `liftStone` → `releaseStone(st, out)` / `rollback()` | камень в руке; `rollback` возвращает всё как было и не оставляет шага отмены |
| `turnStone`, `scaleStone`, `removeStone`, `plant`, `clearGreens`, `ringStone` | правка камня |
| `rakeAll`, `preset`, `reset`, `undo` | весь сад; `undo` и `reset` прерывают начатую автоматическую работу |
| `load`, `save`, `saveNow`, `touch` | запись: `touch()` просит записать прогресс, не меняя песок |

Непрочитанная запись не затирается: её копия остаётся в хранилище под ключом `unreadable`.

## Материалы: `ctx.mats.get(name)` — общий экземпляр, цвет умножается на vertex color
**vertexColors включены у всех**: у любой геометрии вне `Batch` должен быть атрибут `color` (`kit.tint(g, 0xffffff)`), иначе она чёрная.
UV в МЕТРАХ (1 UV = 1 м) — помощники кита так и делают. Вариации цвета — через vertex color / instanceColor.
Имена: `stone stoneDark stoneMoss gravel wood woodDark woodOld bamboo bambooGreen plaster roof tatami paper rope metal gold red cloth grass moss soil pondBed bark leaf leafMaple pineNeedle ceramic fur plain`.
`leaf`, `leafMaple`, `pineNeedle`, `bambooGreen`-листва: художник делает только цвет/фактуру; качание на ветру — владелец флоры в своём клоне материала. `paper` — светится по `uLantern`.

## Кит: `src/core/kit.ts`
`rng(seed)`, `box(w,h,d,bevel)`, `cyl`, `tube`, `boxUV`, `tint`, `mat4(x,y,z,rx,ry,rz,s)`, `Batch(mats).add(geo, mat, matrix, color).addObject(obj, matrix).build({name})`, `instanced(...)`, `damp/lerp/clamp/smoothstep`.
Используй `rng(seed)`, а не Math.random, для расстановки.

## Модели Blender: `ctx.models.get('имя')` → клон Object3D или null
Начало координат — центр низа, +Y вверх, метры. Имена материалов = имена mats. ВСЕГДА имей процедурный запасной вариант при null (модели появляются в процессе; не дублируй тонкую работу моделлера — запасной вариант простой).
| файл | имена |
|---|---|
| rocks.glb | `rock_tall_1..2` (стоячие, h≈1.0), `rock_low_1..3` (лежачие, h≈0.45, w≈1.0), `rock_flat_1..2` (плоские, h≈0.25,w≈0.9), `rock_arch_1` (наклонный, h≈0.7), `pebble_1..4` (~0.2), `step_1..3` (плоские камни дорожки, ⌀≈0.62, h≈0.1), `shore_1..3` (береговые, ~0.5) |
| props.glb | `toro_kasuga` (h≈1.55), `toro_yukimi` (h≈0.85), `tsukubai` (⌀≈0.7,h≈0.5), `andon` (h≈0.5), `chochin` (бумажный фонарь h≈0.36, начало — точка подвеса СВЕРХУ), `furin` (колокольчик без язычка ⌀≈0.11, начало — точка подвеса сверху), `teapot`, `cup`, `rake` (грабли, лежит вдоль +Z, 1.5 м) |
| trees.glb | `pine_trunk` (нивaки, h≈3.1), `maple_trunk` (h≈3.0). Точки крон — пустышки-дети с именами `tip_*` (позиция; scale.x — радиус облака) |
Световая камера фонарей: в моделях проёмы открыты; свет/бумагу внутри (`paper`) моделлер кладёт отдельным мешем.

## События шины `ctx.bus.on/emit`
Полный список с типами — `BusEvents` в `src/core/types.ts`: шина не примет чужое имя или неполные данные.

| событие | данные | источник → потребитель |
|---|---|---|
| `shishi:knock` | {x,y,z} | декоратор-2 → звук |
| `shishi:pour` | {x,y,z} | декоратор-2 → звук |
| `chime:ring` | {x,y,z,power 0..1,index} | декоратор-2 → звук |
| `ema:clack` | {x,y,z,power} | декоратор-2 → звук |
| `lanterns:on/off`, `wind:gust` | {power} | ядро → все |
| `lantern:lit` | {x,y,z,index} | декоратор-2 → звук |
| `koi:splash`, `frog:plop` | {x,y,z,power} | аниматор → звук, вода (`parts.world.ripple(x,z,power)`) |
| `cat:purr`, `cat:meow`, `bird:sing`, `cricket:chirp` | {x,y,z} | аниматор → звук |
| `sand:rake` | {speed, tool, source, x,z} (каждый кадр движения), `sand:end` {tool, source, length}. source — кто провёл: `hand whole ring preset start reset undo`; длина штриха рукой — в метрах | песок → звук |
| `stone:lift`, `stone:place` {size 0..1,x,z}, `stone:bump` {power}, `stone:select`, `stone:edit`, `stone:remove`, `bush:place`, `garden:reset`, `sand:history` {n} | | песок → звук, игра |
| `pointer:tap` | {point: Vector3, x, z, object} | ядро → все (тап вне песка: дразнить карпов, гладить кота, качнуть колокольчик) |
| `save:ok`, `save:error`, `part:broken` {key} | | песок, ядро → интерфейс |
| `ui:click`, `ui:open`, `ui:close` | | интерфейс → звук |
| `game:principle` {id,on}, `game:milestone` {id,title,text}, `game:koan` {text}, `game:progress` (прогресс стоит записать) | | игра → интерфейс, звук |

Интерактивные объекты: `object.userData.action = 'cat' | 'chime' | 'shishi' | 'lantern' | 'koi' …`, реакцию делает сама часть по `pointer:tap`.

## Бюджет (вся сцена, десктоп): ≤ 220 draw calls, ≤ 650k треугольников, считая кадр без перерисовки теней, CPU кадра ≤ 3 мс
Доли треугольников: мир 120k, флора 260k, реквизит 90k, жизнь 50k, песок с камнями 100k. Мобильный: `quality.density` 0.6.
Статику сливать через `Batch`, повторы — `instanced`. В update не создавать объекты/замыкания. PointLight — ВСЕГО не больше 3 на сцену (их ставит декоратор-2, без теней); остальное свечение — emissive, спрайты-ореолы, пятна на земле аддитивными плоскостями.
GLSL: WebGL2/iOS Safari, highp, без extensions.

## Проверка глазами (обязательна)
`node tools/shot.mjs --only=sky,world --hour=16 --cam="8,6,14,0,0,0;…" --size=1100x700 --out=qa/<роль>.png` — затем открой PNG через Read и критически оцени.
Инструмент сам собирает, ждёт очереди к единственному браузеру и рисует считаные кадры. НЕ запускай другие браузеры, dev-серверы и циклы рендера; `--steps` ≤ 200. Кадров делай столько, сколько нужно, но по делу (ориентир ≤ 15 запусков). Час: 11 день, 16.2 базовый, 18.4 закат, 19 вечер с огнями, 22 ночь.
Базовая камера: `8.5,9.5,18.5,-0.5,0.2,0` (fov 32). Игрок может приблизиться вплотную к песку и облететь сад.

## Отчёт ведущему
До 15 строк: файлы, api, треугольники/draw calls, что просишь изменить в ядре, известные недостатки. Без пересказа процесса.

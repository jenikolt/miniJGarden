# Источники: материалы и свет

Все фотографические текстуры — CC0 1.0 (общественное достояние). Обработка: `tools/textures/prepare.py`
(нейтральное альбедо, выравнивание крупных пятен, упаковка «нормаль XY + шероховатость», webp).

| набор `assets/textures/*` | источник | лицензия |
|---|---|---|
| rock | Poly Haven — [Rock Boulder Dry](https://polyhaven.com/a/rock_boulder_dry) | CC0 |
| rockdark | Poly Haven — [Seaside Rock](https://polyhaven.com/a/seaside_rock) | CC0 |
| gravel | Poly Haven — [Clean Pebbles](https://polyhaven.com/a/clean_pebbles) | CC0 |
| wood | Poly Haven — [Teak Veneer](https://polyhaven.com/a/teak_veneer) | CC0 |
| woodold | Poly Haven — [Rough Wood](https://polyhaven.com/a/rough_wood) | CC0 |
| plaster | Poly Haven — [Patterned Clay Plaster](https://polyhaven.com/a/patterned_clay_plaster) | CC0 |
| bark | Poly Haven — [Pine Bark](https://polyhaven.com/a/pine_bark) | CC0 |
| soil | Poly Haven — [Brown Mud](https://polyhaven.com/a/brown_mud) | CC0 |
| bed | Poly Haven — [River Small Rocks](https://polyhaven.com/a/river_small_rocks) | CC0 |
| tatami | Poly Haven — [Tatami Mat Borderless](https://polyhaven.com/a/tatami_mat_borderless) | CC0 |
| grass | ambientCG — [Grass001](https://ambientcg.com/a/Grass001) | CC0 |
| moss | ambientCG — [Moss002](https://ambientcg.com/a/Moss002) | CC0 |
| bamboo, weave, rope, washi, noise | процедурные, созданы для проекта скриптом `prepare.py` | как проект |

Небо, туман, холмы, вода и облака — процедурные шейдеры (`src/art/backdrop.ts`). Картинки дальних пейзажей сгенерированы для проекта: [ART.md](ART.md).
Исходники 1K в репозиторий не входят; для пересборки положите их в папку как `<id>_d|n|r|a.jpg` (Poly Haven) и `acg/<Id>/…` (ambientCG).

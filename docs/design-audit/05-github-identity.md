# GitHub identity redesign — итог

**Дата:** 2026-12 · **Основание:** решения от 2026-12-24 (полностью буквальная идентичность GitHub, ledger по умолчанию, карточная сетка удалена; шрифт Geist вместо Mona Sans — в Mona Sans нет кириллицы).
**Вход:** `DESIGN.md` (getdesign, `github`), `03-visual-ux-r2.md`, `04-impl-a11y-perf-r2.md`.

---

## 1. Что взято из DESIGN.md и что отброшено

Взято: hairline-ячейки вместо плавающих карточек, одна зелень на primary-действие, моно для цифр и лейблов, вес заголовков 400–480, радиусы 0/4/6/8/12, 8px-шкала, цвет только в данных, синие ссылки отдельным токеном.

Отброшено (противоречит аудиту или десктоп-инструменту): uppercase-моно eyebrow с зелёным блок-курсором (бан-матрица #6), hero 56px, колонка 1184–1280px, padding ячейки 64px и секции 96px, graph-paper-полосы, marquee, pricing-тиры, логотип и Octocat (чужая торговая марка).

## 2. Токены (проверено контраст-тестом против всех трёх поверхностей)

| Токен | GitHub Dark (дефолт) | GitHub Light |
|---|---|---|
| bgCanvas / bgSurface / bgElevated | `#000000` / `#0f1511` / `#1f1f1f` | `#ffffff` / `#f2f5f3` / `#e4e7e5` |
| borderDefault / Strong / Control | `#191f1b` / `#353d37` / `#6b726c` | `#d2d9d4` / `#b6bfb8` / `#66756b` |
| textPrimary / Secondary / Muted | `#ffffff` / `#f0f6fc` / `#a4aea6` | `#1f2328` / `#3f4a44` / `#58635b` |
| accent (текст/фокус) | `#5fed83` | `#0d6731` |
| accentSolid / hover / accentFg | `#08872b` / `#0d6731` / `#ffffff` | `#08872b` / `#0d6731` / `#ffffff` |
| link | `#a2daff` | `#0055d5` |
| statAdd / statDel / statWarn | `#3fb950` / `#ff7b72` / `#d29922` | `#187734` / `#c9212d` / `#7d4e00` |

`ensureContrast` теперь считает против **худшей из трёх поверхностей** (было — только против canvas): это закрывает S1-1. Замер в рантайме после правки: минимум по всем темам — 4.50 для текстовых токенов и 3.01 для `--border-control` (Nord, Solarized Dark).

Шрифты: **Geist Variable** (latin, latin-ext, cyrillic; один вариативный файл на сабсет, 100–900) вместо IBM Plex Sans; IBM Plex Mono 400/500 остаётся для цифр, лейблов и колонок. `@fontsource/ibm-plex-sans` удалён.

## 3. Структура

- Дашборд — одна рамка с `divide-y`: шапка, ledger, обзорный график, Team Insights как ячейки с общими 1px-границами. `rounded-lg`-карточек на дашборде больше нет (замер: 0 элементов с `rounded-lg`).
- **Ledger — единственный вид** секции контрибьюторов. `featureFlags.ts` (флаг `LEDGER_GRID`), `ContributorCard` и `ContributorMiniChart` убраны из дашборда; карточка осталась только оффскрин-шаблоном для «Export card PNG».
- Шапка: **1 primary (Export) + 2 disclosure (Scope, Filters)**. Три `select` переехали в поповер Scope с видимыми подписями; в кнопке — сводка «ветка · период · метрика». Правило 1-to-3 соблюдено.
- Поповеры получили `.popover-panel` — 140ms `ease-snappy`, `transform-origin: top right` (S3-5).
- `tracking-wider` вычищен полностью (17 мест), добавлены `text-wrap: balance` для заголовков и `pretty` для абзацев.

## 4. Доступность и устойчивость (из отчёта 04)

| Что | Было | Стало |
|---|---|---|
| `null` из Go-биндинга в списках | `TypeError` → белый экран | `asList()` на границе `api/client.ts` для всех `List*` |
| Error boundary | только внутри `<main>` | + вокруг `<Sidebar>` и на корне в `main.tsx` |
| Ошибка бэкенда | пустое состояние «Add a local Git folder…» | `PanelError` с `role="alert"` и кнопкой «Повторить»; `reposError`/`dashboardError` в сторе; 200 с `null` = ошибка |
| Текст ошибки | `Error: {"error":"database is locked"}` | `errorMessage()` вынимает человекочитаемую часть |
| Граница ARIA-диалога | 1408×672 при панели 512 | 512×195 — совпадает с панелью (`panelClassName`) |
| Имя диалога | «Dialog» по умолчанию | `title` обязателен, 11 модалок передают реальный заголовок |
| Возврат фокуса | `activeElement === body` | `onCloseAutoFocus` возвращает фокус на триггер |
| ⌘K Quick Switcher | 220ms `dialog-panel-in` | `instant` → `animation: none` (0ms по матрице Ковальски) |
| Графики | `<canvas>` без имени | `role="img"` + `aria-label` (Overview, Languages) |
| `<html lang>` | всегда `en` | следует за локалью |
| Playwright | фиксированный порт + `reuseExistingServer: true` | `E2E_PORT`, `reuseExistingServer: !CI` |
| Аватары | `text-white` поверх 8 цветов бэкенда (2.09–3.36:1) | `pickForeground()` по цвету |

## 5. Проверки

`npx tsc --noEmit` чисто · `vitest` 25 файлов / 119 тестов зелёные · `vite build` ок · `biome lint` 0 ошибок, 63 warning (без изменений) · рантайм-прогон в Chrome через моки Wails: dark, light, nord, solarized-dark — 0 ошибок в консоли, контраст ≥ AA.

Скриншоты обновлены: `docs/screenshots/dashboard-dark.png`, `dashboard-light.png`.

## 6. Что осталось

- Клавиатурные паттерны дровера (`<div onClick>` → `<button aria-expanded>`, `tablist`/tabpanel) — M4/M5 из отчёта 04.
- Клавиатурное контекстное меню сайдбара (M6) и `memo` для строк ledger (M20).
- `--heat-1/2` остаются ниже 3:1: сознательное отклонение — используется рампа GitHub, у которой ступени тоже ниже 3:1; различие ступеней обеспечивается цветом и hairline-рамкой ячейки.
- Разбиение `WrappedModal` (1627 строк), замена i18next, ленивые профили — P2.

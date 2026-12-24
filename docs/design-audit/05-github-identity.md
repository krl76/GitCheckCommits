# GitHub identity redesign — итог

**Дата:** 2026-12 · **Основание:** решения от 2026-12-24 (полностью буквальная идентичность GitHub, ledger по умолчанию, карточная сетка удалена; шрифт Geist вместо Mona Sans — в Mona Sans нет кириллицы).
**Вход:** `DESIGN.md` (getdesign, `github`), `03-visual-ux-r2.md`, `04-impl-a11y-perf-r2.md`.

---

## 1. Что взято из DESIGN.md и что отброшено

Взято: hairline-ячейки вместо плавающих карточек, одна зелень на primary-действие, моно для цифр и лейблов, вес заголовков 400–480, радиусы 0/4/6/8/12, 8px-шкала, цвет только в данных, синие ссылки отдельным токеном.

Отброшено (противоречит аудиту или десктоп-инструменту): uppercase-моно eyebrow с зелёным блок-курсором (бан-матрица #6), hero 56px, колонка 1184–1280px, padding ячейки 64px и секции 96px, graph-paper-полосы, marquee, pricing-тиры, логотип и Octocat (чужая торговая марка).

## 2. Токены — палитра GitHub Primer

Первая версия брала нейтрали из `DESIGN.md` (там разобран маркетинговый сайт GitHub: `#0f1511`, `#191f1b`, `#353d37` — с зеленоватым оттенком). В самом приложении GitHub нейтрали **сине-серые**, и это заметно глазом. Палитра переписана на значения Primer; зелёный остался только на залитой кнопке-действии и в диффах, ссылки и фокус — синие.

| Токен | GitHub Dark | GitHub Light |
|---|---|---|
| bgCanvas / bgSurface / bgElevated | `#0d1117` / `#161b22` / `#21262d` | `#ffffff` / `#f6f8fa` / `#f3f5f7` |
| borderDefault / Strong / Control | `#30363d` / `#3d444d` / `#6e7681` | `#d0d7de` / `#afb8c1` / `#6e7781` |
| textPrimary / Secondary / Muted | `#e6edf3` / `#c9d1d9` / `#8b949e` | `#1f2328` / `#424a53` / `#57606a` |
| accent (текст/фокус) | `#58a6ff` | `#0969da` |
| accentSolid / hover / accentFg | `#238636` / `#2ea043` / `#ffffff` | `#1f883d` / `#1a7f37` / `#ffffff` |
| link | `#58a6ff` | `#0969da` |
| statAdd / statDel / statWarn | `#3fb950` / `#f85149` / `#d29922` | `#1a7f37` / `#cf222e` / `#7d4e00` |

Два отступления от буквальности, оба ради AA (тест `themes.contrast.test.ts` проверяет каждый текстовый токен против всех трёх поверхностей):

- `--border-control` светлее, чем `border.default` у GitHub: `#30363d` на `#161b22` даёт 1.6:1, а граница контрола обязана держать 3:1 (замер: 3.31 dark / 4.08 light).
- `statWarn` в светлой теме `#7d4e00` вместо `#9a6700`: на приподнятой поверхности последний даёт 4.45.
- `accentFg` в светлой теме зафиксирован белым: `pickForeground` выбирал чёрный (4.64 против 4.52), но на кнопке GitHub текст белый.

`--heat-*` теперь смешивается от `--accent-solid` (зелёный), а не от `--accent`: у GitHub вкладка-теплокарта зелёная, хотя ссылки синие.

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

## 6. Клавиатура дровера и сайдбара (M4, M5, M6, M20 из отчёта 04)

- **M4** — раскрытие коммита в `ContributorDrawer.tsx` было `<div onClick>`. Теперь `<button aria-expanded aria-controls>`, а раскрытый блок — `role="region"` с `aria-labelledby` на кнопку. Внутри кнопки только `span`: `div` внутри `button` — невалидный HTML.
- **M5** — три таба были просто кнопками. Теперь `role="tablist"` + `role="tab"` с `aria-selected`, roving `tabindex` (0 только у активного), переключение стрелками/Home/End вместе с фокусом, панель — `role="tabpanel"` с `aria-labelledby` на активный таб.
- **M6** — контекстное меню сайдбара открывалось только правой кнопкой. Теперь ещё и с клавиатуры: `Shift+F10` / клавиша `ContextMenu` на строке репозитория или заголовке группы. При открытии фокус уходит на первый `menuitem`, стрелки/Home/End ходят по пунктам, `Escape` и `Tab` закрывают и **возвращают фокус** на элемент, с которого меню открыли; меню получило `aria-label` с именем репозитория или группы.
- **M20** — карточек, для которых находка была сформулирована, в дашборде больше нет. Строка ledger уже была `memo`, а её колбэки стабильны (`setActiveAuthorKey` из стора, `openAliases` — `useCallback` в `App.tsx`). Замер инструментированным счётчиком: ввод `alexan` (6 клавиш) при 28 строках — **24 рендера `LedgerRow`** (≈4 на клавишу, а не 28×6 = 168); в отчёте 04 для карточек было 216 на 20 карточек.

Проверено в рантайме: `tablist`/`tab`/`tabpanel` с корректными id, ArrowRight переключает таб и фокус, `aria-expanded` переключается Enter и Space, `aria-controls` указывает на существующий `region`, меню открывается с Shift+F10, стрелки ходят, Escape возвращает фокус на кнопку строки. Закреплено тестами: `App.test.tsx` (+2), `Sidebar.test.tsx` (+1). Итого 121 тест.

## 7. Что осталось

- `--heat-1/2` остаются ниже 3:1: сознательное отклонение — используется рампа GitHub, у которой ступени тоже ниже 3:1; различие ступеней обеспечивается цветом и hairline-рамкой ячейки.
- M21 (`WrappedModal` подписан на весь стор), M22 (`JSON.stringify` в селекторе), M23 (`syncProgress` в 34-полевом селекторе сайдбара) — из отчёта 04, не входили в этот заход.
- Разбиение `WrappedModal` (1627 строк), замена i18next, ленивые профили — P2.

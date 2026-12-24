# Аудит визуала и UX: GitCheckCommits

**Дата:** 2026-06 · **Роль:** Principal Design Technologist / скептический аудитор
**Объект:** `frontend/src` (73 файла, ~15.7k строк), рендер проверен в Chrome 1440×900 / 1100×760
**Метод:** чтение исходников + рантайм-замеры в браузере с моком Wails-рантайма (`page.route("**/wails/runtime")`), скриншоты в `/tmp/audit-shots-1/`

---

## 1. Вердикт

**UI — слоп.** Не «в целом неплохо», а конкретно: это **функциональная копия GitHub-дашборда**, у которой нет ни одного собственного визуального решения, зато есть системный слой, который ломается на собственных же фичах.

Три факта, которые закрывают вопрос:

1. **Палитра — это GitHub Primer, дословно.** `index.css:4-16` = `#0d1117 / #161b22 / #21262d / #30363d / #e6edf3 / #8b949e / #1f6feb / #388bfd / #3fb950 / #f85149`. Это ровно `canvas.default / canvas.subtle / canvas.inset / border.default / fg.default / fg.muted / accent.emphasis / accent.fg / success.fg / danger.fg` из Primer. В `utils/themes.ts:34` тема так и называется — `label: "GitHub Dark"`. `TeamInsightsPanel.tsx:29-32` использует `#0e4429 / #006d32 / #26a641 / #39d353` — это буквально палитра contribution-graph GitHub.
2. **Шрифт — Inter.** `index.css:40`, `fonts.css:1-107`. `frontend-design` прямо перечисляет Inter в списке «overused font families … NEVER use». В связке с палитрой Primer и `rounded-lg` карточками получается «GitHub Dark с Inter» — то есть ноль характера.
3. **Токен-система не работает даже на своих темах.** Под кастомной темой (accent `#e8a33d`, canvas `#0b0e14`) в DOM остаётся **157 элементов**, окрашенных в Primer-цвета: 67×`#58a6ff`, 49×`#f85149`, 32×`#3fb950`, 4×`#238636`, 3×`#1f6feb`, 2×`#8957e5`, 2×`#d29922`. Пользователь выбирает тему — половина интерфейса её игнорирует.

И четвёртый, самый дорогой: **в светлой теме 58 провалов контраста.** `#58a6ff` на белом = **2.53:1**, `#3fb950` на белом = **2.54:1**, `#d29922` на белом = **2.52:1** — при норме 4.5:1. Причина: цвета тёмной темы захардкожены и не имеют светлых вариантов.

---

## 2. 7-осевой quality gate

| # | Ось | Балл | Обоснование (факты) |
|---|---|---|---|
| 1 | **Anti-Slop Purity** | **2 / 5** | Эмодзи-иконок нет ✓, выдуманных метрик нет ✓. Но: 40+ «screaming uppercase» лейблов (`Sidebar.tsx:589,623,985,1012`, `TeamInsightsPanel.tsx:226,235`, `ProfileView.tsx:1257-1280`, `WrappedModal.tsx:721,966,999,1022,1040,1066,1081,1093,1105,1120,1162,1215,1269,1359,1432,1538,1557,1595,1617`); радиальные градиентные блобы (`WrappedModal.tsx:932`); градиентный текст в 3 цвета (`WrappedModal.tsx:735,983`); градиентная CTA indigo→purple (`UnifiedProfileView.tsx:562` — `bg-gradient-to-r from-[#1f6feb] to-[#8957e5]`); дублирование метрик (см. ось 2). |
| 2 | **UX Speed & 1-to-3 Rule** | **1 / 5** | Шапка страницы = **8 равновесных контролов** в одной строке (замер: 3 `select` + 3 `checkbox-label` + 1 icon-button + 1 CTA, `FilterHeader.tsx:44-180`). На 1100px они переносятся на 2 строки (замер: y=92 и y=131). Секция Team Insights содержит **23 пилюли** (`rounded-full`), секция ContributorGrid — **24**. ExportModal — **7 равновесных плиток** (`ExportModal.tsx:132-284`). Тоталы дублируются в 4 местах: `ContributorGrid.tsx:40-50`, `ContributorCard.tsx:92-98`, `ContributorDrawer.tsx:104-112`, `TeamInsightsPanel.tsx:287-292`. **Главный контент (сетка контрибьюторов) начинается на y=1369px — это 1.52 экрана вниз.** На первом экране нет ни одного имени автора, хотя `<h1>` = «Contributors» (`FilterHeader.tsx:47`). |
| 3 | **Typographic Discipline** | **2 / 5** | Два семейства ✓, `font-display: swap` ✓, `Intl.*` для чисел/дат ✓. Но: `tabular-nums` всего в **9 местах** из сотен числовых ячеек; шкала 9/10/11/12/14/20/24 — не модульная, доминируют 10–11px (замер: 65 узлов 11px/400, 44 узла 12px/500, 31 узел 10px/400, 8 узлов 9px/400, 1 узел 24px); 12 вхождений `text-[8px]`/`text-[9px]`; `letter-spacing` разъехался (0.5px, 0.55px, -0.35px, -0.6px); в `fonts.css` нет CJK — китайская локаль падает в системный фолбэк и ломает микрокегль. |
| 4 | **Spacing & Geometric Math** | **2 / 5** | Замер: **378 офф-грид значений** — 227×`6px`, 134×`2px`, 17×`10px` (это `*-1.5`, `*-0.5`, `*-2.5` Tailwind). Карточка: `rounded-lg` (8px) + `p-4` (16px) → формула `radius_inner = radius_outer − padding` даёт отрицательное значение, а внутренние элементы — `rounded-full`/`rounded-md` (6px) — формула нарушена везде. Пять радиусов без шкалы (2/4/6/8/pill; замер: 173×2px, 51×pill, 34×4px, 24×6px, 14×8px). **41 интерактивный элемент меньше 28px**, из них 16×16 (`Sidebar.tsx:632,646,656`) и 12×12 (`Sidebar.tsx:1138`). |
| 5 | **Micro-Interactions & Motion** | **1 / 5** | Замер: **все 183 анимируемых элемента имеют одну и ту же длительность `0.15s`**. Нет иерархии: ни 0ms для высокочастотных действий (⌘K, выбор репозитория, клик по карточке), ни 200–250ms для модалок. Модалки появляются без анимации вообще (`Modal.tsx:19-33` — ни одного `data-[state=open]`). **Ноль `:active` состояний** (единственное `active:` в кодовой базе — `cursor-grabbing`). **Ноль `:focus-visible`** на 73 файла. `transition-all` в 2 местах (`WrappedModal.tsx:793`, `ProfileView.tsx:750`). Плюс: глобальный `prefers-reduced-motion` (`index.css:207-225`) сделан корректно — это единственный плюс оси. |
| 6 | **Accessibility & Keyboard Flow** | **2 / 5** | 58 провалов контраста в light, 6 в dark (белые монограммы на `#d29922` 2.52:1, `#39c5cf` 2.09:1, `#f85149` 3.35:1). `aria-live`/`role=status` — **0 во всём проекте**: тост (`App.tsx:346-350`) не объявляется скринридером. Skip-link отсутствует, `<nav>` — 0 (сайдбар это `<aside>`, `Sidebar.tsx:564`). `role="dialog"` висит на полноэкранной обёртке: замер `[role=dialog]` = **1440×900** (`Modal.tsx:24`, `fixed inset-0`), то есть граница диалога = весь экран. Три `select` в тулбаре без `<label>` (только `title` у одного, `FilterHeader.tsx:117`). В плюс: `aria-label` в 20 файлах, `group-focus-within` для reveal-on-hover строк (`Sidebar.tsx:433,914,1138,1210`). |
| 7 | **Responsive / Linearity** | **2 / 5** | Горизонтального оверфлоу нет (замер: 0) ✓, перенос тулбара корректный ✓. Но: 41 тач-таргет < 28px; сайдбар схлопывается по `window.innerWidth < 760` **один раз при монтировании** (`Sidebar.tsx:72`), без подписки на resize; при 1100px тулбар занимает 2 строки и съедает 78px вертикали до начала контента. |

**Средний балл: 1.7 / 5.** Порог «≥4 по каждой оси» не пройден ни по одной оси.

---

## 3. Находки

Severity: **S1** — ломает продукт/доступность, **S2** — ломает восприятие и иерархию, **S3** — полировка.

### S1 — критично

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| 1 | `frontend/src/index.css:3-35` | `:root`/`html.light` дублируют `THEME_PRESETS[0]`/`[1]` из `utils/themes.ts:31-65`. Плюс `themes.ts:214-239` пишет те же переменные inline на `<html>` — то есть в рантайме побеждает inline, а CSS-блок остаётся мёртвым дублём. | 2 источника правды на 10 токенов; при правке палитры один из них забывают. | Удалить цветовые переменные из `index.css`, оставить только не-цветовые (`--radius-*`, `--space-*`, `--duration-*`). Единственный писатель цвета — `applyThemeToDocument`. |
| 2 | `utils/themes.ts:214-239` + 27 файлов | 622 вхождения hex-литералов, из них **561 вне `themes.ts`**. Замер: **82 DOM-элемента** с `[#hex]` прямо в className. Под кастомной темой остаются окрашенными 157 элементов. | Кастомные темы (фича продукта) визуально не работают; пресеты Nord/Dracula/Tokyo Night/Solarized тоже. | Механическая замена на семантические токены: `#58a6ff` → `var(--accent-text)`, `#238636` → `var(--accent-solid)`, `#f85149` → `var(--stat-del)`, `#3fb950` → `var(--stat-add)`, `#d29922` → `var(--warn)`, `#8957e5` → `var(--accent-2)`. Запретить hex в компонентах правилом biome/lint. |
| 3 | `components/dashboard/TeamInsightsPanel.tsx:153,238,288,333-334`, `OverviewCard.tsx:85,108`, `ContributorCard.tsx:90`, `ExportModal.tsx:154-156,170-172,186-188,202-204,232-234,251,276-278`, `Sidebar.tsx:690,986,1017,1029` | Тёмные Primer-цвета захардкожены и используются в светлой теме. Замер light: **58 нарушений WCAG AA**, в т.ч. `#58a6ff`/белый **2.53:1** (11px!), `#3fb950`/белый **2.54:1**, `#d29922`/белый **2.52:1**, `#f85149`/`#f6f8fa` **3.15:1**. | Светлая тема — официально поддерживаемая — нечитаема. | Ввести парные токены `--accent-text` / `--stat-add` / `--stat-del` / `--warn` со значениями под каждую схему (см. §5). Заменить все `text-[#58a6ff]` на `text-[var(--accent-text)]`. |
| 4 | `components/dashboard/TeamInsightsPanel.tsx:26-33` | `heatCellBg()` возвращает `#0e4429/#006d32/#26a641/#39d353` — палитра GitHub contribution graph, не зависит ни от темы, ни от схемы. В светлой теме тёмно-зелёные ячейки на белом фоне. | Тепловая карта — центральный визуальный элемент секции — единственная цветная вещь на светлом фоне, выглядит вклеенной из другого продукта. | Заменить на 5-ступенчатую шкалу от `--heat-0` до `--heat-4`, выводимую из `--accent` через `color-mix(in oklab, var(--accent) N%, var(--bg-elevated))`. |
| 5 | 73 файла, `:focus-visible` — **0 вхождений** | Ни один элемент не имеет видимого фокус-ринга. `components/modals/AliasManagerModal.tsx:435`: `focus:border-[#58a6ff] outline-none` — это `:focus`, а не `:focus-visible`, и `outline-none` без полноценной замены. | Клавиатурная навигация (а продукт продаёт горячие клавиши!) слепа. | Глобальное правило в `index.css`: `:where(button,a,select,input,textarea,[role="button"]):focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:inherit}`. Убрать `outline-none` из `AliasManagerModal.tsx:435`. |
| 6 | `App.tsx:346-350` | Тост — `<div>` без `aria-live`. `grep aria-live` = 0, `role="status"` = 0 во всём проекте. | Все ошибки (сохранение PNG, экспорт, синк, установка обновления) идут через тост → скринридер их не слышит. | `role="status" aria-live="polite"` на контейнер тоста; `role="alert"` для ошибок. |
| 7 | `App.tsx:208-352`, весь `main.tsx` | **Нет ни одного error boundary.** Воспроизведено: если `ListRepoGroups` вернёт `null` (Go-биндинг возвращает nullable-слайс), `Sidebar` падает с `TypeError: Cannot read properties of null (reading 'find')` — белый экран. Аналогично `TeamInsightsPanel.tsx:311` (`insights.hotspots.length` без optional chaining при том, что `commitHygiene` на :247 проверяется через `&&`). | Любая рассинхронизация фронта и бэкенда после обновления = мёртвое приложение без сообщения. | Обернуть `<main>`-контент и каждую секцию в error boundary с кнопкой «Reload»; выровнять защиту полей в `TeamInsightsPanel`. |
| 8 | `utils/chartOptions.ts:12-21` | **Третий источник правды по цвету**: `chartTheme(isDark)` возвращает `#21262d/#e5e7eb/#8b949e/#656d76/#e6edf3/#1f2328/#1f6feb/#0969da/#161b22/#30363d/#d0d7de`, захардкоженные по булеву `isDark`. Плюс `:84,87,91` — `rgba(31,111,235,…)`, `:83` — `#0d1117`/`#f6f8fa`. | Все графики игнорируют 6 пресетов темы и кастомную тему. Переключение Nord/Dracula меняет всё, кроме графиков — самый заметный визуальный разрыв. | Читать токены из `getComputedStyle(document.documentElement)` в момент сборки опции, а не из `isDark`. Пересобирать опцию по событию смены темы. |
| 9 | `utils/chartOptions.ts:49-51,66,151` | Захардкоженный английский в графиках: `Commits: <b>…`, `name: "Contributions"`. | 4 локали обещаны, а подписи осей и тултипов на графиках — только на английском. В `ru/es/zh` выглядит как недоделка. | `t("chartYAxisName")`, `t("chartTooltipCommits")` — прокинуть переводчик в `buildOverviewOption`/`buildMiniChartOption`. |
| 10 | `components/modals/SettingsModal.tsx:15-25` | Редактор кастомной темы показывает **9 полей** из 10: `accentBarHover` отсутствует в `CUSTOM_COLOR_FIELDS`. Плюс нет никакой валидации контраста введённых пар. | Пользователь может задать hover-акцент, который станет невидимым/кричащим, и не может его исправить. Может задать белый текст на белом — приложение позволит. | Добавить `accentBarHover` в список; добавить live-индикатор контраста для пар `textPrimary/bgCanvas`, `textMuted/bgSurface`, `accentBar/bgCanvas` с порогом 4.5:1 и предупреждением. |
| 11 | `components/modals/Modal.tsx:19-33` | `Dialog.Content` — полноэкранный flex-контейнер (`fixed inset-0 z-50`), замер `[role=dialog]` = 1440×900. `Dialog.Overlay` тоже `fixed inset-0 z-50` (тот же z-index, порядок в DOM решает). Нет `overscroll-behavior: contain`. | Граница ARIA-диалога = весь экран → скринридер читает фон. Скролл «протекает» на `<main>`. | Разделить: overlay `z-40`, content — центрирующий контейнер `z-50`, а `role="dialog"` — на самой панели (внутренний `div`). Добавить `overscroll-behavior: contain` в `index.css`. |
| 12 | `components/dashboard/FilterHeader.tsx:84-171` | Три `<select>` без `<label>`/`aria-label` (только `title` у metric на :117). | Форм-контролы без доступного имени. | `aria-label={t("branchFilterAria")}` и т.д.; визуально — компактные подписи или тултипы. |

### S2 — иерархия, композиция, плотность

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| 13 | `components/dashboard/FilterHeader.tsx:44-180` | Шапка = H1 «Contributors» + бейдж репозитория + подзаголовок + **3 селекта + 3 чекбокса + icon-button + CTA** = 8 равновесных контролов. Замер на 1100px: переносится в 2 строки. | Нарушение правила 1-to-3 (8 > 3). Ни один контрол не читается как главный. Пользователь сканирует 8 элементов вместо 1. | Разделить: (a) заголовочная строка — `<h1>` + чип репозитория + 1 primary CTA «Export»; (b) «Filter» — одна кнопка-поповер, внутри которой все 6 фильтров; (c) активные фильтры — как счётчик-бейдж на кнопке. |
| 14 | `App.tsx:311-324` (порядок) | Порядок: FilterHeader → OverviewCard → TeamInsightsPanel → ContributorGrid. Замер: сетка контрибьюторов начинается на **y=1369px** при высоте вьюпорта 900. | Страница называется «Contributors», но первый экран не показывает ни одного контрибьютора. `main.scrollHeight = 2474` — 2.75 экрана на один набор фильтров. | Поднять `ContributorGrid` сразу под заголовок. `OverviewCard` сжать до полосы-спарклайна высотой 96–120px. `TeamInsightsPanel` — во вкладку или сворачиваемую секцию под списком. |
| 15 | `components/dashboard/ContributorGrid.tsx:83` + `ContributorCard.tsx:76-168` | `grid-cols-1 md:grid-cols-2 xl:grid-cols-3`, каждая карточка — `rounded-lg border` с **собственным ECharts-графиком** (`ContributorMiniChart`), у которого свои оси: `yAxis.name: "Contributions"` повёрнут на −90 (`chartOptions.ts:151-155`), `axisLabel fontSize 10`, `splitLine dashed`. 12 карточек = 12 независимых осей и 12 подписей «Contributions». | Классическая «cookie-cutter 3-card grid». 12 одинаковых рамок, 12 одинаковых подписей оси, 0 сравнения между авторами: разная шкала читается как разное значение, хотя `sharedMaxY` выровнен. | Заменить на **ledger-таблицу**: одна строка = автор, один общий горизонтальный «ruler» времени на всю таблицу, моноширинные колонки commits / ++ / −− / share. Убрать 12 рамок и 12 осей. |
| 16 | `ContributorGrid.tsx:38-56`, `ContributorCard.tsx:92-98`, `ContributorDrawer.tsx:104-112`, `TeamInsightsPanel.tsx:287-292` | Тоталы (контрибьюторы / коммиты / `++` / `−−`) повторяются в четырёх местах. | «Redundant Metric Duplication» — прямое нарушение аксиомы Single Source of Metric Truth. | Один KPI-стрип в шапке страницы; в строках и в дровере — только локальные значения. |
| 17 | `components/modals/ExportModal.tsx:132-284` | 7 равновесных плиток, у каждой свой цвет иконки: `#3fb950`, `#58a6ff`, `#8b949e`, `#3fb950`, `#d29922`, `#8957e5`, `#79c0ff`, `#db61a2`. Цвета не несут смысла — они декоративные. | 7-way выбор без иерархии + радуга из 6 бессмысленных цветов. | Сгруппировать в 2 секции: «Report» (CSV summary/commits, JSON, XLSX, HTML) и «Image» (PNG chart, PNG dashboard, PNG cards) + Copy Markdown. Один цвет иконки (`--text-muted`), hover — `--accent`. Primary — один (тот, что чаще всего нужен: CSV). |
| 18 | `components/dashboard/TeamInsightsPanel.tsx:136-157` | В шапке секции 4 пилюли: chronotype (`#8957e5`/`#d2a8ff`), weekend %, night %, peak (синяя). В теле — ещё 19 пилюль в `commitHygiene` (`:264-279`). Замер секции: **23 элемента `rounded-full`**. | Визуальный шум; 23 равновесных бейджа невозможно прочитать. | Оставить 1 пилюлю (главный инсайт — chronotype). Остальные — в моноширинный ряд «метрик-пар» без рамок: `Weekend 18.4%` серым лейблом + значение `--text-primary`. |
| 19 | `components/dashboard/OverviewCard.tsx:112`, `ContributorCard.tsx:79` | Карточки используют `bg-[var(--bg-canvas)]` — то есть тот же фон, что и страница. `--bg-surface` при этом у сайдбара (`Sidebar.tsx:564`) и у пилюль. | **Иерархия поверхностей инвертирована**: карточка не «приподнята», она просто обведена рамкой. Нет ни одного уровня elevation. | Канон: `canvas` (страница) → `surface` (карточки/панели) → `elevated` (поповеры, инпуты, hover). Рамка `hairline` 1px — вспомогательная, не единственный разделитель. |
| 20 | `components/modals/WrappedModal.tsx:923,932,735,983` | `radial-gradient(circle at 12% 18%, rgba(56,139,253,.35)…)` ×3 блоба + `linear-gradient(135deg, #79c0ff 0%, #d2a8ff 50%, #56d364 100%)` с `WebkitBackgroundClip: text`. | Это ровно два пункта из banned-матрицы: «AI Dark Mode Blob» и градиентный текст. Wrapped — единственный «вау»-экран продукта, и он выглядит как шаблон из генератора. | Заменить на типографский постер: монохромный фон `--bg-canvas`, один акцент, огромные табличные числа в `font-variant-numeric: tabular-nums`, тонкая сетка-регулярка. Убрать `background-clip: text` полностью. |
| 21 | `components/profiles/UnifiedProfileView.tsx:562` | `bg-gradient-to-r from-[#1f6feb] to-[#8957e5] text-white` — сине-фиолетовая градиентная кнопка. | Прямой пункт banned-матрицы (purple/indigo). Единственная «фиолетовая» вещь в приложении, и она на CTA. | Плоский `--accent-solid` + `--accent-fg`. |
| 22 | `components/sidebar/Sidebar.tsx:1029,1104,1121,1126`, `UnifiedProfileView.tsx:521,528` | `bg-gradient-to-r from-[#1f6feb]/25 to-[#fc6d26]/25` — синий→оранжевый градиент на бейджах и аватарах «unified profile». `#fc6d26` — это оранжевый GitLab, захардкоженный ещё и в `ProfileView.tsx:1026`, `ProfileCompareView.tsx:187`, `Sidebar.tsx:1198`. | Цвета провайдеров захардкожены и не следуют теме; градиенты делают 9px-бейджи нечитаемыми. | Провайдер-цвета — в токены `--provider-github`/`--provider-gitlab`, бейдж — плоский `--bg-elevated` + `--text-muted`, без градиента. |
| 23 | 40+ мест (`Sidebar.tsx:589,623,985,1012`, `TeamInsightsPanel.tsx:226,235`, `ProfileView.tsx:788,1257-1280`, `ProfileCompareView.tsx:192`, `QuickSwitcherModal.tsx:167`, `App.tsx:174`, `WrappedModal.tsx` ×19) | `uppercase tracking-wider` на 10–11px лейблах. | «Screaming eyebrow labels» — прямое нарушение оси 3. На 10px с `tracking-wider` русский текст (`РЕПОЗИТОРИИ`, `ПРОФИЛИ`) читается заметно хуже, чем sentence case. | Убрать `uppercase`; иерархию строить весом и цветом: `text-[11px] font-medium text-[var(--text-muted)]` без трекинга. Исключение — только `Wrapped` (артефакт-постер) и точечно. |
| 24 | `components/dashboard/ContributorCard.tsx:104-106` | Ранг автора — пилюля `#1` `rounded-full border` в правом верхнем углу карточки, рядом с иконкой меню. | Лишняя рамка на 12px-числе; при 12 карточках — 12 одинаковых пилюль. | Ранг — просто моноширинное число в левой колонке ledger-строки, без рамки. |
| 25 | `components/dashboard/ContributorCard.tsx:148-159` | `repoBreakdown` рисуется как `flex-wrap gap-1` из пилюль `10px`, по одной на репозиторий. При 3+ репозиториях — 2–3 строки шума над графиком. | Каждая карточка получает свою мини-таблицу; визуальный вес разъезжается от карточки к карточке. | Одна колонка в ledger: `2 repos` с тултипом-разбивкой, либо инлайн-бар-стек. |
| 26 | `components/sidebar/Sidebar.tsx:572-585` vs `App.tsx:293-308` | «Local» / «Remote» в сайдбаре и «Add repository» / «Add GitHub/GitLab profile» в пустом состоянии — два разных места для одного действия, с разными формулировками. | Дублирование входа в главный сценарий. | Оставить один вход в сайдбаре; пустое состояние — только текст + стрелка на сайдбар. |
| 27 | `components/sidebar/Sidebar.tsx:564` | Сайдбар — `<aside>`, не `<nav>`. `<nav>` в документе: 0. `<footer>`: 0. Skip-link: нет. | Навигация не размечена как навигация; клавиатурный пользователь не может прыгнуть к контенту. | `<nav aria-label={t("navRepos")}>` вокруг списка; `<a href="#main" class="sr-only focus:not-sr-only">` первым элементом. |
| 28 | `index.css:37-49` | Единственный шрифтовой стек — Inter + системный фолбэк. Ни одного типографического токена (размеры/веса/трекинг захардкожены в классах). | Шкала размеров существует только как набор произвольных `text-[Npx]` в разметке; изменить её централизованно нельзя. | Ввести `--text-xs/sm/base/lg` и `--leading-*` в `index.css`, использовать `text-(--text-sm)` в Tailwind v4. |

### S3 — полировка

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| 29 | `index.css:69-95` + 173 элемента с `rounded-[2px]` | Кастомный скроллбар 8px, но одновременно `scrollbar-width: thin` — на разных платформах разная ширина; радиусы 2/4/6/8 без шкалы. | Неровности на стыках, «дрожащий» лейаут при появлении скролла. | `scrollbar-gutter: stable` на `<main>`; шкала `--radius-sm: 4px; --radius-md: 6px; --radius-lg: 10px`. |
| 30 | `i18n/locales/en.ts:25,55,61,79-82,125,206,213,214,218,345,350,366,381,422,480,484,488` | 20 строк с `...` вместо `…`; `“”` используется всего 4 раза. | Правило типографики Web Interface Guidelines нарушено системно. | Заменить `...` → `…` во всех 4 локалях. |
| 31 | `components/dashboard/DashboardSkeleton.tsx:3` | `animate-pulse` на всём блоке; `aria-busy="true"` есть только здесь (1 вхождение на проект). | Скелетон пульсирует целиком — выглядит дёшево; при этом у остальных загрузок `aria-busy` нет. | Пульсировать только плейсхолдеры-полосы, не рамки; добавить `aria-busy` на все загрузочные контейнеры. |
| 32 | `components/modals/Modal.tsx:19-33` | Ни одного `data-[state=open]` → модалки появляются скачком. | Дорогие по смыслу действия (Settings, Export, Wrapped) выглядят как вставленные в DOM. | `data-[state=open]:animate-in`-эквивалент на CSS: `opacity 0→1` + `scale .98→1`, 200ms `cubic-bezier(.23,1,.32,1)`, `transform-origin` от триггера. |
| 33 | `components/sidebar/Sidebar.tsx:72` | `collapsed` инициализируется `window.innerWidth < 760` один раз. | Ресайз окна не меняет поведение сайдбара. | `useSyncExternalStore` на `matchMedia`, как уже сделано для темы в `App.tsx:91-97`. |
| 34 | `components/modals/WrappedModal.tsx:793`, `ProfileView.tsx:750` | `transition-all`. | Анимация некомпозиторных свойств. | Перечислить свойства: `transition-[background-color,border-color,transform]`. |

---

## 4. 12 анти-паттернов anti-slop-design: матрица вердиктов

| Анти-паттерн | Вердикт | Доказательство |
|---|---|---|
| The "AI Dark Mode" Blob | **ЕСТЬ (локально)** | `WrappedModal.tsx:932` — три `radial-gradient`-блоба `rgba(56,139,253,.35)` / `rgba(163,113,247,.32)` / `rgba(46,160,67,.28)`. На основном дашборде — нет ✓ |
| Monotonous Slate/Indigo | **ЕСТЬ (полностью)** | Палитра = GitHub Primer 1:1 (`index.css:4-16`); тема названа `"GitHub Dark"` (`themes.ts:34`); `UnifiedProfileView.tsx:562` — `from-[#1f6feb] to-[#8957e5]` |
| Cookie-Cutter 3-Card Grid | **ЕСТЬ** | `ContributorGrid.tsx:83` — `xl:grid-cols-3`, 12 идентичных `rounded-lg border` карточек с glow-hover `hover:border-[#58a6ff]/70` (`ContributorCard.tsx:79`) |
| Raw Emojis as Icons | **НЕТ** ✓ | Скан всех `*.ts(x)` на U+1F300–1FAFF / U+2600–27BF — 0 совпадений. Иконки — Lucide, единый stroke |
| Fabricated Vanity Stats | **НЕТ** ✓ | Все метрики считаются из `dashboard`/`insights`; выдуманных «99.9% uptime» нет |
| Screaming Eyebrow Labels | **ЕСТЬ (массово)** | 40+ вхождений `uppercase tracking-wider` (см. находку 23) |
| Single-Word Italic/Color Accents | **ЧАСТИЧНО** | Градиентный текст `WrappedModal.tsx:735,983` (`WebkitBackgroundClip: text`) — тот же приём; курсива нет |
| Redundant Metric Duplication | **ЕСТЬ** | Тоталы в 4 местах (находка 16); Bus Factor дублируется в `OverviewCard.tsx:121-129` и в `TeamInsightsPanel.tsx:35-39,375-381` |
| Card-Level Filter Pollution | **НЕТ** ✓ | Фильтры (branch/period/metric) — на уровне страницы в `FilterHeader`. Плюс: `searchAuthor` — в `ContributorGrid.tsx:58-66`, что ниже фильтров, но тоже страничный уровень |
| Vanity Visual Space-Wasters | **ЧАСТИЧНО** | `OverviewCard.tsx:142-147` — вложенный 80px-график «Rolling Bus Factor» с собственной осью и подписью внутри карточки; `TeamInsightsPanel.tsx:180-220` — тепловая карта 7×24, которая занимает ~460px по ширине и требует горизонтального скролла при 1100px |
| Missing Interactive States | **ЕСТЬ (системно)** | `:focus-visible` — 0; `:active` — 1 (cursor-grabbing); hover — 174. `loading`/`error`/`success` есть только в `ExportModal` и `DeviceFlowCard` |
| Broken Placeholders & Links | **НЕТ** ✓ | Внешних картинок нет; аватары — либо `fetchImageDataURL` через Wails, либо монограммы (`AuthorAvatar.tsx`) |

**Итог: 7 из 12 присутствуют полностью или частично, 5 отсутствуют.**

---

## 5. Предложение по редизайну

### 5.1 Архетип: **Technical Dense Terminal** (вариант «Instrument Panel»)

**Почему именно он.**
Продукт — офлайн-десктоп для git-форензики. Пользователь: инженер, который смотрит на числа, диффы и распределения, и делает это часто и быстро. Что ему нужно: плотность, выравнивание по колонкам, моноширинные данные, мгновенная реакция, минимум хрома. Что ему вредит: воздух, «маркетинговый» глянец, крупные заголовки, скруглённые карточки-пустышки.

- **Quiet Luxury SaaS** — тратит вертикаль на whitespace и добавляет премиальную сдержанность там, где нужна плотность. Для тула, который открывают на 30 секунд посмотреть, кто сломал bus factor, это непозволительная роскошь.
- **Editorial** — длинные строки, крупная типографика, «читаемость». Данные здесь не читают, их сканируют.
- **Warm Tactile** — тактильность и мягкие радиусы конфликтуют с доменом (diff, SHA, line counts). Плюс уводит в потребительский регистр.
- **Technical Dense Terminal** — совпадает с частотой использования (высокая), типом контента (числа, списки, временные ряды) и ожиданиями аудитории (уважение к плотности). Опасность архетипа — стать «ещё одним терминалом». Поэтому:

**Отличительная деталь (то, что запомнится): «ledger с общей линейкой».**
Все контрибьюторы — строки одной таблицы, и над строками проходит **один** горизонтальный ruler времени. Спарклайн каждой строки выровнен по этому ruler'у, поэтому столбцы визуально сравнимы между авторами. Сейчас — 12 независимых карточек с 12 повёрнутыми подписями «Contributions» (`chartOptions.ts:151-155`). После — один экран, одна ось, 20+ авторов, читаемая колонка `++/−−`. Это единственный элемент, который невозможно получить из GitHub-клона, и он же — функциональное улучшение.

### 5.2 Токены

Тёмная схема:

```css
:root[data-scheme="dark"] {
  /* Поверхности */
  --bg-canvas:     #0B0D10;
  --bg-surface:    #111519;
  --bg-elevated:   #171C21;

  /* Линии */
  --hairline:        #232A30;   /* декоративная группировка, 1.34:1 — допустимо */
  --hairline-strong: #333C44;   /* hover-границы */
  --border-control:  #5A6773;   /* границы инпутов/чекбоксов, 3.36:1 к canvas, 3.16:1 к surface */

  /* Текст */
  --text-primary:   #E6EDF3;    /* 16.47 / 15.52 / 14.51 */
  --text-secondary: #9BA7B2;    /*  7.93 /  7.48 /  6.99 */
  --text-muted:     #7A8792;    /*  5.29 /  4.98 /  4.66 */

  /* Акцент (единственный) */
  --accent:       #5AD4E0;      /* 11.05 / 10.42 /  9.74 — текст, ссылки, фокус */
  --accent-solid: #12626E;      /* фон заполненных кнопок */
  --accent-fg:    #FFFFFF;      /*  7.00 на accent-solid */
  --accent-quiet: color-mix(in oklab, var(--accent) 14%, transparent);

  /* Семантика данных */
  --stat-add:  #4FC97F;         /*  9.26 /  8.16 */
  --stat-del:  #F87171;         /*  7.03 /  6.20 */
  --stat-warn: #E0B04A;         /*  9.71 */

  /* Тепловая шкала: выводится из акцента, не из GitHub */
  --heat-0: var(--bg-elevated);
  --heat-1: color-mix(in oklab, var(--accent) 18%, var(--bg-elevated));
  --heat-2: color-mix(in oklab, var(--accent) 38%, var(--bg-elevated));
  --heat-3: color-mix(in oklab, var(--accent) 60%, var(--bg-elevated));
  --heat-4: color-mix(in oklab, var(--accent) 88%, var(--bg-elevated));

  --provider-github: #9BA7B2;
  --provider-gitlab: #E0B04A;
  color-scheme: dark;
}
```

Светлая схема:

```css
:root[data-scheme="light"] {
  --bg-canvas:     #FFFFFF;
  --bg-surface:    #F6F7F9;
  --bg-elevated:   #EDF0F3;

  --hairline:        #DDE2E7;   /* 1.30:1 — декоративная */
  --hairline-strong: #C2CAD1;
  --border-control:  #7E8892;   /* 3.61:1 к canvas */

  --text-primary:   #10151A;    /* 18.35 / 17.12 / 16.05 */
  --text-secondary: #46525E;    /*  7.99 /  7.45 /  6.98 */
  --text-muted:     #5D6873;    /*  5.69 /  5.30 /  4.97 */

  --accent:       #0B5F6B;      /*  7.33 /  6.84 /  6.41 */
  --accent-solid: #0B5F6B;
  --accent-fg:    #FFFFFF;      /*  7.33 */
  --accent-quiet: color-mix(in oklab, var(--accent) 10%, transparent);

  --stat-add:  #157347;         /*  5.87 /  5.48 */
  --stat-del:  #B3261E;         /*  6.54 /  6.10 */
  --stat-warn: #8A5A00;         /*  5.93 */

  color-scheme: light;
}
```

Все пары посчитаны: минимум **4.66:1** для текста (порог 4.5), минимум **3.16:1** для границ контролов (порог 3.0). Ключевое отличие от текущего: **`--stat-add`/`--stat-del`/`--accent` больше не один и тот же цвет в обеих схемах** — именно это давало 58 провалов в светлой теме.

Совместимость с `themes.ts`: 10 существующих ключей `CustomThemeColors` остаются как есть. Новые (`textSecondary`, `borderControl`, `statWarn`, `accentFg`) добавляются с дефолтами, вычисляемыми из старых, и `parseCustomTheme` (`themes.ts:172-189`) уже мержит отсутствующие ключи из `DEFAULT_CUSTOM_THEME` — старые сохранённые JSON-ы продолжат работать без миграции.

### 5.3 Типографика

| Роль | Сейчас | Предложение |
|---|---|---|
| UI / body | Inter (`fonts.css:1-107`) | **IBM Plex Sans** (`@fontsource/ibm-plex-sans`, 200 OK на registry) — есть latin, latin-ext (es), cyrillic (ru). Характер: инженерный гротеск с одноэтажной `g` и рублеными терминалами; читается как «инструмент», а не как «GitHub». |
| Данные / моно | JetBrains Mono | **IBM Plex Mono** (`@fontsource/ibm-plex-mono`, 200 OK) — тот же рисунок, что и у Sans, поэтому колонки чисел и подписи не конфликтуют. |
| CJK | нет покрытия → системный фолбэк | **IBM Plex Sans SC** (`@fontsource/ibm-plex-sans-sc`, 200 OK) — 4-я локаль получает свой шрифт, а не случайный системный. |

Если смена шрифта признаётся слишком рискованной для одного релиза — **Inter оставить, но ввести жёсткую шкалу и `tabular-nums`**; это P2, а не P0.

Шкала (заменяет 9/10/11/12/14/20/24):

```css
--text-2xs: 0.6875rem;  /* 11px — только метаданные, не основной текст */
--text-xs:  0.75rem;    /* 12px — тело таблиц, подписи осей */
--text-sm:  0.8125rem;  /* 13px — тело UI */
--text-base:0.875rem;   /* 14px — основной текст, заголовки секций */
--text-lg:  1.125rem;   /* 18px — заголовок страницы */
--text-xl:  1.5rem;     /* 24px — только KPI-числа в Wrapped/профиле */
--text-2xl: 2.25rem;    /* 36px — только big number в KPI-стрипе */
```

Правила:
- `font-variant-numeric: tabular-nums` — на **всех** числовых ячейках, не на 9. Ввести утилиту `.num`.
- Убрать `uppercase` из 40+ мест. Иерархия лейблов: `--text-2xs`, `--text-muted`, без трекинга.
- `letter-spacing`: только два значения — `-0.01em` для `>=18px`, `0` для всего остального.
- Удалить `text-[8px]`/`text-[9px]` (12 вхождений) — минимальный размер 11px.
- `text-wrap: balance` на `<h1>`/`<h2>`; `max-w-[72ch]` на описаниях (`emptySubtitle` 182 символа в `en.ts`).

### 5.4 Макро-лейаут и иерархия

**Удалить:**
- `rounded-lg border`-обёртку каждой карточки контрибьютора (12 рамок) → ledger-строки с hairline-разделителем.
- Отдельный `yAxis.name = "Contributions"`, повёрнутый на −90, в каждой мини-карточке.
- 4 пилюли в шапке Team Insights и 19 пилюль в `commitHygiene` → 1 пилюля + моноширинный ряд «метрик-пар».
- 3 чекбокса из шапки → в поповер «Filter».
- Радугу цветов в `ExportModal` (6 разных `text-[#…]` у иконок) → один цвет.
- Вложенный 80px-график «Rolling Bus Factor» внутри `OverviewCard` → вынести в KPI-стрип как одну цифру.

**Объединить:**
- `FilterHeader` + `ContributorGrid`-шапка: один **Page Control Bar** (sticky, высота 48px): `<h1>` + чип репозитория + счётчик активных фильтров + `Filter` (поповер) + `Export` (primary).
- Тоталы из 4 мест → один KPI-стрип: `12 contributors · 8,420 commits · +1.24M / −486k`, `--text-2xl` для главного числа, `tabular-nums`.

**Поднять по весу:**
- Ledger контрибьюторов — сразу под Page Control Bar. Первый экран = 12–16 строк ledger'а.
- `OverviewCard` сжать до 96–120px полосы (спарклайн + brush-слайдер, без `yAxis.name`, без 72px нижнего отступа `grid.bottom: 72` из `chartOptions.ts:35`).
- `TeamInsightsPanel` — во вкладку `Insights` рядом с `Contributors`, а не блоком выше них.

**Порядок экрана после:**

```
┌ sidebar 240px ─┬─ Page Control Bar (sticky, 48px) ────────────────────┐
│                 │ Contributors  [acme/payments-api] [Filter •2] [Export] │
│                 ├─ KPI strip (72px) ───────────────────────────────────┤
│                 │ 12 authors · 8,420 commits · +1.24M · −486k · BF 3  │
│                 ├─ Timeline strip (104px, shared brush) ──────────────┤
│                 │ ────────────────────────────[====]──  один ruler     │
│                 ├─ Ledger (строки, выровнены по ruler) ───────────────┤
│                 │ 1  A. Kowalski   1,260  +118k  −42k  ▁▃▅▂▇  …        │
│                 │ 2  D. Volkov       820   +76k  −31k  ▂▁▄▆▃  …        │
│                 │ …                                                     │
└─────────────────┴───────────────────────────────────────────────────────┘
```

Замер эффекта: контент-цель (список авторов) поднимается с y=1369px на ~y=240px — **в 5.7 раза выше**, попадает в первый экран целиком.

### 5.5 Спека motion

| Сценарий | Частота | Длительность | Easing | Примечание |
|---|---|---|---|---|
| Наведение на строку ledger, hover-бордер | 100+/день | **0ms** | — | Только смена цвета, без transition. Сейчас 150ms на 183 элементах. |
| Открытие ⌘K Quick Switcher | 100+/день | **0ms** (появление), 90ms на подсветку выбора | `cubic-bezier(.23,1,.32,1)` | Командная палитра обязана быть мгновенной. |
| Открытие ContributorDrawer | 10+/день | **200ms** `transform: translateX` | `cubic-bezier(.23,1,.32,1)` | `transform-origin: right center`. |
| Модалки (Settings, Export, Wrapped) | <10/день | **220ms** opacity + scale .98→1 | `cubic-bezier(.23,1,.32,1)` | `transform-origin` от триггера, не от центра экрана. |
| Поповеры / дропдауны / тултипы | 10+/день | **140ms** | `cubic-bezier(.23,1,.32,1)` | `transform-origin: top left`/`top right`. |
| `:active` нажатие | — | **60ms** `transform: scale(.97)` | `ease-out` | Сейчас `:active` = 0. |
| Смена фильтра → перерисовка графика | 10+/день | **180ms** (ECharts), 0 при `prefers-reduced-motion` | — | Уже так в `chartOptions.ts:33,119,175` ✓ |
| Wrapped слайд-переход | <1/день | 320ms | `cubic-bezier(.22,1,.36,1)` | Оставить как есть (`index.css:119-125`) |
| `wrapped-glow` (бесконечная пульсация) | — | **удалить** | — | `index.css:181-184` — декоративный бесконечный цикл |

**Запрещено:** `ease-in` (сейчас не используется ✓), `transition: all` (2 места — `WrappedModal.tsx:793`, `ProfileView.tsx:750`), длительности > 250ms кроме Wrapped.

**`prefers-reduced-motion`:** глобальный блок `index.css:207-225` оставить, но добавить `transform: none` для `:active` (иначе scale останется).

### 5.6 Спека состояний интерактивных примитивов

Сейчас: hover — 174, active — 1, focus-visible — 0, disabled — 38 (`opacity-50`×22, `opacity-60`×14), loading — только в Export/DeviceFlow, error — тост, success — тост.

| Состояние | Кнопка (primary) | Кнопка (ghost) | Строка ledger | Инпут / select |
|---|---|---|---|---|
| default | `bg: --accent-solid`, `color: --accent-fg` | `color: --text-secondary`, `bg: transparent` | `border-bottom: --hairline` | `bg: --bg-elevated`, `border: --border-control` |
| hover | `background: color-mix(--accent-solid 88%, white)` — **0ms** | `bg: --bg-elevated`, `color: --text-primary` | `bg: --bg-elevated` | `border: --hairline-strong` |
| focus-visible | `outline: 2px solid --accent; outline-offset: 2px` | то же | `outline-offset: -2px` (внутрь, чтобы не резать) | `outline: 2px solid --accent; outline-offset: 1px` |
| active | `transform: scale(.97)`, 60ms | `transform: scale(.97)` | `bg: --bg-elevated` + `transform: scale(.995)` | — |
| disabled | `opacity: .45`, `cursor: not-allowed`, `aria-disabled` | то же | — | `opacity: .5` |
| loading | `Loader2 animate-spin` слева, `aria-busy="true"`, лейбл «Exporting…» | — | скелетон-полоса 12px, `animate-pulse` только на ней | — |
| error | `border: --stat-del`, inline-сообщение под контролом с шагом «что делать» | — | строка помечается `--stat-del` слева 2px | `border: --stat-del`, `aria-invalid`, `aria-describedby` |
| success | кратковременная галочка `--stat-add` 900ms + тост с `role="status"` | — | — | — |

Плюс единые правила: `cursor: pointer` (уже есть ✓ `index.css:51-67`), минимальный тач-таргет **28×28** (сейчас 41 элемент меньше, вплоть до 12×12 — `Sidebar.tsx:1138`), `aria-label` на всех icon-only кнопках.

### 5.7 Пространственная геометрия

- **Сетка 4px**, шаги: 4 / 8 / 12 / 16 / 24 / 32 / 48. Убрать `*-1.5` (6px) и `*-2.5` (10px) — это 378 замеренных офф-грид значений.
- **Радиусы как токены**: `--radius-sm: 4px` (бейджи, чипы), `--radius-md: 6px` (кнопки, инпуты), `--radius-lg: 10px` (панели). Формула: карточка `--radius-lg` (10px) с `p-4` (16px) → внутренние элементы `--radius-sm` (4px), т.к. `10 − 16 < 0` → берём 0/4px. Сейчас `rounded-lg` (8px) + `p-4` (16px) + внутренние `rounded-md` (6px) — формула нарушена.
- **Padding карточек**: 16px минимум ✓ (сейчас 16px — соответствует). В ledger-строках — 8px по вертикали, 12px по горизонтали.
- **Оптическое центрирование**: иконка 16px при тексте 13–14px, `gap: 6px` → заменить на `gap: 8px` (сейчас `gap-1.5` = 6px повсеместно, `App.tsx:168`, `FilterHeader.tsx:177`, `ContributorCard.tsx:113`).
- **Колонки чисел**: `text-align: right` + `tabular-nums` + фиксированная ширина колонки — иначе 12 строк «пляшут».

### 5.8 Что НЕЛЬЗЯ ломать

| Область | Инвариант | Как сохранить |
|---|---|---|
| **4 локали** | 457 ключей в каждой из `en/ru/es/zh` (`i18n/locales/*.ts`), плюральные формы через ICU (`usePlural`) | Не удалять ключи при рефакторинге; новые ключи добавлять во все 4 файла. Тест `i18n/index.test.ts` держит паритет — прогнать. Учесть, что ru/zh строки на 20–40% длиннее: не использовать фиксированные ширины под английский текст. |
| **Кастомные темы** | `utils/themes.ts` — 10-ключевой контракт `CustomThemeColors`, `parseCustomTheme` мержит поверх дефолта | Расширять только добавлением ключей с дефолтами. `themes.test.ts` держит поведение. `applyThemeToDocument` остаётся единственным писателем CSS-переменных. |
| **Горячие клавиши** | `App.tsx:115-143`: ⌘K, ⌘R, ⌘, , `?`/`⇧/`; `useEscapeKey` в модалках и дровере | Не перехватывать фокус в новых поповерах без `Escape`-обработчика; `ShortcutsModal` обновить, если добавляются новые. |
| **E2E / unit** | `e2e/smoke.e2e.ts`, 20 `*.test.tsx`/`*.test.ts` (vitest) | Сохранить `data-testid`: `dashboard-skeleton`, `team-insights-panel`, `bus-factor-badge`, `period-trend-badge`, `heat-cell-*`, `commit-hygiene`, `active-sync-banner`, `wrapped-poster-canvas`, `ungrouped-drop-zone`. Прогон: `npm test` + `npm run test:e2e`. |
| **A11y-имена** | `aria-label` в 20 файлах, `Dialog.Title` (`Modal.tsx:26`) | Не заменять `aria-label` на `title`; `title` — только дополнение. |
| **Wails-биндинги** | `api/client.ts` → `bindings/github.com/krl76/GitCheckCommits/app.ts`, `ByID`-хэши | Ни одного изменения в `bindings/`, `api/client.ts`, `api/types.ts`. Редизайн — чисто презентационный. |
| **Экспорт PNG** | `utils/exportPng.ts`, `captureElementToPng`, `getDashboardEl()` (`App.tsx:337`), `getOverviewChart()` | `dashboardRef` должен остаться на корне экспортируемой области. Класс `.wrapped-exporting` (`index.css:186-190`) — сохранить, иначе PNG уедет с анимацией. |

---

## 6. Приоритизированный план

### P0 — ломает продукт и доступность

| # | Правка | Трудозатраты | Риск | Затрагивает |
|---|---|---|---|---|
| P0-1 | Ввести парные токены `--accent`/`--stat-add`/`--stat-del`/`--stat-warn`/`--border-control` для dark+light; заменить ~560 hex на токены (механически, по таблице соответствий) | **L** (1–2 дня) | **Средний** — визуальный дифф по всему приложению; нужен ревью скриншотов в обеих темах | 27 файлов |
| P0-2 | Глобальный `:focus-visible` в `index.css`; убрать `outline-none` из `AliasManagerModal.tsx:435` | **S** (1–2 ч) | **Низкий** | 1 файл + 1 правило |
| P0-3 | `role="status" aria-live="polite"` на тост (`App.tsx:346-350`) | **S** (15 мин) | **Низкий** | 1 файл |
| P0-4 | Error boundary вокруг `<main>`-контента + optional chaining в `TeamInsightsPanel.tsx:311,349` | **S** (2–3 ч) | **Низкий** | 3 файла |
| P0-5 | `chartOptions.ts`: читать цвета из CSS-переменных вместо `isDark`; вынести `"Commits:"`/`"Contributions"` в i18n | **M** (полдня) | **Средний** — `chartOptions.test.ts` придётся обновить | 2 файла + 4 локали |
| P0-6 | `heatCellBg` → шкала `--heat-0..4` через `color-mix` | **S** (1 ч) | **Низкий** | 1 файл |
| P0-7 | `Modal.tsx`: `role="dialog"` на панель, не на полноэкранную обёртку; `overscroll-behavior: contain` | **S** (1–2 ч) | **Низкий** | 2 файла |
| P0-8 | `aria-label` на 3 `select` в `FilterHeader.tsx:84-127` | **S** (20 мин) | **Низкий** | 1 файл + 4 локали |
| P0-9 | Добавить `accentBarHover` в `CUSTOM_COLOR_FIELDS` + индикатор контраста в редакторе темы | **M** (полдня) | **Низкий** | 1 файл + 4 локали |

### P1 — иерархия, композиция, motion

| # | Правка | Трудозатраты | Риск |
|---|---|---|---|
| P1-1 | Разбить `FilterHeader` на Page Control Bar + поповер `Filter` (8 контролов → 1 primary + 1 secondary) | **M** (1 день) | Средний — `FilterHeader` покрыт тестами через `App.test.tsx` |
| P1-2 | Ledger-таблица контрибьюторов с общей осью времени; удалить `ContributorCard`-рамки и `ContributorMiniChart`-оси | **L** (2–3 дня) | **Высокий** — `ContributorGrid.test.tsx`, `ContributorMiniChart.test.tsx`, e2e. Делать за фича-флагом |
| P1-3 | Переставить секции: ledger → overview-strip → insights; `OverviewCard` сжать до 104px | **S** (2 ч) | Низкий |
| P1-4 | Типографическая шкала как токены; `tabular-nums` глобально; удалить `uppercase` (40+ мест) и `text-[8px]/[9px]` (12 мест) | **M** (1 день) | Средний — визуальный дифф, ru/zh строки могут поехать |
| P1-5 | Спека motion: 0ms на высокочастотное, 140/200/220ms на остальное, `:active` scale(.97), анимация входа модалок | **M** (полдня) | Низкий |
| P1-6 | Токены радиусов и шагов сетки; заменить `*-1.5`/`*-2.5` (378 офф-грид значений) | **M** (1 день) | Средний |
| P1-7 | Тач-таргеты ≥28px (41 элемент) | **S** (2–3 ч) | Низкий |
| P1-8 | `ExportModal`: 7 плиток → 2 группы + 1 primary; один цвет иконок | **S** (3 ч) | Низкий |
| P1-9 | `TeamInsightsPanel`: 23 пилюли → 1 пилюля + моноширинный ряд метрик-пар | **S** (3 ч) | Низкий |
| P1-10 | Дедупликация тоталов (4 места → 1 KPI-стрип) | **S** (2 ч) | Низкий |
| P1-11 | `<nav>` вокруг списка репозиториев, skip-link | **S** (1 ч) | Низкий |
| P1-12 | Единый источник правды: удалить цветовые переменные из `index.css:3-35` | **S** (30 мин) | Низкий |

### P2 — характер и полировка

| # | Правка | Трудозатраты | Риск |
|---|---|---|---|
| P2-1 | Смена шрифтов на IBM Plex Sans / Plex Mono / Plex Sans SC | **M** (полдня) | **Средний-высокий** — переверстка по всем 4 локалям, метрики шрифта другие. Делать отдельным релизом с полным скриншот-ревью |
| P2-2 | `WrappedModal`: убрать `radial-gradient`-блобы (`:932`) и градиентный текст (`:735,983`), переделать в типографский постер | **M** (1 день) | Средний — `WrappedModal` 1643 строки, есть тесты экспорта |
| P2-3 | `UnifiedProfileView.tsx:562` градиентная CTA → плоский `--accent-solid` | **S** (15 мин) | Низкий |
| P2-4 | Провайдер-цвета в токены `--provider-github`/`--provider-gitlab` (сейчас `#fc6d26` захардкожен в 4 файлах) | **S** (1 ч) | Низкий |
| P2-5 | `...` → `…` (20 мест в `en.ts` + 3 локали), `scrollbar-gutter: stable` | **S** (1 ч) | Низкий |
| P2-6 | Сайдбар: `matchMedia`-подписка вместо однократного `innerWidth < 760` | **S** (1 ч) | Низкий |
| P2-7 | `transition-all` → явный список свойств (2 места) | **S** (15 мин) | Низкий |
| P2-8 | Lint-правило: запрет hex-литералов в `components/` | **S** (1 ч) | Низкий |

**Оценка совокупно:** P0 ≈ 3–4 дня, P1 ≈ 6–8 дней, P2 ≈ 3–4 дня. P0 закрывает ось 6 до ≥4 и поднимает ось 1 с 2 до 3. P0+P1 закрывает все 7 осей до ≥4, кроме оси 3 (нужен P2-1 для «характера»).

---

## 7. Приложение: как воспроизвести замеры

Харнесс (не в репозитории, в `/tmp/audit-shots-1/`):
- `audit.mjs` — мок Wails-рантайма + замеры контраста/оверфлоу/контролов для dark/light/custom/1100px
- `geo.mjs` — геометрия: офф-грид спейсинг, радиусы, секции, длительности transition
- `fold.mjs` — что попадает в первый экран, координаты секций

Запуск дев-сервера: `cd frontend && npm run dev -- --host 127.0.0.1 --port 4173 --strictPort`.
Моки: `GetDashboard`=164996217, `GetTeamInsights`=4268084851, `ListRepos`=1802013974, `GetSettings`=2554697378, `GetUISession`=1480556887, `ListBranches`=3649264093, `ListRepoGroups`=2132097265. `ListWorkspaces`/`ListGitHubProfiles`/`ListUnifiedProfiles`/`ListNoiseRules` обязаны возвращать `[]`, а не `null` — иначе `Sidebar` падает (см. находку 7).

Скриншоты: `01-dashboard-dark.png`, `02-dashboard-dark-full.png`, `03-dashboard-light.png`, `04-dashboard-custom-amber.png`, `05-dashboard-1100.png`, `06-drawer.png`, `07-settings.png`, `08-quickswitcher.png`.

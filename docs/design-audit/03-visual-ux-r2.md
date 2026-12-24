# Аудит визуала и UX — раунд 2: GitCheckCommits

**Дата:** 2026-06 · **Роль:** Principal Design Technologist / скептический аудитор
**Объект:** `frontend/src` в состоянии **working tree** (72 незакоммиченных файла), ~17.6k строк
**Метод:** чтение исходников + рантайм-замеры в Chrome через Playwright с моком Wails-рантайма.
Темы: dark / light / custom / nord / dracula / tokyo-night / solarized-dark. Вьюпорты: 1440×900, 1100×760, 760×800.
**Пересечение с параллельным аудитором:** мои оси — 1–5. Оси 6–7 оценены кратко, детали у второго аудитора.
**Прошлые отчёты:** `01-visual-ux.md`, `02-impl-a11y-perf.md` — использованы только как подсказка, каждое утверждение перепроверено на текущем коде и в рантайме.

---

## 1. Вердикт

**Дизайн перестал быть слопом по форме. По характеру — ещё нет.**

Пять фактов, которые закрывают вопрос:

1. **Токен-система теперь работает.** Hex-литералов вне `utils/themes.ts` и `utils/tokens.ts` — **0** (проверено `colorLiterals.test.ts`, тест зелёный). Под кастомной темой (`#e8a33d` акцент, `#0b0e14` canvas) в DOM не остаётся ни одного элемента в Primer-цветах — было 157. Градиентов в исходниках — **0** (было 3 радиальных блоба + 3 градиентных текста + 2 градиентные кнопки). `uppercase` — **0** (было 40+).
2. **Контраст почти вычищен, но не полностью и не там, где проверяется.** Светлая тема: **15** провалов AA (было 58). Тёмная: **6**. Из них **6 в тёмной / 6 в светлой — это монограммы аватаров** (`AuthorAvatar.tsx:47` жёстко `text-white` поверх палитры из `internal/identity/identity.go:16-19`, где 5 из 8 цветов дают 2.09–3.36:1). То есть **единственный оставшийся источник провалов контраста — бэкендовая палитра аватаров, не следующая теме**.
3. **Тест контраста проверяет не те пары, что используются в UI.** `themes.contrast.test.ts:23-34,41-44` проверяет `accent/statAdd/statDel/statWarn/borderControl` только против `bgCanvas`. Замер по всем 6 пресетам: **Nord — 5 провалов пар, Solarized Dark — 6, Dracula — 2, Tokyo Night — 1, Carbon — 2, custom — 3** (подробности в §4, находка S1-1). Как только `LedgerTable` включается, колонка `−deletions` на `--bg-surface` даёт **3.88:1 в Nord** и **4.04:1 в Solarized** — замерено в рантайме.
4. **Главный контент поднят с y=1369px на y=197px.** Сетка контрибьюторов теперь первая секция: при 1440×900 **9 из 12 карточек в первом экране**. Тоталы сведены в одно место (`FilterHeader.tsx:171-190`), 23 пилюли Team Insights → 1 пилюля + 3 пары метрик, 8 равновесных контролов шапки → 5.
5. **Но редизайн, который всё это чинит, выключен флагом.** `featureFlags.ts:23-24` → `LEDGER_GRID = false` по умолчанию, `ContributorGrid.tsx:16`. В сборке по умолчанию рендерится всё та же сетка 3×N одинаковых `rounded-lg border`-карточек (`ContributorGrid.tsx:105`, `ContributorCard.tsx:84`). «Ledger с общей линейкой» — единственное собственное визуальное решение продукта — существует, покрыт тестами и **не виден пользователю**.

**Средний балл по 7 осям: 3.7 / 5** (было 1.7). Порог ≥4 не пройден по осям 2 и 6.

---

## 2. 7-осевой quality gate

| # | Ось | Балл | Обоснование (числа + file:line) |
|---|---|---|---|
| 1 | **Anti-Slop Purity** | **4 / 5** | Градиентов в `src` — 0 (grep `gradient`/`background-clip` = 0 совпадений; было 3 блоба + 3 градиентных текста). Эмодзи — 0 (скан U+1F300–1FAFF/2600–27BF даёт только 3 стрелки `→`). `uppercase` — 0 (было 40+). Выдуманных метрик нет. Палитра по умолчанию «Carbon» = `#0c0d0e/#141618/#1a1d20/#24282c` (`index.css:33-40`) — это дословно Archetype B «Technical Dense Terminal» из anti-slop-design, а не Primer. **Минус:** остаточный GitHub-отпечаток в палитре аватаров (`internal/identity/identity.go:16-19`: `#1f6feb #238636 #8957e5 #d29922 #db61a2 #39c5cf #f78166 #58a6ff`) — это 8 из 8 цветов GitHub labels; плюс cookie-cutter сетка 3×N как дефолт (`ContributorGrid.tsx:105`). |
| 2 | **UX Speed & 1-to-3** | **3 / 5** | Сделано: тоталы — одно место (`FilterHeader.tsx:171-190`), 3 чекбокса ушли в поповер «Filters» (`FilterHeader.tsx:244-293`), пилюли Team Insights 23 → 9 (`TeamInsightsPanel.tsx:177-193`), контент на y=197 (замер `gridTop`). **Не сделано:** шапка = 1 primary (Export) + **4** secondary (3 `select` + Filters) — бюджет 1-to-3 превышен на один (`FilterHeader.tsx:194-301`); при 1100px шапка переносится на 2 строки (замер: высота header 113px → **170px**). Секция контрибьюторов содержит **24** элемента `rounded-full` (`ContributorCard.tsx:120,174`), на странице — **36**. Export-модалка — 8 равновесных плиток 233×34 (сгруппированы в 2 секции, `ExportModal.tsx:176-278`, это уже не 7-way хаос, но 8-way). Страница 2363px = 2.6 экрана на 12 авторов; карточка 289px высотой. |
| 3 | **Typographic Discipline** | **4 / 5** | Два семейства: IBM Plex Sans (1464 узла) + IBM Plex Mono (125) — загружены в рантайме (400/500/600/700 и 400/500), `font-display: swap` (`fonts.css:8,20,…`), не Inter/Roboto/Arial. `tabular-nums` — глобально на `body` (`index.css:121`), замер: **0** числовых узлов без `tabular-nums` (было 9 мест). Шкала: 11/12/14/16/20/24 — 6 ступеней, ни одного `text-[8px]`/`text-[9px]` (было 12). `letter-spacing`: normal ×245, 0.55px ×5, −0.35px ×1, −0.6px ×1. `…` вместо `...` — 25 на локаль, 0 точек во всех 4 локалях. **Минус:** 11px/400 — доминирующий размер (120 из 252 текстовых узлов = 48%), ниже пола 12px из Cure 4; `text-wrap: balance/pretty` не используется нигде; `tracking-wider` остался в 17 местах; CJK-локаль по-прежнему падает в системный фолбэк (`fonts.css:1-5`). |
| 4 | **Spacing & Geometric Math** | **4 / 5** | Замер шагов padding/margin/gap: 4px ×343, 8px ×216, 12px ×78, 16px ×68, 24px ×6, 32px ×1 — сетка 4/8 выдерживается. Формула `radius_inner = radius_outer − padding`: **0** нарушений среди измеримых пар (родитель с padding + ребёнок с фоном/рамкой). Padding карточек 16px ✓. Радиусы: 2px ×173 (168 — ячейки heatmap, `TeamInsightsPanel.tsx:240`), 4px ×34, 6px ×23, 10px ×26, pill ×37. **Минус:** 114 отступов 2px (`*-0.5`) — суб-сетка; шкала радиусов не объявлена токенами — в `@theme` есть только `--radius-lg: 10px` (`index.css:15`), 4/6 — дефолты Tailwind; 5 тач-таргетов < 28px (13×13 чекбоксы и 14×14 тоггл группы, было 41). |
| 5 | **Micro-Interactions & Motion** | **4 / 5** | `:focus-visible` — глобальное правило `outline: 2px solid var(--accent); outline-offset: 2px` (`index.css:136-139`), было 0. `:active { transform: scale(0.97) }` — глобально на всех кнопках (`index.css:164-167`), было 0. `transition: all` — 0 (было 2). `ease-in` — не используется. Модалки/дровер: `dialog-panel-in` / `drawer-panel-in` **220ms** `cubic-bezier(0.23,1,0.32,1)` (замер в рантайме), было без анимации. `prefers-reduced-motion` полный, включая `*:active { transform: none }` (`index.css:366-386`). Замер длительностей: **237 элементов на 0.14s**, из них 222 — только `transform` (тактильный scale), а `hover:bg-*` меняется мгновенно, потому что базовое правило перекрывает `transition-property` на `transform` — это осознанно и правильно. **Минус:** ⌘K Quick Switcher (100+ вызовов/день по матрице Ковальски) получает те же 220ms — замер: `animationName: dialog-panel-in, duration: 0.22s`; `:active`-scale анимируется 140ms при спеке 60ms; поповер «Filters» появляется без анимации вообще. |
| 6 | **Accessibility & Keyboard Flow** | **3 / 5** *(кратко, детали у второго аудитора)* | Сделано: skip-link (`App.tsx:258-263`), `<nav>` (`Sidebar.tsx:681`), `role="status" aria-live="polite"` на тосте (`App.tsx:411`), `aria-label` на 3 селектах (`FilterHeader.tsx:195,214,227`), `ErrorBoundary` (`App.tsx:278`), `role="dialog"` перенесён на панель. **Не сделано:** провалы контраста — 6 dark / 15 light / 20 nord / 20 solarized при включённом ledger (§4 S1-1, S1-3); `Dialog.Content` — 1408×672 при визуальной панели 512px (`Modal.tsx:34`, замер), т.е. граница ARIA-диалога всё ещё в 9 раз больше панели; `Dialog.Title` по умолчанию = «Dialog» (`Modal.tsx:20,36`) — замер даёт в DOM два `<h2>`: «Dialog» и «Settings»; чекбоксы 13×13. |
| 7 | **Mobile & Responsive Linearity** | **4 / 5** *(кратко, детали у второго аудитора)* | Горизонтального оверфлоу — **0** на 1440/1100/760 (замер `overflowCount`). Секции стекаются вертикально, сайдбар схлопывается по `matchMedia` (`Sidebar.tsx:203-213`, было однократное чтение `innerWidth`). **Минус:** обрыв на 759/760 — при 760px сайдбар остаётся 224px (29% ширины) и в первый экран попадает 2 карточки из 12; при 1100px шапка в 2 строки. |

**Средний балл: (4 + 3 + 4 + 4 + 4 + 3 + 4) / 7 = 3.71 / 5.**

---

## 3. Бан-матрица 12 AI-слоп паттернов

| # | Анти-паттерн | Вердикт | Доказательство |
|---|---|---|---|
| 1 | The "AI Dark Mode" Blob | **НЕТ** ✓ | `grep -rn 'gradient' src` → 0 совпадений. Было: 3 `radial-gradient`-блоба в `WrappedModal` |
| 2 | Monotonous Slate/Indigo | **ЧАСТИЧНО** | UI-токены чистые (Carbon/teal, `index.css:33-56`). Остаток в бэкенде: палитра аватаров `internal/identity/identity.go:16-19` = 8 цветов GitHub labels, не зависит от темы |
| 3 | Cookie-Cutter 3-Card Grid | **ЕСТЬ** | `ContributorGrid.tsx:105` — `grid-cols-1 md:grid-cols-2 xl:grid-cols-3`; `ContributorCard.tsx:84` — `rounded-lg border`. Замер: 12 карточек, 289px каждая, 3 колонки. Ledger написан, но `LEDGER_GRID=false` (`featureFlags.ts:23-24`) |
| 4 | Raw Emojis as Icons | **НЕТ** ✓ | Скан всех `*.tsx` на U+1F300–1FAFF / U+2600–27BF: 3 совпадения, все — стрелка `→` (`DateRangePicker.tsx`, `ProfileView.tsx`). Иконки — Lucide |
| 5 | Fabricated Vanity Stats | **НЕТ** ✓ | Все числа выводятся из `dashboard`/`insights`; в `FilterHeader.tsx:171-190` — `dashboard.contributors.length`, `dashboard.totalCommits` и т.д. |
| 6 | Screaming Eyebrow Labels | **ЧАСТИЧНО** | `uppercase` — 0 ✓ (было 40+). Осталось `tracking-wider` на 11px в 17 местах (`Sidebar.tsx:648,682,1044,1071`, `TeamInsightsPanel.tsx:265,274`, `ProfileView.tsx:805,1276-1299`, `ProfileCompareView.tsx:201`, `QuickSwitcherModal.tsx:175`, `App.tsx:222`) + `tracking-[0.2em]` в `WrappedModal.tsx:731`. Замер: 5 узлов с `letter-spacing: 0.55px` |
| 7 | Single-Word Italic/Color Accents | **НЕТ** ✓ | `background-clip`/`-webkit-background-clip` → 0 совпадений. Было: 2 градиентных заголовка в Wrapped |
| 8 | Redundant Metric Duplication | **НЕТ** ✓ | Тоталы — только в `FilterHeader.tsx:171-190`; `ContributorGrid.tsx:58` явно оставляет только маркер commits-only; глобальный Bus Factor больше не дублируется (остался только `OverviewCard.tsx:98-106`) |
| 9 | Card-Level Filter Pollution | **НЕТ** ✓ | branch/period/metric — `FilterHeader.tsx:194-242`; `searchAuthor` — `ContributorGrid.tsx:67-75`, страничный уровень |
| 10 | Vanity Visual Space-Wasters | **НЕТ** ✓ | Вложенный 80px-график Bus Factor удалён; `OverviewCard` = 348px на один график + 2 бейджа. `canvas` на странице — **1** (12 ECharts-карточек `ContributorMiniChart` заменены на SVG) |
| 11 | Missing Interactive States | **ЧАСТИЧНО** | default/hover (202 вхождения `hover:`) ✓; focus-visible ✓ глобально; active ✓ глобально; disabled (33 `disabled:`) ✓; loading ✓ (`DashboardSkeleton` + `aria-busy` ×3, замер: `pulse=1, ariaBusy=1`); success ✓ (`useTransientFlag` — галочка на 900ms, `ContributorCard.tsx:43,132`). **Error — нет:** при 500 от `GetDashboard` (`useAppStore.ts:391-394`) под шапкой остаётся пустое место без сообщения и без retry; при 500 от `ListRepos` показывается **пустое состояние** «Add a local Git folder…» (`App.tsx:347-368`) — ошибка неотличима от «репозиториев нет». Тост при этом содержит сырой Go-текст: `Error: {"error":"database is locked"}` |
| 12 | Broken Placeholders & Links | **НЕТ** ✓ | Внешних картинок нет; аватары — `fetchImageDataURL` либо монограммы (`AuthorAvatar.tsx`) |

**Итог: 1 присутствует полностью, 3 частично, 8 отсутствуют.** (Было: 7 из 12.)

---

## 4. Находки

Severity: **S1** — ломает продукт/доступность, **S2** — ломает восприятие и иерархию, **S3** — полировка.

### S1 — критично

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| S1-1 | `frontend/src/utils/themes.contrast.test.ts:23-34,41-44` + `themes.ts:166-174` | Тест и `ensureContrast` гарантируют ≥4.5 только против `bgCanvas`. Замер по всем 6 пресетам (скрипт `tokens.mjs`): **nord** — accent/surface 3.94, accent/elevated 3.17, statDel/surface 3.88, statDel/elevated 3.13, borderControl/elevated 2.78; **solarized-dark** — accent/surface 4.08, accent/elevated 3.53, statAdd/elevated 4.06, statDel/surface 4.04, statDel/elevated 3.50, borderControl/elevated 2.72; **dracula** — statDel/elevated 3.75, borderControl/elevated 2.80; **tokyo-night** — borderControl/elevated 2.83; **carbon** — borderControl/surface 2.99, /elevated 2.79; **custom** — borderControl/elevated 2.58, textMuted/elevated 4.43. | 3 из 5 тёмных пресетов не проходят AA на поверхностях, где эти токены реально используются. В рантайме с включённым ledger: колонка `−deletions` (`LedgerTable.tsx:168`, `text-[var(--stat-del)]` на `--bg-surface`) даёт **3.88:1 в Nord** и **4.04:1 в Solarized Dark** — замерено, 12 строк. Тест при этом зелёный. | Расширить `checkPairs`: `accent/statAdd/statDel/statWarn` против всех трёх поверхностей, `borderControl` против `bgSurface`/`bgElevated`. `ensureContrast` считать против **самой светлой/тёмной из трёх** поверхностей (худший случай). Пересчитать `THEME_PRESETS`. |
| S1-2 | `frontend/src/store/useAppStore.ts:391-394` + `App.tsx:347-368` + `ContributorGrid.tsx:49` | Ошибка бэкенда не имеет собственного состояния. Воспроизведено: `GetDashboard` → HTTP 500 ⇒ под шапкой пустая область, `role=alert` = 0, скелетона нет, retry нет. `ListRepos` → HTTP 500 ⇒ рендерится **пустое состояние** «Add a local Git folder or paste a remote Git URL…» — пользователю сообщают, что у него нет репозиториев, когда на самом деле база недоступна. `GetDashboard` → `null` (200) ⇒ то же пустое место, вообще без тоста. | Пользователь не может отличить «данных нет» от «приложение сломалось». Единственный сигнал — тост с текстом `Error: {"error":"database is locked"}`, который исчезает через 4с (`App.tsx:147-151`). | Ввести `dashboardError`/`reposError` в стор; при ошибке рендерить `InlineError` (компонент уже есть, `components/common/InlineError.tsx`) с кнопкой «Повторить» вместо пустого состояния; `String(err)` заменить на человекочитаемое сообщение с шагом. |
| S1-3 | `frontend/src/components/common/AuthorAvatar.tsx:47` + `internal/identity/identity.go:16-19` | Монограмма рисуется `text-white` поверх `style={{backgroundColor: avatarColor}}`, где `avatarColor` приходит с бэкенда из палитры GitHub labels. Посчитано: `#d29922` 2.52, `#db61a2` 3.36, `#39c5cf` 2.09, `#f78166` 2.53, `#58a6ff` 2.53 — **5 из 8 цветов не проходят AA с белым текстом**. Замер в рантайме: 6 провалов в каждой из 7 проверенных тем (dark, light, nord, dracula, tokyo-night, solarized, custom) — единственные провалы, не зависящие от темы. | Инициалы контрибьютора нечитаемы в 62% случаев, и это не лечится сменой темы — палитра вообще не темизируется. | В `AuthorAvatar` выбирать foreground по контрасту (функция `pickForeground` уже есть в `themes.ts:177-179`) вместо `text-white`; в идеале — заменить палитру бэкенда на 8 токенов темы либо на `color-mix(accent N%, bg-elevated)`. |

### S2 — иерархия, композиция, плотность

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| S2-1 | `frontend/src/utils/featureFlags.ts:23-24`, `ContributorGrid.tsx:16` | `LEDGER_GRID` по умолчанию `false` (нужен `VITE_LEDGER_GRID=1` или `localStorage["gcc.ledgerGrid"]="1"`). Замер: в дефолтной сборке рендерятся 12 `<article>`, в ledger-режиме — таблица. | Визуально продукт не изменился: пользователь по-прежнему видит cookie-cutter сетку. Единственное собственное решение продукта — «ledger с общей линейкой» — недоступно. | Включить флаг по умолчанию после закрытия S1-1 (иначе колонка `−deletions` поедет по контрасту в Nord/Solarized) и визуального ревью в 4 локалях. |
| S2-2 | `ContributorCard.tsx:84`, `OverviewCard.tsx:89`, `DashboardSkeleton.tsx:4,9` | Карточки используют `bg-[var(--bg-canvas)]` — тот же фон, что у страницы. Токены `--bg-surface` (66 использований) и `--bg-elevated` (144) есть, но уровень «карточка» в шкале пропущен. | Иерархия поверхностей инвертирована: карточка не приподнята, а просто обведена рамкой 1px. Нет ни одного уровня elevation — при 12 карточках на экране это читается как плоская сетка прямоугольников. | Канон: страница `--bg-canvas` → карточка `--bg-surface` → поповер/инпут `--bg-elevated`. Правка в 4 файлах (в ledger-режиме `LedgerTable.tsx:278` уже использует `--bg-surface` — то есть в ledger проблема решена, в карточках нет). |
| S2-3 | `FilterHeader.tsx:194-301` | Шапка = 1 primary (Export) + **4** secondary (3 `select` + Filters). Замер 1440: 5 контролов в одной строке, y=88. Замер 1100: header 113px → **170px**, контролы на y=145. | Правило 1-to-3 превышено на один; три `select` равновесны между собой и не имеют видимых подписей (только `aria-label`), поэтому «Branch / Period / Metric» читаются как три одинаковых серых прямоугольника. | Слить branch+period+metric в один поповер «Scope» (тогда Filters + Scope = 2 secondary, Export = 1 primary). Либо оставить один селект метрики, а branch/period — в тот же поповер «Filters». |
| S2-4 | `ContributorCard.tsx:120,174`, `TeamInsightsPanel.tsx:177`, `Sidebar.tsx` | Замер: **24** `rounded-full` в секции контрибьюторов, **36** на странице. Из них 12 — пилюли ранга `#1…#12`, 10 — пилюли `repoName: N` (`ContributorCard.tsx:170-179`). | 12 одинаковых пилюль ранга — визуальный шум без информации (ранг и так задан порядком). Пилюли repoBreakdown дают каждой карточке свою мини-таблицу, из-за чего высота карточек разъезжается. | Ранг — моноширинное число без рамки (как уже сделано в ledger, `LedgerTable.tsx:132`). repoBreakdown — одна колонка «2 repos» с `title`, либо инлайн-бар. |
| S2-5 | `Sidebar.tsx:485`, `OverviewCard.tsx:62,85` | Светлая тема, замер: `--text-muted` #5d6873 на `bg-[var(--accent-solid)]/10` (выбранная строка репозитория) = **4.24:1** (3 узла); `--stat-add` #157347 на `bg-[var(--accent-solid)]/15` (бейдж Bus Factor и period trend) = **4.15:1** (7 узлов). | Маргинальные провалы AA ровно там, где пользователь смотрит чаще всего — выбранный репозиторий и KPI-бейдж. | Не использовать полупрозрачный accent-тинт под мелким текстом: либо `bg-[var(--bg-elevated)]` + цветной текст, либо плотнее тинт (20–25%) + `--text-primary`. |
| S2-6 | `index.css:263-265`, `QuickSwitcherModal.tsx:117` | ⌘K-палитра использует тот же `Modal`, что и Settings, и получает `dialog-panel-in 220ms` — замерено в рантайме (`animationName: dialog-panel-in, duration: 0.22s`). | Прямое нарушение матрицы Ковальски: командная палитра открывается 100+ раз в день и обязана быть мгновенной. 220ms на каждое открытие — это заметная задержка на самом частом действии продукта. | Проп в `Modal`: `instant` для QuickSwitcher → снять `dialog-panel`-анимацию или задать `animation-duration: 0ms`; подсветка выбранной строки — 90ms. |
| S2-7 | `ContributorCard.tsx` (весь), `ContributorGrid.tsx:105` | Замер: карточка 289px высотой, 12 карточек = 4 ряда, страница 2363px (2.6 экрана) на 12 авторов. 48% текстовых узлов (120 из 252) — 11px/400. | Плотность низкая для инструмента, который открывают на 30 секунд: один автор = 289px вертикали и 1/3 ширины. При 50 авторах страница вырастет до ~10 экранов. | Ledger-режим (см. S2-1) решает это: одна строка = один автор, ~44px. До включения — хотя бы `xl:grid-cols-4` и уменьшить высоту графика `h-[150px]` (`ContributorMiniChart.tsx:39`). |
| S2-8 | `Modal.tsx:20,34,36` | `Dialog.Content` = `w-full` без `max-width`: замер для Settings — **1408×672** при визуальной панели `max-w-lg` = 512px (`SettingsModal.tsx:184`). `title` по умолчанию = `"Dialog"` ⇒ в DOM два `<h2>`: «Dialog» и «Settings» (замер `sections`). | Граница ARIA-диалога в 9 раз шире панели; скринридер объявляет «Dialog» как имя диалога настроек. | Перенести `w-full max-w-lg` (или `max-w-[…]` пропом) на `Dialog.Content`, а `flex justify-center` оставить на обёртке; `title` сделать обязательным. |

### S3 — полировка

| # | file:line | Проблема | Чем грозит | Как чинить |
|---|---|---|---|---|
| S3-1 | 17 мест (см. §3 п.6) | `tracking-wider` на 11px лейблах. Замер: 5 видимых узлов с `letter-spacing: 0.55px`. | `uppercase` убрали, но разрядка осталась — на 11px русский текст всё ещё «разъезжается». | Убрать `tracking-wider`; иерархию держать цветом `--text-muted` и весом 500. |
| S3-2 | `index.css:13-27` | В `@theme` объявлены только `--radius-lg`, `--text-2xs`, `--ease-snappy`. Шкала радиусов не токенизирована: замер даёт 4 значения (4/6/10 + 2px у heat-ячеек) из дефолтов Tailwind. 114 отступов 2px (`*-0.5`). | Изменить шкалу централизованно нельзя — ровно та же претензия, что была к типографике в раунде 1. | `--radius-sm: 4px; --radius-md: 6px; --radius-lg: 10px` в `@theme`; заменить `*-0.5` на `*-1` там, где это не чипы. |
| S3-3 | `Sidebar.tsx:924-925` (тоггл группы), `FilterHeader.tsx:33` (чекбоксы) | Замер: 5 интерактивных элементов < 28px — 4 чекбокса 13×13 и кнопка сворачивания группы 14×14. | Промах мышью; на тач-устройствах — 13px. | Обернуть чекбокс в `<label>` с `min-h-7` (для `CheckboxRow` лейбл уже есть, но hit-area = только текст), кнопке группы дать `p-1 min-w-7 min-h-7` (как уже сделано в `Sidebar.tsx:626`). |
| S3-4 | `index.css:157-167` | `:active { transform: scale(0.97) }` с `transition-duration: var(--dur-fast)` = 140ms. Спека anti-slop — 60ms. | Нажатие ощущается чуть ватным. | Отдельная переменная `--dur-press: 60ms` для базового правила. |
| S3-5 | `FilterHeader.tsx:262-292` | Поповер «Filters» появляется без анимации (instant), при этом все модалки — 220ms. | Рассинхрон в motion-языке: попап выглядит «дёрнутым» на фоне плавных модалок. | 140ms `opacity` + `scale(0.98)` с `transform-origin: top right` (поповер привязан к правому краю, `right-0 top-full`). |
| S3-6 | `useAppStore.ts:393` | В тост уходит `String(err)` ⇒ пользователь видит `Error: {"error":"database is locked"}` (замерено). | Сырой JSON Go-ошибки в UI. | Пропустить через `formatExportError`-подобный маппер (он уже есть в `utils/exportPng.ts`) или показывать «Не удалось загрузить данные. Повторить». |
| S3-7 | `ContributorMiniChart.tsx:40-42` | `preserveAspectRatio="none"` растягивает SVG 300×100 по контейнеру `h-[150px]`, поэтому `rx={0.8}` у столбиков искажается неравномерно по осям. | Скругления столбиков выглядят «поплывшими», особенно на 2-колоночной раскладке. | `rx={0}` (плоские столбики — честнее для бара) либо считать `viewBox` из фактической ширины. |
| S3-8 | весь `src` | `text-wrap: balance` / `pretty` не используется нигде (замер: 0 элементов). Самый длинный прозаический блок — 478px при 12px = **80ch** (подзаголовок `FilterHeader.tsx:158-164`). | Висячие предлоги в заголовках, длинная строка в подзаголовке (норма WIG ≤75ch). | `text-wrap: balance` на `h1`/`h2`, `text-pretty` на подзаголовке; `max-w-[72ch]` на нём. |
| S3-9 | `fonts.css:1-5` | CJK-локаль (zh) сознательно оставлена на системный стек — задокументировано в комментарии (3.8 MB на начертание). | Китайская локаль теряет типографический характер: IBM Plex Sans подменяется на PingFang/YaHei. Это осознанный компромисс, не баг. | Оставить как есть, но зафиксировать в документации по дизайн-системе, чтобы это не всплывало как «забыли». |
| S3-10 | `Sidebar.tsx:73`, `index.css` (breakpoints) | Обрыв на 759/760: при 760px сайдбар остаётся 224px (`w-56`), при 759 — 48px rail. Замер 760×800: сайдбар 29% ширины, в первый экран попадает 2 карточки из 12. | На граничной ширине интерфейс теряет четверть экрана без пользы. | Поднять breakpoint схлопывания до 900px или перейти на промежуточный rail 48px в диапазоне 760–1023. |

---

## 5. Проверка прошлых находок (`01-visual-ux.md`)

| # в 01 | Что было | Статус | Доказательство |
|---|---|---|---|
| 1 | `index.css` дублирует пресеты | **ЗАКРЫТО** | `themes.contrast.test.ts:136-144` падает при расхождении; `index.css:29-111` синхронизирован |
| 2 | 561 hex-литерал вне `themes.ts` | **ЗАКРЫТО** | `colorLiterals.test.ts` — 0 нарушений; grep по `src` даёт 0 hex вне двух разрешённых файлов |
| 3 | 58 провалов контраста в light | **ЗАКРЫТО ЧАСТИЧНО** | 58 → 15. Остались: 6 аватаров (S1-3) + 2 маргинальные пары (S2-5) + 3 строки сайдбара (S2-5) |
| 4 | `heatCellBg` = GitHub-зелёный | **ЗАКРЫТО** | `utils/heatGrid.ts` + `--heat-0..4` через `color-mix` (`index.css:64-68`) |
| 5 | `:focus-visible` — 0 | **ЗАКРЫТО** | `index.css:136-139` |
| 6 | Тост без `aria-live` | **ЗАКРЫТО** | `App.tsx:411-417` |
| 7 | Нет error boundary, падение на `null` | **ЗАКРЫТО ЧАСТИЧНО** | `ErrorBoundary` (`App.tsx:278`), `repos=null` больше не роняет. Но `dashboard=null` даёт пустую область без сообщения (S1-2) |
| 8 | `chartOptions` — третий источник цвета | **ЗАКРЫТО** | `chartOptions.ts:33,118,174` → `chartTokens()` из `utils/tokens.ts` |
| 9 | Английский в графиках | **ЗАКРЫТО** | `chartOptions.ts:15-19,49,69,153` → `translate()` |
| 10 | 9 полей темы из 10, нет валидации контраста | **ЗАКРЫТО** | `SettingsModal.tsx:42-53` (10 полей), `SettingsModal.tsx:319-321` (индикатор контраста, `role="status"`) |
| 11 | `role="dialog"` на весь экран | **ЗАКРЫТО ЧАСТИЧНО** | `Modal.tsx:28-35` — роль на панели; но панель 1408×672 при визуале 512 (S2-8) |
| 12 | 3 `select` без label | **ЗАКРЫТО** | `FilterHeader.tsx:195,214,227` — `aria-label` |
| 13 | 8 равновесных контролов в шапке | **УЛУЧШЕНО** | 8 → 5; 4 secondary всё ещё (S2-3) |
| 14 | Сетка на y=1369 | **ЗАКРЫТО** | замер: `gridTop = 197`, `firstCardTop = 197`, 9/12 карточек в 900px |
| 15 | 12 карточек с 12 ECharts и 12 осями | **ЗАКРЫТО ЧАСТИЧНО** | `ContributorMiniChart.tsx` — чистый SVG-бар без осей, `canvas` на странице 1 (было 12 ECharts-карточек + overview). Но сама сетка 3×N осталась дефолтом (S2-1) |
| 16 | Тоталы в 4 местах | **ЗАКРЫТО** | `FilterHeader.tsx:171-190` — единственное место |
| 17 | ExportModal: 7 плиток, радуга из 6 цветов | **ЗАКРЫТО** | `ExportModal.tsx:176-278` — 2 группы (`exportDataGroup`/`exportImageGroup`), 4 семантических токена вместо 6 произвольных hex |
| 18 | 23 пилюли в Team Insights | **ЗАКРЫТО** | замер: 9 (1 chronotype + 8 служебных), `MetricPair` вместо пилюль (`TeamInsightsPanel.tsx:34-41`) |
| 19 | Инвертированная иерархия поверхностей | **ОТКРЫТО** | `ContributorCard.tsx:84`, `OverviewCard.tsx:89`, `DashboardSkeleton.tsx:4,9` (S2-2) |
| 20 | Wrapped: radial-блобы + градиентный текст | **ЗАКРЫТО** | 0 градиентов в `src` |
| 21 | `UnifiedProfileView` градиентная CTA | **ЗАКРЫТО** | 0 градиентов в `src` |
| 22 | Провайдер-цвета захардкожены (`#fc6d26`) | **ЗАКРЫТО** | токены `--provider-github`/`--provider-gitlab` (`index.css:59-60,105-106`) |
| 23 | 40+ `uppercase tracking-wider` | **ЗАКРЫТО ЧАСТИЧНО** | `uppercase` = 0 ✓; `tracking-wider` = 17 (S3-1) |
| 24 | Ранг автора — пилюля | **ЗАКРЫТО ЧАСТИЧНО** | В ledger — моноширинное число (`LedgerTable.tsx:132`); в карточке пилюля осталась (`ContributorCard.tsx:120`) |
| 25 | `repoBreakdown` — 2–3 строки пилюль | **ЗАКРЫТО ЧАСТИЧНО** | В ledger — одна подпись с `title` (`LedgerTable.tsx:149-153`); в карточке пилюли остались (S2-4) |
| 26 | Дублирование входа «добавить репозиторий» | **ОТКРЫТО** | `App.tsx:352-367` (2 кнопки в пустом состоянии) + `Sidebar.tsx:629-646` (Local/Remote) |
| 27 | Нет `<nav>`, нет skip-link | **ЗАКРЫТО** | `Sidebar.tsx:681`, `App.tsx:258-263` |
| 28 | Нет типографических токенов | **ЗАКРЫТО ЧАСТИЧНО** | `index.css:17` — только `--text-2xs`; остальные ступени — дефолты Tailwind |
| 29 | Радиусы без шкалы / scrollbar | **ЗАКРЫТО ЧАСТИЧНО** | `[scrollbar-gutter:stable]` ✓ (`App.tsx:276`); шкала радиусов всё ещё не токенизирована (S3-2) |
| 30 | 20 мест с `...` вместо `…` | **ЗАКРЫТО** | 0 вхождений `...` в en/ru/es/zh, 25 `…` в каждой |
| 31 | Скелетон пульсирует целиком, `aria-busy` = 1 | **ЗАКРЫТО ЧАСТИЧНО** | `aria-busy` — 3 вхождения; замер loading-состояния: `pulse=1, ariaBusy=1` — пульсирует по-прежнему весь блок |
| 32 | Модалки без анимации входа | **ЗАКРЫТО** | замер: `dialog-panel-in 0.22s`, `drawer-panel-in 0.22s` |
| 33 | Сайдбар читает `innerWidth` один раз | **ЗАКРЫТО** | `Sidebar.tsx:203-213` — `matchMedia` + listener |
| 34 | `transition-all` ×2 | **ЗАКРЫТО** | 0 вхождений в `src` |

**Итог по раунду 1:** закрыто полностью — **21**; закрыто частично — **10**; открыто — **2** (иерархия поверхностей, дублирование входа в пустом состоянии); ухудшилось — **0**.

---

## 6. Что именно переделывать

### Без переверстки (только токены/классы, риск низкий)

| # | Правка | Трудозатраты | Риск | Файлы |
|---|---|---|---|---|
| 1 | Расширить `checkPairs` на все 3 поверхности + пересчитать `ensureContrast` по худшей поверхности; пересчитать пресеты Nord/Solarized/Dracula/Tokyo/Carbon | **M** (4–6 ч) | Средний — меняются 4 из 6 пресетов, нужен скриншот-ревью | `utils/themes.ts`, `utils/themes.contrast.test.ts` |
| 2 | `AuthorAvatar`: foreground через `pickForeground()` вместо `text-white` | **S** (30 мин) | Низкий | `components/common/AuthorAvatar.tsx:47` |
| 3 | Карточки: `bg-[var(--bg-canvas)]` → `bg-[var(--bg-surface)]` | **S** (20 мин) | Низкий | `ContributorCard.tsx:84`, `OverviewCard.tsx:89`, `DashboardSkeleton.tsx:4,9` |
| 4 | Убрать полупрозрачные accent-тинты под мелким текстом в light | **S** (1 ч) | Низкий | `Sidebar.tsx:485`, `OverviewCard.tsx:62,85`, `TeamInsightsPanel.tsx:28-30` |
| 5 | `Modal`: проп `instant` для QuickSwitcher; `max-width` на `Dialog.Content`; обязательный `title` | **S** (1–2 ч) | Низкий | `components/modals/Modal.tsx`, `QuickSwitcherModal.tsx:117` |
| 6 | Состояние ошибки: `dashboardError`/`reposError` + `InlineError` с «Повторить» | **M** (3–4 ч) | Средний — трогает загрузочный путь стора | `store/useAppStore.ts:388-394`, `App.tsx:347-368`, `ContributorGrid.tsx:49` |
| 7 | `--radius-sm/md` в `@theme`, `--dur-press: 60ms`, `tracking-wider` → убрать (17 мест) | **S** (1 ч) | Низкий | `index.css`, 6 файлов |
| 8 | Чекбоксы/тогглы: hit-area ≥28px | **S** (1 ч) | Низкий | `FilterHeader.tsx:24-37`, `Sidebar.tsx:924` |
| 9 | `text-wrap: balance` на заголовках, `max-w-[72ch]` на подзаголовке шапки | **S** (30 мин) | Низкий | `FilterHeader.tsx:131,158` |
| 10 | Человекочитаемые ошибки вместо `String(err)` | **S** (1 ч) | Низкий | `store/useAppStore.ts:393` |

### Требует решений по композиции (средний риск)

| # | Правка | Трудозатраты | Риск |
|---|---|---|---|
| 11 | Включить `LEDGER_GRID` по умолчанию (после п.1) и удалить карточную сетку либо оставить как «вид: карточки» | **M** (1 день) | **Высокий** — `ContributorGrid.test.tsx`, `ContributorMiniChart.test.tsx`, `e2e/smoke.e2e.ts`, 4 локали |
| 12 | Шапка: свести 3 `select` в один поповер «Scope» (1 primary + 2 secondary) | **M** (4–6 ч) | Средний — `FilterHeader.test.tsx`, `App.test.tsx` |
| 13 | Убрать пилюли ранга и repoBreakdown из карточек (или из ledger-строки, если карточки остаются) | **S** (2 ч) | Низкий |
| 14 | Плотность: при 50+ авторах ledger уже даёт 44px/строка; карточный режим — `xl:grid-cols-4` и `h-[110px]` у спарклайна | **S** (1 ч) | Низкий |

### Требует нового визуального направления

| # | Правка | Трудозатраты | Риск |
|---|---|---|---|
| 15 | Единая «приборная» шкала поверхностей + токенизированная шкала радиусов/типографики (см. §7) | **L** (2 дня) | Средний — визуальный дифф по всему приложению |
| 16 | Собственный визуальный якорь продукта: **«ledger с общей линейкой»** как основной экран + шапка-«пульт» со sticky-строкой состояния | **L** (3–4 дня) | Высокий — нужен ревью всех 4 локалей и 7 тем |

---

## 7. Предложение визуального направления

### Текущее состояние: направление есть, характера — нет

Проект де-факто уже сидит на **Archetype B «Technical Dense Terminal»**: `#0c0d0e / #141618 / #1a1d20 / #24282c` + `#10b981`-`#5ad4e0` акцент — это дословно токены архетипа из anti-slop-design. Это правильный выбор для домена, но он воспроизведён буквально, а «отличительная деталь» (ledger с общей линейкой) выключена флагом. Плюс два системных дефекта: (а) уровень «карточка» пропущен в шкале поверхностей, (б) пресеты тем не проходят контраст на `surface`/`elevated`.

### Вариант A — «Ledger Terminal» (рекомендуемый, низкий риск)

Довести Archetype B до конца: три поверхности с измеримой дельтой, шкала радиусов, ledger как основной экран. Все пары ниже посчитаны — минимум **4.5:1** для текста и **3.0:1** для границ контролов **против всех трёх поверхностей**, а не только canvas.

```css
/* Тёмная схема (default) */
:root {
  --bg-canvas:   #0B0D10;   /* страница */
  --bg-surface:  #101317;   /* карточка / панель / строка ledger */
  --bg-elevated: #161A1F;   /* поповер, инпут, hover-строка */

  --border-default: #23282E;   /* декоративная hairline, 1.4:1 — допустимо */
  --border-strong:  #333A42;
  --border-control: #6B7683;   /* canvas 4.21 · surface 4.03 · elevated 3.78 */

  --text-primary:   #E8EEF4;   /* 16.65 · 15.93 · 14.95 */
  --text-secondary: #B4BEC8;   /* 10.32 ·  9.88 ·  9.27 */
  --text-muted:     #8A96A2;   /*  6.45 ·  6.18 ·  5.80 */

  --accent:        #5AD4E0;    /* 11.05 · 10.58 ·  9.93 */
  --accent-solid:  #12626E;    /* заливка кнопок; --accent-fg #ffffff = 7.00 */
  --accent-fg:     #FFFFFF;

  --stat-add:  #5BD68A;        /* 10.59 · 10.14 ·  9.51 */
  --stat-del:  #FF8A80;        /*  8.52 ·  8.16 ·  7.66 */
  --stat-warn: #E8B44C;        /* 10.25 ·  9.81 ·  9.21 */
}

/* Светлая схема */
html.light {
  --bg-canvas:   #FFFFFF;
  --bg-surface:  #F7F8FA;
  --bg-elevated: #EDF0F3;

  --border-default: #DDE2E7;
  --border-strong:  #C2CAD1;
  --border-control: #7A8490;   /* 3.80 · 3.57 · 3.32 */

  --text-primary:   #0E1318;   /* 18.67 · 17.57 · 16.32 */
  --text-secondary: #3F4B57;   /*  8.92 ·  8.39 ·  7.79 */
  --text-muted:     #5A6673;   /*  5.86 ·  5.52 ·  5.12 */

  --accent:        #0A5A66;    /*  7.87 ·  7.41 ·  6.88 */
  --accent-solid:  #0A5A66;
  --accent-fg:     #FFFFFF;

  --stat-add:  #0F6B3D;        /*  6.58 ·  6.19 ·  5.75 */
  --stat-del:  #A81E17;        /*  7.33 ·  6.90 ·  6.41 */
  --stat-warn: #7A4E00;        /*  7.20 ·  6.77 ·  6.29 */
}
```

Геометрия и типографика — объявить токенами, а не дефолтами Tailwind:

```css
@theme {
  --radius-sm: 4px;   /* чипы, инпуты */
  --radius-md: 6px;   /* кнопки */
  --radius-lg: 10px;  /* панели */

  --text-2xs: 0.6875rem;  /* 11px — только подписи колонок и метаданные */
  --text-xs:  0.75rem;    /* 12px — тело таблицы */
  --text-sm:  0.8125rem;  /* 13px — тело UI */
  --text-base: 0.875rem;  /* 14px — заголовки секций */

  --dur-press: 60ms;
  --dur-fast:  140ms;
  --dur-panel: 200ms;
  --dur-modal: 220ms;
  --ease-snappy: cubic-bezier(0.23, 1, 0.32, 1);
}
```

Плотность: строка ledger **44px** (py-2 при 12px тексте), панель **p-4**, шапка **h-12 sticky**, спарклайн **120×24** (`LedgerTable.tsx:16-17` — уже так).

**Отличительная деталь (то, что запомнится):** `LedgerTable` — один общий временной ruler над строками, все спарклайны нормированы по одному `sharedMaxY`, колонки `commits / ++ / −− / share` — моноширинные с `tabular-nums` и правым выравниванием. Это единственный элемент, который нельзя получить из GitHub-клона, и он уже написан — нужно только включить.

### Вариант B — «Instrument Panel» (более характерный, средний риск)

Если нужен характер сильнее архетипа: убрать карточки как класс (только hairline-разделители, никаких `rounded-lg border`-обёрток), данные — полностью на `IBM Plex Mono`, хром — на `IBM Plex Sans`; акцент используется **только** для состояния «выбрано / сейчас» и для фокуса, а не для заливок; единственный цветной элемент экрана — графики и цифры `+ / −`. Токены те же, что в варианте A, но с двумя отличиями:

- `--radius-*: 0` для всего, кроме чипов состояния (`--radius-sm: 2px`);
- `--bg-surface` не используется: строки и панели отделяются только `--border-default`, фон — сплошной `--bg-canvas`, hover-строка — `--bg-elevated`.

Риск: полный отказ от карточек требует переверстки `TeamInsightsPanel` и `ProfileView` (там карточки несут группировку). Реализуемо за 3–4 дня, но только после включения ledger.

---

## 8. Приложение: как воспроизвести замеры

**Дев-сервер:** `cd frontend && npm run dev -- --host 127.0.0.1 --port 4173 --strictPort`

**Харнесс (вне репозитория), `/tmp/audit2/`:**
- `mock.mjs` — фикстуры и карта methodID Wails-биндингов (`GetDashboard`=164996217, `GetTeamInsights`=4268084851, `ListRepos`=1802013974, `GetSettings`=2554697378, `GetUISession`=1480556887, `ListBranches`=3649264093, `ListRepoGroups`=2132097265, `ListGitHubProfiles`=4081225392, `GetGitHubProfileDetail`=3760406392)
- `harness.mjs` — `open({theme, customTheme, viewport, localStorage, methodOverrides})`: мок `**/wails/runtime` + опциональные 500/задержки
- `measure.mjs` — `MEASURE()`: контраст с композитингом альфы по цепочке предков, шкала размеров/весов, `letter-spacing`, `text-transform`, `tabular-nums`, шаги padding/margin/gap, радиусы, длительности transition/animation, тач-таргеты, клиппинг, оверфлоу
- `run1.mjs` — dark/light/custom/1100/760 → `run1.json`
- `run2.mjs` — 4 остальных пресета → `run2.json`
- `run3.mjs` — те же темы с `localStorage["gcc.ledgerGrid"]="1"` → `run3.json`
- `run4.mjs` / `run5.mjs` — дровер, настройки, Quick Switcher, Export, поповер фильтров, пустое состояние, профиль
- `tokens.mjs` — матрица «токен × поверхность» для всех пресетов (импортирует `/src/utils/themes.ts` прямо через dev-сервер)
- `fold.mjs`, `fold2.mjs` — координаты секций, число контролов в шапке, число пилюль, гистограмма длительностей
- `geo.mjs`, `r2.mjs`, `typo.mjs`, `tiny.mjs`, `motion.mjs`, `settings.mjs`, `states.mjs`, `states2.mjs`, `probe1.mjs`, `prof2.mjs`

**Скриншоты:** `/tmp/audit2/shots/` — `dark-1440.png`, `light-1440.png`, `custom-1440.png`, `dark-1100.png`, `dark-760.png`, `theme-nord.png`, `theme-dracula.png`, `theme-tokyo-night.png`, `theme-solarized-dark.png`, `ledger-dark.png`, `ledger-light.png`, `ledger-nord.png`, `ledger-solarized-dark.png`, `drawer.png`, `settings.png`, `quickswitcher.png`, `export.png`, `filters.png`, `empty.png`, `error.png`, `state-loading.png`, `state-dashboard-500.png`, `state-repos-500.png`, `view-profile.png`.

**Прочие проверки (запускались, исходники не менялись):**
- `npm run test` → 26 файлов, **125 тестов, все зелёные**
- `npm run build` → успешно, `index-*.js` 656 kB, `echartsRuntime-*.js` 555 kB (вынесен в динамический импорт)
- `npm run lint` → 63 warning, 4 info, ошибок нет

### Что измерить не удалось

- **Wrapped-постер (`WrappedModal.tsx`, 1627 строк) не отрендерен в рантайме.** Открывается только из `ProfileView`/`UnifiedProfileView` при наличии профиля с токеном и подгрузке годовой активности через `fetchGitHubYearActivity`; methodID этого биндинга в харнессе не замокан. Аудит Wrapped — **по исходникам**: градиентов 0, `background-clip` 0, эмодзи 0, анимации 320/420/480/520ms на `cubic-bezier(0.22,1,0.36,1)` (`index.css:293-342`), `.wrapped-exporting` глушит анимации при экспорте PNG (`index.css:344-349`), `tracking-[0.2em]` на 11px лейбле (`WrappedModal.tsx:731`). Числовые замеры контраста постера отсутствуют.
- **`UnifiedProfileView` и `ProfileCompareView`** — по исходникам; в рантайме проверен только `ProfileView` (мок `ListGitHubProfiles` + `GetGitHubProfileDetail`): 0 провалов контраста в dark, 0 оверфлоу, 19 тач-таргетов < 28px (13×13 чекбоксы и 6 кнопок высотой 26px).
- **Визуальная оценка пикселей не выполнялась** — все выводы основаны на DOM-замерах и исходниках; скриншоты приложены для ручной проверки.

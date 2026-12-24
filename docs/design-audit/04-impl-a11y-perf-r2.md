# Аудит реализации R2: Web Interface Guidelines, a11y, React-перф, архитектура UI-слоя

**Объект:** `/Users/shutovks/projects/GitCheckCommits`, `frontend/src` (88 файлов .ts/.tsx/.css, 21 377 строк вместе с тестами)
**Состояние:** рабочее дерево (72 незакоммиченных изменения), ветка `main`. Не HEAD.
**Дата:** 2026-12-24. **Стек:** React 19.0, Vite 8.4.5 (rolldown), Tailwind v4, zustand 5, i18next 27, @radix-ui/react-dialog 1.3, echarts 6, html-to-image 2.3, lucide-react 1.96.
**Позиция аудита:** «реализация сломана, пока не доказано обратное». Каждое утверждение ниже проверено на коде и/или в рантайме (Playwright + Chrome, моки Wails-биндингов).

> Отчёт `02-impl-a11y-perf.md` писался до рефакторинга (58 находок, 5 BLOCKER). Здесь — перепроверка на текущем коде: закрытое помечено как закрытое, остатки и регрессы — как находки. Визуальные оси 1–5 не дублируются (их ведёт параллельный аудитор); контраст приводится только цифрами как формальный WCAG-провал.

---

## 1. Сводка

| Severity | Кол-во |
|---|---|
| **BLOCKER** | **1** |
| **MAJOR** | **24** |
| **MINOR** | **19** |
| **Всего** | **44** |

Из 58 находок прошлого отчёта: **закрыто 23**, **закрыто частично 11**, **не закрыто 23**, **регресс 1** (детали в разделе 7).

### Результаты обязательных проверок

| Команда | Результат | Числа |
|---|---|---|
| `npm run lint` (biome 2.6.12) | ✅ exit 0 | 88 файлов, **63 warnings**, 4 infos, 0 errors |
| `npm run build` (`tsc --noEmit && vite build`) | ✅ exit 0 | 3036 модулей, сборка **471 ms**; `tsc` чисто; предупреждение о чанке > 500 kB |
| `npm test` (vitest 5.1.2, jsdom) | ✅ exit 0 | **26 файлов / 125 тестов, все passed**, 2.07 s |
| `npm run test:e2e` (playwright, chrome) | ✅ exit 0 | **2 теста passed**, 1.3 s — но см. M24: прогон подключился к уже запущенному чужому dev-серверу на 4173 |
| Biome-конфиг | ⚠️ | **7 из 8 a11y-правил выключены** (M19): линтер структурно не может поймать ни одну находку из раздела 4 |

### Размер бандла (факт, `frontend/dist`, вывод `vite build`)

```text
dist/index.html                                0.48 kB │ gzip:   0.33 kB
dist/assets/index-BCLH9xG0.css                62.47 kB │ gzip:  10.69 kB
dist/assets/zh-Bm3IGk7s.js                    17.81 kB │ gzip:   8.01 kB   ← lazy-локаль
dist/assets/es-Dn3mNB2x.js                    19.48 kB │ gzip:   7.43 kB   ← lazy-локаль
dist/assets/ru-h3cpBCvQ.js                    26.90 kB │ gzip:   8.83 kB   ← lazy-локаль
dist/assets/WrappedModal-CJXAgi8V.js          36.54 kB │ gzip:   8.63 kB   ← lazy (React.lazy)
dist/assets/es-9WerwJ48.js                   291.28 kB │ gzip:  93.21 kB   ← html-to-image, lazy (имя чанка = каталог es/)
dist/assets/echartsRuntime-CMKME72q.js       555.53 kB │ gzip: 186.62 kB   ← lazy (динамический import)
dist/assets/index-BezOoMSG.js                656.67 kB │ gzip: 184.91 kB   ← всё остальное
шрифты: 18 × woff2                           284.60 kB (без gzip) — ни одного <link rel=preload>
итого dist                                   1.9 MB
```

Прогресс относительно прошлого отчёта (там был один чанк 1516 kB / 469 kB gzip): критический путь сокращён с **1516 kB до 657 kB raw (469 → 185 kB gzip)**, ECharts и html-to-image вынесены за пределы entry. Code splitting появился. Остаточные проблемы — в разделе 5.

### Рантайм-замеры (Playwright + моки Wails, 1440×900, если не указано иное)

| Что мерили | Факт |
|---|---|
| Фокус-кольцо на 45 последовательных tab-стопах | 45/45 имеют `outline: 2px solid rgb(90,212,224)`, `offset 2px` |
| Ловушка фокуса в Settings-диалоге (60 × Tab) | 0 выходов за пределы `[role=dialog]` |
| Возврат фокуса после закрытия модалки/дровера | **`document.activeElement === body` во всех 3 сценариях** (Escape, клик по оверлею, закрытие дровера) |
| Граница ARIA-диалога (Settings) | `role=dialog` = **1408×672** при видимой панели **512×672** на вьюпорте 1440×900 |
| Граница ARIA-диалога (Export) | `role=dialog` = **1408×313** |
| Граница ARIA-диалога (дровер) | 672×900 — совпадает с панелью ✅ |
| `overscroll-behavior` | `contain` у модалки и дровера ✅; на `<html>` — нет |
| Контролы без доступного имени | 3 из 67 (кнопка сворачивания сайдбара + 2 чекбокса репозиториев) + 2 инпута только с `placeholder` |
| `<html lang>` при локали ru | остаётся **`en`** |
| Переключение языка на ru | `aria-label="Collapse acme"` — английский в русском UI |
| Canvas-графиков с доступным именем | 0 из 1 на дашборде (нет `role`/`aria-label`/текстовой альтернативы) |
| Overflow при 1440×900 / 1100×760 / 760×800 | 0 элементов за вьюпортом ✅ |
| Overflow при 390×844 | **143 элемента** за вьюпортом, `main` scrollWidth 346 при clientWidth 331 |
| Тач-таргеты < 44×44 | 53 на 1440, 23 на 390 (иконко-кнопки 28×28, шеврон группы 14×14, чекбоксы 13×13) |
| Кивки рендера: 6 символов в фильтре контрибьюторов | **20 React-коммитов** (≈3.3 на клавишу) |
| Кивки рендера: переключение метрики | 4 коммита |
| Кивки рендера: сворачивание группы в сайдбаре | 1 коммит |

---

## 2. Оси 6–7 семиосевого gate (anti-slop-design)

### Ось 6. Accessibility & Keyboard Flow — **2 / 5**

Порог ≥ 4 не достигнут. Плюсы (реальные, проверенные):

- `:focus-visible` реализован системно (`index.css:136-139`), 45/45 tab-стопов дают видимое кольцо; `outline: none` остался только на `<main tabIndex={-1}>` (`App.tsx:276`) — это цель skip-link, допустимо.
- Skip-link есть (`App.tsx:258-263`), лендмарки есть (`<main id=main-content>`, `<nav aria-label>` в сайдбаре, `<header>`), `<aside>` заменён на `<nav>`.
- Живой регион для тостов смонтирован постоянно (`App.tsx:411-417`, `role=status aria-live=polite aria-atomic`).
- Radix-диалоги дают рабочий focus trap, `aria-modal`, Escape, блокировку `body` и `overscroll-contain`.
- `aria-invalid` + `aria-describedby` + `role=alert` связаны в `AddRemoteModal.tsx:366-367` + `InlineError.tsx`.
- Ровинг-табиндекс для годового хитмапа сделан (`utils/heatGrid.ts`, `ProfileView.tsx:313`, `UnifiedProfileView.tsx:202`).

Минусы (почему 2, а не 4):

- **Граница ARIA-диалога не совпадает с панелью** — 1408×672 вместо 512×672 (M1). Комментарий в `Modal.tsx:14-19` утверждает обратное.
- **Фокус не возвращается на триггер** ни в одном из трёх проверенных сценариев (M2); комментарий `ContributorDrawer.tsx:100-103` («Radix provides all four») не соответствует поведению.
- 8 из 11 модалок объявляются как **«Dialog»** на любом языке (M3).
- Клавиатурой **невозможно**: раскрыть коммит в дровере (M4), переключить табы дровера как табы (M5), переставить/перенести репозиторий (M6), открыть контекстное меню сайдбара (M6), раскрыть меню действий в строке Ledger (M6).
- **3 контрола без имени** (M7, M8), **0 доступных имён у canvas-графиков** (M10), **`<html lang>` не обновляется** (M11).
- Контраст границ контролов 1.22–1.31 : 1 при норме 3 : 1 (M15), уровни хитмапа 1–2 — 1.42 / 2.16 : 1 (M16).

### Ось 7. Mobile & Responsive Linearity — **3 / 5**

Плюсы:

- 1440×900, 1100×760, 760×800 — **нулевой горизонтальный overflow**, `documentElement.scrollWidth === clientWidth` во всех трёх.
- Сайдбар самосворачивается при `< 760px` через `matchMedia` (`Sidebar.tsx:203-213`, без resize-листенера), в свёрнутом виде — рейка 48 px.
- Таблицы обёрнуты в `overflow-x-auto` (`TeamInsightsPanel.tsx:329, 367`) — на 1100 и 760 таблицы скроллятся, а не обрезаются.
- Сетка карточек: `grid-cols-1 md:grid-cols-2 xl:grid-cols-3` — линейно раскладывается в одну колонку.
- `min-w-0` + `truncate` применяются последовательно, длинные email/пути не рвут вёрстку.

Минусы:

- 390×844: `main` получает горизонтальный скролл (346 против 331), **143 элемента** выходят за вьюпорт. Виноваты `<dl class="flex items-baseline gap-6">` в `FilterHeader.tsx:172` (right=394) и `inline-grid` хитмапа 466 px в `TeamInsightsPanel.tsx:222-228` (right=543).
- Тач-таргеты: **53 элемента < 44×44** на 1440 и 23 на 390. Худшие: шеврон группы 14×14 (`Sidebar.tsx:920-927`), чекбоксы 13×13 (`Sidebar.tsx:463-470`, `FilterHeader.tsx:29-34`), все иконко-кнопки 28×28.
- `touch-action: manipulation` — 0 совпадений в проекте; `-webkit-tap-highlight-color` не задан.
- `env(safe-area-inset-*)` — 0 совпадений (для десктопного Wails это не критично, но ось требует отметить).

Оговорка: продукт — десктопное Wails-приложение, мобильный вьюпорт не является целевым. Оценка 3, а не 4, потому что 44-пиксельные цели и `touch-action` — это ещё и про гибридные тач-ноутбуки, а провал на 390 px означает, что «свернуть окно поуже» ломает вёрстку.

---

## 3. Web Interface Guidelines — по разделам

### Accessibility

| Правило | Статус | Где |
|---|---|---|
| Icon-only buttons need `aria-label` | ❌ | `Sidebar.tsx:626-628` — кнопка сворачивания сайдбара **без имени вообще** (ни `aria-label`, ни `title`); `Sidebar.tsx:596-604` (свёрнутая рейка) — только `title`; `Sidebar.tsx:1505,1537,1591` (Sync/Rename/Delete group) — только `title`; `LedgerTable.tsx:182-192` и `ContributorCard.tsx:123-131` — только `title="Card actions"` |
| Form controls need `<label>` or `aria-label` | ⚠️ частично | 3 `<select>` в `FilterHeader.tsx:194-242` **получили** `aria-label` ✅. Остались только-placeholder: `ContributorGrid.tsx:69-74`, `ContributorDrawer.tsx:179-184`, `Sidebar.tsx:385` («Save group as…»); 3 чекбокса репозиториев без имени (`Sidebar.tsx:463-470`) |
| Interactive elements need keyboard handlers | ❌ | `ContributorDrawer.tsx:199-202` (`<div onClick>` раскрытия коммита, 25 шт.), `Sidebar.tsx:406-450` (drag-n-drop), `Sidebar.tsx:1312-1390` (контекстное меню) |
| `<button>` for actions, not `<div onClick>` | ❌ | `ContributorDrawer.tsx:199`; в остальном закрыто (карточка и строка Ledger теперь `<button>` с `aria-label` — ✅) |
| Images need `alt` | ✅ | `AuthorAvatar.tsx:36`, `ProfileView.tsx:1030` и др. |
| Decorative icons need `aria-hidden="true"` | ❌ | 184 элемента с `className` из lucide, `aria-hidden` — 11 (6 %) |
| Async updates need `aria-live="polite"` | ✅ | `App.tsx:411`. Но ошибки идут через `role=status`, а не `role=alert` (m1) |
| Semantic HTML before ARIA | ⚠️ | `<h2>` **внутри** `<button>` (`TeamInsightsPanel.tsx:160-194`) — невалидная вложенность, заголовок глотается кнопкой |
| Headings hierarchical; skip link | ✅ | h1 → h2, skip-link есть |
| Meaningful media needs descriptions | ❌ | canvas-графики без `role="img"` / текстовой альтернативы (`EChartBox.tsx:105`) |

### Focus States

| Правило | Статус | Где |
|---|---|---|
| Visible focus on interactive elements | ✅ | глобальное `:focus-visible` (`index.css:136-139`), проверено на 45 стопах |
| Never `outline-none` without replacement | ✅ | единственный `focus:outline-none` — на `<main tabIndex={-1}>` (`App.tsx:276`) |
| Use `:focus-visible` over `:focus` | ✅ | `index.css:141-143` гасит `:focus:not(:focus-visible)` |
| Group focus with `:focus-within` | ❌ | 0 совпадений в проекте |
| Sticky/overlay must not cover the focused element | ⚠️ | не проверено программно; модалки центрируются, риск низкий |
| **Возврат фокуса после закрытия оверлея** | ❌ | M2: фокус всегда падает на `body` |

### Forms

| Правило | Статус | Где |
|---|---|---|
| `autocomplete` + meaningful `name` | ❌ | **0 `name`, 0 `autoComplete`** на 43 контролах (M13) |
| Correct `type` / `inputmode` | ❌ | 0 `inputMode`; email-поле и URL-поле — `type="text"` |
| Disable spellcheck on emails/codes | ❌ | 0 `spellCheck` |
| Never block paste | ✅ | 0 `onPaste` |
| Labels clickable (`htmlFor`) | ✅ | 5 мест используют `htmlFor` (`AddProfileModal.tsx:158,174`, `SettingsModal.tsx:200,363,378`); в `AddRemoteModal` — обёртка `<label>` |
| Checkboxes/radios: single hit target | ✅ | обёрнуты в `<label>` везде, кроме чекбокса репозитория (обёртка есть, имени нет) |
| Submit button stays enabled until request starts; spinner during request | ⚠️ | `ExportModal` — ✅ (`busy`/`disabled`/`aria-busy`); `SettingsModal.tsx:457-462` — кнопка Save без `disabled`/`aria-busy` (двойной клик = два сохранения, m13) |
| Errors inline next to fields; focus first error | ⚠️ | `AddRemoteModal.tsx:366-367` — ✅; фокус на первое ошибочное поле не переводится нигде |
| Placeholders end with `…` | ✅ | все 20 плейсхолдеров на U+2026 |
| `autocomplete="off"` on non-auth fields | ❌ | см. выше |
| Warn before navigation with unsaved changes | ❌ | 0 `beforeunload` (m14) |

### Animation

| Правило | Статус | Где |
|---|---|---|
| Honor `prefers-reduced-motion` | ✅ | `index.css:366-386` + `utils/motion.ts` + `animationDuration: prefersReducedMotion() ? 0 : …` в `chartOptions.ts:37,122,177` |
| Animate `transform`/`opacity` only | ✅ | keyframes в `index.css:228-358` только transform/opacity |
| Never `transition: all` | ✅ | 0 совпадений |
| Set correct `transform-origin` | ⚠️ | `.wrapped-grow-x/y` — да; поповеры/меню (FilterHeader, ContributorCard, LedgerTable) появляются без анимации и без `origin-*` (m8 прошлого отчёта) |
| Animations interruptible | ⚠️ | не проверялось программно |
| Autoplay motion > 5 s | ✅ | нет таких |

### Typography

| Правило | Статус | Где |
|---|---|---|
| `…` not `...` | ✅ | 0 `...` в 4 локалях (было 20) |
| Curly quotes | ✅ | прямых кавычек внутри значений нет |
| Non-breaking spaces (`⌘ K`) | ❌ | `ShortcutsModal` и `App.tsx:233` — обычные пробелы (m17) |
| Loading states end with `…` | ✅ | `en.ts:82,220,221,331,496` |
| `tabular-nums` | ✅ | глобально на `body` (`index.css:121`) + утилита `.num` |
| `text-wrap: balance` / `text-pretty` | ❌ | 0 совпадений |

### Content Handling

| Правило | Статус |
|---|---|
| `truncate` / `line-clamp` / `break-words` | ✅ последовательно |
| `min-w-0` у flex-детей | ✅ |
| Empty states | ⚠️ обработаны для пустого списка контрибьюторов и отсутствия репозиториев; **не обработан пустой/упавший dashboard** (см. раздел 4) |

### Performance

| Правило | Статус | Где |
|---|---|---|
| Large lists (>50): virtualize / `content-visibility` | ⚠️ | пагинация по 30 (`ContributorGrid.tsx:10`), `.cv-row` (`index.css:193-196`) применён к коммитам дровера, но **не** к карточкам/строкам Ledger |
| No layout reads in render | ⚠️ | `chartTokens()` (`tokens.ts:126`) вызывает `getComputedStyle` внутри `useMemo` во время рендера (`OverviewChart.tsx:47`); результат кешируется, инвалидируется при смене темы |
| Batch DOM reads/writes | ✅ | `computeDropEdge` вызывается в обработчике, не в рендере |
| Controlled inputs cheap per keystroke | ❌ | M20: каждое нажатие в фильтре перерисовывает все карточки (6 клавиш → 20 коммитов) |
| `<link rel=preconnect>` | ❌ | 0; аватары идут с `avatars.githubusercontent.com` |
| Critical fonts: preload + `font-display: swap` | ⚠️ | `font-display: swap` есть во всех 18 `@font-face`; **preload отсутствует** — FOUT на первом рендере |

### Touch & Interaction

| Правило | Статус |
|---|---|
| `touch-action: manipulation` | ❌ 0 совпадений |
| `-webkit-tap-highlight-color` | ❌ |
| `overscroll-behavior: contain` в модалках/дровере | ✅ `Modal.tsx:34`, `ContributorDrawer.tsx:106` |
| Page rubber-band suppression на `<html>` | ❌ |
| During drag: disable selection, `inert` | ❌ drag-состояние не выставляет ни того, ни другого |
| Drag/swipe gestures need keyboard alternative | ❌ M6 |
| `autoFocus` sparingly | ⚠️ 9 вхождений; 6 из них — inline-переименования в сайдбаре и поле поиска QuickSwitcher (оправдано), 3 — в формах (`AliasManagerModal.tsx:327,428`, `ProfileView.tsx:1198`) |

### Safe Areas & Layout

| Правило | Статус |
|---|---|
| `env(safe-area-inset-*)` | ❌ 0 |
| Avoid unwanted scrollbars | ⚠️ `[scrollbar-gutter:stable]` на `<main>` ✅; на 390 px горизонтальный скролл внутри `main` |
| Flex/grid over JS measurement | ✅ |

### Dark Mode & Theming

| Правило | Статус | Где |
|---|---|---|
| `color-scheme` | ✅ | `index.css:30` (`dark`) и `:82` (`light`) |
| `<meta name="theme-color">` | ❌ | отсутствует (m11) |
| Native `<select>`: explicit `background-color` + `color` | ⚠️ | `color` задан, `background-color` — `transparent` (`FilterHeader.tsx:11`; в рантайме `rgba(0,0,0,0)`). В Windows-тёмной теме нативный список останется системным |
| Первый кадр не мигает | ❌ | `index.html:8`: `<body class="bg-[#0d1117] text-[#e6edf3]">` — жёстко тёмный фон, при светлой теме вспышка до применения темы |

### Locale & i18n

| Правило | Статус | Где |
|---|---|---|
| `Intl.DateTimeFormat` / `Intl.NumberFormat` | ✅ | `utils/format.ts` (с кешем форматтеров), `DateRangePicker.tsx:48,61,131` |
| Detect language via `Accept-Language` | n/a | язык хранится в настройках (десктоп) |
| `translate="no"` на брендах/идентификаторах | ❌ | 0 совпадений; `GitCheckCommits`, имена репозиториев и email могут быть переведены браузерным автопереводом |
| **`<html lang>` соответствует языку UI** | ❌ | M11 — проверено: при `language: "ru"` `document.documentElement.lang === "en"` |
| Паритет ключей | ✅ | 478 / 478 / 478 / 478, 0 пропущенных / лишних (проверено скриптом) |
| Захардкоженный английский | ⚠️ | `Sidebar.tsx:925` — `Expand/Collapse {name}` (проверено в ru); `utils/exportPng.ts:26,63` — `Failed to render image (…)/Rendered PNG image was empty.` (уходит в тост) |
| Мёртвые ключи | ⚠️ | 38 из 478 не используются (часть — ложные срабатывания из-за динамических `t(k)`) |

### Hydration Safety

Не применимо: приложение клиентское (Wails webview + Vite), SSR/гидратации нет, `suppressHydrationWarning` не нужен. Проверено: `index.html` монтирует `#root` через `main.tsx:7` без серверного рендера.

---

## 4. Находки

Формат: **ID · severity · file:line · проблема → как чинить**. Только то, что подтверждено замером/запуском/чтением кода.

### BLOCKER

| ID | file:line | Проблема | Доказательство | Как чинить |
|---|---|---|---|---|
| **B1** | `api/client.ts:60,65,69,78,101,123`; `store/useAppStore.ts:281-292,314-326,347-352`; `components/sidebar/Sidebar.tsx:646,1072,1208` | **Nullable-биндинги роняют приложение в белый экран.** Сгенерированные биндинги (`bindings/.../app.ts`) возвращают `T[] \| null`, `api/client.ts` кастует это к `Promise<T[]>`, а `loadInitial`/`refreshRepos` пишут сырое значение в стор. Любой `null` из `ListRepoGroups / ListGitHubProfiles / ListWorkspaces` → `TypeError` в `<Sidebar>` → **`document.body.innerText.length === 0`**, приложение полностью размонтировано, восстановиться нечем (ErrorBoundary стоит внутри `<main>`). | Воспроизведено трижды (моки `null`): `PAGEERROR: TypeError: Cannot read properties of null (reading 'length') at Sidebar`, `bodyLen: 0`. Для `ListRepoGroups=null`: `TypeError: repoGroups is not iterable`, `bodyLen: 0`. | 1) В `api/client.ts` убрать лживые касты: `listRepoGroups: async () => (await b.ListRepoGroups()) ?? []` (и так для всех `List*`). 2) В `loadInitial`/`refreshRepos` прогонять через `?? []`. 3) Поднять второй `ErrorBoundary` над `<Sidebar>` (или над всем деревом в `main.tsx`). 4) Тест: мок `ListRepoGroups → null` в `e2e/smoke.e2e.ts`. |

### MAJOR

| ID | file:line | Проблема | Доказательство | Как чинить |
|---|---|---|---|---|
| **M1** | `components/modals/Modal.tsx:20-39` | **Граница ARIA-диалога = фулл-видовой контейнер, а не панель.** `Dialog.Content` имеет `w-full` внутри `fixed inset-0 p-4` → `role=dialog` получает 1408 px ширины при панели 512 px. Комментарий `Modal.tsx:14-19` утверждает обратное. | Рантайм: Settings — `role=dialog` `[16,114,1408,672]`, вложенная панель `[464,114,512,672]`; Export — `[16,293,1408,313]`. Дровер для сравнения — 672×900 (совпадает). | Перенести `Dialog.Content` на саму панель (`max-w-lg`), а фулл-видовой слой сделать отдельным `div` с `onPointerDown` → `onClose` (Radix уже умеет `onPointerDownOutside`). Тест: `expect(dialog.getBoundingClientRect().width).toBeLessThan(700)`. |
| **M2** | `Modal.tsx:22`, `ContributorDrawer.tsx:97` | **Фокус не возвращается на триггер.** После закрытия модалки/дровера `document.activeElement === body` — клавиатурный пользователь теряет позицию и начинает Tab с начала документа. Комментарий `ContributorDrawer.tsx:100-103` («Radix provides all four») неверен. | 3 сценария, все → `BODY`: (a) фокус на Export → Enter → Escape → `BODY`; (b) клик по оверлею → `BODY`; (c) клик по карточке → дровер → Escape → `BODY`. Пауза 1.5 s не помогает. | Явный возврат: сохранять `document.activeElement` в `onOpenChange(true)` и в `onCloseAutoFocus` (Radix) делать `e.preventDefault(); ref.current?.focus()`. Для дровера — ref на строку/карточку-инициатор. |
| **M3** | `Modal.tsx:20` + 8 вызовов без `title` | **8 из 11 модалок объявляются как «Dialog»** на всех 4 языках: `AddProfileModal.tsx:73`, `AddRemoteModal.tsx:241`, `AliasManagerModal.tsx:226`, `ExportModal.tsx:163`, `NoiseFilterModal.tsx:73`, `SettingsModal.tsx:181`, `SupportModal.tsx:41`, `WrappedModal.tsx:761`. | Рантайм (Ctrl+,): `aria-label="Dialog"`, `<h2 class=sr-only>Dialog</h2>`. | Сделать `title` обязательным пропом (без дефолта) и передать `t("…Title")` в 8 местах; убрать `aria-label` с `Dialog.Content` (Radix свяжет `Dialog.Title` сам). |
| **M4** | `ContributorDrawer.tsx:199-202` | Раскрытие коммита в дровере — `<div onClick>` без `role`, `tabIndex`, `onKeyDown`. Клавиатурой список файлов коммита недостижим. | Рантайм: 25 `div.cursor-pointer` в дровере, у всех `role=null, tabindex=null`. | `<button type="button" aria-expanded={isOpen} className="w-full text-left …">`; шеврон — `aria-hidden`. |
| **M5** | `ContributorDrawer.tsx:161-173` | Табы дровера — три обычные `<button>`: нет `role="tablist"` / `role="tab"` / `aria-selected` / `aria-controls`, нет стрелок. SR не объявляет выбранную вкладку. | Рантайм: `document.querySelectorAll('[role=tablist]').length === 0`; у кнопок `role=null, aria-selected=null`. | `<div role="tablist">` + `<button role="tab" aria-selected={tab===k} aria-controls={…}>` + `<div role="tabpanel" id=…>`; ArrowLeft/Right + roving `tabIndex`. |
| **M6** | `Sidebar.tsx:406-450, 823-900, 1312-1390`; `LedgerTable.tsx:182-237`; `ContributorCard.tsx:123-165` | **Поповеры и drag-n-drop недостижимы с клавиатуры.** (a) Порядок репозиториев и перенос между группами — только HTML5 DnD. (b) Контекстное меню открывается только `onContextMenu`; `role="menu"` не получает фокус, у пунктов нет `tabindex`, стрелки не обрабатываются. (c) Меню действий в строке Ledger и в карточке — `<div>` без `role="menu"`, триггер без `aria-haspopup`/`aria-expanded`. | Рантайм: после `contextmenu` — `items: 4, focused: false, tabindexes: [null×4]`. `grep`: ни одного `onKeyDown` рядом с `draggable`. | (1) Кнопка-триггер с `aria-haspopup="menu"` + `aria-expanded`, открытие по Enter/Space, `focus()` на первом `menuitem`, ArrowUp/Down/Home/End, Escape с возвратом фокуса. (2) Пункты «Переместить выше/ниже», «В группу →» в меню. (3) Как альтернатива DnD — `@dnd-kit` с `KeyboardSensor`. |
| **M7** | `Sidebar.tsx:626-628`; `Sidebar.tsx:596-604, 1505, 1537, 1591`; `LedgerTable.tsx:182-192`; `ContributorCard.tsx:123-131` | Иконко-кнопки без `aria-label`. Кнопка сворачивания сайдбара (`PanelLeftClose`) **вообще без имени** — ни `aria-label`, ни `title`, ни текста. Остальные — только `title`. | Рантайм: `<button class="p-1 min-w-7 min-h-7 …"><svg …>` в точке (215,12), `label: null, title: null, text: ""`. `LedgerTable`: `menuBtnLabel: null, menuBtnTitle: "Card actions"`. | `aria-label={t("collapseSidebar")}` + `aria-hidden="true"` на иконку во всех перечисленных местах. |
| **M8** | `Sidebar.tsx:463-470` | Три чекбокса репозиториев без доступного имени: `<label>`-обёртка без текста, `aria-label` нет. | Рантайм: `<input type="checkbox" checked class="accent-…">`, `el.labels[0].textContent === ""`. | `aria-label={r.name}` на чекбокс, либо `aria-labelledby` на заголовок строки. |
| **M9** | `TeamInsightsPanel.tsx:160-194` | `<h2>` внутри `<button>` — невалидная вложенность (у `<button>` модель содержимого — phrasing content). Заголовок «Team Insights» не попадает в outline документа. | Рантайм: `headings: [{tag:"H2", text:"Team Insights", insideButton: true}]`. | Вынести `<h2>` наружу, кнопку-раскрывашку сделать сиблингом (или `aria-labelledby` на заголовок). |
| **M10** | `components/charts/EChartBox.tsx:105` | Canvas-график без доступного имени и текстовой альтернативы: `<div ref={containerRef} className={className} />`, внутри — `<canvas>` без `role`/`aria-label`. Для SR блок пуст. echarts умеет `aria: { enabled: true }`, но опция не включена. | Рантайм: `canvases: [{w:1091,h:270,role:null,ariaLabel:null,parentRole:null,parentLabel:null}]`. | `<div role="img" aria-label={summary}>` + `<p class="sr-only">` со сводкой (период, максимум, число точек) — либо `aria: { enabled: true, label: { description: … } }` в опции. |
| **M11** | `frontend/index.html:2`; `i18n/index.ts:74-94` | `<html lang="en">` статичен и никогда не обновляется. Для ru/es/zh SR читает текст с английской фонетикой. WCAG 2.1 SC 3.1.1. | Рантайм при `settings.language = "ru"`: `document.documentElement.lang === "en"` (h1 при этом «Контрибьюторы»). `grep documentElement.lang` — 0 совпадений. | В `useLanguageReady` (`i18n/index.ts:74-87`): `document.documentElement.lang = code;`. |
| **M12** | `Sidebar.tsx:925`; `utils/exportPng.ts:26,63` | Захардкоженный английский в UI: `aria-label={g.collapsed ? "Expand …" : "Collapse …"}` и сообщения об ошибках экспорта PNG (`Failed to render image (…)/Rendered PNG image was empty.`) — последние уходят в тост и видны пользователю. | Рантайм в ru: `groupToggle: "Collapse acme"`. `grep` — строки не в локалях. | Ключи `expandGroup`/`collapseGroup` с `{name}`; ошибки — через `t()`, а `formatExportError` должен возвращать код, а не текст. |
| **M13** | все `<input>`/`<select>` (43 шт.) | 0 `name`, 0 `autoComplete`, 0 `spellCheck`, 0 `inputMode`. Email-поле и URL-поле — `type="text"`; поля токенов — `type="password"` без `autocomplete="new-password"`. | `grep -c 'name="' / autoComplete / spellCheck / inputMode` → 0 / 0 / 0 / 0. | `type="email"/"url"/"search"` + `inputMode` + `autoComplete="off"/"new-password"` + `spellCheck={false}` + `name`. |
| **M14** | `ContributorGrid.tsx:69-74`; `ContributorDrawer.tsx:179-184`; `Sidebar.tsx:385` | Три инпута имеют только `placeholder` в качестве имени. `placeholder` исчезает при вводе и не является надёжным accessible name. | Рантайм: `PLACEHOLDER-ONLY: "Filter contributors…"`, `PLACEHOLDER-ONLY: "Save group as…"`; в дровере `aria=null, labels=0`. | `aria-label={t("filterContributorsLabel")}` (ключи завести) + `<Search aria-hidden="true" />`. |
| **M15** | `index.css:38,40`; 259 использований `border-[var(--border-default)]` | **Границы контролов не проходят WCAG 2.1 SC 1.4.11 (3 : 1).** Токен `--border-default` = `#24282c`: против `--bg-canvas` `#0c0d0e` — **1.31 : 1**, против `--bg-surface` — **1.22 : 1**, против `--bg-elevated` — **1.14 : 1**. В светлой теме `#dde2e7` на белом — **1.30 : 1**. При этом токен `--border-control` (3.21 : 1) существует и использован **ровно один раз** (`ErrorBoundary.tsx:43`). | Расчёт по WCAG-формуле; `grep -rc 'border-control'` → 1 файл. `themes.contrast.test.ts:40-44` проверяет только `borderControl`, а не тот токен, которым реально рисуют инпуты. | Инпуты/селекты/чекбоксы — на `--border-control` (`FilterHeader.tsx:11`, `ContributorGrid.tsx:73`, все `<input>`); декоративные разделители оставить на `--border-default`. Добавить в `themes.contrast.test.ts` проверку, что контрольный токен ≥ 3 : 1 на всех трёх поверхностях. |
| **M16** | `index.css:64-68` (`--heat-0…4`) | Уровни 1 и 2 пятиступенчатой шкалы хитмапа неразличимы: `--heat-1` (`#123c46`) на `--bg-elevated` = **1.42 : 1**, `--heat-2` (`#17596a`) = **2.16 : 1** (норма 3 : 1 для значимой графики). `--heat-3` 3.66 : 1, `--heat-4` 9.62 : 1. | Расчёт по значениям из `tokens.ts:50-54`/`index.css:65-68`. | Поднять светлоту `--heat-1/2` до ≥ 3 : 1 либо добавить штриховку/обводку для ненулевых ячеек. Тест на 3 : 1 для всех уровней. |
| **M17** | `App.tsx:278,386`; `components/common/ErrorBoundary.tsx` | ErrorBoundary покрывает **только** содержимое `<main>`. Сайдбар, `ContributorDrawer`, 11 модалок и сам `App` — вне границы. Падение в сайдбаре = белый экран (B1). | Рантайм: `contributors: null` → boundary ловит и показывает `role=alert` ✅; `repoGroups: null` → `bodyLen 0` ❌. | Второй boundary вокруг `<Sidebar>` и третий — на корне в `main.tsx` (fallback «Reload window»). |
| **M18** | `AuthorAvatar.tsx:34,76`; `ProfileView.tsx:1028`; `Sidebar.tsx:1174,1245`; `WrappedModal.tsx:719,947`; `ProfileCompareView.tsx:182`; `UnifiedProfileView.tsx:526` | Ни у одного `<img>` нет `width`/`height` (размер только классами) и ни у одного — `loading="lazy"`. При 30 карточках с включёнными аватарами — 30 eager-запросов и CLS. | `grep '<img' -A8` — ни одного `width=`/`loading=`. | `<img width={36} height={36} loading="lazy" decoding="async" alt="" …>` для аватаров рядом с именем; `alt={displayName}` оставить только там, где имени рядом нет. |
| **M19** | `frontend/biome.json:9-20` | **Линтер ослеплён по a11y:** выключены `useButtonType`, `noStaticElementInteractions`, `useKeyWithClickEvents`, `noAutofocus`, `noLabelWithoutControl`, `useSemanticElements`, `useAriaPropsSupportedByRole`. Ни одна из находок раздела 4 (кроме `useExhaustiveDependencies`) не могла быть поймана `npm run lint`. | `biome.json:12-19`; `npm run lint` → 0 errors при 44 находках. | Включить `noLabelWithoutControl`, `useKeyWithClickEvents`, `noStaticElementInteractions`, `useSemanticElements` (хотя бы как `warn`) и разобрать выдачу. `noAutofocus`/`useButtonType` можно оставить `off` с обоснованием в комментарии. |
| **M20** | `ContributorGrid.tsx:105-120`; `ContributorCard.tsx:25` | `ContributorCard` не мемоизирован, а `ContributorGrid` создаёт `onSelect={() => setActiveAuthorKey(c.key)}` в `.map()`. Любое изменение `searchAuthor` (оно в `useShallow`-селекторе грида) перерисовывает все карточки и их SVG-графики. | Кивки рендера: ввод `alexan` (6 клавиш) → **20 React-коммитов**; `ContributorCard` перерисован 216 раз, `ContributorMiniChart` — 216 раз. | `export const ContributorCard = memo(…);` + `onSelect={handleSelect}` с `useCallback`, передавать `contributorKey` и вызывать `setActiveAuthorKey(key)` внутри карточки. Плюс `[content-visibility:auto] [contain-intrinsic-size:auto_180px]` на `<article>`. |
| **M21** | `WrappedModal.tsx:210` | `const { setToast } = useAppStore();` — подписка на **весь стор** в компоненте на 1627 строк. Каждая запись в стор (включая 10 Гц `syncProgress`) перерисовывает все 4 слайда. | `grep 'useAppStore()'` → 1 совпадение (`App.tsx:36` — только комментарий). | `const setToast = useAppStore((s) => s.setToast);` — как уже сделано в `AddProfileModal.tsx:17-23`. |
| **M22** | `TeamInsightsPanel.tsx:52`; `ContributorDrawer.tsx:31` | `useAppStore((s) => JSON.stringify(buildAnalyticsQuery(s)))`: селектор **выполняет `JSON.stringify` на каждой записи в стор**, для каждого подписчика. При синхронизации (10 записей/с) это 20 сериализаций объекта из 13 полей в секунду на ровном месте. Комментарий `TeamInsightsPanel.tsx:47-51` описывает это как оптимизацию. | Чтение кода + `useAppStore.ts:153-156` (`SYNC_PROGRESS_FLUSH_MS = 100`). | Собирать ключ из примитивов: `const key = useAppStore((s) => s.selectedRepoIds.join(',') + "|" + s.branchMode + "|" + … )` — конкатенация на порядок дешевле `JSON.stringify`. |
| **M23** | `Sidebar.tsx:178` | `syncProgress` входит в 34-полевой `useShallow`-селектор `Sidebar`, хотя используется только для строки репозитория (`Sidebar.tsx:397`). Каждый флаш прогресса (до 10 раз/с) перерисовывает сайдбар на 1422 строки вместе со всеми группами и профилями. | `grep syncProgress Sidebar.tsx` → 3 вхождения, из них 1 — в селекторе. | Вынести строку репозитория в `RepoRow` с `memo` и подпиской `useAppStore((s) => s.syncProgress[r.id])` — тогда прогресс трогает только одну строку. |
| **M24** | `frontend/playwright.config.ts:7-13` | Жёсткий порт 4173 + `reuseExistingServer: true`. Мой прогон `npm run test:e2e` подключился к dev-серверу, поднятому другим процессом, и «прошёл» на нём. В CI это маскирует устаревший сервер. | `npm run test:e2e` → 2 passed за 1.3 s при уже занятом порте. | `const PORT = process.env.PW_PORT ?? 4173`; `reuseExistingServer: !process.env.CI`. |

### MINOR

| ID | file:line | Проблема | Доказательство | Как чинить |
|---|---|---|---|---|
| m1 | `App.tsx:411` | Ошибки идут через `role="status"` (polite), а не `role="alert"`. Ошибка синхронизации/экспорта может быть пропущена SR. | `liveRegions: [{role:"status", live:"polite"}]` — единственный регион. | Разделить `toast` на `{kind: "error" | "info", message}`; `error` → `role="alert"`. |
| m2 | `index.css:81-111` | Блок `html.light` дублирует значения, которые `applyThemeToDocument` пишет инлайном на `<html>`. Работает только до первого `applyTheme`. | `themes.ts:221-237` vs `index.css:81`. | Удалить блок или перестать писать инлайн-стили. |
| m3 | `components/modals/useEscapeKey.ts` | Файл-сирота: **0 импортов** (в прошлом отчёте был 1). При этом Escape реализован заново в 5 местах (`Sidebar.tsx:112-114`, `ContributorCard.tsx:52-56`, `LedgerTable.tsx:100-104`, `DateRangePicker.tsx:116-120`, `FilterHeader.tsx:95-97`). | `grep -rl useEscapeKey` → 0 импортеров. | Либо применить хук в 5 местах, либо удалить. |
| m4 | `utils/chartOptions.ts:111-170` | `buildMiniChartOption` (60 строк) — мёртвый код: `ContributorMiniChart` рисует свой SVG. | `grep buildMiniChartOption` → только определение. | Удалить. |
| m5 | `DashboardSkeleton.tsx:3` | `aria-busy` есть, но нет `role="status"`/`aria-live` и текста «Loading…» — SR не узнаёт о начале загрузки. | Чтение кода. | `<div role="status" aria-live="polite" aria-busy="true"><span class="sr-only">{t("loading")}</span>…` |
| m6 | `QuickSwitcherModal.tsx:137-174` | Результаты — набор `<button>` без `role="listbox"`/`aria-activedescendant`: активный пункт подсвечен только классом. | `grep role=` в файле → 0. | `role="listbox"` + `role="option" aria-selected` + `aria-activedescendant` на инпуте. |
| m7 | `DateRangePicker.tsx:344-364` | 42 кнопки-дня — 42 tab-стопа; `aria-label` = сырая ISO-дата (`2024-01-05`), `aria-pressed` использован для концов диапазона (семантика toggle, а не выбора). Нет стрелочной навигации по сетке. | `aria-label={cell.iso}` — строка 348. | Ровинг-табиндекс + стрелки, `aria-label` через `Intl.DateTimeFormat`, `aria-selected`/`aria-current="date"`. |
| m8 | `DateRangePicker.tsx:44-69` | `formatTriggerDate`/`formatMonthYear` создают новый `Intl.DateTimeFormat` на каждый вызов — мимо кеша `utils/format.ts`. | Чтение кода. | Перевести на `cached()` из `format.ts`. |
| m9 | `i18n/index.ts:96-100` | `formatPlural` создаёт `new Intl.PluralRules` **и** `new Intl.NumberFormat` на каждый вызов, а вызывается он на каждую строку списка (`LedgerRow`, `ContributorCard`, `FilterHeader`). `format.ts` кеширует форматтеры, здесь — нет. | `i18n/index.ts:99-100`. | Тот же `Map`-кеш по локали. |
| m10 | `i18n/index.test.ts:4-124,143-151` | Тест «returns non-empty translations for every key» перебирает рукописный список `ALL_KEYS` (~120 из 478) и при этом `translate()` подставляет `defaultValue: en[key]`. Пропущенный перевод в ru вернёт английский текст и тест **пройдёт**. Паритет локалей не защищён. | `i18n/index.ts:70` + тест. | `expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort())` для каждой локали; проверять через `i18n.t(key, {lng, defaultValue: ""})`. |
| m11 | `index.html:3-8` | Нет `<meta name="theme-color">`, нет `<link rel="preconnect" href="https://avatars.githubusercontent.com">`, `<body class="bg-[#0d1117]">` жёстко тёмный. | `grep theme-color` → 0 (вне node_modules). | `<body class="bg-[var(--bg-canvas)] text-[var(--text-primary)]">` + meta + preconnect. |
| m12 | `index.css` (глобально) | `touch-action: manipulation` и `-webkit-tap-highlight-color` — 0 совпадений. | `grep touch-action` → 0. | В `@layer base`. |
| m13 | `SettingsModal.tsx:155-165,457-462` | Кнопка Save не блокируется и не показывает `aria-busy`, хотя `handleSave` асинхронный. Двойной клик = два сохранения. | `grep -n 'disabled|aria-busy' SettingsModal.tsx` → только 4 кнопки, Save среди них нет. | `const [saving, setSaving] = useState(false)` → `disabled={saving} aria-busy={saving}`. |
| m14 | всё приложение | `beforeunload` — 0 совпадений; закрытие окна во время правки настроек/ввода токена молча теряет изменения. | `grep beforeunload` → 0. | Гард на `dirty` в формах + подтверждение при закрытии модалки. |
| m15 | 184 элемента с `className` из lucide vs 11 `aria-hidden` | Декоративные иконки не скрыты от AT; часть SR объявляет их как «graphic». | Подсчёт `grep`. | Централизованный `<Icon aria-hidden="true" />`. |
| m16 | `ProfileView.tsx:1821`, `UnifiedProfileView.tsx:930` | `<Suspense fallback={null}>` вокруг `WrappedModal`: клик по кнопке «Wrapped» на холодном кеше не даёт никакой обратной связи, пока грузится чанк 36 kB. | Чтение кода. | `fallback` со спиннером/скелетоном или предзагрузка чанка на hover/focus (`bundle-preload`). |
| m17 | `ShortcutsModal` / `App.tsx:233` | Обычные пробелы в «⌘ + K» и «… MB» — при переносе разрываются. | `grep` по `en.ts`. | `\u00A0`. |
| m18 | `ContributorDrawer.tsx:238-239`, `WrappedModal.tsx:1234,1237`, `TeamInsightsPanel.tsx:246`, `ProfileView.tsx:1413,1443`, `UnifiedProfileView.tsx:674,696` | `key={index}` — 13 предупреждений biome `noArrayIndexKey`. | `biome lint` → 13 × `noArrayIndexKey`. | Ключ по `filePath`/`dIdx-h` (в хитмапе уже так). |
| m19 | `i18n/locales/*.ts` | 38 из 478 ключей не используются (часть — ложные срабатывания из-за `t(k)` с динамическим ключом, но `colorCanvas…colorAccentHover`, `upToDateToast`, `groupedReposToast` — мёртвые). | Скрипт сверки ключей. | Вычистить или задокументировать. |

---

## 5. Бандл и производительность

### Фактическая декомпозиция (измерено, не оценено)

Вендоры собраны изолированно тем же Vite/rolldown (`/tmp/audit-r2/an/vite.vendors.config.mjs`, `/tmp/audit-r2/dist-vendors`):

| Пакет | raw | gzip |
|---|---|---|
| `react` + `react-dom/client` | 198 kB | 61 kB |
| `@radix-ui/react-dialog` | 48 kB | 15 kB |
| `i18next` (только `createInstance`) | 50 kB | 16 kB |
| `@wailsio/runtime` | 15 kB | 5 kB |
| `zustand` | 1 kB | 0 kB |
| `lucide-react` (весь пакет — верхняя граница; в сборке tree-shaken до ~55 иконок) | 893 kB | 221 kB |

Итого вендоров без lucide: **312 kB raw / 97 kB gzip**. Главный чанк — 656.67 kB / 184.91 kB gzip ⇒ **код приложения + подмножество lucide ≈ 345 kB raw / 88 kB gzip** (получено вычитанием, не прямым замером).

Уже вынесено за пределы entry (проверено в собранном `dist`):
- `echartsRuntime` 555.53 kB / 186.62 kB gzip — `import("./echartsRuntime")` в `EChartBox.tsx:65`, с проверкой `disposed || !el.isConnected` на гонку при размонтировании;
- `es-9WerwJ48.js` 291.28 kB / 93.21 kB gzip — это `html-to-image` (имя чанка = каталог `es/` пакета; в `index`-чанке `grep -c html-to-image` = 0);
- `WrappedModal` 36.54 kB — `React.lazy` в `ProfileView.tsx:37` и `UnifiedProfileView.tsx:35`;
- локали `ru/es/zh` (26.9 / 19.5 / 17.8 kB) — динамический `import()` в `i18n/index.ts:29-33`.

### Что ещё можно вынести и сколько это даст

| Что | Оценка выигрыша | Риск |
|---|---|---|
| **`i18next` → собственный `Record<Language, Record<Key,string>>`** | **−50 kB raw / −16 kB gzip** (измерено: вклад пакета). i18next используется как плоский словарь: `i18n.t(key, { lng, defaultValue })` без интерполяции, неймспейсов и плюрализации — плюрализация написана руками в `formatPlural` (`i18n/index.ts:96-139`). | Низкий: API локалей не меняется, тесты — на `translate()`. |
| **Ленивые `ProfileView` / `UnifiedProfileView` / `ProfileCompareView`** (1840 + 947 + 269 строк) — сейчас статически импортированы в `App.tsx:17-19` | Оценка **−60…90 kB raw / −18…28 kB gzip** | Средний: у всех трёх свои эффекты загрузки и `useRef`-экспорт; нужен `Suspense` с внятным fallback (не `null`). |
| **Ленивые модалки** (`AddRemoteModal` 511, `AliasManagerModal` 589, `SettingsModal` 467, `ExportModal` 285, `NoiseFilterModal`, `AddProfileModal`, `SupportModal`, `QuickSwitcherModal`, `ShortcutsModal`, `WhatsNewModal`) — все статически импортированы в `App.tsx:20-29` | Оценка **−40…60 kB raw / −12…18 kB gzip** | Низкий: 10 модалок уже имеют единый `Modal`-API. |
| **`manualChunks`/`advancedChunks` для вендоров** | 0 байт экономии, но снимает предупреждение «> 500 kB» и делает кеш вендоров независимым от кода приложения | Низкий |
| **Шрифты**: 18 woff2 / 284.6 kB в `dist` | Рантайм грузит только нужные `unicode-range`-сабсеты (latin 400/500/600/700 + mono ≈ 92 kB). Главное — **добавить `<link rel="preload">` на latin-400/500** (сейчас 0), иначе FOUT на каждом холодном старте | Низкий |

### Перф-замеры React (инструментировано через `__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot`)

| Действие | React-коммитов | Кого перерисовало |
|---|---|---|
| Первичный монтаж дашборда | 9 | App ×4, Sidebar ×3, 11 модалок ×4-5, 12 карточек ×36 |
| 6 символов в фильтре контрибьюторов | **20** (≈3.3 на клавишу) | `ContributorCard` ×216, `ContributorMiniChart` ×216, `MetricPair` ×280 |
| Смена метрики (select) | 4 | 12 карточек ×48, графики ×4 |
| Сворачивание группы в сайдбаре | 1 | только Sidebar |
| Открытие меню карточки | 1 | 1 карточка |

Вывод: узкое место — не число коммитов, а то, что **каждая перерисовка грида тащит все карточки** (M20) и **каждая запись в стор перерисовывает сайдбар** (M23) и `WrappedModal` (M21).

---

## 6. React-паттерны (vercel-react-best-practices)

| Правило | Где | Что не так |
|---|---|---|
| `rerender-memo` | `ContributorGrid.tsx:107-118`, `ContributorCard.tsx:25` | `ContributorCard` не в `memo`, `onSelect` создаётся инлайном в `.map()` (M20). `LedgerRow` уже `memo` — образец рядом. |
| `rerender-defer-reads` | `WrappedModal.tsx:210` | Подписка на весь стор ради одного `setToast` (M21). |
| `rerender-derived-state-no-effect` | `ContributorGrid.tsx:45-47` (`setVisibleCount(PAGE_SIZE)` в эффекте на `[selectedRepoIds, searchAuthor]`), `ContributorDrawer.tsx:45-52` (сброс 5 состояний в эффекте), `DateRangePicker.tsx:97-107` (сброс 4 состояний в эффекте на `open`), `AuthorAvatar.tsx:26-28,70-72` | Состояние, производное от пропсов, синхронизируется эффектом → лишний рендер и каскад. Правильно: `key` на компоненте у родителя либо вычисление в рендере. |
| `rerender-derived-state` | `TeamInsightsPanel.tsx:52`, `ContributorDrawer.tsx:31` | Селектор возвращает `JSON.stringify(…)` — работа на каждую запись в стор для каждого подписчика (M22). |
| `rerender-dependencies` | `TeamInsightsPanel.tsx:88` | `[selectedRepoIds, queryKey, buildQuery]` — `selectedRepoIds` уже входит в `queryKey`, эффект зависит от массива по ссылке плюс от строки-отпечатка. Один из двух источников лишний. |
| `rerender-lazy-state-init` | `Sidebar.tsx:73` | `useState(() => window.innerWidth < 760)` — **сделано правильно** ✅. |
| `rerender-use-ref-transient-values` | `TeamInsightsPanel.tsx:122-141`, `WrappedModal.tsx:154-192` | Тултип и count-up пишут в DOM через ref — **сделано правильно** ✅ (в прошлом отчёте было M14/M18). |
| `js-cache-function-results` | `i18n/index.ts:99-100` | `new Intl.PluralRules` + `new Intl.NumberFormat` на каждый вызов `formatPlural` (m9). В `utils/format.ts:9-21` кеш уже сделан — здесь забыли. |
| `bundle-dynamic-imports` | `EChartBox.tsx:65`, `exportPng.ts:14`, `WrappedModal.tsx:608`, `ProfileView.tsx:981`, `i18n/index.ts:29-33` | Сделано ✅. Но `html-to-image` грузится **тремя независимыми `import()`** с разными опциями (`exportPng.ts` — с фолбэком pixelRatio, `ProfileView` — `pixelRatio: 2` без фолбэка, `WrappedModal` — свой набор) — дублирование логики экспорта осталось (прошлый M12 закрыт лишь частично). |
| `bundle-conditional` | `App.tsx:17-29` | 10 модалок и 3 профильных экрана импортируются статически, хотя открываются по действию пользователя. |
| `rendering-content-visibility` | `index.css:193-196` | Утилита есть, применена только к коммитам дровера (`ContributorDrawer.tsx:198`). Карточки/строки Ledger её не имеют. |
| `rendering-hoist-jsx` | `TeamInsightsPanel.tsx` (419 строк, 3 крупных блока инлайн), `WrappedModal.tsx` (1627 строк, 4 слайда инлайн) | Не разбито на подкомпоненты; `memo` на панели есть, но внутренние блоки пересобираются целиком. |
| `js-index-maps` | `ContributorGrid.tsx:51`, `FilterHeader.tsx:106` | `repos.filter((r) => selectedRepoIds.includes(r.id))` — O(n·m) на каждый рендер; при 100+ репозиториях и 50 выделенных это 5000 сравнений в рендере. `Set` дешевле. |
| `client-event-listeners` | `Sidebar.tsx:203-213` | `matchMedia` вместо `resize` — сделано ✅. Но 5 компонентов вешают собственный `keydown`-листенер на `document`/`window` для Escape (m3) — можно свести в один хук. |
| `advanced-event-handler-refs` | `EChartBox.tsx:37-44` | Колбэки в ref — сделано ✅ (это причина, по которой `useEffect` с `[]` не пересоздаёт чарт). |
| `async-parallel` | `store/useAppStore.ts:281-293` | 11 независимых запросов собраны в один `Promise.all` — сделано правильно ✅. |

---

## 7. Проверка прошлых находок (`02-impl-a11y-perf.md`)

| ID (прошлый) | Статус | Комментарий |
|---|---|---|
| B1 `<article onClick>` в карточке | ✅ закрыто | `ContributorCard.tsx:91-96` — настоящая `<button>` с `aria-label`, растянутая на карточку; проверено в рантайме |
| B2 дровер без `role=dialog`/trap | ⚠️ частично | `ContributorDrawer.tsx:97-106` — Radix Dialog, trap работает, но возврат фокуса сломан (M2) |
| B3 нет `:focus-visible` | ✅ закрыто | 45/45 tab-стопов с кольцом 2 px |
| B4 тост без `aria-live` | ✅ закрыто | `App.tsx:411` — постоянный регион; остаётся m1 |
| B5 14 подписок на весь стор | ⚠️ частично | 13 из 14 переведены на селекторы; остался `WrappedModal.tsx:210` (M21). `syncProgress` троттлится (`useAppStore.ts:153-156`, 100 ms), но всё ещё в селекторе `Sidebar` (M23) |
| M1 17 контролов без имени | ⚠️ частично | 3 `<select>` получили `aria-label` ✅; остались 2 placeholder-only инпута + 3 чекбокса (M8, M14) |
| M2 ~25 иконко-кнопок только с `title` | ⚠️ частично | большая часть получила `aria-label`; остались кнопка сворачивания сайдбара (без имени вообще), 3 кнопки группы, 2 «Card actions» (M7) |
| M3 `<label>` без `htmlFor` | ✅ закрыто | `AddRemoteModal` — обёртка, `AddProfileModal`/`SettingsModal` — `htmlFor` |
| M4 `<span role=button>` внутри `<button>` | ✅ закрыто | `DateRangePicker.tsx:239-262` — сиблинги |
| M5 drag-n-drop без клавиатуры | ❌ не закрыто | M6 (усугубилось: меню теперь `role=menu`, но по-прежнему не получает фокус) |
| M6 хитмап 365 кнопок 10×10 | ✅ закрыто | `utils/heatGrid.ts` + `ProfileView.tsx:313` + `UnifiedProfileView.tsx:202`; `TeamInsightsPanel` — `role="img"` со сводкой |
| M7 `<html lang>` статичен | ❌ не закрыто | M11 — подтверждено в рантайме |
| M8 `title="Dialog"` | ❌ не закрыто | M3 — 8 из 11 модалок |
| M9 нет skip-link | ✅ закрыто | `App.tsx:258-263` |
| M10 удаление без подтверждения | ❌ не закрыто | `Sidebar.tsx:1505-1545` — `Delete group` без подтверждения и без undo; `Remove repository` — тоже |
| M11 один чанк 1516 kB | ✅ закрыто | 656 kB entry + 3 ленивых чанка (см. раздел 5) |
| M12 3 реализации экспорта | ⚠️ частично | все три перешли на динамический `import()` ✅, но три разные обёртки с разными опциями остались |
| M13 `setOption(notMerge: true)` | ✅ закрыто | `EChartBox.tsx:19-31` — merge + `replaceMerge: ["series"]`; опция в `useMemo` (`OverviewChart.tsx:47`) |
| M14 `setState` на mousemove | ✅ закрыто | `TeamInsightsPanel.tsx:122-141` — прямая запись в DOM через ref |
| M15 `TeamInsightsPanel` не разбит | ⚠️ частично | `memo` появился, но 419 строк остались одним компонентом |
| M16 `Intl.*Format` без кеша | ⚠️ частично | `utils/format.ts:9-21` — кеш ✅; `i18n/index.ts:99-100` и `DateRangePicker.tsx:48,61` — без кеша (m8, m9) |
| M17 `getCssVar` в рендере | ✅ закрыто | `tokens.ts` с кешем и `invalidateTokenCache()` |
| M18 `useCountUp` 39 ререндеров | ✅ закрыто | `WrappedModal.tsx:154-192` — запись в `textContent` через ref |
| M19 0 `name`/`autoComplete`/`spellCheck`/`inputMode` | ❌ не закрыто | M13 — по-прежнему 0/0/0/0 |
| M20 ошибки без `role=alert`/`aria-describedby` | ⚠️ частично | `InlineError.tsx` + `AddRemoteModal.tsx:366-367` ✅; фокус на первое ошибочное поле не переводится |
| M21 `<img>` без размеров/`lazy` | ❌ не закрыто | M18 |
| M22 захардкоженный английский | ⚠️ частично | `chartOptions.ts` полностью локализован ✅; остались `Sidebar.tsx:925` и `exportPng.ts:26,63` (M12) |
| M23 622 hex-литерала | ✅ закрыто | 149 hex, все в `themes.ts`/`tokens.ts`; тест `colorLiterals.test.ts` не даёт вернуться |
| M24 `transition: all` | ✅ закрыто | 0 совпадений |
| M25 дублирование логики хитмапа | ✅ закрыто | `utils/heatGrid.ts` (3 импортера) |
| M26 покрытие тестами | ⚠️ частично | 26 файлов / 125 тестов (было 20/95); появились `LedgerTable.test.tsx`, `FilterHeader.test.tsx`, `InlineError.test.tsx`, `themes.contrast.test.ts`, `e2e/ledger.e2e.ts`; но теста на `Modal` (trap/возврат фокуса) так и нет — иначе M2 был бы пойман, а i18n-тест структурно не ловит пропуски (m10) |
| M27 контраст кнопки GitLab 2.86 : 1 | ✅ закрыто | кнопки с `bg-[#fc6d26]` в проекте не осталось (0 hex в `.tsx`) |
| M28 `ContributorCard` без `memo` | ❌ не закрыто | M20 |
| m1 `...` вместо `…` | ✅ закрыто | 0 совпадений в 4 локалях |
| m2 `tabular-nums` | ✅ закрыто | глобально на `body` |
| m3 `text-wrap: balance` | ❌ не закрыто | 0 совпадений |
| m4 nbsp | ❌ не закрыто | m17 |
| m5 `formatCompactRange` | ✅ закрыто | функции больше нет; даты — через `Intl` |
| m6 `aria-pressed` у пилюль/табов | ⚠️ частично | 6 мест есть; табы дровера — нет (M5) |
| m7 `aria-hidden` у lucide | ❌ не закрыто | 11 из 184 (m15) |
| m8 `transform-origin` у поповеров | ❌ не закрыто | |
| m9 `aria-label` на `<div>` без роли | ✅ закрыто | `TeamInsightsPanel.tsx:222-224` — `role="img"` |
| m10 точки слайдов Wrapped 8 px | ❌ не закрыто | `WrappedModal.tsx:820-828` — `h-2 w-2` |
| m11 QuickSwitcher без listbox | ❌ не закрыто | m6 |
| m12 дубль `prefersReducedMotion` | ✅ закрыто | `utils/motion.ts` — 1 определение |
| m13 `overscroll-contain` | ✅ закрыто | `Modal.tsx:34`, `ContributorDrawer.tsx:106` |
| m14 `touch-action` | ❌ не закрыто | m12 |
| m15 `theme-color`/`preconnect`/тёмный `<body>` | ❌ не закрыто | m11 |
| m16 мёртвый `html.light` | ❌ не закрыто | m2 |
| m17 `useEscapeKey` не переиспользован | 🔻 **регресс** | было 1 применение, стало **0** — файл стал сиротой (m3) |
| m18 `AuthorAvatar` эффекты | ❌ не закрыто | 2 предупреждения biome на месте |
| m19 `SettingsModal` Save без спиннера | ❌ не закрыто | m13 |
| m20 `beforeunload` | ❌ не закрыто | m14 |
| m21 `resize`-листенер | ✅ закрыто | `Sidebar.tsx:203-213` — `matchMedia` |
| m22 `WrappedModal` 1633 строки | ❌ не закрыто | 1627 строк, 4 слайда инлайн |
| m23 `DashboardSkeleton` без `aria-live` | ❌ не закрыто | m5 |
| m24 жёсткий порт в playwright | ❌ не закрыто | M24 — подтверждено прогоном |
| m25 canvas без `role=img` | ❌ не закрыто | M10 |

**Новые находки, которых не было в прошлом отчёте:** B1 (nullable-биндинги → белый экран), M1 (граница ARIA-диалога 1408 px), M2 (фокус не возвращается), M17 (ErrorBoundary не покрывает сайдбар), M19 (biome ослеплён по a11y), M22 (`JSON.stringify` в селекторе), M23 (`syncProgress` в селекторе сайдбара), M15/M16 (цифры контраста границ и хитмапа), m10 (i18n-тест не ловит пропуски).

---

## 8. План починки

### P0 — блокеры и «нельзя релизить» (≈ 1.5 рабочих дня)

| # | Что | Трудозатраты | Риск | Тип |
|---|---|---|---|---|
| 1 | **B1**: `?? []` в `api/client.ts` для всех `List*`, санитайзинг в `loadInitial`/`refreshRepos`, e2e-тест на `null` | 2–3 ч | низкий | механически |
| 2 | **M17**: `ErrorBoundary` вокруг `<Sidebar>` и на корне в `main.tsx` | 1 ч | низкий | механически |
| 3 | **M1**: `Dialog.Content` = панель, отдельный фулл-видовой слой с `onPointerDownOutside`; тест на ширину | 3 ч | средний (все 11 модалок) | требует аккуратности |
| 4 | **M2**: возврат фокуса в `onCloseAutoFocus` для `Modal` и дровера | 2 ч | средний | требует аккуратности |
| 5 | **M3**: `title` обязателен, 8 ключей локализации, убрать `aria-label` с `Dialog.Content` | 1 ч | низкий | механически |
| 6 | **M11**: `document.documentElement.lang = code` в `useLanguageReady` | 15 мин | низкий | механически |

### P1 — доступность и производительность (≈ 3–4 рабочих дня)

| # | Что | Трудозатраты | Риск | Тип |
|---|---|---|---|---|
| 7 | **M4**: `<div onClick>` → `<button aria-expanded>` в дровере | 1 ч | низкий | механически |
| 8 | **M5**: `tablist`/`tab`/`tabpanel` в дровере + стрелки | 2 ч | низкий | требует аккуратности |
| 9 | **M7/M8/M14**: имена для 6 контролов + 5 иконко-кнопок | 1.5 ч | низкий | механически |
| 10 | **M10**: `role="img"` + `sr-only`-сводка для `EChartBox` (или `aria.enabled` в опции) | 2 ч | низкий | механически |
| 11 | **M12**: `Expand/Collapse` + ошибки экспорта в локали | 1 ч | низкий | механически |
| 12 | **M6**: клавиатурное меню (фокус, стрелки, Escape, возврат) + пункты «выше/ниже»; drag-n-drop оставить мышью | 6–8 ч | высокий (1422-строчный `Sidebar`) | требует переписывания |
| 13 | **M20**: `memo(ContributorCard)` + стабильный `onSelect` + `content-visibility` | 1.5 ч | низкий | механически |
| 14 | **M21/M23**: узкие селекторы (`setToast`, `syncProgress[r.id]` в `RepoRow`) | 2–3 ч | средний (сайдбар надо резать на `RepoRow`) | требует переписывания |
| 15 | **M22**: примитивный ключ запроса вместо `JSON.stringify` в селекторе | 1 ч | низкий | механически |
| 16 | **M15**: контролы на `--border-control` + тест на 3 : 1 | 2 ч | средний (визуально меняет вид инпутов) | механически + визуальная проверка |
| 17 | **M16**: поднять `--heat-1/2` до 3 : 1 | 30 мин | низкий | механически |
| 18 | **M19**: включить 4 a11y-правила biome как `warn` и разобрать выдачу | 3–4 ч | средний (может выдать десятки предупреждений) | механически |
| 19 | **M18**: `width`/`height`/`loading="lazy"` на 9 `<img>` | 30 мин | низкий | механически |
| 20 | **M13**: `name`/`type`/`autoComplete`/`spellCheck`/`inputMode` на 43 контролах | 3–4 ч | низкий | механически |

### P2 — бэклог (≈ 2 рабочих дня)

| # | Что | Трудозатраты |
|---|---|---|
| 21 | **M24**: параметризовать порт playwright, `reuseExistingServer: !CI` | 15 мин |
| 22 | Удалить `i18next` → свой словарь (**−16 kB gzip**); закешировать `Intl.PluralRules`/`NumberFormat` в `formatPlural` (m9) | 2–3 ч |
| 23 | Ленивые `ProfileView`/`UnifiedProfileView`/`ProfileCompareView` + 10 модалок (**≈ −30…45 kB gzip**) | 3–4 ч |
| 24 | `<link rel="preload">` на latin-400/500, `theme-color`, `preconnect`, `<body class="bg-[var(--bg-canvas)]">` | 30 мин |
| 25 | Тест на `Modal` (trap + возврат фокуса) и тест паритета локалей (m10) | 2 ч |
| 26 | `touch-action: manipulation`, `-webkit-tap-highlight-color`, `overscroll-behavior` на `<html>` | 15 мин |
| 27 | Мёртвый код: `useEscapeKey.ts`, `buildMiniChartOption`, `html.light`, 38 неиспользуемых ключей | 1 ч |
| 28 | `text-wrap: balance/pretty`, nbsp, `aria-hidden` на иконках, `role=status` у скелетона, `beforeunload`, спиннер Save в настройках, `transform-origin` у поповеров, listbox в QuickSwitcher | 4–5 ч |
| 29 | Разбить `WrappedModal` (1627 строк) на 4 слайда и `TeamInsightsPanel` (419 строк) на 4 блока | 4–6 ч |

**Что можно делать механически:** № 1, 2, 5, 6, 7, 9, 11, 13, 15, 17, 19, 21, 26, 27, часть 18 и 28. **Что требует переписывания:** № 3, 4, 8, 12, 14, 16 (визуальная проверка), 22, 23, 29.

---

## 9. Приложение — как воспроизвести

Все скрипты и артефакты — вне репозитория.

**Окружение.** Dev-сервер: `cd frontend && npm run dev -- --host 127.0.0.1 --port 4173 --strictPort`. Внимание: Vite 8 блокирует второй инстанс на том же порту (`vite:command-lock`) — если порт занят другим процессом, свой сервер не поднимется, а `npm run test:e2e` молча подключится к чужому.

**Скрипты** (`/tmp/audit-r2/`):

| Файл | Что делает |
|---|---|
| `mock.mjs` | Моки Wails-биндингов (`page.route("**/wails/runtime")`) + фикстуры дашборда/инсайтов. ID методов взяты из `frontend/bindings/github.com/krl76/GitCheckCommits/app.ts`: `CheckGitAvailable 1489604760`, `GetSettings 2554697378`, `ListRepos 1802013974`, `ListBranches 3649264093`, `ListRepoGroups 2132097265`, `GetUISession 1480556887`, `GetAppVersion 1780012486`, `CheckForUpdate 2347956003`, `GetDashboard 164996217`, `GetTeamInsights 4268084851`, `GetContributorDetail 3959304637`. `ListWorkspaces/ListGitHubProfiles/ListUnifiedProfiles/ListNoiseRules/ListAliases` возвращают `[]`/пустую структуру, а не `null` (кроме сценариев, где `null` — предмет проверки). |
| `p1.mjs` | Доступные имена всех контролов, селекты FilterHeader, заголовки, лендмарки, live-регионы, таблицы, canvas, тач-таргеты, overflow |
| `p2.mjs` | Детали безымянных контролов + обход 45 tab-стопов с замером focus-ring |
| `p3.mjs` | Модалка Settings: границы, focus trap (60 × Tab), закрытие; дровер: табы, `<div onClick>`, поиск |
| `p4/p5/p6.mjs` | Границы диалогов Export/Settings, возврат фокуса (3 сценария), `aria-hidden`/`inert` фона, имена кнопок сайдбара, контекстное меню |
| `p7/p9/p10.mjs` | Сценарии отказа: `ListRepoGroups/ListGitHubProfiles/ListWorkspaces = null`, `ListRepos = []`, `GetDashboard = null`, `dashboard.contributors = null` (проверка ErrorBoundary) |
| `p11/p12.mjs` | Вьюпорты 1440×900 / 1100×760 / 760×800 / 390×844: overflow, сайдбар, тач-таргеты, обёртки таблиц |
| `p13.mjs` | Счётчики React-рендеров через `__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot` + обход дерева по `flags & PerformedWork` |
| `p14.mjs` | Локаль ru: `<html lang>`, английские строки в `aria-label` |
| `p15.mjs` | Ledger-режим (`localStorage["gcc.ledgerGrid"]="1"`): геометрия растянутой кнопки строки, `th scope`, имена кнопок меню |
| `p16.mjs` | Соотношение `role=dialog` и видимой панели |
| `an/vite.vendors.config.mjs` + `an/e-*.js` | Изолированная сборка вендоров → `/tmp/audit-r2/dist-vendors` (таблица раздела 5) |
| `an/vite.analyze.config.mjs` | Попытка `manualChunks`-анализа; rolldown не применил функцию так, как ожидалось (получился один чанк 1313 kB) — для точной декомпозиции app-code нужен `advancedChunks` или `rollup-plugin-visualizer`. **Это единственное, что не удалось измерить точно** — доля app-code в разделе 5 получена вычитанием. |

**Команды:**

```bash
cd frontend
npm run lint                 # biome lint src            → 63 warnings, 4 infos, 0 errors
npm run build                # tsc --noEmit && vite build → exit 0, 3036 modules, 471 ms
npm test                     # vitest run                → 26 files / 125 tests passed
npm run test:e2e             # playwright                → 2 passed (см. M24 про порт)

# замеры
cd /tmp/audit-r2 && node p1.mjs   # и т.д.
cd /tmp/audit-r2/an && ./node_modules/.bin/vite build --config ./vite.vendors.config.mjs
```

**Скриншоты** не делались намеренно: визуальные оси ведёт параллельный аудитор. Все утверждения этого отчёта — числовые (bounding box, computed style, счётчики рендеров, размеры чанков) либо текстовые (вывод консоли, `grep`).

**Чего измерить не удалось:**
- Точный вклад app-code в главный чанк (только вычитанием).
- Реальный поток `sync:progress` из Go: в браузерном рантайме события Wails не эмитятся, поэтому частота перерисовок сайдбара оценена по константе `SYNC_PROGRESS_FLUSH_MS = 100`, а не замером.
- Поведение в самом Wails-окне (WebKitGTK / WKWebView / WebView2): все рантайм-замеры сделаны в Chrome. Расхождения возможны в рендеринге `<select>` и в `position: relative` на `<tr>` (растянутая кнопка строки Ledger в Chrome покрывает строку корректно; в WebKit это исторически проблемное место — стоит проверить в целевом webview).

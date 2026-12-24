# Аудит реализации: a11y / производительность / архитектура фронтенда

Дата: 2026-02-19 · Объект: `frontend/src` (73 файла, 19 012 строк), Wails + React 19 + Tailwind v4 + Vite 8.
Чеклист: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), [vercel-react-best-practices](https://github.com/vercel-labs/agent-eval/tree/main/packages/playground/.agents/skills/vercel-react-best-practices), anti-slop-design (оси 5–7), anti-ui-slop.
Только аудит: исходники не изменялись.

---

## 1. Сводка

| Severity | Кол-во |
|---|---|
| **BLOCKER (P0)** | **5** |
| **MAJOR (P1)** | **28** |
| **MINOR (P2)** | **25** |
| **Всего** | **58** |

### Результаты обязательных проверок

| Команда | Результат | Числа |
|---|---|---|
| `npm run build` | ✅ exit 0 | `tsc --noEmit` чисто, 3026 модулей, сборка 393 ms |
| `npm run lint` (biome) | ✅ exit 0 | 73 файла, **57 warnings**, 4 infos, 0 errors |
| `npm test` (vitest) | ✅ exit 0 | **20 файлов / 95 тестов, все passed**, 2.41 s |
| `npm run test:e2e` | ⏭ **пропущен** | `playwright.config.ts:7-13` жёстко задаёт `http://127.0.0.1:4173` + `reuseExistingServer: true` — запуск подключился бы к чужому dev-серверу на занятом порту. См. находку m24. |

### Размер бандла (факт, `frontend/dist`)

```text
dist/index.html                      0.48 kB │ gzip:   0.33 kB
dist/assets/index-DDocgkxw.css      61.01 kB │ gzip:  10.65 kB
dist/assets/zh-Cfwu7slZ.js          16.99 kB │ gzip:   7.66 kB   ← lazy-локаль
dist/assets/es-DxCZrmvJ.js          18.58 kB │ gzip:   7.09 kB   ← lazy-локаль
dist/assets/ru-Cod2sDvA.js          25.70 kB │ gzip:   8.46 kB   ← lazy-локаль
dist/assets/index-B5jghM8f.js     1 516.35 kB │ gzip: 468.83 kB  ← ВСЁ остальное одним чанком
шрифты (18 × woff2)                  352 kB
итого dist                           1.9 MB
```

**Топ-3 тяжёлых куска:**

| # | Файл | Размер | gzip |
|---|---|---|---|
| 1 | `dist/assets/index-*.js` (весь app + ECharts + html-to-image + React + Radix + i18next + lucide) | 1 516.35 kB | 468.83 kB |
| 2 | `dist/assets/index-*.css` | 61.01 kB | 10.65 kB |
| 3 | `dist/assets/ru-*.js` | 25.70 kB | 8.46 kB |

**Декомпозиция главного чанка (измерено, а не оценено).** Собрал те же модули изолированно в `/tmp` тем же vite:

| Что | Размер | gzip | Доля main-чанка |
|---|---|---|---|
| ECharts (`core` + bar/line + grid/tooltip/dataZoom/legend + canvas) | **556.13 kB** | 186.92 kB | 37 % |
| `html-to-image` (`toPng`) | **291.86 kB** | 93.45 kB | 19 % |
| React 19 + react-dom + i18next + @radix-ui/react-dialog + 55 иконок lucide | 267.83 kB | 83.39 kB | 18 % |
| Код приложения | ≈ 400 kB | ≈ 105 kB | 26 % |

Code splitting отсутствует полностью: в `vite.config.ts` нет ни `manualChunks`, ни `codeSplitting`, ни одного `React.lazy` / `Suspense` в `src` (0 совпадений). `echarts` и `html-to-image` (символы `toPng`, `foreignObject`, `dataZoom`) присутствуют в главном чанке.

---

## 2. Как это проверялось (воспроизводимость)

```bash
cd frontend
npm run build    # → /tmp/audit-shots-2/build.log
npm run lint     # → /tmp/audit-shots-2/lint.log
npm test         # → /tmp/audit-shots-2/test.log
# замер вклада ECharts / html-to-image (без изменений в репозитории):
# /tmp/audit-shots-2/ec/{index.html,entry.js} + symlink node_modules → frontend/node_modules
npx vite build --outDir /tmp/audit-shots-2/ec/dist
```

Статический скан: `grep` по `src` на `focus-visible`, `aria-live`, `autoComplete`, `spellCheck`, `name=`, `transition-all`, `outline-none`, `useAppStore(`, `React.memo`, `lazy(`, `content-visibility`, `Intl.`, hex-литералы (622 шт.), `key={i}`, `beforeunload`. Частотность потока `sync:progress` подтверждена по Go-бэкенду: `internal/gitexec/runner.go:311-319` (строка за строкой из `git --progress`, без троттлинга) → `internal/repo/manager.go:353-356` → `app.go:108` → `frontend/src/api/client.ts:141-147`. Контраст считался по формуле WCAG 2.x для конкретных пар цветов.

---

## 3. Таблица находок

Формат: **ID · severity · file:line · правило · проблема → правка**.

### 3.1 BLOCKER — доступность ключевых сценариев

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| B1 | BLOCKER | `src/components/dashboard/ContributorCard.tsx:76-79` | WIG «`<div>` or `<span>` with click handlers (should be `<button>`)» + «Interactive elements need keyboard handlers» | Основное действие дашборда — открыть контрибьютора — висит на `<article onClick={onSelect}>`. Нет `role`, `tabIndex`, `onKeyDown`. Клавиатурой карточку открыть невозможно (меню «View details» тоже недоступно — см. M2/M5). | Сделать кликабельным реальный `<button>` (заголовок), карточку оставить контейнером: <br>`<article className="...">` <br>`<button type="button" onClick={onSelect} className="text-left min-w-0 flex-1 group">` <br>`<span className="text-sm font-semibold truncate group-hover:underline">{displayName}</span>` <br>`</button>` <br>+ `aria-label={t("viewDetailsFor").replace("{name}", displayName)}`. Если нужна кликабельность всей площади — `role="button" tabIndex={0}` + `onKeyDown={(e) => { if (e.key === "Enter" \|\| e.key === " ") onSelect(); }}`, но семантика `<button>` предпочтительнее. |
| B2 | BLOCKER | `src/components/drilldown/ContributorDrawer.tsx:84-89` | WIG «Use semantic HTML before ARIA» + «Sticky headers/footers/overlays must not cover the focused element» | Дровер — `<div class="fixed inset-0 z-40">` с `onClick` на бэкдропе. Нет `role="dialog"`, `aria-modal`, `aria-label`, ловушки фокуса, возврата фокуса, блокировки скролла. Tab уходит в контент под оверлеем; скринридер не знает, что открылся диалог; после закрытия фокус теряется на `body`. | Переиспользовать существующий `Modal` (Radix уже даёт trap / aria-modal / Escape / return focus — `src/components/modals/Modal.tsx`): <br>`<Modal open={!!activeAuthorKey} onClose={() => setActiveAuthorKey(null)} title={detail?.summary.displayName ?? t("contributorDetails")}>` <br>либо, если нужна именно боковая панель: `<div role="dialog" aria-modal="true" aria-label={...} className="fixed right-0 top-0 h-full w-full max-w-2xl ...">` + ref на панель + `useEffect`: `const prev = document.activeElement; panelRef.current?.focus(); return () => (prev as HTMLElement)?.focus?.();` + trap на Tab. |
| B3 | BLOCKER | `src/**` (0 совпадений `focus-visible:`), `src/index.css` (нет focus-правил), `src/components/modals/QuickSwitcherModal.tsx:130` | WIG «Interactive elements need visible focus: `focus-visible:ring-*` or equivalent» + «Never `outline-none` without focus replacement»; anti-slop ось 6 | В приложении, где клавиатура заявлена как first-class (`Ctrl/⌘+K`, `Ctrl/⌘+R`, `?`), **нет ни одного кастомного focus-стиля** на ~160 кнопках, 40+ инпутах, 25 селектах. Единственный `focus:*` класс во всём `src` — `AliasManagerModal.tsx:435`. При этом `QuickSwitcherModal.tsx:130` ставит `outline-none` на главный инпут командной палитры вообще без замены → фокус не виден. | Глобальное правило в `src/index.css` (Tailwind v4): <br>`@layer base {`<br>`:focus-visible {`<br>`outline: 2px solid var(--accent-bar-hover);`<br>`outline-offset: 2px;`<br>`border-radius: 4px;`<br>`}`<br>`:focus:not(:focus-visible) { outline: none; }`<br>`}` <br>и убрать `outline-none` в `QuickSwitcherModal.tsx:130` (либо поставить `focus-within:ring-2 focus-within:ring-[var(--accent-bar)]` на `div` строки 119). |
| B4 | BLOCKER | `src/App.tsx:346-350` | WIG «Async updates (toasts, validation) need `aria-live="polite"`» | Единственный канал обратной связи по ошибкам/успеху — тост `<div class="fixed bottom-4 right-4 …">{toast}</div>` без `role` / `aria-live`. Через `setToast` идут: ошибки синхронизации (`App.tsx:134`, `Sidebar.tsx:205`), ошибки экспорта (`ExportModal.tsx:111`), `settingsSaved` (`SettingsModal.tsx:127`), ошибки клонирования. Скринридер не узнаёт ни об одной ошибке. | Всегда рендерить контейнер-регион (регион должен существовать до вставки текста, иначе `aria-live` не сработает): <br>`<div role="status" aria-live="polite" aria-atomic="true" className="fixed bottom-4 right-4 z-50 pointer-events-none">{toast && <div className="pointer-events-auto px-3.5 py-2 …">{toast}</div>}</div>` <br>Ошибки — `role="alert"`: разделить `toast` на `{ kind: "error" \| "info", message }`. |
| B5 | BLOCKER | `src/App.tsx:57`, `Sidebar.tsx:163`, `OverviewCard.tsx:13`, `FilterHeader.tsx:10-29`, `ContributorGrid.tsx:15-24`, `TeamInsightsPanel.tsx:44`, `ProfileView.tsx:270-287`, `UnifiedProfileView.tsx:188`, `ExportModal.tsx:23-34`, `SettingsModal.tsx:29-40`, `AliasManagerModal.tsx:24`, `QuickSwitcherModal.tsx:30`, `NoiseFilterModal.tsx:14`, `ContributorDrawer.tsx:16` | vercel-react-best-practices: `rerender-derived-state`, `rerender-defer-reads` | 14 компонентов подписаны на **весь стор** (`const { … } = useAppStore()`) без селектора. Любое изменение любого из ~60 полей перерисовывает всё дерево. В связке с неосаженным потоком прогресса (`runner.go:311-319` → `app.go:108` → `client.ts:141-147` → `useAppStore.ts:882-890`) каждая строка `git --progress` (при клоне/фетче — десятки-сотни событий) вызывает перерисовку App + Sidebar (пересчёт всех Map/Set на `Sidebar.tsx:306-334`) + OverviewCard (пересборка ECharts-опции, `setOption(notMerge:true)`) + 30 карточек с SVG-графиками. | 1) Перевести на селекторы: `const dashboard = useAppStore((s) => s.dashboard); const setToast = useAppStore((s) => s.setToast);` — правильный образец уже есть в `AddProfileModal.tsx:17-23`. <br>2) `syncProgress` обновлять точечно и троттлить в `handleSyncProgress` (`useAppStore.ts:882`): <br>`const pending = new Map<number, SyncProgress>();`<br>`let raf = 0;`<br>`handleSyncProgress: (p) => {`<br>`pending.set(p.repoId, p);`<br>`if (raf) return;`<br>`raf = requestAnimationFrame(() => {`<br>`raf = 0;`<br>`set((s) => ({ syncProgress: { ...s.syncProgress, ...Object.fromEntries(pending) } }));`<br>`pending.clear();`<br>`});`<br>`}` <br>3) `React.memo` на `Sidebar`, `OverviewCard`, `ContributorGrid` после стабилизации пропсов. |

### 3.2 MAJOR — доступность

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| M1 | MAJOR | `FilterHeader.tsx:84,102,114`, `ContributorGrid.tsx:60-65`, `ContributorDrawer.tsx:160-165`, `NoiseFilterModal.tsx:104-110`, `Sidebar.tsx:704-717, 890-906, 999-1004, 1052-1065`, `ProfileView.tsx:1634-1640`, `UnifiedProfileView.tsx:805`, `AddRemoteModal.tsx:278-284, 352-366, 436-441, 446-455`, `SettingsModal.tsx:341-346` | WIG «Form controls need `<label>` or `aria-label`» | 17 контролов без доступного имени. Три `<select>` в шапке дашборда (ветка / период / метрика) объявляются скринридером просто «combobox». Поля поиска имеют только `placeholder` — он не является accessible name. | Минимальная правка — `aria-label={t("…")}` на каждый контрол, иконку `<Search />` рядом — `aria-hidden="true"`. Пример: `FilterHeader.tsx:84` → `<select aria-label={t("branchLabel")} …>`; `ContributorGrid.tsx:60` → `<input type="search" aria-label={t("filterContributorsLabel")} …>`. |
| M2 | MAJOR | `Sidebar.tsx:434-440, 441-448, 450-457, 458-464, 538-546, 567-569, 601-615, 915-945, 1213-1238`, `FilterHeader.tsx:163-169`, `ContributorCard.tsx:107-116`, `NoiseFilterModal.tsx:133-138` | WIG «Icon-only buttons need `aria-label`» | ~25 иконко-кнопок имеют только `title` (не всплывает при фокусе с клавиатуры, не читается в части SR), а часть — вообще ничего: `Sidebar.tsx:567` (свернуть сайдбар), `538/541/544` (свёрнутая рейка), `601-615` («×» удалить workspace), `NoiseFilterModal.tsx:133-138` (корзина). Правильный образец есть рядом — `Sidebar.tsx:630-631` (`title` + `aria-label`). | Добавить `aria-label={t("…")}` + `aria-hidden="true"` на иконку во всех перечисленных местах. В `Sidebar.tsx:601-615` заменить текстовый `×` на `<X aria-hidden="true" />` + `aria-label={t("deleteWorkspace")}`. |
| M3 | MAJOR | `AddRemoteModal.tsx:340+352`, `435+436`, `445+446`, `SettingsModal.tsx:340-341` | WIG «Labels clickable (`htmlFor` or wrapping control)» | `<label>` без `htmlFor` и `<input>` без `id` — клик по подписи не фокусирует поле, accessible name пустой. Правильные образцы рядом: `SettingsModal.tsx:154-168`, `AddProfileModal.tsx:158-172`. | `<label htmlFor="add-remote-url">` + `<input id="add-remote-url" …>` (аналогично name/pat/gitBin). |
| M4 | MAJOR | `src/components/common/DateRangePicker.tsx:246-263` | WIG «Use semantic HTML before ARIA» + валидность HTML | `<span role="button" tabIndex={0}>` вложен **внутри** `<button>` (строки 234-265). Вложенный интерактив в `<button>` — невалидный HTML; в части браузеров/SR клик и фокус ведут себя непредсказуемо, получается двойной tab-stop. | Разделить на два сиблинга внутри `<div className="relative inline-flex items-center">`: <br>`<button type="button" aria-haspopup="dialog" …>…дата…</button>` <br>`{hasValue && <button type="button" aria-label={t("clearLabel")} onClick={handleClear}><X aria-hidden="true" /></button>}` <br>Обёртку-триггер сделать `<div className="inline-flex rounded-md border …">` без `role`. |
| M5 | MAJOR | `Sidebar.tsx:349-352, 353-394, 764-850, 964-990, 1267-1334` | WIG «Drag/swipe/pinch/path gestures need tap/click and keyboard alternatives unless essential» | Перетаскивание — единственный способ изменить порядок репозиториев и перенести их между группами (`draggable`, `onDragStart/onDrop`). Контекстное меню открывается только `onContextMenu` (правая кнопка), а `role="menu"` (`Sidebar.tsx:1267`) не получает фокус, не поддерживает стрелки и не возвращает фокус. Пользователь без мыши не может ни переупорядочить, ни перенести, ни открыть меню. | 1) В контекстное меню добавить пункты «Переместить в группу →», «Выше/Ниже», а само меню открывать кнопкой с `aria-haspopup="menu"` (образец: `ProfileView.tsx:1706-1718`). <br>2) При открытии: `menuRef.current?.querySelector('[role="menuitem"]')?.focus()`, обработка `ArrowUp/ArrowDown/Home/End`, при закрытии — возврат фокуса на триггер. <br>3) Альтернатива drag-n-drop: `@dnd-kit` с `KeyboardSensor` либо `Alt+ArrowUp/ArrowDown` на строке репозитория. |
| M6 | MAJOR | `ProfileView.tsx:1388-1415`, `UnifiedProfileView.tsx:659-673`, `TeamInsightsPanel.tsx:202-214` | WIG «Interactive elements need keyboard handlers»; anti-slop ось 7 «Minimum 44×44px touch targets» | Хитмап активности: 365 `<button>` размером **10×10 px** (`w-2.5 h-2.5`, `ProfileView.tsx:1409`) / 11×11 px (`UnifiedProfileView.tsx:664`). Это 365 tab-стопов подряд — дойти клавиатурой до графика практически невозможно, цель в 4 раза меньше минимальной. В `TeamInsightsPanel.tsx:202-214` ячейки — `<div>` с `onMouseEnter/onMouseMove` и `aria-label` на элементе **без `role`** (`aria-label` на generic-div игнорируется AT). `aria-label` в `ProfileView.tsx:1391` — захардкоженный английский (`"{date}: {n} contributions"`). | 1) Ровинг-табиндекс: контейнер `role="grid"` + `tabIndex={0}`, стрелки переводят фокус между ячейками, у ячеек `tabIndex={-1}` и `role="gridcell"`, `aria-selected`. <br>2) Либо, если интерактив не нужен: ячейки `aria-hidden="true"` + рядом табличный/списочный эквивалент («Топ-10 дней»). <br>3) `TeamInsightsPanel`: `<div>` → `<button type="button" aria-label=…>` либо `role="gridcell"`, тултип показывать и по `focus`. |
| M7 | MAJOR | `frontend/index.html:2` + отсутствие кода, меняющего `document.documentElement.lang` | WIG Locale & i18n | `<html lang="en">` статично. При переключении на ru/es/zh скринридер продолжает читать русский/китайский с английской фонетикой, браузерный перевод предлагает не тот язык. | В `applyThemeToDocument` (`src/utils/themes.ts:214`) или в `useT` (`src/i18n/index.ts:89`): `document.documentElement.lang = code;` Лучше — в `useEffect` внутри `useLanguageReady`. |
| M8 | MAJOR | `src/components/modals/Modal.tsx:14` + 7 вызовов без `title`: `ExportModal.tsx:119`, `SupportModal.tsx:41`, `NoiseFilterModal.tsx:64`, `SettingsModal.tsx:135`, `AddRemoteModal.tsx:240`, `WrappedModal.tsx:759`, `AliasManagerModal.tsx:218` | WIG (accessible name диалога); i18n | `title = "Dialog"` — значение по умолчанию. Все 7 модалок объявляются как «Dialog» на любом языке, хотя внутри есть собственный `<h2>` с правильным заголовком. Плюс дубль: `aria-label` на `Dialog.Content` (строка 22) перекрывает `Dialog.Title` (строка 26). | Сделать `title` обязательным пропом (`title: string` без дефолта) и передать `t("…Title")` во всех 7 местах. Убрать `aria-label` с `Dialog.Content` — Radix сам свяжет `Dialog.Title`. |
| M9 | MAJOR | `src/App.tsx:208-219`, `src/components/sidebar/Sidebar.tsx:564` | WIG «include skip link for main content»; семантика лендмарков | Нет skip-link (0 совпадений `skip` в `src`), `<aside>` без `aria-label`, нет `<nav>`. В сайдбаре 50 кнопок — до основного контента нужно пройти 50+ tab-стопов. | Первый элемент `App`: <br>`<a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[100] focus:rounded focus:bg-[var(--accent-bar)] focus:px-3 focus:py-1.5 focus:text-white">{t("skipToContent")}</a>` <br>+ `<main id="main-content" tabIndex={-1} …>` и `<aside aria-label={t("repositoriesSidebar")}>`. |
| M10 | MAJOR | `Sidebar.tsx:458-464` (удалить репозиторий), `938-945` (группу), `1213-1238` (профиль), `1133-1141` (unified), `601-615` (workspace), `ProfileView.tsx:1151-1157` | WIG «Destructive actions need confirmation modal or undo window—never immediate» | Удаление репозитория (вместе с локальным кэшем) и профиля происходит по одному клику, без подтверждения и без undo. Кнопки скрыты до ховера (`opacity-0 group-hover:opacity-100`), промахнуться легко. | `ConfirmDialog` на базе существующего `Modal`, либо undo-окно: <br>`const handleRemoveRepo = async (id) => {`<br>`const snapshot = repos.find((r) => r.id === id);`<br>`await api.removeRepo(id);`<br>`await refreshRepos();`<br>`setToast({ kind: "undo", message: t("repoRemoved").replace("{name}", snapshot.name), onUndo: () => api.restoreRepo(snapshot) });`<br>`};` <br>Минимум — подтверждение для репозитория и группы. |
| M21 | MAJOR | `common/AuthorAvatar.tsx:34-41, 76-84`, `ProfileView.tsx:1009-1014`, `Sidebar.tsx:1115-1119, 1186-1190`, `UnifiedProfileView.tsx:515-519`, `WrappedModal.tsx:709, 954` | WIG «`<img>` needs explicit `width` and `height` (prevents CLS)», «Below-fold images: `loading="lazy"`», «Images need `alt` (or `alt=""` if decorative)» | Ни у одного `<img>` в проекте нет `width` / `height` (размер задан только классами) и ни у одного — `loading="lazy"` (0 совпадений). Аватары грузятся с `avatars.githubusercontent.com`: при 30 карточках это 30 сетевых запросов без lazy. `alt={displayName}` дублирует имя, которое стоит рядом текстом («Octocat Octocat, 42 commits»). | `<img width={36} height={36} loading="lazy" decoding="async" alt="" … />` для аватаров рядом с именем; `alt={displayName}` оставить только там, где имени рядом нет (шапка `ProfileView`). Плюс `<link rel="preconnect" href="https://avatars.githubusercontent.com">`. Фолбэк на инициалы при ошибке уже есть (`onError` → `setIdx` / `setFailed`) — это ок. |
| M22 | MAJOR | `utils/chartOptions.ts:49, 66, 151`, `ProfileView.tsx:543, 561, 573, 701, 779, 1391`, `UnifiedProfileView.tsx:662`, `Sidebar.tsx:866`, `AddRemoteModal.tsx:373`, `ExportModal.tsx:53, 55, 63, 68-74, 218, 267`, `AliasManagerModal.tsx:400, 433`, `AddProfileModal.tsx:94`, `exportPng.ts:10, 46`, `WrappedModal.tsx:142` | WIG Locale & i18n | Захардкоженный английский в UI для 4-локального продукта: подписи осей и тултипов ECharts (`"Commits:"`, `name: "Contributions"`), `aria-label` типа «Expand / Collapse {name}», «Filter by …», «{date}: {n} contributions», «Selected from … — saved token will be reused if private.», весь markdown-отчёт экспорта (`Period:`, `Branch:`, `All time`, `default branch`), сообщения об ошибках. | Вынести в `locales/*.ts` (паритет ключей в 4 файлах — см. M26). Для графиков передавать локализованные подписи в билдеры: `buildOverviewOption(buckets, metric, start, end, isDark, labels)`. `aria-label` собирать через `t("…").replace("{name}", …)` по образцу `Sidebar.tsx:873`. |
| M27 | MAJOR | `ProfileView.tsx:1103`, `AddProfileModal.tsx:134` | WCAG AA 1.4.3 (через WIG «Interactive states increase contrast») | Кнопка «Sign in with GitLab»: белый текст `text-xs` на `bg-[#fc6d26]` → контраст **2.86 : 1** (нужно ≥ 4.5). Проверено расчётом (для сравнения `#238636` и `#1f6feb` дают 4.63). | Затемнить фон до `#c93c1a` или использовать `text-[#1f2328]` на оранжевом (8.1 : 1). Ввести токены `--accent-gitlab` / `--accent-gitlab-fg` в `index.css` и `themes.ts`. |

### 3.3 MAJOR — формы и валидация

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| M19 | MAJOR | все `<input>` / `<select>` (43 шт.): 0 атрибутов `name`, 0 `autoComplete`, 0 `spellCheck`, 0 `inputMode` | WIG «Inputs need `autocomplete` and meaningful `name`», «Use correct `type` / `inputmode`», «Disable spellcheck on emails, codes, usernames», «`autocomplete="off"` on non-auth fields» | Ни одного `name`, ни одного `autoComplete`, ни одного `spellCheck`. `AliasManagerModal.tsx:434` — email-поле с `type="text"`; `AddRemoteModal.tsx:352` — URL-поле с `type="text"`; поля токенов (`Sidebar.tsx:495`, `ProfileView.tsx:1167`, `AddRemoteModal.tsx:446`, `AddProfileModal.tsx:186`) — `type="password"` без `autoComplete="new-password"` (менеджер паролей может подставлять); поиск и glob-паттерны (`NoiseFilterModal.tsx:104`) — со спеллчекером. | `<input type="email" name="alias-email" inputMode="email" autoComplete="off" spellCheck={false} aria-label={t("emailLabel")} />`<br>`<input type="url" name="repo-url" inputMode="url" autoComplete="off" spellCheck={false} … />`<br>`<input type="password" name="pat" autoComplete="new-password" spellCheck={false} … />`<br>`<input type="search" name="repo-filter" autoComplete="off" spellCheck={false} … />`<br>`<input type="text" name="git-binary" autoComplete="off" spellCheck={false} … />  {/* SettingsModal:341 */}` |
| M20 | MAJOR | `AddRemoteModal.tsx:492`, `ExportModal.tsx:287-291`, `ContributorDrawer.tsx:171-175`, `ProfileView.tsx:1200-1215` | WIG «Errors inline next to fields; focus first error on submit» + `aria-live` | Инлайн-ошибки рендерятся, но: нет `role="alert"` / `aria-live`, нет связи с полем через `aria-describedby`, `aria-invalid` не выставляется, фокус на первое ошибочное поле не переводится. Пользователь скринридера после submit не знает, что что-то не так. | `<input aria-invalid={Boolean(error)} aria-describedby={error ? "add-remote-error" : undefined} … />`<br>`{error && <p id="add-remote-error" role="alert" className="text-[#f85149] break-words">{error}</p>}` <br>+ `useEffect` при появлении ошибки: `firstInvalidRef.current?.focus()`. |
| M28 | MAJOR | `ContributorGrid.tsx:83-99`, `ContributorCard.tsx:75` | vercel-react-best-practices: `rerender-memo`, `rendering-content-visibility`; WIG «Large lists (>50 items): virtualize / `content-visibility: auto`» | Пагинация по 30 (`ContributorGrid.tsx:9`) — разумная мера против 1000+ узлов, но: (1) `ContributorCard` не мемоизирован, а колбэки создаются инлайн в цикле (`onSelect={() => setActiveAuthorKey(c.key)}`, строка 95) — любая перерисовка `ContributorGrid` перерисовывает все 30 карточек; (2) каждая карточка содержит `ContributorMiniChart` — SVG с N `<rect>` (до ~100) → до 3000 DOM-узлов на первую страницу; (3) ни `content-visibility`, ни виртуализации (0 совпадений). | `export const ContributorCard = memo(function ContributorCard({ … }: Props) { … });`<br>`// в ContributorGrid:`<br>`const handleSelect = useCallback((key: string) => setActiveAuthorKey(key), [setActiveAuthorKey]);`<br>`// на карточке:`<br>`className="… [content-visibility:auto] [contain-intrinsic-size:auto_180px]"` <br>Пропсы `contributor`, `buckets`, `metric`, `isDark` уже стабильны по ссылке — `memo` заработает сразу после стабилизации колбэков. |
| M18 | MAJOR | `modals/WrappedModal.tsx:154-189` | vercel-react-best-practices: `rerender-use-ref-transient-values`; anti-slop ось 5 | `useCountUp` вызывает `setValue` на **каждом** RAF-кадре (60 fps × 650 ms ≈ 39 ререндеров) внутри компонента на 1643 строки, где все 4 слайда описаны инлайн-JSX. Каждый кадр пересобирает дерево слайда. | Писать значение напрямую в DOM-узел через ref: <br>`const ref = useRef<HTMLSpanElement>(null);`<br>`useEffect(() => { /* rAF-цикл */ el.textContent = String(Math.round(target * eased)); }, [target]);` <br>и вынести слайды в отдельные компоненты (`SlideIntro`, `SlideHeatmap`, …), чтобы 39 ререндеров не касались 1600 строк. |

### 3.4 MAJOR — производительность

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| M11 | MAJOR | `vite.config.ts:6-10`, `src/App.tsx:16-28`, `src/components/modals/WrappedModal.tsx:2` | vercel-react-best-practices: `bundle-dynamic-imports`, `bundle-conditional` | Один чанк 1516 kB / 469 kB gzip. Внутри — **556 kB ECharts** (нужен на 3 экранах), **292 kB html-to-image** (нужен только по клику «Export PNG»), 268 kB React + Radix + i18n + lucide. 0 `React.lazy`, 0 `Suspense`. | 1) `html-to-image` — только динамическим импортом внутри обработчика: <br>`export async function captureElementToPng(el: HTMLElement, isDark: boolean) {`<br>`const { toPng } = await import("html-to-image");`<br>`…`<br>`}` <br>2) Тяжёлые модалки: `const WrappedModal = lazy(() => import("./modals/WrappedModal"));` + `<Suspense fallback={null}>`. <br>3) `ProfileView` / `UnifiedProfileView` / `ProfileCompareView` (ECharts) — тоже `lazy`. <br>Ожидаемый эффект: −292 kB и −556 kB из критического пути → main ≈ 670 kB / ≈ 210 kB gzip. |
| M12 | MAJOR | `utils/exportPng.ts:1`, `ProfileView.tsx:3, 958-974`, `WrappedModal.tsx:2, 597-616` | Дублирование + `bundle-dynamic-imports` | `html-to-image` импортирован статически в 3 файлах, и рядом живут **3 разные реализации экспорта**: (1) `exportPng.ts` с фолбэком на `pixelRatio: 1` под лимиты WebKit-канваса; (2) `ProfileView.tsx:958-974` — прямой `toPng(…, { pixelRatio: 2 })` без фолбэка; (3) `WrappedModal.tsx:597-616` — жёстко `width:1200, height:675` и **захардкоженный** `backgroundColor: "#0b1020"` (в светлой теме экспорт получает тёмный фон). | Оставить один модуль `utils/exportPng.ts` с опциями `{ pixelRatio, backgroundColor, width, height }`, добавить туда `captureSlideToPng` и вызывать только его. `backgroundColor` брать из текущей темы (`resolveTheme`), а не из литерала. |
| M13 | MAJOR | `dashboard/OverviewCard.tsx:53-79` → `charts/EChartBox.tsx:62-64` | `rerender-memo` | `busFactorOption` — новый объект на каждый рендер `OverviewCard`. `EChartBox` в `useEffect` вызывает `setOption(option, { notMerge: true })` — то есть **полную пересборку графика** на каждый ререндер (а он ререндерится на любое изменение стора, см. B5). `notMerge: true` вдобавок убивает анимацию перехода. | `const busFactorOption = useMemo<EChartsOption>(() => ({ … }), [dashboard.busFactorSeries, isDark, t]);` <br>и в `EChartBox`: `setOption(option, { notMerge: false, lazyUpdate: true })`. |
| M14 | MAJOR | `dashboard/TeamInsightsPanel.tsx:45, 57-83, 199-218, 260-262` | `js-cache-function-results`, `rerender-use-ref-transient-values`, `rerender-dependencies` | `const queryKey = JSON.stringify(buildQuery());` выполняется **на каждом рендере** (а компонент подписан на весь стор, B5). `setHoveredCell` вызывается в `onMouseMove` (`206-211`) — состояние обновляется на каждое движение мыши, перерисовывая панель со 168 ячейками и двумя таблицами. `Object.entries(...).sort()` (`260-262`) — сортировка в рендере. | `// 1) селектор вместо всего стора`<br>`const repoIds = useAppStore((s) => s.selectedRepoIds);`<br>`// 2) тултип — через ref, без setState на mousemove`<br>`const tipRef = useRef<HTMLDivElement>(null);`<br>`const onMove = (e: React.MouseEvent) => {`<br>`const el = tipRef.current;`<br>`if (el) el.style.transform = "translate(" + (e.clientX + 12) + "px, " + (e.clientY - 10) + "px)";`<br>`};`<br>`// 3) сортировка — в useMemo`<br>`const typeCounts = useMemo(`<br>`() => Object.entries(hygiene.typeCounts).sort((a, b) => b[1] - a[1]).slice(0, 8),`<br>`[hygiene.typeCounts],`<br>`);` |
| M16 | MAJOR | `utils/format.ts:4-34`, `utils/chartOptions.ts:57, 139`, `i18n/index.ts:99-100` | `js-cache-function-results` | `formatCount` создаёт `new Intl.NumberFormat(intlLocale())` на каждый вызов; `formatShortDate` / `formatAxisMonth` — `new Intl.DateTimeFormat` на каждый вызов. В `chartOptions.ts:57` `buckets.map((b) => formatAxisMonth(b.timestamp))` — это N конструкторов форматтера на один рендер графика (при 200 бакетах — 200 штук), и так на каждое обновление опции. `Intl.*Format` — одна из самых дорогих операций в JS. | `const numCache = new Map<string, Intl.NumberFormat>();`<br>`function numFmt(locale: string) {`<br>`let f = numCache.get(locale);`<br>`if (!f) { f = new Intl.NumberFormat(locale); numCache.set(locale, f); }`<br>`return f;`<br>`}`<br>`export function formatCount(n: number) { return numFmt(intlLocale()).format(Math.trunc(n)); }` <br>Аналогично для `DateTimeFormat` (ключ = `locale + JSON.stringify(options)`) и `PluralRules` (`i18n/index.ts:99`). |
| M17 | MAJOR | `profiles/ProfileView.tsx:102-106, 522-527, 962` | WIG «No layout reads in render (`getBoundingClientRect`, `offsetHeight`, …)» | `getCssVar` вызывает `window.getComputedStyle(document.documentElement)` — **6 раз внутри `useMemo` во время рендера** (`522-527`). `getComputedStyle` форсирует пересчёт стилей; при смене темы/данных это происходит на каждый пересчёт опции. | Цвета уже есть в `resolveTheme` (`utils/themes.ts`): <br>`const { colors } = resolveTheme(settings.theme, settings.customTheme);`<br>`// colors.bgSurface, colors.textPrimary, colors.borderDefault, colors.accentBar …` <br>`getCssVar` оставить только для экспорта PNG (там он вызывается в обработчике, не в рендере). |
| M15 | MAJOR | `dashboard/TeamInsightsPanel.tsx:163-244, 314-340, 352-388` | `rendering-hoist-jsx`, `rerender-memo` | Панель инсайтов — 414 строк с двумя таблицами и хитмапом; не мемоизирована и не разбита на компоненты, при этом рендерится в общем дереве (`App.tsx:320`) и перерисовывается на каждое событие стора. | Разбить на `Heatmap`, `ChurnKpi`, `HotspotsTable`, `OwnershipTable` с `memo`; вычисление `maxHeat` уже в `useMemo` — оставить в родителе. |
| M23 | MAJOR | 622 hex-литерала в `src` (топ: `#1f6feb` ×111, `#58a6ff` ×105, `#f85149` ×57, `#238636` ×46, `#fc6d26` ×31, `#3fb950` ×31`); `utils/chartOptions.ts:12-21`, `ProfileCompareView.tsx:64-75`, `TeamInsightsPanel.tsx:29-32`, `ProfileView.tsx:233-242`, `UnifiedProfileView.tsx:130-141`, `WrappedModal.tsx:117-125` | anti-slop «Cure 2: Curated semantic tokens»; WIG Dark Mode & Theming | 6 тем + пользовательская тема, но 622 цвета захардкожены мимо токенов. Показательна палитра хитмапа `#0e4429 / #006d32 / #26a641 / #39d353` — продублирована в 3 файлах и рассчитана на тёмный фон: в светлой теме 4-й уровень `#39d353` на белом даёт контраст **1.98 : 1** (проверено расчётом) — ячейки «максимум» визуально пропадают. `chartTheme()` знает только dark/light и игнорирует nord / dracula / tokyo-night / solarized / custom — графики в этих темах остаются github-цветов. | Токены в `index.css` + `themes.ts`: `--accent-link` (=#58a6ff), `--accent-primary`, `--accent-gitlab`, `--heat-0…4` (по 5 значений на тему). `chartTheme` должен принимать результат `resolveTheme()`, а не булев `isDark`: <br>`function chartTheme(theme: { colors: CustomThemeColors; colorScheme: "dark" \| "light" }) { … }` <br>Хитмап-цвета — только через `var(--heat-N)`. |
| M24 | MAJOR | `WrappedModal.tsx:793`, `ProfileView.tsx:750`; `index.css:120, 124, 168, 173, 178, 182, 203` | WIG «Never `transition: all`»; anti-slop ось 5 «UI transitions snappy and under 200ms», «High-frequency actions have 0ms» | `transition-all` в 2 местах (точки слайдов и пилюли языков — оба меняют только цвет/ширину). Длительности на частых действиях: переключение слайда Wrapped — 320 ms (`index.css:120,124`), pop-in 420 ms (`:168`), полосы 520 / 480 ms (`:173,178`), счётчик 650 ms (`WrappedModal.tsx:158`). Переключение слайда стрелками/точками — частое действие, 320 ms ощущается вязко (порог из anti-slop — 200 ms). | `transition-all` → `transition-[width,background-color] duration-150 ease-out`. Тайминги: `--wrapped-slide: 180ms`, `--wrapped-pop: 220ms`; для переключения слайдов — 0 ms. Easing `cubic-bezier(0.22,1,0.36,1)` оставить — он правильный. |

### 3.5 MAJOR — архитектура, консистентность, тесты

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| M25 | MAJOR | `profiles/ProfileView.tsx:44-51, 230-243, 245-265, 119-228` vs `profiles/UnifiedProfileView.tsx:44-51, 128-141, 33-42, 143-161, 53-127` vs `TeamInsightsPanel.tsx:26-33` | DRY; anti-slop ось 3 | ~150 строк логики скопированы: `formatDayUTC`, `parseDayUTC`, `heatmapCellColor` (2 копии + третья под именем `heatCellBg`), `computeLanguageStats`, `LANG_COLORS` (2 копии с разными палитрами). `computeContributionStats` (ProfileView:119-228) и `computeContributionGrid` (Unified:53-127) — одна и та же функция с разной сигнатурой. | Вынести в `src/utils/activity.ts`: `parseDayUTC`, `formatDayUTC`, `buildWeeksGrid(byDay)`, `computeStreaks(byDay)`, `heatmapLevelColor(level)`, `computeLanguageStats(repos)`, `LANG_COLORS`. Оба экрана импортируют оттуда. |
| M26 | MAJOR | `i18n/index.test.ts:4-128`; `e2e/smoke.e2e.ts`; `playwright.config.ts:7-13` | Тестовое покрытие | (1) `ALL_KEYS` в i18n-тесте — рукописный список ~120 ключей из 457; паритет локалей (сейчас 457 / 457 / 457 / 457, проверено скриптом) тестом не защищён — пропущенный ключ в ru пройдёт CI. (2) Нет ни одного теста на `Modal` (ловушка фокуса, возврат фокуса, Escape, `aria-modal`), `WrappedModal`, `SettingsModal`, `NoiseFilterModal`, `UnifiedProfileView`, `TeamInsightsPanel`, `ContributorCard`, `ContributorDrawer`, `EChartBox`. (3) В тестах есть запросы по роли/имени (27 шт., `getByRole("button", { name })`), но нет ни одной проверки a11y-поведения (фокус, `aria-*`) и нет `axe`. (4) `playwright.config.ts:7-13` жёстко `4173` + `reuseExistingServer: true` → параллельный запуск с другим процессом ломает e2e. | 1) Тест паритета вместо списка: <br>`const en = Object.keys((await import("./locales/en")).default).sort();`<br>`for (const l of ["ru", "es", "zh"] as const) {`<br>`const mod = await import("./locales/" + l);`<br>`expect(Object.keys(mod.default).sort()).toEqual(en);`<br>`}` <br>2) `src/components/modals/Modal.test.tsx`: после открытия `document.activeElement` внутри диалога; Tab по кругу; Escape → `onClose`; после закрытия фокус на триггере. <br>3) `@axe-core/playwright` + прогон 4 экранов в `e2e/`. <br>4) `playwright.config.ts`: `const PORT = process.env.PW_PORT ?? "4173"`, `reuseExistingServer: !process.env.CI`. |

### 3.6 MINOR

| ID | Severity | file:line | Правило | Проблема | Как чинить |
|---|---|---|---|---|---|
| m1 | MINOR | `i18n/locales/*.ts` (20 ключей в каждой локали), `common/UpdateProgressBar.tsx:34` | WIG «`…` not `...`», «Loading states end with `…`» | 20 строк вида `"Loading..."`, `"Exporting..."`, `"Filter repos..."` и литерал `"..."` в `UpdateProgressBar.tsx:34`. Ключи: en.ts:25, 55, 61, 79, 80, 81, 82, 125, 206, 213, 214, 218, 345, 350, 366, 381, 422, 480, 484, 488. | Заменить на U+2026 `…` в 4 локалях + `UpdateProgressBar.tsx:34`. Тест: `expect(JSON.stringify(locale)).not.toMatch(/\.\.\./)`. |
| m2 | MINOR | `ContributorGrid.tsx:48-49`, `ContributorCard.tsx:95-96`, `ContributorDrawer.tsx:108-109, 209-210`, `TeamInsightsPanel.tsx:329-335, 371-373`, `ProfileView.tsx:1345, 1356` | WIG «`font-variant-numeric: tabular-nums` for number columns» | `tabular-nums` есть только в 9 местах (`UnifiedProfileView:601,611,746,784`, `DateRangePicker:357`, `ProfileView:807`, `WrappedModal:1003,1026,1044`). Числовые колонки таблиц и счётчики в карточках «прыгают» при обновлении. | Добавить `tabular-nums` (или утилиту `.num` в `index.css`) в перечисленные места; для `td` в таблицах — глобально. |
| m3 | MINOR | `FilterHeader.tsx:47`, `ProfileView.tsx:1023`, `UnifiedProfileView.tsx:527`, все `<h2>` секций | WIG «Use `text-wrap: balance` or `text-pretty` on headings» | 0 совпадений `text-balance` / `text-pretty` / `text-wrap` в проекте. | `<h1 className="… text-balance">`, `<h2 className="… text-pretty">`. |
| m4 | MINOR | `ShortcutsModal.tsx:6-8`, `App.tsx:186` | WIG «Non-breaking spaces: `10&nbsp;MB`, `⌘&nbsp;K`» | `"Ctrl/⌘ + K"` и `" … MB"` — обычные пробелы, при переносе «⌘» и «K» разрываются. | Использовать `\u00A0`: `"Ctrl/⌘\u00A0+\u00A0K"`, `"\u00A0MB"`. |
| m5 | MINOR | `ProfileView.tsx:64-75` (`formatCompactRange`) | WIG «Dates/times: use `Intl.DateTimeFormat` not hardcoded formats» | Ручная сборка «день.месяц.год» (`f[2] + "." + f[1] + "." + f[0]`) → «05.03.2024» для всех локалей, включая en-US и zh. | `Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })`, для диапазона — `formatRange`. |
| m6 | MINOR | `ProfileView.tsx:1558-1605, 1305-1317`, `ContributorDrawer.tsx:143-153`, `UnifiedProfileView.tsx:628-647`, `Sidebar.tsx:678-698` | WIG «Use semantic HTML before ARIA» | Фильтр-пилюли, кнопки годов, табы дровера и чипы быстрого фильтра не сообщают состояние: `aria-pressed` есть только в 4 местах (`WrappedModal:822`, `DateRangePicker:352`, `ProfileView:702, 747`). Активный элемент визуально выделен, для AT — неотличим. | `aria-pressed={active}` для пилюль / годов / чипов; для табов — `role="tablist"` + `role="tab"` + `aria-selected` + `aria-controls` + `tabpanel` (образец: `AddProfileModal.tsx:92-123`, но там нет `aria-controls` / `tabpanel` — доделать). |
| m7 | MINOR | все `lucide-react`-иконки (~200 использований), 4 `aria-hidden` на весь `src` | WIG «Decorative icons need `aria-hidden="true"`» | Проверено в `node_modules/lucide-react/dist/esm/Icon.mjs` (v1.96.0): `aria-hidden` не проставляется вообще, `hasA11yProp` только переключает режим «иконка с именем». Все декоративные иконки — `<svg>` без `aria-hidden`; часть SR объявляет их как «graphic». | Централизовать: `src/components/common/Icon.tsx` — `export const Icon = (p) => <LucideIcon aria-hidden="true" {...p} />`, либо расставить `aria-hidden="true"` там, где иконка рядом с текстом. |
| m8 | MINOR | `ContributorCard.tsx:120`, `ProfileView.tsx:1723`, `Sidebar.tsx:1272`, `DateRangePicker.tsx:271` | WIG «Set correct `transform-origin`»; anti-slop «Popovers MUST scale from their trigger point» | Все поповеры/меню появляются без анимации и без `transform-origin` — просто возникают в DOM. `ContributorCard.tsx:120` — `absolute right-0 top-7` без `origin-top-right`. | `origin-top-right` + короткий вход (`@keyframes { from { opacity: 0; transform: scale(.96) } }`, 120 ms ease-out). |
| m9 | MINOR | `TeamInsightsPanel.tsx:205` | WIG «Use semantic HTML before ARIA» | `aria-label` на `<div>` без `role` — игнорируется. | См. M6 (`role="gridcell"` / `<button>`). |
| m10 | MINOR | `WrappedModal.tsx:787-798` | WIG (размер цели) | Точки слайдов `h-2 w-2` (8 px) — цель меньше минимальной; нет `aria-current`. | `h-2 w-6` (или псевдоэлемент для области клика) + `aria-current={slideIndex === idx ? "true" : undefined}`. |
| m11 | MINOR | `QuickSwitcherModal.tsx:137-174` | WIG «Use semantic HTML before ARIA» | Список результатов — набор `<button>`, активный элемент подсвечен только классом (`data-active`); `role="listbox"` / `aria-activedescendant` отсутствуют → SR не объявляет выбранный стрелками пункт. | `<div role="listbox" id="qs-list">` + `<button role="option" aria-selected={active}>` + на инпуте `aria-controls="qs-list" aria-activedescendant={active ? id активного пункта : undefined}`. |
| m12 | MINOR | `WrappedModal.tsx:147-152` vs `utils/motion.ts:1-4` | DRY | `prefersReducedMotion` продублирован байт-в-байт. | `import { prefersReducedMotion } from "../../utils/motion";` |
| m13 | MINOR | `Modal.tsx:18-28`, `ContributorDrawer.tsx:85-89` | WIG «`overscroll-behavior: contain` in modals/drawers/sheets» | 0 совпадений `overscroll`. Radix блокирует скролл `body`, но scroll-chaining внутри прокручиваемых модалок (`SettingsModal.tsx:138`, `NoiseFilterModal.tsx:84`) не ограничен. | `overscroll-contain` на прокручиваемых контейнерах модалок и панели дровера. |
| m14 | MINOR | `index.css` (глобально) | WIG «`touch-action: manipulation`», «`-webkit-tap-highlight-color` set intentionally» | 0 совпадений. | В `@layer base`: `button, a, [role="button"], input, select { touch-action: manipulation; }` и `html { -webkit-tap-highlight-color: transparent; }`. |
| m15 | MINOR | `frontend/index.html:8, 3-7` | WIG «`<meta name="theme-color">` matches page background» + «`<link rel="preconnect">`» | `<body class="bg-[#0d1117] text-[#e6edf3]">` — жёстко тёмный фон: при светлой теме в момент загрузки видна тёмная вспышка. Нет `theme-color`, нет `preconnect` к `avatars.githubusercontent.com`. | `<body class="bg-[var(--bg-canvas)] text-[var(--text-primary)]">` + `<meta name="theme-color" content="#0d1117" media="(prefers-color-scheme: dark)">` + `<link rel="preconnect" href="https://avatars.githubusercontent.com" crossorigin>`. |
| m16 | MINOR | `src/index.css:20-35` | Мёртвый код | Блок `html.light { --bg-canvas: … }` фактически перекрыт инлайн-стилями из `applyThemeToDocument` (`themes.ts:221-237`), который ставит те же переменные в `root.style`. Работает только до первого `applyTheme`. | Удалить блок `html.light` (оставить `:root` как fallback для тестов) либо отказаться от инлайн-стилей в пользу классов-тем. |
| m17 | MINOR | `modals/useEscapeKey.ts` (использован 1 раз), `Sidebar.tsx:111-113`, `ContributorCard.tsx:50-54`, `ProfileView.tsx:349-364`, `DateRangePicker.tsx:116-120` | DRY | Хук `useEscapeKey` написан корректно, но применён только в `ContributorDrawer`. Четыре компонента реализуют Escape заново и по-разному (`document` vs `window`). | Перевести все 4 на `useEscapeKey(open, close)`; внутрь хука добавить `e.stopPropagation()` и опцию «игнорировать при фокусе в поле». |
| m18 | MINOR | `common/AuthorAvatar.tsx:26-28, 70-72` (2 warnings biome `useExhaustiveDependencies`) | vercel-react-best-practices: `rerender-derived-state-no-effect` | Сброс индекса/флага через `useEffect` при смене пропсов — лишний рендер и анти-паттерн «derive state in effect». | Сброс через `key`: `<AuthorAvatar key={candidates.join("|")} … />` у родителя, либо сравнение с предыдущим значением в рендере. |
| m19 | MINOR | `SettingsModal.tsx:401-407` | WIG «Submit button stays enabled until request starts; spinner during request» | `handleSave` (`109-132`) асинхронный (`api.saveSettings` + `checkGitAvailable`), но кнопка Save не блокируется и не показывает спиннер: двойной клик запускает два сохранения. | `const [saving, setSaving] = useState(false);` → `<button disabled={saving} aria-busy={saving}>{saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{t("save")}</button>`. |
| m20 | MINOR | `SettingsModal.tsx:42-72`, `ProfileView.tsx:1161-1199`, `Sidebar.tsx:702-749` | WIG «Warn before navigation with unsaved changes (`beforeunload` or router guard)» | 0 совпадений `beforeunload`. Закрытие окна во время правки настроек/ввода токена теряет изменения молча. | `useEffect` в формах с dirty-состоянием: `window.addEventListener("beforeunload", handler)` + подтверждение при закрытии модалки, если `dirty`. |
| m21 | MINOR | `Sidebar.tsx:165-171` | `client-event-listeners` | `resize`-листенер без троттлинга; `setCollapsed(true)` вызывается на каждый кадр ресайза. | `const mq = window.matchMedia("(max-width: 759px)"); mq.addEventListener("change", …)` — один вызов вместо потока. |
| m22 | MINOR | `WrappedModal.tsx` (1633 строки), 24 инлайн-`animationDelay` | Поддерживаемость | Один компонент содержит 4 слайда, ~1600 строк JSX, 24 захардкоженных задержки анимации (`60ms`, `120ms`, …, `300 + i * 60ms`) и 3 разных механизма экспорта. | Разбить: `wrapped/SlideIntro.tsx`, `SlideHeatmap.tsx`, `SlideLanguages.tsx`, `SlideComparison.tsx`; задержки — через CSS-переменную `style={{ "--d": … }}` + `animation-delay: var(--d)`. |
| m23 | MINOR | `dashboard/DashboardSkeleton.tsx:3` | WIG «Async updates need `aria-live`» | `aria-busy="true"` есть (плюс), но нет `role="status"` / `aria-live` и текста «Loading…» — SR не узнаёт о начале загрузки. | `<div role="status" aria-live="polite" aria-busy="true"><span className="sr-only">{t("loading")}</span>…` |
| m24 | MINOR | `playwright.config.ts:7-13` | — | Жёсткий порт 4173 + `reuseExistingServer: true`: e2e может подключиться к чужому/устаревшему dev-серверу и «пройти» на другом коде. | `const PORT = Number(process.env.PW_PORT ?? 4173);` + `reuseExistingServer: !process.env.CI` + `baseURL: "http://127.0.0.1:" + PORT`. |
| m25 | MINOR | `charts/EChartBox.tsx:66` | WIG «Meaningful media needs captions, transcripts, or descriptions» | Контейнер графика — `<div ref={containerRef} className={className} />`: canvas без `role="img"`, `aria-label` и текстовой альтернативы. SR видит пустой блок. | `<div role="img" aria-label={ariaLabel} … />` + `<p className="sr-only">` с краткой сводкой (период, максимум, число точек) или ссылкой на таблицу. |

### 3.7 Что проверено и признано соответствующим (чтобы отчёт не выглядел однобоким)

| Область | Факт |
|---|---|
| `prefers-reduced-motion` | Реализовано системно: глобальный блок `index.css:207-224` (обнуляет `animation-duration` / `transition-duration`, отключает 7 именованных анимаций) + `utils/motion.ts` используется в 6 местах, включая `animationDuration: prefersReducedMotion() ? 0 : 220` во всех ECharts-опциях (`chartOptions.ts:33, 119, 175`, `OverviewCard:55`, `ProfileView:530`, `ProfileCompareView:69`, `UnifiedProfileView:401`). Это редкость и сделано правильно. |
| ECharts | Модульные импорты: `echarts/core` + `use([BarChart, LineChart, GridComponent, TooltipComponent, DataZoomSliderComponent, LegendComponent, CanvasRenderer])` (`EChartBox.tsx:2-8`), а не `import * as echarts from "echarts"`. Все остальные импорты `echarts` — `import type`, стираются при сборке. |
| i18n-паритет | 457 ключей в каждой из 4 локалей, 0 пропущенных / лишних (проверено скриптом). Локали ru / es / zh — ленивые чанки (`i18n/index.ts:29-33`), en — в основном бандле. |
| Intl | Даты и числа — через `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.RelativeTimeFormat` (`utils/format.ts`), плюрализация — через `Intl.PluralRules` (`i18n/index.ts:96-139`). Хардкод форматов найден только в `formatCompactRange` (m5). |
| Radix Dialog | `Modal.tsx` построен на `@radix-ui/react-dialog` → ловушка фокуса, `aria-modal`, Escape, возврат фокуса и блокировка скролла `body` работают «из коробки» для 11 модалок. Проблемы только у дровера (B2) и в заголовках (M8). |
| Чекбоксы | Все чекбоксы, кроме репозитория в сайдбаре (`Sidebar.tsx:406-411`), обёрнуты в `<label>` — единая цель клика (`FilterHeader.tsx:129-137, 139-150, 154-162`, `SettingsModal.tsx:277-305`, `NoiseFilterModal.tsx:93-101, 119-131`, `AddProfileModal.tsx:196-204`). Indeterminate у группового чекбокса сделан корректно (`Sidebar.tsx:875-879`). |
| Семантика | Есть `<main>`, `<aside>`, `<header>`, `<article>`, `<table> / <thead> / <tbody> / <th>` (`TeamInsightsPanel`) и `<form onSubmit>` в 4 местах. `<h1>` есть в каждом экране (`App.tsx:291`, `FilterHeader.tsx:47`, `ProfileView.tsx:1023`, `ProfileCompareView.tsx:135`, `UnifiedProfileView.tsx:527`), иерархия h1 → h2 → h3 в целом соблюдена. |
| Длинные строки | `truncate` / `min-w-0` / `line-clamp-2` / `break-words` применяются последовательно (`ContributorCard.tsx:89-90`, `Sidebar.tsx:422-430`, `TeamInsightsPanel.tsx:326, 365-368`, `ProfileView.tsx:1681`, `ExportModal.tsx:288`). |
| Пустые состояния | Обработаны: `ContributorGrid.tsx:69-81` (+ кнопка «Clear»), `ProfileView.tsx:1645-1647`, `TeamInsightsPanel.tsx:311-313, 349-351`, `ProfileCompareView` (< 2 профилей), `App.tsx:288-309`. |
| Внешние ссылки | Все `<a>` с `target="_blank"` имеют `rel="noreferrer"` и перехват в `openExternalUrl` (`ProfileView.tsx:1064-1075, 1084-1095`, `SupportModal.tsx:64-77`, `App.tsx:229-241`). |
| Гонки запросов | Защита через счётчики (`dashboardRequestId`, `branchesRequestId`, `deviceFlowSeq` — `useAppStore.ts:131-133`) и `cancelled`-флаги в эффектах — корректно. |
| Аватары offline | Фолбэк на инициалы при ошибке загрузки реализован и покрыт тестом (`AuthorAvatar.tsx:32-51`, `AuthorAvatar.test.tsx`). |
| Загрузка без сдвига | `DashboardSkeleton` с `aria-busy` показывается до первого `dashboard` (`App.tsx:314-315`). |
| `useEscapeKey` | Хук написан корректно (через ref, без пересоздания листенера) — просто применён в одном месте (m17). |
| Оптимистичные обновления | `NoiseFilterModal.tsx:34-44` (`saveAndApply`) и `Sidebar.tsx:244-256` (`savingToken`) — с откатом состояния при ошибке. |

---

## 4. Что чинить в рамках редизайна vs отдельной задачей

### В рамках редизайна (затрагивает разметку/стили, которые всё равно переписываются)

- **B3** — глобальные `:focus-visible`-правила и токен focus-ring (2 строки в `index.css` + снять `outline-none` в 1 месте).
- **B1, B2, M4** — семантика интерактива: карточка контрибьютора, дровер, триггер DateRangePicker. Меняется ровно та разметка, которую редизайн трогает.
- **M1, M2, M3** — `aria-label` / `htmlFor` у иконко-кнопок и полей.
- **M6** — хитмап: размер ячейки, ровинг-табиндекс, роль.
- **M23** — токены цветов и прогон 622 hex-литералов. Делать один раз вместе с новой палитрой.
- **M24** — тайминги и `transition-all`.
- **M27** — контраст кнопки GitLab.
- **m1–m4, m8, m10** — типографика (`…`, `tabular-nums`, `text-balance`, nbsp) и поповеры.
- **M9** — skip-link и лендмарки (меняется каркас `App.tsx`).
- **M21** — размеры `<img>` и lazy.
- **M8** — `title` у модалок.

### Отдельной задачей (не про визуал, требует аккуратных правок логики)

- **B5** — перевод 14 компонентов на селекторы + троттлинг `sync:progress`. Нужен регресс-прогон `useAppStore.test.ts` (13 тестов).
- **M11, M12** — code splitting и объединение 3 реализаций экспорта. Меняет граф модулей, влияет на e2e-моки.
- **M13–M18, M28** — точечные перф-правки (мемоизация, кэш форматтеров, ref вместо state, `content-visibility`, разбиение панели инсайтов). Риск регрессий низкий, но нужны замеры до/после.
- **M5** — клавиатурная альтернатива drag-n-drop: отдельная фича (dnd-kit или пункты меню).
- **M7** — `documentElement.lang`.
- **M10** — `ConfirmDialog` + undo (новый UI-примитив).
- **M19, M20** — атрибуты форм, `role="alert"`, фокус на первую ошибку.
- **M22** — вынос 20 захардкоженных строк в локали (4 перевода на ключ).
- **M25** — дедупликация `ProfileView` / `UnifiedProfileView` в `utils/activity.ts` + тесты (их сейчас нет).
- **M26** — тесты: паритет локалей, `Modal.test.tsx`, axe, `PW_PORT`. Можно вести параллельно.
- **m15, m16, m17, m19, m20, m21, m23, m24, m25** — мелкие правки по 5–30 минут каждая.

---

## 5. Приоритезация и оценка трудозатрат

### P0 — до или вместе с редизайном (≈ 2 рабочих дня)

| ID | Задача | Оценка |
|---|---|---|
| B3 | `:focus-visible` глобально + снять `outline-none` (`QuickSwitcherModal.tsx:130`) + `focus-within:ring` на контейнере палитры | 1–2 ч |
| B1 | `ContributorCard`: `<button>` вместо `article onClick` | 1 ч |
| B2 | `ContributorDrawer` → Radix `Modal` (или `role="dialog"` + trap + return focus) | 3–4 ч |
| B4 | `aria-live`-регион для тостов + разделить error / info | 1 ч |
| B5 | Селекторы в 14 компонентах + rAF-троттлинг `sync:progress` | 6–8 ч (+ 2 ч на регресс тестов) |
| M1, M2, M3 | `aria-label` / `htmlFor` (25 + 17 + 4 места) | 3–4 ч |
| M4 | DateRangePicker: разнести вложенные кнопки | 1 ч |
| M7 | `documentElement.lang` | 15 мин |
| M8 | `title` у 7 модалок + убрать дубль `aria-label` | 1 ч |
| M9 | skip-link + `aria-label` на `aside` + `id="main-content"` | 30 мин |
| M27 | Контраст кнопки GitLab (токен) | 20 мин |
| m1, m2, m3 | `…` в 4 локалях (20 × 4), `tabular-nums`, `text-balance` | 1–2 ч |

### P1 — следующая итерация (≈ 3–4 рабочих дня)

| ID | Задача | Оценка |
|---|---|---|
| M11, M12 | Code splitting: `lazy` для `WrappedModal` и профильных экранов, динамический `html-to-image`, единый модуль экспорта | 6–8 ч |
| M13, M14, M16, M17, M18 | Мемоизация опций, кэш `Intl`, `resolveTheme` вместо `getComputedStyle`, ref вместо state в хитмапе и count-up | 6–8 ч |
| M28 | `memo(ContributorCard)` + `useCallback` + `content-visibility` | 2 ч |
| M15 | Разбиение `TeamInsightsPanel` на мемоизированные подкомпоненты | 3–4 ч |
| M5 | Клавиатурная альтернатива drag-n-drop (пункты меню + стрелки) | 6–8 ч |
| M6 | Хитмап: ровинг-табиндекс / роли / размер целей (3 места) | 4–6 ч |
| M10 | `ConfirmDialog` + 6 деструктивных точек | 3–4 ч |
| M19, M20 | Атрибуты форм + `role="alert"` / `aria-invalid` + фокус на первую ошибку | 3–4 ч |
| M21 | `width/height/loading` / `alt=""` у 9 `<img>` + `preconnect` | 1 ч |
| M22 | 20 захардкоженных строк → локали (4 языка) | 3–4 ч |
| M23 | Токены цветов + `chartTheme` из темы + `--heat-*` для светлой темы | 4–6 ч |
| M24 | Тайминги < 200 ms, убрать `transition-all` | 1–2 ч |
| M26 | Тесты: паритет локалей, `Modal`-a11y, axe в e2e, `PW_PORT` | 4–6 ч |

### P2 — бэклог (≈ 1–2 рабочих дня суммарно)

| ID | Задача | Оценка |
|---|---|---|
| M25 | Дедупликация `ProfileView` / `UnifiedProfileView` в `utils/activity.ts` + тесты | 4–6 ч |
| m25 | `role="img"` + `aria-label` на `EChartBox` | 1 ч |
| m4–m24 | Типографика, `aria-pressed`, `aria-hidden` на иконках, `transform-origin`, `overscroll-contain`, `touch-action`, `index.html`, мёртвый `html.light`, `useEscapeKey`, `AuthorAvatar` reset, Save-спиннер, `beforeunload`, `matchMedia` вместо resize, разбиение `WrappedModal`, `role="status"` у скелетона, порт Playwright | 15 мин – 1 ч каждая |

---

## 6. Какие правила Vercel React Best Practices НЕ применимы и почему

Приложение — десктоп (Wails), без SSR / RSC / Next.js; данные идут через Go-биндинги, а не по HTTP.

| Категория / правило | Почему не применимо |
|---|---|
| `async-suspense-boundaries` | Нет стриминга RSC. `Suspense` нужен только для `React.lazy` (предложено в M11), для данных — нет. |
| `async-api-routes` | Нет API-роутов: нет Next.js и нет сервера Node. |
| `async-dependencies` (`better-all`) | Нет частичных зависимостей запросов: `loadInitial` (`useAppStore.ts:257-269`) уже собирает 11 независимых биндингов в один `Promise.all` — это `async-parallel`, и он применён. |
| `async-defer-await` | Единственный водопад — `api.listBranches(selected)` после `Promise.all` (`useAppStore.ts:291`): он зависит от результата `listRepos`, отложить некуда. |
| `server-auth-actions`, `server-cache-react`, `server-cache-lru`, `server-dedup-props`, `server-serialization`, `server-parallel-fetching`, `server-after-nonblocking` | Нет серверных компонентов, серверных действий, RSC-сериализации и per-request кэша. Кэширование — на стороне Go (`internal/store`, sqlc). |
| `client-swr-dedup` | Нет HTTP-запросов и SWR: дедупликация не нужна, Wails-биндинг — прямой вызов. |
| `client-localstorage-schema` | `localStorage` в приложении не используется вообще: состояние сессии хранит Go (`api.saveUISession` / `getUISession`, `App.tsx:81-89`). |
| `client-passive-event-listeners` | Единственный `resize`-листенер (`Sidebar.tsx:169`) — это не passive-проблема, а троттлинг (m21). Пассивные листенеры актуальны для `touchstart/wheel`, которых в коде нет. |
| `rendering-hydration-no-flicker`, `rendering-hydration-suppress-warning` | Гидрации нет (CSR в WebView), расхождений сервер/клиент быть не может. |
| `rendering-activity` (`<Activity>`) | Экспериментальный API React 19.2, в проекте React 19.0 (`package.json`); скрываемых поддеревьев с сохраняемым состоянием нет — вкладки дровера монтируются/размонтируются осознанно. |
| `rendering-usetransition-loading` | Загрузка управляется состоянием стора (`loadingDashboard`), а не `useTransition`; «тяжёлых» переходов без сети нет. |
| `rendering-svg-precision` | SVG-графики (`ContributorMiniChart`) строятся из чисел, а не из фиксированных path-строк — сокращать координаты нечего. |
| `js-batch-dom-css` | Нет императивной работы с DOM (единственные `style.setProperty` — в `applyThemeToDocument`, вызывается один раз на смену темы). |
| `advanced-init-once`, `advanced-use-latest`, `advanced-event-handler-refs` | Уже применены по факту: `EChartBox.tsx:21-26` использует паттерн «cb в ref», `useEscapeKey.ts:5-6` — тоже; `App.tsx:71-79` инициализирует приложение один раз. Замечаний нет. |

**Применимы и разобраны выше:** `bundle-*` (M11, M12), `client-event-listeners` (m21), `rerender-*` (B5, M13, M14, M15, M16, M18, M28, m18), `rendering-content-visibility` / `rendering-hoist-jsx` (M28, M15, m22), `js-cache-function-results` (M16, M14), `js-index-maps` (пересчёт `Map` / `Set` в `Sidebar.tsx:306-334` на каждый рендер — покрыто B5), `js-combine-iterations` (`TeamInsightsPanel.tsx:260-262`), `async-parallel` (уже соблюдено).

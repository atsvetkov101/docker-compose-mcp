# План: логирование вызовов инструментов MCP

- **Дата:** 2026-11-28
- **Статус:** реализовано (вариант B)
- **Связанные файлы:** [`src/core/logger.ts`](src/core/logger.ts), [`src/server/mcpAdapter.ts`](src/server/mcpAdapter.ts), [`src/server/toolRegistry.ts`](src/server/toolRegistry.ts), [`src/core/config.ts`](src/core/config.ts)

## 1. Задача

Добавить логирование вызовов всех операций `docker compose`:

- имя вызванного инструмента (`compose_ps`, `compose_up`, …);
- входные параметры без секретов;
- статус выполнения (`success` / `error`);
- длительность выполнения (полезно, уже есть в `meta.durationMs`).

Ограничения:

- `stdout` занят JSON-RPC — писать только в `stderr`;
- не логировать секреты, содержимое env и вывод команд;
- соблюсти архитектурные инварианты из [`AGENTS.md`](AGENTS.md).

## 2. Анализ: операции или уровень инструментов

### Факты по коду

- В [`src/core/operations/`](src/core/operations) 10 операций: `build`, `config`, `down`, `exec`, `listProjects`, `logs`, `ps`, `pull`, `restart`, `up`.
- У каждой операции два уровня вызова: `xxx(params, ctx)` (резолв проекта) и `xxxForProject(project, params, ctx)`.
- Общий запуск команд — [`runComposeCommand()`](src/core/operations/command.ts:13), `ps` использует свой runner-вызов.
- Имена инструментов (`compose_up` и т. п.) объявлены только в [`toolRegistry.ts`](src/server/toolRegistry.ts:38).
- Единая точка вызова инструментов с провалидированными аргументами — [`mcpAdapter.ts`](src/server/mcpAdapter.ts:61).
- Логгер [`src/core/logger.ts`](src/core/logger.ts:9) уже пишет в `stderr` и не зависит от MCP SDK.
- [`AGENTS.md`](AGENTS.md) §4: «операции ядра не логируют и не форматируют вывод для конкретного транспорта».
- Операции используются повторно: MCP-инструменты, MCP-ресурсы (`compose://…`) и dev CLI [`src/dev/coreCli.ts`](src/dev/coreCli.ts).

### Варианты

| Вариант | Где логируем | Плюсы | Минусы |
|---|---|---|---|
| **A** | В каждой операции `src/core/operations/*` | Покрывает и dev CLI | Нарушает `AGENTS.md` §4; дубли в 10 файлах; нет имени инструмента; двойные логи (`ps` → `psForProject` → `runComposeCommand`); шум в юнит-тестах; риск утечки вывода |
| **B** | Один wrapper в [`mcpAdapter.ts`](src/server/mcpAdapter.ts:61) + модуль `src/server/toolLogging.ts` | Одна точка; есть имя инструмента; аргументы уже прошли zod; легко тестировать; не трогает ядро | Не покрывает dev CLI и MCP-ресурсы |
| **B′** | Wrapper в [`defineTool()`](src/server/toolRegistry.ts:21) | Покрывает любых потребителей реестра | Требует переноса zod-parse в реестр, меняет поведение и тесты |
| **C** | B + debug-лог argv docker-команд в ядре | Диагностика команд | Формально затрагивает core; больше объёма |

### Решение

**Вариант B.** Требование «во все операции» выполняется функционально: все 10 инструментов проходят через один wrapper, при этом ядро остаётся чистым и транспорт-независимым.

## 3. Целевой формат логов

Существующий формат логгера `[level] message {json}`:

```text
[info] tool.compose_up start {"project":"demo","services":["web"],"detach":true}
[info] tool.compose_up success {"durationMs":842}
[error] tool.compose_exec error {"code":"EXEC_DISABLED","message":"exec запрещён: включите allowExec","durationMs":3}
[error] tool.compose_ps error {"code":"INVALID_ARGUMENT","message":"Аргументы инструмента не прошли валидацию","fields":["project"]}
```

Правила:

- `start` — после успешной zod-валидации;
- `success` — при `result.ok === true`;
- `error` — при `result.ok === false` или исключении;
- `INVALID_ARGUMENT` — отдельное событие до вызова handler;
- `meta.command` (argv docker) — только на уровне `debug`;
- `stdout`/`stderr` команд и содержимое `compose config` не логируются никогда.

## 4. Этап 1. Конфигурация и логгер

**Файлы:** [`src/core/types.ts`](src/core/types.ts:25), [`src/core/config.ts`](src/core/config.ts:14), [`src/core/logger.ts`](src/core/logger.ts:9), [`src/transports/stdio.ts`](src/transports/stdio.ts), [`src/dev/coreCli.ts`](src/dev/coreCli.ts).

1. Расширить `CoreConfig`:
   - `logLevel: 'off' | 'error' | 'info' | 'debug'` — default `info`;
   - `logMaxStringLength: number` — default `512`.
2. [`config.ts`](src/core/config.ts:14):
   - поля `logLevel`, `logMaxStringLength` в `configFileSchema`;
   - env `COMPOSE_MCP_LOG_LEVEL`, `COMPOSE_MCP_LOG_MAX_STRING_LENGTH`;
   - валидация значения уровня (zod enum), положительное целое для длины.
3. [`logger.ts`](src/core/logger.ts:9):
   - уровни и фильтрация, `logDebug`;
   - сохранить `logInfo` / `logError` как публичный API;
   - `configureLogger(level)` для точек входа; writer только `process.stderr`.
4. Вызвать `configureLogger(config.logLevel)` в [`stdio.ts`](src/transports/stdio.ts) и [`coreCli.ts`](src/dev/coreCli.ts); в `createMcpServer` — для корректной работы в тестах.

> Альтернатива, если не хочется менять `CoreConfig`: boolean `COMPOSE_MCP_LOG_TOOL_CALLS` (default `true`). Уровень гибче и покрывает будущий debug.

## 5. Этап 2. Модуль `src/server/toolLogging.ts`

Новый файл, только `server`-слой, без MCP SDK.

1. `sanitizeToolArgs(toolName: string, args: unknown, maxLen: number): unknown`
   - глубокая копия объекта;
   - маска `'***'` для ключей `/pass(word)?|secret|token|api[-_]?key|authorization|credential|private[-_]?key|env/i` на любой глубине;
   - усечение строк длиннее `maxLen` с маркером `…[truncated]`;
   - для `compose_exec`: на `info` — `{ project, service, workdir, commandArgs: number }`, полный массив `command` — только на `debug`.
2. `logToolStart(name, args, maxLen)`.
3. `logToolSuccess(name, durationMs, command?)` — `command` только на `debug`.
4. `logToolError(name, durationMs, error)`:
   - `code`, `message`, `exitCode` (если есть);
   - `details.stderr` из `CommandFailedError` не выводить — максимум длину.
5. `logToolInvalidArguments(name, issues)` — список путей полей, без значений.
6. Никакого `process.stdout.write` / `console.*`.

## 6. Этап 3. Встраивание в `mcpAdapter.ts`

**Файл:** [`src/server/mcpAdapter.ts`](src/server/mcpAdapter.ts:61).

1. `const startedAt = Date.now()` в начале callback.
2. При `!parsed.success` — `logToolInvalidArguments(...)` и текущий `invalidArgumentsResult(...)`.
3. Перед `tool.handler` — `logToolStart(...)`.
4. После handler:
   - `result.ok` → `logToolSuccess(tool.name, Date.now() - startedAt, result.meta.command)`;
   - иначе → `logToolError(tool.name, Date.now() - startedAt, result.error)`.
5. В `catch` — `logToolError(...)`, убрать текущий `logError('Ошибка инструмента …')`, чтобы не дублировать.
6. Ресурсы `compose://…` в базовый объём не входят; при желании — отдельные события `resource.*` на `debug`.

## 7. Этап 4. Тесты

1. Новый `test/unit/toolLogging.test.ts`:
   - маскирование плоских и вложенных ключей (`password`, `token`, `apiKey`, `env`, `authorization`);
   - усечение строк по `logMaxStringLength`;
   - `compose_exec` на `info` скрывает команду, на `debug` — показывает;
   - формат событий `start` / `success` / `error`.
2. Новый `test/unit/mcpAdapterLogging.test.ts`:
   - успешный вызов (`compose_list_projects` с фейковым ctx);
   - отказ гейта (`compose_exec` при `allowExec: false` → `EXEC_DISABLED`);
   - невалидные аргументы (`compose_ps` без `project` → `INVALID_ARGUMENT`);
   - spy на `process.stderr.write`, проверка отсутствия записи в stdout.
3. Обновить фикстуры `CoreConfig` в существующих тестах: [`test/unit/mcpAdapter.test.ts`](test/unit/mcpAdapter.test.ts:6), [`test/unit/operations.test.ts`](test/unit/operations.test.ts), [`test/unit/config.test.ts`](test/unit/config.test.ts) — новые обязательные поля.
4. [`test/unit/stdout.test.ts`](test/unit/stdout.test.ts:28) должен остаться зелёным.
5. Проверка: `npm run build`, `npm test`.

## 8. Этап 5. Документация

1. README:
   - env-таблица: `COMPOSE_MCP_LOG_LEVEL`, `COMPOSE_MCP_LOG_MAX_STRING_LENGTH`;
   - раздел «Логирование»: примеры строк, правила маскирования, «только stderr».
2. [`PLAN.md`](PLAN.md) §4 п.8 — дополнить политикой логирования инструментов.
3. [`scripts/install-mcp-settings.mjs`](scripts/install-mcp-settings.mjs) — пример `COMPOSE_MCP_LOG_LEVEL` (если в шаблоне есть env).
4. [`WORKLOG.md`](WORKLOG.md) — запись по завершении.

## 9. Риски и меры

| Риск | Мера |
|---|---|
| Секреты в `exec`-команде | маскирование на `info`, полный массив только на `debug` |
| Секреты в `stderr` docker | не логировать `stderr`/`stdout`, только код и длину |
| Дубли логов | логирование только в `mcpAdapter`, ядро не логирует |
| Запись в stdout | только `core/logger.ts`, проверка `stdout.test.ts` |
| Глобальное состояние логгера в тестах | `configureLogger` сбрасывается в `beforeEach`/`afterEach` |
| Шумные логи | уровень `info` по умолчанию, `off` для отключения |

## 10. Definition of Done

- [ ] `npm run build` без ошибок и предупреждений.
- [ ] `npm test` зелёный.
- [ ] Все 10 инструментов логируют `start` + `success/error` с именем и аргументами без секретов.
- [ ] `stdout` не тронут, логи только в `stderr`.
- [ ] Новые env-переменные описаны в README и `PLAN.md`.
- [ ] Обновлены `PROMTS.md` и `WORKLOG.md`.

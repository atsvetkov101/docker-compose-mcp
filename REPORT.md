# REPORT.md — MCP-сервер `docker-compose-mcp`

> Структура для заполнения. Замените `[ЗАПОЛНИТЬ]` фактическими данными.
> Обязательны полные тексты промптов и разбор неудачных попыток.

## 0. Метаданные

| Поле | Значение |
|---|---|
| Автор | Цветков Александр |
| Репозиторий / PR / ветка | `https://github.com/atsvetkov101/docker-compose-mcp` |
| ОС, Node.js, Docker | `[ЗАПОЛНИТЬ]` |
| IDE и MCP-клиент | `[ЗАПОЛНИТЬ]` |

## 1. Краткое описание

`[ЗАПОЛНИТЬ: 2–4 предложения — что делает сервер, какой транспорт, чем подтверждена работа.]`

## 2. MCP и архитектура

### 2.1. MCP в двух словах

`[ЗАПОЛНИТЬ: 1 абзац — клиент получает список tools со схемами и вызывает их; сервер возвращает структурированный результат; здесь используется stdio.]`

### 2.2. Архитектура

```mermaid
flowchart TD
    A[IDE-агент] --> B[stdio]
    B --> C[createMcpServer]
    C --> D[toolRegistry + zod]
    D --> E[core operations]
    E --> F[pathGuard / argGuard]
    E --> G[spawn: docker compose]
```

| Слой | Файлы | Ответственность |
|---|---|---|
| Транспорт | [`src/transports/stdio.ts`](src/transports/stdio.ts) | запуск и `StdioServerTransport` |
| MCP-адаптер | [`src/server/mcpAdapter.ts`](src/server/mcpAdapter.ts) | регистрация tools и resources |
| Реестр | [`src/server/toolRegistry.ts`](src/server/toolRegistry.ts) | схемы и handlers |
| Ядро | [`src/core/`](src/core/) | операции, guards, runner |

`[ЗАПОЛНИТЬ: 1 абзац — почему ядро не зависит от MCP SDK.]`

### 2.3. Подключение клиента

`[ЗАПОЛНИТЬ: 1 абзац — инструмент = имя + описание + zod-схема + handler; IDE запускает node dist/transports/stdio.js с env.]`

## 3. Инструменты

Реализовано 11 инструментов; ниже 4 основных.

| Инструмент | Назначение | Параметры | Схема | Реализация |
|---|---|---|---|---|
| `compose_list_projects` | проекты в `allowedRoots` | — | [`toolRegistry.ts`](src/server/toolRegistry.ts:L41–L45) | [`listProjects.ts`](src/core/operations/listProjects.ts:L15–L34) |
| `compose_ps` | контейнеры проекта | `project`, `all?` | [`toolRegistry.ts`](src/server/toolRegistry.ts:L47–L54) | [`ps.ts`](src/core/operations/ps.ts:L111–L121) |
| `compose_config` | конфигурация в JSON | `project`, `services?` | [`toolRegistry.ts`](src/server/toolRegistry.ts:L56–L63) | [`config.ts`](src/core/operations/config.ts:L74–L86) |
| `compose_logs` | логи без follow | `project`, `services?`, `tail?`, `since?`, `timestamps?` | [`toolRegistry.ts`](src/server/toolRegistry.ts:L132–L142) | [`logs.ts`](src/core/operations/logs.ts:L72–L84) |

| Инструмент | Где логируется вызов | Пример запроса |
|---|---|---|
| `compose_list_projects` | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L86) | `[ЗАПОЛНИТЬ]` |
| `compose_ps` | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L100) | `[ЗАПОЛНИТЬ]` |
| `compose_config` | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L100) | `[ЗАПОЛНИТЬ]` |
| `compose_logs` | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L100) | `[ЗАПОЛНИТЬ]` |

Остальные инструменты:

| Инструмент | Параметры | Реализация | Ограничение |
|---|---|---|---|
| `compose_up` | `project`, `services?`, `detach?`, `build?`, `removeOrphans?` | [`up.ts`](src/core/operations/up.ts) | меняет состояние |
| `compose_down` | `project`, `removeVolumes?`, `removeImages?` | [`down.ts`](src/core/operations/down.ts) | удаление томов/образов — `allowDestructive` |
| `compose_stop` | `project`, `services?`, `removeContainers?` | [`stop.ts`](src/core/operations/stop.ts) | `removeContainers` — `allowDestructive` |
| `compose_build` | `project`, `services?`, `noCache?` | [`build.ts`](src/core/operations/build.ts) | длинный таймаут |
| `compose_pull` | `project`, `services?` | [`pull.ts`](src/core/operations/pull.ts) | сеть |
| `compose_restart` | `project`, `services?` | [`restart.ts`](src/core/operations/restart.ts) | меняет состояние |
| `compose_exec` | `project`, `service`, `command[]`, `workdir?` | [`exec.ts`](src/core/operations/exec.ts) | `allowExec`, без shell |

## 4. Контракт результата

Все операции возвращают общий конверт; MCP-адаптер сериализует его в JSON и выставляет `isError`.

| Случай | Форма | Где описан |
|---|---|---|
| Успех | `{ ok: true, data: T, meta: { durationMs, command? } }` | [`types.ts`](src/core/types.ts:L52–L54) |
| Ошибка | `{ ok: false, error: SerializedError, meta: { durationMs } }` | [`types.ts`](src/core/types.ts:L52–L54), [`result.ts`](src/core/operations/result.ts:L4–L10) |
| Невалидные аргументы | `{ ok: false, error: { code: "INVALID_ARGUMENT" } }` | [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L18–L39) |

```json
{
  "ok": true,
  "data": { "project": "fixture", "entries": [], "truncated": false },
  "meta": { "durationMs": 42, "command": ["docker", "compose", "ps", "--format", "json"] }
}
```

## 5. Безопасность и ограничения

| Риск | Мера | Код |
|---|---|---|
| Выход за разрешённые каталоги | `allowedRoots`, `realpath`, защита от `..` и симлинков | [`pathGuard.ts`](src/core/pathGuard.ts:L25–L53) |
| Инъекция имён | проверка project/service по шаблону | [`argGuard.ts`](src/core/argGuard.ts:L24–L41) |
| Опасные флаги | чёрный список флагов и префиксов | [`argGuard.ts`](src/core/argGuard.ts:L5–L22) |
| Shell-инъекции | `spawn` с `shell: false`, аргументы массивом | [`runner.ts`](src/core/runner.ts) |
| Произвольные флаги | нет `extraArgs`, только белый список | [`toolRegistry.ts`](src/server/toolRegistry.ts) |
| `exec` и удаление | гейты `allowExec`, `allowDestructive` (по умолчанию `false`) | [`config.ts`](src/core/config.ts) |
| Секреты | env-конфигурация, секреты не коммитятся | `[ЗАПОЛНИТЬ: README / .env.example]` |

`[ЗАПОЛНИТЬ: 1 абзац — осознанные ограничения, например logs без follow.]`

## 6. Логирование

| Событие | Реализация |
|---|---|
| Старт вызова: имя и параметры | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L86), вызов в [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L57) |
| Успех: `success` и `durationMs` | [`toolLogging.ts`](src/server/toolLogging.ts:L88–L100), вызов в [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L63) |
| Ошибка: `error`, код и сообщение | [`toolLogging.ts`](src/server/toolLogging.ts:L102–L119), вызов в [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L65) |
| Невалидные аргументы | [`toolLogging.ts`](src/server/toolLogging.ts:L121–L132), вызов в [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L53) |
| Маскировка секретов и усечение | [`toolLogging.ts`](src/server/toolLogging.ts:L6–L54) |

```text
[info] tool.compose_ps start {"project":"fixture","all":true}
[info] tool.compose_ps success {"durationMs":42}
```

`[ЗАПОЛНИТЬ: вставить реальный фрагмент stderr.]`

## 7. Локальный запуск

Требования: Node.js >= 22.12, Docker Engine и Docker Compose v2.

```bash
npm install
npm run build
npm test
npm run core:cli -- list-projects
npm run smoke:stdio
```

`[ЗАПОЛНИТЬ: фактические результаты.]`

Ключевые переменные: `COMPOSE_MCP_ALLOWED_ROOTS`, `COMPOSE_MCP_PROJECTS`,
`COMPOSE_MCP_ALLOW_EXEC`, `COMPOSE_MCP_ALLOW_DESTRUCTIVE`.
Полный список — [`README.md`](README.md:L90–L124).

## 8. Подключение в IDE

Пример файла в репозитории: `[ЗАПОЛНИТЬ: mcp_settings.example.json / mcp.json]`.

```json
{
  "mcpServers": {
    "docker-compose": {
      "command": "node",
      "args": ["[ЗАПОЛНИТЬ: путь]/dist/transports/stdio.js"],
      "env": {
        "COMPOSE_MCP_ALLOWED_ROOTS": "[ЗАПОЛНИТЬ: путь к проектам]",
        "COMPOSE_MCP_ALLOW_EXEC": "false",
        "COMPOSE_MCP_ALLOW_DESTRUCTIVE": "false"
      },
      "disabled": false
    }
  }
}
```

Куда положить: `[ЗАПОЛНИТЬ: путь к mcp_settings.json для вашего клиента]`.
Автоустановка: `npm run mcp:install` ([`install-mcp-settings.mjs`](scripts/install-mcp-settings.mjs:L12–L84)).

1. `[ЗАПОЛНИТЬ: npm install && npm run build]`
2. `[ЗАПОЛНИТЬ: npm run mcp:install или вставить конфиг]`
3. `[ЗАПОЛНИТЬ: проверить путь и env]`
4. `[ЗАПОЛНИТЬ: переподключить MCP-сервер]`
5. `[ЗАПОЛНИТЬ: проверить tools в чате]`

## 9. Проверочные запросы

| № | Запрос | Ожидаемый инструмент | Вызов | Лог (фрагмент stderr) | Подтверждение | Результат |
|---|---|---|---|---|---|---|
| 1 | `через docker-compose для проекта typeorm-express-typescript запусти сервис db_boilerplate` | `compose_up` | `да` | `[info] tool.compose_up start {"project":"typeorm-express-typescript","services":["db_postgres"],"detach":true}`<br>`[info] tool.compose_up success {"durationMs":736}`<br>`[debug] tool.compose_up command {"command":["docker","compose","up","--detach","db_postgres"]}` | [`report/запусти_сервис_db_boilerplate.png`](report/запусти_сервис_db_boilerplate.png) | `success` |
| 2 | `покажи с какими проектами можешь работать через docker-compose` | `compose_list_projects` | `да` | `[info] tool.compose_list_projects start {}`<br>`[info] tool.compose_list_projects success {"durationMs":117}` | [`report/с_какими_проектами_можешь_работать.png`](report/с_какими_проектами_можешь_работать.png) | `success` |
| 3 | `покажи логи docker-compose для проекта typeorm-express-typescript для сервиса db_boilerplate` | `compose_logs` | `да` | `[info] tool.compose_logs start {"project":"typeorm-express-typescript","services":["db_postgres"],"tail":200,"timestamps":false}`<br>`[info] tool.compose_logs success {"durationMs":358}`<br>`[debug] tool.compose_logs command {"command":["docker","compose","logs","--no-color","--tail","200","db_postgres"]}` | [`report/покажи_логи.png`](report/покажи_логи.png) | `success` |
| 4 | `[ЗАПОЛНИТЬ]` | `compose_config` | `[да/нет]` | `[info] tool.compose_config ...` | `[лог/скриншот]` | `[success/error]` |




## 10. Ссылки на код

| Что | Файл и строки |
|---|---|
| Запуск сервера | [`stdio.ts`](src/transports/stdio.ts:L9–L25) |
| Создание `McpServer` | [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L106–L112) |
| Регистрация инструментов | [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L114–L118) |
| Реестр инструментов | [`toolRegistry.ts`](src/server/toolRegistry.ts:L39–L155) |
| Логирование вызовов | [`toolLogging.ts`](src/server/toolLogging.ts:L84–L132) |
| Валидация путей | [`pathGuard.ts`](src/core/pathGuard.ts:L25–L53) |
| Валидация аргументов | [`argGuard.ts`](src/core/argGuard.ts:L24–L99) |
| Контракт результата | [`types.ts`](src/core/types.ts:L52–L54) |
| Сериализация в MCP | [`mcpAdapter.ts`](src/server/mcpAdapter.ts:L67–L88) |
| Тест «stdout только JSON-RPC» | [`stdout.test.ts`](test/unit/stdout.test.ts) |

## 11. Промпты

Полные тексты из [`PROMTS.md`](PROMTS.md) вставить сюда, не пересказывать.

```text
[ЗАПОЛНИТЬ: полный текст промпта]
```

`[Повторить блок для каждого промпта; указать дату и что получилось.]`

## 12. Неудачные попытки

| Что пытались | Ожидание | Факт | Причина | Исправление | Итог |
|---|---|---|---|---|---|
| `через docker-compose для проекта typeorm-express-typescript останови сервис db_boilerplate` | `ожидание, что будет использоваться MCP для выполнения stop` | `MCP использовался только для ps, но остановка выполнилась через cli, который есть в проекте` | `агент выбрал существующий вариант` | `не исправлял. если запускать MCP из другого проекта, то cli-операции будут недоступны` | `оставил как есть` |
| `через docker-compose для проекта typeorm-express-typescript запусти сервис db_boilerplate` | `ожидание, что будет использоваться MCP для выполнения start` | `использовался docker-compose агентом напрямую` | `причина, что docker-compose был доступен для агента` | `запретил использовать docker-compose на уровне harness` | `агент стал использовать MCP-сервер, т.к. у него не было доступа к docker-compose` |


## 13. Выводы

**Что сработало:** `[ЗАПОЛНИТЬ]`

**Что не сработало:** `[ЗАПОЛНИТЬ]`

**Что улучшить:** `[ЗАПОЛНИТЬ]`

## 14. Приложения

| Приложение | Путь |
|---|---|
| Логи вызовов | `[ЗАПОЛНИТЬ]` |
| Скриншоты IDE | `[ЗАПОЛНИТЬ]` |
| Конфигурация подключения | `[ЗАПОЛНИТЬ]` |
| Ссылка на PR / репозиторий | `[ЗАПОЛНИТЬ]` |



# docker-compose-mcp

MCP-сервер для управления проектами `docker compose`. Написан на TypeScript/Node.js, транспорт —
stdio. Доменная логика вынесена в отдельное ядро, поэтому добавить HTTP/SSE или другой транспорт
можно без переписывания операций.

## Требования

- Node.js >= 22.12
- Docker Engine и Docker Compose v2 (`docker compose`)
- Windows, Linux или macOS

## Быстрый старт

```bash
npm install
npm run build
npm test
```

Проверить ядро без MCP-клиента:

```bash
npm run core:cli -- list-projects
npm run core:cli -- ps --dir test/fixtures/compose --all
npm run core:cli -- config --dir test/fixtures/compose
```

Локальный конфиг для ручных проверок подхватывается автоматически, подробности — в разделе
[Dev CLI](#dev-cli).

Подключить сервер к MCP-клиенту:

```bash
npm run mcp:install
npm run smoke:stdio
```

`mcp:install` находит `mcp_settings.json`, сохраняет существующие серверы и добавляет запись
`docker-compose` с `disabled: false`, пустыми `alwaysAllow` и `disabledTools`.

## Архитектура

```mermaid
flowchart TD
    A[MCP client] --> B[transport stdio]
    A2[future transport] --> B2[transport http]
    B --> C[tool registry]
    B2 --> C
    C --> D[core operations]
    D --> E[path guard]
    D --> F[arg guard]
    D --> G[process runner]
    G --> H[docker compose CLI]
    D --> I[compose file resolver]
    E --> J[allowed roots]
```

| Слой | Ответственность |
|---|---|
| [`src/core/`](src/core/) | операции, валидация, запуск процессов, парсинг |
| [`src/server/`](src/server/) | декларативный реестр инструментов и адаптер MCP SDK |
| [`src/transports/`](src/transports/) | точки входа транспортов |
| [`src/dev/`](src/dev/) | dev CLI для ручной проверки ядра |

Инвариант: `src/core/` не импортирует `@modelcontextprotocol/sdk`.

## Инструменты

| Инструмент | Параметры | Примечание |
|---|---|---|
| `compose_list_projects` | — | проекты, найденные в `allowedRoots` |
| `compose_ps` | `project`, `all?` | `docker compose ps --format json` |
| `compose_config` | `project`, `services?` | разрешённая конфигурация в JSON |
| `compose_up` | `project`, `services?`, `detach?`, `build?`, `removeOrphans?` | по умолчанию `--detach` |
| `compose_down` | `project`, `removeVolumes?`, `removeImages?` | удаление томов/образов требует `allowDestructive` |
| `compose_stop` | `project`, `services?`, `removeContainers?` | `stop` без удаления; `removeContainers` — `rm --stop --force`, требует `allowDestructive` и явный `services` |
| `compose_build` | `project`, `services?`, `noCache?` | длинный таймаут |
| `compose_pull` | `project`, `services?` | |
| `compose_restart` | `project`, `services?` | |
| `compose_logs` | `project`, `services?`, `tail?`, `since?`, `timestamps?` | без follow |
| `compose_exec` | `project`, `service`, `command: string[]`, `workdir?` | требует `allowExec`, без shell |

### Ресурсы

| Ресурс | Содержимое |
|---|---|
| `compose://{project}/file` | исходный YAML compose-файла |
| `compose://{project}/config` | разрешённая конфигурация в JSON |

## Конфигурация

Переменные окружения:

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `COMPOSE_MCP_ALLOWED_ROOTS` | текущий каталог | разрешённые корни через `;` |
| `COMPOSE_MCP_PROJECTS` | `{}` | JSON-объект «имя → путь» |
| `COMPOSE_MCP_CONFIG` | — | путь к JSON-конфигу |
| `COMPOSE_MCP_SHORT_TIMEOUT_MS` | `30000` | таймаут `ps`/`config` |
| `COMPOSE_MCP_TIMEOUT_MS` | `120000` | таймаут по умолчанию |
| `COMPOSE_MCP_LONG_TIMEOUT_MS` | `900000` | таймаут `up`/`build` |
| `COMPOSE_MCP_MAX_OUTPUT_BYTES` | `1048576` | лимит stdout/stderr |
| `COMPOSE_MCP_ALLOW_EXEC` | `false` | разрешить `compose_exec` |
| `COMPOSE_MCP_ALLOW_DESTRUCTIVE` | `false` | разрешить удаление томов/образов |
| `COMPOSE_MCP_DOCKER_BIN` | `docker` | бинарник docker |
| `COMPOSE_MCP_LOGS_DEFAULT_TAIL` | `200` | tail логов по умолчанию |
| `COMPOSE_MCP_LOGS_MAX_TAIL` | `5000` | максимальный tail |
| `COMPOSE_MCP_LOG_LEVEL` | `info` | уровень логов: `off`, `error`, `info`, `debug` |
| `COMPOSE_MCP_LOG_MAX_STRING_LENGTH` | `512` | усечение строк в логах |
| `COMPOSE_MCP_TRANSPORT` | `stdio` | выбор транспорта в `src/index.ts` |

Готовый шаблон всех переменных с текущими рабочими значениями — [`.env.example`](.env.example).
Сервер не читает `.env` сам: значения передаются в `env` записи `mcp_settings.json`, в
переменные оболочки или через `COMPOSE_MCP_CONFIG`.

JSON-конфиг поддерживает те же поля в camelCase: `allowedRoots`, `projects`, `shortTimeoutMs`,
`defaultTimeoutMs`, `longTimeoutMs`, `maxOutputBytes`, `allowExec`, `allowDestructive`,
`dockerBinary`, `composeFileNames`, `scanDepth`, `logsDefaultTail`, `logsMaxTail`, `logLevel`,
`logMaxStringLength`.

Пример:

```json
{
  "allowedRoots": ["C:/projects"],
  "projects": { "shop": "C:/projects/shop" },
  "allowExec": false,
  "allowDestructive": false,
  "logsDefaultTail": 200
}
```

## Безопасность

- Внешние команды запускаются только через `spawn` с `shell: false`; командные строки не склеиваются.
- Все пути проходят через `pathGuard`: `realpath`, allowlist, защита от `..` и симлинк-выхода.
- Произвольные флаги и `extraArgs` не поддерживаются; аргументы собираются из белого списка.
- Имена сервисов дополнительно сверяются с compose-файлом; при использовании `include` проверка
  существования пропускается.
- Запрещены `--privileged`, `--pid=host`, `--userns=host`, `--ipc=host`, `--volume=`, `--mount=`,
  `--device=`, `--user root`.
- `exec` передаёт команду массивом аргументов, без интерпретатора оболочки, и требует `allowExec`.
- `down --volumes` и `--rmi all` требуют `allowDestructive`.
- `stop --remove-containers` (`docker compose rm --stop --force`) требует `allowDestructive`
  и явного списка `services`, чтобы нельзя было удалить контейнеры всего проекта одной командой.
- `stdout` занят JSON-RPC; логирование только в `stderr`. Это проверяется юнит-тестом.

## Логирование

Все вызовы инструментов логируются в `stderr` (stdout занят JSON-RPC):

```text
[info] tool.compose_up start {"project":"shop","services":["web"],"detach":true}
[info] tool.compose_up success {"durationMs":842}
[error] tool.compose_exec error {"code":"EXEC_DISABLED","message":"exec запрещён: включите allowExec","durationMs":3}
[error] tool.compose_ps error {"code":"INVALID_ARGUMENT","message":"Аргументы инструмента не прошли валидацию","fields":["project"],"durationMs":1}
```

Правила:

- уровень задаётся `COMPOSE_MCP_LOG_LEVEL` (`off`, `error`, `info`, `debug`, по умолчанию `info`);
- строки длиннее `COMPOSE_MCP_LOG_MAX_STRING_LENGTH` усекаются;
- ключи вида `password`, `secret`, `token`, `apiKey`, `authorization`, `credential`, `privateKey`,
  `env` маскируются как `***`;
- содержимое команды `compose_exec` на уровне `info` заменяется на `[N args]`, полностью видно
  только на `debug`;
- `stdout`/`stderr` docker-команд и вывод `compose config` не логируются;
- на уровне `debug` дополнительно печатается фактическая команда `docker compose`.

## Dev CLI

`core:cli` — ручной прогон операций ядра без MCP-клиента. Перед запуском автоматически
выполняется `npm run build` (хук `precore:cli`), поэтому `dist` всегда актуален.

```bash
npm run core:cli -- list-projects
npm run core:cli -- ps --project <name> [--all]
npm run core:cli -- config --project <name> [--services web,db]
npm run core:cli -- up --project <name> [--no-detach] [--build] [--orphans]
npm run core:cli -- down --project <name> [--volumes] [--images]
npm run core:cli -- build --project <name> [--no-cache]
npm run core:cli -- pull --project <name>
npm run core:cli -- restart --project <name>
npm run core:cli -- stop --project <name> [--services web,db] [--remove-containers]
npm run core:cli -- logs --project <name> [--tail 200] [--since 10m] [--timestamps]
npm run core:cli -- exec --project <name> --service web -- <command...>
```

Вместо `--project` можно указать `--dir <path>`; путь всё равно проверяется `pathGuard`.
Результат печатается в JSON, ошибки — типизированными кодами (`PATH_NOT_ALLOWED`,
`GUARD_VIOLATION`, `EXEC_DISABLED`, `DESTRUCTIVE_DISABLED` и т. д.).
Коды возврата: `0` — успех, `1` — операция вернула `ok: false`, `2` — ошибка разбора
аргументов или конфигурации.

### Просмотр логов вызова инструмента

Логи пишутся в `stderr`, поэтому в терминале их видно отдельно от JSON-ответа. Вызвать инструмент
через stdio-транспорт и одновременно увидеть его логирование можно скриптом
[`scripts/mcp-call.mjs`](scripts/mcp-call.mjs):

```bat
set "COMPOSE_MCP_ALLOWED_ROOTS=C:/gh"
set "COMPOSE_MCP_CALL_ARGS={"project":"typeorm-express-typescript","services":["db_postgres"]}"
node scripts/mcp-call.mjs compose_up
```

Пример вывода (stdout — ответ инструмента, stderr — логи сервера):

```text
[info] docker-compose-mcp запущен на stdio {"allowedRoots":["C:\\gh"],"allowExec":false,"allowDestructive":false}
[info] tool.compose_up start {"project":"typeorm-express-typescript","services":["db_postgres"]}
[info] tool.compose_up success {"durationMs":305}
```

При отказе guard'а пишется `tool.<name> error` с кодом ошибки:

```text
[info] tool.compose_stop start {"project":"typeorm-express-typescript","services":["db_postgres"],"removeContainers":true}
[error] tool.compose_stop error {"code":"DESTRUCTIVE_DISABLED","message":"Разрушающая операция запрещена: удаление контейнеров требует allowDestructive","durationMs":156}
```

### Локальная ручная проверка

Для запуска без MCP-клиента уже подготовлена локальная конфигурация
[`compose-mcp.local.json`](compose-mcp.local.json). Обёртка
[`scripts/core-cli.mjs`](scripts/core-cli.mjs) подставляет её в `COMPOSE_MCP_CONFIG`, если
переменная не задана явно.

Что настроено в локальном конфиге:

| Поле | Значение | Зачем |
|---|---|---|
| `allowedRoots` | `["test/fixtures"]` | pathGuard разрешает fixture-проект |
| `projects` | `{"fixture": "test/fixtures/compose"}` | проект доступен по имени `fixture` |
| `allowExec` | `true` | можно проверить `exec` |
| `allowDestructive` | `true` | можно проверить `down --volumes/--images` |

Полный сценарий на fixture-проекте (сервис `sleeper` на `alpine:3.20`):

```bash
npm install
npm run build

npm run core:cli -- list-projects
npm run core:cli -- config --project fixture
npm run core:cli -- up --project fixture
npm run core:cli -- ps --project fixture --all
npm run core:cli -- logs --project fixture --tail 20
npm run core:cli -- exec --project fixture --service sleeper -- echo hello
npm run core:cli -- restart --project fixture
npm run core:cli -- down --project fixture
```

Каждая команда печатает JSON с `ok: true` и блоком `meta.command`, где видно фактически
запущенную команду `docker compose`. После `down` контейнеры и сеть fixture удаляются.

Чтобы проверить свой проект, добавьте каталог в `allowedRoots` и запись в `projects` внутри
`compose-mcp.local.json` либо переопределите окружение (env имеет приоритет над файлом):

```bat
set COMPOSE_MCP_ALLOWED_ROOTS=C:\work;D:\projects
npm run core:cli -- list-projects
npm run core:cli -- ps --dir C:\work\myapp
```

В PowerShell те же переменные задаются через `$env:COMPOSE_MCP_ALLOWED_ROOTS = "C:\work"`.
Свой JSON-конфиг подключается через `COMPOSE_MCP_CONFIG=<path>`; в этом случае локальный
конфиг не используется.

## Тесты

```bash
npm test                  # юнит-тесты, Docker не нужен
npm run test:integration  # требует DOCKER_TESTS=1 и запущенный Docker
```

Сейчас это 157 юнит-тестов и 5 интеграционных. Интеграционные тесты работают на fixture-проекте
[`test/fixtures/compose`](test/fixtures/compose) (`alpine` + `sleep`) и убирают контейнеры после себя.

## Добавление нового транспорта

1. Создать `src/transports/<name>.ts`.
2. Загрузить конфигурацию через `loadConfig()` и создать `CoreContext` с `SpawnProcessRunner`.
3. Получить сервер через `createMcpServer(ctx)` из [`src/server/mcpAdapter.ts`](src/server/mcpAdapter.ts).
4. Подключить транспорт SDK.
5. Ядро и операции менять не нужно; при необходимости добавить выбор транспорта в
   [`src/index.ts`](src/index.ts).

## Ограничения

- `compose_logs` не поддерживает follow: длительный поток ограничен таймаутом операции.
- Произвольные флаги compose не принимаются: только параметры, объявленные в схеме инструмента.
- `compose_exec` по умолчанию выключен.

# План: MCP-сервер для работы с docker-compose

## 1. Цель

Разработать локальный MCP-сервер на TypeScript/Node.js, который предоставляет инструменты управления
проектами `docker compose` (`ps`, `config`, `up`, `down`, `stop`, `build`, `pull`, `restart`, `logs`, `exec`)
с жёстким ограничением разрешённых директорий и защитой от опасных аргументов.

Ключевое архитектурное требование: **ядро отделено от транспорта**, чтобы позже можно было добавить
любой транспорт (HTTP/SSE, WebSocket, CLI) без изменения доменной логики и тестов.

## 2. Архитектура

```mermaid
flowchart TD
    A[MCP client] --> B[transport stdio]
    A2[remote client later] --> B2[transport http]
    B --> C[tool registry]
    B2 --> C
    C --> D[core operations]
    D --> E[path guard]
    D --> F[arg guard]
    D --> G[process runner]
    G --> H[docker compose CLI]
    D --> I[compose file parser]
    E --> J[allowed roots config]
    F --> K[operation policies]
```

Слои:

| Слой | Ответственность | Зависимости |
|---|---|---|
| `core` | доменные операции, валидация, запуск процессов, парсинг | только Node.js stdlib + `zod` + `yaml` |
| `server` | декларативный реестр инструментов, адаптер к MCP SDK | `core`, `@modelcontextprotocol/sdk` |
| `transports` | stdio (сейчас), HTTP/SSE (позже) | `server` |

Правило: в `core/` **не допускается** импорт из `@modelcontextprotocol/sdk`.

Реестр инструментов — массив объектов:

```ts
interface ToolDefinition<TSchema extends z.ZodType> {
  name: string
  description: string
  schema: TSchema
  handler: (args: z.infer<TSchema>, ctx: CoreContext) => Promise<OperationResult>
}
```

Любой транспорт получает этот массив и регистрирует его своим способом. Тесты ядра и инструментов
не зависят от транспорта.

## 3. Структура проекта

```
docker-compose-mcp/
├── package.json                  # type: module, bin, scripts build/test/lint
├── tsconfig.json                 # NodeNext, strict
├── vitest.config.ts
├── PLAN.md
├── README.md
├── src/
│   ├── core/
│   │   ├── types.ts              # ToolDefinition, OperationResult, CommandResult, ProjectRef
│   │   ├── errors.ts             # PathNotAllowed, ProjectNotFound, GuardViolation, CommandFailed, CommandTimeout
│   │   ├── config.ts             # загрузка env + JSON-конфига, дефолты, валидация
│   │   ├── pathGuard.ts          # realpath, allowlist, защита от .. и симлинков
│   │   ├── argGuard.ts           # имена сервисов/проектов, запрещённые флаги
│   │   ├── runner.ts             # ProcessRunner (интерфейс) + SpawnProcessRunner
│   │   ├── composeFile.ts        # поиск compose.yaml, чтение, парсинг YAML
│   │   ├── operations/
│   │   │   ├── listProjects.ts
│   │   │   ├── ps.ts
│   │   │   ├── config.ts
│   │   │   ├── up.ts
│   │   │   ├── down.ts
│   │   │   ├── stop.ts
│   │   │   ├── build.ts
│   │   │   ├── pull.ts
│   │   │   ├── restart.ts
│   │   │   ├── logs.ts
│   │   │   └── exec.ts
│   │   └── index.ts              # публичный API ядра
│   ├── server/
│   │   ├── toolRegistry.ts       # декларативные инструменты + zod-схемы
│   │   └── mcpAdapter.ts         # регистрация реестра в McpServer
│   ├── transports/
│   │   └── stdio.ts              # точка входа stdio
│   ├── dev/
│   │   └── coreCli.ts            # ручной вызов ядра из терминала, вне MCP
│   └── index.ts                  # выбор транспорта по env/аргументу
├── test/
│   ├── unit/                     # guards, builders, parsers, fake runner
│   ├── integration/              # под флагом DOCKER_TESTS=1
│   └── fixtures/compose/         # alpine + sleep проект
└── dist/                         # результат сборки
```

## 4. Модель безопасности

1. **Никакого shell.** Только `spawn(dockerBinary, ['compose', ...args], { shell: false })`.
   Пользовательские строки никогда не склеиваются в командную строку.
2. **Белый список флагов.** Аргументы строятся из типизированных полей операции. Массив
   `extraArgs` не поддерживается. Запрещены: `--privileged`, `--pid=host`, `--userns=host`,
   `--ipc=host`, монтирование `/` и `C:\`, `--project-directory` вне allowlist.
3. **Ограничение путей.** `allowedRoots` из конфига. Каталог проекта и compose-файл после
   `realpath` обязаны лежать внутри одного из корней. Проверка через `path.relative` с учётом
   регистронезависимости Windows; симлинк-выход за корень отклоняется.
4. **Проекты адресуются по имени, а не по произвольному пути.** Проект либо объявлен в конфиге,
   либо найден сканированием `allowedRoots` на `compose.yaml` / `compose.yml` /
   `docker-compose.yml` / `docker-compose.yaml`.
5. **Гейты на операции.** `allowExec` и `allowDestructive` по умолчанию `false`.
   `exec` требует `allowExec`; `down --volumes` и удаление образов требуют `allowDestructive`.
6. **Валидация идентификаторов.** Имя сервиса и проекта: `^[a-zA-Z0-9][a-zA-Z0-9._-]*$`.
7. **exec без shell.** Команда передаётся массивом аргументов; флаги `--privileged`,
   `--user root`, `--pid=host` блокируются политикой.
8. **Логирование только в stderr.** `stdout` занят JSON-RPC; попадание любого `console.log`
   в stdout считается дефектом и покрывается тестом. Вызовы инструментов логируются на уровне
   `server` (`tool.<name> start|success|error`), операции ядра не логируют. Секреты в аргументах
   маскируются, команда `compose_exec` раскрывается только на уровне `debug`.

## 5. Исполнение команд

- Интерфейс `ProcessRunner`:

```ts
interface ProcessRunner {
  run(input: {
    command: string
    args: string[]
    cwd: string
    timeoutMs: number
    maxOutputBytes: number
    signal?: AbortSignal
  }): Promise<CommandResult>
}

interface CommandResult {
  exitCode: number | null
  stdout: string
  stderr: string
  durationMs: number
  truncated: boolean
  timedOut: boolean
}
```

- Реализация на `spawn` с `shell: false`, сбором stdout/stderr с лимитом буфера.
- Таймаут на операцию: `ps`/`config` короче, `build`/`up` длиннее; значения из конфига.
- При таймауте и при `AbortSignal` — убийство дерева процессов: `taskkill /PID <pid> /T /F`
  на Windows, `process.kill(-pid, 'SIGKILL')` на POSIX.
- `logs` по умолчанию `--tail 200` без follow; follow-режим ограничен максимальным временем.

## 6. Инструменты MCP

| Инструмент | Параметры | Примечание |
|---|---|---|
| `compose_list_projects` | — | сканирование allowlist, возвращает имена и пути |
| `compose_ps` | `project`, `all?` | `--format json`, парсинг в объекты |
| `compose_config` | `project`, `services?` | `--format json`, разрешённая конфигурация |
| `compose_up` | `project`, `services?`, `detach?`, `build?`, `removeOrphans?` | по умолчанию `--detach` |
| `compose_down` | `project`, `removeVolumes?`, `removeImages?` | `removeVolumes` под `allowDestructive` |
| `compose_stop` | `project`, `services?`, `removeContainers?` | `stop`; с `removeContainers` — `rm --stop --force` под `allowDestructive` и с явным `services` |
| `compose_build` | `project`, `services?`, `noCache?` | длинный таймаут |
| `compose_pull` | `project`, `services?` | |
| `compose_restart` | `project`, `services?` | |
| `compose_logs` | `project`, `services?`, `tail?`, `since?`, `timestamps?` | без follow по умолчанию |
| `compose_exec` | `project`, `service`, `command: string[]`, `workdir?` | под `allowExec`, без shell |

Ресурсы (опционально, вторым этапом):

- `compose://{project}/file` — текст compose-файла;
- `compose://{project}/config` — разрешённая конфигурация в JSON.

## 7. Конфигурация

Env-переменные и/или JSON-файл, путь к которому задаётся `COMPOSE_MCP_CONFIG`:

| Параметр | Env | По умолчанию |
|---|---|---|
| разрешённые корни | `COMPOSE_MCP_ALLOWED_ROOTS` (разделитель `;`) | каталог рабочего пространства |
| объявленные проекты | `COMPOSE_MCP_PROJECTS` (JSON) | пусто |
| короткий таймаут, `ps`/`config` | `COMPOSE_MCP_SHORT_TIMEOUT_MS` | 30000 |
| таймаут по умолчанию | `COMPOSE_MCP_TIMEOUT_MS` | 120000 |
| длинный таймаут, `up`/`build` | `COMPOSE_MCP_LONG_TIMEOUT_MS` | 900000 |
| лимит вывода | `COMPOSE_MCP_MAX_OUTPUT_BYTES` | 1048576 |
| разрешить exec | `COMPOSE_MCP_ALLOW_EXEC` | false |
| разрешить разрушающие | `COMPOSE_MCP_ALLOW_DESTRUCTIVE` | false |
| бинарник docker | `COMPOSE_MCP_DOCKER_BIN` | `docker` |
| tail логов по умолчанию | `COMPOSE_MCP_LOGS_DEFAULT_TAIL` | 200 |
| максимальный tail логов | `COMPOSE_MCP_LOGS_MAX_TAIL` | 5000 |

Те же значения можно задать в JSON-конфиге полями `shortTimeoutMs`, `longTimeoutMs`,
`logsDefaultTail`, `logsMaxTail`.

## 8. Тестирование

- **Юнит-тесты** на фейковом `ProcessRunner`: `pathGuard` (вложенность, `..`, симлинки, регистр
  Windows), `argGuard` (имена сервисов, запрещённые флаги), построители аргументов каждой
  операции, парсинг `ps`/`config`, обработка таймаута и усечения вывода, отсутствие записи в stdout.
- **Интеграционные тесты** под флагом `DOCKER_TESTS=1` на fixture-проекте `alpine` + `sleep`:
  `config`, `up -d`, `ps`, `logs`, `restart`, `exec`, `down`.
- Проверка, что при отсутствии Docker сервер стартует и возвращает понятную ошибку
  `DockerUnavailable`, а не падает.

## 9. Dev CLI для ручной проверки ядра

Ядро можно проверить без MCP-клиента через тонкую обёртку `src/dev/coreCli.ts`. Она лежит вне
`src/core/`, использует только публичный API ядра, печатает JSON-результат и типизированные коды
ошибок вместо стектрейсов.

```bash
npm run build
npm run core:cli -- list-projects
npm run core:cli -- ps --project demo --all
npm run core:cli -- config --project demo
npm run core:cli -- up --project demo
npm run core:cli -- logs --project demo --tail 50
npm run core:cli -- restart --project demo
npm run core:cli -- stop --project demo --services db --remove-containers
npm run core:cli -- down --project demo
```

Негативные сценарии, проверяемые вручную:

```bash
npm run core:cli -- ps --project missing                     # PROJECT_NOT_FOUND
npm run core:cli -- ps --project demo --file ../..           # PATH_NOT_ALLOWED
npm run core:cli -- exec --project demo --service web -- echo hi  # EXEC_DISABLED при allowExec=false
```

Скрипт `core:cli` в `package.json` запускает `node dist/dev/coreCli.js`. Dev CLI не регистрируется
как MCP-инструмент и не влияет на работу транспорта.

## 10. Установка и подключение

1. `npm install && npm run build`.
2. Проверить ядро из терминала: `npm run core:cli -- list-projects`, затем
   `npm run core:cli -- ps --project <name>`.
3. Добавить сервер в `%APPDATA%\roo-code\settings\mcp_settings.json`:

```json
{
  "mcpServers": {
    "docker-compose": {
      "command": "node",
      "args": ["c:/gh/docker-compose-mcp/dist/transports/stdio.js"],
      "env": {
        "COMPOSE_MCP_ALLOWED_ROOTS": "c:/gh",
        "COMPOSE_MCP_ALLOW_EXEC": "false",
        "COMPOSE_MCP_ALLOW_DESTRUCTIVE": "false"
      },
      "disabled": false,
      "alwaysAllow": [],
      "disabledTools": []
    }
  }
}
```

4. Перезапустить MCP-серверы и проверить инструменты на тестовом compose-проекте.

## 11. Чек-лист работ

- [x] Инициализировать проект: `package.json` с `type: module`, `tsconfig`, `vitest`, зависимости `@modelcontextprotocol/sdk`, `zod`, `yaml`
- [x] Описать типы ядра и иерархию ошибок в `src/core/types.ts` и `src/core/errors.ts`
- [x] Реализовать загрузку конфигурации из env и JSON-файла с валидацией и значениями по умолчанию
- [x] Реализовать `pathGuard`: `realpath`, проверка вхождения в `allowedRoots`, защита от симлинков и регистра Windows
- [x] Реализовать `argGuard` и построители аргументов для каждой операции с белым списком флагов
- [x] Реализовать `ProcessRunner` на `spawn` без shell: таймауты, `AbortSignal`, kill дерева процессов, лимит вывода
- [x] Реализовать операции ядра: `listProjects`, `ps`, `config`, `up`, `down`, `build`, `pull`, `restart`, `logs`, `exec`
- [x] Реализовать поиск и парсинг compose-файла для ресурсов и валидации сервисов
- [x] Реализовать декларативный `toolRegistry` с zod-схемами и обработчиками
- [x] Реализовать MCP-адаптер и stdio-транспорт с точкой входа и логированием только в stderr
- [x] Реализовать dev CLI `src/dev/coreCli.ts` и npm-скрипт `core:cli` для ручной проверки ядра
- [x] Написать юнит-тесты на guards, построители аргументов и парсеры с фейковым runner
- [x] Написать интеграционные тесты на fixture-проекте под флагом `DOCKER_TESTS`
- [x] Собрать проект, проверить запуск сервера и ручной вызов инструментов
- [x] Добавить сервер в `mcp_settings.json` с `disabled: false`, `alwaysAllow: []`, `disabledTools: []`
- [x] Добавить операцию `compose_stop`: остановка сервисов и удаление контейнеров под `allowDestructive`
- [x] Подготовить `README.md`: инструменты, конфигурация, модель безопасности, подключение других транспортов

# WORKLOG

Фактическое время выполнения по пунктам [`PLAN.md`](PLAN.md). Записи только добавляются.

| Пункт | Начало, ISO 8601 | Окончание, ISO 8601 | Длительность | Примечание |
|---|---|---|---|---|
| Создать `PLAN.md` с архитектурой и чек-листом | approx | 2026-11-23T19:04:45Z | ~3m | Точный момент начала не фиксировался |
| Создать `AGENTS.md` с правилами для агентов | approx | 2026-11-23T19:06:47Z | ~2m | Точный момент начала не фиксировался |
| Добавить в `PLAN.md` раздел про dev CLI | 2026-11-23T19:08:21Z | 2026-11-23T19:10:45Z | 2m | |
| Добавить в `AGENTS.md` учёт времени по пунктам | 2026-11-23T19:12:25Z | 2026-11-23T19:13:03Z | 1m | |
| Каркас проекта и вертикальный срез `compose_ps` + dev CLI | 2026-11-23T19:13:49Z | 2026-11-23T19:28:36Z | 15m | Пауза около 7m на переключение Node.js с 16 на 24; итого чистой работы ~8m |
| Исправление зависимостей после среза | 2026-11-23T19:28:36Z | 2026-11-23T19:30:23Z | 2m | Обновлён zod до 4.6.7 из-за advisory; vitest 4/5 не запускаются в окружении, зафиксирована рабочая 3.2.7. `npm audit --omit=dev` чистый, dev-зависимость vitest имеет известные advisory |
| Остальные операции ядра и расширение dev CLI | 2026-11-23T19:41:17Z | 2026-11-23T19:47:39Z | 6m | Проверено на реальном Docker: list-projects, config, up, ps, logs, restart, pull, build, exec, down; гейты allowExec и allowDestructive |
| Бэклог: tool registry, MCP-адаптер, stdio, ресурсы, интеграционные тесты, установка и README | 2026-11-23T19:50:58Z | 2026-11-23T20:22:52Z | 32m | 127 юнит-тестов и 5 интеграционных зелёные; stdio-смоук вернул 10 инструментов и ресурс compose://fixture/file; сервер добавлен в mcp_settings.json текущего расширения |
| Перечисление ресурсов в resources/list | 2026-11-23T20:22:52Z | 2026-11-23T20:24:22Z | 2m | Добавлен list-callback для compose://{project}/file и compose://{project}/config, включая проекты из конфигурации |
| Локальная настройка ручной проверки через `core:cli` | 2026-11-28T08:35:02Z | 2026-11-28T08:38:28Z | ~3m | Добавлены `compose-mcp.local.json` и `scripts/core-cli.mjs`; `core:cli` автоматически собирает `dist` и подхватывает локальный конфиг. Проверены list-projects, config, up, ps, logs, exec, restart, down на fixture; `npm run build` и 127 юнит-тестов зелёные |
| Логирование вызовов инструментов | 2026-11-28T10:51:15Z | 2026-11-28T11:06:00Z | ~15m | План в [`plans/2026-11-28-tool-call-logging.md`](plans/2026-11-28-tool-call-logging.md). Логирование в `mcpAdapter` + `toolLogging`: `tool.<name> start/success/error`, маскирование секретов, `exec` скрыт на `info`; уровни через `COMPOSE_MCP_LOG_LEVEL`. `npm run build` и 148 юнит-тестов зелёные |
| Операция `compose_stop` (остановка сервисов и удаление контейнеров) | 2026-11-28T11:19:57Z | 2026-11-28T11:24:30Z | ~5m | План в [`plans/2026-11-28-compose-stop.md`](plans/2026-11-28-compose-stop.md). Новый [`src/core/operations/stop.ts`](src/core/operations/stop.ts): `stop` и `rm --stop --force`; удаление под `allowDestructive` и только с явным `services`. Добавлены инструмент `compose_stop`, команда dev CLI `stop --remove-containers`, 9 юнит-тестов. `npm run build` и 157 юнит-тестов зелёные. Реально выполнено на `typeorm-express-typescript`: контейнер `db_boilerplate` (сервис `db_postgres`) остановлен и удалён, `compose_ps --all` его больше не показывает |
| Скрипт `scripts/mcp-call.mjs` и демонстрация логирования | 2026-11-28T11:27:08Z | 2026-11-28T11:28:22Z | ~1m | Скрипт вызывает инструмент через stdio и печатает stderr сервера. Через него показаны `tool.compose_up start/success` и `tool.compose_stop error` (`DESTRUCTIVE_DISABLED`). Параллельно `compose_up` для `typeorm-express-typescript`/`db_postgres` вызван из IDE-чата — контейнер `db_boilerplate` создан и запущен |

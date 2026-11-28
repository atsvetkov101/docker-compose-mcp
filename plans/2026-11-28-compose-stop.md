# План: инструмент `compose_stop` (остановка сервисов и удаление контейнеров)

## 1. Запрос

Пользователь попросил «через docker-compose для проекта typeorm-express-typescript остановить сервис
db_boilerplate с удалением контейнера».

Проверка окружения показала:

- проект `typeorm-express-typescript` найден в `allowedRoots` (`C:\gh\typeorm-express-typescript`);
- `db_boilerplate` — это **имя контейнера** (`container_name`), а имя сервиса — `db_postgres`
  (`docker-compose.yml`, сервис `db_postgres`, `container_name: 'db_boilerplate'`);
- в текущем наборе инструментов (`compose_list_projects`, `compose_ps`, `compose_config`,
  `compose_up`, `compose_down`, `compose_build`, `compose_pull`, `compose_restart`,
  `compose_logs`, `compose_exec`) **нет** операции остановки отдельного сервиса: `compose_down`
  удаляет контейнеры всего проекта, `compose_restart` перезапускает сервис.

Вывод: для точного выполнения запроса нужен новый инструмент `compose_stop`.

## 2. Семантика операции

`docker compose stop <services...>` останавливает контейнеры, но не удаляет их.

`docker compose rm --stop --force <services...>` останавливает и удаляет контейнеры выбранных
сервисов — это ровно то, что просил пользователь.

Поэтому инструмент `compose_stop` получает параметры:

| Параметр | Тип | Обязательность | Смысл |
|---|---|---|---|
| `project` | `string` | да | имя проекта compose |
| `services` | `string[]` | нет | список сервисов |
| `removeContainers` | `boolean` | нет | `true` — `rm --stop --force` вместо `stop` |

Правила безопасности:

1. `removeContainers: true` требует `allowDestructive` (удаление контейнера уничтожает его
   анонимные тома и состояние) — иначе `DESTRUCTIVE_DISABLED`.
2. `removeContainers: true` требует **явного непустого** списка `services`: без него
   `docker compose rm --stop --force` удалил бы контейнеры всего проекта, что дублирует
   `compose_down` и слишком легко приводит к потере состояния. Иначе `GUARD_VIOLATION`.
3. Имена сервисов проходят `argGuard.assertServiceList` и проверку существования в compose-файле
   (`assertServicesExist`).
4. Аргументы собираются только из белого списка флагов, `shell: false`, никакого passthrough.
5. Таймаут — `defaultTimeoutMs`, лимит вывода — `maxOutputBytes` из конфига.

Итоговые команды:

```
docker compose stop [services...]
docker compose rm --stop --force [services...]
```

## 3. Изменения в коде

| Файл | Изменение |
|---|---|
| `src/core/operations/stop.ts` | новый файл: `StopParams`, `buildStopArgs`, `stopForProject`, `stop` |
| `src/core/index.ts` | экспорт операции и типов |
| `src/server/toolRegistry.ts` | декларация `compose_stop` с zod-схемой |
| `src/dev/coreCli.ts` | команда `stop` с флагом `--remove-containers` и строка в usage |
| `test/unit/operations.test.ts` | тесты построителя аргументов, гейта `allowDestructive`, обязательных `services`, таймаута |
| `test/unit/toolRegistry.test.ts` | `compose_stop` в ожидаемом наборе, проверка схемы |
| `README.md` | строка в таблице инструментов и примеры dev CLI |
| `PLAN.md` | таблица инструментов и чек-лист |
| `WORKLOG.md` | запись о выполненном пункте |

## 4. Проверка

1. `npm run build`.
2. `npm test` (юнит-тесты, Docker не нужен).
3. Реальное выполнение на проекте `typeorm-express-typescript`:
   `stop --project typeorm-express-typescript --services db_postgres --remove-containers`
   с `COMPOSE_MCP_ALLOW_DESTRUCTIVE=true` на один запуск.
4. Контроль через `compose_ps`: контейнер `db_boilerplate` отсутствует.

## 5. Почему не `compose_down`

`compose_down` останавливает и удаляет **все** контейнеры проекта. В проекте есть ещё
`be_boilerplate` (запущен) и `be_boilerplate_test` (остановлен) — запрос просил только
`db_boilerplate`, поэтому `down` не подходит.

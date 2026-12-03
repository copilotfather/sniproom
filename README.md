# Sniproom

Pastebin-style сервис для обмена кодом в локальной сети. React, TypeScript, Cloudflare Worker и D1-совместимая база.

## Запуск локально

Требуется Node.js 22.13 или новее.

```sh
npm ci
npm run build
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --file drizzle/0000_curly_lilith.sql
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --file drizzle/0001_rare_shiver_man.sql
npm start
```

SQL миграции применяются один раз к новой локальной базе. Затем открой http://127.0.0.1:8787.

## Возможности

- Публичные и скрытые по ссылке сниппеты
- Подсветка синтаксиса и форматирование кода
- Поиск, срок хранения, копирование и удаление по секретному токену
- HTTP API по адресу `/api/pastes`

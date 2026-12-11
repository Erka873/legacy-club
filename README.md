# Legacy Club — сайт + PostgreSQL (pgAdmin 4) + чат-помощник

## Запуск
1. Нужен **PostgreSQL**. Если его нет: https://www.postgresql.org/download/windows/ → установщик ставит сразу PostgreSQL и pgAdmin 4.
   Запомните **пароль пользователя postgres** и порт (обычно 5432).
2. Откройте папку в VS Code, откройте файл **`.env`** и впишите пароль: `PGPASSWORD=ваш_пароль`.
3. Терминал: `npm install` (докачает библиотеку pg), затем `npm start`.
   Сервер сам создаст базу **legacy_club**, таблицы и данные. Сайт: http://localhost:3000

## Как увидеть базу в pgAdmin 4
Servers → PostgreSQL (введите пароль) → Databases → **legacy_club** (если нет — правый клик по Databases → Refresh) →
Schemas → public → Tables. Правый клик по таблице → View/Edit Data → All Rows.

## Таблицы
zones, games, promos — тарифы, игры, акции сайта · bookings — заявки с формы · faq — ответы помощника ·
chat_sessions и chat_messages — все диалоги чата · staff и tournaments — примеры данных клуба · meta — служебная.

## Чат-помощник (кнопка справа внизу)
- Без ключа отвечает по таблице **faq** (цены берёт из zones, они всегда актуальны).
- С ключом Anthropic API (в `.env`, строка ANTHROPIC_API_KEY=) отвечает настоящий ИИ Claude, зная ваши зоны, цены и акции. Ключ платный, держите его в секрете.
- Чтобы научить помощника новому ответу, добавьте строку в таблицу faq (в pgAdmin или в seed.js).

## Файлы
server.js — сервер · seed.js — начальные данные · bot.js — поиск ответа в faq · public/ — страницы · .env — настройки и пароли.
Изменили seed.js? Увеличьте SEED_VERSION в server.js и перезапустите (заявки и чаты сохранятся). Пароль админки — ADMIN_TOKEN в .env.

// Сервер сайта Legacy Club: Express + PostgreSQL. Базу можно смотреть и править в pgAdmin 4.
const express = require('express');
const path = require('path');
const { Pool, Client } = require('pg');
const seed = require('./seed');
const { matchFaq } = require('./bot');

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'admin123';
const AI_KEY = process.env.ANTHROPIC_API_KEY || '';           // ключ включает настоящего ИИ в чате
const AI_MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const SEED_VERSION = 1; // Изменили seed.js? Увеличьте число — зоны, игры, акции и FAQ обновятся (заявки и чаты сохранятся).
const DB_NAME = process.env.PGDATABASE || 'legacy_club';
const cfg = {
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD,
};

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS zones (id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, tagline TEXT, description TEXT, seats INT,
    specs TEXT, perks TEXT, p1 INT, p3 INT, p5 INT, pm INT, pd INT, pn INT);
  CREATE TABLE IF NOT EXISTS games (id SERIAL PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS promos (id SERIAL PRIMARY KEY, icon TEXT, title TEXT NOT NULL, text TEXT);
  CREATE TABLE IF NOT EXISTS faq (id SERIAL PRIMARY KEY, question TEXT NOT NULL, answer TEXT NOT NULL, keywords TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS staff (id SERIAL PRIMARY KEY, full_name TEXT NOT NULL, position TEXT NOT NULL, shift TEXT);
  CREATE TABLE IF NOT EXISTS tournaments (id SERIAL PRIMARY KEY, title TEXT NOT NULL, game TEXT, starts_at TIMESTAMPTZ, prize TEXT, slots INT);
  CREATE TABLE IF NOT EXISTS bookings (id SERIAL PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, zone TEXT NOT NULL,
    visit_date DATE NOT NULL, visit_time TIME NOT NULL, hours INT NOT NULL CHECK (hours BETWEEN 1 AND 12),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS chat_sessions (id UUID PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS chat_messages (id SERIAL PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user','bot')), source TEXT, text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

// ---------- База данных ----------
let pool;
const ph = n => Array.from({ length: n }, (_, i) => '$' + (i + 1)).join(',');
const rows = async (sql, p) => (await pool.query(sql, p)).rows;

async function initDb() {
  if (!cfg.password) throw Object.assign(new Error('NO_PASSWORD'), { code: 'NO_PASSWORD' });
  if (!/^[a-z0-9_]+$/i.test(DB_NAME)) throw new Error('Имя базы может содержать только буквы, цифры и _');

  // 1. Создаём базу legacy_club, если её ещё нет (в кодировке UTF8, чтобы работали русский и эмодзи)
  const admin = new Client({ ...cfg, database: 'postgres' });
  await admin.connect();
  try {
    if (!(await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME])).rowCount) {
      await admin.query(`CREATE DATABASE "${DB_NAME}" ENCODING 'UTF8' TEMPLATE template0`);
      console.log(`Создана база данных "${DB_NAME}"`);
    }
  } finally { await admin.end(); }

  // 2. Подключаемся к ней и создаём таблицы
  pool = new Pool({ ...cfg, database: DB_NAME });
  pool.on('error', e => console.error('Ошибка соединения с БД:', e.message));
  await pool.query(SCHEMA);

  // 3. Заполняем начальными данными (один раз или при смене SEED_VERSION)
  const cur = await pool.query("SELECT value FROM meta WHERE key = 'seed_version'");
  if (!cur.rowCount || Number(cur.rows[0].value) < SEED_VERSION) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('TRUNCATE zones, games, promos, faq, staff, tournaments RESTART IDENTITY');
      for (const z of seed.zones) await c.query(`INSERT INTO zones(name,tagline,description,seats,specs,perks,p1,p3,p5,pm,pd,pn) VALUES (${ph(12)})`, z);
      for (const g of seed.games) await c.query(`INSERT INTO games(title,category) VALUES (${ph(2)})`, g);
      for (const p of seed.promos) await c.query(`INSERT INTO promos(icon,title,text) VALUES (${ph(3)})`, p);
      for (const f of seed.faq) await c.query(`INSERT INTO faq(question,answer,keywords) VALUES (${ph(3)})`, f);
      for (const s of seed.staff) await c.query(`INSERT INTO staff(full_name,position,shift) VALUES (${ph(3)})`, s);
      for (const t of seed.tournaments) await c.query(`INSERT INTO tournaments(title,game,starts_at,prize,slots) VALUES (${ph(5)})`, t);
      await c.query("INSERT INTO meta(key,value) VALUES ('seed_version',$1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [String(SEED_VERSION)]);
      await c.query('COMMIT');
      console.log('База заполнена начальными данными');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
}

// ---------- Чат-помощник ----------
async function faqReply(msg) {
  const f = matchFaq(msg, await rows('SELECT * FROM faq ORDER BY id'));
  if (!f) return 'Пока не нашёл точный ответ. Спросите про цены, зоны, игры, акции или бронирование, либо позвоните: +7 700 000 00 00.';
  if (!f.answer.includes('{{prices}}')) return f.answer;
  const z = await rows('SELECT name, p1, p3 FROM zones ORDER BY id');
  return f.answer.replace('{{prices}}', z.map(x => `${x.name}: ${x.p1} ₸/час, 3 часа — ${x.p3} ₸`).join('\n'));
}

async function askClaude(session) {
  const [zones, promos, faq] = await Promise.all([
    rows('SELECT * FROM zones ORDER BY id'), rows('SELECT title, text FROM promos ORDER BY id'), rows('SELECT question, answer FROM faq ORDER BY id')]);
  const system = `Ты — помощник службы поддержки игрового клуба Legacy Club (Алматы, работает 24/7). Отвечай коротко (до 4 предложений), дружелюбно, на языке клиента.
Используй ТОЛЬКО данные ниже. Если ответа нет, предложи позвонить +7 700 000 00 00 или оставить заявку на сайте. Не выдумывай цены и акции. Бронь делается только через форму на сайте.
ЗОНЫ И ЦЕНЫ (тенге):
${zones.map(z => `${z.name}: ${z.seats} мест. ${z.description} Цены: 1 час ${z.p1}, 3 часа ${z.p3}, 5 часов ${z.p5}, утро ${z.pm}, день ${z.pd}, ночь ${z.pn}.`).join('\n')}
АКЦИИ:
${promos.map(p => `${p.title}: ${p.text}`).join('\n')}
ВОПРОСЫ И ОТВЕТЫ:
${faq.filter(f => !f.answer.includes('{{')).map(f => `${f.question} — ${f.answer}`).join('\n')}`;
  const hist = (await rows('SELECT role, text FROM chat_messages WHERE session_id = $1 ORDER BY id DESC LIMIT 8', [session])).reverse();
  const messages = hist.map(m => ({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.text }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': AI_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: AI_MODEL, max_tokens: 400, system, messages }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error('Claude API: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const text = (await r.json()).content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
  if (!text) throw new Error('пустой ответ');
  return text;
}

// ---------- Сервер ----------
const app = express();
app.use(express.json({ limit: '10kb' }));

// Разрешаем запросы со страниц, открытых локально (Live Server, файл)
app.use('/api', (req, res, next) => {
  const o = req.get('origin');
  if (o && /^(null|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(o)) {
    res.set({ 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'Content-Type, x-admin-token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Ошибка сервера. Подробности в терминале.' }); });

app.get('/api/zones', wrap(async (req, res) => res.json(await rows('SELECT * FROM zones ORDER BY id'))));
app.get('/api/games', wrap(async (req, res) => res.json(await rows('SELECT * FROM games ORDER BY id'))));
app.get('/api/promos', wrap(async (req, res) => res.json(await rows('SELECT * FROM promos ORDER BY id'))));

app.post('/api/bookings', wrap(async (req, res) => {
  const { name, phone, zone, date, time, hours } = req.body || {};
  const h = Number(hours);
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 60)
    return res.status(400).json({ error: 'Введите имя (от 2 символов).' });
  if (typeof phone !== 'string' || !/^[+\d\s()-]{7,20}$/.test(phone))
    return res.status(400).json({ error: 'Проверьте номер телефона.' });
  if (typeof zone !== 'string' || !(await rows('SELECT 1 FROM zones WHERE name = $1', [zone])).length)
    return res.status(400).json({ error: 'Выберите зону.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Number.isInteger(h) || h < 1 || h > 12)
    return res.status(400).json({ error: 'Проверьте дату, время и количество часов.' });
  try {
    const r = await rows('INSERT INTO bookings(name,phone,zone,visit_date,visit_time,hours) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [name.trim(), phone.trim(), zone, date, time, h]);
    res.status(201).json({ id: r[0].id });
  } catch (e) {
    if (String(e.code).startsWith('22')) return res.status(400).json({ error: 'Проверьте дату и время.' });
    throw e;
  }
}));

app.get('/api/bookings', wrap(async (req, res) => {
  if (req.get('x-admin-token') !== ADMIN_TOKEN) return res.status(401).json({ error: 'Неверный пароль' });
  res.json(await rows(`SELECT id, name, phone, zone, to_char(visit_date,'YYYY-MM-DD') AS date, to_char(visit_time,'HH24:MI') AS time,
    hours, to_char(created_at,'YYYY-MM-DD HH24:MI') AS created_at FROM bookings ORDER BY id DESC LIMIT 500`));
}));

const hits = new Map();
const limited = ip => { // не больше 15 сообщений в минуту с одного адреса
  const now = Date.now(); if (hits.size > 5000) hits.clear();
  const a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a); return a.length > 15;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

app.post('/api/chat', wrap(async (req, res) => {
  const { session, message } = req.body || {};
  if (typeof session !== 'string' || !UUID.test(session) || typeof message !== 'string' || !message.trim() || message.length > 500)
    return res.status(400).json({ error: 'Напишите вопрос (до 500 символов).' });
  if (limited(req.ip)) return res.status(429).json({ error: 'Слишком много сообщений. Подождите минуту.' });
  await pool.query('INSERT INTO chat_sessions(id) VALUES ($1) ON CONFLICT DO NOTHING', [session]);
  await pool.query("INSERT INTO chat_messages(session_id, role, text) VALUES ($1,'user',$2)", [session, message.trim()]);
  let reply, source = 'faq';
  if (AI_KEY) {
    try { reply = await askClaude(session); source = 'ai'; }
    catch (e) { console.error('ИИ недоступен, отвечаю по FAQ:', e.message); }
  }
  if (!reply) reply = await faqReply(message);
  await pool.query("INSERT INTO chat_messages(session_id, role, source, text) VALUES ($1,'bot',$2,$3)", [session, source, reply]);
  res.json({ reply, source });
}));

// ---------- Запуск ----------
function dbHelp(e) {
  const code = e.code || (e.errors && e.errors[0] && e.errors[0].code);
  const tips = {
    NO_PASSWORD: 'Не задан пароль PostgreSQL. Откройте файл .env и впишите его в строку PGPASSWORD=',
    '28P01': 'PostgreSQL отклонил пароль. Впишите правильный пароль (его вы задавали при установке PostgreSQL) в файл .env, строка PGPASSWORD=',
    ECONNREFUSED: 'Не удалось подключиться к PostgreSQL. Он не запущен или работает на другом порту. Откройте «Службы» Windows и запустите postgresql-x64-… либо проверьте PGPORT в .env',
    '42501': 'У пользователя PostgreSQL нет прав создавать базу. Используйте PGUSER=postgres',
  };
  console.error('\n❌ ' + (tips[code] || 'Ошибка базы данных.') + '\n   Подробности: ' + e.message + '\n');
}
initDb()
  .then(() => app.listen(PORT, () => console.log(`Сайт запущен: http://localhost:${PORT}  |  ИИ в чате: ${AI_KEY ? 'включён (' + AI_MODEL + ')' : 'выключен, работает FAQ-помощник'}`)))
  .catch(e => { dbHelp(e); process.exit(1); });

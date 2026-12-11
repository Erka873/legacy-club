const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Если страницу открыли не через сервер (Live Server или файл), обращаемся к серверу на порту 3000
const API = (location.protocol === 'file:' || (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '3000')) ? 'http://localhost:3000' : '';
const get = u => fetch(API + u).then(r => { if (!r.ok) throw 0; return r.json(); });
const fmt = n => n.toLocaleString('ru-RU') + ' ₸';

/* ---------- Анимации ---------- */
const nav = $('nav');
addEventListener('scroll', () => nav.classList.toggle('s', scrollY > 30), { passive: true });
$('#burger').onclick = () => $('.links').classList.toggle('open');
document.querySelectorAll('.links a').forEach(a => a.onclick = () => $('.links').classList.remove('open'));

const glow = $('#glow');
addEventListener('pointermove', e => { glow.style.left = e.clientX + 'px'; glow.style.top = e.clientY + 'px'; });

// плавное появление блоков при прокрутке
const rv = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  rv.unobserve(e.target);
  const el = e.target;
  el.classList.add('on');
  setTimeout(() => { el.classList.remove('rv', 'on'); el.style.transitionDelay = ''; }, 1200);
}), { threshold: .15 });
function watch() {
  document.querySelectorAll('.rv:not([data-w])').forEach((el, i) => {
    el.dataset.w = 1; el.style.transitionDelay = (i % 4) * 90 + 'ms'; rv.observe(el);
  });
}
watch();

// счётчики
const co = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  co.unobserve(e.target);
  const el = e.target, n = +el.dataset.n; let t0;
  const f = t => { t0 ??= t; const k = Math.min((t - t0) / 1200, 1); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}));
document.querySelectorAll('[data-n]').forEach(el => co.observe(el));

// наклон карточек за курсором
document.addEventListener('pointermove', e => {
  const c = e.target.closest && e.target.closest('.tilt');
  if (!c || c.classList.contains('rv')) return;
  const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
  c.style.transform = `perspective(800px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-4px)`;
});
document.addEventListener('pointerout', e => {
  const c = e.target.closest && e.target.closest('.tilt');
  if (c && !c.contains(e.relatedTarget)) c.style.transform = '';
});

// «живая» карта зала (декоративная демонстрация)
const seats = $('#seats');
for (let i = 0; i < 24; i++) {
  const s = document.createElement('div');
  s.className = 'seat' + (Math.random() < .45 ? ' f' : '');
  seats.append(s);
}
const cnt = () => $('#free').textContent = seats.querySelectorAll('.f').length;
cnt();
setInterval(() => { seats.children[Math.floor(Math.random() * 24)].classList.toggle('f'); cnt(); }, 1100);

/* ---------- Данные из базы ---------- */
(async () => {
  try {
    const [zones, games, promos] = await Promise.all([get('/api/zones'), get('/api/games'), get('/api/promos')]);

    // тарифы
    const panel = $('#panel');
    const show = z => {
      panel.style.animation = 'none'; panel.offsetHeight; panel.style.animation = '';
      const row = (l, s, p) => `<div class="pr"><span>${l}${s ? `<small>${s}</small>` : ''}</span><b>${fmt(p)}</b></div>`;
      const spec = s => { const i = s.indexOf(':'); return `<div><span>${esc(s.slice(0, i))}</span><b>${esc(s.slice(i + 1))}</b></div>`; };
      panel.innerHTML = `<div>
          <span class="seatsb">Мест: ${esc(z.seats)}</span>
          <h3>${esc(z.name)}</h3><p class="tag">${esc(z.tagline)}</p><p class="mu">${esc(z.description)}</p>
          <div class="chips">${z.perks.split('|').map(s => `<span>✓ ${esc(s)}</span>`).join('')}</div>
        </div>
        <div>${row('1 час', '', z.p1)}${row('3 часа', '', z.p3)}${row('5 часов', '', z.p5)}
          ${row('Утренний пакет', '08:00–11:45', z.pm)}${row('Дневной пакет', '12:00–18:00', z.pd)}${row('Ночной пакет', '22:00–07:45', z.pn)}
          <p class="note">Пакеты на 3 и 5 часов действуют 48 часов с момента покупки. Утренний и ночной — только в день покупки.</p></div>
        <div class="specs">${z.specs.split('|').map(spec).join('')}</div>`;
    };
    $('#tabs').innerHTML = zones.map((z, i) => `<button class="tab${i ? '' : ' on'}" data-i="${i}">${esc(z.name)}</button>`).join('');
    $('#tabs').onclick = e => {
      const b = e.target.closest('.tab'); if (!b) return;
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('on'));
      b.classList.add('on'); show(zones[b.dataset.i]);
    };
    show(zones[0]);
    $('#zoneSel').innerHTML = zones.map(z => `<option>${esc(z.name)}</option>`).join('');

    // игры
    const chip = g => `<span class="g${g.category === 'ps5' ? ' ps' : ''}">${esc(g.title)}</span>`;
    const pc = games.filter(g => g.category === 'pc'), ps = games.filter(g => g.category === 'ps5');
    const fill = (el, list) => { el.innerHTML = (r => r + r)(list.map(chip).join('')); el.style.animationDuration = Math.max(list.length * 1.4, 20) + 's'; };
    fill($('#row1'), pc); fill($('#row2'), ps);

    // акции
    $('#promoGrid').innerHTML = promos.map(p => `<div class="card tilt rv"><div class="ic">${esc(p.icon)}</div><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></div>`).join('');
    watch();
  } catch {
    $('#panel').textContent = 'Не удалось загрузить данные. Запустите сервер командой npm start и откройте http://localhost:3000';
  }
})();

/* ---------- Бронирование ---------- */
$('[name=date]').min = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
$('#bf').addEventListener('submit', async e => {
  e.preventDefault();
  const m = $('#msg'), d = Object.fromEntries(new FormData(e.target));
  m.style.color = ''; m.textContent = 'Отправляем…';
  try {
    const r = await fetch(API + '/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Ошибка отправки');
    m.style.color = '#4ade80'; m.textContent = `Готово! Заявка №${j.id} сохранена. Мы позвоним и подтвердим.`;
    e.target.reset();
  } catch (err) {
    m.style.color = '#f87171'; m.textContent = err.message === 'Failed to fetch' ? 'Сервер не запущен. Запустите: npm start' : err.message;
  }
});

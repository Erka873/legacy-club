// Чат-помощник. Использует $ и API из script.js (он подключён раньше).
(() => {
  const btn = $('#chatBtn'), box = $('#chat'), log = $('#chatLog'), inp = $('#chatI');
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  let sid; try { sid = localStorage.getItem('lc_sid'); if (!sid) localStorage.setItem('lc_sid', sid = uuid()); } catch { sid = uuid(); }

  const add = (text, cls) => { const d = document.createElement('div'); d.className = 'm ' + cls; d.textContent = text; log.append(d); log.scrollTop = log.scrollHeight; return d; };

  async function send(text) {
    text = text.trim(); if (!text) return;
    $('#chatQ').innerHTML = ''; inp.value = '';
    add(text, 'u');
    const t = add('', 'b typing'); t.innerHTML = '<i></i><i></i><i></i>';
    try {
      const r = await fetch(API + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session: sid, message: text }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      t.className = 'm b'; t.textContent = j.reply;
      $('#chatMode').textContent = j.source === 'ai' ? 'ИИ-помощник' : 'помощник';
    } catch (e) {
      t.className = 'm b';
      t.textContent = e.message && e.message !== 'Failed to fetch' ? e.message : 'Не могу связаться с сервером. Позвоните нам: +7 700 000 00 00';
    }
    log.scrollTop = log.scrollHeight;
  }

  btn.onclick = () => {
    box.classList.toggle('open');
    if (box.classList.contains('open') && !log.children.length) {
      add('Привет! Я помощник Legacy Club. Спросите про цены, зоны, игры, акции или бронирование.', 'b');
      $('#chatQ').innerHTML = ['Сколько стоит?', 'Как забронировать?', 'Время работы', 'Какие есть игры?'].map(q => `<button type="button">${q}</button>`).join('');
    }
    if (box.classList.contains('open')) inp.focus();
  };
  $('#chatX').onclick = () => box.classList.remove('open');
  $('#chatQ').onclick = e => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); };
  $('#chatF').addEventListener('submit', e => { e.preventDefault(); send(inp.value); });
})();

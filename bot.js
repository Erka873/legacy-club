// Простой помощник: ищет подходящий ответ в таблице faq по ключевым словам
function matchFaq(message, faq) {
  const text = message.toLowerCase().replace(/ё/g, 'е');
  let best = null, bestScore = 0;
  for (const f of faq) {
    const score = f.keywords.split(',').filter(k => k.trim() && text.includes(k.trim())).length;
    if (score > bestScore) { best = f; bestScore = score; }
  }
  return best;
}
module.exports = { matchFaq };

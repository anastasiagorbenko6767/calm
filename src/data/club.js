export const interests = ["Книги", "Музыка", "Кино", "Игры", "Рисование", "Природа", "Спорт", "Путешествия", "Животные", "Фотография"];
export const faces = ["good", "amazing", "okay", "meh", "bad", "awful"];
export const frames = [
  ["mint", "Мята"], ["sky", "Небо"], ["peach", "Персик"],
  ["gold", "Рассвет", "3 фразы дня"], ["lilac", "Сирень", "Создать тест"]
];
export const charms = [
  ["none", "Без украшения"], ["flower", "Ромашка"], ["leaf", "Листочек"],
  ["crown", "Корона", "Пройти «Хор пруда»"], ["stars", "Созвездие", "7 фраз дня"]
];

export function validQuiz(q) {
  const clean = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
  return !!(q && clean(q.title, 80) && Array.isArray(q.results) && q.results.length >= 2 && q.results.length <= 4 &&
    q.results.every(s => clean(s, 220)) && new Set(q.results.map(s=>s.trim())).size === q.results.length &&
    Array.isArray(q.questions) && q.questions.length >= 2 && q.questions.length <= 10 &&
    q.questions.every(row => Array.isArray(row) && row.length === q.results.length+1 &&
      row.every(s=>clean(s,120)) && new Set(row.slice(1).map(s=>s.trim())).size === q.results.length));
}

// Every answer column contributes to one result. In a tie, the latest matching answer wins.
export function outcome(answers) {
  const counts = [0,0,0,0];
  for (const index of answers) counts[index]++;
  return answers.findLast(index => counts[index] === Math.max(...counts));
}

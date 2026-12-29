import {milestones} from "./community.js";
export const interests = ["Книги", "Музыка", "Кино", "Игры", "Рисование", "Природа", "Спорт", "Путешествия", "Животные", "Фотография"];
export const faces = ["good", "amazing", "okay", "meh", "bad", "awful"];
export const halos={orbit:"Орбита",ring:"Кольцо",stars:"Искры",petals:"Лепестки",none:"Без света"};
export const frames = [
  ["mint", "Мята"], ["sky", "Небо"], ["peach", "Персик"],
  ["lagoon","Лагуна"],["rose","Шиповник"],["night","Ночь"],["honey","Мёд"],["berry","Смородина"],
  ["opal","Опал","Победить во всех трёх играх"], ["gold", "Рассвет", "Зайти 3 дня подряд"], ["lilac", "Сирень", "Создать тест"]
];
export const charms = [
  ["none", "Без украшения"], ["flower", "Ромашка"], ["leaf", "Листочек"],
  ["moon","Луна"],["heart","Сердце"],["bow","Бант"],["butterfly","Бабочка"],["mushroom","Гриб"],["sun","Солнце"],
  ["lotus","Лотос","Найти все пары"], ["firefly","Светлячок","Зажечь все огоньки"],
  ["crown", "Корона", "Пройти «Хор пруда»"], ["stars", "Созвездие", "Зайти 7 дней подряд"],
  ...milestones.map(([id,title,goal])=>[id,title,goal])
];

export const covers = {forest:"Роща",dusk:"Закат",lake:"Озеро",mist:"Туман",aurora:"Сияние",lilies:"Кувшинки",ocean:"Прибой",orchard:"Сакура",berry:"Сумерки",mint:"Мята",peaks:"Горы",space:"Космос",sand:"Дюны",rain:"Дождь"};
export const icons = {...Object.fromEntries(milestones.map(([id,,,,,icon])=>[id,icon])),lotus:"🪷",firefly:"💫",flower:"🌼",leaf:"🌱",stars:"✨",crown:"👑",moon:"🌙",heart:"💚",bow:"🎀",butterfly:"🦋",mushroom:"🍄",sun:"☀️"};

// Старые тесты хранили массив строк, где порядок ответов соответствовал результатам.
export function normalizeQuiz(q) {
  return {...q,results:q.results.map(r=>typeof r==="string"?{text:r}:r),
    questions:q.questions.map(row=>Array.isArray(row)?{text:row[0],options:row.slice(1).map((text,result)=>({text,result}))}:row)};
}

const text=(s,n)=>typeof s==="string" && s.trim() && s.length<=n;
const image=s=>s==null || s==="" || (typeof s==="string" && s.length<=200000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s));
const distinct=arr=>new Set(arr.map(x=>JSON.stringify([x.text?.trim()||"",x.image||""]))).size===arr.length;
const item=(x,max)=>x && image(x.image) && (text(x.text,max) || (!!x.image && (x.text==null||x.text==="")));

export function validResults(list){
  return Array.isArray(list) && list.length>=2 && list.every(x=>item(x,400)) && distinct(list);
}
export function validQuestion(row,count){
  return !!(row && text(row.text,240) && image(row.image) && Array.isArray(row.options) && row.options.length>=2 &&
    row.options.every(o=>item(o,160) && Number.isInteger(o.result) && o.result>=0 && o.result<count) && distinct(row.options));
}
export function validQuiz(input) {
  if(!Array.isArray(input?.results)||!Array.isArray(input.questions))return false;
  const q=normalizeQuiz(input);
  return !!(text(q.title,80) && typeof (q.description??"")==="string" && (q.description||"").length<=500 && image(q.cover) &&
    validResults(q.results) && q.questions.length>=2 && q.questions.every(row=>validQuestion(row,q.results.length)));
}

export function outcome(answers) {
  const counts=new Map();
  let best=0, winner;
  for(const index of answers){
    const score=(counts.get(index)||0)+1;
    counts.set(index,score);
    if(score>=best){best=score;winner=index;}
  }
  return winner;
}

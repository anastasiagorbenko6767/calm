import { diaryHandler } from "./telegram-diary.js";
import { randomBytes } from "node:crypto";
import quizzes from "../src/data/quizzes.js";
import { computeResult } from "../src/lib/scoring.js";

const button = (text, callback_data) => ({ text, callback_data });
const catalogButton = button("Пройти тест", "tests");
const chatButton = button("Чат с Квалмом", "chat");
const quizzesBySlug = new Map(quizzes.map((quiz) => [quiz.slug, quiz]));
const sessionLifetime = 60 * 60 * 1000;

export function createTelegramBot({ api, askQualm, link }) {
  const sessions = new Map();
  const menu = [[chatButton, catalogButton]];
  if(link)menu.push([button("Мой дневник","diary"),button("Моя серия","today")],[button("Связать с Calm","link")]);
  const handleDiary=link && diaryHandler({link,send,menu,api});

  async function send(chatId, text, rows = []) {
    let remaining = text;
    while (remaining.length > 4000) {
      const newline = remaining.lastIndexOf("\n", 3999);
      let end = newline > 0 ? newline + 1 : 4000;
      if (/[\uD800-\uDBFF]/.test(remaining[end - 1])) end--;
      await api("sendMessage", { chat_id: chatId, text: remaining.slice(0, end) });
      remaining = remaining.slice(end);
    }
    return api("sendMessage", {
      chat_id: chatId,
      text: remaining,
      ...(rows.length && { reply_markup: { inline_keyboard: rows } }),
    });
  }

  function getSession(userId) {
    const now = Date.now();
    for (const [id, session] of sessions) {
      if (now - session.touchedAt >= sessionLifetime) sessions.delete(id);
    }
    const session = sessions.get(userId) || { history: [], quiz: null };
    session.touchedAt = now;
    sessions.set(userId, session);
    return session;
  }

  function showCatalog(chatId) {
    return send(chatId, "Выберите тест. Ответы и результат появятся в этом чате.", [
      ...quizzes.map((quiz) => [button(quiz.title, `start:${quiz.slug}`)]),
    ]);
  }

  function showQuestion(chatId, progress, intro = "") {
    const { quiz, answers, attempt } = progress;
    const index = answers.length;
    const question = quiz.questions[index];
    return send(chatId, `${intro}Вопрос ${index + 1} из ${quiz.questions.length}\n\n${question.text}`, [
      ...(question.options || quiz.options).map((option) => [
        button(option.label, `answer:${attempt}:${index}:${option.value}`),
      ]),
      [button("Отменить тест", `cancel:${attempt}`)],
    ]);
  }

  function showResult(chatId, { quiz, answers }) {
    const result = computeResult(quiz, answers);
    const details = result.scales
      ? result.scales.map(({ title, percent, text }) => `${title} — ${percent}%\n${text}`)
      : [`${result.score} из ${result.maxScore} баллов\n${result.level.title}`];
    return send(chatId, [
      quiz.title, ...details, result.level.text, quiz.note,
      quiz.safety && answers[quiz.safety.question] > 0 ? quiz.safety.text : "",
      quiz.source?.url ? `Источник: ${quiz.source.url}` : "",
    ].filter(Boolean).join("\n\n"), menu);
  }

  async function callback(query, chatId, session) {
    const [action, value, rawStep, rawAnswer] = (query.data || "").split(":");
    const progress = session.quiz;
    const index = progress?.answers.length;
    const question = progress?.quiz.questions[index];
    const option = (question?.options || progress?.quiz.options || [])
      .find(({ value: answer }) => String(answer) === rawAnswer);
    if ((action === "answer" && (value !== progress?.attempt || rawStep !== String(index) || !option))
        || (action === "cancel" && value !== progress?.attempt)) {
      return api("answerCallbackQuery", { callback_query_id: query.id, text: "Эта кнопка устарела. Откройте /tests." });
    }
    await api("answerCallbackQuery", { callback_query_id: query.id });
    switch (action) {
      case "tests": return showCatalog(chatId);
      case "chat":
        session.quiz = null;
        return send(chatId, "Напишите, о чём хотите поговорить.", menu);
      case "start": {
        const quiz = quizzesBySlug.get(value);
        if (!quiz) return showCatalog(chatId);
        const next = { quiz, attempt: randomBytes(6).toString("hex"), answers: [] };
        await showQuestion(chatId, next, `${quiz.title}\n${quiz.instruction}\n\n`);
        session.quiz = next;
        return;
      }
      case "cancel":
        session.quiz = null;
        return send(chatId, "Тест отменён.", menu);
      case "answer": {
        const next = { ...progress, answers: [...progress.answers, option.value] };
        if (next.answers.length === next.quiz.questions.length) {
          await showResult(chatId, next);
          session.quiz = null;
        } else {
          await showQuestion(chatId, next);
          session.quiz = next;
        }
      }
    }
  }

  return async function handleUpdate(update) {
    const query = update.callback_query;
    const message = query?.message || update.message;
    const user = query?.from || message?.from;
    if (message?.chat?.type !== "private" || !user || user.is_bot) return;
    const chatId = message.chat.id;
    const session = getSession(user.id);
    if(handleDiary && await handleDiary({query,chatId,user,session,message}))return;
    if (query) return callback(query, chatId, session);
    const text = message.text?.trim();
    if (!text) return send(chatId, "Напишите сообщение или выберите действие.", menu);
    const command = text.match(/^\/[a-z_]+/i)?.[0].toLowerCase();
    switch (command) {
      case "/start":
      case "/help":
        return send(chatId, "Я Квалм, помощник Calm. Здесь можно поговорить со мной или пройти тест. Через /link можно подключить дневник Calm, /diary добавляет запись, /today продлевает серию. Отключение — /unlink. Контекст чата и незавершённые тесты временно хранятся на сервере бота. Переписка остаётся в Telegram. /reset сбрасывает контекст бота.", menu);
      case "/tests": return showCatalog(chatId);
      case "/chat":
        session.quiz = null;
        return send(chatId, "Напишите, о чём хотите поговорить.", menu);
      case "/reset":
        sessions.delete(user.id);
        return send(chatId, "Контекст разговора и незавершённый тест сброшены.", menu);
      default:
        if (command) return send(chatId, "Доступные команды: /chat, /tests, /link, /diary, /today, /unlink и /reset.", menu);
    }
    if (session.quiz) return send(chatId, "Выберите вариант под вопросом или вернитесь к чату.", [[chatButton]]);
    if (text.length > 2000) return send(chatId, "Отправьте сообщение длиной до 2000 символов.", menu);
    const result = await askQualm({ message: text, history: session.history });
    await send(chatId, result.reply, menu);
    session.history = [...session.history, { role: "user", text }, { role: "ai", text: result.reply }].slice(-20);
  };
}

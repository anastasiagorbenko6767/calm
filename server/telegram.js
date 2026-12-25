import "./env.js";
import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import { telegramLink } from "./telegram-link.js";
import { setTimeout as sleep } from "node:timers/promises";
import { askQualm, qualmStatus } from "./qualm.js";
import { createTelegramBot } from "./telegram-bot.js";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

async function api(method, payload = {}) {
  let response;
  let data;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(method === "getUpdates" ? 40_000 : 15_000),
    });
    data = await response.json();
  } catch {
    throw new Error(`Telegram недоступен (${method}).`);
  }
  if (!response.ok || !data.ok) {
    const code = data.error_code || response.status;
    throw Object.assign(new Error(`Telegram отклонил ${method} (код ${code}).`), {
      code, retryAfter: data.parameters?.retry_after,
    });
  }
  return data.result;
}

async function main() {
  if (!token || !/^\d+:[\w-]+$/.test(token)) {
    throw new Error("Добавьте действующий TELEGRAM_BOT_TOKEN из @BotFather в файл .env.");
  }
  const identity = await api("getMe");
  const webhook = await api("getWebhookInfo");
  if (webhook.url) throw new Error("У бота настроен webhook. Для этого запуска нужен бот без webhook.");
  await api("setMyCommands", { commands: [
    { command: "start", description: "Открыть меню Calm" },
    { command: "chat", description: "Поговорить с Квалмом" },
    { command: "tests", description: "Пройти психологический тест" },
    { command: "link", description: "Связать с профилем Calm" },
    { command: "diary", description: "Отметить настроение и добавить запись" },
    { command: "today", description: "Продлить серию посещений" },
    { command: "unlink", description: "Отключить профиль Calm" },
    { command: "reset", description: "Сбросить контекст и незавершённый тест" },
  ] });

  const db=new Database(fileURLToPath(new URL("./data.db",import.meta.url)));
  db.pragma("foreign_keys = ON");
  const handleUpdate = createTelegramBot({ api, askQualm, link:telegramLink(db) });
  console.log(`Telegram-бот запущен: @${identity.username}`);
  if (!qualmStatus().online) console.log("Ключ нейросети не настроен. Квалм отвечает в офлайн-режиме.");

  let offset = 0;
  while (true) {
    let updates;
    try {
      updates = await api("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] });
    } catch (error) {
      if (error.code === 409) throw new Error("Telegram отклонил подключение. Проверьте, что запущен только один экземпляр бота.");
      if (error.code === 401) throw error;
      console.error(error.message);
      await sleep(error.retryAfter ? error.retryAfter * 1000 : 3000);
      continue;
    }

    // Сохраняем порядок событий одного пользователя, не блокируя остальных запросом к модели.
    const queues = new Map();
    for (const update of updates) {
      offset = Math.max(offset, update.update_id + 1);
      const userId = update.callback_query?.from?.id ?? update.message?.from?.id;
      const previous = queues.get(userId) || Promise.resolve();
      queues.set(userId, previous.then(() => handleUpdate(update)).catch(() => {
        console.error(`Не удалось обработать обновление Telegram ${update.update_id}.`);
      }));
    }
    await Promise.all(queues.values());
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

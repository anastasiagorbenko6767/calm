import {bookRoutes} from "./books.js";
import { linkRoutes } from "./telegram-link.js";
import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { moods } from "../src/data/moods.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const lifetime = 10 * 60_000;
const pinPattern = /^\d{4}$/;
const moodIds = new Set(moods.map((mood) => mood.id));

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function createJournal(db, requireAccount, hashPassword, checkPassword, isLimited, registerHit) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS journal_pins (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      pin_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      blocked_until INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS journal_unlocks (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS journal_entries (
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      mood TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (account_id, day)
    );
  `);
  const router = Router();
  router.use(requireAccount, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const getPin = db.prepare("SELECT * FROM journal_pins WHERE account_id = ?");
  const createPin = db.prepare("INSERT OR IGNORE INTO journal_pins (account_id, pin_hash) VALUES (?, ?)");
  const attempt = db.prepare("UPDATE journal_pins SET attempts = ?, blocked_until = ? WHERE account_id = ?");
  const getUnlock = db.prepare("SELECT 1 FROM journal_unlocks WHERE token_hash = ? AND account_id = ? AND session_hash = ? AND expires_at > ?");
  const deleteUnlock = db.prepare("DELETE FROM journal_unlocks WHERE token_hash = ? AND account_id = ? AND session_hash = ?");
  const list = db.prepare("SELECT day, mood, note FROM journal_entries WHERE account_id = ? AND day LIKE ? ORDER BY day");
  const save = db.prepare(`
    INSERT INTO journal_entries (account_id, day, mood, note) VALUES (?, ?, ?, ?)
    ON CONFLICT(account_id, day) DO UPDATE SET mood = excluded.mood, note = excluded.note
  `);
  const remove = db.prepare("DELETE FROM journal_entries WHERE account_id = ? AND day = ?");

  // A Telegram message may have been appended since the calendar was opened.
  const currentEntry=db.prepare("SELECT mood,note FROM journal_entries WHERE account_id=? AND day=?");
  const changeEntry=db.transaction((id,body,deleting)=>{
    if(Object.hasOwn(body,"previous")){
      const current=currentEntry.get(id,body.day);
      if(current?.note!==body.previous?.note || current?.mood!==body.previous?.mood)return false;
    }
    if(deleting)remove.run(id,body.day);
    else save.run(id,body.day,body.mood,body.note);
    return true;
  });
  const conflict=res=>res.status(409).json({error:"Запись уже изменилась в Telegram или на другом устройстве. Скопируй свой текст и открой дневник заново."});

  function grant(req, res) {
    const token = randomBytes(32).toString("hex");
    const expiresAt = Date.now() + lifetime;
    db.prepare("DELETE FROM journal_unlocks WHERE expires_at <= ? OR session_hash = ?").run(Date.now(), req.sessionHash);
    db.prepare("INSERT INTO journal_unlocks VALUES (?, ?, ?, ?)").run(hash(token), req.account.id, req.sessionHash, expiresAt);
    res.json({ token, expiresAt });
  }

  function requireUnlock(req, res, next) {
    const token = req.body?.token;
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)
        || !getUnlock.get(hash(token), req.account.id, req.sessionHash, Date.now())) {
      return res.status(403).json({ error: "Дневник заблокирован. Введите PIN-код." });
    }
    next();
  }

  bookRoutes(router,db,requireUnlock);
  router.post("/books/renew",requireUnlock,(req,res)=>{
    db.prepare("UPDATE journal_unlocks SET expires_at=? WHERE token_hash=?").run(Date.now()+lifetime,hash(req.body.token));
    res.json({ttl:lifetime});
  });
  linkRoutes(router,db,requireUnlock);
  router.get("/status", (req, res) => res.json({ configured: !!getPin.get(req.account.id) }));
  router.post("/setup", async (req, res) => {
    const { pin } = req.body || {};
    if (typeof pin !== "string" || !pinPattern.test(pin)) return res.status(400).json({ error: "Введите ровно четыре цифры." });
    if (getPin.get(req.account.id)) return res.status(409).json({ error: "PIN-код уже установлен." });
    const pinHash = await hashPassword(pin);
    if (!createPin.run(req.account.id, pinHash).changes) return res.status(409).json({ error: "PIN-код уже установлен." });
    grant(req, res);
  });
  router.post("/unlock", async (req, res) => {
    const { pin } = req.body || {};
    if (typeof pin !== "string" || !pinPattern.test(pin)) return res.status(400).json({ error: "Введите ровно четыре цифры." });
    const record = getPin.get(req.account.id);
    if (!record) return res.status(409).json({ error: "Сначала создайте PIN-код." });
    const now = Date.now();
    if (record.blocked_until > now) return res.status(429).json({ error: "Слишком много попыток. Попробуйте через 15 минут." });
    const count = (record.blocked_until ? 0 : record.attempts) + 1;
    attempt.run(count, count >= 5 ? now + 15 * 60_000 : 0, req.account.id);
    if (!(await checkPassword(pin, record.pin_hash))) return res.status(401).json({ error: "Неверный PIN-код." });
    if (getPin.get(req.account.id)?.pin_hash !== record.pin_hash) return res.status(409).json({ error: "PIN-код изменился. Попробуйте снова." });
    attempt.run(0, 0, req.account.id);
    grant(req, res);
  });
  router.post("/lock", (req, res) => {
    if (typeof req.body?.token === "string") deleteUnlock.run(hash(req.body.token), req.account.id, req.sessionHash);
    res.status(204).end();
  });
  router.post("/reset-pin", async (req, res) => {
    const { pin, password } = req.body || {};
    if (typeof pin !== "string" || !pinPattern.test(pin) || typeof password !== "string" || password.length > 200) {
      return res.status(400).json({ error: "Введите пароль аккаунта и новый PIN из четырёх цифр." });
    }
    const key = `journal-reset|${req.account.id}`;
    if (isLimited(key, 5, 15 * 60_000)) return res.status(429).json({ error: "Слишком много попыток. Попробуйте через 15 минут." });
    registerHit(key, 15 * 60_000);
    if (!getPin.get(req.account.id)) return res.status(409).json({ error: "Сначала создайте PIN-код." });
    if (!(await checkPassword(password, req.account.password_hash))) return res.status(401).json({ error: "Неверный пароль аккаунта." });
    const pinHash = await hashPassword(pin);
    db.transaction(() => {
      db.prepare("UPDATE journal_pins SET pin_hash = ?, attempts = 0, blocked_until = 0 WHERE account_id = ?").run(pinHash, req.account.id);
      db.prepare("DELETE FROM journal_unlocks WHERE account_id = ?").run(req.account.id);
    })();
    grant(req, res);
  });
  router.post("/entries", requireUnlock, (req, res) => {
    const month = req.body?.month;
    if (typeof month !== "string" || !validDate(month + "-01")) return res.status(400).json({ error: "Некорректный месяц." });
    res.json(list.all(req.account.id, month + "-%"));
  });
  router.post("/phrases", requireUnlock, (req, res) => {
    const month = req.body?.month;
    if (typeof month !== "string" || !validDate(month + "-01")) return res.status(400).json({ error: "Некорректный месяц." });
    const rows = db.prepare("SELECT day, phrase FROM daily_activity WHERE account_id = ? AND day LIKE ? AND phrase IS NOT NULL ORDER BY day").all(req.account.id, month + "-%");
    res.json(rows);
  });
  router.post("/entry", requireUnlock, (req, res) => {
    const { day, mood, note } = req.body;
    if (!validDate(day) || !moodIds.has(mood) || typeof note !== "string" || note.length > 5000) {
      return res.status(400).json({ error: "Проверьте дату, настроение и длину записи (до 5000 символов)." });
    }
    if(!changeEntry.immediate(req.account.id,req.body,false))return conflict(res);
    res.json({ day, mood, note });
  });
  router.post("/delete", requireUnlock, (req, res) => {
    if (!validDate(req.body?.day)) return res.status(400).json({ error: "Некорректная дата." });
    if(!changeEntry.immediate(req.account.id,req.body,true))return conflict(res);
    res.status(204).end();
  });
  return router;
}

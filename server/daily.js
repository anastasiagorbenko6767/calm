import { Router } from "express";
import { phraseForDay } from "../src/data/dailyPhrases.js";

export function localDay(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function visitStreak(days, today) {
  const set = new Set(days);
  let time = Date.parse(today + "T00:00:00Z");
  let count = 0;
  while (set.has(new Date(time).toISOString().slice(0, 10))) {
    count++;
    time -= 86400000;
  }
  return count;
}

export function createDaily(db, requireAccount) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_activity (
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      phrase TEXT,
      PRIMARY KEY (account_id, day)
    );
  `);
  const router = Router();
  router.use(requireAccount, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const visit = db.prepare("INSERT OR IGNORE INTO daily_activity (account_id, day) VALUES (?, ?)");
  const collect = db.prepare("UPDATE daily_activity SET phrase = COALESCE(phrase, ?) WHERE account_id = ? AND day = ?");
  const getPhrase = db.prepare("SELECT phrase FROM daily_activity WHERE account_id = ? AND day = ?");
  const allDays = db.prepare("SELECT day FROM daily_activity WHERE account_id = ? AND day <= ? ORDER BY day DESC");
  const phraseCount = db.prepare("SELECT COUNT(*) AS count FROM daily_activity WHERE account_id = ? AND phrase IS NOT NULL");

  function getDay(req, res, next) {
    const zone = req.body?.timeZone;
    if (typeof zone !== "string" || zone.length > 100) return res.status(400).json({ error: "Некорректный часовой пояс." });
    try { req.day = localDay(zone); }
    catch { return res.status(400).json({ error: "Некорректный часовой пояс." }); }
    next();
  }
  router.post("/visit", getDay, (req, res) => {
    visit.run(req.account.id, req.day);
    res.status(204).end();
  });
  router.post("/phrase", getDay, (req, res) => {
    db.transaction(() => {
      visit.run(req.account.id, req.day);
      collect.run(phraseForDay(req.day), req.account.id, req.day);
    })();
    res.json({ day: req.day, phrase: getPhrase.get(req.account.id, req.day).phrase });
  });
  router.post("/stats", getDay, (req, res) => {
    visit.run(req.account.id, req.day);
    res.json({
      streak: visitStreak(allDays.all(req.account.id, req.day).map(({ day }) => day), req.day),
      phrases: phraseCount.get(req.account.id).count,
    });
  });
  return router;
}

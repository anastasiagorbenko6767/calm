import { Router } from "express";

export function createForum(db, requireAccount, limitPosting) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS forum_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS forum_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_id INTEGER NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS forum_replies_topic ON forum_replies(topic_id, id);
  `);
  if (!db.prepare("PRAGMA table_info(forum_replies)").all().some(({ name }) => name === "parent_id")) {
    db.exec("ALTER TABLE forum_replies ADD COLUMN parent_id INTEGER REFERENCES forum_replies(id)");
  }

  const router = Router();
  const list = db.prepare(`
    SELECT t.id, t.title, t.created_at AS createdAt, a.name AS author,
      (SELECT COUNT(*) FROM forum_replies r WHERE r.topic_id = t.id) AS replyCount
    FROM forum_topics t LEFT JOIN accounts a ON a.id = t.account_id
    WHERE t.id < ? ORDER BY t.id DESC LIMIT 21
  `);
  const topic = db.prepare(`
    SELECT t.id, t.title, t.body, t.created_at AS createdAt, a.name AS author
    FROM forum_topics t LEFT JOIN accounts a ON a.id = t.account_id WHERE t.id = ?
  `);
  const replies = db.prepare(`
    SELECT r.id, r.body, r.created_at AS createdAt, a.name AS author, r.parent_id AS parentId
    FROM forum_replies r LEFT JOIN accounts a ON a.id = r.account_id
    WHERE r.topic_id = ? AND r.id > ? ORDER BY r.id LIMIT 21
  `);
  const addTopic = db.prepare("INSERT INTO forum_topics (account_id, title, body, created_at) VALUES (?, ?, ?, ?)");
  const addReply = db.prepare("INSERT INTO forum_replies (topic_id, account_id, body, created_at, parent_id) VALUES (?, ?, ?, ?, ?)");
  const replyInTopic = db.prepare("SELECT id FROM forum_replies WHERE id = ? AND topic_id = ?");

  const clean = (value) => typeof value === "string" ? value.trim() : "";
  const getId = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : 0;
  const missingTopic = (res) => res.status(404).json({ error: "Тема не найдена" });
  const page = (rows) => ({
    items: rows.slice(0, 20),
    next: rows.length > 20 ? rows[19].id : null,
  });

  router.get("/topics", (req, res) => {
    res.json(page(list.all(req.query.before === undefined ? Number.MAX_SAFE_INTEGER : getId(req.query.before))));
  });

  router.get("/topics/:id", (req, res) => {
    const found = topic.get(getId(req.params.id));
    if (!found) return missingTopic(res);
    res.json({ topic: found, ...page(replies.all(found.id, getId(req.query.after))) });
  });

  router.post("/topics", requireAccount, limitPosting, (req, res) => {
    const title = clean(req.body?.title);
    const body = clean(req.body?.body);
    if (!title || title.length > 120 || !body || body.length > 5000) {
      return res.status(400).json({ error: "Введите заголовок до 120 символов и текст до 5000 символов." });
    }
    const result = addTopic.run(req.account.id, title, body, new Date().toISOString());
    res.status(201).json({ id: result.lastInsertRowid });
  });

  router.post("/topics/:id/replies", requireAccount, limitPosting, (req, res) => {
    const found = topic.get(getId(req.params.id));
    if (!found) return missingTopic(res);
    const body = clean(req.body?.body);
    if (!body || body.length > 5000) {
      return res.status(400).json({ error: "Введите ответ до 5000 символов." });
    }
    const parentId = req.body?.parentId ?? null;
    if (parentId !== null && (!Number.isSafeInteger(parentId) || !replyInTopic.get(parentId, found.id))) {
      return res.status(400).json({ error: "Комментарий не найден в этой теме." });
    }
    const createdAt = new Date().toISOString();
    const result = addReply.run(found.id, req.account.id, body, createdAt, parentId);
    res.status(201).json({ id: result.lastInsertRowid, body, createdAt, parentId, author: req.account.name });
  });

  return router;
}

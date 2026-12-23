import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export function moderation(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS forum_admin (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    account_id INTEGER UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  )`);
  const match = db.prepare("SELECT 1 FROM forum_admin WHERE account_id=?");
  return id => Boolean(match.get(id));
}

// Keep backups outside dist and public. Never trigger a reset on server startup.
export function clearForum(db, directory = fileURLToPath(new URL("./forum-backups/", import.meta.url))) {
  return db.transaction(() => {
    const topics = db.prepare("SELECT * FROM forum_topics ORDER BY id").all();
    const replies = db.prepare("SELECT * FROM forum_replies ORDER BY id").all();
    if (topics.length || replies.length) {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const file = directory + "/" + Date.now() + "-" + randomUUID() + ".json";
      const data = JSON.stringify({ topics, replies });
      fs.writeFileSync(file, data, { flag: "wx", mode: 0o600, flush: true });
      if (fs.readFileSync(file, "utf8") !== data) throw Error("Forum backup failed");
      db.exec("DELETE FROM forum_replies; DELETE FROM forum_topics;");
    }
    return { topics: topics.length, replies: replies.length };
  }).immediate();
}

export function moderation(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS forum_admin (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    account_id INTEGER UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  )`);
  const match = db.prepare("SELECT 1 FROM forum_admin WHERE account_id=?");
  return id => Boolean(match.get(id));
}

import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import { moderation } from "../server/moderation.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw Error("Укажите почту существующего аккаунта.");
const db = new Database(fileURLToPath(new URL("../server/data.db", import.meta.url)), {fileMustExist:true});
db.pragma("foreign_keys = ON");
const isAdmin = moderation(db);
const {id} = db.prepare("SELECT id FROM accounts WHERE email=?").get(email) || {};
if (!id) throw Error("Аккаунт не найден.");
db.prepare("INSERT INTO forum_admin VALUES (1,?) ON CONFLICT(singleton) DO UPDATE SET account_id=excluded.account_id").run(id);
console.log("Администратор назначен", isAdmin(id));
db.close();

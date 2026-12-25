import { createHash, randomBytes } from "node:crypto";
import { localDay, visitStreak } from "./daily.js";
import { moods } from "../src/data/moods.js";

const digest = value=>createHash("sha256").update(value).digest("hex");
export function telegramLink(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS telegram_links(
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      telegram TEXT NOT NULL UNIQUE, zone TEXT NOT NULL, draft TEXT, mood TEXT, day TEXT, until INTEGER
    );
    CREATE TABLE IF NOT EXISTS telegram_note_guard(sender TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS telegram_codes(
      telegram TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
    );
  `);
  const linked=db.prepare("SELECT * FROM telegram_links WHERE telegram=?");
  const byAccount=db.prepare("SELECT zone FROM telegram_links WHERE account_id=?");
  const get=id=>linked.get(String(id));
  const pending=db.prepare("UPDATE telegram_links SET draft=?,mood=?,day=?,until=? WHERE telegram=?");
  function cancel(id){pending.run(null,null,null,null,String(id));}
  function issue(id){
    if(get(id))return null;
    const code=randomBytes(9).toString("base64url");
    db.prepare("DELETE FROM telegram_codes WHERE expires<=?").run(Date.now());
    db.prepare("INSERT OR REPLACE INTO telegram_codes VALUES(?,?,?)").run(String(id),digest(code),Date.now()+300000);
    return code;
  }
  const connect=db.transaction((account,code,zone)=>{
    if(typeof code!=="string"||code.length!==12||typeof zone!=="string"||zone.length>100)return false;
    try{localDay(zone);}catch{return false;}
    const row=db.prepare("SELECT telegram FROM telegram_codes WHERE digest=? AND expires>?").get(digest(code),Date.now());
    if(!row||get(row.telegram)||byAccount.get(account))return false;
    db.prepare("INSERT INTO telegram_links(account_id,telegram,zone) VALUES(?,?,?)").run(account,row.telegram,zone);
    db.prepare("DELETE FROM telegram_codes WHERE telegram=?").run(row.telegram);
    return true;
  });
  function unlink(account){
    db.prepare("DELETE FROM telegram_links WHERE account_id=?").run(account);
  }
  function visit(id){
    const row=get(id);
    if(!row)return;
    const day=localDay(row.zone);
    db.prepare("INSERT OR IGNORE INTO daily_activity(account_id,day) VALUES(?,?)").run(row.account_id,day);
    return visitStreak(db.prepare("SELECT day FROM daily_activity WHERE account_id=? AND day<=?").all(row.account_id,day).map(r=>r.day),day);
  }
  // Keep the bot out of AI mode across restarts, including an unlink from the app.
  const guarded=id=>!!db.prepare("SELECT 1 FROM telegram_note_guard WHERE sender=?").get(digest(String(id)));
  function resume(id){
    cancel(id);
    db.prepare("DELETE FROM telegram_note_guard WHERE sender=?").run(digest(String(id)));
  }
  function start(id){
    const draft=randomBytes(6).toString("hex");
    const row=get(id);
    if(!row)return;
    db.prepare("INSERT OR IGNORE INTO telegram_note_guard VALUES(?)").run(digest(String(id)));
    pending.run(draft,null,localDay(row.zone),Date.now()+600000,String(id));
    return draft;
  }
  function choose(id,draft,mood){
    if(!moods.some(m=>m.id===mood))return false;
    return !!db.prepare("UPDATE telegram_links SET mood=? WHERE telegram=? AND draft=? AND until>?").run(mood,String(id),draft,Date.now()).changes;
  }
  const save=db.transaction((id,draft,text)=>{
    const row=get(id);
    if(!row?.mood||!draft||row.draft!==draft||row.until<=Date.now()||row.day!==localDay(row.zone))return "expired";
    const prev=db.prepare("SELECT note FROM journal_entries WHERE account_id=? AND day=?").get(row.account_id,row.day);
    const note=[prev?.note,text].filter(Boolean).join("\n\n");
    if(note.length>5000)return "long";
    db.prepare(`INSERT INTO journal_entries(account_id,day,mood,note) VALUES(?,?,?,?)
      ON CONFLICT(account_id,day) DO UPDATE SET mood=excluded.mood,note=excluded.note`)
      .run(row.account_id,row.day,row.mood,note);
    cancel(id);
    visit(id);
    return "saved";
  });
  return {get,issue,connect:connect.immediate,unlink,cancel,guarded,resume,start,choose,visit,save:save.immediate,
    status:account=>byAccount.get(account)||null};
}

export function linkRoutes(router,db,requireUnlock){
  const link=telegramLink(db);
  router.get("/telegram",(req,res)=>res.json({link:link.status(req.account.id)}));
  router.post("/telegram",requireUnlock,(req,res)=>{
    const {code,zone}=req.body;
    if(!link.connect(req.account.id,code,zone))return res.status(400).json({error:"Код устарел или аккаунт уже связан. Проверь /link в боте."});
    res.sendStatus(204);
  });
  router.delete("/telegram",(req,res)=>{
    if(req.body?.account!==req.account.id)return res.status(403).json({error:"Аккаунт изменился."});
    link.unlink(req.account.id);
    res.sendStatus(204);
  });
}

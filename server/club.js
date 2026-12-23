import { Router } from "express";
import { randomInt } from "node:crypto";
import { clearForum } from "./moderation.js";
import { faces, frames, charms, interests, validQuiz } from "../src/data/club.js";

const trim = value => typeof value === "string" ? value.trim() : "";
const bad = (res, error = "Проверь заполненные поля.") => res.status(400).json({error});
const denied = res => res.status(403).json({error:"Доступ закрыт."});
const published = "id, nickname, bio, tags, face, frame, charm, photo";
function card(row) {
  return {...row, tags:JSON.parse(row.tags)};
}

export function createClub(db, requireAccount, limit, isAdmin, checkPassword) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS club_profiles (
      id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      nickname TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]',
      face TEXT NOT NULL DEFAULT 'good', frame TEXT NOT NULL DEFAULT 'mint', charm TEXT NOT NULL DEFAULT 'none',
      photo TEXT NOT NULL DEFAULT '', listed INTEGER NOT NULL DEFAULT 0, challenge TEXT,
      champion INTEGER NOT NULL DEFAULT 0, author INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS club_links (
      sender INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
      receiver INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
      state TEXT NOT NULL CHECK(state IN ('wave','block')), PRIMARY KEY(sender,receiver)
    );
    CREATE TABLE IF NOT EXISTS club_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
      receiver INTEGER REFERENCES accounts(id) ON DELETE CASCADE, body TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS club_pair ON club_messages(sender,receiver,id);
    CREATE TABLE IF NOT EXISTS fun_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      quiz TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      body TEXT NOT NULL, created TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0
    );
  `);
  const router = Router();
  const init = db.prepare("INSERT OR IGNORE INTO club_profiles(id) VALUES(?)");
  const read = db.prepare("SELECT " + published + ", listed, champion, author FROM club_profiles WHERE id=?");
  const count = db.prepare("SELECT count(*) n FROM daily_activity WHERE account_id=? AND phrase IS NOT NULL");
  function profile(id) {
    const {author,champion,listed,...rest} = read.get(id);
    const phrases = count.get(id).n;
    const unlocked = [...frames,...charms].filter(([, , goal])=>!goal).map(([key])=>key);
    if (author) unlocked.push("lilac");
    if (champion) unlocked.push("crown");
    if (phrases>=3) unlocked.push("gold");
    if (phrases>=7) unlocked.push("stars");
    return {...card(rest), listed:!!listed, unlocked};
  }

  router.use((req,res,next)=>{res.set("Cache-Control","no-store");next();});
  router.get("/tests",(req,res)=>{
    const rows = db.prepare("SELECT id,owner,quiz FROM fun_tests WHERE id<? ORDER BY id DESC LIMIT 21")
      .all(Number(req.query.before) || Number.MAX_SAFE_INTEGER);
    res.json({items:rows.slice(0,20).map(({id,owner,quiz})=>({
      id, ...JSON.parse(quiz), mine:owner===req.account?.id
    })),next:rows.length>20?rows[19].id:null});
  });
  router.use(requireAccount, (req,res,next)=>{
    if (Number(req.query.account)!==req.account.id) return denied(res);
    init.run(req.account.id);
    next();
  });
  router.get("/profile",(req,res)=>res.json(profile(req.account.id)));
  router.post("/profile",(req,res)=>{
    const {tags,face,frame,charm,listed,photo}=req.body || {};
    const nickname=trim(req.body?.nickname), bio=trim(req.body?.bio);
    const id=req.account.id, {unlocked}=profile(id);
    if (typeof listed!=="boolean" || (listed && (!nickname || !tags?.length)) ||
      nickname.length>30 || bio.length>240 || !Array.isArray(tags) || tags.length>5 ||
      tags.some(t=>!interests.includes(t)) || new Set(tags).size!==tags.length || !faces.includes(face) ||
      !frames.some(([k])=>k===frame) || !charms.some(([k])=>k===charm) ||
      !unlocked.includes(frame) || !unlocked.includes(charm) ||
      typeof photo!=="string" || (photo && (photo.length>30000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo)))) return bad(res);
    db.transaction(()=>{
      db.prepare("UPDATE club_profiles SET nickname=?,bio=?,tags=?,face=?,frame=?,charm=?,photo=?,listed=? WHERE id=?")
        .run(nickname,bio,JSON.stringify(tags),face,frame,charm,photo,Number(listed),id);
      if (!listed) db.prepare("DELETE FROM club_links WHERE (sender=? OR receiver=?) AND state='wave'").run(id,id);
    })();
    res.json(profile(id));
  });

  const directory=db.prepare(`SELECT p.*, a.state outgoing, b.state incoming FROM club_profiles p
    LEFT JOIN club_links a ON a.sender=@me AND a.receiver=p.id
    LEFT JOIN club_links b ON b.sender=p.id AND b.receiver=@me
    WHERE p.id!=@me AND p.listed=1 AND coalesce(a.state,'')!='block' AND coalesce(b.state,'')!='block'
    ORDER BY (b.state='wave') DESC, (a.state='wave') DESC, p.id DESC`);
  router.get("/people",(req,res)=>{
    const me=req.account.id, self=profile(me);
    if (!self.listed) return denied(res);
    const people=[];
    for (const row of directory.iterate({me})) {
      const {id,nickname,bio,face,frame,charm,photo,outgoing,incoming}=row;
      const tags=JSON.parse(row.tags);
      const shared=tags.filter(t=>self.tags.includes(t));
      if (shared.length || incoming || outgoing) people.push({id,nickname,bio,face,frame,charm,photo,tags,shared,
        sent:outgoing==="wave",received:incoming==="wave"});
    }
    people.sort((a,b)=>Number(b.received)-Number(a.received) || b.shared.length-a.shared.length);
    const start=Math.max(0,Number(req.query.offset)||0);
    res.json({items:people.slice(start,start+20),more:people.length>start+20});
  });
  const state=db.prepare("SELECT state FROM club_links WHERE sender=? AND receiver=?");
  router.use("/people/:id",(req,res,next)=>{
    const me=req.account.id, other=Number(req.params.id);
    if (!Number.isSafeInteger(other) || me===other || !read.get(me)?.listed || !read.get(other)?.listed) return denied(res);
    const from=state.get(other,me)?.state, to=state.get(me,other)?.state;
    if (from==="block" || to==="block") return denied(res);
    req.other=other;
    req.mutual=from==="wave" && to==="wave";
    next();
  });
  router.post("/people/:id/link",limit,(req,res)=>{
    const action=req.body?.action, me=req.account.id, other=req.other;
    if (!["wave","block","cancel"].includes(action)) return bad(res);
    db.transaction(()=>{
      if (action==="cancel") db.prepare("DELETE FROM club_links WHERE sender=? AND receiver=?").run(me,other);
      else {
        db.prepare("INSERT OR REPLACE INTO club_links VALUES(?,?,?)").run(me,other,action);
        if (action==="block") db.prepare("DELETE FROM club_links WHERE sender=? AND receiver=?").run(other,me);
      }
    })();
    res.sendStatus(204);
  });
  router.get("/people/:id/messages",(req,res)=>{
    if (!req.mutual) return denied(res);
    const rows=db.prepare(`SELECT id, sender=@me mine,body,created FROM club_messages
      WHERE (sender=@me AND receiver=@them) OR (receiver=@me AND sender=@them)
      ORDER BY id DESC LIMIT 100`).all({me:req.account.id,them:req.other});
    res.json(rows.reverse());
  });
  router.post("/people/:id/messages",limit,(req,res)=>{
    if (!req.mutual) return denied(res);
    const text=trim(req.body?.text);
    if (!text || text.length>1000) return bad(res);
    db.prepare("INSERT INTO club_messages(sender,receiver,body,created) VALUES(?,?,?,?)")
      .run(req.account.id,req.other,text,new Date().toISOString());
    res.sendStatus(204);
  });
  router.post("/tests",limit,(req,res)=>{
    if (!validQuiz(req.body)) return bad(res,"Проверь вопросы, разные ответы и результаты.");
    const {title,questions,results}=req.body;
    const id=db.transaction(()=>{
      const info=db.prepare("INSERT INTO fun_tests(owner,quiz,created) VALUES(?,?,?)")
        .run(req.account.id,JSON.stringify({title,questions,results}),new Date().toISOString());
      db.prepare("UPDATE club_profiles SET author=1 WHERE id=?").run(req.account.id);
      return info.lastInsertRowid;
    })();
    res.status(201).json({id});
  });
  router.delete("/tests/:id",(req,res)=>{
    const result=db.prepare("DELETE FROM fun_tests WHERE id=? AND (owner=? OR ?=1)")
      .run(Number(req.params.id),req.account.id,Number(isAdmin(req.account.id)));
    if (!result.changes) return denied(res);
    res.sendStatus(204);
  });
  router.post("/game",limit,(req,res)=>{
    const sequence=Array.from({length:6},()=>randomInt(4));
    db.prepare("UPDATE club_profiles SET challenge=? WHERE id=?").run(JSON.stringify(sequence),req.account.id);
    res.json(sequence);
  });
  router.post("/win",limit,(req,res)=>{
    if (!Array.isArray(req.body?.sequence) || !db.prepare("UPDATE club_profiles SET challenge=NULL,champion=1 WHERE id=? AND challenge=?")
      .run(req.account.id,JSON.stringify(req.body.sequence)).changes) return bad(res,"Начни новую игру для получения короны.");
    res.sendStatus(204);
  });
  router.post("/feedback",limit,(req,res)=>{
    const text=trim(req.body?.text);
    if(!text || text.length>1500) return bad(res);
    db.prepare("INSERT INTO feedback(owner,body,created) VALUES(?,?,?)").run(req.account.id,text,new Date().toISOString());
    res.sendStatus(204);
  });
  router.use("/admin",(req,res,next)=>isAdmin(req.account.id)?next():denied(res));
  router.get("/admin/feedback",(req,res)=>{
    res.json(db.prepare("SELECT id,body,created FROM feedback WHERE closed=0 ORDER BY id LIMIT 100").all());
  });
  router.post("/admin/feedback/:id",(req,res)=>{
    db.prepare("UPDATE feedback SET closed=1 WHERE id=?").run(Number(req.params.id));
    res.sendStatus(204);
  });
  router.post("/admin/clear",limit,async(req,res)=>{
    const {password,confirm}=req.body || {};
    if (confirm!=="ОЧИСТИТЬ" || typeof password!=="string" || password.length>100 ||
      !(await checkPassword(password,req.account.password_hash))) return bad(res,"Проверь пароль и слово подтверждения.");
    if (!isAdmin(req.account.id) || !db.prepare("SELECT 1 FROM sessions WHERE token_hash=? AND account_id=? AND expires_at>?")
      .get(req.sessionHash,req.account.id,new Date().toISOString())) return denied(res);
    res.json(clearForum(db));
  });
  return router;
}

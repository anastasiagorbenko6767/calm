import {choirLevels,choirSize,lightLevels} from "../src/data/community.js";
import {milestones,progressFor,awardGoals} from "../src/data/community.js";
import { Router } from "express";
import { randomInt } from "node:crypto";
import { createPush } from "./push.js";
import { socialRoutes } from "./social.js";
import { board,solved } from "../src/lib/pondGames.js";
import { quizRoutes } from "./fun.js";
import { inboxRoutes } from "./inbox.js";
import { faces, frames, charms, interests, covers, halos } from "../src/data/club.js";

const trim = value => typeof value === "string" ? value.trim() : "";
const bad = (res, error = "Проверь заполненные поля.") => res.status(400).json({error});
const denied = res => res.status(403).json({error:"Доступ закрыт."});
const published = "id, nickname, bio, tags, face, frame, charm, photo, cover, halo, glowColor";
function card(row) {
  return {...row, tags:JSON.parse(row.tags)};
}

export function createClub(db, requireAccount, limit, isAdmin, alertClock) {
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
  if(!db.pragma("table_info(club_profiles)").some(c=>c.name==="cover")) db.exec("ALTER TABLE club_profiles ADD COLUMN cover TEXT NOT NULL DEFAULT 'forest'");
  db.exec(`CREATE TABLE IF NOT EXISTS pond_games(
    owner INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, mode TEXT NOT NULL, initial TEXT,
    best INTEGER, wins INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,mode))`);
  const router = Router();
  const push=createPush(router,db);
  const columns=db.pragma("table_info(club_profiles)").map(c=>c.name);
  if(!columns.includes("halo"))db.exec("ALTER TABLE club_profiles ADD COLUMN halo TEXT NOT NULL DEFAULT 'orbit'");
  if(!columns.includes("glowColor"))db.exec("ALTER TABLE club_profiles ADD COLUMN glowColor TEXT NOT NULL DEFAULT '#ffed95'");
  const init = db.prepare("INSERT OR IGNORE INTO club_profiles(id) VALUES(?)");
  const read = db.prepare("SELECT " + published + ", listed, champion, author FROM club_profiles WHERE id=?");
  db.exec(`CREATE TABLE IF NOT EXISTS pond_levels(owner INTEGER REFERENCES accounts ON DELETE CASCADE,
    mode TEXT,level INTEGER,best INTEGER,PRIMARY KEY(owner,mode,level));
    CREATE TABLE IF NOT EXISTS legacy_awards(owner INTEGER PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,amount INTEGER)`);
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='award_migration'").get())db.transaction(()=>{
    db.exec(`INSERT OR IGNORE INTO legacy_awards SELECT account_id,count(*) FROM daily_activity WHERE phrase IS NOT NULL GROUP BY account_id;
      CREATE TABLE award_migration(done INTEGER)`);
  })();
  const days=db.prepare("SELECT day FROM daily_activity WHERE account_id=? ORDER BY day");
  function longest(id){
    let best=0,n=0,last;
    for(const {day} of days.iterate(id)){
      const date=Date.parse(day);
      n=date-last===86400000?n+1:1;
      best=Math.max(best,n);last=date;
    }
    return Math.max(best,db.prepare("SELECT amount FROM legacy_awards WHERE owner=?").get(id)?.amount||0);
  }
  function record(id,mode,level,score){
    if(!level)return;
    db.prepare(`INSERT INTO pond_levels VALUES(?,?,?,?) ON CONFLICT(owner,mode,level)
      DO UPDATE SET best=min(best,excluded.best)`).run(id,mode,level,score);
  }
  function profile(id) {
    const {author,champion,listed,...rest} = read.get(id);
    const streak=longest(id);
    const unlocked = [...frames,...charms].filter(([, , goal])=>!goal).map(([key])=>key);
    if (author) unlocked.push("lilac");
    if (champion) unlocked.push("crown");
    if (streak>=3) unlocked.push("gold");
    if (streak>=7) unlocked.push("stars");
    const records=db.prepare("SELECT mode,best,wins FROM pond_games WHERE owner=? AND wins>0").all(id);
    for(const {mode} of records)unlocked.push(mode==="pairs"?"lotus":"firefly");
    if(records.length===2&&champion)unlocked.push("opal");
    const levels=db.prepare("SELECT mode,level FROM pond_levels WHERE owner=?").all(id);
    for(const [key,,,mode,goal] of milestones)if(progressFor(levels,mode)>=goal)unlocked.push(key);
    return {...card(rest),listed:!!listed,unlocked,records,levels};
  }
  const phraseTotal=db.prepare("SELECT count(*) n FROM daily_activity WHERE account_id=? AND phrase IS NOT NULL");
  function publicCounts(id){
    const p=profile(id);
    return {achievements:awardGoals.filter(([key])=>p.unlocked.includes(key)).length,phrases:phraseTotal.get(id).n};
  }

  router.use((req,res,next)=>{res.set("Cache-Control","no-store");next();});
  quizRoutes(router,db,requireAccount,limit,isAdmin);
  router.use(requireAccount, (req,res,next)=>{
    if (Number(req.query.account)!==req.account.id) return denied(res);
    init.run(req.account.id);
    next();
  });
  router.get("/profile",(req,res)=>res.json(profile(req.account.id)));
  router.post("/profile",(req,res)=>{
    const {tags,face,frame,charm,listed,photo}=req.body || {};
    const cover=req.body?.cover ?? "forest";
    if(typeof cover!=="string" || !Object.hasOwn(covers,cover))return bad(res);
    const nickname=trim(req.body?.nickname), bio=trim(req.body?.bio);
    const id=req.account.id, current=profile(id), {unlocked}=current;
    const {halo=current.halo,glowColor=current.glowColor}=req.body||{};
    if(typeof halo!=="string"||!Object.hasOwn(halos,halo)||typeof glowColor!=="string"||!/^#[0-9a-f]{6}$/i.test(glowColor))return bad(res);
    if (typeof listed!=="boolean" || (listed && (!nickname || !tags?.length)) ||
      nickname.length>30 || bio.length>240 || !Array.isArray(tags) || tags.length>5 ||
      tags.some(t=>!interests.includes(t)) || new Set(tags).size!==tags.length || !faces.includes(face) ||
      !frames.some(([k])=>k===frame) || !charms.some(([k])=>k===charm) ||
      !unlocked.includes(frame) || !unlocked.includes(charm) ||
      typeof photo!=="string" || (photo && (photo.length>30000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo)))) return bad(res);
    db.transaction(()=>{
      db.prepare("UPDATE club_profiles SET nickname=?,bio=?,tags=?,face=?,frame=?,charm=?,photo=?,cover=?,halo=?,glowColor=?,listed=? WHERE id=?")
        .run(nickname,bio,JSON.stringify(tags),face,frame,charm,photo,cover,halo,glowColor,Number(listed),id);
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
  router.post("/push-ticket",limit,push.issue);
  router.delete("/push-ticket",push.revoke);
  const {unread,tell}=socialRoutes(router,db,limit,isAdmin,push,publicCounts,alertClock);
  inboxRoutes(router,db,unread);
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
      if(action==="wave"&&state.get(me,other)?.state!=="wave")tell(other,me,"wave","/people");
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
  router.post("/people/:id/read",(req,res)=>{
    if (!req.mutual)return denied(res);
    const last=req.body?.last;
    if(!Number.isSafeInteger(last))return bad(res);
    db.prepare("UPDATE club_messages SET seen=1 WHERE receiver=? AND sender=? AND id<=? AND seen=0").run(req.account.id,req.other,last);
    res.sendStatus(204);
  });
  router.post("/people/:id/messages",limit,(req,res)=>{
    if (!req.mutual) return denied(res);
    const text=trim(req.body?.text);
    if (!text || text.length>1000) return bad(res);
    db.prepare("INSERT INTO club_messages(sender,receiver,body,created) VALUES(?,?,?,?)")
      .run(req.account.id,req.other,text,new Date().toISOString());
    tell(req.other,req.account.id,"message","/messages/"+req.account.id);
    res.sendStatus(204);
  });
  router.get("/levels",(req,res)=>res.json(db.prepare("SELECT mode,level,best FROM pond_levels WHERE owner=? ORDER BY level").all(req.account.id)));
  router.post("/pond/:mode",limit,(req,res)=>{
    const {mode}=req.params;
    if(!["pairs","lights"].includes(mode))return bad(res);
    const level=req.body?.level??0;
    if(!Number.isInteger(level)||level<0||level>(mode==="lights"?lightLevels:15))return bad(res);
    const initial=board(mode,randomInt,level);
    db.prepare(`INSERT INTO pond_games(owner,mode,initial) VALUES(?,?,?)
      ON CONFLICT(owner,mode) DO UPDATE SET initial=excluded.initial`).run(req.account.id,mode,JSON.stringify({initial,level}));
    res.json(initial);
  });
  router.post("/pond/:mode/finish",limit,(req,res)=>{
    const me=req.account.id, {mode}=req.params, moves=req.body?.moves;
    const game=db.prepare("SELECT initial,best,wins FROM pond_games WHERE owner=? AND mode=?").get(me,mode);
    const stored=JSON.parse(game?.initial||"null");
    if(!game?.initial||!solved(mode,stored.initial??stored,moves))return bad(res,"Начни новую партию на этом устройстве.");
    const best=Math.min(game.best??Infinity,moves.length/(mode==="pairs"?2:1));
    db.prepare("UPDATE pond_games SET initial=NULL,best=?,wins=wins+1 WHERE owner=? AND mode=?").run(best,me,mode);
    record(me,mode,stored.level,moves.length/(mode==="pairs"?2:1));
    res.json({best,wins:game.wins+1});
  });
  router.post("/game",limit,(req,res)=>{
    const level=req.body?.level??3;
    if(!Number.isInteger(level)||level<1||level>choirLevels)return bad(res);
    const sequence=Array.from({length:level+3},()=>randomInt(choirSize(level)));
    db.prepare("UPDATE club_profiles SET challenge=? WHERE id=?").run(JSON.stringify(sequence),req.account.id);
    res.json(sequence);
  });
  router.post("/win",limit,(req,res)=>{
    if (!Array.isArray(req.body?.sequence) || !db.prepare("UPDATE club_profiles SET challenge=NULL,champion=1 WHERE id=? AND challenge=?")
      .run(req.account.id,JSON.stringify(req.body.sequence)).changes) return bad(res,"Начни новую игру для получения короны.");
    record(req.account.id,"game",req.body.sequence.length-3,req.body.sequence.length);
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
  router.delete("/admin/topics/:id",limit,(req,res)=>{
    const info=db.prepare("DELETE FROM forum_topics WHERE id=?").run(Number(req.params.id));
    if(!info.changes)return res.status(404).json({error:"Тема не найдена."});
    res.sendStatus(204);
  });
  router.delete("/admin/replies/:id",limit,(req,res)=>{
    const id=Number(req.params.id);
    const removed=db.transaction(()=>{
      const row=db.prepare("SELECT parent_id FROM forum_replies WHERE id=?").get(id);
      if(!row)return false;
      db.prepare("UPDATE forum_replies SET parent_id=? WHERE parent_id=?").run(row.parent_id,id);
      db.prepare("DELETE FROM forum_replies WHERE id=?").run(id);
      return true;
    })();
    if(!removed)return res.status(404).json({error:"Ответ не найден."});
    res.sendStatus(204);
  });
  return router;
}

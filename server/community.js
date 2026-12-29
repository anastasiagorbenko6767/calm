import {createPendingAlerts} from "./pendingAlerts.js";
import {reactions as moods,flowers} from "../src/data/community.js";
import {Router} from "express";
const trim=value=>typeof value==="string"?value.trim():"";
const bad=res=>res.status(400).json({error:"Проверь поля."});
const no=res=>res.status(403).json({error:"Доступ закрыт."});
const missing=res=>res.status(404).json({error:"Запись недоступна."});
const stamp=()=>new Date().toISOString();
const validAudio=s=>typeof s==="string"&&s.length<4300000&&/^data:audio\/(webm|mp4|ogg)(;codecs=[a-z0-9.]+)?;base64,[a-zA-Z0-9+/]+=*$/.test(s);
export function initCommunity(db,push,isAdmin,limit,publicCounts,alertClock){
  const router=Router();
  for(const [table,cols] of Object.entries({
    club_messages:{audio:"TEXT",edited:"TEXT",seen_at:"TEXT",reply:"INTEGER"},
    posts:{edited:"TEXT"},post_comments:{edited:"TEXT",parent:"INTEGER REFERENCES post_comments(id) ON DELETE SET NULL"},
    stories:{layout:"TEXT",edited:"TEXT"}
  })){
    const existing=db.pragma("table_info("+table+")");
    for(const [name,type] of Object.entries(cols))if(!existing.some(c=>c.name===name))db.exec("ALTER TABLE "+table+" ADD COLUMN "+name+" "+type);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS club_presence(owner INTEGER PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
      last_seen INTEGER, private INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS contacts(owner INTEGER REFERENCES accounts ON DELETE CASCADE, peer INTEGER REFERENCES accounts ON DELETE CASCADE, alias TEXT NOT NULL, PRIMARY KEY(owner,peer));
    CREATE TABLE IF NOT EXISTS pins(owner INTEGER REFERENCES accounts ON DELETE CASCADE, peer INTEGER REFERENCES accounts ON DELETE CASCADE, message INTEGER REFERENCES club_messages ON DELETE CASCADE, PRIMARY KEY(owner,peer,message));
    CREATE TABLE IF NOT EXISTS story_comments(id INTEGER PRIMARY KEY AUTOINCREMENT,story INTEGER REFERENCES stories ON DELETE CASCADE,
      owner INTEGER REFERENCES accounts ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL,edited TEXT,parent INTEGER REFERENCES story_comments ON DELETE SET NULL);
    CREATE TABLE IF NOT EXISTS reactions(scope TEXT,target INTEGER,owner INTEGER REFERENCES accounts ON DELETE CASCADE,emoji TEXT NOT NULL,PRIMARY KEY(scope,target,owner));
    CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,owner INTEGER REFERENCES accounts ON DELETE CASCADE,actor INTEGER REFERENCES accounts ON DELETE CASCADE,kind TEXT,path TEXT,created TEXT,seen INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS my_alerts ON alerts(owner,id);
    CREATE INDEX IF NOT EXISTS story_notes ON story_comments(story,id);
  `);
  // Old clients had one pin per pair. Keep it when migrating existing installations.
  if(!db.pragma("table_info(pins)").find(c=>c.name==="message").pk){
    db.transaction(()=>db.exec(`
      CREATE TABLE pins_multi(owner INTEGER REFERENCES accounts ON DELETE CASCADE,
        peer INTEGER REFERENCES accounts ON DELETE CASCADE,
        message INTEGER REFERENCES club_messages ON DELETE CASCADE, PRIMARY KEY(owner,peer,message));
      INSERT INTO pins_multi SELECT owner,peer,message FROM pins;
      DROP TABLE pins;
      ALTER TABLE pins_multi RENAME TO pins;
    `))();
  }
  // A shared pin belongs to the conversation. Neither participant's private
  // pins are overwritten or exposed when it is added or removed.
  if(!db.pragma("table_info(pins)").some(c=>c.name==="pinned_at"))
    db.exec("ALTER TABLE pins ADD COLUMN pinned_at INTEGER NOT NULL DEFAULT 0");
  db.exec(`CREATE TABLE IF NOT EXISTS shared_pins(
    message INTEGER PRIMARY KEY REFERENCES club_messages(id) ON DELETE CASCADE,
    pinned_at INTEGER NOT NULL)`);
  // A separate timestamp keeps the daily limit even when a gift is removed.
  db.transaction(()=>{
    db.exec(`CREATE TABLE IF NOT EXISTS garden_gifts(
      id INTEGER PRIMARY KEY AUTOINCREMENT, host INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      visitor INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      flower TEXT NOT NULL, wish TEXT NOT NULL, created TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS gift_order ON garden_gifts(host,id);
      CREATE TABLE IF NOT EXISTS garden_next(
        host INTEGER REFERENCES accounts ON DELETE CASCADE,visitor INTEGER REFERENCES accounts ON DELETE CASCADE,
        until_ms INTEGER NOT NULL,PRIMARY KEY(host,visitor));`);
    if(db.pragma("table_info(garden)").length){
      // The former one-flower garden stored a preset by emoji only.
      const copy=db.prepare("INSERT INTO garden_gifts(host,visitor,flower,wish,created) VALUES(?,?,?,?,?)");
      for(const row of db.prepare("SELECT * FROM garden ORDER BY created").all()){
        copy.run(row.host,row.visitor,row.flower,flowers[row.flower]||"С теплом",row.created);
      }
      db.exec("DROP TABLE garden");
    }
  })();
  for(const [scope,table] of Object.entries({post:"post_comments",story:"story_comments",slide:"stories",message:"club_messages"}))
    db.exec("CREATE TRIGGER IF NOT EXISTS clean_"+scope+" AFTER DELETE ON "+table+" BEGIN DELETE FROM reactions WHERE scope='"+scope+"' AND target=old.id; END;");
  db.exec(`CREATE TRIGGER IF NOT EXISTS clean_post_alert AFTER DELETE ON posts BEGIN DELETE FROM alerts WHERE path='/feed/post/'||old.id OR path='/feed/post/'||old.id||'?comments=1'; END;
    CREATE TRIGGER IF NOT EXISTS clean_story_alert AFTER DELETE ON stories BEGIN DELETE FROM alerts WHERE path='/feed/story/'||old.id; END;`);
  const blocked=db.prepare("SELECT 1 FROM club_links WHERE state='block' AND ((sender=?1 AND receiver=?2) OR (receiver=?1 AND sender=?2))".replaceAll("?1","@a").replaceAll("?2","@b"));
  const hidden=(a,b)=>!!blocked.get({a,b});
  const profile=db.prepare("SELECT id,nickname,face,frame,photo,charm,cover,halo,glowColor,bio,tags FROM club_profiles WHERE id=? AND listed=1");
  const alias=db.prepare("SELECT alias FROM contacts WHERE owner=? AND peer=?");
  const person=id=>{
    const row=profile.get(id);
    return row?{...row,listed:true,tags:JSON.parse(row.tags)}:{id,nickname:"Участник №"+id,face:"good",frame:"mint",cover:"forest",tags:[]};
  };
  const state=db.prepare("SELECT last_seen,private FROM club_presence WHERE owner=?");
  const heartbeat=db.prepare(`INSERT INTO club_presence(owner,last_seen) VALUES(?,?)
    ON CONFLICT(owner) DO UPDATE SET last_seen=excluded.last_seen WHERE private=0`);
  const direct=db.prepare("SELECT 1 FROM club_messages WHERE sender=? AND receiver=? LIMIT 1");
  function contact(me,id){
    const p=person(id),activity=state.get(id);
    const show=activity?.last_seen&&!activity.private&&(p.listed||direct.get(id,me));
    return {...p,alias:alias.get(me,id)?.alias,lastSeen:show?activity.last_seen:null};
  }
  router.post("/presence",(req,res)=>{
    const id=req.account.id,now=Date.now();
    if(typeof req.body?.private==="boolean"){
      const hide=req.body.private;
      db.prepare("INSERT OR REPLACE INTO club_presence(owner,last_seen,private) VALUES(?,?,?)").run(id,hide?null:now,+hide);
    }else heartbeat.run(id,now);
    res.json({private:!!state.get(id)?.private});
  });
  const later=createPendingAlerts(db,hidden,push,alertClock);
  const add=db.prepare("INSERT INTO alerts(owner,actor,kind,path,created) VALUES(?,?,?,?,?)");
  function tell(to,from,kind,path){
    if(to===from||hidden(to,from))return;
    add.run(to,from,kind,path,stamp());
    push.notify(to,kind);
  }
  const unseen=" FROM alerts a WHERE owner=@me AND NOT EXISTS(SELECT 1 FROM club_links WHERE state='block' AND ((sender=a.actor AND receiver=@me) OR (sender=@me AND receiver=a.actor)))";
  const n=db.prepare("SELECT count(*) n"+unseen+" AND seen=0");
  router.get("/alerts",(req,res)=>{
    const me=req.account.id;
    const rows=db.prepare("SELECT *"+unseen+" ORDER BY id DESC LIMIT 100").all({me});
    res.json(rows.map(r=>({...r,name:alias.get(me,r.actor)?.alias||person(r.actor).nickname})));
  });
  router.get("/badge",(req,res)=>res.json({total:n.get({me:req.account.id}).n}));
  router.post("/alerts/read",(req,res)=>{
    const {id,through}=req.body;
    if(!Number.isSafeInteger(id))return bad(res);
    db.prepare("UPDATE alerts SET seen=1 WHERE owner=? AND id"+(through?"<=":"=")+"?").run(req.account.id,id);
    res.sendStatus(204);
  });
  router.get("/directory",(req,res)=>{
    const me=req.account.id;
    const ids=db.prepare(`SELECT id FROM club_profiles WHERE listed=1 AND id!=? AND instr(lower(nickname),lower(?))>0 LIMIT 200`).all(me,trim(req.query.q));
    res.json(ids.filter(r=>!hidden(me,r.id)).map(r=>contact(me,r.id)));
  });
  router.use("/garden/:id",(req,res,next)=>{
    const me=req.account.id,host=Number(req.params.id);
    if(!Number.isSafeInteger(host)||(me!==host&&(!profile.get(host)||hidden(me,host))))return no(res);
    req.gardenHost=host;next();
  });
  const giftsVisible=` FROM garden_gifts g WHERE host=@host
    AND NOT EXISTS (SELECT 1 FROM club_links WHERE state='block' AND (
      (sender=visitor AND receiver IN (@me,@host)) OR (receiver=visitor AND sender IN (@me,@host))))`;
  const gardenRows=db.prepare("SELECT id,visitor,flower,created"+giftsVisible+" AND id<@before ORDER BY id DESC LIMIT 19");
  const giftDetail=db.prepare("SELECT id,visitor,flower,created,wish"+giftsVisible+" AND id=@id");
  const guestName=db.prepare("SELECT nickname FROM club_profiles WHERE id=? AND listed=1");
  const senderName=id=>guestName.get(id)?.nickname||"Участник №"+id;
  const nextWish=db.prepare("SELECT until_ms FROM garden_next WHERE host=? AND visitor=?");
  const lastFlower=db.prepare("SELECT id,flower FROM garden_gifts WHERE host=? AND visitor=? ORDER BY id DESC LIMIT 1");
  const sendWish=db.transaction((host,me,flower,wish)=>{
    const now=Date.now();
    if(nextWish.get(host,me)?.until_ms>now)return false;
    db.prepare("INSERT INTO garden_gifts(host,visitor,flower,wish,created) VALUES(?,?,?,?,?)")
      .run(host,me,flower,wish,new Date(now).toISOString());
    db.prepare("INSERT OR REPLACE INTO garden_next VALUES(?,?,?)").run(host,me,now+86400000);
    return true;
  });
  router.get("/garden/:id",(req,res)=>{
    const me=req.account.id,host=req.gardenHost;
    const before=Number(req.query.before??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before)||before<=0)return bad(res);
    const rows=gardenRows.all({me,host,before});
    const items=rows.slice(0,18).map(r=>({...r,name:senderName(r.visitor)}));
    const retryMs=Math.max(0,(nextWish.get(host,me)?.until_ms||0)-Date.now());
    res.json({items,more:rows.length>18,mine:lastFlower.get(host,me)?.flower||"",retryMs});
  });
  router.get("/garden/:id/gifts/:gift",(req,res)=>{
    const me=req.account.id,host=req.gardenHost,id=Number(req.params.gift);
    if(!Number.isSafeInteger(id))return bad(res);
    const row=giftDetail.get({me,host,id});
    if(!row)return missing(res);
    res.json({...row,name:senderName(row.visitor)});
  });
  router.post("/garden/:id",limit,(req,res)=>{
    const me=req.account.id,host=req.gardenHost,{flower,remove,giftId}=req.body||{};
    if(remove!==undefined||giftId!==undefined){
      // Older versions sent a visitor number. Never remove a whole collection.
      if(remove!==undefined&&(!Number.isSafeInteger(remove)||(me!==host&&me!==remove)))return no(res);
      const id=giftId===undefined?lastFlower.get(host,remove)?.id:giftId;
      if(!Number.isSafeInteger(id))return bad(res);
      const gift=giftDetail.get({me,host,id});
      if(!gift)return missing(res);
      if(me!==host&&me!==gift.visitor)return no(res);
      db.prepare("DELETE FROM garden_gifts WHERE host=? AND id=?").run(host,id);
    }else{
      if(me===host||typeof flower!=="string"||!Object.hasOwn(flowers,flower))return bad(res);
      const wish=req.body.wish===undefined?flowers[flower]:trim(req.body.wish);
      if(!wish||wish.length>300)return bad(res);
      if(!sendWish.immediate(host,me,flower,wish))return res.status(429).json({error:"Этому человеку можно дарить одно пожелание за 24 часа."});
      tell(host,me,"flower","/profile?garden=1");
    }
    res.sendStatus(204);
  });
  router.get("/contacts",(req,res)=>{
    const me=req.account.id;
    const peers=db.prepare("SELECT peer FROM contacts WHERE owner=?").all(me);
    const blocks=db.prepare("SELECT receiver id FROM club_links WHERE sender=? AND state='block'").all(me);
    res.json({items:peers.filter(r=>!hidden(me,r.peer)).map(r=>contact(me,r.peer)),blocks:blocks.map(r=>person(r.id))});
  });
  router.post("/block/:id",limit,(req,res)=>{
    const me=req.account.id,peer=Number(req.params.id);
    if(peer===me||!db.prepare("SELECT 1 FROM accounts WHERE id=?").get(peer))return bad(res);
    if(req.body.blocked===false)db.prepare("DELETE FROM club_links WHERE sender=? AND receiver=? AND state='block'").run(me,peer);
    else{
      db.prepare("DELETE FROM club_links WHERE sender=? AND receiver=? AND state='wave'").run(peer,me);
      db.prepare("INSERT OR REPLACE INTO club_links VALUES(?,?,'block')").run(me,peer);
    }
    res.sendStatus(204);
  });
  router.get("/conversations",(req,res)=>{
    const me=req.account.id;
    const peers=db.prepare(`SELECT peer,max(id) last,sum(unread) unread FROM (
      SELECT sender peer,id,1-seen unread FROM club_messages WHERE receiver=@me
      UNION ALL SELECT receiver peer,id,0 unread FROM club_messages WHERE sender=@me
      UNION ALL SELECT a.sender peer,0 id,0 unread FROM club_links a JOIN club_links b ON a.sender=b.receiver AND a.receiver=b.sender WHERE a.receiver=@me AND a.state='wave' AND b.state='wave'
    ) GROUP BY peer ORDER BY last DESC`).all({me});
    const last=db.prepare("SELECT sender,body,created FROM club_messages WHERE id=?");
    res.json(peers.filter(p=>!hidden(me,p.peer)).map(p=>({...contact(me,p.peer),last:last.get(p.last),unread:p.unread})));
  });
  router.use("/dm/:id",(req,res,next)=>{
    const me=req.account.id,id=Number(req.params.id);
    if(id===me||!Number.isSafeInteger(id)||hidden(me,id)||!db.prepare("SELECT 1 FROM accounts WHERE id=?").get(id))return no(res);
    req.peer=id;next();
  });
  router.get("/dm/:id/card",(req,res)=>{
    const p=contact(req.account.id,req.peer);
    res.json(p.listed?{...p,...publicCounts(req.peer)}:p);
  });
  router.post("/dm/:id/contact",limit,(req,res)=>{
    const me=req.account.id,id=req.peer,name=trim(req.body.alias);
    if(req.body.remove)db.prepare("DELETE FROM contacts WHERE owner=? AND peer=?").run(me,id);
    else if(!name||name.length>50)return bad(res);
    else db.prepare("INSERT OR REPLACE INTO contacts VALUES(?,?,?)").run(me,id,name);
    res.json(contact(me,id));
  });
  const conversation="((sender=@me AND receiver=@peer) OR (receiver=@me AND sender=@peer))";
  const conversationPins=db.prepare(`SELECT m.id,substr(m.body,1,100) body,m.created,
      p.message IS NOT NULL personal,s.message IS NOT NULL shared
    FROM club_messages m
    LEFT JOIN pins p ON p.message=m.id AND p.owner=@me AND p.peer=@peer
    LEFT JOIN shared_pins s ON s.message=m.id
    WHERE ${conversation} AND (s.message IS NOT NULL OR p.message IS NOT NULL)
    ORDER BY max(coalesce(p.pinned_at,0),coalesce(s.pinned_at,0)) DESC,p.rowid DESC,m.id DESC`);
  const msg=db.prepare("SELECT * FROM club_messages WHERE id=@id AND "+conversation);
  const reactionRows=db.prepare("SELECT owner,emoji FROM reactions WHERE scope=? AND target=?");
  function reactions(scope,id,me){
    const summary={};
    for(const r of reactionRows.all(scope,id)){
      if(hidden(me,r.owner))continue;
      summary[r.emoji]??={n:0,mine:false};summary[r.emoji].n++;if(r.owner===me)summary[r.emoji].mine=true;
    }
    return summary;
  }
  function react(scope,id,me,emoji){
    if(!emoji)db.prepare("DELETE FROM reactions WHERE scope=? AND target=? AND owner=?").run(scope,id,me);
    else db.prepare("INSERT OR REPLACE INTO reactions VALUES(?,?,?,?)").run(scope,id,me,emoji);
  }
  router.get("/dm/:id",(req,res)=>{
    const me=req.account.id,peer=req.peer,before=Number(req.query.before)||Number.MAX_SAFE_INTEGER;
    const focus=Number(req.query.focus);
    const select="SELECT id,sender,sender=@me mine,body,created,edited,seen,seen_at,reply,audio IS NOT NULL voice FROM club_messages WHERE "+conversation;
    if(!Number.isSafeInteger(before))return bad(res);
    let rows;
    if(req.query.focus!==undefined){
      if(!Number.isSafeInteger(focus)||!db.prepare(select+" AND id=@focus").get({me,peer,focus}))return missing(res);
      const left=db.prepare(select+" AND id<@focus ORDER BY id DESC LIMIT 40").all({me,peer,focus}).reverse();
      const right=db.prepare(select+" AND id>=@focus ORDER BY id LIMIT 60").all({me,peer,focus});
      rows=left.concat(right);
    }else rows=db.prepare(select+" AND id<@before ORDER BY id DESC LIMIT 100").all({me,peer,before}).reverse();
    const pins=conversationPins.all({me,peer});
    res.json({friend:contact(me,peer),pin:pins[0],pins,items:rows.map(r=>({...r,reactions:reactions("message",r.id,me)}))});
  });
  router.get("/dm/:id/voice/:mid",(req,res)=>{
    const row=msg.get({id:Number(req.params.mid),peer:req.peer,me:req.account.id});
    if(!row?.audio)return missing(res);res.json({audio:row.audio});
  });
  router.post("/dm/:id/read",(req,res)=>{
    const last=req.body.last;
    if(!Number.isSafeInteger(last))return bad(res);
    db.prepare("UPDATE club_messages SET seen=1,seen_at=? WHERE sender=? AND receiver=? AND id<=? AND seen=0").run(stamp(),req.peer,req.account.id,last);
    db.prepare("UPDATE alerts SET seen=1 WHERE owner=? AND actor=? AND kind='message' AND created<=(SELECT created FROM club_messages WHERE id=?)").run(req.account.id,req.peer,last);
    res.sendStatus(204);
  });
  router.post("/dm/:id/send",limit,(req,res)=>{
    const me=req.account.id,peer=req.peer,{audio,reply}=req.body;
    const text=audio?"🎙 Голосовое сообщение":trim(req.body.text);
    if(!text||text.length>3000||(audio&&!validAudio(audio))||(reply&&!msg.get({me,peer,id:reply})))return bad(res);
    db.prepare("INSERT INTO club_messages(sender,receiver,body,created,audio,reply) VALUES(?,?,?,?,?,?)").run(me,peer,text,stamp(),audio||null,reply||null);
    tell(peer,me,"message","/messages/"+me);
    res.sendStatus(204);
  });
  router.post("/dm/:id/action",limit,(req,res)=>{
    const me=req.account.id,peer=req.peer,{id,action,emoji}=req.body;
    if(!Number.isSafeInteger(id))return bad(res);
    const row=msg.get({me,peer,id});
    if(!row)return missing(res);
    if(action==="pinBoth")db.prepare("INSERT OR IGNORE INTO shared_pins(message,pinned_at) VALUES(?,?)").run(id,Date.now());
    else if(action==="unpinBoth")db.prepare("DELETE FROM shared_pins WHERE message=?").run(id);
    else if(action==="pin")db.prepare("INSERT OR REPLACE INTO pins(owner,peer,message,pinned_at) VALUES(?,?,?,?)").run(me,peer,id,Date.now());
    else if(action==="unpin")db.prepare("DELETE FROM pins WHERE owner=? AND peer=? AND message=?").run(me,peer,id);
    else if(action==="react"&&(!emoji||moods.includes(emoji))){
      react("message",id,me,emoji);
      if(emoji)later(row.sender,me,"reaction","message",id);
    }else if(row.sender!==me)return no(res);
    else if(action==="delete")db.prepare("DELETE FROM club_messages WHERE id=?").run(id);
    else if(action==="edit"&&!row.audio&&trim(req.body.text)&&trim(req.body.text).length<=3000)
      db.prepare("UPDATE club_messages SET body=?,edited=? WHERE id=?").run(trim(req.body.text),stamp(),id);
    else return bad(res);
    res.sendStatus(204);
  });
  return {router,tell,later,reactions,react,person,hidden,moods};
}

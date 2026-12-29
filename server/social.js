import {initCommunity} from "./community.js";
// Posts are shared with signed-in members only. A hidden card stays anonymous.
export function socialRoutes(router,db,limit,isAdmin,push,publicCounts,alertClock) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      body TEXT NOT NULL, image TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_by_owner ON posts(owner,id);
    CREATE TABLE IF NOT EXISTS post_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      post INTEGER NOT NULL REFERENCES posts ON DELETE CASCADE, UNIQUE(owner,post)
    );
    CREATE INDEX IF NOT EXISTS saved_by_user ON post_bookmarks(owner,id);
    CREATE INDEX IF NOT EXISTS saved_post ON post_bookmarks(post);
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      body TEXT NOT NULL, image TEXT NOT NULL, theme TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS story_author ON stories(owner,expires);
    CREATE INDEX IF NOT EXISTS story_expiry ON stories(expires);
    CREATE TABLE IF NOT EXISTS post_likes (
      post INTEGER REFERENCES posts ON DELETE CASCADE, owner INTEGER REFERENCES accounts ON DELETE CASCADE,
      PRIMARY KEY(post,owner)
    );
    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL REFERENCES posts ON DELETE CASCADE,
      owner INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE, body TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comments_by_post ON post_comments(post,id);
    CREATE TABLE IF NOT EXISTS post_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT, recipient INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      actor INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE, post INTEGER NOT NULL REFERENCES posts ON DELETE CASCADE,
      comment INTEGER REFERENCES post_comments ON DELETE CASCADE, seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS updates_by_user ON post_activity(recipient,seen,id);
  `);
  const network=initCommunity(db,push,isAdmin,limit,publicCounts,alertClock);
  const {tell,later,reactions,react,hidden,moods}=network;
  router.use(network.router);
  const visible=field=>`NOT EXISTS(SELECT 1 FROM club_links WHERE state='block' AND
    ((sender=@me AND receiver=${field}) OR (sender=${field} AND receiver=@me)))`;
  const person=db.prepare("SELECT id,nickname,face,frame,charm,photo FROM club_profiles WHERE id=? AND listed=1");
  const author=id=>person.get(id)||{id,nickname:"Участник №"+id,face:"good",frame:"mint"};
  const post=db.prepare("SELECT id,owner FROM posts p WHERE id=@id AND "+visible("p.owner"));
  const counts=db.prepare(`SELECT
    (SELECT count(*) FROM post_likes l WHERE l.post=@id AND ${visible("l.owner")}) likes,
    EXISTS(SELECT 1 FROM post_likes WHERE post=@id AND owner=@me) liked,
    (SELECT count(*) FROM post_comments c WHERE c.post=@id AND ${visible("c.owner")}) comments`);
  const bookmarked=db.prepare("SELECT 1 FROM post_bookmarks WHERE owner=? AND post=?");
  const format=(row,me)=>({...row,...counts.get({id:row.id,me}),author:author(row.owner),
    saved:!!bookmarked.get(me,row.id)});
  const no=res=>res.status(403).json({error:"Доступ закрыт."});
  const bad=res=>res.status(400).json({error:"Проверь текст и фотографию."});
  const missing=res=>res.status(404).json({error:"Запись удалена или недоступна."});
  const clean=value=>typeof value==="string"?value.trim():"";
  const validImage=image=>typeof image==="string"&&image.length<=200000&&
    (!image||/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image));

  // Return only the current member's saves, in the order they were saved.
  const savedPage=db.prepare(`SELECT p.*,b.id AS cursor FROM post_bookmarks b JOIN posts p ON p.id=b.post
    WHERE b.owner=@me AND b.id<@before AND ${visible("p.owner")} ORDER BY b.id DESC LIMIT 10`);
  router.get("/bookmarks",(req,res)=>{
    const me=req.account.id, before=Number(req.query.before??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before))return bad(res);
    const rows=savedPage.all({me,before});
    res.json({items:rows.slice(0,9).map(r=>format(r,me)),more:rows.length>9});
  });

  function layers(input){
    if(input==null)return "[]";
    if(!Array.isArray(input)||input.length>25||input.some(o=>!o||typeof o.symbol!=="string"||o.symbol.length>14||
      ![o.x,o.y,o.scale,o.angle].every(Number.isFinite)||o.scale<.1||o.scale>6||Math.abs(o.x)>200||Math.abs(o.y)>200))return null;
    return JSON.stringify(input.map(({symbol,x,y,scale,angle})=>({symbol,x,y,scale,angle})));
  }
  router.post("/edit/:kind/:id",limit,(req,res)=>{
    if(!["post","story"].includes(req.params.kind))return bad(res);
    const story=req.params.kind==="story",table=story?"stories":"posts",id=Number(req.params.id),me=req.account.id;
    const row=db.prepare("SELECT * FROM "+table+" WHERE id=?").get(id);
    if(!row||story&&row.expires<=Date.now())return missing(res);
    if(row.owner!==me)return no(res);
    const body=clean(req.body.text),image=req.body.image??row.image,theme=req.body.theme??row.theme,layout=layers(req.body.layout);
    if(!validImage(image)||(!body&&!image)||body.length>(story?200:2000)||!layout)return bad(res);
    if(story){
      if(!["mint","peach","night"].includes(theme))return bad(res);
      db.prepare("UPDATE stories SET body=?,image=?,theme=?,layout=?,edited=? WHERE id=?").run(body,image,theme,layout,stamp(),id);
    }else db.prepare("UPDATE posts SET body=?,image=?,edited=? WHERE id=?").run(body,image,stamp(),id);
    res.json({id});
  });
  const stamp=()=>new Date().toISOString();
  // Stories are read separately so opening the feed doesn't download every photo.
  const storyList=db.prepare(`SELECT owner,max(id) latest,max(expires) expires FROM stories s
    WHERE expires>@now AND ${visible("s.owner")} GROUP BY owner HAVING max(id)<@before
    ORDER BY latest DESC LIMIT 31`);
  const slides=db.prepare(`SELECT * FROM stories s WHERE owner=@id AND expires>@now
    AND ${visible("s.owner")} ORDER BY id`);
  router.get("/stories",(req,res)=>{
    const me=req.account.id, before=Number(req.query.before??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before))return bad(res);
    const now=Date.now();
    const rows=storyList.all({me,now,before});
    res.json({items:rows.slice(0,30).map(s=>({...s,author:author(s.owner)})),more:rows.length>30,now});
  });
  router.get("/stories/author/:id",(req,res)=>{
    const me=req.account.id, id=Number(req.params.id), now=Date.now();
    if(!Number.isSafeInteger(id))return missing(res);
    const items=slides.all({me,id,now});
    if(!items.length)return missing(res);
    res.json({author:author(id),items:items.map(r=>({...r,layout:JSON.parse(r.layout||"[]"),reactions:reactions("slide",r.id,me)})),now});
  });
  router.post("/stories",limit,(req,res)=>{
    const me=req.account.id,body=clean(req.body?.text),image=req.body?.image??"",theme=req.body?.theme??"mint";
    if(!validImage(image)||(!body&&!image)||body.length>200||!["mint","peach","night"].includes(theme))return bad(res);
    const layout=layers(req.body.layout);
    if(!layout)return bad(res);
    const now=Date.now(), expires=now+86400000;
    if(db.prepare("SELECT count(*) n FROM stories WHERE owner=? AND expires>?").get(me,now).n>=8)
      return res.status(400).json({error:"У тебя уже 8 историй. Удали одну или подожди, пока она исчезнет."});
    const latest=db.prepare("INSERT INTO stories(owner,body,image,theme,created,expires,layout) VALUES(?,?,?,?,?,?,?)")
      .run(me,body,image,theme,now,expires,layout).lastInsertRowid;
    res.json({owner:me,author:author(me),latest,expires,now});
  });
  router.delete("/stories/:id",limit,(req,res)=>{
    const me=req.account.id,id=Number(req.params.id);
    if(!Number.isSafeInteger(id))return missing(res);
    const item=db.prepare(`SELECT owner FROM stories s WHERE id=@id AND expires>@now AND ${visible("s.owner")}`)
      .get({me,id,now:Date.now()});
    if(!item)return missing(res);
    if(me!==item.owner&&!isAdmin(me))return res.sendStatus(403);
    db.prepare("DELETE FROM stories WHERE id=?").run(id);
    res.sendStatus(204);
  });
  router.use("/discuss/:kind/:id",(req,res,next)=>{
    const me=req.account.id,id=Number(req.params.id),story=req.params.kind==="story";
    if(!["story","post"].includes(req.params.kind)||!Number.isSafeInteger(id))return missing(res);
    const root=story?db.prepare("SELECT owner FROM stories WHERE id=? AND expires>?").get(id,Date.now()):post.get({id,me});
    if(!root||hidden(me,root.owner))return missing(res);
    req.thread={me,id,root,story,scope:req.params.kind,table:story?"story_comments":"post_comments"};
    next();
  });
  router.get("/discuss/:kind/:id",(req,res)=>{
    const {me,id,table,scope,story}=req.thread;
    const before=Number(req.query.before)||Number.MAX_SAFE_INTEGER;
    const rows=db.prepare(`SELECT * FROM ${table} c WHERE ${scope}=@id AND id<@before
      AND ${visible("c.owner")} ORDER BY id DESC LIMIT 51`).all({me,id,before});
    res.json({more:rows.length>50,items:rows.slice(0,50).reverse().map(c=>({...c,author:author(c.owner),reactions:reactions(scope,c.id,me)})),
      reactions:story?reactions("slide",id,me):{}});
  });
  router.post("/discuss/:kind/:id",limit,(req,res)=>{
    const {me,id,root,story,scope,table}=req.thread;
    const {action,emoji,comment}=req.body,body=clean(req.body.text);
    const row=comment&&Number.isSafeInteger(comment)&&db.prepare("SELECT * FROM "+table+" WHERE id=? AND "+scope+"=?").get(comment,id);
    if(comment&&(!row||hidden(me,row.owner)))return missing(res);
    if(action==="react"){
      if((!row&&!story)||(emoji&&!moods.includes(emoji)))return bad(res);
      react(row?scope:"slide",comment||id,me,emoji);
      if(emoji)later(row?row.owner:root.owner,me,"reaction",row?scope:"slide",comment||id,id);
    }else if(action==="delete"&&row){
      if(me!==root.owner&&me!==row.owner&&!isAdmin(me))return no(res);
      db.prepare("DELETE FROM "+table+" WHERE id=?").run(row.id);
    }else if(!body||body.length>600)return bad(res);
    else if(action==="edit"&&row){
      if(me!==row.owner)return no(res);
      db.prepare("UPDATE "+table+" SET body=?,edited=? WHERE id=?").run(body,stamp(),row.id);
    }else if(action==="write"){
      const cid=db.prepare("INSERT INTO "+table+"("+scope+",owner,body,created,parent) VALUES(?,?,?,?,?)").run(id,me,body,stamp(),comment||null).lastInsertRowid;
      if(row)later(row.owner,me,"reply",scope,cid,id);
      if(!row||row.owner!==root.owner)later(root.owner,me,"comment",scope,cid,id);
    }else return bad(res);
    res.sendStatus(204);
  });
  router.get("/story/:id",(req,res)=>{
    const me=req.account.id,row=db.prepare("SELECT * FROM stories WHERE id=? AND expires>?").get(Number(req.params.id),Date.now());
    if(!row||hidden(me,row.owner))return missing(res);
    res.json({items:[{...row,layout:JSON.parse(row.layout||"[]"),reactions:reactions("slide",row.id,me)}],author:author(row.owner),now:Date.now()});
  });
  router.get("/posts",(req,res)=>{
    const me=req.account.id, owner=Number(req.query.owner??0), before=Number(req.query.before??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(owner)||!Number.isSafeInteger(before))return bad(res);
    const rows=db.prepare(`SELECT * FROM posts p WHERE id<@before AND (@owner=0 OR owner=@owner)
      AND ${visible("p.owner")} ORDER BY id DESC LIMIT 10`).all({me,owner,before});
    res.json({items:rows.slice(0,9).map(r=>format(r,me)),more:rows.length>9});
  });
  router.post("/posts",limit,(req,res)=>{
    const me=req.account.id, body=clean(req.body?.text), image=req.body?.image??"";
    if(!validImage(image)||(!body&&!image)||body.length>2000)return bad(res);
    const created=new Date().toISOString();
    const id=db.prepare("INSERT INTO posts(owner,body,image,created) VALUES(?,?,?,?)").run(me,body,image,created).lastInsertRowid;
    res.json(format({id,owner:me,body,image,created,edited:null},me));
  });
  router.use("/posts/:id",(req,res,next)=>{
    const id=Number(req.params.id), me=req.account.id;
    if(!Number.isSafeInteger(id)||!(req.post=post.get({id,me})))return missing(res);
    next();
  });
  router.get("/posts/:id",(req,res)=>{
    res.json(format(db.prepare("SELECT * FROM posts WHERE id=?").get(req.post.id),req.account.id));
  });
  router.delete("/posts/:id",limit,(req,res)=>{
    if(req.post.owner!==req.account.id&&!isAdmin(req.account.id))return res.sendStatus(403);
    db.prepare("DELETE FROM posts WHERE id=?").run(req.post.id);
    res.sendStatus(204);
  });
  router.post("/posts/:id/bookmark",limit,(req,res)=>{
    if(typeof req.body?.saved!=="boolean")return bad(res);
    const sql=req.body.saved?"INSERT OR IGNORE INTO post_bookmarks(owner,post) VALUES(?,?)":
      "DELETE FROM post_bookmarks WHERE owner=? AND post=?";
    db.prepare(sql).run(req.account.id,req.post.id);
    res.json({saved:req.body.saved});
  });
  router.post("/posts/:id/like",limit,(req,res)=>{
    const me=req.account.id,{id,owner}=req.post;
    if(typeof req.body?.liked!=="boolean")return bad(res);
    if(req.body.liked){
      const changed=db.prepare("INSERT OR IGNORE INTO post_likes VALUES(?,?)").run(id,me).changes;
      if(changed)later(owner,me,"like","post",id);
    }else{
      db.prepare("DELETE FROM post_likes WHERE post=? AND owner=?").run(id,me);
      db.prepare("DELETE FROM post_activity WHERE actor=? AND post=? AND comment IS NULL").run(me,id);
    }
    res.json(counts.get({me,id}));
  });
  router.get("/posts/:id/comments",(req,res)=>{
    const before=Number(req.query.before??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before))return bad(res);
    const rows=db.prepare(`SELECT * FROM post_comments c WHERE post=@id AND id<@before
      AND ${visible("c.owner")} ORDER BY id DESC LIMIT 31`).all({me:req.account.id,id:req.post.id,before});
    res.json({items:rows.slice(0,30).reverse().map(c=>({...c,author:author(c.owner)})),more:rows.length>30});
  });
  router.post("/posts/:id/comments",limit,(req,res)=>{
    const me=req.account.id, body=clean(req.body?.text), {id,owner}=req.post;
    if(!body||body.length>600)return bad(res);
    const created=new Date().toISOString();
    const comment=db.prepare("INSERT INTO post_comments(post,owner,body,created) VALUES(?,?,?,?)").run(id,me,body,created).lastInsertRowid;
    later(owner,me,"comment","post",comment,id);
    res.json({id:comment,post:id,owner:me,author:author(me),body,created,parent:null,edited:null});
  });
  router.delete("/posts/:id/comments/:cid",limit,(req,res)=>{
    const me=req.account.id;
    const c=db.prepare("SELECT owner,id FROM post_comments WHERE post=? AND id=?").get(req.post.id,Number(req.params.cid));
    if(!c)return missing(res);
    if(me!==c.owner&&me!==req.post.owner&&!isAdmin(me))return res.sendStatus(403);
    db.prepare("DELETE FROM post_comments WHERE id=?").run(c.id);
    res.sendStatus(204);
  });
  const updates=` FROM post_activity a WHERE recipient=@me AND ${visible("a.actor")}`;
  router.get("/activity",(req,res)=>{
    const rows=db.prepare("SELECT id,actor,post,comment,seen"+updates+" ORDER BY id DESC LIMIT 20").all({me:req.account.id});
    res.json(rows.map(r=>({...r,name:author(r.actor).nickname})));
  });
  router.post("/activity/post/:id",(req,res)=>{
    db.prepare("UPDATE post_activity SET seen=1 WHERE recipient=? AND post=? AND seen=0").run(req.account.id,Number(req.params.id));
    res.sendStatus(204);
  });
  router.post("/activity/read",(req,res)=>{
    if(!Number.isSafeInteger(req.body?.last))return bad(res);
    db.prepare("UPDATE post_activity SET seen=1 WHERE recipient=? AND id<=? AND seen=0").run(req.account.id,req.body.last);
    res.sendStatus(204);
  });
  const unread=db.prepare("SELECT count(*) n"+updates+" AND seen=0");
  return {unread:me=>unread.get({me}).n,tell};
}

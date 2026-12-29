const text=(s,n)=>typeof s==="string"&&s.length<=n;
const audio=s=>text(s,4400000)&&/^data:audio\/(webm|mp4|ogg);base64,[a-zA-Z0-9+/=]+$/.test(s);
function valid(note){
  if(!note||!text(note.title,150)||!["lines","dots","plain"].includes(note.paper))return false;
  const {pages,tasks}=note;
  if(!Array.isArray(tasks)||tasks.length>200||tasks.some(t=>!t||!text(t.text,500)||typeof t.done!=="boolean"))return false;
  if(!Array.isArray(pages)||!pages.length||pages.length>500)return false;
  return pages.every(p=>p&&text(p.html,23000000)&&(!p.audio||audio(p.audio))
    &&(p.inkBottom===undefined||Number.isFinite(p.inkBottom)&&p.inkBottom>=0&&p.inkBottom<=34000000)
    &&(p.space===undefined||p.space==="px")
    &&(p.tracks===undefined||Array.isArray(p.tracks)&&p.tracks.length<=500&&p.tracks.every(t=>t&&audio(t.src)
      &&Number.isFinite(t.x)&&t.x>=0&&t.x<=100&&Number.isFinite(t.y)&&t.y>=0&&t.y<=34000000))
    &&Array.isArray(p.rows)&&p.rows.length<=12500&&p.rows.every(r=>r&&text(r.symbol,14)&&
      (!r.src||text(r.src,200000)&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(r.src))&&
      [r.x,r.y,r.scale,r.angle].every(Number.isFinite)&&r.scale>=.1&&r.scale<=5)
    &&Array.isArray(p.ink)&&p.ink.length<=250000&&p.ink.every(d=>d&&text(d.points,500000)&&/^[0-9., ]+$/.test(d.points)
      &&["pencil","marker","chalk"].includes(d.pen)&&/^#[0-9a-f]{6}$/i.test(d.color)));
}
export function bookRoutes(router,db,unlock){
  db.exec(`CREATE TABLE IF NOT EXISTS notebooks(
    id INTEGER PRIMARY KEY AUTOINCREMENT,owner INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,updated TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,content TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS books_by_owner ON notebooks(owner,updated)`);
  const missing=res=>res.status(404).json({error:"Заметка не найдена."});
  const conflict=res=>res.status(409).json({error:"Заметка уже изменилась. Сохрани отдельную копию."});
  router.post("/books/list",unlock,(req,res)=>res.json(db.prepare("SELECT id,title,updated,revision,json_array_length(content,'$.tasks') AS tasks FROM notebooks WHERE owner=? ORDER BY updated DESC").all(req.account.id)));
  router.post("/books/get",unlock,(req,res)=>{
    const row=db.prepare("SELECT id,revision,content FROM notebooks WHERE owner=? AND id=?").get(req.account.id,Number(req.body.id));
    if(!row)return missing(res);
    res.json({id:row.id,revision:row.revision,note:JSON.parse(row.content)});
  });
  router.post("/books/save",unlock,(req,res)=>{
    const {id,note,revision}=req.body;
    if(!valid(note))return res.status(400).json({error:"Проверь формат вложений и размер записи."});
    const owner=req.account.id,now=new Date().toISOString(),content=JSON.stringify(note);
    if(!id){
      const insert=db.prepare("INSERT INTO notebooks(owner,title,updated,content) VALUES(?,?,?,?)").run(owner,note.title,now,content);
      return res.json({id:insert.lastInsertRowid,revision:1});
    }
    const result=db.prepare("UPDATE notebooks SET title=?,updated=?,content=?,revision=revision+1 WHERE owner=? AND id=? AND revision=?")
      .run(note.title,now,content,owner,Number(id),Number(revision));
    if(!result.changes)return conflict(res);
    res.json({id,revision:Number(revision)+1});
  });
  router.post("/books/delete",unlock,(req,res)=>{
    if(!db.prepare("DELETE FROM notebooks WHERE owner=? AND id=? AND revision=?").run(req.account.id,Number(req.body.id),Number(req.body.revision)).changes)return conflict(res);
    res.json({ok:true});
  });
}

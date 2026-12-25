import { normalizeQuiz,validQuiz } from "../src/data/club.js";

const summary = q => JSON.stringify({
  title:q.title,description:q.description||"",cover:q.cover||"",length:q.questions.length
});
const item = ({text,image}) => ({text:text||"",image:image||""});

export function quizRoutes(router,db,auth,limit,isAdmin){
  if(!db.pragma("table_info(fun_tests)").some(c=>c.name==="summary")){
    db.transaction(()=>{
      db.exec("ALTER TABLE fun_tests ADD COLUMN summary TEXT; CREATE INDEX IF NOT EXISTS fun_owner ON fun_tests(owner,id)");
      const save=db.prepare("UPDATE fun_tests SET summary=? WHERE id=?");
      for(const row of db.prepare("SELECT id,quiz FROM fun_tests").all())save.run(summary(JSON.parse(row.quiz)),row.id);
    })();
  }
  // An author page never exposes the account name, email or private profile.
  const authorName="CASE WHEN p.listed=1 THEN p.nickname ELSE 'Автор №'||t.owner END";
  router.get("/tests",(req,res)=>{
    const rows=db.prepare(`SELECT t.id,t.owner,t.summary,${authorName} AS author FROM fun_tests t
      LEFT JOIN club_profiles p ON p.id=t.owner
      WHERE t.id<@before AND (@owner=0 OR t.owner=@owner) ORDER BY t.id DESC LIMIT 21`)
      .all({before:Number(req.query.before)||Number.MAX_SAFE_INTEGER,owner:Number(req.query.owner)||0});
    res.json({items:rows.slice(0,20).map(({id,owner,author,summary})=>({
      id,owner,author,...JSON.parse(summary),mine:owner===req.account?.id
    })),next:rows.length>20?rows[19].id:null});
  });
  router.get("/authors/:id",(req,res)=>{
    const id=Number(req.params.id);
    const row=db.prepare(`SELECT t.owner id,${authorName} nickname, count(*) total
      FROM fun_tests t LEFT JOIN club_profiles p ON p.id=t.owner WHERE t.owner=? GROUP BY t.owner`).get(id);
    if(!row)return res.status(404).json({error:"Нет опубликованных тестов."});
    if(req.account && !db.prepare("SELECT 1 FROM club_links WHERE state='block' AND ((sender=? AND receiver=?) OR (receiver=? AND sender=?))").get(id,req.account.id,id,req.account.id)){
      const profile=db.prepare("SELECT bio,face,frame,charm,photo,cover FROM club_profiles WHERE id=? AND listed=1").get(id);
      Object.assign(row,profile);
    }
    res.json(row);
  });
  router.get("/tests/:id",(req,res)=>{
    const row=db.prepare("SELECT quiz FROM fun_tests WHERE id=?").get(Number(req.params.id));
    if(!row)return res.status(404).json({error:"Такого теста уже нет."});
    res.json(normalizeQuiz(JSON.parse(row.quiz)));
  });
  function owner(req,res,next){
    if(Number(req.query.account)!==req.account.id)return res.status(403).json({error:"Аккаунт изменился."});
    next();
  }
  router.post("/tests",auth,owner,limit,(req,res)=>{
    if(!validQuiz(req.body))return res.status(400).json({error:"Проверь вопросы, разные ответы и результаты."});
    const q=normalizeQuiz(req.body);
    const data={title:q.title.trim(),description:q.description?.trim()||"",cover:q.cover||"",
      results:q.results.map(item),questions:q.questions.map(row=>({...item(row),options:row.options.map(o=>({...item(o),result:o.result}))}))};
    const id=db.transaction(()=>{
      const info=db.prepare("INSERT INTO fun_tests(owner,quiz,created,summary) VALUES(?,?,?,?)")
        .run(req.account.id,JSON.stringify(data),new Date().toISOString(),summary(data));
      db.prepare("INSERT INTO club_profiles(id,author) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET author=1").run(req.account.id);
      return info.lastInsertRowid;
    })();
    res.status(201).json({id});
  });
  router.delete("/tests/:id",auth,owner,(req,res)=>{
    const result=db.prepare("DELETE FROM fun_tests WHERE id=? AND (owner=? OR ?=1)")
      .run(Number(req.params.id),req.account.id,Number(isAdmin(req.account.id)));
    if (!result.changes) return res.status(403).json({error:"Доступ закрыт."});
    res.sendStatus(204);
  });
}

import {funTests,funRevision} from "../src/data/fun.js";
import {outcome} from "../src/data/club.js";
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
  if(!db.pragma("table_info(fun_tests)").some(c=>c.name==="revision"))db.exec("ALTER TABLE fun_tests ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
  db.exec(`CREATE TABLE IF NOT EXISTS fun_runs(
    id INTEGER PRIMARY KEY, test TEXT NOT NULL, revision INTEGER NOT NULL, owner INTEGER REFERENCES accounts ON DELETE CASCADE,
    visitor TEXT NOT NULL, title TEXT NOT NULL, result TEXT NOT NULL, winner INTEGER NOT NULL, answers TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(test,revision,visitor)
  )`);
  // Backfill only from the same revision. A later edit may have changed the meaning of an option.
  if(!db.pragma("table_info(fun_runs)").some(c=>c.name==="image")){
    db.transaction(()=>{
      db.exec("ALTER TABLE fun_runs ADD COLUMN image TEXT NOT NULL DEFAULT ''");
      db.exec(`UPDATE fun_runs AS r SET image=COALESCE((
        SELECT json_extract(t.quiz,'$.results['||r.winner||'].image') FROM fun_tests t
        WHERE t.id=CAST(r.test AS INTEGER) AND CAST(t.id AS TEXT)=r.test AND t.revision=r.revision
      ),'') WHERE r.owner IS NOT NULL AND test GLOB '[0-9]*'`);
    })();
  }
  function quizById(id){
    if(/^\d+$/.test(id)){
      const row=db.prepare("SELECT quiz,revision FROM fun_tests WHERE id=?").get(Number(id));
      return row&&{...normalizeQuiz(JSON.parse(row.quiz)),id,revision:row.revision};
    }
    const q=funTests.find(t=>t.id===id);
    return q&&{...normalizeQuiz(q),revision:funRevision};
  }
  router.get("/runs",auth,owner,(req,res)=>{
    res.json(db.prepare("SELECT id,test,title,result,image,created FROM fun_runs WHERE owner=? ORDER BY created DESC").all(req.account.id));
  });
  router.delete("/runs/:id",auth,owner,(req,res)=>{
    db.prepare("DELETE FROM fun_runs WHERE owner=? AND id=?").run(req.account.id,Number(req.params.id));
    res.sendStatus(204);
  });
  router.post("/run/:id",(req,res)=>{
    const id=req.params.id,me=req.account?.id||null;
    if(Number(req.query.account)!==(me||0))return res.sendStatus(403);
    let q=quizById(id);
    // Previous Android builds use the original prefix. Keep their totals separate.
    if(q&&req.body?.revision===1&&funTests.some(t=>t.id===id)){
      const length=["forest","palace","pond"].includes(id)?5:4;
      q={...q,revision:1,questions:q.questions.slice(0,length)};
    }
    if(!q||q.revision!==req.body?.revision)return res.status(409).json({error:"Тест изменён или удалён. Открой его заново."});
    const a=req.body.answers;
    if(!Array.isArray(a)||q.questions.length!==a.length||a.some((n,i)=>!Number.isInteger(n)||!q.questions[i].options[n]))return res.sendStatus(400);
    const visitor=me?"u"+me:"g"+String(req.get("x-user-id")||"").slice(0,100);
    const winner=outcome(a.map((n,i)=>q.questions[i].options[n].result));
    db.prepare(`INSERT INTO fun_runs(test,revision,owner,visitor,title,result,winner,answers,created,image) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(test,revision,visitor) DO UPDATE SET result=excluded.result,image=excluded.image,winner=excluded.winner,answers=excluded.answers,created=excluded.created`)
      .run(id,q.revision,me,visitor,q.title,q.results[winner].text||("Вариант "+(winner+1)),winner,JSON.stringify(a),new Date().toISOString(),me?q.results[winner].image||"":"");
    const counts=q.questions.map(row=>row.options.map(()=>0)),results=q.results.map(()=>0);
    let total=0;
    for(const run of db.prepare("SELECT answers,winner FROM fun_runs WHERE test=? AND revision=?").iterate(id,q.revision)){
      total++;results[run.winner]++;JSON.parse(run.answers).forEach((n,i)=>counts[i][n]++);
    }
    res.json({total,counts,results});
  });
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
    const row=quizById(req.params.id);
    if(!row)return res.status(404).json({error:"Такого теста уже нет."});
    res.json(row);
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
    if(req.body.editId){
      const updated=db.prepare("UPDATE fun_tests SET quiz=?,summary=?,revision=revision+1 WHERE id=? AND owner=? AND revision=?")
        .run(JSON.stringify(data),summary(data),Number(req.body.editId),req.account.id,req.body.revision);
      if(!updated.changes)return res.status(403).json({error:"Только автор может изменить актуальную версию."});
      return res.json({id:req.body.editId});
    }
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
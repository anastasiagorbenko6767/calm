import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import Database from "better-sqlite3";
import express from "express";
import { createDaily } from "../server/daily.js";
import { createForum } from "../server/forum.js";
import { createClub } from "../server/club.js";
import { moderation } from "../server/moderation.js";
import { validQuiz,outcome } from "../src/data/club.js";
import { funTests } from "../src/data/fun.js";

test("Every built-in result can be reached",()=>{
  for (const q of funTests){
    assert(validQuiz(q));
    assert.equal(q.questions.length,15);
    assert.equal(new Set(q.questions.map(row=>row[0])).size,15);
    assert(q.questions.every(row=>row.length===q.results.length+1));
    q.results.forEach((_,i)=>assert.equal(outcome(q.questions.map(()=>i)),i));
  }
  assert.equal(outcome([0,1,1,0]),0);
  assert(!validQuiz({...funTests[0],questions:[["?","A","A"]]}));
});

test("A long picture quiz supports several answers per result",()=>{
  const image="data:image/jpeg;base64,/9j/AAAA";
  const results=Array.from({length:8},(_,i)=>i?{text:"Итог "+i}:{image});
  const options=results.map((r,result)=>({...r,result}));
  const quiz={title:"Картинки",description:"Длинный тест",cover:image,results,
    questions:Array.from({length:200},(_,i)=>({text:"Выбери "+i,image,options:[...options,{text:"Другое",result:7}]}))};
  assert(validQuiz(quiz));
  assert.equal(outcome([4,7,3,7]),7);
  assert(!validQuiz({...quiz,cover:"https://other.invalid/file.png"}));
  assert(!validQuiz({...quiz,results:[{text:false,image},{image}]}));
  options[0].result=8;
  assert(!validQuiz(quiz));
});

test("Club access, rewards, consent, moderation and isolation",async t=>{
  const db=new Database(":memory:");
  db.pragma("foreign_keys=ON");
  db.exec(`CREATE TABLE accounts(id INTEGER PRIMARY KEY,name TEXT);
    INSERT INTO accounts VALUES (1,'one'),(2,'two'),(3,'three');
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,account_id INTEGER,expires_at TEXT);
    CREATE TABLE results(account_id INTEGER);
    INSERT INTO results VALUES(2);
  `);
  const isAdmin=moderation(db);
  db.exec("INSERT INTO forum_admin VALUES (1,1)");
  const app=express();
  const pass=(req,res,next)=>next();
  const auth=(req,res,next)=>req.account?next():res.sendStatus(401);
  app.use(express.json(),(req,res,next)=>{
    const id=Number(req.get("account"));
    if(id)req.account={id};
    next();
  });
  app.use("/daily",createDaily(db,auth));
  app.use("/forum",createForum(db,auth,pass));
  app.use("/club",createClub(db,auth,pass,isAdmin));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.close();db.close();});
  await once(server,"listening");
  async function send(id,path,body,status=200,account=id,method=body?"POST":"GET"){
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/club/"+path+"?account="+account,{
      method,headers:{account:String(id),"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    const text=await response.text();
    assert.equal(response.status,status,path+" "+text);
    if(text && response.ok)return JSON.parse(text);
  }
  await send(0,"profile",undefined,401);
  await send(1,"profile",undefined,403,2);
  const a=await send(1,"profile");
  assert.equal(a.listed,false);
  assert.equal((await send(1,"profile",{...a,cover:"aurora",frame:"night",charm:"sun"})).cover,"aurora");
  await send(1,"profile",{...a,cover:"invalid"},400);
  await send(1,"profile",{...a,charm:"crown",unlocked:["crown"]},400);
  const sequence=await send(1,"game",{});
  await send(1,"win",{sequence:[]},400);
  await send(1,"win",{sequence},204);
  await send(1,"win",{sequence},400);
  const prefs={...a,tags:["Книги"],nickname:"Лис",listed:true};
  await send(1,"profile",{...prefs,charm:"crown"});
  assert.deepEqual((await send(1,"people")).items,[]);
  await send(2,"profile",{...prefs,nickname:"Кит"});
  const [person]=(await send(1,"people")).items;
  assert.equal(person.nickname,"Кит");
  assert.deepEqual(Object.keys(person).sort(),["bio","charm","face","frame","id","nickname","photo","received","sent","shared","tags"]);
  await send(1,"people/2/link",{action:"wave"},204);
  await send(1,"people/2/messages",{text:"test"},403);
  assert.deepEqual(await send(2,"notifications"),{waves:1,unread:0,activity:0});
  assert.equal((await send(2,"inbox"))[0].mutual,0);
  await send(2,"people/1/link",{action:"wave"},204);
  await send(1,"people/2/messages",{text:"test"},204);
  assert.equal((await send(2,"people/1/messages"))[0].body,"test");
  assert.deepEqual(await send(2,"notifications"),{waves:0,unread:1,activity:0});
  assert.deepEqual(await send(3,"inbox"),[]);
  assert.equal((await send(2,"inbox"))[0].last.body,"test");
  await send(2,"people/1/read",{last:1},204);
  assert.deepEqual(await send(2,"notifications"),{waves:0,unread:0,activity:0});
  await send(3,"people/1/messages",undefined,403);
  await send(2,"people/1/link",{action:"block"},204);
  await send(1,"people/2/messages",undefined,403);
  assert.deepEqual((await send(1,"people")).items,[]);
  await send(1,"profile",a);
  await send(1,"people",undefined,403);
  await send(2,"tests",{title:"too short"},400);
  await send(2,"tests",funTests[0],201);
  const [q]=(await send(0,"tests")).items;
  assert.equal(q.mine,false);
  assert.equal((await send(0,"authors/2")).nickname,"Кит");
  assert.equal((await send(0,"tests/"+q.id)).questions[0].options[0].result,0);
  await send(2,"profile",a);
  assert.deepEqual(await send(0,"authors/2"),{id:2,nickname:"Автор №2",total:1});
  assert.equal((await send(2,"profile")).unlocked.includes("lilac"),true);
  await send(3,"tests/"+q.id,undefined,403,3,"DELETE");
  await send(1,"tests/"+q.id,undefined,204,1,"DELETE");
  await send(2,"feedback",{text:"Hello"},204);
  await send(2,"admin/feedback",undefined,403);
  assert.equal((await send(1,"admin/feedback"))[0].body,"Hello");
  await send(1,"admin/feedback/1",{},204);
  assert.equal((await send(1,"admin/feedback")).length,0);
  db.exec("INSERT INTO forum_topics VALUES(1,2,'a','b','date'); INSERT INTO forum_replies VALUES(1,1,3,'reply','date',NULL)");
  db.exec("INSERT INTO forum_replies VALUES(2,1,1,'followup','date',1),(3,1,2,'other','date',2); INSERT INTO forum_topics VALUES(2,1,'second','post','date')");
  await send(1,"admin/clear",{},404);
  await send(2,"admin/replies/2",undefined,403,2,"DELETE");
  await send(2,"admin/topics/1",undefined,403,2,"DELETE");
  await send(1,"admin/replies/2",undefined,204,1,"DELETE");
  assert.equal(db.prepare("SELECT parent_id FROM forum_replies WHERE id=3").get().parent_id,1);
  await send(1,"admin/topics/1",undefined,204,1,"DELETE");
  assert.deepEqual(db.prepare("SELECT id FROM forum_topics").all(),[{id:2}]);
  assert.equal(db.prepare("SELECT count(*) n FROM forum_replies").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM results").get().n,1);
  db.exec("DELETE FROM accounts WHERE id=1; INSERT INTO accounts VALUES(4,'one')");
  assert(!isAdmin(4));
  assert(!isAdmin(1));
});

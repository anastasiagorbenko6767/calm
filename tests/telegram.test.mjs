import {singleSheet} from "../src/lib/notebook.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import Database from "better-sqlite3";
import express from "express";
import { createDaily,localDay } from "../server/daily.js";
import { createJournal } from "../server/journal.js";
import { telegramLink } from "../server/telegram-link.js";
import { createTelegramBot } from "../server/telegram-bot.js";

test("Telegram pairing, draft recovery, appending, visit streak, privacy and unlink",async t=>{
  const db=new Database(":memory:");
  db.pragma("foreign_keys=ON");
  db.exec("CREATE TABLE accounts(id INTEGER PRIMARY KEY); INSERT INTO accounts VALUES(1),(2); CREATE TABLE sessions(token_hash TEXT PRIMARY KEY); INSERT INTO sessions VALUES('s1'),('s2')");
  const auth=(req,res,next)=>{req.account={id:+req.get("account")};req.sessionHash="s"+req.account.id;next();};
  const app=express();
  app.use(express.json());
  app.use("/daily",createDaily(db,auth));
  app.use(createJournal(db,auth,async pin=>pin,async(a,b)=>a===b,()=>false,()=>{}));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.close();db.close();});
  await once(server,"listening");
  async function send(account,path,body,status=200,method=body?"POST":"GET"){
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/"+path,{
      method,headers:{account:String(account),"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    assert.equal(response.status,status,path);
    if(status===200)return response.json();
  }
  const link=telegramLink(db);
  const responses=[],model=[];
  const create=()=>createTelegramBot({link,
    api:async(method,payload)=>{if(method==="sendMessage")responses.push(payload);},
    askQualm:async q=>{model.push(q.message);return {reply:"OK"};}
  });
  let handle=create();
  const chat={type:"private",id:12},from={id:12};
  const msg=text=>handle({message:{chat,from,text}});
  const press=data=>handle({callback_query:{id:"q",message:{chat},from,data}});
  const choose=async()=>{
    await msg("/diary");
    const button=responses.at(-1).reply_markup.inline_keyboard[0][0];
    await press(button.callback_data);
    return button.callback_data;
  };
  await handle({message:{chat:{type:"group",id:5},from,text:"/link"}});
  assert.equal(responses.length,0);
  await msg("/link");
  const code=responses.at(-1).text.split("\n\n")[1],zone="Europe/Moscow";
  assert.equal(code.length,12);
  await send(1,"telegram",{code,zone},403);
  const {token}=await send(1,"setup",{pin:"0123"});
  await send(2,"telegram",{code,zone,token},403);
  await send(1,"telegram",{code,zone,token},204);
  assert.deepEqual(await send(1,"telegram"),{link:{zone}});
  assert.deepEqual(await send(2,"telegram"),{link:null});
  const day=localDay(zone);
  const yesterday=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
  db.prepare("INSERT INTO daily_activity(account_id,day,phrase) VALUES(1,?,?)").run(yesterday,"test");
  await msg("/today");
  assert.match(responses.at(-1).text,/подряд: 2/);
  const entry=()=>db.prepare("SELECT * FROM journal_entries WHERE account_id=1 AND day=?").get(day);
  db.prepare("INSERT INTO journal_entries VALUES(1,?,'calm','До')").run(day);
  const first=await choose();
  handle=create();
  await msg("После");
  assert.equal(entry().note,"До\n\nПосле");
  assert.equal(entry().mood,first.split(":")[2]);
  await send(1,"entry",{token,day,mood:"joy",note:"Конфликт",previous:{note:"До",mood:"calm"}},409);
  await send(1,"delete",{token,day,previous:null},409);
  await send(1,"entry",{token,day,mood:entry().mood,note:entry().note,previous:entry()});
  await msg("После");
  await press(first);
  assert.equal(entry().note,"До\n\nПосле");
  const again=await choose();
  await press("skip:"+again.split(":")[1]);
  assert.equal(entry().note,"До\n\nПосле");
  assert.equal(db.prepare("SELECT count(*) n FROM daily_activity").get().n,2);
  await choose();
  db.exec("UPDATE telegram_links SET until=0");
  await msg("Просроченная запись");
  await choose();
  await send(1,"telegram",{account:1},204,"DELETE");
  handle=create();
  await msg("После отключения");
  assert.equal(entry().note,"До\n\nПосле");
  assert.deepEqual(model,[]);
  assert.equal(link.connect(2,code,zone),false);
  const stale=link.issue(12);
  db.exec("UPDATE telegram_codes SET expires=0");
  assert.equal(link.connect(2,stale,zone),false);
  await msg("/chat");
  await msg("Привет");
  assert.deepEqual(model,["Привет"]);
});
test("Notebook unlock, session isolation, stale revisions and media",async t=>{
  const db=new Database(":memory:");
  db.pragma("foreign_keys=ON");
  db.exec("CREATE TABLE accounts(id INTEGER PRIMARY KEY); INSERT INTO accounts VALUES(1),(2); CREATE TABLE sessions(token_hash TEXT PRIMARY KEY); INSERT INTO sessions VALUES('s1'),('s2')");
  const auth=(req,res,next)=>{req.account={id:+req.get("account")};req.sessionHash="s"+req.account.id;next();};
  const app=express();
  app.use(express.json({limit:"24mb"}));
  app.use("/daily",createDaily(db,auth));
  app.use(createJournal(db,auth,async pin=>pin,async(a,b)=>a===b,()=>false,()=>{}));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.close();db.close();});
  await once(server,"listening");
  async function send(account,path,body,status=200,method=body?"POST":"GET"){
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/"+path,{
      method,headers:{account:String(account),"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    assert.equal(response.status,status,path);
    if(status===200)return response.json();
  }

  const {token}=await send(1,"setup",{pin:"0123"});
  const second=await send(2,"setup",{pin:"8989"});
  const note={title:"Monday",paper:"dots",tasks:[{done:false,text:"Read"}],pages:[
    {html:"<strong>Hello</strong>",rows:[],ink:[{pen:"chalk",color:"#123abc",points:"0,0 1,1"}],audio:"data:audio/webm;base64,AAAA"}]};
  const {id,revision}=await send(1,"books/save",{token,note});
  assert.deepEqual((await send(1,"books/get",{token,id})).note,note);
  await send(2,"books/get",{token,id},403);
  await send(2,"books/get",{token:second.token,id},404);
  await send(2,"books/delete",{token:second.token,id,revision},409);
  await send(1,"books/save",{token,id,revision,note});
  await send(1,"books/save",{token,id,revision,note},409);
  const track={src:note.pages[0].audio,x:50,y:130};
  const page={html:"я".repeat(1600000),space:"px",tracks:[track,{...track,y:250}],rows:[],ink:[]};
  const large={...note,paper:"plain",pages:[page]};
  const saved=await send(1,"books/save",{token,note:large});
  const sheet=(await send(1,"books/get",{token,id:saved.id})).note.pages[0];
  assert.equal(sheet.html.length,1600000);
  assert.deepEqual(sheet.tracks,page.tracks);
  page.tracks[0].src="https://invalid.test/audio";
  await send(1,"books/save",{token,note:large},400);
  await send(1,"books/renew",{token});
  await send(1,"lock",{token},204);
  await send(1,"books/list",{token},403);
});

test("Old sheets preserve content, stickers, ink and voice without repeat conversion",()=>{
  const sheet={html:"Hello",rows:[{x:50,y:75,symbol:"🌻"}],ink:[{points:"50,0 1000,2500"}],audio:"data:audio/webm;base64,AAAA"};
  const result=singleSheet([sheet,{...sheet,html:"<b>World</b>"}],[400,600]);
  assert.equal(result.html,"<div>Hello</div><div><b>World</b></div>");
  assert.deepEqual(result.rows.map(r=>r.y),[300,850]);
  assert.deepEqual(result.ink.map(s=>s.points),["50,0 1000,100","50,400 1000,550"]);
  assert.deepEqual(result.tracks.map(s=>s.y),[364,964]);
  assert.equal(result.tracks[1].src,sheet.audio);
  assert.deepEqual(singleSheet([result],[700]),result);
});

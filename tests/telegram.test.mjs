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

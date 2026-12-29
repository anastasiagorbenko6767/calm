import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import Database from "better-sqlite3";
import express from "express";
import {undoWindowMs} from "../server/pendingAlerts.js";
import {createClub} from "../server/club.js";
import {replyStickers,splitReply,replyText,replyPreview,asSticker} from "../src/lib/stickers.js";
import {fromHex,toHex} from "../src/lib/glow.js";
import {board,toggle,solved} from "../src/lib/pondGames.js";
import quizzes from "../src/data/quizzes.js";
import {computeResult,validAnswers} from "../src/lib/scoring.js";

async function setup(t){
  // Advance only the alert queue, leaving HTTP timeouts and the SSE stream alone.
  let now=Date.now(),wake;
  const clock={now:()=>now,delay(fn,ms){wake={fn,at:now+ms};return wake;}};
  function advance(ms=undoWindowMs){
    now+=ms;
    while(wake&&wake.at<=now){
      const {fn}=wake;
      wake=null;
      fn();
    }
  }
  const db=new Database(":memory:");
  db.exec(`
    CREATE TABLE accounts(id INTEGER PRIMARY KEY,name TEXT);
    INSERT INTO accounts VALUES (1,'admin'),(2,'private name'),(3,'hidden'),(4,'other');
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,account_id INTEGER,expires_at TEXT);
    INSERT INTO sessions VALUES('s2',2,'2099-01-01');
    CREATE TABLE daily_activity(account_id INTEGER,phrase TEXT,day TEXT);
  `);
  const app=express();
  app.use(express.json(),(req,res,next)=>{
    const id=Number(req.get("account"));
    if(id){req.account={id};req.sessionHash="s"+id;}
    next();
  });
  const auth=(req,res,next)=>req.account?next():res.sendStatus(401);
  app.use(createClub(db,auth,(req,res,next)=>next(),id=>id===1,clock));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.closeAllConnections();server.close();db.close();});
  await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port+"/";
  async function send(id,path,body,status=200,method=body?"POST":"GET"){
    const response=await fetch(url+path+(path.includes("?")?"&":"?")+"account="+id,{
      method,headers:{account:String(id),"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    const text=await response.text();
    assert.equal(response.status,status,path+" "+text);
    if(text&&response.ok)return JSON.parse(text);
  }
  return {send,db,url,advance};
}

test("Posts, reactions, moderation, anonymous profiles and mutual blocks",async t=>{
  const {advance,send,db}=await setup(t);
  await send(0,"posts",undefined,401);
  await send(2,"posts",{text:"  "},400);
  await send(2,"posts",{image:"https://not-allowed.test"},400);
  const a=await send(2,"profile");
  await send(2,"profile",{...a,nickname:"Secret"});
  const p=await send(2,"posts",{text:"Лето",image:"data:image/jpeg;base64,/9j/AAAA"});
  const path="posts/"+p.id;
  assert.equal(p.author.nickname,"Участник №2");
  assert.deepEqual((await send(3,"posts?owner=2")).items,[p]);
  assert.equal((await send(3,"posts?owner=2&before="+p.id)).items.length,0);
  for(let i=0;i<2;i++)assert.equal((await send(3,path+"/like",{liked:true})).likes,1);
  assert.equal((await send(2,path)).liked,0);
  const row=await send(3,path+"/comments",{text:"Отлично!"});
  advance();
  assert.equal((await send(2,"notifications")).activity,2);
  assert.equal((await send(3,"notifications")).activity,0);
  const [event]=await send(2,"activity");
  assert.equal(event.post,p.id);
  await send(3,"activity/post/"+p.id,{},204);
  assert.equal((await send(2,"notifications")).activity,2);
  await send(2,"activity/post/"+p.id,{},204);
  assert.equal((await send(2,"notifications")).activity,0);
  await send(2,"activity/read",{last:event.id},204);
  assert.equal((await send(2,"notifications")).activity,0);
  assert.deepEqual((await send(2,path+"/comments")).items,[row]);
  await send(4,path+"/comments/"+row.id,undefined,403,"DELETE");
  await send(2,path+"/comments/"+row.id,undefined,204,"DELETE");
  assert.equal((await send(3,path+"/like",{liked:false})).likes,0);
  assert.equal((await send(2,"activity")).length,0);
  await send(3,path+"/comments",{text:"Hidden after block"});
  for(const id of [2,3]){
    await send(id,"profile",{...a,listed:true,nickname:"Public "+id,tags:["Книги"]});
  }
  assert.equal((await send(3,path)).author.nickname,"Public 2");
  await send(2,"people/3/link",{action:"block"},204);
  assert.deepEqual((await send(3,"posts")).items,[]);
  await send(3,path+"/like",{liked:true},404);
  await send(3,path+"/comments",{text:"x"},404);
  assert.equal((await send(2,path)).comments,0);
  assert.equal((await send(2,"notifications")).activity,0);
  await send(4,path,undefined,403,"DELETE");
  await send(1,path,undefined,204,"DELETE");
  assert.equal(db.prepare("SELECT count(*) n FROM post_comments").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM post_activity").get().n,0);
});

test("Live alerts contain only event types, follow session lifetime and resume after disconnect",async t=>{
  const {advance,url,send,db}=await setup(t);
  const p=await send(2,"posts",{text:"Personal text"});
  const {token}=await send(2,"push-ticket",{});
  const connect=async(value,last=0)=>fetch(url+"push-stream",{headers:{Authorization:"Bearer "+value,"Last-Event-ID":String(last)},signal:AbortSignal.timeout(6000)});
  assert.equal((await connect("invalid")).status,401);
  const reader=(await connect(token)).body.getReader();
  const next=async()=>new TextDecoder().decode((await reader.read()).value);
  assert.match(await next(),/ready/);
  await send(3,"posts/"+p.id+"/like",{liked:true});
  advance();
  assert.equal(await next(),"id: 1\ndata: like\n\n");
  await reader.cancel();
  await send(3,"posts/"+p.id+"/comments",{text:"Content"});
  advance();
  const retry=(await connect(token,1)).body.getReader();
  assert.equal(new TextDecoder().decode((await retry.read()).value),"id: 2\ndata: comment\n\n");
  await retry.cancel();
  db.exec("DELETE FROM sessions");
  assert.equal((await connect(token)).status,401);
});

test("Pond game trophies are checked, scoped and not replayable",async t=>{
  const {send}=await setup(t);
  await send(2,"pond/pairs/finish",{moves:[1,1]},400);
  const deck=await send(2,"pond/pairs",{});
  const moves=deck.map((_,i)=>i).sort((a,b)=>deck[a]-deck[b]);
  assert(!solved("pairs",deck,moves.slice(0,10)));
  await send(3,"pond/pairs/finish",{moves},400);
  assert.deepEqual(await send(2,"pond/pairs/finish",{moves}),{best:6,wins:1});
  await send(2,"pond/pairs/finish",{moves},400);
  const initial=await send(2,"pond/lights",{});
  const solution=Array.from({length:512},(_,n)=>Array.from({length:9},(_,i)=>i).filter(i=>n&(1<<i))).find(seq=>solved("lights",initial,seq));
  assert.equal(solution.reduce(toggle,initial),511);
  await send(2,"pond/lights/finish",{moves:solution});
  const sequence=await send(2,"game",{});
  await send(2,"win",{sequence},204);
  const rewards=(await send(2,"profile")).unlocked;
  for(const key of ["lotus","firefly","opal"])assert(rewards.includes(key));
  assert(!(await send(3,"profile")).unlocked.includes("opal"));
  for(let i=0;i<9;i++){
    const mask=board("lights",()=>i);
    assert(mask!==511&&toggle(mask,i)===511);
  }
});

test("New IPIP scales score direct and reverse items consistently",()=>{
  assert.equal(new Set(quizzes.map(q=>q.slug)).size,quizzes.length);
  const scales=quizzes.filter(q=>q.recent);
  assert.equal(scales.length,6);
  for(const q of scales){
    assert(validAnswers(q,[5,5,1,1]));
    assert.equal(computeResult(q,[5,5,1,1]).score,20);
    assert.equal(computeResult(q,[1,1,5,5]).score,4);
    assert.equal(computeResult(q,[3,3,3,3]).score,12);
  }
});

test("Only the viewer sees their own saves, in saved order, respecting blocks and deletion",async t=>{
  const {send,db}=await setup(t);
  await send(0,"bookmarks",undefined,401);
  const a=await send(2,"posts",{text:"One"});
  const b=await send(2,"posts",{text:"Two"});
  for(const id of [b.id,a.id,a.id])await send(3,"posts/"+id+"/bookmark",{saved:true});
  await send(3,"posts/"+a.id+"/bookmark",{saved:"true"},400);
  const list=(await send(3,"bookmarks")).items;
  assert.deepEqual(list.map(i=>i.id),[a.id,b.id]);
  assert.deepEqual((await send(3,"bookmarks?before="+list[0].cursor)).items.map(i=>i.id),[b.id]);
  assert.equal((await send(3,"posts/"+a.id)).saved,true);
  assert.equal((await send(2,"posts/"+a.id)).saved,false);
  assert.equal((await send(2,"bookmarks?owner=3")).items.length,0);
  assert.deepEqual(await send(2,"activity"),[]);
  await send(3,"posts/"+a.id+"/bookmark",{saved:false});
  assert.equal((await send(3,"bookmarks")).items.length,1);
  db.exec("INSERT INTO club_links VALUES(2,3,'block')");
  assert.deepEqual((await send(3,"bookmarks")).items,[]);
  await send(3,"posts/"+b.id+"/bookmark",{saved:true},404);
  await send(2,"posts/"+b.id,undefined,204,"DELETE");
  assert.equal(db.prepare("SELECT count(*) n FROM post_bookmarks").get().n,0);
});

test("Stories are grouped, use public author data, expire after 24 hours and respect moderation",async t=>{
  const {send,db}=await setup(t);
  await send(0,"stories",undefined,401);
  await send(2,"stories",{text:" "},400);
  await send(2,"stories",{image:"https://fake.invalid/f.jpg"},400);
  await send(2,"stories",{text:"x".repeat(201)},400);
  await send(2,"stories",{text:"Text",theme:"missing"},400);
  const a=await send(2,"stories",{text:"Sunshine",theme:"peach"});
  const b=await send(2,"stories",{image:"data:image/jpeg;base64,/9j/AAAA"});
  assert.equal(b.expires-b.now,86400000);
  const list=(await send(3,"stories")).items;
  assert.equal(list.length,1);
  assert.equal(list[0].latest,b.latest);
  assert.equal(list[0].author.nickname,"Участник №2");
  assert.ok(!("image" in list[0]));
  const set=await send(3,"stories/author/2");
  assert.equal(set.items.length,2);
  assert.equal(set.items[0].theme,"peach");
  await send(3,"stories/"+b.latest,undefined,403,"DELETE");
  await send(1,"stories/"+b.latest,undefined,204,"DELETE");
  assert.equal((await send(3,"stories/author/2")).items.length,1);
  db.exec("INSERT INTO club_links VALUES(3,2,'block')");
  assert.equal((await send(3,"stories")).items.length,0);
  await send(3,"stories/author/2",undefined,404);
  db.prepare("UPDATE stories SET expires=? WHERE id=?").run(Date.now()-1,a.latest);
  assert.equal((await send(4,"stories")).items.length,0);
  await send(4,"stories/author/2",undefined,404);
  const c=await send(2,"stories",{text:"A new day"});
  await send(2,"stories/"+c.latest,undefined,204,"DELETE");
  assert.deepEqual((await send(4,"stories")).items,[]);
  for(let i=0;i<8;i++)await send(4,"stories",{text:"Story "+i});
  await send(4,"stories",{text:"Limit"},400);
  db.exec("DELETE FROM accounts WHERE id=4");
  assert.equal(db.prepare("SELECT count(*) n FROM stories WHERE owner=4").get().n,0);
});
test("Direct chats, private contact names, voice ownership, read receipts, pins and block",async t=>{
  const {send,url}=await setup(t);
  const a="dm/2",b="dm/3";
  const {token}=await send(2,"push-ticket",{});
  const check=async()=>await (await fetch(url+"push-check",{headers:{Authorization:"Bearer "+token}})).json();
  assert.equal((await check()).unread,false);
  await send(2,b+"/contact",{alias:"Мой друг"});
  assert.equal((await send(2,b+"/card")).alias,"Мой друг");
  assert.equal((await send(4,b+"/card")).alias,undefined);
  await send(3,a+"/send",{text:"Hello"},204);
  const id=(await send(2,b)).items[0].id;
  assert.equal((await send(2,"conversations"))[0].unread,1);
  assert.deepEqual(await check(),{seq:1,kind:"message",unread:true});
  await send(2,b+"/action",{id,action:"edit",text:"X"},403);
  await send(3,a+"/action",{id,action:"edit",text:"Hello!"},204);
  await send(2,b+"/action",{id,action:"pin"},204);
  assert.equal((await send(2,b)).pin.body,"Hello!");
  assert.equal((await send(3,a)).pin,undefined);
  await send(2,b+"/read",{last:id},204);
  assert.equal((await check()).unread,false);
  assert.ok((await send(3,a)).items[0].seen_at);
  await send(2,b+"/action",{id,action:"react",emoji:"💚"},204);
  assert.equal((await send(3,a)).items[0].reactions["💚"].n,1);
  const audio="data:audio/webm;base64,AAAA";
  await send(2,b+"/send",{audio,reply:id},204);
  const voice=(await send(3,a)).items.at(-1);
  assert.equal((await send(3,a+"/voice/"+voice.id)).audio,audio);
  await send(4,a+"/voice/"+voice.id,undefined,404);
  await send(3,a+"/action",{id,action:"delete"},204);
  assert.equal((await send(2,b)).pin,undefined);
  await send(3,"block/2",{blocked:true},204);
  await send(2,b+"/send",{text:"Hello"},403);
  await send(3,a+"/voice/"+voice.id,undefined,403);
  await send(2,"push-ticket",undefined,204,"DELETE");
  assert.equal((await fetch(url+"push-check",{headers:{Authorization:"Bearer "+token}})).status,401);
});

test("Story and post editing is owner-only. Replies and reactions stay in their threads",async t=>{
  const {advance,send}=await setup(t);
  for(const kind of ["story","post"]){
    const row=await send(2,kind==="story"?"stories":"posts",{text:"My post"});
    const id=row.latest||row.id,path=kind+"/"+id;
    const layout=[{symbol:"💚",x:20,y:60,scale:1.6,angle:-5}];
    await send(3,"edit/"+path,{text:"Oops"},403);
    await send(2,"edit/"+path,{text:"Edit",layout});
    if(kind==="story"){
      assert.deepEqual((await send(3,path)).items[0].layout,layout);
      await send(3,"discuss/"+path,{action:"react",emoji:"🐸"},204);
      assert.equal((await send(2,path)).items[0].reactions["🐸"].n,1);
    }
    const endpoint="discuss/"+path;
    await send(3,endpoint,{action:"write",text:"Comment"},204);
    const comment=(await send(2,endpoint)).items[0].id;
    await send(2,endpoint,{action:"edit",text:"X",comment},403);
    await send(3,endpoint,{action:"edit",text:"Edited",comment},204);
    await send(4,endpoint,{action:"react",emoji:"🔥",comment},204);
    await send(4,endpoint,{action:"write",text:"Reply",comment},204);
    const {items}=await send(3,endpoint);
    assert.equal(items[0].body,"Edited");
    assert.equal(items[0].reactions["🔥"].n,1);
    assert.equal(items[1].parent,comment);
    advance();
    assert.equal((await send(3,"alerts"))[0].kind,"reply");
    await send(2,endpoint,{action:"delete",comment},204);
    assert.equal((await send(4,endpoint)).items[0].parent,null);
  }
  const last=(await send(3,"alerts"))[0];
  await send(3,"alerts/read",{id:last.id,through:true},204);
  assert.equal((await send(3,"badge")).total,0);
});

test("Quiz versions, private results, statistics and author edits",async t=>{
  const {send}=await setup(t);
  const test={title:"Demo",results:["Yes","No"],questions:[["One","A","B"],["Two","Y","N"]]};
  const {id}=await send(2,"tests",test,201);
  const quiz=await send(3,"tests/"+id);
  assert.equal(quiz.revision,1);
  const path="run/"+id;
  await send(3,path,{revision:1,answers:[0,1]});
  await send(3,path,{revision:1,answers:[1,1]});
  const stats=await send(4,path,{revision:1,answers:[0,1]});
  assert.equal(stats.total,2);
  assert.equal(stats.results.reduce((n,count)=>n+count,0),2);
  const same=await send(4,path,{revision:1,answers:[1,1]});
  assert.deepEqual(same.results,[0,2]);
  assert.deepEqual(stats.counts,[[1,1],[0,2]]);
  assert.equal((await send(3,"runs")).length,1);
  assert.equal((await send(2,"runs")).length,0);
  await send(3,"tests",{...quiz,editId:id},403);
  await send(2,"tests",{...quiz,editId:id,title:"Update"});
  await send(3,path,{revision:1,answers:[0,1]},409);
  assert.equal((await send(4,path,{revision:2,answers:[0,1]})).total,1);
});

test("A saved picture belongs to the winner and original version, not later edits",async t=>{
  const {send}=await setup(t);
  const image="data:image/jpeg;base64,/9j/AAAA";
  const quiz={title:"Picture",results:[{text:"Yes",image},{text:"No"}],questions:[["One","A","B"],["Two","Y","N"]]};
  const {id}=await send(2,"tests",quiz,201);
  await send(3,"run/"+id,{revision:1,answers:[0,0]});
  await send(4,"run/"+id,{revision:1,answers:[0,0]});
  await send(4,"run/"+id,{revision:1,answers:[1,1]});
  assert.equal((await send(4,"runs"))[0].image,"");
  await send(2,"tests",{...quiz,revision:1,editId:id,results:["Changed","No"]});
  assert.equal((await send(3,"runs"))[0].image,image);
  assert.deepEqual(await send(2,"runs"),[]);
  const forest=await send(3,"tests/forest");
  assert.equal(forest.questions.length,15);
  assert.equal((await send(4,"run/forest",{revision:1,answers:Array(5).fill(1)})).total,1);
  assert.equal((await send(3,"run/forest",{revision:forest.revision,answers:Array(15).fill(1)})).results[1],1);
});

test("Fifteen solvable levels per game, progress and real daily streaks",async t=>{
  const {send,db}=await setup(t);
  for(let n=1;n<=15;n++){
    const deck=board("pairs",max=>max-1,n);
    assert.equal(deck.length,2*(n+2));
    const lights=board("lights",max=>max-1,n);
    assert.ok(solved("lights",lights,lights.answer));
  }
  const last=await send(2,"pond/lights",{level:15});
  await send(2,"pond/lights/finish",{moves:last.answer});
  const sequence=await send(2,"game",{level:15});
  assert.equal(sequence.length,18);
  await send(2,"win",{sequence},204);
  assert.equal((await send(2,"levels")).length,2);
  const add=day=>db.prepare("INSERT INTO daily_activity VALUES(2,'phrase',?)").run(day);
  for(const day of ["2026-03-01","2026-03-03","2026-03-04"])add(day);
  assert.ok(!(await send(2,"profile")).unlocked.includes("gold"));
  add("2026-03-05");
  assert.ok((await send(2,"profile")).unlocked.includes("gold"));
});

test("Profile totals, personal names, milestones and last seen respect visibility and blocks",async t=>{
  const {send,db}=await setup(t);
  const card="dm/2/card";
  await send(2,"presence",{});
  const hidden=await send(3,card);
  assert.equal(hidden.lastSeen,null);
  assert.equal(hidden.achievements,undefined);
  assert.equal(hidden.phrases,undefined);
  await send(2,"profile",{...await send(2,"profile"),listed:true,cover:"dusk",nickname:"Аня",tags:["Книги"]});
  db.prepare("INSERT INTO daily_activity VALUES(2,'phrase','2026-03-01')").run();
  const complete=db.prepare("INSERT INTO pond_levels VALUES(2,?,?,10)");
  for(const mode of ["pairs","lights","game"]){
    for(let i=1;i<=15;i++)complete.run(mode,i);
  }
  const visible=await send(3,card);
  assert.ok(visible.lastSeen>0);
  assert.equal(visible.phrases,1);
  assert.equal(visible.cover,"dusk");
  assert.equal(visible.achievements,6);
  assert.equal(visible.records,undefined);
  assert.equal(visible.levels,undefined);
  assert.ok((await send(2,"profile")).unlocked.includes("master"));
  await send(2,"presence",{private:true});
  await send(2,"presence",{});
  assert.equal((await send(3,card)).lastSeen,null);
  await send(2,"presence",{private:false});
  assert.ok((await send(3,card)).lastSeen>0);
  await send(3,"dm/2/contact",{alias:"Анюта"});
  assert.equal((await send(3,card)).alias,"Анюта");
  assert.equal((await send(4,card)).alias,undefined);
  await send(2,"block/3",{blocked:true},204);
  await send(3,card,undefined,403);
});

test("Only a current push ticket can register an Android device and revocation unbinds it",async t=>{
  const {send,url,db}=await setup(t);
  const post=(ticket,device)=>fetch(url+"push-check",{method:"POST",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+ticket},body:JSON.stringify({device})});
  const device="mock-registration-token-of-adequate-length";
  const first=(await send(2,"push-ticket",{})).token;
  assert.equal((await post(first,"invalid")).status,400);
  const result=await post(first,device);
  assert.equal(result.status,200);
  const info=await result.json();
  assert.equal(typeof info.firebase,"boolean");
  assert.equal(info.unread,false);
  assert.ok(!JSON.stringify(info).includes(device));
  const count=()=>db.prepare("SELECT count(*) n FROM push_devices").get().n;
  assert.equal(count(),1);
  const second=(await send(2,"push-ticket",{})).token;
  assert.equal(count(),0);
  assert.equal((await post(first,device)).status,401);
  assert.equal((await post(second,device)).status,200);
  assert.equal(count(),1);
  await send(2,"push-ticket",undefined,204,"DELETE");
  assert.equal(count(),0);
  assert.equal((await post(second,device)).status,401);
});

test("Updating a database retains its single pin and allows more pins",async t=>{
  const {db,send}=await setup(t);
  db.exec(`INSERT INTO club_messages(sender,receiver,body,created) VALUES(2,3,'hello','2026-01-01'),(3,2,'hi','2026-01-01');
    DROP TABLE pins;
    CREATE TABLE pins(owner INTEGER,peer INTEGER,message INTEGER,PRIMARY KEY(owner,peer));
    INSERT INTO pins VALUES(2,3,1);`);
  createClub(db,()=>{},()=>{},()=>false);
  await send(2,"dm/3/action",{action:"pin",id:2},204);
  assert.deepEqual((await send(2,"dm/3")).pins.map(p=>p.id),[2,1]);
  assert.deepEqual(db.pragma("foreign_key_check"),[]);
});

test("Many pins remain private and can open a bounded context outside the last page",async t=>{
  const {db,send}=await setup(t);
  const insert=db.prepare("INSERT INTO club_messages(sender,receiver,body,created) VALUES(2,3,?,?)");
  for(let i=1;i<=200;i++)insert.run("Message "+i,"2026-01-01");
  const act=(id,action="pin")=>send(2,"dm/3/action",{action,id},204);
  await act(7);await act(199);await act(199);
  const latest=await send(2,"dm/3");
  assert.deepEqual(latest.pins.map(r=>r.id),[199,7]);
  assert.equal(latest.items[0].id,101);
  assert.deepEqual((await send(3,"dm/2")).pins,[]);
  const early=await send(2,"dm/3?focus=7");
  assert(early.items.some(row=>row.id===7));
  assert(early.items.length<=100);
  await send(4,"dm/3?focus=7",undefined,404);
  await act(199,"unpin");
  assert.equal((await send(2,"dm/3")).pin.id,7);
  await act(7,"delete");
  assert.equal((await send(2,"dm/3")).pins.length,0);
});
test("Garden keeps individual wishes, rate limits per recipient and respects blocks",async t=>{
  const {send,db}=await setup(t);
  await send(3,"garden/2",{flower:"🌷"},403);
  for(const id of [2,4])await send(id,"profile",{...await send(id,"profile"),listed:true,cover:"space",tags:["Книги"],nickname:"Лес"});
  const gift={flower:"🌷",wish:"Удачи в новом году!"};
  await send(2,"garden/2",gift,400);
  await send(3,"garden/2",{flower:"custom"},400);
  for(const wish of ["   ","a".repeat(301),4])await send(3,"garden/2",{...gift,wish},400);
  await send(3,"garden/2",gift,204);
  await send(3,"garden/2",{flower:"🌱"},429);
  await send(3,"garden/4",gift,204);
  const a=await send(2,"garden/2");
  assert.equal(a.items.length,1);
  assert(!("wish" in a.items[0]));
  const first=a.items[0].id;
  assert.equal((await send(3,"garden/2/gifts/"+first)).wish,gift.wish);
  await send(4,"garden/4/gifts/"+first,undefined,404);
  assert((await send(3,"garden/2")).retryMs>0);
  assert.equal((await send(2,"alerts")).filter(r=>r.kind==="flower").length,1);
  db.prepare("UPDATE garden_next SET until_ms=? WHERE host=2").run(Date.now()-1000);
  await send(3,"garden/2",{flower:"🌱"},204);
  const b=await send(2,"garden/2");
  assert.equal(b.items.length,2);
  assert.equal((await send(2,"garden/2?before="+b.items[0].id)).items[0].id,first);
  await send(4,"garden/2",{giftId:first},403);
  await send(2,"garden/2",{giftId:first},204);
  assert.equal((await send(2,"garden/2")).items.length,1);
  await send(3,"garden/2",{giftId:b.items[0].id},204);
  await send(3,"garden/2",gift,429);
  await send(4,"garden/2",gift,204);
  const last=(await send(2,"garden/2")).items[0].id;
  await send(4,"block/2",{blocked:true},204);
  await send(4,"garden/2",undefined,403);
  await send(2,"garden/2/gifts/"+last,undefined,404);
  assert.equal((await send(2,"garden/2")).items.length,0);
});
test("Existing flowers keep their text after updating the garden",async t=>{
  const {db,send}=await setup(t);
  db.exec(`CREATE TABLE garden(host INTEGER,visitor INTEGER,flower TEXT,created TEXT,PRIMARY KEY(host,visitor));
    INSERT INTO garden VALUES(2,3,'🌷','2026-01-01'),(2,4,'🌻','2026-01-10');`);
  for(let n=0;n<2;n++)createClub(db,()=>{},()=>{},()=>false);
  const entries=(await send(2,"garden/2")).items;
  assert.deepEqual(entries.map(g=>g.visitor),[4,3]);
  assert.equal((await send(2,"garden/2/gifts/"+entries[1].id)).wish,"С тобой уютно");
});
test("Avatar light and shape survive older clients and follow visibility",async t=>{
  const {send}=await setup(t);
  const original=await send(2,"profile");
  const card={...original,listed:true,tags:["Книги"],nickname:"Лес",glowColor:"#e871ad",halo:"stars"};
  await send(2,"profile",{...card,halo:"invalid"},400);
  await send(2,"profile",{...card,glowColor:"other"},400);
  await send(2,"profile",card);
  const {halo,glowColor,...legacy}=card;
  await send(2,"profile",legacy);
  const guest=await send(3,"dm/2/card");
  assert.equal(guest.halo,halo);
  assert.equal(guest.glowColor,glowColor);
  await send(2,"profile",{...card,listed:false});
  assert.equal((await send(3,"dm/2/card")).glowColor,undefined);
});
test("Fireflies cover 30 levels through an 8x8 board including the high cells",async t=>{
  const {send}=await setup(t);
  const {all,flip,litAt}=await import("../src/lib/pondGames.js");
  const last=flip(all(8),63,8);
  assert.equal(litAt(last,0),true);
  assert.deepEqual(Array.from({length:64},(_,i)=>i).filter(i=>!litAt(last,i)),[55,62,63]);
  assert.equal(flip(last,63,8),all(8));
  for(let level=1;level<=30;level++){
    const game=await send(2,"pond/lights",{level});
    assert.equal(game.size,3+Math.floor((level-1)/5));
    assert.notEqual(game.mask,all(game.size));
    assert.equal(solved("lights",game,[game.size**2]),false);
    await send(2,"pond/lights/finish",{moves:game.answer});
  }
  await send(2,"pond/lights",{level:31},400);
  await send(2,"pond/pairs",{level:16},400);
  assert((await send(2,"profile")).unlocked.includes("aurora"));
});
test("Chorus adds two larger ensembles and keeps older games playable",async t=>{
  const {send}=await setup(t);
  for(let level=1;level<=25;level++){
    const seq=await send(2,"game",{level});
    assert.equal(seq.length,level+3);
    assert(seq.every(i=>i>=0&&i<(level>20?9:level>15?6:4)));
    await send(2,"win",{sequence:seq},204);
  }
  assert((await send(2,"profile")).unlocked.includes("conductor"));
  await send(2,"game",{level:26},400);
});
test("Only emoji messages get oversized text",async()=>{
  const {isEmojiText}=await import("../src/lib/emoji.js");
  for(const item of ["🐣","🐸 💚","👩‍👩‍👧‍👦","💪🏽","🇷🇺","1️⃣","❤️"])assert.ok(isEmojiText(item),item);
  for(const item of ["🐸 Ок","1","123","", "Доброе утро!", "🐸!"])assert.ok(!isEmojiText(item),item);
});

test("The glow editor preserves custom colours including greys and hue boundaries",()=>{
  for(const hex of ["#000000","#ffffff","#888888","#ffff00","#ff00ff","#00ffff","#d286ff","#0ece3a","#ffed95"])
    assert.equal(toHex(fromHex(hex)),hex);
  assert.equal(toHex({h:360,s:1,v:1}),"#ff0000");
  assert.equal(toHex({h:240,s:0,v:0.5}),"#808080");
});

test("Sticker replies preserve captions, plain text and the chat format",()=>{
  assert.equal(replyStickers.length,18);
  for(const sticker of replyStickers){
    assert.equal(asSticker(replyText(sticker,"")),sticker);
    const caption="Спасибо!\nОт всей души";
    const text=replyText(sticker,caption);
    assert.deepEqual(splitReply(text),{sticker,caption});
    assert.ok(replyPreview(text).includes(sticker.label));
    assert.equal(asSticker(text),undefined);
  }
  const body="Обычный текст\n"+replyText(replyStickers[0],"");
  assert.deepEqual(splitReply(body),{sticker:null,caption:body});
  assert.equal(replyText(null,"   "), "");
});

test("A sticker can be sent, replied to and edited in both types of comments",async t=>{
  const {send}=await setup(t);
  for(const kind of ["post","story"]){
    const row=await send(2,kind==="story"?"stories":"posts",{text:"Hello"});
    const path="discuss/"+kind+"/"+(row.latest||row.id);
    const sticker=replyStickers[6];
    await send(3,path,{action:"write",text:replyText(sticker,"")},204);
    const first=(await send(2,path)).items[0];
    assert.equal(splitReply(first.body).sticker,sticker);
    await send(2,path,{action:"write",comment:first.id,text:replyText(replyStickers[8],"И тебе!")},204);
    await send(3,path,{action:"edit",comment:first.id,text:replyText(sticker,"С утра")},204);
    const {items}=await send(2,path);
    assert.deepEqual(splitReply(items[0].body),{sticker,caption:"С утра"});
    assert.equal(items[1].parent,first.id);
    assert.equal(splitReply(items[1].body).caption,"И тебе!");
  }
});

test("Shared pins are separate from private pins and stay within the conversation",async t=>{
  const {send}=await setup(t);
  await send(2,"dm/3/send",{text:"Планы на выходные"},204);
  const {id}=(await send(3,"dm/2")).items[0];
  const act=(who,peer,action,status=204)=>send(who,"dm/"+peer+"/action",{id,action},status);
  await act(2,3,"pin");
  await act(3,2,"pinBoth");
  const a=await send(2,"dm/3"),b=await send(3,"dm/2");
  assert.equal(a.pins.length,1);
  assert.equal(a.pin.personal,1);
  assert.equal(a.pin.shared,1);
  assert.equal(b.pin.personal,0);
  assert.equal(b.pin.shared,1);
  await act(4,2,"unpinBoth",404);
  await act(2,4,"pinBoth",404);
  assert.deepEqual((await send(4,"dm/3")).pins,[]);
  await act(3,2,"unpinBoth");
  assert.equal((await send(3,"dm/2")).pin,undefined);
  assert.equal((await send(2,"dm/3")).pin.shared,0);
  await act(2,3,"pinBoth");
  await act(2,3,"unpin");
  assert.equal((await send(2,"dm/3")).pin.shared,1);
  await send(2,"block/3",{blocked:true},204);
  await act(3,2,"unpinBoth",403);
  await send(2,"block/3",{blocked:false},204);
  await act(2,3,"delete");
  for(const [who,peer] of [[2,3],[3,2]])assert.deepEqual((await send(who,"dm/"+peer)).pins,[]);
});

test("A quick undo stays out of push, the notification list, badges and legacy activity",async t=>{
  const {advance,send,url}=await setup(t);
  const {token}=await send(2,"push-ticket",{});
  const check=async()=>await (await fetch(url+"push-check",{headers:{Authorization:"Bearer "+token}})).json();
  const post=await send(2,"posts",{text:"Привет"});
  const story=await send(2,"stories",{text:"Утро"});
  const path="posts/"+post.id,slide="discuss/story/"+story.latest;
  await send(2,"dm/3/send",{text:"Планы"},204);
  const message=(await send(3,"dm/2")).items[0].id;
  const legacy=await send(3,path+"/comments",{text:"Убрать"});
  await send(3,path+"/like",{liked:true});
  const paths=["discuss/post/"+post.id,slide];
  for(const thread of paths){
    await send(2,thread,{action:"write",text:"Мой комментарий"},204);
    const comment=(await send(2,thread)).items.at(-1).id;
    await send(3,thread,{action:"write",text:"Ответ",comment},204);
    await send(3,thread,{action:"react",emoji:"💚",comment},204);
  }
  await send(3,slide,{action:"react",emoji:"🔥"},204);
  await send(3,"dm/2/action",{id:message,action:"react",emoji:"🐸"},204);
  advance(undoWindowMs-1);
  async function empty(){
    assert.deepEqual(await check(),{seq:0,unread:false});
    assert.deepEqual(await send(2,"alerts"),[]);
    assert.equal((await send(2,"badge")).total,0);
    assert.deepEqual(await send(2,"activity"),[]);
  }
  await empty();
  for(const thread of paths){
    const rows=(await send(3,thread)).items;
    await send(3,thread,{action:"delete",comment:rows.at(-1).id},204);
    await send(3,thread,{action:"react",emoji:"",comment:rows.at(-2).id},204);
  }
  await send(3,path+"/like",{liked:false});
  await send(3,path+"/comments/"+legacy.id,undefined,204,"DELETE");
  await send(3,slide,{action:"react",emoji:""},204);
  await send(3,"dm/2/action",{id:message,action:"react",emoji:""},204);
  advance();
  await empty();
  await send(3,"dm/2/send",{text:"Привет!"},204);
  assert.deepEqual(await check(),{seq:1,kind:"message",unread:true});
});

test("Undo is per target, and replacing an emoji produces one alert for the final reaction",async t=>{
  const {advance,send}=await setup(t);
  const {id}=await send(2,"posts",{text:"Привет"});
  const path="discuss/post/"+id;
  for(const text of ["A","B"])await send(2,path,{action:"write",text},204);
  const react=(comment,emoji)=>send(3,path,{action:"react",emoji,comment},204);
  await react(1,"🐸");await react(2,"🐸");await react(1,"");
  advance(1000);
  await react(2,"🔥");
  advance(undoWindowMs-1000);
  assert.deepEqual(await send(2,"alerts"),[]);
  advance(1000);
  assert.deepEqual((await send(2,"alerts")).map(a=>a.kind),["reaction"]);
  await send(3,path,{action:"write",text:"A"},204);
  await send(3,path,{action:"write",text:"B"},204);
  await send(3,path,{action:"delete",comment:3},204);
  advance();
  assert.deepEqual((await send(2,"alerts")).map(a=>a.kind),["comment","reaction"]);
  await react(1,"💚");await send(2,"block/3",{blocked:true},204);advance();
  await send(2,"block/3",{blocked:false},204);
  assert.equal((await send(2,"alerts")).length,2);
});

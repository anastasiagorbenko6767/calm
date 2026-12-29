import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {once} from "node:events";
import Database from "better-sqlite3";
import express from "express";
import {savedAccounts} from "../server/saved.js";

async function setup(t){
  const db=new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE accounts(id INTEGER PRIMARY KEY,name TEXT,email TEXT);
    INSERT INTO accounts VALUES(1,'One','first@local.test'),(2,'Two','second@local.test'),(3,'Three','third@local.test');
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,account_id INTEGER,expires_at TEXT);
    CREATE TABLE club_profiles(id INTEGER PRIMARY KEY,photo TEXT,face TEXT,frame TEXT,charm TEXT);
    CREATE TABLE push_tickets(session TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE);
    CREATE TABLE journal_unlocks(session TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE);
  `);
  const app=express();
  const sha=x=>createHash("sha256").update(x).digest("hex");
  const nowIso=()=>new Date().toISOString();
  const publicUser=({id,name})=>({id,name});
  const readCookie=(req,name)=>req.headers.cookie?.split("; ").find(x=>x.startsWith(name+"="))?.slice(name.length+1);
  function startSession(res,id){
    const token=randomUUID();
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(sha(token),id,"2099-01-01");
    res.cookie("active",token,{httpOnly:true});
  }
  app.use(express.json(),(req,res,next)=>{
    req.sessionHash=sha(readCookie(req,"active")||"");
    req.account=db.prepare("SELECT account_id id FROM sessions WHERE token_hash=? AND expires_at>?").get(req.sessionHash,nowIso());
    next();
  });
  const enter=savedAccounts(app,db,{readCookie,newToken:randomUUID,sha,nowIso,startSession,publicUser,secure:true,days:30});
  app.post("/enter",(req,res)=>{
    const a=db.prepare("SELECT * FROM accounts WHERE id=?").get(req.body.id);
    if(enter(req,res,a))res.json(publicUser(a));
  });
  app.post("/exit",(req,res)=>{
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(req.sessionHash);
    res.sendStatus(204);
  });
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.closeAllConnections();server.close();db.close();});
  await once(server,"listening");
  function client(){
    const jar=new Map();
    return async (action,from,id,status=200)=>{
      const url="http://127.0.0.1:"+server.address().port+(["enter","exit"].includes(action)?"/":"/api/auth/accounts/")+action;
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",cookie:[...jar.values()].join("; ")},
        body:JSON.stringify({id,from,saveFrom:from||undefined})});
      assert.equal(r.status,status,action);
      for(const cookie of r.headers.getSetCookie()){
        if(cookie.startsWith("calm_device=")){
          assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/Path=\/api\/auth/);
        }
        jar.set(cookie.split("=")[0],cookie.split(";")[0]);
      }
      return status===204?null:r.json();
    };
  }
  return {client,db};
}

test("Switching revokes the previous login, push ticket and diary unlock on this device only",async t=>{
  const {client,db}=await setup(t);
  const a=client(),b=client();
  await a("enter",0,1);
  const first=db.prepare("SELECT token_hash FROM sessions").get().token_hash;
  db.prepare("INSERT INTO journal_unlocks VALUES(?)").run(first);
  db.prepare("INSERT INTO push_tickets VALUES(?)").run(first);
  await b("enter",0,1);
  await a("enter",1,2);
  assert(!db.prepare("SELECT 1 FROM sessions WHERE token_hash=?").get(first));
  assert(!db.prepare("SELECT 1 FROM journal_unlocks").get());
  assert(!db.prepare("SELECT 1 FROM push_tickets").get());
  const rows=(await a("list",2)).accounts;
  assert.deepEqual(rows.map(x=>x.id),[1,2]);
  assert(!JSON.stringify(rows).includes("first@"));
  assert.deepEqual((await b("list",1)).accounts.map(x=>x.id),[1]);
  await b("switch",1,2,409);
  await a("switch",2,3,404);
  await a("switch",1,1,409);
  const swap=await a("switch",2,1);
  assert.deepEqual(swap,{user:{id:1,name:"One"},restoreAlerts:true});
  await a("remove",1,2,204);
  await a("switch",1,2,404);
  assert.equal(db.prepare("SELECT count(*) n FROM accounts").get().n,3);
  assert.equal((await b("list",1)).accounts.length,1);
});

test("Sign out forgets only the active user. Expiry and password reset also revoke saved access",async t=>{
  const {client,db}=await setup(t);
  const a=client();
  await a("enter",0,1);await a("enter",1,2);
  await a("exit",2,null,204);
  assert.deepEqual((await a("list",0)).accounts.map(x=>x.id),[1]);
  await a("switch",0,1);
  await a("enter",1,2);
  db.exec("UPDATE sessions SET expires_at='2001-01-01' WHERE account_id=1");
  await a("switch",2,1,404);
  await a("enter",2,3);
  db.exec("DELETE FROM sessions WHERE account_id=2");
  await a("switch",3,2,404);
  assert.deepEqual((await a("list",3)).accounts.map(x=>x.id),[3]);
});

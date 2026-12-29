import {wake,firebaseEnabled} from "./firebase.js";
import {randomBytes,createHash} from "node:crypto";

const hash=value=>createHash("sha256").update(value).digest("hex");

// A device gets a revocable, listen-only ticket. No chat text or names cross this channel.
export function createPush(router,db) {
  db.exec(`CREATE TABLE IF NOT EXISTS push_tickets(
    session TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
    ticket TEXT UNIQUE NOT NULL, seq INTEGER NOT NULL DEFAULT 0, kind TEXT)`);
  const lookup=db.prepare(`SELECT t.seq,t.kind,s.account_id FROM push_tickets t JOIN sessions s
    ON t.session=s.token_hash WHERE t.ticket=? AND s.expires_at>?`);
  const latest=db.prepare(`UPDATE push_tickets SET seq=seq+1,kind=? WHERE session IN
    (SELECT token_hash FROM sessions WHERE account_id=? AND expires_at>?)`);
  db.exec("CREATE TABLE IF NOT EXISTS push_devices(ticket TEXT PRIMARY KEY REFERENCES push_tickets(ticket) ON DELETE CASCADE,device TEXT UNIQUE NOT NULL)");
  function check(req,res){
    const token=/^Bearer ([\da-f]{64})$/.exec(req.get("authorization")||"")?.[1];
    const key=token&&hash(token);
    const row=key&&lookup.get(key,new Date().toISOString());
    if(!row)return res.sendStatus(401);
    if(req.method==="POST"){
      const device=req.body?.device;
      if(typeof device!=="string"||!/^[-A-Za-z0-9_:]{30,4096}$/.test(device))return res.sendStatus(400);
      db.prepare("INSERT OR REPLACE INTO push_devices(ticket,device) VALUES(?,?)").run(key,device);
    }
    const last=db.prepare(`SELECT kind FROM alerts a WHERE owner=@id AND seen=0 AND NOT EXISTS
      (SELECT 1 FROM club_links WHERE state='block' AND ((sender=a.actor AND receiver=@id) OR (sender=@id AND receiver=a.actor)))
      ORDER BY id DESC LIMIT 1`).get({id:row.account_id});
    res.set("Cache-Control","no-store").json({seq:row.seq,kind:last?.kind,unread:!!last,
      ...(req.method==="POST"?{firebase:firebaseEnabled}:{})});
  }
  router.get("/push-check",check);
  router.post("/push-check",check);
  const streams=new Map();
  router.get("/push-stream",(req,res)=>{
    const token=/^Bearer ([\da-f]{64})$/.exec(req.get("authorization")||"")?.[1];
    if(!token)return res.sendStatus(401);
    const key=hash(token);
    const read=()=>lookup.get(key,new Date().toISOString());
    const row=read();
    if(!row)return res.sendStatus(401);
    streams.get(key)?.close();
    res.writeHead(200,{"Content-Type":"text/event-stream","Cache-Control":"no-store, no-transform","X-Accel-Buffering":"no"});
    let last=Number(req.get("last-event-id"))||0;
    function write() {
      const current=read();
      if(!current){res.end();return;}
      if(current.seq>last){
        last=current.seq;
        res.write("id: "+last+"\ndata: "+current.kind+"\n\n");
      }else res.write(": ready\n\n");
    }
    const timer=setInterval(write,20000);
    const connection={id:row.account_id,write,close:()=>res.end()};
    streams.set(key,connection);
    res.on("close",()=>{
      clearInterval(timer);
      if(streams.get(key)===connection)streams.delete(key);
    });
    write();
  });
  return {
    issue(req,res){
      const token=randomBytes(32).toString("hex");
      db.prepare("INSERT OR REPLACE INTO push_tickets(session,ticket) VALUES(?,?)").run(req.sessionHash,hash(token));
      res.json({token});
    },
    revoke(req,res){
      db.prepare("DELETE FROM push_tickets WHERE session=?").run(req.sessionHash);
      res.sendStatus(204);
    },
    notify(id,kind){
      latest.run(kind,id,new Date().toISOString());
      if(firebaseEnabled){
        const devices=db.prepare(`SELECT device FROM push_devices JOIN push_tickets USING(ticket) JOIN sessions ON session=token_hash WHERE account_id=? AND expires_at>?`).all(id,new Date().toISOString());
        for(const {device} of devices)wake(device,()=>db.prepare("DELETE FROM push_devices WHERE device=?").run(device));
      }
      for(const entry of streams.values())if(entry.id===id)entry.write();
    }
  };
}
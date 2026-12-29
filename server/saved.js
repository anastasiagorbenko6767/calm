// Each inactive login is backed by a revocable session. Its original token is
// destroyed on switch, along with journal unlocks and notification tickets.
export function savedAccounts(app,db,{readCookie,newToken,sha,nowIso,startSession,publicUser,secure,days}){
  db.exec(`CREATE TABLE IF NOT EXISTS saved_sessions(
    device TEXT NOT NULL, account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    session TEXT NOT NULL UNIQUE REFERENCES sessions(token_hash) ON DELETE CASCADE,
    alerts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(device,account))`);
  const cookie="calm_device";
  const cookieOptions={path:"/api/auth",httpOnly:true,secure,sameSite:secure?"none":"lax",maxAge:days*864e5};
  const getDevice=req=>readCookie(req,cookie)||"";
  const find=db.prepare(`SELECT a.*,d.alerts,d.session FROM saved_sessions d JOIN sessions s
    ON s.token_hash=d.session AND s.account_id=d.account JOIN accounts a ON a.id=d.account
    WHERE d.device=? AND d.account=? AND s.expires_at>?`);
  const list=db.prepare(`SELECT a.id,a.name,a.email,p.face,p.photo,p.charm,p.frame FROM accounts a
    LEFT JOIN club_profiles p ON a.id=p.id WHERE a.id=? OR a.id IN
    (SELECT d.account FROM saved_sessions d JOIN sessions s ON d.session=s.token_hash
    AND d.account=s.account_id WHERE d.device=? AND s.expires_at>?) ORDER BY a.id`);
  const drop=db.prepare(`DELETE FROM sessions WHERE token_hash=(SELECT session FROM saved_sessions
    WHERE device=? AND account=?)`);
  const retire=db.prepare("DELETE FROM sessions WHERE token_hash=?");
  const current=db.prepare("SELECT expires_at FROM sessions WHERE token_hash=? AND account_id=? AND expires_at>?");
  const ticket=db.prepare("SELECT 1 FROM push_tickets WHERE session=?");
  const park=db.prepare("INSERT INTO saved_sessions(device,account,session,alerts) VALUES(?,?,?,?)");
  const reserve=db.prepare("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)");
  const active=req=>req.account?.id||0;
  const stale=res=>res.status(409).json({error:"Аккаунт изменился. Открой список заново."});

  // Keep the original expiry while inactive. No password or reusable token in web storage.
  const enter=db.transaction((req,res,account,save)=>{
    const device=getDevice(req)||(save?newToken():"");
    if(device){
      const key=sha(device);
      drop.run(key,account.id);
      if(save&&req.account){
        const id=req.account.id;
        const old=current.get(req.sessionHash,id,nowIso());
        if(!old)throw Error("Session expired");
        const alerts=Number(!!ticket.get(req.sessionHash));
        drop.run(key,id);
        retire.run(req.sessionHash);
        const slot=sha(newToken());
        reserve.run(slot,id,old.expires_at);
        park.run(key,id,slot,alerts);
      }
      res.cookie(cookie,device,cookieOptions);
    }
    startSession(res,account.id);
  });
  app.post("/api/auth/accounts/list",(req,res)=>{
    if(req.body?.from!==active(req))return stale(res);
    const device=getDevice(req);
    const accounts=list.all(active(req),device?sha(device):"",nowIso()).map(({email,...row})=>{
      const [login,domain]=email.split("@");
      return {...row,mail:login.slice(0,2)+"…@"+domain};
    });
    res.set("Cache-Control","no-store").json({accounts});
  });
  for(const action of ["switch","remove"]){
    app.post("/api/auth/accounts/"+action,(req,res)=>{
      if(req.body?.from!==active(req))return stale(res);
      const id=req.body.id,device=getDevice(req);
      if(!device||!Number.isSafeInteger(id)||id===active(req))return stale(res);
      const target=find.get(sha(device),id,nowIso());
      if(!target)return res.status(404).json({error:"Вход истёк. Добавь аккаунт заново."});
      if(action==="remove"){
        drop.run(sha(device),id);
        return res.sendStatus(204);
      }
      enter(req,res,target,true);
      res.set("Cache-Control","no-store").json({user:publicUser(target),restoreAlerts:!!target.alerts});
    });
  }
  return (req,res,account)=>{
    if(req.account&&req.account.id===account.id){
      res.status(409).json({error:"Этот аккаунт уже открыт."});
      return false;
    }
    if((req.body?.saveFrom??0)!==active(req)||req.account&&!current.get(req.sessionHash,active(req),nowIso())){
      stale(res);
      return false;
    }
    enter(req,res,account,!!req.account);
    return true;
  };
}

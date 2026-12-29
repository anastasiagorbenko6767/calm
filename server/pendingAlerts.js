// Short undo window for social actions. The queue holds only routing IDs,
// never comments, emoji, or credentials. Messages and greetings bypass it.
export const undoWindowMs=7000;

export function createPendingAlerts(db,hidden,push,clock={now:Date.now,delay:setTimeout}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS pending_alerts(
      owner INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      actor INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      kind TEXT NOT NULL, scope TEXT NOT NULL, target INTEGER NOT NULL,
      root INTEGER NOT NULL, due INTEGER NOT NULL,
      PRIMARY KEY(owner,actor,kind,scope,target)
    );
    CREATE INDEX IF NOT EXISTS pending_due ON pending_alerts(due);
  `);
  const put=db.prepare("INSERT OR REPLACE INTO pending_alerts(owner,actor,kind,scope,target,root,due) VALUES(?,?,?,?,?,?,?)");
  const first=db.prepare("SELECT min(due) due FROM pending_alerts");
  const take=db.prepare("DELETE FROM pending_alerts WHERE due<=? RETURNING *");
  const reaction=db.prepare("SELECT 1 FROM reactions WHERE scope=? AND target=? AND owner=?");
  const like=db.prepare("SELECT 1 FROM post_likes WHERE post=? AND owner=?");
  const message=db.prepare("SELECT 1 FROM club_messages WHERE id=? AND sender=? AND receiver=?");
  const post=db.prepare("SELECT owner FROM posts WHERE id=?");
  const story=db.prepare("SELECT owner FROM stories WHERE id=? AND expires>?");
  const comments={
    post:db.prepare("SELECT owner,parent FROM post_comments WHERE id=? AND post=?"),
    story:db.prepare("SELECT owner,parent FROM story_comments WHERE id=? AND story=?")
  };
  const alert=db.prepare("INSERT INTO alerts(owner,actor,kind,path,created) VALUES(?,?,?,?,?)");
  const activity=db.prepare("INSERT INTO post_activity(recipient,actor,post,comment) VALUES(?,?,?,?)");

  // Recheck the exact action and access at dispatch, including after a restart.
  // Deleting another comment by the same author must not cancel this one.
  function deliver({owner,actor,kind,scope,target,root},now){
    if(hidden(owner,actor))return false;
    if(kind==="reaction"&&!reaction.get(scope,target,actor))return false;
    let path;
    if(scope==="message"){
      if(!message.get(target,owner,actor))return false;
      path="/messages/"+actor;
    }else{
      const isPost=scope==="post";
      const item=isPost?post.get(root):story.get(root,now);
      if(!item||hidden(actor,item.owner)||hidden(owner,item.owner))return false;
      if(kind==="like"){
        if(!like.get(root,actor))return false;
      }else if(scope!=="slide"){
        const row=comments[scope].get(target,root);
        if(!row||row.owner!==(kind==="reaction"?owner:actor))return false;
        if(kind==="reply"&&comments[scope].get(row.parent,root)?.owner!==owner)return false;
      }
      if(isPost&&owner===item.owner&&kind!=="reaction")
        activity.run(owner,actor,root,kind==="like"?null:target);
      path=isPost?"/feed/post/"+root+(kind==="like"?"":"?comments=1"):"/feed/story/"+root;
    }
    alert.run(owner,actor,kind,path,new Date(now).toISOString());
    return true;
  }
  const collect=db.transaction(now=>take.all(now).filter(row=>deliver(row,now)));
  let timer;
  function schedule(){
    if(timer||!db.open)return;
    const {due}=first.get();
    if(due===null)return;
    timer=clock.delay(flush,Math.max(1,due-clock.now()));
    timer.unref?.();
  }
  function flush(){
    timer=null;
    if(!db.open)return;
    try{
      const ready=collect.immediate(clock.now());
      for(const {owner,kind} of ready)push.notify(owner,kind);
    }catch(error){
      console.error("[pending alerts]",error.message);
      timer=clock.delay(flush,1000);
      timer.unref?.();
    }
    schedule();
  }
  schedule();
  return function later(owner,actor,kind,scope,target,root=target){
    if(owner===actor||hidden(owner,actor))return;
    put.run(owner,actor,kind,scope,target,root,clock.now()+undoWindowMs);
    schedule();
  };
}

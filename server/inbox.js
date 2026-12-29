export function inboxRoutes(router,db,activity) {
  // Existing messages predate the notification counter.
  if(!db.pragma("table_info(club_messages)").some(c=>c.name==="seen")){
    db.transaction(()=>{
      db.exec("ALTER TABLE club_messages ADD COLUMN seen INTEGER NOT NULL DEFAULT 0; UPDATE club_messages SET seen=1;");
    })();
  }
  db.exec("CREATE INDEX IF NOT EXISTS club_unread ON club_messages(receiver,seen,sender); CREATE INDEX IF NOT EXISTS incoming ON club_links(receiver,state)");
  const contacts=` FROM club_links a JOIN club_profiles p ON p.id=a.sender AND p.listed=1
    JOIN club_profiles self ON self.id=a.receiver AND self.listed=1
    LEFT JOIN club_links b ON b.sender=a.receiver AND b.receiver=a.sender
    WHERE a.receiver=@me AND a.state='wave' AND coalesce(b.state,'')!='block'`;
  const unread="(SELECT count(*) FROM club_messages WHERE sender=p.id AND receiver=@me AND seen=0)";
  const totals=db.prepare(`SELECT count(*) FILTER(WHERE b.state IS NULL) waves,
    coalesce(sum(CASE WHEN b.state='wave' THEN ${unread} ELSE 0 END),0) unread ${contacts}`);
  const contactsQuery=db.prepare(`SELECT p.id,p.nickname,p.photo,p.charm,p.face,p.frame,
    b.state IS NOT NULL mutual, CASE WHEN b.state IS NOT NULL THEN ${unread} ELSE 0 END unread,
    CASE WHEN b.state IS NOT NULL THEN (SELECT id FROM club_messages WHERE
    (sender=p.id AND receiver=@me) OR (receiver=p.id AND sender=@me) ORDER BY id DESC LIMIT 1) END latest
    ${contacts} ORDER BY latest DESC,p.id DESC`);
  const preview=db.prepare("SELECT substr(body,1,80) body,created,sender FROM club_messages WHERE id=?");
  router.get("/notifications",(req,res)=>res.json({...totals.get({me:req.account.id}),activity:activity(req.account.id)}));
  router.get("/inbox",(req,res)=>{
    const rows=contactsQuery.all({me:req.account.id});
    res.json(rows.map(r=>({...r,last:r.latest?preview.get(r.latest):null})));
  });
}

import { useEffect,useState } from "react";
import { Space } from "../components/ClubUI";
import { useAuth } from "../auth";
import { club } from "../api";

export default function Admin(){
  const {user}=useAuth();
  const [rows,setRows]=useState(null);
  const [version,setVersion]=useState(0);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!user?.admin)return;
    let active=true;
    club(user,"admin/feedback").then(r=>{if(active)setRows(r);}).catch(e=>{if(active)setMessage(e.message);});
    return ()=>{active=false;};
  },[version,user?.id,user?.admin]);
  async function clear(e){
    e.preventDefault();
    const form=e.currentTarget;
    if(!confirm("Удалить все темы и ответы для всех участников?"))return;
    setBusy(true);
    try {
      const result=await club(user,"admin/clear",Object.fromEntries(new FormData(form)));
      setMessage("Форум очищен. Тем удалено "+result.topics+", ответов "+result.replies+".");
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);form.reset();}
  }
  async function archive(id){
    try{await club(user,"admin/feedback/"+id,{});setVersion(v=>v+1);}
    catch(e){setMessage(e.message);}
  }
  return <Space title="Управление" privatePage>
    {user?.admin?<><section className="sheet flow">
      <h2>Обратная связь</h2>
      <button className="soft" onClick={()=>setVersion(v=>v+1)}>Обновить</button>
      {rows?.length===0 && <p>Новых сообщений нет.</p>}
      {rows?.map(row=><article className="feedback-row" key={row.id}><small>{new Date(row.created).toLocaleString("ru-RU")}</small>
        <p>{row.body}</p><button className="soft" onClick={()=>archive(row.id)}>Обработано</button></article>)}
    </section>
    <details className="sheet"><summary>Очистка форума</summary>
      <form className="flow" onSubmit={clear}>
        <p>Будут удалены все темы и ответы. Перед удалением сервер сохранит резервную копию форума.</p>
        <label>Текущий пароль администратора<input type="password" autoComplete="current-password" name="password" required maxLength={100}/></label>
        <label>Введи ОЧИСТИТЬ<input name="confirm" pattern="ОЧИСТИТЬ" required/></label>
        <button className="action danger" disabled={busy}>Удалить историю форума</button>
      </form>
    </details>
    <p role="status">{message}</p></>:<p>Только для администратора.</p>}
  </Space>;
}

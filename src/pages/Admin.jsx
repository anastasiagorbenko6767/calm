import {failure} from "../components/Failure";
import {Refresh} from "../components/ClubUI";
import { useEffect,useState } from "react";
import { Link } from "react-router-dom";
import { Space } from "../components/ClubUI";
import { useAuth } from "../auth";
import { club } from "../api";

export default function Admin(){
  const {user}=useAuth();
  const [rows,setRows]=useState(null);
  const [version,setVersion]=useState(0);
  const [message,setMessage]=useState("");

  useEffect(()=>{
    if(!user?.admin)return;
    let active=true;
    club(user,"admin/feedback").then(r=>{if(active)setRows(r);}).catch(e=>{if(active)setMessage(failure(e));});
    return ()=>{active=false;};
  },[version,user?.id,user?.admin]);
  async function archive(id){
    try{await club(user,"admin/feedback/"+id,{});setVersion(v=>v+1);}
    catch(e){setMessage(failure(e));}
  }
  return <Space title="Управление" privatePage>
    {user?.admin?<><section className="sheet flow">
      <h2>Обратная связь</h2>
      <Refresh onClick={()=>setVersion(v=>v+1)}/>
      {rows?.length===0 && <p>Новых сообщений нет.</p>}
      {rows?.map(row=><article className="feedback-row" key={row.id}><small>{new Date(row.created).toLocaleString("ru-RU")}</small>
        <p>{row.body}</p><button className="soft" onClick={()=>archive(row.id)}>Обработано</button></article>)}
    </section>
    <section className="sheet flow"><h2>Модерация</h2><p>Открой обсуждение и нажми «Удалить» у конкретного ответа или темы.</p><Link to="/forum">Перейти на форум →</Link></section>
    <p role="status">{message}</p></>:<p>Только для администратора.</p>}
  </Space>;
}

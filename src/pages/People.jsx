import { useState,useEffect } from "react";
import { Link,useNavigate } from "react-router-dom";
import { Avatar,Feedback,Space } from "../components/ClubUI";
import { useAuth } from "../auth";
import { club } from "../api";

export default function People(){
  const {user}=useAuth();
  const [self,setSelf]=useState(null);
  const [data,setData]=useState(null);
  const navigate=useNavigate();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [version,setVersion]=useState(0);
  const [offset,setOffset]=useState(0);
  useEffect(()=>{
    if(!user)return;
    let active=true;
    async function load(){
      const profile=await club(user,"profile");
      if(active)setSelf(profile);
      const data=profile.listed?await club(user,"people?offset="+offset):null;
      if(active){setData(data);setError("");}
    }
    load().catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[user?.id,version,offset]);
  async function act(id,action) {
    if(action==="block"&&!confirm("Скрыть профиль и прекратить общение? В приложении это действие нельзя отменить."))return;
    setBusy(true);
    try {
      await club(user,"people/"+id+"/link",{action});
      window.dispatchEvent(new Event("inbox-change"));
      if(action==="wave"&&data.items.find(p=>p.id===id)?.received)navigate("/messages/"+id);
      setVersion(v=>v+1);
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <Space title="Знакомства" subtitle="Здесь встречаются люди с общими интересами. Помаши тому, с кем хочется поговорить. Чат откроется после взаимного приветствия." privatePage>
    <div className="actions"><Link className="soft" to="/messages">Мои чаты</Link><Link to="/profile">Моя карточка</Link>
      <button className="soft" onClick={()=>{setVersion(v=>v+1);}}>Обновить</button></div>
    {error && <p role="alert">{error}</p>}
    {!self && !error && <p>Загрузка…</p>}
    {self && !self.listed && <section className="sheet"><h2>Ты пока скрыт от других</h2><p>В профиле выбери псевдоним и интересы, включи «Показывать меня в знакомствах» и сохрани изменения.</p><Link className="action" to="/profile">Настроить профиль</Link></section>}
    {data && !data.items.length && <div className="sheet">Пока нет совпадений. Можно добавить интересы в профиле или <Link to="/forum">заглянуть на форум</Link>.</div>}
    {(data?.items||[]).map(p=><article className="sheet flow" key={p.id}>
      <div className="person"><Avatar profile={p}/><div><h2>{p.nickname}</h2><small>{p.sent&&p.received?"Взаимное приветствие":p.received?"Тебе помахали":p.sent?"Приветствие отправлено":"Общих интересов · "+p.shared.length}</small></div></div>
      {p.bio && <p>{p.bio}</p>}
      <div className="chips">{p.tags.map(t=><span key={t} className={p.shared.includes(t)?"shared":""}>{t}</span>)}</div>

      <div className="actions">
        {p.sent&&p.received && <Link className="action" to={"/messages/"+p.id}>Написать</Link>}
        <button className={p.sent?"soft":"action"} disabled={busy} onClick={()=>act(p.id,p.sent?"cancel":"wave")}>{p.sent?"Отозвать приветствие":p.received?"Помахать в ответ":"Помахать 👋"}</button>
        <button className="soft" disabled={busy} onClick={()=>act(p.id,"block")}>Заблокировать</button>
      </div>
      <Feedback subject={"Профиль №"+p.id}/>
    </article>)}
    {data && <div className="actions">{offset>0 && <button className="soft" onClick={()=>setOffset(offset-20)}>Назад</button>}{data?.more && <button className="soft" onClick={()=>setOffset(offset+20)}>Дальше</button>}</div>}
  </Space>;
}

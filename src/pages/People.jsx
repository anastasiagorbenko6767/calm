import {failure} from "../components/Failure";
import {faPaperPlane,faEllipsis} from "@fortawesome/free-solid-svg-icons";
import {FontAwesomeIcon} from "@fortawesome/react-fontawesome";
import {Refresh} from "../components/ClubUI";
import {ask} from "../components/Confirm";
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
    load().catch(e=>{if(active)setError(failure(e));});
    return ()=>{active=false;};
  },[user?.id,version,offset]);
  async function act(id,action) {
    if(action==="block"&&!await ask("Скрыть профиль и прекратить общение? Снять блокировку можно в разделе «Личные сообщения» → «Новый чат»."))return;
    setBusy(true);
    try {
      await club(user,"people/"+id+"/link",{action});
      window.dispatchEvent(new Event("inbox-change"));
      if(action==="wave"&&data.items.find(p=>p.id===id)?.received)navigate("/messages/"+id);
      setVersion(v=>v+1);
    } catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }
  return <Space pageTitle="Знакомства" title={<span className="people-title">Знакомства <Refresh label="Обновить знакомства" onClick={()=>setVersion(v=>v+1)}/></span>} privatePage>
    {error && <p role="alert">{error}</p>}
    {!self && !error && <p>Загрузка…</p>}
    {self && !self.listed && <section className="sheet"><h2>Ты пока скрыт от других</h2><p>В профиле выбери псевдоним и интересы, включи «Показывать меня в знакомствах» и сохрани изменения.</p><Link className="action" to="/profile">Настроить профиль</Link></section>}
    {data && !data.items.length && <div className="sheet">Пока нет совпадений. Можно добавить интересы в профиле или <Link to="/forum">заглянуть на форум</Link>.</div>}
    {data?.items.length>0&&<div className="people-list">{data.items.map(p=><article key={p.id} data-keep-clear>
      <Link to={"/feed/author/"+p.id} className="match-person">
        <Avatar profile={p}/><div><h2>{p.nickname}</h2><small>{p.sent&&p.received?"Взаимное приветствие":p.received?"Тебе помахали":p.sent?"Приветствие отправлено":"Общих интересов "+p.shared.length}</small></div>
      </Link>
      <details className="match-more"><summary aria-label="Действия с профилем"><FontAwesomeIcon icon={faEllipsis}/></summary>
        <div><button type="button" disabled={busy} onClick={()=>act(p.id,"block")}>Заблокировать</button><Feedback inMenu subject={"Профиль №"+p.id}/></div>
      </details>
      <div className="match-info">{p.bio&&<p>{p.bio}</p>}
        <div className="chips">{p.tags.map(t=><span key={t} className={p.shared.includes(t)?"shared":""}>{t}</span>)}</div>
        <div className="actions"><Link className="action" to={"/messages/"+p.id}><FontAwesomeIcon icon={faPaperPlane}/> Написать</Link>
          <button className="soft" disabled={busy} onClick={()=>act(p.id,p.sent?"cancel":"wave")}>{p.sent?"Отозвать":p.received?"В ответ 👋":"Помахать 👋"}</button></div>
      </div>
    </article>)}</div>}
    {data && <div className="actions">{offset>0 && <button className="soft" onClick={()=>setOffset(offset-20)}>Назад</button>}{data?.more && <button className="soft" onClick={()=>setOffset(offset+20)}>Дальше</button>}</div>}
  </Space>;
}

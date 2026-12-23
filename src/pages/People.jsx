import { useState,useEffect } from "react";
import { Link } from "react-router-dom";
import { Avatar,Feedback,Space } from "../components/ClubUI";
import { useAuth } from "../auth";
import { club } from "../api";

function Dialogue({user,person}) {
  const path="people/"+person.id+"/messages";
  const [text,setText]=useState("");
  const [messages,setMessages]=useState([]);
  const [error,setError]=useState("");
  const [sending,setSending]=useState(false);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    let active=true, timer;
    async function read(){
      if(!document.hidden){
        try {
          const rows=await club(user,path);
          if(active){setMessages(rows);setError("");}
        }catch(e){if(active){setMessages([]);setError(e.message);}}
      }
      if(active)timer=setTimeout(read,6000);
    }
    read();
    return ()=>{active=false;clearTimeout(timer);};
  },[user.id,path,version]);
  async function send(e){
    e.preventDefault();
    setSending(true);
    try {await club(user,path,{text});setText("");setVersion(v=>v+1);}
    catch(e){setError(e.message);}
    finally{setSending(false);}
  }
  return <form className="flow" onSubmit={send}>
    <small>Последние 100 сообщений · не сообщай адрес, пароли и контакты незнакомым людям.</small>
    <div className="dialogue" aria-live="polite">
      {messages.slice().reverse().map(m=><div key={m.id} className={m.mine?"mine":""}>{m.body}<small>{new Date(m.created).toLocaleString("ru-RU")}</small></div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <textarea aria-label="Сообщение" maxLength="1000" placeholder="Напиши сообщение…" required rows="2" value={text} onChange={e=>setText(e.target.value)}/>
    <button className="action" disabled={sending||!text.trim()}>Отправить</button>
  </form>;
}

export default function People(){
  const {user}=useAuth();
  const [self,setSelf]=useState(null);
  const [data,setData]=useState(null);
  const [person,setPerson]=useState(null);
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
      setPerson(null);setVersion(v=>v+1);
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <Space title="Знакомства" subtitle="Здесь встречаются люди с общими интересами. Помаши тому, с кем хочется поговорить. Чат откроется после взаимного приветствия." privatePage>
    <div className="actions"><Link to="/profile">Моя карточка</Link>
      <button className="soft" onClick={()=>{setPerson(null);setVersion(v=>v+1);}}>{person?"К участникам":"Обновить"}</button></div>
    {error && <p role="alert">{error}</p>}
    {!self && !error && <p>Загрузка…</p>}
    {self && !self.listed && <section className="sheet"><h2>Ты пока скрыт от других</h2><p>В профиле выбери псевдоним и интересы, включи «Показывать меня в знакомствах» и сохрани изменения.</p><Link className="action" to="/profile">Настроить профиль</Link></section>}
    {data && !person && !data.items.length && <div className="sheet">Пока нет совпадений. Можно добавить интересы в профиле или <Link to="/forum">заглянуть на форум</Link>.</div>}
    {(person?[person]:data?.items||[]).map(p=><article className="sheet flow" key={p.id}>
      <div className="person"><Avatar profile={p}/><div><h2>{p.nickname}</h2><small>{p.sent&&p.received?"Взаимное приветствие":p.received?"Тебе помахали":p.sent?"Приветствие отправлено":"Общих интересов · "+p.shared.length}</small></div></div>
      {p.bio && <p>{p.bio}</p>}
      <div className="chips">{p.tags.map(t=><span key={t} className={p.shared.includes(t)?"shared":""}>{t}</span>)}</div>
      {person && <Dialogue key={p.id} user={user} person={p}/>}
      <div className="actions">
        {p.sent&&p.received&&!person && <button className="action" onClick={()=>setPerson(p)}>Написать</button>}
        <button className={p.sent?"soft":"action"} disabled={busy} onClick={()=>act(p.id,p.sent?"cancel":"wave")}>{p.sent?"Отозвать приветствие":p.received?"Помахать в ответ":"Помахать 👋"}</button>
        <button className="soft" disabled={busy} onClick={()=>act(p.id,"block")}>Заблокировать</button>
      </div>
      <Feedback subject={"Профиль №"+p.id}/>
    </article>)}
    {!person && <div className="actions">{offset>0 && <button className="soft" onClick={()=>setOffset(offset-20)}>Назад</button>}{data?.more && <button className="soft" onClick={()=>setOffset(offset+20)}>Дальше</button>}</div>}
  </Space>;
}

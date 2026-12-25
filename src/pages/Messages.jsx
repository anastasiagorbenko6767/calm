import { useState,useEffect,useRef } from "react";
import { Link,useNavigate,useParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft,faPaperPlane,faBell } from "@fortawesome/free-solid-svg-icons";
import Qualm from "../components/Qualm";
import { moods } from "../data/moods";
import { asSticker,messagePreview,stickerText } from "../lib/stickers";
import { Avatar } from "../components/ClubUI";
import { useAuth } from "../auth";
import useTitle from "../hooks/useTitle";
import { club } from "../api";

const refresh=()=>window.dispatchEvent(new Event("inbox-change"));
const time=value=>new Date(value).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});
const date=value=>new Date(value).toLocaleDateString("ru-RU",{day:"numeric",month:"long"});

function usePoll(path,delay){
  const {user}=useAuth();
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    setData(null);
    if(!user || !path)return;
    let active=true,timer,seq=0;
    async function read(){
      clearTimeout(timer);
      if(document.hidden)return;
      const n=++seq;
      try{
        const value=await club(user,path);
        if(active && seq===n){setData(value);setError("");}
      }catch(e){
        if(active && seq===n){setError(e.message);if([401,403].includes(e.status))setData(null);}
      }
      if(active && seq===n)timer=setTimeout(read,delay);
    }
    read();
    document.addEventListener("visibilitychange",read);
    window.addEventListener("inbox-change",read);
    return ()=>{active=false;clearTimeout(timer);document.removeEventListener("visibilitychange",read);window.removeEventListener("inbox-change",read);};
  },[user?.id,path,delay]);
  return [data,error];
}

export function Bell(){
  const [info]=usePoll("notifications",15000);
  const n=info?info.waves+info.unread:0;
  return <Link to="/messages" className="bell" aria-label={"Уведомления и чаты. Приветствий: "+(info?.waves||0)+", новых сообщений: "+(info?.unread||0)}>
    <FontAwesomeIcon icon={faBell}/>{n>0&&<b>{n>99?"99+":n}</b>}
  </Link>;
}

function Bubble({item}){
  const sticker=asSticker(item.body);
  return <div className={"bubble"+(item.mine?" own":"")+(sticker?" sticker-bubble":"")}>
    {sticker?<span role="img" aria-label={"Квалм · "+sticker.label} title={sticker.label}><Qualm face={sticker.face}/></span>:item.body}
    <time>{time(item.created)}</time>
  </div>;
}

function Conversation({friend,user}){
  const path="people/"+friend.id;
  const [rows,error]=usePoll(path+"/messages",3500);
  const [text,setText]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [stickers,setStickers]=useState(false);
  const list=useRef(null);
  const last=rows?.at(-1)?.id;
  const acknowledged=useRef(null);
  useEffect(()=>{
    if(!last)return;
    const el=list.current;
    if(el && (!acknowledged.current || rows.at(-1).mine || el.scrollHeight-el.scrollTop-el.clientHeight<220))el.scrollTop=el.scrollHeight;
    if(!document.hidden && acknowledged.current!==last && rows.some(m=>!m.mine)){
      acknowledged.current=last;
      club(user,path+"/read",{last}).then(refresh).catch(()=>{acknowledged.current=null;});
    }
  },[rows,last]);
  async function post(sticker){
    const body=sticker?stickerText(sticker):text;
    if(!body.trim()||busy||!rows)return;
    setBusy(true);setNotice("");
    try{
      await club(user,path+"/messages",{text:body});
      if(!sticker)setText("");
      setStickers(false);refresh();
    }
    catch(e){setNotice(e.message);}
    finally{setBusy(false);}
  }
  function send(e){e.preventDefault();post();}
  return <section className="thread">
    <div className="thread-top">
      <Link to="/messages" aria-label="Все диалоги"><FontAwesomeIcon icon={faArrowLeft}/></Link>
      <Avatar profile={friend}/><div><strong>{friend.nickname}</strong><small>Личная переписка</small></div>
    </div>
    <div className="thread-body" ref={list} role="log">
      {rows?.length===0&&<div className="day-chip">Вы помахали друг другу. Напиши первым!</div>}
      {rows?.map((m,i)=><div className="message-line" key={m.id}>
        {(!i||date(m.created)!==date(rows[i-1].created))&&<div className="day-chip">{date(m.created)}</div>}
        <Bubble item={m}/>
      </div>)}
    </div>
    {(error||notice)&&<p role="alert">{error||notice}</p>}
    {stickers&&<div className="sticker-drawer" id="chat-stickers">
      <small>Нажми на настроение, чтобы отправить стикер</small>
      <div>{moods.map(m=><button type="button" key={m.id} disabled={busy||!rows} onClick={()=>post(m)}
        style={{background:m.tint}} aria-label={"Отправить стикер · "+m.label}>
        <Qualm face={m.face}/><span>{m.label}</span>
      </button>)}</div>
    </div>}
    <form className="compose" onSubmit={send}>
      <button type="button" className="choose-sticker" aria-label="Стикеры Квалма" aria-controls="chat-stickers"
        aria-expanded={stickers} onClick={()=>setStickers(!stickers)}><Qualm still face={stickers?"amazing":"good"}/></button>
      <textarea aria-label="Сообщение" maxLength={1000} value={text} placeholder="Сообщение…" rows="2" onFocus={()=>setStickers(false)} readOnly={busy}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&!matchMedia("(pointer:coarse)").matches)send(e);}}
        onChange={e=>setText(e.target.value)}/>
      <button disabled={busy||!text.trim()||!rows} aria-label="Отправить"><FontAwesomeIcon icon={faPaperPlane}/></button>
    </form>
  </section>;
}

export default function Messages(){
  useTitle("Сообщения");
  const {id}=useParams();
  const {user}=useAuth();
  const navigate=useNavigate();
  const [items,error]=usePoll("inbox",10000);
  const [notice,setNotice]=useState("");
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(false);
  const person=items?.find(x=>x.id===Number(id)&&x.mutual);
  const waves=items?.filter(p=>!p.mutual)||[];
  const friends=items?.filter(p=>p.mutual && p.nickname.toLowerCase().includes(search.toLowerCase()))||[];
  async function respond(p,action){
    if(action==="block"&&!confirm("Заблокировать этого участника? В приложении это действие нельзя отменить."))return;
    setBusy(true);
    try{
      await club(user,"people/"+p.id+"/link",{action});
      refresh();
      if(action==="wave")navigate("/messages/"+p.id);
    }catch(e){setNotice(e.message);}
    finally{setBusy(false);}
  }
  return <main className="mailbox">
    {user===undefined?null:!user?<Link className="action" to="/login">Войти в профиль</Link>:
    id ? person?<Conversation friend={person} user={user}/>:<div className="sheet"><p>{error||(items?"Диалог недоступен. Проверь взаимное приветствие.":"Открываем чат…")}</p><Link to="/messages">Все диалоги</Link></div>:
    <section className="sheet letters">
      <div className="letters-head"><h1>Сообщения</h1></div>
      {(error||notice)&&<p role="alert">{error||notice}</p>}
      {waves.length>0&&<h3>Тебе помахали · {waves.length}</h3>}
      {waves.map(p=><article key={p.id} className="incoming">
        <Avatar profile={p}/><strong>{p.nickname}</strong>
        <button className="action" disabled={busy} onClick={()=>respond(p,"wave")}>Помахать</button>
        <button className="soft" disabled={busy} onClick={()=>respond(p,"block")} aria-label="Заблокировать">×</button>
      </article>)}
      <h3>Чаты</h3>
      <input type="search" aria-label="Поиск по чатам" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Найти собеседника"/>
      {friends.map(p=><Link className="contact" key={p.id} to={"/messages/"+p.id}>
        <Avatar profile={p}/><span><strong>{p.nickname}</strong><small>{p.last?(p.last.sender===user.id?"Ты: ":"")+messagePreview(p.last.body):"Начните разговор"}</small></span>
        <span>{p.last&&<time>{time(p.last.created)}</time>}{p.unread>0&&<b>{p.unread}</b>}</span>
      </Link>)}
      {!friends.length&&items&&<p>{search?"Собеседник не найден.":"Открой «Знакомства» в меню. После взаимного приветствия здесь появится диалог."}</p>}
    </section>}
  </main>;
}

import {failure} from "../components/Failure";
import Garden from "../components/Garden";
import {faFaceSmile,faThumbtack,faList,faArrowDown,faCheck,faCheckDouble,faXmark} from "@fortawesome/free-solid-svg-icons";
import {isEmojiText} from "../lib/emoji";
import {ask} from "../components/Confirm";
import ProfileLabel from "../components/ProfileLabel";
import {faEye,faPen,faUserPlus,faBan,faEllipsis} from "@fortawesome/free-solid-svg-icons";
import FeedLayer from "../components/FeedLayer";
import {useSearchParams} from "react-router-dom";
import {feelings} from "../data/community";
import {useBack} from "../components/Navigation";
import {Voice,AudioMessage} from "../components/Voice";
import {HoldMenu,EmojiBar} from "../components/Discuss";
import { useState,useEffect,useRef,useLayoutEffect } from "react";
import { Link,useNavigate,useParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft,faPaperPlane,faBell } from "@fortawesome/free-solid-svg-icons";
import {sound} from "../lib/sound";
import Qualm from "../components/Qualm";
import { moods } from "../data/moods";
import {extras} from "../lib/stickers";
import { asSticker,messagePreview,stickerText } from "../lib/stickers";
import { Avatar,Feedback,Space } from "../components/ClubUI";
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
    setData(null);setError("");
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
        if(active && seq===n){setError(failure(e));if([401,403,404].includes(e.status))setData(null);}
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
  const [info]=usePoll("badge",9000);
  const {user}=useAuth();
  useEffect(()=>{
    const tick=()=>{if(!document.hidden&&!document.body.classList.contains("pin-covered"))club(user,"presence",{}).catch(()=>{});};
    tick();
    const timer=setInterval(tick,30000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[user.id]);
  const n=info?.total||0,previous=useRef(null);
  useEffect(()=>{
    if(!info)return;
    if(previous.current!==null&&n>previous.current)sound("bell");
    previous.current=n;
  },[info,n]);
  return <Link to="/notifications" className="bell" aria-label={"Уведомления "+n}>
    <FontAwesomeIcon icon={faBell}/>{n>0&&<b>{n>99?"99+":n}</b>}
  </Link>;
}
const kinds={flower:"Цветок в профиле",message:"Сообщение",reply:"Ответ",reaction:"Реакция",comment:"Комментарий",like:"Лайк",wave:"Хочет познакомиться"};
export function Notifications(){
  const {user}=useAuth();
  const [items,error]=usePoll("alerts",9000);
  const [notice,set]=useState("");
  const go=useNavigate();
  async function read(row,through=false){
    try{
      await club(user,"alerts/read",{id:row.id,through});
      refresh();if(!through)go(row.path);
    }catch(e){set(failure(e));}
  }
  return <Space title="Уведомления" privatePage><section className="sheet notices">
    {(error||notice)&&<p role="alert">{error||notice}</p>}
    {items?.map(r=><button key={r.id} onClick={()=>read(r)} className={r.seen?"":"fresh"}>
      <span><b>{kinds[r.kind]}</b> {r.name}</span><small>{date(r.created)} {time(r.created)}</small>
    </button>)}
    {items?.length===0&&<p>Пока нет уведомлений</p>}
    {items?.some(r=>!r.seen)&&<button className="action" onClick={()=>read(items[0],true)}>Прочитать все</button>}
  </section></Space>;
}
export function PresencePreference({user}){
  const [hidden,set]=useState(null),[error,fail]=useState("");
  useEffect(()=>{club(user,"presence",{}).then(s=>set(s.private)).catch(e=>fail(failure(e)));},[user.id]);
  return <details>
    <ProfileLabel icon={faEye}>Кто видит мою активность</ProfileLabel>
    <div className="alert-settings flow">
      <label className="opt"><input type="checkbox" disabled={hidden===null} checked={!!hidden} onChange={()=>club(user,"presence",{private:!hidden}).then(s=>{set(s.private);fail("");}).catch(e=>fail(failure(e)))}/> Скрыть время посещения</label>
      <small>При открытом профиле время видно участникам Calm. При скрытом его видят только люди, которым ты писала. Блокировка скрывает статус.</small>
      {error&&<small role="alert">{error}</small>}
    </div>
  </details>;
}
function Presence({person}){
  if(!person.lastSeen)return null;
  const when=new Date(person.lastSeen),live=Date.now()-person.lastSeen<65000;
  return <small className={"presence"+(live?" live":"")}>{live?"● В сети":"Заходил(а) "+(date(when)===date(Date.now())?"сегодня":date(when))+" в "+time(when)}</small>;
}
function PeerTools({person,user,close}){
  const [alias,setAlias]=useState(person.alias||""),[busy,wait]=useState(false),[error,fail]=useState("");
  const go=useNavigate();
  async function act(action){
    if(action==="block"&&!await ask("Заблокировать этого участника? Снять блокировку можно в сообщениях."))return;
    wait(true);fail("");
    try{
      if(action==="block"){
        await club(user,"block/"+person.id,{blocked:true});
        go("/messages",{replace:true});
      }else await club(user,"dm/"+person.id+"/contact",{alias,remove:action==="remove"});
      refresh();close();
    }catch(e){fail(failure(e));}finally{wait(false);}
  }
  return <FeedLayer title="Имя и настройки чата" onClose={close} variant="peer-layer">
    <div className="peer-form">
      <div className="peer-bio"><Avatar profile={person}/><strong>{person.nickname}</strong></div>
      <form className="flow" onSubmit={e=>{e.preventDefault();act("save");}}>
        <label>Имя в моих чатах<input maxLength={50} placeholder={person.nickname} value={alias} onChange={e=>setAlias(e.target.value)}/></label>
        <small>Это имя видишь только ты. Псевдоним в профиле останется прежним.</small>
        <button className="action" disabled={busy||!alias.trim()}>Сохранить имя</button>
      </form>
      {person.alias&&<button className="soft" disabled={busy} onClick={()=>act("remove")}>Вернуть исходное имя</button>}
      <button className="danger-link" disabled={busy} onClick={()=>act("block")}><FontAwesomeIcon icon={faBan}/> Заблокировать</button>
      {error&&<p role="alert">{error}</p>}
      <Feedback inMenu subject={"Профиль №"+person.id}/>
    </div>
  </FeedLayer>;
}
export function Member({id,user}){
  const [person,error]=usePoll("dm/"+id+"/card",30000);
  const [manage,set]=useState(false);
  if(!person)return <p>{error||"Открываем профиль…"}</p>;
  return <section className="member-card my-card" data-keep-clear>
    <div className={"portrait-cover cover-"+person.cover}><Avatar profile={person}/></div>
    <div className="member-summary">
      <h2>{person.alias||person.nickname}</h2>
      {person.alias&&<small>{person.nickname}</small>}
      <Presence person={person}/>
      {person.bio&&<p>{person.bio}</p>}
      {!!person.tags.length&&<div className="chips">{person.tags.map(tag=><span key={tag}>{tag}</span>)}</div>}
      {person.listed&&<div className="member-numbers">
        <span><b>{person.achievements}</b> достижений</span><span><b>{person.phrases}</b> фраз дня</span>
      </div>}
      <div className="actions">
        <Link to={"/messages/"+id} className="action"><FontAwesomeIcon icon={faPaperPlane}/> Написать</Link>
        <button className="peer-more" aria-label="Действия с профилем" onClick={()=>set(true)}><FontAwesomeIcon icon={faEllipsis}/></button>
      </div>
    </div>
    {person.listed&&<Garden user={user} host={Number(id)}/>}
    {manage&&<PeerTools person={person} user={user} close={()=>set(false)}/>}
  </section>;
}
function Directory({user,close}){
  const [people,error]=usePoll("contacts",30000),[directory,err]=usePoll("directory",30000);
  const [q,setQ]=useState(""),[notice,setNotice]=useState("");
  const contacts=people?.items||[],others=directory?.filter(p=>!contacts.some(c=>c.id===p.id))||[];
  function list(items){
    return items.filter(p=>(p.nickname+" "+(p.alias||"")).toLowerCase().includes(q.toLowerCase())).map(p=>
      <Link to={"/messages/"+p.id} replace className="contact" key={p.id}><Avatar profile={p}/><span><strong>{p.alias||p.nickname}</strong><Presence person={p}/></span><FontAwesomeIcon icon={faPaperPlane}/></Link>);
  }
  const saved=list(contacts),found=list(others);
  return <section className="sheet letters">
    <div className="letters-head"><button className="soft" onClick={close}>‹ Чаты</button><h2>Новый чат</h2></div>
    <input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Имя или псевдоним"/>
    {(notice||error||err)&&<p role="alert">{notice||error||err}</p>}
    {!!saved.length&&<><h3>Мои имена</h3>{saved}</>}
    {!!found.length&&<><h3>Участники</h3>{found}</>}
    {people&&directory&&!found.length&&!saved.length&&<p>{q?"По этому запросу никого нет.":"Пока нет открытых профилей."}</p>}
    {people?.blocks.length>0&&<details><summary>Заблокированные</summary>{people.blocks.map(p=>
      <button key={p.id} className="soft" onClick={()=>club(user,"block/"+p.id,{blocked:false}).then(refresh).catch(e=>setNotice(failure(e)))}>{p.nickname} Разблокировать</button>)}</details>}
  </section>;
}

function Conversation({id,user}){
  const path="dm/"+id;
  const [focus,showFocus]=useState(0),[picked,pick]=useState(0),[pinsOpen,showPins]=useState(false);
  const [drawer,tab]=useState("emoji");
  const [data,error]=usePoll(focus?path+"?focus="+focus:path,4000);
  const pending=useRef(null);
  const pins=data?.pins||(data?.pin?[data.pin]:[]);
  const pinIndex=Math.max(0,pins.findIndex(p=>p.id===picked)),pin=pins[pinIndex];
  useEffect(()=>{if(!pins.length)showPins(false);},[pins.length]);
  const [manage,setManage]=useState(false);
  const [older,setOlder]=useState([]),[end,setEnd]=useState(false);
  const [text,setText]=useState(""),[audio,setAudio]=useState("");
  const [target,setTarget]=useState(null),[stickers,setStickers]=useState(false);
  const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const atBottom=useRef(true),list=useRef(null),input=useRef(null),ack=useRef(0);
  const rows=data?[...older.filter(m=>m.id<data.items[0]?.id),...data.items]:[];
  const last=rows.at(-1)?.id,friend=data?.friend;
  const [hug,setHug]=useState(null);
  useEffect(()=>{
    const row=rows.at(-1);
    if(!row||row.body!==stickerText(extras[0])||document.hidden||row.seen)return;
    setHug(row.mine?"Объятие отправлено":"Тебя обнимают");
    const timer=setTimeout(()=>setHug(null),2400);
    return ()=>{clearTimeout(timer);setHug(null);};
  },[last]);
  function reset(){setTarget(null);setText("");setAudio("");setStickers(false);}
  function latest(){
    pending.current=null;setOlder([]);setEnd(false);showFocus(0);ack.current=0;
    if(list.current)list.current.scrollTop=list.current.scrollHeight;
  }
  function reveal(mid){
    const box=list.current,el=box?.querySelector('[data-mid="'+mid+'"]');
    if(!el)return false;
    const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top=el.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop;
    box.scrollTo({top:top-Math.max(0,(box.clientHeight-el.offsetHeight)/2),behavior:reduce?"instant":"smooth"});
    el.classList.add("pin-found");
    setTimeout(()=>el.classList.remove("pin-found"),1800);
    return true;
  }
  function jump(mid){
    atBottom.current=false;showPins(false);setStickers(false);
    if(reveal(mid))return;
    pending.current=mid;setOlder([]);setEnd(false);showFocus(mid);
  }
  useBack(()=>{if(stickers){setStickers(false);return true;}if(target||audio){reset();return true;}if(focus){latest();return true;}return false;});
  useEffect(()=>{
    const box=list.current;
    if(!last||!box)return;
    if(focus){
      if(pending.current&&reveal(pending.current))pending.current=null;
      return;
    }
    if(!ack.current||(ack.current!==last&&rows.at(-1).mine)||box.scrollHeight-box.scrollTop-box.clientHeight<170)box.scrollTop=box.scrollHeight;
    if(!document.hidden&&ack.current!==last){
      ack.current=last;
      if(rows.some(m=>!m.mine&&!m.seen))club(user,path+"/read",{last}).then(refresh).catch(()=>{ack.current=0;});
    }
  },[last,data,focus]);
  useLayoutEffect(()=>{
    const box=list.current;
    if(box&&!focus&&atBottom.current)box.scrollTop=box.scrollHeight;
  },[stickers,drawer,focus,pins.length]);
  async function act(action,m,emoji){
    if(busy||action==="delete"&&!await ask("Удалить сообщение у обоих участников?"))return;
    if(action==="unpinBoth"&&!await ask("Снять общий закреп? Личные закрепления сохранятся.","Открепить"))return;
    setBusy(true);setNotice("");
    try{
      await club(user,path+"/action",{action,id:m.id,emoji,text});
      if(action==="edit")reset();
      if(action==="pin"||action==="pinBoth")pick(m.id);
      if(action==="delete"&&focus===m.id)latest();
      if(older.some(r=>r.id===m.id)&&["edit","react","delete"].includes(action)){
        if(action==="delete")setOlder(prev=>prev.filter(row=>row.id!==m.id));
        else {
          const result=await club(user,path+"?focus="+m.id);
          setOlder(prev=>prev.map(row=>result.items.find(item=>item.id===row.id)||row));
        }
      }
      refresh();
    }catch(e){setNotice(failure(e));}
    finally{setBusy(false);}
  }
  async function send(sticker){
    if(target?.edit&&!sticker)return act("edit",target.m);
    const body=sticker?stickerText(sticker):text;
    if(busy||(!audio&&!body.trim()))return;
    setBusy(true);setNotice("");
    try{
      await club(user,path+"/send",{text:body,audio:sticker?null:audio,reply:target?.m.id});
      if(focus)latest();reset();refresh();sound("drop");
    }catch(e){setNotice(failure(e));}
    finally{setBusy(false);}
  }
  async function earlier(){
    try{
      const history=await club(user,path+"?before="+rows[0].id);
      const old=list.current.scrollHeight;
      setOlder(prev=>[...history.items,...prev]);setEnd(history.items.length<100);
      requestAnimationFrame(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight-old;});
    }catch(e){setNotice(failure(e));}
  }
  if(!friend)return <div className="sheet"><p>{error||"Открываем диалог…"}</p>{focus?<button className="soft" onClick={latest}>К последним сообщениям</button>:<Link to="/messages">К чатам</Link>}</div>;
  return <section className="thread">
    {hug&&<div className="hug-moment" role="status"><div><Qualm face="good" still/><i>💚</i><Qualm face="amazing" flower still/></div><b>{hug}</b></div>}
    <div className="thread-top">
      <Link to="/messages" aria-label="Все диалоги">‹</Link>
      <Avatar profile={friend}/><div><Link to={"/feed/author/"+id}><strong>{friend.alias||friend.nickname}</strong></Link><Presence person={friend}/><button type="button" className="rename" onClick={()=>setManage(true)}><FontAwesomeIcon icon={faPen}/> Изменить имя</button></div>
      {manage&&<PeerTools person={friend} user={user} close={()=>setManage(false)}/>}
      <button className="hug" title="Отправить объятие" disabled={busy} onClick={()=>send(extras[0])}>🤗</button>
    </div>
    {pin&&<div className="pin-strip">
      <button className="pin-jump" onClick={()=>{jump(pin.id);pick(pins[(pinIndex+1)%pins.length].id);}}>
        <FontAwesomeIcon icon={faThumbtack}/><span><b>{pin.shared?"Закреплено у обоих":"Закреплено у меня"}{pins.length>1&&" ("+(pinIndex+1)+" из "+pins.length+")"}</b>
        <span>{messagePreview(pin.body)}</span></span>
      </button>
      <button className="pin-open" aria-label="Все закреплённые сообщения" onClick={()=>showPins(true)}><FontAwesomeIcon icon={faList}/></button>
    </div>}
    {pinsOpen&&pin&&<FeedLayer title="Закреплённые сообщения" onClose={()=>showPins(false)} variant="pin-sheet">
      <div className="pin-list">{pins.map(p=><div key={p.id} className="pin-strip">
        <button className="pin-jump" onClick={()=>{pick(p.id);jump(p.id);}}><span><b>{p.shared?"У обоих":"У меня"}, {date(p.created)} {time(p.created)}</b><span>{messagePreview(p.body)}</span></span></button>
        <button disabled={busy} className="pin-open" aria-label={p.shared?"Открепить у обоих":"Открепить у меня"} onClick={()=>act(p.shared?"unpinBoth":"unpin",p)}><FontAwesomeIcon icon={faXmark}/></button>
      </div>)}{!pins.length&&<p>Закреплённых сообщений нет</p>}{notice&&<p>{notice}</p>}</div>
    </FeedLayer>}
    <div className="thread-body" ref={list} role="log" onScroll={e=>{
      const box=e.currentTarget;
      atBottom.current=box.scrollHeight-box.scrollTop-box.clientHeight<48;
    }}>
      {!end&&(rows.length>=100||focus>0)&&<button className="soft" onClick={earlier}>Раньше</button>}
      {!rows.length&&<div className="day-chip">Скажи привет или отправь объятие 🤗</div>}
      {rows.map((m,i)=>{
        const sticker=asSticker(m.body),parent=rows.find(p=>p.id===m.reply);
        const select=edit=>{setTarget({m,edit});setText(edit?m.body:"");setAudio("");setStickers(false);input.current?.focus();};
        const react=emoji=>act("react",m,emoji);
        const pinned=pins.find(p=>p.id===m.id),personal=pinned?.personal??!!pinned,large=!m.voice&&!sticker&&isEmojiText(m.body);
        return <div className="message-line" data-mid={m.id} key={m.id}>
          {(!i||date(m.created)!==date(rows[i-1].created))&&<div className="day-chip">{date(m.created)}</div>}
          <HoldMenu className={"bubble"+(large?" jumbo":"")+(m.mine?" own":"")+(sticker?" sticker-bubble":"")} menu={close=><>
            <EmojiBar full items={m.reactions} onPick={e=>{react(e);close();}}/>
            <button onClick={()=>{select(false);close();}}>Ответить</button>
            <button disabled={busy} onClick={()=>{close();act(personal?"unpin":"pin",m);}}>
              {pinned?.shared
                ?personal?"Снять личный закреп":"Закрепить ещё и у меня"
                :personal?"Открепить у меня":"Закрепить у меня"}
            </button>
            <button disabled={busy} onClick={()=>{close();act(pinned?.shared?"unpinBoth":"pinBoth",m);}}>
              {pinned?.shared?"Открепить у обоих":"Закрепить у обоих"}
            </button>
            {!!m.mine&&!sticker&&!m.voice&&<button onClick={()=>{select(true);close();}}>Изменить</button>}
            {!!m.mine&&<button onClick={()=>{close();act("delete",m);}}>Удалить</button>}
            {!m.mine&&<Feedback inMenu subject={"Личное сообщение №"+m.id}/>}
            {!!m.mine&&!!m.seen&&<small>Прочитано {m.seen_at&&date(m.seen_at)+" в "+time(m.seen_at)}</small>}
          </>}>
            {parent&&<blockquote>{messagePreview(parent.body).slice(0,80)}</blockquote>}
            {m.voice?<AudioMessage user={user} path={path+"/voice/"+m.id}/>:sticker?<span className={sticker.icon?"hug-sticker":""}><Qualm face={sticker.face}/>{sticker.icon&&<b>{sticker.icon} {sticker.label}</b>}</span>:large?<span className="emoji-large">{m.body}</span>:m.body}
            {sticker===extras[0]&&!m.mine&&<button disabled={busy} type="button" className="send-hug" onClick={()=>send(extras[0])}>Обнять в ответ</button>}
            <div className="bubble-meta">
              <EmojiBar items={m.reactions} onPick={react}/>
              <time>{m.edited?"изм. ":""}{time(m.created)}{m.mine?<FontAwesomeIcon title={m.seen?"Прочитано":"Отправлено"} icon={m.seen?faCheckDouble:faCheck}/>:null}</time>
            </div>
          </HoldMenu>
        </div>;
      })}
    </div>
    {focus>0&&<button className="pin-line latest" onClick={latest}><FontAwesomeIcon icon={faArrowDown}/> К последним сообщениям</button>}
    {(notice||error)&&<p role="alert">{notice||error}</p>}
    {target&&<button className="pin-line" onClick={reset}>{target.edit?"Изменение":"Ответ"} {messagePreview(target.m.body).slice(0,60)} ×</button>}
    {stickers&&<section className="picker-tray">
      {drawer==="emoji"?<section className="emoji-grid">{feelings.map(k=><button type="button" key={k} onClick={()=>{
        const el=input.current;
        const a=el.selectionStart,b=el.selectionEnd;
        const result=text.slice(0,a)+k+text.slice(b);
        if(result.length<=3000){setText(result);requestAnimationFrame(()=>el.setSelectionRange(a+k.length,a+k.length));}
      }}>{k}</button>)}</section>:
      <section className="sticker-grid">{[...moods,...extras].map(m=><button type="button" key={m.id} disabled={busy} onClick={()=>send(m)}><Qualm face={m.face}/><span>{m.icon} {m.label}</span></button>)}</section>}
      <nav aria-label="Выбор панели"><button type="button" aria-pressed={drawer==="emoji"} onClick={()=>tab("emoji")}><FontAwesomeIcon icon={faFaceSmile}/> Эмодзи</button>
      <button type="button" aria-pressed={drawer==="stickers"} onClick={()=>tab("stickers")}><Qualm still face="good"/> Стикеры</button></nav>
    </section>}
    <form className="compose" onSubmit={e=>{e.preventDefault();send();}}>
      {!target?.edit&&!audio&&<button type="button" className="choose-sticker" aria-expanded={stickers} aria-label="Эмодзи и стикеры" onClick={()=>setStickers(!stickers)}><FontAwesomeIcon icon={stickers?faXmark:faFaceSmile}/></button>}
      {audio?<><AudioMessage source={audio}/><button type="button" onClick={()=>setAudio("")}>×</button></>:<textarea ref={input} aria-label="Сообщение" maxLength={3000} value={text} placeholder="Сообщение…" rows="2" readOnly={busy}
        onFocus={()=>setStickers(false)} onChange={e=>setText(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&!matchMedia("(pointer:coarse)").matches){e.preventDefault();send();}}}/>}
      {audio||text||target?.edit?<button disabled={busy||!audio&&!text.trim()} aria-label="Отправить"><FontAwesomeIcon icon={faPaperPlane}/></button>:<Voice onReady={setAudio} disabled={busy}/>}
    </form>
  </section>;
}

export default function Messages(){
  useTitle("Чаты");
  const {id}=useParams(),{user}=useAuth();
  const [params,change]=useSearchParams();
  const choosing=!id&&params.get("new")==="1";
  const [items,error]=usePoll(id||choosing?null:"conversations",10000);
  const close=()=>change({},{replace:true});
  useBack(()=>{if(!choosing)return false;close();return true;});
  const [query,setQuery]=useState("");
  return <main className="mailbox">
    {!user?<Link className="action" to="/login">Войти в профиль</Link>:choosing?<Directory user={user} close={close}/>:id?<Conversation key={id} id={id} user={user}/>:
      <section className="sheet letters">
        <div className="letters-head"><h1>Чаты</h1><button className="soft" onClick={()=>change({new:1},{replace:true})}><FontAwesomeIcon icon={faUserPlus}/> Новый чат</button></div>
        {error&&<p role="alert">{error}</p>}
        <input type="search" placeholder="Поиск по чатам" value={query} onChange={e=>setQuery(e.target.value)}/>
        {items?.filter(p=>(p.alias||p.nickname).toLowerCase().includes(query.toLowerCase())).map(p=><Link className="contact" key={p.id} to={"/messages/"+p.id}>
          <Avatar profile={p}/><span><strong>{p.alias||p.nickname}</strong><Presence person={p}/><small>{p.last?messagePreview(p.last.body):"Начните разговор"}</small></span>
          <span>{p.last&&<time>{time(p.last.created)}</time>}{p.unread>0&&<b>{p.unread}</b>}</span>
        </Link>)}
        {!items?.length&&<p>Нажми «Новый чат» или открой профиль автора из ленты.</p>}
      </section>}
  </main>;
}

import {failure} from "./Failure";
import {ask} from "../components/Confirm";
import Discuss,{EmojiBar} from "./Discuss";
import {Layer,LayerTools,newLayer} from "./Layer";
import {useParams,useNavigate} from "react-router-dom";
import {useAuth} from "../auth";
import {useEffect,useRef,useState} from "react";
import {club} from "../api";
import {sound} from "../lib/sound";
import useLocalDay from "../hooks/useLocalDay";
import {phraseForDay} from "../data/dailyPhrases";
import {Avatar,Feedback} from "./ClubUI";
import PhotoPicker from "./PhotoPicker";
import Qualm from "./Qualm";
import FeedLayer,{Glyph} from "./FeedLayer";
import {useAppLocked} from "./AppGate";

const themes={mint:"Роща",peach:"Закат",night:"Сумерки"};
const daily={owner:"qualm",author:{nickname:"Квалм",frame:"gold",face:"amazing",charm:"flower"}};
const clock=value=>new Date(value).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});

function Slide({item,edit}){
  return <div className={"story-scene story-"+item.theme+(item.image?" has-photo":"")}>
    {item.image?null:
      <div className="story-land" aria-hidden="true"><i/><Qualm face={item.theme==="peach"?"amazing":"good"} flower/></div>}
    <Layer image={item.image} rows={item.layout||[]} {...edit}/>
    {item.body&&<div className={"story-copy"+(item.body.length>90?" long":"")}>
      {item.daily&&<b>✦ Фраза дня</b>}
      <span>{item.body}</span>
    </div>}
  </div>;
}

export function Composer({user,initial,onPublish,onClose,existing}){
  const [story,setStory]=useState(initial==="story");
  const [text,setText]=useState(existing?.body||""),[image,setImage]=useState(existing?.image||""),[theme,setTheme]=useState(existing?.theme||"mint");
  const [rows,setRows]=useState(()=>existing?.layout?.length?existing.layout:existing?.image?[newLayer("photo")]:[]);
  const [selected,select]=useState(0);
  const edit={rows,setRows,selected,select};
  function photo(src){
    const others=rows.filter(r=>r.symbol!=="photo");
    setImage(src);select(0);setRows(src?[newLayer("photo"),...others.slice(0,24)]:others);
  }
  const [busy,setBusy]=useState(false),[processing,setProcessing]=useState(false),[error,setError]=useState("");
  const max=story?200:2000;
  async function submit(e){
    e.preventDefault();
    if(busy||processing)return;
    setError("");setBusy(true);
    try{
      const data=await club(user,existing?"edit/"+(story?"story":"post")+"/"+existing.id:story?"stories":"posts",{text,image,theme,layout:story?rows:[]});
      onPublish(existing?{...data,body:text.trim(),image,theme,layout:rows,edited:true}:data,story);sound("bell");
    }catch(e){setError(failure(e));setBusy(false);}
  }
  async function dismiss(){
    if(!busy&&(!(image||text.trim()||rows.length)||await ask(existing?"Закрыть без сохранения изменений?":"Закрыть и удалить черновик?")))onClose();
  }
  return <FeedLayer title={existing?"Редактировать":"Создать"} onClose={dismiss} variant="editor-layer">
    <form className="feed-editor" onSubmit={submit}>
      <fieldset disabled={busy} className="flow">
        {!existing&&<div className="publish-modes">{["Публикация","История 24 ч"].map((label,i)=>
          <button type="button" key={label} aria-pressed={story===!!i} onClick={()=>{setStory(!!i);setError("");}}>{label}</button>)}</div>}
        {story&&<>
          <div className="story-preview"><Slide item={{body:text||(!image?"Твой момент":""),
            image,theme,layout:rows}} edit={edit}/></div>
          <LayerTools {...edit}/>
          <div className="theme-picker">{Object.entries(themes).map(([id,title])=>
            <button type="button" key={id} aria-pressed={id===theme} onClick={()=>setTheme(id)}>
              <i className={"story-"+id}/>{title}
            </button>)}</div>
        </>}
        <PhotoPicker value={image} onChange={photo} label="Фото" maxSide={1000} onBusy={setProcessing}/>
        <label><textarea rows={story?2:4} maxLength={max} aria-label="Текст" placeholder={story?"Какой момент запомнился?":"Чем поделишься сегодня?"}
          value={text} onChange={e=>setText(e.target.value)}/></label>
        <small className="publish-note">{story?"История видна всем участникам 24 часа.":"Запись увидят все участники."} У открытой карточки видны псевдоним и аватар, у скрытой виден номер участника.</small>
        {(text.length>max||error)&&<p role="alert">{text.length>max?"Сократи текст до "+max+" символов.":error}</p>}
        <div className="publish-submit"><small>{text.length} / {max}</small>
          <button className="action" disabled={busy||processing||text.length>max||(!text.trim()&&!image)}>{busy?"Отправляю…":existing?"Сохранить":story?"Добавить историю":"Опубликовать"}</button>
        </div>
      </fieldset>
    </form>
  </FeedLayer>;
}

function Viewer({user,group,onClose,onRemove}){
  const [index,setIndex]=useState(0),[paused,setPaused]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [error,setError]=useState(""),[deleting,setDeleting]=useState(false);
  const [hidden,setHidden]=useState(document.hidden);
  const [report,setReport]=useState(false);
  const locked=useAppLocked();
  const item=group.items[index];
  const [panel,setPanel]=useState(""),[votes,vote]=useState({});
  async function react(emoji){
    const path="discuss/story/"+item.id;
    try{await club(user,path,{action:"react",emoji});const data=await club(user,path);vote(old=>({...old,[item.id]:data.reactions}));}
    catch(e){setError(failure(e));}
  }
  const stopped=!!panel||paused||locked||hidden||report||deleting;
  const progress=useRef(null);
  const close=useRef(onClose);
  close.current=onClose;
  function move(step){
    if(index+step>=group.items.length){onClose();return;}
    setReport(false);setError("");setIndex(Math.max(0,index+step));
  }
  useEffect(()=>{
    const visibility=()=>setHidden(document.hidden);
    document.addEventListener("visibilitychange",visibility);
    return ()=>document.removeEventListener("visibilitychange",visibility);
  },[]);
  useEffect(()=>{
    if(item.daily)return;
    const left=item.expires-(Date.now()+group.offset);
    if(left<=0){close.current();return;}
    const timer=setTimeout(()=>close.current(),left);
    return ()=>clearTimeout(timer);
  },[item,hidden,locked,group.offset]);
  useEffect(()=>{
    const bar=progress.current;
    if(!bar?.animate||!bar.getAnimations)return;
    const player=bar.animate([{transform:"scaleX(0)"},{transform:"scaleX(1)"}],{duration:10000,fill:"forwards"});
    player.onfinish=()=>index===group.items.length-1?close.current():setIndex(i=>i+1);
    return ()=>{player.onfinish=null;player.cancel();};
  },[index,group.items.length,panel==="edit"]);
  useEffect(()=>{
    for(const animation of progress.current?.getAnimations?.()||[])stopped?animation.pause():animation.play();
  },[stopped,index]);
  async function remove(){
    setDeleting(true);
    if(!await ask("Удалить эту историю?")){setDeleting(false);return;}
    try{await club(user,"stories/"+item.id,undefined,"DELETE");onRemove();}
    catch(e){setError(failure(e));setDeleting(false);}
  }
  if(panel==="edit")return <Composer user={user} existing={item} initial="story" onClose={()=>setPanel("")} onPublish={onRemove}/>;
  return <FeedLayer title={group.author.nickname} onClose={()=>panel?setPanel(""):onClose()} variant="story-layer">
    <div className="story-viewer" onKeyDown={e=>{if(!panel&&!report&&["ArrowRight","ArrowLeft"].includes(e.key))move(e.key==="ArrowRight"?1:-1);}}>
      <div className="story-bars" key={index}>{group.items.map((row,i)=><span key={row.id} className={i<index?"passed":""}>{i===index&&<i ref={progress}/>}</span>)}</div>
      <div className="story-surface" hidden={!!panel}>
        <Slide item={item}/>
        <button className="story-previous" aria-label="Предыдущая история" disabled={index===0||deleting} onClick={()=>move(-1)}/>
        <button className="story-next" aria-label={index===group.items.length-1?"Завершить просмотр":"Следующая история"} disabled={deleting} onClick={()=>move(1)}/>
      </div>
      <div className="story-commands">
        <button className="icon-tap" aria-label={paused?"Продолжить":"Пауза"} onClick={()=>setPaused(!paused)}><Glyph name={paused?"play":"pause"}/></button>
        <small>{item.daily?"Сегодня":clock(item.created)} {index+1} из {group.items.length}</small>
        {!item.daily&&(user.id===item.owner||user.admin)&&<button disabled={deleting} onClick={remove}>Удалить</button>}
        {!item.daily&&user.id!==item.owner&&<button onClick={()=>setReport(!report)} aria-label="Ещё"><Glyph name="dots"/></button>}
      </div>
      {!item.daily&&<>
        <EmojiBar full items={votes[item.id]||item.reactions} onPick={react}/>
        <div className="story-commands">
          <button onClick={()=>setPanel(panel?"":"comments")}>{panel?"К истории":"Комментарии"}</button>
          {user.id===item.owner&&<button onClick={()=>setPanel("edit")}>Изменить</button>}
        </div>
        {panel==="comments"&&<Discuss user={user} story post={item}/>}
      </>}
      {report&&<Feedback inMenu subject={"История №"+item.id}/>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </FeedLayer>;
}

export default function Stories({user,create,version}){
  const day=useLocalDay();
  const [rows,setRows]=useState([]),[more,setMore]=useState(false);
  const [view,setView]=useState(null),[seen,setSeen]=useState({});
  const [error,setError]=useState(""),[pending,setPending]=useState(false);
  const sequence=useRef(0);
  async function load(before){
    const seq=++sequence.current;
    try{
      const result=await club(user,"stories"+(before?"?before="+before:""));
      if(seq!==sequence.current)return;
      const offset=result.now-Date.now();
      setRows(old=>[...(before?old:[]),...result.items.map(row=>({...row,offset}))]);
      setMore(result.more);setError("");
    }catch(e){if(seq===sequence.current)setError(failure(e));}
  }
  useEffect(()=>{
    load();
    const update=()=>{if(!document.hidden)load();};
    document.addEventListener("visibilitychange",update);
    return ()=>{sequence.current++;document.removeEventListener("visibilitychange",update);};
  },[user.id,version]);
  useEffect(()=>{
    if(!rows.length)return;
    const until=Math.min(...rows.map(s=>s.expires-s.offset))-Date.now();
    const timer=setTimeout(()=>setRows(list=>list.filter(s=>s.expires-s.offset>Date.now())),Math.max(1,until+10));
    return ()=>clearTimeout(timer);
  },[rows]);
  async function open(row){
    if(pending)return;
    setPending(true);setError("");
    try{
      if(row===daily)setView({author:daily.author,items:[{id:day,daily:true,theme:"mint",body:phraseForDay(day)}]});
      else{
        const data=await club(user,"stories/author/"+row.owner);
        setView({...data,offset:data.now-Date.now()});
      }
      setSeen(old=>({...old,[row.owner]:row.latest||day}));
    }catch(e){setError(failure(e));if(e.status===404)setRows(old=>old.filter(r=>r.owner!==row.owner));}
    finally{setPending(false);}
  }
  const own=rows.find(r=>r.owner===user.id);
  function circle(row){
    return <button className="story-ring" key={row.owner} data-seen={seen[row.owner]===(row.latest||day)}
      onClick={()=>open(row)} aria-label={"История "+row.author.nickname}>
      <span><Avatar profile={row.author}/></span><b>{row.owner===user.id?"Мои":row.author.nickname}</b>
    </button>;
  }
  return <section className="stories" aria-label="Истории на 24 часа" data-keep-clear>
    <div className="story-strip">
      <button className="story-ring add-story" onClick={create}><span><Qualm face="good" still/><i>+</i></span><b>Добавить</b></button>
      {own&&circle(own)}{circle(daily)}{rows.filter(r=>r.owner!==user.id).map(circle)}
      {more&&<button className="more-stories" onClick={()=>load(rows.at(-1)?.latest)}>Ещё →</button>}
    </div>
    {pending&&<small role="status">Открываем историю…</small>}
    {error&&<p role="alert">{error}</p>}
    {view&&<Viewer user={user} group={view} onClose={()=>setView(null)} onRemove={()=>{setView(null);load();}}/>}
  </section>;
}
export function StoryLink(){
  const {storyId}=useParams(),{user}=useAuth(),nav=useNavigate();
  const [data,set]=useState(null),[error,fail]=useState("");
  useEffect(()=>{
    let live=true;
    if(user)club(user,"story/"+storyId).then(r=>{if(live)set({...r,offset:r.now-Date.now()});}).catch(e=>fail(failure(e)));
    return ()=>{live=false;};
  },[user?.id,storyId]);
  const close=()=>nav("/feed",{replace:true});
  return <main className="feed-page">{data?<Viewer user={user} group={data} onClose={close} onRemove={close}/>:<><p>{error||"Открываем историю…"}</p><button className="action" onClick={close}>В ленту</button></>}</main>;
}

import {failure} from "../components/Failure";
import {ask} from "../components/Confirm";
import Comments from "../components/Discuss";
import {Member} from "./Messages";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Link,useParams,useNavigate,useLocation} from "react-router-dom";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faTrash,faPlus,faPaperPlane,faGrip} from "@fortawesome/free-solid-svg-icons";
import {Space,Avatar,Feedback} from "../components/ClubUI";
import Stories,{Composer} from "../components/Stories";
import FeedLayer,{Glyph} from "../components/FeedLayer";
import Qualm from "../components/Qualm";
import {useAuth} from "../auth";
import useTitle from "../hooks/useTitle";
import {club} from "../api";
import {sound} from "../lib/sound";

const date=iso=>new Date(iso).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const by=id=>"/feed/author/"+id;
const detail=id=>"/feed/post/"+id;

function Signature({row}){
  return <Link className="signature" to={by(row.owner)}><Avatar profile={row.author}/>
    <span><strong>{row.author.nickname}</strong><time dateTime={row.created}>{date(row.created)}</time></span>
  </Link>;
}

function Photo({item,onLike,onZoom}){
  const tap=useRef(null);
  const [burst,setBurst]=useState(0);
  function touch(e){
    if(!e.isPrimary||e.button!==0)return;
    const prev=tap.current;
    if(prev&&e.timeStamp-prev.t<330&&Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<42){
      tap.current=null;
      setBurst(n=>n+1);
      onLike();
    }else tap.current={t:e.timeStamp,x:e.clientX,y:e.clientY};
  }
  useEffect(()=>{
    if(!burst)return;
    const timer=setTimeout(()=>setBurst(0),750);
    return ()=>clearTimeout(timer);
  },[burst]);
  return <div className="photo-area" data-keep-clear>
    <img className="moment-photo" loading="lazy" decoding="async" draggable={false} src={item.image}
      onPointerUp={touch} onPointerCancel={()=>{tap.current=null;}}
      alt={"Фото "+item.author.nickname}/>
    {burst>0&&<span key={burst} className="burst"><Glyph name="heart" solid/></span>}
    <button className="icon-tap zoom-photo" aria-label="Увеличить фото" onClick={onZoom}><Glyph name="expand"/></button>
  </div>;
}

function Caption({item}){
  const [full,setFull]=useState(false);
  const text=Array.from(item.body);
  const collapse=!full&&text.length>170;
  return <p className="moment-caption">
    {item.image&&<><Link to={by(item.owner)}>{item.author.nickname}</Link>{" "}</>}
    {collapse?text.slice(0,164).join("")+"…":item.body}
    {collapse&&<button onClick={()=>setFull(true)}>ещё</button>}
  </p>;
}

function PhotoView({item,close}){
  const [zoom,setZoom]=useState(false);
  const viewport=useRef(null);
  useLayoutEffect(()=>{
    const box=viewport.current;
    box.scrollLeft=(box.scrollWidth-box.clientWidth)/2;
    box.scrollTop=(box.scrollHeight-box.clientHeight)/2;
  },[zoom]);
  return <FeedLayer title={item.author.nickname} onClose={close} variant="photo-layer">
    <div className="photo-viewport" ref={viewport}>
      <button aria-pressed={zoom} aria-label={zoom?"Уменьшить фото":"Приблизить фото"} onClick={()=>setZoom(!zoom)}>
        <img src={item.image} alt={"Фото "+item.author.nickname}/>
      </button>
    </div>
  </FeedLayer>;
}

function Post({item:initial,user,remove,expanded,savedOnly,showComments}){
  const [item,setItem]=useState(initial);
  const [stats,setStats]=useState(item);
  const [panel,setPanel]=useState(showComments?"comments":""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const path="posts/"+item.id;
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(""),2000);
    return ()=>clearTimeout(timer);
  },[notice]);
  async function act(action){
    if(busy||(action==="delete"&&!await ask("Удалить публикацию со всеми комментариями?")))return;
    setBusy(true);setError("");setNotice("");
    try{
      if(action==="delete"){
        await club(user,path,undefined,"DELETE");remove(item.id);
      }else if(action==="bookmark"){
        const {saved}=await club(user,path+"/bookmark",{saved:!stats.saved});
        if(!saved&&savedOnly){remove(item.id);return;}
        setStats(prev=>({...prev,saved}));
        setNotice(saved?"В сохранённых":"Убрано из сохранённых");
      }else{
        const next=await club(user,path+"/like",{liked:!stats.liked});
        setStats(prev=>({...prev,liked:next.liked,likes:next.likes}));
        if(next.liked)sound("drop");
      }
    }catch(e){setError(failure(e));setPanel("");}
    finally{setBusy(false);}
  }
  const close=()=>setPanel("");
  return <article className="moment">
    <div className="moment-head">
      <Signature row={item}/>
      <button className="icon-tap" aria-label="Меню публикации" onClick={()=>setPanel("menu")}><Glyph name="dots"/></button>
    </div>
    {item.image?<Photo item={item} onLike={()=>{if(!stats.liked)act("like");}} onZoom={()=>setPanel("zoom")}/>:<Caption item={item}/>}
    <div className="reactions" data-keep-clear>
      <button className="like-tap" aria-pressed={!!stats.liked} disabled={busy} aria-label={"Нравится "+stats.likes} onClick={()=>act("like")}>
        <Glyph name="heart" solid={!!stats.liked}/>{stats.likes>0&&stats.likes}
      </button>
      <button aria-label={"Комментарии "+stats.comments} onClick={()=>setPanel("comments")}>
        <Glyph name="comment"/>{stats.comments>0&&stats.comments}
      </button>
      <span role="status">{notice}</span>
      <button className="save-tap" aria-pressed={!!stats.saved} disabled={busy}
        aria-label={stats.saved?"Убрать из сохранённых":"Сохранить публикацию"} onClick={()=>act("bookmark")}>
        <Glyph name="bookmark" solid={!!stats.saved}/>
      </button>
    </div>
    {item.image&&item.body&&<Caption item={item}/>}{item.edited&&<small className="feed-info">Изменено</small>}
    {error&&<p role="alert">{error}</p>}
    {panel==="menu"&&<FeedLayer title="Публикация" onClose={close}>
      <div className="feed-options">
        {!expanded&&<Link to={detail(item.id)}>Открыть публикацию</Link>}
        <Link to={by(item.owner)}>Профиль автора</Link>
        {user.id===item.owner?<button onClick={()=>setPanel("edit")}>Редактировать</button>:<Link to={"/messages/"+item.owner}>Написать автору</Link>}
        {item.owner!==user.id&&<Feedback inMenu subject={"Публикация №"+item.id}/>}
        {(user.admin||user.id===item.owner)&&<button disabled={busy} className="erase" onClick={()=>act("delete")}>
          <Icon icon={faTrash}/> Удалить публикацию
        </button>}
      </div>
    </FeedLayer>}
    {panel==="edit"&&<Composer user={user} initial="post" existing={item} onClose={close} onPublish={p=>{setItem({...item,...p});close();}}/>}
    {panel==="zoom"&&<PhotoView item={item} close={close}/>}
    {panel==="comments"&&<Comments user={user} post={item} onClose={close}
      change={n=>setStats(old=>({...old,comments:Math.max(0,old.comments+n)}))}/>}
  </article>;
}

export function ProfilePosts({user}){
  const [items,setItems]=useState([]);
  useEffect(()=>{
    let active=true;
    club(user,"posts?owner="+user.id).then(r=>{if(active)setItems(r.items.slice(0,3));}).catch(()=>{});
    return ()=>{active=false;};
  },[user.id]);
  return <section className="profile-posts">
    <div><Link to={by(user.id)}><Icon icon={faGrip}/> Мои публикации</Link><span className="profile-publish"><Link to="/feed/new"><Icon icon={faPlus}/> Создать</Link><Link aria-label="Мои закладки" to="/feed/saved"><Glyph name="bookmark"/></Link></span></div>
    {items.length>0&&<div className="snapshots">{items.map(p=><Link aria-label="Посмотреть публикацию" key={p.id} to={detail(p.id)}>
      {p.image?<img src={p.image} alt=""/>:<span>{p.body}</span>}
    </Link>)}</div>}
  </section>;
}


export default function Feed(){
  const {user}=useAuth();
  const {owner,postId}=useParams();
  const mine=Number(owner)===user?.id;
  const navigate=useNavigate();
  const {pathname,search}=useLocation();
  const saved=pathname==="/feed/saved";
  const home=!saved&&!owner&&!postId;
  const [rows,setRows]=useState(null),[more,setMore]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [version,setVersion]=useState(0),[editor,setEditor]=useState(pathname==="/feed/new"?"post":"");
  const [message,setMessage]=useState("");
  const requestId=useRef(0);
  const title=postId?"Публикация":owner&&!mine?rows?.[0]?.author.nickname||"Публикации":"Лента";
  useTitle(title);
  useLayoutEffect(()=>{
    if(!user)return;
    document.body.classList.add("feed-mode");
    return ()=>document.body.classList.remove("feed-mode");
  },[user?.id]);
  async function load(before){
    const seq=++requestId.current;
    setBusy(true);setError("");
    try{
      const list=saved?"bookmarks":"posts?owner="+(owner||0);
      const data=postId?{items:[await club(user,"posts/"+postId)]}:
        await club(user,list+(before?(saved?"?":"&")+"before="+before:""));
      if(seq!==requestId.current)return;
      if(postId&&data.items[0].owner===user.id){
        club(user,"activity/post/"+postId,{}).then(()=>window.dispatchEvent(new Event("inbox-change"))).catch(()=>{});
      }
      setRows(old=>before?[...old,...data.items]:data.items);
      setMore(data.more);
      if(!before)setVersion(n=>n+1);
    }catch(e){if(seq===requestId.current)setError(failure(e));}
    finally{if(seq===requestId.current)setBusy(false);}
  }
  useEffect(()=>{if(user)load();return ()=>{requestId.current++;};},[user?.id,owner,postId,saved]);
  function remove(id){
    if(postId)navigate("/feed",{replace:true});
    else if(rows.length===1&&more)load();
    else setRows(old=>old.filter(r=>r.id!==id));
    window.dispatchEvent(new Event("inbox-change"));
  }
  function finish(data,story){
    setEditor("");
    if(pathname==="/feed/new"||(!home&&story)){navigate("/feed",{replace:true});return;}
    if(story)setVersion(n=>n+1);
    else if(busy)load();
    else setRows(old=>[data,...(old||[])]);
    setMessage(story?"История добавлена на 24 часа":"Опубликовано");
  }
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>setMessage(""),2400);
    return ()=>clearTimeout(timer);
  },[message]);
  if(!user)return <Space title="Лента" privatePage/>;
  return <main className="feed-page">
    <div className="feed-bar">
      {!home&&<Link to="/feed" aria-label="В ленту" className="icon-tap"><Glyph name="back"/></Link>}
      <h1>{title}</h1>
      <button aria-label="Обновить ленту" className="icon-tap" disabled={busy} onClick={()=>load()}><Glyph name="refresh"/></button>
      {(home||mine)&&<button aria-label="Создать публикацию" className="icon-tap create-post" onClick={()=>setEditor("post")}><Glyph name="add"/></button>}
    </div>
    {!postId&&(!owner||mine)&&<nav className="feed-tabs" aria-label="Разделы ленты" data-keep-clear>
      <Link aria-current={home?"page":undefined} to="/feed">Все</Link>
      <Link aria-current={mine?"page":undefined} to={by(user.id)}>Мои</Link>
      <Link aria-current={saved?"page":undefined} to="/feed/saved">Сохранённые</Link>
    </nav>}
    {owner&&!mine&&<Member key={owner} id={owner} user={user}/>}
    {home&&<Stories user={user} version={version} create={()=>setEditor("story")}/>}
    {editor&&<Composer user={user} initial={editor} onPublish={finish}
      onClose={()=>pathname==="/feed/new"?navigate("/feed",{replace:true}):setEditor("")}/>}
    {saved&&<p className="feed-info">Эти закладки видишь только ты.</p>}
    {error&&<p role="alert">{error}</p>}
    {message&&<div className="feed-notice" role="status">{message}</div>}
    {rows?.length===0&&<section className="feed-empty">
      <Qualm face="good" flower/>
      <h2>{saved?"Здесь будут твои закладки":"Пока тихо"}</h2>
      <p>{saved?"Нажми на закладку под понравившейся записью.":home||mine?"Поделись фотографией или маленькой радостью дня.":"У автора пока нет публикаций."}</p>
      {home||mine?<button className="action" onClick={()=>setEditor("post")}>Создать публикацию</button>:<Link to="/feed">К ленте →</Link>}
    </section>}
    {rows?.map(p=><Post key={version+":"+p.id} item={p} expanded={!!postId} showComments={!!postId&&search==="?comments=1"} user={user} remove={remove} savedOnly={saved}/>)}
    {busy&&<div className="feed-info" role="status">Загружаю…</div>}
    {more&&<button className="load-feed" disabled={busy} onClick={()=>load(saved?rows.at(-1)?.cursor:rows.at(-1)?.id)}>Ещё записи</button>}
  </main>;
}
import {StickerToggle,StickerTray,ReplyBody} from "../components/ReplySticker";
import {replyPreview,replyText} from "../lib/stickers";
import {useBack} from "../components/Navigation";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faComment,faChevronDown,faReply,faTrashCan} from "@fortawesome/free-solid-svg-icons";
import {failure} from "../components/Failure";
import {ask} from "../components/Confirm";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { club, fetchTopic, fetchTopics, publishReply, publishTopic } from "../api";
import { useAuth } from "../auth";
import useTitle from "../hooks/useTitle";
import { Feedback } from "../components/ClubUI";
import "../styles/forum.css";

function PostMeta({ post }) {
  const date = new Date(post.createdAt);
  return (
    <p className="forum-meta">
      <strong>{post.author || "Участник"}</strong>
      <time dateTime={post.createdAt} title={date.toLocaleString("ru-RU")}>
        {date.toLocaleString("ru-RU",{day:"numeric",month:"short",year:date.getFullYear()===new Date().getFullYear()?undefined:"numeric",hour:"2-digit",minute:"2-digit"})}
      </time>
    </p>
  );
}

function threadOrder(posts,folded) {
  const children = new Map();
  const ids = new Set(posts.map((post) => post.id));
  for (const post of posts) {
    const parentId = ids.has(post.parentId) && post.parentId < post.id ? post.parentId : null;
    const siblings = children.get(parentId) || [];
    siblings.push(post);
    children.set(parentId, siblings);
  }
  const stack = (children.get(null) || []).map((post) => ({ post, depth: 0 })).reverse();
  const ordered = [];
  while (stack.length) {
    const entry = stack.pop();
    const replies = children.get(entry.post.id) || [];
    ordered.push({...entry,hasReplies:!!replies.length});
    if(folded.has(entry.post.id))continue;
    for (let index = replies.length - 1; index >= 0; index--) {
      stack.push({ post: replies[index], depth: entry.depth + 1 });
    }
  }
  return ordered;
}

function jumpTo(id){
  const node=document.getElementById("reply-"+id);
  if(!node)return;
  node.focus({preventScroll:true});
  node.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}

function mergeRows(first,second){
  return Array.from(new Map([...first,...second].map(row=>[row.id,row])).values()).sort((a,b)=>a.id-b.id);
}

export default function Forum() {
  useTitle("Форум");
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [folded,setFolded]=useState(new Set());
  const [picker,showPicker]=useState(false),[sticker,setSticker]=useState(null);
  const draft=id?replyText(sticker,body):body.trim();
  const editor = useRef(null);
  useBack(()=>{if(!picker)return false;showPicker(false);return true;});
  function toggleThread(key){
    setFolded(current=>{
      const next=new Set(current);
      if(next.has(key))next.delete(key);else next.add(key);
      return next;
    });
  }
  const panel = useRef(null);
  useEffect(()=>{
    if(picker)panel.current?.scrollIntoView({block:"center"});
  },[picker]);
  function compose(post){
    setReplyTo(post);showPicker(false);
    panel.current.open=true;
    editor.current?.focus();
    panel.current.scrollIntoView({block:"center"});
  }
  async function moderate(post,topic=false){
    if(!await ask(topic?"Удалить тему вместе со всеми ответами?":"Удалить только этот ответ? Вложенные ответы останутся."))return;
    setBusy(true);setError("");setNotice("");
    try{
      await club(user,"admin/"+(topic?"topics/":"replies/")+post.id,undefined,"DELETE");
      if(topic)navigate("/forum",{replace:true});
      else{
        setData(current=>({...current,items:current.items.filter(p=>p.id!==post.id)
          .map(p=>p.parentId===post.id?{...p,parentId:post.parentId}:p)}));
        if(replyTo?.id===post.id)setReplyTo(null);
        setNotice("Ответ удалён.");
      }
    }catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }

  useEffect(() => {
    let active = true;
    (id ? fetchTopic(id) : fetchTopics())
      .then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setError(failure(err)); });
    return () => { active = false; };
  }, [id]);

  async function loadMore() {
    setBusy(true);
    setError("");
    try {
      const result = await (id ? fetchTopic(id, data.next) : fetchTopics(data.next));
      setData((current) => ({ ...result, items: id?mergeRows(current.items,result.items):[...current.items,...result.items] }));
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if(busy||!draft||draft.length>5000)return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (id) {
        const sent=await publishReply(id,draft,replyTo?.id??null);
        setBody("");setReplyTo(null);setSticker(null);showPicker(false);
        panel.current.open=false;
        if(replyTo&&folded.size){
          const next=new Set(folded);
          for(let row=replyTo;row;row=repliesById.get(row.parentId))next.delete(row.id);
          setFolded(next);
        }
        setNotice("Ответ опубликован.");
        setData(current=>({...current,items:mergeRows(current.items,[sent])}));
        requestAnimationFrame(()=>jumpTo(sent.id));
        // Keep the existing cursor when older replies are still paged.
        if(!data.next){
          const page=await fetchTopic(id,data.items.at(-1)?.id).catch(()=>null);
          if(page)setData(current=>({...page,items:mergeRows(current.items,page.items)}));
        }
      } else {
        const result = await publishTopic(title, body);
        navigate(`/forum/${result.id}`);
      }
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  const repliesById=new Map(data?.items.map(p=>[p.id,p]));
  return (
    <main className="forum">
      <div className="forum-nav"><Link to={id?"/forum":"/"}>{id?"← Все обсуждения":"← Главная"}</Link>
      </div>
      <section className="sheet forum-stream">
        <div className="stream-intro">
          <h1>{data?.topic?.title || (id?"Обсуждение":"Форум")}</h1>
          {data?.topic?<><PostMeta post={data.topic}/><p className="forum-body">{data.topic.body}</p>
            {user?.admin&&<button className="remove-post" disabled={busy} onClick={()=>moderate(data.topic,true)}>Удалить тему</button>}
          </>:!id&&<p>Задай вопрос или поделись опытом.</p>}
        </div>
        {error&&<p role="alert">{error}</p>}
        {notice&&<p role="status">{notice}</p>}
        {!data&&!error&&<p role="status">Загрузка…</p>}
        {data&&<>
          {user?<details className="forum-editor" ref={panel} data-keep-clear onToggle={e=>{if(!e.currentTarget.open){setReplyTo(null);showPicker(false);}}}>
            <summary>{id?"Написать ответ":"+ Новая тема"}</summary>
            <form className="flow step" onSubmit={submit}>
              {replyTo&&<div className="quoting">
                <button className="reply-to" type="button" onClick={()=>jumpTo(replyTo.id)}>
                  <b>Ответ для {replyTo.author||"участника"}</b> {replyPreview(replyTo.body)}
                </button>
                <button className="soft" type="button" aria-label="Отменить цитирование" onClick={()=>setReplyTo(null)}>×</button>
              </div>}
              {!id&&<label>Заголовок<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>}
              <textarea aria-label="Текст" placeholder={sticker?"Подпись к стикеру…":id?"Что думаешь об этом?":"О чём хочешь поговорить?"}
                ref={editor} required={!sticker} readOnly={busy} maxLength={5000} rows={3} value={body} onFocus={()=>showPicker(false)} onChange={e=>setBody(e.target.value)}/>
              {id&&<StickerTray open={picker} sticker={sticker} disabled={busy} onPick={s=>{setSticker(s);showPicker(false);}}/>}
              <small>Сообщения видны всем. Не указывай личные данные.</small>
              {draft.length>5000&&<small role="alert">Сократи подпись на {draft.length-5000} симв.</small>}
              <div className="forum-send">
                {id&&<StickerToggle open={picker} disabled={busy} toggle={()=>showPicker(!picker)}/>}
                <button className="action" disabled={busy||!draft||draft.length>5000||(!id&&!title.trim())}>Опубликовать</button>
              </div>
            </form>
          </details>:user===null&&<Link to="/login">Войти в профиль, чтобы написать</Link>}
          <h2>{id?"Ответы":"Обсуждения"}</h2>
          {!data.items.length&&<p>{id?"Ответов пока нет.":"Тем пока нет."}</p>}
          <div className="forum-list" data-keep-clear>
            {id?threadOrder(data.items,folded).map(({post,depth,hasReplies})=>{
              const parent=repliesById.get(post.parentId);
              return <article key={post.id} id={"reply-"+post.id} tabIndex={-1}
                className={depth?"forum-post is-reply":"forum-post"} style={{"--indent":Math.min(depth,3)*10+"px"}}>
                <PostMeta post={post}/>
                {parent&&<button type="button" className="reply-to" onClick={()=>jumpTo(parent.id)}>
                  <b><Icon icon={faReply}/> {parent.author||"Участник"}</b>
                  <span>{replyPreview(parent.body)}</span>
                </button>}
                <ReplyBody body={post.body} className="forum-body"/>
                <div className="forum-tools">
                  {user&&<button className="forum-reply" type="button" disabled={busy} onClick={()=>compose(post)}>
                    <Icon icon={faReply}/> Ответить
                  </button>}
                  {hasReplies&&<button type="button" className="fold-thread" aria-expanded={!folded.has(post.id)}
                    onClick={()=>toggleThread(post.id)}><Icon icon={faChevronDown}/> {folded.has(post.id)?"Показать ветку":"Свернуть"}</button>}
                  {user?.admin&&<button type="button" aria-label="Удалить ответ" title="Удалить ответ" className="remove-post"
                    disabled={busy} onClick={()=>moderate(post)}><Icon icon={faTrashCan}/></button>}
                </div>
              </article>;
            }):data.items.map(post=>(
              <Link className="topic-line" to={"/forum/"+post.id} key={post.id}>
                <div><h3>{post.title}</h3><PostMeta post={post}/></div>
                <span aria-label={"Ответов "+post.replyCount}><Icon icon={faComment}/> {post.replyCount}</span>
              </Link>
            ))}
          </div>
          {data.next&&<button className="soft" disabled={busy} onClick={loadMore}>Показать ещё</button>}
          {id&&<Feedback subject={"Тема №"+id}/>}
        </>}
      </section>
    </main>
  );
}

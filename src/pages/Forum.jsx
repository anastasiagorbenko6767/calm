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
      {post.author || "Участник"} · <time dateTime={post.createdAt}>{date.toLocaleString("ru-RU")}</time>
    </p>
  );
}

function threadOrder(posts) {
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
    ordered.push(entry);
    const replies = children.get(entry.post.id) || [];
    for (let index = replies.length - 1; index >= 0; index--) {
      stack.push({ post: replies[index], depth: entry.depth + 1 });
    }
  }
  return ordered;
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
  const editor = useRef(null);
  const panel = useRef(null);
  function compose(post){
    setReplyTo(post);
    panel.current.open=true;
    editor.current?.focus();
    panel.current.scrollIntoView({block:"center"});
  }
  async function moderate(post,topic=false){
    if(!confirm(topic?"Удалить тему вместе со всеми ответами?":"Удалить только этот ответ? Вложенные ответы останутся."))return;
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
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }

  useEffect(() => {
    let active = true;
    (id ? fetchTopic(id) : fetchTopics())
      .then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id]);

  async function loadMore() {
    setBusy(true);
    setError("");
    try {
      const result = await (id ? fetchTopic(id, data.next) : fetchTopics(data.next));
      setData((current) => ({ ...result, items: [...current.items, ...result.items] }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (id) {
        await publishReply(id, body, replyTo?.id ?? null);
        setBody("");
        setReplyTo(null);
        panel.current.open=false;
        setNotice("Ответ опубликован.");
        const last = data.items.at(-1)?.id;
        const result = await fetchTopic(id, last);
        setData((current) => ({ ...result, items: [...current.items, ...result.items] }));
      } else {
        const result = await publishTopic(title, body);
        navigate(`/forum/${result.id}`);
      }
    } catch (err) {
      setError(err.message);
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
          {user?<details className="forum-editor" ref={panel} onToggle={e=>{if(!e.currentTarget.open)setReplyTo(null);}}>
            <summary>{id?"Написать ответ":"+ Новая тема"}</summary>
            <form className="flow step" onSubmit={submit}>
              {replyTo&&<div className="quoting">
                <a href={"#reply-"+replyTo.id}>Ответ для {replyTo.author||"участника"} · {replyTo.body.slice(0,90)}</a>
                <button className="soft" type="button" aria-label="Отменить цитирование" onClick={()=>setReplyTo(null)}>×</button>
              </div>}
              {!id&&<label>Заголовок<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>}
              <textarea aria-label="Текст" placeholder={id?"Что думаешь об этом?":"О чём хочешь поговорить?"} ref={editor} required maxLength={5000} rows={4} value={body} onChange={e=>setBody(e.target.value)}/>
              <small>Сообщения видны всем. Не указывай личные данные.</small>
              <button className="action" disabled={busy||!body.trim()||(!id&&!title.trim())}>Опубликовать</button>
            </form>
          </details>:user===null&&<Link to="/login">Войти в профиль, чтобы написать</Link>}
          <h2>{id?"Ответы":"Обсуждения"}</h2>
          {!data.items.length&&<p>{id?"Ответов пока нет.":"Тем пока нет."}</p>}
          {id?threadOrder(data.items).map(({post,depth})=>(
            <article key={post.id} id={"reply-"+post.id} className={depth?"forum-post is-reply":"forum-post"} style={{"--indent":Math.min(depth,4)*10+"px"}}>
              <PostMeta post={post}/>
              {post.parentId&&<a className="reply-to" href={"#reply-"+post.parentId}>↳ {repliesById.get(post.parentId)?.author||"Исходное сообщение"}</a>}
              <p className="forum-body">{post.body}</p>
              {user&&<button className="forum-reply" type="button" disabled={busy} onClick={()=>compose(post)}>Ответить</button>}
              {user?.admin&&<button className="remove-post" disabled={busy} onClick={()=>moderate(post)}>Удалить ответ</button>}
            </article>
          )):data.items.map(post=>(
            <Link className="topic-line" to={"/forum/"+post.id} key={post.id}>
              <div><h3>{post.title}</h3><PostMeta post={post}/></div>
              <span aria-label={"Ответов "+post.replyCount}>{post.replyCount} ›</span>
            </Link>
          ))}
          {data.next&&<button className="soft" disabled={busy} onClick={loadMore}>Показать ещё</button>}
          {id&&<Feedback subject={"Тема №"+id}/>}
        </>}
      </section>
    </main>
  );
}

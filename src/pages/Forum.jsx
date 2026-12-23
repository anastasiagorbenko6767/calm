import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { fetchTopic, fetchTopics, publishReply, publishTopic } from "../api";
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

  return (
    <main className="forum">
      {!id && <div className="actions"><Link to="/people">Знакомства</Link><Link to="/fun">Тесты участников</Link>
        {user?.admin && <Link to="/admin">Управление форумом</Link>}</div>}
      {id && <Link className="forum-back" to="/forum">← Все обсуждения</Link>}
      <div className="forum-panel">
        <h1>{data?.topic?.title || (id ? "Обсуждение" : "Форум")}</h1>
        {data?.topic ? (
          <>
            <PostMeta post={data.topic} />
            <p className="forum-body">{data.topic.body}</p>
          </>
        ) : !id && <p>Задайте вопрос или поделитесь опытом.</p>}
      </div>
      {error && <p className="forum-panel" role="alert">{error}</p>}
      {!data && !error && <p className="forum-panel" role="status">Загрузка…</p>}
      {data && (
        <>
          <section className="forum-panel">
            <h2>{id ? "Ответы" : "Темы"}</h2>
            {!data.items.length && <p>{id ? "Ответов пока нет." : "Тем пока нет."}</p>}
            {id ? threadOrder(data.items).map(({ post, depth }) => (
              <article
                className={depth ? "forum-post is-reply" : "forum-post"}
                key={post.id}
                id={`reply-${post.id}`}
                style={{ "--reply-indent": `min(${Math.min(depth, 4) * 0.9}rem, 12%)` }}
              >
                <PostMeta post={post} />
                {post.parentId && <a className="forum-meta" href={`#reply-${post.parentId}`}>К комментарию №{post.parentId}</a>}
                <p className="forum-body">{post.body}</p>
                {user && (
                  <button className="forum-reply" type="button" disabled={busy} onClick={() => {
                    setReplyTo(post);
                    editor.current?.focus();
                  }}>Ответить</button>
                )}
              </article>
            )) : data.items.map((post) => (
              <article className="forum-post" key={post.id}>
                <h3><Link to={`/forum/${post.id}`}>{post.title}</Link></h3>
                <PostMeta post={post} />
                <p className="forum-meta">Ответов: {post.replyCount}</p>
              </article>
            ))}
            {data.next && <button type="button" disabled={busy} onClick={loadMore}>Показать ещё</button>}
          </section>
          {user ? (
            <form className="forum-panel forum-form" onSubmit={submit}>
              <h2>{id ? "Написать ответ" : "Новая тема"}</h2>
              {replyTo && (
                <div>
                  <p>Ответ на <a href={`#reply-${replyTo.id}`}>комментарий №{replyTo.id}</a> ({replyTo.author || "Участник"})</p>
                  <button type="button" disabled={busy} onClick={() => setReplyTo(null)}>Отменить ответ на комментарий</button>
                </div>
              )}
              <p>Публикации видны всем. Не указывайте личные данные в сообщениях.</p>
              {!id && <label>Заголовок<input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
              <label>
                {id ? "Ваш ответ" : "Текст вопроса"}
                <textarea ref={editor} required maxLength={5000} rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
              </label>
              <button disabled={busy || !body.trim() || (!id && !title.trim())}>Опубликовать</button>
              {notice && <p role="status">{notice}</p>}
            </form>
          ) : user === null && (
            <p className="forum-panel"><Link to="/login">Войдите в профиль</Link>, чтобы участвовать в обсуждении.</p>
          )}
        </>
      )}
      <Feedback subject={id ? "Тема №"+id : ""}/>
    </main>
  );
}

import {failure} from "../components/Failure";
import {ask} from "../components/Confirm";
import { useEffect, useMemo, useRef, useState } from "react";
import Qualm from "../components/Qualm";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import usePageStyles from "../hooks/usePageStyles";
import useTitle from "../hooks/useTitle";
import testsCss from "../styles/tests.css?inline";
import quizCss from "../styles/quiz.css?inline";
import chatCss from "../styles/chat.css?inline";
import { chatAsk, chatStatus, fetchChats, makeId, removeChat } from "../api";

const css = testsCss + "\n" + quizCss + "\n" + chatCss;

const GREETING =
  "Привет, я Квалм, спокойный помощник Calm. Расскажи, что у тебя на душе, или задай вопрос. Я не заменю специалиста, но постараюсь помочь.";

function makeNewChat() {
  return {
    id: makeId(),
    title: "Новый разговор",
    createdAt: Date.now(),
    messages: [],
  };
}

export default function Chat() {
  usePageStyles(css);
  useTitle("Квалм");
  const { user } = useAuth();
  if (user) return <AccountChat key={user.id} accountId={user.id} />;
  return (
    <main className="main">
      <div className="contaniner">
        <div className="text_t"><h4>Квалм</h4></div>
        <div className="text">
          {user === undefined ? <p>Загружаем профиль…</p> : <p><Link to="/login">Войдите в профиль</Link>, чтобы открыть личную переписку.</p>}
        </div>
      </div>
    </main>
  );
}

function AccountChat({ accountId }) {
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingText, setPendingText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState(null);
  const [showList, setShowList] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchChats(accountId).then((list) => {
      if (!active) return;
      const next = list.length ? list : [makeNewChat()];
      setChats(next);
      setActiveId(next[0].id);
      setLoading(false);
    }).catch((err) => {
      if (active) setError(failure(err));
    });
    return () => { active = false; };
  }, [accountId]);

  useEffect(() => {
    chatStatus()
      .then((s) => setMode(s?.online ? "llm" : "offline"))
      .catch(() => setMode(null));
  }, []);

  const active = useMemo(() => chats.find((c) => c.id === activeId) || null, [chats, activeId]);
  const messages = active ? [{ role: "ai", text: GREETING }, ...active.messages] : [];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, activeId]);

  function openNewChat() {
    const fresh = makeNewChat();
    setChats((list) => [fresh, ...list]);
    setActiveId(fresh.id);
    setShowList(false);
  }

  function pickChat(id) {
    setActiveId(id);
    setShowList(false);
  }

  async function deleteChat(id) {
    if(!await ask("Удалить переписку с Квалмом?"))return;
    setDeleting(true);
    setError("");
    try {
      await removeChat(accountId, id);
      const remaining = chats.filter((chat) => chat.id !== id);
      const next = remaining.length ? remaining : [makeNewChat()];
      setChats(next);
      if (id === activeId) setActiveId(next[0].id);
    } catch (err) {
      setError(failure(err));
    } finally {
      setDeleting(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending || !active) return;

    setError("");
    setPendingText(text);
    setInput("");
    setSending(true);

    try {
      const res = await chatAsk(accountId, active.id, text);
      if (res?.mode) setMode(res.mode);
      setChats((list) =>
        list.map((c) =>
          c.id === active.id ? res.chat : c
        )
      );
    } catch (err) {
      setError(failure(err));
      setInput(text);
    } finally {
      setPendingText("");
      setSending(false);
    }
  }

  const badge = mode === "llm" ? "нейросеть" : mode === "offline" ? "офлайн-режим" : "подключаюсь";

  return (
    <>
      <main className="main">
        <div className="contaniner">
          <div className="text_t">
            <h4>
              Квалм
              <span className="chat_badge">{badge}</span>
            </h4>
          </div>

          <div className="chat_wrap">
            <div className="chat_toolbar">
              <button type="button" className="chat_tool_btn" onClick={() => setShowList((v) => !v)}>
                {showList ? "Закрыть историю" : `История (${chats.length})`}
              </button>
              <button type="button" className="chat_tool_btn chat_tool_btn_primary" disabled={loading || sending || deleting} onClick={openNewChat}>
                + Новый чат
              </button>
            </div>

            {showList && (
              <div className="chat_list" role="listbox">
                {chats.map((c) => (
                  <div
                    key={c.id}
                    className={"chat_list_item" + (c.id === activeId ? " is-active" : "")}
                  >
                    <button
                      type="button"
                      className="chat_list_pick"
                      onClick={() => pickChat(c.id)}
                      disabled={sending || deleting}
                      title={c.title}
                    >
                      <span className="chat_list_title">{c.title}</span>
                      <span className="chat_list_meta">
                        {new Date(c.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}
                        {" "}{c.messages.filter((m) => m.role === "user").length} соо.
                      </span>
                    </button>
                    <button
                      type="button"
                      className="chat_list_del"
                      onClick={() => deleteChat(c.id)}
                      disabled={sending || deleting}
                      aria-label="Удалить чат"
                      title="Удалить"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="chat_hint">
              Квалм помогает тебе разобраться в мыслях. Он не заменяет специалиста. Если тебе сейчас очень плохо и
              ты думаешь о том, чтобы причинить себе вред, позвони на бесплатную линию:
              8-800-2000-122 (для детей и подростков) или 051 (для взрослых, Москва).
            </div>

            <div className="chat_messages" ref={scrollRef} aria-live="polite">
              {error && <div role="alert" className="chat_bubble chat_bubble_ai">{error}</div>}
              {loading && !error && <div className="chat_bubble chat_bubble_ai">Загружаем историю…</div>}
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="chat_bubble chat_bubble_user">{m.text}</div>
                ) : (
                  <div key={i} className="chat_row chat_row_ai">
                    <Qualm className="chat_avatar" still={sending || i < messages.length - 1} />
                    <div className="chat_bubble chat_bubble_ai"><span className="sr-only">Квалм </span>{m.text.replace(/[\u2022\u00b7]/g,"").replace(/\s*\u2014\s*/g,", ")}</div>
                  </div>
                )
              )}
              {pendingText && <div className="chat_bubble chat_bubble_user">{pendingText}</div>}
              {sending && (
                <div className="chat_row chat_row_ai">
                  <Qualm className="chat_avatar qualm-thinking" face="okay" />
                  <div className="chat_bubble chat_bubble_ai">
                    <span className="chat_typing" aria-label="печатает">
                      <span /> <span /> <span />
                    </span>
                  </div>
                </div>
              )}
            </div>

            <form className="chat_form" onSubmit={onSubmit}>
              <input
                className="chat_input"
                placeholder="Напишите Квалму..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading || sending || deleting}
                aria-label="Сообщение"
                maxLength={2000}
              />
              <button className="chat_send" type="submit" disabled={loading || sending || deleting || !input.trim()}>
                →
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="footer">
        <div className="contaniner">
          <div className="taxt_footer">
            <p>Переписка сохраняется в вашем аккаунте.</p>
          </div>
        </div>
      </footer>
    </>
  );
}

import {failure} from "../components/Failure";
import {displayPhrase} from "../data/dailyPhrases";
import {ask} from "../components/Confirm";
import Notebook from "../components/Notebook";
import {useBack} from "../components/Navigation";
import {useLocation} from "react-router-dom";
import {books} from "../api";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { journalStatus, journalUnlock, journalResetPin, journalLock, journalEntries, journalPhrases, journalSave, journalDelete } from "../api";
import { useAuth } from "../auth";
import useTitle from "../hooks/useTitle";
import { moods } from "../data/moods";
import MoodFace from "../components/MoodFace";
import NoteEditor, { Preview } from "../components/NoteEditor";
import useLocalDay, { localDay as dayKey } from "../hooks/useLocalDay";
import "../styles/journal.css";

const monthTitle = (month) => new Date(month + "-01T12:00:00").toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
const moodById = Object.fromEntries(moods.map((mood) => [mood.id, mood]));
const dateLabel = (day) => new Date(day + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

export default function Journal() {
  const { user } = useAuth();
  useTitle("Личный дневник");
  return (
    <main className="journal">
      {user ? <PrivateJournal key={user.id} user={user} /> : (
        <section className="journal-card journal-gate">
          <MoodFace mood={moodById.calm} className="journal-gate-face" />
          <h1>Личный дневник</h1>
          {user === undefined ? <p>Загружаем профиль…</p> : <><p>Войди в профиль, чтобы вести свой личный дневник.</p><Link className="journal-primary" to="/login">Войти в профиль</Link></>}
        </section>
      )}
    </main>
  );
}

function PrivateJournal({ user }) {
  const [configured, setConfigured] = useState(null);
  const [access, setAccess] = useState(null);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accessRef = useRef(null);
  const flush=useRef(null);
  function closeSession(token){
    const pending=flush.current?.();
    Promise.resolve(pending).catch(()=>{}).then(()=>journalLock(token)).catch(()=>{});
  }
  const formVersion = useRef(0);

  function lock(message = "") {
    formVersion.current++;
    const current = accessRef.current;
    accessRef.current = null;
    setAccess(null);
    setPin("");
    setConfirmPin("");
    setPassword("");
    setResetting(false);
    setBusy(false);
    setError(message);
    if (current) closeSession(current.token);
  }

  useEffect(() => {
    let active = true;
    journalStatus().then((result) => { if (active) setConfigured(result.configured); })
      .catch((err) => { if (active) setError(failure(err)); });
    let away=0,timer;
    const onVisibility=()=>{
      if(document.hidden){
        away=Date.now();
        if(localStorage.getItem("calm:grace")==="yes"||window.calmPicking>away)timer=setTimeout(()=>lock(),60000);
        else lock();
      }else{
        clearTimeout(timer);
        if(away&&Date.now()-away>=60000)lock();
        away=0;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;clearTimeout(timer);
      formVersion.current++;
      document.removeEventListener("visibilitychange", onVisibility);
      if (accessRef.current) closeSession(accessRef.current.token);
      accessRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!access) return;
    let timer,last=0;
    function renew(){
      const now=Date.now();
      if(now-last<45000||document.hidden)return;
      last=now;
      const token=access.token;
      books(token,"renew").then(r=>{
        if(accessRef.current?.token!==token)return;
        clearTimeout(timer);
        timer=setTimeout(()=>lock("Дневник заблокирован после перерыва."),r.ttl-1500);
      }).catch(e=>{if(accessRef.current?.token===token&&e.status===403)lock();});
    }
    timer=setTimeout(()=>lock("Дневник заблокирован после перерыва."),Math.max(0,access.expiresAt-Date.now()));
    for(const ev of ["pointerdown","input","keydown","scroll"])window.addEventListener(ev,renew,true);
    return ()=>{clearTimeout(timer);for(const ev of ["pointerdown","input","keydown","scroll"])window.removeEventListener(ev,renew,true);};
  }, [access]);

  async function unlock(event) {
    event.preventDefault();
    if (busy) return;
    if ((!configured || resetting) && pin !== confirmPin) return setError("PIN-коды не совпадают.");
    setBusy(true);
    setError("");
    const version = ++formVersion.current;
    try {
      const result = resetting ? await journalResetPin(pin, password) : await journalUnlock(pin, !configured);
      if (version !== formVersion.current) {
        journalLock(result.token).catch(() => {});
        return;
      }
      accessRef.current = result;
      setAccess(result);
      setConfigured(true);
      setPin("");
      setConfirmPin("");
      setPassword("");
      setResetting(false);
    } catch (err) {
      if (version === formVersion.current) setError(failure(err));
    } finally {
      if (version === formVersion.current) setBusy(false);
    }
  }

  if (access) return <Diary flush={flush} user={user} token={access.token} onLock={lock} />;

  return (
    <section className="journal-card journal-gate">
      <MoodFace mood={moodById.calm} className="journal-gate-face" />
      <h1>Твой личный дневник</h1>
      <p>{resetting ? "Подтверди пароль аккаунта и создай новый PIN." : configured === false ? "Придумай PIN из четырёх цифр, чтобы закрыть свои записи." : "Введи PIN-код, чтобы открыть записи."}</p>
      {configured !== null && <form className="journal-pin-form" onSubmit={unlock}>
        {resetting && <label>Пароль аккаунта
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>}
        <label>{configured && !resetting ? "PIN-код" : "Новый PIN"}
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} required placeholder="4 цифры" />
        </label>
        {(!configured || resetting) && <label>Повтори PIN
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))} required placeholder="4 цифры" />
        </label>}
        <button className="journal-primary" disabled={busy || pin.length !== 4 || ((!configured || resetting) && confirmPin.length !== 4) || (resetting && !password)}>{busy ? "Подожди…" : resetting ? "Изменить PIN" : configured ? "Открыть дневник" : "Создать дневник"}</button>
      </form>}
      {configured && <button className="journal-secondary" type="button" disabled={busy} onClick={() => { setResetting(!resetting); setPin(""); setConfirmPin(""); setPassword(""); setError(""); }}>{resetting ? "Назад" : "Забыли PIN?"}</button>}
      {configured === null && !error && <p>Загрузка…</p>}
      {error && <p role="alert" className="journal-error">{error}</p>}
      <small>Дневник закрывается через 10 минут бездействия. Быстрый возврат после сворачивания можно включить в профиле.</small>
    </section>
  );
}

function MoodChoices({ value, onChoose, disabled }) {
  return <div className="journal-moods">
    {moods.map((mood, index) => (
      <button key={mood.id} type="button" className={"journal-mood" + (value === mood.id ? " selected" : "")}
        style={{ "--mood-tint": mood.tint, "--mood-color": mood.color, "--delay": index * 65 + "ms" }}
        aria-pressed={value === mood.id} onClick={() => onChoose(mood.id)} disabled={disabled}>
        <MoodFace mood={mood} /><span className="journal-mood-label">{mood.label}</span>
      </button>
    ))}
  </div>;
}

function Calendar({ month, entries, phrases, selectedDay, today, onMonth, onDay, busy }) {
  const first = new Date(month + "-01T12:00:00");
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const byDay = Object.fromEntries(entries.map((entry) => [entry.day, entry]));
  const phraseDays = new Set(phrases.map((entry) => entry.day));
  function move(amount) {
    const next = new Date(first.getFullYear(), first.getMonth() + amount, 1, 12);
    onMonth(dayKey(next).slice(0, 7));
  }
  return <section className="journal-card journal-calendar">
    <div className="journal-month">
      <button type="button" aria-label="Предыдущий месяц" disabled={busy} onClick={() => move(-1)}>‹</button>
      <h2>{monthTitle(month)}</h2>
      <button type="button" aria-label="Следующий месяц" disabled={busy || month >= today.slice(0, 7)} onClick={() => move(1)}>›</button>
    </div>
    <div className="journal-grid" key={month}>
      {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((name) => <span className="journal-weekday" key={name}>{name}</span>)}
      {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
      {Array.from({ length: days }, (_, i) => {
        const day = month + "-" + String(i + 1).padStart(2, "0");
        const entry = byDay[day];
        const mood = moodById[entry?.mood];
        return <button type="button" key={day} disabled={busy || day > today}
          aria-label={dateLabel(day) + (mood ? ", " + mood.label : ", нет записи") + (phraseDays.has(day) ? ", фраза дня" : "")} aria-pressed={selectedDay === day}
          className={"journal-day" + (selectedDay === day ? " selected" : "") + (day === today ? " today" : "")}
          style={{ "--day-tint": mood?.tint || "transparent" }} onClick={() => onDay(day)}>
          <span>{i + 1}</span>{mood ? <MoodFace mood={mood} className="journal-day-face" /> : <span className="journal-day-emoji" aria-hidden="true"></span>}
          {entry?.note && <span className="journal-note-dot" aria-hidden="true" />}
          {phraseDays.has(day) && <span className="journal-phrase-dot" aria-hidden="true">✦</span>}
        </button>;
      })}
    </div>
  </section>;
}

function MoodStats({ entries, month }) {
  const total = entries.length;
  const noteCount = entries.filter((entry) => entry.note.trim()).length;
  const sortedDays = entries.map((entry) => entry.day).sort();
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const day of sortedDays) {
    const time = Date.parse(day + "T00:00:00Z");
    run = previous !== null && time - previous === 86400000 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = time;
  }
  const counts = moods.map((mood) => ({ ...mood, count: entries.filter((entry) => entry.mood === mood.id).length }));
  const max = Math.max(0, ...counts.map((mood) => mood.count));
  const common = counts.filter((mood) => mood.count === max && max > 0);
  return <section className="journal-card journal-stats">
    <h2>Настроение за месяц</h2>
    <p>{monthTitle(month)} {total} отмеченных дней</p>
    <div className="journal-numbers">
      <div><b>{total}</b><span>Дней с отметкой</span></div>
      <div><b>{noteCount}</b><span>Дней с заметкой</span></div>
      <div><b>{longest}</b><span>Дней подряд</span></div>
    </div>
    <div className="journal-bars">
      {counts.map((mood) => <div key={mood.id} className="journal-stat-row">
        <span className="journal-stat-label"><MoodFace mood={mood} /> {mood.label}</span>
        <div className="journal-track" role="meter" aria-label={mood.label} aria-valuemin={0} aria-valuemax={Math.max(total, 1)} aria-valuenow={mood.count}>
          <div className="journal-bar" style={{ "--bar-width": (total ? mood.count / total * 100 : 0) + "%", "--bar-color": mood.color }} />
        </div>
        <b>{mood.count}</b>
      </div>)}
    </div>
    <div className="journal-insight">
      {common.length ? <p>Чаще всего в этом месяце ты отмечал(а) {common.map((mood) => mood.label.toLowerCase()).join(", ")}. Записи помогают замечать, что происходило в разные дни.</p> : <p>Здесь появится распределение эмоций, когда ты отметишь первый день.</p>}
      <small>График учитывает только отмеченные дни и не оценивает психическое здоровье.</small>
    </div>
  </section>;
}

function Diary({user,token,onLock,flush}){
  const {search}=useLocation();
  const [book,set]=useState(search==="?book=1");
  const guard=useRef(null);
  useEffect(()=>{if(search==="?book=1")set(true);},[search]);
  async function switchTo(value){
    if(!guard.current||await guard.current())set(value);
  }
  return <>
    <div className="journal-heading">
      <div><h1>Личный дневник</h1></div>
      <button className="journal-lock" onClick={async()=>{if(!guard.current||await guard.current())onLock();}}>🔒 Закрыть</button>
    </div>
    <div className="segments book-tabs">
      <button aria-pressed={!book} onClick={()=>switchTo(false)}>Трекер настроения</button>
      <button aria-pressed={book} onClick={()=>switchTo(true)}>Записи</button>
    </div>
    {book?<Notebook flush={flush} token={token} guard={guard}/>:<JournalContent user={user} token={token} onLock={onLock} guard={guard}/>}
  </>;
}

function JournalContent({ user, token, onLock, guard }) {
  const today = useLocalDay();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [entries, setEntries] = useState([]);
  const [phrases, setPhrases] = useState([]);
  const [selectedDay, setSelectedDay] = useState(today);
  const [mood, setMood] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing,setEditing]=useState(false);
  const [welcome, setWelcome] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("calendar");
  const loadedMonth = useRef(null);

  function handleError(err) {
    if (err.status === 403 || err.status === 401) onLock(failure(err));
    else {setError(failure(err));window.scrollTo(0,0);}
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    setEntries([]);
    setError("");
    setPhrases([]);
    Promise.all([journalEntries(token, month), journalPhrases(token, month)]).then(([rows, quotes]) => {
      if (!active) return;
      const day = month === today.slice(0, 7) ? today : month + "-01";
      const existing = rows.find((entry) => entry.day === day);
      setEntries(rows);
      setPhrases(quotes);
      setEditing(false);
      setNotice("");
      setSelectedDay(day);
      setMood(existing?.mood || "");
      setNote(existing?.note || "");
      if (loadedMonth.current === null) setWelcome(!existing);
      loadedMonth.current = month;
      setLoading(false);
    }).catch((err) => { if (active) handleError(err); });
    return () => { active = false; };
  }, [month, token, today]);

  function selectDay(day) {
    setEditing(false);
    const existing = entries.find((entry) => entry.day === day);
    setSelectedDay(day);
    setMood(existing?.mood || "");
    setNote(existing?.note || "");
    setNotice("");
  }

  async function saveEntry(nextMood = mood, first = false) {
    if (!nextMood || busy || loading) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const entry = await journalSave(token, selectedDay, nextMood, note, existing??null);
      setEntries((rows) => [...rows.filter((row) => row.day !== entry.day), entry]);
      setNote(entry.note);
      setMood(entry.mood);
      setEditing(false);
      setNotice("Запись сохранена");
      if (first) setWelcome(false);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry() {
    if (!await ask("Удалить запись за этот день?")) return;
    setBusy(true);
    try {
      await journalDelete(token, selectedDay, existing);
      setEntries((rows) => rows.filter((entry) => entry.day !== selectedDay));
      setMood("");
      setNote("");
      setEditing(false);
      setNotice("Запись удалена");
    } catch (err) { handleError(err); }
    finally { setBusy(false); }
  }

  const existing = entries.find((entry) => entry.day === selectedDay);
  const selectedPhrase = phrases.find((entry) => entry.day === selectedDay);
  const dirty = mood !== (existing?.mood || "") || note !== (existing?.note || "");
  const canNavigate = async () => !dirty || await ask("Закрыть запись без сохранения изменений?","Не сохранять");
  useEffect(()=>{guard.current=window.calmSaveNote=canNavigate;return ()=>{guard.current=null;if(window.calmSaveNote===canNavigate)delete window.calmSaveNote;};});
  useBack(()=>{
    if(editing||dirty){canNavigate().then(ok=>{if(ok)selectDay(selectedDay);});return true;}
    if(tab!=="calendar"){setTab("calendar");return true;}
    return false;
  });
  return (
    <>
      {error && <p className="journal-card journal-error" role="alert">{error}</p>}
      {loading ? <section className="journal-card"><p>{error ? "Не удалось загрузить дневник." : "Загружаем дневник…"}</p>{error && <button className="journal-primary" onClick={() => onLock()}>Ввести PIN снова</button>}</section> : welcome ? (
        <section className="journal-card journal-welcome journal-conversation" key="welcome">
          <div className="journal-chat-header">
            <MoodFace mood={moodById.calm} className="journal-chat-avatar" />
            <div><h2>Квалм</h2><small>Личный дневник</small></div>
          </div>
          <div className="journal-chat-body">
            <span className="journal-chat-date">{dateLabel(today)}</span>
            <div className="journal-chat-bubble">Привет, {user.name || "друг"}! Как прошёл твой день?</div>
            <div className="journal-chat-bubble">Выбери вариант, который лучше всего отражает твоё настроение.</div>
          </div>
          <div className="journal-chat-choices">
          <MoodChoices value={mood} disabled={busy} onChoose={(value) => saveEntry(value, true)} />
          <button type="button" className="journal-secondary" disabled={busy} onClick={() => setWelcome(false)}>Посмотреть календарь</button>
          </div>
        </section>
      ) : (
        <div className="journal-dashboard" key="dashboard">
          <div className="journal-tabs" aria-label="Раздел дневника">
            <button type="button" aria-pressed={tab === "calendar"} onClick={() => setTab("calendar")}>Календарь</button>
            <button type="button" aria-pressed={tab === "stats"} onClick={() => setTab("stats")}>Статистика</button>
          </div>
          {tab === "calendar" ? <>
            <Calendar month={month} entries={entries} phrases={phrases} selectedDay={selectedDay} today={today} busy={busy}
              onMonth={async (value) => { if (await canNavigate()) setMonth(value); }}
              onDay={async (day) => { if (day !== selectedDay && await canNavigate()) selectDay(day); }} />
            <section className="journal-card journal-editor" key={selectedDay}>
              <div className="journal-editor-heading"><MoodFace key={mood} mood={moodById[mood] || moodById.calm} /><div><h2>{selectedDay === today ? "Сегодня" : dateLabel(selectedDay)}</h2><small>{moodById[mood]?.label || "Дневник"}</small></div></div>
              {selectedPhrase && <blockquote className="journal-daily-quote"><small>✦ Фраза Квалма</small><p>«{displayPhrase(selectedPhrase.phrase)}»</p></blockquote>}
              {!editing ? <div className="flow step">
                {existing ? <>
                  {existing.note ? <Preview note={existing.note}/> : <p>Настроение сохранено. Можно добавить заметку.</p>}
                  <button className="journal-primary" onClick={()=>{setNotice("");setEditing(true);}}>Изменить</button>
                </> : <>
                  <p>Начать запись за этот день?</p>
                  <button className="journal-primary" onClick={()=>{setNotice("");setEditing(true);}}>Начать запись</button>
                </>}
              </div> : <>
              <MoodChoices value={mood} onChoose={setMood} disabled={busy} />
              <NoteEditor key={existing ? "saved" : "draft"} note={note} disabled={busy} onChange={value=>{setNote(value);setNotice("");}}/>
              <div className="journal-actions">
                <button className="journal-primary" disabled={busy || !mood} onClick={() => saveEntry()}>Сохранить</button>
                <button className="journal-secondary" disabled={busy} onClick={async()=>{if(await canNavigate())selectDay(selectedDay);}}>Отмена</button>
                {existing && <button className="journal-secondary" disabled={busy} onClick={removeEntry}>Удалить запись</button>}
              </div>
              </>}
              {notice && <p role="status" className="journal-notice">{notice}</p>}
            </section>
          </> : <MoodStats entries={entries} month={month} />}
          {tab === "calendar" && <button className="journal-secondary journal-stats-link" type="button" onClick={() => setTab("stats")}>Посмотреть статистику месяца →</button>}
        </div>
      )}
    </>
  );
}
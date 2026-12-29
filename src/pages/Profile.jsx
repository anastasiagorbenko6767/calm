import {failure} from "../components/Failure";
import {ask} from "../components/Confirm";
import {useBack} from "../components/Navigation";
import {FunHistory} from "../components/TestTools";
import { useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {PresencePreference} from "./Messages";
import Alerts from "../components/Alerts";
import { ProfilePosts } from "./Feed";
import TelegramSettings from "../components/TelegramSettings";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChartSimple,faUserGear,faLock,faShieldHalved,faFire,faQuoteLeft } from "@fortawesome/free-solid-svg-icons";
import { PinSettings } from "../components/AppGate";
import ProfileLabel from "../components/ProfileLabel";
import Garden from "../components/Garden";
import Appearance from "../components/Appearance";
import ProfileCard from "../components/ProfileCard";
import Shell from "../components/Shell";
import History from "../components/History";
import { useAuth } from "../auth";
import { changePassword, deleteAccount, resendVerification, updateProfile, dailyStats } from "../api";
import useLocalDay from "../hooks/useLocalDay";

const plural = new Intl.PluralRules("ru");
const dayCount=n=>({one:"день",few:"дня",many:"дней"}[plural.select(n)]||"дней");
const phraseCount=n=>({one:"фраза",few:"фразы",many:"фраз"}[plural.select(n)]||"фраз");

const formatDate = (iso) => new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

export default function Profile() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const location=useLocation();
  const [section,setSection]=useState(location.search==="?section=scores"?"scores":"social");
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    if(params.has("garden"))setSection("social");
    else if(params.get("section")==="scores")setSection("scores");
  },[location.key]);
  useBack(()=>{if(section==="social")return false;setSection("social");return true;});

  const [name, setName] = useState(user?.name || "");
  const [nameMsg, setNameMsg] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState({ text: "", error: false });

  const [delPassword, setDelPassword] = useState("");
  const [delError, setDelError] = useState("");
  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState(false);
  const day = useLocalDay();
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    setActivity(null);
    setActivityError(false);
    const load = () => dailyStats().then((result) => {
      if (active) { setActivity(result); setActivityError(false); }
    }).catch(() => { if (active) setActivityError(true); });
    load();
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [user?.id, day]);

  if (user === undefined) {
    return (
      <Shell title="профиль">
        <p>Загружаю…</p>
      </Shell>
    );
  }

  // Гость: приглашение войти
  if (user === null) {
    return (
      <Shell title="профиль">
        <div className="quiz">
          <p className="quiz_text">
            Войдите или создайте профиль, чтобы результаты тестов были привязаны к вашей почте и доступны с любого устройства.
          </p>
          <div className="quiz_actions">
            <Link className="quiz_btn" to="/login">
              Войти или создать профиль
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  async function saveName(e) {
    e.preventDefault();
    try {
      const res = await updateProfile(name);
      setUser(res.user);
      setNameMsg("Сохранено");
    } catch (err) {
      setNameMsg(failure(err));
    }
  }

  async function resend() {
    try {
      await resendVerification();
      setVerifyMsg("Письмо отправлено. Проверьте почту.");
    } catch (err) {
      setVerifyMsg(failure(err));
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setPwMsg({ text: "Пароль изменён. На других устройствах потребуется войти заново.", error: false });
    } catch (err) {
      setPwMsg({ text: failure(err), error: true });
    }
  }

  async function removeAccount(e) {
    e.preventDefault();
    if (!await ask("Удалить аккаунт, дневник, публикации, комментарии, результаты, созданные тесты, карточку знакомств и переписки навсегда? Это нельзя отменить.")) return;
    try {
      await deleteAccount(delPassword);
      setUser(null);
      navigate("/");
    } catch (err) {
      setDelError(failure(err));
    }
  }

  return (
    <Shell title="профиль" heading="Мой профиль">
      <div className="account-stack">
      <nav className="segments profile-nav">{["Профиль","Результаты","Настройки"].map((label,i)=>{
        const id=["social","scores","settings"][i];
        return <button key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{label}</button>;
      })}</nav>
      {section==="social"&&<>
      <ProfileCard user={user}>
        <div className="profile-daily">
          <div className="profile-numbers">
            <span><FontAwesomeIcon icon={faFire}/><b>{activity?.streak??"…"}</b> <small>{dayCount(activity?.streak)} подряд</small></span>
            <span><FontAwesomeIcon icon={faQuoteLeft}/><b>{activity?.phrases??"…"}</b> <small>{phraseCount(activity?.phrases)} в коллекции</small></span>
          </div>

          {activityError&&<p>Не удалось загрузить активность.</p>}
        </div>
      </ProfileCard>
      <ProfilePosts user={user}/>
      <Garden host={user.id} user={user}/>
      </>}
      {section==="scores"&&<>
        <details open><ProfileLabel icon={faChartSimple}>Психологические тесты</ProfileLabel><History/></details>
        <FunHistory user={user}/>
      </>}
      {section==="settings"&&<>
      <Appearance/>
      <Alerts user={user}/>
      <PresencePreference user={user}/>
      <TelegramSettings user={user}/>
      <details><ProfileLabel icon={faLock}>PIN для входа в Calm</ProfileLabel><PinSettings/></details>
      <details className="account-info"><ProfileLabel icon={faUserGear}>Данные аккаунта</ProfileLabel>
      <div className="quiz profile_card">
        <p className="profile_name">{user.name || "Без имени"}</p>
        <p className="profile_meta">{user.email}</p>
        <p className="profile_meta">С нами с {formatDate(user.createdAt)}</p>
        {user.emailVerified ? (
          <p className="profile_meta">Почта подтверждена</p>
        ) : (
          <>
            <p className="profile_meta">Почта не подтверждена. Мы отправили письмо со ссылкой при регистрации.</p>
            <button className="quiz_back" onClick={resend}>
              Отправить письмо ещё раз
            </button>
            {verifyMsg && <p className="profile_meta">{verifyMsg}</p>}
          </>
        )}
      </div>

      </details>
      <details><ProfileLabel icon={faShieldHalved}>Имя и безопасность</ProfileLabel>
      <div className="quiz">
        <form className="form" onSubmit={saveName}>
          <label htmlFor="pname">Имя</label>
          <input id="pname" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <div className="quiz_actions">
            <button className="quiz_btn" type="submit">
              Сохранить имя
            </button>
          </div>
          {nameMsg && <p className="form_hint">{nameMsg}</p>}
        </form>
      </div>

      <div className="quiz">
        <form className="form" onSubmit={savePassword}>
          <label htmlFor="cur">Текущий пароль</label>
          <input id="cur" type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          <label htmlFor="new">Новый пароль (не короче 8 символов)</label>
          <input id="new" type="password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          <div className="quiz_actions">
            <button className="quiz_btn" type="submit">
              Сменить пароль
            </button>
          </div>
          {pwMsg.text && (
            <p className={pwMsg.error ? "form_msg" : "form_hint"} role={pwMsg.error ? "alert" : undefined}>
              {pwMsg.text}
            </p>
          )}
        </form>
      </div>

      <div className="quiz">
        <form className="form" onSubmit={removeAccount}>
          <p className="form_hint">Профиль и все ваши результаты будут удалены навсегда.</p>
          <label htmlFor="del">Пароль для подтверждения</label>
          <input id="del" type="password" required value={delPassword} onChange={(e) => setDelPassword(e.target.value)} autoComplete="current-password" />
          {delError && (
            <p className="form_msg" role="alert">
              {delError}
            </p>
          )}
          <div className="quiz_actions">
            <button className="quiz_btn" type="submit">
              Удалить профиль
            </button>
          </div>
        </form>
      </div>
      </details>
      </>}
      </div>
    </Shell>
  );
}
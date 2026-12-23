import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import useTitle from "../hooks/useTitle";
import useLocalDay from "../hooks/useLocalDay";
import { useAuth } from "../auth";
import { dailyPhrase } from "../api";
import { phraseForDay } from "../data/dailyPhrases";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookOpen, faCommentDots, faSun, faCheck } from "@fortawesome/free-solid-svg-icons";
import Activities from "../components/Activities";
import Pond from "../components/Pond";
import Qualm from "../components/Qualm";
import Breathing from "../components/Breathing";
import Companion from "../components/Companion";
import { Feedback } from "../components/ClubUI";
import css from "../styles/home.css?inline";

export default function Home() {
  usePageStyles(css);
  useTitle("Calm");

  const { user } = useAuth();
  const day = useLocalDay();
  const date = new Date(day + "T12:00:00").toLocaleDateString("ru-RU", {
    weekday: "long", day: "numeric", month: "long"
  });
  const [breathing, setBreathing] = useState(false);
  const preference = "calm:companion:" + (user?.id ?? "guest");
  const [walking, setWalking] = useState(() => {
    try { return localStorage.getItem(preference) !== "off"; }
    catch { return true; }
  });
  function toggleCompanion() {
    setWalking(!walking);
    try { localStorage.setItem(preference, walking ? "off" : "on"); }
    catch { /* The switch still works for this visit. */ }
  }
  const [collected, setCollected] = useState(null);
  const [phraseError, setPhraseError] = useState("");
  useEffect(() => {
    let active = true;
    setCollected(null);
    setPhraseError("");
    if (!user?.id) return;
    const collect = () => {
      if (document.hidden) return;
      dailyPhrase().then((result) => {
        if (active) { setCollected(result); setPhraseError(""); }
      }).catch(() => { if (active) setPhraseError("Пока не удалось сохранить фразу в профиль."); });
    };
    collect();
    window.addEventListener("online", collect);
    document.addEventListener("visibilitychange", collect);
    return () => {
      active = false;
      window.removeEventListener("online", collect);
      document.removeEventListener("visibilitychange", collect);
    };
  }, [user?.id, day]);

  return (
    <main className="home">
      <section className="home-welcome">
        <Pond />
        <div className="home-copy">
          <time dateTime={day} data-keep-clear><FontAwesomeIcon icon={faSun} /><span>{date}</span></time>
          <h1 data-keep-clear>Как ты сегодня?</h1>
          <div className="home-actions">
            <Link to="/journal" className="home-primary"><FontAwesomeIcon icon={faBookOpen} />Дневник настроения</Link>
            <Link to="/chat" className="home-secondary"><FontAwesomeIcon icon={faCommentDots} />Чат с Квалмом</Link>
          </div>
          <div key={day} className="daily" data-keep-clear>
            <div className="daily-label"><span aria-hidden="true">✦</span> Фраза дня от Квалма</div>
            <blockquote>«{collected?.phrase || phraseForDay(day)}»</blockquote>
            {user && collected && <small><FontAwesomeIcon icon={faCheck} /> В коллекции</small>}
            {user && phraseError && <small role="status">{phraseError}</small>}
            {user === null && <small><Link to="/login">Войди</Link>, чтобы собирать фразы</small>}
          </div>
        </div>
      </section>

      <section aria-labelledby="activity-title">
        <div className="activity-title">
          <h2 id="activity-title" data-keep-clear>Для тебя</h2>
          <button type="button" className="companion-toggle" role="switch" aria-checked={walking}
            onClick={toggleCompanion} aria-describedby="companion-help">
            Мини-Квалм <span />
          </button>
        </div>
        <Activities breathe={() => setBreathing(true)} />
        <div className="companion-help">
          <span id="companion-help" data-keep-clear>{walking ? "Перетащи Мини-Квалма или коснись его, чтобы сменить эмоцию." : "Включи Мини-Квалма, чтобы он гулял по главной."}</span>
        </div>
      </section>
      <section className="discover">
        <Link to="/play"><Qualm face="amazing" /><div><strong>Поляна Квалма</strong><small>Игра на память и практики</small></div></Link>
        <Link to="/fun"><Qualm face="good" flower/><div><strong>Тесты для настроения</strong><small>Пройти или придумать свой</small></div></Link>
        <Link to="/people"><Qualm face="okay" /><div><strong>Знакомства</strong><small>Найти общие интересы</small></div></Link>
      </section>
      <Feedback/>
      {breathing && <Breathing onDismiss={() => setBreathing(false)} />}
      {walking && !breathing && <Companion />}
    </main>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGlobe } from "@fortawesome/free-solid-svg-icons";
import usePageStyles from "../hooks/usePageStyles";
import useTitle from "../hooks/useTitle";
import css from "../styles/tests.css?inline";
import quizzes from "../data/quizzes";

export default function Tests() {
  usePageStyles(css);
  useTitle("Тесты");
  const [query, setQuery] = useState("");
  const matches = quizzes.filter(q => [q.title, q.intro, q.card.essence].join(" ")
    .toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <main className="main">
        <div className="contaniner">
          <div className="text_t">
            <h4>Психологические тесты</h4>
          </div>
          <div className="catalog-intro">
            <Link to="/fun" className="action">Развлекательные тесты и конструктор →</Link>
            <p>Опросники и авторские тесты для самонаблюдения. Все тесты можно пройти бесплатно.</p>
            <input type="search" aria-label="Поиск по тестам" placeholder="Найти тест по теме или названию"
              value={query} onChange={event => setQuery(event.target.value)} />
            {!matches.length && <p role="status">Таких тестов пока нет. Попробуй другое слово.</p>}
          </div>
          <div className="catalog">
            {matches.map(q => (
              <article className="test" key={q.slug}>
                <p className="duration">{q.recent?"✦ Новое ":""}{q.card.duration}</p>
                <h2>{q.title}</h2>
                <p>{q.intro}</p>
                <details>
                  <summary>О тесте</summary>
                  <p>{q.card.essence}</p>
                  <p>{q.card.result}</p>
                </details>
                <Link className="test_web" aria-label={`Пройти тест «${q.title}»`} to={`/tests/${q.slug}`}>
                  Пройти тест →
                </Link>
              </article>
            ))}
          </div>
        </div>
      </main>
      <footer className="footer">
        <div className="contaniner">
          <div className="taxt_footer">
            <p>Информация об авторах и источниках есть внизу страницы каждого теста. Результаты сохраняются в вашем профиле.</p>
            <Link className="web" to="/profile"> <FontAwesomeIcon icon={faGlobe} /> Профиль</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
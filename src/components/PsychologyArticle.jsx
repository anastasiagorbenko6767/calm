import {useState} from "react";
import {Link} from "react-router-dom";
import useTitle from "../hooks/useTitle";
import "../styles/article.css";

export default function PsychologyArticle({ title, lead, sections }) {
  useTitle(title);
  const [pick,select]=useState(0);
  const activities=[
    ["Перегрузка","Попробуй на минуту отложить телефон. Какие три звука слышны вокруг? Какой из них ближе всего?","К практике пяти чувств","/play?senses=1"],
    ["Сложный разговор","Вспомни одну фразу из разговора. Что ты услышала буквально? Что додумала? Запиши, о чём хотелось бы переспросить.","Записать в тетрадь","/journal?book=1"],
    ["Хороший день","Вспомни самый приятный момент дня. Что именно тебе понравилось и как это можно повторить?","Отметить настроение","/journal"]
  ];
  return (
    <main className="psych-article">
      <header className="psych-intro">
        <h1>{title}</h1>
        <p>{lead}</p>
        <div className="situation">
          <h2>Что у тебя сегодня?</h2>
          <div className="segments">{activities.map(([label],i)=><button key={i} aria-pressed={pick===i} onClick={()=>select(i)}>{label}</button>)}</div>
          <p key={pick}>{activities[pick][1]}</p>
          <Link to={activities[pick][3]}>{activities[pick][2]} →</Link>
        </div>
        <nav className="psych-contents" aria-label="Содержание статьи">
          {sections.map((section, index) => <a key={section.title} href={`#section-${index}`}>{section.title}</a>)}
        </nav>
      </header>
      <div className="psych-sections">
        {sections.map((section, index) => (
          <section className="psych-card" id={`section-${index}`} key={section.title} style={{ "--article-delay": Math.min(index, 5) * 55 + "ms" }}>
            <h2>{section.title}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.source && <a className="psych-source" href={section.source.url} target="_blank" rel="noreferrer">{section.source.label} ↗</a>}
          </section>
        ))}
      </div>
    </main>
  );
}

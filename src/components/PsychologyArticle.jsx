import useTitle from "../hooks/useTitle";
import "../styles/article.css";

export default function PsychologyArticle({ title, lead, sections }) {
  useTitle(title);
  return (
    <main className="psych-article">
      <header className="psych-intro">
        <h1>{title}</h1>
        <p>{lead}</p>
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

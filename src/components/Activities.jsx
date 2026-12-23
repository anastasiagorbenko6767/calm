import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";

const activities = [
  {
    title: "Дыхание", text: "Минута с Квалмом", color: "#d8efe8",
    art: <g fill="none" strokeLinecap="round" strokeWidth="7">
      <path d="M12 43H60C83 43 79 15 62 17Q51 17 51 27M26 58H88C109 58 110 33 94 33M15 73H63C85 73 82 96 66 96Q57 96 56 88" stroke="#429684" />
      <path d="M21 25Q0 21 9 2Q32 6 21 25M88 89Q83 68 108 70Q101 93 88 89" fill="#85b667" />
    </g>
  },
  {
    title: "Тесты", text: "Узнать себя лучше", to: "/tests", color: "#fff0ce",
    art: <g transform="rotate(12 60 55)">
      <rect x="22" y="12" width="72" height="90" rx="11" fill="#df9554" />
      <rect x="29" y="18" width="58" height="76" rx="6" fill="#fffdf3" />
      <rect x="41" y="6" width="34" height="18" rx="6" fill="#bd7745" />
      {[37,56,75].map(y => <g key={y} transform={`translate(39 ${y})`} strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M0 3L4 7L11 -1" stroke="#71a278" /><path d="M19 3H37" stroke="#e0cba0" />
      </g>)}
    </g>
  },
  {
    title: "Форум", text: "Обсудить с другими", to: "/forum", color: "#eae6f8",
    art: <g>
      <path fill="#9682c6" d="M68 40C116 35 119 74 99 84L105 101L81 90C21 98 18 42 68 40" />
      <path fill="#b9a6e2" d="M50 12C-1 8 -4 59 20 65L14 82L36 70C94 78 102 13 50 12" />
      {[28,46,64].map(x => <circle key={x} cx={x} cy="42" r="5" fill="#fff" />)}
    </g>
  },
  {
    title: "Психология", text: "Статьи и материалы", to: "/psychology/features", color: "#ffdfd3",
    art: <g transform="rotate(-9 56 60)">
      <path d="M8 28H104V93Q81 85 56 98Q31 85 8 93Z" fill="#cd715f" />
      <path d="M14 19Q35 16 56 29V90Q35 76 14 80Z" fill="#fffaf1" />
      <path d="M98 19Q77 16 56 29V90Q77 76 98 80Z" fill="#ffefdb" />
      {[37,49,61].map(y => <path key={y} d={`M23 ${y}l22 4m22 0l22 -4`} stroke="#e1af8e" strokeWidth="4" strokeLinecap="round" />)}
      <path fill="#e07b65" d="M74 24L86 21V51L80 47L74 53Z" />
    </g>
  }
];

export default function Activities({ breathe }) {
  return <div className="activity-grid">
    {activities.map(({title, text, color, art, to}) => {
      const Tag = to ? Link : "button";
      return <Tag key={title} className="activity" style={{"--tile": color}} {...(to ? {to} : {type: "button", onClick: breathe})}>
        <strong>{title}</strong>
        <span>{text}</span>
        <svg className="activity-art" viewBox="0 0 115 110" aria-hidden="true">{art}</svg>
        <span className="activity-arrow"><FontAwesomeIcon icon={faArrowRight} /></span>
      </Tag>;
    })}
  </div>;
}

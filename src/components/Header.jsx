import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUser, faBars, faXmark, faChevronDown, faUserGroup, faEnvelope, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { Bell } from "../pages/Messages";
import { useAuth } from "../auth";

export default function Header() {
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const [psych, setPsych] = useState(false);
  const header = useRef(null);
  const toggle = useRef(null);
  const location = useLocation();

  function close() {
    setMenu(false);
    setPsych(false);
  }
  useEffect(close, [location.pathname]);
  useEffect(() => {
    if (!menu && !psych) return;
    const outside = event => { if (!header.current.contains(event.target)) close(); };
    const escape = event => {
      if (event.key === "Escape") {
        if (menu) toggle.current.focus();
        close();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu, psych]);

  return (
    <header id="header" className="header" ref={header} onClick={e => { if (e.target.closest("a")) close(); }}>
      <div className="nav-wrap">
        <Link className="logo" to="/" aria-label="Calm, главная">
          <svg width="40" height="38" viewBox="0 0 42 38" aria-hidden="true">
            <path fill="#84b880" d="M21 2Q5 16 21 29Q37 16 21 2" />
            <path fill="#28916c" d="M1 12Q18 12 20 33Q2 33 1 12" />
            <path fill="#166651" d="M41 12Q24 12 22 33Q40 33 41 12" />
          </svg>Calm
        </Link>
        <button type="button" ref={toggle} className="nav-toggle" aria-label="Меню" aria-expanded={menu}
          aria-controls="navigation" onClick={() => {setMenu(!menu); setPsych(false);}}>
          <FontAwesomeIcon icon={menu ? faXmark : faBars} />
        </button>
        <nav className={menu ? "nav-links is-open" : "nav-links"} id="navigation" aria-label="Основное меню">
          <NavLink end to="/">Главная</NavLink>
          <NavLink to="/tests">Тесты</NavLink>
          <NavLink to="/journal">Дневник</NavLink>
          <NavLink to="/forum">Форум</NavLink>
          <NavLink to="/fun" className="nav-mobile">Тесты для настроения</NavLink>
          <NavLink to="/play" className="nav-mobile">Поляна Квалма</NavLink>
          <div className="psych-menu">
            <button type="button" aria-expanded={psych} className={location.pathname.startsWith("/psychology/") ? "active" : ""}
              onClick={() => setPsych(!psych)}>Психология <FontAwesomeIcon icon={faChevronDown} /></button>
            {psych && <div className="nav-sub">
              <NavLink to="/psychology/features">Особенности</NavLink>
              <NavLink to="/psychology/history">История</NavLink>
              <NavLink to="/psychology/relevance">Актуальность</NavLink>
            </div>}
          </div>
          <NavLink to="/chat" className="nav-chat">Чат с Квалмом</NavLink>
          {menu&&<div className="menu-extra">
            <NavLink to="/people"><FontAwesomeIcon icon={faUserGroup}/>Знакомства</NavLink>
            <NavLink to="/feedback"><FontAwesomeIcon icon={faEnvelope}/>Обратная связь</NavLink>
            {user?.admin&&<NavLink to="/admin"><FontAwesomeIcon icon={faShieldHalved}/>Управление форумом</NavLink>}
          </div>}
        </nav>
        {user&&<Bell key={user.id}/>}
        <NavLink className="nav-profile" to={user ? "/profile" : "/login"}>
          <FontAwesomeIcon icon={faUser} /> {user ? "Профиль" : "Войти"}
        </NavLink>
      </div>
    </header>
  );
}

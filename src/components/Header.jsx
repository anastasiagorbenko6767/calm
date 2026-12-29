import ThemeSwitch from "./ThemeSwitch";
import {failure} from "./Failure";
import Accounts from "./Accounts";
import {ask} from "./Confirm";
import {logout} from "../api";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation,useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUser, faBars, faXmark, faTrophy,faRightFromBracket,faRepeat,faBookOpen,faCommentDots, faUserGroup, faEnvelope, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import Navigation,{useBack} from "./Navigation";
import { Bell } from "../pages/Messages";
import { useAuth } from "../auth";

export default function Header() {
  const { user,setUser } = useAuth();
  const go=useNavigate();
  const [leaving,setLeaving]=useState(false),[error,fail]=useState("");
  const [accounts,showAccounts]=useState(false);
  async function leave(){
    if(leaving)return;
    close();
    if(!await ask("Выйти из аккаунта на этом устройстве? Для следующего входа понадобится пароль."))return;
    setLeaving(true);fail("");
    try{
      if(window.calmSaveNote&&!(await window.calmSaveNote()))return;
      await logout();setUser(null);
      go("/",{replace:true});
    }catch(e){fail(failure(e));setMenu(true);}finally{setLeaving(false);}
  }
  const [menu, setMenu] = useState(false);
  const header = useRef(null);
  const toggle = useRef(null);
  const location = useLocation();

  function close() {
    setMenu(false);

  }
  useBack(()=>{if(!menu)return false;close();return true;});
  useEffect(close, [location.pathname]);
  useEffect(() => {
    if (!menu) return;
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
  }, [menu]);

  return (
    <header id="header" className="header" ref={header} onClick={e => { if (e.target.closest("a")) close(); }}>
      <div className="nav-wrap"><Navigation/>
        <Link className="logo" to="/" aria-label="Calm, главная">
          <svg width="40" height="38" viewBox="0 0 42 38" aria-hidden="true">
            <path fill="#84b880" d="M21 2Q5 16 21 29Q37 16 21 2" />
            <path fill="#28916c" d="M1 12Q18 12 20 33Q2 33 1 12" />
            <path fill="#166651" d="M41 12Q24 12 22 33Q40 33 41 12" />
          </svg>Calm
        </Link>
        <button type="button" ref={toggle} className="nav-toggle" aria-label="Меню" aria-expanded={menu}
          aria-controls="navigation" onClick={() => {setMenu(!menu); }}>
          <FontAwesomeIcon icon={menu ? faXmark : faBars} />
        </button>
        <nav className={menu ? "nav-links is-open" : "nav-links"} id="navigation" aria-label="Основное меню">
          <div className="menu-home"><NavLink end to="/">Главная</NavLink>{menu&&<ThemeSwitch compact/>}</div>
          <NavLink to="/tests">Тесты</NavLink>
          <NavLink to="/feed">Лента</NavLink>
          <NavLink to="/forum">Форум</NavLink>
          <NavLink to="/fun" className="nav-mobile">Тесты для настроения</NavLink>
          <NavLink to="/play" className="nav-mobile">Поляна Квалма</NavLink>
          <NavLink to="/chat" className="nav-chat">Чат с Квалмом</NavLink>
          {menu&&<div className="menu-extra">
            <ThemeSwitch compact/>
            <NavLink to="/messages"><FontAwesomeIcon icon={faCommentDots}/>Личные сообщения</NavLink>
            <NavLink to="/journal"><FontAwesomeIcon icon={faBookOpen}/>Личный дневник</NavLink>
            <NavLink to="/achievements"><FontAwesomeIcon icon={faTrophy}/>Достижения</NavLink>
            <NavLink to="/people"><FontAwesomeIcon icon={faUserGroup}/>Знакомства</NavLink>
            <NavLink to="/feedback"><FontAwesomeIcon icon={faEnvelope}/>Обратная связь</NavLink>
            {user?.admin&&<NavLink to="/admin"><FontAwesomeIcon icon={faShieldHalved}/>Управление форумом</NavLink>}
            {user&&<div className="switch-user">
              <button disabled={leaving} onClick={()=>{close();showAccounts(true);}}><FontAwesomeIcon icon={faRepeat}/>Сменить аккаунт</button>
              <button disabled={leaving} onClick={leave}><FontAwesomeIcon icon={faRightFromBracket}/>Выйти</button>
              {error&&<small role="alert">{error}</small>}
            </div>}
          </div>}
        </nav>
        {user&&<Bell key={user.id}/>}
        <NavLink className="nav-profile" to={user ? "/profile" : "/login"}>
          <FontAwesomeIcon icon={faUser} /> {user ? "Профиль" : "Войти"}
        </NavLink>
      </div>
      {accounts&&<Accounts onClose={()=>showAccounts(false)}/>}
    </header>
  );
}
